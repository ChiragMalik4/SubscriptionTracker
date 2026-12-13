# SubTrack

Subscriptions tracker for Android and iOS (Android-first for development and testing).
Frontend-only with local persistence for now; backend, auth and cloud sync are a later phase. The only network
access is fetching exchange rates (Frankfurter).

@AGENTS.md

## Stack

- Expo SDK 58, React Native 0.88, React 19.3, TypeScript 6 (strict)
- Expo Router (file-based routes in `src/app/`, typed routes enabled)
- Styling: React Native `StyleSheet` only — no UI kits
- Testing: Jest 30 + `jest-expo`
- Package manager: npm; Node `^22.13.0 || ^24.3.0 || >=26.0.0` (`engines` in `package.json`, as React Native requires)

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
eas build -p android --profile preview       # preview build: installable release APK, no dev client
eas build -p android --profile production    # store build: signed .aab, versionCode auto-incremented
eas submit -p android --profile production --id <build-id>   # upload that .aab as a DRAFT production release
```

Windows: dev dependencies need the separator: `npx expo install <pkg> "--" --dev`.

## Licence & CI

- **Licence**: MIT (`LICENSE`, copyright 2026 Chirag Malik).
- **CI**: GitHub Actions, `.github/workflows/ci.yml`. Runs on every push to `main` and on pull requests targeting
  `main`: Node 24 on Ubuntu with the npm cache, `npm ci`, then `npm run validate` (type check, lint, formatting, tests).
  The token is read-only (`contents: read`), no secrets are used, and the only actions are GitHub's own `checkout`
  and `setup-node`. It doesn't build, deploy or publish anything. Keep its Node version within `engines`.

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
| Data          | `src/data/`               | Storage adapters, repositories, persisted-data schemas, migrations, exchange-rate client    | domain                                                       |
| Config        | `src/config/`             | App-wide constants/defaults                                                                 | domain (types only)                                          |

Rules (domain/data/store/lib boundaries and storage access are enforced by ESLint `no-restricted-imports`):

- `domain/` is pure: no React, React Native, Expo, or I/O. This is where tests concentrate.
- UI never touches storage directly: UI → hook → store → repository → storage adapter.
- Storage (AsyncStorage) sits behind a repository interface so it can be swapped (SQLite, cloud) without touching UI.
  Only `src/data/storage/` may import `@react-native-async-storage/*`.
- Only `src/notifications/` may import `expo-notifications`; domain, data, lib and store never import the notifications
  layer.
- Only `src/features/settings/backupFiles.ts` may import `expo-file-system`, `expo-document-picker` and
  `expo-sharing` (lint-enforced); flows that span stores (`store/dataManagement.ts`) get file text from it.
- Only `src/data/exchangeRates/frankfurterClient.ts` may make network requests: `fetch`, `XMLHttpRequest`,
  `WebSocket` and `EventSource` (also via `globalThis`/`window`/`global`/`self`) are lint errors everywhere else.
- Non-route code never lives in `src/app/`.

### Current structure

Built incrementally — folders are created when the first real file needs them, never as empty scaffolding.

```
src/
├── app/                    # Expo Router
│   ├── _layout.tsx         # Fonts + ThemeProvider + root Stack (themed native headers) + store hydration
│   │                       # + root ErrorBoundary export + native splash hold/hide
│   ├── +not-found.tsx      # Unknown routes / deep links → NotFoundScreen
│   ├── (tabs)/             # js-tabs: index (Home), subscriptions, insights, settings
│   └── subscription/       # new, [id]/index (details), [id]/edit, [id]/payment — stack screens (native header)
├── components/
│   ├── ui/                 # Text, Button, Card, Chip, ChoiceChips, TextField, DateField, ListItem,
│   │                       # EmptyState, LoadingState, ... (barrel: index.ts)
│   └── navigation/         # TabBar (custom bottom tab bar)
├── config/
│   └── app.config.ts       # APP_CONFIG (date locale en-IN, reminder time 9:00) + DEFAULT_SETTINGS
├── lib/                    # format.ts (money, originalMoney/moneyIn/symbolIn, totalText, excludedNote, ratesNote,
│                           # displayDate, displayPeriod, monthLabel, relativeDays, timeOfDay), hooks/useToday,
│                           # navigation.ts (singleParam route-param guard, goBackOrHome)
├── data/
│   ├── storage/            # KeyValueStorage interface, AsyncStorage + in-memory adapters
│   ├── persistence/        # migrate(): versioned-data migration runner
│   ├── payments/           # Payment record Zod schema
│   ├── subscriptions/      # Zod schema, migrations, repository (subscriptions + payments, recovery, write queue,
│   │                       # export snapshot, replace all, clear all), dataset.ts (strict whole-dataset check)
│   ├── settings/           # Settings schema (per-field) + repository (recovery, newer-version protection)
│   ├── exchangeRates/      # frankfurterClient (the only network access; response validation), exchangeRateCache
│   └── backup/             # Backup file format: serializeBackup / parseBackup (all-or-nothing validation)
├── domain/
│   ├── money/              # Minor-unit money type, supported currencies, formatting, symbols, input parsing;
│   │                       # exchange.ts (rate tables, per-currency totals, convertTotals)
│   ├── settings/           # AppSettings (currency, theme, reminder lead time), reminderTiming
│   ├── date/               # IsoDate (YYYY-MM-DD) arithmetic: addDays/addMonths (month-end clamping), ...
│   ├── billing/            # Billing cycles, billing dates from an anchor, cost normalisation
│   ├── subscription/       # Subscription types, statuses, categories, schedule-based spending maths
│   ├── payment/            # Payment types, schedule (next due, expected, duplicate rules), paid spending,
│   │                       # payment records per period (paymentsBetween)
│   └── reminder/           # Reminder planning: reminderFor / planReminders (timing, skips, cap)
├── features/
│   ├── subscriptions/      # screens/ (list, add, details, edit, record payment), components/ (form, row),
│   │                       # hooks/, form/ (subscription + payment form schemas), labels.ts,
│   │                       # subscriptionList.ts (search/filter/sort view model)
│   ├── home/               # screens/, components/ (StatCard), hooks/useDashboard, dashboard.ts (view model)
│   ├── insights/           # screens/, hooks/ (useInsights, useMonthHistory), insights.ts (ranges + view model),
│   │                       # monthHistory.ts (month view model), components/ (MonthInsights, RangeInsights,
│   │                       # MonthNavigator, SpendSummaryCard, CategoryBreakdown, PaymentRecordList, TrendCard)
│   ├── settings/           # screens/, components/ (Appearance, Currency, Reminder rows, SettingChoices, notice),
│                           # hooks/ (useSaveSettings, useDataManagement), backupFiles.ts (file/picker/share adapter)
│   └── errors/             # screens/ErrorFallbackScreen (root error boundary UI), screens/NotFoundScreen
├── notifications/          # reminderRequests (text, data, signature), reminderScheduler (expo adapter),
│                           # syncReminders, appReminders (shared sync + clearReminderNotifications),
│                           # reminderPermission (store), notificationSetup (channel, handler),
│                           # useReminderSync, useReminderResponses
├── store/                  # subscriptionStore / settingsStore / exchangeRateStore (factories, testable) +
│                           # useSubscriptionStore / useSettingsStore / useExchangeRateStore (app instances; rate sync,
│                           # useConversion), dataManagement (export, import, clear all)
├── test/                   # Test-only: fixtures, renderWithProviders, expoNotificationsMock,
│                           # rootLayout.test.tsx (start-up order; kept out of src/app/)
└── theme/                  # colors, spacing, shape (radius/elevation), typography, fonts, ThemeProvider
```

Planned additions: `components/form/`.

### Theme & UI rules

- Design source of truth: `docs/design/DESIGN_SPEC.md` (implementation) and `docs/design/subtrack-design-v1.png` (visual).
- Never hard-code colours, sizes or font styles in features: use `useTheme()` / `useThemedStyles(createStyles)`
  with `createStyles` defined at module scope, and the `Text` variants (`display`, `h1`–`h3`, `body`, `bodySmall`, `caption`).
- Icons: Ionicons only, through `<Icon>`; outline glyphs, filled for the selected tab.
- **App icon & splash** (Phase 8B): the approved concept is `assets/branding/subtrack-icon-source.png` (calendar +
  circular renewal arrows, white on a lavender→purple diagonal gradient). It is a **retained branding asset**: kept
  in the repository (version-controlled) as the source of truth for every icon and splash asset, but not referenced
  by `app.json` or code, so it is never bundled into the app. Don't delete, resize or re-export it. It is a
  reference only — its white canvas, drop shadow and rounded plate are **not** part of any launcher asset. The
  shipped assets were derived from it, not redrawn: the white symbol was extracted as an anti-aliased alpha mask
  and the plate's gradient fitted by least squares (top-left ≈ `#D790FF` → centre `#9559E2` → bottom-right `#5321B9`), keeping the approved proportion
  (symbol width = 64.3% of the plate) and its optical position (slightly above centre). All 1024 × 1024:
  `assets/icon.png` (full-bleed gradient + white symbol, opaque — iOS and legacy Android apply their own mask);
  `android-icon-foreground.png` (white symbol on transparency, sized to 64.3% of the 72 dp visible area; its
  farthest pixel is 258 px from the centre, inside the 313 px 66 dp safe circle); `android-icon-background.png`
  (gradient only, same size as the foreground, as Expo requires; `backgroundColor` `#9559E2` is the fallback);
  `android-icon-monochrome.png` (same geometry as the foreground, white on transparency — Android 13+ tints it);
  `splash-icon.png` (same geometry; fits the Android 12+ splash icon circle). Re-derive them from the source rather
  than editing them by hand. `favicon.png` (web, unused) and `notification-icon.png` (Phase 6) are unchanged.
  Splash (`expo-splash-screen` plugin): white symbol, `imageWidth` 200, background `#8B5CF6` (light primary) and
  `#2E1065` (deep violet) in dark mode.
- Appearance preference (System/Light/Dark) is the saved `theme` setting: the root layout passes it to
  `ThemeProvider` (controlled `preference`); without that prop (tests) the provider keeps it in local state.
  Settings rows change it through the settings store, not `setPreference`.
- Trend pills use `ChangeBadge` (a fall is good for spending → success tone). Charts are the View-based
  `BarChart`/`ProgressBar`: no chart library.
- Tab screens use `<Screen>` defaults; stack screens (native header) use `edges={['left','right','bottom']}`,
  forms add `keyboardAvoiding` (behavior `padding` on both platforms: Android is edge-to-edge, so the window
  never resizes for the keyboard) plus `keyboardVerticalOffset={useHeaderHeight()}` under a native header — see
  `SubscriptionFormScreen`. Fields low in a form use `useScrollIntoViewOnFocus` to stay visible while typing.
  (`react-native-keyboard-controller` would be the fuller solution but is not in Expo Go.)
  Loading/empty/error/not-found states use `LoadingState` / `EmptyState`.
- **Wide windows** (Phase 8 release config): `Screen` centres its content and caps it at `theme.layout.maxContentWidth`
  (720 dp, `src/theme/spacing.ts`), so tablets, foldables and landscape windows don't stretch cards and forms edge to
  edge; phones (narrower) are unchanged. There is no separate tablet layout. Android 16 (`targetSdk` 36) ignores the
  portrait lock on large screens, so the app can rotate there. The first release targets phones (not advertised
  for tablets); `ios.supportsTablet` is unchanged.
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
  `useLocalSearchParams` and pass them as props to the feature screen. Params from links are untrusted: the
  `[id]` routes pass `singleParam(id)` (`@/lib/navigation`), which is `null` when the id is missing, blank or
  repeated (an array); the screens take `id: string | null` and show "Subscription not found" for `null` or an unknown
  id. Their "Go back" uses `goBackOrHome(router)`: back when there is history, else `router.replace('/')` (a deep
  link opened on a cold start has nothing to go back to).
- **Crash resilience** (Phase 8A): the root layout exports Expo Router's `ErrorBoundary`, which wraps the root layout
  itself, so any render error in the app shows `ErrorFallbackScreen` instead of a blank/crashed app. It renders
  **outside** the layout's providers, so it brings its own `ThemeProvider` (saved theme setting; Inter only if already
  loaded) and status bar. Users see "Something went wrong" (danger `EmptyState`) and **Try again**, which calls
  Expo Router's `retry()` (clears the error and re-renders the layout; a persistent error shows the fallback again).
  No error text or stack is ever shown on screen; `logRenderError` logs the error and its stack with `console.error`
  (Metro in development, logcat on device builds). Event-handler and async errors aren't render errors: they keep
  their own handling (alerts, store `error`).
- **Not found**: `src/app/+not-found.tsx` renders `NotFoundScreen` (themed, no header): "Page not found", **Go to
  Home** (`router.replace('/')`) always, plus **Go back** only when `useCanGoBack()` is true (never call
  `router.canGoBack()` during render — Expo Router warns that it can be stale). Unknown `subtrack://` links land here.
- Typed routes are generated into `.expo/types/router.d.ts` by `npx expo start` (not by `expo export`).
  After adding a route, run the dev server once before `npm run typecheck`.

## Domain decisions

- **Money** is an integer in minor units (paise): `149900` = ₹1,499.00. Never use floats for money. Format with `formatMoney()` from `@/domain/money/money`.
- **Currency**: every subscription and payment stores its **own** `currency` (`SUPPORTED_CURRENCIES`: INR, USD, EUR,
  GBP, AUD, CAD, SGD, AED; all 2 minor-unit digits). A payment copies its subscription's currency when recorded and
  keeps it if the subscription's currency later changes. The **display** currency is a setting (default INR, read
  with `useCurrency()`): totals are converted into it for display; **stored amounts are never converted or
  rewritten**. Money is formatted in the currency's own locale (`CURRENCY_LOCALES`: ₹1,00,000.00, $100,000.00) with
  `money(amount, currency)`; an amount in its original currency next to other currencies uses
  `originalMoney`/`moneyIn`/`symbolIn`, which give "$" currencies a distinct symbol (US$, A$, CA$, SGD). Never
  hard-code a symbol. Dates stay `en-IN` (`APP_CONFIG.locale`).
- **Conversion** (`domain/money/exchange.ts`): amounts are only ever added **within one currency**
  (`CurrencyTotals`, exact, possibly fractional); `convertTotals(totals, { to, rates })` converts each currency's
  subtotal through the `RateTable` (cross rates through its base), adds them and rounds **once** (halves away from
  zero, `roundMinor`), returning `ConvertedTotal { amount, unconverted, complete }`. Amounts without a rate go to
  `unconverted` and are **never added and never shown with the display symbol**: totals show the converted part
  plus "Excludes US$12.99 — no exchange rate yet" (`excludedNote`), or "—" when nothing converted (`totalText`).
  Every summing function (`recurringSpend`, `paidInRange`, `monthlyPaid`, `paidByCategory`, `chargesInRange`, ...)
  takes a `Conversion` and returns converted totals; `totalChange` and category shares (`share: null`) are only
  given when every amount converted. Past payments convert at the **latest** rates, and screens that convert show
  the rate date (`ratesNote`). The subscription list's Price sort compares converted yearly costs (no rate → last).
- **Exchange rates** (Frankfurter v2, `https://api.frankfurter.dev/v2/rates?base=X&quotes=A,B` — free, no key,
  blended rates): `frankfurterClient` is the only network code; it sends currency codes only, times out after 10 s,
  and validates the answer (every record for the base, each requested quote once, finite rate > 0, valid date no
  later than tomorrow; `observedOn` = oldest date). The cache (`data/exchangeRates/exchangeRateCache.ts`,
  `subtrack/exchange-rates`, `{ version: 1, tables: { [base]: { observedOn, fetchedAt, rates } } }`) is not user data:
  a damaged one is ignored, it is never exported, and Clear All deletes it. `exchangeRateStore.ensureRates(base,
quotes)` fetches only the pairs needed (display currency → other currencies in use), when a quote is missing or
  the table is ≥ 12 h old; after a failure automatic retries wait 5 min (less a 15 s allowance, as the failure is
  recorded when its request ends — up to the 10 s timeout later — so the next 5-minute sync retries instead of
  skipping a whole interval); concurrent calls share one request per base; `force` (Settings → Refresh rates)
  skips age and backoff; requests started before a `clear()` never write back. Clock changes: a table whose
  `fetchedAt` is in the future (clock set ahead, then corrected) is refreshed, and a failure dated in the future
  doesn't hold retries back. `useExchangeRateSync()` (root layout) runs it once data and settings are loaded, on
  display-currency or currency-in-use changes, on foreground and every 5 min — with a single currency in use **no
  request is ever made**. `useConversion()` gives screens `{ conversion, view, foreign }`: the display currency's own
  cached table, else the newest other one (cross rates); `view.stale` after 48 h, `view.failure` (offline vs service
  error). `view.stale` turns true at the 48 h mark even when nothing else changes (a timer aimed at that moment, plus
  a re-check on foreground); that update keeps `conversion` unchanged, so converted totals aren't recomputed.
- **Dates**: calendar dates are ISO `YYYY-MM-DD` strings (`IsoDate`, `@/domain/date/isoDate`), with arithmetic on
  UTC calendar days so time zones/DST never shift them. `createdAt`/`updatedAt` are ISO timestamps (audit only).
  Domain functions take "today" as a parameter; only callers read the clock (`toIsoDate(new Date())`).
- **Billing**: cycles are `weekly | monthly | quarterly | yearly`. The n-th billing date is always computed from the
  `anchorDate` (`billingDateAt`), never by stepping from the previous date, so month-end anchors don't drift
  (Jan 31 → Feb 28 → Mar 31) and a Feb 29 yearly anchor bills Feb 28 in common years. A charge due today is "next".
- **Payments** (`domain/payment`): recorded manually — no automatic detection or integrations. A `Payment` references
  `subscriptionId` and a `dueDate` (a billing occurrence on the schedule) and snapshots `amount`, `subscriptionName`
  and `category`, so editing or cancelling a subscription never rewrites history. **Subscription lifecycle**
  (Phase 8D; details screen, each after an `Alert` confirmation; no archive state, no restore, no archived list):
  - **Cancel subscription** (active only) is `updateSubscription(id, { status: 'cancelled' })`: payments are
    untouched and keep counting as history; a cancelled subscription has no next due date and cannot record new
    payments. Editing its status back to Active reactivates it (next due resumes after the latest paid occurrence).
  - **Remove subscription from the list** (cancelled only — `canRemoveFromList`; `removeFromList`, else
    `SubscriptionNotCancelledError`): deletes the subscription record but keeps every payment (paid and failed) with
    its snapshots, in one envelope write; its id goes into `removedSubscriptionIds`. Those payments stay in the
    store's `payments`, count in every history total, category and month, and are listed in Insights under their
    saved name without a link. Afterwards they can be deleted only by Clear All (no screen reaches them).
  - **Permanently delete subscription** (both statuses; `remove`): deletes the subscription and all its payments in
    the same envelope write, so Insights stop counting them. The confirmation names how many payment records go and
    points to Cancel (active) or Remove (cancelled) to keep the history.

  A payment's `currency` is its subscription's at recording time. Other payments without a loaded subscription
  (left by deletions before the delete-with-payments rule, or belonging to a subscription record that failed
  validation) are hidden on load but **never deleted automatically** — a load can't tell the two apart; payments
  leave storage only via `remove` / `removePayment`. New ids never reuse any payment's `subscriptionId` (hidden or
  removed). Outcome is a union:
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
- **Persisted data**: one JSON envelope `{ version: 4, subscriptions, payments, removedSubscriptionIds }` under
  `subtrack/subscriptions`, so a subscription and its initial payment are written atomically. A load shows the
  payments of loaded subscriptions **and** of ids in `removedSubscriptionIds`; each list entry is validated on its own
  (an entry that isn't a non-empty id, repeats one or names a loaded subscription is an invalid record), and every
  write drops ids no payment refers to any more. Every record is validated with Zod on load and before
  every write. Format changes bump
  `SUBSCRIPTIONS_DATA_VERSION` and add a step in `createSubscriptionMigrations({ today })` (keyed by the version it
  upgrades from). When a load upgrades data, the repository copies the raw old data to
  `subtrack/subscriptions/backup-v<from>` and then persists the upgraded envelope once (so date-dependent steps
  aren't recomputed each launch). **v1 → v2**: adds `payments: []` and sets each subscription's
  `paymentsTrackedFrom` to its next upcoming billing date (today counts) — no history is invented or backfilled, and
  nothing is overdue right after upgrading. **v2 → v3** (`upgradeV2ToV3`): every subscription and payment without a
  `currency` gets `INR` (the only currency amounts could be entered in before); amounts are unchanged; records that
  already name a currency, or aren't objects, are left for record validation (invalid ones are backed up as usual).
  The raw v2 data is kept at `subtrack/subscriptions/backup-v2`. **v3 → v4** (`upgradeV3ToV4`): adds an empty
  `removedSubscriptionIds`; records are unchanged (payments without a subscription stay hidden); the raw v3 data is
  kept at `subtrack/subscriptions/backup-v3`. A tampered envelope with two `paid` payments for one occurrence keeps the
  first and reports the rest as invalid records.
- **Corrupt data is never silently destroyed**: an unreadable blob or invalid records are copied to
  `subtrack/subscriptions/backup` and reported as `loadIssues`; valid records are kept. Data from a newer app
  version (`UnsupportedDataVersionError`) is neither read nor overwritten.
- **Form input**: amounts are typed in major units and converted with `parseMoneyInput` (string maths, no floats;
  accepts `1,499.50` / `₹649` / `$12` / `AED 20` — any supported symbol or code, max 2 decimals) and shown for editing
  with `formatMoneyInput`. The subscription form has a Currency choice (new subscriptions start in the display
  currency); changing it **clears the amount (and the initial payment's amount)**, which must be re-entered. Amount
  fields show the symbol of the subscription's own currency (`symbolIn`); recording a payment uses the
  subscription's currency. The form requires an amount above 0
  ("Amount must be more than 0"; persistence allows 0). Form validation lives in
  `features/subscriptions/form/subscriptionForm.schema.ts`; the persisted-record schema stays in `data/`.
  Shared limits (`SUBSCRIPTION_NAME_MAX_LENGTH`, `SUBSCRIPTION_NOTES_MAX_LENGTH`) live in the domain.
- **Notes**: forms always submit `notes` as a string; an empty string clears stored notes.
- **Display**: dates via `formatIsoDate(date, locale)` ("7 Apr 2026"), months via `formatIsoMonth`; native pickers
  convert with `toLocalDate` / `toIsoDate`. `@/lib/format` binds currency/locale (`money`, `moneyIn`, `totalText`,
  `excludedNote`, `ratesNote`, `displayDate`, `monthLabel`, `relativeDays`); Home upcoming rows and Subscriptions list rows
  show the converted price first and the price as charged (`US$10.00 / month`) as secondary text, or the original
  price with "Not converted" when there is no rate; details show the amount in its own currency with "≈ ₹800.00"; `features/subscriptions/labels.ts` keeps subscription labels and choice lists.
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
  shorter months (31 Mar → 28 Feb). Insights ranges: Month (browsable, see below), 3 months (3), 12 months (12);
  Home uses 1.
- **Month history** (Phase 8B.1, Insights "Month" range; `features/insights/monthHistory.ts`, `buildMonthHistory`):
  one calendar month of **recorded payments only** — never billing schedules. Successful payments are grouped by
  `paidOn` (never `dueDate`), failed attempts by `attemptedOn` (`paymentsBetween` in `domain/payment/paymentSpending`,
  the same `paidOn` filter as `paidInRange`, so the list always matches the total); each list is newest first
  (`compareNewestFirst`: date, due date, `createdAt`, id). The **current month** is shown by default and is exactly the
  old "This month" view (period-to-date, compared with the same days last month, "still expected by …"). A **past
  month** is the whole month compared with the whole previous month (badge "from the previous month"), with no expected
  line. Navigation: ‹ › `IconButton`s labelled "Previous month, February 2026" / "Next month, April 2026" and a header
  month title; next is disabled on the current month (no future months); previous stops at the month of the earliest
  recorded attempt (`earliestPaymentDate`, paid or failed) or the current month without payments, and is then labelled
  "No earlier payments". A month change is announced once — Android through the title's `accessibilityLiveRegion`, iOS
  (no live regions) with `AccessibilityInfo.announceForAccessibility` from `MonthNavigator` — never on first show or
  on unrelated re-renders. `useMonthHistory` returns `{ history, today }`: navigation (`selectionFor`) uses the same
  `today` the view model was built with (one `useToday` call). Selection: `InsightsScreen` keeps `selectedMonth: IsoDate | null` — `null` follows the current month (rolls over at
  midnight), navigating back to the current month stores `null` (`selectionFor`), a chosen month stays chosen and is
  kept while switching ranges; `resolveMonth` clamps anything later than the current month. The view shows the
  navigator, the total with its comparison (`SpendSummaryCard`, shared with the 3/12-month ranges, rendered without
  `chart`), the category breakdown (`CategoryBreakdown`, by each payment's saved category) and the payment lists —
  **no charts** (no six-month bars, no monthly trend; the 3/12-month ranges keep both); `MonthHistory` has no
  chart or trend series.
  **Payments** list rows (`PaymentRecordList`): the **saved** `subscriptionName` and category (renames never rewrite
  history), "Paid 7 Mar 2026 · Music", amount converted at the latest rates (`convertAmount`) with "US$10.00 as
  charged", or the original amount with "Not converted" without a rate (never the display symbol). **Failed
  attempts** are a separate section ("Failed attempt … · Category", "₹1,675.00 · Not counted in spending", Failed
  badge) and never count. Rows open `/subscription/[id]` only while that subscription is loaded (cancelled ones
  included); otherwise they stay visible without navigation. Cancelled subscriptions' payments always stay listed, and so do those
  of subscriptions removed from the list.
  An empty month says "No payments recorded in February 2026." (or "No successful payments …" when only failed
  attempts exist). Row amounts are rounded one by one while totals round once per currency, so rows can differ from
  the total by a paisa. 3 and 12 months (`RangeInsights`, `buildInsights`) are unchanged.
- **History limits**: history exists only from when payments are recorded — upgraded data starts empty and nothing
  is backfilled, so totals before the user starts recording are ₹0. Subscription status changes (cancellation
  dates) and price changes aren't recorded themselves; payments carry the amounts that matter for spending.
- **Subscription list** (`features/subscriptions/subscriptionList.ts`, `buildSubscriptionList`): a `ListQuery`
  (`search`, `status`, `category`, `sort`) held in `SubscriptionsScreen` local state — not in the store and not
  persisted (a saved sort preference is not implemented yet) — and applied in one `useMemo`. Search matches the name only,
  as a substring ignoring case, accents and extra whitespace (`normalizeSearchText`). Status and category are
  single-select. Sorts have a fixed direction: **Next payment** (default) — soonest `nextDueDate` first, so overdue
  leads; rows without one (cancelled subscriptions) go last; **Name** A–Z (`Intl.Collator`, base sensitivity, numeric);
  **Price** — highest yearly cost first, converted to the display currency (no rate → last), so cycles and
  currencies compare fairly. Name and Price mix statuses; every sort breaks
  ties by name, then id. Counts are dynamic: status counts within search + category, category counts within
  search + status. Category options come from **all** subscriptions (never from the filtered rows) plus the selected
  one, so they don't disappear while filtering. Next due dates are computed once per row, not per comparison. UI:
  the header search button opens a search field (× closes and clears it); the Filters button opens a panel with
  Category / Sort `ChoiceChips` (options may carry a `count`); with the panel closed, non-default choices show as a
  summary with Reset. No matches → `EmptyState` "No matching subscriptions" with `noResultsMessage` and "Clear
  filters" (resets search, status and category; keeps the sort).
- **Reminders** (local notifications only — no push, no backend): one reminder per **active** subscription for
  its `nextDueDate`, at the `reminderDaysBefore` setting (Off, on the due date, 1, 3 or 7 days before; default 1) and
  `APP_CONFIG.reminderMinutesOfDay` (9:00 local, fixed). Off (`null`) plans nothing, so the sync clears ours.
  `reminderFor` skips cancelled subscriptions (no next due), **overdue** payments, and reminders whose time is not
  after now; `planReminders` keeps the **50 soonest** (iOS allows 64 pending). Text never includes the amount
  (lock screen): "Netflix renews tomorrow" / "Payment due 7 Jan 2026. Tap to view or record it."
  **Sync, not hooks into mutations**: `useReminderSync()` (root layout) rebuilds the plan from store state and
  `reconcileReminders` makes the OS schedule match it whenever subscriptions, payments, the lead time, the date, the
  permission or the foreground state change — so edits, payments, cancel, delete and restarts are all covered, and a second run is a
  no-op. Our notifications carry `content.data = { kind: 'payment-reminder', subscriptionId, signature }` (signature =
  due date, fire time and text); matching is by `subscriptionId + signature`, stale and duplicate ones are cancelled by
  the **native id** that `scheduleNotificationAsync` returned (custom identifiers are never relied on), and other
  notifications are never touched. Runs are serialised (one shared `reminderSync` in `appReminders.ts`); queued plans
  collapse into the latest. Before the data **and the settings** load, or when loading either failed, the schedule is
  left alone; without permission our reminders are cleared. Android
  re-registers scheduled notifications after reboot (library); a force-stop clears them until the next launch,
  when the sync restores them. Delivery is best-effort (no exact-alarm permission), so Doze can delay it.
- **Notification permission**: `reminderPermissionStore` maps the OS state to `granted | undetermined | denied |
blocked` (provisional iOS counts as granted), re-read on start and on foreground. The OS prompt is shown once
  automatically, after an active subscription is saved (`askForRemindersIfUndetermined`; never re-prompts after a
  refusal), and from "Turn on reminders" on the details screen; when blocked, "Open settings". The Android channel
  `payment-reminders` (importance DEFAULT — fixed once created) is created before any prompt (Android 13+ shows none
  without a channel). Tapping a reminder pushes `/subscription/[id]` over the tabs (`useReminderResponses`, cold start
  via `getLastNotificationResponse`, each response handled once).
- **Hydration**: `useHydrateSettings()` and `useHydrateSubscriptions()` in the root layout load saved settings,
  subscriptions and payments once at startup; the first frame waits for fonts and settings (so the saved theme
  applies immediately). Meanwhile the **native splash** stays up: `SplashScreen.preventAutoHideAsync()` runs once at
  module scope in the root layout, and an effect calls `SplashScreen.hide()` once fonts are loaded (or failed) and
  settings are `ready` (or `error`) — i.e. after the first real frame is committed. Never hide it earlier (the layout
  renders `null` until then) and never call `preventAutoHideAsync` inside a component. `ErrorFallbackScreen` also
  hides it, so an error during start-up is never covered by the splash. Expo Go and development builds don't show the
  configured splash faithfully: judge it on a preview/production build.
- **Settings** (`domain/settings`, `data/settings`, `store/settingsStore`): `{ currency, theme, reminderDaysBefore }`
  in `{ version: 1, settings }` under `subtrack/settings`, saved pessimistically (`update` persists, then applies; updates run one at a time and are refused while
  the stored settings aren't loaded, so defaults are never saved over them;
  a failure keeps the old value and alerts). Fields are validated one by one: a missing/invalid field falls back to its
  default and an unreadable blob to all defaults — the original is copied to `subtrack/settings/backup` first and the
  issue reported (`issues`, shown in Settings). Settings from a **newer** version are never overwritten with defaults:
  they stay in storage untouched, defaults are used in memory, `writable` is false and `save` throws
  `SettingsReadOnlyError`. Only an explicit import or clear replaces them (import first copies them to
  `subtrack/settings/backup-newer` — kept apart from the damaged-settings copy, so neither overwrites the other;
  healthy settings get no copy, as the import's undo restores them exactly). If storage
  can't be read at all, status is `error` (defaults in memory, nothing written, reminders untouched).
- **Backup file** (`data/backup/backupFile.ts`): `subtrack-backup-YYYY-MM-DD.json` =
  `{ format: 'subtrack-backup', formatVersion: 1, exportedAt, settings: { version, settings },
data: { version: 4, subscriptions, payments, removedSubscriptionIds } }` (each record with its own currency;
  exchange rates are never included). `parseBackup` refuses files over 5 MB, non-JSON, non-backups and
  anything from a newer version (file, settings or data); older data versions go through the normal migrations (a v2 backup imports as INR; a v3 backup with no removed subscriptions).
  Validation is **all or nothing** (`checkDataset`): every record strictly valid, unique ids, every payment's
  subscription present or in `removedSubscriptionIds` (each entry a unique id that names no subscription; ids without
  payments are dropped), at most one successful payment per occurrence. One problem rejects the file. Recording-time
  rules (`checkPayment`: on schedule, not in the future) are **not** applied — valid history breaks them after a
  schedule edit or a clock change, and the app's own backups must always import.
- **Export** (`prepareExport`): the data as the app shows it plus settings. Before sharing, the user is warned (and can
  cancel) when stored data is left out: hidden payments without a subscription, damaged records, an unreadable blob,
  settings that couldn't be read in whole or in part (defaults would be exported), and **every recovery copy on the
  device** (`RecoveryCopy` in `data/persistence/recoveryCopy.ts`: damaged data, pre-upgrade copies, pre-import
  snapshots, damaged settings, newer-version settings), listed by kind on every export while they exist. No message ever calls
  the backup complete. Shared via the share sheet from a cache file (`backupFiles.ts`).
- **Import** (`readBackup` → confirmation with the backup's counts → `importBackup`): replaces settings,
  subscriptions and payments — no merge. The whole file is validated before anything changes. Settings are replaced
  first (exactly undoable), then the data (`replaceAll`: re-validated, the replaced raw data saved as a pre-import
  snapshot, one write); if the data fails, the settings are restored. **Pre-import snapshots**
  (`data/subscriptions/importSnapshots.ts`): the 3 most recent, in 4 fixed keys
  `subtrack/subscriptions/backup-before-import-1..4`, each `{ kind, id, sequence, takenAt, data }` (ordered by
  `sequence`). A new snapshot goes into a free key; only when all four are taken (an earlier clean-up failed) does it replace the
  oldest in a single write — nothing is deleted first. If it can't be written, the import stops with
  `ImportSnapshotError` and nothing changes; if the data write then fails, the snapshot is discarded (any copy it
  replaced is put back); only after the data is written is the oldest beyond 3 deleted (best effort, retried next
  import). The legacy single copy `subtrack/subscriptions/backup-before-import` (early development builds) is still
  disclosed by exports and removed only by Clear All. Either
  everything is imported or nothing changes; a failed restore is reported explicitly. The stores reload from storage
  after any failure.
- **Clear all data** (`clearAllData`, after a destructive confirmation): deletes subscriptions and payments with every
  recovery copy (`SUBSCRIPTION_STORAGE_KEYS`; if the main key can't be removed, the copies are kept), the settings and
  both settings copies (`SETTINGS_STORAGE_KEYS`, same rule), the cached exchange rates, and SubTrack's notifications (`clearReminderNotifications`: scheduled ones via the shared sync,
  delivered ones by `content.data.kind`; others untouched — skipped and reported as not deleted if the subscriptions
  couldn't be deleted, since their reminders still apply). Every step is attempted; success is reported only if all
  succeeded, otherwise the failed steps are named, and stores reload so the app shows what is left.
- **Store**: holds `subscriptions` and `payments` (`addSubscription(input, initialPayment?)`, `recordPayment`,
  `removePayment`; `removeSubscription` also drops the subscription's payments; `removeFromList` drops only the
  subscription and keeps its payments). Mutations are pessimistic (persist,
  then update state) and reject with the error also kept in `error`. Tests create isolated stores with
  `createSubscriptionStore(repository)` / `createSettingsStore(repository, defaults)` /
  `createExchangeRateStore(cacheRepository, client, { now })` + in-memory storage and a fake client.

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
  `@react-native-community/datetimepicker`, and AsyncStorage (official mock) per test file — also needed by any
  component that reads the settings store (currency, reminders). Screens using the app stores reset them with
  `subscriptionStore.setState(...)` / `settingsStore.setState(...)` in `beforeEach`. Settings screen tests replace
  `../backupFiles` with a fake (`share`, `pick`); press handlers that open alerts return nothing, so `fireEvent`
  doesn't wait on an unanswered alert.
- Error boundary / not-found: `src/features/errors/errorRoutes.test.tsx` mounts the **real** root `ErrorBoundary`
  and `+not-found` route with `renderRouter` (`expo-router/testing-library`) around a minimal test layout (fallback,
  no details shown, logging, retry recovery, unknown deep link → Home, in-app → Go back). `console.error` is
  silenced there because React also logs caught errors.
- Start-up order: `src/test/rootLayout.test.tsx` renders the **real** root layout with `renderRouter`, with
  `expo-splash-screen`, `useFonts`, hydration and background syncs mocked and the settings store driven directly:
  `preventAutoHideAsync` at import, splash kept while fonts or settings load, hidden exactly once when both are
  ready (also with a font failure and unreadable settings), and hidden by the error fallback.
- Persistence across restarts: `src/store/persistence.test.ts` builds two stores over the same mocked storage.
- Exchange rates: no test touches the network. The client is tested with a fake `fetch`; the store with a fake
  `ExchangeRateClient`; screens that convert set `exchangeRateStore.setState({ cache })` (restore it afterwards); the
  sync hook test replaces `ensureRates`. Single-currency (INR) domain/view-model tests pass
  `{ to: 'INR', rates: null }`.
- `expo-notifications` is mocked for every test by `__mocks__/expo-notifications.ts` (re-exports
  `src/test/expoNotificationsMock.ts`); drive it with `notificationsMock` (`reset`, `setPermission`, `scheduled`,
  `setLaunchResponse`, `tap`, `addPresented`, `presented`, ...). Tests that use the reminder permission reset `reminderPermissionStore`.
- Run on device: Expo Go on Android for ordinary UI work (local notifications work there too); the **development
  build** is the reference for notification testing (delivery, channel, icon, taps from a killed app, reboot).
  Phase 6 status on an Android device (EAS development build): the implementation and the notification
  infrastructure (permission prompt, `payment-reminders` channel, local delivery, icon) and tapping a reminder opening
  the subscription's details (warm start: app running in the background; cold start: app not running) are verified,
  and so is the end-to-end check: a real billing reminder firing at its scheduled time. Phases 7 and 7.1 were tested on an Android device with a development APK: settings,
  backup import/export, recovery, Clear All, currency switching, rate refresh (live Frankfurter) and the converted
  Subscriptions list.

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
- `expo-splash-screen` (~58.0.15): native splash config plugin (`app.json`) and `preventAutoHideAsync`/`hide` in the
  root layout. Expo Router only holds the splash when this native module is present — without it the app showed a
  blank frame while fonts and settings loaded. Native module: the **development build must be rebuilt**.
- `expo-dev-client` (~58.0) + `eas.json` `development` profile (internal APK). App ids: `com.chiragmalik.subtrack`
  (Android package and iOS bundle identifier — permanent once published).
- `eas.json` profiles (EAS project `extra.eas.projectId` in `app.json`; `cli.appVersionSource: remote`, so EAS keeps
  the Android `versionCode`): `development` — dev client, internal APK; `preview` — release-like build without the
  dev client (JS bundled, no Metro), `distribution: internal`, `android.buildType: apk`, remote credentials. Use
  `preview` for device verification that a development build can't give (splash screen, launcher/themed icons,
  release behaviour); install the APK from the build page or with `adb install`. `production` — store distribution,
  `android.buildType: app-bundle` (`.aab` for Play), `autoIncrement: true` (EAS raises the remote `versionCode` on
  every production build; never set `versionCode` in `app.json`).
- **Google Play submission** (Phase 8 step 7, `eas.json` `submit.production`, the only submit profile): `track: production`,
  `releaseStatus: draft`. `eas submit` uploads the `.aab` to the Production track as a **draft** release: nobody gets it
  until the release is reviewed and rolled out by hand in Play Console. Decision: publish directly to Production; no
  internal or closed testing profiles. (Google can still require a closed test before it grants production access, see
  below.) **Deferred**: the project's focus is the portfolio (Phase 9). The profile can stay unused: only `eas submit`
  and EAS auto-submit builds read it, and it holds no credentials.
  - _Workflow_: bump `expo.version` → `npm run validate` → commit (EAS also uploads uncommitted changes, so build store
    releases from a clean tree) → `eas build -p android --profile production` →
    `eas submit -p android --profile production --id <build-id>` (name the build; don't rely on `--latest`) → Play
    Console: add release notes, review the draft, send it for review and start the rollout.
  - _Credentials_: the Google Play service account key is stored **on EAS only** (`eas credentials --platform android`),
    never in the repository; no `serviceAccountKeyPath` in `eas.json`. `.gitignore` covers service account key file names
    (including Google's default `<project-id>-<12 hex>.json`) as a safeguard only: a renamed key wouldn't match, so
    keep any local copy outside the project folder. The upload keystore is managed by EAS; Google holds the app signing
    key (Play App Signing).
  - _Manual setup, not done yet_: verified Play developer account and the SubTrack app created in Play Console; Google
    Cloud service account with the Google Play Android Developer API enabled, invited in Play Console for SubTrack only
    (not Admin); its key uploaded to EAS; store listing, privacy policy and app content forms (step 9); production
    access. Personal developer accounts created after 13 November 2023 can't use the Production track until a closed
    test with at least 12 testers opted in for 14 days in a row is done and Google approves the application.
  - A Play build is signed with a different key than development/preview APKs, so it can't update them: export a
    backup, uninstall the APK, install from Play, then import.
- **Android release config** (Phase 8 step 6, `app.json`):
  - _Version_: `expo.version` is `1.0.0` (first store release), semantic versioning, changed by hand in a release
    commit; keep `package.json`'s `version` (npm-only) equal to it. The persisted data version is independent of it.
  - _Auto Backup_: `android.allowBackup: true`, explicitly, with no custom rules. AsyncStorage keeps every SubTrack
    key in one SQLite file (`RKStorage`): subscriptions, recovery copies, settings and the rate cache are backed up
    together and can't be excluded one by one. Restored data goes through the normal load path (validation,
    migrations, newer-version protection); exported backup files live in the cache folder, which isn't backed up.
  - _Permissions_: `android.blockedPermissions` removes `SYSTEM_ALERT_WINDOW` (template; no overlays) and
    `READ_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE` (expo-file-system; export uses the cache folder plus the share
    sheet, import the system document picker — neither needs them) with `tools:node="remove"`, which also strips them
    from library manifests. Kept: `INTERNET` (exchange rates), `POST_NOTIFICATIONS` and `RECEIVE_BOOT_COMPLETED`
    (expo-notifications: reminders, rescheduled after reboot), `VIBRATE` (template). No exact-alarm permission.
    expo-notifications bundles `firebase-messaging` on Android even with `enableRemoteNotifications: false` (iOS
    only).
  - _Merged-manifest audit_ (completed on the preview APK; origins checked against the libraries' own manifests).
    ✓ **Blocked permissions confirmed absent** from the merged manifest: `SYSTEM_ALERT_WINDOW`,
    `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE` (`blockedPermissions` works as intended).
    **Still present** — transitive permissions added by libraries, all install-time (no prompt):
    - `WAKE_LOCK`, `ACCESS_NETWORK_STATE`, `com.google.android.c2dm.permission.RECEIVE`:
      `com.google.firebase:firebase-messaging:25.0.1` (expo-notifications). For FCM push, which SubTrack doesn't use
      (no push token requested, no `googleServicesFile`, Firebase never initialised); local reminders don't need them.
    - `com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE`:
      `com.android.installreferrer:installreferrer:2.2`, via `expo-application` (a dependency of expo-notifications).
      Only for `getInstallReferrerAsync()`, never called.
    - Launcher badge permissions (Samsung, Sony, HTC, Huawei, Oppo, ... — 20 in total): `me.leolin:ShortcutBadger:1.1.22`
      (expo-notifications). Only for `setBadgeCountAsync()`, never called.
    - `com.chiragmalik.subtrack.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`: `androidx.core:core`. **Must remain**: a
      signature-level permission private to the app, which AndroidX uses to keep dynamically registered receivers
      unexported on Android versions before 13 (`ContextCompat.registerReceiver(…, RECEIVER_NOT_EXPORTED)`).

    All but the last are unused by SubTrack features. No configuration or dependency was changed and nothing was
    blocked; blocking `c2dm.RECEIVE`, `WAKE_LOCK`, `ACCESS_NETWORK_STATE`, the referrer or the badge permissions is
    possible but undecided, and would need reminders re-verified on a new preview build.
- `expo-document-picker` (~58.0), `expo-file-system` (~58.0, the `File`/`Paths` API) and `expo-sharing` (~58.0,
  config plugin in `app.json`): backup import/export, used only by `features/settings/backupFiles.ts`.
  document-picker and sharing are native modules: the **development build must be rebuilt** to include them.
- No dependency for exchange rates: the Frankfurter v2 API is called with the global `fetch` (in
  `frankfurterClient.ts` only) and its answers are validated with `zod`.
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
      infrastructure verified on device, tap → subscription details verified (warm and cold start), and a billing
      reminder delivered at its scheduled time verified end to end (see Testing)
- [x] Phase 7 — Settings and data management (commit `b188a4a`, pushed): display currency, theme (System/Light/Dark),
      default reminder lead time, JSON backup export/import (all-or-nothing validation, pre-import snapshots), data
      recovery (recovery copies disclosed on export, newer-version settings protection) and Clear All. Development APK
      installed and these features tested on an Android device.
- [x] Phase 7.1 — Currency conversion (commit `0c4b00e`, pushed): Frankfurter v2 rates, original currency kept on
      every subscription and payment (data v3, existing records → INR), cached rates (12 h refresh, 48 h stale, 5 min
      backoff), offline and missing-rate handling (excluded amounts, never shown with the display symbol),
      currency-aware spending maths. Currency switching, rate refresh and the Subscriptions list display tested on an
      Android device; the Frankfurter integration works on device. The v2 → v3 upgrade of existing data was verified
      on device. Online conversion and rate refresh are supported
      for this release; offline exchange-rate behaviour (cached or missing rates while offline) is **deferred / out
      of scope for this release** — the code handles it, but it isn't a release requirement or a pending check.
- [ ] **Phase 8 — Polish & release preparation** — implementation complete, except the deferred 8C; what is left is
      listed here and isn't the active work (that is Phase 9):
  - _Verified on device_: 8A, 8B, 8B.1 and 8D, and the phone checks of 8E on the preview APK.
  - _Completed_: the merged-manifest inspection of the preview APK (8E, required before sharing an APK publicly; see
    "Merged-manifest audit").
  - _Pending, optional_: a tablet/foldable run and an Auto Backup restore (8E).
  - _Deferred_: the accessibility pass (8C, with the 200% font scale and TalkBack checks), and Google Play preparation
    and submission (the manual part of step 7, and step 9). Nothing has been submitted to Play.
  - [x] Phase 8A — Crash resilience (commit `3ab6b0d`) — **implementation complete; device verification
        completed**: root `ErrorBoundary` with themed fallback and Try again, `+not-found` route, `[id]` route-param
        guards with a safe "Go back" (audit items 1, 10, 16). Device checks completed and verified: ✓ a forced render
        error on a development build (fallback in light and dark, Try again), and ✓ an unknown link
        (`subtrack://does-not-exist`) and ✓ a malformed subscription link (`subtrack://subscription/%20`) opened on a
        cold start.
  - [x] Phase 8B — Branding & splash (commit `29d9a3e`) — **implementation complete; device verification completed**:
        app icon, adaptive icon (foreground/background/monochrome) and splash derived from the approved concept;
        `expo-splash-screen` added, splash held until fonts and settings are ready (audit items 2 and 5; the
        root-layout start-up order part of 14). All device checks on a **preview build** (the splash isn't
        faithful in Expo Go or development builds) completed and verified: ✓ launcher icon under several launcher
        masks, ✓ themed (monochrome) icon on Android 13+, ✓ splash in light and dark mode, ✓ no blank frame between
        the splash and the first screen, and ✓ a cold start from a reminder tap.
  - [x] Phase 8B.1 — Historical spending & monthly payment history (Completed — commit `6f38de9`) — **implementation complete;
        device verification completed**: Insights "Month" range browsable month by month (current month by default, no
        future months, back to the earliest recorded payment), total paid, category breakdown, paid records and
        failed attempts listed separately (see "Month history"). No new dependency or persistence change.
  - [ ] Phase 8C — Accessibility & UI polish — **Skipped / deferred** (not implemented; scope kept for reference):
        implementation-order step 3 — chart summaries and progress values (audit item 6), font-scale wrapping of
        `ListItem` subtitles/captions (7), section headers and announcements for failed saves and rate-state changes
        (11), contrast (AA, both themes) and touch targets (13), then a TalkBack check.
  - [x] **Phase 8D — Reliability improvements** — **implementation complete; device verification
        completed**: implementation-order steps 4 and 5 — stale flag recomputation in `useConversion` (audit item 12),
        with the retry-timing fix (automatic retries now every 5 min, not 10) and the future-`fetchedAt` clock-skew
        fix; and the test gaps (14): edit save path and reactivation, import settings failure, Settings backup/import
        alerts, `DateField` Android path, `notificationSetup`, reminder permission rows. Persisted data v4
        (`removedSubscriptionIds`, see "Payments" and "Persisted data"). All device checks on an Android device
        completed and verified: ✓ the v3 → v4 upgrade of existing data (subscriptions and payments preserved),
        ✓ a removed subscription's paid and failed payments still shown in Insights after a restart, ✓ export and
        import of a backup containing a removed subscription, and ✓ the "out of date" exchange-rate note appearing on
        a screen left open past 48 h.
        Not done (low value): tests for the repository's defensive non-Zod rethrows. Known low-severity observations
        from the pre-device review (no change planned): stored data edited by hand so that a removed id matches a
        subscription record that fails validation shows that record's payments instead of hiding them (the app never
        writes this, and import validation rejects it); `src/store/persistence.test.ts` clears only the v1
        pre-upgrade copy in `beforeEach` (no test leaves a v2/v3 copy today).
        **Subscription lifecycle improvements** (added to 8D's scope):
    - _Active subscriptions_: Cancel subscription unchanged; "Delete subscription" renamed **Permanently delete
      subscription**, with its existing behaviour (deletes the subscription and all its payment records).
    - _Cancelled subscriptions_: "Delete subscription" replaced by **Remove subscription from the list**, plus a
      separate **Permanently delete subscription**. Removing keeps every payment record and its snapshots, and those
      payments stay visible in monthly Insights after the subscription is gone. Permanently deleting removes the
      subscription and all its payment records.
    - _Excluded_: no archive feature, no restoration, no archived-subscriptions screen.
  - [ ] Phase 8E — Android release configuration — **implementation complete; preview APK tested on a phone; merged
        manifest audited; two optional checks pending**: version `1.0.0`, EAS `production` profile (app bundle, `autoIncrement`), Auto
        Backup explicitly on, `SYSTEM_ALERT_WINDOW` and the storage permissions blocked, `Screen` content capped at
        720 dp (see "Android release config" and "Wide windows"). Device checks on the new preview APK completed and
        verified: ✓ existing phone layouts, ✓ subscription and payment history, ✓ backup export and import without the
        removed storage permissions, ✓ notification permissions and reminders, ✓ light and dark themes, and ✓ general
        app functionality after installing the new build. Pending, optional device checks: an Auto Backup
        restore (`adb shell bmgr`), and a tablet/foldable run (centred content, rotation). ✓ Technical check
        completed: the merged manifest of the preview APK — ✓ the blocked permissions confirmed absent, every
        library-added permission traced to its dependency, only `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` needed;
        nothing further blocked or changed (see "Merged-manifest audit").
- [ ] **Phase 9 — Portfolio Readiness (active)** — present the project so that others can understand, run and try it:
      README, real screenshots and a demo, and repository presentation.
  - [x] Stage 1 — Settings cleanup and package housekeeping: the non-functional "Manage your account" row removed (accounts
        are Phase 10), `package.json` version and Node `engines`, `@testing-library/react-native` moved to
        `devDependencies`, APK/AAB files ignored by Git. No dependency version changed.
  - [x] Stage 2 — GitHub infrastructure: MIT `LICENSE` and the CI workflow (see "Licence & CI"; its first run on GitHub
        happens with the first push).
- [ ] Phase 10 — Backend, authentication, cloud sync

### Phase 8 plan (from the pre-Phase-8 audit)

Findings by priority:

- **Critical**: (1) no error boundary — a render error crashes/blanks a release build (export `ErrorBoundary` from
  the root layout); (2) app icon, adaptive icon and splash are still Expo template placeholders; (3) `eas.json` has
  only `development` — add `preview` (APK) and `production` (AAB, auto-incremented versionCode with the remote
  version source), set the app version, add submit config; (4) Phase 6 end-to-end checks — done: tap → details
  (warm and cold start) and a real billing reminder firing at its scheduled time, both verified on device.
- **High**: (5) no splash configuration (`expo-splash-screen` plugin; keep the native splash until settings load —
  the root layout currently renders nothing meanwhile); (6) `BarChart` is `accessibilityRole="image"` with no label,
  `ProgressBar` has no value; (7) `ListItem` subtitle/caption are `numberOfLines={1}` — long captions (e.g. converted
  list rows) truncate at large font scales; (8) privacy policy, Play Data safety answers (no data collected; only
  currency codes sent to frankfurter.dev) and a review of merged Android permissions (`android.blockedPermissions`);
  (9) decide on Android Auto Backup (AsyncStorage, recovery copies and the rate cache are backed up by default).
- **Medium**: (10) no `+not-found` route (unknown `subtrack://` links show the default unthemed screen); (11)
  section titles aren't headers, failed saves and rate-state changes aren't announced; (12) `useConversion` computes
  `stale` inside a memo, so it doesn't flip at 48 h while the app stays foregrounded; (13) verify contrast (AA, both
  themes) and touch targets (`IconButton` relies on `hitSlop={4}`); (14) test gaps: `DateField` Android path,
  `useDataManagement` failure branches, `notificationSetup`, root-layout start-up order; (15) optionally embed Inter
  with the `expo-font` config plugin.
- **Low**: (16) guard route params (`id` may be missing or an array on a malformed link); (17) a single logging
  helper for the `console.warn` calls; (18) decide `supportsTablet` (portrait-only); (19) exclude barrel `index.ts`
  files from coverage.

Implementation order:

1. ~~Crash resilience: root `ErrorBoundary`, `+not-found` route, tests~~ — done in Phase 8A (with item 16).
2. ~~Branding: final icon, adaptive icon (foreground/background/monochrome), splash config + hide after settings
   load~~ — done in Phase 8B.
3. Accessibility pass: chart summaries, progress values, headers, announcements, font-scale wrapping, contrast and
   touch targets, then a TalkBack check. — Phase 8C, skipped / deferred.
4. ~~Small fixes: stale flag recomputation (12)~~ — done in Phase 8D. (Route-param guards (16) were done in Phase 8A.)
5. ~~Test gaps (14)~~ — done in Phase 8D.
6. ~~Android release config: version, Auto Backup decision, permissions review, tablet decision~~ — implemented in
   Phase 8E (preview APK tested on a phone; merged manifest audited; optional checks listed there; blocking the
   unused library permissions, `c2dm.RECEIVE` included, is undecided).
7. ~~EAS `production` / submit profiles~~ — configured: build profile in Phase 8E, submit profile (Production track,
   draft). **Deferred**, not the next task: the service account key on EAS and the Play Console setup (see "Google Play
   submission"), then the first production build and submission.
8. ~~Device verification: Phase 6 scheduled billing-reminder delivery, v2 → v3 and v3 → v4 data migrations, dark
   mode~~ — done (both migrations verified on device).
   Offline exchange-rate behaviour is deferred / out of scope for this release; the 200% font scale and TalkBack
   checks belong to the deferred accessibility pass (step 3, Phase 8C).
9. Store readiness: privacy policy, Data safety, listing and store screenshots. — **Deferred** with the Play
   submission.

Deferred to Phase 10 (backend/cloud sync): accounts and multi-device sync (with conflict handling — the single
envelope design needs revisiting), server-side or historical exchange rates (per-payment-date conversion), server
push, crash reporting/analytics, a restore UI for recovery copies and cloud-kept backups, per-subscription reminder
times and a saved sort preference.
