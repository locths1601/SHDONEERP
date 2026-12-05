# Biến động hàng loạt — Chuẩn hóa P0 (spec & hợp đồng API)

> Phạm vi: P0 mục 1, 2, 3, 5, 6 của đề xuất ngày 01/12/2026. Mục 4 (quy tắc pháp lý) chỉ triển khai dạng **CẢNH BÁO**, không chặn, nhãn `Chờ pháp chế xác nhận` — chưa phải chính sách được duyệt (Rule 50 DO 7).
> Rule áp dụng: `.claude/rules/*.mdc`, skill `.agents/skills/erp-forms-workflows`, `erp-datagrid-patterns`, `erp-ui-architecture`, `erp-ui-qa-audit`.

## 1. Kịch bản biến động (nguồn chân lý: backend)

Mỗi loại quyết định thuộc một `SystemAction` → một kịch bản. Backend định nghĩa trong `BulkScenarioCatalog` (Application) và trả qua API; FE chỉ render theo đó, backend kiểm lại khi preview/commit.

Trạng thái trường: `required` · `optional` · `hidden`.

| SystemAction | Nhãn kịch bản | Đơn vị | Chức vụ | Chức danh (Job) | Cấp bậc | Nơi làm việc (Branch) | Quản lý | Lương | Phụ lục HĐ |
|---|---|---|---|---|---|---|---|---|---|
| TRANSFER | Điều chuyển đơn vị | required | required | optional | optional | optional | optional | optional | optional |
| PROMOTE | Thăng chức | optional | required | optional | required | hidden | optional | optional | optional |
| DEMOTE | Giáng chức | optional | required | optional | required | hidden | optional | optional | optional |
| APPOINT | Bổ nhiệm | optional | required | optional | optional | hidden | optional | optional | optional |
| DISMISS_POSITION | Miễn nhiệm | hidden | required | optional | optional | hidden | optional | optional | optional |
| CHANGE_GRADE | Nâng / xếp lại bậc | hidden | hidden | hidden | required | hidden | hidden | optional | optional |
| CHANGE_MANAGER | Đổi quản lý trực tiếp | hidden | hidden | hidden | hidden | hidden | required | hidden | hidden |
| RELOCATE | Đổi nơi làm việc | hidden | hidden | hidden | hidden | required | hidden | hidden | optional |
| CHANGE_COMPENSATION | Điều chỉnh lương | hidden | hidden | hidden | hidden | hidden | hidden | required | optional |
| CONFIRM_PROBATION | Công nhận hết thử việc | hidden | hidden | hidden | hidden | hidden | hidden | optional | hidden |
| RENEW_CONTRACT | Ký tiếp hợp đồng | hidden | hidden | hidden | hidden | hidden | hidden | hidden | hidden (dùng `Contract` = required) |

`CONCURRENT_ASSIGN`, `END_CONCURRENT`, `TERMINATE` **không** hỗ trợ hàng loạt (TERMINATE dùng màn Nghỉ việc).
Trường `hidden` gửi lên ≠ null → `Blocked` mã `FIELD_NOT_ALLOWED`. Trường `required` thiếu (sau khi gộp giá trị chung + ghi đè) → `Blocked` mã `REQUIRED_FIELD_MISSING`.
Nếu bảng trên lệch với hành vi code hiện có cho một SystemAction, **giữ hành vi code đúng nghiệp vụ** và ghi chú lệch trong báo cáo (không phá luồng đơn lẻ).

### API
`GET /api/v1/hrm/actions/bulk/scenarios` (policy `hrm.action.create`) →
```json
[{ "systemAction": "TRANSFER", "label": "Điều chuyển đơn vị", "description": "…",
   "fields": { "orgUnit": "required", "position": "required", "job": "optional", "grade": "optional",
               "branch": "optional", "manager": "optional", "compensation": "optional",
               "amendment": "optional", "contract": "hidden" },
   "legalNotes": ["…"] }]
```

## 2. Kiểm tra bổ sung (preview + commit)

Mỗi dòng preview thêm `warningCodes: string[]` song song `warnings: string[]` (giữ field cũ).

| Mã | Mức | Điều kiện |
|---|---|---|
| `OFFBOARDING_IN_PROGRESS` | Blocked | Nhân sự có hồ sơ nghỉ việc chưa đóng/huỷ và ngày làm việc cuối ≤ ngày hiệu lực |
| `OFFBOARDING_PENDING` | Warning | Có hồ sơ nghỉ việc đang mở, ngày cuối > ngày hiệu lực |
| `TARGET_ORG_UNIT_INACTIVE` | Blocked | Đơn vị đích ngừng hoạt động / chưa hiệu lực tại ngày hiệu lực |
| `TARGET_ORG_UNIT_OTHER_LEGAL_ENTITY` | Blocked | Đơn vị đích khác pháp nhân của employment |
| `POSITION_NOT_IN_ORG_UNIT` | Blocked | Chức vụ (OrgUnitPosition) không thuộc đơn vị đích |
| `REPORTING_CYCLE` | Blocked | Quản lý mới tạo vòng báo cáo — tính cả các thay đổi quản lý khác **trong cùng đợt** |
| `FUTURE_ACTION_CONFLICT` | Blocked | Đã có biến động hiệu lực/được duyệt với ngày hiệu lực > ngày hiệu lực đợt (ghi chèn vào giữa lịch sử) |
| `FIELD_NOT_ALLOWED` / `REQUIRED_FIELD_MISSING` | Blocked | Theo kịch bản |
| `CONTRACT_AMENDMENT_RECOMMENDED` | Warning (pháp chế) | Đổi lương/chức danh/nơi làm việc mà không kèm phụ lục |
| `SALARY_DECREASE_CONSENT` | Warning (pháp chế) | Lương mới < lương hiện tại — cần thoả thuận của người lao động |
| `BULK_TOO_MANY_ROWS` | Lỗi request (400) | > 500 dòng không loại trừ |

Đã có sẵn (giữ nguyên): `PENDING_ACTION_EXISTS`, `INVALID_MANAGER`, `GRADE_OUT_OF_RANGE`, `GRADE_NOT_IN_SCALE`, `SAME_DAY_CHANGE`, `NO_ACTIVE_EMPLOYMENT`, `DUPLICATE_DECISION_NUMBER`, `HEADCOUNT_REASON_REQUIRED`, `NO_CONTRACT_FOR_AMENDMENT`, `NOT_ON_PROBATION`.
Mẫu Excel: bỏ `Take(500)` âm thầm → nếu > 500 ứng viên trả lỗi rõ `BULK_TOO_MANY_ROWS` kèm gợi ý thu hẹp bộ lọc.

## 3. Lưu nháp đợt

Bảng `Hrm_HrActionBatchDrafts` (migration `20261201_0085_HrmHrActionBatchDrafts.sql`):
`Id uniqueidentifier PK`, `OwnerUserId uniqueidentifier NOT NULL`, `Title nvarchar(300)`, `DecisionTypeId uniqueidentifier NULL`, `SystemAction nvarchar(50) NULL`, `Step int NOT NULL DEFAULT 1`, `RowCount int NOT NULL DEFAULT 0`, `PayloadJson nvarchar(max) NOT NULL`, `CreatedAtUtc`, `UpdatedAtUtc datetime2`, `RowVersion rowversion`. Index `(OwnerUserId, UpdatedAtUtc DESC)`.

Chỉ chủ sở hữu đọc/ghi. Quyền `hrm.action.create`. `PayloadJson` ≤ 2 MB (lớn hơn → 400 `DRAFT_TOO_LARGE`). Đọc qua SP `sp_Hrm_HrActionBatchDraft_GetMine` / `sp_Hrm_HrActionBatchDraft_GetById` (Rule 15).

| Method | Route (`/api/v1/hrm/actions/bulk/drafts`) | Body / trả về |
|---|---|---|
| GET | `` | `[{ id, title, decisionTypeId, decisionTypeName, systemAction, step, rowCount, updatedAtUtc }]` (của tôi, mới nhất trước, tối đa 20) |
| GET | `/{id}` | `{ id, title, decisionTypeId, systemAction, step, rowCount, payloadJson, rowVersion, updatedAtUtc }` |
| POST | `` | `{ title, decisionTypeId?, systemAction?, step, rowCount, payloadJson }` → bản đầy đủ |
| PUT | `/{id}` | như POST + `rowVersion` → 409 `CONCURRENCY_CONFLICT` nếu lệch |
| DELETE | `/{id}` | 204 |

`payloadJson` là JSON do FE quản lý: `{ version: 1, request: BulkHrActionPreviewRequest, ui: {...} }`. FE xoá nháp sau khi tạo đợt thành công.

## 4. Duyệt đợt trong hộp `/approvals`

`GET /api/v1/hrm/actions/batches?status=Submitted&awaitingMyApproval=true` (trạng thái chờ duyệt trong DB là `Submitted` — theo `CK_Hrm_HrActionBatches_Status`)
- `HrActionBatchQuery.AwaitingMyApproval` (bool): chỉ đợt mà người gọi duyệt được (quyền `hrm.action.approve` tại pháp nhân, không phải người lập — chặn tự duyệt).
- `HrActionBatchListItemDto` thêm `canApprove: bool` (giữ field cũ).
Duyệt / từ chối dùng endpoint sẵn có `actions/batches/{id}/approve|reject`.
FE: tab mới **"Đợt biến động"** (`/approvals?tab=hr-batches`) trong `ApprovalInboxPage`, lưới đợt chờ tôi duyệt, bấm mở `BatchDetailDrawer` để duyệt.

## 5. UI/UX — drawer "Tạo biến động hàng loạt" 4 bước

SideDrawer chuẩn (70%/100%, `DrawerScaleToggle`). Header: tiêu đề + **stepper 4 bước** (số, nhãn, trạng thái xong/đang/lỗi; bấm quay lại bước đã qua). Footer cố định nút cỡ `md`: `Quay lại` · `Lưu nháp` (trạng thái `SaveStatusIndicator`) · `Tiếp tục` / ở bước 4 `Tạo đợt & trình duyệt`.

0. **Mở drawer:** nếu có nháp → thẻ "Tiếp tục bản nháp" (tên, số người, bước, lúc lưu) + nút "Bắt đầu đợt mới"; xoá nháp có `ConfirmDialog`.
1. **Loại biến động & căn cứ:** lưới thẻ kịch bản (icon, nhãn, mô tả 1 dòng; ≤ 5 lựa chọn/nhóm hiện hết — UX-07) → chọn loại quyết định thuộc kịch bản (tự chọn nếu chỉ 1) → ngày hiệu lực, tên đợt (tự gợi ý: "{Kịch bản} – {dd/MM/yyyy}"), đánh số QĐ Riêng/Tập thể, số QĐ tập thể, ghi chú/căn cứ. Hiện `legalNotes` của kịch bản dạng banner đóng được.
2. **Chọn đối tượng:** 3 nguồn dạng `Tabs size="sm"`: *Từ danh sách* (lưới nhân viên có lọc, chọn nhiều), *Theo đơn vị* (tái cơ cấu — chọn đơn vị nguồn), *Nhập Excel* (tải mẫu theo kịch bản, kéo thả, hiện lỗi từng dòng). Thanh "Đã chọn N người" luôn hiện, xem/gỡ nhanh.
3. **Thiết lập thay đổi:** khối "Áp dụng chung" chỉ hiện trường của kịch bản (đánh dấu `*` required), lưới từng người chỉ có cột của kịch bản + cột Hiện tại → Mới, ô ghi đè tô nền khác, cột trạng thái kiểm tra. Nút "Kiểm tra" chạy preview (tự chạy khi sang bước 4).
4. **Kiểm tra & trình duyệt:** câu tóm tắt (UX-05), ví dụ "Điều chuyển **25** người sang **P. Tuyển sinh** từ **01/01/2027** · quỹ lương **+12.500.000 ₫/tháng** · **2** vị trí vượt định biên". 4 ô số liệu bấm lọc: Sẵn sàng / Cảnh báo / Bị chặn / Loại trừ. Danh sách cảnh báo gom theo mã (nhãn tiếng Việt, số người, xem ai). Cảnh báo pháp chế mang nhãn "Chờ pháp chế xác nhận". Lựa chọn "Bỏ qua N dòng bị chặn". Nút chính bị khoá khi 0 dòng hợp lệ.

Bắt buộc: 6 trạng thái UI, 409 `MutationErrorBanner`, đóng khi có thay đổi chưa lưu → hỏi (hoặc tự lưu nháp), tự lưu nháp debounce ~2s khi bước 1 hợp lệ, `EmployeeNameTag`, `StatusBadge`, controlSize, viewport 1440×800 / 1280×540 / 900×600 / 375×812, light/dark.

## 6. Kết quả triển khai (01/12/2026)

| Hạng mục | Trạng thái |
|---|---|
| §1 Kịch bản (`BulkScenarioCatalog`, `GET actions/bulk/scenarios`) | DONE — lệch: CONFIRM_PROBATION `contract = required`; loại QĐ cấu hình NewContract → contract bắt buộc |
| §2 Kiểm tra mới + `warningCodes` (song song chỉ số với `warnings`) + giới hạn 500 | DONE — thêm `ACTION_NOT_SUPPORTED`, `HEADCOUNT_OVER_QUOTA`, `OTHER`; định biên/quỹ lương không còn cộng dòng bị chặn |
| §3 Nháp đợt (migration `0085`) | DONE — POST trả 201; thêm `DRAFT_LIMIT` (20/người), `ROW_VERSION_REQUIRED`, `DRAFT_EMPTY`, `DRAFT_INVALID` |
| §4 Duyệt đợt (migration `0086`, `awaitingMyApproval`, `canApprove`) + tab `/approvals?tab=hr-batches` | DONE — trạng thái chờ duyệt là `Submitted` |
| §5 Drawer 4 bước | DONE — `features/hrm-actions/components/bulk/*`; trạng thái nháp riêng thay `SaveStatusIndicator` |

Kiểm chứng: `dotnet build` 0 lỗi; `dotnet test` (non-Integration) 1139/1141 (fail: `SchemaDriftGuard` — bảng nháp chưa migrate; `GeographyApiWiring` — do `--artifacts-path`). Frontend `tsc` 0 lỗi, vitest 471/471. Ảnh chụp thật 4 viewport (agent) + kiểm lại bước 1, 2 và hộp "Bỏ đợt đang soạn?" (coordinator).

**Triển khai:** chạy migration `0085`, `0086` **trước** khi khởi động API mới (thiếu `0086` → tab duyệt đợt lỗi SQL).

NOT_VERIFIED: SQL `0085/0086` trên SQL Server; lưu/khôi phục nháp thật; tạo đợt thật; nhập Excel; hiệu năng 500 dòng (engine cũ còn truy vấn từng dòng); lưới có dữ liệu ở tab duyệt đợt.
Còn mở (P1): cột ghi đè Chức danh/Nơi làm việc từng người trong lưới bước 3; `BulkActionFilterSidebar.tsx` không còn dùng.
