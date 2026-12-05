---
description: Tiêu chuẩn trải nghiệm người dùng enterprise và quản lý trạng thái UI
paths:
  - "frontend/**/*"
---

# 25 — UI/UX ENTERPRISE STANDARDS

1. **Đầy đủ 6 trạng thái UI**:
   - Mọi view dữ liệu phải hỗ trợ đầy đủ 6 trạng thái:
     1. `Loading`: Skeleton loader hoặc spinner tương ứng kích thước khu vực, không nhảy layout (layout shift).
     2. `Empty`: Trạng thái trống có icon, thông điệp rõ ràng và nút kêu gọi hành động (Call To Action).
     3. `Error`: Hiển thị lỗi thân thiện, kèm mã traceId hoặc nút Thử lại (Retry).
     4. `Success / Data`: Hiển thị dữ liệu chuẩn format (tiền tệ VND/USD, ngày giờ định dạng Việt Nam `dd/MM/yyyy HH:mm`, ngày sinh `dd/MM/yyyy`).
     5. `Forbidden (403)`: Báo không có quyền truy cập thay vì màn hình trắng.
     6. `Conflict (409)`: Xử lý đụng độ phiên bản (concurrency), thông báo dữ liệu đã bị sửa bởi người khác kèm nút tải lại dữ liệu mới nhất.

2. **Tương tác an toàn**:
   - Cấm dùng `window.alert()` hoặc `window.confirm()`.
   - Các hành động xóa/hủy hoặc thao tác nguy hiểm phải dùng `ConfirmDialog` với nút cảnh báo đỏ và mô tả hậu quả rõ ràng.
   - Giữ trạng thái filter, tìm kiếm và phân trang khi điều hướng qua lại giữa danh sách và chi tiết.

3. **Giao diện doanh nghiệp**:
   - Ngôn ngữ mặc định: Tiếng Việt.
   - Hỗ trợ Light / Dark mode. Responsive theo **cả chiều rộng lẫn chiều cao** viewport — xem mục 5 (bắt buộc).

4. **Tối ưu tỷ lệ hiển thị danh sách dữ liệu & Không gian làm việc (Viewport Real Estate & Data Density)**:
   - **Full-Width Workspace (Không bóp nghẹt layout bằng max-w-*)**:
     - Mọi màn hình danh sách dữ liệu ERP (DataGrid, DataTable, BaseDataGrid) và khu vực làm việc chính (`MainLayout`) phải mở rộng toàn bộ chiều rộng khả dụng (`w-full min-w-0`).
     - **CẤM** đặt `max-w-7xl`, `max-w-6xl`, `max-w-5xl` hoặc `container mx-auto` bao bọc trang danh sách làm việc, vì sẽ gây ra 2 khoảng trống khổng lồ lãng phí ở 2 bên màn hình (1080p, 1440p, 2K, Ultrawide).
     - Khoảng đệm ngang (Horizontal Padding) duy trì mức tiêu chuẩn enterprise gọn gàng (`px-4 sm:px-6`).
   - **Tối ưu không gian trên/dưới (Vertical Real Estate Optimization)**:
     - Giảm padding trên/dưới quá khổ: Khu vực nội dung chính dùng `py-4 sm:py-5` (thay vì `p-8`).
     - Khoảng cách giữa Header trang, Toolbar lọc và Bảng dữ liệu dùng `space-y-3.5` hoặc `space-y-4` (thay vì `space-y-6`).
     - Tiêu đề trang gọn gàng: `text-xl sm:text-2xl font-bold tracking-tight`, phụ đề `mt-0.5`, breadcrumb `mb-1`, tránh chiếm chiều cao hữu ích.
   - **QUY TẮC 2 HÀNG phía trên bảng dữ liệu (BẮT BUỘC)** — Header trang + toolbar phía trên mọi DataGrid / BaseDataGrid / DataTable / bảng danh sách **tối đa 2 hàng**, kể cả khi đang áp dụng bộ lọc:
     - **Hàng 1 — Header trang**: dùng `PageContainer compact` → đúng 1 dòng: breadcrumb cha + tiêu đề + `headerMeta` bên trái, cụm actions bên phải (`lg:flex-nowrap`). Mô tả (`subtitle`) tự chuyển thành tooltip của tiêu đề. Không tự dựng tiêu đề trang riêng.
     - **Hàng 2 — Toolbar duy nhất**: ô tìm kiếm + tab/chế độ xem nhanh + nút "Bộ lọc" + **chip đang lọc nằm cùng hàng** + Hiển thị / cột / mật độ / thao tác phụ. Dùng `ListToolbar` (prop `filterChips`) hoặc toolbar của `BaseDataGrid` (`toolbarExtraLeft/Right`, `customFilterChips`) — cả hai đã đặt chip inline.
     - **Chip đang lọc KHÔNG được tạo hàng mới**: dùng `InlineFilterChips` + `FilterChip` (`components/common/InlineFilterChips.tsx`). Chip không vừa tự gom vào nút `+N` (popover xem/gỡ), kèm nút "Xoá tất cả".
     - **CẤM**: hàng "Đang lọc:" riêng; thanh tab chế độ xem riêng + thanh tìm kiếm riêng (gộp làm 1 hàng — tab đặt trong vùng `flex-1 min-w-0` cuộn ngang); `Tabs` / segmented control nằm giữa header và toolbar (đưa vào cụm actions của header hoặc vào toolbar); khối hướng dẫn/ghi chú cố định giữa toolbar và bảng (dùng tooltip, nút "?" hoặc banner đóng được).
     - Được phép thêm phía trên bảng **chỉ khi người dùng chủ động mở** (thu gọn mặc định, có nút bật/tắt và ghi nhớ): khối KPI/Tổng quan, phễu, banner cảnh báo đóng được; thanh thao tác hàng loạt chỉ hiện khi đang chọn dòng (ưu tiên nổi ở đáy).
   - **Tỷ lệ hiển thị bảng dữ liệu (Adaptive Viewport Fit) — ĐO, KHÔNG ĐOÁN** (quyết định của chủ sản phẩm, 05/12/2026):
     - Khung bảng / lưới / bảng kanban là vùng làm việc chính của trang phải **kéo tới đáy màn hình**: dưới chân bảng (thanh phân trang, "Tổng số bản ghi") chỉ còn đệm đáy của `<main>`, không có dải trống.
     - **CẤM** đặt chiều cao bằng hằng số đoán tay cho phần phía trên: `h-[calc(100dvh-215px)]`, `max-h-[calc(100vh-210px)]`, `lg:max-h-[calc(100dvh-190px)]`, các biến thể đổi hằng số theo trạng thái (đang chọn dòng, có thanh thao tác). Đây là **thói quen lỗi của AI**: hằng số đúng ở một màn, sai khi header / toolbar / breakpoint khác → hoặc chừa trống dưới chân bảng (màn Hồ sơ du học 360° dư ~100px ở 1920×910), hoặc trang cuộn hai tầng.
     - **Cách đúng**: dùng `DataGrid` (đã tự đo), `<BaseDataGrid fitViewport>`, hoặc hook `useViewportFitHeight()` (`frontend/src/hooks/useViewportFitHeight.ts`) gắn `ref` + `style` vào khung cuộn. Hook đo vị trí thật của khung, cộng đệm/viền đáy và các khối đứng sau khung (phân trang, chân bảng) tới `<main>`, rồi đặt `max-height` (`mode: 'height'` cho lưới sửa trực tiếp / bảng kanban cần cao cố định); khi không đủ chỗ (màn thấp, khối KPI đang mở) tự chuyển sang "một màn trừ header dính". Chỉ giữ `min-h-[…]` / `short:min-h-[…]` trên class.
     - Guard `frontend/src/test/guards/ruleGuards.test.ts` chặn `h-[calc(100dvh-…)]` mới trong `features/` và `pages/`; màn cũ còn nợ nằm trong `baselines/guessed-viewport-heights.txt` (danh sách chỉ được rút ngắn).
     - Khi tự kiểm (mục 5): đo `innerHeight - card.getBoundingClientRect().bottom` — phải bằng đệm đáy của `<main>` (8–16px) ở cả 4 viewport.
     - Cột thông tin chính (như Tên / Mô tả / Học viên & Liên hệ) co giãn linh hoạt (`min-w-[200px]`, `w-auto`) để tránh gãy chữ và tận dụng trọn vẹn màn hình rộng.

5. **Responsive bắt buộc — màn hình hẹp & màn hình THẤP (Small / Short Viewport)**:
   - **Ma trận kiểm thử tối thiểu** (mọi màn hình mới hoặc sửa layout phải tự kiểm trước khi bàn giao):
     | Viewport (CSS px) | Tình huống thực tế |
     |---|---|
     | `1280×540` | Màn 1080p zoom 150% / laptop 1366×768 có thanh bookmark — **trường hợp hay vỡ nhất** |
     | `1440×800` | Laptop 14" phổ biến |
     | `900×600` | Cửa sổ chia đôi màn hình, tablet ngang |
     | `375×812` | Điện thoại (menu dạng ngăn trượt) |
     - Đạt khi: không có thanh cuộn ngang ở cấp trang (`document.documentElement.scrollWidth === clientWidth`); khi cuộn tới lưới dữ liệu thì lưới chiếm gần trọn màn hình và thấy ít nhất 5 dòng ở 1280×540; nút hành động chính (Lưu, Thêm) luôn bấm được.
   - **Biến thể `max-sm:` / `max-md:` / `max-lg:` / `max-xl:` / `max-2xl:`** dùng được bình thường. Vì `short` là breakpoint dạng `raw`, Tailwind tự tắt các biến thể `max-*`; chúng được đăng ký lại bằng plugin trong `frontend/tailwind.config.js` (media query `not all and (min-width: …)`, giống mặc định Tailwind 3.4). Khi thêm breakpoint mới vào `screens`, kiểm tra lại CSS sinh ra cho cả `short:` và `max-*`.
   - **Biến thể `short:` (viewport cao ≤ 800px)** đã khai báo trong `frontend/tailwind.config.js`. Dùng nó để **nén khung trang**, KHÔNG dùng để ẩn chức năng:
     - Header ứng dụng `short:h-12`, ẩn dòng phụ (email…) bằng `short:hidden`.
     - `PageContainer`: breadcrumb và subtitle tự ẩn ở `short:` (đã cài sẵn — không tự viết tiêu đề trang riêng để né quy tắc này); tiêu đề `short:text-lg`.
     - Thanh công cụ / thanh trạng thái / banner gợi ý: giảm đệm dọc (`short:py-1.5`, `short:py-1`), nút `short:h-8`.
     - Banner hướng dẫn nhiều dòng: gói thành **1 dòng** ở `short:` (`short:whitespace-nowrap short:overflow-hidden short:text-ellipsis` + `title` chứa toàn văn) và tối đa 2 dòng trên mobile (`max-sm:line-clamp-2`); luôn có nút đóng (X) và ghi nhớ trạng thái đã đóng.
     - Lưới / bảng dữ liệu: chiều cao đo bằng `useViewportFitHeight` (mục 4) — hook đã tự xử lý màn thấp (không đủ chỗ thì cao một màn trừ header dính, để khi cuộn tới lưới thì lưới lấp đầy màn hình thay vì bị bóp còn 2 dòng). Chỉ thêm `short:min-h-[240px]`.
     - Modal: `short:max-h-[96dvh]`, header/footer modal giảm đệm `short:py-2.5` / `short:py-2`; thân modal luôn `overflow-y-auto`.
   - **Chiều rộng hẹp (< 1280px)**:
     - **Một thanh công cụ = một hàng.** Nhóm tab/chip dài đặt trong vùng `flex-1 min-w-0 overflow-x-auto` để cuộn ngang; cụm nút thao tác bên phải `shrink-0`. **CẤM** `flex-wrap` cho thanh công cụ của lưới vì làm thanh nhảy thành 2–3 hàng và đẩy lưới xuống.
     - Nhãn nút phụ ẩn theo breakpoint, giữ icon + `title` + `aria-label` (vd. `<span className="hidden lg:inline">Thêm dòng</span>`); nhãn nhóm/tiêu đề phụ trong toolbar chỉ hiện từ `xl:`. Nút hành động chính (Lưu, Thêm mới) giữ nhãn chữ từ `sm:` trở lên.
     - Ô chọn (select/combobox) trong thanh công cụ có độ rộng cố định co theo breakpoint (`w-60 sm:w-72`), không dùng `w-[400px]` cứng.
     - Hàng tiêu đề trang: `flex-col lg:flex-row`; trên màn danh sách (`PageContainer compact`) cụm actions `lg:flex-nowrap` — nút phụ ẩn nhãn theo breakpoint thay vì wrap xuống dòng.
     - Mọi phần tử con flex chứa văn bản dài phải có `min-w-0` + `truncate` để không đẩy tràn layout.
     - Phần tử `absolute` (kể cả `sr-only`, badge, menu) đặt trong bảng/vùng `overflow-x-auto` phải có tổ tiên `relative` NẰM TRONG vùng cuộn đó; nếu không, khối chứa là `<body>` và nó kéo giãn cả trang → xuất hiện 2 thanh cuộn ngang. (`.sr-only` đã được neo `left:0; top:0` trong `index.css`.)
   - **Không dùng chiều cao cứng theo pixel cho vùng làm việc** (`h-[600px]`, `min-h-[500px]` …) và **không dùng `calc(100dvh-<hằng số>)`** (mục 4). Dùng `flex-1 min-h-0` trong container flex, hoặc `useViewportFitHeight()`.
   - Ưu tiên `dvh` thay cho `vh` cho các chiều cao mới (đúng trên trình duyệt di động có thanh địa chỉ co giãn).
   - Breakpoint layout khung: `< lg (1024px)` menu trái là ngăn trượt (`useIsDesktopLayout`); `≥ lg` menu cố định có thể thu gọn 72px (Ctrl+B). Không tạo breakpoint JS riêng — dùng `useMediaQuery` trong `frontend/src/hooks/useMediaQuery.ts`.

6. **Tiết chế nội dung phụ (sub-label / sub-content) — BẮT BUỘC** (quyết định của chủ sản phẩm, 05/12/2026):
   - **Nguyên tắc**: mỗi khối (ô chỉ số, thẻ, dòng danh sách, ô lưới, tiêu đề nhóm) chỉ có **một nhãn chính** và **tối đa một dòng phụ**, và dòng phụ đó phải là **dữ liệu thay đổi theo bản ghi** mà người dùng cần để quyết định ngay. Câu chữ tĩnh không được thành dòng chữ trên màn hình.
   - **Không xoá thông tin — chuyển chỗ**: chữ giải thích chuyển vào `title` (tooltip) của nhãn chính, `aria-label` / `aria-describedby`, nút "?" hoặc tài liệu hướng dẫn. Thông tin trình đọc màn hình cần mà mắt không cần thì dùng `sr-only`.
   - **CẤM hiện thành dòng chữ**:
     - Phụ đề / mô tả tĩnh dưới tiêu đề trang, thẻ, nhóm, ô KPI, phân hệ (vd "Nhấn để lọc học viên", "(hồ sơ mới tiếp nhận hoặc chưa cập nhật mốc xử lý)", "Tổng quan, việc của tôi & công việc"). `PageContainer compact`, `SideDrawer` (`subtitle`) và `Modal` (`description`) đã tự đưa phụ đề vào tooltip của tiêu đề (vẫn đọc được bằng trình đọc màn hình) — làm tương tự cho thẻ và nhóm. Dữ liệu cần đọc ngay (vd khoảng ngày đang xem) thì đặt vào thân ngăn kéo / hộp thoại, không đặt ở phụ đề.
     - Dòng lặp lại điều đã thấy ở chỗ khác trên cùng màn: tổng bản ghi ở chân lưới khi đã có thanh phân trang (đặt `ServerPagination` vào `footerSummary` của lưới — một hàng chân duy nhất), "N chức năng" dưới lối tắt, ngày / tên đã có ở tiêu đề, phần trăm cạnh số khi phần trăm không phải điều cần đọc.
     - Dòng chỉ chứa giá trị rỗng / không đổi / mặc định: "±0", "0 ngừng · 0 nghỉ", "Chưa cập nhật" lặp ở mọi ô, chú thích cho "—". Giá trị 0 / rỗng: làm mờ số chính, không thêm câu; chênh lệch kỳ (delta) chỉ hiện khi khác 0.
     - Nhãn kỹ thuật hoặc trang trí: chữ cái cột kiểu Excel (A, B, C…) trên lưới không ở chế độ sửa trên lưới, khẩu hiệu / tên tập đoàn ở chân menu, "Đang cố định: N cột", mã nội bộ không phải định danh nghiệp vụ.
     - Hai lớp nhãn cho cùng một ý: icon + nhãn + câu mô tả nói lại nhãn; badge nhắc lại trạng thái mà màu / chữ bên cạnh đã nói.
   - **ĐƯỢC giữ dòng phụ** khi là:
     - Định danh nghiệp vụ bắt buộc: mã NV trong `EmployeeNameTag` (Rule 20 mục 4), mã học viên, số hợp đồng.
     - Cảnh báo / ngoại lệ đang xảy ra: quá hạn, sắp hết hạn, thiếu hồ sơ, lỗi, chênh lệch khác 0.
     - Thông điệp của trạng thái Empty / Error / 403 / 409 (mục 1), gợi ý và lỗi dưới ô nhập (`FIELD_HELP` / `FIELD_ERROR`), mô tả hậu quả trong `ConfirmDialog` (mục 2).
   - **Màn thấp & hẹp**: dòng phụ còn lại mà không phải cảnh báo thì ẩn ở `short:` và `max-sm:` (giữ `title`).
   - **Khi thêm màn mới hoặc sửa màn cũ**: đọc lại từng dòng chữ phụ và hỏi "người dùng có cần đọc dòng này mỗi lần mở màn không?" — không cần thì chuyển vào tooltip.
