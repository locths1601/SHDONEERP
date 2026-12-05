# STUDENT-DIR-01 — Shared Technical Contract (Master-owned)

> Owner: Master AI Agent. All Sub-Agents build strictly against this document.
> Nếu cần thay đổi ở đây → dừng, báo Master. KHÔNG tự ý đổi contract.

---

## 0. Baseline Audit (STEP 1) — kết luận REUSABLE / NEEDS_EXTENSION / MISSING / BLOCKED

| Thành phần | Trạng thái | Bằng chứng / Ghi chú |
|---|---|---|
| Party 360 (Party, Person, PartyRole, PartyContactMethod, PartyIdentification, PartyRelationship) | **REUSABLE** | `backend/ShdOneErp.Domain/Entities/Party/PartyEntities.cs`. `Party` đã có `RowVersion` (BaseEntity). Person đã có FirstName/LastName/DateOfBirth/Gender/Nationality. |
| PartyWriteService / PartyReadService (SP read-side) | **REUSABLE** | `backend/ShdOneErp.Application/Modules/Party360/Services/PartyWriteService.cs`. SP: `sp_Party_Student_GetPagedList`, `sp_Party_Student_GetDetailById`. Có sẵn cơ chế fail-closed scope + PII masking. |
| AdmissionVisa / StudentApplication | **REUSABLE** | `backend/ShdOneErp.Application/Modules/AdmissionVisa/*`. StudentApplication ≠ Student. **TUYỆT ĐỐI không sửa** file thuộc AdmissionVisa. |
| SYS-REF-01/02 MasterData (Catalog/Item) + Lookup API | **REUSABLE** | `System_MasterDataCatalogs` / `System_MasterDataItems`. Lookup: `GET /api/v1/system/reference-data/lookup/{catalogCode}`. DB hiện chỉ có 1 catalog rác (`A1`) → cần seed catalog mới. |
| SYS-REF-03 Geography (Units, UnitTypes, UnitVersions) | **REUSABLE** | `System_GeographyUnits` + `System_GeographyUnitVersions` (có EffectiveFrom/To, ChangeType). DB hiện chỉ có 1 CTRY + 3 PROV dữ liệu test, **chưa có WARD**. |
| Document Foundation | **NEEDS_EXTENSION** | `Doc_Documents` + `IDocumentStorageService` + `LocalFileSystemDocumentStorageService`. Thiếu: (a) bảng link Document↔StudentProfile; (b) service hardcode `DocumentType="ChecklistAttachment"` và permission `admission.dossier.view` → cần mở rộng có tham số, KHÔNG sửa phá cũ. |
| Common DataGrid (`BaseDataGrid`) | **REUSABLE (sau khi sửa nền)** | `frontend/src/components/common/datagrid/` — đã có Excel mode, inline edit, paste TSV, undo/redo, column visibility, group, conditional format. **KHÔNG được copy/sửa riêng cho Student.** |
| `frontend/src/components/ui/*` (shadcn layer) | **MISSING → BLOCKER** | Thư mục KHÔNG tồn tại, nhưng ~15 file common import `@/components/ui/{button,card,input,dialog,sheet,popover,tooltip,checkbox,badge,avatar,progress,switch,alert-dialog,dropdown-menu,CrudButton}`. `@radix-ui/*` + `framer-motion` chưa cài. `tsc --noEmit` = **281 lỗi**. |
| Các file common khác (`@/services/api`, `@/hooks/useAttachments`, `@/types/attachment`, `@/types`, `@/components/layout/PageContainer`) | **MISSING** | Ghi đè bởi lỗi TS2307. |
| Frontend route `/students` + Sidebar "Học viên & Hồ sơ 360" | **NEEDS_EXTENSION** | `frontend/src/App.tsx`, `frontend/src/components/layout/Sidebar.tsx`. Đã có route `/students` và `/students/:id`. |
| SQL Server DEV | **REUSABLE** | `MSSQLSERVER` đang chạy, DB `ShdOneErpDb`, 19 migration đã apply (`Success=1`). sqlcmd tại `C:\Program Files\Microsoft SQL Server\Client SDK\ODBC\170\Tools\Binn\SQLCMD.EXE`. |

**Kết luận chiến lược:** Backend + DB làm mới theo hợp đồng bên dưới. Frontend phải **khôi phục nền shadcn layer trước**, rồi mới build Student Directory. Không được tạo DataGrid/Spreadsheet mới.

---

## 1. Phân vùng file & quyền sở hữu (KHÔNG sửa chéo)

| Workstream | File được phép sửa/tạo |
|---|---|
| **DB** | `database/migrations/20261104_0020_StudentDirectoryProfileSchemaAndSp.sql` (file MỚI duy nhất). `database/scripts/*` chỉ khi thật sự cần. |
| **BE** | `backend/ShdOneErp.Domain/Entities/StudentDirectory/**`, `backend/ShdOneErp.Application/Modules/StudentDirectory/**`, `backend/ShdOneErp.Infrastructure/Persistence/Configurations/StudentDirectoryConfigurations.cs`, `backend/ShdOneErp.Infrastructure/Persistence/StoredProcedures/ReadServices/StudentDirectoryReadService.Sp.cs`, `backend/ShdOneErp.Api/Controllers/StudentsController.cs`, `backend/ShdOneErp.Tests/**` (file mới), **`backend/ShdOneErp.Infrastructure/Persistence/ShdOneErpDbContext.cs`**, **`backend/ShdOneErp.Application/Common/Interfaces/IShdOneErpDbContext.cs`**, **`backend/ShdOneErp.Infrastructure/DependencyInjection.cs`**. |
| **FE-FOUNDATION** | `frontend/src/components/ui/**`, `frontend/package.json`, `frontend/tsconfig.json`, `frontend/src/components/common/**`, `frontend/src/components/layout/MainLayout.tsx`, `frontend/src/lib/**`, `frontend/src/types/**`, `frontend/src/stores/**`, `frontend/src/services/**`, `frontend/src/hooks/**`, `frontend/src/features/**` *(chỉ sửa lỗi compile)*`, `frontend/src/pages/**` *(chỉ sửa lỗi compile)*`. **KHÔNG** được sửa `frontend/src/App.tsx` hay `frontend/src/components/layout/Sidebar.tsx`. |
| **FE-FEATURE** | `frontend/src/features/studentDirectory/**` (MỚI), `frontend/src/features/studentWorkspace/**` (sửa), `frontend/src/pages/studentDirectory/**` (MỚI), `frontend/src/pages/studentWorkspace/**` (sửa), **`frontend/src/App.tsx`**, **`frontend/src/components/layout/Sidebar.tsx`**. **KHÔNG** được sửa `frontend/src/components/ui/**` hay `frontend/src/components/common/**`. |
| **QA** | Chỉ đọc + `docs/implementation/student-dossier/reports/STUDENT-DIR-01/**`. Không sửa code production (báo lỗi về Master). |

---

## 2. Database — DDL chuẩn (DB workstream)

### 2.1 Bảng mới (prefix `Std_`)

```sql
-- Std_StudentProfiles : 1:1 với Party, chỉ tồn tại cho Party có vai trò Student
CREATE TABLE [dbo].[Std_StudentProfiles] (
    [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_StudentProfiles_Id DEFAULT NEWSEQUENTIALID(),
    [PartyId] UNIQUEIDENTIFIER NOT NULL,
    [EducationLevelItemId] UNIQUEIDENTIFIER NULL,
    [DegreeItemId] UNIQUEIDENTIFIER NULL,
    [SchoolItemId] UNIQUEIDENTIFIER NULL,
    [AdditionalCertificates] NVARCHAR(2000) NULL,
    [EthnicityItemId] UNIQUEIDENTIFIER NULL,
    [MaritalStatusItemId] UNIQUEIDENTIFIER NULL,
    [LastContactDate] DATE NULL,
    [EmergencyContact1Name] NVARCHAR(200) NULL,
    [EmergencyContact1Phone] NVARCHAR(50) NULL,
    [EmergencyContact2Name] NVARCHAR(200) NULL,
    [EmergencyContact2Phone] NVARCHAR(50) NULL,
    [Notes] NVARCHAR(MAX) NULL,
    [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
    [BusinessUnitId] UNIQUEIDENTIFIER NULL,
    [BranchId] UNIQUEIDENTIFIER NULL,
    [IsDeleted] BIT NOT NULL CONSTRAINT DF_Std_StudentProfiles_IsDeleted DEFAULT 0,
    [RowVersion] ROWVERSION NOT NULL,
    [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_StudentProfiles_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
    [UpdatedAtUtc] DATETIME2(7) NULL,
    [CreatedByUserId] UNIQUEIDENTIFIER NULL,
    [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
    CONSTRAINT [PK_Std_StudentProfiles] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [UQ_Std_StudentProfiles_PartyId] UNIQUE NONCLUSTERED ([PartyId]),
    CONSTRAINT [FK_Std_StudentProfiles_Party] FOREIGN KEY ([PartyId])
        REFERENCES [dbo].[Party_Parties]([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_Std_StudentProfiles_EducationLevel] FOREIGN KEY ([EducationLevelItemId])
        REFERENCES [dbo].[System_MasterDataItems]([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_Std_StudentProfiles_Degree] FOREIGN KEY ([DegreeItemId])
        REFERENCES [dbo].[System_MasterDataItems]([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_Std_StudentProfiles_School] FOREIGN KEY ([SchoolItemId])
        REFERENCES [dbo].[System_MasterDataItems]([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_Std_StudentProfiles_Ethnicity] FOREIGN KEY ([EthnicityItemId])
        REFERENCES [dbo].[System_MasterDataItems]([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_Std_StudentProfiles_MaritalStatus] FOREIGN KEY ([MaritalStatusItemId])
        REFERENCES [dbo].[System_MasterDataItems]([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_Std_StudentProfiles_LegalEntity] FOREIGN KEY ([LegalEntityId])
        REFERENCES [dbo].[Org_LegalEntities]([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_Std_StudentProfiles_BusinessUnit] FOREIGN KEY ([BusinessUnitId])
        REFERENCES [dbo].[Org_BusinessUnits]([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_Std_StudentProfiles_Branch] FOREIGN KEY ([BranchId])
        REFERENCES [dbo].[Org_Branches]([Id]) ON DELETE NO ACTION
);

-- Std_StudentAddresses : thường trú / tạm trú, snapshot version địa lý
CREATE TABLE [dbo].[Std_StudentAddresses] (
    [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_StudentAddresses_Id DEFAULT NEWSEQUENTIALID(),
    [PartyId] UNIQUEIDENTIFIER NOT NULL,
    [AddressType] NVARCHAR(20) NOT NULL,   -- 'Permanent' | 'Temporary'
    [ProvinceUnitId] UNIQUEIDENTIFIER NULL,
    [ProvinceUnitVersionId] UNIQUEIDENTIFIER NULL,
    [WardUnitId] UNIQUEIDENTIFIER NULL,
    [WardUnitVersionId] UNIQUEIDENTIFIER NULL,
    [Detail] NVARCHAR(500) NULL,
    [IsDeleted] BIT NOT NULL CONSTRAINT DF_Std_StudentAddresses_IsDeleted DEFAULT 0,
    [RowVersion] ROWVERSION NOT NULL,
    [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_StudentAddresses_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
    [UpdatedAtUtc] DATETIME2(7) NULL,
    CONSTRAINT [PK_Std_StudentAddresses] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [UQ_Std_StudentAddresses_Party_Type] UNIQUE NONCLUSTERED ([PartyId], [AddressType]),
    CONSTRAINT [CK_Std_StudentAddresses_AddressType] CHECK ([AddressType] IN ('Permanent','Temporary')),
    CONSTRAINT [FK_Std_StudentAddresses_Party] FOREIGN KEY ([PartyId])
        REFERENCES [dbo].[Party_Parties]([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_Std_StudentAddresses_ProvinceUnit] FOREIGN KEY ([ProvinceUnitId])
        REFERENCES [dbo].[System_GeographyUnits]([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_Std_StudentAddresses_ProvinceVersion] FOREIGN KEY ([ProvinceUnitVersionId])
        REFERENCES [dbo].[System_GeographyUnitVersions]([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_Std_StudentAddresses_WardUnit] FOREIGN KEY ([WardUnitId])
        REFERENCES [dbo].[System_GeographyUnits]([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_Std_StudentAddresses_WardVersion] FOREIGN KEY ([WardUnitVersionId])
        REFERENCES [dbo].[System_GeographyUnitVersions]([Id]) ON DELETE NO ACTION
);

-- Std_StudentDocuments : link sang Doc_Documents của Document Foundation
CREATE TABLE [dbo].[Std_StudentDocuments] (
    [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_StudentDocuments_Id DEFAULT NEWSEQUENTIALID(),
    [PartyId] UNIQUEIDENTIFIER NOT NULL,
    [DocumentId] UNIQUEIDENTIFIER NOT NULL,
    [DocumentCategory] NVARCHAR(50) NOT NULL CONSTRAINT DF_Std_StudentDocuments_Category DEFAULT 'StudentProfile',
    [LinkedByUserId] UNIQUEIDENTIFIER NOT NULL,
    [LinkedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_StudentDocuments_LinkedAtUtc DEFAULT SYSUTCDATETIME(),
    [IsActive] BIT NOT NULL CONSTRAINT DF_Std_StudentDocuments_IsActive DEFAULT 1,
    CONSTRAINT [PK_Std_StudentDocuments] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [UQ_Std_StudentDocuments_Party_Document] UNIQUE NONCLUSTERED ([PartyId], [DocumentId]),
    CONSTRAINT [FK_Std_StudentDocuments_Party] FOREIGN KEY ([PartyId])
        REFERENCES [dbo].[Party_Parties]([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_Std_StudentDocuments_Document] FOREIGN KEY ([DocumentId])
        REFERENCES [dbo].[Doc_Documents]([Id]) ON DELETE NO ACTION
);
```

> **AC17 — bảo toàn ngữ nghĩa địa chỉ:** lưu `ProvinceUnitVersionId` / `WardUnitVersionId` (FK `System_GeographyUnitVersions`) = snapshot tên địa lý tại thời điểm ghi nhận. Đọc hiển thị tên từ **version**, không phải tên "latest". KHÔNG cập nhật hàng loạt khi Geography có version mới.

**Indexes bắt buộc:**
- `IX_Std_StudentProfiles_LegalEntityId` trên `[LegalEntityId]`.
- `IX_Std_StudentAddresses_ProvinceUnitId`, `IX_Std_StudentAddresses_WardUnitId`.
- `IX_Std_StudentDocuments_DocumentId`.
- `IX_Std_StudentProfiles_LastContactDate` (filter lọc ngày liên hệ gần nhất).

### 2.2 MasterData Catalog mới (seed trong migration 0020)

| CatalogCode | Name | OwnerModule | IsSystem | ScopePolicy | Item seed |
|---|---|---|---|---|---|
| `STUDENT_EDUCATION_LEVEL` | Trình độ học vấn | `STUDENT` | 0 | `GLOBAL` | Có (5 mục chuẩn) |
| `STUDENT_DEGREE` | Bằng cấp | `STUDENT` | 0 | `GLOBAL` | Có (5 mục chuẩn) |
| `STUDENT_ETHNICITY` | Dân tộc | `STUDENT` | 0 | `GLOBAL` | Có (54 dân tộc theo danh mục quốc gia) |
| `STUDENT_MARITAL_STATUS` | Tình trạng hôn nhân | `STUDENT` | 0 | `GLOBAL` | Có (4 mục chuẩn) |
| `STUDENT_SCHOOL` | Trường học | `STUDENT` | 0 | `GLOBAL` | **KHÔNG seed** (PO chưa có nguồn danh sách chính thức) — catalog rỗng, quản trị qua màn hình Reference Data |

- `IsSystem = 0` ⇒ `ADMIN_MANAGED` (không được admin xoá cứng item đã tham chiếu).
- Seed bằng `MERGE ... WHEN NOT MATCHED THEN INSERT` → idempotent.
- Item seed chỉ insert với `CatalogId` lấy theo `Code` (subquery), không hardcode GUID.
- Item seed cho `STUDENT_SCHOOL`: **rỗng**. QA tạo 1 item qua API Reference Data khi E2E (chứng minh luồng hoạt động mà không bịa dữ liệu chính thức).

### 2.3 Permission mới

| Code | Name | Module |
|---|---|---|
| `student.directory.view` | Xem danh sách & chi tiết học viên | `STUDENT` |
| `student.directory.manage` | Quản lý hồ sơ học viên (thêm/sửa/liên kết/upload tài liệu) | `STUDENT` |

- Insert vào `Identity_Permissions` (MERGE).
- Grant cho nhóm `ADMINISTRATORS` **theo Code** (`ug.[Code] = 'ADMINISTRATORS'`), không hardcode Id.
- Đăng ký Feature registry: `System_Features` code `student.directory`, RoutePath `/students`, ApiEndpoint `/api/v1/students`, và mapping action→permission trong `System_FeatureActionPermissions` (`view`→`student.directory.view`, `create`/`edit`/`upload`→`student.directory.manage`).

### 2.4 Stored Procedures (Read-side — bắt buộc cho MỌI API GET)

Tên theo Rule 15: `sp_{ModuleName}_{ResourceName}_{Action}`.

| SP | Mục đích |
|---|---|
| `sp_Student_Directory_GetPagedList` | Danh sách học viên phân trang + search + filter + sort whitelist + TotalCount OUTPUT + scope filter |
| `sp_Student_Directory_GetByPartyId` | Chi tiết hồc viên (profile + 2 địa chỉ + tên danh mục + tên địa lý theo version) |
| `sp_Student_Directory_Lookup` | Tra cứu nhanh Party để liên kết / chọn trong ô DataGrid |
| `sp_Student_Directory_GetDocuments` | Danh sách tài liệu đính kèm của học viên |
| `sp_Student_Directory_GetBatchLookup` | Tra cứu nhiều partyId một lần (dùng cho DataGrid quick entry) |

**Quy tắc bắt buộc cho cả 5 SP:**
1. `@CurrentUserId UNIQUEIDENTIFIER` — NULL ⇒ trả về rỗng (fail-closed). KHÔNG dùng `NOLOCK`.
2. Phân quyền theo scope: user chỉ thấy học viên mà `Std_StudentProfiles.LegalEntityId` nằm trong tập pháp nhân được cấp (qua `Identity_UserGroupMembers.ScopeLegalEntityId` + `Identity_UserGroupPermissions` + `Identity_Permissions.Code = 'student.directory.view'`), hoặc nhóm `ADMINISTRATORS` (scope Global).
3. `@TotalCount INT OUTPUT` — luôn trả về tổng số bản ghi sau filter.
4. Sorting: whitelist tuyệt đối bằng `CASE WHEN @SortBy = '...' THEN Col END`, không ghép chuỗi SQL động.
5. Paging: `@PageNumber` (>=1), `@PageSize` (1..100), offset tính bằng biến.
6. `@SearchTerm` — tìm theo mã học viên, họ tên, SĐT, email.
7. Trả về đủ cột cho list (xem §3.2) và tên địa lý lấy từ `System_GeographyUnitVersions` theo `ProvinceUnitVersionId`/`WardUnitVersionId`.
8. Không trả PII (SĐT/email) cho user không có `party.pii.view` → mask theo pattern hiện có của `sp_Party_Student_GetPagedList`.

---

## 3. Backend — API contract (BE workstream)

### 3.1 Namespace & vị trí

```
backend/ShdOneErp.Domain/Entities/StudentDirectory/StudentProfileEntities.cs
backend/ShdOneErp.Application/Modules/StudentDirectory/DTOs/StudentDirectoryDtos.cs
backend/ShdOneErp.Application/Modules/StudentDirectory/Interfaces/IStudentDirectoryServices.cs
backend/ShdOneErp.Application/Modules/StudentDirectory/Services/StudentDirectoryWriteService.cs
backend/ShdOneErp.Application/Modules/StudentDirectory/Validators/StudentDirectoryValidators.cs
backend/ShdOneErp.Infrastructure/Persistence/Configurations/StudentDirectoryConfigurations.cs
backend/ShdOneErp.Infrastructure/Persistence/StoredProcedures/ReadServices/StudentDirectoryReadService.Sp.cs
backend/ShdOneErp.Api/Controllers/StudentsController.cs
```

Namespace: `ShdOneErp.Domain.Entities.StudentDirectory`, `ShdOneErp.Application.Modules.StudentDirectory.*`.

### 3.2 Endpoint — `/api/v1/students`

| Method | Route | Policy | SP / Service |
|---|---|---|---|
| GET | `/api/v1/students` | `Permission:student.directory.view` | `sp_Student_Directory_GetPagedList` |
| GET | `/api/v1/students/lookup` | `Permission:student.directory.view` | `sp_Student_Directory_Lookup` |
| GET | `/api/v1/students/{partyId:guid}` | `Permission:student.directory.view` | `sp_Student_Directory_GetByPartyId` |
| POST | `/api/v1/students` | `Permission:student.directory.manage` | Write service (tạo Party + Person + Role Student + Profile) |
| PUT | `/api/v1/students/{partyId:guid}` | `Permission:student.directory.manage` | Write service (RowVersion → 409) |
| POST | `/api/v1/students/link-existing` | `Permission:student.directory.manage` | Write service (liên kết Party có sẵn) |
| POST | `/api/v1/students/batch` | `Permission:student.directory.manage` | Write service (batch create + batch update) |
| GET | `/api/v1/students/{partyId:guid}/documents` | `Permission:student.directory.view` | `sp_Student_Directory_GetDocuments` |
| POST | `/api/v1/students/{partyId:guid}/documents` | `Permission:student.directory.manage` | Document Foundation + write link |
| DELETE | `/api/v1/students/documents/{documentId:guid}` | `Permission:student.directory.manage` | Gỡ link + soft delete Document |
| GET | `/api/v1/students/documents/{documentId:guid}/download` | `Permission:student.directory.view` | `IDocumentStorageService.GetDocumentStreamAsync` |

**Endpoint `/api/v1/students/batch` dùng cho CẢ create và update** (PO yêu cầu dùng chung business rule với API đơn bản ghi):
`POST /api/v1/students/batch` với body:
```jsonc
{
  "rows": [
    {
      "rowIndex": 0,
      "partyId": null,            // null => CREATE, có giá trị => UPDATE
      "code": "STU-0001",        // optional, có thể sinh
      "rowVersion": null,         // bắt buộc khi UPDATE
      // ... toàn bộ field profile giống hệt payload create/update đơn lẻ
    }
  ]
}
```
Response:
```jsonc
{
  "total": 3, "succeeded": 2, "failed": 1,
  "results": [
    { "rowIndex": 0, "success": true, "partyId": "...", "code": "STU-0001", "errorCode": null, "message": null, "fieldErrors": [] },
    { "rowIndex": 1, "success": false, "partyId": null, "code": "STU-0002", "errorCode": "DUPLICATE_PARTY", "message": "...", "fieldErrors": [ { "field": "firstName", "message": "..." } ] }
  ]
}
```

**Quy tắc batch (BR12/BR13):**
- Mỗi dòng là 1 transaction độc lập → partial success an toàn, không rollback chéo.
- `POST /batch` **CHỈ tạo mới**; `PUT /api/v1/students/batch` **CHỈ cập nhật** (giữ 2 endpoint tách bạch theo HTTP semantics, PO cho phép điều chỉnh tên endpoint).
  - Endpoint update: `PUT /api/v1/students/batch` — thêm vào bảng endpoint ở trên.
- Validate lại toàn bộ ở server (không tin validate client).
- Kiểm tra duplicate Party (BR02), Direct GBAC (BR09), Reference Data (BR04), Geography (BR05), RowVersion (BR10).
- Giới hạn: tối đa **500 dòng/request** → trả 400 `BATCH_TOO_LARGE` nếu vượt.
- Idempotency: request phải có `IdempotencyKey` (string) bắt buộc cho batch → trả 409 `DUPLICATE_BATCH_REQUEST` nếu trùng key đã xử lý.

### 3.3 DTO shape (JSON camelCase — khớp chính xác với FE)

**`StudentDirectoryListItemDto`**
```jsonc
{
  "partyId": "guid",
  "code": "STU-0001",
  "fullName": "Nguyễn Văn A",
  "dateOfBirth": "2000-01-01",
  "gender": "Male",
  "primaryPhone": "0912345678",
  "primaryEmail": "a@b.vn",
  "educationLevelName": "Đại học",
  "degreeName": "Cử nhân",
  "permanentProvinceName": "Hà Nội",
  "branchName": "Cơ sở Hà Nội",
  "lastContactDate": "2026-11-01",
  "status": "Active",
  "legalEntityId": "guid",
  "legalEntityName": "SHD Việt Nam",
  "rowVersion": "base64"
}
```

**`StudentDirectoryDetailDto`** = ListItem + :
```jsonc
{
  "partyId": "...",
  "code": "...",
  "status": "Active",
  "rowVersion": "base64",
  "firstName": "...", "lastName": "...", "fullName": "...",
  "dateOfBirth": "2000-01-01", "gender": "Male", "nationality": "Việt Nam",
  "primaryPhone": "...", "primaryEmail": "...",
  "educationLevelItemId": "guid|null", "educationLevelName": "...",
  "degreeItemId": "guid|null", "degreeName": "...",
  "schoolItemId": "guid|null", "schoolName": "...",
  "additionalCertificates": "...",
  "ethnicityItemId": "guid|null", "ethnicityName": "...",
  "maritalStatusItemId": "guid|null", "maritalStatusName": "...",
  "lastContactDate": "2026-11-01",
  "emergencyContact1Name": "...", "emergencyContact1Phone": "...",
  "emergencyContact2Name": "...", "emergencyContact2Phone": "...",
  "notes": "...",
  "permanentAddress": { "provinceUnitId": "guid|null", "provinceName": "...", "wardUnitId": "guid|null", "wardName": "...", "detail": "..." },
  "temporaryAddress": { "provinceUnitId": "guid|null", "provinceName": "...", "wardUnitId": "guid|null", "wardName": "...", "detail": "..." },
  "legalEntityId": "...", "legalEntityName": "...", "businessUnitId": "...|null", "businessUnitName": "...|null",
  "branchId": "...|null", "branchName": "...|null",
  "createdAtUtc": "...", "updatedAtUtc": "..."
}
```

**`StudentDirectoryDocumentDto`**
```jsonc
{ "documentId": "guid", "title": "...", "originalFileName": "scan.pdf", "contentType": "application/pdf",
  "fileSizeBytes": 123456, "sha256Checksum": "...", "documentCategory": "StudentProfile",
  "linkedByUserId": "guid", "linkedAtUtc": "..." }
```

**Error envelope**: dùng `ApiControllerBase` (`ApiOk`/`ApiCreated`/`ApiError`/`FromResult`). Mã lỗi chuẩn: `NOT_FOUND`, `DUPLICATE_CODE`, `DUPLICATE_PARTY`, `DUPLICATE_STUDENT_ROLE`, `CONCURRENCY_CONFLICT` (409), `FORBIDDEN`/`UNAUTHORIZED_SCOPE` (403), `INVALID_REFERENCE_DATA`, `INVALID_GEOGRAPHY`, `INVALID_FILE`, `BATCH_TOO_LARGE`, `DUPLICATE_BATCH_REQUEST`, `VALIDATION_ERROR` (400). Mọi lỗi trả `{ success:false, error:{ code, message, details }, traceId }`.

### 3.4 Business Rules bắt buộc (BE)

| ID | Rule |
|---|---|
| BR01 | 1 cá nhân = 1 `PartyId`. Không tạo bảng Student sao chép Person. |
| BR02 | Duplicate detection theo mã/định danh/điện thoại. **Không tự động gộp Party**; trả `DUPLICATE_PARTY` kèm `fieldErrors` để UI báo người dùng tự quyết định. |
| BR03 | `POST /link-existing` cho phép gắn role `Student` + tạo `Std_StudentProfiles` cho Party có sẵn. Chặn trùng role (BR: `DUPLICATE_STUDENT_ROLE` → 409). |
| BR04 | EducationLevel/Degree/School/Ethnicity/MaritalStatus phải là Item đang `IsActive` và thuộc đúng CatalogCode tương ứng → `INVALID_REFERENCE_DATA`. |
| BR05 | Province phải cấp `PROV`, Ward phải cấp `WARD` và `ParentUnitId` = Province → `INVALID_GEOGRAPHY`. Lưu `ProvinceUnitVersionId`/`WardUnitVersionId` = version đang hiệu lực. |
| BR06 | Emergency contact: Name và Phone điều trống hoặc đều có (không một trường trống một trường có). Phone lưu **string**, giữ số 0 đầu. |
| BR07 | `LastContactDate` là ngày nhập thủ công, KHÔNG tự cập nhật khi mở/sửa hồ sơ. Kiểu `DATE` (không timezone). |
| BR08 | Upload: chỉ `.doc`, `.docx`, `.pdf`; ≤ 10 MB/file; ≤ 10 file/lần. Kiểm tra extension + magic bytes ở server. Ghi link vào `Std_StudentDocuments`. Không lộ `StoragePath`. Không ghi nội dung file vào Audit. |
| BR09 | Mọi endpoint có policy + scope check ở service (fail-closed). |
| BR10 | RowVersion: update profile/address → kiểm tra `RowVersion` ⇒ 409 `CONCURRENCY_CONFLICT`. |
| BR11 | Audit (`IAuditLogService`) cho: Create, Update, LinkExisting, BatchCreate, BatchUpdate, UploadDocument, UnlinkDocument. Không ghi nội dung file. |
| BR12 | Batch: transaction theo từng dòng. Tạo Party thành công nhưng Profile thất bại ⇒ rollback dòng đó. |
| BR13 | Batch trả kết quả theo dòng + tổng hợp succeeded/failed. Không trả 200 toàn bộ thất bại. |
| BR14 | PII masking: không có `party.pii.view` ⇒ mask phone/email trong list & detail. |

### 3.5 Document Foundation — mở rộng tối thiểu (không phá cũ)

`IDocumentStorageService.StoreDocumentAsync` **không đổi signature** (dùng chung với AdmissionVisa). Thay vào đó:
- Thêm **overload mới** trong interface (giữ nguyên overload cũ) nhận thêm `documentType` + `partyId`:
  ```csharp
  Task<StoredDocumentResult> StoreDocumentAsync(Stream fileStream, string fileName, string contentType,
      DataClassification classification, Guid legalEntityId, Guid ownerUserId,
      Guid? partyId, string documentType, CancellationToken cancellationToken = default);
  ```
  Overload cũ gọi overload mới với `partyId = null`, `documentType = "ChecklistAttachment"` ⇒ hành vi cũ giữ nguyên.
- `LocalFileSystemDocumentStorageService` implement overload mới; overload cũ delegate → không viết lại logic.
- **Permission khi download:** `GetDocumentStreamAsync` hiện hardcode `admission.dossier.view`. Không sửa hành vi cũ. Thêm overload mới nhận `requiredPermissionCode`; kiểm tra `HasPermissionAsync(requesterUserId, requiredPermissionCode, document.LegalEntityId)` OR global. Student dùng `student.directory.view`. Nếu file không truy cập được ⇒ 403 (không 404 trộn).
- Validate file ở **service layer** của StudentDirectory (extension whitelist + magic bytes: `.doc` = `D0 CF 11 E0`, `.docx`/`.pdf` = ZIP/PK hoặc `%PDF-`).
- Giới hạn cấu hình tập trung trong `appsettings.json`:
  ```jsonc
  "DocumentUpload": {
    "StudentProfile": { "MaxFileSizeBytes": 10485760, "MaxFilesPerRequest": 10,
      "AllowedExtensions": [ ".doc", ".docx", ".pdf" ] }
  }
  ```

### 3.6 Rule bất biến bắt buộc

- **KHÔNG** dùng EF LINQ để trả dữ liệu cho bất kỳ endpoint GET nghiệp vụ nào. Chỉ SP.
  - Ngoại lệ hợp lệ: validation `AnyAsync` unique trong command handler (được rule cho phép).
- **KHÔNG** sửa file trong `Modules/AdmissionVisa/**` hay `Modules/Party360/**`.
- **KHÔNG** dùng `dotnet ef migrations`. Chỉ SQL thuần trong `database/migrations/`.
- **KHÔNG** hardcode Id (GUID cố định, `GroupId == 1`). Dùng Code.
- **KHÔNG** đưa secret/connection string vào code.

---

## 4. Frontend — FE-FOUNDATION workstream (phải làm TRƯỚC FE-FEATURE)

**Mục tiêu:** `cd frontend && npx tsc --noEmit` ⇒ **0 lỗi**, `npm run build` ⇒ PASS.

1. Cài dependency (npm registry reachable — đã verify):
   `npm i @radix-ui/react-alert-dialog @radix-ui/react-avatar @radix-ui/react-checkbox @radix-ui/react-dialog @radix-ui/react-dropdown-menu @radix-ui/react-popover @radix-ui/react-progress @radix-ui/react-slot @radix-ui/react-switch @radix-ui/react-tooltip class-variance-authority clsx tailwind-merge`
   và `npm i -D framer-motion vitest @testing-library/react @testing-library/jest-dom @testing-library/user-event jsdom`.
   Nếu `framer-motion` không cài được → sửa `CollapsibleCard.tsx` để bỏ phụ thuộc (KHÔNG để build fail).
2. Tạo `frontend/src/components/ui/**` theo **shadcn/ui convention** (không tạo framework mới): `button.tsx`, `card.tsx`, `input.tsx`, `label.tsx`, `textarea.tsx`, `badge.tsx`, `avatar.tsx`, `checkbox.tsx`, `progress.tsx`, `switch.tsx`, `tooltip.tsx`, `popover.tsx`, `dialog.tsx`, `sheet.tsx`, `alert-dialog.tsx`, `dropdown-menu.tsx`, `CrudButton.tsx`, `tabs.tsx`, `select.tsx`, `table.tsx`, `separator.tsx`, `skeleton.tsx`.
   - Phải export đúng tên mà code hiện tại import (kiểm tra bằng grep trước khi viết).
   - Dùng `cn()` từ `frontend/src/lib/utils.ts` (đã tồn tại).
   - Dùng CSS variables đã có trong `src/index.css`; nếu thiếu thì bổ sung vào `index.css` + `tailwind.config.js`.
3. Tạo các module còn thiếu được import: `src/services/api.ts`, `src/hooks/useAttachments.ts`, `src/types/attachment.ts`, `src/types/index.ts`, `src/components/layout/PageContainer.tsx` (hoặc sửa import về `common/PageContainer` — ưu tiên **sửa import**, tránh tạo file trùng).
4. Sửa lỗi type còn lại **tối thiểu** — ưu tiên sửa import sai hơn tạo file mới.
5. **KHÔNG** thay đổi hành vi runtime của `BaseDataGrid` hay bất kỳ common component nào. Nếu `BaseDataGrid` cần sửa để compile → sửa tối thiểu, giữ API công khai.
6. **KHÔNG** thêm `@/components/ui/*` mới vào `common/`; ui primitives là tầng riêng.

**Điều kiện nghiệm thu FE-FOUNDATION:** `npx tsc --noEmit` exit 0; `npm run build` exit 0; không đổi hành vi common component.

---

## 5. Frontend — FE-FEATURE workstream (Student Directory)

### 5.1 Vị trí file

```
frontend/src/features/studentDirectory/
    types/studentDirectory.ts
    services/studentDirectoryService.ts
    hooks/useStudentDirectory.ts
    components/StudentDirectoryDataGrid.tsx      # MODE B - quick entry, dùng BaseDataGrid
    components/StudentProfileDrawer.tsx          # MODE A - chi tiết/nhập (SideDrawer + Tabs)
    components/StudentProfileForm.tsx
    components/StudentAddressSection.tsx
    components/StudentEducationSection.tsx
    components/StudentEmergencyContactSection.tsx
    components/StudentCareSection.tsx
    components/StudentDocumentsSection.tsx
    components/StudentReferenceSelect.tsx        # select danh mục từ API
    components/StudentGeographySelect.tsx        # cascading province -> ward
    components/StudentQuickEntryGrid.tsx
    pages/StudentDirectoryPage.tsx
    index.ts
frontend/src/pages/studentDirectory/StudentDirectoryPage.tsx   # route wrapper
```

### 5.2 Bắt buộc tái sử dụng common components

| Nhu cầu | Component dùng |
|---|---|
| Drawer | `common/SideDrawer` (`frontend/src/components/common/SideDrawer.tsx`) |
| Tabs trong Drawer | `common/Tabs` |
| Nút | `common/Button`, `common/IconButton` |
| Card/Form | `common/Card`, `common/Input`, `common/Textarea` (nếu có), `common/CustomSelect`, `common/DatePicker` |
| Confirm | `common/ConfirmDialog` (nút cảnh báo đỏ + mô tả hậu quả) |
| 6 trạng thái UI | `common/Skeleton`, `common/EmptyState`, `common/ErrorBoundary`, `common/Can` |
| **Bảng** | **`common/datagrid` → `BaseDataGrid`** (KHÔNG copy, KHÔNG tạo bảng mới) |
| Toast | `sonner` |
| State server | TanStack Query (`useQuery`/`useMutation`) |
| State client | Zustand (nếu cần) |

**Cấm tuyệt đối:** `window.alert` / `window.confirm`; tạo DataGrid riêng; cài AG Grid/Handsontable; tạo Spreadsheet Engine mới.

### 5.3 MODE A — Detail Drawer (6 tab)

Tab 1 **Cá nhân**: mã học viên (read-only khi edit), họ tên, ngày sinh, giới tính, quốc tịch, dân tộc, tình trạng hôn nhân, điện thoại, email.
Tab 2 **Học vấn**: trình độ, bằng cấp, trường học (searchable, server-side), chứng chỉ bổ sung.
Tab 3 **Địa chỉ**: thường trú + tạm trú + checkbox "Địa chỉ tạm trú giống địa chỉ thường trú".
  - Checkbox ON ⇒ copy 3 field (province, ward, detail) sang tạm trú, vẫn sửa được sau đó.
  - Sửa địa chỉ thường trú **KHÔNG** tự đồng bộ sang tạm trú sau này.
Tab 4 **Liên hệ khẩn cấp**: 2 người (tên + SĐT).
Tab 5 **Chăm sóc**: ngày liên hệ gần nhất (DatePicker), ghi chú (Textarea, có validate độ dài).
Tab 6 **Tài liệu**: multi-file upload (chọn nhiều, hiện tên + dung lượng, xóa trước upload), list file đã đính kèm, download, gỡ.

UX bắt buộc: validation field rõ ràng, loading khi lưu, cảnh báo unsaved changes, xử lý 403/409, **không mất dữ liệu form khi API lỗi có thể phục hồi**, DatePicker & Select dùng component common.

### 5.4 MODE B — Quick Entry DataGrid (bắt buộc của PO)

Dùng `BaseDataGrid` với `enableExcelMode`, `editable`, `onCellsChange`, `onAutoAddRows`, `onDeleteRow`, `keyExtractor`.

Cột quick entry (theo PO §12.3): Họ tên, Ngày sinh, Giới tính, SĐT, Email, Trình độ, Dân tộc, Tình trạng hôn nhân, Bằng cấp, Trường học, Chứng chỉ, Tỉnh/TP thường trú, Xã/PHường thường trú, Địa chỉ thường trú chi tiết, Tỉnh/TP tạm trú, Xã/PHường tạm trú, Địa chỉ tạm trú chi tiết, Ngày liên hệ, EC1 tên, EC1 SĐT, EC2 tên, EC2 SĐT, Ghi chú. **Không đưa binary vào ô.**

- Paste Excel: map theo thứ tự cột đang hiển thị; chuẩn hóa ngày (dd/MM/yyyy, yyyy-MM-dd, Excel serial); giữ số 0 đầu SĐT; map giá trị danh mục → ItemId (tra cứu lookup API, báo lỗi ô nếu không tìm thấy/không duy nhất); map Province/Ward → Geography ID (tra cứu `/system/geography/units` với `parentUnitId`); **không tự tạo Reference Data Item** khi paste giá trị mới; validate từng ô; báo lỗi từng ô.
- Chỉ ghi server khi bấm **"Lưu các thay đổi"** (POST `/api/v1/students/batch` cho dòng mới, PUT `/api/v1/students/batch` cho dòng đã có).
- Giữ nguyên dữ liệu + lỗi của dòng chưa lưu sau khi response có lỗi.
- Xử lý RowVersion conflict (409) theo dòng.
- Nếu `BaseDataGrid` thiếu khả năng bắt buộc (ví dụ hiển thị lỗi theo ô/dòng) ⇒ **mở rộng tối thiểu, backward-compatible** (thêm prop optional), và **phải** chạy `npx tsc --noEmit` + `npm run build` để chứng minh không regression.

### 5.5 Route & Menu

- Route: `/students` (list + quick entry), `/students/:partyId` (detail). Giữ route cũ `/students` không xung đột.
- Menu Sidebar: nhóm **Học viên** → **"Danh sách học viên"** (`/students`). Giữ mục "Học viên & Hồ sơ 360" cũ hoặc đổi nhãn — không xóa route cũ đang dùng.
- Guard: `<RequireAuth permission="student.directory.view">` cho list, `student.directory.manage` cho nút Thêm/Nhập nhanh (dùng `common/Can`).

---

## 6. QA — Definition of Done & lệnh kiểm thử

### 6.1 Lệnh bắt buộc

```
dotnet build backend/ShdOneErp.sln
dotnet test  backend/ShdOneErp.sln
cd frontend && npx tsc --noEmit
cd frontend && npm run build
```

### 6.2 E2E bắt buộc trên SQL Server DEV (`localhost` / `sa` / `ssa` / `ShdOneErpDb`)

| Luồng | Bước | Kỳ vọng |
|---|---|---|
| Drawer | Tạo học viên → list → mở chi tiết → sửa → đọc DB → check Audit | Dữ liệu thật trong `Std_StudentProfiles`, `Party_Parties`, `Party_PartyRoles`; có bản ghi `AuditLogs` |
| Grid | Thêm nhiều dòng → paste → validate → Save → đọc DB → sửa nhanh → Save | Đúng số dòng tạo/sửa; dòng lỗi báo lỗi cụ thể |
| Attachments | Upload nhiều file → list → download → kiểm tra quyền | `Doc_Documents` + `Std_StudentDocuments` có bản ghi; file tải về đúng; user không có quyền ⇒ 403 |
| Concurrency | Sửa 2 phiên cùng lúc | Phiên sau ⇒ 409 `CONCURRENCY_CONFLICT` |
| Non-admin | Token user không có `student.directory.*` | 403 trên mọi endpoint |
| Duplicate | Tạo 2 hồ sơ trùng | Lần 2 bị chặn, trả mã lỗi rõ ràng |

### 6.3 Báo cáo

Chỉ MỘT file: `docs/implementation/student-dossier/reports/STUDENT-DIR-01/IMPLEMENTATION_STATUS.md`
(cấu trúc theo PO §17: Implementation Summary, Database changes, Backend APIs, Frontend components, Common DataGrid reused, Common DataGrid extensions, Acceptance Criteria results, Build/Test evidence, API/SQL verification, Known issues, PO decisions needed, Final status DONE/PARTIAL/BLOCKED/NOT VERIFIED).

**Không** đánh dấu PASS mục nào chưa chạy thực tế. Ghi `NOT_VERIFIED` + lý do nếu chưa chạy.

---

## 7. Lưu ý bắt buộc cho mọi Sub-Agent

1. **Đọc `.cursor/rules/*.mdc` thật** trước khi code: `00-stack-reality`, `10-migration-workflow`, `15-backend-stored-procedure`, `20-frontend-component-rules`, `25-ui-ux-experience`, `30-bug-fix-protocol`, `40-permission-codes`, `50-do-and-dont`, `60-shdoneerp-student-dossier-compliance`.
2. **KHÔNG** tạo branch/commit/push/reset/stash/clean. PO chưa duyệt Git.
3. **KHÔNG** sửa migration đã apply (`20261025_0001` … `20261103_0019`). File mới: `20261104_0020_...`.
4. **KHÔNG** reset/drop database. Chỉ chạy `database/scripts/run-migrations.ps1` (đăng nhập `localhost/sa/ssa`).
5. **KHÔNG** hardcode GUID/Id trong SQL hay C#.
6. **KHÔNG** thêm secret vào source.
7. Nếu phát hiện mâu thuẫn với contract này ⇒ **dừng phần việc đó**, ghi `RULE_CONFLICT`, báo Master. Không tự chọn.
8. Tiếng Việt cho UI, thông báo lỗi, comment nghiệp vụ. Comment code viết bằng tiếng Việt.

---

## 8. ADDENDUM — Schema đã APPLY thực tế (Master xác minh 2026-11-04 16:30)

> **Migration `20261104_0020_StudentDirectoryProfileSchemaAndSp.sql` ĐÃ APPLY thành công** vào `ShdOneErpDb`
> (`__DbMigrationHistory.Success = 1`). BE agent **KHÔNG** tạo migration mới, **KHÔNG** chạy lại runner.
> Đọc schema thật qua `sys.tables`/`sys.columns` nếu cần. Dưới đây là **DDL thực tế đã apply** (có khác biệt nhỏ
> so với §2.1 — dùng bản này làm chuẩn cho EF mapping).

### 8.1 `Std_StudentProfiles` (23 cột) — KHÁC §2.1
| Cột | Kiểu thực tế | Ghi chú |
|---|---|---|
| `Id` | `uniqueidentifier` NOT NULL | |
| `PartyId` | `uniqueidentifier` NOT NULL | |
| `EducationLevelItemId` | `uniqueidentifier` NULL | FK `System_MasterDataItems` |
| `DegreeItemId` | `uniqueidentifier` NULL | FK |
| `SchoolItemId` | `uniqueidentifier` NULL | FK |
| `AdditionalCertificates` | `nvarchar(4000)` NULL | **§2.1 ghi 2000 — thực tế 4000** |
| `EthnicityItemId` | `uniqueidentifier` NULL | FK |
| `MaritalStatusItemId` | `uniqueidentifier` NULL | FK |
| `LastContactDate` | `date` NULL | |
| `EmergencyContact1Name` | `nvarchar(400)` NULL | **§2.1 ghi 200 — thực tế 400** |
| `EmergencyContact1Phone` | `nvarchar(100)` NULL | **§2.1 ghi 50 — thực tế 100** |
| `EmergencyContact2Name` | `nvarchar(400)` NULL | **§2.1 ghi 200 — thực tế 400** |
| `EmergencyContact2Phone` | `nvarchar(100)` NULL | **§2.1 ghi 50 — thực tế 100** |
| `Notes` | `nvarchar(max)` NULL | |
| `LegalEntityId` | `uniqueidentifier` NOT NULL | FK `Org_LegalEntities` |
| `BusinessUnitId` | `uniqueidentifier` NULL | FK `Org_BusinessUnits` |
| `BranchId` | `uniqueidentifier` NULL | FK `Org_Branches` |
| `IsDeleted` | `bit` NOT NULL | |
| `RowVersion` | `timestamp` NOT NULL | concurrency token |
| `CreatedAtUtc` | `datetime2(7)` NOT NULL | |
| `UpdatedAtUtc` | `datetime2(7)` NULL | |
| `CreatedByUserId` | `uniqueidentifier` NULL | |
| `UpdatedByUserId` | `uniqueidentifier` NULL | |

Indexes đã apply: `IX_Std_StudentProfiles_LegalEntityId`, `IX_Std_StudentProfiles_LastContactDate`.
Unique: `UQ_Std_StudentProfiles_PartyId` (1 Party = 1 Profile, khớp BR01).

### 8.2 `Std_StudentAddresses` (12 cột)
`Id`, `PartyId`, `AddressType` (**nvarchar(40)** — §2.1 ghi 20), `ProvinceUnitId`, `ProvinceUnitVersionId`,
`WardUnitId`, `WardUnitVersionId`, `Detail` (**nvarchar(1000)** — §2.1 ghi 500), `IsDeleted`,
`RowVersion`, `CreatedAtUtc`, `UpdatedAtUtc`.
Unique: `UQ_Std_StudentAddresses_Party_Type` (PartyId, AddressType).
Indexes: `IX_Std_StudentAddresses_ProvinceUnitId`, `IX_Std_StudentAddresses_WardUnitId`.

### 8.3 `Std_StudentDocuments` (7 cột)
`Id`, `PartyId`, `DocumentId`, `DocumentCategory` (nvarchar(100), default `StudentProfile`),
`LinkedByUserId`, `LinkedAtUtc`, `IsActive`.
Unique: `UQ_Std_StudentDocuments_Party_Document`. Index: `IX_Std_StudentDocuments_DocumentId`.

### 8.4 5 SP đã apply — SIGNATURE THẬT (khác §2.4 ở tên tham số)

**`sp_Student_Directory_GetPagedList`**
```
@SearchTerm NVARCHAR(100)=NULL, @Status NVARCHAR(30)=NULL,
@LegalEntityId UNIQUEIDENTIFIER=NULL, @BranchId UNIQUEIDENTIFIER=NULL,
@PageNumber INT=1, @PageSize INT=20,
@SortBy NVARCHAR(50)='FullName', @SortOrder NVARCHAR(4)='ASC',
@CurrentUserId UNIQUEIDENTIFIER=NULL, @TotalCount INT=0 OUTPUT
```
Cột trả về: `PartyId, Code, FullName, DateOfBirth, Gender, PrimaryPhone, PrimaryEmail,
EducationLevelName, DegreeName, PermanentProvinceName, BranchName, LastContactDate, Status,
LegalEntityId, LegalEntityName, RowVersion, TotalCount`.

**`sp_Student_Directory_GetByPartyId`**
```
@PartyId UNIQUEIDENTIFIER, @CurrentUserId UNIQUEIDENTIFIER=NULL, @TotalCount INT=0 OUTPUT
```
Cột trả về (flat, KHÔNG nested `permanentAddress`/`temporaryAddress` như §3.3):
`PartyId, Code, Status, RowVersion, FirstName, LastName, FullName, DateOfBirth, Gender,
Nationality, PrimaryPhone, PrimaryEmail, EducationLevelItemId, EducationLevelName,
DegreeItemId, DegreeName, SchoolItemId, SchoolName, AdditionalCertificates,
EthnicityItemId, EthnicityName, MaritalStatusItemId, MaritalStatusName, LastContactDate,
EmergencyContact1Name, EmergencyContact1Phone, EmergencyContact2Name, EmergencyContact2Phone, Notes,
PermanentProvinceUnitId, PermanentProvinceName, PermanentWardUnitId, PermanentWardName,
PermanentAddressDetail, TemporaryProvinceUnitId, TemporaryProvinceName, TemporaryWardUnitId,
TemporaryWardName, TemporaryAddressDetail, LegalEntityId, LegalEntityName, BusinessUnitId,
BusinessUnitName, BranchId, BranchName, CreatedAtUtc, UpdatedAtUtc, TotalCount`.

> **BE DTO phải map theo cột FLAT thực tế.** Application service chịu trách nhiệm gom
> `Permanent*` → `PermanentAddress` và `Temporary*` → `TemporaryAddress` trong DTO cho FE
> (contract §3.3 mô tả nested — hãy hỗ trợ nested ở **DTO API**, nhưng mapper đọc từ cột flat).

**`sp_Student_Directory_Lookup`**
```
@SearchTerm NVARCHAR(100)=NULL, @Limit INT=20, @CurrentUserId UNIQUEIDENTIFIER=NULL, @TotalCount INT=0 OUTPUT
```
Cột: `PartyId, Code, FullName, DateOfBirth, Status, LegalEntityId, LegalEntityName,
IsAlreadyStudent, TotalCount`.

**`sp_Student_Directory_GetDocuments`**
```
@PartyId UNIQUEIDENTIFIER, @CurrentUserId UNIQUEIDENTIFIER=NULL, @TotalCount INT=0 OUTPUT
```
Cột: `DocumentId, Title, OriginalFileName, ContentType, FileSizeBytes, Sha256Checksum,
DocumentCategory, LinkedByUserId, LinkedAtUtc, TotalCount`.

**`sp_Student_Directory_GetBatchLookup`**
```
@PartyIds NVARCHAR(MAX)=NULL,   -- CSV/JSON danh sách partyId
@CurrentUserId UNIQUEIDENTIFIER=NULL, @TotalCount INT=0 OUTPUT
```
Cột: `PartyId, Code, FullName, LegalEntityId, LegalEntityName, BranchId, BranchName,
EducationLevelItemId, EducationLevelName, DegreeItemId, DegreeName, RowVersion, TotalCount`.

### 8.5 Hành vi SP đã xác minh (Master đã chạy thật)
- `@CurrentUserId = NULL` ⇒ trả **0 dòng**, `TotalCount = 0` (**fail-closed** đúng AC).
- Không dùng `NOLOCK`.
- PII masking phone/email khi user **không** có `party.pii.view` (pattern `091***678`).
- Scope: user chỉ thấy `LegalEntityId` trong tập được cấp qua `Identity_UserGroupMembers.ScopeLegalEntityId`;
  nhóm `ADMINISTRATORS` (theo **Code**) ⇒ Global scope + xem PII.
- Sort whitelist bằng `CASE WHEN` (không ghép chuỗi SQL động).

### 8.6 Seed đã apply (Master đã verify)
- Catalog: `STUDENT_SCHOOL`(0 item, đúng contract), `STUDENT_DEGREE`(5), `STUDENT_EDUCATION_LEVEL`(5),
  `STUDENT_ETHNICITY`(**54**), `STUDENT_MARITAL_STATUS`(4).
- Permission: `student.directory.view`, `student.directory.manage` (Module `STUDENT`).
- Feature `student.directory` → action `view`→`student.directory.view`,
  `create`/`edit`/`upload`→`student.directory.manage`.
- **Lưu ý:** unique constraint `UQ_System_FeatureActionPermissions_Perm` đã được đổi từ
  `(FeatureId, PermissionCode)` → `(FeatureId, ActionCode, PermissionCode)` để cho phép nhiều action
  trỏ cùng 1 permission. Constraint `UQ_System_FeatureActionPermissions_Action (FeatureId, ActionCode)`
  vẫn còn nguyên. **BE không cần sửa index này nữa.**

### 8.7 FE-FOUNDATION — baseline thực đo 2026-11-04 16:30
- `npx tsc --noEmit` = **282 lỗi** (contract §0 ghi 281 — dùng con số thực 282).
- `frontend/src/components/ui/` **chưa tồn tại**. 14 primitive bắt buộc (đúng tên import hiện tại):
  `alert-dialog, avatar, badge, button, card, checkbox, CrudButton, dialog, dropdown-menu,
  popover, progress, sheet, switch, tooltip`
  (contract §4 liệt kê thêm `label, textarea, tabs, select, table, separator, skeleton` —
  chưa có file nào import, nhưng hãy tạo cho đủ để FE-FEATURE dùng được.)
- Module thiếu cần tạo/sửa import: `@/services/api`, `@/services/attachmentService`,
  `@/hooks/useAttachments`, `@/hooks/usePermission`, `@/types/attachment`, `@/types/theme`,
  `@/types` (index), `@/types/index.ts`.
- Lỗi còn lại **không** chỉ do thiếu `ui/`: còn lỗi type mismatch thật trong common components
  (`Button` thiếu prop `isLoading` mà code dùng `isLoading`; `IconButton` yêu cầu `label`;
  `Modal` không export `SideDrawer`/`ConfirmDialog`; `ListToolbar` prop names; `Can` dùng
  `AuthUser` không có `roles`/`groups`; `Card.title` kiểu `string` vs `ReactNode`).
  → Phải sửa **tương thích ngược** (thêm prop optional `isLoading`/`label`, export thêm alias
  `SideDrawer`/`ConfirmDialog` từ `common/Modal.tsx` hoặc sửa import về đúng file), **KHÔNG** đổi
  hành vi runtime của `BaseDataGrid`.

---

## 9. ADDENDUM 2 — Backend đã triển khai & 3 lỗi đã phát hiện & sửa (Master, 2026-11-04 17:45)

> Backend đã build 0 error, test 386/386 PASS, và **đã E2E thật trên SQL Server + HTTP**.
> Ba lỗi dưới đây đều do Master phát hiện trong quá trình verify, **đã sửa + có regression test**.

### 9.1 LỖI 1 — `sp_Student_Directory_GetByPartyId` KHÔNG lọc theo `@PartyId` (nghiêm trọng)
- **Triệu chứng**: `GET /api/v1/students/{partyId}` trả về hồ sơ của học viên **KHÁC** với partyId yêu cầu.
- **Nguyên nhân gốc**: SP khai báo `@PartyId` nhưng mệnh đề `WHERE` chỉ có
  `prof.[IsDeleted] = 0` + điều kiện scope — **thiếu `AND prof.[PartyId] = @PartyId`**.
  Tầng đọc (`ExecuteStoredProcedureSingleAsync`) lấy dòng đầu tiên ⇒ trả nhầm hồ sơ.
- **Sửa**: migration `20261104_0022_FixGetByPartyIdFilter.sql` (`CREATE OR ALTER`, idempotent).
  Migration 0020 đã apply ⇒ **không sửa file cũ** (Rule 10).
- **Regression test**: `StudentDirectorySpIntegrationTests.GetByPartyId_ReturnsOnlyRequestedParty_NotFirstRow`
  (dùng 2 hồ sơ khác nhau để chứng minh không trả nhầm dòng đầu).

### 9.2 LỖI 2 — Lỗi DB bị che bằng thông báo sai
- **Triệu chứng**: lỗi CHECK constraint / FK trong DB bị trả về cho client là `DUPLICATE_PARTY` (409),
  khiến nguyên nhân thật bị giấu đi.
- **Nguyên nhân gốc**: `catch (DbUpdateException)` trả về `DUPLICATE_PARTY` cho **mọi** lỗi DB.
- **Sửa**: chỉ trả `DUPLICATE_PARTY` khi thực sự vi phạm UNIQUE index (SQL Server error 2601/2627,
  đọc qua reflection để Application không phụ thuộc `Microsoft.Data.SqlClient`);
  các lỗi DB khác được `throw` để lộ ra đúng.

### 9.3 LỖI 3 — Lỗi TỒN TẠI từ trước: entity ↔ schema drift (không do STUDENT-DIR-01 gây ra)
Phát hiện bằng cách đối chiếu model EF Core với `sys.columns` trên `ShdOneErpDb`:

| Bảng | Cột thiếu | Hệ quả |
|---|---|---|
| `Party_Parties` | `DeletedAtUtc` | **MỌI** lệnh INSERT vào `Party_Parties` ném `Invalid column name 'DeletedAtUtc'` → HTTP 500. Endpoint `POST /api/v1/parties/person` của Party360 **cũng đang lỗi 500** (đã tái hiện). |
| `Adm_ApplicationDocumentLinks` | `CreatedAtUtc`, `UpdatedAtUtc` | Lỗi tương tự khi ghi bảng này. |
| `Wf_Definitions` | `RowVersion`, `UpdatedAtUtc` | Lỗi tương tự khi ghi bảng này. |

- **Sửa**: migration `20261104_0021_FixEntitySchemaDrift.sql` (idempotent, `COL_LENGTH IS NULL`).
- **Regression guard**: `SchemaDriftGuardTests.EfModelColumns_MatchDatabaseSchema` — so sánh model EF với
  schema thật, **fail** nếu còn drift. Không có DB ⇒ test **Skipped** (không tính PASS).

### 9.4 Hai lỗi khác đã sửa trong lúc verify
| Lỗi | Nguyên nhân gốc | Sửa |
|---|---|---|
| `StudentAddressType` lưu sai kiểu | EF map enum thành số (1/2) nhưng DB có `CHECK (AddressType IN ('Permanent','Temporary'))` | `builder.Property(x => x.AddressType).HasConversion<string>()` trong `StudentDirectoryConfigurations` |
| Địa chỉ FK `Party_Parties` vi phạm | `StudentAddress` được dựng với `Guid.NewGuid()` placeholder, không phải PartyId thật | Thêm `StudentAddress.AssignPartyId(partyId)`; gọi trước khi `Add` vào DbContext |
| `NullReferenceException` khi tạo hồ sơ | Tham số constructor `_currentUser` **che (shadow)** field `_currentUser` ⇒ `_currentUser = _currentUser` là tự gán ⇒ field luôn null | Đổi tên tham số thành `currentUser` |

### 9.5 Endpoint đã triển khai (dùng để code Frontend)
Base: `/api/v1/students`

| Method | Route | Policy | Ghi chú |
|---|---|---|---|
| GET | `/api/v1/students` | `Permission:student.directory.view` | Query: `searchTerm, status, legalEntityId, branchId, pageNumber, pageSize, sortBy, sortOrder` |
| GET | `/api/v1/students/lookup` | `Permission:student.directory.view` | Query: `searchTerm, limit` |
| GET | `/api/v1/students/{partyId}` | `Permission:student.directory.view` | Trả detail (nested `permanentAddress`/`temporaryAddress`) |
| GET | `/api/v1/students/{partyId}/documents` | `Permission:student.directory.view` | Danh sách tài liệu |
| POST | `/api/v1/students` | `Permission:student.directory.manage` | Tạo hồ sơ (Party + Person + role Student + Profile + địa chỉ) |
| PUT | `/api/v1/students/{partyId}` | `Permission:student.directory.manage` | Cập nhật, **bắt buộc `rowVersion`** (Base64) |
| POST | `/api/v1/students/link-existing` | `Permission:student.directory.manage` | Gắn Party có sẵn thành học viên |
| POST | `/api/v1/students/batch` | `Permission:student.directory.manage` | Batch **tạo mới**; body `{ idempotencyKey, rows[] }` |
| PUT | `/api/v1/students/batch` | `Permission:student.directory.manage` | Batch **cập nhật**; body `{ idempotencyKey, rows[] }` |
| POST | `/api/v1/students/{partyId}/documents` | `Permission:student.directory.manage` | Multipart `files`; ≤10MB/file, ≤10 file, `.doc/.docx/.pdf` + magic-byte check |
| DELETE | `/api/v1/students/documents/{documentId}` | `Permission:student.directory.manage` | Gỡ liên kết + soft delete Document |
| GET | `/api/v1/students/documents/{documentId}/download` | `Permission:student.directory.view` | Stream tài liệu |

**Mã lỗi → HTTP status** (khớp contract §3.2):
`NOT_FOUND`→404 · `UNAUTHORIZED`→401 · `FORBIDDEN`/`UNAUTHORIZED_SCOPE`→403 ·
`CONCURRENCY_CONFLICT`/`DUPLICATE_CODE`/`DUPLICATE_PARTY`/`DUPLICATE_STUDENT_ROLE`/`DUPLICATE_BATCH_REQUEST`/`HAS_DEPENDENT_RECORDS`→**409** ·
`VALIDATION_ERROR`/`INVALID_REFERENCE_DATA`/`INVALID_GEOGRAPHY`/`INVALID_FILE`/`BATCH_TOO_LARGE`→400.

> Lưu ý: mapping 409 cho các mã riêng của module được thực hiện **trong `StudentsController`**
> (hàm `FromStudentResult` / `StudentErrorStatus`) để **không sửa `ApiControllerBase`** — file dùng chung cho mọi module.

### 9.6 Cấu hình mới trong `appsettings.json`
```json
"DocumentUpload": {
  "StudentProfile": {
    "MaxFileSizeBytes": 10485760,
    "MaxFilesPerRequest": 10,
    "AllowedExtensions": [ ".doc", ".docx", ".pdf" ]
  }
}
```
