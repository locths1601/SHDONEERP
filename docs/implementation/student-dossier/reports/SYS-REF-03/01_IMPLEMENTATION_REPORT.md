# SHD OneERP — SYS-REF-01..03 BÁO CÁO TRIỂN KHAI (IMPLEMENTATION REPORT)

**Story ID:** `SYS-REF-03`
**Story Title:** Địa lý phân cấp và lịch sử địa giới (Geography Hierarchy & Effective Dating)
**Epic:** `SYS-REF` — Cấu hình hệ thống & Dữ liệu nguồn
**Ngày thực hiện:** 03/11/2026
**Master Agent:** Master AI Agent Orchestrator (sub-agent phụ trách riêng phần báo cáo tài liệu)
**Môi trường:** Windows 10 (10.0.26300) · .NET 10 · SQL Server (local `ShdOneErpDb`) · Node/Vite

---

## 1. TỔNG QUAN & BASELINE AUDIT

- **Baseline trạng thái trước khi triển khai:** `MISSING`.
  - Không tồn tại bất kỳ bảng, entity, stored procedure, endpoint API hay UI nào cho địa lý trong `backend/`, `frontend/`, `database/`.
  - Party360 chỉ lưu `nationality`/`address` dưới dạng free-text, không có cơ chế tham chiếu địa lý có cấu trúc, không có lịch sử hiệu lực.
  - Bảng `System_MasterDataCatalogs` / `System_MasterDataItems` (đã có từ SYS-REF-01/02) **không** thể mở rộng để đáp ứng AC của SYS-REF-03 vì thiếu: (i) cấu trúc cây phân cấp tự tham chiếu, (ii) discriminator loại đơn vị, (iii) effective dating theo từng phiên bản tên, (iv) cơ chế nguồn/phiên bản, (v) import staging có lỗi theo dòng.
  - Bằng chứng baseline: `docs/implementation/student-dossier/reports/GATE-00/REPOSITORY_BASELINE_AUDIT.md:184` ghi "Phân cấp Địa lý Quốc gia/Tỉnh/Huyện/Xã (SYS-REF-03) … `MISSING`".
- **Mục tiêu hoàn thành:** Triển khai trọn vẹn vertical slice SYS-REF-03 từ CSDL (migration SQL viết tay) → Backend CQRS (EF Core Write-side + Stored Procedure Read-side) → Direct GBAC → API → UI quản trị, kèm kiểm thử tự động và bằng chứng chạy thật trên SQL Server thật.

## 2. PHẠM VI ĐÃ TRIỂN KHAI

| Tầng | Nội dung đã triển khai |
|---|---|
| **Database** | 6 bảng mới + 14 stored procedure + seed permission/feature registry, toàn bộ trong 1 migration viết tay `database/migrations/20261102_0018_GeographyHierarchySchemaAndSp.sql` (1075 dòng) |
| **Domain** | 6 entity trong `backend/ShdOneErp.Domain/Entities/System/GeographyEntities.cs` (359 dòng) với setter private, guard bất biến, method nghiệp vụ |
| **Infrastructure** | EF Core configuration (`GeographyConfigurations.cs`), đăng ký `DbSet` trong `ShdOneErpDbContext` + `IShdOneErpDbContext`, read-side `GeographyReadService.Sp.cs` (chỉ qua `ISpExecutor`), đăng ký DI |
| **Application** | Module `SystemGeography`: DTOs, 3 interface, 2 service (`GeographyWriteService` 713 dòng, `GeographyImportService` 679 dòng), 11 FluentValidation validator |
| **API** | 5 controller mới dưới prefix `/api/v1/system/geography`, tất cả action có `[Authorize(Policy = "Permission:system.geography.*")]` |
| **Frontend** | Feature folder `frontend/src/features/system-geography/` (12 file) + route `admin/geography` + menu sidebar |
| **Tests** | 5 file test mới: Domain (entity), Application (validation / write service / import service), Api (wiring). Tổng 111 test chuyên biệt SYS-REF-03 (đã chạy: `dotnet test --filter "FullyQualifiedName~Geography"` ⇒ 111/111 PASS); toàn bộ suite backend 328/328 PASS |
| **Scripts vận hành** | 2 script PowerShell tái sử dụng được, **không chứa secret**, đặt tại `database/scripts/apply-migration-manual.ps1` và `database/scripts/smoke-geography-sp.ps1` (chi tiết ở `02_CHANGED_FILES.md` mục 2) |

### 2.1. Tái sử dụng (không viết lại)

- Tái sử dụng `ApiControllerBase` / `ApiOk` / `ApiCreated` / `ApiError` / `FromResult` của API layer hiện có.
- Tái sử dụng `ISpExecutor` (Dapper) cho read-side; `IShdOneErpDbContext` (EF) cho write-side.
- Tái sử dụng `AuditSaveChangesInterceptor` hiện có để ghi `Audit_SystemLogs` — không tạo cơ chế audit mới.
- Tái sử dụng common components: `PageContainer`, `DataGrid`, `ListToolbar`, `Modal`/`SideDrawer`/`ConfirmDialog`, `Skeleton`, `EmptyState`, `Button`, `Can`.
- Tái sử dụng `RequireAuth` + `useAuthStore` cho route guard phía FE.

## 3. QUYẾT ĐỊNH PO ĐÃ ÁP DỤNG

| PO ID | Nội dung | Trạng thái áp dụng |
|---|---|---|
| **PO-005** | Nguồn và phiên bản địa giới | Quyết định phiên làm việc này: **không seed dữ liệu địa giới** — chỉ dựng schema + cơ chế `SourceName/SourceVersion/EffectivePeriod`, quản trị viên tự nhập qua UI. **PO-005 vẫn ghi `OPEN`** vì "nguồn chính thức được phê duyệt" chưa được PO chốt (xem `07_OPEN_ISSUES.md` ISSUE-003). |
| PO-001/002 | Chưa cần cho story này | Áp dụng gián tiếp: phân quyền Direct GBAC + scope `Global` của nhóm `ADMINISTRATORS` |
| PO-003 (đề xuất) | Đổi `Code` sau khi tham chiếu | **Đã áp dụng**: `Code` bất biến sau khi tạo (entity throw + validator + không có field `Code` trong request update) |
| PO-004 (đề xuất) | Không xóa giá trị đã dùng | **Đã áp dụng**: chỉ có `IsActive` (deactivate/activate), không có API hard-delete cho địa lý |

## 4. THAY ĐỔI KIẾN TRÚC & QUYẾT ĐỊNH THIẾT KẾ

### 4.1. Country là một `GeographyUnit` cấp gốc

Không tạo bảng `GeographyCountries` riêng. Quốc gia là một dòng trong `System_GeographyUnits` với `CountryId IS NULL` và `ParentUnitId IS NULL`, dùng một loại đơn vị có `ParentTypeId IS NULL` (cấp quốc gia).

- Lý do: một quốc gia cũng có thể bị đổi tên / sáp nhập và cần lịch sử hiệu lực như mọi đơn vị khác. Bảng riêng sẽ phải nhân đôi logic version, RowVersion, audit, import.
- Hệ quả: `Code` của quốc gia unique toàn hệ thống (filtered UQ `WHERE CountryId IS NULL`); `Code` của đơn vị con unique trong phạm vi quốc gia (filtered UQ `(CountryId, Code) WHERE CountryId IS NOT NULL`).

### 4.2. Loại đơn vị cấu hình được, không hardcode 3 cấp

`System_GeographyUnitTypes` là taxonomy cấp với self-FK `ParentTypeId`. Loại cấp quốc gia = loại có `ParentTypeId IS NULL`. Số cấp không giới hạn cứng 3; quản trị viên tự tạo loại và gắn `ParentTypeId`.

- `CK_System_GeographyUnitTypes_NoSelfParent` chặn tự làm cha.
- Vòng lặp trong taxonomy loại được kiểm tra ở tầng Application (`CYCLIC_HIERARCHY`).

### 4.3. Bảng version riêng cho lịch sử hiệu lực

`System_GeographyUnitVersions` lưu `(UnitId, VersionNo, Name, EffectiveFromUtc, EffectiveToUtc, SourceId, SourceVersion, ChangeType)`.

- Ràng buộc: `UQ(UnitId, VersionNo)`; filtered `UQ(UnitId) WHERE EffectiveToUtc IS NULL` ⇒ mỗi đơn vị có **đúng một** version hiện hành.
- `CK_System_GeographyUnitVersions_EffectiveRange`: `EffectiveToUtc IS NULL OR EffectiveToUtc > EffectiveFromUtc`.
- **Quy tắc bất di bất dịch:** đổi tên / sáp nhập **không sửa dòng cũ** — chỉ đóng version hiện hành (`EffectiveToUtc`) và tạo version mới (`VersionNo + 1`, `ChangeType = 'RENAME'` hoặc `'MERGE'`). Bản ghi `System_GeographyUnits` giữ nguyên `Id` ⇒ mọi tham chiếu lịch sử vẫn trỏ đúng.

### 4.4. Chống vòng lặp phân cấp (AC03)

Kiểm ở **hai** lớp:
- Database: `CK_System_GeographyUnits_NoSelfParent`, `CK_System_GeographyUnits_NoSelfCountry`, `CK_System_GeographyUnits_NoSelfMerge`.
- Application: `GeographyWriteService.DetectUnitCycleAsync` duyệt chuỗi `ParentUnitId` lên gốc; trả `CYCLIC_HIERARCHY` (HTTP 400) khi phát hiện, kể cả khi sáp nhập vào một hậu duệ của chính nó.

### 4.5. `Code` bất biến

- Entity `GeographyUnit` không có setter cho `Code` sau khi khởi tạo; test `GeographyUnit_CodeIsImmutable_AfterCreation` (Domain).
- DTO update (`UpdateGeographyUnitRequest`, `UpdateGeographyUnitTypeRequest`, `UpdateGeographySourceRequest`) **không có** trường `Code`.
- Trùng mã trong phạm vi ⇒ `DUPLICATE_CODE` (HTTP 409) ở tầng Application, kèm unique index ở CSDL.

### 4.6. Effective dating

Mọi phiên bản có `EffectiveFromUtc`/`EffectiveToUtc`. Các SP đọc được tham số `@AsOfDate` để trả về đúng trạng thái tại một thời điểm:
- `sp_System_Geography_Unit_GetPagedList(@AsOfDate)`,
- `sp_System_Geography_Unit_GetChildren(@AsOfDate)`,
- `sp_System_Geography_Unit_GetTree(@AsOfDate)`,
- `sp_System_Geography_Unit_ResolveAsOf(@UnitId, @AsOfDate)` — SP riêng để module khác (Party360) tra tên tại thời điểm ghi nhận hồ sơ.

### 4.7. Kiến trúc read/write split

```
Write-side (EF Core)                      Read-side (Stored Procedures)
GeographyWriteService  ──┐                ┌── sp_System_Geography_*
GeographyImportService ──┼── SQL Server ──┤
                         │                │
                    6 bảng System_*     14 SP, @TotalCount OUTPUT, whitelist sort
```

`GeographyReadService` **không** chứa `DbSet<>`, `Microsoft.EntityFrameworkCore`, `.ToListAsync(`, `.FirstOrDefaultAsync(`, `.AnyAsync(` — điều này được kiểm tra tự động bằng test `GeographyReadService_UsesOnlyStoredProcedures_NoEfLinq`.

## 5. BẢNG ĐỐI CHIẾU ACCEPTANCE CRITERIA

| AC | Nội dung | Kết quả | Bằng chứng | Ghi chú |
|:---:|---|:---:|---|---|
| **AC01** | Given chọn country/parent, When truy vấn đơn vị con, Then chỉ trả về đơn vị hợp lệ theo phiên bản | **PASS** | `sp_System_Geography_Unit_GetChildren` / `_GetTree` (migration:712, :772); smoke test SP (lần chạy có fixture seed, phiên làm việc trước): cây phân giải đúng `L0 VN → L1 HN → L2 BaDinh`; **smoke lại 03/11/2026 trên CSDL đã dọn sạch: `sp_System_Geography_Unit_GetTree` trả 0 dòng, không lỗi**; E2E live: GET `/units/{id}/children` và `/units/tree` → 200 | Truy vấn theo `@AsOfDate` chọn đúng version hiệu hành; lọc theo `CountryId`/`ParentUnitId` |
| **AC02** | Given đơn vị được sáp nhập/đổi tên, When cập nhật có hiệu lực, Then địa chỉ lịch sử không bị phá hủy | **PASS** | `sp_System_Geography_Unit_GetHistory` (migration:861); smoke test (lần chạy có fixture seed, phiên làm việc trước): history trả về `v1 closed` / `v2 RENAME`; **smoke lại 03/11/2026 trên CSDL đã dọn sạch: `sp_System_Geography_Unit_GetHistory` trả 0 dòng, `TotalCount=0`, không lỗi**; E2E live: rename → 2 version (v1 có `EffectiveToUtc`, v2 `RENAME`); test `UpdateUnit_Rename_ClosesCurrentVersionAndCreatesNewOne`, `MergeUnit_ClosesCurrentVersion_AndKeepsHistoricalAddress` | Bản ghi `System_GeographyUnits` không bị xóa; `Id` ổn định |
| **AC03** | Given parent tạo cycle, When lưu, Then backend từ chối | **PASS** | `GeographyWriteService.DetectUnitCycleAsync` (dòng 540, 631, 316); test `UpdateUnit_CyclicHierarchy_ReturnsCyclicHierarchy`, `MergeUnit_TargetIsDescendant_ReturnsCyclicHierarchy`, `UpdateUnitType_CyclicHierarchy_ReturnsCyclicHierarchy`; SMOKE: 4 ràng buộc CSDL bị SQL Server từ chối đúng (self-parent, duplicate country code, duplicate child code, duplicate open version) | Trả `CYCLIC_HIERARCHY` (HTTP 400) |
| **AC04** | Given import có duplicate/parent thiếu, When preview, Then báo lỗi theo dòng và không ghi dữ liệu sai | **PASS** | `GeographyImportService` (preview ghi staging `System_GeographyImportBatches/Rows`, **không** ghi `System_GeographyUnits`); test `PreviewAsync_DuplicateCodeInFile_ReportsErrorPerRow`, `PreviewAsync_MissingParent_ReportsErrorPerRow`, `PreviewAsync_UnknownUnitType_ReportsErrorPerRow`, `PreviewAsync_DoesNotWriteBusinessData`, `CommitAsync_BatchWithErrorRows_WritesNothing`; E2E live: preview → 200 (`total=1 create=1 errors=0`), commit → 200 `COMMITTED, createdCount=1` | Commit bị chặn nếu batch còn dòng lỗi |
| **AC05** | Given user không có quyền import, When gọi API, Then bị từ chối | **PASS** | `[Authorize(Policy = "Permission:system.geography.import")]` tại `GeographyImportsController` (Preview dòng 57, Commit dòng 99) + defense-in-depth `GeographyImportService` dòng 57 và 291 trả `FORBIDDEN`; test `PreviewAsync_WithoutImportPermission_ReturnsForbidden`, `CommitAsync_WithoutImportPermission_ReturnsForbidden`; E2E live: GET không token → 401; `sp_Identity_User_GetEffectivePermissions` trả đủ 3 quyền `system.geography.*` ở scope Global cho nhóm admin | Xem hạn chế còn lại ở `07_OPEN_ISSUES.md` (chưa verify E2E với user non-admin) |

> Lưu ý trung thực: AC05 được chứng minh bằng (a) unit test ở tầng service, (b) kiểm tra policy ở controller bằng reflection test, (c) E2E live xác nhận 401 khi không token. **Chưa** có E2E live bằng tài khoản non-admin hợp lệ (thiếu credential) → xem `07_OPEN_ISSUES.md` ISSUE-06.

## 6. BẢNG ĐỐI CHIẾU AC → TẦNG HIỆN THỰC

| AC | DB | Domain/EF | Application | API | Frontend | Test |
|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| AC01 | SP `GetChildren`, `GetTree`, `GetPagedList` | — | `IGeographyReadService` | `GET /units/{id}/children`, `GET /units/tree`, `GET /units` | Tab "Cây địa lý" + `GeographyTreeView` | SP smoke 14/14; E2E 200 |
| AC02 | Bảng `System_GeographyUnitVersions` + filtered UQ version hiện hành | `GeographyUnitVersion.Close()` | `GeographyWriteService.UpdateUnitAsync` / `MergeUnitAsync` | `PUT /units/{id}`, `POST /units/{id}/merge`, `GET /units/{id}/history` | `GeographyUnitHistoryDrawer` | 3 unit test + E2E rename 2 version |
| AC03 | 3 CHECK constraint | `GeographyUnit.ChangeParent` guard self | `DetectUnitCycleAsync` | — | — | 3 unit test + 4 vi phạm constraint bị SQL Server chặn |
| AC04 | 2 bảng staging `System_GeographyImport*` | `GeographyImportRow.SetAction` | `GeographyImportService` | `POST /imports/preview`, `POST /imports/{batchId}/commit` | `GeographyImportWizard` | 16 unit test import + E2E preview/commit |
| AC05 | Seed `Identity_Permissions` + `System_FeatureActionPermissions` | — | `HasPermissionAsync` fail-closed | `[Authorize(Policy=...)]` | `Can` + `RequireAuth` | 4 unit test quyền + E2E 401 |

## 7. CÔNG VIỆC CHƯA HOÀN THÀNH

| Hạng mục | Trạng thái | Lý do |
|---|---|---|
| Seed dữ liệu địa giới thực tế | **Không thực hiện (có chủ ý)** | Quyết định PO phiên này: PO-005 chưa chốt danh sách nguồn chính thức |
| Danh sách nguồn chính thức (PO-005) | **OPEN** | Cần PO chốt |
| Tích hợp Party360 sang bảng địa chỉ tham chiếu | **Ngoài phạm vi SYS-REF-03** | `Party_PartyContactMethods` chưa migrate; Party360 vẫn lưu `nationality`/`address` dạng free-text. Đã cung cấp `sp_System_Geography_Unit_ResolveAsOf` để tích hợp sau |
| Dark mode / i18n | **Không tồn tại trong hệ thống** | UI địa lý bám theo đúng convention của feature `system-reference-data` đã có |
| Kiểm thử tự động Frontend | **NOT_VERIFIED** | Repo không có test harness frontend (không có Vitest/Jest/Playwright), `package.json` không có script lint |
| SQL Server integration test tự động trong `ShdOneErp.Tests` | **NOT_VERIFIED** | Test project chỉ dùng EF In-Memory; đã thay bằng smoke test SP thủ công + E2E live |

## 8. KẾT LUẬN KỸ THUẬT

- Triển khai đầy đủ 5 AC với bằng chứng chạy thật trên SQL Server thật và API thật.
- **2 lỗi thật được phát hiện và sửa trong quá trình kiểm chứng** (chi tiết ở `03_TEST_EVIDENCE.md` mục 5): lỗi CTE recursive trong `sp_System_Geography_Unit_GetTree`, và lỗ hổng concurrency khi chỉ đổi tên.
- ~~Còn 1 vấn đề P1 **có sẵn từ trước, không do SYS-REF-03 gây ra**: `database/scripts/run-migrations.ps1` dừng ở migration `20261026_0008` do lệch checksum EOL~~ → **ĐÃ `CLOSED` ngày 04/11/2026** (ISSUE-001, P1, có sẵn từ trước và không do SYS-REF-03 gây ra): `database/scripts/run-migrations.ps1` từng dừng ở migration `20261026_0008` do lệch checksum EOL; thông điệp lỗi thực tế do script phát ra là `[LỖI CHECKSUM CHẶN ĐỨNG]` (không phải `[LOI CHECKSUM THAY DOI]` như ghi ở các phiên bản trước của báo cáo — đã sửa lại theo đúng chuỗi trong source). Đã re-baseline `__DbMigrationHistory.Checksum` sang SHA-256 canonical EOL/BOM-invariant + thêm `.gitattributes`; runner chạy thật **2 lần** ngày 04/11/2026: `Đã áp dụng: 0 | Bỏ qua (đã chạy): 19`, exit code 0, 19/19 checksum khớp canonical. Chi tiết: `07_OPEN_ISSUES.md` ISSUE-001 và `03_TEST_EVIDENCE.md` mục 10.
- Đã thực hiện **đợt kiểm chứng cuối (03/11/2026)** từ đầu: build, test, smoke SP, idempotency, quét secret toàn repo và dọn artifact tạm. Kết quả đo được nằm ở `03_TEST_EVIDENCE.md`; các con số trong báo cáo này đã được cập nhật theo số đo thực tế.
- Trạng thái đề xuất cho PO: **`READY_FOR_PO`** — không tự nghiệm thu.
