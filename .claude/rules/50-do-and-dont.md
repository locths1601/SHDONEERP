---
description: Các nguyên tắc Bắt buộc Làm (DO) và Tuyệt đối Cấm (DON'T) trong SHD OneERP
---

# 50 — DO AND DON'T FOR SHD ONEERP

## DO (BẮT BUỘC):
1. **DO** tách biệt rõ ràng giữa Write-side (EF Core) và Read-side (Stored Procedures).
2. **DO** tuân thủ Clean Architecture: Domain không phụ thuộc tầng ngoài, Application chỉ phụ thuộc Domain.
3. **DO** kiểm tra quyền (Authorization) và phạm vi dữ liệu (Scope LegalEntity/BusinessUnit) tại Backend, không chỉ tin cậy Frontend.
4. **DO** sử dụng `rowversion` (concurrency token) cho các entity mutable trọng yếu để chống ghi đè dữ liệu đồng thời (Optimistic Concurrency).
5. **DO** xử lý `traceId` và trả về định dạng lỗi chuẩn `{ code, message, errors, traceId }`.
6. **DO** giữ trạng thái lọc/tìm kiếm khi điều hướng UI.
7. **DO** đánh dấu `TBD` các thông tin nghiệp vụ/pháp nhân chưa có quyết định chính thức từ Product Owner.
8. **DO** gửi mọi thông báo qua `INotificationService.PublishAsync` để **cấu hình bật/tắt thông báo theo từng sự kiện luôn được tuân thủ** (quyết định của chủ sản phẩm, 10/12/2026):
   - Cổng này áp: sự kiện bị quản trị tắt (`Ntf_EventDefinitions.IsActive = 0`) thì không gửi; kênh người nhận tự tắt cho sự kiện đó (`Ntf_UserPreferences`) thì bỏ qua và ghi lý do; tài khoản ngừng hoạt động không nhận.
   - Mỗi mã thông báo (`NTF-…`) phải được **khai báo trong migration** (`Ntf_EventDefinitions`: tên, mức độ, kênh mặc định, mẫu nội dung, `IsMandatory`) để quản trị bật/tắt được và người dùng chọn được. Mã chưa khai báo bị cổng bỏ qua mà không báo lỗi.
   - `IsMandatory = 1` (người dùng không tắt được kênh trong phần mềm) chỉ dùng khi có lý do nghiệp vụ ghi trong spec (vd. lịch bị hủy, cảnh báo quá hạn).
   - **CẤM** tự thêm dòng vào `Ntf_Notifications` / `Ntf_Deliveries` (EF hay SQL) ngoài cổng; cấm tự kiểm tra rồi "gửi thẳng" để né cấu hình.

## DON'T (TUYỆT ĐỐI CẤM):
1. **DON'T** viết business logic bên trong API Controller. Controller chỉ nhận HTTP request, gọi Application Handler/Service và trả về ActionResult.
2. **DON'T** dùng EF Core LINQ query để load dữ liệu cho API GET nghiệp vụ.
3. **DON'T** dùng `dotnet ef migrations` hoặc `Database.Migrate()`.
4. **DON'T** hardcode ID nhóm người dùng (ví dụ: `GroupId == 1`), chuỗi kết nối, secret key, hoặc password trong mã nguồn.
5. **DON'T** cho phép đọc chéo dữ liệu giữa các pháp nhân nếu người dùng không được cấp quyền phạm vi tương ứng.
6. **DON'T** tạo mock UI giả lập dữ liệu tĩnh rồi đánh dấu hoàn thành (fake DONE). Mọi UI hiển thị dữ liệu phải kết nối qua service/hook tương thích với API backend.
7. **DON'T** tự động gửi email thật, webhook thật hoặc kết nối hệ thống bên ngoài trong giai đoạn bootstrap.
