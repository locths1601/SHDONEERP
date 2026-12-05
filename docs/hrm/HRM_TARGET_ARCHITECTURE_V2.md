# SHD ONEERP — KIẾN TRÚC MỤC TIÊU MODULE HRM (TO-BE V2)

**Mã tài liệu:** HRM-ARC-002
**Ngày lập:** 15/11/2026
**Trạng thái:** `DRAFT` — phác thảo để thảo luận, chưa được PO phê duyệt, chưa triển khai.
**Kế thừa:** HRM-DEC-001 (DEC-HRM-01…15), HRM-DM-001, ORG-CR-001.

---

## 0. Vì sao cần quy hoạch lại (tóm tắt as-is)

| # | Vấn đề hiện tại | Hệ quả |
|---|---|---|
| A1 | `Hrm_Employees` vẫn giữ LegalEntity/BU/Branch/Department/JobTitle/Position/Grade/Manager/Status, trùng với `Employment` + `WorkAssignment`. `PUT /employees/{id}` ghi đè trực tiếp. | Hai nguồn sự thật, lịch sử bị lệch; WorkTasks đọc manager từ bản snapshot. |
| A2 | `Department` là text bắt buộc. | Trái ORG-CR-001 (OrgUnit là nguồn sự thật). |
| A3 | Status / EventCode là chuỗi tự do, không thống nhất (`Resigned` vs `Terminated`, `EMPLOYMENT_TERMINATED` vs `TERMINATED`); `Old/NewSnapshotJson` luôn null. | Sổ cái không truy vết được trước/sau. |
| A4 | Chọn employment bằng `Status == "Active"` + `FirstOrDefault`. | Nhân sự thử việc bị chặn; đa employment không xác định. |
| A5 | Không có tái tuyển dụng, chuyển pháp nhân, đạt thử việc, nghỉ dài hạn; thôi việc không chấm dứt HĐ / gói lương. | Vòng đời chưa khép kín. |
| A6 | Không dùng Workflow Engine / domain event; gói lương tự `Approved`. | Không có phê duyệt, side-effect chạy đồng bộ. |
| A7 | Quyền chỉ kiểm tra `HasAnyScopePermissionAsync`, không theo phạm vi pháp nhân/chi nhánh của nhân sự đích. | Rò rỉ dữ liệu giữa pháp nhân. |
| A8 | Party tìm theo `EMP-{code}`, không dedupe theo CCCD. | Một người nhiều Party. |

---

## 1. Nguyên tắc kiến trúc mục tiêu

1. **Một nguồn sự thật cho mỗi loại dữ liệu.**
   - Định danh con người → `Party` (Person, CCCD, liên hệ).
   - Quan hệ lao động → `Employment`.
   - Vị trí / phòng ban / quản lý theo thời gian → `WorkAssignment`.
   - `Employee` chỉ là "hồ sơ nhân sự toàn tập đoàn" (mã NV, liên kết Party/User), **không** chứa dữ liệu tổ chức.
   - "Hiện trạng" (đang ở đâu, chức gì) là **read model** suy ra từ assignment chính tại ngày `@AsOfDate`.
2. **Mọi biến động có hiệu lực đi qua một Quyết định nhân sự (`HrAction`).** Không API nào sửa trực tiếp Employment / Assignment / Contract / Compensation đang hiệu lực. `HrAction` → (duyệt) → `Apply` → cập nhật aggregate + ghi `EmploymentEvent` có snapshot trước/sau + phát domain event.
3. **Tham chiếu master data bằng khóa**: `OrgUnitId`, `PositionId`, `JobGradeId`, `BranchId`. Text (tên phòng, chức danh) chỉ là snapshot hiển thị trong ledger.
4. **Trạng thái là state machine có kiểu (enum)**, chuyển trạng thái chỉ qua method của aggregate.
5. **Phê duyệt dùng Workflow Engine sẵn có** (`IWorkflowExecutionService`); **side-effect liên module dùng domain event → Outbox** (đã có `AuditSaveChangesInterceptor` tự chuyển `BaseEntity` domain events thành `OutboxMessage`).
6. **Phân quyền = Permission + Data Scope + Field-level.** Scope lấy theo `LegalEntityId / BranchId / OrgUnit subtree` của employment đích.
7. **HRM không tính tiền** (giữ DEC-HRM-08/09/10): không payroll, không công thức thưởng/phạt trong HRM Core.

---

## 2. Bản đồ bounded context

```mermaid
graph LR
  subgraph Platform
    PARTY[Party360<br/>Person, CCCD, Contact]
    ORG[Organization<br/>LegalEntity, OrgUnit tree, Branch, BU]
    MD[MasterData<br/>Job Position, Grade, Component types]
    IDN[Identity<br/>User, Group, Permission]
    WF[Workflow Engine]
    OBX[Outbox / Events]
    DOC[Document Storage]
  end

  subgraph HRM
    CORE[HRM.Core<br/>Employee, Employment, WorkAssignment]
    ACT[HRM.Actions<br/>HrAction + Lifecycle Ledger]
    CON[HRM.Contracts<br/>Contract, Amendment]
    COMP[HRM.Compensation<br/>Package, Component]
    DOS[HRM.Dossier<br/>Address, Document checklist]
    OB[HRM.Onboarding/Offboarding<br/>Checklist]
  end

  subgraph Consumers
    CRM[CRM / Sales capacity]
    STD[StudentDirectory]
    WT[WorkTasks]
    FUT[Tương lai: Time&Leave, Payroll, Performance/KPI, Recruitment]
  end

  PARTY --> CORE
  ORG --> CORE
  MD --> CORE
  ACT --> CORE & CON & COMP
  ACT --> WF
  CORE & ACT & CON & COMP --> OBX
  OBX --> IDN & CRM & STD & WT & FUT
  DOS --> DOC
  OB --> WT
```

**Ranh giới quan trọng**

| Không thuộc HRM | Chủ sở hữu | HRM làm gì |
|---|---|---|
| Họ tên, ngày sinh, CCCD, SĐT, email | Party360 | Gọi qua Party, dedupe theo CCCD/Party trước khi tạo mới |
| Cây Khối/Phòng/Bộ phận/Team | Organization (`Org_Units`) | Chỉ tham chiếu `OrgUnitId` |
| Tài khoản đăng nhập | Identity | Phát `EmployeeHired` / `EmploymentTerminated`; Identity tự tạo/khóa user |
| Hạn mức lead, tự động chia lead | CRM (đề xuất, xem DEC-HRM-20) | Phát event; CRM tự ngắt khi nhân sự nghỉ |
| Hoa hồng, thưởng KPI | Finance/Commercial | Không xử lý |

---

## 3. Mô hình aggregate

```mermaid
erDiagram
  Party_Parties ||--o| Hrm_Employees : "PartyId (unique)"
  Hrm_Employees ||--o{ Hrm_Employments : ""
  Hrm_Employments ||--o{ Hrm_WorkAssignments : "owned"
  Hrm_Employments ||--o{ Hrm_EmploymentContracts : ""
  Hrm_EmploymentContracts ||--o{ Hrm_ContractAmendments : "owned"
  Hrm_Employments ||--o{ Hrm_CompensationPackages : ""
  Hrm_CompensationPackages ||--o{ Hrm_CompensationComponents : "owned"
  Hrm_Employees ||--o{ Hrm_HrActions : ""
  Hrm_HrActions ||--o{ Hrm_EmploymentEvents : "applied as"
  Hrm_Employees ||--o{ Hrm_EmployeeAddresses : ""
  Hrm_Employees ||--o{ Hrm_EmployeeDocuments : ""
  Org_Units ||--o{ Hrm_WorkAssignments : "OrgUnitId"
```

### 3.1. `Employee` (aggregate root — hồ sơ nhân sự)
- Giữ: `EmployeeCode` (unique toàn tập đoàn, giữ nguyên khi tái tuyển), `PartyId` (unique), `UserId?`, `Notes`, soft delete.
- `PersonnelStatus` **suy ra**: `PreHire` (có employment `Pending`) / `Active` (≥1 employment đang hiệu lực) / `Inactive` (mọi employment đã kết thúc).
- **Bỏ dần** các cột tổ chức (xem Lộ trình P4). Giai đoạn chuyển tiếp: các cột này thành *read-only snapshot*, chỉ được cập nhật bởi handler sau khi apply `HrAction`.

### 3.2. `Employment` (aggregate root — quan hệ lao động với 1 pháp nhân)
- `EmployeeId`, `LegalEntityId`, `EmploymentNo`, `EmploymentType` (enum), `HireDate`, `ProbationEndDate?`, `TerminationDate?`, `TerminationReasonCode?` (master data), `RehireEligible`, `IsPrimary`.
- **State machine**

```mermaid
stateDiagram-v2
  [*] --> Pending : HIRE (ngày hiệu lực tương lai)
  Pending --> Probation : đến ngày nhận việc (có thử việc)
  Pending --> Active : đến ngày nhận việc (không thử việc)
  Probation --> Active : CONFIRM_PROBATION
  Probation --> Terminated : không đạt thử việc
  Active --> OnLeave : LEAVE_START
  OnLeave --> Active : LEAVE_END
  Active --> Terminated : TERMINATE
  OnLeave --> Terminated : TERMINATE
  Pending --> Cancelled : hủy tiếp nhận
  Terminated --> [*]
```

- "Đang hiệu lực" = `Status ∈ {Probation, Active, OnLeave}` (sửa A4). Dịch vụ phải nhận `EmploymentId` tường minh khi nhân sự có > 1 employment.
- **Sở hữu `WorkAssignment`** (child entity). Invariant:
  - Assignment nằm trong `[HireDate, TerminationDate]`.
  - Tại mọi ngày chỉ có **≤ 1 assignment chính**; assignment chính không chồng lấn (kiểm tra cả backdate).
  - Kiêm nhiệm = assignment `IsPrimary = false`.
  - `ReportingManagerEmployeeId` ≠ chính mình và không tạo vòng lặp (kiểm tra đệ quy tuyến báo cáo).
- `Terminate()` đồng thời: đóng mọi assignment, phát `EmploymentTerminated`. Hợp đồng và gói lương do handler cùng `HrAction` đóng (sửa A5).

### 3.3. `WorkAssignment`
- `OrgUnitId` **bắt buộc** (sửa A2), `PositionId` bắt buộc, `JobGradeId?`, `BranchId?` (nơi làm việc vật lý), `ReportingManagerEmployeeId?`, `IsPrimary`, `EffectiveFrom/To`, `HrActionId`.
- `BusinessUnitId` suy ra từ OrgUnit (nếu OrgUnit map BU), không nhập tay.
- `DepartmentName`, `PositionTitle`, `JobGrade` text → chuyển thành snapshot trong ledger, cột cũ giữ nullable để tương thích rồi bỏ.

### 3.4. `HrAction` (MỚI — trái tim của vòng đời)
| Trường | Ý nghĩa |
|---|---|
| `ActionType` (enum) | `HIRE`, `CONFIRM_PROBATION`, `TRANSFER`, `PROMOTE`, `DEMOTE`, `CHANGE_MANAGER`, `CONCURRENT_ASSIGN`, `END_CONCURRENT`, `CHANGE_COMPENSATION`, `LEAVE_START`, `LEAVE_END`, `TERMINATE`, `REHIRE`, `LEGAL_ENTITY_TRANSFER`, `CORRECTION` |
| `EmployeeId`, `EmploymentId?` | Đối tượng |
| `EffectiveDate`, `DecisionNumber?`, `DecisionDocumentId?` | Căn cứ pháp lý |
| `PayloadJson` | Đề xuất thay đổi (typed per ActionType) |
| `Status` | `Draft → Submitted → Approved → Applied` / `Rejected` / `Cancelled` |
| `WorkflowInstanceId?` | Liên kết Workflow Engine |
| `AppliedAtUtc`, `AppliedByUserId` | |

- **Applier pattern:** mỗi `ActionType` có 1 `IHrActionApplier` (strategy) — nhận payload, gọi method aggregate, sinh `EmploymentEvent` có `OldSnapshotJson/NewSnapshotJson` đầy đủ (sửa A3).
- `LEGAL_ENTITY_TRANSFER` = Terminate employment A + Hire employment B trong **một** action, một transaction (DEC-HRM-02).
- `REHIRE` = employment mới, cùng `EmployeeId`/`EmployeeCode`.
- `CORRECTION` = sửa sai dữ liệu quá khứ, bắt buộc lý do + quyền riêng, ledger ghi rõ là đính chính (không xóa event cũ).
- Ngày hiệu lực tương lai: action `Applied` ghi dữ liệu có `EffectiveFrom` tương lai; một job hằng ngày (`HrEffectiveDateJob`) chuyển trạng thái Employment (`Pending→Active`, `→Terminated`) và phát event đúng ngày.

### 3.5. `EmploymentEvent` (ledger)
- Append-only, **chỉ sinh từ `HrAction` apply hoặc job hệ thống**. `EventCode` enum chuẩn hóa một bộ duy nhất (bảng §5).
- Thêm `HrActionId`, `SequenceNo` theo employee.

### 3.6. `EmploymentContract` + `ContractAmendment`
```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> PendingApproval
  PendingApproval --> Draft : trả lại
  PendingApproval --> Signed
  Signed --> Effective : đến EffectiveFrom
  Effective --> Expired : quá EffectiveTo
  Effective --> Superseded : HĐ mới thay thế
  Signed --> Terminated
  Effective --> Terminated
  Draft --> Cancelled
```
- Chỉ `Draft` mới sửa được. `Signed` trở đi bất biến (DEC-HRM-07).
- Invariant: một employment không có 2 HĐ chính chồng lấn thời gian; số phụ lục tăng tuần tự và duy nhất trong HĐ; phụ lục có thể tham chiếu `CompensationPackageId` / `HrActionId` khi thay đổi lương/chức danh.
- Job cảnh báo HĐ sắp hết hạn → event `ContractExpiring` (T-30/T-15, cấu hình).

### 3.7. `CompensationPackage`
- `Draft → PendingApproval → Approved → Superseded` / `Rejected` / `Cancelled`. **Không tự Approved** (sửa A6); người duyệt ≠ người lập (nếu PO chốt SoD).
- Invariant: các gói `Approved` của một employment không chồng lấn; khi gói mới Approved thì gói cũ `Superseded` tại `EffectiveFrom - 1`.
- `ComponentType` lấy từ master data `COMP_COMPONENT_TYPE` thay vì chuỗi cứng.

### 3.8. Dossier & Onboarding/Offboarding
- `EmployeeAddress`: thêm Update/End (EffectiveTo) thay vì chỉ Add.
- `EmployeeDocumentRequirement` (theo Position / EmploymentType — DEC-HRM-06) + `EmployeeDocument` (liên kết `Doc_Documents`, `VerificationStatus`, `ExpiryDate`).
- Checklist onboarding/offboarding: sinh WorkTasks từ template khi nhận `EmployeeHired` / `EmploymentTerminationScheduled` (bàn giao lead, học viên, tài sản, tài khoản).

---

## 4. Read model (CQRS, tiếp tục dùng stored procedure)

| Đối tượng | Mục đích |
|---|---|
| `vw_Hrm_EmploymentCurrent` / `fn_Hrm_EmployeeAsOf(@AsOfDate)` | Hiện trạng: employment chính + assignment chính + OrgUnit path + manager, tại một ngày. **Thay thế snapshot trên `Hrm_Employees`.** |
| `sp_Hrm_Employee_GetPagedList(@AsOfDate, scope…)` | Danh sách theo phạm vi dữ liệu của người xem |
| `sp_Hrm_Employee_GetDetail360` | Giữ 5 result set + HrAction đang chờ duyệt |
| `sp_Hrm_ReportingLine_Get(@EmployeeId, @AsOfDate)` | Tuyến báo cáo (WorkTasks, phê duyệt workflow dùng) |
| `sp_Hrm_Headcount_ByOrgUnit(@AsOfDate)` | Định biên theo cây tổ chức |
| `sp_Hrm_HrAction_GetInbox` | Các quyết định chờ duyệt |

WorkTasks, StudentDirectory lookup chuyển sang đọc manager/branch từ read model này thay vì cột trên `Hrm_Employees`.

---

## 5. Domain / integration events

| Event | Phát khi | Consumer |
|---|---|---|
| `EmployeeHired` | Apply HIRE / REHIRE | Identity (tạo hoặc kích hoạt user), Onboarding checklist, CRM |
| `EmploymentActivated` | Pending→Probation/Active | Identity, CRM |
| `ProbationConfirmed` | CONFIRM_PROBATION | Contract (gợi ý lập HĐ chính thức) |
| `WorkAssignmentChanged` | TRANSFER / PROMOTE / DEMOTE / CONCURRENT_* | Identity (cập nhật scope nhóm quyền), CRM, StudentDirectory |
| `ReportingLineChanged` | CHANGE_MANAGER hoặc assignment đổi manager | WorkTasks, Workflow approver resolver |
| `EmploymentTerminationScheduled` | Apply TERMINATE với ngày tương lai | Offboarding checklist (bàn giao lead/học viên) |
| `EmploymentTerminated` | Đến ngày nghỉ | Identity (khóa user — DEC-HRM-11), CRM (ngắt chia lead), StudentDirectory (cảnh báo hồ sơ chưa bàn giao) |
| `LegalEntityTransferred` | LEGAL_ENTITY_TRANSFER | Identity, CRM |
| `ContractSigned` / `ContractExpiring` / `ContractExpired` | Contract | HR inbox, thông báo |
| `CompensationApproved` | Package Approved | (Payroll tương lai) |

Raise bằng `AddDomainEvent` trên aggregate → interceptor ghi Outbox → consumer idempotent (`IIdempotencyStore`). Bỏ việc khóa user / tắt cờ salesman chạy inline trong `TerminateEmploymentAsync`.

---

## 6. Phân quyền mục tiêu

| Vai trò | Phạm vi | Thấy | Không thấy |
|---|---|---|---|
| Nhân viên (self-service) | Bản thân | Hồ sơ, HĐ, gói lương của mình | — |
| Quản lý trực tiếp | Cấp dưới theo tuyến báo cáo (đệ quy, as-of today) | Assignment, hạn HĐ, ledger, tạo đề xuất HrAction | Lương, CCCD đầy đủ, TK ngân hàng (DEC-HRM-05) |
| HR pháp nhân | `LegalEntityId` (± `BranchId`/OrgUnit subtree) | Toàn bộ, lập/duyệt HrAction theo ma trận | Pháp nhân khác |
| C&B | Theo pháp nhân | Gói lương | — |
| HR tập đoàn / SYS_ADMIN | Global | Toàn bộ | — |

- Kiểm tra: `HasPermissionAsync(user, code, scope của employment đích)` thay cho `HasAnyScopePermissionAsync` (sửa A7). Danh sách lọc scope ngay trong SP.
- Quyền mới: `hrm.action.create`, `hrm.action.approve`, `hrm.action.correct`, `hrm.self.view`, `hrm.team.view`; `hrm.lifecycle.approve` hiện có được gộp vào `hrm.action.approve`.
- Log truy cập PII (DEC-HRM-12) khi mở Detail360 với quyền `pii.view`.

---

## 7. API mục tiêu

| Nhóm | Endpoint | Ghi chú |
|---|---|---|
| Hồ sơ | `GET/POST /hrm/employees`, `PUT /hrm/employees/{id}/profile` | PUT chỉ sửa thông tin cá nhân (qua Party) và ghi chú — **không** sửa tổ chức/trạng thái |
| Employment | `GET /hrm/employees/{id}/employments`, `GET /hrm/employments/{id}/assignments?asOf=` | Chỉ đọc; thay đổi qua HrAction |
| Quyết định | `POST /hrm/hr-actions` (Draft), `PUT /{id}`, `POST /{id}/submit`, `/approve`, `/reject`, `/cancel`, `GET /hrm/hr-actions?status=` | Approve gọi Workflow Engine; apply tự động khi workflow kết thúc Approved |
| Hợp đồng | `POST /hrm/contracts`, `PUT /{id}` (Draft), `POST /{id}/submit|sign|terminate`, `POST /{id}/amendments` | |
| Lương | `POST /hrm/compensation-packages`, `POST /{id}/submit|approve|reject` | |
| Dossier | `POST/PUT/DELETE /hrm/employees/{id}/addresses/{addrId}`, `/documents` | |
| Tra cứu | `GET /hrm/employees/lookup?asOf=&orgUnitId=&capability=` | Thay `isSalesman` bằng capability |

**Cấu trúc code đề xuất** (thay `EmployeeWriteService` 700 dòng):
```
Application/Modules/Hrm/
  Employees/      EmployeeProfileService, PartyMatchingService (dedupe CCCD)
  Employments/    EmploymentQueryService
  HrActions/      HrActionService, Appliers/{Hire,Transfer,Promote,Terminate,Rehire,LegalEntityTransfer,...}Applier.cs
  Contracts/      ContractService
  Compensation/   CompensationService
  Dossier/        AddressService, EmployeeDocumentService
  EventHandlers/  (consumer HRM nhận từ module khác, nếu có)
  Jobs/           HrEffectiveDateJob, ContractExpiryJob
```
Dùng `IShdOneErpDbContext.SaveChangesAsync` thay cho cast `(_context as DbContext)!`.

---

## 8. Lộ trình chuyển đổi

| Phase | Nội dung | Phụ thuộc PO | Tương thích ngược |
|---|---|---|---|
| **P0 — Sửa lỗi nền** | Enum hóa Status/EventCode + map dữ liệu cũ; "employment đang hiệu lực" gồm Probation/OnLeave; Terminate đóng HĐ + gói lương; ghi snapshot vào ledger; dedupe Party theo CCCD; kiểm tra scope theo employment đích; dùng `SaveChangesAsync` interface | Không | Giữ nguyên API |
| **P1 — HrAction + Workflow + Event** | Bảng `Hrm_HrActions`, appliers HIRE/TRANSFER/PROMOTE/CHANGE_MANAGER/CHANGE_COMPENSATION/TERMINATE; domain events + consumer Identity/CRM; endpoint cũ (`POST assignments`, `terminate`, `compensation`) chuyển thành wrapper tạo HrAction auto-approve (cờ cấu hình) | Ma trận duyệt (DEC-HRM-16) | Endpoint cũ còn chạy |
| **P2 — Organization chuẩn** | Backfill `OrgUnitId` từ `DepartmentName` (bảng mapping do HR xác nhận); `OrgUnitId`, `PositionId` bắt buộc trên assignment mới; read model `vw_Hrm_EmploymentCurrent`; WorkTasks/StudentDirectory đọc từ read model | Mapping phòng ban | Cột text còn, ngừng ghi |
| **P3 — Contract/Compensation state machine, Dossier** | Trạng thái Draft/Approval; chống chồng lấn; job hết hạn HĐ; document checklist; onboarding/offboarding sinh WorkTasks; REHIRE, LEGAL_ENTITY_TRANSFER, LEAVE_*, CONFIRM_PROBATION | DEC-HRM-06, 11, 17 | |
| **P4 — Dọn dẹp** | Bỏ cột tổ chức trên `Hrm_Employees`; chuyển cờ Salesman sang CRM/capability; xóa endpoint cũ; cập nhật SchemaDriftGuard | DEC-HRM-20 | Breaking — thông báo trước |
| **Sau HRM Core** | Time & Leave, Payroll, Performance/KPI (khi DEC-HRM-09 mở), Recruitment (ATS) — tiêu thụ event HRM, không sửa schema lõi | DEC-HRM-15 | |

---

## 9. Quyết định cần PO / HR / Pháp chế chốt (bổ sung DEC-HRM-16…)

| ID | Câu hỏi | Đề xuất mặc định |
|---|---|---|
| DEC-HRM-16 | Ma trận phê duyệt từng loại HrAction (ai lập, ai duyệt, mấy cấp)? | Quản lý đề xuất → HR pháp nhân duyệt; lương & thôi việc thêm GĐ pháp nhân |
| DEC-HRM-17 | Cho phép quyết định hồi tố (backdate) không, tối đa bao nhiêu ngày? | Cho phép ≤ 30 ngày, quá hạn dùng `CORRECTION` với quyền riêng |
| DEC-HRM-18 | Position là danh mục chức danh (job catalog) hay "ghế" định biên theo OrgUnit? | Giai đoạn này: job catalog (MasterData); định biên để sau |
| DEC-HRM-19 | Không có quản lý trực tiếp thì lấy ai? | Fallback trưởng OrgUnit (cần `Org_Units.HeadEmployeeId`) |
| DEC-HRM-20 | Cờ Salesman / hạn mức lead thuộc HRM hay CRM? | CRM sở hữu `SalesAgentProfile` theo `EmployeeId`; HRM cung cấp capability lookup |
| DEC-HRM-21 | Có cho đồng thời 2 employment *đang hiệu lực* ở 2 pháp nhân? (mở rộng DEC-HRM-03) | Dữ liệu cho phép, nghiệp vụ mặc định chặn, bật theo cấu hình |
| DEC-HRM-22 | Tách người lập / người duyệt gói lương (SoD) bắt buộc? | Bắt buộc |
| DEC-HRM-23 | Nhân viên có self-service xem lương/HĐ của mình? | Có, chỉ xem |
