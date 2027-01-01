# SPEC: Nghiệm thu Văn phòng số (Phase 1) cho SHD

**Label:** ready-for-agent · **Ngày:** 01/01/2027 · **Nhánh:** `eoffice/calendar`

## Problem Statement

PO cần biết SHD đã nghiệm thu module Văn phòng số chưa. Câu trả lời ngày 01/01/2027 là **chưa**:

- Mã eOffice chưa gộp vào `main`.
- DB chính trên máy phát triển chưa có bảng, migration hay quyền eOffice nào, nên chưa người dùng SHD nào dùng được module từ DB đó.
- Repo không có biên bản nghiệm thu hay kết quả UAT nào. Chỉ có kịch bản nghiệm thu viết ngày 18/12/2026, chưa có kết quả chạy.
- Mốc bàn giao dự kiến 20/12/2026 đã qua.

Test tự động đạt không thay cho nghiệm thu: đó là kiểm tra của đội phát triển, trên dữ liệu thử.

## Solution

Đưa module lên một môi trường UAT có dữ liệu gần thật, cấp quyền theo vai trò, để người của SHD chạy các kịch bản nghiệm thu, rồi ghi kết quả từng kịch bản và kết luận của SHD. Module được coi là **đã nghiệm thu** khi đủ cả ba điều:

1. Mọi kịch bản mức Must trong phạm vi có kết quả Đạt, do người của SHD thực hiện.
2. Không còn lỗi chặn; lỗi còn lại có người phụ trách và ngày hẹn.
3. Người có thẩm quyền của SHD xác nhận bằng văn bản, kèm danh sách phần không nằm trong phạm vi.

## User Stories

### Chuẩn bị và triển khai
1. As a PO, I want biết rõ module đã được nghiệm thu hay chưa, so that tôi không báo nhầm với SHD.
2. As a PO, I want SHD xác nhận phạm vi trước khi chạy thử, so that Đặt xe, Tài liệu, Danh bạ không bị coi là lỗi.
3. As a PO, I want chốt ngày bắt đầu dùng chính thức, so that số văn bản thử không lẫn với số thật.
4. As a quản trị hệ thống, I want diễn tập nâng cấp trên bản sao dữ liệu thật, so that lần nâng cấp thật không hỏng dữ liệu.
5. As a quản trị hệ thống, I want có bản sao lưu và cách quay lại, so that xử lý được khi nâng cấp lỗi.
6. As a quản trị hệ thống, I want cấp quyền theo nhóm vai trò trong từng pháp nhân, so that không phải gán từng mã quyền cho từng người.
7. As a quản trị hệ thống, I want biết tài khoản nào chưa có phòng ban, so that Bảng tin và văn bản gửi phòng ban không sót người.
8. As a quản trị Văn phòng số, I want khai báo chữ viết tắt đơn vị trước khi cấp số, so that số ký hiệu đúng ngay từ văn bản đầu tiên.

### Văn thư
9. As a văn thư, I want vào sổ văn bản đến và được cảnh báo khi trùng, so that không vào sổ hai lần.
10. As a văn thư, I want cấp số trước rồi tải bản ký sau, so that khớp với cách ký giấy.
11. As a văn thư, I want số tăng liên tục và bắt đầu lại từ 01 mỗi năm, so that sổ đúng quy định.
12. As a văn thư, I want phát hành tới phòng ban, so that mọi người trong phòng nhận được.
13. As a văn thư, I want xuất sổ ra Excel, so that lưu hồ sơ.
14. As a văn thư, I want lọc văn bản theo người xử lý và cơ quan ban hành, so that tra cứu nhanh.

### Lãnh đạo và nhân viên
15. As a lãnh đạo, I want phân công chủ trì, phối hợp và hạn, so that văn bản có người chịu trách nhiệm.
16. As a lãnh đạo, I want duyệt hoặc trả lại dự thảo kèm lý do, so that người soạn biết cần sửa gì.
17. As a lãnh đạo, I want ủy quyền lịch cho trợ lý, so that trợ lý sắp lịch thay tôi.
18. As a người chủ trì, I want thấy văn bản đến hạn ở Tổng quan, so that không trễ hạn.
19. As a người phối hợp, I want ghi ý kiến, so that người chủ trì có đủ thông tin.
20. As a nhân viên, I want chỉ thấy văn bản liên quan đến mình, so that thông tin không lộ.
21. As a nhân viên không có quyền xem mật, I want không mở được tệp mật, so that quy định bảo mật được giữ.
22. As a nhân viên, I want đặt phòng họp và bị chặn khi trùng, so that không tranh chấp phòng.
23. As a nhân viên, I want tạo lịch riêng tư, so that người khác chỉ thấy tôi bận.
24. As a nhân viên, I want xem lịch công tác tuần của pháp nhân mình, so that biết lịch lãnh đạo.
25. As a nhân viên, I want đăng bài kèm tệp và xem trực tiếp, so that không phải tải về.
26. As a nhân viên, I want đề nghị văn phòng phẩm và theo dõi kết quả, so that không phải hỏi lại.

### Hành chính và truyền thông
27. As a nhân viên Hành chính, I want cấp phát không vượt tồn, so that kho không âm.
28. As a nhân viên Hành chính, I want thấy mặt hàng dưới tồn tối thiểu, so that kịp nhập thêm.
29. As a nhân viên Hành chính, I want nhận thông báo khi có lịch tiếp khách, so that kịp chuẩn bị.
30. As a người duyệt Bảng tin, I want duyệt, trả lại hoặc từ chối bài, so that nội dung đăng đúng chuẩn.
31. As a người đăng thông báo, I want biết ai chưa xác nhận đã đọc, so that nhắc đúng người.

### Kết luận nghiệm thu
32. As a người kiểm thử của SHD, I want mỗi kịch bản có bước làm và kết quả mong đợi, so that tự chạy được.
33. As a người kiểm thử của SHD, I want ghi Đạt, Không đạt hoặc Chưa chạy kèm ghi chú, so that kết quả tra lại được.
34. As a PO, I want lỗi được phân loại chặn và không chặn, so that quyết định nghiệm thu có căn cứ.
35. As a PO, I want xác nhận của SHD lưu cùng phiên bản mã đã thử, so that biết chính xác bản nào được nghiệm thu.

## Implementation Decisions

**Đã chốt**
- Phạm vi: Tổng quan, Bảng tin, Lịch công tác, Văn bản đến, Văn bản đi/nội bộ, Văn phòng phẩm, Thiết lập. Đặt xe tiếp tục tạm dừng.
- Mỗi pháp nhân có sổ văn bản riêng. Ký giấy hoặc ở hệ thống khác, rồi tải bản ký lên.
- Lịch tuần xem được bởi mọi nhân viên của pháp nhân đó. Vì vậy quyền cấp ở phạm vi pháp nhân, không cấp toàn hệ thống.
- Migration viết tay, chạy bằng công cụ của dự án; không sửa migration đã phát hành.
- Thứ tự: gộp mã, diễn tập trên bản sao, sao lưu, nâng cấp, cấu hình, cấp quyền, UAT, kết luận.

**Việc cần làm**
- Bộ nhóm quyền theo vai trò (Nhân viên, Văn thư, Lãnh đạo, Hành chính, Truyền thông nội bộ, Quản trị Văn phòng số) theo bảng trong tài liệu bàn giao. Việc thiết lập phải chạy lại được mà không tạo trùng, và không tự gán người dùng vào nhóm.
- Báo cáo kiểm tra trước UAT: migration đã chạy, chữ viết tắt từng pháp nhân, tài khoản thiếu phòng ban, công cụ chuyển đổi tệp, thư mục tải lên.
- Biên bản nghiệm thu: kịch bản, người thực hiện, ngày, kết quả, ghi chú, phiên bản mã, kết luận của SHD. Để trống phần kết quả; không điền thay SHD.

**Chờ PO hoặc SHD quyết (TBD)**
- Ngày dùng chính thức. Mốc đề xuất trước đây là 01/01/2027 đã tới mà chưa triển khai.
- Cách nối số nếu năm 2027 SHD đã cấp số trên sổ giấy trước ngày dùng chính thức. Hệ thống luôn bắt đầu từ 01; nối số đòi hỏi thêm chức năng đặt số bắt đầu.
- Người của SHD chạy thử và người có quyền xác nhận.
- Lễ tân có cần xác nhận "đã chuẩn bị" không; có cần thông báo chủ động khi VPP dưới mức tối thiểu không.

## Testing Decisions

- Test tốt chỉ kiểm hành vi người dùng thấy được (thấy hay không thấy, được làm hay bị chặn, số cấp ra), không kiểm cách cài đặt bên trong.
- **Chỗ đặt test đề xuất: một chỗ duy nhất, dùng lại kiểu đang có** — test tích hợp gọi service và stored procedure trên SQL Server thật, trong transaction tự hoàn tác, với người dùng thuộc từng vai trò. Không thêm tầng test mới.
- Test bổ sung: bộ nhóm quyền. Với mỗi vai trò, kiểm những việc được làm và những việc phải bị chặn, gồm văn bản mật, lịch riêng tư, và đọc chéo pháp nhân. Chạy thiết lập hai lần không tạo bản ghi trùng.
- Tham khảo: các test tích hợp SQL sẵn có của phân công văn bản đến, văn bản đi, lịch công tác, Bảng tin và văn phòng phẩm.
- Nâng cấp kiểm trên DB tạm cùng collation với DB chính. Ngày 18/12/2026 đã chạy sạch trên DB dựng từ migration; ngày 01/01/2027 đã chạy sạch trên bản sao dữ liệu thật.
- UAT do người của SHD chạy tay theo 10 kịch bản trong tài liệu bàn giao. Test tự động không được ghi thành kết quả UAT.

## Out of Scope

- Đặt xe, điều xe, lịch xe, và nút Đặt xe trong lịch.
- Tài liệu và Danh bạ (Phase 1B); trợ lý AI (Phase 2).
- Bảng tin: bài sự kiện có nút "Tham gia" và tự cập nhật thời gian thực.
- Ký số, gửi văn bản hay lời mời ra ngoài hệ thống.
- Chức năng đặt số bắt đầu cho sổ, trừ khi PO quyết làm.

## Further Notes

- Tài liệu bàn giao Phase 1 trong thư mục nghiệp vụ E-Office có bảng phân quyền, dữ liệu SHD cần cung cấp và 10 kịch bản.
- Trạng thái trên lấy từ repo và DB máy phát triển. Nếu SHD đã xác nhận qua kênh khác (email, biên bản giấy), cần bổ sung vào biên bản; spec này chưa thấy bằng chứng đó.
- Agent không được tự nâng cấp DB chính, sao chép dữ liệu thật, gán người dùng vào nhóm hay ghi kết quả nghiệm thu khi PO chưa đồng ý.
