---
description: Chỉ mục tham chiếu toàn bộ bộ quy tắc và tiêu chuẩn kỹ thuật SHD OneERP
---

# 99 — REFERENCE INDEX & SYSTEM STANDARDS

Tài liệu này tổng hợp cấu trúc tra cứu các quy chuẩn kỹ thuật, kiến trúc và phát triển tính năng cho hệ thống **SHD OneERP**.

## 1. Bản đồ quy tắc phát triển (.claude/rules)

| Tệp quy tắc | Nội dung cốt lõi | Phạm vi áp dụng |
|---|---|---|
| [`00-stack-reality.md`](file:///.claude/rules/00-stack-reality.md) | Công nghệ bắt buộc (.NET 10, React 18, SQL Server), ranh giới lớp Clean Architecture, persisted split (EF Core Command vs SP Query). | Toàn hệ thống |
| [`10-migration-workflow.md`](file:///.claude/rules/10-migration-workflow.md) | Quy chuẩn migration SQL viết tay, định danh timestamp version, cấm EF migrations, tính bất biến và idempotent. | `database/migrations/*` |
| [`15-backend-stored-procedure.md`](file:///.claude/rules/15-backend-stored-procedure.md) | Mẫu viết Stored Procedure cho business GET, phân trang server-side, whitelist sorting, parameterized queries, phân quyền scope. | `database/migrations/*`, `Infrastructure/Persistence/StoredProcedures/*` |
| [`20-frontend-component-rules.md`](file:///.claude/rules/20-frontend-component-rules.md) | Bộ UI primitives (PageContainer, Card, DataGrid, Modal, Drawer), React 18 strict mode, cấm fetch/axios tùy tiện, quản lý trạng thái qua Zustand & TanStack Query. | `frontend/src/*` |
| [`25-ui-ux-experience.md`](file:///.claude/rules/25-ui-ux-experience.md) | Tiêu chuẩn trải nghiệm người dùng ERP (Loading, Empty, Error, 403, 409 Conflict), giao diện tiếng Việt, thông báo Sonner Toast. **Responsive bắt buộc**: ma trận viewport kiểm thử (1280×540, 1440×800, 900×600, 375×812), biến thể Tailwind `short:` cho màn hình thấp, toolbar một hàng. **Chiều cao bảng đo, không đoán** (mục 4): `useViewportFitHeight` / `BaseDataGrid fitViewport`, cấm `calc(100dvh-<hằng số>)`. **Tiết chế nội dung phụ** (mục 6): một nhãn chính + tối đa một dòng phụ là dữ liệu; chữ giải thích vào tooltip. | `frontend/src/*` |
| [`30-bug-fix-protocol.md`](file:///.claude/rules/30-bug-fix-protocol.md) | Quy trình cô lập lỗi, kiểm thử hồi quy (Regression Test First), bảo toàn dữ liệu và tuân thủ audit log. | Toàn hệ thống |
| [`40-permission-codes.md`](file:///.claude/rules/40-permission-codes.md) | Danh mục mã quyền Direct GBAC (`module.resource.action`), quy tắc đặt mã và phạm vi cấp quyền (Global, LegalEntity, BusinessUnit, Branch). Bộ action chuẩn: `.view`, `.create`, `.edit`, `.delete`, `.approve`, `.manage`, `.import`, `.export` (`.import`/`.export` là action **độc lập**, không gộp vào `.manage`). | Backend, DB Seeds, Frontend Guards |
| [`50-do-and-dont.md`](file:///.claude/rules/50-do-and-dont.md) | Bảng điều cấm kỵ và thực hành bắt buộc trong dự án (Không hardcode admin secret, không LINQ cho business GET, không mock fallback giả tạo). **Thông báo** (DO 8): chỉ gửi qua `INotificationService` để tuân thủ cấu hình bật/tắt theo sự kiện; mã `NTF-…` khai báo bằng migration. | Toàn hệ thống |
| [`60-shdoneerp-student-dossier-compliance.md`](file:///.claude/rules/60-shdoneerp-student-dossier-compliance.md) | Rule bổ sung cho nhiệm vụ STU-01 / ADM-01 (hồ sơ du học). | Khi làm STU-01 / ADM-01 |

Các tệp này ở định dạng Claude Code đọc được (`.md`, frontmatter `paths:`): rule không có `paths` được nạp ở mọi phiên, rule có `paths` được nạp khi agent đọc tệp khớp đường dẫn.

Quy tắc kiểm được bằng máy không nằm ở đây dưới dạng văn xuôi: chúng là guard test chạy trong `check.ps1`. Danh sách "quy tắc nào do test nào giữ" và các điểm reviewer phải tự đọc: [`CODING_STANDARDS.md`](file:///CODING_STANDARDS.md).

## 2. Tài liệu kiến trúc & nghiệp vụ (docs/)

1. [`00_PROJECT_VISION.md`](file:///docs/00_PROJECT_VISION.md): Tầm nhìn sản phẩm, bối cảnh đa công ty hệ sinh thái SHD Corp.
2. [`01_BUSINESS_CONTEXT.md`](file:///docs/01_BUSINESS_CONTEXT.md): Khái niệm phân biệt bắt buộc (`LegalEntity` ≠ `BusinessUnit` ≠ `Branch`; `Party` ≠ `ApplicationUser`).
3. [`02_ARCHITECTURE.md`](file:///docs/02_ARCHITECTURE.md): Kiến trúc Clean Architecture + Modular Monolith và Persistent CQRS Split.
4. [`03_DOMAIN_MAP.md`](file:///docs/03_DOMAIN_MAP.md): Bản đồ phân hệ Domain (Foundation, Identity, Organization, Party360).
5. [`04_DATA_MODEL.md`](file:///docs/04_DATA_MODEL.md): Mô hình dữ liệu cơ sở và quan hệ thực thể.
6. [`05_AUTHORIZATION.md`](file:///docs/05_AUTHORIZATION.md): Cơ chế phân quyền Direct GBAC v4.2 và kiểm soát đa chiều Scope.
7. [`06_API_CONVENTIONS.md`](file:///docs/06_API_CONVENTIONS.md): Chuẩn thiết kế RESTful API, mã lỗi chuẩn hóa `{code, message, traceId}`.
8. [`07_UI_UX_STANDARDS.md`](file:///docs/07_UI_UX_STANDARDS.md): Tiêu chuẩn thiết kế giao diện doanh nghiệp thống nhất.
9. [`08_ROADMAP_BACKLOG.md`](file:///docs/08_ROADMAP_BACKLOG.md): Lộ trình triển khai, trạng thái các Phase và Top Backlog Items.
10. [`09_SETUP_AND_RUN.md`](file:///docs/09_SETUP_AND_RUN.md): Hướng dẫn thiết lập môi trường dev và kiểm thử.
11. [`10_ADR.md`](file:///docs/10_ADR.md): Bản ghi quyết định kiến trúc kỹ thuật (Architecture Decision Records).
12. [`11_DISCOVERY_DECISIONS.md`](file:///docs/11_DISCOVERY_DECISIONS.md): Bảng đăng ký câu hỏi mở và quyết định nghiệp vụ cần PO phê chuẩn (NEEDS_PO).

## 3. Bản đồ ERP UI Skills (`.agents/skills/`) ↔ `.claude/rules/`

Quy tắc cầu nối tự động tại [`.agents/rules/claude-rules-map.md`](file:///.agents/rules/claude-rules-map.md) (mọi xung đột ưu tiên `.claude/rules/*.md`):

| Antigravity Skill | Rules nguồn trong `.claude/rules/` | Phạm vi áp dụng |
|---|---|---|
| [`erp-ui-architecture`](file:///.agents/skills/erp-ui-architecture/SKILL.md) | `00-stack-reality.md`, `20-frontend-component-rules.md` (§1, §2, §4), `25-ui-ux-experience.md` (§3–§5) | Layout toàn màn hình, `controlSize.ts`, `SideDrawer` 70%/100%, responsive `short:` & 4 viewport |
| [`erp-datagrid-patterns`](file:///.agents/skills/erp-datagrid-patterns/SKILL.md) | `20-frontend-component-rules.md` (§1, §4), `25-ui-ux-experience.md` (§2, §4, §5), `40-permission-codes.md`, `50-do-and-dont.md` | Quy tắc 2 hàng, `InlineFilterChips`, `StatusBadge`, `EmployeeNameTag`, bulk actions, `<Can>` |
| [`erp-forms-workflows`](file:///.agents/skills/erp-forms-workflows/SKILL.md) | `00-stack-reality.md` (§3), `20-frontend-component-rules.md` (§1, §3, §4), `25-ui-ux-experience.md` (§1, §2), `40-permission-codes.md`, `50-do-and-dont.md` | Form RHF + Zod, `FORM_GRID`/`FORM_SECTION`, `ConfirmDialog`, `409 Conflict`, luồng duyệt & quyền |
| [`erp-dashboard-analytics`](file:///.agents/skills/erp-dashboard-analytics/SKILL.md) | `20-frontend-component-rules.md` (§1, §3), `25-ui-ux-experience.md` (§3–§5), `50-do-and-dont.md` | `StatCard`, `CollapsibleCard` (thu gọn mặc định trên màn lưới), `LineChart`, API thật |
| [`erp-ui-qa-audit`](file:///.agents/skills/erp-ui-qa-audit/SKILL.md) | `20`, `25`, `30-bug-fix-protocol.md`, `40`, `50`, `60-shdoneerp-student-dossier-compliance.md` | Kiểm thử 6 trạng thái UI, 4 viewport, `tsc --noEmit`, `build`, quyền & evidence trước DONE |


