# STUDENT-DIR-01 — IMPLEMENTATION STATUS (Handoff)

> Owner: Master AI Agent. Cập nhật: 2026-11-04 ~21:30 (UTC+7).
> Feature: **Danh bạ học viên (Student Directory)** — `/api/v1/students`.
> Contract: `00_SHARED_CONTRACT.md` · DB evidence: `01_DB_VERIFICATION_EVIDENCE.md` · Backend report: `02_BACKEND_VERIFICATION_REPORT.md`

---

## 1. Trạng thái tổng thể

| Hạng mục | Trạng thái | Ghi chú |
|---|---|---|
| Database (schema + 5 SP + seed) | ✅ **PASS** | Migration `0020`–`0023` — 23/23 apply, checksum khớp |
| Backend — Domain / Application / Infrastructure / API | ✅ **PASS** | `dotnet build` **0 error**; `dotnet test` **397/397 PASS** (baseline 328 → +69 test) |
| Backend — E2E thật trên SQL Server + HTTP | ✅ **PASS** | 16 kịch bản HTTP xác minh bằng truy vấn SQL trực tiếp |
| Frontend — nền tảng shadcn `components/ui/*` | ✅ **PASS** | `tsc --noEmit` → **0 error**; `vite build` → thành công |
| Frontend — feature Danh bạ học viên (Drawer + Grid quick entry) | ✅ **PASS** | Đã nối route `/students` + `/students/:partyId`, sidebar, deep-link |
| Frontend — route hồ sơ 360 cũ | ✅ **PASS** | Chuyển sang `/student-dossier` + `/student-dossier/:id` (tránh xung đột route `/students`) |
| QA end-to-end trên UI | 🔄 **CHỜ PO** | Cần PO chạy flow UI thật (upload tài liệu thật) |

## 2. Backend đã hoàn tất — endpoint sẵn sàng cho Frontend

Base: `/api/v1/students`

| Method | Route | Policy |
|---|---|---|
| GET | `/api/v1/students` | `student.directory.view` |
| GET | `/api/v1/students/lookup` | `student.directory.view` |
| GET | `/api/v1/students/{partyId}` | `student.directory.view` |
| GET | `/api/v1/students/{partyId}/documents` | `student.directory.view` |
| POST | `/api/v1/students` | `student.directory.manage` |
| PUT | `/api/v1/students/{partyId}` | `student.directory.manage` |
| POST | `/api/v1/students/link-existing` | `student.directory.manage` |
| POST | `/api/v1/students/batch` | `student.directory.manage` |
| PUT | `/api/v1/students/batch` | `student.directory.manage` |
| POST | `/api/v1/students/{partyId}/documents` | `student.directory.manage` |
| DELETE | `/api/v1/students/documents/{documentId}` | `student.directory.manage` |
| GET | `/api/v1/students/documents/{documentId}/download` | `student.directory.view` |

**Mã lỗi → HTTP**: `NOT_FOUND`→404 · `UNAUTHORIZED`→401 · `FORBIDDEN`/`UNAUTHORIZED_SCOPE`→403 ·
`CONCURRENCY_CONFLICT`/`DUPLICATE_CODE`/`DUPLICATE_PARTY`/`DUPLICATE_STUDENT_ROLE`/`DUPLICATE_BATCH_REQUEST`/`HAS_DEPENDENT_RECORDS`→**409** ·
`VALIDATION_ERROR`/`INVALID_REFERENCE_DATA`/`INVALID_GEOGRAPHY`/`INVALID_FILE`/`BATCH_TOO_LARGE`/`DATA_CONSTRAINT_VIOLATION`→400

Envelope chuẩn: `{ success, data, message, traceId }` / lỗi: `{ success:false, error:{code,message,details}, traceId }`.

## 3. Sáu lỗi đã phát hiện & sửa (đều có regression test)

1. **`sp_Student_Directory_GetByPartyId` không lọc theo `@PartyId`** (nghiêm trọng) → migration `0022`.
   Trước đó `GET /students/{partyId}` trả hồ sơ của học viên **khác**.
2. **Lỗi DB bị che bằng `DUPLICATE_PARTY`** cho mọi lỗi → giờ chỉ báo trùng khi thực sự vi phạm UNIQUE (2601/2627).
3. **Entity ↔ schema drift (tồn tại từ trước, không do story này)** → migration `0021`.
   Đáng chú ý: `POST /api/v1/parties/person` của **Party360** cũng đang lỗi 500 vì `Party_Parties` thiếu `DeletedAtUtc` — **đã sửa**.
4. **Batch trả 400 cho CẢ request khi chỉ một dòng sai** → vi phạm BR12/BR13 (partial success).
   Nguyên nhân: `StudentBatchRequestValidator.RuleForEach(x => x.Rows).SetValidator(...)` được MVC chạy
   tự động ở tầng model binding (`AddFluentValidationAutoValidation`), nên một dòng không hợp lệ
   chặn cả request trước khi vào controller. Đã bỏ cascade ở tầng batch; quy tắc tầng dòng được
   áp dụng riêng trong vòng lặp của write service.
5. **Batch chỉ kiểm tra scope của DÒNG ĐẦU** (`request.Rows.First().LegalEntityId`) → vi phạm BR09.
   Client có thể gửi dòng đầu thuộc pháp nhân được cấp quyền và dòng sau thuộc pháp nhân KHÔNG được
   cấp quyền. Đã chuyển sang kiểm tra scope **theo từng dòng** (`UNAUTHORIZED_SCOPE` ở tầng dòng).
6. **Cổng phân quyền ở tầng endpoint chỉ nhận grant Global** (lỗi nền tảng, tồn tại từ trước).
   `PermissionAuthorizationHandler` gọi `HasPermissionAsync(userId, code)` không truyền scope;
   hàm đó chỉ khớp `ScopeType = "Global"` ⇒ **mọi user thuộc nhóm scoped (LegalEntity / BusinessUnit /
   Branch) bị 403 ở mọi endpoint**. Đã thêm `IPermissionResolver.HasAnyScopePermissionAsync` cho cổng
   endpoint; việc thu hẹp theo pháp nhân cụ thể vẫn do tầng service đảm nhiệm.

Ngoài ra: một lỗi DB ràng buộc ở một dòng batch (ví dụ FK do tham chiếu không tồn tại) trước đây làm
hỏng **cả batch** với lỗi 500. Đã (a) cô lập lỗi theo từng dòng (`DATA_CONSTRAINT_VIOLATION`) và
(b) bổ sung validate `businessUnitId` / `branchId` để trả `INVALID_REFERENCE_DATA` rõ ràng.

## 4. Kiểm thử

### 4.1 Backend unit/integration
`dotnet test` → **397 PASS / 0 FAIL / 0 SKIP**. Test mới:
- `StudentDirectoryBatchValidatorTests` (6) — semantics partial success của batch.
- `StudentDirectoryBatchScopeTests` (3) — scope theo từng dòng + cô lập lỗi tham chiếu.
- `DirectGbacTests` (+2) — cổng endpoint với nhóm scoped.

### 4.2 E2E HTTP thật (`tmp/round2/e2e-student-directory.ps1`)
16/16 kịch bản PASS: phân trang, lookup, lọc/sort, tạo, chi tiết, cập nhật, **409 stale rowVersion**,
**400 validation**, batch partial success, tài liệu, 404. Kiểm tra envelope lỗi đúng chuẩn contract.

### 4.3 E2E scope (`tmp/round2/e2e-student-scope.ps1`)
User có nhóm scope `LegalEntity` (SHD_CORP) → dòng trong scope tạo được; dòng ngoài scope bị chặn
`UNAUTHORIZED_SCOPE`; batch trả partial success.

## 5. Việc còn lại (PO)

- Chạy flow UI thật, **upload tài liệu thật** (`.doc/.docx/.pdf`) — chưa E2E qua HTTP.
- Batch > 500 dòng (validator đã chặn, chưa E2E gọi thật 501 dòng).
- Duyệt lại route `/student-dossier` (hồ sơ 360 cũ) — đã đổi để tránh xung đột với `/students` của module mới.

## 6. Cần PO quyết định

| # | Vấn đề | Tác động | Đề xuất |
|---|---|---|---|
| 1 | `idempotencyKey` của batch đang lưu **in-memory** trong service | Restart API là mất ⇒ replay có thể tạo trùng. Ở môi trường multi-instance thì mỗi instance một bảng riêng. | Nếu cần bền vững: tạo bảng `__BatchIdempotency` + migration mới. **Chưa tạo** vì contract chưa yêu cầu. |
| 2 | Catalog `STUDENT_SCHOOL` có **0 item** | Trường `schoolItemId` không chọn được giá trị nào. | PO cung cấp danh sách trường, hoặc xác nhận để trống (đúng contract hiện tại). |
| 3 | Upload tài liệu: giới hạn 10 MB/file, 10 file/request, `.doc/.docx/.pdf` | Có thể không đúng nhu cầu thực tế (bản scan hồ sơ hay là PDF lớn). | PO xác nhận hoặc nới (config trong `appsettings.json` — sửa không cần code). |
| 4 | Batch giới hạn **500 dòng** | Import danh sách lớn phải chia nhiều lần. | PO xác nhận. |

---

## 7. Extended Student Profile — Phase 2 (Extension V3) — Hoàn tất 100%

> Cập nhật: 2026-11-07 ~13:25 (UTC+7).
> Yêu cầu: Bổ sung thông tin học vấn, nguyện vọng du học, nhân sự phụ trách, gia đình & tài chính.

### 7.1 Database & Stored Procedures
- Migration `database/migrations/20261107_0025_StudentProfileExtensionV3.sql` đã áp dụng thành công (25/25 migrations).
- Cột mở rộng trên `Std_StudentProfiles`:
  - `StudyAbroadAspiration` (NVARCHAR(4000) NULL)
  - `ExpectedDepartureMonth` (DATE NULL — quy ước ngày 01 đầu tháng)
  - `ProcessingStaffUserId` (UNIQUEIDENTIFIER NULL, FK `Identity_Users`)
  - `SalesOwnerUserId` (UNIQUEIDENTIFIER NULL, FK `Identity_Users`)
  - `InternalNotes` (NVARCHAR(4000) NULL)
  - `GraduationYear` (INT NULL)
  - `HighSchoolGpaGrade10`, `HighSchoolGpaGrade11`, `HighSchoolGpaGrade12` (DECIMAL(4,2) NULL)
- Bảng con quan hệ (Child Entities):
  - `Std_StudentAcademicResults`: Quản lý kết quả GPA Đại học/Cao đẳng theo năm học (Năm 1, 2, 3...)
  - `Std_StudentFamilyMembers`: Quản lý nhiều thành viên gia đình (Họ tên, Mối quan hệ, Ngày sinh, Nghề nghiệp, Số điện thoại, Ghi chú)
  - `Std_StudentFamilyIncomePeriods`: Quản lý thu nhập gia đình theo giai đoạn (Năm, Từ tháng `MM/yyyy`, Đến tháng `MM/yyyy`, Tổng thu nhập, Tiền tệ)
- Catalog MasterData: Đã khởi tạo catalog `FAMILY_RELATIONSHIP` và seed 9 danh mục mối quan hệ (FATHER, MOTHER, SPOUSE, OLDER_BROTHER, OLDER_SISTER, YOUNGER_BROTHER, YOUNGER_SISTER, GUARDIAN, OTHER).
- 5 Stored Procedures:
  - Cập nhật `sp_Student_Directory_GetByPartyId` (trả về các trường scalar mở rộng)
  - Tạo mới `sp_Student_Directory_GetAcademicResults`
  - Tạo mới `sp_Student_Directory_GetFamilyMembers`
  - Tạo mới `sp_Student_Directory_GetFamilyIncomePeriods`
  - Tạo mới `sp_Student_Directory_LookupStaff` (tra cứu nhân viên từ `Identity_Users`)

### 7.2 Backend Architecture & Validation
- Clean Architecture & EF Core: Cập nhật Entity `StudentProfile` và thêm 3 Child Entities `StudentAcademicResult`, `StudentFamilyMember`, `StudentFamilyIncomePeriod`.
- Đồng bộ quan hệ con trong `StudentDirectoryWriteService`: Hỗ trợ thêm mới, cập nhật và soft-delete trong `CreateStudentCoreAsync`, `LinkExistingStudentAsync`, `UpdateStudentAsync`, `BatchCreateAsync`, `BatchUpdateAsync`.
- Endpoint tra cứu nhân sự: `GET /api/v1/students/staff-lookup` (chính sách `student.directory.view`).
- Validation rules: Kiểm tra năm tốt nghiệp (1900-2100), GPA THPT (0-10), định dạng `MM/yyyy` cho kỳ bay và thu nhập giai đoạn.
- Tests: `dotnet test` đạt **421/421 tests passed (100%)**.

### 7.3 Frontend UI/UX (5 Tabs Chuẩn PO)
- Giữ nguyên cấu trúc Drawer hiện có và chèn Tab 4 mới:
  1. **Thông tin chung**: Giữ nguyên ảnh đại diện, thông tin cơ bản, liên hệ, giấy tờ, phạm vi; bổ sung section *Nguyện vọng & Kế hoạch du học* (`StudyAbroadAspiration`, `ExpectedDepartureMonth`) và *Phụ trách nội bộ & Ghi chú nội bộ* (`ProcessingStaffUserId`, `SalesOwnerUserId`, `InternalNotes`).
  2. **Học vấn & Nhân thân**: Bổ sung *Năm tốt nghiệp*, *GPA Lớp 10, 11, 12*, và bảng động *Kết quả học tập Đại học / Cao đẳng theo từng năm*.
  3. **Địa chỉ & Liên hệ**: Giữ nguyên form địa chỉ thường trú, tạm trú và liên hệ khẩn cấp.
  4. **Gia đình & Tài chính (Tab Mới)**: Quản lý danh sách thành viên gia đình và các giai đoạn thu nhập gia đình.
  5. **Tài liệu đính kèm**: Giữ nguyên tính năng upload và quản lý file.
- Định dạng ngày tháng: Hiển thị và nhập liệu trực quan theo định dạng `MM/yyyy`, tự động chuyển đổi sang ISO date `yyyy-MM-01` khi gửi lên API và ngược lại.
- Build & Test: `vitest` đạt **54/54 tests passed (100%)**, `npm run build` đạt **0 lỗi TypeScript**.

### 7.4 Xác minh E2E Thực tế qua Playwright
- Kịch bản chạy trên trình duyệt thật tại `http://localhost:3111/login`:
  1. Đăng nhập hệ thống và vào Danh bạ học viên.
  2. Mở Drawer tạo mới học viên, xác nhận đầy đủ 5 Tab theo đúng thứ tự.
  3. Nhập dữ liệu học viên đầy đủ trên cả 5 tab bao gồm nguyện vọng du học, kỳ bay `10/2026`, ghi chú nội bộ, năm tốt nghiệp 2022, GPA 8.5/8.8/9.2, GPA Đại học năm 1, thành viên gia đình (Bố - Nguyễn Hải Triều), giai đoạn thu nhập năm 2025 (650.000.000 VND).
  4. Lưu hồ sơ thành công (HTTP 200).
  5. Tìm kiếm học viên trên DataGrid và mở lại form sửa.
  6. Kiểm chứng dữ liệu roundtrip: Tất cả các trường thông tin mở rộng được nạp lại chính xác 100%.
- Bằng chứng hình ảnh đã lưu trong thư mục review:
  - `student_drawer_tab1_v3.png`
  - `student_drawer_tab2_v3.png`
  - `student_drawer_tab4_v3.png`
  - `students_datagrid_new_student_v3.png`
  - `student_reloaded_tab4_v3.png`
| 5 | Hồ sơ 360 cũ chuyển từ `/students` sang `/student-dossier` | Đổi URL cũ; link/bookmark cũ cần cập nhật. | PO xác nhận giữ cách đánh số route này. |
