---
version: 1
slug: "frontend-src-pages-dashboardpage-tsx"
primary_target: "frontend/src/pages/DashboardPage.tsx"
related_targets: ["frontend/src/components/layout/Sidebar.tsx","frontend/src/components/layout/Header.tsx"]
---

Scope: app shell (Sidebar + Header in frontend/src/components/layout) and the home page (frontend/src/pages/DashboardPage.tsx). Mode: Operate.

Audience: SHD Corp staff and managers opening the app each morning on laptops. Job: see the work waiting for them, read the group's numbers, jump into a module.
Constraints: keep every existing data block and permission gate; Theme Studio keeps all old presets; rules 20/25 (viewport matrix, short:, light/dark).

## Direction contract

THESIS: Frosted glass is the layer of chrome and summary floating over the working day; the ambient light behind it is the SHD brand plus the time of day. Refuses the flat white admin template with a grey sidebar and a row of identical KPI cards.

OWN-WORLD: Cool pale ground (#EDEFF4 light, #0B0C11 dark) lit by large soft fields of SHD red #D92528, coral #E86245 and a slate-indigo counterweight, with a fine grain. Panels are white glass (62% light / 55% dark), 20px blur, a hairline white rim with a specular top edge, soft offset shadow, radius 16px. Accent stays SHD red; buttons coral.

STORY: The visitor reads the greeting and how many things need attention, scans the four group figures in one strip, sees today's tasks and alerts before charts, and reaches any module from the shortcuts or the glass menu.

FIRST VIEWPORT: Glass rail + function panel on the left; translucent header across the top. In the main area, one wide glass slab: date, greeting, attention summary and quick actions on the left; a four-cell figure strip (students, new 30 days, visa/departed, HR movement) divided by hairlines on the right/below. Under it a row of module shortcuts as glass tiles. Then a two-column grid: today's tasks, alerts and bottlenecks (2/3) beside recent dossiers and top counsellors (1/3); trends and dossier progress below. Primary action: "Nhập nhanh học viên" in the slab.

FORM: Glassmorphism, pinned by the owner. Signature move: the ambient light follows the time of day (morning cool and bright, afternoon warm coral, evening deep indigo), matching the greeting. Motion: the slab frosts in once on load (blur deepens); nothing else animates.
seed: none (pinned) — "tôi muốn xây dựng menu & trang chủ theo kiểu glassmorphism"; "Mặc định & thêm preset Glass vào theme studio"; "Giữ nội dung, đổi bố cục".

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
