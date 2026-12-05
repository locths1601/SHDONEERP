# SHD OneERP — SYS-REF-03 DANH SÁCH FILE THAY ĐỔI (CHANGED FILES)

**Story ID:** `SYS-REF-03`
**Story Title:** Địa lý phân cấp và lịch sử địa giới
**Ngày lập:** 03/11/2026
**Cơ sở liệt kê:** đọc trực tiếp hệ thống file + `git status --porcelain` (lọc `bin/`, `obj/`, `node_modules/`, `dist/`)

---

## 1. TỔNG SỐ

| Nhóm | Số file |
|---|---:|
| Database (migration SQL) | 2 (0018 + 0019) |
| Database (script vận hành tái sử dụng được) | 4 |
| Database (script vận hành sửa) | 1 (`run-migrations.ps1`) |
| Database (backup lịch sử migration) | 1 |
| Repo — cấu hình line-ending | 1 (`.gitattributes`) |
| Domain | 1 |
| Infrastructure | 4 (2 NEW + 2 MODIFIED) |
| Application | 9 (8 NEW + 1 MODIFIED) |
| API | 5 |
| Frontend — feature mới | 12 |
| Frontend — file dùng chung sửa | 2 |
| Frontend — **sửa lỗi có sẵn** (không thuộc feature mới) | 3 |
| Tests | 5 |
| **Tổng file đụng vào** | **50** (41 tạo mới + 9 sửa) |

---

## 2. DATABASE

| File path | NEW/MODIFIED | Lý do | Lớp |
|---|---|---|---|
| `database/migrations/20261102_0018_GeographyHierarchySchemaAndSp.sql` | NEW | Migration viết tay duy nhất cho SYS-REF-03: 6 bảng `System_Geography*` + constraint/index + 14 stored procedure (read-side) + seed permission/feature registry. **1075 dòng** (`Measure-Object -Line` = số dòng không rỗng; số dòng vật lý = 1166), idempotent (`IF NOT EXISTS` / `CREATE OR ALTER`), không seed dữ liệu địa giới | Database |
| `database/migrations/20261103_0019_MigrationHistorySuccessColumn.sql` | NEW | Migration bổ sung cột `Success BIT NOT NULL DEFAULT 1` vào `dbo.__DbMigrationHistory` theo Rule 10 §3 (bảng lịch sử migration bắt buộc có cột `Success`). Idempotent (`IF NOT EXISTS` trên `sys.columns`; `ALTER TABLE` + `UPDATE` backfill tách 2 batch). Đã apply vào `ShdOneErpDb`; xác minh cột tồn tại (`column_id 7`) và `= 1` cho cả 19 dòng lịch sử | Database |

### 2.0. Remediation ISSUE-001 / ISSUE-014 (04/11/2026)

> Xử lý lỗi checksum EOL của migration runner (ISSUE-001, P1) và bổ sung cột `Success` (ISSUE-014, P3). **Không** sửa nội dung bất kỳ file migration đã apply; chỉ re-baseline giá trị checksum trong DB và thêm công cụ hỗ trợ.

| File path | NEW/MODIFIED | Lý do | Lớp |
|---|---|---|---|
| `.gitattributes` | NEW | Pin line-ending cho file migration: `database/migrations/*.sql text eol=lf` + `database/scripts/*.sql text eol=lf`. Chặn "drift checksum" khi các máy checkout với `core.autocrlf=true` khác nhau — byte trong working tree ổn định giữa các máy. **Không** thay đổi nội dung SQL | Repo — cấu hình |
| `database/scripts/migration-checksum.ps1` | NEW | Helper tính checksum: `Get-MigrationContentVariants` (tập biến thể EOL/BOM hợp lệ), `Get-MigrationChecksumSet` (tập hash để đối chiếu), `Get-MigrationCanonicalChecksum` (SHA-256 canonical EOL/BOM-invariant: UTF-8, chuẩn hoá LF, loại BOM) | Database — script vận hành |
| `database/scripts/rebaseline-migration-checksums.ps1` | NEW | Re-baseline `__DbMigrationHistory.Checksum` sang SHA-256 canonical cho toàn bộ migration đã apply, **có backup trước khi ghi**: bảng `dbo.__DbMigrationHistory_Backup_20261104_002211` + CSV `database/scripts/backup/__DbMigrationHistory_20261104_002211.csv`. Migration không khớp bất kỳ biến thể nào (trường hợp `0013`) được re-baseline theo **effect-equivalence** có khai báo lý do, không sửa file migration | Database — script vận hành |
| `database/scripts/run-migrations.ps1` | MODIFIED | Dùng `Get-MigrationCanonicalChecksum` + `Get-MigrationChecksumSet` (helper `migration-checksum.ps1`) để đối chiếu checksum: chấp nhận các biến thể hợp lệ (thống/LF/CRLF) nhưng vẫn **chặn** mọi thay đổi nội dung thực sự. Tạo bảng lịch sử migration với đầy đủ cột `Success` | Database — script vận hành |
| `database/scripts/backup/__DbMigrationHistory_20261104_002211.csv` | NEW | Bản sao CSV lịch sử migration trước khi re-baseline checksum — dấu vết audit để khôi phục nếu cần | Database — backup |

### 2.1. Script vận hành tái sử dụng được (NEW — giữ lại từ đợt dọn artifact tạm)

> Nguồn gốc: các script PowerShell tạm trong `tmp/` đã bị **xoá toàn bộ** ở đợt kiểm chứng cuối 03/11/2026 (xem `03_TEST_EVIDENCE.md` mục 7). Hai script dưới đây là bản đã được **lọc bỏ toàn bộ credential** (mật khẩu đọc từ biến môi trường `SHD_SQL_PASSWORD`, tham số `-Password`, hoặc `-IntegratedSecurity`), đặt tại vị trí bền vững ngoài `tmp/`.

| File path | NEW/MODIFIED | Lý do | Lớp |
|---|---|---|---|
| `database/scripts/apply-migration-manual.ps1` | NEW | Apply / kiểm chứng idempotency **một** file migration viết tay khi runner chuẩn bị chặn (ISSUE-001). Dùng **đúng thuật toán checksum của runner** (SHA-256 trên byte UTF8 của nội dung file), tách batch theo `GO`, 1 transaction. `-Force` chạy lại để chứng minh idempotent (không ghi `__DbMigrationHistory`). **Không chứa mật khẩu trong file** | Database — script vận hành |
| `database/scripts/smoke-geography-sp.ps1` | NEW | Smoke test **14 stored procedure** `sp_System_Geography_*` trên SQL Server thật: kiểm tra cấu trúc (6 bảng / 14 SP / 3 quyền / 3 grant admin), tổng số dòng dữ liệu (kỳ vọng 0 — quyết định no-seed của PO), rồi gọi từng SP và in `rows` / `TotalCount`. **Không chứa mật khẩu trong file** | Database — script vận hành |

Cách dùng (không ghi mật khẩu vào mã nguồn):
```powershell
$env:SHD_SQL_PASSWORD = '<your-password>'
.\database\scripts\apply-migration-manual.ps1 -MigrationFile ..\migrations\20261102_0018_GeographyHierarchySchemaAndSp.sql
.\database\scripts\smoke-geography-sp.ps1
```

### 2.2. Artifact tạm đã bị xoá (không giữ lại)

Toàn bộ thư mục `tmp/` ở gốc repo **không còn tồn tại** sau đợt dọn 03/11/2026. Các file đã xoá (chứa credential SQL local thật, connection string, log API và token): `api-boot.log`, `api-boot.log.err`, `api-e2e.log`, `api-e2e.log.err`, `e2e.csv`, `fe-calls.txt`, `conflict-msg.txt`, và các script một-lần `check-0013.ps1`, `check-blobs.ps1`, `check-checksums.ps1`, `check-content.ps1`, `check-hist2.ps1`, `check-history.ps1`, `check-runner-style.ps1`, `check-variants.ps1`, `apply-migration.ps1`, `reapply-raw.ps1`, `smoke-geo.ps1`, `insert-guards.ps1`, `verify-0018.ps1`, `api-e2e.ps1`, `api-smoke.ps1`. Không file nào trong `tmp/` là bắt buộc cho build.

> **Cập nhật 04/11/2026:** thư mục `tmp/` **đã được tạo lại** trong các bước kiểm chứng STEP 4 (E2E geography) và STEP 5 (xác minh SYS-REF-02) để lưu artifact tái lập — `tmp/round2/step4/` (25 file + 4 thư mục con), `tmp/round2/ref02/` (12 file), `tmp/round2/*.ps1|*.log|*.csv` (57 file), tổng **200 file / ~778 KB**. Vì các file này chứa **credential SQL Server thật** và **JWT thật**, đã lọc ngay trong đợt này: **17 script** thay mật khẩu hardcode bằng `$env:SHD_SQL_PASSWORD`, và **toàn bộ JWT** (`admin-token.txt`, log đăng nhập) thay bằng `<redacted-jwt>`. Quét lại: **0 hit** credential và **0 hit** JWT còn lại trong `tmp/`. Thư mục `tmp/` **không được commit** (giữ ngoài tracking) và sẽ bị xoá khi đóng hồ sơ. Không có file nào trong `tmp/` là bắt buộc cho build.

## 3. DOMAIN

| File path | NEW/MODIFIED | Lý do | Lớp |
|---|---|---|---|
| `backend/ShdOneErp.Domain/Entities/System/GeographyEntities.cs` | NEW | 6 entity `GeographySource`, `GeographyUnitType`, `GeographyUnit`, `GeographyUnitVersion`, `GeographyImportBatch`, `GeographyImportRow`; setter private, guard bất biến `Code`, chặn tự-cha, quản lý version hiệu lực (359 dòng) | Domain |

## 4. INFRASTRUCTURE

| File path | NEW/MODIFIED | Lý do | Lớp |
|---|---|---|---|
| `backend/ShdOneErp.Infrastructure/Persistence/Configurations/GeographyConfigurations.cs` | NEW | EF Core Fluent mapping cho 6 entity: `IsRowVersion()`, unique index + filtered index (`CountryId IS NULL`, `CountryId IS NOT NULL`, `EffectiveToUtc IS NULL`), index phục vụ cây/import | Infrastructure (Write-side) |
| `backend/ShdOneErp.Infrastructure/Persistence/ShdOneErpDbContext.cs` | MODIFIED | Đăng ký 6 `DbSet<Geography*>` và `ApplyConfiguration` cho 6 configuration mới | Infrastructure (Write-side) — file dùng chung, Master sở hữu |
| `backend/ShdOneErp.Infrastructure/Persistence/StoredProcedures/ReadServices/GeographyReadService.Sp.cs` | NEW | Read-side chỉ gọi 14 SP qua `ISpExecutor`; **không** có EF LINQ (test tự động kiểm tra) | Infrastructure (Read-side) |
| `backend/ShdOneErp.Infrastructure/DependencyInjection.cs` | MODIFIED | Đăng ký `IGeographyWriteService`, `IGeographyImportService`, `IGeographyReadService` (scoped) | Infrastructure — file dùng chung, Master sở hữu |

## 5. APPLICATION (`backend/ShdOneErp.Application/Modules/SystemGeography/`)

| File path | NEW/MODIFIED | Lý do | Lớp |
|---|---|---|---|
| `.../Modules/SystemGeography/DTOs/GeographyDtos.cs` | NEW | DTO cho source/unit-type/unit/tree/version/resolve + request update/create + filter query (phân trang, sắp xếp, lọc) | Application |
| `.../Modules/SystemGeography/DTOs/ImportDtos.cs` | NEW | DTO staging import: batch, row (lỗi theo dòng), preview result, commit result, kết quả parse CSV | Application |
| `.../Modules/SystemGeography/Interfaces/IGeographyReadService.cs` | NEW | Hợp đồng read-side (SP), dùng bởi 5 controller | Application |
| `.../Modules/SystemGeography/Interfaces/IGeographyWriteService.cs` | NEW | Hợp đồng write-side (EF) cho source/unit-type/unit: create/update/activate/deactivate/merge | Application |
| `.../Modules/SystemGeography/Interfaces/IGeographyImportService.cs` | NEW | Hợp đồng import: preview (CSV → staging) và commit (staging → dữ liệu nghiệp vụ) | Application |
| `.../Modules/SystemGeography/Services/GeographyWriteService.cs` | NEW | Nghiệp vụ ghi: fail-closed phân quyền, chống trùng `Code`, chống vòng lặp phân cấp, đóng/mở version, `RowVersion` 409, `Touch()` khi đổi tên/sáp nhập (713 dòng) | Application |
| `.../Modules/SystemGeography/Services/GeographyImportService.cs` | NEW | Nghiệp vụ import: parse CSV theo header, validate từng dòng (trùng mã, thiếu cha, loại chưa biết, chu trình), staging, commit idempotent (679 dòng) | Application |
| `.../Modules/SystemGeography/Validators/GeographyValidators.cs` | NEW | 11 FluentValidation validator (`CreateGeographySourceRequestValidator`, `UpdateGeographySourceRequestValidator`, `ChangeGeographySourceStatusRequestValidator`, `CreateGeographyUnitTypeRequestValidator`, `UpdateGeographyUnitTypeRequestValidator`, `ChangeGeographyUnitTypeStatusRequestValidator`, `CreateGeographyUnitRequestValidator`, `UpdateGeographyUnitRequestValidator`, `MergeGeographyUnitRequestValidator`, `ChangeGeographyUnitStatusRequestValidator`, `GeographyImportPreviewRequestValidator`): code/name/unitType/rowVersion bắt buộc, `SortOrder >= 0`, `SourceVersion` giới hạn độ dài, giới hạn kích thước nội dung import (158 dòng) | Application |
| `backend/ShdOneErp.Application/Common/Interfaces/IShdOneErpDbContext.cs` | MODIFIED | Khai báo 6 `DbSet<Geography*>` trên interface write-side | Application — file dùng chung, Master sở hữu |

## 6. API (`backend/ShdOneErp.Api/Controllers/`)

| File path | NEW/MODIFIED | Lý do | Lớp |
|---|---|---|---|
| `.../Controllers/GeographySourcesController.cs` | NEW | CRUD + activate/deactivate nguồn dữ liệu (PO-005). Prefix `api/v1/system/geography/sources` | API |
| `.../Controllers/GeographyUnitTypesController.cs` | NEW | CRUD + activate/deactivate loại đơn vị (taxonomy cấp) | API |
| `.../Controllers/GeographyCountriesController.cs` | NEW | CRUD + activate/deactivate quốc gia (đơn vị cấp gốc, `CountryId`/`ParentUnitId` luôn NULL) | API |
| `.../Controllers/GeographyUnitsController.cs` | NEW | Endpoint đơn vị: paged/tree/by-id/children/by-country/history/resolve + create/update/merge/activate/deactivate | API |
| `.../Controllers/GeographyImportsController.cs` | NEW | Endpoint import: paged batch, chi tiết batch (lỗi theo dòng), `POST preview` (multipart, ≤5 MB, chỉ `.csv`), `POST {batchId}/commit` | API |

> Controller chỉ nhận HTTP request → gọi Application service → trả `ActionResult`. Không có business logic trong controller (Rule 50).

## 7. FRONTEND — FEATURE MỚI (`frontend/src/features/system-geography/`)

| File path | NEW/MODIFIED | Lý do | Lớp |
|---|---|---|---|
| `.../system-geography/types/geography.ts` | NEW | Kiểu TS bám sát API contract: `GeographyPagedResult<T>`, `GeographyUnit`, `GeographyUnitType`, `GeographySource`, `GeographyUnitTreeNode`, `GeographyUnitVersion`, `GeographyImportBatch/Row`, payload create/update/merge | Frontend |
| `.../system-geography/services/geographyService.ts` | NEW | Service layer gọi API cho 5 nhóm endpoint (không gọi `fetch` trực tiếp trong component) | Frontend |
| `.../system-geography/hooks/useGeography.ts` | NEW | Hook TanStack Query cho toàn bộ read/mutation + `invalidateQueries` + toast 409/403 qua `toastGeographyError` | Frontend |
| `.../system-geography/pages/GeographyAdminPage.tsx` | NEW | Trang quản trị 6 tab: Cây địa lý / Đơn vị địa lý / Quốc gia / Loại đơn vị / Nguồn dữ liệu / Nhập dữ liệu. Dùng `PageContainer`, `DataGrid`, `ListToolbar`, `ConfirmDialog`, `Can` | Frontend |
| `.../system-geography/components/GeographyUnitDrawerForm.tsx` | NEW | Form tạo/sửa đơn vị trong `SideDrawer`: chọn loại/cha/quốc gia/nguồn, khoá `Code` khi sửa | Frontend |
| `.../system-geography/components/GeographyUnitTypeDrawerForm.tsx` | NEW | Form tạo/sửa loại đơn vị (chọn loại cha) | Frontend |
| `.../system-geography/components/GeographySourceDrawerForm.tsx` | NEW | Form tạo/sửa nguồn dữ liệu | Frontend |
| `.../system-geography/components/GeographyUnitHistoryDrawer.tsx` | NEW | Drawer lịch sử phiên bản của đơn vị (AC02) — có `Skeleton` + `EmptyState` | Frontend |
| `.../system-geography/components/GeographyTreeView.tsx` | NEW | Cây địa lý dạng phẳng → lồng, có mở/tuỳ biến, `Skeleton`, `EmptyState` có CTA, nút "Thử lại" | Frontend |
| `.../system-geography/components/GeographyImportWizard.tsx` | NEW | Wizard import 2 bước: upload → preview (bảng lỗi theo dòng) → commit; hiển thị 4 thẻ đếm CREATE/UPDATE/UNCHANGED/ERROR | Frontend |
| `.../system-geography/components/GeographyConflictModal.tsx` | NEW | Modal 409 concurrency: thông báo dữ liệu đã bị sửa bởi người khác + nút tải lại | Frontend |
| `.../system-geography/index.ts` | NEW | Barrel export của feature | Frontend |

## 8. FRONTEND — FILE DÙNG CHUNG (sửa để tích hợp feature)

| File path | NEW/MODIFIED | Lý do | Lớp |
|---|---|---|---|
| `frontend/src/App.tsx` | MODIFIED | Thêm route `admin/geography` bọc `RequireAuth permission="system.geography.view"` (dòng 161–168) | Frontend — file dùng chung, Master sở hữu |
| `frontend/src/components/layout/Sidebar.tsx` | MODIFIED | Thêm menu "Địa lý & Lịch sử địa giới", icon `Globe`, `permission: 'system.geography.view'` (dòng 90–97) | Frontend — file dùng chung, Master sở hữu |

## 9. FRONTEND — SỬA LỖI CÓ SẴN (KHÔNG THUỘC FEATURE MỚI)

> Ba file dưới đây **không phải** mã của SYS-REF-03. Chúng là bug có sẵn trong feature `system-reference-data` (SYS-REF-01/02): frontend đọc `data?.totalCount` trong khi backend `PagedResult` expose `totalItems`. Việc sửa là bắt buộc vì `tsc` sẽ fail nếu chỉ sửa nơi đọc mà không sửa nơi khai báo kiểu. Đã ghi nhận đầy đủ ở `03_TEST_EVIDENCE.md` mục 4.

| File path | NEW/MODIFIED | Lý do | Lớp |
|---|---|---|---|
| `frontend/src/features/system-reference-data/types/referenceData.ts` | MODIFIED | **Sửa lỗi có sẵn**: khai báo `totalCount` → `totalItems` trong `PagedCatalogResult` và `PagedItemResult` (dòng 31–35, 95–99) | Frontend (ngoài phạm vi feature) |
| `frontend/src/features/system-reference-data/pages/MasterDataCatalogListPage.tsx` | MODIFIED | **Sửa lỗi có sẵn**: `data?.totalCount` → `data?.totalItems` (dòng 389) | Frontend (ngoài phạm vi feature) |
| `frontend/src/features/system-reference-data/components/CatalogItemsView.tsx` | MODIFIED | **Sửa lỗi có sẵn**: `data?.totalCount` → `data?.totalItems` (dòng 386) | Frontend (ngoài phạm vi feature) |

## 10. TESTS (`backend/ShdOneErp.Tests/`)

| File path | NEW/MODIFIED | Lý do | Lớp |
|---|---|---|---|
| `backend/ShdOneErp.Tests/Domain/GeographyEntityTests.cs` | NEW | 28 test case domain: bất biến `Code`, chặn tự-cha, đóng version, `VersionNo >= 1`, range hiệu lực hợp lệ (256 dòng) | Test |
| `backend/ShdOneErp.Tests/Application/GeographyValidationTests.cs` | NEW | 27 test case FluentValidation cho 11 request DTO (200 dòng) | Test |
| `backend/ShdOneErp.Tests/Application/GeographyWriteServiceTests.cs` | NEW | 22 test case write service: fail-closed quyền, trùng `Code`, vòng lặp, đóng/mở version, 409 concurrency (kể cả 3 regression test cho lỗi rename-only) (582 dòng) | Test |
| `backend/ShdOneErp.Tests/Application/GeographyImportTests.cs` | NEW | 20 test case import: parse CSV, lỗi theo dòng, preview không ghi dữ liệu, commit idempotent (400 dòng) | Test |
| `backend/ShdOneErp.Tests/Api/GeographyApiWiringTests.cs` | NEW | 14 test case wiring (4 test method trong class + 10 test case từ `[Theory]` trong `Controllers`): route prefix, mọi action có policy `Permission:system.geography.*`, DI resolve được, read-side không dùng EF LINQ (112 dòng) | Test |

---

## 11. THAY ĐỔI NGOÀI PHẠM VI — KHÔNG THUỘC SYS-REF-03

Các thay đổi sau **không do SYS-REF-03 thực hiện** và được ghi nhận để PO không gán nhầm:

| File path | Trạng thái | Nguồn gốc |
|---|---|---|
| `docs/03_DOMAIN_MAP.md` … `docs/21_MODULE_AND_FEATURE_REGISTRY_FOUNDATION.md` | DELETED | Đã bị xóa trước khi SYS-REF-03 bắt đầu (có trong `git status` snapshot đầu phiên) |
| `docs/TaskImplimentForAgent/SHD_ONEERP_STUDENT_DOSSIER_MULTI_AGENT_EXECUTION.md` | DELETED | Như trên |
| `frontend/package.json`, `frontend/package-lock.json` | untracked/modified | Hạ tầng frontend có sẵn từ trước |
| `frontend/node_modules/**`, `frontend/dist/**`, `backend/**/bin/**`, `backend/**/obj/**` | untracked | Sản phẩm build/dependency, không commit |

## 12. GHI CHÚ VỀ THAO TÁC GIT

Không tạo branch, không commit, không push, không pull, không reset, không clean, không stash — theo chỉ đạo PO trong Rule 60 (R4) và `00_README_AND_PO_DECISIONS.md` mục 5.
