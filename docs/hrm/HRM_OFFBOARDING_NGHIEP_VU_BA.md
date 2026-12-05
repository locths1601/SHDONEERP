# Nghiệp vụ NGHỈ VIỆC & PHỎNG VẤN NGHỈ VIỆC — tài liệu bàn giao BA

> **Phiên bản:** 27/11/2026 · **Phân hệ:** HRM (đợt E5.1 → E5.3 + hoàn thiện)
> **Dành cho:** BA, tester, người hướng dẫn sử dụng. Không cần biết code.
> **Tài liệu kỹ thuật chi tiết:** [HRM_OFFBOARDING_E5_DESIGN.md](HRM_OFFBOARDING_E5_DESIGN.md)
> **Phỏng vấn nghỉ việc (chi tiết, đọc trước nếu chỉ làm phần này):** [HRM_EXIT_INTERVIEW_NGHIEP_VU_BA.md](HRM_EXIT_INTERVIEW_NGHIEP_VU_BA.md)

---

## 0. Đọc trong 1 phút

Một người nghỉ việc = **một "hồ sơ nghỉ việc"**. Hồ sơ này đi qua 4 chặng:

```mermaid
flowchart LR
    A["① TẠO ĐƠN<br/>nhân viên tự tạo<br/>hoặc HR tạo"] --> B["② DUYỆT<br/>theo chuỗi duyệt<br/>đã cấu hình"]
    B --> C["③ GHI NHẬN VỀ HR<br/>hồ sơ nhân sự ghi nghỉ việc,<br/>chờ tới ngày làm việc cuối"]
    C --> D["④ PHỎNG VẤN NGHỈ VIỆC<br/>nhân viên tự điền phiếu,<br/>HR xem & hoàn tất"]
    D --> E(["ĐÓNG HỒ SƠ"])
```

Ghi nhớ 5 điều:

1. **HR tạo thì không cần duyệt** — ghi nhận luôn. Chỉ đơn **nhân viên tự tạo** mới đi qua chuỗi duyệt.
2. **Ai duyệt** do màn "Quy trình duyệt nghỉ việc" quyết định (VD: Quản lý trực tiếp → HR). Không sửa code.
3. **Trước ngày làm việc cuối**, HR vẫn **hủy nghỉ việc** được — hệ thống trả hồ sơ nhân sự về như cũ.
4. **Phiếu phỏng vấn chỉ nhân viên tự điền.** HR không điền thay. **Quản lý trực tiếp không xem được** câu trả lời.
5. Hồ sơ **tự đóng** khi đã qua ngày làm việc cuối **và** phiếu phỏng vấn đã kết thúc (hoặc không cần phỏng vấn).

---

## 1. Từ điển nhanh

| Thuật ngữ | Nghĩa là | Ví dụ |
|---|---|---|
| **Hồ sơ nghỉ việc** | Bản ghi theo dõi một lần nghỉ việc từ đơn tới khi đóng | `SHD_EDU/2026/NV-0001` |
| **Ngày làm việc cuối** | Ngày cuối cùng nhân viên còn đi làm. Hết ngày này mới tính là "đã nghỉ" | 30/11/2026 |
| **Ghi nhận nghỉ việc** | Hệ thống ghi chuyện nghỉ việc vào hồ sơ nhân sự (lý do, tái tuyển, ngày nghỉ) | — |
| **Chuỗi duyệt** | Danh sách các bước duyệt theo thứ tự | Quản lý trực tiếp → Phòng Nhân sự |
| **Lý do nghỉ việc** | Chọn từ danh mục (không gõ tự do). Mỗi lý do thuộc 1 nhóm | "Cơ hội tốt hơn" thuộc nhóm "Tự nguyện" |
| **Được tái tuyển** | Công ty có nhận lại người này sau này không | Có / Không |
| **Nghỉ đáng tiếc** | Cờ trên lý do — người giỏi mà mất (dùng cho báo cáo) | — |
| **Phiếu phỏng vấn nghỉ việc** (exit interview) | Bảng câu hỏi gửi người nghỉ để biết vì sao nghỉ | "Bạn hài lòng với quản lý trực tiếp mức nào (1–5)?" |
| **Mẫu phỏng vấn** | Bộ câu hỏi dùng để phát phiếu. Có nhiều mẫu cho nhiều đối tượng | Mẫu chuẩn `STD` (10 câu) |
| **Chỉ tiêu** | "Mã chuẩn" gắn với câu hỏi để báo cáo gộp được nhiều mẫu | `SAT_MANAGER` = hài lòng với quản lý |
| **Ảnh chụp câu hỏi** | Phiếu lưu lại nguyên bộ câu hỏi lúc phát → sửa mẫu sau này **không** làm phiếu cũ đổi | — |
| **Pháp nhân** | Công ty con. Quyền HR thường giới hạn theo pháp nhân | SHD EDU, SHD HCM |

---

## 2. Ai làm gì?

| Vai trò | Làm được gì | Quyền cần có |
|---|---|---|
| 👤 **Nhân viên** | Tạo / rút đơn nghỉ việc của mình; điền hoặc từ chối phiếu phỏng vấn của mình | Tự có (nhóm **Toàn bộ nhân viên** `ALL_STAFF`) — **với điều kiện tài khoản đã gắn với hồ sơ nhân sự** |
| 👔 **Quản lý trực tiếp / Trưởng đơn vị / người giữ chức vụ** | Duyệt hoặc từ chối đơn khi tới bước của mình | **Không cần quyền riêng** — được giao đích danh trên đơn |
| 🧑‍💼 **HR — người duyệt** | Duyệt bước "theo quyền"; nhận đơn bị chuyển lên khi không tìm được người duyệt | `hrm.offboarding.approve` |
| 🧑‍💼 **HR — xem** | Xem danh sách / chi tiết hồ sơ nghỉ việc | `hrm.offboarding.view` |
| 🧑‍💼 **HR — xử lý** | Tạo trực tiếp, tạo nhanh, hủy nghỉ việc, đổi người duyệt | `hrm.offboarding.manage` |
| 🧑‍💼 **HR — nhập file** | Nhập hồ sơ nghỉ việc từ Excel | `hrm.offboarding.import` *(độc lập, không đi kèm `.manage`)* |
| 🧑‍💼 **HR — xem phỏng vấn** | Xem phiếu, câu trả lời, nhận xét nội bộ, báo cáo phân tích | `hrm.exit_interview.view` |
| 🧑‍💼 **HR — xử lý phỏng vấn** | Nhắc, gia hạn, miễn, ghi nhận xét, hoàn tất phiếu | `hrm.exit_interview.conduct` |
| ⚙️ **Người cấu hình** | Thiết lập chuỗi duyệt, mẫu phỏng vấn, chỉ tiêu | `hrm.offboarding.config` |
| 🛡️ **Quản trị hệ thống** | Xem hàng đợi email, gửi lại / hủy mail | `system.email.view` / `system.email.manage` *(phải cấp phạm vi **toàn hệ thống**)* |

> 💡 Quyền HR cấp **theo pháp nhân**: HR của SHD EDU chỉ thấy / xử lý hồ sơ của SHD EDU.

---

## 3. Bức tranh toàn cảnh

```mermaid
flowchart TD
    subgraph TAO["① TẠO"]
        NV["👤 Nhân viên tự tạo đơn"]
        HR1["🧑‍💼 HR tạo trực tiếp<br/>(từ hồ sơ nhân sự)"]
        HR2["🧑‍💼 HR tạo nhanh trên lưới"]
        HR3["🧑‍💼 HR nhập Excel"]
    end

    NV -->|Gửi đơn| DUYET{"② Chuỗi duyệt<br/>bước 1 → bước n"}
    NV -.->|Rút đơn khi chưa duyệt xong| RUT(["Đã rút đơn"])
    DUYET -->|Một bước từ chối| TC(["Không được duyệt"])
    DUYET -->|Bước cuối duyệt| GN

    HR1 --> GN
    HR2 --> GN
    HR3 --> GN

    GN["③ Ghi nhận nghỉ việc<br/>trạng thái: Đã duyệt · chờ ngày nghỉ<br/>• phát phiếu phỏng vấn (nếu cần)<br/>• nhãn 'Sắp nghỉ' trên hồ sơ"]
    GN -.->|HR hủy, trước ngày làm việc cuối| HUY(["Đã hủy nghỉ việc<br/>hồ sơ nhân sự trả lại như cũ"])
    GN -->|Qua ngày làm việc cuối<br/>job chạy tự động| LEFT["Đã nghỉ<br/>(khóa tài khoản nếu chọn 'cuối ngày')"]

    LEFT --> PV{"④ Phiếu phỏng vấn<br/>đã kết thúc?"}
    PV -->|Có / không cần phỏng vấn| CLOSE(["✅ Đã đóng hồ sơ"])
    PV -->|Chưa| CHO["Chờ nhân viên điền / HR hoàn tất"]
    CHO --> PV
```

---

## 4. Vòng đời hồ sơ nghỉ việc (trạng thái)

```mermaid
stateDiagram-v2
    [*] --> Nhap: Nhân viên lưu nháp
    [*] --> DangDuyet: Nhân viên gửi đơn
    [*] --> ChoNgayNghi: HR tạo (trực tiếp / lưới / Excel)
    Nhap --> DangDuyet: Gửi
    Nhap --> DaRut: Rút
    DangDuyet --> DaRut: Nhân viên rút
    DangDuyet --> KhongDuyet: Một bước từ chối
    DangDuyet --> ChoNgayNghi: Bước cuối duyệt
    ChoNgayNghi --> DaHuy: HR hủy nghỉ việc
    ChoNgayNghi --> DaNghi: Qua ngày làm việc cuối
    DaNghi --> DaDong: Phiếu phỏng vấn kết thúc
    ChoNgayNghi --> DaDong: Qua ngày cuối + phiếu đã xong / không cần

    Nhap: Nháp
    DangDuyet: Đang duyệt
    ChoNgayNghi: Đã duyệt · chờ ngày nghỉ
    DaNghi: Đã nghỉ
    DaDong: Đã đóng hồ sơ
    KhongDuyet: Không được duyệt
    DaRut: Đã rút đơn
    DaHuy: Đã hủy nghỉ việc
```

| Trạng thái (hiển thị) | Nghĩa là | Việc tiếp theo | Ai |
|---|---|---|---|
| **Nháp** | Nhân viên đang soạn, chưa gửi | Gửi hoặc rút | Nhân viên |
| **Đang duyệt** | Đang chờ một bước duyệt | Duyệt / từ chối; nhân viên vẫn rút được | Người duyệt bước hiện tại |
| **Đã duyệt · chờ ngày nghỉ** | Đã ghi vào hồ sơ nhân sự, chưa tới ngày nghỉ | Chờ; HR có thể hủy nghỉ việc | HR |
| **Đã nghỉ** | Đã qua ngày làm việc cuối | Chờ phiếu phỏng vấn kết thúc | Nhân viên / HR |
| **Đã đóng hồ sơ** | Xong hết | — | — |
| **Không được duyệt** | Một bước đã từ chối (có lý do) | Kết thúc. Muốn nghỉ thì tạo đơn mới | — |
| **Đã rút đơn** | Nhân viên rút trước khi duyệt xong | Kết thúc | — |
| **Đã hủy nghỉ việc** | HR hủy trước ngày nghỉ, hồ sơ nhân sự đã được trả lại | Kết thúc | — |

> ⚠️ **Mỗi quan hệ lao động chỉ có 1 hồ sơ đang mở** (Nháp / Đang duyệt / Chờ ngày nghỉ). Muốn tạo hồ sơ mới phải kết thúc hồ sơ cũ.

---

## 5. Chặng ① — Tạo hồ sơ: 4 cách

| | 👤 Nhân viên tự tạo | 🧑‍💼 HR tạo trực tiếp | 🧑‍💼 Tạo nhanh trên lưới | 🧑‍💼 Nhập Excel |
|---|---|---|---|---|
| **Ở đâu** | Của tôi → **Đơn nghỉ việc của tôi** | Hồ sơ nhân sự → nút **Nghỉ việc** | Nhân sự → **Hồ sơ nghỉ việc** → nút **Tạo nhanh** | Nhân sự → **Hồ sơ nghỉ việc** → **Nhập Excel** |
| **Qua duyệt?** | ✅ Có | ❌ Không — ghi nhận luôn | ❌ Không | ❌ Không |
| **Chọn lý do** | Chỉ nhóm **Tự nguyện** | Mọi nhóm | Mọi nhóm | Mọi nhóm (theo mã) |
| **Chọn khóa tài khoản** | Bước duyệt HR chọn | HR chọn | HR chọn | Cột trong file |
| **Kênh tạo (hiển thị)** | Nhân viên tự tạo | HR tạo trực tiếp | Tạo nhanh trên lưới | Nhập từ file |
| **Quyền** | (tự có) | `.manage` | `.manage` | `.import` |

> 💡 Cả 4 cách dùng **chung một bộ kiểm tra** → cùng dữ liệu thì cùng kết quả, dù tạo bằng cách nào.

### 5.1 Nhân viên tự tạo — từng bước

1. Vào **Của tôi → Đơn nghỉ việc của tôi**. Màn hiện sẵn thông tin của tôi (đơn vị, chức vụ, hợp đồng đang hiệu lực) — chỉ đọc.
2. Chọn **ngày làm việc cuối mong muốn**. Hệ thống hiện **"Báo trước N ngày"** để nhân viên tự đối chiếu.
3. Chọn **lý do** (chỉ lý do tự nguyện), ghi chú (không bắt buộc).
4. Xem trước **ai sẽ duyệt** (tên từng bước) — trước khi gửi.
5. Bấm **Gửi** (hoặc **Lưu nháp**).
6. Theo dõi từng bước: ai đã duyệt, đang chờ ai, hạn xử lý.
7. **Rút đơn** được khi chưa duyệt xong. Đã duyệt mà muốn ở lại → liên hệ HR để **Hủy nghỉ việc**.

> ❗ Nhân viên **không có tài khoản đăng nhập**, hoặc tài khoản **chưa gắn hồ sơ nhân sự** → không tự tạo đơn được, cũng không tự điền phiếu phỏng vấn được. Khi đó HR tạo trực tiếp.

### 5.2 HR tạo trực tiếp

Từ hồ sơ nhân sự bấm **Nghỉ việc**, điền: ngày nộp đơn, ngày làm việc cuối, lý do, được tái tuyển, cần phỏng vấn hay không (tắt thì phải ghi lý do), **khóa tài khoản** (bắt buộc chọn). Lưu → hồ sơ ở trạng thái **Đã duyệt · chờ ngày nghỉ** ngay.

### 5.3 Tạo nhanh trên lưới

Bấm **Tạo nhanh** để hiện dòng nhập ở đầu lưới (hệ thống nhớ bật/tắt cho lần sau). Gõ: **Mã NV · Ngày nộp · Ngày làm việc cuối · Lý do · Tái tuyển · Khóa tài khoản · Ghi chú** → **Enter** để lưu từng dòng. Dòng lỗi hiện đỏ, **không mất** dữ liệu đã gõ.

### 5.4 Nhập Excel

```mermaid
flowchart LR
    A["Tải file mẫu<br/>(có sheet danh mục lý do)"] --> B["Điền & tải lên"] --> C["XEM TRƯỚC<br/>từng dòng: Hợp lệ / Lỗi + lý do"] --> D["Xác nhận lưu<br/>chỉ các dòng hợp lệ"]
```

| Cột trong file | Bắt buộc | Ghi chú |
|---|---|---|
| Mã NV | ✅ | Mã nhân sự |
| Ngày nộp đơn | | Bỏ trống = hôm nay |
| Ngày làm việc cuối | ✅ | Không trước ngày nộp đơn |
| Mã lý do | ✅ | Lấy ở sheet danh mục |
| Ghi chú | | |
| Được tái tuyển (Có/Không) | | Bỏ trống = theo lý do |
| Phỏng vấn nghỉ việc (Cần/Không) | | Bỏ trống = theo lý do |
| Lý do miễn phỏng vấn | Khi chọn "Không" | |
| Khóa tài khoản (Ngay/Cuối ngày) | | |

Lỗi hay gặp khi xem trước: không tìm thấy mã NV · nhân viên đã có hồ sơ đang mở · ngày làm việc cuối trước ngày nộp · mã lý do không tồn tại · không có quyền ở pháp nhân của nhân viên đó.

---

## 6. Chặng ② — Duyệt

### 6.1 Chuỗi duyệt được cấu hình thế nào?

Màn **Thiết lập → Quy trình duyệt nghỉ việc**. Có thể có **chuỗi chung tập đoàn** và **chuỗi riêng từng pháp nhân** (pháp nhân có chuỗi riêng thì dùng chuỗi riêng).

Mỗi bước gồm:

| Thiết lập | Lựa chọn | Giải thích dễ hiểu |
|---|---|---|
| **Loại người duyệt** | Quản lý trực tiếp | Người quản lý trực tiếp ghi trên hồ sơ của người nghỉ |
| | Trưởng đơn vị | Trưởng phòng/ban của người nghỉ (không có thì lên đơn vị cha gần nhất có trưởng) |
| | Người giữ chức vụ | Người giữ chức vụ X trong đơn vị (hoặc đơn vị cha) |
| | Người cụ thể | Chọn đích danh 1 tài khoản |
| | Người có quyền duyệt (HR) | **Bất kỳ ai** có quyền `hrm.offboarding.approve` tại pháp nhân — ai duyệt trước cũng được |
| **Khi không tìm được người duyệt** | Bỏ qua bước | VD: nhân viên không có quản lý → bỏ qua bước quản lý |
| | Chuyển lên HR | Giao cho nhóm có quyền duyệt (HR) |
| **Được sửa ngày nghỉ & chọn khóa tài khoản** | Bật / tắt | Thường chỉ bật ở bước HR |
| **Hạn xử lý** | Số ngày | Quá hạn sẽ hiện đỏ trong hộp "Chờ tôi duyệt" |

**Tự bỏ qua bước** khi người duyệt **chính là người nộp đơn**, hoặc **đã duyệt ở bước trước** (không bắt duyệt 2 lần).

### 6.2 Ví dụ chuỗi mặc định

```mermaid
sequenceDiagram
    actor NV as 👤 Nhân viên An
    participant HT as Hệ thống
    actor QL as 👔 Quản lý Bình
    actor HR as 🧑‍💼 HR

    NV->>HT: Gửi đơn (ngày cuối 30/12, lý do "Cơ hội tốt hơn")
    HT->>HT: Xác định người duyệt từng bước NGAY LÚC GỬI
    HT-->>QL: 📧 "Có đơn chờ bạn duyệt"
    QL->>HT: Duyệt (bước 1)
    HT-->>HR: 📧 "Có đơn chờ bạn duyệt"
    HR->>HT: Duyệt (bước 2) — có thể sửa ngày cuối, chọn khóa tài khoản
    HT->>HT: Ghi nhận nghỉ việc vào hồ sơ nhân sự
    HT-->>NV: 📧 "Đơn đã được duyệt" + 📧 mời điền phiếu phỏng vấn
    HT-->>QL: 📧 "Nhân viên của bạn đã được ghi nhận nghỉ việc"
```

Điều cần nhớ:
- Người duyệt được **chốt lúc gửi đơn**. Sau đó đổi quản lý trên hồ sơ **không** làm đơn "lạc". Nếu cần, HR bấm **Đổi người duyệt** cho bước đang chờ hoặc chưa tới (người mới nhận email).
- **Từ chối ở bất kỳ bước nào** → đơn kết thúc, **bắt buộc ghi lý do**, nhân viên thấy lý do.
- Nhân viên **không tự duyệt** đơn của mình, kể cả khi có quyền HR.

### 6.3 Hộp "Chờ tôi duyệt"

**Của tôi → Chờ tôi duyệt** — một chỗ cho mọi việc cần duyệt, 2 tab:

| Tab | Có gì |
|---|---|
| **Đơn nghỉ việc** | Đơn đang chờ chính tôi (đích danh, hoặc "theo quyền" tại pháp nhân tôi có quyền). Có cột hạn xử lý, quá hạn hiện đỏ |
| **Quyết định nhân sự** | Quyết định (thăng chức, điều chỉnh lương…) tôi duyệt được hoặc do tôi lập |

> Màn "Quyết định chờ duyệt" cũ **đã gộp vào đây**. Link cũ tự chuyển sang tab "Quyết định nhân sự".

---

## 7. Chặng ③ — Ghi nhận về HR

Khi đơn được duyệt xong (hoặc HR tạo), hệ thống **tự động**:

| # | Việc hệ thống làm | Người dùng thấy ở đâu |
|---|---|---|
| 1 | Ghi nghỉ việc vào hồ sơ nhân sự: lý do (theo danh mục), được tái tuyển, ngày nghỉ, liên kết số hồ sơ | Hồ sơ nhân sự, dòng thời gian |
| 2 | Gắn nhãn **"Sắp nghỉ dd/MM"** | Danh sách nhân sự, hồ sơ nhân sự |
| 3 | Phát **phiếu phỏng vấn** (nếu lý do/HR yêu cầu) + email mời điền | Mục 8 |
| 4 | Lưu "ảnh chụp" những gì đã đóng (phân công, hợp đồng, gói lương) | Dùng khi **Hủy nghỉ việc** |
| 5 | Email cho nhân viên và quản lý trực tiếp | Hàng đợi email |

**Khi qua ngày làm việc cuối** (job chạy tự động hằng giờ): hồ sơ chuyển **Đã nghỉ**; khóa tài khoản nếu đã chọn "Khóa cuối ngày làm việc cuối"; ngừng nhận lead.

### 7.1 Khóa tài khoản — HR chọn mỗi lần (không có mặc định)

| Lựa chọn | Khi nào khóa | Lưu ý |
|---|---|---|
| **Khóa ngay** | Ngay khi ghi nhận | ⚠️ Nếu cần phỏng vấn → hệ thống cảnh báo: nhân viên **sẽ không tự điền phiếu được** |
| **Khóa cuối ngày làm việc cuối** | Hết ngày làm việc cuối | Nên chọn khi cần phỏng vấn |
| **Không có tài khoản** | — | Nhân viên chưa có tài khoản đăng nhập |

### 7.2 Hủy nghỉ việc

Dùng khi nhân viên **đổi ý ở lại** sau khi đơn đã duyệt.

| Điều kiện | |
|---|---|
| Trạng thái | Chỉ **Đã duyệt · chờ ngày nghỉ** |
| Thời điểm | **Chưa qua** ngày làm việc cuối |
| Lý do | **Bắt buộc** |
| Chặn khi | Quan hệ lao động đã bị thay đổi sau lúc ghi nhận (hệ thống không hoàn tác tự động được) |

Kết quả: trả lại phân công, hợp đồng, gói lương như trước; mở lại tài khoản nếu đã "khóa ngay"; phiếu phỏng vấn chuyển **Đã hủy**; email cho nhân viên và quản lý. Quyết định nhân sự đã tự hủy lúc ghi nhận **không** được khôi phục (hộp xác nhận báo số lượng).

### 7.3 Màn "Hồ sơ nghỉ việc" (HR)

Nhân sự → **Hồ sơ nghỉ việc**: mọi hồ sơ thuộc pháp nhân HR được xem. Lọc theo pháp nhân, trạng thái, kênh tạo, khoảng ngày làm việc cuối, tìm theo tên / mã NV / số hồ sơ. Chọn cột hiển thị. Bấm một dòng để mở chi tiết (các bước duyệt, phiếu phỏng vấn, nút Hủy nghỉ việc / Đổi người duyệt).

---

## 8. Chặng ④ — Phỏng vấn nghỉ việc

### 8.1 Phiếu được phát khi nào? Dùng mẫu nào?

Phiếu phát **tự động** lúc ghi nhận nghỉ việc, nếu lý do có cờ "Bắt buộc phỏng vấn" (HR bật/tắt được, tắt phải ghi lý do).

```mermaid
flowchart TD
    S["Ghi nhận nghỉ việc,<br/>cần phỏng vấn"] --> Q1{"Có mẫu đang dùng<br/>phù hợp?"}
    Q1 -->|Có| P["Chọn mẫu theo thứ tự:<br/>1. mẫu riêng pháp nhân / nhóm lý do trước<br/>2. rồi số ưu tiên nhỏ hơn"]
    P --> SNAP["Chụp lại bộ câu hỏi + số phiên bản<br/>→ phiếu không đổi dù mẫu sửa sau"]
    SNAP --> MAIL["📧 Mời nhân viên điền<br/>Hạn điền = ngày làm việc cuối"]
    Q1 -->|Không| EMPTY["Phiếu không có câu hỏi<br/>→ HR miễn phỏng vấn"]
```

### 8.2 Vòng đời phiếu

```mermaid
stateDiagram-v2
    [*] --> Cho: Phát phiếu
    Cho --> DaTraLoi: Nhân viên gửi
    DaTraLoi --> DaTraLoi: Sửa và gửi lại khi còn hạn
    DaTraLoi --> HoanTat: HR hoàn tất (khóa)
    Cho --> TuChoi: Nhân viên từ chối trả lời
    DaTraLoi --> TuChoi: Nhân viên từ chối
    Cho --> Mien: HR miễn (bắt buộc lý do)
    DaTraLoi --> Mien: HR miễn
    Cho --> Huy: HR hủy nghỉ việc
    DaTraLoi --> Huy: HR hủy nghỉ việc

    Cho: Chờ nhân viên điền
    DaTraLoi: Đã trả lời
    HoanTat: Hoàn tất
    TuChoi: Từ chối trả lời
    Mien: Miễn phỏng vấn
    Huy: Đã hủy
```

"Phiếu đã kết thúc" = **Hoàn tất · Từ chối trả lời · Miễn phỏng vấn · Đã hủy**.

### 8.3 Nhân viên làm gì?

**Của tôi → Phiếu phỏng vấn nghỉ việc**

- Điền câu trả lời → **Gửi**. Câu bắt buộc chưa trả lời thì không gửi được.
- **Sửa và gửi lại** được tới khi **hết hạn điền** hoặc **HR hoàn tất**.
- **Từ chối trả lời** được (lý do không bắt buộc).
- Sau khi HR hoàn tất, nhân viên **không xem lại** câu trả lời của mình nữa.

### 8.4 HR làm gì?

**Nhân sự → Phỏng vấn nghỉ việc** — danh sách phiếu (lọc pháp nhân, trạng thái, nút **Quá hạn chưa điền**). Bấm dòng để mở chi tiết.

| Nút | Dùng khi | Điều kiện / ghi chú |
|---|---|---|
| **Nhắc điền** | Nhân viên chưa điền | Gửi lại email. Ngoài ra hệ thống **tự nhắc 1 lần** khi còn ≤ 2 ngày tới hạn |
| **Gia hạn** | Cần thêm thời gian | Hạn mới không trước hôm nay; email báo hạn mới |
| **Miễn phỏng vấn** | Không cần / không thể phỏng vấn (VD nhân viên không có tài khoản) | **Bắt buộc lý do** |
| **Nhận xét nội bộ** | Ghi chú của HR | **Nhân viên không thấy** |
| **Hoàn tất** | Đã đọc xong câu trả lời | Chỉ khi phiếu ở "Đã trả lời". Khóa câu trả lời |

❌ HR **không** điền thay nhân viên. ❌ **Quản lý trực tiếp không xem được** câu trả lời.

### 8.5 Đóng hồ sơ

```mermaid
flowchart LR
    A{"Đã qua ngày<br/>làm việc cuối?"} -->|Chưa| W["Chờ"]
    A -->|Rồi| B{"Cần phỏng vấn?"}
    B -->|Không| C(["✅ Đóng hồ sơ"])
    B -->|Có| D{"Phiếu đã kết thúc?"}
    D -->|Rồi| C
    D -->|Chưa| W2["Chờ nhân viên điền / HR hoàn tất hoặc miễn"]
```

Hệ thống tự kiểm tra và đóng (job tự động, hoặc ngay lúc HR hoàn tất / miễn phiếu).

---

## 9. Báo cáo — "Phân tích nghỉ việc"

Nhân sự → **Phân tích nghỉ việc**. Lọc: **khoảng ngày làm việc cuối**, pháp nhân, nhóm lý do.

| Chỉ số | Cách hiểu |
|---|---|
| **Số người nghỉ** (kèm số tự nguyện) | Người có ngày làm việc cuối trong kỳ |
| **Tỷ lệ nghỉ đáng tiếc** | % người nghỉ có lý do được đánh dấu "đáng tiếc" — từ 30% trở lên tô vàng cảnh báo |
| **Tỷ lệ trả lời phiếu** | Số phiếu đã trả lời / số phiếu cần trả lời (không tính phiếu được miễn) |
| **Phiếu chưa xong** | Kèm số từ chối, số miễn |
| **Lý do nghỉ việc (HR ghi nhận)** | Theo danh mục lý do |
| **Lý do chính — nhân viên tự chọn** | Từ câu hỏi gắn chỉ tiêu `REASON_PRIMARY` |
| **Mức hài lòng trung bình (1–5)** | Mỗi chỉ tiêu một thanh; dưới 3 tô đỏ |
| **Sẵn sàng quay lại / giới thiệu** | % trả lời "Có" |
| **Theo nhóm lý do** | Tự nguyện / Không tự nguyện / … |

> 💡 Báo cáo đọc theo **chỉ tiêu**, không theo chữ câu hỏi → gộp được nhiều mẫu, nhiều phiên bản. Sửa chữ câu hỏi **không** làm hỏng báo cáo.

---

## 10. Thiết lập

| Màn | Đường đi | Làm gì |
|---|---|---|
| **Quy trình duyệt nghỉ việc** | Thiết lập → Quy trình duyệt nghỉ việc | Thêm / sắp xếp bước, chọn loại người duyệt (mục 6.1) |
| **Mẫu phỏng vấn nghỉ việc** — tab *Mẫu phỏng vấn* | Thiết lập → Mẫu phỏng vấn nghỉ việc | Tạo mẫu: điều kiện áp dụng (pháp nhân, nhóm lý do), ưu tiên, câu hỏi, gắn chỉ tiêu |
| tab *Chỉ tiêu chuẩn* | (cùng màn) | Thêm / sửa chỉ tiêu báo cáo |
| **Danh mục lý do nghỉ việc** | Thiết lập HRM | Nhóm lý do; cờ Đáng tiếc, Mặc định tái tuyển, **Bắt buộc phỏng vấn** |

### 10.1 Câu hỏi trong mẫu

| Kiểu câu hỏi | Ví dụ |
|---|---|
| Văn bản ngắn / đoạn văn | "Bạn góp ý gì cho công ty?" |
| Số / ngày | |
| Có / Không | "Bạn có sẵn sàng quay lại làm việc?" |
| Chọn một (nút tròn / danh sách) — lựa chọn lấy từ **danh mục** | "Lý do chính bạn rời đi?" |
| Chọn nhiều | |

Quy tắc:
- **Mỗi chỉ tiêu chỉ gắn 1 câu hỏi** trong một mẫu.
- Chỉ tiêu và kiểu câu hỏi phải hợp nhau (VD chỉ tiêu thang 1–5 thì câu hỏi phải là chọn một theo thang 1–5).
- **Đổi câu hỏi = phát hành phiên bản mới.** Phiếu đã phát giữ phiên bản cũ.

### 10.2 Có sẵn khi triển khai

- **Mẫu chuẩn `STD`** — 10 câu, áp dụng cho mọi pháp nhân.
- **9 chỉ tiêu chuẩn:**

| Mã | Ý nghĩa | Kiểu |
|---|---|---|
| `REASON_PRIMARY` | Lý do chính rời công ty | Chọn một (Thu nhập, Phát triển, Quản lý, Khối lượng việc, Môi trường, Có việc mới, Cá nhân, Chuyển nơi ở, Đi học, Khác) |
| `SAT_JOB` | Hài lòng với công việc | Thang 1–5 |
| `SAT_MANAGER` | Hài lòng với quản lý trực tiếp | Thang 1–5 |
| `SAT_PAY` | Hài lòng với thu nhập | Thang 1–5 |
| `SAT_ENV` | Hài lòng với môi trường | Thang 1–5 |
| `SAT_GROWTH` | Hài lòng với cơ hội phát triển | Thang 1–5 |
| `WOULD_RETURN` | Sẵn sàng quay lại | Có/Không |
| `WOULD_RECOMMEND` | Sẵn sàng giới thiệu người quen | Có/Không |
| `SUGGESTION` | Góp ý | Văn bản |

---

## 11. Email tự động

| Sự kiện | Gửi cho |
|---|---|
| Có đơn chờ duyệt (mỗi bước) | Người duyệt bước đó (bước "theo quyền": mọi người có quyền duyệt) |
| Đơn được duyệt / bị từ chối (kèm lý do) / bị rút | Người nộp |
| HR ghi nhận nghỉ việc / hủy nghỉ việc | Nhân viên + quản lý trực tiếp |
| Mời điền phiếu; nhắc điền; gia hạn | Nhân viên |
| Nhân viên đã gửi phiếu | Người có quyền xem kết quả phỏng vấn |

- Địa chỉ email: lấy email **tài khoản đăng nhập**; không có thì lấy **email liên hệ trên hồ sơ nhân sự**; không có nữa thì ghi "Không có địa chỉ".
- Mail ghi vào **hàng đợi**, job gửi mỗi 30 giây, lỗi thì **tự thử lại tối đa 5 lần**.

### 11.1 Màn "Hàng đợi email" (Quản trị hệ thống)

| Trạng thái mail | Nghĩa | Làm gì |
|---|---|---|
| **Chờ gửi** | Đang chờ job gửi / chờ lượt thử lại | **Hủy** được (bắt buộc lý do) |
| **Đã gửi** | Máy chủ mail đã nhận | — |
| **Ghi ra thư mục thử** | **Chưa cấu hình máy chủ mail (SMTP)** → mail chỉ ghi thành file, **người nhận chưa nhận** | Sau khi cấu hình SMTP: **Gửi lại** |
| **Gửi lỗi** | Thử 5 lần vẫn lỗi | Xem lỗi → **Gửi lại** |
| **Không có địa chỉ** | Người nhận không có email | Bổ sung email cho người đó |
| **Đã hủy** | Quản trị hủy trước khi gửi | — |

> ⚠️ **Hiện tại môi trường dev chưa cấu hình SMTP** → mọi mail đang ở trạng thái "Ghi ra thư mục thử". Màn có dải cảnh báo vàng nhắc việc này.

---

## 12. "Việc cần làm hôm nay" (trang Tổng quan)

Ngay dưới lời chào. Mỗi dòng là một việc, **bấm vào mở đúng danh sách đã lọc sẵn**. Chỉ hiện việc có số > 0.

| Dòng hiển thị | Ai thấy | Phần đỏ (gấp) | Bấm vào mở |
|---|---|---|---|
| N đơn nghỉ việc chờ bạn duyệt | Mọi người | Số đơn quá hạn | Chờ tôi duyệt |
| N quyết định nhân sự chờ bạn duyệt | Mọi người | Số đã tới ngày hiệu lực | Chờ tôi duyệt → tab Quyết định |
| N phiếu phỏng vấn nghỉ việc chờ bạn điền | Mọi người | Số còn ≤ 2 ngày tới hạn | Phiếu phỏng vấn của tôi |
| N người sắp nghỉ trong 7 ngày | HR có quyền xem hồ sơ nghỉ việc | Số người nghỉ **hôm nay** | Hồ sơ nghỉ việc (lọc sẵn 7 ngày) |
| N phiếu phỏng vấn quá hạn chưa điền | HR có quyền xem phỏng vấn | (cả dòng đỏ) | Phỏng vấn nghỉ việc (lọc quá hạn) |
| N email hệ thống gửi lỗi | Quản trị có quyền xem hàng đợi email | (cả dòng đỏ) | Hàng đợi email (lọc gửi lỗi) |

Không có việc nào → hiện "Không có việc nào đang chờ bạn."

> Đừng nhầm với mục menu **Nhân sự → Việc cần làm hôm nay** (trang riêng của HRM: hợp đồng sắp hết hạn, thử việc…). Khối ở trang Tổng quan là việc **của chính người đăng nhập**.

---

## 13. Bản đồ màn hình

| Nhóm menu | Màn | Đường dẫn | Ai dùng |
|---|---|---|---|
| (trang đầu) | Tổng quan → khối **Việc cần làm hôm nay** | `/` | Mọi người |
| Của tôi | **Chờ tôi duyệt** | `/approvals` | Người duyệt |
| Của tôi | **Đơn nghỉ việc của tôi** | `/me/offboarding` | Nhân viên |
| Của tôi | **Phiếu phỏng vấn nghỉ việc** | `/me/exit-interviews` | Nhân viên |
| Nhân sự | **Hồ sơ nghỉ việc** | `/hrm/offboarding` | HR |
| Nhân sự | **Phỏng vấn nghỉ việc** | `/hrm/exit-interviews` | HR |
| Nhân sự | **Phân tích nghỉ việc** | `/hrm/exit-interviews/report` | HR, quản lý cấp cao |
| Thiết lập | **Quy trình duyệt nghỉ việc** | `/hrm/setup/approval-chains` | Người cấu hình |
| Thiết lập | **Mẫu phỏng vấn nghỉ việc** | `/hrm/setup/exit-interview` | Người cấu hình |
| Quản trị hệ thống | **Hàng đợi email** | `/admin/email-queue` | Quản trị |

---

## 14. Quy tắc kiểm tra (hệ thống chặn gì?)

| Tình huống | Hệ thống |
|---|---|
| Ngày làm việc cuối **trước** ngày nộp đơn | Chặn |
| Nhân viên đã có hồ sơ nghỉ việc **đang mở** | Chặn tạo hồ sơ thứ hai |
| Nhân viên tự tạo mà chọn lý do **không tự nguyện** | Không cho chọn |
| Từ chối đơn **không ghi lý do** | Chặn |
| Nhân viên rút đơn **đã duyệt xong** | Chặn — báo "liên hệ HR để hủy nghỉ việc" |
| Hủy nghỉ việc **sau** ngày làm việc cuối / không ghi lý do | Chặn |
| Tắt "cần phỏng vấn" mà không ghi lý do | Chặn |
| Không chọn **khóa tài khoản** khi HR ghi nhận | Chặn |
| Chọn **Khóa ngay** khi cần phỏng vấn | **Cảnh báo** (vẫn cho lưu) |
| Báo trước ít ngày | Chỉ **hiện số ngày** để tham khảo, không chặn |
| Nhân viên gửi phiếu **thiếu câu bắt buộc** / lựa chọn không hợp lệ | Chặn, báo rõ câu nào |
| Nhân viên sửa phiếu **sau hạn** hoặc **sau khi HR hoàn tất** | Chặn |
| HR hoàn tất phiếu **chưa được trả lời** | Chặn |
| Miễn phỏng vấn **không ghi lý do** | Chặn |
| Gia hạn về ngày **trước hôm nay** | Chặn |
| Hai người sửa cùng lúc | Người lưu sau được báo "dữ liệu vừa thay đổi, tải lại" |

---

## 15. Câu hỏi thường gặp

**❓ Nhân viên không có tài khoản đăng nhập thì sao?**
Không tự tạo đơn được → HR tạo trực tiếp. Phiếu phỏng vấn vẫn được phát và email vẫn gửi tới email trên hồ sơ, nhưng nhân viên **không đăng nhập để điền được** → HR nên **Miễn phỏng vấn** (ghi lý do), hoặc tạo tài khoản và gắn vào hồ sơ nhân sự. Cách nhận biết: chi tiết phiếu có dòng **Tài khoản nhân viên: "Không có tài khoản — không tự điền được"**; danh sách phiếu bật cột **Tài khoản** để lọc nhanh.

**❓ Sửa câu hỏi trong mẫu thì phiếu đã phát có đổi không?**
Không. Phiếu giữ nguyên bộ câu hỏi lúc phát (ảnh chụp + số phiên bản).

**❓ Quản lý trực tiếp có xem được nhân viên chê mình không?**
Không. Chỉ người có quyền `hrm.exit_interview.view` mới xem câu trả lời.

**❓ Nhân viên nghỉ rồi mới muốn quay lại?**
Sau ngày làm việc cuối thì **không hủy nghỉ việc được** → làm thủ tục tuyển lại. Cờ "Được tái tuyển" cho biết công ty có nhận lại không.

**❓ Đơn đang chờ quản lý A mà A nghỉ / chuyển phòng?**
HR mở hồ sơ → **Đổi người duyệt** cho bước đó.

**❓ Không ai trong chuỗi duyệt tìm được người (VD nhân viên không có quản lý)?**
Theo thiết lập bước: **Bỏ qua** hoặc **Chuyển lên HR**.

**❓ Vì sao nhân viên không nhận được email?**
Mở **Hàng đợi email**, tìm theo email người nhận, xem trạng thái (mục 11.1). Trên dev là do **chưa cấu hình SMTP**.

**❓ Tạo nhanh / nhập Excel có đi qua duyệt không?**
Không. Mọi cách HR tạo đều ghi nhận ngay.

---

## 16. Kịch bản kiểm thử gợi ý cho BA

> Dùng **dữ liệu thử**, không dùng nhân viên thật. Cần: 1 nhân viên có tài khoản đã gắn hồ sơ, 1 quản lý trực tiếp có tài khoản, 1 HR.

| # | Kịch bản | Kết quả mong đợi |
|---|---|---|
| 1 | Nhân viên gửi đơn → quản lý duyệt → HR duyệt (chọn "Khóa cuối ngày làm việc cuối") | Trạng thái "Đã duyệt · chờ ngày nghỉ"; nhãn "Sắp nghỉ"; nhân viên có phiếu phỏng vấn + email |
| 2 | Quản lý **từ chối** không ghi lý do / có ghi lý do | Không ghi lý do: bị chặn. Có lý do: "Không được duyệt", nhân viên thấy lý do |
| 3 | Nhân viên rút đơn khi đang ở bước quản lý | "Đã rút đơn"; quản lý không còn thấy đơn trong "Chờ tôi duyệt" |
| 4 | Nhân viên rút đơn **sau khi** đã duyệt xong | Bị chặn, báo liên hệ HR |
| 5 | HR tạo trực tiếp với lý do "Hết hạn HĐ" | Ghi nhận ngay, không qua duyệt |
| 6 | HR tạo nhanh 2 dòng, 1 dòng sai mã NV | Dòng đúng lưu; dòng sai đỏ, giữ nguyên dữ liệu đã gõ |
| 7 | Nhập Excel 5 dòng (2 lỗi) | Xem trước báo đúng 2 lỗi; lưu 3 dòng hợp lệ |
| 8 | Tài khoản chỉ có quyền `.import` (không có `.manage`) | Vẫn nhập Excel được |
| 9 | HR hủy nghỉ việc trước ngày cuối | Hồ sơ nhân sự trả lại như cũ; phiếu phỏng vấn "Đã hủy"; email |
| 10 | Nhân viên điền phiếu thiếu câu bắt buộc | Bị chặn, chỉ rõ câu |
| 11 | Nhân viên gửi phiếu rồi sửa gửi lại | Lưu bản mới; báo cáo không bị đếm 2 lần |
| 12 | HR hoàn tất phiếu | Nhân viên không xem lại được câu trả lời |
| 13 | Đăng nhập quản lý trực tiếp → mở phiếu của nhân viên | Không xem được |
| 14 | HR miễn phỏng vấn không ghi lý do / có lý do | Không lý do: chặn. Có lý do: "Miễn phỏng vấn" |
| 15 | Qua ngày làm việc cuối + phiếu "Hoàn tất" | Hồ sơ "Đã đóng hồ sơ" |
| 16 | Sửa câu hỏi trong mẫu `STD` | Mẫu lên phiên bản mới; phiếu đã phát vẫn hiện câu hỏi cũ |
| 17 | Trang Tổng quan của quản lý có đơn chờ | Khối "Việc cần làm hôm nay" hiện "1 đơn nghỉ việc chờ bạn duyệt"; bấm mở "Chờ tôi duyệt" |
| 18 | Mở `/hrm/actions/pending` (link cũ) | Tự chuyển sang "Chờ tôi duyệt" tab "Quyết định nhân sự" |
| 19 | Hàng đợi email: mở 1 mail "Ghi ra thư mục thử" | Xem được nội dung; nút "Gửi lại" hiện (nếu có quyền `.manage`) |
| 20 | Mở các màn trên điện thoại (bề rộng 375px) | Không bị cuộn ngang cả trang |

---

## 17. Chưa làm / ngoài phạm vi

| Nội dung | Tình trạng |
|---|---|
| Bàn giao học viên, lead CRM, công việc khi nghỉ | Đợt sau |
| Cấp phát / thu hồi tài sản | Đợt sau |
| Ghi lịch sử duyệt vào Workflow Engine chung | Chờ Workflow Engine hỗ trợ người duyệt theo quan hệ (quản lý trực tiếp…). Hiện lịch sử duyệt đã lưu đầy đủ trong hồ sơ nghỉ việc + nhật ký kiểm toán |
| Thông báo đẩy (chuông) | Chưa có — hiện dùng email + "Chờ tôi duyệt" + "Việc cần làm hôm nay" |
| Sa thải | Đi từ luồng kỷ luật (E6), không qua đây |
| Cấu hình máy chủ mail (SMTP) | Việc của vận hành khi triển khai |
