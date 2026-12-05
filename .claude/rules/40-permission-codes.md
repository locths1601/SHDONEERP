---
description: Quy chuẩn định nghĩa và quản lý mã quyền (Permission Codes) và Direct GBAC
---

# 40 — PERMISSION CODES & DIRECT GBAC v4.2

1. **Cấu trúc mã quyền (Canonical Format)**:
   - Cú pháp: `{module}.{resource}.{action}`.
   - Các action chuẩn:
     - `.view`: Xem danh sách, chi tiết, tra cứu.
     - `.create`: Thêm mới bản ghi.
     - `.edit`: Sửa thông tin, cập nhật trạng thái.
     - `.delete`: Xóa (soft delete hoặc hard delete theo chính sách).
     - `.approve`: Phê duyệt nghiệp vụ (hợp đồng, hoàn tiền, học phí).
     - `.manage`: Quyền cấu hình hoặc toàn quyền quản trị tài nguyên.
     - `.import`: Nhập dữ liệu hàng loạt (preview + commit từ tệp CSV/Excel).
     - `.export`: Xuất dữ liệu hàng loạt ra tệp.
   - **Lưu ý về tính độc lập của `.import` / `.export`:** đây là các action **độc lập**,
     KHÔNG được gộp vào `.manage`. Một tài khoản chỉ có `system.geography.import` vẫn phải
     import được, và một tài khoản chỉ có `system.geography.manage` KHÔNG được import nếu
     không có `system.geography.import`. Cơ chế thực thi:
       - Backend: policy `[Authorize(Policy = "Permission:{module}.{resource}.import")]` riêng
         trên từng endpoint import/export + kiểm tra fail-closed tại tầng service.
       - DB: `Identity_Permissions` seed một dòng riêng cho từng mã quyền; cấp quyền theo
         từng `PermissionId` trong `Identity_UserGroupPermissions` (không gộp nhóm quyền).
       - Frontend: gate `<Can permission="...import">` / ẩn tab import.
   - Các action trên là danh mục **chuẩn hoá toàn hệ thống**; khi SYS-REF-04 chuẩn hoá
     registry quyền, mọi module mới phải dùng đúng bộ action này.

2. **Danh mục quyền nền tảng (Foundation Seed)**:
   - `identity.user.view`, `identity.user.create`, `identity.user.edit`, `identity.user.delete`
   - `identity.group.view`, `identity.group.create`, `identity.group.edit`, `identity.group.delete`, `identity.group.assign`
   - `identity.permission.view`, `identity.permission.assign`
   - `org.legal_entity.view`, `org.legal_entity.create`, `org.legal_entity.edit`, `org.legal_entity.delete`
   - `org.business_unit.view`, `org.business_unit.create`, `org.business_unit.edit`, `org.business_unit.delete`
   - `org.branch.view`, `org.branch.create`, `org.branch.edit`, `org.branch.delete`
   - `party.profile.view`, `party.profile.create`, `party.profile.edit`
   - `system.geography.view`, `system.geography.manage`, `system.geography.import`

3. **Mô hình Direct GBAC**:
   - `User` -> `UserGroupMember` -> `UserGroup` -> `UserGroupPermission` -> `Permission`.
   - UserGroup có Scope: `Global`, `LegalEntity`, `BusinessUnit`, `Branch`.
   - Phân biệt nhóm hệ thống `Administrators` bằng Code (`ADMINISTRATORS`), không dùng ID số cứng.
   - Deny-by-default: Mọi API endpoint nghiệp vụ bắt buộc khai báo policy phân quyền rõ ràng trên Controller/Action.
