# SPEC – Văn thư (E-Office) · v0.2 đã duyệt

Dec 6, 2026 · Thuộc Phase 1 của `PLAN – Văn phòng số (2 phase).md` · Trường form lấy từ BRD AI §8.2

## 0. Quyết định của PO (13/12/2026)

| Câu | Quyết định |
| --- | --- |
| Duyệt SPEC | **Duyệt v0.1**, bắt đầu làm EO-02..08. |
| Q2, Q4 | Không chờ dữ liệu: mã viết tắt đơn vị (theo pháp nhân) và danh mục loại văn bản (mã loại) là **danh mục cấu hình** trong Thiết lập, Hành chính tự nhập. Bộ mẫu thể thức văn bản đi: ngoài phạm vi đợt này. |
| Q5 | **Một lãnh đạo phân công, giao nhiều cấp**: lãnh đạo pháp nhân (`eoffice.incoming_doc.approve`) giao phòng ban chủ trì; Trưởng phòng giao tiếp cho chuyên viên. |
| Q11 | **Ký giấy hoặc ký ở hệ thống khác.** Văn thư tải bản đã ký (scan) lên khi phát hành. Không tích hợp ký số. |
| Câu 4 (sổ) | **Đã chốt (PO 15/12/2026): mỗi pháp nhân có sổ riêng**, như kho VPP. |
| Q8 (văn bản mật) | **Đã chốt (PO 15/12/2026):** cần `eoffice.confidential_doc.view` tại pháp nhân, cộng điều kiện VT-S01. |

## 1. Mục tiêu

Số hóa sổ văn bản đến, văn bản đi và văn bản nội bộ của SHD: vào sổ, phân công, xử lý, soạn dự thảo, duyệt, cấp số,
phát hành, nhắc hạn. Thể thức và cách đánh số theo NĐ 30/2020/NĐ-CP.

## 2. Văn bản đến

### 2.1 Luồng

```
Văn thư vào sổ ──► Chờ phân công ──► Lãnh đạo phân công (chủ trì, phối hợp, hạn) ──► Đang xử lý ──► Hoàn thành
                                                                                       │
                                                                     quá hạn mà chưa xong ──► Quá hạn (vẫn xử lý tiếp được)
```

- Người chủ trì có thể **chuyển lại** cho người phân công, kèm lý do. Văn bản quay về "Chờ phân công".
- Người phân công có thể **đổi phân công** hoặc **gia hạn**. Mọi lần đổi đều ghi lịch sử.
- "Cần tôi xử lý" không phải trạng thái mà là bộ lọc: văn bản mà tôi là chủ trì hoặc phối hợp, chưa Hoàn thành.

### 2.2 Yêu cầu

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| VT-I01 | Form "Vào sổ văn bản đến": Sổ văn bản (mặc định "Sổ văn bản đến"), Số đến (tự cấp theo sổ), Ngày đến (mặc định hôm nay), Loại văn bản, Số ký hiệu, Trích yếu, Cơ quan ban hành, Người ký, Ngày ký, Hạn xử lý, Độ khẩn, Độ mật, Tệp đính kèm | Bắt buộc: Loại, Số ký hiệu, Trích yếu, Cơ quan ban hành, Ngày ký, ít nhất 1 tệp. Số đến tăng liên tục trong sổ và đánh lại từ 1 mỗi năm, không trùng khi hai người vào sổ cùng lúc | Must |
| VT-I02 | Cảnh báo trùng: cùng Số ký hiệu + Cơ quan ban hành đã vào sổ trong năm | Hiện văn bản bị trùng và link mở; văn thư vẫn được vào sổ sau khi xác nhận lần nữa | Must |
| VT-I03 | Phân công: Người chủ trì (1), Người phối hợp (nhiều), Hạn xử lý, Ý kiến chỉ đạo | Chủ trì và phối hợp nhận thông báo; trạng thái chuyển "Đang xử lý" | Must |
| VT-I04 | Xử lý: người chủ trì cập nhật tiến độ, ý kiến, đính kèm kết quả; bấm Hoàn thành | Người phối hợp ghi được ý kiến nhưng không bấm Hoàn thành | Must |
| VT-I05 | Chuyển lại, đổi phân công, gia hạn | Có lịch sử ai, lúc nào, lý do | Must |
| VT-I06 | Sửa thông tin sổ sau khi vào sổ | Chỉ văn thư, có lịch sử giá trị trước/sau; không sửa được Số đến | Should |

## 3. Văn bản đi và văn bản nội bộ

### 3.1 Luồng

```
Chuyên viên tạo dự thảo ──► Người duyệt 1 ──► … ──► Người duyệt n ──► Chờ phát hành ──► Văn thư cấp số, phát hành ──► Đã phát hành
        ▲                         │ trả lại (kèm ý kiến)
        └─────────────────────────┘ ("Dự thảo/trả lại")
```

- Luồng duyệt dùng Workflow engine có sẵn, duyệt **tuần tự** theo thứ tự người soạn chọn.
- Không chọn người duyệt thì dự thảo đi thẳng tới "Chờ phát hành". Hệ thống cảnh báo và bắt xác nhận thêm một lần (BRD BR-VT-07).
- **Ký số nằm ngoài phạm vi** (BRD §5). Người ký ký giấy hoặc ký ở hệ thống khác. Văn thư tải bản đã ký lên khi phát hành (Q11 đã chốt).

### 3.2 Yêu cầu

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| VT-O01 | Form "Tạo dự thảo": Sổ (VBDI hoặc VBNB), Loại văn bản, Trích yếu, Nơi nhận (nội bộ: chọn phòng ban/người; bên ngoài: nhập tên cơ quan), Người ký, Độ khẩn, Độ mật, Nội dung hoặc tệp dự thảo, Người duyệt theo thứ tự | Lưu được ở trạng thái Dự thảo, chưa có số | Must |
| VT-O02 | Gửi duyệt, duyệt, trả lại có ý kiến; người soạn sửa và gửi lại | Mỗi vòng giữ lại phiên bản dự thảo; hai người thao tác cùng lúc thì người sau nhận 409 | Must |
| VT-O03 | Cảnh báo khi không chọn người duyệt | Cần xác nhận lần hai | Must |
| VT-O04 | Cấp số: số tự tăng theo sổ, đánh lại từ 01 mỗi năm; số ký hiệu ghép theo mẫu `{số}/{mã loại}-{mã đơn vị}`, ví dụ `12/QĐ-SHD` | Không trùng, không nhảy số khi hai văn thư cấp cùng lúc; chỉ người có `eoffice.outgoing_doc.manage` | Must |
| VT-O05 | Phát hành: đính kèm bản chính thức (đã ký), ngày ban hành; văn bản nội bộ gửi tới nơi nhận trong hệ thống | Nơi nhận nội bộ nhận thông báo và thấy văn bản. **Không gửi email ra ngoài** (rule 50) | Must |
| VT-O06 | Thu hồi dự thảo khi chưa có người duyệt nào xử lý | Người soạn thu hồi được, trạng thái về Dự thảo | Should |

## 4. Tra cứu, nhắc hạn, độ mật

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| VT-L01 | Danh sách văn bản đến/đi/nội bộ: lọc theo sổ, loại, trạng thái, độ khẩn, cơ quan, khoảng ngày, người xử lý; tìm theo số ký hiệu và trích yếu; ô đếm theo trạng thái | Đọc qua SP, phân trang ở server, giữ bộ lọc khi quay lại | Must |
| VT-L02 | Xem chi tiết: thông tin, tệp (xem trực tiếp bằng EO-M3), lịch sử xử lý | – | Must |
| VT-L03 | Nhắc hạn: trước hạn 1 ngày làm việc và khi quá hạn, gửi người chủ trì và người phân công; tự chuyển trạng thái Quá hạn | Ngày làm việc tính theo Business calendars; không nhắc văn bản đã Hoàn thành | Must |
| VT-L04 | Xuất sổ văn bản ra Excel theo khoảng ngày | Cần `eoffice.incoming_doc.export` / `eoffice.outgoing_doc.export` | Should |
| VT-S01 | Ai xem được văn bản: văn thư của pháp nhân, người phân công, người chủ trì, người phối hợp, người soạn, người duyệt, nơi nhận nội bộ | Người khác không thấy văn bản trong danh sách, chi tiết, tệp, ô đếm | Must |
| VT-S02 | Văn bản có Độ mật khác "Thường": chỉ những người ở VT-S01 **và** có quyền xem mật mới xem được nội dung tệp; danh sách chỉ hiện thông tin sổ | Kiểm thử bằng nhiều vai trò: 0 rò rỉ. Quyền xem mật: `eoffice.confidential_doc.view` (Q8 đã chốt) | Must |

## 5. Mã quyền (đề xuất)

| Mã quyền | Ai |
| --- | --- |
| `eoffice.incoming_doc.view` | Xem văn bản đến mình liên quan |
| `eoffice.incoming_doc.create` / `.edit` | Văn thư vào sổ, sửa sổ |
| `eoffice.incoming_doc.approve` | Lãnh đạo phân công, đổi phân công, gia hạn |
| `eoffice.incoming_doc.export` | Xuất sổ |
| `eoffice.outgoing_doc.view` / `.create` / `.edit` | Soạn và xem dự thảo |
| `eoffice.outgoing_doc.approve` | Người được chọn duyệt |
| `eoffice.outgoing_doc.manage` | Văn thư cấp số, phát hành |
| `eoffice.outgoing_doc.export` | Xuất sổ |
| `eoffice.confidential_doc.view` | Xem nội dung văn bản mật (Q8 đã chốt) |

## 6. Câu hỏi cần SHD xác nhận

1. (Q2) Mã viết tắt đơn vị trong số ký hiệu cho từng pháp nhân.
2. (Q4) Danh sách loại văn bản và mã loại (QĐ, TB, CV, TTr…), bộ mẫu thể thức văn bản đi.
3. (Q5) Ai phân công văn bản đến: một lãnh đạo hay theo lĩnh vực? Có phân công nhiều cấp (Giám đốc → Trưởng phòng → Chuyên viên) không?
4. Mỗi pháp nhân có sổ riêng hay dùng chung một sổ toàn SHD?
5. (Q8) Ai được xem nội dung văn bản Mật / Tối mật?
6. (Q11) Ký số có ở hệ thống nào không? Nếu không, văn thư tải bản scan đã ký lên khi phát hành?
7. Văn bản đi gửi ra ngoài thì gửi bằng gì (bưu điện, email ngoài hệ thống)? Hệ thống chỉ cần ghi nhận "đã gửi" và ngày gửi?

## 6a. Đã làm

| Ticket | Kết quả |
| --- | --- |
| EO-02 (13/12/2026, migration 0210) | Thiết lập Văn phòng số có thêm tab **Sổ văn bản** và **Loại văn bản**. Loại văn bản dùng chung toàn SHD (cần `eoffice.setting.manage` toàn hệ thống), seed 29 loại theo NĐ 30/2020 Phụ lục III; mỗi loại có mã nội bộ không dấu và chữ viết tắt dùng trong số ký hiệu (Công văn, Thư công không có chữ viết tắt → `12/SHD`). Sổ theo pháp nhân, nhóm Đến / Đi / Nội bộ; mỗi nhóm đúng một sổ mặc định (không bỏ mặc định hay ngừng dùng sổ mặc định được, phải đặt sổ khác thay); nhóm và mã sổ không đổi sau khi tạo. Seed 3 sổ mặc định cho mọi pháp nhân đang có; pháp nhân tạo sau dùng nút "Tạo sổ mặc định". Độ khẩn (Thường, Khẩn, Thượng khẩn, Hỏa tốc) và độ mật (Thường, Mật, Tối mật, Tuyệt mật) là giá trị cố định, không có danh mục. Mã viết tắt đơn vị (Q2) đã có ở cài đặt pháp nhân từ EO-01. |
| EO-03 (13/12/2026, migration 0211) | Màn **Văn bản đến** (`/eoffice/incoming`): danh sách đọc qua SP (tìm số ký hiệu / trích yếu / cơ quan / số đến, lọc trạng thái gồm "Quá hạn", năm, sổ; phân trang ở máy chủ; bộ lọc và văn bản đang mở nằm trên URL), vào sổ, chi tiết (thông tin, tệp, lịch sử), sửa sổ. Số đến cấp theo sổ và năm của ngày đến bằng bộ đếm có RowVersion + thử lại; chỉ mục duy nhất (sổ, năm, số) là chốt cuối — test SQL ba người vào sổ cùng lúc nhận 1, 2, 3. Cảnh báo trùng: cùng pháp nhân, cùng năm, số ký hiệu và cơ quan ban hành giống nhau khi bỏ khoảng trắng và hoa/thường (giữ dấu tiếng Việt); hiện văn bản trùng kèm link, phải tích xác nhận mới lưu; máy chủ kiểm lại. Bắt buộc ít nhất 1 tệp (tối đa 20). Sửa sổ: không đổi sổ, số đến; ngày đến phải trong năm của số đến; lịch sử ghi từng trường trước/sau. Ai thấy văn bản: văn thư của pháp nhân (`incoming_doc.create` hoặc `.edit`) và người vào sổ (hàm `fn_EOffice_IncomingDocument_Access`, EO-04 mở rộng thêm người phân công, chủ trì, phối hợp). Độ mật khác "Thường": cần thêm `eoffice.confidential_doc.view` tại pháp nhân mới thấy và mở được tệp; không có thì chỉ thấy thông tin sổ. Hạn xử lý nhập được khi vào sổ (không bắt buộc); "Quá hạn" tính theo ngày giờ Việt Nam, chưa hoàn thành mà hạn trước hôm nay. Giới hạn đã biết: tải tệp mới cần `incoming_doc.create` (người chỉ có `.edit` sửa được thông tin sổ, gỡ tệp, nhưng không thêm tệp). |
| EO-04 (13/12/2026, migration 0212) | **Phân công và xử lý văn bản đến** theo Q5 "một lãnh đạo, giao nhiều cấp". Lãnh đạo pháp nhân (`eoffice.incoming_doc.approve`) phân công văn bản "Chờ phân công": một người chủ trì (bắt buộc), tối đa 30 người phối hợp, hạn xử lý, ý kiến chỉ đạo → văn bản "Đang xử lý". Người chủ trì: giao tiếp (cấp 2..10; hạn cấp dưới không sau hạn văn bản; lượt của mình chuyển "Đã giao tiếp"), chuyển lại (bắt buộc lý do; cấp 1 → văn bản về "Chờ phân công", cấp sau → người giao cho mình nhận lại), cập nhật tiến độ (kèm tệp kết quả, tối đa 20), hoàn thành (bắt buộc ghi kết quả). Người phối hợp: ghi ý kiến. Đổi phân công / gia hạn (bắt buộc lý do): lãnh đạo pháp nhân hoặc người giao lượt đang xử lý. Mỗi văn bản chỉ có một lượt "Đang xử lý" (chỉ mục duy nhất có lọc). Người nhận việc phải là tài khoản đang hoạt động có `incoming_doc.view` tại pháp nhân, không tự giao cho mình, chủ trì không đồng thời là phối hợp. Ai thấy văn bản: thêm lãnh đạo pháp nhân và mọi người từng tham gia (người giao, chủ trì, phối hợp ở bất kỳ lượt nào) — PO 14/12/2026: người đã bị đổi ra vẫn xem được (chỉ xem). Thông báo trong ứng dụng NTF-EO-VB-01..05 (được giao chủ trì, được mời phối hợp, bị chuyển lại, đổi hạn, hoàn thành); văn bản mật không lộ trích yếu trong thông báo. Danh sách có cột "Chủ trì" và bộ lọc "Cần tôi xử lý" (tôi là chủ trì hoặc phối hợp của lượt đang xử lý). Phân công là **giao cho người** (lãnh đạo chọn trưởng phòng), chưa giao cho đơn vị. |
| EO-05 (13/12/2026, migration 0213) | **Dự thảo văn bản đi / nội bộ và duyệt tuần tự** (`/eoffice/outgoing`). Người có `eoffice.outgoing_doc.create` soạn trên sổ "Văn bản đi" hoặc "Văn bản nội bộ": loại văn bản, trích yếu, nội dung (tối đa 4.000 ký tự) và/hoặc tệp (tối đa 20), người ký (tài khoản có quyền xem hoặc duyệt văn bản đi), độ khẩn, độ mật; sổ đi cần nơi nhận ngoài (chữ), sổ nội bộ cần ít nhất 1 người nhận trong hệ thống (tối đa 200). Gửi duyệt: chọn 0..10 người duyệt theo thứ tự (có `outgoing_doc.approve` tại pháp nhân, không phải người soạn); gửi lại thì gợi ý lại danh sách lần trước. Không chọn ai thì phải tích xác nhận (BR-VT-07), văn bản chuyển thẳng "Chờ phát hành". Mỗi lần gửi lưu một ảnh chụp dự thảo (lịch sử phiên bản; ảnh chụp chỉ giữ thông tin tệp, tệp đã gỡ không còn tải được). Người duyệt lần lượt: Duyệt (ý kiến tuỳ chọn) chuyển người kế tiếp, người cuối duyệt → "Chờ phát hành"; Trả lại (bắt buộc lý do) → "Bị trả lại", các bước sau của lần đó huỷ. Người soạn thu hồi được khi chưa ai trong lần gửi đó xử lý. Mỗi văn bản chỉ một người "Đến lượt" (chỉ mục duy nhất có lọc). Ai thấy: người soạn; người duyệt từ khi tới lượt (người chưa tới lượt không thấy); văn thư (`outgoing_doc.manage`) khi đã duyệt xong; người nhận nội bộ khi đã phát hành (EO-06). Độ mật khác "Thường": nội dung và tệp cần `confidential_doc.view` — người soạn luôn xem được dự thảo của mình. Thông báo NTF-EO-VBDI-01..03 (đến lượt duyệt, bị trả lại, đã duyệt xong). Chuỗi duyệt do module tự quản (cố định theo thứ tự người soạn chọn), **không** dùng engine Workflow chung — bước duyệt không cấu hình theo loại văn bản. Phòng ban làm nơi nhận: đã làm theo quyết định PO 14/12/2026 (migration 0218). |
| EO-06 (13/12/2026, migration 0214) | **Cấp số và phát hành** (văn thư, `eoffice.outgoing_doc.manage` tại pháp nhân). Văn bản "Chờ phát hành" nằm trong "Việc chờ tôi" của văn thư. Cấp số và phát hành: chọn ngày ban hành (không sau hôm nay, năm nay hoặc năm trước) và tải 1..10 tệp bản đã ký (Q11: ký giấy hoặc hệ thống khác, không ký số trong ERP). Số đi tự cấp theo sổ và năm của ngày ban hành, đánh lại từ 1 mỗi năm, dùng chung bộ đếm sổ với văn bản đến (không trùng khi nhiều văn thư phát hành cùng lúc). Số ký hiệu theo NĐ 30/2020: `<số>/<viết tắt loại>-<viết tắt đơn vị>`, số dưới 10 thêm 0 đứng trước (01/QĐ-SHD); loại không có chữ viết tắt → `<số>/<đơn vị>`. Pháp nhân chưa khai báo chữ viết tắt đơn vị thì không phát hành được (báo chỉ chỗ khai báo). Văn thư trả lại người soạn (bắt buộc lý do) → "Bị trả lại". Đã phát hành: không sửa, không thu hồi; người nhận nội bộ thấy văn bản; thông báo NTF-EO-VBDI-04 tới người nhận nội bộ và người soạn. Bản đã ký xem theo cùng quyền xem nội dung (độ mật). PO 14/12/2026: văn bản đã phát hành không huỷ, không thu hồi — ban hành văn bản thay thế. Cấp số trước rồi tải bản ký sau: đã làm theo quyết định PO 14/12/2026 (migration 0220). |
| EO-07 (13/12/2026, migration 0215) | **Tra cứu, ô đếm, xuất sổ.** Danh sách văn bản đến và đi: nút "Bộ lọc" (loại văn bản, độ khẩn, khoảng ngày) nêu số bộ lọc đang bật, nội dung trong tooltip, có "Xoá bộ lọc" (18/12/2026: bỏ chip vì đè lên nút của lưới); bộ lọc nằm trên URL (giữ khi quay lại). Văn bản đi lọc theo ngày ban hành nếu đã phát hành, ngày tạo dự thảo nếu chưa. Ô đếm theo trạng thái hiện ngay trong ô chọn trạng thái ("Chờ phân công (3)"), cùng bộ lọc với danh sách; Quá hạn đếm chồng lên trạng thái gốc; chỉ đếm văn bản người dùng được thấy (VT-S01). Xuất sổ ra Excel (VT-L04): chọn sổ và khoảng ngày (mặc định 01/01 → hôm nay, tối đa 366 ngày); sổ đến theo ngày đến, sổ đi / nội bộ gồm văn bản đã phát hành theo ngày ban hành, thứ tự theo số. Cần `eoffice.incoming_doc.export` / `eoffice.outgoing_doc.export` tại pháp nhân của sổ (độc lập với quyền văn thư); tệp chỉ gồm văn bản người xuất được thấy. Văn bản đến lọc thêm theo **người xử lý** và **cơ quan ban hành** (18/12/2026, migration 0221). Người xử lý = chủ trì hoặc phối hợp của lượt đang xử lý hoặc lượt đã hoàn thành; người đã giao tiếp, chuyển lại không tính. Danh sách người chỉ gồm người xử lý các văn bản mình thấy được. VT-L02, VT-S01, VT-S02 đã đáp ứng ở EO-03..06. |
| EO-08 (13/12/2026, migration 0216) | **Nhắc hạn văn bản đến** (VT-L03). Job nền (mặc định 5 phút/lần, tắt bằng `EOffice:DocumentDueReminder:Enabled=false`) xét văn bản Đang xử lý có hạn: "Sắp đến hạn" (NTF-EO-VB-06) từ ngày làm việc liền trước hạn theo lịch làm việc của pháp nhân (Business calendars; mặc định Thứ Hai–Thứ Bảy); "Quá hạn" (NTF-EO-VB-07) từ ngày sau hạn. Người nhận: người chủ trì và người phân công của lượt đang xử lý. Mỗi (văn bản, loại, hạn) nhắc một lần; đổi hạn thì hạn mới được nhắc lại; nhiều instance chạy song song không nhắc trùng (chỉ mục duy nhất). Không nhắc văn bản đã hoàn thành, chưa phân công, hoặc quá hạn hơn 30 ngày (bật job lần đầu không nhắc dồn). "Quá hạn" không lưu thành trạng thái: danh sách, chi tiết, ô đếm tự tính từ hạn < hôm nay. Văn bản mật: thông báo không lộ trích yếu. PO 14/12/2026: nhắc quá hạn một lần là đủ. PO 14/12/2026: văn bản chưa phân công không nhắc. |
| Phòng ban nơi nhận (14/12/2026, migration 0218) | **PO 14/12/2026: nơi nhận nội bộ chọn được cả phòng ban.** Form dự thảo có thêm "Phòng ban nhận" (tối đa 50, phòng ban đang hoạt động của pháp nhân; chọn phòng cha thì gồm cả phòng con). Văn bản nội bộ cần ít nhất một người nhận hoặc một phòng ban nhận. Khi văn thư phát hành, mọi người đang hoạt động thuộc phòng ban (theo phân công công tác chính tại ngày ban hành) và có `eoffice.outgoing_doc.view` tại pháp nhân được thêm thành người nhận, nhận thông báo và xem được văn bản; người vào phòng sau ngày phát hành không tự nhận. Chi tiết văn bản đã phát hành hiện số người nhận qua từng phòng ban. |
| Cấp số trước (14/12/2026, migration 0220) | **PO 14/12/2026: văn thư cấp số trước, tải bản đã ký sau.** Hộp thoại "Cấp số" có hai nút: "Chỉ cấp số" (không cần bản ký) và "Cấp số và phát hành" (cần bản ký, như cũ). Chỉ cấp số → trạng thái mới "Đã cấp số": đã có số / ký hiệu / ngày ban hành, số đã chiếm trong sổ (sổ đăng ký và tệp xuất ghi "Đã cấp số, chưa phát hành"), chưa ai nhận, chưa gửi thông báo, không trả lại người soạn được nữa. Văn thư bấm "Phát hành", tải bản ký lên: số và ngày ban hành giữ nguyên, người nhận (gồm người của phòng ban nơi nhận tại ngày ban hành) nhận văn bản và thông báo. "Việc chờ tôi" và ô Tổng quan của văn thư gồm cả văn bản Đã cấp số. |

## 7. Ticket

Ánh xạ sang PLAN §2.3: EO-02 (thiết lập sổ, loại, độ khẩn, độ mật), EO-03 (VT-I01, I02), EO-04 (VT-I03..I06),
EO-05 (VT-O01..O03, O06), EO-06 (VT-O04, O05), EO-07 (VT-L01, L02, L04, VT-S01, S02), EO-08 (VT-L03).


## Quyết định PO 14/12/2026

- Nhắc quá hạn văn bản đến: **một lần là đủ** (giữ như EO-08; văn bản quá hạn vẫn hiện ở ô "Văn bản đến quá hạn" của Tổng quan).
- Nơi nhận nội bộ: **thêm chọn phòng ban** (đã làm, migration 0218).
- Văn bản đi đã phát hành: **không hủy, không thu hồi**; muốn sửa thì ban hành văn bản khác thay thế, số đã cấp giữ nguyên trong sổ.
- Đặt xe (EO-12): **tiếp tục tạm dừng**.

## Quyết định PO 14/12/2026 (bổ sung)

- Cấp số văn bản đi: **cấp số trước, tải bản ký sau** (đã làm, migration 0220).
- Văn bản đến chưa phân công: **không nhắc** (lãnh đạo đã thấy ô "chờ phân công" ở Tổng quan).
- Người đã bị đổi ra khỏi phân công văn bản đến: **vẫn xem được** (chỉ xem, không sửa) — giữ như hiện nay.
- Báo cáo cấp phát VPP: **theo đơn giá lúc cấp** (SPEC – Hành chính, migration 0219).

## Quyết định PO 15/12/2026

- Sổ văn bản: **mỗi pháp nhân sổ riêng**, số đánh riêng (giữ như hiện nay).
- Văn bản mật (Q8): **giữ như hiện nay** — phải tham gia xử lý và có `eoffice.confidential_doc.view` tại pháp nhân mới mở được tệp.
