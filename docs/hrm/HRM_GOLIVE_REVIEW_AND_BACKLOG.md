# HRM — Rà soát Go-live & Backlog ưu tiên (2026-11-30)

> Nguồn: 3 lượt audit chỉ-đọc (nghiệp vụ/menu, backend theo rule 00–60, UI/UX theo rule 20/25 + `.agents/skills/erp-*`).
> Trạng thái: `TODO` / `IN_PROGRESS (agent)` / `DONE` / `BLOCKED_BY_PO`. Mọi mục `NOT_VERIFIED` chưa được coi là PASS (Rule 60 R5).

## 0. Hiện trạng kiểm chứng

| Gate | Kết quả |
|---|---|
| `dotnet build backend/ShdOneErp.sln` | 0 lỗi, 34 cảnh báo (NuGet: `Microsoft.Extensions.Caching.Memory 8.0.0` High; Azure.Identity/MSAL Moderate). Không cảnh báo trong code HRM |
| `dotnet test` (Hrm/Offboarding/HrAction/Employee, không Integration) | 218 PASS / 2 SKIP / 0 FAIL |
| Test Integration SQL | NOT_VERIFIED (cần DB test riêng) |
| `tsc --noEmit` frontend | 0 lỗi |
| ESLint | Không có cấu hình trong repo |

## 1. P0 — chặn Go-live

| ID | Loại | Việc | File chính | Gói |
|---|---|---|---|---|
| SEC-01 | Bảo mật | GET `EmployeesController` (list/detail/360/HĐ/**lương**) không lọc pháp nhân ở service & SP → đọc chéo pháp nhân | `EmployeesController.cs`, `sp_Hrm_Employee_GetPagedList` | BE-1 |
| SEC-02 | Bảo mật/PII | `GET /employees/{id}` trả CCCD/MST/BHXH không che; `sp_Hrm_Employee_Lookup` trả email/SĐT cá nhân | `sp_Hrm_Employee_GetById`, `_Lookup` | BE-1 |
| SEC-03 | Bảo mật | `EmployeeWriteService` không kiểm quyền theo pháp nhân cho sửa/xoá/nghỉ/lương | `EmployeeWriteService.cs` | BE-1 |
| SEC-04 | Bảo mật | `HrActionBulkService` đảo logic scope (xem/export quá trình công tác toàn hệ thống) | `HrActionBulkService.cs:69` | BE-2 |
| SEC-05 | Bảo mật | `HrActionService.GetContext/GetTimeline` không kiểm scope, `canViewComp` any-scope (lộ lương) | `HrActionService.cs:87,489` | BE-2 |
| SEC-06 | Bảo mật | Approve/Reject fail-open khi transition thiếu `requiredPermission` | `HrActionService.cs:1097` | BE-2 |
| FLOW-01 | Nghiệp vụ | API ghi legacy đi vòng quy trình duyệt/offboarding | `EmployeesController.cs:97-151,193,236` | BE-1 |
| FLOW-02 | Nghiệp vụ | Link chết `/hrm/today` | `EmployeesPage.tsx:321` | FE-2 |
| FLOW-03 | Quyền | Nút "Nghỉ việc" gate `hrm.lifecycle.terminate` nhưng API cần `hrm.offboarding.manage` | `EmployeesPage`, `Employee360Hero`, `EmployeeCardProfileGrid` | FE-2, FE-4 |
| FLOW-04 | Nghiệp vụ | Thẻ "Nghỉ việc" trong `RecordChangeDrawer` không làm gì ở 4 màn | `RecordChangeDrawer.tsx:402` + 4 màn | FE-3, FE-2b, FE-4 |
| UI-01 | Rule 20 §3 | `fetch` trực tiếp + đọc token localStorage | `hrm-offboarding/components.tsx:182` | FE-5 |
| UI-02 | Rule 25 §2 | "Huỷ HĐ chưa ký" không xác nhận | `LegalTab.tsx:221` | FE-4 |
| UI-03 | Rule 20 SideDrawer | `BulkActionDrawer` ghi đè độ rộng, thiếu `DrawerScaleToggle` | `BulkActionDrawer.tsx:616` | FE-3 |

## 2. P1 — chất lượng Go-live

- **BE**: rowversion/409 cho Update/Delete nhân sự (BE-1); policy `hrm.offboarding.config` cho approval-chains, template import dùng `.import` (BE-2); logic phân quyền/parse JSON trong controller (BE-1/BE-2); EF LINQ trên GET nghiệp vụ (`HrActionService:87-160`, `HrmProfileService:563,577`, `HrmSetupWriteService:273`, `EmployeeCodeService:175`…) → SP; connection string `sa` hard-code trong test Integration.
- **Menu**: tái cấu trúc 6 nhóm (Tổng quan / Hồ sơ / Biến động & QĐ / Hợp đồng & Lương / Nghỉ việc / Thiết lập), sửa sáng 2 mục, gom quyền thiết lập, đổi "Việc cần làm hôm nay" → "Việc cần làm nhân sự", sửa seed registry lỗi thời (FE-1).
- **Quyền UI**: ẩn tab Pháp lý & tắt query khi thiếu `hrm.contract.view` (FE-4).
- **UI**: `ConfirmDialog` cho 8 thao tác ngừng/xoá; quy tắc 2 hàng `WorkHistoryPage`; `<table>` thô → `HrmDataTable`; `QueryErrorState`/`MutationErrorBanner` (6 trạng thái, 409) ở màn thiết lập; controlSize (bỏ `h-7`/`h-9`/`rounded-lg` tự đặt); segmented tự viết → `Tabs`/`ChoiceButtons`; `EmployeeNameTag`.

## 3. Cần PO quyết định (BLOCKED_BY_PO — không tự triển khai)

| Mục | Quyết định cần |
|---|---|
| Duyệt nhiều cấp cho quyết định nhân sự + màn cấu hình chuỗi duyệt `HRM_ACTION_APPROVAL` | DEC-HRM-16 |
| Trình duyệt hợp đồng trước khi ký | Chính sách ký HĐ |
| Onboarding: duyệt trước khi kích hoạt, yêu cầu cấp tài khoản, checklist giấy tờ | DEC-HRM-06/11 |
| Checklist bàn giao khi nghỉ việc (lead CRM / học viên / visa / tài sản) | Owner từng hạng mục |
| Khen thưởng–Kỷ luật, KPI, Quan hệ lao động, Tạm hoãn HĐ | Phạm vi Go-live |
| Chuẩn hoá mã quyền ngoài bộ action chuẩn (`hrm.setup.position`, `hrm.lifecycle.terminate`…) | SYS-REF-04 |

## 4. P2 — sau Go-live

Phân trang server cho HĐ/lương/sự kiện; duyệt theo đợt trong `/approvals`; FluentValidation cho HrAction/Offboarding/Profile; phân trang `sp_Hrm_HrAction_GetPending`; guard trùng số migration trong runner; xoá code chết `Employee360Drawer.tsx`; nâng gói NuGet có lỗ hổng; `DataGrid` cũ → `HrmDataTable` ở màn thiết lập.

## 5. Phân công gói thực thi (không trùng file)

| Gói | Phạm vi file | Mục |
|---|---|---|
| BE-1 | `EmployeesController`, `EmployeeWriteService`, read service nhân sự, migration `20261130_0080` | SEC-01/02/03, FLOW-01, rowversion |
| BE-2 | `HrActionService`, `HrActionBulkService`, `HrActionsController`, approval-chains trong `HrmOffboardingController`, migration `20261130_0081` | SEC-04/05/06, policy |
| FE-1 | `components/layout/navigation.tsx`, `Sidebar.tsx`, migration seed registry `20261130_0082` | Menu |
| FE-2a | `pages/hrm/EmployeesPage.tsx`, `pages/hrm/components/**` (danh sách, thẻ, onboarding) | FLOW-02/03, UI |
| FE-2b | `pages/hrm/{WorkHistory,Contracts,AsOfDate,Compensation,LifecycleEvents}Page.tsx` | FLOW-04, 2 hàng, UI |
| FE-3 | `features/hrm-actions/**` | UI-03, FLOW-04, bảng thô |
| FE-4 | `features/hrm-profile/**`, `features/hrm-legal/**`, `features/hrm-shared/**` | UI-02, FLOW-03/04, tab quyền |
| FE-5 | `features/hrm-offboarding/**` | UI-01, ConfirmDialog, controlSize |
| FE-6 | `features/hrm-setup/**` | 6 trạng thái, ConfirmDialog, 409 |

## 6. Kết quả thực thi (2026-11-30)

Tất cả 9 gói: code DONE. Toàn bộ P0 ở mục 1 đã sửa.

| Gate | Kết quả |
|---|---|
| `dotnet build` | 0 lỗi |
| `dotnet test` (non-Integration) | 1055 PASS / 2 FAIL ngoài HRM (`SchemaDriftGuard` thiếu cột `Crm_Leads.*` — phiên CRM; `GeographyApiWiring` do `--artifacts-path`) |
| Test bảo mật mới | `HrmEmployeeLegalEntityScopeTests` 20, `HrActionScopeSecurityTests` 13 |
| `tsc --noEmit` frontend | 0 lỗi |
| vitest HRM + layout + lib | 17 file / 106 test PASS |
| Migration `0080`, `0081`, `0082` | NOT_VERIFIED — chưa chạy trên DB (0081 phụ thuộc `fn_Hrm_AllowedLegalEntities` trong 0080) |
| Ảnh chụp UI 4 viewport | Vòng 2 (đăng nhập admin dev): PASS — mọi màn HRM `scrollWidth === clientWidth` ở 1440×800/1280×540/900×600/375×812; quy tắc 2 hàng đạt (HrmDataTable thêm `toolbarExtraLeft/Right`); ≥5 dòng ở 1280×540 với màn có đủ dữ liệu. Chưa kiểm do thiếu dữ liệu dev: hộp Hủy HĐ nháp, BatchDetailDrawer, Ngừng loại QĐ, /me/offboarding |
| SQL integration / E2E | NOT_VERIFIED |

Đã đóng ở vòng 2: `SetupItemDrawer` chốt rowVersion (test hồi quy); `WorkHistoryPage` hiện `QueryErrorState` khi 403.

Còn mở:
- ~~`components/common/datagrid`: cột mới bị ẩn do state đã lưu; `customFilterChips` không render; footer gãy 2 dòng~~ → DONE (`columnStatePersistence.ts`, 12 test hồi quy; vitest toàn frontend 369/369). Lưu ý: người dùng có state cũ đã ẩn sẵn một cột cần bật lại 1 lần. Chip lọc (`AssetsPage`) chỉ xác minh bằng unit test (chưa có dữ liệu dev).
- `/hrm/employees`: 2 nút "Cột" (trang + lưới) cùng hàng — cần chọn giữ một.
- Ở < lg, `PageContainer` xếp header thành 2 dòng (thành 3 hàng trên lưới ở 900px).
- Tìm kiếm danh sách theo SĐT vẫn khớp SĐT cá nhân (chỉ lọc, không trả giá trị).
- Grant scope BusinessUnit/Branch không mở dữ liệu nhân sự — cần PO xác nhận.

Quy trình mỗi gói FE: code → chụp màn hình thật (http://localhost:3111) → cải tiến UI/UX → `tsc --noEmit` → test → sửa → test lại → báo cáo kèm ảnh/evidence.
