# Task: Nâng cấp UX bước 4 "Kiểm tra & trình duyệt" — Tạo biến động hàng loạt (HRM)

Bạn là kỹ sư frontend senior làm trên repo `E:\MyProject\SHDONEERP` (React 18 + TS strict + Vite + Tailwind + TanStack Query). Báo cáo bằng tiếng Việt.

## Bối cảnh nghiệp vụ (đọc kỹ)

Drawer "Tạo biến động hàng loạt" có 4 bước. Bước 4 là **chạy thử (dry-run)**: server mô phỏng từng người theo quy tắc nghiệp vụ, chưa ghi dữ liệu. Mỗi dòng có kết quả:
- **Sẵn sàng**: sẽ tạo quyết định.
- **Cảnh báo**: vẫn tạo được nhưng HR cần xem lại.
- **Bị chặn**: vi phạm quy tắc, không thể tạo.
- **Loại trừ**: HR chủ động bỏ ra.

HR xem xong thì bấm "Tạo đợt & trình duyệt". Đợt chuyển sang trạng thái `Submitted` và xuất hiện ở /approvals, tab "Đợt biến động".

**Ca thực tế gây hiểu nhầm** (thăng chức 25 người, cả 25 bị chặn):
- Câu tóm tắt hiện "Thăng chức **0** người lên Giám đốc Khối… từ 01/12/2026". Người dùng tưởng chọn sai người.
- 24 người bị chặn `NO_CONTRACT_FOR_AMENDMENT` ("Không có hợp đồng để lập phụ lục"). Nguyên nhân: loại QĐ Thăng chức có `LegalDocumentMode = 'Amendment'` nên phụ lục bị bắt buộc (`bulkModel.ts`, dòng tính `includeAmendment`), mà các nhân sự này chưa có hợp đồng hiệu lực.
- 1 người bị chặn `FUTURE_ACTION_CONFLICT` vì đã có biến động hiệu lực sau ngày hiệu lực của đợt.
- Cột "Thay đổi" hiện "—" ở mọi dòng bị chặn, nên HR không biết người đó định đổi gì.
- Checkbox vẫn hiện "Bỏ qua 25 dòng bị chặn, tạo đợt với 0 dòng hợp lệ", vô nghĩa khi không còn dòng hợp lệ.

## Phạm vi file (chỉ sửa trong đây)

- `frontend/src/features/hrm-actions/components/bulk/StepReview.tsx`: bước 4 (câu tóm tắt, 4 ô, nhóm lỗi, checkbox bỏ qua).
- `frontend/src/features/hrm-actions/components/bulk/bulkModel.ts`: `buildSummarySegments`, `ISSUE_CODES`, `groupPreviewIssues`.
- `frontend/src/features/hrm-actions/components/BulkActionGrids.tsx`: `BulkReviewGrid` (khoảng dòng 515+).
- `frontend/src/features/hrm-actions/components/BulkActionDrawer.tsx`: chỗ gọi `buildSummarySegments` (khoảng dòng 668), `submitBlockedReason` (khoảng dòng 560), props truyền vào `<StepReview>`.
- Test: `frontend/src/features/hrm-actions/__tests__/bulkModel.test.ts`, `bulkWizardUi.test.tsx`.

**Không** sửa `frontend/src/components/common/**`, `lib/controlSize.ts`, backend hay API contract. Nếu cần sửa ngoài phạm vi, ghi vào báo cáo, không tự làm.

## Việc cần làm

### 1. Câu tóm tắt phản ánh đúng tình trạng
- Thêm vào `SummaryInput` trường tùy chọn `totalCount` (tổng dòng không bị loại trừ) và `blockedCount`.
- Khi có preview:
  - `validCount === 0 && blockedCount > 0`: hiện câu cảnh báo tone `danger`, ví dụ **"Cả 25 người đều bị chặn — chưa thể tạo đợt thăng chức lên Giám đốc Khối…"**.
  - `0 < valid < total`: giữ câu hiện tại nhưng số người hiển thị dạng **"20/25"**, có hậu tố " · 5 bị chặn".
  - Hết dòng bị chặn: giữ nguyên như hiện tại.
- Áp dụng cho mọi `systemAction` trong switch, không chỉ PROMOTE. Viết helper chung, không lặp 11 lần.

### 2. Cột "Thay đổi" không được trống ở dòng bị chặn
- Trong `BulkReviewGrid`, khi `row.summary` rỗng: dựng nội dung "Hiện tại → Mới" từ `row.before` / `row.after` (`WorkSnapshot`), ví dụ `Trưởng nhóm → Giám đốc Khối`, chỉ lấy các trường thực sự khác nhau.
- Dòng bị chặn hiện chữ nhạt (`text-slate-500`) và có tiền tố "Dự kiến:" để không lẫn với thay đổi sẽ được tạo.
- Trước khi code, kiểm tra trên UI hoặc network xem server có trả `before`/`after` cho dòng Blocked không. Nếu không có `after`:
  - Fallback sang giá trị đích của cài đặt chung ở bước 3. Truyền thêm prop `fallbackChange?: string` từ Drawer vào grid.
  - Ghi rõ vào báo cáo; không sửa backend.

### 3. Checkbox "Bỏ qua N dòng bị chặn"
- Chỉ hiện khi `blockedCount > 0 && (readyCount + warningCount) > 0`.
- Khi không còn dòng hợp lệ: thay checkbox bằng một khối thông báo (rose, compact) có nội dung "Không có dòng hợp lệ — xử lý các lỗi bên dưới hoặc quay lại bước 2/3", kèm 2 nút:
  - `Button size="xs"` "Quay lại chọn người": đưa người dùng về bước 2.
  - "Sửa cài đặt": đưa người dùng về bước 3.
- Callback đi bước lấy từ Drawer, thêm prop `onGoToStep`.

### 4. Nhóm lỗi phải có hướng xử lý (actionable)
- Mở rộng `IssueCodeInfo` thêm `hint?: string` (giải thích nguyên nhân + cách xử lý, 1 câu) và `action?: 'renewContract' | 'changeEffectiveDate' | 'goSettings' | 'goPeople'`.
- Khai báo tối thiểu:
  - `NO_CONTRACT_FOR_AMENDMENT`:
    - hint: "Loại quyết định này bắt buộc kèm phụ lục, nhưng nhân sự chưa có hợp đồng hiệu lực. Ký hợp đồng trước hoặc đổi cấu hình loại QĐ sang phụ lục tùy chọn."
    - action `renewContract`: nút **"Tạo đợt Ký tiếp HĐ cho N người"**. Nút này bắt đầu lại wizard với kịch bản `RENEW_CONTRACT` và đúng danh sách `employeeIds` của nhóm.
    - Dùng cơ chế đổi kịch bản/khởi tạo sẵn có trong Drawer. Nếu Drawer chưa hỗ trợ khởi tạo với danh sách người, thêm hàm nội bộ `restartWith(scenario, employeeIds)` và **hỏi xác nhận bằng `ConfirmDialog`** vì đợt hiện tại sẽ bị bỏ (dùng lại hộp thoại "Bỏ đợt đang soạn?" nếu có).
  - `FUTURE_ACTION_CONFLICT`:
    - hint: "Nhân sự đã có biến động hiệu lực sau ngày này; chèn vào giữa sẽ sai thứ tự lịch sử. Chọn ngày hiệu lực muộn hơn hoặc loại người này."
    - action `goSettings`.
  - Các mã Blocked còn lại trong `ISSUE_CODES`: thêm `hint` ngắn gọn, đúng nghĩa (đọc `BulkScenarioCatalog.cs` / `BulkBlockingCodes` ở backend để hiểu từng mã; chỉ đọc, không sửa).
- Hiển thị: hint là một dòng chữ nhỏ (`text-xs text-slate-500`) dưới nhãn nhóm, nút hành động đặt cạnh "Xem ai". Ở 375px, nút xuống dòng gọn, không tràn ngang.

### 5. Thông điệp lỗi dài trong lưới
- Cột "Lỗi / cảnh báo": hiển thị **nhãn ngắn** từ `ISSUE_CODES[blockingCode].label` (fallback `blockingMessage`), kèm "(+n)" nếu có thêm cảnh báo.
- Toàn văn (`blockingMessage` + warnings) đưa vào `title` tooltip. Một dòng, `truncate`.

## Quy tắc bắt buộc của dự án

Đọc trước khi code:
- `.claude/rules/20-frontend-component-rules.mdc`, `25-ui-ux-experience.mdc`, `30-bug-fix-protocol.mdc`, `50-do-and-dont.mdc`
- `.agents/skills/erp-forms-workflows/SKILL.md`, `erp-datagrid-patterns/SKILL.md`, `erp-ui-qa-audit/SKILL.md`

Ràng buộc:
- Dùng component common có sẵn: `Button` (xs/sm), `StatusBadge`, `ConfirmDialog`, `EmployeeNameTag`, `MutationErrorBanner`… Không tự đặt `h-7`/`h-9`/`rounded-lg` cho control.
- Không dữ liệu giả. Không hard-code mã nhân sự. Có hỗ trợ dark mode (`dark:`).
- **Không commit / branch / stash / reset.** Không chạy migration. Không bấm nút ghi dữ liệu thật trên DB dev (Tạo đợt, Duyệt, Xoá): chỉ mở hộp thoại rồi Huỷ.

## Quy trình làm việc

1. Code.
2. Chụp màn hình thật tại http://localhost:3111. Mở Biến động & QĐ, chọn "Tạo hàng loạt", kịch bản Thăng chức, chọn vài người chưa có hợp đồng, đi tới bước 4. Tự đăng nhập bằng tài khoản dev người dùng cung cấp; không ghi mật khẩu vào báo cáo.
3. Kiểm tra 4 viewport 1440×800, 1280×540, 900×600, 375×812. Không cuộn ngang toàn trang (`document.documentElement.scrollWidth === clientWidth`).
4. `cd frontend && npx tsc --noEmit -p .` phải ra 0 lỗi.
5. `npx vitest run src/features/hrm-actions` phải PASS. Thêm test cho:
   - `buildSummarySegments` với 3 trường hợp (0 hợp lệ / một phần / tất cả).
   - `groupPreviewIssues` trả `hint`.
   - Checkbox ẩn khi 0 dòng hợp lệ.
   - Cột "Thay đổi" có nội dung với dòng Blocked.
6. Sửa, test lại, hoàn thiện.

## Báo cáo (≤ 500 từ)

- Thay đổi theo `file:dòng`.
- Ảnh trước/sau ở bước 4 (ca tất cả bị chặn và ca một phần bị chặn).
- Kết quả tsc/vitest.
- Mục NOT_VERIFIED và các đề xuất ngoài phạm vi, ví dụ backend nên trả `summary` cho dòng Blocked.
