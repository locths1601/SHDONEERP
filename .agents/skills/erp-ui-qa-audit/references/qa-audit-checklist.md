# ERP UI/UX QA Sign-Off Checklist

## 1. Functional States
- [ ] Loading skeleton matches layout geometry (no CLS jump).
- [ ] Empty state distinguishes "no data" vs "filtered empty" with actionable CTA.
- [ ] Error state shows friendly copy, `traceId` (when present), and Retry button.
- [ ] Success state formats numbers (`tabular-nums`), currency, dates, and `StatusBadge` correctly.
- [ ] 403 Forbidden renders an explicit access-denied message.
- [ ] 409 Conflict prompts user and offers Reload Latest without silently overwriting.

## 2. Layout & Viewport Matrix
- [ ] `1280×540`: no page horizontal scroll; ≥ 5 visible grid rows; primary CTAs clickable.
- [ ] `1440×800`: clean 2-row header+toolbar; balanced density.
- [ ] `900×600`: secondary labels collapse to icon + tooltip; toolbar stays 1 row.
- [ ] `375×812`: mobile sidebar drawer + full-screen SideDrawer; zero overflow.
- [ ] No `max-w-*` choking operational workspaces; no hardcoded `h-[600px]` work areas.

## 3. Interaction, Theme & Accessibility
- [ ] **DataGrid Suite (`common/datagrid`)**: Table views use `BaseDataGrid` with `gridStorageKey`, 3-dot column header menu (Auto-fit, Sort, Pin, Hide, Quick Filter), Group By, Conditional Formatting, Row Height, Column Picker, Excel range selection + `Ctrl+C` TSV copy + Footer Sum/Avg stats.
- [ ] No `window.alert` / `window.confirm`; destructive actions use `ConfirmDialog`.
- [ ] Unified control heights (`xs`/`sm`/`md`/`lg`) and `rounded-md` across inputs & buttons.
- [ ] Light mode and Dark mode both verified (surfaces, borders, badges, charts).
- [ ] Icon-only buttons have `aria-label` + `title`; keyboard focus & `Esc` behavior verified.
- [ ] Filter/search/pagination state preserved on List → Detail → Back navigation.
