# SHD ONEERP — BÁO CÁO AUDIT NỀN TẢNG HRM VÀ PHÂN TÍCH GAP
**Mã tài liệu:** HRM-AUDIT-001  
**Ngày thực hiện:** 08/11/2026  
**Thực hiện bởi:** Solution Architect, Database Architect, Senior Backend & Frontend Engineers, QA Lead  
**Trạng thái hệ thống:** Đã đối chiếu trực tiếp cơ sở dữ liệu `ShdOneErpDb`, mã nguồn backend .NET 10, frontend React 18, và tài liệu nghiệp vụ `SHD_HRM_BUSINESS_ANALYSIS_V1.md`.

---

## 1. MỤC TIÊU VÀ PHẠM VI AUDIT
Rà soát toàn diện hiện trạng kỹ thuật của module **HRM Foundation** đã được triển khai tại migration `20261108_0028`, kiểm chứng thực tế schema, dữ liệu, APIs, Stored Procedures, phân quyền Direct GBAC, liên kết đa module và test coverage; từ đó xác định khoảng trống (GAP) đối chiếu với mục tiêu **HRM Core & Employee Lifecycle (HRM-EP01...10)**.

---

## 2. BẰNG CHỨNG THỰC TẾ HỆ THỐNG HIỆN HỮU

### 2.1. Cơ sở dữ liệu và Schema
- **Migration Runner:** Đã áp dụng 28/28 migrations, kiểm tra băm Checksum toàn vẹn qua `database/scripts/run-migrations.ps1`.
- **Bảng `Hrm_Employees`:** Là bảng duy nhất thuộc HRM hiện có trong database:
  - Khóa chính: `Id` (UNIQUEIDENTIFIER, PK).
  - Khóa định danh: `EmployeeCode` (NVARCHAR(50), UQ filtered `WHERE IsDeleted = 0`).
  - Khóa ngoại liên kết:
    - `PartyId` -> `Party_Parties(Id)` (Bắt buộc).
    - `UserId` -> `Identity_Users(Id)` (Tùy chọn, NULLABLE).
    - `LegalEntityId` -> `Org_LegalEntities(Id)` (Bắt buộc).
    - `BusinessUnitId` -> `Org_BusinessUnits(Id)` (Tùy chọn).
    - `BranchId` -> `Org_Branches(Id)` (Tùy chọn).
    - `DirectManagerEmployeeId` -> `Hrm_Employees(Id)` (Tùy chọn, self-reference).
  - Thuộc tính công tác: `Department` (NVARCHAR(100)), `JobTitle` (NVARCHAR(100)), `EmployeeRoleType` (NVARCHAR(50)), `EmploymentType` (NVARCHAR(50)), `JoinedDate` (DATE), `Status` (NVARCHAR(30)).
  - Thuộc tính Sales/CRM: `IsSalesman` (BIT), `MaxActiveLeads` (INT, default 50 per `BR-CRM-007`), `IsAutoLeadAssigned` (BIT).
  - Concurrency & Soft-delete: `RowVersion` (TIMESTAMP), `IsDeleted` (BIT), `DeletedAtUtc`, `CreatedAtUtc`, `UpdatedAtUtc`.
- **Dữ liệu hạt giống (Seed Data):** 4 nhân sự mẫu:
  1. `SHD-EMP-001`: Ban Giám Đốc (Quản Trị Hệ Thống & Vận Hành, Manager, IsSalesman=1).
  2. `SHD-SALES-001`: Nguyễn Văn Tuấn (Phòng Tuyển Sinh, Chuyên viên Tư vấn, Salesman, IsSalesman=1).
  3. `SHD-PROC-001`: Trần Thị Mai (Phòng Xử Lý Hồ Sơ & Visa, Cán bộ Xử lý Hồ sơ, ProcessingOfficer, IsSalesman=0).
  4. `SHD-TEACH-001`: Kim Min-soo (Khối Đào Tạo Ngôn Ngữ, Giáo viên Tiếng Hàn Bản ngữ, Teacher, IsSalesman=0).

### 2.2. Stored Procedures đã triển khai
1. `sp_Hrm_Employee_GetPagedList`: Phân trang, tìm kiếm, lọc theo LegalEntityId, BranchId, Department, Role, Status, IsSalesman, trả về `@TotalCount OUTPUT`.
2. `sp_Hrm_Employee_GetById`: Truy vấn chi tiết nhân viên kết hợp JOIN với `Party_Parties`, `Party_Persons`, `Identity_Users`, `Org_LegalEntities`, `Org_Branches`.
3. `sp_Hrm_Employee_Lookup`: Cung cấp danh mục rút gọn phục vụ dropdown gán Salesman / Processing Officer.

### 2.3. Phân quyền và Bảo mật (Direct GBAC v4.2)
- Module `HRM` và Feature `hrm.employees.directory` đã được đăng ký trong `System_Modules` và `System_Features`.
- 5 quyền đã đăng ký trong `Identity_Permissions` và gán cho nhóm `SYS_ADMIN`:
  - `hrm.employee.view`
  - `hrm.employee.create`
  - `hrm.employee.edit`
  - `hrm.employee.delete`
  - `hrm.employee.export`

### 2.4. Tham chiếu chéo giữa các Module
- `Std_StudentProfiles`: Đang chứa trường `SalesOwnerUserId` (UNIQUEIDENTIFIER) liên kết tài khoản Identity của tư vấn viên.
- Phân hệ Tuyển sinh & CRM: Sử dụng endpoint `/api/v1/hrm/employees/lookup?isSalesman=true` để lấy danh sách Salesman kèm hạn mức `MaxActiveLeads` và cờ `IsAutoLeadAssigned`.

### 2.5. Kiểm thử hiện hữu
- Suite kiểm thử xUnit backend: **440 tests passed, 0 failed**.
- Kiểm thử chuyên biệt HRM: `backend/ShdOneErp.Tests/Application/EmployeeValidationAndEntityTests.cs` (12 unit tests kiểm thử khởi tạo entity, validation code, email, max active leads, và soft delete).

---

## 3. BẢNG PHÂN LOẠI CHI TIẾT HIỆN TRẠNG VÀ KHOẢNG TRỐNG (GAP CLASSIFICATION)

| Hạng mục / Khái niệm nghiệp vụ | Hiện trạng mã nguồn / DB | Phân loại | Đánh giá & Hướng xử lý |
|---|---|---|---|
| **Định danh cá nhân (Person)** | `Party_Persons`, `Party_PartyIdentifications`, `Party_PartyContactMethods` | `IMPLEMENTED` | Tái sử dụng trọn vẹn Party360. Không tạo bảng Person riêng trong HRM. |
| **Hồ sơ nhân viên (Employee Master)** | Bảng `Hrm_Employees` chứa EmployeeCode, PartyId, Status | `IMPLEMENTED` | Duy trì làm Root Aggregate định danh nhân sự toàn tập đoàn. Cần nâng cấp các navigation collections. |
| **Địa chỉ thường trú & tạm trú** | Mới có dạng liên hệ chung ở `Party_PartyContactMethods`; chưa có phân loại địa chỉ cư trú chuẩn 2 cấp | `MISSING` | Tạo bảng `Hrm_EmployeeAddresses` liên kết `System_GeographyUnits` (Tỉnh/Thành, Phường/Xã). |
| **Liên hệ khẩn cấp** | Chưa có bảng cấu trúc | `MISSING` | Bổ sung vào `Hrm_EmployeeAddresses` hoặc `Hrm_EmployeeEmergencyContacts`. |
| **Quan hệ lao động (Employment)** | Đang gán trực tiếp 1 `LegalEntityId` cứng trên `Hrm_Employees` | `INCONSISTENT` | Một người có thể chuyển pháp nhân hoặc có nhiều thời kỳ công tác. Tách bảng `Hrm_Employments` (`EmployeeId`, `LegalEntityId`, `StartDate`, `EndDate`, `EmploymentType`, `Status`). |
| **Lịch sử phân công (Work Assignment)** | `Department` và `JobTitle` lưu dạng text tự do trên `Hrm_Employees`, không có lịch sử | `INCONSISTENT` | Tách bảng `Hrm_WorkAssignments` hỗ trợ `EffectiveFrom`, `EffectiveTo`, `IsPrimary`, `PositionTitle`, `Grade`, `ReportingManagerId`, chống chồng lấn khoảng thời gian. |
| **Hợp đồng lao động (Labor Contract)** | Chưa có bảng trong database | `MISSING` | Tạo `Hrm_EmploymentContracts` và `Hrm_ContractAmendments` (phụ lục), liên kết `Doc_Documents`, trạng thái hợp đồng, ngày ký, ngày hiệu lực, bất biến khi đã ký. |
| **Lương & Phụ cấp (Compensation)** | Chưa có trong database | `MISSING` | Tạo `Hrm_CompensationPackages` và `Hrm_CompensationComponents` (BaseSalary, FixedAllowance) có hiệu lực theo thời gian, tách quyền xem bảo mật. |
| **Lịch sử biến động công tác (Event Ledger)** | Chưa có bảng ghi nhận sự kiện vòng đời | `MISSING` | Tạo `Hrm_EmploymentEvents` (HIRED, PROMOTED, TRANSFERRED, MANAGER_CHANGED, COMPENSATION_CHANGED, TERMINATED, REHIRED) dạng append-only. |
| **Kiểm soát báo cáo phân cấp (Reporting Line)** | Trường `DirectManagerEmployeeId` tự tham chiếu chưa có logic chống cycle (A -> B -> A) | `INCONSISTENT` | Bổ sung domain invariant validation chống chu trình quản lý và chặn tự báo cáo chính mình. |
| **Truy vấn theo thời điểm (As-Of-Date)** | Các Stored Procedure hiện tại chỉ query snapshot hiện thời (`Hrm_Employees`) | `MISSING` | Xây dựng Stored Procedures hỗ trợ tham số `@AsOfDate DATETIME2 = NULL` để xem cấu trúc tổ chức/lương tại bất kỳ thời điểm nào. |
| **Bảo vệ PII & Field-Level Security** | Quyền `hrm.employee.view` đang cho phép xem toàn bộ các trường không nhạy cảm; chưa có quyền riêng cho CCCD/Lương | `MISSING` | Đăng ký quyền `hrm.employee.pii.view`, `hrm.employee.pii.edit`, `hrm.compensation.view`, `hrm.compensation.manage`. Áp dụng masking CCCD/Lương. |
| **Cam kết & Kết quả KPI (KPI Commitments)** | Chưa có trong database | `READY_FOR_DEV` (Data Model) / `BLOCKED_BY_PO` (Formula engine) | Tạo bảng lưu cam kết KPI theo kỳ (`Hrm_KpiCommitments`). Không tự tạo rule engine phạt/trừ lương khi chưa có quy chế được phê duyệt. |
| **Onboarding / Offboarding Checklist** | Chưa có bảng checklist đa module | `READY_FOR_DEV` (Framework) / `BLOCKED_BY_PO` (SLA/Policies) | Tạo bảng task bàn giao (`Hrm_LifecycleTasks`). Các logic tự động thu hồi quyền hoặc phạt hợp đồng cần PO/Legal duyệt. |
| **Quyết định nghiệp vụ DEC-HRM-01...15** | Chưa có văn bản phê duyệt chính thức từ PO | `BLOCKED_BY_PO` | Tuân thủ default an toàn: Không phá vỡ EmployeeId toàn tập đoàn; hợp đồng đã ký không được sửa; lương không lộ cho quản lý cấp cơ sở. |

---

## 4. KẾT LUẬN VÀ LỘ TRÌNH TRIỂN KHAI TIẾP THEO

- **Kết luận:** Nền tảng HRM Foundation giai đoạn 1 đã hoàn thành tốt vai trò danh bạ ban đầu và cung cấp dữ liệu cho Salesman lookup. Tuy nhiên, để đáp ứng quản trị nhân sự chuyên nghiệp 360° và vòng đời lao động, **không được tiếp tục nhồi nhét cột vào `Hrm_Employees`**.
- **Kế hoạch hành động:**
  1. Giữ vững tính tương thích ngược cho `Hrm_Employees` (không làm đứt gãy các lookup hiện hữu của Salesman/CRM).
  2. Thực hiện migration tạo các thực thể tầng 2-6: `Hrm_Employments`, `Hrm_WorkAssignments`, `Hrm_EmployeeAddresses`, `Hrm_EmploymentContracts`, `Hrm_ContractAmendments`, `Hrm_CompensationPackages`, `Hrm_CompensationComponents`, `Hrm_EmploymentEvents`.
  3. Cập nhật các Stored Procedures hỗ trợ truy vấn Employee 360 view và as-of-date.
  4. Mở rộng Backend API và Frontend UI tabs cho Employee 360.
