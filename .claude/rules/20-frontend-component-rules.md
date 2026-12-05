---
description: Quy định cấu trúc components và reusable patterns ở Frontend
paths:
  - "frontend/**/*"
---

# 20 — FRONTEND COMPONENT RULES

1. **Shared Components First**:
   - Tất cả UI components dùng chung nằm trong `frontend/src/components/common/`.
   - Bao gồm: `Button`, `Card`, `PageContainer`, `ListToolbar`, `DataGrid`, `Modal`, `SideDrawer`, `ConfirmDialog`, `Skeleton`, `EmptyState`, `ErrorBoundary`, `Can`, `RequireAuth`.
   - Không tự ý tạo các biến thể nút/bảng trùng lặp trong thư mục features. Tái sử dụng common components trước.
   - `PageContainer` và `DataGrid` bắt buộc tuân thủ Rule 25: hiển thị toàn chiều rộng (`w-full`), cấm bọc `max-w-7xl` gây trống 2 bên, padding gọn gàng `px-4 sm:px-6 py-4` để tối đa hóa không gian làm việc ERP.
   - **Màn có bảng dữ liệu: header + toolbar tối đa 2 hàng** (Rule 25 mục 4 "QUY TẮC 2 HÀNG"): `PageContainer compact` (1 dòng) + 1 toolbar (`ListToolbar` / toolbar `BaseDataGrid`). Chip đang lọc dùng `InlineFilterChips`/`FilterChip`, không tạo hàng "Đang lọc" riêng.
   - **Chiều cao khung bảng: đo, không đoán** (Rule 25 mục 4): `DataGrid` tự kéo tới đáy màn hình; `BaseDataGrid` dùng prop `fitViewport`; khung tự viết dùng `useViewportFitHeight()` (`hooks/useViewportFitHeight.ts`). CẤM `h-[calc(100dvh-215px)]` / `max-h-[calc(100vh-…)]` với hằng số đoán cho header + toolbar — guard trong `ruleGuards.test.ts` sẽ đỏ.
   - Component dùng chung (`PageContainer`, `DataGrid`, `BaseDataGrid`, `Modal`, `Header`) đã cài sẵn biến thể `short:` (viewport cao ≤ 800px) theo Rule 25 mục 5. Khi tạo màn hình/feature mới: dùng lại các component này; nếu tự viết toolbar/banner/khung lưới thì phải thêm biến thể `short:` và kiểm theo ma trận viewport của Rule 25.
   - **SideDrawer — tỷ lệ chuẩn 70% / 100%**: mọi ngăn kéo bên phải BẮT BUỘC dùng `SideDrawer` từ `components/common`.
     - Mặc định mở ở **70% chiều rộng màn hình**; người dùng chuyển **Scale 70% | Scale 100%** bằng nút ở header. Lựa chọn lưu ở `stores/drawerScaleStore.ts` (localStorage `shd_drawer_scale`) và áp dụng chung cho mọi drawer.
     - Dưới `md` (< 768px) drawer luôn full màn hình, ẩn nút Scale.
     - CẤM truyền chiều rộng riêng cho từng drawer (`width`, `enableScaleToggle`, `defaultScale` đã bị gỡ) hoặc tự dựng drawer bằng `Sheet`/`div fixed right-0`. Không ghi đè `w-*`/`max-w-*` qua `className`.
     - Dùng `customHeader` thì phải đặt `<DrawerScaleToggle />` trong header đó để giữ nút chọn tỷ lệ.
   - **Cột / nhãn trạng thái BẮT BUỘC có màu ngữ nghĩa** — dùng `StatusBadge` từ `components/common`, CẤM render trạng thái bằng text trơn, `Badge` xám hay span tự tô màu.
     - Truyền mã gốc + nhãn tiếng Việt: `<StatusBadge status={row.status} label={STATUS_LABELS[row.status]} />`. Component tự suy màu từ mã (`Active`, `INACTIVE`, `Pending`…) hoặc nhãn (`Hoạt động`, `Ngừng`, `Chờ duyệt`…).
     - Bảng tông: `success` xanh lá (hoạt động/đã duyệt/hoàn thành) · `info` xanh dương (mới/đã gửi) · `warning` hổ phách (chờ/đang xử lý/tạm) · `purple` (đang thẩm định) · `danger` đỏ (ngừng/huỷ/từ chối/quá hạn/khoá) · `neutral` xám (nháp/lưu trữ).
     - Trạng thái boolean: `status={row.isActive ? 'Active' : 'Inactive'}`. Mã đặc thù nghiệp vụ không tự suy được thì truyền `tone="..."`; mã mới phổ biến thì bổ sung vào `CODE_TONES` trong `StatusBadge.tsx` thay vì tô màu tại chỗ.

2. **Module-First Directory Layout**:
   - Thư mục nghiệp vụ: `frontend/src/features/{module_name}/` (ví dụ `features/organization/`, `features/identity/`).
   - Mỗi feature chứa: `components/`, `hooks/`, `services/`, `types.ts`.
   - Pages chỉ kết nối feature components với layout và routing, không chứa logic gọi API trực tiếp.

3. **Data Fetching & State**:
   - Mọi API call qua `services/*Service.ts` kết hợp custom hooks với TanStack Query.
   - Không dùng `fetch()` hay `axios` trực tiếp trong component lifecycle.
   - Client-only state (sidebar, theme, active modal) dùng Zustand.

4. **Kích thước & mật độ điều khiển (BẮT BUỘC)** — nguồn duy nhất: `frontend/src/lib/controlSize.ts`:
   - **Ô nhập và nút CÙNG chiều cao theo cỡ.** Cấm nút thấp hơn ô nhập đứng cạnh nó (lỗi cũ: nút 24px cạnh ô 38px).
     | Cỡ | Cao | Chữ | Dùng cho |
     |---|---|---|---|
     | `xs` | 23px (`h-[23px]`) | 12px | nút thao tác trong dòng bảng, chip |
     | `sm` | 26px (`h-[26px]`) | 12px | toolbar / bộ lọc phía trên lưới, ô sửa trực tiếp trên lưới |
     | `md` (mặc định) | 30px (`h-[30px]`) | 13px | form, hộp thoại, **chân form** (Lưu / Huỷ / Tiếp theo) |
     | `lg` | 33px (`h-[33px]`) | 13px | màn đăng nhập, ô tìm kiếm chính |
   - Đã cài sẵn trong `Button` (`components/ui/button.tsx`), `Input`, `SearchInput`, `Textarea`, `CustomSelect`/`Select`, `DatePicker`, `TimePicker`, `MoneyInput`, `ChoiceButtons`. Chọn cỡ bằng prop `size`, **CẤM** tự đặt `h-*` / `py-*` / `text-*` cho ô nhập và nút trong màn nghiệp vụ.
   - **Chân Modal / SideDrawer dùng nút cỡ `md`** (không truyền `size="sm"`). Toolbar trên lưới dùng `sm` cho cả nút lẫn ô chọn.
   - **Bo góc chung `rounded-md`** cho ô nhập, ô chọn, nút. Không dùng `rounded-lg` / `rounded-xl` cho điều khiển.
   - **Nhãn ô nhập: một kiểu duy nhất** `FIELD_LABEL` (chữ hoa 12px, cách ô 4px). Gợi ý / lỗi dưới ô: `FIELD_HELP` / `FIELD_ERROR` (cách ô 4px). Không tự viết nhãn riêng cho từng loại ô.
   - **Tên nhân viên (HRM và mọi màn hiện nhân sự):** luôn dùng `EmployeeNameTag` (`features/hrm-shared/EmployeeNameTag.tsx`) = Tên · MÃ NV · nút liên hệ nhanh (email + SĐT công việc → mail / gọi / chat Teams; thẻ chỉ tải khi bấm). Chỉ có tài khoản (người lập / người duyệt) thì truyền `userId`. Cạnh tên đã có sẵn thì dùng `ContactQuickButton`. CẤM hiện tên nhân viên trơn không kèm mã. Thẻ liên hệ chỉ có thông tin CÔNG VIỆC — không đưa SĐT / email cá nhân trong lý lịch vào.
   - **Khoảng cách form:** lưới ô nhập `gap-x-4 gap-y-3` (`FORM_GRID`); thẻ nhóm trong form đệm `p-4`, các thẻ cách nhau `space-y-3` (`FORM_SECTION`). Cấm `gap-5`/`gap-6`/`p-6`/`space-y-6` trong form.
