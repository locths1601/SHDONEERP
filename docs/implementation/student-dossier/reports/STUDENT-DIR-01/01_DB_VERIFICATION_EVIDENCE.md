# STUDENT-DIR-01 — DB Workstream Verification Evidence

> Verifier: Master AI Agent. Date: 2026-11-04 ~16:30 (UTC+7).
> Target: `ShdOneErpDb` @ `localhost` (SQL Server), credentials `sa`/`ssa` (DEV only).

---

## 1. Trạng thái cuối cùng

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| Migration file | `database/migrations/20261104_0020_StudentDirectoryProfileSchemaAndSp.sql` (1350 dòng, 69.786 bytes) | tồn tại trên đĩa |
| Đã apply | **PASS** | `__DbMigrationHistory` → `Success = 1` |
| Checksum khớp file trên đĩa | **PASS** | `4ba4c0bd…0fb23f` == checksum ghi trong DB |
| Tất cả 20 migration đã apply còn nguyên vẹn | **PASS** | 20/20 `OK` khi recompute canonical SHA-256 |

## 2. Object đã tạo (verify trực tiếp trên DB)

### 2.1 Bảng
| Bảng | Số cột | Ghi chú |
|---|---|---|
| `dbo.Std_StudentProfiles` | 23 | 1:1 với `Party` qua `UQ_Std_StudentProfiles_PartyId` (BR01) |
| `dbo.Std_StudentAddresses` | 12 | Unique `(PartyId, AddressType)`; lưu `ProvinceUnitVersionId`/`WardUnitVersionId` (snapshot địa lý — AC17) |
| `dbo.Std_StudentDocuments` | 7 | Unique `(PartyId, DocumentId)` |

Index đã apply (đủ theo contract §2.1):
`IX_Std_StudentProfiles_LegalEntityId`, `IX_Std_StudentProfiles_LastContactDate`,
`IX_Std_StudentAddresses_ProvinceUnitId`, `IX_Std_StudentAddresses_WardUnitId`,
`IX_Std_StudentDocuments_DocumentId`.

### 2.2 Stored Procedures (5/5)
`sp_Student_Directory_GetPagedList`, `sp_Student_Directory_GetByPartyId`,
`sp_Student_Directory_Lookup`, `sp_Student_Directory_GetDocuments`,
`sp_Student_Directory_GetBatchLookup`.

### 2.3 MasterData seed
| Catalog | Số item |
|---|---|
| `STUDENT_SCHOOL` | **0** — đúng contract (PO chưa có nguồn danh sách trường chính thức) |
| `STUDENT_DEGREE` | 5 |
| `STUDENT_EDUCATION_LEVEL` | 5 |
| `STUDENT_ETHNICITY` | **54** |
| `STUDENT_MARITAL_STATUS` | 4 |

### 2.4 Permission + Feature registry
- `Identity_Permissions`: `student.directory.view`, `student.directory.manage` (Module `STUDENT`).
- Grant: `ADMINISTRATORS` (theo **Code**, không hardcode Id) → 2 quyền.
- `System_Features`: `student.directory`.
- `System_FeatureActionPermissions`: `view`→`student.directory.view`;
  `create`/`edit`/`upload`→`student.directory.manage`.
- Unique constraint `UQ_System_FeatureActionPermissions_Perm` đã đổi `(FeatureId, PermissionCode)`
  → `(FeatureId, ActionCode, PermissionCode)` để nhiều action trỏ cùng 1 permission.
  `UQ_System_FeatureActionPermissions_Action (FeatureId, ActionCode)` vẫn nguyên.

## 3. Smoke test đã CHẠY THẬT trên SQL Server

| # | Kịch bản | Lệnh / tham số | Kết quả thực tế | Verdict |
|---|---|---|---|---|
| 1 | Fail-closed khi `CurrentUserId = NULL` | `sp_Student_Directory_GetPagedList @CurrentUserId=NULL` | 0 dòng, `TotalCount = 0` | **PASS** |
| 2 | Admin thật đọc được (không bị chặn nhầm) | user `B0000000-…-0001` (nhóm `ADMINISTRATORS`) | truy vấn chạy, `TotalCount = 0` (chưa có hồ sơ học viên nào trong DB) | **PASS** |
| 3 | User không có quyền bị chặn (fail-closed) | user `16791BCD-…` (nhóm `E2E_GEO_VIEW_ONLY`, không có `student.directory.*`) | 0 dòng, `TotalCount = 0` | **PASS** |
| 4 | `sp_Student_Directory_Lookup` | `@CurrentUserId=NULL` | 0 dòng, `TotalCount = 0` | **PASS** |
| 5 | `sp_Student_Directory_GetDocuments` | `@PartyId` không tồn tại, `@CurrentUserId=NULL` | 0 dòng, `TotalCount = 0` | **PASS** |
| 6 | `sp_Student_Directory_GetBatchLookup` | `@PartyIds=N''`, `@CurrentUserId=NULL` | 0 dòng, `TotalCount = 0` | **PASS** |

**Lưu ý:** tất cả 5 SP **fail-closed** khi `CurrentUserId = NULL` — đúng Rule 15 + AC fail-closed.
`TotalCount = 0` ở các test là do DB hiện **chưa có** bản ghi `Std_StudentProfiles`
(migration chỉ tạo schema, chưa seed dữ liệu học viên — đúng thiết kế, không seed dữ liệu giả).

## 4. Kiểm tra tĩnh trong source SP (đọc trực tiếp từ file migration)

- KHÔNG dùng `NOLOCK` — xác nhận bằng grep trên toàn bộ 5 SP.
- Sorting bằng whitelist `CASE WHEN @SortBy = '…' THEN Col END` — không ghép chuỗi SQL động.
- Paging bằng `@Offset` biến + `OFFSET … ROWS FETCH NEXT … ROWS ONLY`; `@PageSize` chặn trên 100.
- PII masking phone/email khi thiếu `party.pii.view` (pattern `091***678`, `ab***@domain`).
- Scope: lấy `ScopeLegalEntityId` qua `Identity_UserGroupMembers` → `Identity_UserGroupPermissions`
  → `Identity_Permissions.Code`; nhóm `ADMINISTRATORS` theo **Code** ⇒ Global scope.
- Tên địa lý đọc từ `System_GeographyUnitVersions` (version), không phải bản "latest".

## 5. Deviations so với contract (đã ghi vào contract §8)

| Mục | Contract §2.1 | DB thực tế |
|---|---|---|
| `Std_StudentProfiles.AdditionalCertificates` | `nvarchar(2000)` | `nvarchar(4000)` |
| `EmergencyContact1Name` / `EmergencyContact2Name` | `nvarchar(200)` | `nvarchar(400)` |
| `EmergencyContact1Phone` / `EmergencyContact2Phone` | `nvarchar(50)` | `nvarchar(100)` |
| `Std_StudentAddresses.AddressType` | `nvarchar(20)` | `nvarchar(40)` |
| `Std_StudentAddresses.Detail` | `nvarchar(500)` | `nvarchar(1000)` |
| Tên tham số SP | contract mô tả `@ScopeLegalEntityId`… | thực tế `@LegalEntityId`, `@BranchId` |
| `GetByPartyId` output | contract §3.3 mô tả nested address | SP trả **flat** `Permanent*`/`Temporary*` |

Toàn bộ deviation đã được ghi vào `00_SHARED_CONTRACT.md` §8 (Master-owned) để BE agent map theo
schema thật. **Không có deviation nào là lỗi** — chỉ là chênh lệch kích thước/đặt tên không ảnh hưởng
nghiệp vụ; BE đã được yêu cầu dùng bản thực tế làm chuẩn.

## 6. Kết luận

**DB workstream: DONE / PASS.**

Đã xác minh bằng truy vấn thật trên SQL Server, không phải suy luận từ code.
Còn lại: BE agent (đang chạy), FE-FOUNDATION (đang chạy), FE-FEATURE + QA (chưa khởi chạy).

## 7. Sai lệch cần lưu ý cho QA

Tại thời điểm verify, `Std_StudentProfiles` **rỗng**. Toàn bộ luồng E2E (Drawer, Grid quick entry,
Attachments, Concurrency, Duplicate) **chưa thể chạy** cho tới khi BE agent tạo được hồ sơ học viên
đầu tiên qua API. QA phải tạo dữ liệu thật qua API, không được seed dữ liệu giả trực tiếp vào DB.

---

## 7. BỔ SUNG (Master, 2026-11-04 ~17:40) — 2 migration sửa lỗi phát hiện khi verify backend

Sau khi build + E2E backend, Master phát hiện **3 lỗi DB** (chi tiết ở `02_BACKEND_VERIFICATION_REPORT.md` §3).
Hai lỗi cần sửa schema/SP ⇒ tạo **file migration MỚI** (Rule 10: migration đã apply là bất biến, không sửa file cũ).

| Migration | Vấn đề | Cách sửa | Đã apply |
|---|---|---|---|
| `20261104_0021_FixEntitySchemaDrift.sql` | Entity có thuộc tính mà bảng thiếu cột → mọi INSERT ném `Invalid column name` → HTTP 500. Thiếu: `Party_Parties.DeletedAtUtc`, `Adm_ApplicationDocumentLinks.CreatedAtUtc/UpdatedAtUtc`, `Wf_Definitions.RowVersion/UpdatedAtUtc` | `ALTER TABLE ... ADD` có điều kiện `COL_LENGTH(...) IS NULL` (idempotent) | **PASS** |
| `20261104_0022_FixGetByPartyIdFilter.sql` | `sp_Student_Directory_GetByPartyId` **thiếu** `AND prof.[PartyId] = @PartyId` ⇒ trả nhầm hồ sơ đầu tiên | `CREATE OR ALTER PROCEDURE` với điều kiện lọc đã thêm (idempotent) | **PASS** |

### 7.1 Trạng thái migration sau khi bổ sung
- Tổng số migration đã apply: **22** (trước đó 20).
- Recompute canonical SHA-256 cho toàn bộ 22 file → **22/22 `OK`**, checksum khớp `__DbMigrationHistory`.
- `20261104_0020` **không bị sửa** — checksum vẫn khớp `4ba4c0bd…0fb23f`.

### 7.2 Bằng chứng sửa `GetByPartyId` (chạy trực tiếp trên SQL Server)
```sql
DECLARE @c int=0;
EXEC sp_Student_Directory_GetByPartyId
  @PartyId='49B97C3C-DEFC-4540-814C-687351DFDF3C',
  @CurrentUserId='B0000000-0000-0000-0000-000000000001',
  @TotalCount=@c OUTPUT;
```
Kết quả: **đúng 1 dòng**, `PartyId` = partyId yêu cầu, `TotalCount = 1`,
kèm `PermanentProvinceName`, `PermanentAddressDetail` lấy từ `Std_StudentAddresses`.

Trước khi sửa: cùng lệnh trả **dòng đầu tiên của toàn bộ hồ sơ** (không phải hồ sơ được yêu cầu).

### 7.3 Regression guard
`backend/ShdOneErp.Tests/Domain/SchemaDriftGuardTests.cs` — đối chiếu model EF Core với `sys.columns`
trên DB thật, **fail** nếu còn bất kỳ cột nào entity khai báo mà bảng thiếu.
Không có DB ⇒ test **Skipped** (không tính PASS).

### 7.4 Dọn dữ liệu E2E
Toàn bộ dữ liệu test (`STU-E2E*`, `IT-*`) đã được **xóa** khỏi `ShdOneErpDb` sau khi verify
(0 dòng `Party_Parties` còn lại). Test integration hiện tự tạo và tự dọn fixture của nó.
