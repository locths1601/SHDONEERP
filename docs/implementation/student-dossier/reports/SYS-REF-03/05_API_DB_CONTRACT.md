# SHD OneERP — SYS-REF-03 HỢP ĐỒNG API & CƠ SỞ DỮ LIỆU (API / DB CONTRACT)

**Story ID:** `SYS-REF-03`
**Story Title:** Địa lý phân cấp và lịch sử địa giới
**Ngày lập:** 03/11/2026
**Nguồn:** đọc trực tiếp `database/migrations/20261102_0018_GeographyHierarchySchemaAndSp.sql`, 5 controller trong `backend/ShdOneErp.Api/Controllers/`, DTO trong `backend/ShdOneErp.Application/Modules/SystemGeography/DTOs/`.

---

## 1. HỢP ĐỒNG CƠ SỞ DỮ LIỆU (DATABASE CONTRACT)

### 1.1. Migration

| Hạng mục | Giá trị |
|---|---|
| File migration | `database/migrations/20261102_0018_GeographyHierarchySchemaAndSp.sql` |
| Thứ tự | Sau `20261102_0017_*`, tiếp theo `0018`; sau `0018` là `20261103_0019_MigrationHistorySuccessColumn.sql` |
| Cơ chế ghi lịch sử | `dbo.__DbMigrationHistory` — cột thực tế trên CSDL (đã đối chiếu `sys.columns` ngày 04/11/2026): `MigrationId` (NVARCHAR(300), NOT NULL, PK), `MigrationName` (NVARCHAR(500), NOT NULL), `AppliedAtUtc` (DATETIME2, NOT NULL, default `SYSUTCDATETIME()`), `Checksum` (NVARCHAR(128), NOT NULL), `ExecutionTimeMs` (INT, NOT NULL), `AppliedBy` (NVARCHAR(200), NOT NULL, default `SUSER_SNAME()`), `Success` (BIT, NOT NULL, default `((1))`). **Cột `Success` ĐÃ CÓ** — thêm bởi migration `0019` (xem ISSUE-014, đã `CLOSED`). Dùng chung runner `database/scripts/run-migrations.ps1` |
| Migration bổ sung (đã apply) | `database/migrations/20261103_0019_MigrationHistorySuccessColumn.sql` — thêm cột `Success BIT NOT NULL DEFAULT 1` vào `dbo.__DbMigrationHistory` (idempotent: `IF NOT EXISTS` trên `sys.columns`; `ALTER TABLE` và `UPDATE` backfill nằm ở **hai batch riêng** vì SQL Server compile cả batch trước khi thực thi). Số dòng file: **66** (`Measure-Object -Line`; số dòng vật lý = 69) |
| Idempotent | Có — DDL bọc `IF NOT EXISTS`, SP dùng `CREATE OR ALTER`, seed dùng `IF NOT EXISTS` |
| Kết quả apply | Lần đầu: `[THANH CONG] 20261102_0018_GeographyHierarchySchemaAndSp.sql hoan tat trong 119 ms (37 batch)`. Đợt kiểm chứng cuối 03/11/2026: `181 ms (36 batch, đã commit)`; re-run SQL thô 2 lần → `PASS 1 / PASS 2: COMMIT OK`, `__DbMigrationHistory` không đổi. Ngày 04/11/2026: runner `run-migrations.ps1` chạy thật **2 lần** → `Đã áp dụng: 0 \| Bỏ qua (đã chạy): 19`, exit 0 (`03_TEST_EVIDENCE.md` mục 10) |
| Dòng lịch sử migration 0018 | `MigrationId = 20261102_0018_GeographyHierarchySchemaAndSp` · `MigrationName = 20261102_0018_GeographyHierarchySchemaAndSp.sql` · `AppliedAtUtc = 2026-11-02 18:56:53` · `Checksum = 6c5eac91e601ee6ee0d49ef9372faee9c7ddbdd0c86f136606cdca3fbe8efda0` (checksum **canonical** EOL-invariant đã re-baseline ngày 04/11/2026 — giá trị cũ `5fd1c6bb…` là checksum byte-thô, không còn dùng) · `ExecutionTimeMs = 119` · `AppliedBy = sa` · `Success = 1` |
| Dòng lịch sử migration 0019 | `MigrationId = 20261103_0019_MigrationHistorySuccessColumn` · `MigrationName = 20261103_0019_MigrationHistorySuccessColumn.sql` · `AppliedAtUtc = 2026-11-03 17:23:12` · `Checksum = 18c6a2bed5f59d891aa7b9b8f5a2d29a7e1cceb64401355de4f9900d696ba607` · `AppliedBy = sa` · `Success = 1` |
| Số dòng file migration | **1075** (`Measure-Object -Line` = dòng không rỗng; số dòng vật lý = 1166) |
| Dữ liệu địa lý sau apply | **0 dòng** trên cả 6 bảng `System_Geography*` (đúng quyết định no-seed của PO) |
| Backfill dữ liệu địa lý | **Không** — quyết định PO phiên làm việc (no-seed). Chỉ seed *quyền/feature registry*, không seed đơn vị địa lý |
| Rollback | Không có script `DROP` (theo quy tắc bất biến migration). Nếu cần gỡ: `DROP TABLE` theo thứ tự ngược FK + `DROP PROCEDURE` 14 SP + xoá dòng `__DbMigrationHistory` tương ứng. Đường dẫn ưu tiên là forward-fix — migration `0019` đã được dùng cho mục đích này (bổ sung cột `Success`) |

### 1.2. Sáu bảng mới

#### 1.2.1. `dbo.System_GeographySources`
| Cột | Kiểu | Null | Ràng buộc / mặc định |
|---|---|:---:|---|
| `Id` | `UNIQUEIDENTIFIER` | NO | PK, `DEFAULT NEWSEQUENTIALID()` |
| `Code` | `NVARCHAR(50)` | NO | `CK_System_GeographySources_Code_NotEmpty`; unique index `UQ_System_GeographySources_Code` |
| `Name` | `NVARCHAR(200)` | NO | — |
| `Description` | `NVARCHAR(500)` | YES | — |
| `SourceUrl` | `NVARCHAR(300)` | YES | — |
| `IsActive` | `BIT` | NO | `DEFAULT 1` |
| `RowVersion` | `ROWVERSION` | NO | Concurrency token |
| `CreatedAtUtc` | `DATETIME2(7)` | NO | `DEFAULT SYSUTCDATETIME()` |
| `UpdatedAtUtc` | `DATETIME2(7)` | YES | — |

#### 1.2.2. `dbo.System_GeographyUnitTypes`
| Cột | Kiểu | Null | Ràng buộc / mặc định |
|---|---|:---:|---|
| `Id` | `UNIQUEIDENTIFIER` | NO | PK, `DEFAULT NEWSEQUENTIALID()` |
| `Code` | `NVARCHAR(50)` | NO | unique `UQ_System_GeographyUnitTypes_Code` |
| `Name` | `NVARCHAR(200)` | NO | — |
| `Description` | `NVARCHAR(500)` | YES | — |
| `ParentTypeId` | `UNIQUEIDENTIFIER` | YES | FK self → `System_GeographyUnitTypes`; `CK_System_GeographyUnitTypes_NoSelfParent`; index `IX_System_GeographyUnitTypes_ParentTypeId` (filtered `IS NOT NULL`). **`NULL` = cấp quốc gia** |
| `SortOrder` | `INT` | NO | `DEFAULT 0` |
| `IsActive` | `BIT` | NO | `DEFAULT 1` |
| `RowVersion` | `ROWVERSION` | NO | Concurrency token |
| `CreatedAtUtc` / `UpdatedAtUtc` | `DATETIME2(7)` | NO / YES | `CreatedAtUtc DEFAULT SYSUTCDATETIME()` |

#### 1.2.3. `dbo.System_GeographyUnits`
| Cột | Kiểu | Null | Ràng buộc / mặc định |
|---|---|:---:|---|
| `Id` | `UNIQUEIDENTIFIER` | NO | PK, `DEFAULT NEWSEQUENTIALID()` |
| `UnitTypeId` | `UNIQUEIDENTIFIER` | NO | FK → `System_GeographyUnitTypes` (`NO ACTION`) |
| `CountryId` | `UNIQUEIDENTIFIER` | YES | FK self → `System_GeographyUnits`; `CK_System_GeographyUnits_NoSelfCountry`. **`NULL` = đơn vị cấp quốc gia** |
| `ParentUnitId` | `UNIQUEIDENTIFIER` | YES | FK self → `System_GeographyUnits`; `CK_System_GeographyUnits_NoSelfParent`; index `IX_System_GeographyUnits_ParentUnitId` (filtered) |
| `Code` | `NVARCHAR(50)` | NO | Bất biến sau khi tạo (không có setter) |
| `IsActive` | `BIT` | NO | `DEFAULT 1` |
| `MergedIntoUnitId` | `UNIQUEIDENTIFIER` | YES | FK self → `System_GeographyUnits`; `CK_System_GeographyUnits_NoSelfMerge` |
| `RowVersion` | `ROWVERSION` | NO | Concurrency token |
| `CreatedAtUtc` / `UpdatedAtUtc` | `DATETIME2(7)` | NO / YES | — |

**Ràng buộc unique theo phạm vi (filtered unique index):**
- `UQ_System_GeographyUnits_CountryLevel_Code` — `UNIQUE ([Code]) WHERE [CountryId] IS NULL` (mã quốc gia unique toàn hệ thống)
- `UQ_System_GeographyUnits_Country_Code` — `UNIQUE ([CountryId], [Code]) WHERE [CountryId] IS NOT NULL` (mã đơn vị con unique trong phạm vi quốc gia)
- `IX_System_GeographyUnits_CountryId_ParentUnitId` — nonclustered `(CountryId, ParentUnitId) INCLUDE (UnitTypeId, Code, IsActive, MergedIntoUnitId)` phục vụ cây địa lý

#### 1.2.4. `dbo.System_GeographyUnitVersions`
| Cột | Kiểu | Null | Ràng buộc / mặc định |
|---|---|:---:|---|
| `Id` | `UNIQUEIDENTIFIER` | NO | PK |
| `UnitId` | `UNIQUEIDENTIFIER` | NO | FK → `System_GeographyUnits` **`ON DELETE CASCADE`** |
| `VersionNo` | `INT` | NO | `DEFAULT 1`; `CK_System_GeographyUnitVersions_VersionNo_Positive` (`>= 1`); `UQ_System_GeographyUnitVersions_UnitId_VersionNo` (`UNIQUE (UnitId, VersionNo)`) |
| `Name` | `NVARCHAR(200)` | NO | Tên tại phiên bản đó |
| `EffectiveFromUtc` | `DATETIME2(7)` | NO | `DEFAULT SYSUTCDATETIME()` |
| `EffectiveToUtc` | `DATETIME2(7)` | YES | `CK_System_GeographyUnitVersions_EffectiveRange` (`NULL` hoặc `> EffectiveFromUtc`); **`NULL` = version hiện hành** |
| `SourceId` | `UNIQUEIDENTIFIER` | YES | FK → `System_GeographySources` |
| `SourceVersion` | `NVARCHAR(100)` | YES | Phiên bản nguồn |
| `ChangeType` | `NVARCHAR(30)` | NO | `DEFAULT 'CREATE'`; giá trị dùng: `CREATE`, `RENAME`, `MERGE` |
| `RowVersion` | `ROWVERSION` | NO | Concurrency token |
| `CreatedAtUtc` / `UpdatedAtUtc` | `DATETIME2(7)` | NO / YES | — |

**Ràng buộc then chốt:** `UQ_System_GeographyUnitVersions_CurrentVersion` — `UNIQUE ([UnitId]) WHERE [EffectiveToUtc] IS NULL` ⇒ mỗi đơn vị có **đúng một** version hiệu hành.

#### 1.2.5. `dbo.System_GeographyImportBatches`
| Cột | Kiểu | Null | Ràng buộc / mặc định |
|---|---|:---:|---|
| `Id` | `UNIQUEIDENTIFIER` | NO | PK |
| `FileName` | `NVARCHAR(255)` | NO | — |
| `ContentHash` | `NVARCHAR(64)` | NO | SHA-256 nội dung tệp (chống import trùng) |
| `SourceId` | `UNIQUEIDENTIFIER` | YES | FK → `System_GeographySources` |
| `Status` | `NVARCHAR(30)` | NO | `DEFAULT 'PREVIEW'`; giá trị: `PREVIEW`, `COMMITTED` |
| `TotalRows` | `INT` | NO | `DEFAULT 0` |
| `CreateCount` / `UpdateCount` / `UnchangedCount` / `ErrorCount` | `INT` | NO | `DEFAULT 0` |
| `CommittedAtUtc` | `DATETIME2(7)` | YES | — |
| `CreatedByUserId` | `UNIQUEIDENTIFIER` | YES | Người tạo batch |
| `RowVersion` | `ROWVERSION` | NO | Concurrency token |
| `CreatedAtUtc` / `UpdatedAtUtc` | `DATETIME2(7)` | NO / YES | Index `IX_System_GeographyImportBatches_Status_CreatedAtUtc (Status, CreatedAtUtc DESC)` |

#### 1.2.6. `dbo.System_GeographyImportRows`
| Cột | Kiểu | Null | Ràng buộc / mặc định |
|---|---|:---:|---|
| `Id` | `UNIQUEIDENTIFIER` | NO | PK |
| `BatchId` | `UNIQUEIDENTIFIER` | NO | FK → `System_GeographyImportBatches` **`ON DELETE CASCADE`** |
| `RowNumber` | `INT` | NO | `CK_System_GeographyImportRows_RowNumber_Positive` (`>= 1`); `UQ_System_GeographyImportRows_BatchId_RowNumber` |
| `Action` | `NVARCHAR(20)` | NO | `DEFAULT 'ERROR'`; giá trị: `CREATE`, `UPDATE`, `UNCHANGED`, `ERROR` |
| `Code` | `NVARCHAR(50)` | YES | — |
| `Name` | `NVARCHAR(200)` | YES | — |
| `ParentCode` | `NVARCHAR(50)` | YES | — |
| `UnitTypeCode` | `NVARCHAR(50)` | YES | — |
| `CountryCode` | `NVARCHAR(50)` | YES | — |
| `ErrorMessage` | `NVARCHAR(1000)` | YES | **Lỗi theo từng dòng** (AC04) |
| `RowVersion` | `ROWVERSION` | NO | Concurrency token |
| `CreatedAtUtc` / `UpdatedAtUtc` | `DATETIME2(7)` | NO / YES | Index `IX_System_GeographyImportRows_BatchId_Action` |

---

## 2. HỢP ĐỒNG STORED PROCEDURES (READ-SIDE)

Tất cả dùng `CREATE OR ALTER`, tham số đặt kiểu rõ ràng, `@TotalCount INT OUTPUT`, whitelist sort bằng `CASE`, không dynamic SQL.

| # | Tên SP | Tham số | Kết quả chính |
|---:|---|---|---|
| 1 | `sp_System_Geography_Source_GetPagedList` | `@SearchTerm NVARCHAR(100)=NULL`, `@IsActive BIT=NULL`, `@PageNumber INT=1`, `@PageSize INT=20` (max 200), `@SortBy NVARCHAR(50)='Code'`, `@SortOrder NVARCHAR(4)='ASC'`, `@TotalCount INT=0 OUTPUT` | `Id, Code, Name, Description, SourceUrl, IsActive, RowVersion, CreatedAtUtc, UpdatedAtUtc` |
| 2 | `sp_System_Geography_Source_GetById` | `@SourceId UNIQUEIDENTIFIER` | Như trên (1 dòng) |
| 3 | `sp_System_Geography_UnitType_GetPagedList` | `@SearchTerm`, `@ParentTypeId UNIQUEIDENTIFIER=NULL`, `@IsActive`, `@PageNumber`, `@PageSize`, `@SortBy='SortOrder'`, `@SortOrder='ASC'`, `@TotalCount OUTPUT` | `Id, Code, Name, Description, ParentTypeId, SortOrder, IsActive, RowVersion, CreatedAtUtc, UpdatedAtUtc, ParentTypeCode` |
| 4 | `sp_System_Geography_UnitType_GetById` | `@UnitTypeId UNIQUEIDENTIFIER` | Như trên (1 dòng) |
| 5 | `sp_System_Geography_Country_GetPagedList` | `@SearchTerm`, `@IsActive`, `@PageNumber`, `@PageSize`, `@SortBy='Code'`, `@SortOrder='ASC'`, `@TotalCount OUTPUT` | Cột đơn vị + `Name` từ version hiện hành |
| 6 | `sp_System_Geography_Country_GetById` | `@CountryId UNIQUEIDENTIFIER` | 1 dòng |
| 7 | `sp_System_Geography_Unit_GetPagedList` | `@CountryId=NULL`, `@ParentUnitId=NULL`, `@UnitTypeCode=NULL`, `@SearchTerm=NULL`, `@AsOfDate DATETIME2(7)=NULL`, `@IsActive=NULL`, `@PageNumber=1`, `@PageSize=20`, `@SortBy='Code'`, `@SortOrder='ASC'`, `@TotalCount OUTPUT` | `Id, Code, UnitTypeId, UnitTypeCode, UnitTypeName, CountryId, ParentUnitId, IsActive, MergedIntoUnitId, RowVersion, CreatedAtUtc, UpdatedAtUtc, Name, VersionNo, EffectiveFromUtc, EffectiveToUtc, SourceId, SourceVersion, ChangeType` |
| 8 | `sp_System_Geography_Unit_GetById` | `@UnitId UNIQUEIDENTIFIER` | 1 dòng (cột như #7) |
| 9 | `sp_System_Geography_Unit_GetChildren` | `@CountryId=NULL`, `@ParentUnitId=NULL`, `@AsOfDate=NULL`, `@PageNumber=1`, `@PageSize=100` (max 500), `@TotalCount OUTPUT` | Danh sách đơn vị con (AC01) |
| 10 | `sp_System_Geography_Unit_GetTree` | `@CountryId=NULL`, `@AsOfDate=NULL` | Cây phẳng `Id, Code, Name, UnitTypeId, UnitTypeCode, UnitTypeName, CountryId, ParentUnitId, IsActive, MergedIntoUnitId, VersionNo, Level`; dùng CTE `EffectiveVersion` (`ROW_NUMBER() OVER (PARTITION BY UnitId ORDER BY VersionNo DESC)`) + `INNER JOIN` vào cả anchor và recursive member |
| 11 | `sp_System_Geography_Unit_GetHistory` | `@UnitId`, `@PageNumber=1`, `@PageSize=20` (max 200), `@TotalCount OUTPUT` | `Id, UnitId, VersionNo, Name, EffectiveFromUtc, EffectiveToUtc, SourceId, SourceVersion, ChangeType, RowVersion, CreatedAtUtc, UpdatedAtUtc` (AC02) |
| 12 | `sp_System_Geography_Unit_ResolveAsOf` | `@UnitId`, `@AsOfDate=NULL` | `UnitId, Code, Name, CountryId, ParentUnitId, VersionNo, EffectiveFromUtc, EffectiveToUtc, ChangeType, SourceId, SourceVersion, IsValidAtAsOf` |
| 13 | `sp_System_Geography_Import_GetPagedList` | `@SearchTerm`, `@Status`, `@PageNumber=1`, `@PageSize=20` (max 200), `@SortBy='CreatedAtUtc'`, `@SortOrder='DESC'`, `@TotalCount OUTPUT` | Cột batch |
| 14 | `sp_System_Geography_Import_GetById` | `@BatchId UNIQUEIDENTIFIER` | Batch + các dòng import nối bằng `LEFT JOIN` (batch + row) |

**Quy ước chung:** `@PageNumber < 1 → 1`; `@PageSize` bị chặn trần; `@SearchTerm` được `NULLIF(LTRIM(RTRIM(...)), '')`; `@SortBy`/`@SortOrder` không nằm trong whitelist sẽ rơi về giá trị mặc định (`Code` / `ASC`).

---

## 3. HỢP ĐỒNG RESTFUL API

**Base URL:** `/api/v1/system/geography`
**Bọc ngoài:** `[Authorize]` ở class + `[Authorize(Policy = "Permission:system.geography.<action>")]` ở **mọi** action.
**Format response thành công:** `{ "success": true, "data": <payload>, "message": <string|null>, "traceId": <string> }` — lấy `data` ở FE qua `apiClient` (`frontend/src/lib/apiClient.ts:50`).
**Format lỗi:** `{ "success": false, "error": { "code", "message", "details" }, "traceId" }`.

### 3.1. Nguồn dữ liệu — `/api/v1/system/geography/sources`
| Method | Endpoint | Quyền | Query / Body | Response |
|---|---|---|---|---|
| GET | `/sources` | `system.geography.view` | `searchTerm`, `isActive`, `page`, `pageSize`, `sortBy`, `sortOrder` | `PagedResult<GeographySourceDto>` |
| GET | `/sources/{id}` | `system.geography.view` | — | `GeographySourceDto` |
| POST | `/sources` | `system.geography.manage` | Body `CreateGeographySourceRequest` | `201` + `Guid` (Location header) |
| PUT | `/sources/{id}` | `system.geography.manage` | Body `UpdateGeographySourceRequest` | 200 |
| PUT | `/sources/{id}/activate` | `system.geography.manage` | Body `ChangeGeographySourceStatusRequest` | 200 |
| PUT | `/sources/{id}/deactivate` | `system.geography.manage` | Body `ChangeGeographySourceStatusRequest` | 200 |

### 3.2. Loại đơn vị — `/api/v1/system/geography/unit-types`
| Method | Endpoint | Quyền | Query / Body | Response |
|---|---|---|---|---|
| GET | `/unit-types` | `system.geography.view` | `searchTerm`, `parentTypeId`, `isActive`, `page`, `pageSize`, `sortBy`, `sortOrder` | `PagedResult<GeographyUnitTypeDto>` |
| GET | `/unit-types/{id}` | `system.geography.view` | — | `GeographyUnitTypeDto` |
| POST | `/unit-types` | `system.geography.manage` | `CreateGeographyUnitTypeRequest` | `201` + `Guid` |
| PUT | `/unit-types/{id}` | `system.geography.manage` | `UpdateGeographyUnitTypeRequest` | 200 |
| PUT | `/unit-types/{id}/activate` | `system.geography.manage` | `ChangeGeographyUnitTypeStatusRequest` | 200 |
| PUT | `/unit-types/{id}/deactivate` | `system.geography.manage` | `ChangeGeographyUnitTypeStatusRequest` | 200 |

### 3.3. Quốc gia — `/api/v1/system/geography/countries`
> Quốc gia là đơn vị cấp gốc: controller ghi đè `CountryId = null`, `ParentUnitId = null` trước khi gọi service (`GeographyCountriesController.cs:53-54`).

| Method | Endpoint | Quyền | Query / Body | Response |
|---|---|---|---|---|
| GET | `/countries` | `system.geography.view` | `searchTerm`, `isActive`, `page`, `pageSize`, `sortBy`, `sortOrder` | `PagedResult<GeographyUnitDto>` |
| GET | `/countries/{id}` | `system.geography.view` | — | `GeographyUnitDto` |
| POST | `/countries` | `system.geography.manage` | `CreateGeographyUnitRequest` (bỏ qua `CountryId`/`ParentUnitId`) | `201` + `Guid` |
| PUT | `/countries/{id}` | `system.geography.manage` | `UpdateGeographyUnitRequest` | 200 |
| PUT | `/countries/{id}/activate` | `system.geography.manage` | `ChangeGeographyUnitStatusRequest` | 200 |
| PUT | `/countries/{id}/deactivate` | `system.geography.manage` | `ChangeGeographyUnitStatusRequest` | 200 |

### 3.4. Đơn vị địa lý — `/api/v1/system/geography/units`
| Method | Endpoint | Quyền | Query / Body | Response |
|---|---|---|---|---|
| GET | `/units` | `system.geography.view` | `countryId`, `parentUnitId`, `unitTypeCode`, `searchTerm`, `asOfDate`, `isActive`, `page`, `pageSize`, `sortBy`, `sortOrder` | `PagedResult<GeographyUnitDto>` |
| GET | `/units/tree` | `system.geography.view` | `countryId`, `asOf` | `GeographyUnitTreeDto[]` |
| GET | `/units/{id}` | `system.geography.view` | — | `GeographyUnitDto` |
| GET | `/units/{id}/children` | `system.geography.view` | `asOf`, `page`=1, `pageSize`=100 | `PagedResult<GeographyUnitDto>` (AC01) |
| GET | `/units/by-country/{countryId}` | `system.geography.view` | `asOf`, `page`=1, `pageSize`=100 | `PagedResult<GeographyUnitDto>` (AC01) |
| GET | `/units/{id}/history` | `system.geography.view` | `page`=1, `pageSize`=20 | `PagedResult<GeographyUnitVersionDto>` (AC02) |
| GET | `/units/{id}/resolve` | `system.geography.view` | `asOf` | `GeographyUnitResolveDto` |
| POST | `/units` | `system.geography.manage` | `CreateGeographyUnitRequest` | `201` + `Guid` |
| PUT | `/units/{id}` | `system.geography.manage` | `UpdateGeographyUnitRequest` | 200 |
| POST | `/units/{id}/merge` | `system.geography.manage` | `MergeGeographyUnitRequest` | 200 (AC02) |
| PUT | `/units/{id}/activate` | `system.geography.manage` | `ChangeGeographyUnitStatusRequest` | 200 |
| PUT | `/units/{id}/deactivate` | `system.geography.manage` | `ChangeGeographyUnitStatusRequest` | 200 |

> Không có endpoint `DELETE` cho bất kỳ đối tượng nào: dữ liệu địa lý chỉ deactivate, không hard-delete (PO-004 đề xuất "không xóa giá trị đã dùng").

### 3.5. Import — `/api/v1/system/geography/imports`
| Method | Endpoint | Quyền | Query / Body | Response |
|---|---|---|---|---|
| GET | `/imports` | `system.geography.view` | `searchTerm`, `status`, `page`, `pageSize`, `sortBy`, `sortOrder` | `PagedResult<GeographyImportBatchDto>` |
| GET | `/imports/{batchId}` | `system.geography.view` | — | `GeographyImportDetailDto` (batch + `rows[]` kèm `errorMessage`) |
| POST | `/imports/preview` | `system.geography.import` | `multipart/form-data`: `file` (`.csv`, ≤ 5 MB — `[RequestSizeLimit(5MB)]`), `sourceId` | `GeographyImportPreviewResult`: `batchId, fileName, contentHash, totalRows, createCount, updateCount, unchangedCount, errorCount, hasErrors, rows[]` (AC04) |
| POST | `/imports/{batchId}/commit` | `system.geography.import` | — | `GeographyImportCommitResult`: `batchId, status, createdCount, updateCount, unchangedCount, errorCount, alreadyCommitted` |

**Ràng buộc nghiệp vụ import:**
- Preview **không** ghi vào `System_GeographyUnits` — chỉ ghi staging `System_GeographyImportBatches/Rows`.
- Commit bị chặn nếu batch còn dòng `ERROR` → `COMMITTED` chỉ khi không còn dòng lỗi.
- Retry cùng batch là an toàn (`alreadyCommitted`).

**Định dạng CSV** (theo `GeographyCsvParser.Parse` trong `backend/ShdOneErp.Application/Modules/SystemGeography/Services/GeographyImportService.cs`):
- Dòng **header** bắt buộc phải chứa cột `Code` **và** `Name` (so khớp **không phân biệt hoa thường** — header được chuẩn hóa `ToLowerInvariant()` trước khi so). Thiếu `Code` hoặc `Name` trong header ⇒ parser ném `FormatException` ⇒ API trả `INVALID_CSV` (400) với message `Tệp CSV phải có dòng tiêu đề chứa các cột Code và Name.` (`GeographyImportService.cs:701`).
- Các cột **được hỗ trợ** (không phân biệt hoa thường, `GeographyImportService.cs:671-674`): `code`, `name`, `parentcode`, `unittypecode`, `countrycode`. Cột khác trong header bị bỏ qua.
- **Mỗi DÒNG DỮ LIỆU bắt buộc có `UnitTypeCode`** — dòng thiếu `UnitTypeCode` sinh lỗi cấp dòng `Thiếu mã loại đơn vị (UnitTypeCode).` (`GeographyImportService.cs:159`). `ParentCode` và `CountryCode` là **có điều kiện**: loại đơn vị có `ParentTypeId` (tức không phải cấp quốc gia) thì dòng phải có `ParentCode` **hoặc** `CountryCode`, nếu không có cả hai sẽ sinh lỗi cấp dòng `Đơn vị loại '<code>' phải có mã đơn vị cha (ParentCode) hoặc mã quốc gia (CountryCode).` (`GeographyImportService.cs:170`). Loại đơn vị cấp quốc gia (`ParentTypeId IS NULL`) thì không bắt buộc `ParentCode`/`CountryCode`.

**Mã lỗi cấp TỆP (file-level) — trả về cho client, không ghi vào bảng staging:**

| Mã lỗi | HTTP | Nguồn sinh mã (file:line) | Điều kiện |
|---|:---:|---|---|
| `VALIDATION_ERROR` | **400** | `backend/ShdOneErp.Api/Controllers/GeographyImportsController.cs:62-63` (điều kiện `file is null \|\| file.Length == 0`) | Tệp **0 byte** (hoặc không có tệp). Cùng mã `VALIDATION_ERROR` còn được sinh ở tầng service cho lỗi FluentValidation của request (`GeographyImportService.cs:63`) |
| `EMPTY_FILE` | **400** | `backend/ShdOneErp.Application/Modules/SystemGeography/Services/GeographyImportService.cs:79-80` (điều kiện `parsedRows.Count == 0`) | Tệp **parse được** (có header hợp lệ) nhưng **không có dòng dữ liệu nào** |
| `INVALID_CSV` | **400** | `GeographyImportService.cs:74-76` (bắt `FormatException` từ `GeographyCsvParser.Parse`) | Header thiếu `Code`/`Name`, hoặc lỗi format CSV khác |
| `INVALID_FILE_TYPE` | **400** | `GeographyImportsController.cs:68-69` (đuôi file ≠ `.csv`) | Đuôi tệp không phải `.csv` (so khớp `OrdinalIgnoreCase`) |
| `FILE_TOO_LARGE` | **400** | `GeographyImportsController.cs:65-66` | Tệp vượt **5 MB** (`MaxFileSizeBytes = 5 * 1024 * 1024` tại `GeographyImportsController.cs:16`); cũng bị chặn ở tầng Kestrel qua `[RequestSizeLimit(MaxFileSizeBytes)]` (`GeographyImportsController.cs:56`) |

**Lỗi cấp DÒNG (row-level) — free-text tiếng Việt, KHÔNG phải mã máy:**
> Lỗi cấp dòng được ghi vào cột `System_GeographyImportRows.ErrorMessage` (NVARCHAR(1000)) và trả về client trong `GeographyImportRowDto.errorMessage`. **Đây là văn bản thông báo tiếng Việt tự do, KHÔNG phải mã lỗi chuẩn** — client không được dựa vào chuỗi này để rẽ nhánh logic; chỉ `Action = 'ERROR'` mới là tín hiệu máy đọc được. Nguồn: `GeographyImportService.PreviewAsync` (vòng validate PASS 2, `GeographyImportService.cs:137-190`).

| # | Điều kiện phát hiện | Thông điệp `ErrorMessage` (nguyên văn) | Nguồn |
|:---:|---|---|---|
| 1 | Thiếu `Code` | `Thiếu mã đơn vị (Code).` | `GeographyImportService.cs:142` |
| 2 | `Code` sai định dạng | `Mã '{code}' không hợp lệ (chỉ cho phép chữ cái, số, dấu gạch dưới, gạch ngang và dấu chấm).` | `GeographyImportService.cs:146` |
| 3 | Thiếu `Name` | `Thiếu tên đơn vị (Name).` | `GeographyImportService.cs:150` |
| 4 | `Code` trùng trong cùng tệp | `Mã '{code}' bị trùng trong cùng tệp import.` | `GeographyImportService.cs:155` |
| 5 | Thiếu `UnitTypeCode` | `Thiếu mã loại đơn vị (UnitTypeCode).` | `GeographyImportService.cs:159` |
| 6 | `UnitTypeCode` không tồn tại hoặc đã ngừng dùng | `Mã loại đơn vị '{code}' không tồn tại hoặc đã ngừng dùng.` | `GeographyImportService.cs:163` |
| 7 | Loại đơn vị có loại cha ⇒ thiếu cả `ParentCode` lẫn `CountryCode` | `Đơn vị loại '{code}' phải có mã đơn vị cha (ParentCode) hoặc mã quốc gia (CountryCode).` | `GeographyImportService.cs:170` |
| 8 | `CountryCode` không tồn tại | `Mã quốc gia '{code}' không tồn tại.` | `GeographyImportService.cs:176` |
| 9 | `ParentCode` không tồn tại (không có trong DB lẫn trong cùng tệp) | `Mã đơn vị cha '{code}' không tồn tại.` | `GeographyImportService.cs:184` |
| 10 | Phát hiện vòng lặp phân cấp giữa các dòng trong cùng tệp | `Phân cấp tạo vòng lặp: '{parent}' không thể làm cha của '{code}'.` | `GeographyImportService.cs:186` |

> **Charset hợp lệ của `Code`** (`GeographyCodeRules.IsValidCode`, `backend/ShdOneErp.Application/Modules/SystemGeography/Validators/GeographyValidators.cs:9-15`): biểu thức chính quy `^[A-Za-z0-9_.-]+$` — chỉ cho phép chữ cái (A–Z, a–z), chữ số (0–9), dấu gạch dưới (`_`), dấu gạch ngang (`-`) và dấu chấm (`.`); chuỗi rỗng / toàn khoảng trắng / `null` cũng không hợp lệ.

---

## 4. DANH SÁCH TRƯỜNG DTO

### 4.1. DTO đầu ra
| DTO | Trường |
|---|---|
| `GeographySourceDto` | `id, code, name, description, sourceUrl, isActive, statusLabel, rowVersion, rowVersionBase64, createdAtUtc, updatedAtUtc` |
| `GeographyUnitTypeDto` | `id, code, name, description, parentTypeId, parentTypeCode, sortOrder, isActive, isCountryLevel, statusLabel, rowVersion, rowVersionBase64, createdAtUtc, updatedAtUtc` |
| `GeographyUnitDto` | `id, code, name, unitTypeId, unitTypeCode, unitTypeName, countryId, countryCode, parentUnitId, parentCode, isActive, mergedIntoUnitId, versionNo, effectiveFromUtc, effectiveToUtc, sourceId, sourceVersion, changeType, statusLabel, rowVersion, rowVersionBase64, createdAtUtc, updatedAtUtc` |
| `GeographyUnitTreeDto` | `id, code, name, unitTypeId, unitTypeCode, unitTypeName, countryId, parentUnitId, isActive, mergedIntoUnitId, versionNo, level, rowVersion, rowVersionBase64` |
| `GeographyUnitVersionDto` | `id, unitId, versionNo, name, effectiveFromUtc, effectiveToUtc, sourceId, sourceVersion, changeType, rowVersion, rowVersionBase64, createdAtUtc, updatedAtUtc` |
| `GeographyUnitResolveDto` | `unitId, code, name, countryId, parentUnitId, versionNo, effectiveFromUtc, effectiveToUtc, changeType, sourceId, sourceVersion, isValidAtAsOf` |
| `GeographyImportBatchDto` | `id, fileName, contentHash, sourceId, status, totalRows, createCount, updateCount, unchangedCount, errorCount, committedAtUtc, createdByUserId, rowVersion, rowVersionBase64, createdAtUtc, updatedAtUtc` |
| `GeographyImportRowDto` | `id, rowNumber, action, code, name, parentCode, unitTypeCode, countryCode, errorMessage` |
| `GeographyImportDetailDto` | kế thừa `GeographyImportBatchDto` + `rows: GeographyImportRowDto[]` |

### 4.2. DTO đầu vào (request)
| Request | Trường | Bắt buộc |
|---|---|---|
| `CreateGeographySourceRequest` | `code, name, description?, sourceUrl?` | `code`, `name` |
| `UpdateGeographySourceRequest` | `name, description?, sourceUrl?, rowVersion` | `name`, `rowVersion` — **không có `code`** (bất biến) |
| `ChangeGeographySourceStatusRequest` | `rowVersion` | `rowVersion` |
| `CreateGeographyUnitTypeRequest` | `code, name, description?, parentTypeId?, sortOrder` | `code`, `name` |
| `UpdateGeographyUnitTypeRequest` | `name, description?, parentTypeId?, sortOrder, rowVersion` | `name`, `rowVersion` — không có `code` |
| `ChangeGeographyUnitTypeStatusRequest` | `rowVersion` | `rowVersion` |
| `CreateGeographyUnitRequest` | `code, name, unitTypeId, countryId?, parentUnitId?, sourceId?, sourceVersion?, effectiveFromUtc?` | `code`, `name`, `unitTypeId` |
| `UpdateGeographyUnitRequest` | `name, parentUnitId?, sourceId?, sourceVersion?, effectiveFromUtc?, rowVersion` | `name`, `rowVersion` — không có `code` |
| `MergeGeographyUnitRequest` | `mergedIntoUnitId, sourceId?, sourceVersion?, effectiveFromUtc?, rowVersion` | `mergedIntoUnitId`, `rowVersion` |
| `ChangeGeographyUnitStatusRequest` | `rowVersion` | `rowVersion` |
| `GeographyImportPreviewRequest` | `fileName, content, sourceId?` | `fileName`, `content` |

**Quy ước `rowVersion`:** client gửi giá trị `rowVersionBase64` (Base64 của cột `ROWVERSION`) trả về từ GET trước đó. Bắt buộc cho mọi thao tác update/activate/deactivate/merge. Không khớp → `CONCURRENCY_CONFLICT` → HTTP 409.

### 4.3. Query filter
| Filter | Trường |
|---|---|
| `GeographySourceFilterQuery` | `searchTerm?, isActive?, page=1, pageSize=20, sortBy='Code', sortOrder='ASC'` |
| `GeographyUnitTypeFilterQuery` | `searchTerm?, parentTypeId?, isActive?, page=1, pageSize=20, sortBy='SortOrder', sortOrder='ASC'` |
| `GeographyUnitFilterQuery` | `countryId?, parentUnitId?, unitTypeCode?, searchTerm?, asOfDate?, isActive?, page=1, pageSize=20, sortBy='Code', sortOrder='ASC'` |
| `GeographyImportFilterQuery` | `searchTerm?, status?, page=1, pageSize=20, sortBy='CreatedAtUtc', sortOrder='DESC'` |

---

## 5. ÁNH XẠ MÃ LỖI → HTTP STATUS

Ánh xạ tập trung tại `backend/ShdOneErp.Api/Controllers/ApiControllerBase.cs:64-74` (và `:84-94` cho `Result<T>`).

| Mã lỗi | HTTP | Nguồn sinh mã |
|---|:---:|---|
| `NOT_FOUND` | **404** | `ApiControllerBase.cs:66, 86` — service trả khi không tìm thấy đơn vị/nguồn/loại/batch |
| `UNAUTHORIZED` | **401** | `ApiControllerBase.cs:67, 87` (token thiếu/hết hạn — do middleware, không do service) |
| `FORBIDDEN` | **403** | `ApiControllerBase.cs:68, 88` — service fail-closed khi thiếu `system.geography.view/manage/import` (`GeographyWriteService.cs:97, 128, 169, 210, 255, 293, 348, 389, 434, 513, 609, 695, 738`; `GeographyImportService.cs:56, 290`) |
| `UNAUTHORIZED_SCOPE` | **403** | `ApiControllerBase.cs:68, 88` |
| `CONCURRENCY_CONFLICT` | **409** | `ApiControllerBase.cs:69, 89` — lệch `RowVersion` (`GeographyWriteService.cs:148, 158, 189, 199, 230, 240, 327, 337, 368, 378, 409, 419, 555, 598, 647, 684, 717, 727, 758, 768`) |
| `DUPLICATE_CODE` | **409** | `ApiControllerBase.cs:70, 90` — trùng `Code` trong phạm vi (`GeographyWriteService.cs:109, 267, 481`) |
| `HAS_DEPENDENT_RECORDS` | **409** | `ApiControllerBase.cs:71, 91` (không dùng trong SYS-REF-03 — không có hard-delete) |
| `LEGAL_ENTITY_NOT_FOUND` | **404** | `ApiControllerBase.cs:72, 92` (không dùng trong SYS-REF-03) |
| `VALIDATION_ERROR` | **400** | `ApiControllerBase.cs:73` (default) — validator FluentValidation, kèm `details[]` |
| `CYCLIC_HIERARCHY` | **400** | `GeographyWriteService.cs:318, 541, 632` (AC03) |
| `CANNOT_PARENT_SELF` | **400** | `GeographyWriteService.cs:310, 534` |
| `CANNOT_MERGE_SELF` | **400** | `GeographyWriteService.cs:624` |
| `INVALID_PARENT_TYPE` | **400** | `GeographyWriteService.cs:273, 314` |
| `INVALID_PARENT_UNIT` | **400** | `GeographyWriteService.cs:458, 538` |
| `INVALID_COUNTRY` | **400** | `GeographyWriteService.cs:466, 468` |
| `COUNTRY_REQUIRED` | **400** | `GeographyWriteService.cs:474` |
| `INVALID_SOURCE` | **400** | `GeographyWriteService.cs:484`; `GeographyImportService.cs:68` |
| `UNIT_TYPE_INACTIVE` | **400** | `GeographyWriteService.cs:448` |
| `UNIT_ALREADY_MERGED` | **400** | `GeographyWriteService.cs:528, 709` |
| `INVALID_FILE_TYPE` | **400** | `GeographyImportsController.cs:68-69` |
| `FILE_TOO_LARGE` | **400** | `GeographyImportsController.cs:65-66` |
| `INVALID_CSV` | **400** | `GeographyImportService.cs:74-76` (bắt `FormatException` từ `GeographyCsvParser.Parse`) |
| `EMPTY_FILE` | **400** | `GeographyImportService.cs:79-80` (`parsedRows.Count == 0`) |

**Body lỗi mẫu (409 concurrency):**
```json
{
  "success": false,
  "error": {
    "code": "CONCURRENCY_CONFLICT",
    "message": "Dữ liệu địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu và thử lại.",
    "details": null
  },
  "traceId": "00-<correlation-id>"
}
```

---

## 6. HỢP ĐỒNG FRONTEND

- **Route:** `/admin/geography` — `frontend/src/App.tsx:163-167`, bọc `<RequireAuth permission="system.geography.view">`.
- **Menu:** `frontend/src/components/layout/Sidebar.tsx:94-97` — nhãn "Địa lý & Lịch sử địa giới", href `/admin/geography`, icon `Globe`, `permission: 'system.geography.view'`.
- **Page:** `frontend/src/features/system-geography/pages/GeographyAdminPage.tsx` — 6 tab: `tree` (Cây địa lý), `units` (Đơn vị địa lý), `countries` (Quốc gia), `unit-types` (Loại đơn vị), `sources` (Nguồn dữ liệu), `import` (Nhập dữ liệu). Tab hiện tại lưu trong query string (`useSearchParams`).
- **Service:** `frontend/src/features/system-geography/services/geographyService.ts` — base `'/system/geography'` + `apiClient` (`VITE_API_BASE_URL`, mặc định `http://localhost:3110/api/v1` tại `frontend/src/lib/apiClient.ts:3`; Vite dev server chạy cổng **3111** và proxy `/api` sang API backend cổng **3110** — xem `frontend/vite.config.ts`). Phân trang gửi `page` / `pageSize` (đúng tên property backend bind).
- **Hooks:** `frontend/src/features/system-geography/hooks/useGeography.ts` — TanStack Query; mutation có `invalidateQueries` sau khi thành công; `toastGeographyError` phân biệt `CONCURRENCY_CONFLICT` (mở `GeographyConflictModal`), `DUPLICATE_CODE`, `FORBIDDEN` (403) và lỗi chung.
- **TypeScript contract:** `frontend/src/features/system-geography/types/geography.ts` — `GeographyPagedResult<T>` dùng `totalItems` (khớp `PagedResult<T>.TotalItems` của backend, serialize camelCase).
- **Guard:** `<Can permission={GEOGRAPHY_PERMISSIONS.manage}>` / `.import` bao quanh nút hành động — guard FE chỉ hỗ trợ UX, **backend là lớp kiểm soát bắt buộc**.

---

## 7. KIẾN TRÚC & SỞ HỮU MIỀN

| Hạng mục | Nội dung |
|---|---|
| Domain owner | **System Reference Data (System module)** — sở hữu `System_Geography*`. Không có module `STUDENT`/`GEOGRAPHY` mới; không tạo entity trùng lặp với `System_MasterDataCatalogs/Items` |
| Hợp đồng tích hợp | `sp_System_Geography_Unit_ResolveAsOf(@UnitId, @AsOfDate)` — API để module khác (Party360) tra tên đơn vị tại thời điểm ghi nhận hồ sơ. Chưa có module nào consume; tích hợp Party360 **ngoài phạm vi SYS-REF-03** |
| Ghi chéo module | Không. `GeographyWriteService` chỉ ghi các `DbSet<Geography*>`; không đụng DbSet của module khác |
| Audit | Ghi qua `AuditSaveChangesInterceptor` có sẵn (`backend/ShdOneErp.Infrastructure/Persistence/Interceptors/AuditSaveChangesInterceptor.cs:49-...`) — tự động ghi `Audit_SystemLogs` cho mọi entity thay đổi. Chưa có truy vấn đối chiếu cho entity geography → `NOT_VERIFIED` (ISSUE-005) |
| Dữ liệu tham chiếu | `Party360` hiện vẫn lưu `nationality`/`address` dạng free-text; `Party_PartyContactMethods` **không** được migrate trong SYS-REF-03 |
