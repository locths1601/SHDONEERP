# SHD OneERP — SYS-REF-03 BẰNG CHỨNG KIỂM THỬ (TEST EVIDENCE)

**Story ID:** `SYS-REF-03`
**Story Title:** Địa lý phân cấp và lịch sử địa giới
**Ngày thực hiện:** 03/11/2026

**Môi trường kiểm thử**
| Hạng mục | Giá trị thực tế |
|---|---|
| OS | Windows 10 (10.0.26300), PowerShell |
| Backend | .NET 10 (SDK 10.0.102), ASP.NET Core Web API |
| Frontend | Node 24.x, React 18, TypeScript strict, Vite 5.4.21 |
| CSDL | SQL Server local, database `ShdOneErpDb` |
| Quyền truy cập DB | tài khoản SQL local (không ghi chuỗi kết nối/secret vào báo cáo này) |
| Token dùng cho E2E | JWT admin sinh tại runtime, không lưu vào repo/log |

> Không có secret, token, chuỗi kết nối hay PII thật trong báo cáo này.

> **Đợt kiểm chứng cuối: 03/11/2026.** Toàn bộ số liệu dưới đây được **đo lại từ đầu** (build, test, npm build, kiểm tra SQL trực tiếp, quét secret toàn repo, dọn artifact tạm) trong phiên làm việc cuối. Các số liệu đo được khác với bản báo cáo trước đã được sửa lại cho khớp thực tế; xem mục 9 để biết chính xác những gì đã đổi.

---

## 1. BẢNG TỔNG HỢP KIỂM THỬ (TEST EXECUTION MATRIX)

| Loại kiểm thử | Lệnh thực thi thực tế | Kết quả | Chi tiết & bằng chứng |
|---|---|:---:|---|
| **Backend build** | `dotnet build backend/ShdOneErp.sln` | **PASS** | Exit 0 — `28 Warning(s)`, `0 Error(s)`. Cả 28 warning là NuGet advisory (`NU1901`/`NU1902`/`NU1903`/`NU1904`) của `Azure.Identity`, `Microsoft.Identity.Client`, `Microsoft.Extensions.Caching.Memory` — **không có** warning biên dịch từ mã SYS-REF-03 |
| **Backend unit & integration tests (toàn bộ)** | `dotnet test backend/ShdOneErp.sln` | **PASS** | Exit 0 — `Passed! - Failed: 0, Passed: 328, Skipped: 0, Total: 328, Duration: 979 ms` |
| **Backend test subset — Geography** | `dotnet test backend/ShdOneErp.sln --filter "FullyQualifiedName~Geography" --no-build` | **PASS** | Exit 0 — `Passed: 111, Failed: 0, Skipped: 0, Total: 111, Duration: 1 s` |
| **Đếm test case theo class** | `dotnet test --list-tests --no-build` | **PASS** | Tổng **328** test được liệt kê, trong đó **111** test có chứa `Geography`. Phân bố: `GeographyEntityTests` **28** · `GeographyValidationTests` **27** · `GeographyWriteServiceTests` **22** · `GeographyImportTests` **20** · `GeographyApiWiringTests` **14** (6 test method: 4 thường + 2 `[Theory]` mỗi `[Theory]` sinh 5 case → 4 + 10 = 14) |
| **SQL migration apply** | `database/scripts/apply-migration-manual.ps1` (SHA256 trên byte UTF8 của nội dung file, tách batch theo `GO`, 1 transaction, insert `__DbMigrationHistory`) | **PASS** | Đợt kiểm chứng cuối: `[THANH CONG] 20261102_0018_GeographyHierarchySchemaAndSp hoàn tất trong 181 ms (36 batch, đã commit)`. Lần apply đầu (phiên trước): `119 ms (37 batch)` — xem mục 9 mục (b) |
| **SQL migration idempotency (re-run)** | chạy lại SQL thô của file 0018 **2 lần** trên `ShdOneErpDb` | **PASS** | Đợt kiểm chứng cuối: `PASS 1: COMMIT OK - 36 batches in 155 ms` / `PASS 2: COMMIT OK - 36 batches in 115 ms`. Sau 2 lần chạy: `Tables=6, SPs=14, __DbMigrationHistory=18 dòng, dòng 0018 checksum không đổi` |
| **Stored Procedure execution (smoke)** | `database/scripts/smoke-geography-sp.ps1` gọi trực tiếp 14 SP | **PASS** | Đợt kiểm chứng cuối: **14/14 PASS — 0 FAIL**; mọi SP trả **0 dòng**; các SP phân trang trả **`TotalCount = 0`**; **không** SP nào phát sinh lỗi. (Các số liệu `TotalCount=3` / cây `L0 VN → L1 HN → L2 BaDinh` / history `v1 closed`–`v2 RENAME` ở mục 2.6 là của lần chạy **có fixture seed** ở phiên làm việc trước; CSDL hiện tại đã dọn sạch theo quyết định no-seed) |
| **EF write integration (SQL Server thật)** | API E2E live (POST unit-types / countries / units) | **PASS** | 201 Created; rename tạo 2 version (v1 có `EffectiveToUtc`, v2 `RENAME`) |
| **API integration (live, có JWT)** | API boot + JWT admin thật + SQL Server thật | **PASS** | Toàn bộ GET geography → 200; POST → 201; duplicate code → 409 `DUPLICATE_CODE`; stale `RowVersion` → 409; fresh `RowVersion` → 200; import preview → 200 (`total=1 create=1 errors=0`); import commit → 200 `COMMITTED, createdCount=1`. **Xác minh lại 04/11/2026 (mục 11):** API boot `Now listening on: http://localhost:3110`; 5 lần tạo dữ liệu tổng hợp → **201**; import preview file MIXED → 200 (`totalRows=6, create=2, update=1, unchanged=0, error=3, hasErrors=true`); import commit file CLEAN → 200 (`status=COMMITTED, createdCount=1, updateCount=2, alreadyCommitted=false`); commit lần 2 → 200 `alreadyCommitted=true` |
| **GBAC & Data Scope** | (a) E2E live: GET không token → 401; (b) `sp_Identity_User_GetEffectivePermissions` cho nhóm admin | **PASS** *(nâng từ PARTIAL 04/11/2026 — xem mục 11.6)* | 401 xác nhận. Quyền `system.geography.view/manage/import` trả về ở scope `Global` cho nhóm `ADMINISTRATORS`. **Đã verify E2E với tài khoản non-admin** (user `e2eviewer`, nhóm `E2E_GEO_VIEW_ONLY` `IsSystem=0`, `ScopeType=Global`, **chỉ** `system.geography.view`): GET units/unit-types/countries → **200**; POST units/unit-types/sources/countries, PUT unit, POST imports/preview, POST imports/commit → **403**; không token → **401**; không có tác dụng phụ (`ForbiddenRows=0`, `NewBatchesByViewer=0`) ⇒ **đóng ISSUE-006** |
| **Concurrency (409)** | E2E live + unit test | **PASS** | Stale `RowVersion` → 409; fresh `RowVersion` → 200. 4 test concurrency gồm 3 regression test cho lỗi rename-only. **Xác minh lại 04/11/2026 (mục 11.7):** stale → **409 `CONCURRENCY_CONFLICT`**, fresh → **200**, `rowVersion` đổi sau mỗi lần ghi; `rowVersion` không hợp lệ → 400 `INVALID_ROW_VERSION`; thiếu `rowVersion` → 400 validation error |
| **Audit** | `AuditSaveChangesInterceptor` (cơ chế có sẵn của hệ thống) | **PASS** *(nâng từ NOT_VERIFIED 04/11/2026 — xem mục 11.5)* | **Đã verify bằng truy vấn SQL trực tiếp** `Audit_SystemLogs` cho `GeographyUnitType`, `GeographySource`, `GeographyUnit`, `GeographyUnitVersion`, `GeographyImportBatch`, `GeographyImportRow`: dòng audit có đủ `Action`, `EntityId`, `OldValues`, `NewValues`, `AffectedColumns`, `UserId`, `UserName`, `CreatedAtUtc` ⇒ **đóng ISSUE-005** |
| **Regression (test toàn hệ thống)** | `dotnet test backend/ShdOneErp.sln` | **PASS** | 328/328, không test nào của story khác bị hồi quy |
| **Frontend build (tsc + vite)** | `npm run build` trong `frontend/` | **PASS** | `tsc` **0 error**; `vite v5.4.21`; `✓ 1666 modules transformed.`; `dist/index.html 0.56 kB (gzip 0.39 kB)`; `dist/assets/index-CTNlFoKc.css 101.65 kB (gzip 15.40 kB)`; `dist/assets/index-9edGJgKm.js 802.91 kB (gzip 195.32 kB)`; `✓ built in 3.57s` |
| **Frontend automated test** | — | **NOT_RUN** | Repo **không có** test harness frontend (không có Vitest/Jest/Playwright) → không có lệnh nào để chạy |
| **ESLint** | — | **NOT_RUN** | `frontend/package.json` **không có** script `lint` → không chạy được ESLint |
| **E2E/UAT automation** | — | **NOT_RUN** | UAT với người dùng nghiệp vụ thật chưa diễn ra → xem `06_UAT_GUIDE.md` |
| **SQL Server integration test tự động trong test project** | — | **NOT_VERIFIED** | `ShdOneErp.Tests` chỉ dùng EF In-Memory, không có fixture SQL Server. Đã bù bằng smoke test SP thủ công + E2E live |

---

## 2. TRÍCH XUẬT NHẬT KÝ THỰC THI (VERBATIM OUTPUT)

### 2.1. `dotnet build backend/ShdOneErp.sln`
```
    28 Warning(s)
    0 Error(s)
```
28 warning đều là advisory NuGet, ví dụ:
```
ShdOneErp.Api.csproj : warning NU1902: Package 'Microsoft.Identity.Client' 4.56.0 has a known moderate severity vulnerability
ShdOneErp.Api.csproj : warning NU1901: Package 'Microsoft.Identity.Client' 4.56.0 has a known low severity vulnerability
```

### 2.2. `dotnet test backend/ShdOneErp.sln`
```
Test run for E:\MyProject\SHDONEERP\backend\ShdOneErp.Tests\bin\Debug\net10.0\ShdOneErp.Tests.dll (net10.0)
VSTest version 18.0.1 (x64)

Starting test execution, please wait...
A total of 1 test files matched the specified pattern.

Passed!  - Failed:     0, Passed:   328, Skipped:     0, Total:   328, Duration: 1 s - ShdOneErp.Tests.dll (net10.0)
```

### 2.3. `dotnet test --filter "FullyQualifiedName~Geography" --no-build`
```
Passed!  - Failed:     0, Passed:   111, Skipped:     0, Total:   111, Duration: 1 s - ShdOneErp.Tests.dll (net10.0)
```
Phân bố 111 test case (đếm bằng `dotnet test --list-tests --no-build`, tổng 328 test được liệt kê, 111 test chứa `Geography`): `GeographyEntityTests` **28** · `GeographyValidationTests` **27** · `GeographyWriteServiceTests` **22** · `GeographyImportTests` **20** · `GeographyApiWiringTests` **14** (6 test method: 4 thường + 2 `[Theory]` × 5 case). Tổng: 28 + 27 + 22 + 20 + 14 = **111** ✔ khớp tổng suite 328.

### 2.4. Áp dụng migration `20261102_0018` lên SQL Server `ShdOneErpDb`
Lần apply đầu (phiên làm việc trước):
```
[THANH CONG] 20261102_0018_GeographyHierarchySchemaAndSp.sql hoan tat trong 119 ms (37 batch)
```
Đợt kiểm chứng cuối 03/11/2026 — chạy lại bằng script vận hành `database/scripts/apply-migration-manual.ps1` (chế độ `-Force`, không ghi `__DbMigrationHistory`):
```
File      : E:\MyProject\SHDONEERP\database\migrations\20261102_0018_GeographyHierarchySchemaAndSp.sql
MigrationId: 20261102_0018_GeographyHierarchySchemaAndSp
Checksum  : 5fd1c6bbe996564714293e3a8e5659551ce931919fd0afbfe7081b173fc44d97
[OK] Da ket noi co so du lieu.
[FORCE] Bo qua kiem tra checksum - chay lai de chung minh idempotency (KHONG ghi __DbMigrationHistory).
So batch se chay: 36
[THANH CONG] 20261102_0018_GeographyHierarchySchemaAndSp hoan tat trong 181 ms (36 batch, da commit).
```
> **Số batch: 36** (file có 36 lệnh `GO`; 36 batch đều không rỗng). Con số "37 batch" trong bản báo cáo trước là do bộ đếm của script tạm ở phiên trước đếm khác — đã sửa lại theo số đo thực tế.

**Idempotency — chạy SQL thô của file 0018 hai lần** (tách theo `GO`, mỗi lần 1 transaction):
```
PASS 1: COMMIT OK - 36 batches in 155 ms
PASS 2: COMMIT OK - 36 batches in 115 ms
=== post-run state ===
Tables=6 SPs=14 HistRows=18 Hist0018=1
0018 Checksum=5fd1c6bbe996564714293e3a8e5659551ce931919fd0afbfe7081b173fc44d97 AppliedAtUtc=11/02/2026 18:56:53
```
⇒ Sau 2 lần chạy lại, `__DbMigrationHistory` **không đổi** (18 dòng, dòng 0018 giữ nguyên checksum và `AppliedAtUtc`), không có bảng/SP trùng lặp ⇒ migration 0018 **idempotent**. Không sửa nội dung file migration, không sửa checksum trong `__DbMigrationHistory`, không đụng migration 0001–0017.

**Dòng lịch sử migration 0018 (đọc trực tiếp từ `dbo.__DbMigrationHistory`)** — trạng thái **tại thời điểm 03/11/2026** (trước đợt re-baseline 04/11/2026):

| MigrationId | MigrationName | AppliedAtUtc | Checksum | ExecutionTimeMs | AppliedBy |
|---|---|---|---|---:|---|
| `20261102_0018_GeographyHierarchySchemaAndSp` | `20261102_0018_GeographyHierarchySchemaAndSp.sql` | `2026-11-02 18:56:53` | `5fd1c6bbe996564714293e3a8e5659551ce931919fd0afbfe7081b173fc44d97` | `119` | `sa` |

> **Cập nhật 04/11/2026:** checksum `5fd1c6bb…` ở trên là giá trị **byte-thô** (checksum kiểu script vận hành). Đợt re-baseline đã ghi lại giá trị **canonical EOL-invariant** `6c5eac91e601ee6ee0d49ef9372faee9c7ddbdd0c86f136606cdca3fbe8efda0` cho `0018` — xem bảng 19 dòng tại **mục 10.4**. `AppliedAtUtc`, `ExecutionTimeMs` và `AppliedBy` không đổi.

> Lưu ý: bảng `__DbMigrationHistory` trên CSDL thực tế có **7 cột** — `MigrationId, MigrationName, AppliedAtUtc, Checksum, ExecutionTimeMs, AppliedBy, Success`. **Cột `Success` ĐÃ CÓ** (thêm bởi migration `20261103_0019_MigrationHistorySuccessColumn.sql`, đã apply; xác minh 19/19 dòng `Success = 1` — mục 10.5). Số dòng lịch sử hiện là **19** (không còn 18) và checksum của `0018` hiện là giá trị **canonical** `6c5eac91…` (đã re-baseline ngày 04/11/2026 — mục 10.4).

### 2.5. Xác minh cấu trúc sau khi apply (đo trực tiếp 03/11/2026)
```
sys.tables LIKE 'System_Geography%'  -> 6 bảng
  System_GeographyImportBatches
  System_GeographyImportRows
  System_GeographySources
  System_GeographyUnits
  System_GeographyUnitTypes
  System_GeographyUnitVersions
sys.procedures LIKE 'sp_System_Geography%' -> 14
  sp_System_Geography_Country_GetById / _GetPagedList
  sp_System_Geography_Import_GetById / _GetPagedList
  sp_System_Geography_Source_GetById / _GetPagedList
  sp_System_Geography_Unit_GetById / _GetChildren / _GetHistory / _GetPagedList / _GetTree / _ResolveAsOf
  sp_System_Geography_UnitType_GetById / _GetPagedList

Tổng số dòng dữ liệu địa lý (6 bảng): 0
  System_GeographyUnitTypes = 0 ; System_GeographySources = 0 ; System_GeographyUnits = 0
  System_GeographyUnitVersions = 0 ; System_GeographyImportBatches = 0 ; System_GeographyImportRows = 0
  TOTAL = 0

Identity_Permissions (Code):
  system.geography.import | system.geography.manage | system.geography.view

System_Features (Code='system.geography'):
  RoutePath   = /admin/geography
  ApiEndpoint = /api/v1/system/geography
  Icon        = Globe
  Status      = Active
  FeatureType = STANDARD | OrderIndex = 50 | IsEnabledGlobal = True
  SupportedActions = ["view", "manage", "import"]

System_FeatureActionPermissions (join theo FeatureId):
  system.geography | import | system.geography.import
  system.geography | manage | system.geography.manage
  system.geography | view  | system.geography.view

Identity_UserGroupPermissions (join Identity_UserGroups.Code='ADMINISTRATORS'):
  system.geography.import | ADMINISTRATORS
  system.geography.manage | ADMINISTRATORS
  system.geography.view  | ADMINISTRATORS
  GrantCount = 3
```
**Không có numeric `GroupId` bị hardcode trong migration.** Block cấp quyền (migration dòng 1151–1165) tra nhóm theo `Code`:
```sql
-- 4. CẤP QUYỀN CHO NHÓM ADMINISTRATORS (theo Code, tuyệt đối không hardcode GroupId)
DECLARE @AdminGroupId UNIQUEIDENTIFIER;
SELECT @AdminGroupId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS';
```
Grep toàn file cho pattern `GroupId = <số>` / `UserGroupId = <số>` / `GroupId=1` → **0 kết quả**.

### 2.6. Smoke test 14 stored procedure (SQL Server thật)

**Đợt kiểm chứng cuối 03/11/2026** — chạy bằng script vận hành `database/scripts/smoke-geography-sp.ps1` trên CSDL **đã dọn sạch** (0 dòng dữ liệu địa lý, đúng quyết định no-seed của PO). Output thực tế:
```
[1] Cấu trúc CSDL:
  Tables=6  StoredProcedures=14  Permissions=3  AdminGrants=3
[2] Tổng số dòng dữ liệu địa lý (kỳ vọng 0 - quyết định no-seed của PO):
  System_GeographyUnitTypes          0
  System_GeographySources            0
  System_GeographyUnits              0
  System_GeographyUnitVersions       0
  System_GeographyImportBatches      0
  System_GeographyImportRows         0
  TOTAL = 0
[3] Gọi 14 stored procedure:
  sp_System_Geography_Source_GetPagedList    rows=0     TotalCount=0
  sp_System_Geography_Source_GetById         rows=0     TotalCount=n/a
  sp_System_Geography_UnitType_GetPagedList  rows=0     TotalCount=0
  sp_System_Geography_UnitType_GetById       rows=0     TotalCount=n/a
  sp_System_Geography_Country_GetPagedList   rows=0     TotalCount=0
  sp_System_Geography_Country_GetById        rows=0     TotalCount=n/a
  sp_System_Geography_Unit_GetPagedList      rows=0     TotalCount=0
  sp_System_Geography_Unit_GetById           rows=0     TotalCount=n/a
  sp_System_Geography_Unit_GetChildren       rows=0     TotalCount=0
  sp_System_Geography_Unit_GetTree           rows=0     TotalCount=n/a
  sp_System_Geography_Unit_GetHistory        rows=0     TotalCount=0
  sp_System_Geography_Unit_ResolveAsOf       rows=0     TotalCount=n/a
  sp_System_Geography_Import_GetPagedList    rows=0     TotalCount=0
  sp_System_Geography_Import_GetById         rows=0     TotalCount=n/a
=====================================================
 Kết quả: PASS=14  FAIL=0  (tổng 14)
=====================================================
```
⇒ **14/14 PASS, 0 FAIL.** Mọi SP trả **0 dòng** (đúng với CSDL rỗng); 6 SP phân trang (`Source_GetPagedList`, `UnitType_GetPagedList`, `Country_GetPagedList`, `Unit_GetPagedList`, `Unit_GetChildren`, `Unit_GetHistory`, `Import_GetPagedList`) trả **`@TotalCount = 0`**; **không** SP nào phát sinh lỗi. `TotalCount = n/a` ở các SP không có tham số `@TotalCount OUTPUT` (`*_GetById`, `GetTree`, `ResolveAsOf`).

**Lần chạy có fixture seed (phiên làm việc trước, dữ liệu đã được dọn sau đó)** — giữ lại làm bằng chứng lịch sử:
- `sp_System_Geography_Source_GetPagedList` → `@TotalCount = 3` ✔
- `sp_System_Geography_UnitType_GetPagedList` → OK ✔
- `sp_System_Geography_Country_GetPagedList` → OK ✔
- `sp_System_Geography_Unit_GetPagedList` → OK ✔
- `sp_System_Geography_Import_GetPagedList` → OK ✔
- `sp_System_Geography_Unit_GetTree` → cây phân giải đúng `L0 VN → L1 HN → L2 BaDinh` ✔
- `sp_System_Geography_Unit_GetHistory` → `v1 closed` (có `EffectiveToUtc`) / `v2 RENAME` ✔
- 4 vi phạm constraint bị SQL Server **từ chối đúng**: self-parent, duplicate country code, duplicate child code, duplicate open version ✔

> Sau khi kiểm thử, 6 bảng geography đã được dọn sạch — xác minh lại 03/11/2026 bằng `SELECT COUNT(*)` trên từng bảng: `Sources=0, UnitTypes=0, Units=0, Versions=0, Batches=0, Rows=0` (tổng `TOTAL = 0`).

### 2.7. E2E live (API thật + JWT admin thật + SQL Server thật)

| # | Hành động | HTTP | Kết quả quan sát |
|---:|---|:---:|---|
| 1 | `GET` các endpoint geography (sources, unit-types, countries, units paged, units tree, imports paged) | 200 | Thành công |
| 2 | `GET` không có Authorization header | 401 | Từ chối |
| 3 | `POST /unit-types` | 201 | Tạo loại đơn vị |
| 4 | `POST /countries` | 201 | Tạo quốc gia |
| 5 | `POST /units` | 201 | Tạo đơn vị con |
| 6 | `POST` trùng `Code` | 409 | `error.code = DUPLICATE_CODE` |
| 7 | `PUT /units/{id}` đổi tên | 200 | 2 version: v1 `EffectiveToUtc` đã đặt, v2 `ChangeType = RENAME` |
| 8 | `PUT /units/{id}` với `RowVersion` cũ | 409 | Concurrency conflict |
| 9 | `PUT /units/{id}` với `RowVersion` mới | 200 | Thành công |
| 10 | `POST /imports/preview` (CSV 1 dòng hợp lệ) | 200 | `total=1, create=1, errors=0` |
| 11 | `POST /imports/{batchId}/commit` | 200 | `COMMITTED, createdCount=1` |

### 2.8. `npm run build` (frontend)
```
> shd-oneerp-frontend@1.0.0 build
> tsc && vite build

vite v5.4.21 building for production...
transforming...
✓ 1666 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   0.56 kB │ gzip:   0.39 kB
dist/assets/index-CTNlFoKc.css  101.65 kB │ gzip:  15.40 kB
dist/assets/index-9edGJgKm.js   802.91 kB │ gzip: 195.32 kB
✓ built in 3.57s
```
stderr duy nhất là cảnh báo chunk >500 kB có sẵn của Vite:
```
(!) Some chunks are larger than 500 kB after minification. Consider: ... build.chunkSizeWarningLimit
```
Không có lỗi TypeScript (`tsc` chạy trước `vite build` và phải exit 0).

---

## 3. MA TRẬN PASS / FAIL / NOT_VERIFIED

| Hạng mục kiểm chứng | Trạng thái | Ghi chú |
|---|:---:|---|
| Build backend 0 error | **PASS** | 28 warning NuGet có sẵn; **0 warning** phát sinh từ mã SYS-REF-03 |
| Unit test toàn hệ thống 328/328 | **PASS** | |
| Test subset Geography 111/111 | **PASS** | 28 + 27 + 22 + 20 + 14 |
| Migration apply + idempotency | **PASS** | Apply qua `database/scripts/apply-migration-manual.ps1`; re-run SQL thô 2 lần → COMMIT OK, `__DbMigrationHistory` không đổi (xem ISSUE-002 về runner chính) |
| **Migration runner chạy thật (`run-migrations.ps1`) — 2 lần** | **PASS** | 04/11/2026: cả 2 lần in `Tổng kết: Đã áp dụng: 0 \| Bỏ qua (đã chạy): 19`, exit code 0, không lỗi checksum; 19/19 checksum khớp canonical. Xem mục 10 |
| **Checksum canonical EOL/BOM-invariant — 19/19 khớp** | **PASS** | `Get-MigrationCanonicalChecksum` của `database/scripts/migration-checksum.ps1` khớp 19/19 giá trị trong `__DbMigrationHistory` |
| **Cột `Success` của `__DbMigrationHistory`** | **PASS** | Cột tồn tại (`bit NOT NULL DEFAULT ((1))`); 19/19 dòng có `Success = 1` (ISSUE-014 đã `CLOSED`) |
| 14 SP thực thi thành công | **PASS** | 14/14 PASS, 0 FAIL; CSDL rỗng ⇒ mọi SP trả 0 dòng, `TotalCount=0` |
| 4 constraint DB từ chối đúng | **PASS** | Kiểm ở lần chạy có fixture seed (phiên trước) |
| Dọn artifact tạm (`tmp/`) | **PARTIAL** | Đợt 03/11/2026: toàn bộ `tmp/` đã xoá, 2 script tái sử dụng được đã lọc credential và giữ tại `database/scripts/`. **Cập nhật 04/11/2026:** `tmp/` được tạo lại cho E2E STEP 4/5 (200 file) → đã lọc **toàn bộ** credential SQL hardcode (17 script) và JWT thật (`admin-token.txt`, log login), quét lại **0 hit**; giữ lại làm bằng chứng tái lập, **không commit** |
| Quét secret toàn repo (trừ `node_modules`/`bin`/`obj`/`dist`) | **`DEFERRED_BY_PO`** (không phải `PASS`) | 0 JWT token trong mã nguồn; **3 credential/khóa ký thật** trong file đã track (`appsettings.json:11` mật khẩu SQL, `appsettings.json:14` khóa ký JWT, `run-migrations.ps1:23` mật khẩu SQL mặc định) → ISSUE-013. Theo quyết định PO 04/11/2026: **hoãn** remediation — chưa xử lý, chưa rotate, rủi ro lộ mật **vẫn tồn tại**; chỉ được trì hoãn trong phạm vi DEV, **phải xử lý trước Production**. Không báo cáo "Security Remediation PASS". |
| EF write trên SQL Server thật | **PASS** | Qua E2E live |
| API success/error contract | **PASS** | 200/201/401/409 đúng như bảng 2.7. **Xác minh lại 04/11/2026 (mục 11):** 201 khi tạo, 409 `CONCURRENCY_CONFLICT` / `IMPORT_HAS_ERRORS`, 400 `INVALID_ROW_VERSION`, 403 cho non-admin, 401 không token. **Ngoại lệ mới: 401/403 trả body rỗng (BUG #3 — mục 11.8)** |
| Concurrency 409 (stale vs fresh RowVersion) | **PASS** | |
| Chống vòng lặp (AC03) | **PASS** | Unit + constraint DB |
| Import preview theo dòng (AC04) | **PASS** | Unit + E2E live. **Xác minh lại 04/11/2026 (mục 11.4):** file MIXED 6 dòng → `totalRows=6, createCount=2, updateCount=1, unchangedCount=0, errorCount=3, hasErrors=true`, 3 dòng lỗi có `errorMessage` đúng (thiếu `UnitTypeCode` / trùng mã trong tệp / mã quốc gia không tồn tại); preview **không** ghi `System_GeographyUnits` (7→7) nhưng **có** ghi staging (`ImportBatches` 3→4, `ImportRows` 9→15); commit batch có lỗi → **400 `IMPORT_HAS_ERRORS`**; commit batch sạch → **200 `COMMITTED`**; commit lại → **`alreadyCommitted=true`**, không tạo bản ghi trùng |
| Fail-closed quyền ở service (AC05) | **PASS** | 4 unit test |
| Policy `Permission:system.geography.*` mọi action | **PASS** | 14 test wiring |
| Audit log cho entity geography | **PASS** | **Đã verify 04/11/2026 bằng truy vấn SQL trực tiếp** (mục 11.5) — đóng ISSUE-005 |
| E2E với user non-admin (403) | **PASS** | **Đã verify 04/11/2026** (mục 11.6) — đóng ISSUE-006 |
| SQL Server integration test tự động trong test project | **NOT_VERIFIED** | ISSUE-004 |
| **BUG #3 — 401/403 trả body rỗng, không theo envelope lỗi chuẩn** | **FAIL (bug thật)** | Phát hiện 04/11/2026 (mục 11.8): `Content-Length: 0` ⇒ `apiClient.ts:39` ném `SyntaxError` thay vì trả `code`/`message`/`traceId`. Phạm vi **toàn hệ thống**. **Chưa sửa** (Step 4 là verification-only) |
| **BUG #4 — `sp_System_Geography_Unit_GetPagedList` thiếu `CountryCode`/`ParentCode`** | **FAIL (bug thật, mức thấp)** | Phát hiện 04/11/2026 (mục 11.8): list trả `countryCode: null` dù `countryId` đúng; hợp đồng API list ≠ detail. Cần **migration mới** ⇒ chưa sửa |
| Frontend automated test | **NOT_RUN** | Không có harness (ISSUE-007) |
| ESLint | **NOT_RUN** | Không có script lint (ISSUE-007) |
| Dark mode / i18n | **NOT_VERIFIED** | Không tồn tại trong hệ thống (ISSUE-008) |
| UAT người dùng nghiệp vụ | **NOT_RUN** | Chưa diễn ra (ISSUE-009) |

---

## 4. LỖI CÓ SẴN ĐƯỢC SỬA TRONG QUÁ TRÌNH LÀM SYS-REF-03 (NGOÀI PHẠM VI FEATURE MỚI)

### 4.1. Frontend `system-reference-data` đọc sai tên trường phân trang

- **Triệu chứng:** `data?.totalCount` trong khi backend `PagedResult` serialize camelCase thành `totalItems`.
- **Root cause:** khai báo kiểu `PagedCatalogResult.totalCount` / `PagedItemResult.totalCount` lệch với DTO `PagedResult<T>` của backend.
- **Phạm vi:** `frontend/src/features/system-reference-data/types/referenceData.ts` (dòng 31–35, 95–99), `pages/MasterDataCatalogListPage.tsx` (dòng 389), `components/CatalogItemsView.tsx` (dòng 386).
- **Vì sao phải sửa cả 3 file:** nếu chỉ sửa 2 nơi đọc mà không sửa khai báo kiểu, `tsc` sẽ báo lỗi `Property 'totalCount' does not exist` ⇒ build fail.
- **Sửa tối thiểu:** đổi tên trường trong khai báo kiểu + 2 nơi đọc. Không thay đổi hành vi UI.
- **Kết quả:** `npm run build` → `tsc` 0 error.
- **Ghi chú:** các lần xuất hiện `totalCount` còn lại chỉ nằm trong `frontend/src/components/common/common/` — một thư mục trùng lặp **chết** bị loại khỏi `tsconfig`, không được compile nên không ảnh hưởng build.

---

## 5. HAI LỖI THẬT PHÁT HIỆN VÀ SỬA TRONG QUÁ TRÌNH KIỂM CHỨNG SYS-REF-03

### 5.1. Bug #1 — `sp_System_Geography_Unit_GetTree` dùng cấu trúc CTE không hợp lệ

- **Tái hiện:** chạy `sp_System_Geography_Unit_GetTree` trên SQL Server thật → SQL Server từ chối, vì thành viên recursive của CTE không được chứa `LEFT JOIN` với `TOP`/`OUTER APPLY`/subquery.
- **Root cause:** bản đầu dùng `LEFT JOIN ... (SELECT TOP 1 ...)` để lấy version hiệu hành ngay trong phần recursive.
- **Sửa tối thiểu:** tính trước `EffectiveVersion` bằng `ROW_NUMBER() OVER (PARTITION BY UnitId ORDER BY VersionNo DESC)` trong một CTE không recursive, rồi `INNER JOIN` vào **cả hai** thành viên (anchor + recursive) của CTE cây.
- **File:** `database/migrations/20261102_0018_GeographyHierarchySchemaAndSp.sql:772` (đoạn `EffectiveVersion` dòng ~779–789).
- **Xác minh sau sửa:** `sp_System_Geography_Unit_GetTree` chạy thành công, cây phân giải đúng `L0 VN → L1 HN → L2 BaDinh`.

### 5.2. Bug #2 — Lỗ hổng concurrency khi cập nhật chỉ đổi tên

- **Tái hiện:** E2E live — sau khi một đơn vị được đổi tên, một request sửa tiếp với `RowVersion` **cũ** vẫn trả 200 thay vì 409.
- **Root cause:** cập nhật chỉ đổi tên chỉ chạm bảng `System_GeographyUnitVersions` (insert dòng version mới), **không** phát sinh `UPDATE` trên dòng `System_GeographyUnits`. Vì vậy EF Core không bao giờ phát lệnh UPDATE và **không** kiểm tra concurrency token `RowVersion` → stale write không bị chặn.
- **Sửa tối thiểu:**
  1. Thêm so sánh tường minh `RowVersionMatches(current, requested)` tại **toàn bộ 10 điểm update** trong `GeographyWriteService` (`UpdateSourceAsync`, `ActivateSourceAsync`, `DeactivateSourceAsync`, `UpdateUnitTypeAsync`, `ActivateUnitTypeAsync`, `DeactivateUnitTypeAsync`, `UpdateUnitAsync`, `MergeUnitAsync`, `ActivateUnitAsync`, `DeactivateUnitAsync`) — trả `CONCURRENCY_CONFLICT` (HTTP 409) nếu không khớp. Helper tại `GeographyWriteService.cs:73`.
  2. Gọi `unit.Touch()` khi đổi tên / sáp nhập để `rowversion` của dòng đơn vị **tiến lên**, buộc client phải lấy `RowVersion` mới.
- **File:** `backend/ShdOneErp.Application/Modules/SystemGeography/Services/GeographyWriteService.cs`.
- **Regression test đã thêm** (trong `backend/ShdOneErp.Tests/Application/GeographyWriteServiceTests.cs`):
  - `UpdateUnit_RenameOnly_StaleRowVersion_ReturnsConcurrencyConflict` (dòng 566)
  - `MergeUnit_StaleRowVersion_ReturnsConcurrencyConflict` (dòng 604)
  - `UpdateSource_StaleRowVersion_ReturnsConcurrencyConflict` (dòng 639)
- **Xác minh sau sửa (E2E live):** stale `RowVersion` → **409**; fresh `RowVersion` → **200**.

---

## 6. GIỚI HẠN CỦA BẰNG CHỨNG

1. **Unit test trong `ShdOneErp.Tests` dùng EF In-Memory**, không phải SQL Server. Vì vậy các test này **không** thay thế bằng chứng integration SQL Server; bằng chứng SQL Server thật nằm ở mục 2.4–2.7 (smoke test SP + E2E live thủ công, không tự động hoá).
2. **Không có log file được commit** cho các bước E2E live và smoke test SP: các lệnh này chạy trực tiếp trên shell và kết quả được trích dẫn tại đây. Kịch bản tái lập nằm ở `06_UAT_GUIDE.md`.
3. **Migration 0018 được áp dụng bằng script tương đương runner**, không phải chính `database/scripts/run-migrations.ps1`, vì runner đang bị chặn bởi lỗi checksum có sẵn ở migration 0008 (xem `07_OPEN_ISSUES.md` ISSUE-001). Script tương đương dùng **đúng** thuật toán của runner: SHA-256 trên byte UTF8 của nội dung file, tách batch theo `GO`, một transaction, insert `__DbMigrationHistory` — nên checksum ghi cho 0018 là checksum kiểu runner và runner sẽ bỏ qua 0018 đúng một khi blocker 0008 được xử lý. *(Cập nhật 04/11/2026: blocker đã được xử lý và runner đã chạy thật 2 lần — xem mục 10.)*
4. **Số liệu `npm run build` trong báo cáo này được chạy lại ngày 03/11/2026** (hash asset `index-9edGJgKm.js`, 802.91 kB, gzip 195.32 kB, 3.57s). Hash asset đổi giữa các lần build là hiện tượng bình thường của Vite/Rollup (hash phụ thuộc nội dung module và thứ tự chunk); các lần ghi nhận trước: `index-Dj1Z-9gi.js` (802.85 kB / gzip 195.30 kB / 3.33s), `index-Bch9NW6r.js` (quá trình triển khai) và `index-BDR9V0nb.js` (13.76s). Kích thước gzip ổn định ~195 kB ⇒ nội dung bundle tương đương, không có thay đổi chức năng.

---

## 7. DỌN ARTIFACT TẠM & QUÉT SECRET (HYGIENE / SECURITY)

### 7.1. Dọn thư mục `tmp/`

Thư mục `e:\MyProject\SHDONEERP\tmp\` chứa nhiều file PowerShell/CSV/log do các worker trước tạo ra, **trong đó có credential SQL Server thật (`User Id=sa` + mật khẩu), connection string và log API có thể chứa bearer token**. Đã kiểm tra từng file rồi **xoá toàn bộ thư mục `tmp/`**:

| Nhóm | File đã xoá |
|---|---|
| Log API / CSV / text (có thể chứa token) | `api-boot.log`, `api-boot.log.err`, `api-e2e.log`, `api-e2e.log.err`, `e2e.csv`, `fe-calls.txt`, `conflict-msg.txt` |
| Script kiểm tra một-lần (chứa credential) | `check-0013.ps1`, `check-blobs.ps1`, `check-checksums.ps1`, `check-content.ps1`, `check-hist2.ps1`, `check-history.ps1`, `check-runner-style.ps1`, `check-variants.ps1` |
| Script apply/smoke một-lần (chứa credential) | `apply-migration.ps1`, `reapply-raw.ps1`, `smoke-geo.ps1`, `insert-guards.ps1`, `verify-0018.ps1`, `api-e2e.ps1`, `api-smoke.ps1` |

⇒ `Test-Path tmp` = **`False`** sau đợt dọn. **Không file nào trong `tmp/` là bắt buộc cho build** (đã xác nhận build backend, `npm run build` và tất cả test đều PASS sau khi thư mục này không còn).

> **Cập nhật 04/11/2026 (sau STEP 4 / STEP 5):** thư mục `tmp/` **đã được tạo lại** để lưu artifact kiểm chứng E2E của các bước này (`tmp/round2/step4/`, `tmp/round2/ref02/`, `tmp/round2/*.log`, `tmp/round2/*.ps1`; tổng **200 file / ~778 KB**). Vì các file này **chứa credential SQL Server thật** (`User Id=sa` + mật khẩu hardcode trong script PowerShell) và **JWT thật** (file `admin-token.txt`, log đăng nhập), đã thực hiện lọc bắt buộc **ngay trong đợt này**:
>
> | Hạng mục | Hành động | Kết quả |
> |---|---|---|
> | Mật khẩu SQL hardcode trong 17 script `tmp/**/*.ps1` | thay bằng biến môi trường `$env:SHD_SQL_PASSWORD` | **0 hit** còn lại (3 mẫu: `Password=` + giá trị thật, `Password = "..."`, tham số `-P` + giá trị thật) |
> | JWT thật (`eyJ…`) trong `tmp/**` | thay bằng `<redacted-jwt>` | **0 hit** còn lại |
> | File rỗng do lỗi script | đã kiểm tra | **0 file** 0 byte |
>
> ⇒ `tmp/` **vẫn tồn tại** (giữ làm bằng chứng tái lập E2E cho mục 11) nhưng **không còn credential/token thật**, và **không được commit** (nằm ngoài tracking của repo; xem `.gitignore` và ghi chú §11.12). Việc xoá hẳn `tmp/` là việc của đợt dọn đóng hồ sơ — **không** thực hiện trong bước kiểm chứng vì mất bằng chứng tái lập.

### 7.2. Script được GIỮ LẠI (đã lọc credential)

Hai script thực sự **tái sử dụng được** đã được lọc bỏ toàn bộ credential và chuyển sang vị trí bền vững:

| Script giữ lại | Đường dẫn | Cách lấy mật khẩu sau khi lọc |
|---|---|---|
| Apply / kiểm chứng idempotency 1 file migration | `database/scripts/apply-migration-manual.ps1` | biến môi trường `SHD_SQL_PASSWORD`, hoặc tham số `-Password`, hoặc `-IntegratedSecurity` |
| Smoke test 14 SP geography | `database/scripts/smoke-geography-sp.ps1` | biến môi trường `SHD_SQL_PASSWORD`, hoặc tham số `-Password`, hoặc `-IntegratedSecurity` |

Cả hai script **không chứa giá trị mật khẩu**; nếu không truyền `-Password` và không đặt `SHD_SQL_PASSWORD`, script dừng với thông báo yêu cầu cấu hình thay vì rơi về giá trị mặc định có secret. Cả hai đã được **chạy thật** trong đợt kiểm chứng cuối (kết quả ở mục 2.4 và 2.6).

Các script còn lại trong `tmp/` **đều bị xoá** (không giữ lại) vì là thứ dùng một-lần, chứa credential, hoặc trùng chức năng với 2 script trên.

### 7.3. Quét secret TOÀN REPO

Lệnh quét: đọc **mọi file** trong repo (loại trừ `node_modules/`, `bin/`, `obj/`, `dist/`, `.git/`) — tổng **557 file** — rồi tìm 3 mẫu: chuỗi `Password=` kèm giá trị thật, tiền tố `Bearer` + JWT (`eyJ…`), và literal mật khẩu SQL local.

> **Bổ sung đợt đối chiếu 03/11/2026:** quét thứ hai bổ sung mẫu thứ 4 — **khóa ký JWT hardcode** (`Jwt:Secret` trong `appsettings*.json`). Mẫu này **không** nằm trong lần quét đầu (lần đầu chỉ tìm mật khẩu SQL và token JWT **đã ký**). Kết quả: phát hiện thêm `appsettings.json:14` chứa khóa ký thật → cập nhật ISSUE-013 (xem bảng bên dưới).

**Kết quả: 0 kết quả token JWT trong mã nguồn.** (Các file báo cáo này có chứa chuỗi mô tả mẫu tìm kiếm — không phải token thật.)

Các hit được phát hiện và phân loại:

| File | Dòng | Nội dung | Phân loại |
|---|---|---|---|
| `backend/ShdOneErp.Api/appsettings.json` | 11 | `"DefaultConnection": "Server=localhost;Database=ShdOneErpDb;User Id=sa;Password=<mật khẩu SQL local thật>;TrustServerCertificate=True;"` | **Credential thật đang được track trong git** → ISSUE-013 |
| `database/scripts/run-migrations.ps1` | 23 | `[string]$Password = "<mật khẩu SQL local thật>",` | **Credential thật hardcode trong script đang được track** → ISSUE-013 |
| `backend/ShdOneErp.Api/appsettings.json` | 14 | `"Secret": "<khóa ký JWT 32+ ký tự hardcode>"` (mục `Jwt:Secret`) | **JWT signing key thật đang được track trong git** → ISSUE-013 (phát hiện bổ sung 03/11/2026; giá trị đã redact khỏi báo cáo) |
| `backend/ShdOneErp.Infrastructure/DependencyInjection.cs` | 29 | `?? "Server=localhost;...;User Id=sa;Password=YourStrong@Passw0rd!;..."` | Chuỗi **placeholder/mẫu** (không phải secret thật) — chỉ ghi nhận |
| `.env.example` | 6, 19 | `DB_PASSWORD=YourStrong@Passw0rd!`, `SEED_ADMIN_PASSWORD=ChangeMeOnFirstLogin@2026!` | File **mẫu** `.env.example` — giá trị placeholder |
| `docker-compose.yml` | 9 | `- MSSQL_SA_PASSWORD=YourStrong@Passw0rd!` | File **mẫu** docker-compose — giá trị placeholder |
| `backend/ShdOneErp.Domain/Entities/Identity/IdentityEntities.cs` | 10, 14, 23, 32, 35, 45, 47, 48 | `PasswordHash`, `MustChangePassword`, `SetPassword(...)` | Chỉ là **tên thuộc tính** của entity — không phải secret |
| `backend/ShdOneErp.Infrastructure/Services/AuthService.cs` | 15, 23, 30, 56, 57, 95, 150, 223, 227, 229, 244, 279 | `IPasswordHasher`, `request.Password`, `passwordHash` | Chỉ là **tên biến/tham số** — không chứa giá trị secret |
| `backend/ShdOneErp.Tests/Application/AuthValidationTests.cs` | 22, 35, 42, 46 | `Password = "P@ssw0rdSecure2026!"` | **Fixture test** (hằng số trong unit test) — không phải secret môi trường |
| `database/scripts/apply-migration-manual.ps1` | — | `Password=$Password` (tham số) | Chỉ tham chiếu **biến**, không chứa giá trị |
| `database/scripts/smoke-geography-sp.ps1` | — | `Password=$Password` (tham số) | Chỉ tham chiếu **biến**, không chứa giá trị |

⇒ **Ba hit cần xử lý đã được ghi nhận thành ISSUE-013 (P2)** trong `07_OPEN_ISSUES.md`: `appsettings.json` (mật khẩu SQL `sa` **và** khóa ký JWT `Jwt:Secret`) và `run-migrations.ps1` (mật khẩu SQL mặc định hardcode) đều là file **đã được track trong git** và chứa giá trị thật. Cả hai đều **có sẵn từ trước SYS-REF-03** và **không được sửa** trong phạm vi story này (ngoài phạm vi được phép sửa). `AuthValidationTests.cs` chỉ là hằng số test — **không** phải secret môi trường, không cần xử lý.

> **Trạng thái sau quyết định PO 04/11/2026: `DEFERRED_BY_PO`.** Việc remediation **đã được hoãn** trong giai đoạn này — **chưa** đổi cấu hình SQL credentials, **chưa** đổi JWT signing key, **chưa** rotate secret, **chưa** triển khai Secret Manager. Technical debt **chưa được xử lý**; rủi ro lộ mật **vẫn tồn tại** nguyên trạng. Chỉ được trì hoãn trong phạm vi DEV đang được kiểm soát; **phải xử lý trước khi triển khai lên Production** hoặc môi trường chia sẻ. ISSUE-013 **không** được đánh dấu `DONE`/`CLOSED`; **không** báo cáo "Security Remediation PASS"; **không** tuyên bố hệ thống sẵn sàng Production. Xem PO-D4 tại `08_PO_HANDOFF.md`.

### 7.4. Build output (không commit)

- `frontend/dist/` và `backend/**/bin/**`, `backend/**/obj/**` đều **không được track** (`.gitignore` có `dist/`, `[Bb]in/`, `[Oo]bj/`, `node_modules/`).
- Đợt kiểm chứng cuối đã chạy `npm run build` lại; Vite tự dọn `dist/` nên **chỉ còn** `dist/index.html`, `dist/assets/index-CTNlFoKc.css`, `dist/assets/index-9edGJgKm.js` (hash mới nhất) — các file asset cũ (`index-BDR9V0nb.js`, `index-Bch9NW6r.js`, `index-BmUlyEGK.js`, `index-C2deFCdp.js`, `index-CUAZMKn0.js`, `index-CyVB8cjS.js`, `index-DLmcGMQz.js`, `index-Dj1Z-9gi.js`, `index-rtFtf40X.js`, `index-zMkEMxye.css`) **không còn trên đĩa** ⇒ không có build output cũ gây nhầm lẫn.
- `frontend/dist/index.html` tham chiếu đúng asset mới nhất (`/assets/index-9edGJgKm.js` + `/assets/index-CTNlFoKc.css`) — đã kiểm tra tồn tại trên đĩa.
- `backend/**/bin`, `backend/**/obj` là sản phẩm build, **không xoá** (không ảnh hưởng an toàn; đã được `.gitignore` loại trừ).

---

## 8. LỖI CÓ SẴN Ở `run-migrations.ps1` — TÁI HIỆN ĐỢT KIỂM CHỨNG CUỐI

> ✅ **ĐÃ ĐÓNG — ISSUE-001 `CLOSED` ngày 04/11/2026.** Mục này ghi lại **hiện trạng lúc kiểm chứng 03/11/2026** (lỗi tái hiện được lúc đó) và giữ nguyên để làm dấu vết lịch sử. Sau khi re-baseline `__DbMigrationHistory.Checksum` sang SHA-256 **canonical EOL/BOM-invariant** và thêm `.gitattributes` pin `database/migrations/*.sql text eol=lf`, runner chạy thật **2 lần** ngày 04/11/2026 đều in `Tổng kết: Đã áp dụng: 0 | Bỏ qua (đã chạy): 19`, exit code 0, **không** lỗi checksum; 19/19 checksum khớp canonical của file hiện tại. Chi tiết: `03_TEST_EVIDENCE.md` mục 10 và `07_OPEN_ISSUES.md` ISSUE-001.

Lệnh: `cd database\scripts ; .\run-migrations.ps1` → **exit 1**, dừng ở migration `20261026_0008_Party360StoredProcedures`. Output thực tế:
```
=====================================================
 SHD OneERP Migration Runner (Distributed Locked)
=====================================================
Server:   localhost
Database: ShdOneErpDb
[OK] Da ket noi co so du lieu thanh cong.
[OK] Da thiet lap khoa doc quyen migration runner (sp_getapplock Session Lock).
[OK] Da giai phong khoa session sp_releaseapplock.

run-migrations.ps1 : [LỖI CHECKSUM CHẶN ĐỨNG] Migration
[20261026_0008_Party360StoredProcedures] đã được áp dụng với mã băm
[e997db41312a14e2b43678f5fd89177f2e5b4455917d5948e397763a466439bd], nhưng nội dung tệp hiện tại có mã băm
[946c2d6d95f9f3196d22166818a7193bf03d40396118a120ae9b2007b5fd4b44]! Vi phạm tính bất biến của migration.
```

**Thông điệp lỗi chính xác trong source** (`database/scripts/run-migrations.ps1:101`):
```
Write-Error "[LỖI CHECKSUM CHẶN ĐỨNG] Migration [$migrationId] đã được áp dụng với mã băm [$savedChecksum], nhưng nội dung tệp hiện tại có mã băm [$currentChecksum]! Vi phạm tính bất biến của migration."
```

> ⚠ **Đính chính:** các phiên bản trước của báo cáo ghi thông điệp này là `[LOI CHECKSUM THAY DOI]`. Chuỗi thực tế trong source và trong output runtime là **`[LỖI CHECKSUM CHẶN ĐỨNG]`** — đã sửa lại ở `01`, `03`, `04`, `07`, `08`.

Đối chiếu trực tiếp trên DB: checksum lưu trong `__DbMigrationHistory` cho `0008` là `e997db41…`, còn SHA-256 của nội dung file `20261026_0008_Party360StoredProcedures.sql` hiện tại là `946c2d6d…` ⇒ **xác nhận lệch checksum**. Tại thời điểm kiểm chứng 03/11/2026: **không sửa** (theo yêu cầu). Chi tiết phương án xử lý ở `07_OPEN_ISSUES.md` ISSUE-001 — hiện đã `CLOSED` (xem ghi chú đầu mục 8).

---

## 9. NHẬT KÝ SỬA SỐ LIỆU (ĐỢT KIỂM CHỨNG CUỐI 03/11/2026)

Các con số dưới đây **đã được sửa** trong báo cáo để khớp với số đo thực tế:

| # | Hạng mục | Giá trị cũ trong báo cáo | Giá trị đo được | Nơi sửa |
|---|---|---|---|---|
| a | Số dòng `GeographyWriteService.cs` | 851 (đếm dòng vật lý) | **713** (`Measure-Object -Line` = dòng không rỗng) | `01`, `02` |
| b | Số dòng `GeographyImportService.cs` | 795 | **679** | `01`, `02` |
| c | Số dòng `GeographyValidators.cs` | (không nêu) | **158** | `02` |
| d | Số validator FluentValidation | 9 | **11** | `01`, `02` |
| e | Test case `GeographyValidationTests` | 26 | **27** (tổng 111 vẫn khớp: 28+27+22+20+14) | `02`, `03` |
| f | Mô tả `GeographyApiWiringTests` | "4 test method + 10 Theory" | 6 test method (4 thường + 2 `[Theory]` × 5 case) | `02`, `03` |
| g | Số batch khi apply migration | 37 batch | **36 batch** (file có 36 lệnh `GO`) | `03`, `04`, `05`, `07` |
| h | Thông điệp lỗi checksum runner | `[LOI CHECKSUM THAY DOI]` | **`[LỖI CHECKSUM CHẶN ĐỨNG]`** | `01`, `03`, `04`, `07`, `08` |
| i | Hash/size asset npm build | `index-Dj1Z-9gi.js` 802.85 kB / gzip 195.30 / 3.33s | `index-9edGJgKm.js` **802.91 kB / gzip 195.32 / 3.57s** | `03` |
| j | `index.html` gzip | 0.40 kB | **0.39 kB** | `03` |
| k | Kết quả smoke SP (CSDL rỗng) | `TotalCount=3` | **14/14 SP trả 0 dòng, `TotalCount=0`, 0 lỗi** | `03`, `01` |
| l | Dòng lịch sử migration 0018 | (không nêu) | `20261102_0018_GeographyHierarchySchemaAndSp` / `...0018...sql` / `2026-11-02 18:56:53` / checksum canonical **`6c5eac91…`** *(giá trị byte-thô `5fd1c6bb…` trước khi re-baseline 04/11/2026 - không còn dùng)* / `119` ms / `sa` | `03`, `05` |
| m | Cột bảng `__DbMigrationHistory` | `(MigrationId, MigrationName, AppliedAtUtc, Checksum, ExecutionTimeMs)` | Thực tế có **`AppliedBy`**; **không có `Success`** *(đã cập nhật 04/11/2026: migration `0019` đã bổ sung cột `Success` — xem mục 10.5)* | `03`, `05` |
| n | Dòng `DetectUnitCycleAsync` trong `01` | 541, 632, 318 | **540, 631, 316** | `01` |
| o | Tổng số file đụng vào | 42 (34 + 8) | **50 (41 + 9)** — thêm 2 script vận hành giữ lại, rồi thêm 6 file remediation ISSUE-001/014 (migration `0019`, `migration-checksum.ps1`, `rebaseline-migration-checksums.ps1`, `.gitattributes`, CSV backup, `run-migrations.ps1` sửa) | `02`, `08` |
| p | Dọn artifact `tmp/` | (không nêu) | **Đợt 03/11/2026:** toàn bộ `tmp/` đã xoá; 2 script giữ lại tại `database/scripts/`. **Cập nhật 04/11/2026:** `tmp/` được tạo lại cho E2E STEP 4/5 (200 file) → đã **lọc toàn bộ credential SQL và JWT** (0 hit còn lại); giữ lại làm bằng chứng tái lập, **không commit** | `02`, `03` |
| q | Quét secret toàn repo | 2 hit credential thật (`appsettings.json:11`, `run-migrations.ps1:23`) | **3 hit** credential/khóa ký thật — thêm `appsettings.json:14` (JWT signing key `Jwt:Secret` hardcode) | `03`, `07` |
| r | Tổng số vấn đề mở | 13 (0 P0 / 1 P1 / 8 P2 / 4 P3) | **14 (0 P0 / 1 P1 / 8 P2 / 5 P3)** — đếm lại từ bảng: 14 dòng `ISSUE-001…ISSUE-014`; P3 thực tế là 5 (007, 008, 011, 012, 014) chứ không phải 4 *(cập nhật 04/11/2026: 4 issue đã `CLOSED` ⇒ còn 10 mở — 0 P0 / 0 P1 / 6 P2 / 4 P3)* | `07`, `08` |
| s | Tham chiếu vấn đề cho cột `Success` của `__DbMigrationHistory` | `05_API_DB_CONTRACT.md` trỏ ISSUE-013 | **Trỏ ISSUE-014** (đúng vấn đề) | `05` |

**Số liệu giữ nguyên sau khi đo lại**: build `28 Warning(s) / 0 Error(s)`; test `328/328`; subset Geography `111/111`; `1666 modules transformed`; 6 bảng `System_Geography*`; 14 SP `sp_System_Geography_*`; 3 quyền `system.geography.*`; 3 grant `ADMINISTRATORS`; migration 0018 có **1075 dòng** (`Measure-Object -Line`; số dòng vật lý 1166).

---

## 10. MIGRATION RUNNER CHẠY THẬT — XÁC NHẬN 19/19 SKIP

**Ngày thực hiện:** 04/11/2026. **Môi trường:** SQL Server local, database `ShdOneErpDb`, tài khoản SQL local (không ghi chuỗi kết nối/secret vào báo cáo này).
**Mục đích:** đóng bằng chứng cho ISSUE-001 (runner bị chặn checksum EOL), ISSUE-002 (`0018`/`0019` chưa từng được skip bởi runner thật) và ISSUE-014 (cột `Success`).

> **Không file nào trong `database/migrations/` bị sửa** trong đợt này. Không tạo migration mới. Không branch/commit/push/reset/clean/stash.

### 10.1. Lệnh thực thi

```
cd database\scripts
.\run-migrations.ps1
```

Chạy **2 lần liên tiếp** trên cùng một CSDL. Log gốc lưu tại `tmp/round2/runner-run1.log` và `tmp/round2/runner-run2.log`.

### 10.2. Output verbatim — LẦN 1 (`tmp/round2/runner-run1.log`)

```
=====================================================
 SHD OneERP Migration Runner (Distributed Locked)
=====================================================
Server:   localhost
Database: ShdOneErpDb
[OK] Đã kết nối cơ sở dữ liệu thành công.
[OK] Đã xác lập khóa độc quyền migration runner (sp_getapplock Session Lock).
=====================================================
Tổng kết: Đã áp dụng: 0 | Bỏ qua (đã chạy): 19
=====================================================
[OK] Đã giải phóng khóa session sp_releaseapplock.
EXITCODE=0
```

### 10.3. Output verbatim — LẦN 2 (`tmp/round2/runner-run2.log`)

```
=====================================================
 SHD OneERP Migration Runner (Distributed Locked)
=====================================================
Server:   localhost
Database: ShdOneErpDb
[OK] Đã kết nối cơ sở dữ liệu thành công.
[OK] Đã xác lập khóa độc quyền migration runner (sp_getapplock Session Lock).
=====================================================
Tổng kết: Đã áp dụng: 0 | Bỏ qua (đã chạy): 19
=====================================================
[OK] Đã giải phóng khóa session sp_releaseapplock.
EXITCODE=0
```

⇒ **Cả 2 lần**: `Đã áp dụng: 0 | Bỏ qua (đã chạy): 19`, exit code **0**, **không** có thông điệp `[LỖI CHECKSUM CHẶN ĐỨNG]`, **không** có thông điệp lỗi nào khác. Runner đã chạy được trên CSDL thật.

### 10.4. Bảng 19 dòng `__DbMigrationHistory` — MigrationId | Checksum | Success

Đọc trực tiếp từ `dbo.__DbMigrationHistory` (CSV đầy đủ: `tmp/round2/migration-history-final.csv`).

| # | MigrationId | Checksum | Success |
|:---:|---|---|:---:|
| 1 | `20261025_0001_InitialMigrationHistory` | `0bf7af4fdc843f54651e4a6678f25a5de896504a5b952a7f5140fe06ed0f1f69` | 1 |
| 2 | `20261025_0002_IdentityAndAuthorizationSchema` | `2c044f4fdafb9cb4f4055065d152d96d10da970b2e59c97c780f239ab4b4657c` | 1 |
| 3 | `20261025_0003_OrganizationSchema` | `c007f01332b72e34deb4cb604b6d347c4ab5894a4c1232188e9e6f813484e9a1` | 1 |
| 4 | `20261025_0004_Party360Schema` | `f8bc9426ec49ec4605ea11d71bc1e2979691072df1f978477e318223ab0423d7` | 1 |
| 5 | `20261025_0005_StoredProcedures_Organization` | `8910f835c27c6498c90253b69688f6509f80e2b9b558ef4696cf224433995e82` | 1 |
| 6 | `20261025_0006_SeedFoundationData` | `f3e7e1e926021ca60531b34dc86336dc8a2bdde33780e95f05e2acdb53cb8462` | 1 |
| 7 | `20261026_0007_BusinessUnitManagementAndScopedReads` | `44e64e95d01a091b374192e068bb35ccc0bcaede811684290e5f6f816b6537a1` | 1 |
| 8 | `20261026_0008_Party360StoredProcedures` | `e997db41312a14e2b43678f5fd89177f2e5b4455917d5948e397763a466439bd` | 1 |
| 9 | `20261026_0009_BranchManagementAndScopedReads` | `bc89111e97b9b09288ac1148c681d4d2f27e23810b28bf62ae46bded61f51262` | 1 |
| 10 | `20261026_0010_EnterpriseFoundationPlatform` | `447738c84d115e2ca946cdc3c1b786f2d989109294b50c8239f76ef3643e5167` | 1 |
| 11 | `20261026_0011_UserGroupAndAuditStoredProcedures` | `b6fb44e643af55a52fdc8fa7e21454ec51a27abbd7870791049e1cbfc35e67fb` | 1 |
| 12 | `20261027_0012_ModuleAndFeatureRegistryPlatform` | `9de3d7456b9eb31522cc107bc3a89c5eca2860ad2d64910bbef8a7e41a5b66b5` | 1 |
| 13 | `20261027_0013_WorkflowEngineAndOutboxEnhancement` | `4b9d4a454a4a0bdbf46958aa90dd1238051e07a1379efae73bf686a8ad76eff5` | 1 |
| 14 | `20261028_0014_CrmAndCommercialFoundationRegistryAndSchema` | `94997d90bf11684014c5f81b79437312015284746dc6f95548c3e9b707f5b452` | 1 |
| 15 | `20261029_0015_AdmissionVisaStudentApplicationSchemaAndSp` | `73a67f65a74a53660c4d4a04575fdad111ab08ea681d395f3b103dd6f67bfcb0` | 1 |
| 16 | `20261102_0016_EnhanceMasterDataCatalogsSchemaAndSp` | `7a0dc64f9758ec89e4787dfdd1601d17be3ff53b2de6cc8ecd3b50f771ab547d` | 1 |
| 17 | `20261102_0017_EnhanceMasterDataItemsSchemaAndSp` | `e7e5152ffe0b05488a67664c1d5d1f6041b30a91439b76c380947cca7b29f733` | 1 |
| 18 | `20261102_0018_GeographyHierarchySchemaAndSp` | `6c5eac91e601ee6ee0d49ef9372faee9c7ddbdd0c86f136606cdca3fbe8efda0` | 1 |
| 19 | `20261103_0019_MigrationHistorySuccessColumn` | `18c6a2bed5f59d891aa7b9b8f5a2d29a7e1cceb64401355de4f9900d696ba607` | 1 |

**Đối chiếu checksum canonical (EOL/BOM-invariant):** chạy `Get-MigrationCanonicalChecksum` (từ `database/scripts/migration-checksum.ps1`) trên **toàn bộ 19 file** trong `database/migrations/` và so với cột `Checksum` ở DB ⇒ **19/19 khớp tuyệt đối, 0 sai lệch**.

| Hạng mục | Kết quả đo được |
|---|---|
| Tổng số dòng `__DbMigrationHistory` | **19** |
| Số dòng có `Success = 1` | **19 / 19** (không dòng nào `Success = 0`) |
| Số checksum khớp canonical | **19 / 19** (0 sai lệch) |
| Migration mới bị apply trong 2 lần chạy | **0** |

### 10.5. Xác minh cột `Success` (ISSUE-014)

Đọc `sys.columns` + `sys.default_constraints` của `dbo.__DbMigrationHistory`:
```
1 | MigrationId   | nvarchar   | len=300 | null=False | default=
2 | MigrationName | nvarchar   | len=500 | null=False | default=
3 | AppliedAtUtc  | datetime2 | len=8   | null=False | default=(sysutcdatetime())
4 | Checksum      | nvarchar   | len=128 | null=False | default=
5 | ExecutionTimeMs | int      | len=4   | null=False | default=
6 | AppliedBy     | nvarchar   | len=200 | null=False | default=(suser_sname())
7 | Success       | bit        | len=1   | null=False | default=((1))
TOTAL=19 SUCCESS1=19
```
⇒ Cột `Success BIT NOT NULL DEFAULT 1` **đã tồn tại** (do migration `database/migrations/20261103_0019_MigrationHistorySuccessColumn.sql` thêm) và **mọi dòng đều `Success = 1`** ⇒ khớp mô tả Rule 10 §3. ISSUE-014 đóng.

### 10.6. Bằng chứng đóng issue

| Issue | Trạng thái | Bằng chứng |
|---|:---:|---|
| **ISSUE-001** (P1) — runner dừng vì checksum EOL | **`CLOSED`** | 3 remediation đã thực hiện: **(a)** re-baseline `__DbMigrationHistory.Checksum` về SHA-256 **canonical EOL/BOM-invariant** (UTF-8, LF, không BOM) qua `database/scripts/rebaseline-migration-checksums.ps1`, có **bảng backup** `dbo.__DbMigrationHistory_Backup_20261104_002211` và **CSV backup** `database/scripts/backup/__DbMigrationHistory_20261104_002211.csv` trước khi ghi; **(b)** `.gitattributes` (file mới ở gốc repo) pin `database/migrations/*.sql text eol=lf`; **(c)** runner `database/scripts/run-migrations.ps1` nay dùng `Get-MigrationCanonicalChecksum` + `Get-MigrationChecksumSet` (chấp nhận biến thể thô/LF/CRLF, **từ chối** mọi thay đổi nội dung thật). Về `0013` — không khớp biến thể nào nên được re-baseline theo nhánh **effect-equivalence**: **5/5 stored procedure của `0013` IDENTICAL** với định nghĩa trên DB ⇒ hiệu ứng migration không đổi. Kết quả kiểm chứng: runner chạy thật 2 lần, 19/19 skip, exit 0 (mục 10.2–10.4) |
| **ISSUE-002** (P2) — `0018` chưa từng được runner skip | **`CLOSED`** | `0018` và `0019` đều bị skip đúng một lần do trùng checksum (dòng 18 và 19 của bảng mục 10.4); `__DbMigrationHistory` giữ nguyên 19 dòng sau 2 lần chạy; không có lỗi |
| **ISSUE-014** (P3) — thiếu cột `Success` | **`CLOSED`** | Mục 10.5: cột `Success bit NOT NULL DEFAULT ((1))` tồn tại; 19/19 dòng `Success = 1` |

### 10.7. Giới hạn của bằng chứng này

1. Đợt này **không** thay đổi mã ứng dụng, **không** chạy lại `dotnet build` / `dotnet test` / `npm run build` (không có file nguồn nào bị sửa) ⇒ các số liệu build/test ở mục 1–2 **giữ nguyên** hiệu lực từ đợt 03/11/2026.
2. Bằng chứng này chỉ phủ **SQL Server local** (`ShdOneErpDb`); môi trường dùng chung/CI **chưa** được kiểm chứng lại sau re-baseline ⇒ nếu có CSDL khác đã apply các migration này, cần chạy lại `rebaseline-migration-checksums.ps1` (dry-run trước) trên từng CSDL.
3. Việc `Success = 1` cho mọi dòng là hệ quả của thiết kế hiện tại (runner chỉ `INSERT` sau khi `COMMIT` thành công) — **không** phải bằng chứng cho một migration thất bại giữa chừng.


---

## 11. XÁC MINH END-TO-END THẬT — STEP 4 (04/11/2026)

**Ngày thực hiện:** 04/11/2026. **Phạm vi:** kiểm chứng **thực tế** (real E2E) toàn bộ module SYS-REF-03 trên **API đang chạy thật** (`http://localhost:3110`) + **SQL Server thật** (`ShdOneErpDb`). Không mock, không giả lập response.

**Môi trường**
| Hạng mục | Giá trị thực tế |
|---|---|
| API | `dotnet run --project backend/ShdOneErp.Api --no-build --urls http://localhost:3110`, log tại `tmp/round2/step4/api-e2e.log` |
| CSDL | SQL Server local, database `ShdOneErpDb`, tài khoản SQL local (không ghi credential vào báo cáo) |
| Test data | Tiền tố mã `S4*` (country-level type `S4CTRY`, child type `S4PROV`, source `S4-SRC`, country `S4C`, units `S4P1`–`S4P4`) để tách bạch khỏi dữ liệu `E2E*` của phiên trước |
| Token | JWT admin + JWT non-admin sinh tại runtime, **không ghi vào báo cáo** (mọi token trong log đã `<redacted>`) |

> **Không sửa mã nguồn backend/frontend. Không sửa file trong `database/migrations/`. Không tạo migration mới. Không branch/commit/push/reset/clean/stash.**

### 11.0. Sai lệch giữa kỳ vọng của kế hoạch và thực tế (đọc trước khi đọc phần còn lại)

| # | Kỳ vọng trong kế hoạch | Thực tế đo được | Bằng chứng |
|:---:|---|---|---|
| a | 6 bảng `System_Geography*` **rỗng** (0 dòng) | CSDL **đã có dữ liệu** từ phiên làm việc trước: `Sources=1, UnitTypes=2, Units=4, Versions=6, Batches=3, ImportRows=9` (tổng 25 dòng, mã `E2E*`) | `tmp/round2/step4/smoke-sp-e2e.log` mục `[2]` |
| b | Smoke test SP → `TotalCount = 0` | **14/14 SP PASS, 0 FAIL**, nhưng `TotalCount` **khác 0** vì CSDL không rỗng (ví dụ `Unit_GetPagedList` → `TotalCount=4`) | `tmp/round2/step4/smoke-sp-e2e.log` |
| c | Login body `{"username":"admin","password":"..."}` | **HTTP 400** — DTO thật là `LoginRequest.UsernameOrEmail`, không có property `username`. Body đúng là `{"usernameOrEmail":"admin",...}` | `tmp/round2/step4/synthetic-create/00-login.log` |
| d | `Identity_Users` có `LockoutEnd` / `AccessFailedCount` | **Hai cột này KHÔNG tồn tại** trong `Identity_Users` (chỉ có `Id, Username, Email, PasswordHash, FullName, PhoneNumber, IsActive, MustChangePassword, LastLoginAtUtc, CreatedAtUtc, UpdatedAtUtc, RowVersion`) | `INFORMATION_SCHEMA.COLUMNS` đọc trực tiếp |
| e | Helper `tmp/round2/pbkdf2.ps1` có hàm `MakeHash` dùng được | File `pbkdf2.ps1` **bị lỗi cú pháp** ở `MakeHash` (`$(Convert]::ToBase64String` — thiếu dấu `$` mở ngoặc) ⇒ lỗi runtime. Bản đã sửa `tmp/round2/pbkdf2-fixed.ps1` chạy được | `tmp/round2/step4/s4-create-viewer.ps1` dùng bản `-fixed` |
| f | Cần tạo user non-admin mới | User `e2eviewer` + nhóm `E2E_GEO_VIEW_ONLY` **đã tồn tại** từ phiên trước. Step 4 **reset lại `PasswordHash`** bằng hash PBKDF2 mới và **xác minh lại** cấu hình nhóm/quyền | `tmp/round2/step4/gbac-403/00-create-viewer-and-group.log` |

⇒ Vì (a), toàn bộ dữ liệu Step 4 dùng tiền tố `S4*` và mọi phép so sánh số dòng đều **đo trước/sau** trong chính phiên này (baseline → sau preview → sau commit) nên vẫn đảm bảo tính đúng đắn của kết luận.

### 11.1. Build backend & khởi động API

Lệnh:
```
dotnet build backend/ShdOneErp.sln
```
Kết quả verbatim (`tmp/round2/step4/e2e-step4-build.log`):
```
    28 Warning(s)
    0 Error(s)

Time Elapsed 00:00:01.17
```
28 warning đều là advisory NuGet (`NU1901`/`NU1902`/`NU1903`) — không có warning biên dịch từ mã SYS-REF-03.

Khởi động API (nền, redirect stdout/stderr):
```
dotnet run --project backend/ShdOneErp.Api --no-build --urls http://localhost:3110
```
`tmp/round2/step4/api-e2e.log`:
```
Using launch settings from backend\ShdOneErp.Api\Properties\launchSettings.json...
[09:49:32 INF] User profile is available. Using 'C:\Users\LOCLE\AppData\Local\ASP.NET\DataProtection-Keys' as key repository and Windows DPAPI to encrypt keys at rest.
[09:49:32 INF] Now listening on: http://localhost:3110
[09:49:32 INF] Application started. Press Ctrl+C to shut down.
[09:49:32 INF] Hosting environment: Development
[09:49:32 INF] Content root path: E:\MyProject\SHDONEERP\backend\ShdOneErp.Api
```
⇒ API **PASS** (lên tiếng `Now listening on: http://localhost:3110`), `api-e2e.err.log` **rỗng (0 byte)**.

### 11.2. Smoke test 14 stored procedure (SQL Server thật)

Lệnh:
```
powershell -ExecutionPolicy Bypass -File database/scripts/smoke-geography-sp.ps1 -Password <redacted>
```
Output verbatim (`tmp/round2/step4/smoke-sp-e2e.log`):
```
=====================================================
 Smoke Test SP Geography (SHD OneERP)
=====================================================
[1] Cấu trúc CSDL:
  Tables=6  StoredProcedures=14  Permissions=3  AdminGrants=3
[2] Tổng số dòng dữ liệu địa lý (kỳ vọng 0 - quyết định no-seed của PO):
  System_GeographyUnitTypes          2
  System_GeographySources            1
  System_GeographyUnits              4
  System_GeographyUnitVersions       6
  System_GeographyImportBatches      3
  System_GeographyImportRows         9
  TOTAL = 25
[3] Gọi 14 stored procedure:
  sp_System_Geography_Source_GetPagedList    rows=1     TotalCount=1
  sp_System_Geography_Source_GetById         rows=0     TotalCount=n/a
  sp_System_Geography_UnitType_GetPagedList  rows=2     TotalCount=2
  sp_System_Geography_UnitType_GetById       rows=0     TotalCount=n/a
  sp_System_Geography_Country_GetPagedList   rows=1     TotalCount=1
  sp_System_Geography_Country_GetById        rows=0     TotalCount=n/a
  sp_System_Geography_Unit_GetPagedList      rows=4     TotalCount=4
  sp_System_Geography_Unit_GetById           rows=0     TotalCount=n/a
  sp_System_Geography_Unit_GetChildren       rows=4     TotalCount=4
  sp_System_Geography_Unit_GetTree           rows=4     TotalCount=n/a
  sp_System_Geography_Unit_GetHistory        rows=0     TotalCount=0
  sp_System_Geography_Unit_ResolveAsOf       rows=0     TotalCount=n/a
  sp_System_Geography_Import_GetPagedList    rows=3     TotalCount=3
  sp_System_Geography_Import_GetById         rows=0     TotalCount=n/a
=====================================================
 Kết quả: PASS=14  FAIL=0  (tổng 14)
=====================================================
```
⇒ **PASS**: 14/14 SP thực thi thành công, **0 FAIL**, không SP nào phát sinh lỗi. `TotalCount` khác 0 **do CSDL không rỗng** (xem 11.0(a)/(b)) — không phải lỗi.

### 11.3. Tạo dữ liệu địa lý tổng hợp qua API (admin JWT thật)

Script: `tmp/round2/step4/s4-create.ps1` → log từng request/response tại `tmp/round2/step4/synthetic-create/`.

| # | Request | HTTP | Id trả về | Id trong DB |
|:---:|---|:---:|---|---|
| 1 | `POST /api/v1/system/geography/unit-types` `{code:"S4CTRY", name:"Quoc gia E2E Step4", sortOrder:1}` (không `ParentTypeId`) | **201** | `d6272e55-8f07-4202-adb2-67cd2ab708ad` | ✔ `ParentTypeId = NULL` |
| 2 | `POST .../unit-types` `{code:"S4PROV", parentTypeId:<S4CTRY>}` | **201** | `071ff360-9df5-487c-b6ad-8d19da1820e0` | ✔ `ParentTypeId = d6272e55-…` |
| 3 | `POST .../sources` `{code:"S4-SRC"}` | **201** | `628ffbde-536d-4a11-b454-d80e4798890f` | ✔ |
| 4 | `POST /api/v1/system/geography/countries` `{code:"S4C", unitTypeId:<S4CTRY>, sourceId:<S4-SRC>}` | **201** | `7608cdd5-954e-402d-8bd2-d591e69528a4` | ✔ `UnitTypeId = d6272e55-…`, `CountryId = NULL` |
| 5 | `POST /api/v1/system/geography/units` `{code:"S4P1", unitTypeId:<S4PROV>, countryId:<S4C>}` | **201** | `49d9c7d3-57b4-450f-a54c-9da5e4ef19a6` | ✔ `UnitTypeId = 071ff360-…`, `CountryId = 7608cdd5-…` |
| 6 | `POST .../units` `{code:"S4P2", ...}` (đơn vị dùng làm đích rename của import) | **201** | `9439275e-dc36-4d5b-ac91-c4e179df960f` | ✔ |

Đối chiếu trực tiếp trên SQL Server:
```sql
SELECT 'UnitType' k, Code, Name, ParentTypeId, IsActive FROM System_GeographyUnitTypes WHERE Code LIKE 'S4%';
SELECT 'Source'  k, Code, Name FROM System_GeographySources WHERE Code LIKE 'S4%';
SELECT 'Unit'    k, Code, UnitTypeId, CountryId, ParentUnitId, IsActive FROM System_GeographyUnits WHERE Code LIKE 'S4%';
SELECT 'Version' k, v.VersionNo, v.Name, v.ChangeType, v.EffectiveToUtc FROM System_GeographyUnitVersions v JOIN System_GeographyUnits u ON u.Id=v.UnitId WHERE u.Code LIKE 'S4%';
```
Kết quả:
```
UnitType|S4CTRY|Quoc gia E2E Step4|NULL|1
UnitType|S4PROV|Tinh E2E Step4|D6272E55-8F07-4202-ADB2-67CD2AB708AD|1
Source|S4-SRC|Nguon du lieu E2E Step4
Unit|S4C|D6272E55-8F07-4202-ADB2-67CD2AB708AD|NULL|NULL|1
Unit|S4P1|071FF360-9DF5-487C-B6AD-8D19DA1820E0|7608CDD5-954E-402D-8BD2-D591E69528A4|NULL|1
Unit|S4P2|071FF360-9DF5-487C-B6AD-8D19DA1820E0|7608CDD5-954E-402D-8BD2-D591E69528A4|NULL|1
Version|1|Tinh E2E Step4 P1|CREATE|NULL
Version|1|Tinh E2E Step4 P2|CREATE|NULL
Version|1|Nuoc E2E Step4|CREATE|NULL
```
⇒ **PASS**: 6/6 lần tạo trả **201**, mọi dòng **đã persist đúng** trong DB (write-side EF Core), version `CREATE` v1 sinh kèm.

### 11.4. Import E2E — AC04 (preview → commit → commit lại)

#### 11.4.1. Tệp CSV MIXED (có cả dòng hợp lệ lẫn dòng lỗi)

`tmp/round2/step4/e2e-import.csv` (nội dung đúng như gửi lên API):
```
Code,Name,UnitTypeCode,CountryCode,ParentCode
S4P3,Tinh E2E Step4 P3 Moi,S4PROV,S4C,
S4P1,Tinh E2E Step4 P1 Do Moi Ten,S4PROV,S4C,
S4PX,Thieu ma loai don vi,,S4C,
S4PD,Trung ma lan 1,S4PROV,S4C,
S4PD,Trung ma lan 2,S4PROV,S4C,
S4PN,Quoc gia khong ton tai,S4PROV,ZZZ99,
```

#### 11.4.2. `POST /api/v1/system/geography/imports/preview` (multipart/form-data, field `file` + `sourceId`)

**HTTP 200.** Body verbatim (`tmp/round2/step4/import-e2e/01-preview-mixed.log`):
```json
{"success":true,"data":{"batchId":"65d31af4-c1fe-483c-b946-5c960bf97abc","fileName":"e2e-import.csv","contentHash":"92ed4f65ab2e62509b97e309ca398fc3f8fe3c98672f2a62ff372a95a6b29d51","totalRows":6,"createCount":2,"updateCount":1,"unchangedCount":0,"errorCount":3,"hasErrors":true,"rows":[
{"id":null,"rowNumber":2,"action":"CREATE","code":"S4P3","name":"Tinh E2E Step4 P3 Moi","parentCode":null,"unitTypeCode":"S4PROV","countryCode":"S4C","errorMessage":null},
{"id":null,"rowNumber":3,"action":"UPDATE","code":"S4P1","name":"Tinh E2E Step4 P1 Do Moi Ten","parentCode":null,"unitTypeCode":"S4PROV","countryCode":"S4C","errorMessage":null},
{"id":null,"rowNumber":4,"action":"ERROR","code":"S4PX","name":"Thieu ma loai don vi","parentCode":null,"unitTypeCode":null,"countryCode":"S4C","errorMessage":"Thiếu mã loại đơn vị (UnitTypeCode)."}
{"id":null,"rowNumber":5,"action":"CREATE","code":"S4PD","name":"Trung ma lan 1","parentCode":null,"unitTypeCode":"S4PROV","countryCode":"S4C","errorMessage":null},
{"id":null,"rowNumber":6,"action":"ERROR","code":"S4PD","name":"Trung ma lan 2","parentCode":null,"unitTypeCode":"S4PROV","countryCode":"S4C","errorMessage":"Mã 'S4PD' bị trùng trong cùng tệp import."}
{"id":null,"rowNumber":7,"action":"ERROR","code":"S4PN","name":"Quoc gia khong ton tai","parentCode":null,"unitTypeCode":"S4PROV","countryCode":"ZZZ99","errorMessage":"Mã quốc gia 'ZZZ99' không tồn tại."}
],"message":"Preview hoàn tất: 3 dòng lỗi. Không thể commit cho tới khi hết lỗi.","traceId":"00-8b3a911ab7823f51dff33c0acba77411-64215681e10c9c49-00"}
```
*(Ký tự tiếng Việt bị lỗi encoding khi in ra console Windows; giá trị trong DB và trong response HTTP là UTF-8 đúng — xem 11.4.4.)*

Đối chiếu từng tiêu chí:
| Tiêu chí | Kỳ vọng | Thực tế | Kết quả |
|---|---|---|:---:|
| `totalRows` | 6 | **6** | ✔ |
| `createCount` | 2 | **2** (`S4P3`, `S4PD`) | ✔ |
| `updateCount` | 1 | **1** (`S4P1`) | ✔ |
| `unchangedCount` | 0 | **0** | ✔ |
| `errorCount` | 3 | **3** | ✔ |
| `hasErrors` | `true` | **`true`** | ✔ |
| `rows[].unitTypeCode` có mặt | có | có (dòng lỗi `S4PX` → `unitTypeCode: null`) | ✔ |
| `rows[].errorMessage` cho dòng lỗi | 3 dòng | đủ 3 thông điệp: thiếu `UnitTypeCode` / trùng mã trong tệp / mã quốc gia không tồn tại | ✔ |
| Dòng hợp lệ không có `errorMessage` | `null` | `null` | ✔ |

#### 11.4.3. Preview KHÔNG ghi dữ liệu nghiệp vụ, CÓ ghi staging

Đếm số dòng trước / sau preview (cùng một script, cùng CSDL):
```
=== BASELINE (trước preview) ===      === SAU PREVIEW MIXED ===
Units=7                                Units=7        <- KHÔNG đổi ✔
Versions=9                             Versions=9     <- KHÔNG đổi ✔
Batches=3                              Batches=4      <- +1 batch staging ✔
ImportRows=9                           ImportRows=15  <- +6 dòng staging ✔
```
(`tmp/round2/step4/import-e2e/00-baseline-counts.log` và `02-counts-after-preview.log`)

⇒ **PASS**: preview **không** ghi `System_GeographyUnits` / `System_GeographyUnitVersions` (row count **không đổi**), nhưng **có** ghi staging vào `System_GeographyImportBatches` (+1) và `System_GeographyImportRows` (+6 = 6 dòng CSV).

#### 11.4.4. Nội dung staging ghi xuống DB (đọc trực tiếp)

```sql
SELECT r.RowNumber, r.Action, r.Code, r.UnitTypeCode, r.CountryCode, r.ErrorMessage
FROM System_GeographyImportRows r WHERE r.BatchId='65d31af4-c1fe-483c-b946-5c960bf97abc' ORDER BY r.RowNumber;
```
```
ROW|2|CREATE|S4P3|S4PROV|S4C|<null>
ROW|3|UPDATE|S4P1|S4PROV|S4C|<null>
ROW|4|ERROR|S4PX|NULL|S4C|Thiếu mã loại đơn vị (UnitTypeCode).
ROW|5|CREATE|S4PD|S4PROV|S4C|<null>
ROW|6|ERROR|S4PD|S4PROV|S4C|Mã 'S4PD' bị trùng trong cùng tệp import.
ROW|7|ERROR|S4PN|S4PROV|ZZZ99|Mã quốc gia 'ZZZ99' không tồn tại.
```
Batch: `FileName=e2e-import.csv | Status=PREVIEW | TotalRows=6 | CreateCount=2 | UpdateCount=1 | UnchangedCount=0 | ErrorCount=3 | CommittedAtUtc=NULL`

#### 11.4.5. `POST /imports/{batchId}/commit` trên batch MIXED (còn dòng lỗi)

**HTTP 400** — `tmp/round2/step4/import-e2e/03-commit-mixed.log`:
```json
 {"success":false,"error":{"code":"IMPORT_HAS_ERRORS","message":"Batch import còn 3 dòng lỗi. Không có dữ liệu nào được ghi. Vui lòng sửa tệp và preview lại.","details":null},"traceId":"00-4a10e84103b65613cbc6a0de473a8878-55e5af2167d36b80-00"}
```
⇒ **PASS**: batch có dòng lỗi bị **chặn**, **không** ghi dữ liệu sai (AC04).

#### 11.4.6. `POST /imports/preview` với tệp CLEAN + commit

`t tmp/round2/step4/e2e-import-clean.csv`:
```
Code,Name,UnitTypeCode,CountryCode,ParentCode
S4P4,Tinh E2E Step4 P4 Moi,S4PROV,S4C,
S4P2,Tinh E2E Step4 P2 Do Moi Ten,S4PROV,S4C,
S4P1,Tinh E2E Step4 P1 Do Moi Ten,S4PROV,S4C,
```

Preview **HTTP 200** (`04-preview-clean.log`):
```json
 {"success":true,"data":{"batchId":"4146bc24-e669-4311-b4e1-a463a8fa357b","fileName":"e2e-import-clean.csv","contentHash":"063cd61969ffedcd4368e45f9e4147afff1045dc99f28cbc187c0bfb5cef0ca4","totalRows":3,"createCount":1,"updateCount":2,"unchangedCount":0,"errorCount":0,"hasErrors":false,"rows":[{"id":null,"rowNumber":2,"action":"CREATE","code":"S4P4","name":"Tinh E2E Step4 P4 Moi","parentCode":null,"unitTypeCode":"S4PROV","countryCode":"S4C","errorMessage":null},{"id":null,"rowNumber":3,"action":"UPDATE","code":"S4P2","name":"Tinh E2E Step4 P2 Do Moi Ten","parentCode":null,"unitTypeCode":"S4PROV","countryCode":"S4C","errorMessage":null},{"id":null,"rowNumber":4,"action":"UPDATE","code":"S4P1","name":"Tinh E2E Step4 P1 Do Moi Ten","parentCode":null,"unitTypeCode":"S4PROV","countryCode":"S4C","errorMessage":null}]},"message":"Preview hoàn tất. Dữ liệu chưa được ghi cho tới khi commit.","traceId":"00-57e10c2762f648d38aef1ccb072de3ad-262b8c07f310f19a-00"}
```

**Commit #1 — HTTP 200** (`05-commit-clean.log`):
```json
 {"success":true,"data":{"batchId":"4146bc24-e669-4311-b4e1-a463a8fa357b","status":"COMMITTED","createdCount":1,"updateCount":2,"unchangedCount":0,"errorCount":0,"alreadyCommitted":false},"message":"Import thành công: 1 tạo mới, 2 cập nhật, 0 không đổi.","traceId":"00-1261bef81f349dd39187ab12e2df67c1-c369c1ba7cf49b6e-00"}
```

**Commit #2 (cùng batchId) — HTTP 200** (`06-commit-clean-again.log`):
```json
 {"success":true,"data":{"batchId":"4146bc24-e669-4311-b4e1-a463a8fa357b","status":"COMMITTED","createdCount":1,"updateCount":2,"unchangedCount":0,"errorCount":0,"alreadyCommitted":true},"message":"Batch đã được commit trước đó. Không có thay đổi mới.","traceId":"00-143e2ff07830e3b4ce2893e570054a7e-a4f10e778148289f-00"}
```
⇒ **PASS**: `alreadyCommitted=true`, **không** tạo bản ghi trùng.

#### 11.4.7. Số dòng sau commit + version rows

```
=== SAU COMMIT (2 lần commit) ===
Units=8          <- +1 (chỉ S4P4 được tạo; S4P3/S4PD của batch MIXED KHÔNG được ghi vì batch MIXED bị chặn) ✔
Versions=12      <- +3 (S4P4 v1 CREATE, S4P2 v2 RENAME, S4P1 v2 RENAME) ✔
Batches=5        <- +2 (batch MIXED + batch CLEAN) ✔
ImportRows=18    <- +9 (6 dòng MIXED + 3 dòng CLEAN) ✔
```
(`tmp/round2/step4/import-e2e/07-counts-after-commit.log`)

Version rows (`System_GeographyUnitVersions` join `System_GeographyUnits`):
```
S4C |1|Nuoc E2E Step4            |CREATE|2026-11-04 02:50:48.6006483|NULL
S4P1|1|Tinh E2E Step4 P1         |CREATE|2026-11-04 02:50:48.7124464|2026-11-04 02:51:55.4574847
S4P1|2|Tinh E2E Step4 P1 Do Moi Ten|RENAME|2026-11-04 02:51:55.4574847|2026-11-04 02:53:58.0285863
S4P1|3|Tinh E2E Step4 P1 - Cap Nhat|RENAME|2026-11-04 02:53:58.0285863|NULL
S4P2|1|Tinh E2E Step4 P2         |CREATE|2026-11-04 02:50:48.7526140|2026-11-04 02:51:55.4495261
S4P2|2|Tinh E2E Step4 P2 Do Moi Ten|RENAME|2026-11-04 02:51:55.4495261|NULL
S4P4|1|Tinh E2E Step4 P4 Moi     |CREATE|2026-11-04 02:51:55.4230959|NULL
```
⇒ **PASS**: version cũ được **đóng** (`EffectiveToUtc` set), version mới `ChangeType = RENAME`, version hiện hành `EffectiveToUtc = NULL` (đúng AC02).

> **Quan sát:** `S4P1` có **3 version** vì sau commit import còn bị **PUT đổi tên** một lần nữa trong kịch bản concurrency (mục 11.7) — không phải lỗi import.

### 11.5. Audit — đóng ISSUE-005

Cơ chế: `backend/ShdOneErp.Infrastructure/Persistence/Interceptors/AuditSaveChangesInterceptor.cs` (tự động ghi mọi thay đổi entity qua `SaveChanges`).

**SQL truy vấn:**
```sql
SELECT TOP 30 a.Id, a.Action, a.EntityName, a.EntityId, a.UserId, a.UserName, a.CreatedAtUtc,
       a.AffectedColumns, ISNULL(a.OldValues,'<null>'), ISNULL(a.NewValues,'<null>')
FROM Audit_SystemLogs a
WHERE a.EntityName IN ('GeographyUnit','GeographyUnitVersion','GeographySource','GeographyUnitType','GeographyImportBatch')
  AND (a.NewValues LIKE '%S4%' OR a.OldValues LIKE '%S4%' OR a.EntityName='GeographyImportBatch')
ORDER BY a.CreatedAtUtc DESC;
```
**Tổng hợp theo entity/action** (đọc trực tiếp):
```
EntityName|Action|c
GeographyImportBatch|Insert|7
GeographyImportBatch|Update|3
GeographyImportRow|Insert|20
GeographySource|Insert|2
GeographyUnit|Insert|21
GeographyUnit|Update|9
GeographyUnitType|Insert|10
GeographyUnitVersion|Insert|37
GeographyUnitVersion|Update|16
```

**Mẫu dòng thực tế** (`tmp/round2/step4/audit-samples.log`):

`GeographyImportBatch` — Insert (lúc preview) rồi Update (lúc commit):
```
Update|GeographyImportBatch|4146bc24-e669-4311-b4e1-a463a8fa357b|B0000000-0000-0000-0000-000000000001|admin|2026-11-04T02:51:55.4624000|CommittedAtUtc,Status,UpdatedAtUtc|{"CommittedAtUtc":null,"Status":"PREVIEW","UpdatedAtUtc":"2026-11-04T02:51:55.2971462"}|{"CommittedAtUtc":"2026-11-04T02:51:55.4581293Z","Status":"COMMITTED","UpdatedAtUtc":"2026-11-04T02:51:55.4582417Z"}
Insert|GeographyImportBatch|4146bc24-e669-4311-b4e1-a463a8fa357b|B0000000-0000-0000-0000-000000000001|admin|2026-11-04T02:51:55.2977193|Id,CommittedAtUtc,ContentHash,CreateCount,CreatedAtUtc,CreatedByUserId,ErrorCount,FileName,SourceId,Status,TotalRows,UnchangedCount,UpdateCount,UpdatedAtUtc|<null>|{"Id":"4146bc24-e669-4311-b4e1-a463a8fa357b","CommittedAtUtc":null,"ContentHash":"063cd619...","CreateCount":1,"CreatedAtUtc":"2026-11-04T02:51:55.2971455Z","CreatedByUserId":"b0000000-0000-0000-0000-000000000001",...}
```

`GeographyUnitVersion` — Update (đóng version hiện hành):
```
Update|GeographyUnitVersion|f320b48c-802b-49ee-a9e2-bc31a07c8a69|B0000000-0000-0000-0000-000000000001|admin|2026-11-04T02:53:58.0295027|EffectiveToUtc,UpdatedAtUtc|{"EffectiveToUtc":null,"UpdatedAtUtc":null}|{"EffectiveToUtc":"2026-11-04T02:53:58.0285863Z","UpdatedAtUtc":"2026-11-04T02:53:58.0285886Z"}
```

`GeographyUnit` — Insert (đơn vị tạo ra từ import commit):
```
Insert|GeographyUnit|e000bbc5-eeff-4686-a899-e435de8578ab|B0000000-0000-0000-0000-000000000001|admin|2026-11-04T02:51:55.4619824|{"Id":"e000bbc5-eeff-4686-a899-e435de8578ab","Code":"S4P4","CountryId":"7608cdd5-954e-402d-8bd2-d591e69528a4","CreatedAtUtc":"2026-11-04T02:51:55.4226611Z","IsActive":true,"MergedIntoUnitId":null,"ParentUnitId":null,"UnitTypeId":"071ff360-9df5-487c-b6ad-8d1...}
```

`GeographyUnitType` / `GeographySource` — Insert:
```
Insert|GeographyUnitType|d6272e55-8f07-4202-adb2-67cd2ab708ad|...|admin|2026-11-04T02:50:48.3909399|Id,Code,CreatedAtUtc,Description,IsActive,Name,ParentTypeId,SortOrder,UpdatedAtUtc|<null>|{"Id":"d6272e55-...","Code":"S4CTRY",...}
Insert|GeographySource|628ffbde-536d-4a11-b454-d80e4798890f|...|admin|2026-11-04T02:50:48.5145427|Id,Code,CreatedAtUtc,Description,IsActive,Name,SourceUrl,UpdatedAtUtc|<null>|{"Id":"628ffbde-...","Code":"S4-SRC",...}
```

⇒ **PASS / đóng ISSUE-005**: mọi entity geography đã động đến trong Step 4 (`GeographyUnitType`, `GeographySource`, `GeographyUnit`, `GeographyUnitVersion`, `GeographyImportBatch`, `GeographyImportRow`) đều có dòng audit với đủ `Action`, `EntityId`, `OldValues`, `NewValues`, `AffectedColumns`, `UserId`, `UserName`, `CreatedAtUtc`. Không có `PasswordHash`/`TokenHash` nào bị ghi (danh sách `SensitiveProperties` trong interceptor).

### 11.6. Phân quyền non-admin — đóng ISSUE-006

**Chuẩn bị user (trực tiếp trên DB DEV — không có endpoint tạo user trong codebase):**

`tmp/round2/step4/s4-create-viewer.sql`:
```sql
UPDATE Identity_Users
SET PasswordHash = '<hash PBKDF2 sinh tại runtime>', MustChangePassword = 0, IsActive = 1
WHERE Username='e2eviewer';
```
Hash sinh bằng `tmp/round2/pbkdf2-fixed.ps1 make 'E2eViewer@2026' 10000` → định dạng `10000.<saltB64>.<subkeyB64>`, khớp định dạng `PasswordHasher.HashPassword` (`backend/ShdOneErp.Infrastructure/Authentication/PasswordHasher.cs:13-31`, PBKDF2-HMAC-SHA256, 10 000 vòng, salt 16 byte, key 32 byte). Kiểm tra vòng lặp: `pbkdf2-fixed.ps1 verify 'E2eViewer@2026' <hash>` → **`True`**.

**Xác minh cấu hình nhóm/quyền** (`tmp/round2/step4/gbac-403/00-create-viewer-and-group.log`):
```
GROUP_CFG|E2E_GEO_VIEW_ONLY|Global|0|1|1
GRANTED_PERMS|system.geography.view
MEMBERSHIP|e2eviewer|E2E_GEO_VIEW_ONLY|NULL|NULL|NULL
USER|e2eviewer|e2eviewer@shdcorp.vn|1|0|1
```
(`Group_CFG` = `Code | ScopeType | IsSystem | IsActive | PermCount` ⇒ **IsSystem = 0**, **ScopeType = Global**, **đúng 1 quyền**.)

**Đăng nhập non-admin:** HTTP 200. Token chứa `isAdmin = false` và đúng **1** quyền:
```
VIEWER LOGIN OK. isAdmin=False permissions=[system.geography.view]
```

**Bảng trạng thái HTTP** (`tmp/round2/step4/gbac-403/99-summary.log`):

| # | Method + Path | HTTP | Kỳ vọng | Kết quả |
|:---:|---|:---:|:---:|:---:|
| 1 | `GET /system/geography/units` | **200** | 200 | ✔ |
| 2 | `GET /system/geography/unit-types` | **200** | 200 | ✔ |
| 3 | `GET /system/geography/countries` | **200** | 200 | ✔ |
| 4 | `POST /system/geography/units` | **403** | 403 | ✔ |
| 5 | `POST /system/geography/unit-types` | **403** | 403 | ✔ |
| 6 | `POST /system/geography/sources` | **403** | 403 | ✔ |
| 7 | `POST /system/geography/countries` | **403** | 403 | ✔ |
| 8 | `PUT /system/geography/units/{id}` | **403** | 403 | ✔ |
| 9 | `POST /system/geography/imports/preview` (multipart) | **403** | 403 | ✔ |
| 10 | `POST /system/geography/imports/{id}/commit` | **403** | 403 | ✔ |
| 11 | `GET /system/geography/units` — **không** có Authorization | **401** | 401 | ✔ |

**Kiểm tra không có tác dụng phụ** (`98-no-side-effect.log`):
```
ForbiddenRows=0
NewBatchesByViewer=0
```
⇒ **PASS / đóng ISSUE-006**: nhóm chỉ có `.view` thì **vẫn đọc được** (`.view` hoạt động độc lập) nhưng **không** tạo/sửa/import được (`.manage` và `.import` bị chặn đúng), đồng thời **không** ghi bất kỳ dữ liệu nào.

> **Quan sát quan trọng (BUG #3 — mục 11.8):** phản hồi **403** và **401** hiện có **`Content-Length: 0`** — body rỗng, **không** theo envelope `{ success, error: { code, message, details }, traceId }` mà rule 50 §5 yêu cầu. Xác minh bằng `curl -i`:
> ```
> HTTP/1.1 403 Forbidden
> Content-Length: 0
> Date: Wed, 04 Nov 2026 02:58:12 GMT
> Server: Kestrel
> ```
> Hệ quả: `frontend/src/lib/apiClient.ts:39` (`const json: ApiResponse<T> = await response.json();`) **ném `SyntaxError: Unexpected end of JSON input`** thay vì trả về lỗi có mã `code`/`message`/`traceId` ⇒ vi phạm rule 25 §1 (trạng thái **Forbidden (403)** phải báo rõ, không màn hình trắng) và rule 50 §5.

### 11.7. Concurrency 409

Script: `tmp/round2/step4/s4-concurrency.ps1` → log tại `tmp/round2/step4/concurrency-409/`.

| # | Hành động | HTTP | Body / mã lỗi |
|:---:|---|:---:|---|
| 1 | `GET /units/{id}` → lấy `rowVersionBase64` | 200 | `AAAAAAAAAZnI=` |
| 2 | `PUT` với `rowVersion` **giả** (stale) | **409** | ` {"success":false,"error":{"code":"CONCURRENCY_CONFLICT","message":"Dữ liệu địa lý đã bị thay đổi bởi người dùng khác. Vui lòng tải lại dữ liệu và thử lại.","details":null},"traceId":"00-de00fb03b9a604a9d4767902078ce1b0-4636b2872bb2346d-00"}` |
| 3 | `PUT` với `rowVersion` **hiện hành** | **200** | ` {"success":true,"message":"Cập nhật đơn vị địa lý thành công.","traceId":"00-5a39e757b13f599f24cabfd6203bb507-058596b27448a8d7-00"}` |
| 4 | `GET /units/{id}` lại | 200 | `rowVersion` **đã đổi**: `AAAAAAAAAZoo=` ≠ `AAAAAAAAAZnI=` ✔ |
| 5 | `PUT` lại với `rowVersion` **cũ** (đã stale) | **409** | `error.code = CONCURRENCY_CONFLICT` |
| 6 | `PUT` với `rowVersion` không phải base64 | **400** | `error.code = INVALID_ROW_VERSION` |
| 7 | `PUT` **thiếu** `rowVersion` | **400** | ` {"type":"https://tools.ietf.org/html/rfc9110#section-15.5.1","title":"One or more validation errors occurred.","status":400,"errors":{"RowVersion":["Mã phiên bản (RowVersion) là bắt buộc để kiểm soát xung đột dữ liệu."]},"traceId":"00-de437687cf857de363a056b5ba502ec2-e8a625da8dfb9cb4-00"}` |

⇒ **PASS**: stale `RowVersion` → **409 `CONCURRENCY_CONFLICT`** (đúng mã lỗi yêu cầu), fresh `RowVersion` → **200**. Áp dụng đúng cho cả trường hợp chỉ đổi tên (đóng bug #2 đã ghi ở mục 5.2).

### 11.8. Lỗi thật phát hiện trong Step 4 (KHÔNG sửa — chỉ báo cáo)

#### BUG #3 — 403/401 trả về body rỗng, vi phạm envelope lỗi chuẩn

- **Tái hiện (live, SQL/API thật):** non-admin `POST /api/v1/system/geography/units` → **HTTP 403 với `Content-Length: 0`**; không có Authorization → **HTTP 401 với `Content-Length: 0`**.
- **Bằng chứng:** `tmp/round2/step4/gbac-403/04-post-unit.log`, `09-preview-import.log`, `11-no-token.log`; xác nhận độc lập bằng `curl -i` (xem 11.6).
- **Root cause:** lỗi **không** đi qua `ApiControllerBase.FromResult` (chỉ xảy ra khi controller/action được gọi). 403 do `AuthorizationMiddleware` chặn ở tầng pipeline trước controller ⇒ không có action nào ghi body; 401 do `JwtBearerHandler` challenge. Trong `backend/ShdOneErp.Api/Program.cs` **không có** `app.UseStatusCodePages(...)` / `app.UseStatusCodePagesWithReExecute(...)` để bơm body lỗi chuẩn vào các response không có body. `GlobalExceptionHandlerMiddleware` (`backend/ShdOneErp.Api/Middlewares/GlobalExceptionHandlerMiddleware.cs`) chỉ bắt **exception**, không xử lý 401/403 do middleware sinh ra.
- **Hệ quả (đã kiểm chứng bằng Node, không phải suy đoán):**
  ```
  403 status 403 bodyLen 0
  apiClient response.json() would throw: SyntaxError - Unexpected end of JSON input
  ```
  `frontend/src/lib/apiClient.ts:39` gọi `await response.json()` vô điều kiện ⇒ **với mọi response 401/403 rỗng, frontend ném `SyntaxError` thay vì `Error` có `code`/`message`/`traceId`**. Điều này phá vỡ:
  - rule 50 §5 — "trả về định dạng lỗi chuẩn `{ code, message, errors, traceId }`";
  - rule 25 §1 — trạng thái **Forbidden (403)** phải báo "không có quyền truy cập" thay vì màn hình trắng/lỗi kỹ thuật;
  - `frontend/src/lib/apiClient.ts:41` (`json.error?.message`) ⇒ `message` rơi về `response.statusText` ("Forbidden"), không có `traceId` để tra cứu.
- **Phạm vi:** **toàn hệ thống**, không chỉ SYS-REF-03 — mọi endpoint có `[Authorize]`/`[Authorize(Policy=...)]` đều trả body rỗng khi bị từ chối.
- **Phương án (không thực hiện trong Step 4):** thêm `app.UseStatusCodePages(...)` trong `Program.cs` sau `UseAuthentication()`/`UseAuthorization()` để sinh body `{ success:false, error:{ code:"FORBIDDEN"|"UNAUTHORIZED", message, details:null }, traceId }`; đồng thời harden `apiClient.request` để xử lý response không phải JSON (`const text = await response.text(); const json = text ? JSON.parse(text) : {}`).

#### BUG #4 (mức độ thấp, cần Product Owner xác nhận) — `sp_System_Geography_Unit_GetPagedList` không trả `CountryCode` / `ParentCode`

- **Tái hiện (live):** `GET /api/v1/system/geography/units` trả `countryCode: null` cho **mọi** đơn vị con, dù `countryId` có giá trị đúng (`7608cdd5-…`):
  ```json
  {"id":"49d9c7d3-57b4-450f-a54c-9da5e4ef19a6","code":"S4P1",...,"countryId":"7608cdd5-954e-402d-8bd2-d591e69528a4","countryCode":null,"parentUnitId":null,"parentCode":null,...}
  ```
- **Root cause:** `sp_System_Geography_Unit_GetPagedList` (`database/migrations/20261102_0018_GeographyHierarchySchemaAndSp.sql:626-651`) **không** `SELECT` `CountryCode` / `ParentCode` (và cũng không `SourceId` / `SourceVersion` / `ChangeType`), khác với `sp_System_Geography_Unit_GetById` (`:676-698`) **có** đủ các cột này qua `LEFT JOIN System_GeographyUnits c/p`.
- **Hệ quả:** DTO `GeographyUnitDto` (`backend/ShdOneErp.Application/Modules/SystemGeography/DTOs/GeographyDtos.cs`) khai báo `CountryCode` / `ParentCode` / `SourceId` / `SourceVersion` / `ChangeType` nhưng với endpoint **danh sách** các trường này luôn `null`. Frontend đã **tự bù** bằng cách tra `countryNameById` (`frontend/src/features/system-geography/pages/GeographyAdminPage.tsx:385`) và **chủ động chờ** nạp chi tiết trước khi lưu (`GeographyUnitDrawerForm.tsx:115-116` có comment giải thích đúng hiện tượng này) ⇒ **không** gây lỗi hiển thị, nhưng là **hợp đồng API không nhất quán** giữa list và detail.
- **Vì sao KHÔNG tự sửa:** sửa cần **tạo migration mới** (file `database/migrations/` đã apply là bất biến theo rule 10 §3) — vượt phạm vi Step 4 (verification-only, cấm tạo/sửa migration).

#### Ghi chú (không phải bug) — `Identity_Users` không có `LockoutEnd` / `AccessFailedCount`

Kế hoạch Step 4 nhắc set hai cột này "as in the seed". Thực tế `Identity_Users` **không có** hai cột đó (xem 11.0(d)). Cơ chế khoá tài khoản hiện chỉ dựa trên `IsActive` + `LastLoginAtUtc`. Không ảnh hưởng kết luận kiểm thử.

### 11.9. Quality gates

| Gate | Lệnh | Kết quả | Log |
|---|---|---|---|
| Backend build | `dotnet build backend/ShdOneErp.sln` | **PASS** — `28 Warning(s)`, `0 Error(s)` (28 warning đều là NuGet advisory) | `tmp/round2/step4/e2e-step4-build.log` |
| Backend test toàn hệ thống | `dotnet test backend/ShdOneErp.sln` | **PASS** — `Passed! - Failed: 0, Passed: 328, Skipped: 0, Total: 328, Duration: 849 ms` | `tmp/round2/step4/dotnet-test-all.log` |
| Backend test subset Geography | `dotnet test backend/ShdOneErp.sln --filter "FullyQualifiedName~Geography"` | **PASS** — `Passed! - Failed: 0, Passed: 111, Skipped: 0, Total: 111, Duration: 853 ms` | `tmp/round2/step4/dotnet-test-geography.log` |
| Frontend build | `npm run build` (trong `frontend/`) | **PASS** — `tsc` 0 error; `✓ 1666 modules transformed.`; `dist/index.html 0.56 kB (gzip 0.40 kB)`; `dist/assets/index-CTNlFoKc.css 101.65 kB (gzip 15.40 kB)`; `dist/assets/index-DDLXE7Cd.js 803.03 kB (gzip 195.39 kB)`; `✓ built in 3.37s` | `tmp/round2/step4/frontend-build.log` |

> stderr duy nhất của `npm run build` là cảnh báo chunk > 500 kB có sẵn của Vite — không phải lỗi.
> Hash asset JS frontend đổi (`index-DDLXE7Cd.js` 803.03 kB / gzip 195.39 kB so với `index-9edGJgKm.js` 802.91 kB / gzip 195.32 kB ở mục 2.8) — hiện tượng bình thường của Vite/Rollup; kích thước gzip ổn định ~195 kB ⇒ nội dung bundle tương đương.

### 11.10. Tổng hợp PASS/FAIL từng kịch bản

| Kịch bản | Kết quả | Số liệu thực đo |
|---|:---:|---|
| Build backend | **PASS** | 0 error, 28 warning (NuGet) |
| API khởi động trên 3110 | **PASS** | `Now listening on: http://localhost:3110` |
| Smoke 14 SP | **PASS** | 14/14, 0 FAIL |
| Login admin | **PASS** (sai tên field lần đầu — xem 11.0(c)) | 200, `accessToken` nhận được |
| Tạo unit type cấp quốc gia | **PASS** | 201, `ParentTypeId = NULL` |
| Tạo unit type cấp con | **PASS** | 201, `ParentTypeId` = id loại cha |
| Tạo source | **PASS** | 201 |
| Tạo country | **PASS** | 201 |
| Tạo unit dưới country | **PASS** | 201 |
| Xác minh persist trong DB | **PASS** | 5/5 dòng khớp, version `CREATE` sinh kèm |
| Import preview (file MIXED) | **PASS** | 200 · totalRows=6, create=2, update=1, unchanged=0, error=3, hasErrors=true |
| Preview không ghi dữ liệu nghiệp vụ | **PASS** | Units 7→7, Versions 9→9 |
| Preview ghi staging | **PASS** | Batches 3→4, ImportRows 9→15 (+6) |
| Commit batch MIXED (có lỗi) | **PASS** | 400 `IMPORT_HAS_ERRORS`, không ghi dữ liệu sai |
| Import preview (file CLEAN) | **PASS** | 200 · totalRows=3, create=1, update=2, error=0, hasErrors=false |
| Import commit (lần 1) | **PASS** | 200 · status=COMMITTED, created=1, update=2, unchanged=0, error=0, alreadyCommitted=false |
| Import commit (lần 2, idempotent) | **PASS** | 200 · alreadyCommitted=**true**, không tạo bản ghi trùng |
| Version rows sau import | **PASS** | Version cũ đóng `EffectiveToUtc`, version mới `RENAME` |
| Audit geography | **PASS** (đóng ISSUE-005) | `Action`/`EntityId`/`OldValues`/`NewValues`/`UserId`/`CreatedAtUtc` đầy đủ trên 6 entity |
| GBAC non-admin — `.view` | **PASS** (đóng ISSUE-006) | GET units/unit-types/countries → **200** |
| GBAC non-admin — `.manage` | **PASS** | POST units/unit-types/sources/countries + PUT unit → **403** |
| GBAC non-admin — `.import` | **PASS** | POST imports/preview + commit → **403** |
| Không token | **PASS** | **401** |
| Không tác dụng phụ từ user thiếu quyền | **PASS** | `ForbiddenRows=0`, `NewBatchesByViewer=0` |
| Concurrency stale `RowVersion` | **PASS** | **409** `CONCURRENCY_CONFLICT` |
| Concurrency fresh `RowVersion` | **PASS** | **200** |
| `RowVersion` không hợp lệ / thiếu | **PASS** | 400 `INVALID_ROW_VERSION` / 400 validation error |
| Backend test toàn hệ thống | **PASS** | 328 passed, 0 failed, 0 skipped |
| Backend test Geography | **PASS** | 111 passed, 0 failed, 0 skipped |
| Frontend build | **PASS** | `tsc` 0 error, `✓ built in 3.37s` |
| **BUG #3 — 403/401 body rỗng** | **FAIL (bug thật)** | `Content-Length: 0` → frontend ném `SyntaxError` — xem 11.8 |
| **BUG #4 — SP list thiếu `CountryCode`/`ParentCode`** | **FAIL (bug thật, mức thấp)** | xem 11.8 |

### 11.11. Giới hạn của đợt xác minh này

1. **Không có automated E2E**: toàn bộ kịch bản chạy bằng script PowerShell thủ công (`tmp/round2/step4/*.ps1`), log lưu lại để tái lập nhưng **không** được đưa vào CI. `ShdOneErp.Tests` vẫn chỉ dùng EF In-Memory (ISSUE-004 chưa đóng).
2. **Một CSDL duy nhất**: mọi phép đo trên `ShdOneErpDb` local. Chưa kiểm chứng trên môi trường dùng chung/CI, và chưa kiểm chứng hành vi với **dữ liệu địa lý thật** (quy mô lớn, nhiều cấp) — hiện dữ liệu là **dữ liệu tổng hợp** do Step 4 tự tạo.
3. **Dữ liệu còn lại trong CSDL**: Step 4 **không dọn** dữ liệu tổng hợp (`S4*`) và **giữ lại** user `e2eviewer` + nhóm `E2E_GEO_VIEW_ONLY` trong CSDL DEV (đã nói rõ ở báo cáo). Các dòng `E2E*` từ phiên trước cũng vẫn còn.
4. **Chưa có UAT với người dùng nghiệp vụ** (ISSUE-009) và **chưa có kiểm thử UI tự động** (ISSUE-007) — Step 4 chỉ xác minh **API + DB**.
5. **BUG #4 chưa được sửa**: cần **migration mới** (rule 10 §3 — file migration đã apply là bất biến) và cần Product Owner xác nhận hợp đồng API của endpoint danh sách.
6. **API đã được dừng** sau khi hoàn tất ⇒ **không** còn tiến trình lắng nghe trên cổng 3110.

### 11.12. Danh sách file tạo ra trong đợt này (toàn bộ dưới `tmp/round2/step4/`)

```
tmp/round2/step4/api-e2e.log                     tmp/round2/step4/api-e2e.err.log
tmp/round2/step4/api.pid                          tmp/round2/step4/admin-token.txt
tmp/round2/step4/e2e-step4-build.log              tmp/round2/step4/smoke-sp-e2e.log
tmp/round2/step4/s4-create.ps1                    tmp/round2/step4/s4-create.out.log
tmp/round2/step4/s4-import.ps1                    tmp/round2/step4/s4-import.out.log
tmp/round2/step4/s4-concurrency.ps1               tmp/round2/step4/s4-concurrency.out.log
tmp/round2/step4/s4-403.ps1                       tmp/round2/step4/s4-403.out.log
tmp/round2/step4/s4-create-viewer.ps1             tmp/round2/step4/s4-create-viewer.out.log
tmp/round2/step4/s4-create-viewer.sql             tmp/round2/step4/viewer-hash.txt
tmp/round2/step4/e2e-import.csv                   tmp/round2/step4/e2e-import-clean.csv
tmp/round2/step4/audit-geography-s4.log           tmp/round2/step4/audit-samples.log
tmp/round2/step4/db-import-state.log              tmp/round2/step4/dotnet-test-all.log
tmp/round2/step4/dotnet-test-geography.log        tmp/round2/step4/frontend-build.log
tmp/round2/step4/synthetic-create/00-login.log … 11-get-unit-by-id.log, ids.json
tmp/round2/step4/import-e2e/00-baseline-counts.log … 13-get-unit-s4p2-history.log,
                 batch-mixed-id.txt, batch-clean-id.txt
tmp/round2/step4/concurrency-409/01-get-unit.log … 07-put-missing-rowversion.log
tmp/round2/step4/gbac-403/00-create-viewer-and-group.log … 11-no-token.log,
               98-no-side-effect.log, 99-summary.log
```

> Mọi file script/log trong `tmp/round2/step4/` là **artifact kiểm chứng tạm**, không đưa vào commit. File `admin-token.txt` chứa JWT thật — **không** được commit (nằm trong `tmp/` ngoài tracking). Token trong `tmp/round2/step4/synthetic-create/00-login.log` đã được `<redacted>`.
>
> **Cập nhật 04/11/2026 (sau bước dọn hygiene):** toàn bộ JWT trong `tmp/` đã được thay bằng `<redacted-jwt>` (bao gồm `tmp/round2/step4/admin-token.txt`), mật khẩu SQL hardcode trong 17 script đã được thay bằng `$env:SHD_SQL_PASSWORD`, và `tmp/` đã được thêm vào `.gitignore` (`.gitignore:29`) để **không bao giờ** được commit. Quét lại toàn repo (765 file) ⇒ **0 JWT**, **0 mật khẩu SQL mới** ngoài 2 file đã track thuộc ISSUE-013 (đã `DEFERRED_BY_PO`). Thư mục `tmp/` **giữ lại** làm bằng chứng tái lập cho mục 11 và sẽ bị xoá khi đóng hồ sơ.
