# SHD OneERP — SYS-REF-03 BÀN GIAO CHO PRODUCT OWNER (PO HANDOFF)

**Story ID:** `SYS-REF-03`
**Story Name:** Địa lý phân cấp và lịch sử địa giới (Geography Hierarchy & Effective Dating)
**Epic:** `SYS-REF` — Cấu hình hệ thống & Dữ liệu nguồn
**Ngày bàn giao:** 03/11/2026

---

## 1. BIÊN BẢN BÀN GIAO (SUMMARY)

| Hạng mục | Trạng thái báo cáo | Ghi chú |
|---|---|---|
| **Implementation** | `COMPLETE` (về mặt kỹ thuật) | Toàn bộ vertical slice DB → Backend → API → UI → test đã hiện thực và bằng chứng đã chạy thật. Chưa có quyết định nghiệm thu. |
| **AC Passed** | `5/5` theo bằng chứng kỹ thuật | AC01–AC05 đều có bằng chứng chạy thật (SQL Server thật + API thật). Xem cột hạn chế tại `07_OPEN_ISSUES.md`. |
| **Build** | `PASS` | Backend `dotnet build`: 0 error / 28 warning (toàn bộ là NuGet advisory có sẵn). Frontend `npm run build` (`tsc && vite build`): 0 error TypeScript. |
| **SQL Integration** | `PASS` (thủ công) · `NOT_VERIFIED` (tự động) | Migration apply + idempotency (**36 batch**, re-run 2 lần → `COMMIT OK`, `__DbMigrationHistory` không đổi), **14/14 SP smoke test PASS** (mọi SP trả 0 dòng, `TotalCount=0`, 0 lỗi trên CSDL đã dọn sạch), 4 constraint bị SQL Server từ chối đúng, E2E live với SQL Server thật — **thủ công**, chưa có fixture SQL Server trong test project (ISSUE-004). |
| **Security** | `PARTIAL` | Policy `Permission:system.geography.*` trên **mọi** action của 5 controller; fail-closed ở service; không hardcode `GroupId`; không PII trong dữ liệu địa lý. **Đã có** E2E bằng credential non-admin thật 04/11/2026 (11 kịch bản HTTP: 200/403/401, `ForbiddenRows=0`, `NewBatchesByViewer=0` — ISSUE-006 `CLOSED`) và **đã đối chiếu** audit log cho cả 6 entity geography trên `Audit_SystemLogs` (ISSUE-005 `CLOSED`). **Lỗi còn lại:** response 401/403 có **body rỗng** (`Content-Length: 0`) — vi phạm envelope lỗi chuẩn Rule 50 §5 và trạng thái 403 của Rule 25 §1; `apiClient.ts:39` ném `SyntaxError` thay vì `Error` có `code`/`traceId`. **Phạm vi toàn hệ thống** (mọi endpoint có `[Authorize]`) → ISSUE-015 (P2, mới). Ngoài ra: đợt quét secret toàn repo 03/11/2026 phát hiện **3 giá trị thật trong file đã được track** — mật khẩu SQL `sa` (`appsettings.json:11`, `run-migrations.ps1:23`) và **khóa ký JWT `Jwt:Secret` hardcode** (`appsettings.json:14`) → ISSUE-013, trạng thái **`DEFERRED_BY_PO`** theo quyết định PO 04/11/2026: **chưa** xử lý, **chưa** rotate, rủi ro lộ mật **vẫn tồn tại**; chỉ được trì hoãn trong phạm vi DEV đang được kiểm soát và **bắt buộc xử lý trước khi lên Production**. **Không** báo cáo "Security Remediation PASS". |
| **UAT** | `NOT_READY` | Đã có kịch bản UAT-01…UAT-10 đầy đủ (`06_UAT_GUIDE.md`) nhưng **chưa có buổi UAT với người dùng nghiệp vụ thật** (ISSUE-009). |
| **Open P0/P1** | `0 × P0`, `0 × P1` | ISSUE-001 (P1) — lỗi checksum EOL của `run-migrations.ps1` (có sẵn từ trước SYS-REF-03) — **đã `CLOSED` ngày 04/11/2026** sau khi re-baseline checksum canonical EOL-invariant + `.gitattributes` + runner dùng `Get-MigrationCanonicalChecksum`/`Get-MigrationChecksumSet`. Runner chạy thật 2 lần: `Đã áp dụng: 0 \| Bỏ qua (đã chạy): 19`, exit 0. |
| **Open Issues tổng** | `17` (0 P0 / 1 P1 / 9 P2 / 7 P3) → **11 còn OPEN** (0 P0 / 0 P1 / 5 P2 / 6 P3), **6 đã `CLOSED`** (001, 002, 005, 006, 010, 014), trong đó **1 × `DEFERRED_BY_PO`** (013) | ISSUE-013 (P2) — **3 giá trị thật** trong file đã track — mật khẩu SQL `sa` (`appsettings.json:11`, `run-migrations.ps1:23`) và **khóa ký JWT `Jwt:Secret`** (`appsettings.json:14`) — phát hiện bởi quét secret toàn repo 03/11/2026; trạng thái **`DEFERRED_BY_PO`** (quyết định PO 04/11/2026): **vẫn mở**, **chưa** xử lý, **chưa** rotate, rủi ro còn nguyên; **không** còn chặn nghiệm thu trong phạm vi DEV nhưng **phải** xử lý trước Production. **ISSUE-005** (audit log geography) và **ISSUE-006** (E2E non-admin 403) **đã `CLOSED`** 04/11/2026 bằng bằng chứng E2E thật. **ISSUE-015** (P2, mới) — response 401/403 body rỗng, vi phạm envelope lỗi chuẩn, **phạm vi toàn hệ thống**. **ISSUE-016** (P3, mới) — SP `GetPagedList` thiếu `CountryCode`/`ParentCode`. **ISSUE-017** (P3, mới) — dữ liệu kiểm chứng `E2E*`/`S4*` + user `e2eviewer` + nhóm `E2E_GEO_VIEW_ONLY` còn lại trong CSDL DEV; cần dọn trước UAT (không phải điều kiện chặn nghiệm thu). ISSUE-014 (P3) — bảng `__DbMigrationHistory` thiếu cột `Success` so với Rule 10 §3 — **đã `CLOSED`** (migration `0019` thêm cột, đã xác minh `Success = 1` cho cả 19/19 dòng). |
| **Known Limitations** | Xem mục 5 | |
| **Report Folder** | `docs/implementation/student-dossier/reports/SYS-REF-03/` | 8/8 báo cáo bắt buộc đã có. |
| **PO Decisions Needed** | `2` còn lại (mục 4) | PO-005 (danh sách nguồn địa lý chính thức) và chấp nhận verdict của AC (PO-D5). Đã chốt: remediation checksum (PO-D2), action quyền `import` (PO-D3), hoãn remediation ISSUE-013 (PO-D4). |
| **Recommended Technical Status** | **`READY_FOR_PO`** | Đề xuất trạng thái kỹ thuật. **Không** phải kết quả nghiệm thu. |

---

## 2. TÓM TẮT 8 BÁO CÁO ĐÃ BÀN GIAO

| # | Tệp | Nội dung chính |
|:---:|---|---|
| 01 | `01_IMPLEMENTATION_REPORT.md` | Baseline `MISSING`, phạm vi theo tầng, quyết định PO đã áp dụng, 7 quyết định thiết kế (Country là unit cấp gốc, loại đơn vị cấu hình được, bảng version, chống vòng lặp, `Code` bất biến, effective dating, read/write split), bảng đối chiếu AC01–AC05 và AC × tầng hiện thực, công việc chưa hoàn thành. |
| 02 | `02_CHANGED_FILES.md` | Bảng đầy đủ **50 file** (41 tạo mới, 9 sửa) theo tầng — gồm **4 script vận hành** giữ lại tại `database/scripts/` (`apply-migration-manual.ps1`, `smoke-geography-sp.ps1`, `migration-checksum.ps1`, `rebaseline-migration-checksums.ps1` — đã lọc credential), `run-migrations.ps1` (sửa), `.gitattributes`, migration `0019` và CSV backup; kèm danh sách artifact `tmp/` đã xoá; 3 file `system-reference-data` được đánh dấu rõ là **sửa lỗi có sẵn, không phải mã feature mới**, và mục liệt kê thay đổi ngoài phạm vi. |
| 03 | `03_TEST_EVIDENCE.md` | Output thực thi: build 0 error / 28 warning, test 328/328, subset Geography 111/111 (28+27+22+20+14), apply migration 36 batch + idempotency re-run 2 lần, dòng `__DbMigrationHistory` của 0018, smoke 14/14 SP (mọi SP 0 dòng / `TotalCount=0`), E2E live 11 bước với mã HTTP, 2 lỗi thật đã tìm và sửa kèm tên regression test, **mục 7 dọn artifact `tmp/` + quét secret toàn repo**, **mục 8 tái hiện lỗi `run-migrations.ps1`**, **mục 9 nhật ký sửa số liệu**, **mục 10 xác nhận runner 19/19 skip (2 lần chạy thật)**, **mục 11 xác minh E2E thật 04/11/2026** (14/14 SP, dữ liệu synthetic qua API, import preview→commit→commit lại, audit 6 entity geography, 11 kịch bản HTTP non-admin, concurrency 409, quality gate) + **2 lỗi thật mới** (BUG #3 → ISSUE-015, BUG #4 → ISSUE-016), ma trận PASS/FAIL/NOT_VERIFIED và giới hạn bằng chứng. |
| 04 | `04_RULE_COMPLIANCE.md` | Ma trận 10 rule thực sự tồn tại trong `.cursor/rules/` (00, 10, 15, 20, 25, 30, 40, 50, 60, 99) kèm `file:line` cho từng kết luận; đánh giá xung đột legacy ezHR/OneHR. |
| 05 | `05_API_DB_CONTRACT.md` | 6 bảng (cột, kiểu, null, ràng buộc, index), 14 SP (tham số + cột trả về), 30 endpoint (verb, path, param, policy), danh sách trường DTO, bảng ánh xạ mã lỗi → HTTP, hợp đồng frontend. |
| 06 | `06_UAT_GUIDE.md` | 10 kịch bản UAT Given/When/Then bằng tiếng Việt với điều kiện tiên quyết, dữ liệu giả lập, kỳ vọng cụ thể, và bảng ánh xạ UAT → AC. |
| 07 | `07_OPEN_ISSUES.md` | **17 vấn đề** (0 P0 / 1 P1 / 9 P2 / 7 P3), trong đó **6 đã `CLOSED`** (001, 002, 005, 006, 010, 014) và **11 còn OPEN** (0 P0 / 0 P1 / 5 P2 / 6 P3), trong đó **1 × `DEFERRED_BY_PO`** (013) — kèm tác động, phương án xử lý, chủ sở hữu; đánh giá rủi ro hồi quy. ISSUE-005 (audit) và ISSUE-006 (E2E non-admin 403) **đã `CLOSED`** bằng bằng chứng E2E thật 04/11/2026. ISSUE-013: **3 giá trị thật** trong file đã track — mật khẩu SQL `sa` (`appsettings.json:11`, `run-migrations.ps1:23`) và **khóa ký JWT `Jwt:Secret`** (`appsettings.json:14`) — trạng thái **`DEFERRED_BY_PO`**; ISSUE-014: bảng `__DbMigrationHistory` thiếu cột `Success` so với Rule 10 §3 — **đã `CLOSED`** (migration `0019` thêm cột, xác minh `Success = 1` cho cả 19/19 dòng). **ISSUE-015** (P2, mới): response 401/403 body rỗng — phạm vi toàn hệ thống. **ISSUE-016** (P3, mới): SP `GetPagedList` thiếu `CountryCode`/`ParentCode`. **ISSUE-017** (P3, mới): dữ liệu kiểm chứng còn lại trong CSDL DEV, cần dọn trước UAT. |
| 08 | `08_PO_HANDOFF.md` | File này. |

---

## 3. TRẠNG THÁI AC ĐỀ XUẤT (KHÔNG PHẢI KẾT LUẬN NGHIỆM THU)

| AC | Nội dung rút gọn | Đề xuất | Bằng chứng chính | Hạn chế còn lại |
|:---:|---|:---:|---|---|
| **AC01** | Truy vấn đơn vị con theo country/parent, chỉ trả đơn vị hợp lệ theo phiên bản | **PASS** | `sp_System_Geography_Unit_GetChildren` / `_GetTree` / `_GetPagedList` với `@AsOfDate`; smoke test cây `L0 VN → L1 HN → L2 BaDinh` (lần chạy có fixture seed); smoke lại 03/11/2026 trên CSDL rỗng → 0 dòng, `TotalCount=0`, không lỗi; E2E live 200 | Chưa có E2E tự động theo thời điểm `asOf` (chỉ kiểm thử tay) |
| **AC02** | Sáp nhập/đổi tên không phá hủy địa chỉ lịch sử | **PASS** | Bảng version + filtered unique `UQ_System_GeographyUnitVersions_CurrentVersion`; smoke `v1 closed` / `v2 RENAME` (lần chạy có fixture seed); smoke lại 03/11/2026 → 0 dòng, `TotalCount=0`; E2E rename tạo 2 version; test `UpdateUnit_Rename_ClosesCurrentVersionAndCreatesNewOne`, `MergeUnit_ClosesCurrentVersion_AndKeepsHistoricalAddress` | Chưa có bảng địa chỉ tham chiếu trong Party360 (ISSUE-011) |
| **AC03** | Backend từ chối tạo vòng lặp phân cấp | **PASS** | `GeographyWriteService.DetectUnitCycleAsync` (`:783`) + `DetectUnitTypeCycleAsync` (`:804`) + `IsDescendantAsync` (`:828`); 3 CHECK constraint ở DB; 4 vi phạm constraint bị SQL Server từ chối đúng | — |
| **AC04** | Import preview báo lỗi theo dòng, không ghi dữ liệu sai | **PASS** | `GeographyImportService` ghi staging `System_GeographyImport*`; test `PreviewAsync_DuplicateCodeInFile_ReportsErrorPerRow`, `PreviewAsync_MissingParent_ReportsErrorPerRow`, `PreviewAsync_DoesNotWriteBusinessData`, `CommitAsync_BatchWithErrorRows_WritesNothing`; **E2E thật 04/11/2026**: CSV MIXED 6 dòng → preview 200 `TotalRows=6, CreateCount=2, UpdateCount=1, ErrorCount=3`, mỗi dòng lỗi có `errorMessage` riêng; commit batch MIXED → **HTTP 400 `IMPORT_HAS_ERRORS`** và **không** ghi dòng nào; batch CLEAN → commit `COMMITTED`; commit lại cùng `batchId` → idempotent (`alreadyCommitted=true`), không tạo dòng trùng | — |
| **AC05** | User không có quyền import bị từ chối | **PASS** | Policy `Permission:system.geography.import` trên cả 2 endpoint import; fail-closed tại `GeographyImportService.cs:56, 290`; 14 reflection test; **E2E thật 04/11/2026**: user `e2eviewer` thuộc nhóm chỉ có `system.geography.view` → `POST /imports/preview` và `POST /imports/{id}/commit` trả **403**, `GET` trả **200**, không token trả **401**; kiểm tra không có tác dụng phụ (`ForbiddenRows=0`, `NewBatchesByViewer=0`). ISSUE-006 **đã `CLOSED`** | **Lưu ý:** body 403/401 hiện **rỗng** — xem ISSUE-015 (mới, phạm vi toàn hệ thống) |

---

## 4. NHỮNG ĐIỀU PO PHẢI QUYẾT ĐỊNH

### PO-D1 — PO-005: danh sách nguồn địa lý chính thức *(Blocking cho nghiệm thu)*
- **Tình trạng:** `PO-005` trong `00_README_AND_PO_DECISIONS.md` vẫn là `OPEN`. Cơ chế nguồn/phiên bản/hiệu lực đã có đầy đủ trong schema, nhưng **danh sách nguồn được phê duyệt chưa tồn tại**; migration `0018` **không seed** dữ liệu địa lý (quyết định PO trong phiên làm việc).
- **Cần PO quyết:** chốt danh sách nguồn chính thức (tên nguồn, URL, phiên bản) → sau đó tạo migration `0020` seed **nguồn** (không seed đơn vị địa lý), hoặc cho phép nhập tay qua UI và giữ trạng thái `OPEN`. *(Số `0019` đã dùng cho migration bổ sung cột `Success` — xem ISSUE-014.)*
- **Hệ quả nếu không chốt:** CSDL địa lý trống, quản trị viên phải tự nhập; AC01–AC05 vẫn kiểm chứng được về mặt kỹ thuật.

### PO-D2 — Xử lý lỗi checksum của `run-migrations.ps1` *(ISSUE-001, P1)* — **ĐÃ CHỐT theo phương án (a) — PO override 04/11/2026**
- **Tình trạng ban đầu:** runner dừng ở `20261026_0008_Party360StoredProcedures` với thông điệp `[LỖI CHECKSUM CHẶN ĐỨNG]` (đã tái hiện 03/11/2026 — xem `03_TEST_EVIDENCE.md` mục 8; checksum trong DB `e997db41…` vs checksum file hiện tại `946c2d6d…`). Nguyên nhân: checksum lưu trong `__DbMigrationHistory` cho `0008–0014, 0016, 0017` là SHA-256 của byte **LF**, working tree giữ byte **CRLF** do `core.autocrlf=true` (nội dung giống hệt bỏ qua EOL). `0013` không khớp **bất kỳ biến thể nào** của file hiện tại ⇒ byte đã apply không khôi phục được từ repo. `0001–0007` và `0015` khớp byte CRLF ⇒ không có chuẩn hóa EOL đơn nào thỏa cả 17 migration.
- **Quyết định:** chọn **phương án (a) re-baseline checksum** — kèm (b) `.gitattributes` pin LF và (c) runner dùng checksum canonical EOL/BOM-invariant. **Không** sửa nội dung file migration đã apply (Rule 10 — bất biến). Nội dung `0001–0017` **đã cố ý không bị sửa** trong SYS-REF-03.
- **Đã thực hiện (04/11/2026):** re-baseline `__DbMigrationHistory.Checksum` về SHA-256 canonical cho **toàn bộ** 19 migration (có bảng backup `dbo.__DbMigrationHistory_Backup_20261104_002211` + CSV backup `database/scripts/backup/__DbMigrationHistory_20261104_002211.csv`); `0013` re-baseline theo nhánh **effect-equivalence** với bằng chứng **5/5 SP `0013` IDENTICAL** với định nghĩa trên DB; thêm `.gitattributes`; runner nay dùng `Get-MigrationCanonicalChecksum` + `Get-MigrationChecksumSet`.
- **Kết quả kiểm chứng:** chạy `run-migrations.ps1` thật **2 lần** liên tiếp ⇒ cả 2 lần in `Đã áp dụng: 0 | Bỏ qua (đã chạy): 19`, exit code 0, **không** lỗi checksum; **19/19** checksum khớp canonical. ISSUE-001 và ISSUE-002 đã `CLOSED`. Chi tiết: `03_TEST_EVIDENCE.md` mục 10.

### PO-D3 — Action quyền `import` — **ĐÃ CHỐT theo Rule 40 — PO override 04/11/2026**
- **Tình trạng ban đầu:** `system.geography.import` **không** nằm trong danh sách canonical `.view/.create/.edit/.delete/.approve/.manage` của Rule 40 §1, dù khớp phân loại IMPORT/EXPORT của SYS-REF-04.
- **Quyết định (phương án (a)):** **giữ `import` và bổ sung `import`/`export` vào danh sách action canonical của Rule 40 §1** — hai action này là **độc lập**, KHÔNG được gộp vào `.manage`. PO đã cập nhật file rule `.cursor/rules/40-permission-codes.mdc` (mục §1 liệt kê `.import`/`.export` kèm ghi chú cơ chế thực thi 3 tầng; §2 đưa `system.geography.view/manage/import` vào danh sách seed nền tảng).
- **Thực thi đã đáp ứng:** (i) **DB** — `Identity_Permissions` seed một dòng riêng cho từng mã quyền, `Identity_UserGroupPermissions` cấp theo từng `PermissionId` (không gộp nhóm quyền); (ii) **Backend** — policy riêng `Permission:system.geography.import` trên 2 endpoint import + fail-closed ở tầng service; (iii) **Frontend** — gate `<Can permission="system.geography.import">` và ẩn tab import.
- **Hệ quả:** **không** phải tạo migration sửa seed quyền; mã quyền giữ nguyên. ISSUE-010 đã `CLOSED`.

### PO-D4 — Hoãn remediation ISSUE-013 — **ĐÃ CHỐT theo PO override 04/11/2026**
- **Tình trạng ban đầu:** 3 giá trị thật nằm trong file được track trong git — mật khẩu SQL `sa` (`appsettings.json:11`, `run-migrations.ps1:23`) và **khóa ký JWT `Jwt:Secret`** (`appsettings.json:14`). Không có token JWT (`Bearer` + `eyJ…`) nào trong mã nguồn. Vi phạm Rule 30 §4 và Rule 50 DON'T-4.
- **Quyết định PO:** **hoãn toàn bộ** công việc remediation trong giai đoạn triển khai hiện tại. Cụ thể **không** đổi cấu hình SQL credentials, **không** đổi JWT signing key, **không** rotate secret, **không** triển khai Secret Manager mới, **không** sửa các file trên nhằm mục đích remediation credentials. Cấu hình runtime hiện tại được giữ nguyên để các chức năng vẫn hoạt động bình thường.
- **Điều kiện của quyết định (đã ghi nhận trong báo cáo):**
  - Technical debt **chưa được xử lý** — ISSUE-013 **không** đánh dấu `DONE`/`CLOSED`, vẫn `OPEN`.
  - **Rủi ro lộ mật vẫn tồn tại** nguyên trạng (đặc biệt khóa ký JWT dùng chung).
  - **Chưa** thực hiện rotation mật khẩu `sa` hoặc JWT signing key.
  - Chỉ được phép trì hoãn trong **phạm vi DEV nơi đang được kiểm soát**.
  - **Phải xử lý trước khi triển khai lên môi trường Production** hoặc môi trường chia sẻ không được phép sử dụng cấu hình hiện tại.
  - Không đánh dấu ISSUE-013 là `DONE`; **không** báo cáo "Security Remediation PASS"; **không** tuyên bố hệ thống sẵn sàng Production; việc hoãn **không** đồng nghĩa rủi ro bảo mật đã được giải quyết.
  - ISSUE-013 **không** còn là điều kiện chặn nghiệm thu chức năng SYS-REF-03 trong phạm vi DEV. Các điều kiện nghiệm thu còn lại giữ nguyên.
- **Ảnh hưởng tới báo cáo:** hàng mục "Credential `sa` / khóa ký JWT" tại mục 5 đổi trạng thái từ `NOT_VERIFIED` sang **`DEFERRED_BY_PO`**; hàng mục `Security` tại mục 1 giữ `PARTIAL` và được bổ sung ghi chú này.

### PO-D5 — Chấp nhận verdict của AC và điều kiện nghiệm thu
- **Đề xuất:** `CONDITIONAL` hoặc `BLOCKED` tùy mức độ PO-005. Lý do: AC01–AC05 đều có bằng chứng kỹ thuật chạy thật, nhưng **PO-005 là quyết định blocking** được ghi rõ trong sổ quyết định PO, và 3 hạng mục bằng chứng (audit, non-admin 403, SQL integration test tự động) đang `NOT_VERIFIED`.
- **Điều kiện PO có thể đặt (đề xuất của Agent, không phải quyết định của PO):**
  1. Chốt PO-005 và tạo migration seed nguồn (nếu chọn phương án a).
  2. ~~Chạy E2E bằng tài khoản non-admin → kỳ vọng 403 (ISSUE-006)~~ — **đã thực hiện 04/11/2026** (xem `03_TEST_EVIDENCE.md` mục 11.6); ISSUE-006 đã `CLOSED`.
  3. ~~Bổ sung đối chiếu `Audit_SystemLogs` cho entity geography (ISSUE-005)~~ — **đã thực hiện 04/11/2026** (xem `03_TEST_EVIDENCE.md` mục 11.5); ISSUE-005 đã `CLOSED`.
  4. Tổ chức 1 buổi UAT theo `06_UAT_GUIDE.md` (ISSUE-009).
  5. ~~Chọn phương án xử lý checksum (PO-D2)~~ — **đã chốt và thực hiện 04/11/2026** (xem PO-D2); runner thật đã chạy 2 lần, `0018`/`0019` bị skip đúng (ISSUE-002 đã `CLOSED`).
  6. **Xử lý ISSUE-015** (P2) — body 401/403 rỗng, phạm vi toàn hệ thống: thêm `app.UseStatusCodePages(...)` trong `Program.cs` + harden `apiClient.request`. Phát hiện 04/11/2026, **chưa sửa** (bước kiểm chứng không được sửa mã).
  7. **Xử lý ISSUE-016** (P3) — bổ sung `CountryCode`/`ParentCode`/`SourceId`/`SourceVersion`/`ChangeType` vào `sp_System_Geography_Unit_GetPagedList` bằng **migration mới** (file đã apply là bất biến).
  8. **SQL Server integration test tự động** (ISSUE-004) — hiện bằng chứng SQL Server thật vẫn là **thủ công** (script E2E + log trong `tmp/round2/`), chưa có fixture SQL Server trong `ShdOneErp.Tests`.

---

## 5. HẠN CHẾ ĐÃ BIẾT (NOT VERIFIED — KHÔNG ĐƯỢC NÂNG THÀNH PASS)

| Hạng mục | Trạng thái | Vì sao chưa xác minh |
|---|---|---|
| Audit log cho entity geography | **`PASS`** | **Đã xác minh 04/11/2026** bằng truy vấn `Audit_SystemLogs` trực tiếp sau khi ghi dữ liệu qua API thật: cả 6 entity geography (`GeographyUnitType`, `GeographySource`, `GeographyUnit`, `GeographyUnitVersion`, `GeographyImportBatch`, `GeographyImportRow`) đều có dòng log với `Action`, `EntityId`, `OldValues`, `NewValues`, `UserId`, `CreatedAtUtc`. ISSUE-005 đã `CLOSED`. Xem `03_TEST_EVIDENCE.md` mục 11.5. |
| E2E với tài khoản non-admin (403) | **`PASS`** | **Đã xác minh 04/11/2026** với user `e2eviewer` + nhóm `E2E_GEO_VIEW_ONLY` chỉ có `system.geography.view`: 11 kịch bản HTTP → GET **200**, POST/PUT/import **403**, không token **401**; kiểm tra không có tác dụng phụ (`ForbiddenRows=0`, `NewBatchesByViewer=0`). ISSUE-006 đã `CLOSED`. Xem `03_TEST_EVIDENCE.md` mục 11.6. |
| SQL Server integration test tự động trong `ShdOneErp.Tests` | `NOT_VERIFIED` | Test project chỉ dùng EF In-Memory, không có fixture SQL Server. Đã bù bằng smoke test SP thủ công + E2E live (ISSUE-004). |
| Frontend automated test | `NOT_RUN` | Repo không có test harness (không Vitest/Jest/Playwright) (ISSUE-007). |
| ESLint | `NOT_RUN` | `frontend/package.json` không có script `lint` (ISSUE-007). |
| Dark mode / i18n | `NOT_VERIFIED` | Không tồn tại trong hệ thống; UI địa lý bám theo convention `system-reference-data` đã có. Ở mức `NOT_VERIFIED` như toàn hệ thống (ISSUE-008). |
| UAT với người dùng nghiệp vụ thật | `NOT_RUN` | Chưa diễn ra (ISSUE-009). |
| Chạy `run-migrations.ps1` thật sau migration `0018` | `PASS` | Đã chạy thật **2 lần** ngày 04/11/2026 (không sửa mã ứng dụng): cả 2 lần in `Đã áp dụng: 0 \| Bỏ qua (đã chạy): 19`, exit code 0, không lỗi checksum; `__DbMigrationHistory` giữ nguyên 19 dòng, mọi `Success = 1` (ISSUE-002 đã `CLOSED`). Xem `03_TEST_EVIDENCE.md` mục 10. |
| Credential `sa` / khóa ký JWT trong file đã track | `DEFERRED_BY_PO` (không phải `PASS`) | Quét secret 03/11/2026 phát hiện `appsettings.json:11` + `run-migrations.ps1:23` (mật khẩu SQL) và `appsettings.json:14` (khóa ký JWT `Jwt:Secret`); 0 token JWT trong mã nguồn. **Theo quyết định PO 04/11/2026: hoãn toàn bộ remediation trong giai đoạn này** — chưa đổi cấu hình, chưa rotate, chưa triển khai Secret Manager; rủi ro lộ mật **vẫn tồn tại**. Chỉ được trì hoãn trong phạm vi DEV đang được kiểm soát; **bắt buộc xử lý trước khi lên Production** hoặc môi trường chia sẻ → ISSUE-013 (vẫn `OPEN`, không đánh dấu `DONE`). |
| Dữ liệu địa lý thực (nguồn chính thức) | `NOT_APPLIED` | Quyết định no-seed của PO; PO-005 chưa chốt (ISSUE-003). |
| Tích hợp Party360 với địa lý có cấu trúc | `OUT_OF_SCOPE` | `Party_PartyContactMethods` không được migrate; SP `sp_System_Geography_Unit_ResolveAsOf` đã sẵn sàng cho tích hợp sau (ISSUE-011). |
| E2E tổng thể trên API + SQL Server thật | **`PASS`** | Đợt kiểm chứng 04/11/2026 (mục 11 của `03_TEST_EVIDENCE.md`): **14/14 SP PASS**; tạo dữ liệu synthetic qua API; import preview → commit → commit lại (idempotent) với CSV MIXED; **audit** đối chiếu `Audit_SystemLogs` cho 6 entity geography (ISSUE-005 `CLOSED`); **11 kịch bản HTTP non-admin** 200/403/401 (ISSUE-006 `CLOSED`); **concurrency 409**. Quality gate: `dotnet build` 0 error, `dotnet test` 328/328, subset Geography 111/111, `npm run build` tsc 0 error. |
| Body lỗi 401/403 | **`FAIL`** | Response rỗng (`Content-Length: 0`), không theo envelope `{ code, message, errors, traceId }`; `apiClient.ts:39` ném `SyntaxError` ⇒ vi phạm Rule 50 §5 và Rule 25 §1. **Phạm vi toàn hệ thống.** → ISSUE-015 (P2, mới). |
| Hợp đồng API giữa list và detail | **`PARTIAL`** | `sp_System_Geography_Unit_GetPagedList` không trả `CountryCode`/`ParentCode` (khác `_GetById`) → ISSUE-016 (P3, mới). Frontend tự bù nên không gây lỗi hiển thị. |

---

## 6. LỊCH SỬ THAY ĐỔI KỸ THUẬT TRONG QUÁ TRÌNH KIỂM CHỨNG

Hai lỗi thật được phát hiện và sửa trong lúc kiểm chứng (chi tiết ở `03_TEST_EVIDENCE.md` mục 5):

1. **`sp_System_Geography_Unit_GetTree` dùng cấu trúc CTE không hợp lệ** — SQL Server từ chối vì thành viên recursive không được chứa `LEFT JOIN` với `TOP`/subquery. Sửa: tính trước `EffectiveVersion` bằng `ROW_NUMBER()` rồi `INNER JOIN` vào cả anchor và recursive member (`migration:782, 812, 837`).
2. **Lỗ hổng concurrency khi cập nhật chỉ đổi tên** — bản ghi version được insert nhưng dòng đơn vị không phát sinh `UPDATE`, nên EF Core không kiểm tra `RowVersion` → stale write không bị chặn. Sửa: so sánh tường minh `RowVersionMatches` tại **10 điểm update** (`GeographyWriteService.cs:73, 146, 187, 228, 325, 366, 407, 553, 645, 715, 756`) + `Touch()` để `rowversion` tiến lên. Regression test: `UpdateUnit_RenameOnly_StaleRowVersion_ReturnsConcurrencyConflict`, `MergeUnit_StaleRowVersion_ReturnsConcurrencyConflict`, `UpdateSource_StaleRowVersion_ReturnsConcurrencyConflict`.

Ngoài ra, **một lỗi có sẵn** trong feature `system-reference-data` (SYS-REF-01/02) đã được sửa tối thiểu vì nó làm `tsc` fail khi xây dựng frontend: đọc `totalCount` trong khi backend `PagedResult` expose `totalItems` — sửa ở `types/referenceData.ts`, `pages/MasterDataCatalogListPage.tsx`, `components/CatalogItemsView.tsx`. Đây **không phải** mã của SYS-REF-03. (Đã xác minh lại 04/11/2026: `tsc --noEmit` exit 0.)

### 6.0.1. Hai lỗi thật phát hiện ở đợt E2E 04/11/2026 — **KHÔNG sửa** (verification-only)

Các lỗi dưới đây được phát hiện khi chạy E2E thật và **chưa được sửa** (bước kiểm chứng không được sửa mã nguồn). Chi tiết: `03_TEST_EVIDENCE.md` mục 11.8.

3. **BUG #3 (P2 → ISSUE-015) — response 401/403 có body rỗng.** `AuthorizationMiddleware` chặn trước controller ⇒ lỗi không đi qua `ApiControllerBase.FromResult`; `Program.cs` không có `app.UseStatusCodePages(...)` ⇒ `Content-Length: 0`. Hệ quả: `frontend/src/lib/apiClient.ts:39` ném `SyntaxError` thay vì trả `Error` có `code`/`message`/`traceId` — vi phạm Rule 50 §5 và Rule 25 §1. **Phạm vi toàn hệ thống.** Đã xác minh độc lập bằng `curl -i` và bằng Node.
4. **BUG #4 (P3 → ISSUE-016) — `sp_System_Geography_Unit_GetPagedList` không trả `CountryCode`/`ParentCode`/`SourceId`/`SourceVersion`/`ChangeType`**, khác `sp_System_Geography_Unit_GetById` (có đủ). Hợp đồng API không nhất quán giữa list và detail; frontend tự bù nên không gây lỗi hiển thị. Sửa cần **migration mới** (file đã apply là bất biến theo Rule 10 §3).

---

## 6.1. ĐỢT KIỂM CHỨNG CUỐI 03/11/2026 (KHÔNG SỬA MÃ ỨNG DỤNG)

Ngoài 2 lỗi trên, một đợt kiểm chứng cuối đã chạy lại **toàn bộ** bằng chứng từ đầu và dọn artifact tạm. **Không file ứng dụng nào (`backend/`, `frontend/src/`, `database/migrations/`) bị sửa trong đợt này.**

| Hạng mục | Kết quả đo được |
|---|---|
| `dotnet build` | `28 Warning(s)`, `0 Error(s)` — cả 28 là NuGet advisory có sẵn, **0 warning** từ mã SYS-REF-03 |
| `dotnet test` | `Failed: 0, Passed: 328, Skipped: 0, Total: 328` |
| `dotnet test --filter "...~Geography"` | `Passed: 111, Failed: 0, Skipped: 0, Total: 111` (28 + 27 + 22 + 20 + 14) |
| `npm run build` | `tsc` 0 error; `✓ 1666 modules transformed`; `index-9edGJgKm.js` 802.91 kB (gzip 195.32 kB); `✓ built in 3.57s` |
| SQL — cấu trúc | 6 bảng `System_Geography*`, 14 SP `sp_System_Geography_*`, 0 dòng dữ liệu, 3 quyền, 1 feature row (`/admin/geography`, `/api/v1/system/geography`, `Globe`, `Active`), 3 grant `ADMINISTRATORS` (tra nhóm theo `Code`, không hardcode `GroupId`) |
| SQL — idempotency | Chạy SQL thô của file 0018 **2 lần** → `PASS 1: COMMIT OK - 36 batches` / `PASS 2: COMMIT OK - 36 batches`; `__DbMigrationHistory` không đổi (18 dòng, checksum 0018 giữ nguyên) |
| SQL — smoke 14 SP | **PASS=14, FAIL=0**; mọi SP trả 0 dòng, SP phân trang trả `TotalCount=0`, không lỗi |
| `run-migrations.ps1` | **PASS (04/11/2026)** — chạy thật **2 lần** liên tiếp, không lỗi checksum, exit code 0; 19/19 migration bị skip đúng checksum, `__DbMigrationHistory` giữ nguyên 19 dòng, mọi dòng `Success = 1`. ISSUE-001 đã `CLOSED` sau khi re-baseline checksum canonical EOL-invariant + `.gitattributes`. *(Dòng này ghi `FAIL (lỗi có sẵn, không sửa)` tại đợt kiểm chứng 03/11/2026 — đã cập nhật theo kết quả 04/11/2026.)* |
| Dọn artifact tạm | **PARTIAL** — Đợt 03/11/2026: toàn bộ `tmp/` đã xoá (log API, CSV, 16 script một-lần chứa credential SQL local thật); **2 script tái sử dụng được** được lọc credential và giữ tại `database/scripts/apply-migration-manual.ps1` + `database/scripts/smoke-geography-sp.ps1`. **Cập nhật 04/11/2026:** `tmp/` được tạo lại cho E2E STEP 4/5 (200 file / ~778 KB) → đã lọc **toàn bộ** credential SQL hardcode (17 script → `$env:SHD_SQL_PASSWORD`) và **toàn bộ JWT** (`admin-token.txt`, log login → `<redacted-jwt>`); quét lại **0 hit**. Giữ lại làm bằng chứng tái lập E2E, **không commit**, sẽ xoá khi đóng hồ sơ |
| Dữ liệu kiểm chứng còn trong CSDL DEV | **PARTIAL** — CSDL DEV vẫn còn dữ liệu synthetic của các bước kiểm chứng: `System_GeographyUnits` với mã `E2E*` (4 dòng) và `S4*` (4 dòng), user `e2eviewer` + nhóm `E2E_GEO_VIEW_ONLY`. **Không ảnh hưởng tính đúng đắn của dữ liệu nghiệp vụ** (không có PII, không đè lên dữ liệu thật) nhưng **cần dọn trước UAT / môi trường dùng chung** — xem ISSUE-017 |
| Quét secret toàn repo | 557 file (trừ `node_modules`/`bin`/`obj`/`dist`): **0 token JWT** trong mã nguồn; **3 hit giá trị thật** trong file đã track (2 mật khẩu SQL + 1 khóa ký JWT) → ISSUE-013 |

Danh sách đầy đủ các con số đã sửa lại cho khớp thực tế nằm ở `03_TEST_EVIDENCE.md` mục 9.

---

## 7. TRẠNG THÁI KỸ THUẬT ĐỀ XUẤT

| Trạng thái đề xuất | Giá trị |
|---|---|
| **Recommended Technical Status** | **`READY_FOR_PO`** |
| Trạng thái trong Status Tracker (`03_SPRINT_PLAN_AND_DEPENDENCIES.md` §10) | `WAITING_PO` — PO Verdict để trống (`—`) cho tới khi PO chấp nhận |
| Story kế tiếp được phép mở | **Chưa** — PO-002 (scope danh mục) và PO-005 còn `OPEN`; PO-004/SYS-REF-04 có thể mở nếu PO đồng ý |

### 7.1. Liên quan SYS-REF-02 (đã xác minh 04/11/2026)

Bước kiểm chứng song song trên **SYS-REF-02** ("Quản lý giá trị danh mục dùng chung") đã hoàn tất — báo cáo: `docs/implementation/student-dossier/reports/SYS-REF-02/01_VERIFICATION_REPORT.md`, Status Tracker đã chuyển SYS-REF-02 `BACKLOG` → `IN_QA`.

Kết quả liên quan trực tiếp tới SYS-REF-03:
- **AC05 của SYS-REF-02 (data scope theo pháp nhân) = `FAIL` / `NOT_IMPLEMENTED`** — `ScopePolicy` hard-code `"GLOBAL"`, các SP master data **không** có tham số `@CurrentUserId`/`@ScopeLegalEntityId`. Đây là **cùng loại khoảng trống** với ISSUE-012 của SYS-REF-03 (SP địa lý thiếu tham số scope) → **cùng chờ PO-002** chốt chính sách scope.
- **5 SP master data dùng `NOLOCK`** — vi phạm Rule 60; SYS-REF-03 **không** dùng `NOLOCK` trong 14 SP `sp_System_Geography_*`.
- Lỗi `totalCount` → `totalItems` trong FE đã được sửa ở working tree và **đã xác minh lại** bằng `tsc --noEmit` exit 0 ngày 04/11/2026.
- **5 bug/khoảng trống mới (BUG-01…BUG-05)** được ghi nhận trong báo cáo SYS-REF-02, trong đó BUG-01 (mã 409 `DUPLICATE_CODE` bị hiểu nhầm là concurrency) là lỗi tác động rõ ràng nhất tới người dùng. **Chưa sửa** (verification-only).

### Tuyên bố của Agent (Agent declaration)

Tôi xác nhận đã báo cáo trung thực toàn bộ thay đổi thực tế trên repository, các bài kiểm thử **đã** chạy và **chưa** chạy (kèm mã lệnh, số PASS/FAIL/SKIP và giới hạn bằng chứng), các lỗi đã tìm ra và sửa, cùng toàn bộ hạn chế và vấn đề tồn đọng đã biết.

**Tôi không tự công bố quyết định nghiệm thu thay cho Product Owner.** Chỉ PO mới được gán verdict `ACCEPTED` / `CONDITIONAL` / `REJECTED` / `BLOCKED`.
