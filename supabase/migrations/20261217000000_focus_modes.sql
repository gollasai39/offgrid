-- OFFGRID Focus Modes: schema, limits, access policies and RPCs.
--
-- Every user table has row level security. A user can read and write only
-- rows they own (auth.uid()). Template modes are readable by everyone and
-- writable by no one through the API. Emergency credits can only change
-- through SECURITY DEFINER functions: users spend them via
-- consume_emergency_unlock(); only the service role can grant more.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.mode_type as enum ('BLOCK', 'ALLOW');
create type public.target_type as enum ('APP', 'WEBSITE');
create type public.app_category as enum (
  'SOCIAL_MEDIA', 'VIDEO_ENTERTAINMENT', 'GAMES', 'SHOPPING', 'BROWSERS',
  'COMMUNICATION', 'PRODUCTIVITY', 'EDUCATION', 'OTHER'
);
create type public.session_status as enum (
  'INACTIVE', 'ACTIVATING', 'ACTIVE', 'UNLOCK_REQUESTED', 'EMERGENCY_UNLOCKED', 'COMPLETED', 'FAILED'
);
create type public.activation_source as enum ('NFC', 'REMOTE', 'SCHEDULE', 'SIMULATION');
create type public.ending_reason as enum (
  'USER_ENDED', 'USER_ENDED_EARLY', 'SCHEDULE_ENDED', 'EMERGENCY_UNLOCK',
  'SIMULATED_HARDWARE', 'NFC_TOGGLE', 'ACTIVATION_FAILED', 'RECOVERY_FAILED'
);
create type public.permission_status as enum ('GRANTED', 'DENIED', 'NOT_DETERMINED', 'UNAVAILABLE');

-- ---------------------------------------------------------------------------
-- Configuration (limits are configurable here, not hard-coded)
-- ---------------------------------------------------------------------------
create table public.app_config (
  key text primary key,
  value jsonb not null,
  description text,
  updated_at timestamptz not null default now()
);

insert into public.app_config (key, value, description) values
  ('max_modes_per_user', '10', 'Maximum user-created focus modes (Brick parity).'),
  ('max_targets_per_mode', '50', 'Maximum apps + websites in one mode (Brick parity).'),
  ('initial_emergency_credits', '5', 'Emergency unlock credits for a new user.'),
  ('default_timezone', '"Asia/Kolkata"', 'Default timezone for new users.');

create or replace function public.config_int(p_key text, p_default int)
returns int language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::int from public.app_config where key = p_key), p_default);
$$;

create or replace function public.config_text(p_key text, p_default text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select value #>> '{}' from public.app_config where key = p_key), p_default);
$$;

-- ---------------------------------------------------------------------------
-- Shared trigger helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function public.is_valid_timezone(p_tz text)
returns boolean language sql stable as $$
  select exists (select 1 from pg_timezone_names where name = p_tz);
$$;

-- ---------------------------------------------------------------------------
-- USER_SETTINGS
-- ---------------------------------------------------------------------------
create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  timezone text not null default 'Asia/Kolkata',
  strict_mode_enabled boolean not null default false,
  strict_mode_acknowledged_at timestamptz,
  theme_preference text not null default 'system' check (theme_preference in ('system', 'light', 'dark')),
  updated_at timestamptz not null default now(),
  constraint strict_requires_ack check (not strict_mode_enabled or strict_mode_acknowledged_at is not null)
);

-- ---------------------------------------------------------------------------
-- FOCUS_MODES
-- ---------------------------------------------------------------------------
create table public.focus_modes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  description text not null default '' check (char_length(description) <= 200),
  mode_type public.mode_type not null,
  icon text not null check (char_length(icon) between 1 and 40),
  colour text not null check (colour ~ '^#[0-9A-Fa-f]{6}$'),
  is_template boolean not null default false,
  is_active boolean not null default false,
  allow_all_websites boolean not null default false,
  template_key text,
  version int not null default 1 check (version >= 1),
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Templates belong to no one; user modes always have an owner.
  constraint template_ownership check ((is_template and user_id is null) or (not is_template and user_id is not null)),
  constraint allow_all_only_in_allow_mode check (not allow_all_websites or mode_type = 'ALLOW'),
  constraint templates_never_active check (not (is_template and is_active))
);

create index focus_modes_user_idx on public.focus_modes (user_id);
create index focus_modes_user_last_used_idx on public.focus_modes (user_id, last_used_at desc nulls last);
create unique index focus_modes_user_name_uniq on public.focus_modes (user_id, lower(btrim(name))) where not is_template;
create unique index focus_modes_template_key_uniq on public.focus_modes (template_key) where is_template;

create trigger focus_modes_updated_at before update on public.focus_modes
  for each row execute function public.set_updated_at();

-- Enforce the configurable per-user mode limit.
create or replace function public.enforce_mode_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_count int;
  v_max int := public.config_int('max_modes_per_user', 10);
begin
  if new.is_template then
    return new;
  end if;
  -- Serialise concurrent inserts for the same user.
  perform pg_advisory_xact_lock(hashtextextended('focus_modes:' || new.user_id::text, 0));
  select count(*) into v_count from public.focus_modes where user_id = new.user_id and not is_template;
  if v_count >= v_max then
    raise exception 'MODE_LIMIT_REACHED: a user can have at most % modes', v_max using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger focus_modes_limit before insert on public.focus_modes
  for each row execute function public.enforce_mode_limit();

-- ---------------------------------------------------------------------------
-- MODE_TARGETS
-- ---------------------------------------------------------------------------
create table public.mode_targets (
  id uuid primary key default gen_random_uuid(),
  mode_id uuid not null references public.focus_modes (id) on delete cascade,
  target_type public.target_type not null,
  package_name text check (package_name is null or package_name ~ '^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$'),
  bundle_id text check (bundle_id is null or char_length(bundle_id) <= 255),
  app_token text check (app_token is null or char_length(app_token) <= 4096),
  application_name text check (application_name is null or char_length(application_name) <= 120),
  category public.app_category,
  domain text check (domain is null or domain ~ '^([a-z0-9](-*[a-z0-9])*\.)+([a-z]{2,63}|xn--[a-z0-9-]+)$'),
  created_at timestamptz not null default now(),
  constraint app_target_shape check (
    target_type <> 'APP' or (domain is null and coalesce(package_name, bundle_id, app_token) is not null)
  ),
  constraint website_target_shape check (
    target_type <> 'WEBSITE' or (domain is not null and package_name is null and bundle_id is null and app_token is null)
  )
);

create index mode_targets_mode_idx on public.mode_targets (mode_id);
create unique index mode_targets_domain_uniq on public.mode_targets (mode_id, domain) where target_type = 'WEBSITE';
create unique index mode_targets_app_uniq on public.mode_targets (mode_id, coalesce(package_name, bundle_id, app_token))
  where target_type = 'APP';

-- Enforce the configurable per-mode target limit (apps + websites combined).
create or replace function public.enforce_target_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_count int;
  v_max int := public.config_int('max_targets_per_mode', 50);
begin
  -- Lock the parent mode row so concurrent inserts are counted correctly.
  perform 1 from public.focus_modes where id = new.mode_id for update;
  select count(*) into v_count from public.mode_targets where mode_id = new.mode_id;
  if v_count >= v_max then
    raise exception 'TARGET_LIMIT_REACHED: a mode can have at most % targets', v_max using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger mode_targets_limit before insert on public.mode_targets
  for each row execute function public.enforce_target_limit();

-- ---------------------------------------------------------------------------
-- MODE_VERSIONS (previous configurations, kept on every edit)
-- ---------------------------------------------------------------------------
create table public.mode_versions (
  id uuid primary key default gen_random_uuid(),
  mode_id uuid not null references public.focus_modes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  version int not null check (version >= 1),
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  unique (mode_id, version)
);
create index mode_versions_user_idx on public.mode_versions (user_id);

-- ---------------------------------------------------------------------------
-- SCHEDULES
-- ---------------------------------------------------------------------------
create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  mode_id uuid not null references public.focus_modes (id) on delete cascade,
  schedule_name text not null check (char_length(btrim(schedule_name)) between 1 and 40),
  start_time time not null,
  end_time time,
  weekdays smallint[] not null check (cardinality(weekdays) between 1 and 7 and weekdays <@ array[0,1,2,3,4,5,6]::smallint[]),
  timezone text not null default 'Asia/Kolkata',
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint end_differs_from_start check (end_time is null or end_time <> start_time)
);

create index schedules_user_idx on public.schedules (user_id);
create index schedules_mode_idx on public.schedules (mode_id);
create index schedules_user_enabled_idx on public.schedules (user_id) where is_enabled;

create trigger schedules_updated_at before update on public.schedules
  for each row execute function public.set_updated_at();

create or replace function public.validate_timezone_column()
returns trigger language plpgsql as $$
begin
  if not public.is_valid_timezone(new.timezone) then
    raise exception 'INVALID_TIMEZONE: %', new.timezone using errcode = '22023';
  end if;
  return new;
end $$;

create trigger schedules_timezone before insert or update of timezone on public.schedules
  for each row execute function public.validate_timezone_column();
create trigger user_settings_timezone before insert or update of timezone on public.user_settings
  for each row execute function public.validate_timezone_column();

-- ---------------------------------------------------------------------------
-- FOCUS_SESSIONS
-- ---------------------------------------------------------------------------
create table public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- History outlives a deleted mode; mode_snapshot keeps its name and colour.
  mode_id uuid references public.focus_modes (id) on delete set null,
  mode_snapshot jsonb not null default '{}'::jsonb,
  started_at timestamptz not null,
  ended_at timestamptz,
  session_status public.session_status not null,
  activation_source public.activation_source not null,
  ending_reason public.ending_reason,
  duration_seconds int check (duration_seconds is null or duration_seconds >= 0),
  schedule_id uuid references public.schedules (id) on delete set null,
  planned_end_at timestamptz,
  strict boolean not null default false,
  failure_reason text,
  updated_at timestamptz not null default now(),
  constraint ended_after_start check (ended_at is null or ended_at >= started_at),
  constraint terminal_has_end check (
    session_status not in ('COMPLETED', 'EMERGENCY_UNLOCKED', 'FAILED') or (ended_at is not null and ending_reason is not null)
  ),
  constraint live_has_no_end check (
    session_status not in ('ACTIVATING', 'ACTIVE', 'UNLOCK_REQUESTED') or ended_at is null
  ),
  -- Manual sessions never inherit a schedule's end time.
  constraint planned_end_only_for_schedules check (planned_end_at is null or activation_source = 'SCHEDULE')
);

create index focus_sessions_user_started_idx on public.focus_sessions (user_id, started_at desc);
create index focus_sessions_mode_idx on public.focus_sessions (mode_id);
create index focus_sessions_schedule_idx on public.focus_sessions (schedule_id);
-- Duplicate activation prevention: at most one live session per user.
create unique index focus_sessions_one_live_per_user on public.focus_sessions (user_id)
  where session_status in ('ACTIVATING', 'ACTIVE', 'UNLOCK_REQUESTED');

-- Terminal sessions are immutable history.
create or replace function public.protect_finished_sessions()
returns trigger language plpgsql as $$
begin
  if old.session_status in ('COMPLETED', 'EMERGENCY_UNLOCKED', 'FAILED')
     and (new.session_status is distinct from old.session_status
          or new.started_at is distinct from old.started_at
          or new.ended_at is distinct from old.ended_at
          or new.duration_seconds is distinct from old.duration_seconds
          or new.ending_reason is distinct from old.ending_reason) then
    raise exception 'SESSION_FINISHED: finished sessions cannot be changed' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger focus_sessions_protect before update on public.focus_sessions
  for each row execute function public.protect_finished_sessions();

-- ---------------------------------------------------------------------------
-- EMERGENCY_UNLOCKS (balance), events and grants
-- ---------------------------------------------------------------------------
create table public.emergency_unlocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  initial_credits int not null check (initial_credits >= 0),
  remaining_credits int not null check (remaining_credits >= 0),
  updated_at timestamptz not null default now()
);

create table public.emergency_unlock_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid references public.focus_sessions (id) on delete set null,
  client_event_id text not null,
  credits_before int not null,
  credits_after int not null,
  created_at timestamptz not null default now(),
  unique (user_id, client_event_id)
);
create index emergency_unlock_events_user_idx on public.emergency_unlock_events (user_id, created_at desc);

create table public.emergency_credit_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  amount int not null check (amount > 0 and amount <= 100),
  reason text not null check (char_length(reason) between 1 and 200),
  external_reference text,
  created_at timestamptz not null default now(),
  unique (user_id, external_reference)
);
create index emergency_credit_grants_user_idx on public.emergency_credit_grants (user_id);

-- ---------------------------------------------------------------------------
-- DEVICE_PERMISSIONS
-- ---------------------------------------------------------------------------
create table public.device_permissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  permission_name text not null check (permission_name ~ '^[A-Z0-9_]{2,64}$'),
  permission_status public.permission_status not null,
  last_checked_at timestamptz not null default now(),
  unique (user_id, permission_name)
);

-- ---------------------------------------------------------------------------
-- New-user bootstrap
-- ---------------------------------------------------------------------------
create or replace function public.ensure_user_rows(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_credits int := public.config_int('initial_emergency_credits', 5);
begin
  insert into public.emergency_unlocks (user_id, initial_credits, remaining_credits)
  values (p_user, v_credits, v_credits)
  on conflict (user_id) do nothing;
  insert into public.user_settings (user_id, timezone)
  values (p_user, public.config_text('default_timezone', 'Asia/Kolkata'))
  on conflict (user_id) do nothing;
end $$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.ensure_user_rows(new.id);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Current user's balance (creates it on first call for pre-existing users).
create or replace function public.get_emergency_balance()
returns table (initial_credits int, remaining_credits int, updated_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'FORBIDDEN: sign in required' using errcode = '42501';
  end if;
  perform public.ensure_user_rows(v_user);
  return query select e.initial_credits, e.remaining_credits, e.updated_at
    from public.emergency_unlocks e where e.user_id = v_user;
end $$;

-- Spend one credit for a session. Idempotent per client_event_id.
create or replace function public.consume_emergency_unlock(p_session_id uuid, p_client_event_id text)
returns table (initial_credits int, remaining_credits int, updated_at timestamptz)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_balance public.emergency_unlocks%rowtype;
begin
  if v_user is null then
    raise exception 'FORBIDDEN: sign in required' using errcode = '42501';
  end if;
  if p_client_event_id is null or char_length(p_client_event_id) not between 1 and 200 then
    raise exception 'INVALID_EVENT_ID' using errcode = '22023';
  end if;
  if p_session_id is not null and not exists (
    select 1 from public.focus_sessions where id = p_session_id and user_id = v_user
  ) then
    raise exception 'FORBIDDEN: session does not belong to user' using errcode = '42501';
  end if;

  perform public.ensure_user_rows(v_user);
  select * into v_balance from public.emergency_unlocks where user_id = v_user for update;

  if not exists (select 1 from public.emergency_unlock_events where user_id = v_user and client_event_id = p_client_event_id) then
    if v_balance.remaining_credits <= 0 then
      raise exception 'NO_EMERGENCY_CREDITS' using errcode = 'P0001';
    end if;
    insert into public.emergency_unlock_events (user_id, session_id, client_event_id, credits_before, credits_after)
    values (v_user, p_session_id, p_client_event_id, v_balance.remaining_credits, v_balance.remaining_credits - 1);
    update public.emergency_unlocks
      set remaining_credits = remaining_credits - 1, updated_at = now()
      where user_id = v_user;
  end if;

  return query select e.initial_credits, e.remaining_credits, e.updated_at
    from public.emergency_unlocks e where e.user_id = v_user;
end $$;

-- Authorised replenishment. Service role only (server-side code after a
-- verified purchase or a support action). Idempotent per external_reference.
create or replace function public.grant_emergency_credits(
  p_user uuid, p_amount int, p_reason text, p_external_reference text default null
)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_remaining int;
  v_inserted int;
begin
  perform public.ensure_user_rows(p_user);
  insert into public.emergency_credit_grants (user_id, amount, reason, external_reference)
  values (p_user, p_amount, p_reason, p_external_reference)
  on conflict (user_id, external_reference) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted > 0 then
    update public.emergency_unlocks set remaining_credits = remaining_credits + p_amount, updated_at = now()
      where user_id = p_user;
  end if;
  select remaining_credits into v_remaining from public.emergency_unlocks where user_id = p_user;
  return v_remaining;
end $$;

revoke all on function public.grant_emergency_credits(uuid, int, text, text) from public, anon, authenticated;
grant execute on function public.grant_emergency_credits(uuid, int, text, text) to service_role;
revoke all on function public.ensure_user_rows(uuid) from public, anon, authenticated;
revoke all on function public.get_emergency_balance() from public, anon;
grant execute on function public.get_emergency_balance() to authenticated;
revoke all on function public.consume_emergency_unlock(uuid, text) from public, anon;
grant execute on function public.consume_emergency_unlock(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.app_config enable row level security;
alter table public.user_settings enable row level security;
alter table public.focus_modes enable row level security;
alter table public.mode_targets enable row level security;
alter table public.mode_versions enable row level security;
alter table public.schedules enable row level security;
alter table public.focus_sessions enable row level security;
alter table public.emergency_unlocks enable row level security;
alter table public.emergency_unlock_events enable row level security;
alter table public.emergency_credit_grants enable row level security;
alter table public.device_permissions enable row level security;

-- Config: readable by signed-in users, never writable through the API.
create policy app_config_read on public.app_config for select to authenticated using (true);

create policy user_settings_owner on public.user_settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Modes: own rows, plus read-only templates.
create policy focus_modes_select on public.focus_modes for select to authenticated
  using (user_id = auth.uid() or is_template);
create policy focus_modes_insert on public.focus_modes for insert to authenticated
  with check (user_id = auth.uid() and not is_template);
create policy focus_modes_update on public.focus_modes for update to authenticated
  using (user_id = auth.uid() and not is_template) with check (user_id = auth.uid() and not is_template);
create policy focus_modes_delete on public.focus_modes for delete to authenticated
  using (user_id = auth.uid() and not is_template);

-- Targets follow their mode.
create policy mode_targets_select on public.mode_targets for select to authenticated
  using (exists (select 1 from public.focus_modes m where m.id = mode_id and (m.user_id = auth.uid() or m.is_template)));
create policy mode_targets_write on public.mode_targets for all to authenticated
  using (exists (select 1 from public.focus_modes m where m.id = mode_id and m.user_id = auth.uid() and not m.is_template))
  with check (exists (select 1 from public.focus_modes m where m.id = mode_id and m.user_id = auth.uid() and not m.is_template));

create policy mode_versions_owner on public.mode_versions for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.focus_modes m where m.id = mode_id and m.user_id = auth.uid()));

-- A schedule must belong to the user and point at the user's own mode.
create policy schedules_owner on public.schedules for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.focus_modes m where m.id = mode_id and m.user_id = auth.uid()));

create policy focus_sessions_owner on public.focus_sessions for select to authenticated
  using (user_id = auth.uid());
create policy focus_sessions_insert on public.focus_sessions for insert to authenticated
  with check (
    user_id = auth.uid()
    and (mode_id is null or exists (select 1 from public.focus_modes m where m.id = mode_id and m.user_id = auth.uid()))
    and (schedule_id is null or exists (select 1 from public.schedules s where s.id = schedule_id and s.user_id = auth.uid()))
  );
create policy focus_sessions_update on public.focus_sessions for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (mode_id is null or exists (select 1 from public.focus_modes m where m.id = mode_id and m.user_id = auth.uid()))
    and (schedule_id is null or exists (select 1 from public.schedules s where s.id = schedule_id and s.user_id = auth.uid()))
  );
-- Sessions are history: no delete policy, so users cannot delete them via the API.

-- Credits: read-only for the owner; changes only via the functions above.
create policy emergency_unlocks_read on public.emergency_unlocks for select to authenticated
  using (user_id = auth.uid());
create policy emergency_unlock_events_read on public.emergency_unlock_events for select to authenticated
  using (user_id = auth.uid());
create policy emergency_credit_grants_read on public.emergency_credit_grants for select to authenticated
  using (user_id = auth.uid());

create policy device_permissions_owner on public.device_permissions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Table privileges (RLS still applies on top of these).
grant select on public.app_config to authenticated;
grant select, insert, update, delete on public.user_settings, public.focus_modes, public.mode_targets,
  public.mode_versions, public.schedules, public.device_permissions to authenticated;
grant select, insert, update on public.focus_sessions to authenticated;
grant select on public.emergency_unlocks, public.emergency_unlock_events, public.emergency_credit_grants to authenticated;
revoke all on all tables in schema public from anon;
