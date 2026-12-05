---
name: SHD OneERP
description: Multi-company ERP for SHD Corp; default look "SHD Kính Mờ", frosted glass chrome over a brand light that follows the time of day.
colors:
  shd-red: "#D92528"
  shd-red-night: "#EF4447"
  coral: "#E86245"
  coral-night: "#F27254"
  cool-ground: "#EDEFF4"
  night-ground: "#0B0C11"
  indigo-field: "#5C6CC4"
  ink: "#18181B"
  ink-night: "#F4F4F6"
  slate-ink: "#4C576A"
  slate-ink-night: "#AEB5C4"
  sidebar-heading: "#0F172A"
  sidebar-text: "#2B3445"
  glass-white: "rgb(255 255 255 / 0.55)"
  glass-white-focal: "rgb(255 255 255 / 0.46)"
  glass-white-strong: "rgb(255 255 255 / 0.76)"
  glass-night: "rgb(22 24 33 / 0.46)"
  glass-night-strong: "rgb(26 28 38 / 0.72)"
  glass-rim: "rgb(255 255 255 / 0.75)"
  glass-edge: "rgb(255 255 255 / 0.95)"
  glass-divider: "rgb(30 35 60 / 0.07)"
  glass-fill: "rgb(255 255 255 / 0.5)"
  glass-fill-hover: "rgb(255 255 255 / 0.85)"
typography:
  headline:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.33
    letterSpacing: "-0.025em"
  figure:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: "2rem"
    letterSpacing: "-0.025em"
    fontFeature: "tnum"
  title:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: "1rem"
  label:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 400
    lineHeight: "1rem"
  nav-group:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "10.5px"
    fontWeight: 600
    letterSpacing: "0.06em"
rounded:
  control: "6px"
  nav-item: "8px"
  tile: "12px"
  panel: "16px"
  pill: "9999px"
spacing:
  page-gap: "16px"
  page-gap-short: "10px"
  panel-header: "44px"
  panel-pad: "16px"
  panel-pad-tight: "12px"
  tile-gap: "8px"
components:
  button-primary:
    backgroundColor: "{colors.coral}"
    textColor: "#FFFFFF"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "32px"
    typography: "{typography.body}"
  button-glass:
    backgroundColor: "{colors.glass-fill}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "32px"
  button-glass-hover:
    backgroundColor: "{colors.glass-fill-hover}"
  glass-panel:
    backgroundColor: "{colors.glass-white}"
    rounded: "{rounded.panel}"
  glass-panel-focal:
    backgroundColor: "{colors.glass-white-focal}"
    rounded: "{rounded.panel}"
    padding: "16px 20px 14px"
  module-tile:
    backgroundColor: "{colors.glass-fill}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tile}"
    padding: "10px 12px"
  nav-item-active:
    backgroundColor: "rgb(255 255 255 / 0.92)"
    textColor: "{colors.shd-red}"
    rounded: "{rounded.nav-item}"
    height: "32px"
  header:
    backgroundColor: "rgb(255 255 255 / 0.42)"
    height: "56px"
---

# Design System: SHD OneERP

## Overview

**Creative North Star: "Glass Over the Working Day"**

The app shell (two-column menu, header) and the home page are panes of frosted glass floating over a light field. The field is the SHD brand: a cool pale ground lit by a soft red-coral light source with an indigo counterweight and a fine grain. That light source moves with the time of day (morning high and cool, midday overhead, afternoon low and coral, evening low and deep indigo), and the home greeting is worded from the same clock, so chrome and copy agree about when it is.

Glass is reserved for chrome and summary: the shell, the home page, and report or dashboard screens (owner's decision, 2026-12-05: Báo cáo công việc, Phân tích nghỉ việc, Việc cần làm nhân sự). Work screens (lists, grids, forms, drawers) stay dense and legible under the binding rules in `.claude/rules/20-frontend-component-rules.md` and `.claude/rules/25-ui-ux-experience.md`; this file records the visual world and does not restate those rules. The material is a theme switch, not a hard dependency: the default preset "SHD Kính Mờ" (`shd-glass`) sets `material: 'glass'`, which writes `html[data-material='glass']`; the other thirteen presets in Theme Studio are solid, and every glass class falls back to an opaque card for them.

Density stays calm and high: 12-13px working text, 44px panel headers, hairline dividers instead of nested boxes, and one focal slab on the home page instead of a row of identical KPI cards.

**Key Characteristics:**
- Cool pale ground (light) or near-black ground (dark), never pure white behind glass.
- SHD red marks where you are; coral marks the one thing to do.
- Glass panes carry a white rim, a brighter specular top edge and a soft, low-contrast drop shadow.
- Ambient light follows the daypart; nothing else in the world moves on its own.
- Solid presets reuse the same markup and render as flat cards.

## Colors

Two brand reds over cool neutrals; everything else is translucency.

### Primary
- **SHD Logo Red** (`shd-red`; `shd-red-night` in dark): the accent. Active menu item text and bar, rail badge of the selected module, focus ring, `primary-soft` icon chips on panel headers and shortcuts, ratio bars under figures. It tells the user where they are, never what to press.

### Secondary
- **SHD Coral** (`coral`; `coral-night` in dark): the primary button colour (`--btn-primary`), with white text. On the home page it appears once: the "Nhập nhanh học viên" quick action in the greeting slab, with a coral glow (`0 6px 16px -8px rgb(232 98 69 / 0.8)`). Coral is also the warm half of the ambient light.

### Tertiary
- **Indigo Field** (`indigo-field`): exists only in the ambient light as the cool counterweight to the red-coral source (top right, ~30% alpha, deeper in the evening). It also tints one KPI icon chip. It is not a UI accent.

### Neutral
- **Cool Ground** (`cool-ground`) / **Night Ground** (`night-ground`): the page behind the glass. With glass active `--app-bg` is `transparent` and the ground is painted by the ambient layer.
- **Ink** (`ink` / `ink-night`): body and heading text.
- **Slate Ink** (`slate-ink` / `slate-ink-night`): secondary text on glass. It is pushed darker (light) and lighter (dark) than the solid presets' muted text so it holds WCAG AA while the light behind the pane shifts.
- **Sidebar Heading / Sidebar Text** (`sidebar-heading`, `sidebar-text`): menu text on the light glass rail; dark mode uses `#F7F8FB` / `#D9DCE5`.
- **Glass whites** (`glass-white`, `glass-white-focal`, `glass-white-strong`, `glass-rim`, `glass-edge`, `glass-divider`, `glass-fill`, `glass-fill-hover`): the translucent layer, in light mode. Dark mode equivalents are generated in `glassTokens()` in `frontend/src/lib/themeEngine.ts` (`glass-night` 46%, rim 10% white, divider 7% white).

Status colours (success, info, warning, purple, danger, neutral) are owned by `StatusBadge` and rule 20; they are not part of this palette.

### Named Rules
**The Two Reds Rule.** Red says "you are here", coral says "do this". Never swap them, and never put a coral button and a red button side by side.

**The Ground Is Never White Rule.** Glass only reads as glass over the lit cool ground. A glass pane on `#FFFFFF` is a grey card; if the ambient layer is absent, the material is solid.

## Typography

**Display Font:** none; the system has no display role.
**Body Font:** the platform UI stack (Tailwind `font-sans`: `ui-sans-serif, system-ui, sans-serif`).
**Label/Mono Font:** the platform mono stack, only for keyboard hints (`Ctrl K`).

**Character:** Plain, native and dense; the hierarchy comes from weight and size steps inside a 10-24px range, with tabular figures for every number.

### Hierarchy
- **Headline** (700, 24px, tight tracking; 20px on phones, 18px on short viewports): the home greeting only ("Chào buổi chiều, …").
- **Figure** (600, 24px / 32px, tabular): the four figures in the greeting slab; 20px on short viewports.
- **Title** (600, 13px): panel headers, module shortcut names, today-task text.
- **Body** (400-500, 12px): row text, hints, quick-action labels.
- **Label** (400, 11px): secondary hints, counts, chip text.
- **Nav group** (600, 10.5px, uppercase, 0.06em tracking): menu group headings only.

### Named Rules
**The Tabular Rule.** Every figure, count and percentage uses `tabular-nums` so columns of numbers align.

## Layout

The shell is a sticky two-column glass menu (56px module rail plus 204px function list, 260px total, collapsing to the rail with Ctrl+B) and a sticky 56px glass header (48px on short viewports). Below 1024px the menu is a drawer. The main area is full width, as rule 25 requires.

The home page is a vertical stack with a 16px gap (10px on short viewports):
1. **Greeting slab**, full width: greeting, date and attention summary on the left, quick actions on the right (stacked below `lg`); under it a hairline-divided strip of up to four figure cells (2 columns, 4 from `lg`).
2. **Module shortcuts**: glass tiles in a 3-column grid from `sm`, 6 from `xl`; a horizontal snap-scrolling row on phones.
3. **Work grid**: today's tasks, the alert list and bottlenecks in 2/3; recent dossiers and top counsellors in 1/3 (`xl`).
4. Trend charts (two columns from `lg`), then dossier progress.

The order reflects the product rule that waiting work comes before charts. Panel headers are 44px tall; panel bodies are padded 12px (16px from `sm`).

## Elevation & Depth

Depth comes from translucency and blur, with shadows kept soft and low. There are three layers: the ambient light field (fixed, behind everything), the shell glass (menu and header: blur 24px, saturate 1.6, no shadow of its own), and the content glass (panels: blur 20px, saturate 1.5; the focal slab: blur 28px, saturate 1.7). Each pane has a 1px white rim plus an inset 1px top highlight (`glass-edge`) that reads as a specular edge.

### Shadow Vocabulary
- **Pane** (`inset 0 1px 0 var(--glass-edge), 0 18px 40px -26px rgb(40 30 60 / 0.35), 0 2px 6px -3px rgb(40 30 60 / 0.12)`): every glass panel.
- **Focal pane** (`inset 0 1px 0 var(--glass-edge), inset 0 0 0 1px var(--glass-rim), 0 28px 60px -30px rgb(60 20 40 / 0.45), 0 4px 12px -4px rgb(60 20 40 / 0.14)`): the greeting slab only.
- **Tile lift** (`inset 0 1px 0 var(--glass-edge), 0 6px 16px -10px rgb(30 20 50 / 0.35)`): on hover of a glass tile.
- **Coral glow** (`0 6px 16px -8px rgb(232 98 69 / 0.8)`): the primary quick action.
- **Solid fallback** (`0 1px 2px rgb(15 23 42 / 0.04)`): `.glass-panel` under a solid preset.

### Named Rules
**The One Focal Pane Rule.** Exactly one pane per screen gets the focal treatment (brighter rim, deeper shadow, stronger blur). Everything else is an ordinary pane.

**The Light Moves, Panes Don't Rule.** The ambient light changes with the daypart (`resolveDaypart()` in `frontend/src/lib/daypart.ts`: 05-11 morning, 11-14 midday, 14-18 afternoon, otherwise evening). The only entrance motion is the focal slab frosting in once on load (0.9s, `cubic-bezier(0.16, 1, 0.3, 1)`, blur 2px to full). Nothing else animates on its own.

**The Graceful Glass Rule.** Without `backdrop-filter` support, or under `prefers-reduced-transparency`, panes switch to `glass-white-strong` (76%). Under `prefers-reduced-motion` the frost-in is removed.

## Shapes

The corners step up with size: controls 6px (`rounded-md`, binding per rule 20), menu items and icon chips 8px, shortcut tiles and rail badges 12px, panels and the slab 16px. Count badges and chips are full pills. Lists inside panes have no corners and no boxes: rows are separated by `glass-divider` hairlines and only fill on hover. The selected rail module has a 3.5px red pill bar on its left edge.

## Components

### Buttons
- **Shape:** gently rounded (6px), 32px tall in the slab.
- **Primary:** coral with white text, 12px medium label with a 14px leading icon, coral glow; darkens on hover (`--btn-primary-hover`).
- **Glass secondary:** a `glass-tile`: 50% white fill, white rim, ink text; on hover it goes to 85% white and lifts with the tile shadow.
- **Focus:** 2px ring in SHD red on every interactive element.
- Business-screen buttons follow the size scale in rule 20 (`controlSize.ts`); the 32px slab actions belong to the home page only.

### Chips
- **Style:** glass-tile pills (11px) for the "Đang ổn" group and group counts; severity count pills (rose / amber / sky) on alert rows.

### Cards / Containers
- **Corner Style:** 16px.
- **Background:** `glass-white` (light) / `glass-night` (dark), blur 20px.
- **Shadow Strategy:** Pane shadow (see Elevation & Depth).
- **Border:** 1px `glass-rim`; header separated by a `glass-divider` hairline.
- **Internal Padding:** 44px header with a 24px red-on-soft-red icon chip and a 13px title; body 12-16px.
- **Solid presets:** the same `.glass-panel` renders `hsl(var(--card))` with `hsl(var(--border))` and a 1px shadow.

### Navigation
- **Shell:** `glass-shell` aside and header; rail `rgb(255 255 255 / 0.28)`, list `rgb(255 255 255 / 0.5)`, header `rgb(255 255 255 / 0.42)`.
- **Rail:** 36px icon badges (12px radius) with a 9.5px short label; the selected module has a solid red badge, white icon and red left bar; a red dot marks the module that owns the current route while another one is being browsed.
- **Function list:** 32px items, 12.5px text, 8px radius; the active item is near-opaque white (92%) with red semibold text, a hairline ring and a soft shadow; hover is 62% white.
- **Mobile:** below 1024px a 276px drawer over a 45% slate scrim.

### Greeting Slab (signature)
The one focal pane of the home page: headline greeting worded by daypart, a date plus attention line with a rose "N việc khẩn" pill, quick actions, then a strip of up to four figure cells divided by `glass-divider` hairlines. Each cell has an icon chip, a 12px label, a 24px tabular figure with an optional red ratio bar, and an 11px hint; cells are buttons that open drill-down drawers and fill with `glass-fill` on hover.

### Module Shortcut Tile (signature)
A 12px-radius glass tile per module the user may see: a 36px red-on-soft-red icon chip, a 13px semibold short name, an 11px "N chức năng" count, and an arrow that appears on hover or focus.

### Ambient Light Layer (signature)
A fixed full-viewport layer behind the shell, shown only with glass: a radial "sun" (core plus red mid, 18vw), a diagonal white light band, an indigo field top right, a coral field bottom left, a 5% fractal grain (7% in dark). The daypart moves the sun position, colour and band angle; dark mode swaps in deeper values.

## Do's and Don'ts

### Do:
- **Do** put new home, shell, report or dashboard surfaces in `.glass-panel` and lists inside them as `.glass-row` hairline rows (`.glass-divide` on the list when its items are not links), so solid presets keep working without extra code. Table headers and expanded rows use `.glass-well`; neutral chips and inner tiles use `.glass-tile`. A warning tone goes on as an inset ring (`ring-1 ring-inset ring-amber-…`), because the glass rim overrides border colours.
- **Do** keep exactly one `.glass-panel-focal` per screen.
- **Do** use SHD red for location and state, and coral only for the primary action.
- **Do** use `tabular-nums` for every number.
- **Do** read the daypart from `resolveDaypart()` for anything that depends on the time of day.
- **Do** check text contrast on glass against both the lightest and the darkest point of the ambient light, in light and dark mode.

### Don't:
- **Don't** put glass on work screens (grids, forms, drawers, modals); they stay solid under rules 20 and 25. A report built on the shared `DataGrid` (Workload) counts as a work screen.
- **Don't** put a glass pane over a plain white ground.
- **Don't** nest glass panes inside glass panes; use tiles or hairline rows inside a pane.
- **Don't** add ambient or looping motion beyond the daypart light and the single frost-in.
- **Don't** build the home page's figures as a row of identical boxed KPI cards; they share one strip in the focal pane, divided by hairlines.
