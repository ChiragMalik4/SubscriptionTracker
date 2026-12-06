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
eas build -p android --profile development   # development build (EAS cloud, needs `eas login`)
```

Windows: dev dependencies need the separator: `npx expo install <pkg> "--" --dev`.

## Architecture

Layered; dependencies point **downward only**:

| Layer         | Path                      | Responsibility                                                                              | May import                                                   |
| ------------- | ------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Routes        | `src/app/`                | Expo Router screens/layouts. Thin: read params, render a feature screen. No business logic. | everything below                                             |
| Features      | `src/features/<feature>/` | Feature UI (`components/`, `screens/`) and view logic (`hooks/`)                            | components, lib, store, notifications, domain, config, theme |
| Lib           | `src/lib/`                | Shared app helpers: formatters bound to currency/locale (`format.ts`), generic hooks        | domain, config (never features/UI/store)                     |
| UI kit        | `src/components/ui/`      | Reusable, domain-agnostic primitives (`components/navigation/` holds the tab bar)           | theme                                                        |
| Theme         | `src/theme/`              | Design tokens (DESIGN_SPEC.md), `ThemeProvider`, `useTheme` / `useThemedStyles`             | nothing app-specific                                         |
| Notifications | `src/notifications/`      | Local notifications: reminder scheduling + sync, permission, tap handling (hooks)           | store, lib, domain, config (never UI)                        |
| State         | `src/store/`              | Zustand stores; actions call repositories                                                   | data, domain                                                 |
| Domain        | `src/domain/`             | Pure TypeScript types and business rules                                                    | **nothing** framework-related                                |
| Data          | `src/data/`               | Storage adapters, repositories, persisted-data schemas, migrations                          | domain                                                       |
| Config        | `src/config/`             | App-wide constants/defaults                                                                 | domain (types only)                                          |

Rules (domain/data/store/lib boundaries and storage access are enforced by ESLint `no-restricted-imports`):

- `domain/` is pure: no React, React Native, Expo, or I/O. This is where tests concentrate.
- UI never touches storage directly: UI → hook → store → repository → storage adapter.
- Storage (AsyncStorage) sits behind a repository interface so it can be swapped (SQLite, cloud) without touching UI.
  Only `src/data/storage/` may import `@react-native-async-storage/*`.
- Only `src/notifications/` may import `expo-notifications`; domain, data, lib and store never import the notifications
  layer.
- Non-route code never lives in `src/app/`.

### Current structure

Built incrementally — folders are created when the first real file needs them, never as empty scaffolding.

```
src/
├── app/                    # Expo Router
│   ├── _layout.tsx         # Fonts + ThemeProvider + root Stack (themed native headers) + store hydration
│   ├── (tabs)/             # js-tabs: index (Home), subscriptions, insights, settings
│   └── subscription/       # new, [id]/index (details), [id]/edit, [id]/payment — stack screens (native header)
├── components/
│   ├── ui/                 # Text, Button, Card, Chip, ChoiceChips, TextField, DateField, ListItem,
│   │                       # EmptyState, LoadingState, ... (barrel: index.ts)
│   └── navigation/         # TabBar (custom bottom tab bar)
├── config/
│   └── app.config.ts       # Currency (INR) and locale (en-IN) defaults
├── lib/                    # format.ts (money, displayDate, displayPeriod, monthLabel, relativeDays), hooks/useToday
├── data/
│   ├── storage/            # KeyValueStorage interface, AsyncStorage + in-memory adapters
│   ├── persistence/        # migrate(): versioned-data migration runner
│   ├── payments/           # Payment record Zod schema
│   └── subscriptions/      # Zod schema, migrations, repository (subscriptions + payments, recovery, write queue)
├── domain/
│   ├── money/              # Minor-unit money type + formatting
│   ├── date/               # IsoDate (YYYY-MM-DD) arithmetic: addDays/addMonths (month-end clamping), ...
│   ├── billing/            # Billing cycles, billing dates from an anchor, cost normalisation
│   ├── subscription/       # Subscription types, statuses, categories, schedule-based spending maths
│   ├── payment/            # Payment types, schedule (next due, expected, duplicate rules), paid spending
│   └── reminder/           # Reminder planning: reminderFor / planReminders (timing, skips, cap)
├── features/
│   ├── subscriptions/      # screens/ (list, add, details, edit, record payment), components/ (form, row),
│   │                       # hooks/, form/ (subscription + payment form schemas), labels.ts,
│   │                       # subscriptionList.ts (search/filter/sort view model)
│   ├── home/               # screens/, components/ (StatCard), hooks/useDashboard, dashboard.ts (view model)
│   ├── insights/           # screens/, hooks/useInsights, insights.ts (ranges + view model)
│   └── settings/           # screens/
├── notifications/          # reminderRequests (text, data, signature), reminderScheduler (expo adapter),
│                           # syncReminders, reminderPermission (store), notificationSetup (channel, handler),
│                           # useReminderSync, useReminderResponses
├── store/                  # subscriptionStore (factory, testable) + useSubscriptionStore (app instance)
├── test/                   # Test-only: fixtures, renderWithProviders, expoNotificationsMock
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
- Destructive actions confirm with `Alert.alert` (dismiss + destructive button) before calling the store. The
  dismiss button is "Cancel", except where that would be ambiguous ("Keep subscription" when cancelling one).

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
- **Payments** (`domain/payment`): recorded manually — no automatic detection or integrations. A `Payment` references
  `subscriptionId` and a `dueDate` (a billing occurrence on the schedule) and snapshots `amount`, `subscriptionName`
  and `category`, so editing or cancelling a subscription never rewrites history. **Deleting** a subscription
  permanently deletes all its payments (paid and failed) in the same envelope write (`remove`), so Insights stop
  counting them; to keep history, cancel instead. **Cancelling** (details screen, active subscriptions only, after
  confirmation) is `updateSubscription(id, { status: 'cancelled' })`: payments are untouched and keep counting as
  history; a cancelled subscription has no next due date and cannot record new payments. Payments without a loaded
  subscription (left by deletions before this rule, or belonging to a subscription record that failed validation) are
  hidden on load but **never deleted automatically** — a load can't tell the two apart; payments leave storage only
  via `remove` / `removePayment`. New ids never reuse a hidden payment's `subscriptionId`. Outcome is a union:
  `paid` carries `paidOn` (money moved); `failed` carries `attemptedOn` only and never counts as spending. Rules
  (`checkPayment`, enforced by the repository inside its write queue, so concurrent writes can't race): `dueDate`
  must be on the schedule, the date can't be after today, and an occurrence has at most one `paid` payment (failed
  attempts may repeat). Mistakes are corrected by deleting and re-recording.
- **Next due date** (`nextDueDate`, derived, never stored): the first occurrence after the latest **paid** occurrence,
  never before `paymentsTrackedFrom`; missed occurrences are forgiven once a later one is paid. Overdue = before today.
  `expectedPayments` lists exactly that one occurrence per active subscription — never a backlog. Recording payments
  offers `payableOccurrences` (next due → current-or-next occurrence, capped at 6).
- **`paymentsTrackedFrom`** (system field, not in `SubscriptionInput`): new subscriptions start at the current
  billing period's occurrence (`initialOccurrence`: latest occurrence ≤ today, or the anchor if it is in the future).
  The add form asks "Initial payment: Paid / Not paid yet" (no default — nothing is assumed); "Paid" saves the
  subscription and a payment for that occurrence atomically (`createWithPayment`). Edits keep the value.
- **Cost normalisation**: weekly = 52 periods/year. Totals sum exact yearly costs (integers) and round once
  (`recurringSpend`); `normalizeCost` rounds a single subscription to whole paise.
- **Spending**: normalised spend and schedule-based maths (`recurringSpend`, `chargesInRange`, ...) count only `active`
  subscriptions. Statuses: `active | cancelled`. Categories: fixed list in `domain/subscription/subscription.ts`.
- **Persisted data**: one JSON envelope `{ version: 2, subscriptions, payments }` under `subtrack/subscriptions`, so a
  subscription and its initial payment are written atomically. Every record is validated with Zod on load and before
  every write. Format changes bump
  `SUBSCRIPTIONS_DATA_VERSION` and add a step in `createSubscriptionMigrations({ today })` (keyed by the version it
  upgrades from). When a load upgrades data, the repository copies the raw old data to
  `subtrack/subscriptions/backup-v<from>` and then persists the upgraded envelope once (so date-dependent steps
  aren't recomputed each launch). **v1 → v2**: adds `payments: []` and sets each subscription's
  `paymentsTrackedFrom` to its next upcoming billing date (today counts) — no history is invented or backfilled, and
  nothing is overdue right after upgrading. A tampered envelope with two `paid` payments for one occurrence keeps the
  first and reports the rest as invalid records.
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
- **Three measures — never mix them**: _normalised_ spend (`recurringSpend`: "Your monthly spend", a smoothed average
  across cycles); _history_ = successful payments by `paidOn` with snapshot amount/category (`paidInRange`,
  `monthlyPaid`, `paidByCategory`: bars, month-over-month badge, Insights totals and categories); and _expected_ =
  next unpaid occurrences at the current price (Home upcoming list, Insights "still expected by …"). Schedule-based
  `chargesInRange` / `monthlyCharges` / `chargesByCategory` / `upcomingRenewals` are forecast maths, not history.
  Percent changes come from `percentChange` (null when the previous value is 0 → no badge); category shares are
  never computed on a zero total.
- **Date ranges** are **period-to-date** (`periodsToDate(today, n)`): from the 1st of the first of n calendar months
  (ending with the current month) to today, compared with the same span n months earlier, its end clamped to
  shorter months (31 Mar → 28 Feb). Insights ranges: This month (1), 3 months (3), 12 months (12); Home uses 1.
- **History limits**: history exists only from when payments are recorded — upgraded data starts empty and nothing
  is backfilled, so totals before the user starts recording are ₹0. Subscription status changes (cancellation
  dates) and price changes aren't recorded themselves; payments carry the amounts that matter for spending.
- **Subscription list** (`features/subscriptions/subscriptionList.ts`, `buildSubscriptionList`): a `ListQuery`
  (`search`, `status`, `category`, `sort`) held in `SubscriptionsScreen` local state — not in the store and not
  persisted (a saved sort preference belongs to Phase 7) — and applied in one `useMemo`. Search matches the name only,
  as a substring ignoring case, accents and extra whitespace (`normalizeSearchText`). Status and category are
  single-select. Sorts have a fixed direction: **Next payment** (default) — soonest `nextDueDate` first, so overdue
  leads; rows without one (cancelled subscriptions) go last; **Name** A–Z (`Intl.Collator`, base sensitivity, numeric);
  **Price** — highest `yearlyCost` first so cycles compare fairly. Name and Price mix statuses; every sort breaks
  ties by name, then id. Counts are dynamic: status counts within search + category, category counts within
  search + status. Category options come from **all** subscriptions (never from the filtered rows) plus the selected
  one, so they don't disappear while filtering. Next due dates are computed once per row, not per comparison. UI:
  the header search button opens a search field (× closes and clears it); the Filters button opens a panel with
  Category / Sort `ChoiceChips` (options may carry a `count`); with the panel closed, non-default choices show as a
  summary with Reset. No matches → `EmptyState` "No matching subscriptions" with `noResultsMessage` and "Clear
  filters" (resets search, status and category; keeps the sort).
- **Reminders** (local notifications only — no push, no backend): one reminder per **active** subscription for
  its `nextDueDate`, `APP_CONFIG.reminders` = 1 day before at 9:00 local time (user-configurable in Phase 7).
  `reminderFor` skips cancelled subscriptions (no next due), **overdue** payments, and reminders whose time is not
  after now; `planReminders` keeps the **50 soonest** (iOS allows 64 pending). Text never includes the amount
  (lock screen): "Netflix renews tomorrow" / "Payment due 7 Jan 2026. Tap to view or record it."
  **Sync, not hooks into mutations**: `useReminderSync()` (root layout) rebuilds the plan from store state and
  `reconcileReminders` makes the OS schedule match it whenever subscriptions, payments, the date, the permission or the
  foreground state change — so edits, payments, cancel, delete and restarts are all covered, and a second run is a
  no-op. Our notifications carry `content.data = { kind: 'payment-reminder', subscriptionId, signature }` (signature =
  due date, fire time and text); matching is by `subscriptionId + signature`, stale and duplicate ones are cancelled by
  the **native id** that `scheduleNotificationAsync` returned (custom identifiers are never relied on), and other
  notifications are never touched. Runs are serialised; queued plans collapse into the latest. Before data loads or
  when loading failed the schedule is left alone; without permission our reminders are cleared. Android
  re-registers scheduled notifications after reboot (library); a force-stop clears them until the next launch,
  when the sync restores them. Delivery is best-effort (no exact-alarm permission), so Doze can delay it.
- **Notification permission**: `reminderPermissionStore` maps the OS state to `granted | undetermined | denied |
blocked` (provisional iOS counts as granted), re-read on start and on foreground. The OS prompt is shown once
  automatically, after an active subscription is saved (`askForRemindersIfUndetermined`; never re-prompts after a
  refusal), and from "Turn on reminders" on the details screen; when blocked, "Open settings". The Android channel
  `payment-reminders` (importance DEFAULT — fixed once created) is created before any prompt (Android 13+ shows none
  without a channel). Tapping a reminder pushes `/subscription/[id]` over the tabs (`useReminderResponses`, cold start
  via `getLastNotificationResponse`, each response handled once).
- **Hydration**: `useHydrateSubscriptions()` in the root layout loads saved subscriptions and payments once at
  startup.
- **Store**: holds `subscriptions` and `payments` (`addSubscription(input, initialPayment?)`, `recordPayment`,
  `removePayment`; `removeSubscription` also drops the subscription's payments). Mutations are pessimistic (persist,
  then update state) and reject with the error also kept in `error`. Tests create isolated stores with
  `createSubscriptionStore(repository)` + in-memory storage.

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
- Repositories/stores: Jest with `createMemoryKeyValueStorage()` (fixtures: `subscriptionFixtures`, `paymentFixtures`); the AsyncStorage adapter is tested against the
  package's official mock. Shared builders live in `src/test/`.
- Component tests: `@testing-library/react-native` v14 (`render`/`fireEvent` are **async** — always `await`).
  Render through `renderWithProviders` (`src/test/render.tsx`). Mock `expo-router` (`useRouter`, `Stack.Screen`),
  `@react-native-community/datetimepicker`, and AsyncStorage (official mock) per test file. Screens using the app
  store reset it with `subscriptionStore.setState(...)` in `beforeEach`.
- Persistence across restarts: `src/store/persistence.test.ts` builds two stores over the same mocked storage.
- `expo-notifications` is mocked for every test by `__mocks__/expo-notifications.ts` (re-exports
  `src/test/expoNotificationsMock.ts`); drive it with `notificationsMock` (`reset`, `setPermission`, `scheduled`,
  `setLaunchResponse`, `tap`, ...). Tests that use the reminder permission reset `reminderPermissionStore`.
- Run on device: Expo Go on Android for ordinary UI work (local notifications work there too); the **development
  build** is the reference for notification testing (delivery, channel, icon, taps from a killed app, reboot).
  Phase 6 status on an Android device (EAS development build): the implementation and the notification
  infrastructure (permission prompt, `payment-reminders` channel, local delivery, icon) are verified; **pending**
  end-to-end checks: a real billing reminder firing at its scheduled time, and tapping it opening the subscription's
  details (warm and cold start).

## Dependency notes

- `overrides.react-dom = 19.3.0` in `package.json`: expo-router's web tooling pulls `react-dom` transitively,
  whose latest patch requires a newer `react` than SDK 58 pins (19.3.0). The override keeps it aligned with
  `react`. Remove when upgrading the SDK if `npx expo install --check` is clean without it.
- Tabs use `expo-router/js-tabs` (the `Tabs` export from `expo-router` is deprecated in SDK 58) with a custom `tabBar`.
- `@expo-google-fonts/inter` + `expo-font`: Inter 400/500/600/700 loaded at runtime via `useFonts`, one family per
  weight (`Inter_600SemiBold` etc.); typography falls back to system fonts if loading fails.
- `@expo/vector-icons`: Ionicons, the single icon family.
- `@react-native-async-storage/async-storage` (2.2.0, SDK-pinned, included in Expo Go): device key-value storage.
- `zod` (v4): persisted-record validation (`z.int()`, `z.iso.datetime()`) and subscription/payment form validation.
- `@react-native-community/datetimepicker` (9.x, in Expo Go): date selection via `DateField` — Android opens the
  native dialog (`DateTimePickerAndroid.open`), iOS shows an inline calendar.
- `expo-asset`: required at runtime by `expo-font`; installed directly because npm nested it under `expo/`, where
  Jest could not resolve it.
- `@testing-library/react-native` (dev, v14) with its `test-renderer` peer.
- `expo-notifications` (~58.1): local reminders. Config plugin in `app.json` (white 96 px `notification-icon.png`,
  primary tint, `enableRemoteNotifications: false`). Import enums by name (`import { AndroidImportance } ...`):
  eslint-plugin-import's namespace check can't follow them.
- `expo-dev-client` (~58.0) + `eas.json` `development` profile (internal APK). App ids: `com.chiragmalik.subtrack`
  (Android package and iOS bundle identifier — permanent once published).
- `zustand` (v5): state. Stores are built with `createStore` from `zustand/vanilla` and read via `useStore`.

## Roadmap

- [x] Phase 0 — Project setup (Expo, Router, TS, ESLint, Prettier, Jest, Git, CLAUDE.md)
- [x] Phase 1 — Foundation: theme tokens (light/dark), UI primitives, tab navigation shell
- [x] Phase 2 — Domain & data: types, billing math, storage adapter, repositories, Zustand stores, migrations
- [x] Phase 3 — Subscription CRUD: forms + validation, list, details, categories
- [x] Phase 4 — Dashboard & insights: totals, upcoming payments, category breakdowns
- [x] Phase 4.1 — Manual payment tracking, payment history, Insights integration, cancellation and deletion behaviour
- [x] Phase 5 — Search, filter, sort
- [x] Phase 6 — Reminders (expo-notifications, development build) — implementation and Android notification
      infrastructure verified on device; billing-reminder delivery and tap → subscription details still pending
      end-to-end device verification (see Testing)
- [ ] Phase 7 — Settings: currency, theme, default reminder, JSON export/import, clear data
- [ ] Phase 8 — Polish & release prep: a11y, error boundary, icons/splash, EAS profiles
- [ ] Phase 9 — Backend, auth, cloud sync
