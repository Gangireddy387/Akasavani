# Akasavani design system

Single source of roles for colors, buttons, surfaces, and motion. Themes change **values**, not structure.

## Appearances & scheme

| Control | Values | DOM |
|---|---|---|
| Appearance | `coastal` · `monsoon` · `harbor` | `html[data-appearance]` |
| Scheme | `light` · `dark` | `html[data-scheme]` |

Pick both in **Profile → Appearance**.

## Color roles

Use these — do not invent one-off button colors.

| Role | Use |
|---|---|
| `primary` / `on-primary` | Main CTAs (Post, Search, Publish, Approve) |
| `primary-container` / `on-primary-container` | Soft brand fills (nav CTA, chips) |
| `secondary` / `on-secondary` | Strong alternate filled |
| `secondary-container` / `on-secondary-container` | Tonal / quiet filled |
| `tertiary`* | Highlights, warning chips — **not** main buttons |
| `background` / `on-background` | Page |
| `surface` / `on-surface` | Cards, panels, inputs |
| `surface-variant` / `on-surface-variant` | Ghost fills, muted text |
| `outline` / `outline-strong` | Borders |
| `error`* / `success`* | Destructive / positive |
| `inverse-surface` / `on-inverse` | Hero / on-dark |

\* Plus matching `*-container` / `on-*-container`.

### State tokens

`--state-hover` · `--state-pressed` · `--state-focus` · `--state-focus-ring` · `--state-selected` · `--state-disabled`

### Elevation

`--elevation-0` … `--elevation-3` (`--shadow` → elevation-2)

### Motion

`--duration-fast` · `--duration-normal` · `--duration-slow`  
`--ease-standard` · `--ease-emphasized`

### Icons

CSS: `--icon-sm` / `--icon-md` / `--icon-lg`  
TS: `ICON_SM` / `ICON_MD` / `ICON_LG` in `src/shared/appearance/icons.ts`

## Components & variants

### Button

`primary` · `secondary` · `tonal` · `outline` · `ghost` · `danger` · `link`  
Sizes: `sm` · `md` · `lg`

| Job | Variant |
|---|---|
| Main action | `primary` |
| Strong alternate | `secondary` |
| Soft filled | `tonal` |
| Bordered | `outline` |
| Cancel / quiet | `ghost` |
| Destructive | `danger` |
| Inline text | `link` |

### Chip

`primary` · `success` · `tertiary` · `neutral` · `error`

### Badge

Compact counts: `primary` · `success` · `tertiary` · `error` · `neutral`

### Banner / Toast

`info` · `success` · `warning` · `danger`

### Empty / loading

`EmptyState` · `Spinner` · `Skeleton`

### List selection

`.list-row` + `.is-selected` → `--state-selected`

## Typography & space

- Fonts: `--font-display` (Fraunces), `--font-body` (Manrope)
- Type: `--fs-xs` … `--fs-hero`
- Space: `--space-1` … `--space-6`, plus page/panel/card/shell
- Radius: flat (`0`) on tablet / desktop; rounded on phones (below)

## Phone layer (≤ 767px)

Lives in `src/styles/10-mobile.css`. Its token block is the starting theme for the native apps.

- Admin: a home screen of review tiles and lists; tap a section to open it, back to return. The tab strip is tablet / desktop only
- Font: the phone's system font (San Francisco / Roboto, Noto for Telugu and Hindi); Fraunces only in the wordmark
- Radius: `8` / `12` / `16`, sheets `24`
- App bar `--app-bar-h` (56px), tab bar `--nav-h` (64px), touch target `--touch` (44px)
- Tab pages have no back button; deeper pages do
- Compose and filters open as bottom sheets; an open chat thread hides both bars

## Rules

1. Filled CTAs on a screen share **primary** (or tonal/outline for secondary actions).
2. Never hardcode Coastal teal `rgba(18,122,147)` — use `var(--primary)` / `color-mix`.
3. Forms: focus → `--state-focus*`; error → `--error*`; disabled → `--state-disabled`.
4. Prefer shared UI exports from `@/shared/components/ui`.
