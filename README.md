# OFFGRID

A focus app built around **Modes**: sets of apps and websites to block (Block Mode) or the only ones to allow (Allow Mode). Modes can be started from the app, by schedule, by the development simulator today, and by OFFGRID NFC hardware later.

Built with Expo SDK 58 (React Native 0.88, Expo Router) and Supabase.

## Status

| Area | State |
|---|---|
| Mode management (create, edit, delete, duplicate, templates, versions, limits) | Implemented, tested |
| Session engine (state machine, recovery, offline persistence) | Implemented, tested |
| Scheduling (timezones, overlaps, catch-up after restart) | Implemented, tested |
| Strict Mode, emergency unlock credits | Implemented, tested |
| Analytics from real session records | Implemented, tested |
| Supabase schema, limits, row level security, RPCs | Implemented, tested against PostgreSQL 16 |
| Offline outbox sync | Implemented, tested (fake backend and real schema) |
| Development simulator (mock apps, mock enforcement, simulated hardware tap) | Implemented, labelled everywhere |
| Android native enforcement (Kotlin) | Written, **not yet compiled or device-tested** |
| iOS Screen Time enforcement (Swift) | Written, **not yet compiled or device-tested**; needs Apple entitlement and a DeviceActivity extension |
| NFC hardware | Interface only (`HardwareTrigger`); activation by NFC is refused until it exists |

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/PLATFORM_LIMITATIONS.md](docs/PLATFORM_LIMITATIONS.md).

## Run it

```bash
npm install
npx expo start          # Expo Go / web: uses the development simulator
npx expo run:android    # development build with the native enforcement module
```

Cloud sync is optional. Copy `.env.example` to `.env`, set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`, enable anonymous sign-in in Supabase, and apply the migrations:

```bash
supabase db push        # applies supabase/migrations/*
```

## Tests

```bash
npm run typecheck
npm test                                   # core + UI-free service tests
OFFGRID_TEST_DATABASE_URL=postgres://user:pass@localhost:5432/offgrid_test npm run test:db
```

`test:db` drops and recreates the `public` and `auth` schemas in the database you point it at. Use a throwaway database.

## Layout

```
src/core/            Framework-free domain logic (no React Native imports)
  modes/             ModeService, validation, limits, versions
  sessions/          Session state machine and SessionEngine
  activation/        ModeActivationService (NFC, REMOTE, SCHEDULE, SIMULATION)
  schedules/         ScheduleService, occurrences, timezone math, overlap detection
  strict/ emergency/ analytics/ permissions/ sync/
  enforcement/       EnforcementEngine interface + MockEnforcementEngine
  apps/              App catalog interface, categories, essential apps, mock catalog
src/platform/        Native engines, catalogs, AsyncStorage, Supabase backend
src/ui/              Theme, components, charts, wizard steps
src/app/             Expo Router screens
modules/offgrid-enforcement/   Local Expo module: Android (Kotlin) and iOS (Swift)
supabase/migrations/ Schema, policies, RPCs, template seed
tests/               Jest tests (tests/db needs PostgreSQL)
```
