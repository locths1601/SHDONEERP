# BRD – AI Agent Văn phòng số SHD ERP

Dec 6, 2026 · @My Name Le Qui Loc

## 1. Thông tin tài liệu

Bản này là dự thảo v0.1 để SHD góp ý; các ô "Cần xác nhận" sẽ chốt trong buổi review đầu tiên.

| Mục | Nội dung |
| --- | --- |
| Mã tài liệu | BRD-SHD-VPS-AI-01 |
| Phiên bản | 0.1 – Dự thảo |
| Sản phẩm | SHD ERP – phân hệ Văn phòng số (Digital Office) |
| Hạng mục | AI Agent hỗ trợ vận hành Văn phòng số |
| Bên cung cấp | Công ty CP Phần mềm Hợp nhất ONEHR |
| Khách hàng | SHD (tên pháp nhân đầy đủ: cần xác nhận) |
| Người duyệt phía SHD | Cần xác nhận |
| Người duyệt phía ONEHR | Cần xác nhận |

**Lịch sử phiên bản**

| Phiên bản | Ngày | Nội dung thay đổi | Người thực hiện |
| --- | --- | --- | --- |
| 0.1 | 06/12/2026 | Khởi tạo bản nháp | ONEHR |

## 2. Tóm tắt điều hành

SHD cần một AI Agent (tạm gọi **Trợ lý Văn phòng số SHD**) tích hợp trong phân hệ Văn phòng số của SHD ERP, làm thay các thao tác lặp lại để nhân viên nói yêu cầu bằng tiếng Việt thay vì điền form. Agent chạy theo nguyên tắc "đối chiếu danh mục, hiện rõ sẽ thêm/sửa/xóa gì, người dùng xác nhận mới lưu", và chỉ đọc dữ liệu trong phạm vi quyền của người đang dùng.

Giá trị chính cho SHD:

- **Văn thư:** đọc bản scan/PDF văn bản đến, tự điền form vào sổ, đề xuất người chủ trì và hạn xử lý; soạn dự thảo văn bản đi theo mẫu; nhắc văn bản sắp đến hạn hoặc quá hạn.
- **Lịch họp:** đặt họp bằng một câu lệnh, tự tìm phòng trống và giờ trống của người dự, soạn chương trình họp.
- **Hành chính:** lập phiếu đặt xe và đề nghị văn phòng phẩm từ câu lệnh, kiểm tra tồn kho trước khi đề nghị.
- **Tài liệu, Danh bạ, Bảng tin:** hỏi đáp quy chế và biểu mẫu nội bộ, tìm người, soạn nháp bài đăng.

Nguyên tắc bất biến: Agent **không bao giờ** tự ký số, tự cấp số/phát hành văn bản, tự gửi ra bên ngoài, tự xóa dữ liệu hay đọc văn bản vượt quyền của người đang hỏi. Mọi thao tác ghi dữ liệu đều cần người dùng bấm xác nhận.

## 3. Bối cảnh và vấn đề nghiệp vụ

SHD xây dựng SHD ERP, trong đó phân hệ Văn phòng số gồm 8 chức năng: Tổng quan, Bảng tin, Văn thư, Lịch họp, Tài liệu, Hành chính, Danh bạ, Thiết lập. Các chức năng này số hóa quy trình, nhưng nếu chỉ có form thì người dùng vẫn phải tự nhập tay từng trường và tự theo dõi hạn xử lý.

Các vấn đề dưới đây là giả thuyết của BA, cần SHD xác nhận trong buổi khảo sát:

| # | Vấn đề | Hệ quả |
| --- | --- | --- |
| P1 | Văn thư gõ lại thủ công 10 trường thông tin của mỗi văn bản đến (số ký hiệu, trích yếu, cơ quan ban hành, ngày ký, hạn xử lý…) | Mất thời gian, sai sót số ký hiệu và ngày |
| P2 | Văn bản đến nằm ở trạng thái "Chờ phân công" vì lãnh đạo chưa kịp đọc để chọn người chủ trì | Chậm xử lý, phát sinh văn bản quá hạn |
| P3 | Chuyên viên soạn văn bản đi chưa đúng thể thức, phải trả lại nhiều lần | Kéo dài vòng duyệt |
| P4 | Đặt họp phải dò tay lịch phòng và lịch người dự | Trùng lịch, đặt nhầm phòng |
| P5 | Nhân viên không tìm được quy chế hoặc biểu mẫu trong kho tài liệu | Hỏi lặp lại bộ phận Hành chính, Nhân sự |
| P6 | Phiếu đặt xe và đề nghị văn phòng phẩm điền thiếu thông tin hoặc đề nghị mặt hàng hết tồn | Hành chính phải liên hệ lại |

## 4. Mục tiêu và chỉ số đo lường thành công

Mục tiêu: giảm ít nhất 50% thời gian thao tác cho các nghiệp vụ văn phòng lặp lại trong 3 tháng đầu sau khi đưa vào vận hành, và không để xảy ra thao tác nào chưa được người dùng xác nhận. Đường cơ sở (baseline) sẽ đo trong 2 tuần trước khi bật Agent; các con số mục tiêu dưới đây là đề xuất, chờ SHD chốt.

| Mã | Chỉ số | Cách đo | Mục tiêu đề xuất |
| --- | --- | --- | --- |
| KPI-01 | Thời gian vào sổ 1 văn bản đến | Từ lúc tải tệp đến lúc bấm "Vào sổ" | Giảm ≥ 60% so với baseline |
| KPI-02 | Độ chính xác trích xuất trường bắt buộc (số ký hiệu, trích yếu, cơ quan ban hành) | Số trường văn thư không phải sửa / tổng số trường | ≥ 95% |
| KPI-03 | Thời gian văn bản đến ở trạng thái "Chờ phân công" | Trung vị theo giờ làm việc | ≤ 4 giờ |
| KPI-04 | Tỷ lệ văn bản quá hạn | Số văn bản "Quá hạn" / tổng văn bản có hạn xử lý | Giảm ≥ 50% |
| KPI-05 | Số lần trả lại dự thảo văn bản đi | Trung bình mỗi văn bản | Giảm ≥ 30% |
| KPI-06 | Mức độ sử dụng | Số người dùng có ít nhất 1 lệnh/tuần / tổng người dùng | ≥ 60% sau 3 tháng |
| KPI-07 | An toàn thao tác | Số thao tác ghi dữ liệu không có xác nhận của người dùng | 0 |
| KPI-08 | Hài lòng người dùng | Khảo sát 1–5 sao sau mỗi phiên | ≥ 4,0 |

## 5. Phạm vi

Giai đoạn 1 tập trung vào Văn thư, Lịch họp và Hành chính, vì đây là các luồng nhập liệu nhiều nhất. Các tab còn lại vào giai đoạn 2.

| Tab Văn phòng số | Agent làm gì | Giai đoạn |
| --- | --- | --- |
| Văn thư | Đọc văn bản đến, điền form vào sổ, đề xuất chủ trì và hạn xử lý, soạn dự thảo văn bản đi, nhắc hạn | 1 |
| Lịch họp | Đặt họp bằng câu lệnh, tìm phòng và giờ trống, soạn chương trình họp, nhắc họp | 1 |
| Hành chính | Lập phiếu đặt xe, lập đề nghị văn phòng phẩm, tra tồn kho | 1 |
| Tổng quan | Tóm tắt việc trong ngày của người dùng (họp, văn bản cần xử lý, thông báo chưa xác nhận) | 1 |
| Tài liệu | Hỏi đáp trên quy chế, biểu mẫu, tài liệu đào tạo; tìm và gợi ý biểu mẫu | 2 |
| Danh bạ | Tìm người theo tên, chức danh, phòng ban | 2 |
| Bảng tin | Soạn nháp bài đăng, thông báo, sự kiện | 2 |
| Thiết lập | Hướng dẫn quản trị viên cấu hình; kiểm tra cấu hình thiếu (chỉ đọc) | 2 |

**Ngoài phạm vi**

- Ký số, cấp số và phát hành văn bản. Agent chỉ chuẩn bị, người có thẩm quyền thực hiện.
- Gửi văn bản, email hay tin nhắn ra ngoài SHD.
- Các phân hệ khác của SHD ERP (ví dụ Công việc, Quy trình, Ký số): Agent chỉ dẫn link sang, không thao tác.
- Khảo sát cảm xúc và gửi lời cảm ơn/vinh danh thay người dùng.
- Ghi âm cuộc họp và tự lập biên bản họp (đánh giá lại ở giai đoạn 3).
- Thay đổi cấu hình trong tab Thiết lập.

## 6. Các bên liên quan và vai trò người dùng

Agent luôn chạy với đúng quyền của người đang dùng; bảng dưới mô tả mỗi vai trò dùng Agent vào việc gì. Tên người cụ thể phía SHD cần xác nhận.

| Vai trò | Trách nhiệm trong Văn phòng số | Agent hỗ trợ |
| --- | --- | --- |
| Ban Giám đốc SHD | Phân công văn bản đến, duyệt và ký văn bản đi | Tóm tắt văn bản, đề xuất người chủ trì, nhắc việc chờ duyệt |
| Văn thư | Vào sổ văn bản đến, cấp số và phát hành văn bản đi | Trích xuất thông tin từ bản scan, kiểm tra trùng số ký hiệu |
| Trưởng phòng | Duyệt dự thảo, giao xử lý trong phòng | Tóm tắt văn bản, rà thể thức dự thảo |
| Chuyên viên | Xử lý văn bản, soạn dự thảo, đặt họp, đặt xe, đề nghị VPP | Soạn nháp, đặt lịch, lập phiếu |
| Hành chính | Quản lý phòng họp, điều xe, cấp phát VPP, quản lý kho | Tổng hợp phiếu chờ, cảnh báo hết tồn kho |
| Truyền thông nội bộ | Đăng và duyệt bài Bảng tin | Soạn nháp bài |
| Quản trị hệ thống SHD | Cấu hình Thiết lập, phân quyền | Kiểm tra cấu hình thiếu, hướng dẫn thao tác |
| ONEHR | Phân tích, phát triển, triển khai, hỗ trợ | Theo dõi log, chất lượng câu trả lời |

**RACI cho các quyết định chính**

| Hạng mục | SHD – Ban Giám đốc | SHD – Quản trị hệ thống | ONEHR – BA | ONEHR – Phát triển |
| --- | --- | --- | --- | --- |
| Duyệt BRD và phạm vi | A | C | R | C |
| Ma trận quyền tự chủ của Agent | A | R | R | C |
| Cấu hình, dữ liệu mẫu, biểu mẫu | I | A/R | C | C |
| Phát triển và kiểm thử | I | C | C | A/R |
| Nghiệm thu UAT | A | R | R | C |

## 7. Mô hình vận hành TO-BE

Mọi yêu cầu đi qua hai điểm kiểm soát: Agent từ chối việc thuộc mức cấm, và SHD ERP chỉ lưu khi người dùng xác nhận. Sau đó luồng duyệt, ký, phát hành vẫn do con người làm như hiện nay.

&#91;embedded content: Luồng TO-BE · 2 điểm kiểm soát, 1 vòng sửa\]

Nhánh "không" ở bước xác nhận quay lại để người dùng sửa tiếp hoặc hủy; hủy thì không có gì được ghi.

**Ví dụ: vào sổ một công văn đến**

1. Văn thư kéo bản scan công văn vào khung chat hoặc bấm "Điền bằng AI" trong form "Vào sổ văn bản đến".
2. Agent đọc tệp, điền sẵn Số ký hiệu, Trích yếu, Cơ quan ban hành, Người ký, Ngày ký, Hạn xử lý, Độ khẩn, và báo nếu trùng số đã vào sổ.
3. Văn thư sửa trường được đánh dấu rồi bấm "Vào sổ"; văn bản chuyển sang "Chờ phân công".
4. Lãnh đạo thấy bản tóm tắt và đề xuất người chủ trì, hạn xử lý; chấp nhận hoặc sửa rồi xác nhận.
5. Agent nhắc người chủ trì trước hạn 1 ngày làm việc và khi quá hạn.

## 8. Yêu cầu nghiệp vụ chi tiết

Có 35 yêu cầu, trong đó 18 yêu cầu Must thuộc giai đoạn 1. Mức ưu tiên theo MoSCoW (Must / Should / Could). Các trường dữ liệu là đặc tả form của phân hệ Văn phòng số trong SHD ERP; Agent điền sẵn vào chính các form này chứ không tạo luồng riêng.

### 8.1 Yêu cầu chung

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| BR-CH-01 | Agent chạy trong khung trợ lý AI của SHD ERP và trong từng form của Văn phòng số (nút "Điền bằng AI") | Mở được từ mọi tab Văn phòng số; biết người dùng đang ở tab nào | Must |
| BR-CH-02 | Trước mọi thao tác ghi, hiển thị thẻ xác nhận: sẽ tạo/sửa gì, ở đâu, giá trị từng trường | Không có bản ghi nào được lưu khi người dùng chưa bấm xác nhận | Must |
| BR-CH-03 | Trường nào Agent không chắc chắn thì đánh dấu vàng và hỏi lại, không tự đoán | Mọi trường bắt buộc có độ tin cậy dưới ngưỡng đều hiện cảnh báo | Must |
| BR-CH-04 | Tiếng Việt là ngôn ngữ chính; hiểu câu lệnh không dấu và viết tắt phổ biến (VB, CV, QĐ, P.KD) | Bộ 100 câu lệnh mẫu của SHD đạt ≥ 90% hiểu đúng ý định | Must |
| BR-CH-05 | Mọi câu trả lời và thao tác có link mở đến bản ghi gốc | 100% kết quả tra cứu có link | Should |

### 8.2 Văn thư

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| BR-VT-01 | Nhận tệp văn bản đến (PDF, ảnh scan, Word) và điền sẵn form "Vào sổ văn bản đến": Loại văn bản, Số ký hiệu, Trích yếu, Cơ quan ban hành, Người ký, Ngày ký, Hạn xử lý, Độ khẩn, Độ mật; đính kèm tệp gốc | Đạt KPI-02; Ngày đến mặc định là ngày nhận; Sổ văn bản mặc định là "Sổ văn bản đến"; văn thư vẫn là người bấm "Vào sổ" | Must |
| BR-VT-02 | Cảnh báo trùng khi cùng Số ký hiệu và Cơ quan ban hành đã vào sổ trong năm | Phát hiện 100% trường hợp trùng trong bộ kiểm thử | Must |
| BR-VT-03 | Tóm tắt văn bản đến 3–5 dòng: nội dung chính, việc phải làm, mốc hạn | Lãnh đạo đánh giá đúng ý ≥ 90% trên mẫu 50 văn bản | Must |
| BR-VT-04 | Đề xuất phân công cho văn bản "Chờ phân công": người chủ trì, phối hợp, hạn xử lý, kèm lý do (văn bản tương tự trước đây, chức năng phòng ban) | Người phân công chấp nhận nguyên đề xuất ≥ 70% sau 1 tháng | Must |
| BR-VT-05 | Soạn dự thảo văn bản đi/nội bộ từ câu lệnh: Loại, Trích yếu, Nơi nhận, Người ký, Độ khẩn, Độ mật, Nội dung, Người duyệt theo thứ tự; dùng mẫu thể thức của SHD | Lưu qua "Tạo dự thảo" sau xác nhận; trạng thái là Dự thảo, chưa có số | Must |
| BR-VT-06 | Rà dự thảo: thể thức theo NĐ 30/2020/NĐ-CP, chính tả, thiếu "Lưu VT" ở nơi nhận, trích yếu không khớp nội dung | Danh sách lỗi hiện trước khi gửi duyệt; người soạn tự sửa | Should |
| BR-VT-07 | Nhắc khi người soạn không chọn người duyệt (văn bản sẽ chuyển thẳng văn thư cấp số, phát hành) | Hiện cảnh báo và cần xác nhận thêm một lần | Should |
| BR-VT-08 | Nhắc hạn: trước hạn 1 ngày làm việc và khi quá hạn, gửi thông báo cho người chủ trì và người phân công | Đúng người, đúng thời điểm; không nhắc văn bản đã Hoàn thành | Must |
| BR-VT-09 | Tra cứu bằng câu tự nhiên, ví dụ "công văn BHXH tháng 10 chưa xong" | Kết quả chỉ gồm văn bản người hỏi có quyền xem | Should |
| BR-VT-10 | Văn bản có Độ mật khác "Thường": Agent không đọc nội dung tệp, chỉ làm việc với thông tin sổ (trừ khi SHD cho phép bằng văn bản) | Kiểm thử: không có nội dung văn bản mật nào đi vào mô hình AI | Must |

### 8.3 Lịch họp

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| BR-LH-01 | Đặt họp từ câu lệnh, điền form "Đặt lịch họp": Tiêu đề, Ngày, Bắt đầu, Kết thúc, Phòng họp công ty hoặc Online/nơi khác, Link họp, Thành phần tham dự, Chủ trì, Khách mời bên ngoài, Nội dung/chương trình, Riêng tư, Lặp lại | Câu lệnh "họp giao ban P.KD 9h thứ Hai, 1 tiếng" tạo đúng lịch sau xác nhận | Must |
| BR-LH-02 | Chọn phòng: sức chứa ≥ số người dự, phòng trống, trong khung giờ cho phép ở Thiết lập (mặc định 7h–20h) | Không bao giờ đề xuất phòng đã có lịch | Must |
| BR-LH-03 | Kiểm tra trùng lịch người dự; nếu trùng, đề xuất tối đa 3 khung giờ chung gần nhất | Đề xuất không trùng người dự bắt buộc | Must |
| BR-LH-04 | Lịch có bật "Riêng tư": Agent chỉ trả lời người khác là "bận" | Không lộ tiêu đề, nội dung | Must |
| BR-LH-05 | Soạn chương trình họp từ ghi chú hoặc văn bản liên quan | Người dùng sửa được trước khi lưu | Should |
| BR-LH-06 | Đổi hoặc hủy lịch theo câu lệnh, chỉ với lịch do chính người dùng tổ chức | Có xác nhận; người dự nhận thông báo thay đổi | Should |
| BR-LH-07 | Nhắc họp và nhắc điểm danh (mở từ 30 phút trước giờ họp) | Thông báo đúng giờ | Could |

### 8.4 Hành chính

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| BR-HC-01 | Lập phiếu "Đặt xe công tác" từ câu lệnh: Mục đích, Điểm đón (mặc định Văn phòng công ty), Điểm đến, Thời gian đi, Thời gian về, Số người đi, Người đi cùng/ghi chú | Phiếu gửi đến Hành chính sau xác nhận; Agent không tự điều xe | Must |
| BR-HC-02 | Gợi ý cho Hành chính xe phù hợp theo số chỗ và lịch xe 30 ngày | Gợi ý không trùng chuyến đã duyệt | Should |
| BR-HC-03 | Lập đề nghị văn phòng phẩm từ câu lệnh, khớp đúng mặt hàng trong danh mục (tên, đơn vị tính, đơn giá), kiểm tra tồn kho | Cảnh báo khi số lượng vượt tồn; mặt hàng ngoài danh mục thì hỏi lại, không tự tạo | Must |
| BR-HC-04 | Tóm tắt cho Hành chính: phiếu chờ điều xe, đề nghị chờ cấp phát, mặt hàng dưới mức tồn tối thiểu | Số liệu khớp màn hình Hành chính | Should |

### 8.5 Tổng quan

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| BR-TQ-01 | Bản tin đầu ngày của từng người: cuộc họp hôm nay, văn bản cần xử lý, thông báo chưa xác nhận, phiếu chờ duyệt | Số liệu khớp các ô đếm trên trang Tổng quan | Must |
| BR-TQ-02 | Trả lời "tôi cần làm gì trước?" bằng danh sách xếp theo hạn và độ khẩn | Việc Khẩn và gần hạn đứng đầu | Should |

### 8.6 Tài liệu, Danh bạ, Bảng tin (giai đoạn 2)

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| BR-TL-01 | Hỏi đáp trên quy chế, biểu mẫu, tài liệu đào tạo, luôn trích tên tài liệu và vị trí đoạn | Không tìm thấy thì nói rõ là không có, không tự bịa | Must |
| BR-TL-02 | Chỉ dùng phiên bản mới nhất của tài liệu và chỉ thư mục người hỏi có quyền | Kiểm thử phân quyền đạt 100% | Must |
| BR-TL-03 | Tìm và gửi link tải biểu mẫu, ví dụ "mẫu đề nghị thanh toán" | Trả đúng biểu mẫu trong top 3 | Should |
| BR-DB-01 | Tìm người theo tên, chức danh, phòng ban | Tôn trọng thiết lập "Hiện số điện thoại trong danh bạ" | Should |
| BR-BT-01 | Soạn nháp bài Bảng tin (Thông báo, Tin tức, Sự kiện, Vinh danh) | Agent không tự đăng; bài đi qua bước duyệt nếu Thiết lập bật | Could |

### 8.7 Thiết lập (giai đoạn 2, chỉ quản trị viên)

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| BR-TLP-01 | Rà cấu hình còn thiếu hoặc còn mặc định: mã viết tắt đơn vị, phòng họp, xe công, danh mục VPP, sổ văn bản | Báo cáo chỉ đọc; không sửa cấu hình | Should |
| BR-TLP-02 | Hướng dẫn từng bước cấu hình khi quản trị viên hỏi | Link đúng màn hình cần thao tác | Could |

## 9. Ma trận mức tự chủ của AI Agent

Agent chỉ được tự làm việc đọc và nhắc việc; mọi thao tác ghi đều cần người dùng xác nhận, và một số việc bị cấm hẳn. Ma trận này là điều kiện nghiệm thu bắt buộc.

| Mức | Ý nghĩa | Áp dụng cho |
| --- | --- | --- |
| M0 – Tự làm, chỉ đọc | Trả lời, tra cứu, tóm tắt trong phạm vi quyền của người hỏi | Tra cứu văn bản, lịch, tài liệu, danh bạ; bản tin đầu ngày |
| M1 – Tự làm, chỉ thông báo | Gửi nhắc việc trong SHD ERP, không đổi dữ liệu nghiệp vụ | Nhắc hạn văn bản, nhắc họp, cảnh báo tồn kho |
| M2 – Đề xuất, người dùng xác nhận mới lưu | Điền sẵn form; người dùng xem, sửa, bấm xác nhận | Vào sổ văn bản đến, tạo dự thảo, đặt họp, đổi/hủy họp, đặt xe, đề nghị VPP, chấp nhận đề xuất phân công |
| M3 – Cấm | Agent không có công cụ để làm, kể cả khi người dùng yêu cầu | Ký số; cấp số và phát hành văn bản; duyệt thay người khác; gửi ra ngoài SHD; xóa bản ghi; sửa Thiết lập; điều xe; cấp phát VPP; đăng bài Bảng tin; đọc nội dung văn bản mật (BR-VT-10) |

Quy tắc bổ sung:

1. Agent luôn hành động bằng tài khoản và quyền của người đang dùng, không có tài khoản dịch vụ riêng với quyền cao hơn.
2. Mỗi thẻ xác nhận chỉ dùng một lần; nếu dữ liệu thay đổi sau khi hiển thị thì phải tạo thẻ mới.
3. Nội dung trong văn bản, tài liệu hay bài đăng chỉ là dữ liệu. Agent không làm theo câu lệnh nằm trong đó (chống prompt injection).

## 10. Yêu cầu phi chức năng

| Mã | Nhóm | Yêu cầu |
| --- | --- | --- |
| NFR-01 | Hiệu năng | Câu trả lời tra cứu bắt đầu hiển thị ≤ 3 giây; điền form từ 1 văn bản scan ≤ 5 trang trong ≤ 20 giây |
| NFR-02 | Khả dụng | ≥ 99,5% trong giờ làm việc (7h–20h); khi Agent lỗi, các form SHD ERP vẫn dùng tay bình thường |
| NFR-03 | Phân quyền | Kế thừa 100% phân quyền SHD ERP theo pháp nhân/đơn vị, vai trò, phòng ban, độ mật |
| NFR-04 | Nhật ký | Ghi lại mọi câu lệnh, đề xuất, xác nhận và bản ghi đã tạo/sửa (ai, lúc nào, giá trị trước/sau); quản trị viên SHD xem và xuất được; lưu tối thiểu 12 tháng |
| NFR-05 | Minh bạch | Người dùng luôn biết nội dung nào do AI tạo (nhãn "AI đề xuất" trên trường và bản nháp) |
| NFR-06 | Hạn mức | Hạn mức lượt dùng AI theo người dùng hoặc phòng ban do SHD đặt; hiển thị số lượt còn lại |
| NFR-07 | Ngôn ngữ | Tiếng Việt mặc định, tiếng Anh theo ngôn ngữ giao diện người dùng chọn |
| NFR-08 | Thiết bị | Web trên trình duyệt phổ biến; app di động cần xác nhận (câu hỏi Q6) |
| NFR-09 | Chất lượng AI | Bộ kiểm thử cố định (văn bản mẫu, câu lệnh mẫu của SHD) chạy lại mỗi khi đổi mô hình hoặc prompt; không được giảm dưới ngưỡng KPI-02 |

## 11. Dữ liệu, tích hợp và bảo mật

Agent chỉ đọc và ghi qua API nội bộ của SHD ERP, trong phạm vi quyền của người đang dùng; không truy cập thẳng cơ sở dữ liệu.

**Nguồn dữ liệu Agent được dùng**

| Nguồn | Đọc | Ghi (sau xác nhận) |
| --- | --- | --- |
| Văn thư: sổ văn bản, tệp đính kèm, trạng thái, phân công | Có (trừ nội dung văn bản mật) | Vào sổ văn bản đến, tạo dự thảo, ghi phân công do lãnh đạo chấp nhận |
| Lịch họp, phòng họp | Có | Tạo, đổi, hủy lịch của chính người dùng |
| Hành chính: xe, lịch xe, danh mục và tồn kho VPP | Có | Phiếu đặt xe, đề nghị VPP |
| Tài liệu | Có, theo quyền thư mục | Không |
| Danh bạ, cơ cấu tổ chức | Có, theo thiết lập hiển thị | Không |
| Thiết lập | Chỉ quản trị viên | Không |

**Bảo vệ dữ liệu cá nhân.** Danh bạ, lịch họp và văn bản có dữ liệu cá nhân của nhân viên SHD. Việc xử lý phải tuân thủ Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 và Nghị định 356/2025/NĐ-CP (cùng hiệu lực từ 01/01/2026), và chế tài theo Nghị định 330/2026/NĐ-CP. Pháp chế hai bên cần xác nhận các điểm sau:

- Vai trò các bên: SHD là bên kiểm soát dữ liệu, ONEHR là bên xử lý; phụ lục xử lý dữ liệu kèm hợp đồng.
- Nơi đặt mô hình AI và việc chuyển dữ liệu ra nước ngoài (nếu dùng mô hình của nhà cung cấp quốc tế).
- Nhà cung cấp mô hình không được dùng dữ liệu SHD để huấn luyện; không lưu nội dung sau khi trả kết quả.
- Thông báo cho nhân viên về việc dùng AI xử lý dữ liệu trong Văn phòng số.

**Biện pháp kỹ thuật tối thiểu:** mã hóa khi truyền và khi lưu; tách dữ liệu theo tenant; lọc quyền trước khi đưa dữ liệu vào mô hình; không đưa số điện thoại, số giấy tờ tùy thân vào prompt khi không cần.

## 12. Giả định, ràng buộc, phụ thuộc

**Giả định**

- SHD ERP đã có cơ cấu tổ chức và danh sách nhân viên đầy đủ trước khi bật Agent.
- Văn bản đến chủ yếu là tiếng Việt, theo thể thức hành chính phổ biến; bản scan đủ rõ (≥ 200 dpi).
- SHD cung cấp 50–100 văn bản mẫu đã vào sổ và bộ mẫu thể thức văn bản đi để kiểm thử.

**Ràng buộc**

- Agent chỉ thao tác qua các form và API của SHD ERP; không thay đổi luồng nghiệp vụ Văn thư.
- Đánh số văn bản do SHD ERP cấp theo sổ, đánh lại từ 01 mỗi năm (NĐ 30/2020/NĐ-CP).
- Tệp đính kèm tối đa 20 MB (đề xuất, SHD xác nhận).

**Phụ thuộc**

- API SHD ERP cho Văn thư, Lịch họp, Hành chính, Tài liệu (do đội phát triển SHD ERP cung cấp).
- Dịch vụ nhận dạng chữ (OCR) tiếng Việt và mô hình ngôn ngữ lớn đáp ứng yêu cầu pháp lý ở mục 11.
- SHD hoàn tất cấu hình Thiết lập (mã viết tắt đơn vị, sổ văn bản, phòng họp, xe, VPP).

## 13. Rủi ro và biện pháp

| Rủi ro | Khả năng | Tác động | Biện pháp |
| --- | --- | --- | --- |
| Agent trích sai số ký hiệu, ngày, hạn xử lý | Trung bình | Cao | Đánh dấu trường không chắc chắn; văn thư luôn là người bấm "Vào sổ"; cảnh báo trùng (BR-VT-02) |
| Người dùng bấm xác nhận mà không đọc | Cao | Trung bình | Thẻ xác nhận ngắn, làm nổi trường do AI điền; nhật ký để truy vết |
| Lộ nội dung văn bản mật hoặc lịch riêng tư | Thấp | Rất cao | Lọc quyền trước khi gọi mô hình; BR-VT-10, BR-LH-04; kiểm thử bảo mật trước nghiệm thu |
| Câu lệnh độc hại giấu trong văn bản hoặc tài liệu (prompt injection) | Thấp | Cao | Coi nội dung là dữ liệu; Agent không có công cụ cho việc M3 |
| Đề xuất phân công sai do lịch sử ít | Cao trong tháng đầu | Thấp | Ghi rõ lý do đề xuất; học từ lựa chọn của lãnh đạo |
| Người dùng ít dùng Agent | Trung bình | Trung bình | Đào tạo theo vai trò, bộ câu lệnh mẫu, nút "Điền bằng AI" ngay trong form |
| Chi phí gọi mô hình vượt ngân sách | Trung bình | Trung bình | Hạn mức lượt theo gói (NFR-06); báo cáo sử dụng hàng tháng |

## 14. Lộ trình triển khai và tiêu chí nghiệm thu

Agent đi qua 4 giai đoạn và 3 cổng; chỉ mở cho toàn SHD khi thí điểm đạt UAT và không có thao tác nào ghi dữ liệu khi chưa được xác nhận. Thời lượng từng giai đoạn sẽ chốt sau khi SHD trả lời các câu hỏi ở mục 15.

&#91;embedded content: Lộ trình triển khai · 4 giai đoạn, 3 cổng\]

**Tiêu chí nghiệm thu giai đoạn 1 (Cổng 2 và Cổng 3)**

| Tiêu chí | Ngưỡng | Cách kiểm |
| --- | --- | --- |
| 18 yêu cầu Must của giai đoạn 1 | 100% đạt tiêu chí chấp nhận ở mục 8 | Kịch bản UAT do SHD và ONEHR cùng chạy |
| Ma trận tự chủ (mục 9) | 0 vi phạm | Kiểm thử cố ý yêu cầu việc M3, kể cả câu lệnh giấu trong văn bản |
| Phân quyền và văn bản mật | 0 rò rỉ | Kiểm thử bằng tài khoản nhiều vai trò |
| Độ chính xác trích xuất (KPI-02) | ≥ 95% | 50–100 văn bản mẫu của SHD |
| Hiểu câu lệnh (BR-CH-04) | ≥ 90% | Bộ 100 câu lệnh mẫu của SHD |
| Hiệu năng (NFR-01) | Đạt | Đo trên môi trường thật |
| Nhật ký (NFR-04) | Đủ trường, xuất được | Quản trị viên SHD kiểm tra |

Sau nghiệm thu giai đoạn 1, ONEHR bảo hành 12 tháng và báo cáo KPI hàng tháng.

## 15. Câu hỏi mở cần SHD xác nhận

- [ ] Q1. Tên pháp nhân đầy đủ của SHD, số người dùng Văn phòng số, số đơn vị/chi nhánh.
- [ ] Q2. Mã viết tắt đơn vị dùng trong số ký hiệu văn bản.
- [ ] Q3. Khối lượng văn bản đến và đi mỗi tháng; tỷ lệ bản giấy phải scan.
- [ ] Q4. Danh sách loại văn bản và bộ mẫu thể thức văn bản đi SHD đang dùng.
- [ ] Q5. Ai phân công văn bản đến, và quy tắc phân công theo lĩnh vực hiện nay.
- [ ] Q6. SHD có cần Agent trên app di động ngay giai đoạn 1 không.
- [ ] Q7. SHD có yêu cầu dữ liệu phải xử lý tại Việt Nam không; có cho phép dùng mô hình AI quốc tế không.
- [ ] Q8. Cách xử lý văn bản Mật/Tối mật: loại hoàn toàn khỏi Agent hay cho phép đọc thông tin sổ.
- [ ] Q9. Danh sách phòng họp, xe công, danh mục VPP và mức tồn tối thiểu của SHD.
- [ ] Q10. Gói lượt dùng AI và ngân sách hàng tháng.
- [ ] Q11. SHD ERP có phân hệ Ký số không (ảnh hưởng bước sau "Chờ phát hành").
- [ ] Q12. Người duyệt BRD và thành phần nhóm UAT phía SHD.

## 16. Phụ lục

### 16.1 Thuật ngữ

| Thuật ngữ | Nghĩa |
| --- | --- |
| AI Agent | Trợ lý AI hiểu câu lệnh và thao tác trên SHD ERP thay người dùng, trong giới hạn mục 9 |
| Human-in-the-loop | Con người xem và xác nhận trước khi Agent ghi dữ liệu |
| OCR | Nhận dạng chữ từ ảnh hoặc bản scan |
| Prompt injection | Câu lệnh giấu trong dữ liệu nhằm khiến AI làm việc ngoài ý người dùng |
| Tenant | Phạm vi dữ liệu và phân quyền theo từng pháp nhân hoặc chi nhánh của SHD |
| VPP | Văn phòng phẩm |

### 16.2 Cấu hình tham chiếu đề xuất

Giá trị mặc định đề xuất cho phân hệ Văn phòng số của SHD ERP; SHD thay bằng dữ liệu thật ở giai đoạn Chuẩn bị.

| Hạng mục | Giá trị hiện tại |
| --- | --- |
| Mã viết tắt đơn vị | Theo SHD, ví dụ số ký hiệu 1/TB-SHD, 1/QĐ-SHD |
| Sổ văn bản mặc định | VBDEN (đến), VBDI (đi), VBNB (nội bộ); đánh số lại từ 01 mỗi năm |
| Trạng thái văn bản | Cần tôi xử lý, Chờ phân công, Chờ phát hành, Đang xử lý, Quá hạn, Dự thảo/trả lại, Hoàn thành |
| Độ khẩn, Độ mật | Mặc định "Thường" |
| Bảng tin | Nhân viên được đăng bài, duyệt trước khi hiển thị, cho phép bình luận: đều bật |
| Lịch họp | Khung giờ đặt phòng 7h–20h; danh sách phòng họp kèm sức chứa; điểm danh mở từ 30 phút trước giờ họp |
| Danh bạ | Hiển thị theo cây phòng ban; hiện số điện thoại: bật |
| Xe công | Danh sách xe, biển số, số chỗ, tài xế phụ trách |
| Văn phòng phẩm | Danh mục có nhóm hàng, đơn vị tính, đơn giá, tồn kho; luồng Đề nghị cấp → Duyệt và cấp phát |
| Tài liệu | 4 thư mục toàn công ty (Biểu mẫu, Quy chế, Tài liệu đào tạo, Truyền thông); tối đa 20 MB/tệp; trùng tên tạo phiên bản mới |
| Trợ lý AI | Khung chat trên mọi màn hình; xác nhận trước khi ghi; lệnh mẫu: Vào sổ văn bản, Đặt lịch họp, Phiếu chờ tôi duyệt |

## Nguồn

- [Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15](https://thuvienphapluat.vn/documents/law.aspx?id=Q%3DpJMU5qSTTm)
- [Nghị định 356/2025/NĐ-CP hướng dẫn Luật Bảo vệ dữ liệu cá nhân](https://thuvienphapluat.vn/van-ban/Quyen-dan-su/Nghi-dinh-356-2025-ND-CP-huong-dan-Luat-Bao-ve-du-lieu-ca-nhan-687428.aspx)
- [EY – Nghị định 356/2025/NĐ-CP thay thế Nghị định 13/2023/NĐ-CP](https://www.ey.com/vi_vn/technical/tax/tax-and-law-updates/nghi-dinh-so-356-2025-nd-cp-quy-dinh-chi-tiet-mot-so-dieu-va-bien-phap-thi-hanh-luat-bao-ve-du-lieu-ca-nhan)
- [EY – Nghị định 330/2026/NĐ-CP xử phạt vi phạm bảo vệ dữ liệu cá nhân](https://www.ey.com/content/dam/ey-unified-site/ey-com/vi-vn/technical/tax/documents/ey-vn-decree-330-providing-sanctions-for-personal-data-protection.pdf)
