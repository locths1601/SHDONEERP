# SHD OneERP — Mapping `.claude/rules/` ↔ `.agents/skills/`

Thư mục `.claude/rules/*.mdc` là **nguồn chân lý duy nhất (Single Source of Truth)** cho quy chuẩn kỹ thuật và UI/UX của dự án SHD OneERP. Khi làm việc với giao diện (`frontend/**/*`), agent PHẢI đối chiếu cả `.claude/rules/*.mdc` tương ứng lẫn skill trong `.agents/skills/` theo bảng map sau:

## Bản đồ Rule ↔ ERP UI Skill

| ERP UI Skill (`.agents/skills/`) | Rules bắt buộc trong `.claude/rules/` | Tài liệu / Code gốc liên quan |
|---|---|---|
| `erp-ui-architecture` | `00-stack-reality.mdc`, `20-frontend-component-rules.mdc` (§1, §2, §4), `25-ui-ux-experience.mdc` (§3, §4, §5) | `docs/07_UI_UX_STANDARDS.md`, `frontend/src/lib/controlSize.ts`, `frontend/src/stores/drawerScaleStore.ts`, `frontend/src/hooks/useMediaQuery.ts`, `frontend/tailwind.config.js` |
| `erp-datagrid-patterns` | `20-frontend-component-rules.mdc` (§1, §4), `25-ui-ux-experience.mdc` (§2, §4, §5), `40-permission-codes.mdc`, `50-do-and-dont.mdc` (DO #6, DON'T #6) | `frontend/src/components/common/PageContainer.tsx`, `ListToolbar.tsx`, `DataGrid.tsx`, `InlineFilterChips.tsx`, `StatusBadge.tsx`, `frontend/src/features/hrm-shared/EmployeeNameTag.tsx` |
| `erp-forms-workflows` | `00-stack-reality.mdc` (§3), `20-frontend-component-rules.mdc` (§1, §3, §4), `25-ui-ux-experience.mdc` (§1, §2), `40-permission-codes.mdc`, `50-do-and-dont.mdc` (DO #3, #4, #5; DON'T #6) | `frontend/src/components/common/SideDrawer.tsx`, `Modal.tsx`, `ConfirmDialog.tsx`, `Can.tsx`, `SaveStatusIndicator.tsx`, `frontend/src/lib/controlSize.ts` |
| `erp-dashboard-analytics` | `20-frontend-component-rules.mdc` (§1, §3), `25-ui-ux-experience.mdc` (§3, §4, §5), `50-do-and-dont.mdc` (DON'T #6) | `frontend/src/components/common/StatCard.tsx`, `CollapsibleCard.tsx`, `LineChart.tsx`, `Skeleton.tsx`, `EmptyState.tsx` |
| `erp-ui-qa-audit` | `20-frontend-component-rules.mdc`, `25-ui-ux-experience.mdc`, `30-bug-fix-protocol.mdc`, `40-permission-codes.mdc`, `50-do-and-dont.mdc`, `60-shdoneerp-student-dossier-compliance.mdc` (khi làm STU-01/ADM-01) | `frontend/src/components/common/`, `frontend/tailwind.config.js` |

## Nguyên tắc ưu tiên
1. **Preflight bắt buộc**: Trước khi tạo hoặc sửa màn hình frontend, đọc các file `.claude/rules/*.mdc` được map ở bảng trên để đảm bảo không lệch quy chuẩn mới nhất.
2. **Thứ tự ưu tiên khi xung đột**: `.claude/rules/*.mdc` luôn có quyền ưu tiên cao hơn phần hướng dẫn chung trong `.agents/skills/erp-*`.
3. **Không fake DONE**: Mọi UI dữ liệu phải kết nối `services/*Service.ts` + TanStack Query tới API backend thật (Rule 20 §3 & Rule 50 DON'T #6).
