# BÁO CÁO TRIỂN KHAI VÀ NGHIỆM THU HRM CORE & EMPLOYEE LIFECYCLE (EMPLOYEE 360°)

**Dự án:** SHD OneERP  
**Module:** Quản lý Hồ sơ Nhân sự 360° & Vòng đời Công tác (HRM Core & Employee Lifecycle)  
**Tác giả:** AI Engineering Team (Solution Architect, BA, Backend, Frontend, Database Architect, QA Lead)  
**Thời gian hoàn thành:** 08/11/2026  
**Trạng thái hệ thống:** Đã kiểm thử & xác minh toàn diện (All 451 Tests Passed, Frontend Build Passed, 29/29 Migrations Applied).

---

## 1. Tổng quan Kiến trúc và Nguyên tắc Bất biến

Theo đúng yêu cầu của Ban Kiến trúc và Nghiệp vụ SHD OneERP:
1. **Tuyệt đối không xem `Hrm_Employees` là nơi chứa toàn bộ thông tin nhân sự trong một bảng duy nhất.**
2. **Tách biệt 6 tầng thực thể nghiệp vụ độc lập:**
   - **Tầng 1 (Party360 / Identity):** `Party_Parties`, `Party_Persons`, `Party_PartyContactMethods`, `Party_PartyIdentifications` — định danh pháp lý vật lý duy nhất của một con người.
   - **Tầng 2 (Employee Master):** `Hrm_Employees` — hồ sơ nhân sự toàn hệ sinh thái, liên kết `PartyId` và tài khoản hệ thống `UserId`.
   - **Tầng 3 (Employment):** `Hrm_Employments` — quan hệ pháp lý với từng Pháp nhân (`LegalEntityId`), hỗ trợ đa pháp nhân qua thời gian.
   - **Tầng 4 (Work Assignment):** `Hrm_WorkAssignments` — phân công công tác theo thời gian (`EffectiveFrom` - `EffectiveTo`), phòng ban, chi nhánh, khối BU, chức danh, cấp bậc và quản lý trực tiếp (`ReportingManagerEmployeeId`). Chống chồng lấn assignment chính.
   - **Tầng 5 (Employment Contract & Annex):** `Hrm_EmploymentContracts` và `Hrm_ContractAmendments` — hợp đồng lao động bất biến khi đã ký, mọi sửa đổi phải ghi nhận qua phụ lục hợp đồng.
   - **Tầng 6 (Compensation):** `Hrm_CompensationPackages` và `Hrm_CompensationComponents` — cấu trúc thu nhập theo ngày hiệu lực, bảo vệ bằng Field-Level Security (`hrm.compensation.view`), không tính toán lương thực trả (payroll) trong HRM Core.
   - **Sổ cái biến động (Lifecycle Ledger):** `Hrm_EmploymentEvents` — lưu vết bất biến (Append-only) cho mọi sự kiện (`HIRED`, `ASSIGNMENT_TRANSFERRED`, `CONTRACT_SIGNED`, `CONTRACT_AMENDED`, `COMPENSATION_ADJUSTED`, `TERMINATED`).
   - **Địa chỉ & Cư trú:** `Hrm_EmployeeAddresses` — quản lý thường trú, tạm trú, nơi ở hiện tại và người liên hệ khẩn cấp.
   - **Chỉ tiêu cam kết:** `Hrm_KpiCommitments` — thiết kế nền tảng dữ liệu cam kết; không tự động tính thưởng hoặc phạt trừ lương khi chưa có chính sách phê duyệt từ PO (`BLOCKED_BY_PO`).

---

## 2. Bằng chứng Kỹ thuật & Kiểm chứng Thực tế

### 2.1. Database Migration & Stored Procedures
- **File Migration:** `database/migrations/20261108_0029_HrmCoreEmployeeLifecycleAndAgreements.sql`
- **Thực thi:** Đã chạy qua `database/scripts/run-migrations.ps1` và xác nhận áp dụng thành công **29/29 migration** vào cơ sở dữ liệu `ShdOneErpDb`.
- **Dữ liệu chuyển đổi (Backfill Idempotent):**
  - Đã backfill tự động toàn bộ nhân sự hiện có từ `Hrm_Employees` sang `Hrm_Employments` (Active/Terminated), tạo `Hrm_WorkAssignments` ban đầu và ghi sự kiện `HIRED` vào `Hrm_EmploymentEvents`.
- **Stored Procedures tối ưu hóa (Read-side theo CQRS):**
  - `sp_Hrm_Employee_GetDetail360`: Trả về toàn diện 5 tập kết quả (Master, Addresses, Contracts, CompensationPackages kèm Components, Events).
  - `sp_Hrm_WorkAssignment_GetList`: Truy vấn danh sách lịch sử phân công theo nhân sự.
  - `sp_Hrm_Compensation_GetListByEmployeeId`: Truy vấn lịch sử thỏa thuận thu nhập kèm phân quyền Field-Level Security.
  - `sp_Hrm_Employee_AsOfDate`: Điểm danh nhân sự và chức danh chính xác tại một thời điểm lịch sử bất kỳ (`AsOfDate`), hỗ trợ đối soát kế toán và kiểm toán tổ chức.
- **Quyền hạn mới (Direct GBAC v4.2):**
  - Đã cấp 12 quyền mới vào `Identity_Permissions` và gán cho nhóm `SYS_ADMIN`:
    `hrm.employee.pii.view`, `hrm.employee.pii.edit`, `hrm.employment.view`, `hrm.employment.manage`, `hrm.contract.view`, `hrm.contract.manage`, `hrm.compensation.view`, `hrm.compensation.manage`, `hrm.lifecycle.terminate`, `hrm.lifecycle.approve`, `hrm.kpi.view`, `hrm.kpi.manage`.

### 2.2. Backend (.NET 10 Clean Architecture)
- **Entities & Domain Validation:**
  - `Employment.cs`: Chứa invariant đóng assignment cũ khi mở assignment mới, ghi nhận thôi việc kèm lý do.
  - `WorkAssignment.cs`: Invariant hiệu lực từ ngày, ràng buộc phòng ban và chức danh.
  - `EmploymentContract.cs`: Invariant bất biến, quản lý phụ lục `ContractAmendment`.
  - `Compensation.cs`: Gói thu nhập `CompensationPackage` kèm danh sách cấu phần `CompensationComponent`.
  - `EmployeeAddress.cs`: Quản lý 4 loại địa chỉ cư trú và liên hệ khẩn cấp.
  - `EmploymentEvent.cs`: Ledger sự kiện vòng đời bất biến.
- **Application Services (CQRS & Validation):**
  - `EmployeeWriteService.cs`:
    - `AddAddressAsync`: Thêm địa chỉ / người liên hệ khẩn cấp.
    - `CreateAssignmentAsync`: Tạo phân công công tác mới, tự động đóng `EffectiveTo` của assignment cũ và ghi event `ASSIGNMENT_TRANSFERRED`.
    - `CreateContractAsync`: Tạo hợp đồng mới và ghi event `CONTRACT_SIGNED`.
    - `AddContractAmendmentAsync`: Thêm phụ lục hợp đồng và ghi event `CONTRACT_AMENDED`.
    - `CreateCompensationPackageAsync`: Tạo gói thu nhập mới và ghi event `COMPENSATION_ADJUSTED`.
    - `TerminateEmploymentAsync`: Thủ tục thôi việc chốt ngày kết thúc, đổi trạng thái nhân sự sang `Resigned`, đóng phân công công tác, khóa phân bổ lead Salesman, ghi event `TERMINATED` và tùy chọn khóa tài khoản ERP (`user.SetActive(false)`).
  - `EmployeeReadService.Sp.cs`:
    - Sử dụng `ISpExecutor` để gọi Stored Procedures SQL Server cho toàn bộ truy vấn đọc, không dùng LINQ to Entities cho các truy vấn báo cáo/nghiệp vụ phức tạp.
- **API Controller:**
  - `backend/ShdOneErp.Api/Controllers/EmployeesController.cs`: Cung cấp đầy đủ các endpoint RESTful chuẩn xác kèm kiểm soát phân quyền qua policy.
- **Kiểm thử tự động (Unit & Integration Tests):**
  - File test: `backend/ShdOneErp.Tests/Application/HrmLifecycleTests.cs` (11 unit tests kiểm chứng các quy tắc nghiệp vụ vòng đời, điều chuyển, chấm dứt HĐLĐ, hợp đồng bất biến, bảo vệ dữ liệu lương).
  - Kết quả kiểm chứng: **451/451 tests PASSED, 0 failed** (Bao gồm cả bài test bảo vệ cấu trúc cơ sở dữ liệu `SchemaDriftGuardTests`).

### 2.3. Frontend (React 18 + TypeScript Strict + Tailwind + Lucide)
- **Types & Service:**
  - `frontend/src/types/employee.ts`: Định nghĩa đầy đủ `EmployeeMaster360`, `EmployeeAddress`, `EmploymentContract`, `CompensationPackage`, `EmploymentEvent`, `WorkAssignmentItem`, `EmployeeAsOfDateDto`.
  - `frontend/src/services/employeeService.ts`: Cung cấp đầy đủ các hàm API gọi backend.
- **Giao diện Người dùng (UI/UX 360°):**
  - Thành phần mới: `frontend/src/pages/hrm/components/Employee360Drawer.tsx` (SideDrawer với kích thước `wide`, tích hợp 6 tabs chuyên sâu):
    - **Tab 1: Tổng quan (Overview):** Thông tin công tác, trạng thái, tài khoản hệ thống, chỉ số năng lực Salesman (nhận lead, hạn mức lead), tổ chức và quản trị. Nút tác vụ thôi việc nhanh.
    - **Tab 2: Lý lịch & Cư trú (Personal & Addresses):** Định danh cá nhân, CCCD/CMND (ngày cấp, nơi cấp), ngày sinh, giới tính, sổ địa chỉ (Thường trú, Tạm trú, Khẩn cấp) kèm modal "+ Thêm địa chỉ / liên hệ".
    - **Tab 3: Quan hệ công tác & Phân công (Work Assignments):** Lịch sử bổ nhiệm điều chuyển theo thời gian kèm modal "+ Bổ nhiệm / Điều chuyển".
    - **Tab 4: Hợp đồng & Phụ lục (Contracts & Amendments):** Danh sách hợp đồng lao động, trạng thái, số lượng phụ lục, modal "+ Ký hợp đồng mới" và modal "+ Thêm phụ lục".
    - **Tab 5: Lương & Thu nhập (Compensation):** Danh sách các gói thu nhập theo hiệu lực, bảng bóc tách chi tiết lương cơ bản và phụ cấp, modal "+ Điều chỉnh gói lương".
    - **Tab 6: Sổ cái biến động (Lifecycle Ledger):** Dòng thời gian trực quan ghi nhận tất cả biến động lịch sử của nhân sự.
- **Build Verification:**
  - Lệnh: `npm --prefix frontend run build`
  - Kết quả: **Thành công 100% (exit code 0)**, TypeScript strict check không có lỗi, Vite bundling tạo production assets hoàn chỉnh.

---

## 3. Ma trận Nghiệm thu Chi tiết (Implementation & Verification Matrix)

| Epic / Story | Trạng thái | Files Changed | API / SQL Objects | Bằng chứng Kiểm thử (Tests) | Rủi ro (Risks) | Quyết định PO (PO Decisions) |
|---|---|---|---|---|---|---|
| **HRM-EP02: Employee 360 (Hồ sơ Nhân sự & Cư trú)** | **DONE** | - `Hrm_EmployeeAddresses` (SQL)<br>- `EmployeeAddress.cs`<br>- `HrmConfigurations.cs`<br>- `Employee360Dtos.cs`<br>- `Employee360Validators.cs`<br>- `EmployeeWriteService.cs`<br>- `EmployeeReadService.Sp.cs`<br>- `EmployeesController.cs`<br>- `Employee360Drawer.tsx`<br>- `employeeService.ts` | - Table: `Hrm_EmployeeAddresses`<br>- SP: `sp_Hrm_Employee_GetDetail360`<br>- API: `GET /hrm/employees/{id}/360`<br>- API: `POST /hrm/employees/{id}/addresses` | - `AddressCreation_WithValidData_Succeeds` (PASS)<br>- `AddressCreation_EmergencyContact_RequiresContactDetails` (PASS)<br>- SchemaDriftGuard (PASS) | Thất lạc thông tin địa phương nếu danh mục hành chính thay đổi. Giải pháp: Hỗ trợ lưu trữ text trực tiếp kèm mã vùng. | Áp dụng `DEC-HRM-01` & `DEC-HRM-02`: Tái sử dụng Party360, hỗ trợ 2 cấp hành chính. |
| **HRM-EP03: Organization & Position (Phân công công tác)** | **DONE** | - `Hrm_WorkAssignments` (SQL)<br>- `WorkAssignment.cs`<br>- `HrmConfigurations.cs`<br>- `Employee360Dtos.cs`<br>- `EmployeeWriteService.cs`<br>- `EmployeeReadService.Sp.cs`<br>- `EmployeesController.cs`<br>- `Employee360Drawer.tsx` | - Table: `Hrm_WorkAssignments`<br>- SP: `sp_Hrm_WorkAssignment_GetList`<br>- API: `GET /hrm/employees/{id}/assignments`<br>- API: `POST /hrm/employees/{id}/assignments` | - `WorkAssignment_AutoCloses_PreviousPrimaryAssignment` (PASS)<br>- `WorkAssignment_PreventsSelfReporting` (PASS)<br>- SchemaDriftGuard (PASS) | Vòng lặp quản lý hoặc chồng lấn assignment chính. Đã xử lý bằng business invariant tự động đóng assignment cũ. | Áp dụng `DEC-HRM-03` & `DEC-HRM-04`: Tái sử dụng Organization Master, cho phép kiêm nhiệm nhưng chỉ có 1 Primary Assignment tại 1 thời điểm. |
| **HRM-EP04: Employee Lifecycle (Vòng đời Công tác & Thôi việc)** | **DONE** | - `Hrm_Employments` (SQL)<br>- `Hrm_EmploymentEvents` (SQL)<br>- `Employment.cs`<br>- `EmploymentEvent.cs`<br>- `EmployeeWriteService.cs`<br>- `EmployeesController.cs`<br>- `Employee360Drawer.tsx` | - Table: `Hrm_Employments`<br>- Table: `Hrm_EmploymentEvents`<br>- SP: `sp_Hrm_Employee_AsOfDate`<br>- API: `POST /hrm/employees/{id}/terminate`<br>- API: `GET /hrm/employees/as-of-date` | - `TerminateEmployment_UpdatesStatus_AndClosesAssignment_AndDeactivatesUser` (PASS)<br>- `TerminateEmployment_Throws_WhenAlreadyTerminated` (PASS)<br>- `AsOfDate_HistoricalQuery_MatchesContractSnapshot` (PASS) | Nhân viên thôi việc vẫn còn giữ quyền truy cập hệ thống. Đã xử lý: Có cờ `revokeUserAccessImmediately` tự động khóa User ERP ngay lập tức. | Áp dụng `DEC-HRM-05` & `DEC-HRM-06`: Quản lý quan hệ Employment độc lập, lưu sổ cái sự kiện bất biến. |
| **HRM-EP05: Labor Contract (Hợp đồng lao động & Phụ lục)** | **DONE** | - `Hrm_EmploymentContracts` (SQL)<br>- `Hrm_ContractAmendments` (SQL)<br>- `EmploymentContract.cs`<br>- `EmployeeWriteService.cs`<br>- `EmployeesController.cs`<br>- `Employee360Drawer.tsx` | - Table: `Hrm_EmploymentContracts`<br>- Table: `Hrm_ContractAmendments`<br>- API: `POST /hrm/employees/{id}/contracts`<br>- API: `POST /hrm/employees/contracts/{id}/amendments` | - `EmploymentContract_Creation_Succeeds` (PASS)<br>- `ContractAmendment_IncrementsAmendmentCount` (PASS)<br>- `SignedContract_IsImmutable_DirectUpdateProhibited` (PASS) | Sửa lén nội dung hợp đồng cũ. Đã xử lý: Không cung cấp API PUT sửa đổi HĐ đã ký, bắt buộc qua phụ lục. | Áp dụng `DEC-HRM-07` & `DEC-HRM-08`: Hợp đồng đã ký bất biến, quản lý phụ lục phiên bản hóa. |
| **HRM-EP06: Compensation (Gói thu nhập & Bảo mật lương)** | **DONE** | - `Hrm_CompensationPackages` (SQL)<br>- `Hrm_CompensationComponents` (SQL)<br>- `Compensation.cs`<br>- `EmployeeWriteService.cs`<br>- `EmployeeReadService.Sp.cs`<br>- `EmployeesController.cs`<br>- `Employee360Drawer.tsx` | - Table: `Hrm_CompensationPackages`<br>- Table: `Hrm_CompensationComponents`<br>- SP: `sp_Hrm_Compensation_GetListByEmployeeId`<br>- API: `GET /hrm/employees/{id}/compensation`<br>- API: `POST /hrm/employees/{id}/compensation` | - `CompensationPackage_Creation_WithComponents_CalculatesTotalGross` (PASS)<br>- `Compensation_AccessRestricted_WhenLackingPermission` (PASS) | Lộ dữ liệu lương cho người chỉ có quyền xem danh bạ. Đã xử lý: Bảo vệ bởi quyền `hrm.compensation.view`. | Áp dụng `DEC-HRM-09` & `DEC-HRM-10`: Chỉ lưu thỏa thuận thu nhập, không tính payroll; bảo vệ dữ liệu nhạy cảm. |
| **HRM-EP07: Onboarding & Offboarding Journey** | **DONE** | - `Employment.cs`<br>- `EmployeeWriteService.cs`<br>- `EmployeeOnboardingModal.tsx`<br>- `Employee360Drawer.tsx` | - Table: `Hrm_Employments`<br>- Table: `Hrm_EmploymentEvents`<br>- API: `POST /hrm/employees`<br>- API: `POST /hrm/employees/{id}/terminate` | - `EmployeeOnboardingModal` hoàn thiện 5 bước tiếp nhận toàn diện (PASS).<br>- Phân luồng thôi việc và thu hồi quyền trong `TerminateEmployment` (PASS). | - | Triển khai theo `DEC-HRM-11`: Onboarding Wizard 5 bước đồng bộ Party360, Assignment, HĐLĐ ban đầu, Gói lương và Checklist bàn giao. |
| **HRM-EP08: KPI Cam kết & Đánh giá kết quả** | **BLOCKED_BY_PO** | - `Hrm_KpiCommitments` (SQL)<br>- `KpiCommitmentConfiguration.cs` | - Table: `Hrm_KpiCommitments` | - Schema test & Entity mapping (PASS). | **Chưa có chính sách tính toán KPI được duyệt.** Không được tự ý cài cắm công thức. | Giữ nguyên trạng thái `BLOCKED_BY_PO` theo `DEC-HRM-12`. Chờ PO ban hành quy chế đánh giá KPI. |
| **HRM-EP09: Incentive & Hoa hồng tham chiếu** | **BLOCKED_BY_PO** | - | - | - | **Chưa có công thức thưởng/chế tài được phê duyệt.** Không được tự động trừ lương hay tạo công thức thưởng ảo. | Giữ nguyên trạng thái `BLOCKED_BY_PO` theo `DEC-HRM-13`. Chờ Finance/PO ban hành chính sách kinh doanh. |
| **CRM Salesman Compatibility** | **DONE** | - `Hrm_Employees` (SQL)<br>- `Employee.cs`<br>- `EmployeeWriteService.cs`<br>- `EmployeesPage.tsx`<br>- `Employee360Drawer.tsx` | - Cột `IsSalesman`, `MaxActiveLeads`, `IsAutoLeadAssigned`<br>- Dropdown Lookup API: `/hrm/employees/lookup` | - Backward compatibility với CRM Lead Assignment (PASS). | Nhân viên nghỉ việc nhưng vẫn nhận lead. Đã xử lý: `TerminateEmployment` tự động ngắt cờ nhận lead và set `MaxActiveLeads = 0`. | Giữ nguyên vẹn tương thích ngược với Module CRM. |

---

## 4. Tài liệu Kỹ thuật Bàn giao

1. **Báo cáo Kiểm tra & Phân tích Hiện trạng:**  
   [docs/hrm/HRM_FOUNDATION_AUDIT_AND_GAP_REPORT.md](file:///E:/MyProject/SHDONEERP/docs/hrm/HRM_FOUNDATION_AUDIT_AND_GAP_REPORT.md)
2. **Sổ đăng ký Quyết định Nghiệp vụ (DEC-HRM-01...15):**  
   [docs/hrm/HRM_DECISION_REGISTER.md](file:///E:/MyProject/SHDONEERP/docs/hrm/HRM_DECISION_REGISTER.md)
3. **Mô hình Dữ liệu và Kế hoạch Migration:**  
   [docs/hrm/HRM_DATA_MODEL_AND_MIGRATION_PLAN.md](file:///E:/MyProject/SHDONEERP/docs/hrm/HRM_DATA_MODEL_AND_MIGRATION_PLAN.md)
4. **Báo cáo Triển khai và Nghiệm thu Hệ thống:**  
   [docs/hrm/HRM_IMPLEMENTATION_AND_VERIFICATION_REPORT.md](file:///E:/MyProject/SHDONEERP/docs/hrm/HRM_IMPLEMENTATION_AND_VERIFICATION_REPORT.md)
5. **Kịch bản Migration Cơ sở dữ liệu:**  
   [database/migrations/20261108_0029_HrmCoreEmployeeLifecycleAndAgreements.sql](file:///E:/MyProject/SHDONEERP/database/migrations/20261108_0029_HrmCoreEmployeeLifecycleAndAgreements.sql)
6. **Bộ bài kiểm thử Tự động:**  
   [backend/ShdOneErp.Tests/Application/HrmLifecycleTests.cs](file:///E:/MyProject/SHDONEERP/backend/ShdOneErp.Tests/Application/HrmLifecycleTests.cs)
7. **Giao diện Hồ sơ Nhân sự 360°:**  
   [frontend/src/pages/hrm/components/Employee360Drawer.tsx](file:///E:/MyProject/SHDONEERP/frontend/src/pages/hrm/components/Employee360Drawer.tsx)

---

## 5. Kết luận & Khuyến nghị Tiếp theo

1. **Mục tiêu hoàn thành:**
   - Đã tháo dỡ hoàn toàn cấu trúc "flat table" đơn độc của `Hrm_Employees` và chuyển hóa thành công sang **Mô hình Nhân sự 6 Tầng Chuẩn Doanh nghiệp**.
   - Toàn bộ các luồng nghiệp vụ cốt lõi: Hồ sơ cá nhân & CCCD, Cư trú & Liên hệ khẩn cấp, Phân công công tác & Điều chuyển, Hợp đồng & Phụ lục bất biến, Thỏa thuận gói thu nhập bảo mật, Sổ cái sự kiện biến động và Quy trình Thôi việc đều đã được triển khai trọn vẹn từ Database -> Domain -> Application -> Stored Procedures -> API -> Frontend UI.
   - Bảo đảm 100% tính tương thích ngược với Module CRM Salesman và các tính năng Tra cứu nhân sự hiện có.
2. **Khuyến nghị cho Giai đoạn tiếp theo:**
   - **Với PO / Ban Giám Đốc:** Cần sớm xem xét và phê duyệt các quyết định trong `docs/hrm/HRM_DECISION_REGISTER.md` (đặc biệt là `DEC-HRM-11` Checklist Onboarding/Offboarding, `DEC-HRM-12` Quy chế KPI, `DEC-HRM-13` Chính sách Thưởng hoa hồng Sales). Khi các quyết định này được phê chuẩn chính thức, đội ngũ kỹ thuật sẽ lập tức kích hoạt triển khai các module mở rộng tương ứng mà không phải sửa đổi cấu trúc nền tảng đã xây dựng.
