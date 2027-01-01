# SPEC – Bảng tin (E-Office) · v1.0 đã duyệt

Dec 6, 2026 · Thuộc Phase 1 của `PLAN – Văn phòng số (2 phase).md`

| Phiên bản | Ngày | Nội dung | Người thực hiện |
| --- | --- | --- | --- |
| 0.1 | 06/12/2026 | Khởi tạo | BA |
| 1.0 | 06/12/2026 | PO duyệt. Các mục TBD và câu hỏi §6 vẫn chờ SHD trả lời; ticket chạm tới mục nào thì lấy giá trị đề xuất làm mặc định | PO |

## 1. Mục tiêu

Bảng tin là mạng xã hội nội bộ thu nhỏ của SHD. Nhân viên đăng bài, người được phân quyền duyệt bài, sau đó mọi người
xem và tương tác (cảm xúc, bình luận) như trên các nền tảng mạng xã hội quen thuộc. Bài đăng kèm được ảnh, video,
PDF, Word, Excel, PowerPoint…, và **xem trực tiếp trong phần mềm, kể cả video, không cần tải về**.

## 2. Luồng chính

```
Người đăng soạn bài ──► Gửi duyệt ──► Người duyệt ──┬─ Duyệt ──► Đã đăng (hiện trên feed) ──► Xem, cảm xúc, bình luận
      ▲                                              ├─ Trả lại (kèm lý do) ──► người đăng sửa, gửi lại
      └──────────────────────────────────────────────┘
                                                     └─ Từ chối (kèm lý do) ──► kết thúc
```

- Thiết lập "Duyệt trước khi hiển thị" có thể tắt. Khi tắt, bài gửi đi là đăng ngay.
- Người có quyền duyệt tự đăng bài thì bài lên luôn, không cần duyệt (đã chốt, PO 15/12/2026).

**Trạng thái bài:** Nháp → Chờ duyệt → Trả lại / Từ chối / Đã lên lịch / Đã đăng → Đã gỡ.

## 3. Vai trò và mã quyền (đề xuất, TBD)

| Vai trò | Việc | Mã quyền |
| --- | --- | --- |
| Mọi nhân viên | Xem feed, cảm xúc, bình luận | `eoffice.newsfeed_post.view` |
| Người đăng | Soạn, gửi duyệt, sửa/gỡ bài của mình | `eoffice.newsfeed_post.create` |
| Người duyệt (Truyền thông nội bộ) | Duyệt, trả lại, từ chối; ghim bài | `eoffice.newsfeed_post.approve` |
| Quản trị nội dung | Gỡ bài bất kỳ, ẩn bình luận, xử lý báo cáo vi phạm | `eoffice.newsfeed_post.manage` |
| Quản trị hệ thống | Thiết lập Bảng tin | `eoffice.setting.manage` |

Phạm vi duyệt theo scope của nhóm người dùng (Global / LegalEntity / BusinessUnit / Branch), theo GBAC hiện có.

## 4. Yêu cầu chức năng

### 4.1 Soạn và đăng bài

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| BT-F01 | Soạn bài: danh mục (Thông báo, Tin tức, Sự kiện, Vinh danh), tiêu đề, nội dung định dạng (đậm, nghiêng, danh sách, liên kết), đính kèm nhiều tệp | Lưu nháp được; nội dung được lọc HTML an toàn (chống XSS) | Must |
| BT-F02 | Đính kèm ảnh, video, PDF, Word, Excel, PowerPoint, kéo thả nhiều tệp, có thanh tiến độ, tải lại khi mất mạng | Chỉ nhận định dạng trong danh sách cho phép; quá dung lượng thì báo rõ trước khi tải | Must |
| BT-F03 | Đối tượng xem: toàn SHD, theo pháp nhân, theo phòng ban | Người ngoài đối tượng không thấy bài, kể cả khi gọi thẳng API hay mở link tệp | Must |
| BT-F04 | Hẹn giờ đăng | Bài tự hiện đúng giờ sau khi đã được duyệt | Should |
| BT-F05 | Sửa bài đã đăng | Sửa nội dung thì phải duyệt lại (đã chốt, PO 15/12/2026); có lịch sử phiên bản | Should |
| BT-F06 | Sự kiện: thời gian, địa điểm, nút "Tham gia" | Đếm được số người tham gia | Could |

### 4.2 Duyệt bài

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| BT-A01 | Hàng chờ duyệt: xem trước bài giống hệt khi đăng, kể cả tệp đính kèm | Người duyệt chỉ thấy bài trong phạm vi của mình | Must |
| BT-A02 | Duyệt / Trả lại / Từ chối, bắt buộc ghi lý do khi trả lại hoặc từ chối | Người đăng nhận thông báo kèm lý do | Must |
| BT-A03 | Hai người duyệt cùng một bài | Người thứ hai nhận lỗi 409 "bài đã được xử lý" | Must |

### 4.3 Feed và tương tác

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| BT-S01 | Feed: bài mới nhất trước, bài ghim trên cùng, lọc theo danh mục, tìm kiếm, cuộn vô hạn | Chỉ hiện bài người xem thuộc đối tượng | Must |
| BT-S02 | Bày tỏ cảm xúc (Thích, Yêu thích, Haha, Wow, Buồn, Chúc mừng); xem ai đã bày tỏ | Mỗi người một cảm xúc mỗi bài, đổi được | Must |
| BT-S03 | Bình luận, trả lời bình luận (1 cấp), sửa/xóa bình luận của mình, đính kèm ảnh | Tắt được bình luận theo bài hoặc toàn Bảng tin | Must |
| BT-S04 | Nhắc tên @người trong bài và bình luận | Người được nhắc nhận thông báo | Should |
| BT-S05 | Lượt xem bài | Đếm mỗi người một lần | Should |
| BT-S06 | Thông báo bắt buộc xác nhận "Đã đọc"; người đăng xem danh sách đã đọc/chưa đọc | Số liệu khớp ô "thông báo chưa xác nhận" ở Tổng quan | Must |
| BT-S07 | Báo cáo vi phạm bài hoặc bình luận; quản trị ẩn/gỡ | Có nhật ký ai gỡ, lúc nào, lý do | Should |
| BT-S08 | Cập nhật thời gian thực (bình luận, cảm xúc mới hiện không cần tải lại trang) | – | Could |

### 4.4 Xem tệp đính kèm trực tiếp

| Mã | Loại tệp | Cách xem trong phần mềm | Ưu tiên |
| --- | --- | --- | --- |
| BT-V01 | Ảnh (JPG, PNG, GIF, WEBP, HEIC) | Lưới ảnh trong bài; bấm mở xem toàn màn hình, lướt qua lại, phóng to | Must |
| BT-V02 | Video (MP4, MOV, AVI, MKV…) | Trình phát ngay trong bài: tua, âm lượng, toàn màn hình, ảnh bìa. Phát dần (stream), không cần tải hết tệp | Must |
| BT-V03 | PDF | Trình xem PDF: lật trang, phóng to, tìm chữ | Must |
| BT-V04 | Word, Excel, PowerPoint (DOC/DOCX, XLS/XLSX, PPT/PPTX) | Xem như PDF: hệ thống tự chuyển sang bản xem khi tải lên | Must |
| BT-V05 | Định dạng khác (ZIP, TXT…) | Hiện biểu tượng tệp và nút tải | Must |
| BT-V06 | Tắt nút tải về theo bài | Ẩn nút tải. Lưu ý: không chặn được 100% việc lưu tệp, chỉ hạn chế thao tác (cần SHD chấp nhận) | Could |

## 5. Hướng kỹ thuật (đề xuất, chốt bằng ADR)

- **Lưu tệp:** dùng `IDocumentStorageService` (Document Foundation) có sẵn trong repo. Tệp gắn với bài và kiểm quyền theo đối tượng xem của bài.
- **Phát video:** endpoint của SHD ERP trả tệp theo từng đoạn (HTTP Range) sau khi đã kiểm quyền. Trình duyệt phát dần, tua được.
- **Chuyển đổi tệp khi tải lên** chạy bằng tiến trình nền, tệp gốc giữ nguyên:
  - Word, Excel, PowerPoint → PDF bằng LibreOffice chạy trên máy chủ SHD.
  - Video lạ định dạng (MOV/HEVC, AVI, MKV) → MP4 H.264 bằng FFmpeg, kèm ảnh bìa.
  - Trong lúc chuyển đổi, tệp hiện "Đang xử lý". Lỗi thì hiện "Không xem trực tiếp được" và vẫn cho tải về.
- **Không dùng trình xem Office/Google trực tuyến:** các trình này cần link công khai, tức đưa tài liệu nội bộ ra ngoài, trái rule 50 và yêu cầu bảo vệ dữ liệu cá nhân.
- LibreOffice và FFmpeg trở thành thành phần phải cài trên máy chủ, nên cần ghi ADR và cập nhật hướng dẫn triển khai.
- Đọc dữ liệu feed, hàng chờ duyệt, bình luận qua stored procedure (rule 15). Ghi qua EF Core, có `rowversion`.

## 6. Câu hỏi cần SHD xác nhận

1. Dung lượng tối đa mỗi tệp: ảnh, tài liệu (đề xuất 20 MB như Tài liệu) và **video (đề xuất 500 MB)**? Tổng dung lượng lưu trữ dự kiến?
2. Video có cần nhiều chất lượng (480p/720p/1080p) như YouTube không, hay một chất lượng là đủ?
3. Người có quyền duyệt tự đăng có cần duyệt không? Sửa bài đã đăng có phải duyệt lại không?
4. Một cấp duyệt hay nhiều cấp (ví dụ trưởng phòng rồi Truyền thông)?
5. Có cần quét virus tệp tải lên không (cần công cụ quét trên máy chủ)?
6. Đối tượng xem: chỉ toàn SHD, theo pháp nhân, theo phòng ban; hay cần thêm theo danh sách người cụ thể?
7. Cần cập nhật thời gian thực (BT-S08) ngay đợt đầu không?
8. Có cần app di động cho Bảng tin không (liên quan Q6 BRD)?

## 7. Ticket

| Mã | Nội dung | Phụ thuộc |
| --- | --- | --- |
| EO-M1 | **Nền tảng tệp và xem trực tiếp (dùng chung):** tải tệp nhiều phần, danh sách định dạng/dung lượng, endpoint phát theo Range có kiểm quyền | EO-01 |
| EO-M2 | Tiến trình nền chuyển đổi: Office → PDF, video → MP4 + ảnh bìa; trạng thái xử lý; ADR | EO-M1 |
| EO-M3 | Bộ xem tệp FE dùng chung: xem ảnh, PDF, video, Office (qua bản PDF), dự phòng nút tải | EO-M1 |
| EO-19 | Thiết lập Bảng tin: danh mục, bật duyệt, bật bình luận, người duyệt theo phạm vi | EO-01 |
| EO-20 | Soạn bài, đính kèm, đối tượng xem, lưu nháp, hẹn giờ (BT-F01..F05) | EO-19, EO-M1 |
| EO-21 | Duyệt bài (BT-A01..A03) | EO-20 |
| EO-22 | Feed, ghim, lọc, tìm kiếm, lượt xem (BT-S01, S05) | EO-21, EO-M3 |
| EO-23 | Cảm xúc, bình luận, @nhắc tên, thông báo (BT-S02..S04) | EO-22 |
| EO-24 | Xác nhận đã đọc + thống kê (BT-S06) | EO-22 |
| EO-25 | Báo cáo vi phạm, gỡ bài, ẩn bình luận (BT-S07) | EO-23 |

EO-M1..M3 cũng dùng cho việc xem tệp văn bản đến/đi (Văn thư) và Tài liệu, nên làm sớm.
