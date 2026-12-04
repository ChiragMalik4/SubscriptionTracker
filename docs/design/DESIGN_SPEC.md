# SubTrack — Design Specification v1.0

**Design direction:** Minimal Modern  
**Primary accent:** Soft Lavender  
**Platform:** React Native + Expo  
**Typography:** Inter / System UI  
**Design reference:** `subtrack-design-v1.png`

---

## 1. Design philosophy

SubTrack should feel:

- Minimal and uncluttered.
- Modern and premium.
- Friendly but professional.
- Easy to navigate.
- Consistent across light and dark modes.

Avoid excessive gradients, strong shadows, unnecessary decoration, and overcrowded screens.

Use whitespace to establish visual hierarchy.

## 2. Colour system

### Light mode

| Token          | Hex       |
| -------------- | --------- |
| Primary        | `#8B5CF6` |
| Primary Light  | `#EDE9FE` |
| Background     | `#FFFFFF` |
| Surface        | `#F6F7FB` |
| Border         | `#E5E7EB` |
| Text Primary   | `#0F172A` |
| Text Secondary | `#64748B` |

### Dark mode

| Token          | Hex       |
| -------------- | --------- |
| Primary        | `#A78BFA` |
| Primary Light  | `#312E81` |
| Background     | `#0B0B0F` |
| Surface        | `#111827` |
| Border         | `#1F2937` |
| Text Primary   | `#F8FAFC` |
| Text Secondary | `#94A3B8` |

### Colour usage rules

- Primary: Main actions, selected navigation, active filters and highlights.
- Primary Light: Soft backgrounds for selected elements.
- Background: Main screen background.
- Surface: Cards, input backgrounds and grouped content.
- Border: Subtle separators and component outlines.
- Text Primary: Headings, values and important information.
- Text Secondary: Supporting information, labels and captions.

Never hardcode these colours inside individual feature components. Always reference centralized theme tokens.

## 3. Typography

Use Inter where practical, with the native system font as a fallback.

| Style                   |  Size | Weight         |
| ----------------------- | ----: | -------------- |
| Display / Large heading | 32 px | Bold (700)     |
| H1 / Screen title       | 26 px | Bold (700)     |
| H2 / Section heading    | 20 px | Semibold (600) |
| H3 / Card heading       | 16 px | Semibold (600) |
| Body                    | 15 px | Regular (400)  |
| Body Small              | 14 px | Regular (400)  |
| Caption                 | 12 px | Medium (500)   |

Use consistent line heights:

- Headings: approximately 1.2 × font size.
- Body: approximately 1.45 × font size.
- Captions: approximately 1.35 × font size.

Use tabular numbers for financial amounts where supported.

## 4. Spacing system

Use a centralized spacing scale:

| Token | Value |
| ----- | ----: |
| xs    |  4 px |
| sm    |  8 px |
| md    | 12 px |
| lg    | 16 px |
| xl    | 24 px |
| 2xl   | 32 px |
| 3xl   | 40 px |

Prefer 16–24 px horizontal screen padding, adapting to available screen width.

## 5. Shape and elevation

### Border radius

| Component    |       Radius |
| ------------ | -----------: |
| Small chips  | 20 px / pill |
| Buttons      |        12 px |
| Inputs       |        12 px |
| Cards        |        16 px |
| Large panels |        20 px |

### Elevation

- Prefer subtle borders over heavy shadows.
- Use restrained elevation, approximately 0–8 px.
- Avoid strong black shadows.
- Maintain the same visual treatment in both themes.

## 6. Component guidelines

### Buttons

- Primary buttons use the primary accent.
- Secondary buttons use surface backgrounds and subtle borders.
- Consistent height around 48 px.
- Rounded corners of 12 px.
- Clear pressed, disabled and loading states.

### Cards

- Use surface colours.
- Rounded corners of 16 px.
- Internal padding around 16 px.
- Use subtle borders.
- Avoid unnecessary decorative elements.

### Inputs

- Minimum height around 48 px.
- Clear labels and placeholders.
- Subtle borders.
- Visible focus and validation states.

### Chips

- Pill-shaped.
- Use primary light backgrounds for selected filters.
- Use neutral surfaces for inactive filters.

### Icons

- Use one consistent outline icon family.
- Keep icons simple and recognizable.
- Selected navigation icons may use filled or highlighted treatments.

## 7. Navigation

Use a bottom tab bar with four tabs:

1. Home
2. Subscriptions
3. Insights
4. Settings

Design:

- Fixed bottom navigation.
- Respect device safe areas.
- Selected tab uses primary accent and a subtle highlighted background.
- Inactive tabs use secondary text colour.
- Use consistent icon dimensions and labels.

## 8. Screen design direction

### Home / Dashboard

- Greeting at the top.
- Monthly spending summary card.
- Spending trend visualization.
- Active subscription and monthly spending summary cards.
- Upcoming renewals list.
- Bottom tab navigation.

### Subscriptions

- Screen title.
- Search action.
- Add subscription action.
- Filter chips: All, Active, Cancelled.
- Subscription list with brand icon, name, price, billing period and next renewal.
- Tapping an item opens its details.

### Insights

- Date-range selector.
- Total spending summary.
- Monthly spending chart.
- Category breakdown.
- Monthly trend.

### Settings

- Account section.
- Appearance preference.
- Currency preference.
- Notifications.
- Data and backup.
- App information.

These are layout guidelines, not instructions to implement all screen functionality in Phase 1.

## 9. Theme behaviour

Support:

- Light mode.
- Dark mode.
- System default.

Theme selection should be centralized and consistently applied across every screen.

Do not duplicate theme definitions across components.

## 10. Responsive design

- Use React Native Flexbox.
- Respect safe areas and device dimensions.
- Avoid fixed screen widths and heights.
- Allow cards and content to adapt to smaller Android devices.
- Support Android first while maintaining iOS compatibility.

## 11. Implementation rules

- Centralize colours, spacing, typography, radii and elevation.
- Use reusable UI components.
- Keep feature-specific styling inside feature components only when necessary.
- Do not introduce unnecessary dependencies.
- Do not implement business logic during the design-system phase.
- Maintain strict TypeScript conventions.
- Follow the existing SubTrack architecture.

## 12. Design acceptance criteria

The implementation should:

- Closely resemble the supplied visual reference.
- Have consistent spacing and typography.
- Work in both light and dark modes.
- Avoid inconsistent hardcoded colours.
- Look correct on a real Android device.
- Remain reusable and easy to extend.

The reference image is the visual source of truth. This specification is the implementation source of truth.
