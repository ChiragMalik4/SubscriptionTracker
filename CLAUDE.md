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

| Layer    | Path                      | Responsibility                                                                              | May import                                    |
| -------- | ------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Routes   | `src/app/`                | Expo Router screens/layouts. Thin: read params, render a feature screen. No business logic. | everything below                              |
| Features | `src/features/<feature>/` | Feature UI (`components/`, `screens/`) and view logic (`hooks/`)                            | components, lib, store, domain, config, theme |
| Lib      | `src/lib/`                | Shared app helpers: formatters bound to currency/locale (`format.ts`), generic hooks        | domain, config (never features/UI/store)      |
| UI kit   | `src/components/ui/`      | Reusable, domain-agnostic primitives (`components/navigation/` holds the tab bar)           | theme                                         |
| Theme    | `src/theme/`              | Design tokens (DESIGN_SPEC.md), `ThemeProvider`, `useTheme` / `useThemedStyles`             | nothing app-specific                          |
| State    | `src/store/`              | Zustand stores; actions call repositories                                                   | data, domain                                  |
| Domain   | `src/domain/`             | Pure TypeScript types and business rules                                                    | **nothing** framework-related                 |
| Data     | `src/data/`               | Storage adapters, repositories, persisted-data schemas, migrations                          | domain                                        |
| Config   | `src/config/`             | App-wide constants/defaults                                                                 | domain (types only)                           |

Rules (domain/data/store/lib boundaries and storage access are enforced by ESLint `no-restricted-imports`):

- `domain/` is pure: no React, React Native, Expo, or I/O. This is where tests concentrate.
- UI never touches storage directly: UI → hook → store → repository → storage adapter.
- Storage (AsyncStorage) sits behind a repository interface so it can be swapped (SQLite, cloud) without touching UI.
  Only `src/data/storage/` may import `@react-native-async-storage/*`.
- Non-route code never lives in `src/app/`.

### Current structure

Built incrementally — folders are created when the first real file needs them, never as empty scaffolding.

```
src/
├── app/                    # Expo Router
│   ├── _layout.tsx         # Fonts + ThemeProvider + root Stack (themed native headers) + store hydration
│   ├── (tabs)/             # js-tabs: index (Home), subscriptions, insights, settings
│   └── subscription/       # new, [id]/index (details), [id]/edit — stack screens with native header
├── components/
│   ├── ui/                 # Text, Button, Card, Chip, ChoiceChips, TextField, DateField, ListItem,
│   │                       # EmptyState, LoadingState, ... (barrel: index.ts)
│   └── navigation/         # TabBar (custom bottom tab bar)
├── config/
│   └── app.config.ts       # Currency (INR) and locale (en-IN) defaults
├── lib/                    # format.ts (money, displayDate, monthLabel, relativeDays), hooks/useToday
├── data/
│   ├── storage/            # KeyValueStorage interface, AsyncStorage + in-memory adapters
│   ├── persistence/        # migrate(): versioned-data migration runner
│   └── subscriptions/      # Zod schema, migrations, repository (CRUD, recovery, write queue)
├── domain/
│   ├── money/              # Minor-unit money type + formatting
│   ├── date/               # IsoDate (YYYY-MM-DD) arithmetic: addDays/addMonths (month-end clamping), ...
│   ├── billing/            # Billing cycles, billing dates from an anchor, cost normalisation
│   └── subscription/       # Subscription types, statuses, categories, spending calculations
├── features/
│   ├── subscriptions/      # screens/ (list, add, details, edit), components/ (form, row), hooks/,
│   │                       # form/ (form Zod schema + validation), subscriptionList.ts, labels.ts
│   ├── home/               # screens/, components/ (StatCard), hooks/useDashboard, dashboard.ts (view model)
│   ├── insights/           # screens/, hooks/useInsights, insights.ts (ranges + view model)
│   └── settings/           # screens/
├── store/                  # subscriptionStore (factory, testable) + useSubscriptionStore (app instance)
├── test/                   # Test-only: fixtures, renderWithProviders
└── theme/                  # colors, spacing, shape (radius/elevation), typography, fonts, ThemeProvider
```

Planned additions: `components/form/`.

### Theme & UI rules

- Design source of truth: `docs/design/DESIGN_SPEC.md` (implementation) and `docs/design/subtrack-design-v1.png` (visual).
- Never hard-code colours, sizes or font styles in features: use `useTheme()` / `useThemedStyles(createStyles)`
  with `createStyles` defined at module scope, and the `Text` variants (`display`, `h1`–`h3`, `body`, `bodySmall`, `caption`).
- Icons: Ionicons only, through `<Icon>`; outline glyphs, filled for the selected tab.
- Appearance preference (System/Light/Dark) lives in `ThemeProvider` memory until Settings persistence (Phase 7).
- Trend pills use `ChangeBadge` (a fall is good for spending → success tone). Charts are the View-based
  `BarChart`/`ProgressBar`: no chart library.
- Tab screens use `<Screen>` defaults; stack screens (native header) use `edges={['left','right','bottom']}`,
  forms add `keyboardAvoiding` (behavior `padding` on both platforms: Android is edge-to-edge, so the window
  never resizes for the keyboard) plus `keyboardVerticalOffset={useHeaderHeight()}` under a native header — see
  `SubscriptionFormScreen`. Fields low in a form use `useScrollIntoViewOnFocus` to stay visible while typing.
  (`react-native-keyboard-controller` would be the fuller solution but is not in Expo Go.)
  Loading/empty/error/not-found states use `LoadingState` / `EmptyState`.
- `Button` variants: `primary`, `secondary`, `danger` (secondary styling, danger text — destructive actions).
- Destructive actions confirm with `Alert.alert` (Cancel + destructive button) before calling the store.

### Navigation

- The root layout provides a React Navigation theme built from our tokens (`toNavigationTheme`, via Expo
  Router's `ThemeProvider`) so default navigator surfaces (header card, screen content, iOS stack container)
  follow the app theme instead of the light `DefaultTheme`.
- The root Stack sits inside `NavigationBackdrop`, an opaque view in the theme background. On Android the native
  stack container is transparent (react-native-screens' `nativeContainerBackgroundColor` is iOS-only) and screen
  content can be momentarily absent mid-transition, so without it the white Android window shows through in dark
  mode. Don't remove it.
- Subscription screens live under `/subscription/...` (singular) so they never collide with the `/subscriptions` tab.
- Navigate with `useRouter()` (mockable in tests) and typed hrefs, e.g.
  `router.push({ pathname: '/subscription/[id]', params: { id } })`. Route files read params with
  `useLocalSearchParams` and pass them as props to the feature screen.
- Typed routes are generated into `.expo/types/router.d.ts` by `npx expo start` (not by `expo export`).
  After adding a route, run the dev server once before `npm run typecheck`.

## Domain decisions

- **Money** is an integer in minor units (paise): `149900` = ₹1,499.00. Never use floats for money. Format with `formatMoney()` from `@/domain/money/money`.
- **Currency**: single app-wide currency, INR, locale `en-IN` (Indian digit grouping, e.g. ₹1,00,000.00). Read from `APP_CONFIG`, never hard-code. Multi-currency is out of scope until FX is designed.
- **Dates**: calendar dates are ISO `YYYY-MM-DD` strings (`IsoDate`, `@/domain/date/isoDate`), with arithmetic on
  UTC calendar days so time zones/DST never shift them. `createdAt`/`updatedAt` are ISO timestamps (audit only).
  Domain functions take "today" as a parameter; only callers read the clock (`toIsoDate(new Date())`).
- **Billing**: cycles are `weekly | monthly | quarterly | yearly`. The n-th billing date is always computed from the
  `anchorDate` (`billingDateAt`), never by stepping from the previous date, so month-end anchors don't drift
  (Jan 31 → Feb 28 → Mar 31) and a Feb 29 yearly anchor bills Feb 28 in common years. A charge due today is "next".
- **Next payment date**: derived via `nextBillingDate(anchor, cycle, today)`, never stored.
- **Cost normalisation**: weekly = 52 periods/year. Totals sum exact yearly costs (integers) and round once
  (`recurringSpend`); `normalizeCost` rounds a single subscription to whole paise.
- **Spending**: only `active` subscriptions count (recurring spend, category breakdown, charges in a range,
  upcoming renewals). Statuses: `active | cancelled`. Categories: fixed list in `domain/subscription/subscription.ts`.
- **Persisted data**: one JSON envelope per collection `{ version, subscriptions }` under `subtrack/subscriptions`.
  Every record is validated with Zod on load and before every write. Format changes bump
  `SUBSCRIPTIONS_DATA_VERSION` and add a step in `subscriptionMigrations` (keyed by the version it upgrades from).
- **Corrupt data is never silently destroyed**: an unreadable blob or invalid records are copied to
  `subtrack/subscriptions/backup` and reported as `loadIssues`; valid records are kept. Data from a newer app
  version (`UnsupportedDataVersionError`) is neither read nor overwritten.
- **Form input**: amounts are typed in rupees and converted with `parseMoneyInput` (string maths, no floats;
  accepts `1,499.50` / `₹649`, max 2 decimals) and shown for editing with `formatMoneyInput`. The form requires
  an amount above ₹0 (persistence allows 0). Form validation lives in
  `features/subscriptions/form/subscriptionForm.schema.ts`; the persisted-record schema stays in `data/`.
  Shared limits (`SUBSCRIPTION_NAME_MAX_LENGTH`, `SUBSCRIPTION_NOTES_MAX_LENGTH`) live in the domain.
- **Notes**: forms always submit `notes` as a string; an empty string clears stored notes.
- **Display**: dates via `formatIsoDate(date, locale)` ("7 Apr 2026"), months via `formatIsoMonth`; native pickers
  convert with `toLocalDate` / `toIsoDate`. `@/lib/format` binds currency/locale (`money`, `displayDate`,
  `monthLabel`, `relativeDays`); `features/subscriptions/labels.ts` keeps subscription labels and choice lists.
- **Today**: `useToday()` (`@/lib/hooks`) rolls over at local midnight and re-reads on app foreground. Screen
  tests mock it (`jest.mock('@/lib/hooks/useToday', ...)`) for deterministic dates.
- **Two spending measures — never mix them**: _normalised_ spend (`recurringSpend`: "Your monthly spend", a
  smoothed average across cycles) and _actual charges_ on billing dates (`chargesInRange`, `monthlyCharges`,
  `chargesByCategory`: bars, month-over-month badge, Insights totals and categories). Percent changes come from
  `percentChange` (null when the previous value is 0 → no badge); category shares are never computed on a zero
  total.
- **Date ranges** are whole calendar months ending with and **including the current month** (1st to last day,
  so charges still due later this month count): `monthSpan(today, n)`. Insights ranges: This month (1),
  3 months (3), 12 months (12). Comparisons use the same number of whole months immediately before
  (`rangePeriods`). Home compares this calendar month with the previous one.
- **Historical data is reconstructed, not recorded**: past charges are recomputed from today's records. There is
  no `cancelledAt` or price history, so a cancelled subscription vanishes from past months, an edited amount or
  anchor rewrites past months, and nothing before a subscription's anchor date is counted. A real history needs
  a `cancelledAt` / price-change record (data-version migration) — out of scope until then.
- **Hydration**: `useHydrateSubscriptions()` in the root layout loads saved subscriptions once at startup.
- **Store**: mutations are pessimistic (persist, then update state) and reject with the error also kept in
  `error`. Tests create isolated stores with `createSubscriptionStore(repository)` + in-memory storage.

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
- Repositories/stores: Jest with `createMemoryKeyValueStorage()`; the AsyncStorage adapter is tested against the
  package's official mock. Shared builders live in `src/test/`.
- Component tests: `@testing-library/react-native` v14 (`render`/`fireEvent` are **async** — always `await`).
  Render through `renderWithProviders` (`src/test/render.tsx`). Mock `expo-router` (`useRouter`, `Stack.Screen`),
  `@react-native-community/datetimepicker`, and AsyncStorage (official mock) per test file. Screens using the app
  store reset it with `subscriptionStore.setState(...)` in `beforeEach`.
- Persistence across restarts: `src/store/persistence.test.ts` builds two stores over the same mocked storage.
- Run on device: Expo Go on Android. Phase 6 (notifications) switches to a development build.

## Dependency notes

- `overrides.react-dom = 19.3.0` in `package.json`: expo-router's web tooling pulls `react-dom` transitively,
  whose latest patch requires a newer `react` than SDK 58 pins (19.3.0). The override keeps it aligned with
  `react`. Remove when upgrading the SDK if `npx expo install --check` is clean without it.
- Tabs use `expo-router/js-tabs` (the `Tabs` export from `expo-router` is deprecated in SDK 58) with a custom `tabBar`.
- `@expo-google-fonts/inter` + `expo-font`: Inter 400/500/600/700 loaded at runtime via `useFonts`, one family per
  weight (`Inter_600SemiBold` etc.); typography falls back to system fonts if loading fails.
- `@expo/vector-icons`: Ionicons, the single icon family.
- `@react-native-async-storage/async-storage` (2.2.0, SDK-pinned, included in Expo Go): device key-value storage.
- `zod` (v4): persisted-record validation (`z.int()`, `z.iso.datetime()`). Phase 3 forms can reuse it.
- `@react-native-community/datetimepicker` (9.x, in Expo Go): date selection via `DateField` — Android opens the
  native dialog (`DateTimePickerAndroid.open`), iOS shows an inline calendar.
- `expo-asset`: required at runtime by `expo-font`; installed directly because npm nested it under `expo/`, where
  Jest could not resolve it.
- `@testing-library/react-native` (dev, v14) with its `test-renderer` peer.
- `zustand` (v5): state. Stores are built with `createStore` from `zustand/vanilla` and read via `useStore`.

## Roadmap

- [x] Phase 0 — Project setup (Expo, Router, TS, ESLint, Prettier, Jest, Git, CLAUDE.md)
- [ ] Phase 1 — Foundation: theme tokens (light/dark), UI primitives, tab navigation shell
- [ ] Phase 2 — Domain & data: types, billing math, storage adapter, repositories, Zustand stores, migrations
- [ ] Phase 3 — Subscription CRUD: forms + validation, list, details, categories
- [x] Phase 4 — Dashboard & insights: totals, upcoming payments, category breakdowns
- [ ] Phase 5 — Search, filter, sort
- [ ] Phase 6 — Reminders (expo-notifications, development build)
- [ ] Phase 7 — Settings: currency, theme, default reminder, JSON export/import, clear data
- [ ] Phase 8 — Polish & release prep: a11y, error boundary, icons/splash, EAS profiles
- [ ] Phase 9 — Backend, auth, cloud sync
