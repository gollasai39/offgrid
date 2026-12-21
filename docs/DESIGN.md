# OFFGRID design system

Calm, warm and monochrome. One warm grey background, slightly lighter cards,
near-black text and controls. Colour is kept for meaning (errors, warnings)
and stays muted. Tokens live in `src/ui/theme.ts`; components in
`src/ui/components.tsx`.

## Colour (light)

| Token | Value | Use |
| --- | --- | --- |
| `bg` | `#DAD3D3` | Screen background |
| `surface` | `#E7E2E1` | Cards, inputs, secondary buttons |
| `text` / `accent` | `#242323` | Primary text, primary buttons |
| `textSecondary` | `#898383` | Supporting text |
| `border` | `#F0EBEA` | Secondary button outline, focus ring |
| shadow | warm grey, 10% | `softShadow()` on cards |

A warm dark palette mirrors these for dark mode.

## Type: Nunito

Loaded in `src/app/_layout.tsx` with `@expo-google-fonts/nunito`. Each weight
is its own family (`font.bold`, `font.extrabold`, …) so Android picks the
right face. Never set `fontWeight` on text; use a `type.*` token or `font.*`.

| Token | Size / weight | Use |
| --- | --- | --- |
| `display` | 36 ExtraBold | Main screen headings, mode name, timer |
| `title` | 32 ExtraBold | Tab headings |
| `h2` | 24 ExtraBold | Section headings, empty states |
| `h3` | 18 Bold | Card headings |
| `body` | 16 SemiBold | Body |
| `small` | 14 Bold | Supporting descriptions |
| `nav` | 16–17 ExtraBold | Bottom navigation |

## Spacing and shape

- 8px scale (`spacing`), 24px screen margins (`SCREEN_MARGIN`).
- Cards: 20 radius, 20 padding, no outline, `softShadow`.
- Buttons: pill, 58px tall; primary dark with white text, secondary surface
  with a white hairline.
- Tabs sit on a "sheet" with rounded bottom corners above a text-only tab bar
  (`src/ui/TabBar.tsx`) whose square indicator glides under the current tab.

## Components

`Screen`, `Title`, `SectionHeader`, `Overline`, `Card`, `ListGroup`/`ListRow`,
`Button`, `LinkButton`, `HoldButton`, `BackButton`, `Chip`, `Badge`,
`SearchField`, `TextField`, `Toggle`, `Checkbox`, `Radio`, `SegmentedTabs`,
`ModeIcon` (monochrome glyph with the mode colour as a small dot),
`EmptyState`, `useConfirm` (bottom sheet), `PressableScale` and `FadeIn`
(motion), and `OffgridDevice` (`src/ui/Device.tsx`, the original OFFGRID puck
illustration, light idle and dark when a session is running).

## Navigation

Four tabs: **Offgrid** (home device screen, also runs sessions), **Routines**
(Schedules and Modes), **Activity** (charts and stats), **Settings**. The
first-run permissions screen is shown once (`src/ui/onboarding.ts`).
