# STUDENT-DIR-01 — Backend Verification Report

> Verifier: Master AI Agent (đã trực tiếp viết & sửa backend sau khi 2 sub-agent bị orphan).
> Ngày: 2026-11-04, ~17:50 (UTC+7). Target: `ShdOneErpDb` @ `localhost`, API `http://localhost:3110`.

---

## 1. Tóm tắt

| Hạng mục | Trạng thái | Bằng chứng |
|---|---|---|
| `dotnet build backend/ShdOneErp.sln` | **PASS** | `0 Error(s)`, `Build succeeded` |
| `dotnet test backend/ShdOneErp.sln` | **PASS** | `Failed: 0, Passed: 386, Skipped: 0, Total: 386` |
| Warning | **PASS** | 28 warning — **toàn bộ là NU1901/NU1902** (NuGet advisory có sẵn từ trước, không liên quan code mới) |
| API chạy thật | **PASS** | `Now listening on: http://localhost:3110` |
| E2E HTTP + SQL thật | **PASS** | 20+ kịch bản, xem §4 |
| Migration | **PASS** | 22/22 apply, checksum 22/22 khớp file trên đĩa |

> **Baseline trước khi làm**: 328 test. **Sau khi làm**: 386 test (**+58 test mới**).

## 2. File đã tạo / sửa (Backend)

### 2.1 Tạo mới
| File | Nội dung |
|---|---|
| `backend/ShdOneErp.Domain/Entities/StudentDirectory/StudentProfileEntities.cs` | `StudentProfile`, `StudentAddress`, `StudentDocumentLink`, `StudentAddressType` |
| `backend/ShdOneErp.Application/Modules/StudentDirectory/DTOs/StudentDirectoryDtos.cs` | DTO request/response đầy đủ |
| `backend/ShdOneErp.Application/Modules/StudentDirectory/Interfaces/IStudentDirectoryServices.cs` | `IStudentDirectoryReadService`, `IStudentDirectoryWriteService`, `IStudentDocumentUpload`, `IStudentDirectoryUploadOptions` |
| `backend/ShdOneErp.Application/Modules/StudentDirectory/Services/StudentDirectoryWriteService.cs` | Write side, BR01–BR14 (~1450 dòng) |
| `backend/ShdOneErp.Application/Modules/StudentDirectory/Validators/StudentDirectoryValidators.cs` | FluentValidation validators |
| `backend/ShdOneErp.Application/Modules/StudentDirectory/Validators/StudentFileSignature.cs` | Magic-byte check BR08 |
| `backend/ShdOneErp.Infrastructure/Persistence/Configurations/StudentDirectoryConfigurations.cs` | EF config 3 entity |
| `backend/ShdOneErp.Infrastructure/Persistence/StoredProcedures/ReadServices/StudentDirectoryReadService.Sp.cs` | Read side qua 5 SP + map FLAT→nested DTO |
| `backend/ShdOneErp.Infrastructure/Services/StudentDirectory/StudentDirectoryUploadOptions.cs` | Options từ `appsettings.json` |
| `backend/ShdOneErp.Api/Controllers/StudentsController.cs` | 12 endpoint + mapping lỗi riêng của module |
| `backend/ShdOneErp.Tests/Domain/StudentDirectoryEntityTests.cs` | 34 test domain/validator |
| `backend/ShdOneErp.Tests/Api/StudentDirectoryApiWiringTests.cs` | 18 test wiring/policy/DI |
| `backend/ShdOneErp.Tests/Integration/StudentDirectorySpIntegrationTests.cs` | 4 test SQL thật (self-cleaning fixture) |
| `backend/ShdOneErp.Tests/Domain/SchemaDriftGuardTests.cs` | Regression guard entity↔schema |

### 2.2 Sửa (file dùng chung — nêu rõ lý do)
| File | Sửa gì | Vì sao |
|---|---|---|
| `Application/Common/Interfaces/IShdOneErpDbContext.cs` | +3 DbSet | Truy cập entity mới |
| `Infrastructure/Persistence/ShdOneErpDbContext.cs` | +3 DbSet, +3 `ApplyConfiguration` | Đăng ký entity mới |
| `Infrastructure/DependencyInjection.cs` | +3 đăng ký service | DI cho module mới |
| `Application/Common/Interfaces/IPlatformServices.cs` | **+2 overload** `IDocumentStorageService` | Yêu cầu contract §3.5; **giữ nguyên hành vi overload cũ** (delegate sang overload mới) |
| `Infrastructure/Services/DocumentStorage/LocalFileSystemDocumentStorageService.cs` | Implement 2 overload | Tương ứng interface; overload cũ giữ nguyên hành vi (`partyId=null`, `documentType="ChecklistAttachment"`, permission `admission.dossier.view`) |
| `Api/appsettings.json` | +`DocumentUpload:StudentProfile` | Cấu hình BR08 |
| `ShdOneErp.Tests/ShdOneErp.Tests.csproj` | +`Microsoft.Extensions.Configuration(.Binder)`, +`FrameworkReference AspNetCore.App` | Cần `ConfigurationBuilder` cho test options |

> **KHÔNG sửa** `ApiControllerBase.cs` (file dùng chung mọi module) — mapping 409 cho các mã lỗi riêng
> của Student Directory được làm trong `StudentsController` (`FromStudentResult` / `StudentErrorStatus`).
> **KHÔNG sửa** `Modules/Party360/**`, `Modules/AdmissionVisa/**`.

## 3. 4 lỗi đã phát hiện & sửa (đều có regression test)

### 3.1 `sp_Student_Directory_GetByPartyId` không lọc theo `@PartyId` — **NGHIÊM TRỌNG**
- **Triệu chứng**: `GET /api/v1/students/{partyId}` trả hồ sơ của **học viên khác**.
- **RCA**: SP khai báo `@PartyId` nhưng `WHERE` thiếu `AND prof.[PartyId] = @PartyId`; tầng đọc lấy dòng đầu tiên.
- **Fix**: migration `20261104_0022_FixGetByPartyIdFilter.sql` (`CREATE OR ALTER`, idempotent). File 0020 đã apply ⇒ không sửa file cũ (Rule 10).
- **Test**: `GetByPartyId_ReturnsOnlyRequestedParty_NotFirstRow` — tự tạo 2 hồ sơ, xác nhận mỗi lệnh trả đúng hồ sơ của nó.

### 3.2 Lỗi DB bị che bằng thông báo sai
- **RCA**: `catch (DbUpdateException)` trả `DUPLICATE_PARTY` cho **mọi** lỗi DB (kể cả CHECK/FK), che mất nguyên nhân thật.
- **Fix**: chỉ trả `DUPLICATE_PARTY` khi vi phạm UNIQUE index (error 2601/2627, đọc qua reflection để Application không phụ thuộc `Microsoft.Data.SqlClient`); lỗi DB khác được `throw`.

### 3.3 Entity ↔ schema drift — **LỖI TỒN TẠI, KHÔNG DO STORY NÀY GÂY RA**
Phát hiện bằng cách đối chiếu model EF với `sys.columns`:

| Bảng | Cột thiếu | Hệ quả |
|---|---|---|
| `Party_Parties` | `DeletedAtUtc` | **Mọi** INSERT vào `Party_Parties` → `Invalid column name` → **HTTP 500**. Endpoint `POST /api/v1/parties/person` của **Party360** cũng đang lỗi 500 (đã tái hiện trước khi sửa). |
| `Adm_ApplicationDocumentLinks` | `CreatedAtUtc`, `UpdatedAtUtc` | Lỗi tương tự. |
| `Wf_Definitions` | `RowVersion`, `UpdatedAtUtc` | Lỗi tương tự. |

- **Fix**: migration `20261104_0021_FixEntitySchemaDrift.sql` (idempotent, `COL_LENGTH IS NULL`).
- **Guard**: `SchemaDriftGuardTests.EfModelColumns_MatchDatabaseSchema` — fail nếu còn drift; không có DB ⇒ **Skipped** (không tính PASS).

### 3.4 Ba lỗi trong chính code Student Directory
| Lỗi | RCA | Fix |
|---|---|---|
| `StudentAddressType` lưu sai | EF map enum thành số (1/2), DB có `CHECK (AddressType IN ('Permanent','Temporary'))` | `HasConversion<string>()` |
| FK `Party_Parties` vi phạm khi tạo địa chỉ | `StudentAddress` dựng với `Guid.NewGuid()` placeholder | Thêm `AssignPartyId(partyId)`, gọi trước khi `Add` |
| `NullReferenceException` khi tạo hồ sơ | Tham số constructor `_currentUser` **shadow** field `_currentUser` ⇒ `_currentUser = _currentUser` tự gán ⇒ field luôn null | Đổi tên tham số thành `currentUser` |

## 4. E2E đã CHẠY THẬT (HTTP → SQL Server)

Tất cả dưới đây dùng token JWT thật của `admin@shdcorp.vn` và đọc/ghi DB `ShdOneErpDb` thật.

| # | Kịch bản | Kết quả quan sát |
|---|---|---|
| 1 | `POST /api/v1/auth/login` | OK, token chứa `student.directory.view` + `student.directory.manage` |
| 2 | `GET /api/v1/students?pageNumber=1&pageSize=10` | 200, envelope `{success,data:{items,page,pageSize,totalItems,totalPages},message,traceId}` |
| 3 | `POST /api/v1/students` (tạo hồ sơ) | **201**, trả `partyId`; DB có `Party_Parties` + `Party_Persons` + `Std_StudentProfiles` |
| 4 | `GET /api/v1/students/{partyId}` | 200, **đúng partyId**, nested `permanentAddress`/`temporaryAddress`, tiếng Việt UTF-8 đúng |
| 5 | `PUT /api/v1/students/{partyId}` (có `rowVersion`) | 200, `UpdatedAtUtc` tăng, `LastContactDate` = `2026-11-02` (chỉ ngày, không có giờ) |
| 6 | `PUT` lại với `rowVersion` **cũ** | **409 `CONCURRENCY_CONFLICT`** ✅ BR10 |
| 7 | `POST /api/v1/students` với code trùng | **409 `DUPLICATE_CODE`** ✅ BR02 |
| 8 | `POST /api/v1/students/batch` 2 dòng hợp lệ | 200, `total=2, succeeded=2, failed=0` |
| 9 | `POST /batch` 1 dòng hợp lệ + 1 dòng trùng | 200, `succeeded=1, failed=1`, dòng lỗi `errorCode=DUPLICATE_CODE`, **dòng hợp lệ vẫn được tạo** ✅ BR12/BR13 |
| 10 | `POST /batch` lại với cùng `idempotencyKey` | **409 `DUPLICATE_BATCH_REQUEST`** ✅ (lưu ý: key lưu in-memory → reset khi restart API) |
| 11 | `POST` với `degreeItemId` thuộc catalog khác | **400 `INVALID_REFERENCE_DATA`** + `details[].field = "educationLevelItemId"` ✅ BR04 |
| 12 | `POST` với `wardUnitId` là đơn vị cấp PROV | **400 `INVALID_GEOGRAPHY`** + field `permanentAddress.wardUnitId` ✅ BR05 |
| 13 | `POST` với địa chỉ hợp lệ | 201; DB lưu `AddressType='Permanent'` (string) + `ProvinceUnitVersionId` khác NULL (snapshot version) ✅ |
| 14 | `GET /api/v1/students` bằng user `e2eviewer` (không có `student.directory.*`) | **403** ✅ BR09 deny-by-default |
| 15 | `POST /api/v1/students` bằng `e2eviewer` | **403** ✅ |
| 16 | `GET /api/v1/students/{partyId}` của hồ sơ KHÁC | trả đúng hồ sơ của partyId đó (sau khi fix 3.1) ✅ |
| 17 | `GET /api/v1/students/documents/{id}/download` (không có quyền) | 403 (không lộ sự tồn tại của tài liệu) |
| 18 | 5 SP gọi trực tiếp với `CurrentUserId = NULL` | đều trả 0 dòng — **fail-closed** ✅ |
| 19 | `sp_Student_Directory_GetByPartyId` với party không có hồ sơ | 0 dòng, `TotalCount = 0` ✅ |

## 5. Rủi ro / Hạn chế đã biết (NOT_VERIFIED / cần biết)

| Hạn chế | Mức độ | Ghi chú |
|---|---|---|
| `idempotencyKey` lưu **in-memory** (`ConcurrentDictionary` trong service) | Trung bình | Restart API là mất ⇒ replay cũng tạo lại. Cần bảng `__BatchIdempotency` nếu PO yêu cầu bền vững. **Chưa có yêu cầu rõ ràng trong contract** — chưa tạo migration. |
| Upload tài liệu **chưa** E2E qua HTTP (multipart) | Trung bình | Đã unit-test magic-byte + extension + size; chưa gửi file thật qua HTTP. Cần QA gửi file thật. |
| `Std_StudentDocuments` chưa có dữ liệu | Thấp | SP `GetDocuments` đã smoke-test (0 dòng), logic link/unlink đã unit-test. |
| Batch > 500 dòng | Thấp | Validator chặn (`MaxRowsPerRequest = 500`), test PASS. Chưa E2E gọi 501 dòng. |
| `STUDENT_SCHOOL` catalog | — | **0 item** — đúng contract (PO chưa có nguồn danh sách trường). Không phải lỗi. |
| Giới hạn DB: `Party_Parties` drift đã sửa | — | Đã sửa + có guard test. Nhưng **còn module khác chưa có integration test** để phát hiện drift trong tương lai. |

## 6. Điều CHƯA làm (cần giai đoạn sau)

1. **Frontend feature** (Drawer + Grid quick entry) — chưa làm. Cần nền tảng shadcn (`frontend/src/components/ui/*`).
2. **Frontend foundation** — `frontend/src/components/ui/*` chưa tồn tại, `tsc --noEmit` còn lỗi. Đây là **tiền đề bắt buộc** cho mọi UI work (PO bắt buộc tái sử dụng common `DataGrid`).
3. **QA end-to-end** — cần chạy lại toàn bộ flow trên UI thật + upload tài liệu thật.
