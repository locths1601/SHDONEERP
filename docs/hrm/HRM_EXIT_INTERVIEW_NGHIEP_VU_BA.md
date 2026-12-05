# Nghiệp vụ PHỎNG VẤN NGHỈ VIỆC (Exit Interview) — tài liệu bàn giao BA

> **Phiên bản:** 27/11/2026 · **Phân hệ:** HRM · đợt E5.3
> **Dành cho:** BA, tester, người viết hướng dẫn sử dụng. Không cần biết code.
> **Đọc kèm (bối cảnh):** quy trình nghỉ việc tổng thể — [HRM_OFFBOARDING_NGHIEP_VU_BA.md](HRM_OFFBOARDING_NGHIEP_VU_BA.md)

---

## 0. Đọc trong 1 phút

**Phỏng vấn nghỉ việc** = một **phiếu câu hỏi** gửi cho người sắp nghỉ để biết **vì sao họ nghỉ** và **họ đánh giá công ty thế nào**. Dữ liệu này gom lại thành **báo cáo phân tích nghỉ việc** cho ban lãnh đạo.

```mermaid
flowchart LR
    A["🧑‍💼 HR ghi nhận<br/>nghỉ việc"] --> B["⚙️ Hệ thống<br/>TỰ PHÁT PHIẾU<br/>+ email mời"]
    B --> C["👤 Nhân viên<br/>TỰ ĐIỀN trên web"]
    C --> D["🧑‍💼 HR đọc,<br/>ghi nhận xét,<br/>HOÀN TẤT"]
    D --> E["📊 Báo cáo<br/>Phân tích nghỉ việc"]
```

**7 điều phải nhớ:**

| # | Quy tắc | Vì sao |
|---|---|---|
| 1 | Phiếu được **phát tự động** khi ghi nhận nghỉ việc (nếu lý do nghỉ yêu cầu phỏng vấn) | HR không phải nhớ |
| 2 | **Chỉ nhân viên tự điền**. HR **không** điền thay | Giữ khách quan (PO chốt) |
| 3 | **Quản lý trực tiếp KHÔNG xem được** câu trả lời | Nhân viên dám nói thật |
| 4 | **Hạn điền = ngày làm việc cuối**. Quá hạn thì nhân viên không gửi được nữa (HR gia hạn được) | Sau khi nghỉ thường bị khóa tài khoản |
| 5 | Phiếu **chụp lại bộ câu hỏi** lúc phát. Sửa mẫu sau đó **không** ảnh hưởng phiếu đã phát | Câu trả lời cũ luôn đọc đúng |
| 6 | Mỗi câu hỏi quan trọng gắn một **chỉ tiêu chuẩn** (VD `SAT_MANAGER`) → báo cáo **gộp được nhiều mẫu** | Đổi chữ câu hỏi không vỡ báo cáo |
| 7 | Hồ sơ nghỉ việc chỉ **đóng** khi phiếu đã **kết thúc** (hoàn tất / từ chối / miễn / hủy) | Không bỏ sót phỏng vấn |

---

## 1. Phỏng vấn nằm ở đâu trong quy trình nghỉ việc?

```mermaid
flowchart LR
    A["Đơn nghỉ việc<br/>& duyệt"] --> B["GHI NHẬN NGHỈ VIỆC<br/>(trạng thái: Đã duyệt · chờ ngày nghỉ)"]
    B ==>|"phát phiếu"| P["📝 PHIẾU PHỎNG VẤN"]
    B --> C["Qua ngày làm việc cuối<br/>(Đã nghỉ)"]
    P ==>|"phiếu kết thúc"| D
    C --> D(["Đóng hồ sơ nghỉ việc"])
    B -.->|"HR hủy nghỉ việc"| X["Phiếu → Đã hủy"]
```

- Phiếu gắn **1–1** với một hồ sơ nghỉ việc (một hồ sơ chỉ có tối đa một phiếu).
- Phiếu **không** phát ở bước đơn đang chờ duyệt — chỉ phát khi nghỉ việc **đã được ghi nhận**.

---

## 2. Từ điển nhanh

| Thuật ngữ | Nghĩa | Ví dụ |
|---|---|---|
| **Phiếu** | Một lần phỏng vấn của một người nghỉ | Phiếu của nhân viên A, hồ sơ `SHD_EDU/2026/NV-0012` |
| **Mẫu phỏng vấn** | Bộ câu hỏi + điều kiện áp dụng. Có thể có nhiều mẫu | "Mẫu chuẩn" (`STD`), "Mẫu giáo viên" (`TEACHER`) |
| **Phiên bản mẫu** | Mỗi lần đổi câu hỏi, mẫu lên phiên bản mới (v1, v2…) | Phiếu phát tháng 11 dùng v1, tháng 12 dùng v2 |
| **Ảnh chụp câu hỏi** | Bản sao bộ câu hỏi lưu **trong phiếu** lúc phát | — |
| **Chỉ tiêu** | Mã chuẩn để báo cáo đọc, gắn vào câu hỏi | `SAT_PAY` = hài lòng thu nhập |
| **Danh mục lựa chọn** | Danh sách đáp án cho câu chọn | Thang 1–5; danh sách lý do chính |
| **Hạn điền** | Ngày cuối nhân viên còn gửi / sửa được phiếu | Mặc định = ngày làm việc cuối |
| **Nhận xét nội bộ** | Ghi chú của HR trên phiếu — **nhân viên không thấy** | "Cần trao đổi với trưởng phòng về khối lượng việc" |
| **Hoàn tất** | HR xác nhận đã đọc → **khóa** câu trả lời | — |
| **Miễn phỏng vấn** | HR quyết định không cần phỏng vấn người này (bắt buộc ghi lý do) | "Nhân viên không có tài khoản" |
| **Phiếu kết thúc** | Một trong 4 trạng thái: Hoàn tất · Từ chối trả lời · Miễn phỏng vấn · Đã hủy | — |

---

## 3. Ai làm gì — ai thấy gì?

### 3.1 Vai trò & quyền

| Vai trò | Làm được | Quyền |
|---|---|---|
| 👤 **Nhân viên nghỉ việc** | Xem phiếu của mình, điền, sửa, gửi, từ chối trả lời | Không cần quyền — tài khoản phải **gắn với hồ sơ nhân sự** |
| 🧑‍💼 **HR xem kết quả** | Xem danh sách phiếu, câu trả lời, nhận xét nội bộ, báo cáo | `hrm.exit_interview.view` |
| 🧑‍💼 **HR xử lý** | Nhắc điền, gia hạn, miễn, ghi nhận xét, hoàn tất | `hrm.exit_interview.conduct` (thường cấp kèm `.view` — không có `.view` thì không mở được phiếu) |
| ⚙️ **Người cấu hình** | Tạo/sửa mẫu phỏng vấn, chỉ tiêu | `hrm.offboarding.config` |
| 👔 **Quản lý trực tiếp** | ❌ Không làm gì với phiếu | — |

> 💡 Quyền HR cấp **theo pháp nhân**: HR của SHD EDU chỉ thấy phiếu của nhân viên SHD EDU.

### 3.2 Ma trận "ai thấy gì"

| Thông tin | 👤 Nhân viên | 👔 Quản lý trực tiếp | 🧑‍💼 HR `.view` | 🧑‍💼 HR `.conduct` |
|---|---|---|---|---|
| Câu hỏi của phiếu | ✅ | ❌ | ✅ | ✅ |
| Câu trả lời — **trước** khi HR hoàn tất | ✅ (của mình) | ❌ | ✅ | ✅ |
| Câu trả lời — **sau** khi HR hoàn tất | ❌ **ẩn** | ❌ | ✅ | ✅ |
| Nhận xét nội bộ của HR | ❌ | ❌ | ✅ | ✅ (sửa được) |
| Lý do từ chối trả lời | ✅ (của mình) | ❌ | ✅ | ✅ |
| Lý do miễn phỏng vấn | — | ❌ | ✅ | ✅ |
| Báo cáo phân tích | ❌ | ❌ | ✅ | ✅ |
| Nút Nhắc / Gia hạn / Miễn / Hoàn tất | ❌ | ❌ | ❌ | ✅ |

---

## 4. Vòng đời phiếu

```mermaid
stateDiagram-v2
    [*] --> Cho: Phát phiếu khi ghi nhận nghỉ việc
    Cho --> DaTraLoi: Nhân viên gửi
    DaTraLoi --> DaTraLoi: Nhân viên sửa và gửi lại khi còn hạn
    DaTraLoi --> HoanTat: HR hoàn tất
    Cho --> TuChoi: Nhân viên từ chối
    DaTraLoi --> TuChoi: Nhân viên từ chối
    Cho --> Mien: HR miễn
    DaTraLoi --> Mien: HR miễn
    Cho --> Huy: Hủy nghỉ việc
    DaTraLoi --> Huy: Hủy nghỉ việc
    Mien --> Huy: Hủy nghỉ việc
    HoanTat --> [*]
    TuChoi --> [*]
    Huy --> [*]

    Cho: Chờ nhân viên điền
    DaTraLoi: Đã trả lời
    HoanTat: Hoàn tất
    TuChoi: Từ chối trả lời
    Mien: Miễn phỏng vấn
    Huy: Đã hủy
```

| Trạng thái (hiển thị) | Màu | Nghĩa | Nhân viên làm được | HR (`.conduct`) làm được | Kết thúc? |
|---|---|---|---|---|---|
| **Chờ nhân viên điền** | vàng | Đã phát, chưa gửi | Điền & gửi · Từ chối | Nhắc · Gia hạn · Miễn · Nhận xét | ❌ |
| **Đã trả lời** | xanh dương | Nhân viên đã gửi | Sửa & gửi lại · Từ chối *(khi còn hạn)* | Gia hạn · Miễn · Nhận xét · **Hoàn tất** | ❌ |
| **Hoàn tất** | xanh lá | HR đã xác nhận, câu trả lời bị khóa | Chỉ thấy trạng thái | Sửa nhận xét | ✅ |
| **Từ chối trả lời** | xám | Nhân viên không muốn trả lời | — | Sửa nhận xét | ✅ |
| **Miễn phỏng vấn** | xám | HR miễn (có lý do) | — | Sửa nhận xét | ✅ |
| **Đã hủy** | đỏ | Hồ sơ nghỉ việc bị hủy | Không thấy phiếu nữa | — | ✅ |

> ⚠️ **Không có "mở lại phiếu".** Phiếu đã kết thúc thì giữ nguyên. VD nhân viên lỡ bấm "Từ chối" → không gửi lại được.

> ⚠️ **"Quá hạn"** không phải trạng thái riêng: phiếu **Chờ nhân viên điền** mà **hạn điền đã qua** sẽ có cờ "quá hạn" (chữ đỏ, lọc được). Phiếu "Đã trả lời" mà qua hạn thì **không** tính quá hạn (nhân viên đã trả lời), chỉ là không sửa được nữa.

---

## 5. Phiếu được phát khi nào, theo mẫu nào?

### 5.1 Điều kiện phát phiếu

```mermaid
flowchart TD
    A["Nghỉ việc được GHI NHẬN<br/>(HR tạo trực tiếp / tạo nhanh / nhập Excel,<br/>hoặc đơn nhân viên duyệt xong)"] --> B{"Hồ sơ có đánh dấu<br/>'Cần phỏng vấn'?"}
    B -->|Không| N["Không phát phiếu"]
    B -->|Có| C{"Có mẫu đang dùng<br/>khớp điều kiện<br/>và đã có câu hỏi?"}
    C -->|Có| D["Phát phiếu theo mẫu được chọn<br/>+ 📧 email mời điền"]
    C -->|Không| E["Phát phiếu RỖNG (không câu hỏi)<br/>⚠️ KHÔNG gửi email<br/>→ HR thiết lập mẫu hoặc miễn"]
```

**"Cần phỏng vấn" lấy từ đâu?**

| Nguồn | Quy tắc |
|---|---|
| Mặc định | Theo cờ **"Bắt buộc phỏng vấn nghỉ việc"** trên lý do nghỉ (danh mục lý do) |
| HR tạo trực tiếp / tạo nhanh | HR bật/tắt được. **Tắt khi lý do bắt buộc → phải ghi lý do miễn** |
| Nhập Excel | Cột "Phỏng vấn nghỉ việc (Cần/Không)"; bỏ trống = theo lý do; chọn "Không" phải có "Lý do miễn phỏng vấn" |
| Đơn nhân viên tự tạo | Theo lý do; **bước duyệt HR** bật/tắt được (tắt phải ghi lý do) |

### 5.2 Chọn mẫu nào? — thuật toán

Hệ thống lọc các mẫu **đang dùng** có điều kiện khớp (bỏ trống điều kiện = khớp tất cả), rồi xếp hạng:

```mermaid
flowchart TD
    A["Các mẫu ĐANG DÙNG"] --> B["Giữ mẫu có:<br/>Pháp nhân = pháp nhân của người nghỉ HOẶC bỏ trống<br/>VÀ Nhóm lý do = nhóm lý do nghỉ HOẶC bỏ trống"]
    B --> C["Xếp hạng:<br/>① Mẫu có ghi pháp nhân trước<br/>② Mẫu có ghi nhóm lý do trước<br/>③ Số ưu tiên NHỎ trước<br/>④ Mã mẫu A→Z"]
    C --> D["Lấy mẫu đầu tiên đã có câu hỏi phát hành"]
```

**Ví dụ.** Có 3 mẫu đang dùng:

| Mẫu | Pháp nhân | Nhóm lý do | Ưu tiên |
|---|---|---|---|
| `STD` — Mẫu chuẩn | (tất cả) | (tất cả) | 1000 |
| `VOL` — Mẫu nghỉ tự nguyện | (tất cả) | Tự nguyện | 100 |
| `EDU` — Mẫu riêng SHD EDU | SHD EDU | (tất cả) | 500 |

| Người nghỉ | Pháp nhân | Nhóm lý do | Mẫu được chọn | Giải thích |
|---|---|---|---|---|
| Nhân viên A | SHD HCM | Tự nguyện | **VOL** | `EDU` không khớp pháp nhân; `VOL` cụ thể hơn `STD` (có ghi nhóm lý do) |
| Nhân viên B | SHD EDU | Tự nguyện | **EDU** | Mẫu có ghi **pháp nhân** luôn được xét trước, dù ưu tiên 500 > 100 |
| Nhân viên C | SHD HCM | Không tự nguyện | **STD** | Chỉ `STD` khớp |

> 💡 Quy tắc dễ nhớ: **cụ thể thắng chung chung**, sau đó mới xét **số ưu tiên**.

### 5.3 Phiếu nhận được gì lúc phát?

| Thông tin | Giá trị |
|---|---|
| Bộ câu hỏi | Ảnh chụp **phiên bản đang phát hành** của mẫu (kèm đáp án của từng câu chọn, kèm chỉ tiêu) |
| Tên mẫu, số phiên bản | Lưu trên phiếu (VD "Mẫu chuẩn · v1") |
| Hạn điền | = **ngày làm việc cuối** của hồ sơ |
| Email mời | Gửi nhân viên: "Mời bạn điền phiếu phỏng vấn nghỉ việc" (số hồ sơ, hạn điền, đường vào) |

---

## 6. Phía nhân viên — điền phiếu

**Đường vào:** Của tôi → **Phiếu phỏng vấn nghỉ việc** (hoặc dòng "N phiếu phỏng vấn nghỉ việc chờ bạn điền" ở trang Tổng quan).

```mermaid
flowchart TD
    A["Mở phiếu"] --> B{"Còn hạn và<br/>HR chưa hoàn tất?"}
    B -->|Không| L["Chỉ xem trạng thái<br/>(không sửa được)"]
    B -->|Có| C["Điền câu trả lời"]
    C --> D{"Bấm"}
    D -->|Gửi| E{"Đủ câu bắt buộc<br/>& đáp án hợp lệ?"}
    E -->|Không| C
    E -->|Có| F["Đã trả lời<br/>📧 báo HR"]
    F -->|"còn hạn, muốn sửa"| C
    D -->|Từ chối trả lời| G["Từ chối trả lời<br/>(xóa câu trả lời đã gửi)"]
```

### 6.1 Cách nhập theo từng kiểu câu hỏi

| Kiểu câu hỏi | Nhân viên thấy | Hệ thống kiểm tra |
|---|---|---|
| **Văn bản ngắn** | Ô nhập một dòng | Tối đa 4000 ký tự |
| **Đoạn văn** | Ô nhập nhiều dòng | Tối đa 4000 ký tự |
| **Số** | Ô nhập số | Phải là số |
| **Ngày** | Ô chọn ngày | Ngày hợp lệ |
| **Có / Không** | 2 nút Có · Không | Phải chọn 1. *("Không" cũng là đã trả lời)* |
| **Chọn một — nút tròn** | Các nút tròn | Đáp án phải nằm trong danh sách của phiếu |
| **Chọn một — danh sách thả** | Ô chọn | Như trên |
| **Chọn nhiều** | Các ô tích | Mọi đáp án phải nằm trong danh sách |

- Câu **bắt buộc** bỏ trống → báo lỗi chỉ rõ câu nào, **không lưu gì**.
- Hệ thống **bỏ qua** dữ liệu lạ không thuộc câu hỏi nào của phiếu.
- Nhắn tin lỗi mẫu: *Câu "Lý do chính khiến bạn rời công ty là gì?" là bắt buộc.*

### 6.2 Quy tắc sửa / từ chối

| Tình huống | Kết quả |
|---|---|
| Đã gửi, còn hạn, HR chưa hoàn tất | **Sửa & gửi lại** được — bản mới thay bản cũ (báo cáo không đếm 2 lần) |
| Qua hạn điền | ❌ *"Đã quá hạn điền phiếu — hãy liên hệ Phòng Nhân sự để được gia hạn."* |
| HR đã hoàn tất | ❌ *"Phiếu đã khóa, không sửa được nữa."* — và **không xem lại** câu trả lời |
| Từ chối trả lời | Được khi còn hạn & chưa hoàn tất. Lý do **không bắt buộc**. Câu trả lời đã gửi (nếu có) bị **xóa** |
| Phiếu rỗng (không có câu hỏi) | ❌ *"Phiếu chưa có câu hỏi — hãy liên hệ Phòng Nhân sự."* |
| HR vừa gia hạn / khóa trong lúc nhân viên đang điền | Báo *"Phiếu vừa được cập nhật… Vui lòng tải lại."* — tránh ghi đè |

---

## 7. Phía HR — theo dõi & xử lý

### 7.1 Màn danh sách — Nhân sự → **Phỏng vấn nghỉ việc**

| Thành phần | Chi tiết |
|---|---|
| **Bộ lọc** | Tìm (họ tên, mã NV, số hồ sơ) · Pháp nhân · Trạng thái (mặc định **ẩn phiếu Đã hủy**) · nút **Quá hạn chưa điền** |
| **Cột mặc định** | Họ tên · Mã NV · Số hồ sơ · Đơn vị · Ngày làm việc cuối · Hạn điền · **Còn lại** (≤ 2 ngày hoặc "Quá N ngày" tô đỏ) · Lý do nghỉ việc · Nhân viên gửi lúc · Trạng thái |
| **Cột bật thêm** (nút Cột) | Vị trí · Pháp nhân · Nhóm lý do · Mẫu phỏng vấn ("Chưa có mẫu" tô cam) · Phiên bản mẫu · Số lần nhắc · Nhắc gần nhất · Kết thúc lúc · **Tài khoản** (Không có / Hoạt động / Đã khóa) |
| **Sắp xếp** | Họ tên, số hồ sơ, hạn điền, ngày làm việc cuối, trạng thái, thời điểm gửi |
| **Lối tắt** | Nút **Phân tích** (báo cáo) · **Thiết lập mẫu** (nếu có quyền cấu hình) |
| **Mở từ nơi khác** | Chi tiết hồ sơ nghỉ việc có dòng "Phỏng vấn nghỉ việc" + trạng thái + link **Mở phiếu** |

### 7.2 Chi tiết phiếu (ngăn kéo bên phải)

Gồm: thông tin người nghỉ (mã, vị trí, đơn vị, pháp nhân, lý do nghỉ, ngày làm việc cuối), mẫu & phiên bản, hạn điền, số lần nhắc, **Tài khoản nhân viên** (*"Không có tài khoản — không tự điền được"* / *"Đã khóa — không đăng nhập được"* / *"Đang hoạt động"*), **câu trả lời theo ảnh chụp câu hỏi**, lý do từ chối / miễn, **nhận xét nội bộ**.

> Đáp án hiển thị bằng **nhãn** của lúc phát phiếu (VD "Thu nhập"), kể cả khi danh mục sau này đổi tên.

### 7.3 Các nút xử lý

| Nút | Hiện khi | Làm gì | Bắt buộc | Email |
|---|---|---|---|---|
| **Nhắc điền** | Chờ nhân viên điền | Gửi lại email nhắc, +1 số lần nhắc | — | 📧 Nhân viên |
| **Gia hạn** | Chờ điền / Đã trả lời | Đổi hạn điền | Hạn mới **không trước hôm nay** | 📧 Nhân viên (hạn mới) |
| **Miễn phỏng vấn** | Chờ điền / Đã trả lời | Kết thúc phiếu | **Lý do** | — |
| **Hoàn tất** | **Chỉ** Đã trả lời | Khóa câu trả lời, có thể kèm nhận xét | — | — |
| **Lưu nhận xét nội bộ** | Mọi trạng thái trừ Đã hủy | Ghi chú riêng của HR | Tối đa 2000 ký tự | — |

> ❌ Không có nút "Điền thay", "Sửa câu trả lời", "Mở lại phiếu" — **cố ý**, theo quyết định PO.

### 7.4 Kịch bản HR thường gặp

| Tình huống | HR nên làm |
|---|---|
| Sắp tới hạn, nhân viên chưa điền | **Nhắc điền** (hệ thống cũng tự nhắc 1 lần, xem mục 8) |
| Nhân viên xin thêm thời gian / đã quá hạn | **Gia hạn** |
| Nhân viên không có tài khoản / tài khoản đã khóa | **Miễn phỏng vấn** (ghi lý do) — hoặc tạo tài khoản, gắn hồ sơ, rồi gia hạn |
| Phiếu "Chưa có mẫu" (rỗng) | Thiết lập mẫu phù hợp **không** cập nhật phiếu đã phát → **Miễn phỏng vấn** |
| Nhân viên đã gửi | Đọc → ghi nhận xét → **Hoàn tất** |
| Nhân viên nghỉ không báo, không liên lạc được | **Miễn phỏng vấn** |

---

## 8. Nhắc tự động & email

### 8.1 Dòng thời gian một phiếu điển hình

```mermaid
flowchart LR
    T0["Ngày ghi nhận<br/>📧 Mời điền"] --> T1["... nhân viên<br/>chưa điền ..."]
    T1 --> T2["Còn ≤ 2 ngày tới hạn<br/>📧 TỰ ĐỘNG nhắc 1 lần"]
    T2 --> T3["Hạn điền<br/>= ngày làm việc cuối"]
    T3 --> T4["Qua hạn<br/>❌ nhân viên không gửi được<br/>🔴 cờ quá hạn"]
```

**Nhắc tự động** (job chạy định kỳ) chỉ gửi khi **đủ cả 4 điều kiện**: phiếu đang **Chờ nhân viên điền** · **chưa từng được nhắc** (kể cả nhắc tay) · hạn điền trong **hôm nay → 2 ngày tới** · phiếu **có câu hỏi**.
→ Mỗi phiếu nhận **tối đa 1 lần nhắc tự động**. HR nhắc tay thì không giới hạn.

### 8.2 Danh sách email

| Email (tiêu đề) | Khi nào | Gửi cho |
|---|---|---|
| Mời bạn điền phiếu phỏng vấn nghỉ việc | Phát phiếu **có câu hỏi** | Nhân viên |
| Nhắc điền phiếu phỏng vấn nghỉ việc | HR bấm Nhắc / nhắc tự động | Nhân viên |
| Gia hạn điền phiếu phỏng vấn nghỉ việc | HR gia hạn | Nhân viên |
| Phiếu phỏng vấn nghỉ việc đã gửi: *{tên}* | Nhân viên gửi / gửi lại | Người có quyền `hrm.exit_interview.view` tại pháp nhân (tối đa 20 người, trừ chính nhân viên) |

- Email nhân viên: lấy email **tài khoản đăng nhập**; không có thì lấy **email liên hệ trên hồ sơ nhân sự**.
- Mọi email ghi câu *"Phiếu chỉ Phòng Nhân sự được xem; quản lý trực tiếp không xem được câu trả lời."*
- Email đi qua **hàng đợi email** (Quản trị hệ thống → Hàng đợi email) — xem được đã gửi chưa, lỗi gì, gửi lại.

---

## 9. Quan hệ với hồ sơ nghỉ việc

| Việc xảy ra với hồ sơ nghỉ việc | Ảnh hưởng tới phiếu |
|---|---|
| Ghi nhận nghỉ việc (có "Cần phỏng vấn") | Phát phiếu |
| **Hủy nghỉ việc** (nhân viên ở lại) | Phiếu chuyển **Đã hủy** (kể cả phiếu đã Miễn); nhân viên không thấy phiếu nữa |
| Qua ngày làm việc cuối | Phiếu giữ nguyên trạng thái; nếu chưa điền → quá hạn |
| Khóa tài khoản "Khóa ngay" | Nhân viên **không đăng nhập để điền được** — hệ thống đã cảnh báo HR lúc chọn |

**Đóng hồ sơ nghỉ việc** — cần **đủ 2 điều kiện**:

```mermaid
flowchart LR
    A{"Đã qua ngày<br/>làm việc cuối?"} -->|Có| B{"Phiếu đã kết thúc<br/>hoặc không cần phỏng vấn?"}
    B -->|Có| C(["✅ Đóng hồ sơ"])
    A -->|Chưa| W["Chờ — kể cả khi phiếu đã Hoàn tất"]
    B -->|Chưa| W2["Chờ phiếu"]
```

> VD: nhân viên gửi phiếu và HR hoàn tất **trước** ngày làm việc cuối → hồ sơ vẫn "Đã duyệt · chờ ngày nghỉ", qua ngày cuối thì job tự đóng.

---

## 10. Thiết lập mẫu phỏng vấn

**Đường vào:** Thiết lập → **Mẫu phỏng vấn nghỉ việc** → tab **Mẫu phỏng vấn**. Quyền `hrm.offboarding.config`.

### 10.1 Thông tin của mẫu

| Trường | Quy tắc |
|---|---|
| **Mã mẫu** | 2–30 ký tự chữ/số/gạch dưới, viết hoa, **không trùng**, **không đổi** sau khi tạo |
| **Tên mẫu** | Bắt buộc |
| **Mô tả** | Không bắt buộc |
| **Pháp nhân** | Bỏ trống = mọi pháp nhân. **Mẫu dùng chung cần quyền cấu hình toàn cục**; mẫu riêng cần quyền tại pháp nhân đó |
| **Nhóm lý do nghỉ** | Bỏ trống = mọi nhóm |
| **Ưu tiên** | Số nhỏ được chọn trước (khi cùng mức cụ thể) |
| **Đang dùng** | Tắt → không phát phiếu mới bằng mẫu này (phiếu cũ không ảnh hưởng) |

### 10.2 Câu hỏi

| Thuộc tính | Quy tắc |
|---|---|
| Số câu | **1 → 60** câu |
| Nội dung | Bắt buộc, tối đa 500 ký tự |
| Kiểu | Văn bản ngắn · Đoạn văn · Số · Ngày · Có/Không · Chọn một (nút tròn / danh sách) · Chọn nhiều |
| Danh mục lựa chọn | **Bắt buộc** với câu chọn; phải là danh mục đang dùng |
| Bắt buộc trả lời | Bật/tắt |
| Mã câu hỏi | Tự sinh `q_01`, `q_02`… nếu bỏ trống; chỉ chữ thường, số, gạch dưới; không trùng trong mẫu |
| Chỉ tiêu | Không bắt buộc. **Mỗi chỉ tiêu chỉ gắn 1 câu** trong một mẫu. Phải hợp kiểu (bảng 10.4) |
| Thứ tự | Theo thứ tự sắp trên màn |

### 10.3 Phiên bản — sửa mẫu có ảnh hưởng gì?

```mermaid
flowchart LR
    V1["Mẫu STD v1<br/>(10 câu)"] -->|"HR đổi chữ / thêm / bớt câu<br/>→ Lưu"| V2["Mẫu STD v2"]
    V1 -.-> P1["Phiếu phát trước khi sửa<br/>→ VẪN dùng v1"]
    V2 -.-> P2["Phiếu phát sau khi sửa<br/>→ dùng v2"]
```

| Bạn sửa | Lên phiên bản mới? | Phiếu đã phát |
|---|---|---|
| Nội dung / kiểu / bắt buộc / danh mục / thứ tự / thêm-bớt câu | ✅ Có | Không đổi |
| Chỉ tên mẫu, mô tả, điều kiện, ưu tiên, đang dùng, gắn chỉ tiêu | ❌ Không | Không đổi |
| Đổi tên đáp án trong danh mục | — | Phiếu cũ vẫn hiện **nhãn cũ** (đã chụp lại) |

### 10.4 Chỉ tiêu nào gắn được với kiểu câu nào?

| Kiểu chỉ tiêu | Gắn được với câu | Báo cáo tính | Giá trị lấy từ |
|---|---|---|---|
| **Thang 1–5** (`Scale5`) | Chọn một (nút tròn / danh sách) · Số | **Điểm trung bình** | Cột "Giá trị" của đáp án trong danh mục (VD đáp án "4 điểm" có giá trị 4) — hoặc số nhập |
| **Có/Không** (`YesNo`) | Có/Không | **% trả lời Có** | Có = 1, Không = 0 |
| **Chọn một** (`Choice`) | Chọn một (nút tròn / danh sách) | **Đếm theo đáp án** | Mã + nhãn đáp án |
| **Văn bản** (`Text`) | Văn bản ngắn · Đoạn văn | Lưu để tra cứu (chưa hiện trong báo cáo) | Nội dung |

Sai kiểu → *Câu 3: chỉ tiêu "Hài lòng với công việc" cần câu hỏi kiểu chọn một (thang 1–5) hoặc số.*

> ⚠️ Danh mục thang 1–5 **phải có cột Giá trị là số** cho từng đáp án, nếu không câu trả lời không được tính điểm.

---

## 11. Chỉ tiêu chuẩn

**Đường vào:** Thiết lập → Mẫu phỏng vấn nghỉ việc → tab **Chỉ tiêu chuẩn**.

| Quy tắc | |
|---|---|
| Phạm vi | Dùng chung **toàn tập đoàn** → cần quyền cấu hình **toàn cục** |
| Mã | 2–40 ký tự chữ/số/gạch dưới, viết hoa, không trùng |
| Kiểu giá trị | **Không đổi được** khi chỉ tiêu **đã có dữ liệu trả lời** |
| Ngừng dùng | Không gắn được vào câu hỏi mới; ẩn khỏi báo cáo |

**9 chỉ tiêu có sẵn:**

| Mã | Tên | Kiểu |
|---|---|---|
| `REASON_PRIMARY` | Lý do chính rời công ty | Chọn một |
| `SAT_JOB` | Hài lòng với công việc | Thang 1–5 |
| `SAT_MANAGER` | Hài lòng với quản lý trực tiếp | Thang 1–5 |
| `SAT_PAY` | Hài lòng với thu nhập, phúc lợi | Thang 1–5 |
| `SAT_ENV` | Hài lòng với môi trường, văn hóa | Thang 1–5 |
| `SAT_GROWTH` | Hài lòng với cơ hội phát triển | Thang 1–5 |
| `WOULD_RETURN` | Sẵn sàng quay lại | Có/Không |
| `WOULD_RECOMMEND` | Sẵn sàng giới thiệu người quen | Có/Không |
| `SUGGESTION` | Góp ý | Văn bản |

---

## 12. Mẫu chuẩn `STD` (có sẵn khi triển khai)

Áp dụng mọi pháp nhân, mọi nhóm lý do, ưu tiên 1000 (= mẫu "dự phòng" khi không có mẫu riêng nào khớp).

| # | Câu hỏi | Kiểu | Bắt buộc | Chỉ tiêu |
|---|---|---|---|---|
| 1 | Lý do chính khiến bạn rời công ty là gì? | Chọn một | ✅ | `REASON_PRIMARY` |
| 2 | Bạn có thể chia sẻ thêm về lý do này không? | Đoạn văn | | — |
| 3 | Mức độ hài lòng với công việc đảm nhận | Thang 1–5 | ✅ | `SAT_JOB` |
| 4 | Mức độ hài lòng với quản lý trực tiếp | Thang 1–5 | ✅ | `SAT_MANAGER` |
| 5 | Mức độ hài lòng với thu nhập, phúc lợi | Thang 1–5 | ✅ | `SAT_PAY` |
| 6 | Mức độ hài lòng với môi trường, văn hóa làm việc | Thang 1–5 | ✅ | `SAT_ENV` |
| 7 | Mức độ hài lòng với cơ hội học hỏi, phát triển | Thang 1–5 | ✅ | `SAT_GROWTH` |
| 8 | Bạn có sẵn sàng quay lại làm việc với công ty trong tương lai? | Có/Không | ✅ | `WOULD_RETURN` |
| 9 | Bạn có sẵn sàng giới thiệu người quen vào làm việc tại công ty? | Có/Không | ✅ | `WOULD_RECOMMEND` |
| 10 | Góp ý để công ty làm tốt hơn | Đoạn văn | | `SUGGESTION` |

**Đáp án câu 1** (danh mục `HRM_EXIT_PRIMARY_REASON`):

| Mã | Nhãn |
|---|---|
| `PAY` | Thu nhập, phúc lợi |
| `GROWTH` | Cơ hội học hỏi, thăng tiến |
| `MANAGER` | Quản lý trực tiếp |
| `WORKLOAD` | Khối lượng, áp lực công việc |
| `ENVIRONMENT` | Môi trường, văn hóa làm việc |
| `NEW_JOB` | Có cơ hội việc làm tốt hơn |
| `PERSONAL` | Lý do cá nhân, gia đình |
| `RELOCATION` | Chuyển nơi ở |
| `STUDY` | Đi học |
| `OTHER` | Khác |

**Thang 1–5** (danh mục `HRM_EXIT_SCALE5`, cột Giá trị = 1…5): 1 — Rất không hài lòng · 2 — Không hài lòng · 3 — Bình thường · 4 — Hài lòng · 5 — Rất hài lòng.

---

## 13. Báo cáo "Phân tích nghỉ việc"

**Đường vào:** Nhân sự → **Phân tích nghỉ việc** (hoặc nút Phân tích ở màn danh sách phiếu). Quyền `hrm.exit_interview.view`.

### 13.1 Bộ lọc

| Bộ lọc | Mặc định | Giới hạn |
|---|---|---|
| Từ ngày – Đến ngày (theo **ngày làm việc cuối**) | 01/01 năm nay → hôm nay | Tối đa 3 năm; từ ngày ≤ đến ngày |
| Pháp nhân | Tất cả pháp nhân mình được xem | Chọn pháp nhân không có quyền → bị chặn |
| Nhóm lý do | Mọi nhóm | |

### 13.2 Mỗi con số được tính thế nào?

**Tập dữ liệu gốc:** các hồ sơ nghỉ việc ở trạng thái **Đã duyệt · chờ ngày nghỉ / Đã nghỉ / Đã đóng** có **ngày làm việc cuối trong kỳ** (không tính đơn đang duyệt, bị từ chối, đã rút, đã hủy).

| Ô trên màn | Công thức |
|---|---|
| **Số người nghỉ** | Số hồ sơ trong tập (dòng phụ: số có lý do thuộc nhóm **Tự nguyện**) |
| **Tỷ lệ nghỉ đáng tiếc** | Số hồ sơ có lý do "đáng tiếc" ÷ Số người nghỉ. **≥ 30% tô vàng** |
| **Tỷ lệ trả lời phiếu** | Phiếu **Đã trả lời + Hoàn tất** ÷ (Phiếu đã phát, trừ Đã hủy − Phiếu được Miễn) |
| **Phiếu chưa xong** | Phiếu **Chờ nhân viên điền** (dòng phụ: số từ chối · số miễn) |
| **Lý do nghỉ việc (HR ghi nhận)** | Đếm theo lý do trong danh mục, top 10, kèm % |
| **Lý do chính — nhân viên tự chọn** | Đếm đáp án chỉ tiêu `REASON_PRIMARY` trên phiếu Đã trả lời / Hoàn tất |
| **Mức hài lòng trung bình (1–5)** | Trung bình mỗi chỉ tiêu thang 1–5; **< 3 tô đỏ**; kèm số người trả lời |
| **Sẵn sàng quay lại / giới thiệu** | Số "Có" ÷ số trả lời, mỗi chỉ tiêu Có/Không |
| **Theo nhóm lý do** | Đếm theo nhóm lý do |

**Ví dụ tính.** Kỳ tháng 11 có 10 người nghỉ: 7 tự nguyện, 3 lý do đáng tiếc. 9 phiếu đã phát: 5 Đã trả lời/Hoàn tất, 1 Từ chối, 1 Miễn, 2 Chờ điền.

| Chỉ số | Kết quả |
|---|---|
| Số người nghỉ | 10 (7 tự nguyện) |
| Tỷ lệ nghỉ đáng tiếc | 3 ÷ 10 = **30%** → tô vàng |
| Tỷ lệ trả lời phiếu | 5 ÷ (9 − 1) = **62,5%** |
| Phiếu chưa xong | 2 (1 từ chối · 1 miễn) |

> 💡 Phiếu "Đã trả lời" (HR **chưa** hoàn tất) **đã được tính** vào báo cáo — không cần chờ HR hoàn tất.
> 💡 Báo cáo đọc theo **chỉ tiêu** → phiếu của mẫu `STD` v1, v2 và mẫu `VOL` đều gộp chung, miễn cùng chỉ tiêu.

---

## 14. Trên trang Tổng quan

Khối **"Việc cần làm hôm nay"** có 2 dòng liên quan:

| Dòng | Ai thấy | Bấm vào |
|---|---|---|
| **N phiếu phỏng vấn nghỉ việc chờ bạn điền** (đỏ phần "sắp hết hạn" khi còn ≤ 2 ngày) | Nhân viên có phiếu đang chờ | Phiếu phỏng vấn của tôi |
| **N phiếu phỏng vấn quá hạn chưa điền** | HR có quyền `hrm.exit_interview.view` | Danh sách phiếu, lọc sẵn "Quá hạn chưa điền" |

---

## 15. Thông báo lỗi (để BA đối chiếu khi test)

| Khi | Thông báo |
|---|---|
| Gửi thiếu câu bắt buộc | Câu "…" là bắt buộc. |
| Đáp án không có trong danh sách | Câu "…": lựa chọn không hợp lệ. |
| Có/Không chưa chọn đúng | Câu "…": hãy chọn Có hoặc Không. |
| Nhập chữ vào câu số | Câu "…": cần nhập số. |
| Văn bản quá dài | Câu "…": tối đa 4000 ký tự. |
| Gửi sau hạn | Đã quá hạn điền phiếu — hãy liên hệ Phòng Nhân sự để được gia hạn. |
| Gửi sau khi HR hoàn tất | Phiếu đã khóa, không sửa được nữa. |
| Phiếu rỗng | Phiếu chưa có câu hỏi — hãy liên hệ Phòng Nhân sự. |
| HR hoàn tất phiếu chưa trả lời | Chỉ hoàn tất được phiếu nhân viên đã gửi. |
| HR miễn không ghi lý do | Hãy ghi lý do miễn phỏng vấn. |
| HR gia hạn về quá khứ | Hạn điền mới không thể trước hôm nay. |
| HR thao tác phiếu đã kết thúc | Phiếu đã kết thúc. |
| Nhận xét quá dài | Nhận xét tối đa 2000 ký tự. |
| Hai người cùng sửa | Phiếu vừa được cập nhật (…). Vui lòng tải lại. |
| Mẫu không có câu hỏi / quá 60 câu | Mẫu phải có ít nhất một câu hỏi. / Mẫu tối đa 60 câu hỏi. |
| Câu chọn chưa chọn danh mục | Câu N: hãy chọn danh mục lựa chọn đang dùng. |
| Một chỉ tiêu gắn 2 câu | Chỉ tiêu … đang gắn với nhiều câu hỏi — mỗi chỉ tiêu chỉ gắn một câu hỏi. |
| Trùng mã mẫu | Mã mẫu … đã có. |
| Đổi kiểu chỉ tiêu đã có dữ liệu | Chỉ tiêu đã có dữ liệu trả lời — không đổi được kiểu giá trị. |

---

## 16. Tình huống đặc biệt — hỏi & đáp

**❓ Nhân viên không có tài khoản đăng nhập?**
Phiếu vẫn được phát, email vẫn gửi tới email trên hồ sơ, nhưng **không đăng nhập để điền được**. Nhận biết: chi tiết phiếu ghi *"Không có tài khoản — không tự điền được"*. → HR **Miễn phỏng vấn**, hoặc tạo tài khoản + gắn hồ sơ nhân sự rồi **Gia hạn**.

**❓ HR chọn "Khóa ngay" tài khoản?**
Nhân viên bị khóa ngay → không điền được. Hệ thống **cảnh báo** lúc chọn. Nên dùng "Khóa cuối ngày làm việc cuối" khi cần phỏng vấn.

**❓ HR ghi nhận nghỉ việc LÙI NGÀY (ngày làm việc cuối đã qua)?**
Hạn điền = ngày làm việc cuối → phiếu **quá hạn ngay** khi phát. → HR **Gia hạn** (và lưu ý tài khoản có thể đã khóa) hoặc **Miễn**.

**❓ Không có mẫu nào khớp?**
Phiếu rỗng, **không có email mời**, cột Mẫu ghi "Chưa có mẫu". Tạo mẫu sau đó **không** cập nhật phiếu này → HR **Miễn**. Nên luôn giữ mẫu `STD` "đang dùng" làm mẫu dự phòng.

**❓ Sửa câu hỏi của mẫu, phiếu đang chờ có đổi không?**
Không. Phiếu giữ bộ câu hỏi lúc phát.

**❓ Nhân viên muốn sửa sau khi HR đã hoàn tất?**
Không được — và cũng không xem lại được. Có thể nhắn HR ghi vào **nhận xét nội bộ**.

**❓ Nhân viên lỡ bấm "Từ chối trả lời"?**
Phiếu đã kết thúc, **không mở lại được** (giới hạn hiện tại).

**❓ Nhân viên ở lại (HR hủy nghỉ việc)?**
Phiếu chuyển **Đã hủy**, biến mất khỏi trang của nhân viên, không tính vào báo cáo.

**❓ Trưởng phòng muốn xem nhân viên mình nói gì?**
Không xem được trên hệ thống. HR có thể trao đổi nội dung tổng hợp / ẩn danh theo chính sách công ty.

**❓ Phiếu "Đã trả lời" mà HR chưa hoàn tất có vào báo cáo không?**
Có.

---

## 17. Kịch bản kiểm thử gợi ý

> Dùng **dữ liệu thử**. Cần: 1 nhân viên có tài khoản đã gắn hồ sơ (lý do nghỉ có cờ "Bắt buộc phỏng vấn"), 1 HR có `.view` + `.conduct`, 1 HR chỉ có `.view`, quản lý trực tiếp của nhân viên, 1 người cấu hình.

### Phát phiếu
| # | Kịch bản | Mong đợi |
|---|---|---|
| 1 | HR ghi nhận nghỉ việc, lý do bắt buộc phỏng vấn | Phiếu "Chờ nhân viên điền", mẫu `STD` v1, hạn điền = ngày làm việc cuối; email mời |
| 2 | Lý do **không** bắt buộc phỏng vấn | Không có phiếu |
| 3 | Lý do bắt buộc, HR tắt "Cần phỏng vấn" không ghi lý do | Bị chặn |
| 4 | Tạo mẫu riêng cho pháp nhân A → ghi nhận nghỉ việc người pháp nhân A | Phiếu dùng mẫu riêng, không dùng `STD` |
| 5 | Tắt "Đang dùng" mọi mẫu → ghi nhận nghỉ việc | Phiếu rỗng, "Chưa có mẫu", **không** có email mời |

### Nhân viên điền
| # | Kịch bản | Mong đợi |
|---|---|---|
| 6 | Gửi thiếu câu bắt buộc | Báo đúng câu thiếu, không lưu |
| 7 | Câu Có/Không chọn "Không" | Được tính là đã trả lời |
| 8 | Gửi → sửa → gửi lại | Lưu bản mới; HR nhận email mỗi lần gửi; báo cáo không đếm đôi |
| 9 | Từ chối trả lời (không ghi lý do) | Được; trạng thái "Từ chối trả lời" |
| 10 | HR ghi nhận nghỉ việc **lùi ngày** (ngày làm việc cuối = hôm qua, tài khoản chọn "Khóa cuối ngày" và chưa bị khóa) → nhân viên gửi phiếu | Phiếu có cờ quá hạn; gửi bị chặn, báo liên hệ HR |

### HR xử lý
| # | Kịch bản | Mong đợi |
|---|---|---|
| 11 | Nhắc điền | Email nhắc; số lần nhắc +1 |
| 12 | Gia hạn về ngày hôm qua | Bị chặn |
| 13 | Gia hạn hợp lệ cho phiếu quá hạn | Nhân viên gửi lại được; email báo hạn mới |
| 14 | Hoàn tất khi phiếu đang "Chờ điền" | Không có nút / bị chặn |
| 15 | Hoàn tất phiếu đã trả lời | "Hoàn tất"; nhân viên mở phiếu không còn thấy câu trả lời |
| 16 | Miễn không lý do / có lý do | Chặn / "Miễn phỏng vấn" |
| 17 | Ghi nhận xét nội bộ → đăng nhập nhân viên | Nhân viên không thấy nhận xét |
| 18 | HR chỉ có `.view` mở phiếu | Xem được, **không** có nút xử lý |
| 19 | Quản lý trực tiếp mở danh sách / link phiếu | Không xem được |
| 20 | HR pháp nhân B mở phiếu pháp nhân A | Không xem được |

### Hồ sơ & báo cáo
| # | Kịch bản | Mong đợi |
|---|---|---|
| 21 | Hủy nghỉ việc khi phiếu đang chờ | Phiếu "Đã hủy"; nhân viên không thấy phiếu |
| 22 | Hoàn tất phiếu **trước** ngày làm việc cuối | Hồ sơ **chưa** đóng; qua ngày cuối thì tự đóng |
| 23 | Phiếu còn 2 ngày tới hạn, chưa nhắc lần nào | Job tự gửi 1 email nhắc; lần chạy sau không gửi nữa |
| 24 | Sửa chữ 1 câu của mẫu `STD` | Mẫu lên v2; phiếu cũ vẫn hiện câu cũ; phiếu mới dùng v2 |
| 25 | Gắn chỉ tiêu Thang 1–5 vào câu Văn bản | Bị chặn, báo cần kiểu chọn một hoặc số |
| 26 | Báo cáo với dữ liệu ví dụ mục 13.2 | Ra đúng 30% · 62,5% · 2 phiếu chưa xong |
| 27 | Mở các màn trên điện thoại (375px) | Không bị cuộn ngang cả trang |

---

## 18. Giới hạn hiện tại (chưa làm)

| Nội dung | Ghi chú |
|---|---|
| **Mở lại phiếu** đã kết thúc | Chưa có |
| **HR điền thay** (phỏng vấn trực tiếp rồi nhập) | Cố ý không làm (PO chốt chỉ nhân viên tự điền) |
| **Đổi mẫu cho phiếu đã phát** (VD phiếu rỗng sau khi tạo mẫu) | Chưa có → dùng Miễn |
| **Xuất Excel câu trả lời** | Chưa có |
| Báo cáo lọc theo **đơn vị / phòng ban, chức vụ** | Chưa có — hiện lọc theo pháp nhân, nhóm lý do |
| Hiện **góp ý dạng văn bản** trong báo cáo | Chưa có — xem từng phiếu |
| Điều kiện áp dụng mẫu theo **chức vụ / cấp bậc** | Chưa có — hiện theo pháp nhân, nhóm lý do |
| Thông báo trên chuông (không qua email) | Chưa có |
