# SHD ONEERP — MÔ HÌNH DỮ LIỆU VÀ KẾ HOẠCH MIGRATION HRM CORE
**Mã tài liệu:** HRM-DM-001  
**Ngày lập:** 08/11/2026  
**Kiến trúc sư:** Solution Architect, Database Architect  
**Mục tiêu:** Mở rộng từ HRM Foundation (1 bảng phẳng) lên mô hình HRM Core chuẩn 6 tầng thực thể, tương thích ngược 100% với CRM Salesman hiện hữu.

---

## 1. MÔ HÌNH THỰC THỂ QUAN HỆ (ERD - LOGICAL DATA MODEL)

```mermaid
erDiagram
    Party_Parties ||--o| Hrm_Employees : "master_identity"
    Identity_Users ||--o| Hrm_Employees : "system_account"
    Org_LegalEntities ||--o{ Hrm_Employments : "contracting_company"
    
    Hrm_Employees ||--o{ Hrm_Employments : "participates_in"
    Hrm_Employees ||--o{ Hrm_EmployeeAddresses : "has_addresses"
    Hrm_Employees ||--o{ Hrm_EmploymentEvents : "lifecycle_events"
    
    Hrm_Employments ||--o{ Hrm_WorkAssignments : "assigned_to"
    Hrm_Employments ||--o{ Hrm_EmploymentContracts : "bound_by"
    Hrm_Employments ||--o{ Hrm_CompensationPackages : "earns"
    Hrm_Employments ||--o{ Hrm_KpiCommitments : "measured_by"
    
    Hrm_EmploymentContracts ||--o{ Hrm_ContractAmendments : "amended_by"
    Hrm_CompensationPackages ||--o{ Hrm_CompensationComponents : "composed_of"
```

---

## 2. ĐẶC TẢ CHI TIẾT CÁC BẢNG DỮ LIỆU MỚI

### 2.1. `Hrm_Employments` — Quan hệ làm việc với từng Pháp nhân
- **Mục đích:** Quản lý mối quan hệ lao động giữa nhân sự và một pháp nhân cụ thể trong tập đoàn SHD. Khi nhân sự chuyển công ty hoặc nghỉ rồi tái tuyển dụng, một bản ghi mới được sinh ra mà không làm mất lịch sử cũ.
- **Cấu trúc:**
  - `Id` (UNIQUEIDENTIFIER, PK, Default `NEWSEQUENTIALID()`).
  - `EmployeeId` (UNIQUEIDENTIFIER, FK -> `Hrm_Employees(Id)`, NOT NULL).
  - `LegalEntityId` (UNIQUEIDENTIFIER, FK -> `Org_LegalEntities(Id)`, NOT NULL).
  - `EmploymentCode` (NVARCHAR(50), NULL).
  - `EmploymentType` (NVARCHAR(50), NOT NULL, Default `'FullTime'`) — *FullTime, PartTime, Probation, Contractor*.
  - `Status` (NVARCHAR(30), NOT NULL, Default `'Active'`) — *Active, Probation, OnLeave, Terminated*.
  - `StartDate` (DATE, NOT NULL).
  - `EndDate` (DATE, NULL).
  - `ProbationEndDate` (DATE, NULL).
  - `TerminationReason` (NVARCHAR(500), NULL).
  - `IsPrimary` (BIT, NOT NULL, Default 1).
  - `CreatedAtUtc` (DATETIME2, NOT NULL).
  - `UpdatedAtUtc` (DATETIME2, NULL).
  - `RowVersion` (ROWVERSION, NOT NULL).

### 2.2. `Hrm_WorkAssignments` — Phân công công tác & Tuyến báo cáo theo thời gian
- **Mục đích:** Ghi nhận vị trí, phòng ban, chức danh và người quản lý trực tiếp có ngày hiệu lực `[EffectiveFrom, EffectiveTo)`. Cho phép truy vấn cơ cấu tại bất kỳ ngày nào trong quá khứ (`@AsOfDate`).
- **Cấu trúc:**
  - `Id` (UNIQUEIDENTIFIER, PK).
  - `EmploymentId` (UNIQUEIDENTIFIER, FK -> `Hrm_Employments(Id)`, NOT NULL).
  - `EmployeeId` (UNIQUEIDENTIFIER, FK -> `Hrm_Employees(Id)`, NOT NULL).
  - `BusinessUnitId` (UNIQUEIDENTIFIER, FK -> `Org_BusinessUnits(Id)`, NULL).
  - `BranchId` (UNIQUEIDENTIFIER, FK -> `Org_Branches(Id)`, NULL).
  - `DepartmentName` (NVARCHAR(100), NOT NULL).
  - `TeamName` (NVARCHAR(100), NULL).
  - `PositionTitle` (NVARCHAR(100), NOT NULL).
  - `JobGrade` (NVARCHAR(50), NULL).
  - `ReportingManagerEmployeeId` (UNIQUEIDENTIFIER, FK -> `Hrm_Employees(Id)`, NULL).
  - `IsPrimary` (BIT, NOT NULL, Default 1).
  - `EffectiveFrom` (DATE, NOT NULL).
  - `EffectiveTo` (DATE, NULL).
  - `ChangeReason` (NVARCHAR(200), NULL).
  - `RowVersion` (ROWVERSION, NOT NULL).
  - `CreatedAtUtc` (DATETIME2, NOT NULL).

### 2.3. `Hrm_EmploymentContracts` & `Hrm_ContractAmendments` — Hợp đồng lao động & Phụ lục
- **Mục đích:** Quản lý hợp đồng pháp lý với người lao động. Tuân thủ nguyên tắc **Bất biến sau khi ký**: Hợp đồng đã ký không được chỉnh sửa trực tiếp mà phải lập Phụ lục hoặc Hợp đồng thay thế.
- **Cấu trúc Hợp đồng:**
  - `Id` (UNIQUEIDENTIFIER, PK).
  - `EmploymentId` (UNIQUEIDENTIFIER, FK -> `Hrm_Employments(Id)`, NOT NULL).
  - `EmployeeId` (UNIQUEIDENTIFIER, FK -> `Hrm_Employees(Id)`, NOT NULL).
  - `ContractNumber` (NVARCHAR(100), NOT NULL).
  - `ContractType` (NVARCHAR(50), NOT NULL) — *DefinitePeriod (Xác định thời hạn), IndefinitePeriod (Không xác định thời hạn), ProbationAgreement (Thỏa thuận thử việc)*.
  - `SignDate` (DATE, NOT NULL).
  - `EffectiveFrom` (DATE, NOT NULL).
  - `EffectiveTo` (DATE, NULL).
  - `SignerRepresentativeName` (NVARCHAR(150), NULL).
  - `DocumentId` (UNIQUEIDENTIFIER, FK -> `Doc_Documents(Id)`, NULL).
  - `Status` (NVARCHAR(30), NOT NULL, Default `'Draft'`) — *Draft, Signed, Effective, Expired, Terminated*.
  - `Notes` (NVARCHAR(1000), NULL).
  - `RowVersion` (ROWVERSION, NOT NULL).
- **Cấu trúc Phụ lục (`Hrm_ContractAmendments`):**
  - `Id` (UNIQUEIDENTIFIER, PK).
  - `ContractId` (UNIQUEIDENTIFIER, FK -> `Hrm_EmploymentContracts(Id)`, NOT NULL).
  - `AmendmentNumber` (NVARCHAR(100), NOT NULL).
  - `SignDate` (DATE, NOT NULL).
  - `EffectiveFrom` (DATE, NOT NULL).
  - `ContentSummary` (NVARCHAR(1000), NOT NULL).
  - `DocumentId` (UNIQUEIDENTIFIER, FK -> `Doc_Documents(Id)`, NULL).
  - `Status` (NVARCHAR(30), NOT NULL, Default `'Signed'`).

### 2.4. `Hrm_CompensationPackages` & `Hrm_CompensationComponents` — Lương & Phụ cấp
- **Mục đích:** Quản lý thỏa thuận thu nhập theo gói và thành phần chi tiết (lương cơ bản, phụ cấp điện thoại, chức vụ, ăn trưa). Có ngày hiệu lực và phê duyệt; bảo mật độc lập với danh bạ nhân sự qua quyền `hrm.compensation.view`.
- **Cấu trúc Gói lương:**
  - `Id` (UNIQUEIDENTIFIER, PK).
  - `EmploymentId` (UNIQUEIDENTIFIER, FK -> `Hrm_Employments(Id)`, NOT NULL).
  - `EmployeeId` (UNIQUEIDENTIFIER, FK -> `Hrm_Employees(Id)`, NOT NULL).
  - `PackageName` (NVARCHAR(150), NOT NULL).
  - `Currency` (NVARCHAR(10), NOT NULL, Default `'VND'`).
  - `EffectiveFrom` (DATE, NOT NULL).
  - `EffectiveTo` (DATE, NULL).
  - `Status` (NVARCHAR(30), NOT NULL, Default `'Approved'`) — *Draft, Approved, Inactive*.
  - `ApprovedByUserId` (UNIQUEIDENTIFIER, FK -> `Identity_Users(Id)`, NULL).
  - `ApprovalDate` (DATE, NULL).
  - `ChangeReason` (NVARCHAR(500), NULL).
- **Cấu trúc Thành phần lương (`Hrm_CompensationComponents`):**
  - `Id` (UNIQUEIDENTIFIER, PK).
  - `PackageId` (UNIQUEIDENTIFIER, FK -> `Hrm_CompensationPackages(Id)`, NOT NULL).
  - `ComponentType` (NVARCHAR(50), NOT NULL) — *BaseSalary, PositionAllowance, PhoneAllowance, TransportAllowance, MealAllowance, Other*.
  - `ComponentName` (NVARCHAR(100), NOT NULL).
  - `Amount` (DECIMAL(18, 2), NOT NULL).
  - `Frequency` (NVARCHAR(30), NOT NULL, Default `'Monthly'`).
  - `IsTaxable` (BIT, NOT NULL, Default 1).
  - `Notes` (NVARCHAR(500), NULL).

### 2.5. `Hrm_EmployeeAddresses` — Địa chỉ thường trú, tạm trú & Liên hệ khẩn cấp
- **Mục đích:** Quản lý địa chỉ cư trú của người lao động theo chính quyền địa phương chuẩn cấp Tỉnh và Xã (Luật số 72/2025/QH15) và người liên hệ khẩn cấp.
- **Cấu trúc:**
  - `Id` (UNIQUEIDENTIFIER, PK).
  - `EmployeeId` (UNIQUEIDENTIFIER, FK -> `Hrm_Employees(Id)`, NOT NULL).
  - `AddressType` (NVARCHAR(30), NOT NULL) — *PermanentResidence, TemporaryResidence, CurrentContact, EmergencyContact*.
  - `ProvinceUnitId` (UNIQUEIDENTIFIER, FK -> `System_GeographyUnits(Id)`, NULL).
  - `WardUnitId` (UNIQUEIDENTIFIER, FK -> `System_GeographyUnits(Id)`, NULL).
  - `AddressLine` (NVARCHAR(300), NOT NULL).
  - `ContactPersonName` (NVARCHAR(150), NULL).
  - `ContactPhoneNumber` (NVARCHAR(50), NULL).
  - `Relationship` (NVARCHAR(50), NULL).
  - `IsPrimary` (BIT, NOT NULL, Default 1).

### 2.6. `Hrm_EmploymentEvents` — Sổ cái sự kiện vòng đời (Append-Only Lifecycle Ledger)
- **Mục đích:** Ghi nhận mọi biến động trong quá trình công tác (tuyển dụng, thăng chức, điều chuyển, thay đổi quản lý, thay đổi lương, thôi việc, tái tuyển dụng). Tuyệt đối không xóa sửa sự kiện cũ.
- **Cấu trúc:**
  - `Id` (UNIQUEIDENTIFIER, PK).
  - `EmployeeId` (UNIQUEIDENTIFIER, FK -> `Hrm_Employees(Id)`, NOT NULL).
  - `EmploymentId` (UNIQUEIDENTIFIER, FK -> `Hrm_Employments(Id)`, NULL).
  - `EventCode` (NVARCHAR(50), NOT NULL) — *HIRED, PROBATION_PASSED, TRANSFERRED, PROMOTED, DEMOTED, MANAGER_CHANGED, COMPENSATION_CHANGED, TERMINATED, REHIRED*.
  - `EffectiveDate` (DATE, NOT NULL).
  - `DecisionNumber` (NVARCHAR(100), NULL).
  - `OldSnapshotJson` (NVARCHAR(MAX), NULL).
  - `NewSnapshotJson` (NVARCHAR(MAX), NULL).
  - `Reason` (NVARCHAR(500), NULL).
  - `ActorUserId` (UNIQUEIDENTIFIER, FK -> `Identity_Users(Id)`, NULL).
  - `CreatedAtUtc` (DATETIME2, NOT NULL, Default `SYSUTCDATETIME()`).

### 2.7. `Hrm_KpiCommitments` — Cam kết chỉ tiêu công tác
- **Mục đích:** Lưu trữ bản cam kết KPI theo kỳ đánh giá (tháng/quý/năm). Tách riêng khỏi engine tính thưởng để tuân thủ `DEC-HRM-09`.
- **Cấu trúc:**
  - `Id` (UNIQUEIDENTIFIER, PK).
  - `EmploymentId` (UNIQUEIDENTIFIER, FK -> `Hrm_Employments(Id)`, NOT NULL).
  - `Period` (NVARCHAR(50), NOT NULL) — ví dụ *2026-Q1, 2026-Q2*.
  - `TargetMetric` (NVARCHAR(100), NOT NULL) — ví dụ *Số hợp đồng tuyển sinh mới, Tỷ lệ visa đạt chuẩn*.
  - `TargetValue` (DECIMAL(18, 2), NOT NULL).
  - `ActualValue` (DECIMAL(18, 2), NULL).
  - `Weight` (DECIMAL(5, 2), NOT NULL, Default 1.0).
  - `Status` (NVARCHAR(30), NOT NULL, Default `'Committed'`).
  - `Notes` (NVARCHAR(500), NULL).

---

## 3. KẾ HOẠCH MIGRATION VÀ CHIẾN LƯỢC TƯƠNG THÍCH NGƯỢC (BACKWARD COMPATIBILITY)

### 3.1. Nguyên tắc cốt lõi
1. **Không phá vỡ `Hrm_Employees`:** Bảng `Hrm_Employees` giữ nguyên các cột hiện có (`EmployeeCode`, `PartyId`, `UserId`, `LegalEntityId`, `Department`, `JobTitle`, `IsSalesman`, `MaxActiveLeads`, `IsAutoLeadAssigned`).
2. **Idempotent Data Backfill:** Viết SQL Script tự động tạo bản ghi `Hrm_Employments`, `Hrm_WorkAssignments`, `Hrm_EmploymentEvents` tương ứng cho 4 nhân sự hiện có trong hệ thống, đảm bảo dữ liệu quá khứ không bị đứt gãy.
3. **Các Stored Procedures:** Cập nhật Stored Procedure `sp_Hrm_Employee_GetById` để đọc thông tin 360° mở rộng, bổ sung Stored Procedures chuyên biệt cho As-Of-Date, Contracts, Assignments, Compensation.
4. **Quyền truy cập Direct GBAC:** Đăng ký bổ sung 8 quyền bảo mật:
   - `hrm.employee.pii.view`, `hrm.employee.pii.edit`
   - `hrm.employment.view`, `hrm.employment.manage`
   - `hrm.contract.view`, `hrm.contract.manage`
   - `hrm.compensation.view`, `hrm.compensation.manage`
   - Gán toàn bộ cho nhóm `SYS_ADMIN` để đảm bảo quyền quản trị.

### 3.2. File Migration Dự kiến
- Tên migration: `database/migrations/20261108_0029_HrmCoreEmployeeLifecycleAndAgreements.sql`.
- Đảm bảo thực thi an toàn qua Migration Runner `run-migrations.ps1` có kiểm soát distributed session lock.
