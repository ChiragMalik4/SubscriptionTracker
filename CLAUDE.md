# SubTrack

Subscriptions tracker for Android and iOS (Android-first for development and testing).
Frontend-only with local persistence for now; backend, auth and cloud sync are a later phase.

@AGENTS.md

## Stack

- Expo SDK 58, React Native 0.88, React 19.3, TypeScript 6 (strict)
- Expo Router (file-based routes in `src/app/`, typed routes enabled)
- Styling: React Native `StyleSheet` only — no UI kits
- Testing: Jest 30 + `jest-expo`
- Package manager: npm

## Commands

```bash
npm start                # Expo dev server (scan QR with Expo Go on Android)
npm run typecheck        # tsc --noEmit
npm run lint             # expo lint (ESLint flat config)
npm run format           # prettier --write .
npm run test             # jest
npm run validate         # typecheck + lint + format:check + test — run before every commit
npx expo install <pkg>   # ALWAYS use for adding dependencies (SDK-compatible versions)
npx expo-doctor          # diagnose dependency/config issues
```

Windows: dev dependencies need the separator: `npx expo install <pkg> "--" --dev`.

## Architecture

Layered; dependencies point **downward only**:

| Layer    | Path                      | Responsibility                                                                              | May import                        |
| -------- | ------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------- |
| Routes   | `src/app/`                | Expo Router screens/layouts. Thin: read params, render a feature screen. No business logic. | everything below                  |
| Features | `src/features/<feature>/` | Feature UI (`components/`, `screens/`) and view logic (`hooks/`)                            | components, store, domain, config |
| UI kit   | `src/components/ui/`      | Reusable, domain-agnostic primitives                                                        | theme                             |
| State    | `src/store/`              | Zustand stores; actions call repositories                                                   | data, domain                      |
| Domain   | `src/domain/`             | Pure TypeScript types and business rules                                                    | **nothing** framework-related     |
| Data     | `src/data/`               | Storage adapters, repositories, persisted-data schemas, migrations                          | domain                            |
| Config   | `src/config/`             | App-wide constants/defaults                                                                 | domain (types only)               |

Rules (domain/data boundaries are enforced by ESLint `no-restricted-imports`):

- `domain/` is pure: no React, React Native, Expo, or I/O. This is where tests concentrate.
- UI never touches storage directly: UI → hook → store → repository → storage adapter.
- Storage (AsyncStorage) sits behind a repository interface so it can be swapped (SQLite, cloud) without touching UI.
- Non-route code never lives in `src/app/`.

### Current structure

Built incrementally — folders are created when the first real file needs them, never as empty scaffolding.

```
src/
├── app/                 # Expo Router
│   ├── _layout.tsx      # Root Stack
│   └── index.tsx        # Phase 0 placeholder (replaced by tabs in Phase 1)
├── config/
│   └── app.config.ts    # Currency (INR) and locale (en-IN) defaults
└── domain/
    └── money/           # Minor-unit money type + formatting
```

Planned additions: `features/`, `components/ui/`, `components/form/`, `store/`, `data/`, `theme/`, `lib/`, `test/`.

## Domain decisions

- **Money** is an integer in minor units (paise): `149900` = ₹1,499.00. Never use floats for money. Format with `formatMoney()` from `@/domain/money/money`.
- **Currency**: single app-wide currency, INR, locale `en-IN` (Indian digit grouping, e.g. ₹1,00,000.00). Read from `APP_CONFIG`, never hard-code. Multi-currency is out of scope until FX is designed.
- **Dates** (from Phase 2): store calendar dates as ISO `YYYY-MM-DD` strings, not timestamps.
- **Next payment date** (from Phase 2): derived from an anchor date + billing cycle, never stored (stored values go stale and drift at month ends).
- **Persisted data** (from Phase 2): versioned and validated on load; format changes require a migration.

## Conventions

- Components/screens: `PascalCase.tsx`. Hooks: `useCamelCase.ts`. Other modules: `camelCase.ts`.
  Types: `*.types.ts`. Zod schemas: `*.schema.ts`. Tests: colocated `*.test.ts(x)`.
- Named exports everywhere, except route files (Expo Router requires default exports).
- Imports via the `@/` alias (→ `src/`) across folders; relative imports only within the same folder.
- Type-only imports use inline `type` (`import { type Foo } from ...`) — enforced by ESLint.
- No `any` (lint error). Strict TS flags include `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
- Formatting is Prettier's job (single quotes, trailing commas, width 100, LF). Don't hand-format.
- Add a dependency only when the feature that needs it is being built; record notable ones here.

## Testing

- Unit-test all domain logic (pure functions, test-first where practical).
- Repositories/stores: Jest with mocked AsyncStorage (from Phase 2).
- Component tests: add `@testing-library/react-native` when the first component worth testing exists.
- Run on device: Expo Go on Android. Phase 6 (notifications) switches to a development build.

## Dependency notes

- `overrides.react-dom = 19.3.0` in `package.json`: expo-router's web tooling pulls `react-dom` transitively,
  whose latest patch requires a newer `react` than SDK 58 pins (19.3.0). The override keeps it aligned with
  `react`. Remove when upgrading the SDK if `npx expo install --check` is clean without it.

## Roadmap

- [x] Phase 0 — Project setup (Expo, Router, TS, ESLint, Prettier, Jest, Git, CLAUDE.md)
- [ ] Phase 1 — Foundation: theme tokens (light/dark), UI primitives, tab navigation shell
- [ ] Phase 2 — Domain & data: types, billing math, storage adapter, repositories, Zustand stores, migrations
- [ ] Phase 3 — Subscription CRUD: forms + validation, list, details, categories
- [ ] Phase 4 — Dashboard & insights: totals, upcoming payments, category breakdowns
- [ ] Phase 5 — Search, filter, sort
- [ ] Phase 6 — Reminders (expo-notifications, development build)
- [ ] Phase 7 — Settings: currency, theme, default reminder, JSON export/import, clear data
- [ ] Phase 8 — Polish & release prep: a11y, error boundary, icons/splash, EAS profiles
- [ ] Phase 9 — Backend, auth, cloud sync
