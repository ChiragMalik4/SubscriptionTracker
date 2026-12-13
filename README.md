# SubTrack

A subscription tracker for Android, built with React Native and Expo. SubTrack keeps every recurring
subscription in one place. It shows what you spend each month and when the next payment is due, and it keeps a
history of the payments you have actually made.

SubTrack is a personal portfolio project. It works entirely on the device: there is no account, no backend and no
cloud sync, and your data never leaves the phone. The app makes only one kind of network request: it fetches
exchange rates when you use more than one currency.

[![CI](https://github.com/ChiragMalik4/SubscriptionTracker/actions/workflows/ci.yml/badge.svg)](https://github.com/ChiragMalik4/SubscriptionTracker/actions/workflows/ci.yml)
![Expo SDK 58](https://img.shields.io/badge/Expo_SDK-58-000020)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178C6)
![Licence: MIT](https://img.shields.io/badge/licence-MIT-green)

## Contents

- [Screenshots](#screenshots)
- [Features](#features)
- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Testing and quality checks](#testing-and-quality-checks)
- [Project structure](#project-structure)
- [Limitations and future work](#limitations-and-future-work)
- [Licence](#licence)

## Screenshots

These were taken on an Android phone in dark mode.

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/portfolio/screenshots/home.jpg" alt="Home screen with monthly spend, payments this month, active subscription count and upcoming renewals" width="240" />
      <br /><b>Home</b><br />Monthly spend, payments this month and upcoming renewals
    </td>
    <td align="center" width="33%">
      <img src="docs/portfolio/screenshots/subscriptions.jpg" alt="Subscriptions list with status filters, search and filter buttons" width="240" />
      <br /><b>Subscriptions</b><br />Search, status filters, category filters and sorting
    </td>
    <td align="center" width="33%">
      <img src="docs/portfolio/screenshots/subscription_details.jpg" alt="Subscription details with billing information, payment history, reminder and actions" width="240" />
      <br /><b>Subscription details</b><br />Billing, payment history, reminder and lifecycle actions
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/portfolio/screenshots/add_subscription.jpg" alt="Add subscription form with currency, amount, billing cycle, first billing date, initial payment and category" width="240" />
      <br /><b>Add subscription</b><br />Currency, billing cycle, first billing date and initial payment
    </td>
    <td align="center" width="33%">
      <img src="docs/portfolio/screenshots/insights.jpg" alt="Insights screen showing total paid over three months, monthly bars, spend by category and monthly trend" width="240" />
      <br /><b>Insights</b><br />Total paid, comparison with the previous period, categories and trend
    </td>
    <td align="center" width="33%">
      <img src="docs/portfolio/screenshots/settings.jpg" alt="Settings screen with appearance, display currency, payment reminders and data backup options" width="240" />
      <br /><b>Settings</b><br />Theme, display currency, reminders, backup and data management
    </td>
  </tr>
</table>

## Features

### Subscription management

- Add, edit and view subscriptions with a name, amount, currency, billing cycle (weekly, monthly, quarterly or
  yearly), first billing date, category and optional notes.
- Billing dates are always calculated from the first billing date, so month-end dates don't drift. For example, a
  subscription billed on 31 January is billed on 28 February and then on 31 March.
- A subscription's lifecycle has three actions, each confirmed before it runs:
  - **Cancel** stops future payments but keeps the payment history. A cancelled subscription can be
    reactivated by setting its status back to Active in **Edit subscription**.
  - **Remove from the list** deletes a cancelled subscription but keeps its payments in your history.
  - **Permanently delete** removes the subscription and all its payment records.
- The list supports name search (ignoring case and accents), status and category filters, and sorting by next
  payment, name or price. Price sorting compares yearly costs converted to one currency, so different billing
  cycles and currencies compare fairly.

### Billing and payment history

- You record payments yourself; nothing is detected automatically. A payment can be **paid** or **failed**.
  Failed attempts are kept but never count as spending.
- A new subscription asks whether the current period is already paid. If it is, the subscription and its first
  payment are saved together.
- The next due date is calculated from the latest paid billing date. A payment is overdue when its due date has
  passed. Missed periods are forgiven once a later one is paid, so a backlog never builds up.
- Each payment keeps a copy of the amount, currency, name and category it was recorded with. Renaming or editing a
  subscription never changes its past payments.

### Insights

- **Month view:** browse your history month by month. Each month shows the total paid, a comparison with the
  previous month, spending by category, and separate lists of successful payments and failed attempts.
- **3-month and 12-month views:** the total paid so far in the period compared with the same span earlier,
  monthly bars, spending by category and a monthly trend.
- Home shows a separate figure, the **average monthly spend** across all billing cycles, plus the payments made so
  far this month and the upcoming renewals. These three measures (average spend, payment history and expected
  payments) are always calculated separately and never mixed.

### Multi-currency support

- Every subscription and payment keeps its own currency: INR, USD, EUR, GBP, AUD, CAD, SGD or AED. Saved
  amounts are never converted or rewritten.
- Totals are converted to a **display currency** you choose in Settings, using exchange rates from the free
  [Frankfurter](https://frankfurter.dev) API.
- Exchange rates are fetched from the Frankfurter API when an internet connection is available. The app sends only
  the currency codes required for conversion; subscription and payment records remain stored locally. Currency
  exchange requires an internet connection, while the rest of the app's core functionality remains available
  offline.
- Rates are cached on the device and refreshed after 12 hours. Totals show the date of the rates they use, and a
  note appears when the rates are more than 48 hours old. If no rate is available for an amount, the amount is
  listed separately and never added to the total. When only one currency is in use, the app makes no network
  requests at all.

### Local notifications

- You can get a payment reminder on the due date or 1, 3 or 7 days before, at 9:00 local time, or turn reminders
  off. Reminder text never includes the amount, because it can appear on the lock screen.
- Scheduled reminders are kept in sync with the app's data whenever subscriptions, payments or settings change, or
  the app returns to the foreground. Tapping a reminder opens that subscription's details.
- The app asks for notification permission after you save your first active subscription. If permission is
  blocked, it links to the system settings.

### Backup, import and data safety

- **Export** your data as a JSON file and share it through the system share sheet. Before sharing, the app warns if
  anything stored on the device couldn't be included.
- **Import** replaces all your data with a backup file. The whole file is checked first, and the import either
  completes fully or changes nothing. A snapshot of the replaced data is kept before every import.
- **Clear all data** deletes everything on the device after a confirmation.
- Saved data has a version number. When a new app version changes the format, older data is upgraded automatically
  and the original is kept as a copy. Damaged records are copied aside and reported instead of being deleted, and
  data saved by a newer app version is never overwritten.

### Themes and polish

- Light, dark and system themes, built from a single set of design tokens.
- Branded app icon (including an Android 13+ themed icon) and a splash screen that stays up until fonts and settings
  have loaded.
- A themed error screen with **Try again** if a screen crashes, and a "Page not found" screen for unknown links.
- Content is centred and capped at 720 dp on wider screens. Tablet and foldable layouts have not yet been tested.

## Technology stack

| Area             | Technology                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| Framework        | [Expo](https://expo.dev) SDK 58, React Native 0.88, React 19.3                                     |
| Language         | TypeScript 6 in strict mode, including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` |
| Navigation       | Expo Router 58 (file-based routes, typed routes)                                                   |
| State            | Zustand 5                                                                                          |
| Validation       | Zod 4 (saved records, backup files, forms, API responses)                                          |
| Storage          | AsyncStorage 2.2, behind a repository interface                                                    |
| Notifications    | `expo-notifications` (local notifications only)                                                    |
| Files and backup | `expo-file-system`, `expo-document-picker`, `expo-sharing`                                         |
| UI               | React Native `StyleSheet` with custom UI components (no UI library), Inter font, Ionicons          |
| Charts           | Custom bar and progress components built from Views (no chart library)                             |
| Testing          | Jest 30 with `jest-expo`, React Native Testing Library 14                                          |
| Quality          | ESLint 9 (`eslint-config-expo`), Prettier 3, GitHub Actions CI                                     |
| Builds           | EAS Build profiles: development client APK, preview APK, production app bundle                     |

## Architecture

SubTrack is organised in layers, and each layer imports only from the layers below it. ESLint enforces these
boundaries.

```
Routes (src/app)            thin Expo Router screens: read route params, render a feature screen
        │
Features (src/features)     screens, components, hooks and view models for each feature
        │
Store (src/store)           Zustand stores; every change goes through a repository
        │
Data (src/data)             repositories, Zod schemas, migrations, storage adapters, exchange-rate client
        │
Domain (src/domain)         pure TypeScript business rules: money, dates, billing, payments, reminders
```

Supporting layers are `src/components/ui` (reusable UI components), `src/theme` (design tokens and theme
provider), `src/lib` (formatting helpers), `src/notifications` (reminder scheduling) and `src/config` (app
defaults).

### Data flow

```
UI component → hook → Zustand store → repository → storage adapter → AsyncStorage
```

- Screens never touch storage directly. A store action asks a repository to save the data and updates its own
  state only after the write succeeds, so the UI never shows data that failed to save.
- Storage sits behind a `KeyValueStorage` interface, so AsyncStorage could be replaced (for example by SQLite or a
  cloud service) without changing the UI. Tests use an in-memory version of the same interface.

### Key design decisions

- **Local-first.** All data lives on the device, and everything except currency conversion works offline. The
  only network code is a single exchange-rate client file, and ESLint blocks `fetch` and similar APIs everywhere
  else.
- **Integer money.** Amounts are stored as integers in the smallest currency unit (`149900` = ₹1,499.00), so
  floating-point rounding never affects money. When converting, totals are added within each currency and rounded
  once at the end.
- **Calendar dates as strings.** Billing dates are `YYYY-MM-DD` strings with arithmetic on UTC calendar days, so
  time zones and daylight saving never move a due date. Domain functions receive "today" as a parameter, which
  makes them deterministic and easy to test.
- **A pure domain layer.** `src/domain` has no React, Expo or I/O imports, and most of the unit tests are
  concentrated there.
- **Reminders by reconciliation.** The app doesn't schedule a notification after each individual change. Instead,
  it rebuilds the reminder plan from current state and updates the operating system's schedule to match. Running
  it twice changes nothing, and it touches only SubTrack's own notifications.
- **Validated persistence.** Every record is checked with Zod when loaded and before it is written. All
  subscriptions and payments are saved together in one versioned record, so a subscription and its first payment
  are written in a single step.

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org) `^22.13.0`, `^24.3.0` or `>=26.0.0` (as required by React Native), with npm
- [Git](https://git-scm.com)
- An Android phone with [Expo Go](https://expo.dev/go) installed for SDK 58, or an Android emulator

### Install and run

These commands work in PowerShell, Command Prompt or Git Bash on Windows, and in any shell on macOS or Linux.

```bash
git clone https://github.com/ChiragMalik4/SubscriptionTracker.git
cd SubscriptionTracker
npm ci
npm start
```

`npm start` starts the Expo development server. Scan the QR code with Expo Go on your phone (make sure the phone and
computer are on the same network), or press `a` to open the app in a running Android emulator.

Expo Go covers everyday development, including local notifications. A **development build** made with EAS
(`eas build -p android --profile development`, which needs an Expo account) is the best way to test notifications
thoroughly, and a **preview build** shows the real splash screen and launcher icons.

## Testing and quality checks

```bash
npm run validate
```

This runs every check that CI runs:

| Step       | Command                | Checks                                                    |
| ---------- | ---------------------- | --------------------------------------------------------- |
| Type check | `npm run typecheck`    | `tsc --noEmit` with strict TypeScript                     |
| Lint       | `npm run lint`         | ESLint, including the architecture and network boundaries |
| Formatting | `npm run format:check` | Prettier                                                  |
| Tests      | `npm test`             | Jest: **825 tests in 69 suites**                          |

The tests cover:

- **Domain rules:** billing dates, money parsing and conversion, payment rules and reminder planning.
- **Repositories and migrations:** run against in-memory storage.
- **Stores:** state changes, including the exchange-rate store, which uses a fake client so no test touches the
  network.
- **Persistence across app restarts.**
- **Screens and components:** rendered with React Native Testing Library.
- **Startup sequence:** the root layout's order (splash screen, fonts, settings), the error boundary and the
  "Page not found" route.

GitHub Actions runs `npm ci` and `npm run validate` on Node 24 for every push and pull request to `main`.

## Project structure

```
src/
├── app/              Expo Router routes: (tabs)/ for Home, Subscriptions, Insights and Settings,
│                     subscription/ for add, details, edit and record payment
├── features/         home, subscriptions, insights, settings, errors: screens, components, hooks, view models
├── components/       ui/ (Button, Card, TextField, DateField, BarChart, ...) and navigation/ (tab bar)
├── store/            Zustand stores for subscriptions, settings and exchange rates; data management
├── data/             storage adapters, repositories, Zod schemas, migrations, backup format, rate client
├── domain/           pure business rules: money, date, billing, subscription, payment, reminder, settings
├── notifications/    reminder requests, scheduling, sync, permission and tap handling
├── lib/              formatters bound to currency and locale, shared hooks, navigation helpers
├── theme/            colours, spacing, typography, shapes, ThemeProvider
├── config/           app defaults
└── test/             fixtures, render helpers and mocks used by the tests
```

Design notes are in [`docs/design/`](docs/design/).

## Limitations and future work

SubTrack is a working local app, not a finished product. It currently does **not** have:

- **Accounts, a backend or cloud sync.** Data stays on one device. Moving it between devices means exporting and
  importing a backup file.
- **A Google Play release.** The app is not published on any store. EAS build and submit configuration is
  prepared, but nothing has been submitted.
- **iOS testing.** The project includes iOS configuration, but development and testing have been on Android only.
- **Automatic payment detection.** Payments are recorded by hand; the app has no bank or store integrations.
- **Historical exchange rates.** Past payments are converted at the latest rates, not the rates on the day they
  were paid.
- **Push notifications.** Reminders are local, with a fixed reminder time. Delivery is best-effort: Android
  battery saving can delay them.
- **A complete accessibility pass** (screen reader labels for charts, testing at large font sizes). This is planned
  but not done.

Possible future work includes accounts with cloud sync, historical exchange rates, per-subscription reminder times,
a saved sort preference, and a way to restore the recovery copies kept on the device.

## Licence

Released under the [MIT License](LICENSE). Copyright © 2026 Chirag Malik.
