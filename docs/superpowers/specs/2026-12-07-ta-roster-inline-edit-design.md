# Sửa ca trực tiếp trên Bảng phân ca — thiết kế (07/12/2026)

## Mục đích

HR đang xem Bảng phân ca (Lịch làm việc → tab Bảng phân ca → chế độ "Phân ca") muốn sửa ca ngay trên lưới đó — gõ mã,
dán từ Excel, kéo điền — thay vì bấm "Nhập từ Excel" để mở ngăn kéo rồi sửa trong lưới của ngăn kéo. Phải có Ctrl+Z
và quay lại được bảng ban đầu (chủ sản phẩm, 07/12/2026).

## Phương án đã cân nhắc

- **A. Nút "Sửa trên lưới" bật chế độ sửa ngay tại bảng, lưu theo lô** — dùng lại bộ lưới nhập đã có
  (`OverrideGridEntry`, T39/T40: gõ / chọn / dán Excel / kéo điền / Ctrl+Z / "Hoàn tác tất cả" / "Kiểm tra" rồi "Lưu").
  Thấy lỗi trước khi ghi; phải bấm một lần để vào chế độ sửa. **Chủ sản phẩm chọn A.**
- B. Ô luôn sửa được, mỗi ô lưu ngay (bấm đúp / F2, có nút Hoàn tác trên toast). Nhanh cho 1–2 ô nhưng mỗi ô là một
  lần ghi thật, không kiểm tra cả lô, dán khối lớn rủi ro, phải viết mới nhiều. Không chọn.

## Mục tiêu

1. Ở chế độ "Phân ca", người có quyền `ta.schedule.edit` thấy nút **"Sửa trên lưới"** ở cụm thao tác của header
   (cạnh "Nhập từ Excel" / "Đổi ca hàng loạt" — giữ quy tắc 2 hàng, Rule 25 §4).
2. Bấm nút: vùng lưới của tab đổi sang lưới nhập, **cùng khoảng ngày và cùng bộ lọc đang xem** (mọi trang
   của bộ lọc, tối đa 200 nhân viên — xem §Màn hình). Không mở ngăn kéo, không đổi trang.
3. Trong chế độ sửa:
   - Sửa như Excel: gõ / chọn mã mẫu ngày, dán khối từ Excel, kéo điền.
   - **Ctrl+Z / Ctrl+Y** hoàn tác / làm lại từng bước (có sẵn ở `BaseDataGrid`).
   - **"Hoàn tác tất cả"** đưa lưới về đúng bảng lúc vừa bấm "Sửa trên lưới".
   - Ô đã sửa tô nổi; ô lỗi sau "Kiểm tra" có viền đỏ và lý do ở tooltip.
   - Thanh thao tác dính ở đáy lưới: `N ô đã sửa · Hoàn tác tất cả · Kiểm tra · Lưu · Thoát`. "Lưu" chỉ bật sau một
     lần "Kiểm tra" sạch của đúng các ô đang sửa (như hôm nay).
4. Lưu xong: thoát chế độ sửa, tải lại bảng phân ca và dòng tổng, toast "Đã lưu N ô đổi ca".
5. Còn ô chưa lưu mà Thoát / đổi tuần / đổi bộ lọc / đổi chế độ / đổi tab / rời trang → `ConfirmDialog` "Bỏ N ô đã
   sửa?" (Rule 25 §2). Không bao giờ mất ô đã sửa mà không hỏi.
6. 409 (lịch đã bị người khác sửa) → banner như ngăn kéo hôm nay, nút tải lại bảng.

## Không làm

- Hoàn tác **sau khi đã Lưu** (gỡ các đổi ca vừa ghi). Ctrl+Z và "Hoàn tác tất cả" chỉ áp dụng cho ô chưa lưu.
  Muốn trả lại sau khi lưu thì sửa lại ô rồi lưu tiếp, hoặc xoá đổi ca ở tab "Đổi ca theo ngày".
- Sửa phép / OT / công tác trên lưới (các chế độ khác giữ nguyên, chỉ "Phân ca" có nút).
- Phương án B (lưu từng ô).

## Không được xảy ra

- Ghi vào lịch mà không qua bước "Kiểm tra".
- Người chỉ có `ta.schedule.import` (không có `.edit`) sửa được trên lưới qua nút mới, hoặc ngược lại người chỉ có
  `.edit` gọi được API nhập (Rule 40: `.import` độc lập).

## Thiết kế

### Quyền (Rule 40)

Sửa trực tiếp trên lưới là **sửa**, không phải **nhập**. Hai endpoint mới dưới `ta.schedule.edit`, cùng bộ kiểm tra
của đường nhập theo dòng:

- `POST /api/v1/ta/schedule/daily-overrides/grid/preview`
- `POST /api/v1/ta/schedule/daily-overrides/grid/commit`

Cùng thân request với `import/rows/*` (`TaDailyOverrideImportRowsRequest`). Tầng service kiểm `ta.schedule.edit` theo
pháp nhân của từng nhân viên (fail-closed), thay vì `ta.schedule.import`. Endpoint `import/*` giữ nguyên quyền
`ta.schedule.import`. Cách tách quyền trong service (tham số quyền bắt buộc, hai service mỏng, …) để builder chọn.

### Màn hình

- `RosterTab` giữ trạng thái `editing`. Khi `editing`, vùng lưới vẽ `OverrideGridEntry` (đã tách khỏi ngăn kéo) với
  scope = **bộ lọc + khoảng ngày** của Bảng phân ca (`gridEntryScopeFromParams`, như lưới nhập), tối đa
  `MAX_BULK_EMPLOYEES` (200) nhân viên — không giới hạn ở trang đang xem (ruling khi lập kế hoạch, 07/12/2026); nút
  chân của nó vẽ vào thanh dính ở đáy lưới thay cho `footerSlot` của ngăn kéo.
- Thanh công cụ của lưới khi sửa: giữ bộ chọn chế độ / kỳ nhưng đổi kỳ hay chế độ đi qua bước xác nhận ở mục tiêu 5.
  **Đã đổi khi QA (08/12/2026):** giữ cả thanh công cụ của Bảng phân ca lẫn thanh của lưới sửa thành 3 hàng trên lưới
  (phạm quy tắc 2 hàng) và hai bộ chọn kỳ lệch nhau. Khi sửa, thanh của Bảng phân ca **ẩn**; thanh của lưới sửa là hàng 2
  duy nhất (khoảng ngày — đổi kỳ ngay tại đó, hỏi khi làm rơi ô đã sửa —, số nhân viên, bộ lọc đang áp ở tooltip, thêm /
  bỏ nhân viên). Đổi chế độ xem: Thoát trước. "Nhập từ Excel" / "Đổi ca hàng loạt" ẩn khi sửa (lưu từ đó nạp lại lịch dưới
  các ô đang sửa). Chân: `N ô đã sửa · Hoàn tác tất cả · trạng thái kiểm tra … Thoát · Kiểm tra · Lưu`; hướng dẫn tĩnh ở
  tooltip của bộ đếm. Đang lưu: không đổi tab / rời trang (toast "đợi lưu xong"); menu / breadcrumb trong ứng dụng khi còn
  ô chưa lưu → cùng hộp "Bỏ các ô đã sửa?".
- Ngăn "Nhập từ Excel" giữ cả hai tab như hôm nay cho người chỉ có quyền nhập (lựa chọn của em — có thể gỡ tab lưới
  sau nếu chủ sản phẩm muốn).
- Chiều cao lưới sửa đo bằng `useViewportFitHeight` / `fitViewport` (Rule 25 §4); kiểm 4 viewport và nền tối.

### Kiểm thử

- Backend: endpoint `grid/*` cần `.edit` và từ chối khi chỉ có `.import`; `import/rows/*` từ chối khi chỉ có `.edit`;
  kiểm quyền theo pháp nhân của từng nhân viên; cùng lỗi kiểm tra như đường nhập.
- Frontend: nút chỉ hiện ở chế độ Phân ca với quyền sửa; vào / thoát chế độ sửa; Ctrl+Z; "Hoàn tác tất cả" về bảng
  ban đầu; xác nhận khi đổi tuần / bộ lọc / chế độ / thoát còn ô chưa lưu; Lưu gọi `grid/commit` (không gọi
  `import/rows/commit`) rồi tải lại bảng.

## Để builder quyết

Cách tách quyền trong service; tên component bọc; vị trí chính xác của thanh dính (trong `footerSummary` của lưới hay
khối riêng dưới lưới) miễn là một hàng chân duy nhất.
