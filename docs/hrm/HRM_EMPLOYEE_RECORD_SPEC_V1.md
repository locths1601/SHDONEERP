# SHD ONEERP — PHÂN TÍCH NGHIỆP VỤ QUẢN LÝ HỒ SƠ NHÂN SỰ

**Mã tài liệu:** HRM-EMP-001
**Phiên bản:** 1.1 — 16/11/2026. Viết lại theo góp ý PO:
- cảnh báo trùng đa tiêu chí;
- liên kết dữ liệu hồ sơ;
- thay đổi có hoặc không ràng buộc pháp lý;
- ưu tiên UI/UX cho người dùng ít thành thạo công nghệ.

**Trạng thái:** `PO DECISIONS CONFIRMED (16/11/2026)` — DEC-EMP-01…10 đã chốt (mục 10). Chưa triển khai. Các tham số pháp lý ⚖️ chờ Pháp chế.
**Liên quan:** HRM-ARC-002 (to-be V2), HRM-SETUP-001 (danh mục, DEC-ORG-01…11).

Phạm vi:
- tiếp nhận nhân sự mới;
- chỉnh sửa hồ sơ;
- quá trình công tác;
- hợp đồng / phụ lục và lương, phụ cấp;
- nghỉ việc;
- khen thưởng / kỷ luật.

---

## 0. Ba nguyên tắc quyết định thiết kế

1. **Một việc = một màn hình = một nút Lưu.**
   - Người dùng là HR vận hành, phần lớn ít thành thạo công nghệ.
   - Không có wizard nhiều bước, không bắt người dùng hiểu các khái niệm kỹ thuật ("quan hệ lao động", "phân công", "gói lương"…).
   - Hệ thống tự tạo đủ các bản ghi liên quan phía sau.
2. **Pháp lý theo cấu hình, không theo code.**
   - Mỗi loại thay đổi có cấu hình riêng: có cần hợp đồng / phụ lục không, có cần số quyết định không, có cần duyệt không. Mỗi doanh nghiệp (pháp nhân) vận hành khác nhau.
   - Thay đổi không ràng buộc pháp lý (đổi phòng, đổi cấp bậc) chỉ cần chọn mới, chọn ngày và bấm Lưu.
3. **Không để sinh ra hai hồ sơ cho cùng một người.**
   - Kiểm tra trùng ngay từ ô đầu tiên, theo nhiều thông tin cùng lúc.

---

## 1. Hiện trạng và lỗi cần vá trước

| # | Lỗi (đọc từ code) | Hậu quả |
|---|---|---|
| E1 | Wizard tiếp nhận mặc định trạng thái "Thử việc". Các bước tạo HĐ, lương, phân công lại chỉ nhận quan hệ lao động `Active` | Tiếp nhận người thử việc: **hồ sơ đã tạo, bước HĐ báo lỗi** `NO_ACTIVE_EMPLOYMENT` |
| E2 | Tiếp nhận gồm 5–7 API gọi tuần tự từ trình duyệt, không có transaction chung | Lỗi giữa chừng để lại hồ sơ dở dang; bấm lại thì báo trùng mã |
| E3 | Giao diện tạo HĐ với trạng thái `Active`, domain chỉ cho thêm phụ lục khi HĐ `Signed` / `Effective` | **Không thêm được phụ lục** cho HĐ tạo từ giao diện |
| E4 | Sửa CCCD / email / SĐT là *thêm mới*, giá trị cũ vẫn giữ | Một người có nhiều CCCD |
| E5 | Chỉ tìm người theo mã `EMP-{mã NV}`, không kiểm tra trùng | Tạo trùng người với học viên, phụ huynh, nhân sự cũ |
| E6 | Cho thôi việc chấm dứt *mọi* quan hệ lao động; không đóng HĐ, gói lương | HĐ vẫn "đang hiệu lực" sau khi nghỉ |
| U1 | `PUT /employees/{id}` sửa trực tiếp phòng ban, chức danh, quản lý, trạng thái | Thay đổi tổ chức không có lịch sử |
| U2 | Hồ sơ mở trong drawer 7 tab, form sửa 1 khối lớn | Khó tìm, dễ sửa nhầm |

---

## 2. Liên kết dữ liệu của hồ sơ

### 2.1. Người dùng thấy 4 khối, phía sau là nhiều bảng

```mermaid
graph TD
  HS["HỒ SƠ NHÂN SỰ<br/>(1 người = 1 hồ sơ, 1 mã NV trọn đời)"]
  HS --> LL["① LÝ LỊCH CƠ BẢN<br/>Họ tên, ngày sinh, giới tính, CCCD,<br/>SĐT, email, địa chỉ, liên hệ khẩn cấp,<br/>trình độ, người phụ thuộc, ảnh"]
  HS --> PL["② PHÁP LÝ<br/>Hợp đồng → Phụ lục → Lương & phụ cấp<br/>MST, số sổ BHXH, tài khoản ngân hàng,<br/>giấy tờ đã nộp"]
  HS --> CT["③ QUÁ TRÌNH CÔNG TÁC<br/>Dòng thời gian các lần thay đổi:<br/>đơn vị, vị trí, cấp bậc, quản lý, trạng thái"]
  HS --> KT["④ KHEN THƯỞNG & KỶ LUẬT"]
  CT <-. "thay đổi có ràng buộc pháp lý<br/>sinh ra / trỏ tới" .-> PL
  KT -. "cách chức / sa thải<br/>sinh ra" .-> CT
  LL --- PARTY[(Party360<br/>dùng chung với Học viên,<br/>Phụ huynh, CRM)]
```

| Khối | Nguồn dữ liệu | Liên kết chính |
|---|---|---|
| ① Lý lịch | `Party` / `Person` (dùng chung toàn hệ thống) + bảng lý lịch bổ sung của HRM | Một người là học viên cũ hay phụ huynh vẫn dùng **cùng một Party** |
| ② Pháp lý | `EmploymentContract`, `ContractAmendment`, `CompensationPackage`, giấy tờ | Mỗi gói lương trỏ về HĐ hoặc PL sinh ra nó; mỗi PL trỏ về lần thay đổi công tác sinh ra nó (nếu có) |
| ③ Công tác | Sổ cái biến động + `WorkAssignment` | Mỗi dòng có thể trỏ tới QĐ (số, file) và PL / HĐ đi kèm |
| ④ Khen thưởng / KL | Hồ sơ kỷ luật, khen thưởng | Kỷ luật "Cách chức" / "Sa thải" tự sinh một dòng ③ |

**Trên giao diện, mọi liên kết đều bấm được.** Từ dòng "Thăng chức 01/12" trong Quá trình công tác, bấm sang "PL số 02" và mức lương mới. Ngược lại, từ PL bấm về lần thay đổi đã sinh ra nó.

---

## 3. Cảnh báo trùng hồ sơ

### 3.1. Quy tắc kiểm tra trùng là **danh mục cấu hình**, kể cả chặn hay không chặn

Không có tiêu chí hay mức xử lý nào cố định trong code. Quản trị dữ liệu tự bật/tắt quy tắc, tự chọn tiêu chí và tự chọn **Chặn / Cảnh báo / Tắt** trên màn hình thiết lập.

**Bảng `Party_DuplicateRules`**

| Trường | Ý nghĩa |
|---|---|
| `Code`, `Name`, `SortOrder`, `IsActive` | Tên quy tắc hiển thị cho người dùng, vd. "Trùng CCCD" |
| **`Criteria`** | Tổ hợp trường phải **cùng khớp**, chọn từ danh sách cố định: CCCD/Hộ chiếu, Họ tên, Ngày sinh, Năm sinh, SĐT, Email. Vd. `[Họ tên, Ngày sinh]` nghĩa là phải trùng cả hai |
| **`Action`** | `Block` — Chặn tạo mới / lưu · `Warn` — Cảnh báo, cho đi tiếp · `Off` — Tắt (không kiểm tra) |
| `OverridePermission` | Chỉ áp dụng khi `Block`: quyền được phép "vẫn tạo mới" kèm lý do. Để trống thì không ai vượt được |
| `RequireReasonToIgnore` | Chỉ áp dụng khi `Warn`: bấm "Không phải người này" có bắt buộc nhập lý do không |
| `AppliesTo` | Ngữ cảnh áp dụng, chọn nhiều: Tiếp nhận nhân sự · Sửa hồ sơ nhân sự · Tạo học viên · Tạo phụ huynh · Tạo lead CRM. Mỗi module dùng chung bộ quy tắc, bật cho ngữ cảnh của mình |
| `SearchIn` | Tìm trong nhóm người nào: Nhân sự đang làm · Nhân sự đã nghỉ · Học viên · Phụ huynh · Lead / liên hệ. Vd. tiếp nhận nhân sự có thể bỏ qua lead CRM để giảm báo nhầm |
| `LegalEntityId?` | NULL = áp dụng toàn tập đoàn. Có giá trị = pháp nhân ghi đè **mức xử lý** của quy tắc chung (DEC-EMP-02) |

**Cách chuẩn hóa từng trường** (cố định, vì là kỹ thuật so khớp, không phải chính sách):

| Trường | Chuẩn hóa |
|---|---|
| CCCD / Hộ chiếu | Bỏ khoảng trắng, dấu chấm, chữ hoa |
| Họ tên | Bỏ dấu, chữ thường, gộp khoảng trắng ("Nguyễn  Văn An" = "nguyen van an") |
| SĐT | Đưa về dạng `0xxxxxxxxx` (bỏ +84, dấu chấm, khoảng trắng) |
| Email | Chữ thường, bỏ khoảng trắng |

**Bộ quy tắc mặc định (seed) đề xuất:**

| Quy tắc | Tiêu chí | Mức | Vượt chặn |
|---|---|---|---|
| Trùng CCCD | CCCD | 🔴 Chặn | Quản trị dữ liệu (`party.duplicate.override`) |
| Trùng họ tên + ngày sinh | Họ tên, Ngày sinh | 🟠 Cảnh báo | — |
| Trùng SĐT | SĐT | 🟠 Cảnh báo | — |
| Trùng email | Email | 🟠 Cảnh báo | — |
| Trùng họ tên + năm sinh + SĐT | Họ tên, Năm sinh, SĐT | 🔴 Chặn | HR trưởng pháp nhân |
| Trùng họ tên | Họ tên | ⚪ Tắt | — (bật thì báo nhầm rất nhiều) |

**Khi nhiều quy tắc cùng khớp:**
- mức mạnh nhất thắng (Chặn > Cảnh báo);
- người trùng khớp nhiều quy tắc hơn xếp trên;
- mỗi kết quả ghi rõ khớp quy tắc nào.

**Màn hình thiết lập** "Quy tắc kiểm tra trùng", thuộc Thiết lập hệ thống › Dữ liệu dùng chung, quyền `party.duplicate_rule.manage`:

```
 Quy tắc kiểm tra trùng                                          [ + Thêm quy tắc ]
 ┌───────────────────────────────┬─────────────────────┬──────────────────────┬──────┐
 │ Quy tắc                       │ Tiêu chí            │ Mức xử lý            │ Bật  │
 ├───────────────────────────────┼─────────────────────┼──────────────────────┼──────┤
 │ Trùng CCCD                    │ CCCD                │ (•)Chặn ( )Cảnh báo  │ [✓]  │
 │ Trùng họ tên + ngày sinh      │ Họ tên · Ngày sinh  │ ( )Chặn (•)Cảnh báo  │ [✓]  │
 │ Trùng SĐT                     │ SĐT                 │ ( )Chặn (•)Cảnh báo  │ [✓]  │
 │ Trùng họ tên                  │ Họ tên              │ ( )Chặn (•)Cảnh báo  │ [ ]  │
 └───────────────────────────────┴─────────────────────┴──────────────────────┴──────┘
 Bấm một dòng để chọn: áp dụng ở đâu · tìm trong nhóm nào · ai được vượt chặn
```

- Đổi mức xử lý bằng nút chọn ngay trên dòng, không phải mở form.
- Mọi thay đổi quy tắc được ghi audit log.
- Nút **"Thử quy tắc"**: nhập thử thông tin một người để xem quy tắc nào khớp trước khi bật.

### 3.2. Hiển thị: **kiểm tra ngay khi gõ**, không đợi bấm nút

```
┌─ Tiếp nhận nhân sự mới ───────────────────────────────────────────────────┐
│ Nhập thông tin để kiểm tra người này đã có trong hệ thống chưa            │
│                                                                           │
│  Số CCCD          [ 0792 0300 1234      ]                                 │
│  Họ và tên        [ Nguyễn Văn An       ]   Ngày sinh [ 12/05/1998 ]      │
│  Số điện thoại    [ 0901 234 567        ]                                 │
│  Email            [                     ]                                 │
│                                                                           │
│ ┌─ ⚠ Tìm thấy 1 người có thể trùng ───────────────────────────────────┐   │
│ │ 🟠 NGUYỄN VĂN AN · 12/05/1998 · 090****567                          │   │
│ │    Học viên (khóa Hàn Quốc 2022) · Trùng: SĐT, Họ tên + Ngày sinh   │   │
│ │    [ Dùng thông tin người này ]   [ Không phải người này ]          │   │
│ └─────────────────────────────────────────────────────────────────────┘   │
│                                                                           │
│                                  [ Tiếp tục với người mới ]               │
└───────────────────────────────────────────────────────────────────────────┘
```

- Kiểm tra chạy khi rời mỗi ô (hoặc sau 0,5 giây ngừng gõ). Người dùng **không phải bấm "Kiểm tra"**.
- Nút "Tiếp tục với người mới" hoạt động theo **mức của quy tắc đã khớp**:

| Mức khớp | Nút "Tiếp tục với người mới" | Thông điệp |
|---|---|---|
| Không khớp quy tắc nào | Bấm được | — |
| 🟠 Cảnh báo | Bấm được sau khi bấm "Không phải người này" trên từng kết quả (kèm lý do nếu quy tắc yêu cầu) | "Có thể đã có người này trong hệ thống. Kiểm tra lại trước khi tạo mới." |
| 🔴 Chặn, người dùng **không** có quyền vượt | Mờ | "Không thể tạo mới vì trùng CCCD với Nguyễn Văn An. Hãy dùng hồ sơ có sẵn hoặc liên hệ {người có quyền vượt}." |
| 🔴 Chặn, người dùng **có** quyền vượt | Đổi thành "Vẫn tạo mới…" và hỏi lý do (bắt buộc) | Lý do và người vượt được ghi log |
- Ô nào trùng thì viền cam / đỏ, kèm dòng chữ giải thích bằng lời thường.
- Thông tin người trùng được **che bớt** (SĐT, CCCD) nếu người xem không có quyền `pii.view`. Che vẫn đủ để nhận ra, nhưng không lộ dữ liệu.
- Bấm vào kết quả, hệ thống xử lý theo loại người trùng:

| Người trùng là | Nút chính | Hệ thống làm gì |
|---|---|---|
| Nhân sự **đã nghỉ** | **Tái tuyển dụng** | Giữ mã NV cũ, điền sẵn lý lịch. Nếu người này bị đánh dấu "không tái tuyển" thì hiện cảnh báo đỏ và bắt buộc nhập lý do |
| Nhân sự **đang làm** | **Mở hồ sơ** | Chặn tạo mới. Gợi ý "Kiêm nhiệm" hoặc "Chuyển pháp nhân" nếu đó là ý định |
| Học viên / phụ huynh / liên hệ | **Dùng thông tin người này** | Dùng lại Party, điền sẵn họ tên, ngày sinh, SĐT; thêm vai trò Nhân sự |
| Không phải cùng người | **Không phải người này** | Ghi nhận lựa chọn (ai, lúc nào) để kiểm tra sau; cho tạo mới |

> Riêng trường hợp "Nhân sự **đang làm**" thì việc chặn **không** phụ thuộc quy tắc trùng. Khi người dùng đã xác nhận đúng là người này, hệ thống không cho tạo thêm một quan hệ lao động đang hiệu lực ở cùng pháp nhân. Đây là quy tắc nghiệp vụ của HRM (DEC-HRM-03/21), không phải quy tắc dữ liệu.

> **Ghi chú triển khai E4 (17/11/2026):**
> - **Trang hồ sơ `/hrm/employees/:id`** thay drawer 360° (các màn cũ mở hồ sơ được chuyển thẳng sang trang): đầu trang có tên, mã, vị trí · đơn vị · pháp nhân · nơi làm việc, trạng thái, nhãn nhắc việc **bấm là làm** (HĐ sắp hết hạn → "Ký tiếp HĐ", hết thử việc → "Công nhận hết thử việc", HĐ chưa ký → tab Pháp lý); nút "Ghi nhận thay đổi", "Ký HĐ / phụ lục", menu ⋯ (Ký tiếp, Công nhận hết thử việc, Nghỉ việc). 4 tab: Lý lịch · Pháp lý · Quá trình công tác · Khen thưởng & Kỷ luật (E6). Đường dẫn nhận `?tab=` và `?action=` để màn khác mở thẳng đúng việc.
> - **Tab Lý lịch — sửa từng thẻ** (✏, Lưu / Hủy ngay trên thẻ): Thông tin cá nhân, Liên hệ, Địa chỉ & liên hệ khẩn cấp, Gia đình & người phụ thuộc (giảm trừ gia cảnh ⚖️), Trình độ, Nhận lead & ghi chú. Thông tin công việc chỉ xem, đổi qua "Ghi nhận thay đổi". Mỗi lần lưu ghi **lịch sử từng ô** (`Hrm_EmployeeFieldChanges`: giá trị cũ → mới, ai sửa, lúc nào, lý do); biểu tượng 🕘 chỉ hiện ở ô đã từng sửa. Giá trị nhạy cảm (CCCD, người thân) bị che với người không có quyền `hrm.employee.pii.view`.
> - **Sửa họ tên / ngày sinh / CCCD bắt buộc lý do**: Nhập sai (CCCD sai được sửa đè) · Đổi CCCD mới (CCCD cũ giữ lại ở trạng thái hết hiệu lực, hiện ở mục "CCCD cũ") · Khác (bắt buộc ghi rõ, CCCD cũ cũng được giữ lại). Điền lần đầu (ô đang trống) không bắt lý do. Sửa CCCD cần quyền `hrm.employee.pii.edit`. Sửa CCCD / họ tên / ngày sinh / SĐT / email chạy kiểm tra trùng (mục 3.3) ngay dưới thẻ và kiểm tra lại khi lưu. Hai người sửa cùng hồ sơ: người lưu sau được báo "hồ sơ vừa được người khác cập nhật".
> - **Danh sách nhân sự**: một ô tìm — tên không dấu, mã NV, SĐT, CCCD (dùng cột chuẩn hóa của E1); chip lọc nhanh Tất cả · Đang làm · Thử việc · HĐ sắp hết hạn · Sắp hết thử việc · HĐ chưa ký / chưa có HĐ · Chờ duyệt (cùng logic "Việc cần làm hôm nay"); nhãn nhắc việc trên từng dòng; menu ⋯ trên dòng: Mở hồ sơ · Ghi nhận thay đổi · Ký tiếp HĐ · Công nhận hết thử việc · Nghỉ việc (UX-10); có phân trang. Bỏ form "Chỉnh sửa nhanh" sửa cả hồ sơ một lần (thay bằng sửa từng thẻ).
> - **Tiếp nhận 2 màn** (UX-02): màn 1 lý lịch + kiểm tra trùng; màn 2 gồm Công việc · Hợp đồng · Lương & phụ cấp · Nhận lead & tóm tắt trên một trang cuộn, lỗi ở phần nào thì cuộn tới phần đó. Loại HĐ lấy từ danh mục, đổi loại thì ngày hết hạn tự tính (thử việc theo số ngày tối đa, xác định thời hạn theo số tháng tối thiểu); số HĐ để trống thì tự cấp. Ngày cấp / nơi cấp CCCD (hiện khi đã nhập số CCCD, không điền sẵn nơi cấp) và quốc tịch nay được lưu; giới tính chọn bằng nút. Bỏ chữ kỹ thuật trên màn (Probation, Salesman, Accent-insensitive, "Chuẩn 6 Tầng"); menu "Hồ sơ nhân sự 360°" đổi thành "Danh sách nhân sự".
> - **Bản nháp tiếp nhận** (UX-08): tự lưu 2,5 giây sau khi ngừng gõ (khi đã có tên / SĐT / CCCD), nút "Lưu nháp", đóng nhầm thì tự lưu; mở lại ở nút "Bản nháp (n)" trên danh sách. Lưu ở máy chủ (`Hrm_OnboardingDrafts`), chỉ người tạo thấy, tối đa 20 bản; tiếp nhận xong thì bản nháp bị xóa.
> - **Nhập nhanh toàn module** (UX-06): ô ngày gõ `011226` → 01/12/2026, `150595` → 15/05/1995, `0112` hoặc `1/12` → năm nay; Enter sang ô kế tiếp trong mọi thẻ và trong tiếp nhận (ô nhiều dòng và danh sách xổ xuống đang mở giữ hành vi riêng); nút chọn nhanh `ChoiceButtons` cho ≤ 5 lựa chọn (UX-07). Danh sách xổ xuống đã tìm không dấu từ trước.
> - Lưu ý dữ liệu: đầu hồ sơ hiện **chức vụ** đang giữ (phân công hiện tại), danh sách hiện **chức danh** lưu trên hồ sơ — hai giá trị có thể khác nhau (vd. SHD260002: "Điều phối viên du học" / "Chuyên viên Tư vấn Tuyển sinh"). Cần PO chốt cột "Vị trí" của danh sách hiển thị cái nào.
> - Chưa làm: chip "Sắp nghỉ" (E5) và "Thiếu hồ sơ" (cần bộ hồ sơ bắt buộc — S3); ảnh đại diện; chọn tỉnh / phường theo danh mục địa giới trong thẻ Địa chỉ (đang nhập chữ); đo thời gian thực tế các mục tiêu nghiệm thu của mục 9.4 với người dùng HR.

> **Ghi chú triển khai E3 (16/11/2026):**
> - Danh mục **Khoản lương / phụ cấp** (`Hrm_PayComponentTypes`, quyền `hrm.setup.pay`, tab cuối của "Thiết lập danh mục"): nhóm (lương cơ bản / phụ cấp), cách tính (cố định / % lương cơ bản), số tiền hoặc % gợi ý, tính BHXH ⚖️, chịu thuế + mức miễn thuế ⚖️, tần suất, "áp dụng từ chức vụ". Seed 9 khoản; dữ liệu cũ được gắn khoản theo tên.
> - Mọi nơi nhập lương (tiếp nhận, Ghi nhận thay đổi) dùng chung một ô nhập: chọn khoản từ danh mục, khoản % tự quy đổi ra tiền, ô tiền hiểu `15tr` / `15000k` / `1,5tr`. **Lương đóng BHXH** tự tính từ các khoản hằng tháng có cờ BHXH; HR sửa được nhưng bắt buộc lý do (DEC-EMP-08). Mỗi thành phần chụp lại cách tính / % / cờ BHXH lúc lập gói để lịch sử không đổi khi danh mục đổi.
> - Gói lương có **văn bản nguồn**: tiếp nhận → HĐ ký cùng lúc; Ghi nhận thay đổi → phụ lục / HĐ mới lập cùng quyết định (phụ lục tự lập mang loại phụ lục: Điều chỉnh lương / Thay đổi chức danh / Thay đổi địa điểm). Lập gói lương trực tiếp qua API khi đã có HĐ đã ký bị chặn (`SOURCE_DOCUMENT_REQUIRED`) trừ khi pháp nhân tắt DEC-EMP-04. Gói cũ kết thúc vào **ngày hôm trước** (trước đây kết thúc trùng ngày gói mới).
> - **Tab Pháp lý** thay 2 tab "Hợp đồng & Phụ lục" và "Lương & Thu nhập" của hồ sơ 360°: HĐ đang hiệu lực (còn N ngày, cảnh báo theo loại HĐ), phụ lục ghi rõ sinh ra từ quyết định nào, HĐ kế tiếp (chưa ký / chưa đến ngày), lương & phụ cấp (văn bản nguồn, mức sắp áp dụng), HĐ trước đây (thu gọn), thẻ MST · số sổ BHXH · tài khoản ngân hàng sửa tại chỗ (quyền `hrm.employee.pii.view` / `.edit`). Đầu hồ sơ có nhãn nhắc việc bấm được (HĐ còn N ngày, hết thử việc, HĐ chưa ký, chưa có HĐ).
> - Vòng đời HĐ giản lược (mục 6.4): Chưa ký → Đã ký (tick "Đã ký" hoặc tải file đã ký PDF/ảnh) → Hết hiệu lực. HĐ chưa ký sửa được (trừ ngày hiệu lực của HĐ do quyết định tạo); đã ký thì chỉ thêm phụ lục. Cảnh báo theo loại HĐ (thời hạn tối thiểu / tối đa, số lần ký tiếp, số ngày thử việc) **chỉ cảnh báo**.
> - **Số HĐ tự sinh** theo mẫu đánh số của loại HĐ (`{LE}/{YYYY}/HĐLĐ-{SEQ:0000}`), một dãy cho mỗi pháp nhân + mẫu + năm (`Hrm_DocumentNumberSequences`), bỏ qua số đã nhập tay. "Ký tiếp HĐ" / "Công nhận hết thử việc" điền sẵn: bắt đầu ngay sau HĐ hiện tại, cùng loại (thử việc → HĐLĐ xác định thời hạn), cùng thời hạn (thử việc → 12 tháng) — đạt mục tiêu "2 bước" của mục 9.4.
> - **Thêm phụ lục** trực tiếp chỉ cho loại không kèm thay đổi công tác / lương (vd. thời giờ làm việc, gia hạn, sửa đổi khác); loại "Điều chỉnh lương" / "Thay đổi chức danh" được chuyển sang "Ghi nhận thay đổi" để có quá trình công tác, duyệt, hủy, đính chính.
> - **Trang chủ HRM `/hrm` = "Việc cần làm hôm nay"**: chờ tôi duyệt, HĐ sắp / đã hết hạn chưa có HĐ kế tiếp, sắp / đã hết thử việc, HĐ chưa ký, đang làm việc nhưng chưa có HĐ — mỗi dòng có nút "Ký tiếp", "Công nhận hết thử việc", "Ký HĐ", "Xem & duyệt". Số ngày báo trước cấu hình theo pháp nhân (mặc định 30 / 7) ở màn "Loại quyết định".
> - Chưa làm: "Thiếu giấy tờ" (cần bộ hồ sơ bắt buộc theo chức danh — phần còn lại của S3); "Người sắp nghỉ chưa bàn giao" (E5); ô tiền / ngày gõ tắt `011226` trên toàn module (mới có ô tiền); xuất / in mẫu HĐ, phụ lục.

> **Ghi chú triển khai E2 (16/11/2026):**
> - Mọi thay đổi đi qua quyết định nhân sự `Hrm_HrActions`: lập kế hoạch (kiểm tra hết, chưa ghi) → áp dụng ngay, hoặc gửi duyệt (Workflow Engine `HRM_ACTION_APPROVAL`, quyền `hrm.action.approve`, người lập không tự duyệt). Khi duyệt, kế hoạch được lập lại trên dữ liệu mới nhất và áp dụng **cùng một lần lưu** với bước chuyển quy trình.
> - Hành vi hỗ trợ: đổi đơn vị, thăng chức, giáng chức, bổ nhiệm, miễn nhiệm, đổi cấp bậc, đổi quản lý, đổi nơi làm việc, kiêm nhiệm / thôi kiêm nhiệm, điều chỉnh lương, hết thử việc, ký tiếp HĐ. **Nghỉ việc** mở màn nghỉ việc cũ (E5). **Chuyển pháp nhân** chưa làm.
> - Phân công cũ kết thúc vào ngày trước ngày hiệu lực và **giữ cờ phân công chính** (trước đây bị gỡ cờ, làm lịch sử hiểu nhầm là kiêm nhiệm). Mỗi ngày chỉ một thay đổi phân công; thay đổi mới phải sau thay đổi đã áp dụng gần nhất.
> - Phụ lục tự sinh số `PL01, PL02…` theo hợp đồng; số quyết định tự sinh theo mẫu `{SEQ:3}/{YYYY}/QĐ-{LE}`, một dãy cho mỗi pháp nhân mỗi năm, cấp khi áp dụng (loại cần duyệt: khi duyệt).
> - Hủy: chỉ trong ngày áp dụng và là thay đổi mới nhất; hồ sơ được trả lại như trước, sổ cái giữ nguyên dòng cũ và thêm dòng `ACTION_REVERTED`. Đính chính: quyền `hrm.action.correct`, bắt buộc lý do, chỉ thay đổi mới nhất; chạy trong một transaction (trả lại → áp dụng bản đính chính).
> - Form "Chỉnh sửa nhanh" ở danh sách không còn sửa đơn vị / chức vụ / bậc / chi nhánh / pháp nhân; hướng dẫn dùng "Ghi nhận thay đổi".
> - Chưa làm: job hằng ngày đồng bộ ảnh chụp hồ sơ khi thay đổi tương lai tới ngày hiệu lực (hiện hồ sơ chỉ cập nhật ngay khi ngày hiệu lực ≤ hôm nay; hồ sơ 360° đã hiển thị đúng "hiện tại"); đính kèm file quyết định; ma trận duyệt nhiều cấp (DEC-HRM-16); bộ lọc "Xem tại ngày" trên dòng thời gian.
> - Dữ liệu mẫu cũ: SHD-SALES-001, SHD-PROC-001, SHD-TEACH-001, SHD-EMP-001 thuộc pháp nhân "Tập đoàn SHD" nhưng phòng ban của họ thuộc pháp nhân "SHD Giáo dục" → không chọn được đơn vị khi ghi nhận thay đổi (hệ thống báo lệch pháp nhân). Cần HR xác nhận pháp nhân đúng để sửa dữ liệu.

> **Ghi chú triển khai E1:** hiện phụ huynh / người thân chỉ được tìm khi là Party có quan hệ (`Party_PartyRelationships.ToPartyId`); thông tin gia đình nhập dạng text trong hồ sơ học viên và lead CRM chưa phải Party nên chưa tìm trùng được. Ngữ cảnh đã nối: Tiếp nhận nhân sự (`HRM_ONBOARD`), Sửa hồ sơ nhân sự (`HRM_EDIT`); các module khác dùng chung API `POST /api/v1/party/duplicate-check` khi được nối vào. Mã thay thế `{ET}` (loại hình lao động) để lại đến khi hồ sơ dùng danh mục loại hình (S5).

### 3.3. Áp dụng ở mọi nơi có thể sinh trùng
- Tiếp nhận nhân sự mới (mục 4).
- **Sửa** CCCD, SĐT, email trên hồ sơ đang có: áp dụng các quy tắc bật cho ngữ cảnh "Sửa hồ sơ nhân sự", cùng cách chặn / cảnh báo như trên.
- Báo cáo "Hồ sơ nghi trùng" cho quản trị dữ liệu: quét định kỳ, gộp hồ sơ là quyền riêng, không phải việc của HR.

### 3.4. Kỹ thuật
- Lưu sẵn **giá trị đã chuẩn hóa** (cột tính toán có index): `NormalizedFullName`, `NormalizedPhone`, `NormalizedEmail`, `NormalizedIdNumber`. Nhờ đó tìm trùng nhanh kể cả khi dữ liệu lớn.
- Thêm SP `sp_Party_FindDuplicates(@Context, @LegalEntityId, @IdNumber, @FullName, @DateOfBirth, @Phone, @Email, @ExcludePartyId)`.
  - SP đọc các quy tắc đang bật cho ngữ cảnh và pháp nhân.
  - SP trả về danh sách người trùng, quy tắc đã khớp, mức xử lý cao nhất và vai trò hiện tại của từng người.
- API `POST /api/v1/party/duplicate-check` dùng chung cho HRM, StudentDirectory, CRM.
- **Kiểm tra lại ở backend khi lưu** (không tin kết quả ở trình duyệt).
  - Khớp quy tắc Chặn mà không có quyền vượt + lý do: trả lỗi `DUPLICATE_BLOCKED`.
  - Khớp quy tắc Cảnh báo mà chưa xác nhận: trả lỗi `DUPLICATE_UNCONFIRMED`.
- Bảng `Party_DuplicateDecisions` ghi mọi lần "Không phải người này" / "Vẫn tạo mới": ai, lúc nào, quy tắc nào, hai Party nào, lý do. Báo cáo "Hồ sơ nghi trùng" đọc từ bảng này.
- **Không đặt unique index cứng trên CCCD ở DB.** Unique index cứng sẽ mâu thuẫn với cấu hình "Cảnh báo" hoặc "Vượt chặn". Việc chặn do quy tắc đảm nhận; báo cáo nghi trùng phát hiện các trường hợp đã được vượt.

---

## 4. Tiếp nhận nhân sự mới

### 4.1. Chỉ 2 màn hình

**Màn 1 — Kiểm tra trùng** (mục 3.2): 5 ô.

**Màn 2 — Một trang duy nhất, chia thẻ, cuộn dọc:**

```
┌─ Tiếp nhận: NGUYỄN VĂN AN ─────────────────────────────┬─ Tóm tắt ──────────────┐
│ ① Lý lịch cơ bản                         ✔ đủ         │ Nguyễn Văn An · 28 tuổi│
│   Giới tính · Địa chỉ thường trú · Liên hệ khẩn cấp    │ P. Tuyển sinh          │
│   (đã điền sẵn từ màn 1 và từ hồ sơ cũ nếu có)         │ Chuyên viên tư vấn     │
│                                                        │ Bậc 2                  │
│ ② Công việc                               ✔ đủ         │ Vào làm: 01/12/2026    │
│   Ngày vào làm [01/12/2026]  Pháp nhân [SHD HCM ▾]     │ HĐ thử việc 2 tháng    │
│   Đơn vị [P. Tuyển sinh ▾]  Vị trí [Chuyên viên ▾]     │ Lương 12.000.000       │
│   Chức danh [Tư vấn tuyển sinh ▾]  Cấp bậc [Bậc 2 ▾]   │ + PC ăn trưa 730.000   │
│   Quản lý trực tiếp: Trần Thị B (tự gợi ý — đổi)       │                        │
│   Loại hình [Chính thức ▾]  Nơi làm việc [CN Q.1 ▾]    │ ⚠ Chưa nộp: Bằng cấp,  │
│                                                        │   Giấy khám sức khỏe   │
│ ③ Hợp đồng & lương        [✓] Ký hợp đồng ngay         │                        │
│   Loại HĐ [Thỏa thuận thử việc ▾]  Thời hạn [2 tháng]  │                        │
│   → Từ 01/12/2026 đến 31/01/2027 (tự tính)             │                        │
│   Số HĐ: 0123/2026/TV-SHDHCM (tự sinh)                 │                        │
│   Lương  [ 12.000.000 ]                                │                        │
│   Phụ cấp  + Ăn trưa 730.000   + Thêm phụ cấp          │                        │
│                                                        │                        │
│ ④ Giấy tờ cần nộp (theo chức danh)                     │                        │
│   [✓] CCCD  [✓] Sơ yếu lý lịch  [ ] Bằng cấp  [ ] GKSK │                        │
│                                                        │                        │
│                [ Lưu nháp ]   [ Hoàn tất tiếp nhận ]   │                        │
└────────────────────────────────────────────────────────┴────────────────────────┘
```

**Hoàn tất tiếp nhận** lưu tất cả trong **một transaction** (sửa E1, E2) và tạo:
- hồ sơ;
- quan hệ lao động;
- phân công;
- HĐ;
- gói lương;
- dòng "Tiếp nhận" trong quá trình công tác;
- checklist giấy tờ.

Nếu loại quyết định "Tiếp nhận" được cấu hình **cần duyệt**, nút đổi thành "Gửi duyệt" và dữ liệu chỉ có hiệu lực khi được duyệt.

### 4.2. Hệ thống tự điền để HR gõ ít nhất

| Ô | Tự điền / gợi ý |
|---|---|
| Pháp nhân | Pháp nhân của người đang thao tác (nếu chỉ có 1) |
| Ngày vào làm | Ngày làm việc kế tiếp |
| Vị trí | Chỉ hiện các chức vụ **của đơn vị đã chọn** (danh mục S3) |
| Quản lý trực tiếp | Người đang giữ chức vụ cấp trên của vị trí đã chọn. HR bấm "đổi" nếu khác |
| Cấp bậc | Chỉ hiện các bậc hợp lệ của chức danh và thang bậc của đơn vị |
| Loại HĐ | Lọc theo loại hình lao động. Gợi ý loại HĐ đầu tiên hay dùng nhất |
| Ngày hết hạn HĐ | Tự tính từ thời hạn. Gõ "2" là hiểu 2 tháng |
| Mã nhân viên | Tự sinh theo công thức cấu hình (mục 4.4) |
| Số HĐ | Tự sinh theo mẫu đánh số của loại HĐ |
| Lương, phụ cấp | HR nhập. Phụ cấp chức vụ tự thêm theo vị trí. *Gói lương mẫu theo chức danh + cấp bậc để lại cho giai đoạn "Chế độ lương" (DEC-EMP-07)* |
| Lý lịch | Lấy từ Party nếu là người đã có (học viên cũ, nhân sự cũ) |

### 4.3. Không chặn vì những thứ có thể bổ sung sau
- Thiếu giấy tờ, thiếu địa chỉ, thiếu liên hệ khẩn cấp: **vẫn cho lưu**. Hồ sơ gắn nhãn "Thiếu hồ sơ" và HR nhận việc cần làm.
- Chỉ chặn khi: thiếu họ tên, ngày vào làm, pháp nhân, đơn vị, vị trí; hoặc CCCD trùng chắc chắn.
- Ký HĐ sau cũng được: bỏ tick "Ký hợp đồng ngay". Hồ sơ gắn nhãn "Chưa có HĐ".

### 4.4. Công thức sinh mã nhân viên — cấu hình (DEC-EMP-01)

**Bảng `Hrm_EmployeeCodeRules`**

| Trường | Ý nghĩa |
|---|---|
| `LegalEntityId?` | NULL = công thức chung tập đoàn. Có giá trị = công thức riêng của pháp nhân, được ưu tiên dùng |
| **`Pattern`** | Ghép từ chữ cố định và các **mã thay thế** (bảng dưới), vd. `SHD{YY}{SEQ:4}` → `SHD260123` |
| `SequenceScope` | Dãy số dùng chung hay tách: `Global` (một dãy cho mọi pháp nhân) / `PerRule` (mỗi công thức một dãy) |
| `SequenceReset` | Đặt lại số thứ tự: `Never` / `Yearly` / `Monthly` |
| `SequenceStart` | Số bắt đầu, vd. 1 hoặc 1000 khi chuyển từ hệ thống cũ sang |
| **`AllowEditOnCreate`** | Cho HR sửa mã gợi ý trước khi lưu. Mặc định **không**. Đã lưu thì **không ai sửa được** |
| `IsActive`, `EffectiveFrom` | Đổi công thức chỉ áp dụng cho nhân sự tạo sau ngày hiệu lực, **không đánh lại mã cũ** |

**Mã thay thế được hỗ trợ**

| Mã | Ra giá trị | Ví dụ |
|---|---|---|
| `{LE}` | Mã pháp nhân | `SHDHCM` |
| `{BR}` | Mã chi nhánh nơi làm việc | `Q1` |
| `{ET}` | Mã loại hình lao động — *chưa hỗ trợ, chờ S5* | `CTV` |
| `{YYYY}` / `{YY}` / `{MM}` | Năm / tháng vào làm | `2026` / `26` / `12` |
| `{SEQ:n}` | Số thứ tự, đủ n chữ số | `{SEQ:4}` → `0123` |

Ví dụ: chung tập đoàn `SHD{YY}{SEQ:4}`; pháp nhân Hà Nội riêng `HN{YY}{SEQ:4}`; dãy số `Global` để hai pháp nhân không ra cùng số.

**Quy tắc**
- Mã nhân viên **duy nhất toàn tập đoàn** (DEC-HRM-01), không phụ thuộc công thức. Nếu mã sinh ra đã tồn tại (vd. mã nhập tay từ trước), hệ thống tự lấy số kế tiếp.
- **Tái tuyển giữ mã cũ**, không sinh mã mới.
- Số thứ tự cấp trong transaction có khóa dòng (`Hrm_EmployeeCodeSequences`: công thức, kỳ, số cuối), để hai HR tạo cùng lúc không bị trùng.
- Mã chỉ được cấp khi bấm **Hoàn tất tiếp nhận**. Lưu nháp hoặc hủy không làm mất số. Màn hình chỉ hiển thị "Mã dự kiến".
- Phải có ít nhất `{SEQ}` trong công thức; hệ thống kiểm tra khi lưu cấu hình.

**Màn hình thiết lập** (quyền `hrm.setup_catalog.manage`):
- danh sách công thức (chung + từng pháp nhân);
- ô nhập công thức có nút chèn mã thay thế (không phải nhớ cú pháp);
- **xem trước trực tiếp** 3 mã kế tiếp sẽ được sinh.

Công cụ đánh số này nên dùng chung cho **số HĐ, số phụ lục, số quyết định** (`NumberingPattern` trong danh mục Loại HĐ, Loại quyết định), để chỉ có một cách cấu hình và một màn hình xem trước.

---

## 5. Ghi nhận thay đổi trong quá trình công tác

### 5.1. Thay đổi có hay không ràng buộc pháp lý — **do cấu hình loại thay đổi quyết định**

Bổ sung vào danh mục **Loại quyết định nhân sự** (HRM-SETUP-001 mục 8) ba cấu hình. HR / PO tự chỉnh theo cách vận hành của từng pháp nhân:

| Cấu hình | Giá trị | Ý nghĩa trên màn hình |
|---|---|---|
| **Văn bản pháp lý đi kèm** (`LegalDocumentMode`) | `None` — Không cần | Chỉ nhập thông tin thay đổi |
| | `Optional` — Tùy chọn | Có ô tick "Kèm phụ lục HĐ", mặc định không tick |
| | `Amendment` — Bắt buộc phụ lục | Hiện sẵn phần phụ lục + lương / phụ cấp |
| | `NewContract` — Bắt buộc HĐ mới | Hiện sẵn phần HĐ mới + lương / phụ cấp |
| **Số quyết định** (`DecisionNumberMode`) | `Hidden` / `Optional` / `Required` / `Auto` (tự sinh) | Ô số QĐ ẩn, không bắt buộc, bắt buộc hoặc tự điền |
| **Phê duyệt** (`ApprovalMode`) | `ApplyImmediately` / `RequiresApproval` | Nút "Lưu" hoặc "Gửi duyệt" |

Ngoài ra có một **quy tắc theo nội dung** (DEC-EMP-04): **nếu người dùng thay đổi lương hoặc phụ cấp** trong bất kỳ loại thay đổi nào, hệ thống tự hiện phần phụ lục. Bật/tắt theo pháp nhân.

**Cấu hình mặc định đề xuất cho SHD:**

| Loại thay đổi | Văn bản đi kèm | Số QĐ | Duyệt |
|---|---|---|---|
| Đổi phòng ban / đơn vị (cùng nơi làm việc) | Không cần | Tùy chọn | Áp dụng ngay |
| Đổi cấp bậc (không đổi lương) | Không cần | Tùy chọn | Áp dụng ngay |
| Đổi quản lý trực tiếp | Không cần | Ẩn | Áp dụng ngay |
| Kiêm nhiệm / thôi kiêm nhiệm | Tùy chọn (khi có phụ cấp kiêm nhiệm) | Tùy chọn | Áp dụng ngay |
| Đổi nơi làm việc (chi nhánh) | Không cần (DEC-EMP-05); HR vẫn tự thêm phụ lục "Thay đổi địa điểm" được nếu cần | Tùy chọn | Áp dụng ngay |
| Thăng chức / bổ nhiệm | **Phụ lục** (đổi chức danh + lương) | Tự sinh | Cần duyệt |
| Giáng chức / miễn nhiệm | **Phụ lục** | Tự sinh | Cần duyệt |
| Điều chỉnh lương / phụ cấp | **Phụ lục** (loại "Điều chỉnh lương") | Tự sinh | Cần duyệt |
| Công nhận hết thử việc | **HĐ mới** | Tùy chọn | Áp dụng ngay |
| Ký tiếp HĐ khi hết hạn | **HĐ mới** | Ẩn | Áp dụng ngay |
| Chuyển pháp nhân | **HĐ mới** (ở pháp nhân mới) | Tự sinh | Cần duyệt |
| Nghỉ việc | Không cần (HĐ tự chấm dứt) | Tự sinh | Cần duyệt |

### 5.2. Một màn hình "Ghi nhận thay đổi" cho mọi loại

Mở từ hồ sơ (nút lớn **"Ghi nhận thay đổi"**) hoặc từ menu "⋯" trên dòng danh sách.

**Bước A — Chọn loại thay đổi:** các nút lớn có biểu tượng, loại hay dùng nhất xếp trước. Không dùng dropdown.

```
 Thay đổi gì cho NGUYỄN VĂN AN?
 [🏢 Đổi phòng ban]  [⬆ Thăng chức]  [💰 Điều chỉnh lương]  [👤 Đổi quản lý]
 [➕ Kiêm nhiệm]     [📍 Đổi nơi làm] [✅ Hết thử việc]      [📄 Ký tiếp HĐ]
 [⋯ Loại khác]                                             [🚪 Nghỉ việc]
```

**Bước B — Cùng màn hình, hiện ngay bên dưới:** cột **Hiện tại** (chỉ đọc) và cột **Mới**. Chỉ các ô liên quan loại thay đổi được mở để sửa; ô nào đổi thì tô màu.

```
┌─ ⬆ Thăng chức ─────────────────────────────────────────────────────────────┐
│                     HIỆN TẠI                    MỚI                        │
│ Vị trí              Chuyên viên                 [Trưởng nhóm Hàn Quốc ▾] ● │
│ Cấp bậc             Bậc 2                       [Bậc 4 ▾]                ● │
│ Đơn vị              P. Tuyển sinh               (giữ nguyên)               │
│ Quản lý trực tiếp   Trần Thị B                  Trần Thị B (tự gợi ý)      │
│                                                                            │
│ Ngày hiệu lực  [01/12/2026]     Số quyết định  [ 45/2026/QĐ-SHD ] (tự sinh)│
│ Đính kèm QĐ    [ Chọn file… ] (không bắt buộc)                             │
│ Ghi chú        [                                        ]                  │
│ ── Phụ lục hợp đồng (bắt buộc theo cấu hình) ───────────────────────────── │
│ Thuộc HĐ: 0123/2026/HĐLĐ-SHDHCM (tự chọn HĐ đang hiệu lực)                 │
│ Số PL: PL02 (tự sinh)   Ngày ký [01/12/2026] (= ngày hiệu lực)             │
│                     HIỆN TẠI          MỚI                                  │
│ Lương               12.000.000        [ 15.000.000 ]   +25%                │
│ PC trách nhiệm      —                 [  1.000.000 ]   (tự thêm theo vị trí)│
│ PC ăn trưa          730.000           730.000                              │
│ + Thêm phụ cấp                                                             │
├────────────────────────────────────────────────────────────────────────────┤
│ Từ 01/12/2026, An lên Trưởng nhóm Hàn Quốc, Bậc 4; ký PL02, lương          │
│ 12.000.000 → 15.000.000, thêm PC trách nhiệm 1.000.000.                    │
│                                        [ Hủy ]   [ Gửi duyệt ]             │
└────────────────────────────────────────────────────────────────────────────┘
```

- **Câu tóm tắt bằng lời** ở cuối luôn cập nhật theo dữ liệu đang nhập. Người dùng đọc lại câu này trước khi bấm Lưu thay vì phải soát từng ô.
- Một nút Lưu tạo trong một transaction: dòng quá trình công tác, phân công mới, PL / HĐ, gói lương mới.
- **Loại không ràng buộc pháp lý** (vd. đổi phòng ban) chỉ có: ô đơn vị mới, ngày hiệu lực, số QĐ (không bắt buộc) và nút Lưu. Tổng cộng **3 thao tác**.

### 5.3. Quy tắc giữ dữ liệu đúng (người dùng không cần biết)
- Tại mỗi ngày chỉ có 1 vị trí chính. Hệ thống tự đóng vị trí cũ vào ngày trước ngày hiệu lực.
- Ngày hiệu lực trong quá khứ (hồi tố) được phép trong số ngày cấu hình của loại thay đổi; quá hạn thì cần quyền "Đính chính".
- **Nhập nhầm:**
  - trong ngày và chưa có thay đổi nào sau đó: dòng đó có nút **"Hủy thay đổi này"**, hệ thống trả lại như cũ;
  - sau đó: dùng **"Đính chính"** (quyền riêng, bắt buộc lý do).
- Đổi sang đơn vị có thang bậc khác thì ô cấp bậc **bắt buộc chọn lại** (DEC-ORG-05).
- Vượt định biên, lương ngoài khung bậc: **chỉ cảnh báo** (DEC-ORG-04/06).
- Hai người cùng sửa một hồ sơ: người lưu sau nhận thông báo "Hồ sơ vừa được người khác cập nhật" và màn hình tải lại.

### 5.4. Xem quá trình công tác
Dòng thời gian dọc, mới nhất ở trên:

```
 ● 01/12/2026  ⬆ Thăng chức · QĐ 45/2026      Chờ duyệt
 │   Chuyên viên → Trưởng nhóm Hàn Quốc · Bậc 2 → 4 · 📄 PL02 · 💰 15.000.000
 ● 01/05/2026  ✅ Hết thử việc                Đã áp dụng
 │   📄 HĐLĐ 12 tháng 0123/2026
 ● 01/03/2026  🏢 Tiếp nhận                   Đã áp dụng
     P. Tuyển sinh · Chuyên viên · Bậc 2 · 📄 Thỏa thuận thử việc
```

- Biểu tượng 📄 / 💰 bấm được để mở HĐ, PL, lương. Số tiền chỉ hiện với người có quyền xem lương.
- Bộ lọc nhanh: Tất cả · Vị trí & đơn vị · Lương · Hợp đồng.
- Có ô "Xem tại ngày" để biết ngày bất kỳ người đó ở đâu, ai quản lý.

---

## 6. Hợp đồng, phụ lục, lương và phụ cấp

### 6.1. Ba cách tạo, cùng một dữ liệu
1. Trong lúc **tiếp nhận** (mục 4).
2. Trong lúc **ghi nhận thay đổi** có ràng buộc pháp lý (mục 5).
3. Trực tiếp ở tab Pháp lý: **"Ký HĐ mới"** / **"Thêm phụ lục"**, dùng cho các PL không đi kèm thay đổi công tác, vd. đổi thời giờ làm việc.

Từ cách nào thì PL / HĐ đó cũng nằm trong tab Pháp lý và trỏ về lần thay đổi đã sinh ra nó.

### 6.2. Tab Pháp lý

```
 HỢP ĐỒNG ĐANG HIỆU LỰC
 ┌──────────────────────────────────────────────────────────────────────┐
 │ HĐLĐ 12 tháng · 0123/2026 · 01/05/2026 → 30/04/2027  ⏰ còn 45 ngày  │
 │ Lương hiện tại 15.000.000 · PC 1.730.000/tháng · Đóng BHXH 15.000.000│
 │ [ Ký tiếp HĐ ]  [ Thêm phụ lục ]  [ Xem file đã ký ]                 │
 │   └ PL02 · 01/12/2026 · Điều chỉnh lương (từ Thăng chức)             │
 │   └ PL01 · 01/08/2026 · Đổi nơi làm việc                             │
 └──────────────────────────────────────────────────────────────────────┘
 HỢP ĐỒNG TRƯỚC ĐÂY (thu gọn)
 GIẤY TỜ · MST · BHXH · TÀI KHOẢN NGÂN HÀNG
```

### 6.3. Lương và phụ cấp
- Mới: danh mục **Khoản lương / phụ cấp** (`Hrm_PayComponentTypes`), mỗi khoản có:
  - cách tính: **số tiền cố định** hoặc **% lương cơ bản** (phụ cấp theo lương);
  - có tính BHXH không ⚖️;
  - có chịu thuế không, mức miễn thuế ⚖️;
  - tần suất;
  - gắn với vị trí (vd. PC trách nhiệm chỉ cho Trưởng nhóm trở lên).
- Ô nhập tiền **tự thêm dấu phân cách** khi gõ. Gõ `15tr` hoặc `15000k` đều hiểu là 15.000.000.
- Phụ cấp theo %: nhập %, hệ thống hiện số tiền quy đổi bên cạnh.
- **Lương đóng BHXH** tự tính từ các khoản có tính BHXH. HR được sửa nếu cần, kèm lý do.
- Mỗi gói lương có **văn bản nguồn** (HĐ hoặc PL), trừ khi pháp nhân tắt quy tắc ở mục 5.1. Gói mới có hiệu lực thì gói cũ tự kết thúc vào ngày hôm trước.
- HRM chỉ lưu mức đã thỏa thuận, **không tính lương tháng** (DEC-HRM-08).

### 6.4. Vòng đời HĐ — giản lược cho người dùng
- Người dùng chỉ thấy 3 trạng thái: **Chưa ký** → **Đã ký** (khi tải file đã ký lên hoặc tick "Đã ký") → **Hết hiệu lực**.
- Trạng thái chi tiết (chờ duyệt, thay thế, chấm dứt) do hệ thống tự quản lý. Sửa E3: trạng thái chuẩn là `Signed`, không dùng `Active`.
- HĐ đã ký thì không sửa được; nút "Sửa" đổi thành "Thêm phụ lục".
- Kiểm tra theo loại HĐ (thời hạn tối đa, số lần ký tiếp, số ngày thử việc): **chỉ cảnh báo** cho đến khi Pháp chế xác nhận tham số.

---

## 7. Nghỉ việc

Mở từ nút **"🚪 Nghỉ việc"** trong "Ghi nhận thay đổi". Một màn hình:

```
┌─ 🚪 Nghỉ việc: NGUYỄN VĂN AN ─────────────────────────────────────────────┐
│ Ngày nộp đơn [10/11/2026]   Ngày nghỉ việc [10/12/2026]                   │
│ ✔ Đủ thời hạn báo trước 30 ngày (HĐ 12 tháng)                             │
│ Nhóm lý do  ( ) Tự nguyện  ( ) Hết hạn HĐ  ( ) Không đạt thử việc  (•) Khác│
│ Lý do       [Cơ hội tốt hơn ▾]                                            │
│ Được tái tuyển dụng  [✓] (mặc định theo lý do)                            │
│ Đơn xin nghỉ / QĐ    [ Chọn file… ]   Số QĐ [tự sinh]                     │
│ ── Cần bàn giao trước ngày nghỉ (tự kiểm tra) ─────────────────────────── │
│ ⚠ 23 lead đang chăm sóc        → chuyển cho [Trần Thị B ▾]                │
│ ⚠ 8 học viên đang phụ trách    → chuyển cho [Trần Thị B ▾]                │
│ ⚠ 5 công việc chưa xong        → chuyển cho [Trần Thị B ▾]                │
│ ☐ Thu hồi tài sản (laptop, thẻ) — giao việc cho HCNS                      │
├───────────────────────────────────────────────────────────────────────────┤
│ An nghỉ việc từ 10/12/2026. HĐ 0123/2026 chấm dứt, tài khoản khóa         │
│ cuối ngày 10/12. 36 việc bàn giao cho Trần Thị B.                         │
│                                          [ Hủy ]   [ Gửi duyệt ]          │
└───────────────────────────────────────────────────────────────────────────┘
```

- **Nhóm lý do dùng nút chọn** (ít lựa chọn, thấy hết); lý do chi tiết dùng dropdown lọc theo nhóm.
- Người nhận bàn giao **mặc định là quản lý trực tiếp**, chỉ một lần chọn cho tất cả. Muốn chia nhỏ thì bấm vào từng dòng.
- Trước ngày nghỉ, hồ sơ có nhãn **"Sắp nghỉ 10/12"**. Đến ngày, hệ thống tự:
  - đóng vị trí, kiêm nhiệm;
  - chấm dứt HĐ, kết thúc gói lương;
  - khóa tài khoản;
  - CRM ngừng chia lead.
  (Sửa E6, phát sự kiện cho các module.)
- **Rút đơn trước ngày nghỉ:** dòng "Nghỉ việc" trong quá trình công tác có nút "Hủy nghỉ việc".
- Sa thải chỉ lập được từ hồ sơ kỷ luật (mục 8).
- Thời hạn báo trước: **chỉ cảnh báo** ⚖️ Pháp chế xác nhận số ngày.

---

## 8. Khen thưởng và kỷ luật

Quy trình đầy đủ đã chốt ở HRM-SETUP-001 mục 8.1 (DEC-ORG-09). Phần UX:

- **Khen thưởng:** một form ngắn gồm hình thức, ngày, lý do, số QĐ (tùy chọn), file, số tiền (tùy chọn).
  - Cho phép **chọn nhiều người hoặc cả đơn vị** trong một lần nhập.
  - Mỗi người có một dòng trên hồ sơ của mình.
- **Kỷ luật:** màn hình theo các bước của quy trình. Mỗi bước là một thẻ có nút hành động kế tiếp:
  - "Ghi nhận vi phạm" → "Lên lịch họp" → "Ghi biên bản họp" → "Ra quyết định".
  - Không phải điền hết từ đầu.
  - Hạn thời hiệu hiện đếm ngược trên thẻ.
- Kết luận "Cách chức" / "Sa thải" tự mở sẵn màn "Ghi nhận thay đổi" (miễn nhiệm / nghỉ việc) với dữ liệu điền sẵn.
- Tab Khen thưởng & Kỷ luật trên hồ sơ:
  - quản lý trực tiếp chỉ thấy kỷ luật **đang hiệu lực**;
  - kỷ luật đã xóa chỉ HR có quyền mới xem.

---

## 9. Chỉnh sửa hồ sơ và bố cục trang hồ sơ

### 9.1. Trang hồ sơ `/hrm/employees/:id` (thay drawer 7 tab)

```
┌───────────────────────────────────────────────────────────────────────────┐
│ [ảnh] NGUYỄN VĂN AN · SHD260123                                           │
│       Trưởng nhóm Hàn Quốc · P. Tuyển sinh · SHD HCM · CN Q.1             │
│       🟢 Đang làm việc  ⏰ HĐ còn 45 ngày  ⚠ Thiếu 2 giấy tờ               │
│ [ Ghi nhận thay đổi ]  [ Ký HĐ / phụ lục ]  [ ⋯ ]                         │
├─ Lý lịch ─┬─ Pháp lý ─┬─ Quá trình công tác ─┬─ Khen thưởng & Kỷ luật ────┤
```

- **4 tab** theo đúng 4 khối của mục 2.
- Các nhãn trạng thái (⏰, ⚠) **bấm được** và dẫn thẳng đến việc cần làm, vd. bấm "Thiếu 2 giấy tờ" thì mở phần tải giấy tờ.

### 9.2. Sửa từng thẻ, không sửa cả form
- Tab Lý lịch gồm các thẻ: Thông tin cá nhân, Liên hệ, Địa chỉ, Gia đình & người phụ thuộc, Trình độ. Mỗi thẻ có nút ✏ riêng, sửa ngay tại chỗ, Lưu / Hủy ngay trên thẻ.
- Thông tin công việc (đơn vị, vị trí, cấp bậc, quản lý) **không có nút ✏**. Có nút "Ghi nhận thay đổi" (sửa U1).
- Mỗi ô có biểu tượng 🕘 để xem lịch sử: giá trị cũ, ai sửa, ngày nào.
- Sửa **CCCD, họ tên, ngày sinh** bắt buộc chọn lý do: "Nhập sai" / "Đổi CCCD mới" / "Khác". Trường hợp "Đổi CCCD mới" thì CCCD cũ được giữ lại ở trạng thái hết hiệu lực (sửa E4). Sửa CCCD / SĐT / email đều chạy kiểm tra trùng (mục 3.3).

### 9.3. Danh sách nhân sự và việc cần làm
- Ô tìm kiếm duy nhất: gõ tên (không dấu cũng được), mã NV, SĐT hoặc CCCD.
- Bộ lọc nhanh dạng chip: Đang làm · Thử việc · Sắp nghỉ · HĐ sắp hết hạn · Thiếu hồ sơ · Chờ duyệt.
- Menu "⋯" trên mỗi dòng: Ghi nhận thay đổi · Ký tiếp HĐ · Nghỉ việc. Không cần mở hồ sơ.
- Chọn nhiều dòng để **thay đổi hàng loạt**: đổi phòng, đổi quản lý, điều chỉnh lương. Mỗi người vẫn có dòng riêng trong quá trình công tác.
- Trang chủ HRM có hộp **"Việc cần làm hôm nay"**:
  - HĐ hết hạn trong 30 ngày;
  - thử việc kết thúc trong 7 ngày;
  - thiếu giấy tờ;
  - chờ tôi duyệt;
  - người sắp nghỉ chưa bàn giao xong.
  Mỗi dòng có nút thao tác ngay ("Ký tiếp", "Công nhận hết thử việc").

### 9.4. Chuẩn UX bắt buộc cho toàn module

| # | Chuẩn | Cụ thể |
|---|---|---|
| UX-01 | Ngôn ngữ đời thường | "Vị trí", "Nơi làm việc", "Ngày nghỉ việc"; không hiện "Employment", "Assignment", "Package", mã lỗi kỹ thuật |
| UX-02 | Tối đa 1 màn hình mỗi việc | Ngoại lệ duy nhất: tiếp nhận (2 màn, vì màn 1 là kiểm tra trùng) |
| UX-03 | Điền sẵn trước, hỏi sau | Mọi ô có giá trị suy ra được thì tự điền (mục 4.2) |
| UX-04 | Không chặn vì thứ bổ sung sau được | Thiếu giấy tờ, thiếu địa chỉ → nhãn nhắc việc, không phải lỗi |
| UX-05 | Câu tóm tắt trước khi lưu | Mọi thao tác có hiệu lực pháp lý / tổ chức |
| UX-06 | Nhập nhanh | Gõ ngày `011226` → 01/12/2026; tiền `15tr`; Enter sang ô kế tiếp; dropdown tìm không dấu |
| UX-07 | Nút to, ít lựa chọn thì hiện hết | ≤ 5 lựa chọn dùng nút / radio, không dùng dropdown |
| UX-08 | Có đường lui | "Hủy thay đổi này" trong ngày; "Lưu nháp" ở tiếp nhận; tự lưu nháp khi đóng nhầm |
| UX-09 | Cảnh báo giải thích được | "Chức vụ Trưởng nhóm đã đủ 1/1 người (Trần Văn C). Vẫn lưu?" thay vì "Vượt định biên" |
| UX-10 | Thao tác từ danh sách | Các thao tác thường xuyên không cần mở hồ sơ |

**Mục tiêu đo được** (kiểm chứng khi nghiệm thu):

| Thao tác | Số lần bấm / ô phải nhập tối đa |
|---|---|
| Đổi phòng ban 1 người | 3 bước: chọn loại, chọn đơn vị, Lưu (ngày mặc định) |
| Điều chỉnh lương kèm phụ lục | Chọn loại, nhập lương mới, Lưu (số PL, ngày ký, HĐ gốc tự điền) |
| Ký tiếp HĐ từ "Việc cần làm" | 2 bước: bấm "Ký tiếp", Lưu (thời hạn, lương giữ như cũ) |
| Tiếp nhận nhân sự (có HĐ + lương) | Dưới 3 phút với người đã quen |

---

## 10. Quyết định PO đã chốt (16/11/2026)

| ID | Nội dung | Quyết định | Áp dụng tại |
|---|---|---|---|
| **DEC-EMP-01** | Mã nhân viên | **Cấu hình công thức tự sinh** (khác đề xuất ban đầu): công thức chung tập đoàn + pháp nhân có công thức riêng; mỗi công thức tự quyết có cho HR sửa khi tạo không (mặc định không); đã lưu thì không sửa; tái tuyển giữ mã cũ | Mục 4.4 |
| **DEC-EMP-02** | Quyền sở hữu quy tắc trùng | Tập đoàn sở hữu; pháp nhân **chỉ được siết** (Cảnh báo → Chặn) | Mục 3.1 |
| **DEC-EMP-03** | Bộ quy tắc trùng mặc định | Đồng ý seed: CCCD chặn; họ tên + năm sinh + SĐT chặn; họ tên + ngày sinh, SĐT, email cảnh báo; chỉ họ tên tắt | Mục 3.1 |
| **DEC-EMP-04** | Đổi lương / phụ cấp kèm phụ lục | Bắt buộc mặc định; pháp nhân được tắt | Mục 5.1 |
| **DEC-EMP-05** | Cấu hình mặc định các loại thay đổi | Đồng ý bảng 5.1, **riêng đổi nơi làm việc không cần phụ lục** (khác đề xuất ban đầu) | Mục 5.1 |
| **DEC-EMP-06** | Duyệt tiếp nhận | Áp dụng ngay; pháp nhân bật duyệt được | Mục 4.1 |
| **DEC-EMP-07** | Gói lương mẫu theo chức danh + cấp bậc | **Để sau**, làm cùng giai đoạn "Chế độ lương" (khác đề xuất ban đầu) | Mục 4.2 |
| **DEC-EMP-08** | Lương đóng BHXH | PO không có ý kiến → áp dụng **mặc định**: tự tính từ các khoản có cờ BHXH, HR sửa kèm lý do | Mục 6.3 |
| **DEC-EMP-09** | Chưa bàn giao xong khi đến ngày nghỉ | Vẫn nghỉ đúng ngày; phần còn lại tự chuyển cho quản lý trực tiếp và báo quản lý | Mục 7 |
| **DEC-EMP-10** | Thay đổi hàng loạt | Có, gồm đổi phòng, đổi quản lý, điều chỉnh lương | Mục 9.3 |

Còn treo từ trước:
- DEC-HRM-16: ma trận duyệt, áp dụng cho các loại "Cần duyệt".
- DEC-HRM-17: số ngày được hồi tố.
- DEC-HRM-20: Sales thuộc CRM.
- DEC-HRM-22: tách người lập / người duyệt lương.

⚖️ Cần Pháp chế xác nhận:
- tuổi lao động tối thiểu;
- lương thử việc ≥ 85%;
- thời hạn báo trước theo loại HĐ;
- khoản nào tính BHXH, mức miễn thuế phụ cấp;
- đổi nơi làm việc không kèm phụ lục (DEC-EMP-05) có cần điều kiện gì không, vd. địa điểm làm việc ghi trong HĐ là "các chi nhánh của công ty".

---

## 11. Thứ tự triển khai đề xuất

| Bước | Nội dung | Phụ thuộc |
|---|---|---|
| **E0 — Vá lỗi** ✅ *đã làm 16/11/2026* | E1, E3, E6; tiếp nhận về 1 API có transaction (E2). Phát sinh khi làm: thêm phụ lục luôn lỗi do EF coi phụ lục mới là bản ghi cũ; thiếu khai báo quan hệ Hồ sơ→Party, Sổ cái→Quan hệ lao động khiến lưu gộp sai thứ tự; các SP hồ sơ 360° / tra cứu chỉ lấy `Active` nên ẩn người thử việc (migration 0045) | Không |
| **E1 — Kiểm tra trùng & mã NV** ✅ *đã làm 16/11/2026* | Công thức sinh mã NV + màn thiết lập có xem trước (mục 4.4); danh mục `Party_DuplicateRules` + màn thiết lập + "Thử quy tắc"; cột chuẩn hóa; SP + API dùng chung; kiểm tra lại khi lưu; log `Party_DuplicateDecisions`; màn 1 của tiếp nhận; kiểm tra khi sửa CCCD / SĐT / email (E4, E5) | DEC-EMP-02/03 |
| **E2 — Ghi nhận thay đổi** ✅ *đã làm 16/11/2026* | Loại quyết định có 3 cấu hình (mục 5.1); màn "Ghi nhận thay đổi"; dòng thời gian quá trình công tác; hủy / đính chính. Làm S3 trước (theo PO). Duyệt qua Workflow Engine `HRM_ACTION_APPROVAL` (1 cấp). Phát sinh khi làm: Workflow Engine chưa khai báo `RowVersion` cho `Wf_Instances` / `Wf_Definitions` nên mọi lần tạo quy trình trên DB thật đều lỗi 500 (đã sửa + test chống lệch); hồ sơ 360° hiện thay đổi tương lai như hiện tại (migration 0049) | S3 (chức danh, vị trí, cấp bậc), S4, DEC-EMP-04/05 |
| **E3 — Pháp lý** ✅ *đã làm 16/11/2026* | Khoản lương / phụ cấp (cố định, %); gói lương gắn HĐ / PL; tab Pháp lý; cảnh báo hết hạn; "Việc cần làm". Migration 0050. Phát sinh khi làm: thay đổi lương có ngày hiệu lực tương lai làm mất "lương hiện tại" (gói cũ bị đánh dấu Inactive ngay) — sửa: gói hiện tại xác định theo ngày (Approved hoặc Inactive còn trong khoảng hiệu lực) | E2, DEC-EMP-08 |
| **E4 — Trang hồ sơ & tiếp nhận mới** ✅ *đã làm 17/11/2026* | Trang 4 tab, sửa từng thẻ, lịch sử từng ô; tiếp nhận 2 màn; danh sách có chip lọc và thao tác trên dòng. Migration 0051. Phát sinh khi làm: ngày cấp / nơi cấp CCCD nhập ở tiếp nhận nhưng chưa từng được lưu; số HĐ lúc tiếp nhận là số ngẫu nhiên — nay để trống thì tự cấp theo mẫu của loại HĐ; danh sách cũ không có phân trang và số liệu thẻ thống kê chỉ đếm trang đang xem | E1–E3 |
| **E5 — Nghỉ việc** | Màn nghỉ việc với bàn giao; job ngày nghỉ; sự kiện sang Identity / CRM / WorkTasks | E2, DEC-EMP-09 |
| **E6 — Khen thưởng / kỷ luật** | Theo HRM-SETUP-001 mục 8.1 + mục 8 | E2, S4b |
| **E7 — Hàng loạt** | Thay đổi hàng loạt | E2, DEC-EMP-10 |
| Sau — Chế độ lương | Gói lương mẫu theo chức danh + cấp bậc (DEC-EMP-07), khung lương | E3 |

E0 và E1 không phụ thuộc danh mục S3, làm được ngay.
