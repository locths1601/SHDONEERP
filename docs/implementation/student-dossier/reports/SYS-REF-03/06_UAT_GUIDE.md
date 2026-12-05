# SHD OneERP — SYS-REF-03 HƯỚNG DẪN KIỂM THỬ NGHIỆM THU NGƯỜI DÙNG (UAT GUIDE)

**Story ID:** `SYS-REF-03`
**Story Title:** Địa lý phân cấp và lịch sử địa giới
**Ngày lập:** 03/11/2026
**Persona:** Quản trị viên hệ thống (System Config Admin) — người quản trị danh mục địa lý và nguồn dữ liệu.
**Mục tiêu:** Kiểm định thủ công toàn bộ luồng nghiệp vụ SYS-REF-03 trên giao diện web, ánh xạ trực tiếp tới AC01–AC05.

---

## 1. ĐIỀU KIỆN TIÊN QUYẾN (PRECONDITIONS)

| # | Điều kiện | Cách kiểm tra |
|---:|---|---|
| P1 | Backend đang chạy | API trả `GET /api/v1/system/geography/sources` → HTTP 200 (có `Authorization`) |
| P2 | Frontend đang chạy | Mở được `/admin/geography` |
| P3 | Migration `20261102_0018` đã apply | Truy vấn `SELECT COUNT(*) FROM sys.tables WHERE name LIKE 'System_Geography%'` → `6`; `SELECT COUNT(*) FROM sys.procedures WHERE name LIKE 'sp_System_Geography%'` → `14` |
| P4 | Quyền đã cấp cho nhóm admin | `SELECT Code FROM Identity_Permissions WHERE Code LIKE 'system.geography%'` → `system.geography.view`, `system.geography.manage`, `system.geography.import` |
| P5 | Tài khoản quản trị viên | Có đủ 3 quyền `system.geography.view/manage/import` (nhóm `ADMINISTRATORS` — đã xác nhận **3 grant** trên CSDL) |
| P6 | CSDL sạch địa lý (khuyến nghị cho lần UAT đầu) | `SELECT COUNT(*) FROM System_GeographyUnits` → `0`, tương tự cho `System_GeographyUnitTypes`, `System_GeographySources` (**đã xác nhận 0 dòng trên cả 6 bảng ngày 03/11/2026**) |
| P7 | Công cụ kiểm tra | DevTools (Network tab) hoặc Postman để xem HTTP status và `error.code` |
| P8 | Script kiểm chứng nhanh (tùy chọn) | `.\database\scripts\smoke-geography-sp.ps1` — chạy 14 SP trên SQL Server thật và in `rows` / `TotalCount`. Mật khẩu lấy từ `$env:SHD_SQL_PASSWORD` hoặc tham số `-Password` (**không** ghi mật khẩu vào mã nguồn) |

> **Lưu ý về môi trường:** không dùng dữ liệu địa lý thật của khách hàng trong UAT. Toàn bộ dữ liệu dưới đây là **dữ liệu giả lập** (synthetic) phục vụ kiểm thử.

---

## 2. DỮ LIỆU KIỂM THỬ GIẢ LẬP (SYNTHETIC TEST DATA)

### 2.1. Nguồn dữ liệu
| Code | Name | SourceUrl |
|---|---|---|
| `UAT_SRC_2026` | "Nguồn dữ liệu địa lý UAT 2026" | `https://example.internal/geo/uat-2026` |

### 2.2. Loại đơn vị (taxonomy cấp — cấu hình được, không hardcode 3 cấp)
| Code | Name | ParentTypeCode | SortOrder |
|---|---|---|---:|
| `UAT_COUNTRY` | "Cấp quốc gia (UAT)" | *(trống = cấp gốc)* | 0 |
| `UAT_PROVINCE` | "Cấp tỉnh/thành (UAT)" | `UAT_COUNTRY` | 10 |
| `UAT_DISTRICT` | "Cấp huyện/quận (UAT)" | `UAT_PROVINCE` | 20 |
| `UAT_WARD` | "Cấp xã/phường (UAT)" | `UAT_DISTRICT` | 30 |

> Cấp đầu tiên `UAT_COUNTRY` **không có** `ParentTypeId` → là loại dùng cho quốc gia.

### 2.3. Đơn vị địa lý
| Code | Name | UnitTypeCode | CountryCode | ParentCode |
|---|---|---|---|---|
| `UAT_VN` | "Việt Nam (UAT)" | `UAT_COUNTRY` | *(trống)* | *(trống)* |
| `UAT_VN_HN` | "Hà Nội (UAT)" | `UAT_PROVINCE` | `UAT_VN` | `UAT_VN` |
| `UAT_VN_HN_BD` | "Ba Đình (UAT)" | `UAT_DISTRICT` | `UAT_VN` | `UAT_VN_HN` |
| `UAT_VN_HN_BD_W01` | "Phường Ngọc Khánh (UAT)" | `UAT_WARD` | `UAT_VN` | `UAT_VN_HN_BD` |

### 2.4. Tệp CSV cho import
Tạo file `uat-geo.csv` (UTF-8, phân cách bằng dấu phẩy, header bắt buộc có `Code` và `Name`):

**File 1 — `uat-geo-valid.csv` (tất cả hợp lệ, dùng cho UAT-06):**
```csv
Code,Name,ParentCode,UnitTypeCode,CountryCode
UAT_VN_CA, "Cần Thơ (UAT)",,UAT_PROVINCE,UAT_VN
UAT_VN_CA_N01, "Ninh Kiều (UAT)",UAT_VN_CA,UAT_DISTRICT,UAT_VN
```

**File 2 — `uat-geo-invalid.csv` (cố ý sai, dùng cho UAT-07):**
```csv
Code,Name,ParentCode,UnitTypeCode,CountryCode
UAT_VN_HA, "Hà Tĩnh (UAT)",,UAT_PROVINCE,UAT_VN
UAT_VN_HA_HUI, "Huyện Hương Khê (UAT)",UAT_VN_HA_NOT_EXIST,UAT_DISTRICT,UAT_VN
UAT_VN_HA_HUI, "Trùng mã (UAT)",UAT_VN_HA,UAT_DISTRICT,UAT_VN
UAT_VN_HA_X, "Loại chưa biết (UAT)",UAT_VN_HA,UAT_NOT_EXIST,UAT_VN
```

Cột hỗ trợ: `code`, `name`, `parentcode`, `unittypecode`, `countrycode` (không phân biệt hoa thường).

---

## 3. CÁC KỊCH BẢN KIỂM ĐỊNH

### UAT-01 — Tạo loại đơn vị và nguồn dữ liệu (Given / When / Then)
**Ánh xạ AC:** AC01 (nền tảng cấu trúc cấp)

1. **Given:** Đăng nhập bằng tài khoản quản trị viên (P5), mở menu **Địa lý & Lịch sử địa giới** → `/admin/geography`.
2. **When:** Chọn tab **Loại đơn vị** → nhấn nút thêm → nhập `Code = UAT_COUNTRY`, `Name = Cấp quốc gia (UAT)`, bỏ trống *Loại cha*, `SortOrder = 0` → **Lưu**.
3. **Then:** Toast thành công; bảng hiển thị `UAT_COUNTRY`, nhãn trạng thái `ACTIVE`.
4. **When:** Lặp lại để tạo `UAT_PROVINCE` (cha = `UAT_COUNTRY`, sortOrder 10), `UAT_DISTRICT` (cha = `UAT_PROVINCE`, 20), `UAT_WARD` (cha = `UAT_DISTRICT`, 30).
5. **Then:** Cả 4 loại hiển thị; cột *Loại cha* hiển thị đúng mã cha.
6. **When:** Chọn tab **Nguồn dữ liệu** → thêm `UAT_SRC_2026` / "Nguồn dữ liệu địa lý UAT 2026" / URL theo bảng 2.1 → **Lưu**.
7. **Then:** Bảng nguồn hiển thị `UAT_SRC_2026`, trạng thái `ACTIVE`.

---

### UAT-02 — Tạo quốc gia → tỉnh → huyện → xã (Given / When / Then)
**Ánh xạ AC:** AC01

1. **Given:** Đã tạo xong 4 loại đơn vị và nguồn (UAT-01).
2. **When:** Tab **Quốc gia** → thêm `Code = UAT_VN`, `Name = Việt Nam (UAT)`, `Loại đơn vị = UAT_COUNTRY`, `Nguồn = UAT_SRC_2026`, `Phiên bản nguồn = 2026.1` → **Lưu**.
3. **Then:** HTTP 201; quốc gia xuất hiện; trường *Quốc gia* và *Đơn vị cha* bị bỏ trống (cấp gốc).
4. **When:** Tab **Đơn vị địa lý** → thêm `UAT_VN_HN` / "Hà Nội (UAT)" / loại `UAT_PROVINCE` / **Quốc gia = UAT_VN** / **Đơn vị cha = UAT_VN** → **Lưu**. Lặp lại cho `UAT_VN_HN_BD` (loại `UAT_DISTRICT`, cha `UAT_VN_HN`) và `UAT_VN_HN_BD_W01` (loại `UAT_WARD`, cha `UAT_VN_HN_BD`).
5. **Then:** Mỗi lần tạo trả HTTP 201 và bảng hiển thị đúng *Loại đơn vị*, *Mã quốc gia*, *Mã đơn vị cha*.

---

### UAT-03 — Truy vấn đơn vị con theo cây và theo phiên bản (Given / When / Then)
**Ánh xạ AC:** AC01 — "chỉ trả về đơn vị hợp lệ theo phiên bản"

1. **Given:** Đã tạo cây `UAT_VN → UAT_VN_HN → UAT_VN_HN_BD → UAT_VN_HN_BD_W01`.
2. **When:** Tab **Cây địa lý** → chọn quốc gia `UAT_VN`.
3. **Then:** Cây hiển thị 4 nút theo thứ bậc: `UAT_VN` (cấp 0) → `UAT_VN_HN` (cấp 1) → `UAT_VN_HN_BD` (cấp 2) → `UAT_VN_HN_BD_W01` (cấp 3).
4. **When:** Click vào `UAT_VN_HN` → xem danh sách đơn vị con.
5. **Then:** Chỉ hiển thị `UAT_VN_HN_BD` — **không** hiển thị `UAT_VN_HN_BD_W01` (cấp cháu) và không hiển thị `UAT_VN` (cấp cha). Đây là kiểm tra "chỉ trả về đơn vị con hợp lệ theo phiên bản".
6. **When:** Trong DevTools, gọi trực tiếp `GET /api/v1/system/geography/units/UAT_VN_HN_ID/children?asOf=2020-01-01T00:00:00Z` (thời điểm trước khi đơn vị tồn tại).
7. **Then:** Danh sách rỗng (`items: []`, `totalItems: 0`) — không trả về phiên bản không hiệu lực tại thời điểm đó.

---

### UAT-04 — Đổi tên và kiểm tra lịch sử phiên bản (Given / When / Then)
**Ánh xạ AC:** AC02 — "địa chỉ lịch sử không bị phá hủy"

1. **Given:** `UAT_VN_HN` đang tồn tại với tên "Hà Nội (UAT)".
2. **When:** Mở form sửa `UAT_VN_HN` → đổi *Tên* thành "Hà Nội — chuẩn hóa 2026 (UAT)" → **Lưu**.
3. **Then:** HTTP 200; toast thành công; bảng hiển thị tên mới.
4. **When:** Mở drawer **Lịch sử** của `UAT_VN_HN`.
5. **Then:** Hiển thị **2 phiên bản**:
   - `v1` — "Hà Nội (UAT)", có `EffectiveToUtc` khác null (đã đóng), `ChangeType = CREATE`;
   - `v2` — "Hà Nội — chuẩn hóa 2026 (UAT)", `EffectiveToUtc = null` (hiện hành), `ChangeType = RENAME`.
6. **Then:** `Id` của đơn vị **không đổi** → mọi tham chiếu lịch sử vẫn trỏ đúng. Bản ghi cũ **không** bị xóa.
7. **Then:** Trong DevTools gọi `GET /api/v1/system/geography/units/{id}/resolve?asOf=<thời điểm trước khi đổi tên>` → trả về tên **cũ**; không có `asOf` → trả về tên **mới**.

---

### UAT-05 — Sáp nhập đơn vị (Given / When / Then)
**Ánh xạ AC:** AC02

1. **Given:** `UAT_VN_HN_BD` ("Ba Đình (UAT)") tồn tại; chuẩn bị một đơn vị đích, ví dụ `UAT_VN_HN_BD_W01`.
2. **When:** Thực hiện thao tác sáp nhập `UAT_VN_HN_BD` → chọn đơn vị đích `UAT_VN_HN_BD_W01` → xác nhận.
3. **Then:** HTTP 200; bản ghi `UAT_VN_HN_BD` **vẫn còn** trong CSDL với `MergedIntoUnitId` trỏ tới đơn vị đích; trạng thái chuyển sang không hoạt động.
4. **Then:** Lịch sử của `UAT_VN_HN_BD` có phiên bản mới với `ChangeType = MERGE`; phiên bản cũ được đóng (`EffectiveToUtc` khác null).
5. **Then:** Thử lại sửa `UAT_VN_HN_BD` → báo lỗi `UNIT_ALREADY_MERGED` (HTTP 400) — đơn vị đã sáp nhập không được chỉnh sửa.
6. **Then:** Thử sáp nhập một đơn vị vào chính nó → lỗi `CANNOT_MERGE_SELF` (HTTP 400).

---

### UAT-06 — Import CSV: preview với lỗi theo dòng rồi commit (Given / When / Then)
**Ánh xạ AC:** AC04 — "báo lỗi theo dòng và không ghi dữ liệu sai"

1. **Given:** Đã tạo loại `UAT_PROVINCE`, `UAT_DISTRICT` và quốc gia `UAT_VN`.
2. **When:** Tab **Nhập dữ liệu** → chọn file `uat-geo-invalid.csv` → nhấn nút **Xem trước (Preview)**.
3. **Then:** HTTP 200. Bảng kết quả hiển thị 4 thẻ đếm: *Tổng số dòng = 4*, *Tạo mới = 1*, *Lỗi = 3* (lỗi: `parentcode` không tồn tại, mã trùng trong tệp, `unittypecode` không tồn tại).
4. **Then:** Bảng chi tiết hiển thị **từng dòng** kèm cột *Lỗi* — lỗi gắn đúng số dòng, không phải lỗi chung cho cả tệp.
5. **Then:** **Không** có đơn vị nào được ghi vào `System_GeographyUnits` (kiểm tra bằng DevTools `GET /units` hoặc truy vấn `SELECT COUNT(*) FROM System_GeographyUnits` không tăng). Preview chỉ ghi staging.
6. **Then:** Nút **Commit** bị chặn khi còn dòng lỗi.
7. **When:** Chọn file `uat-geo-valid.csv` → Preview.
8. **Then:** *Tổng số dòng = 2*, *Tạo mới = 2*, *Lỗi = 0*; nút **Commit** được bật.
9. **When:** Nhấn **Commit**.
10. **Then:** HTTP 200, thông báo `COMMITTED`, `createdCount = 2`. Tab **Đơn vị địa lý** hiển thị `UAT_VN_CA` và `UAT_VN_CA_N01`.
11. **When:** Nhấn **Commit** lại cùng batch (retry).
12. **Then:** `alreadyCommitted = true`, **không** tạo bản ghi trùng (`createdCount` không tăng).

---

### UAT-07 — Chống vòng lặp phân cấp (Given / When / Then)
**Ánh xạ AC:** AC03 — "backend từ chối"

1. **Given:** Đã có `UAT_VN → UAT_VN_HN → UAT_VN_HN_BD`.
2. **When:** Thử đổi *Đơn vị cha* của `UAT_VN_HN` thành `UAT_VN_HN_BD` (tức đặt cha là hậu duệ của chính nó) → **Lưu**.
3. **Then:** Backend từ chối, HTTP 400, `error.code = CYCLIC_HIERARCHY`. Thông báo tiếng Việt nêu rõ phát hiện vòng lặp phân cấp.
4. **Then:** Dữ liệu không bị thay đổi — `UAT_VN_HN` vẫn có cha là `UAT_VN`.
5. **When:** Thử đặt một đơn vị làm cha của chính nó → `CANNOT_PARENT_SELF` (HTTP 400).
6. **When:** Thử tạo loại đơn vị làm cha của chính nó → `CANNOT_PARENT_SELF` (HTTP 400).
7. **When:** Thử tạo `UAT_VN` với `Code = UAT_VN` lần nữa (đã tồn tại).
8. **Then:** HTTP 409, `error.code = DUPLICATE_CODE`.

---

### UAT-08 — Xung đột đồng thời (Concurrency 409) (Given / When / Then)
**Ánh xạ AC:** liên quan tới AC02 (hiệu lực dữ liệu) và yêu cầu concurrency của Story

1. **Given:** Hai quản trị viên A và B cùng mở form sửa `UAT_VN_HN_BD` (cùng `rowVersion`).
2. **When:** A đổi tên và lưu → thành công (HTTP 200); `rowVersion` của bản ghi **tiến lên**.
3. **When:** B giữ màn hình cũ (rowVersion cũ) và nhấn **Lưu**.
4. **Then:** HTTP 409, `error.code = CONCURRENCY_CONFLICT`, message tiếng Việt "Dữ liệu địa lý đã bị thay đổi bởi người dùng khác…".
5. **Then:** UI mở `GeographyConflictModal` với tiêu đề "Xung đột dữ liệu (409)".
6. **When:** B nhấn **Tải lại dữ liệu** trong modal.
7. **Then:** Form nạp lại tên mới của A và `rowVersion` mới; B sửa tiếp được bình thường.
8. **Kiểm tra bổ sung (quan trọng):** lặp lại kịch bản với trường hợp **chỉ đổi tên** — đây là trường hợp đã từng bị hở (chỉ ghi bảng version, không phát sinh UPDATE trên dòng đơn vị). Kết quả bắt buộc vẫn là **409** khi dùng `rowVersion` cũ.

---

### UAT-09 — Kiểm soát phân quyền (Given / When / Then)
**Ánh xạ AC:** AC05 — "user không có quyền import, When gọi API, Then bị từ chối"

1. **Given:** Đăng nhập bằng tài khoản **không thuộc** nhóm `ADMINISTRATORS` (chỉ có `system.geography.view`, hoặc không có quyền geography nào).
2. **When:** Mở `/admin/geography`.
3. **Then:** Nếu không có `system.geography.view` → bị chuyển tới trang 403 / thông báo không đủ quyền (guard `RequireAuth`).
4. **When:** Với tài khoản chỉ có `system.geography.view`: các nút thêm/sửa/ngừng dùng và tab **Nhập dữ liệu** bị ẩn hoặc vô hiệu hoá (`<Can>`).
5. **When:** Gửi trực tiếp qua Postman/curl:
   - `POST /api/v1/system/geography/imports/preview` (file CSV) → **HTTP 403 Forbidden**.
   - `POST /api/v1/system/geography/units` → **HTTP 403 Forbidden**.
6. **Then:** Body lỗi có `error.code = FORBIDDEN`.
7. **When:** Gửi request **không có** `Authorization` header → **HTTP 401 Unauthorized**.
8. **Then:** Không có payload nghiệp vụ nào được trả về.

> Ghi chú giới hạn của bằng chứng hiện có: E2E với tài khoản non-admin **chưa** được chạy tự động (thiếu credential) — xem `07_OPEN_ISSUES.md` ISSUE-006. Kịch bản UAT-09 ở đây chính là cách PO/QA bù lại bằng chứng này.

---

### UAT-10 — Mã bất biến, ngừng dùng và không xóa (Given / When / Then)
**Ánh xạ AC:** hỗ trợ AC01/AC02 (tính ổn định mã và lịch sử)

1. **Given:** `UAT_VN_HN_BD` tồn tại.
2. **When:** Mở form sửa.
3. **Then:** Ô *Mã (Code)* bị **disable** — không sửa được mã sau khi tạo.
4. **When:** Thử gọi `PUT /api/v1/system/geography/units/{id}` với body có thêm trường `code` → trường đó bị bỏ qua (DTO update không có `code`); `code` không đổi.
5. **When:** Ngừng dùng `UAT_VN_HN_BD` (nút ngừng dùng + xác nhận `ConfirmDialog`).
6. **Then:** HTTP 200; trạng thái chuyển `INACTIVE`; **bản ghi vẫn còn** trong CSDL và lịch sử version vẫn tra được.
7. **Then:** Không có nút xóa cứng (DELETE) trên bất kỳ đối tượng nào.

---

## 4. BẢNG ĐỐI CHIẾU UAT → AC

| Kịch bản | AC01 | AC02 | AC03 | AC04 | AC05 |
|---|:---:|:---:|:---:|:---:|:---:|
| UAT-01 Tạo loại/nguồn | ● | | | | |
| UAT-02 Tạo cây địa lý | ● | | | | |
| UAT-03 Truy vấn con theo version | ● | | | | |
| UAT-04 Đổi tên + lịch sử | | ● | | | |
| UAT-05 Sáp nhập | | ● | | | |
| UAT-06 Import preview/commit | | | | ● | |
| UAT-07 Chống vòng lặp | | | ● | | |
| UAT-08 Concurrency 409 | | ● | | | |
| UAT-09 Phân quyền | | | | | ● |
| UAT-10 Mã bất biến / deactivate | ● | ● | | | |

---

## 5. GHI NHẬN KẾT QUẢ

| Trường | Nội dung |
|---|---|
| Ngày thực hiện | |
| Người thực hiện | |
| Môi trường | |
| Kết quả từng kịch bản (PASS/FAIL/BLOCKED) | |
| Sự cố phát hiện (mô tả + bước tái hiện) | |
| Ảnh chụp màn hình / log | |
| Kết luận | |

> Báo cáo này là **hướng dẫn**, chưa phải biên bản UAT đã thực hiện. UAT với người dùng nghiệp vụ thật **chưa diễn ra** → xem `07_OPEN_ISSUES.md` ISSUE-009.
