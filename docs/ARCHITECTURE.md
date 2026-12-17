# OFFGRID Modes architecture

## Layers

```
 Screens (src/app)  ──▶  Offgrid facade (src/core/index.ts)
                              │
     ┌──────────────┬─────────┼──────────────┬───────────────┬──────────────┐
 ModeService   SessionEngine  ModeActivation  ScheduleService  Strict/Emergency/Analytics
     │              │          Service              │
     └──────┬───────┴──────────────┬────────────────┘
       LocalDatabase          EnforcementEngine (interface)
     (per-user document,       ├─ MockEnforcementEngine   (development, simulated)
      atomic transactions,     ├─ AndroidEnforcementEngine (modules/offgrid-enforcement, Kotlin)
      outbox)                  └─ IOSEnforcementEngine     (modules/offgrid-enforcement, Swift)
            │
        SyncService ──▶ RemoteBackend (SupabaseBackend) ──▶ Postgres + RLS
```

Mode configuration never talks to the OS. It hands a `RestrictionPlan` to an `EnforcementEngine` and records what the engine reports. Swapping the mock for a native engine changes nothing above it.

## Local-first storage

`LocalDatabase` keeps one JSON document per user under `offgrid:v1:user:<id>`. Every write is a transaction: the mutation runs on a copy and replaces the in-memory state only after it is persisted. If persistence fails, nothing changes. This is what keeps emergency credits and session state consistent across crashes. A document stored under another user's key is never loaded.

Each change is also queued in an outbox. `SyncService.flush()` uploads deletes first (children before parents, so limits are not exceeded when targets are swapped), then upserts (parents first, for foreign keys), then emergency unlocks. Network errors stop the flush and keep the queue; rejected rows are retried up to 8 times.

## Session engine

States: `INACTIVE → ACTIVATING → ACTIVE ⇄ UNLOCK_REQUESTED → COMPLETED`, plus `EMERGENCY_UNLOCKED` and `FAILED`. Transitions are checked against a table (`sessions/stateMachine.ts`).

Start is three steps: persist `ACTIVATING`, ask the engine to apply the plan, persist `ACTIVE` or `FAILED`. A crash between steps is resolved on the next launch by `recover()`:

- `ACTIVATING` + engine active for this session → `ACTIVE`; otherwise `FAILED`.
- `UNLOCK_REQUESTED` → back to `ACTIVE` (an unconfirmed unlock does not survive a restart).
- `ACTIVE` but the engine is not enforcing → restrictions are re-applied; if that fails the session keeps running and is flagged unhealthy.

Elapsed time is always `now − startedAt` from the stored record. The UI ticks only to repaint; the Android foreground notification uses a system chronometer from the same timestamp.

Duplicate activation: one live session per user locally (`activeSessionId`) and in the database (partial unique index). Re-activating the same mode and occurrence returns the running session.

## Activation sources

`ModeActivationService.activate(modeId, source)`:

- `REMOTE`: the app's press-and-hold button.
- `SCHEDULE`: from `ScheduleService.evaluate()`.
- `SIMULATION`: the development simulator. Labelled in every screen and in session history.
- `NFC`: refused with `SOURCE_NOT_AVAILABLE` until a `HardwareTrigger` is registered.

## Scheduling

`ScheduleService.evaluate(now)` is the only place schedules become sessions. It runs at launch, on resume, every 20 seconds while open, and (on Android) after native alarms. Each occurrence has a key `scheduleId@YYYY-MM-DD` (local date in the schedule's timezone) and is handled at most once. That gives the required behaviour: an early manual unlock ends that occurrence for good, and a manual session started afterwards has `plannedEndAt = null`. The database enforces the second part too (`planned_end_only_for_schedules`).

- Overnight schedules (end earlier than start) end the next day.
- Open-ended schedules can still be started up to 60 minutes late (configurable).
- Overlaps are detected on a weekly minute grid (across timezones) and saving requires explicit confirmation; at runtime the earlier occurrence runs and the other is recorded as skipped.
- Android: `ScheduleAlarms` registers `AlarmManager` alarms for the next 7 days; `ScheduleAlarmReceiver` applies the plan natively when the app is closed, and `BootReceiver` restores alarms and an active plan after reboot. JS reconciles native starts via `drainNativeStarts()` so recorded start times are accurate.
- iOS: `DeviceActivityCenter` schedules are registered; applying shields while the app is closed needs a DeviceActivityMonitor extension (pending).

## Strict Mode

Captured on each session at start (and strengthened if turned on mid-session). In a strict session the app's End button is refused (`STRICT_MODE_ACTIVE`). Schedule end, hardware toggle (simulated in development) and emergency unlock still end it. Strict Mode can be turned off only with no session running, and turning it on requires accepting a warning (enforced in the database too).

## Emergency unlock

Spending a credit and ending the session are one local transaction, keyed by `emergency:<sessionId>`, so retries and restarts never spend twice. The server RPC `consume_emergency_unlock` is idempotent by the same key and is the source of truth after sync. Credits can only be added by `grant_emergency_credits`, executable by the service role only and idempotent per external reference. No purchase flow exists.

## Analytics

Computed from session records only, with the ids of the sessions behind every number (the Insights screen links to them). Counting rules are documented in `analytics/AnalyticsService.ts` and on the screen.

## Database

See `supabase/migrations/20261217000000_focus_modes.sql`. Highlights:

- Tables: `focus_modes`, `mode_targets`, `mode_versions`, `schedules`, `focus_sessions`, `emergency_unlocks`, `emergency_unlock_events`, `emergency_credit_grants`, `device_permissions`, `user_settings`, `app_config`.
- Limits from `app_config` (`max_modes_per_user` = 10, `max_targets_per_mode` = 50, `initial_emergency_credits` = 5, `default_timezone` = Asia/Kolkata) enforced by triggers with row/advisory locks.
- RLS on every table. Targets, schedules, versions and sessions must reference the caller's own modes. Templates are readable by all and writable by none. Sessions cannot be deleted, and finished sessions are immutable.
- New users get settings and credits via a trigger on `auth.users`.
