# CRM Phase B — Checklist UAT
Mã tài liệu: `BUS-DOC-02-12`

> Phiên bản 1.0 — 2026-12-01. Spec: `CRM_PHASE_B_SPECIFICATION.md` (DEC-15). Môi trường: dev (`ShdOneErpDb`), migration 0090 → 0097 đã apply.
> Mọi kênh gửi khách chạy **Sandbox** (không gửi thật, AS-B-05); email nội bộ và email khách ghi thành file `.eml` trong `backend/ShdOneErp.Api/App_Data/mail-pickup`.
> Cột "Bằng chứng dev": những gì đội phát triển đã chạy trên DB dev hoặc bằng test tự động. Cột "PO / BA": người nghiệm thu đánh dấu khi tự chạy lại.

## 1. Tiêu chí nghiệm thu (§1.2)

| Mã | Tiêu chí | Bằng chứng dev | PO / BA |
|---|---|---|:-:|
| B-1 | Lead Hot giao 17:55 thứ Sáu (lịch 08:00–18:00 T2–T7) có hạn SLA 08:10 thứ Bảy; lead tạo 19:00 bắt đầu đếm 08:00 hôm sau | Test `PhaseB2SlaTests.AcceptanceB1_…` (đúng 2 ví dụ); DB dev: lead Hot LD-202612-00008 giao 17:42 → hạn 17:57 (lịch VN_DEFAULT) | ☐ |
| B-2 | Quá hạn + 120 phút làm việc không có nhật ký → tự thu hồi về `New`, ghi vi phạm, phân bổ vòng tròn (bỏ qua người đạt WIP) | Test `Reclaim_ReleasesLead_AndRoundRobinsToAnotherMember`, `RoundRobin_RotatesAndRespectsWipLimit`. Trên DB dev chưa chạy tới bước thu hồi (lead test đã được liên hệ trước hạn thu hồi → hẹn giờ thu hồi bị hủy đúng thiết kế AS-B-08) | ☐ |
| B-3 | Tư vấn viên nhận in-app khi được giao, khi SLA còn 50%, khi vi phạm; trưởng nhóm nhận khi vi phạm / thu hồi | DB dev: NTF-CRM-03 (cảnh báo) ×2, NTF-CRM-04 (vi phạm) + email; test giao lead / Hot (B1), người nhận trưởng nhóm (B2). Leo thang NTF-CRM-04 sau 60 phút chưa đọc: test B3 | ☐ |
| B-4 | ZNS cho số chưa đồng ý → chặn `NO_CONSENT`; đã đồng ý → gửi, trạng thái từ webhook; ZNS lỗi → SMS fallback | DB dev: SMS bị chặn `NO_CONSENT` trên LD-202612-00008, webhook ký HMAC (sai chữ ký → 401, gửi lặp → idempotent). Test B5: ZNS Marketing chặn / gửi + `Delivered`, ZNS lỗi → SMS con kiểm tra đồng ý lại | ☐ |
| B-5 | Khách bấm link hủy đăng ký → rút đồng ý ngay, người phụ trách nhận NTF-CRM-14 | Test B5: token một lần, ghi `Withdraw / Unsubscribe` (IP, user agent), bấm lần 2 → "đã hủy trước đó"; NTF-CRM-14 qua handler `ConsentWithdrawn` (B1). Trang công khai `/p/unsubscribe/{token}` đã kiểm giao diện (trạng thái NotFound thật, Valid / Done bằng dữ liệu giả lập) | ☐ |
| B-6 | Trang lead có một dòng thời gian gồm cuộc gọi, tin đi / đến, chuyển trạng thái, đồng ý, SLA theo thời gian, lọc được theo loại | API `GET /crm/leads/{id}/timeline` trên DB dev: LD-202612-00008 (tin đi / đến, SLA, trạng thái, điểm chạm), LD-202612-00003 (trạng thái lead + cơ hội, đồng ý, gia đình); phân trang con trỏ; test che PII (B6). Giao diện: đang hoàn thiện | ☐ |

## 2. Kịch bản UAT đề xuất (chạy theo thứ tự)

Chuẩn bị: 2 tài khoản tư vấn viên cùng khối (A, B) có `crm.lead.own`, 1 trưởng nhóm (M) có `crm.lead.assign`, `crm.sla.view`, `comm.log.view`; quản trị có `crm.sla.manage`, `comm.*`.

| # | Bước | Kỳ vọng | ☐ |
|---|---|---|:-:|
| 1 | Quản trị: `/admin/calendars` xem lịch VN_DEFAULT, "Thử tính hạn" 17:55 thứ Sáu + 15 phút | 08:10 thứ Bảy | ☐ |
| 2 | Quản trị: `/crm/leads/sla` tạo nhóm phân bổ cho khối (thành viên A, B; WIP 1) | Lưu được; thành viên thiếu quyền lead bị từ chối | ☐ |
| 3 | Tạo 2 lead mới không chọn người phụ trách | Lead 1 → A, lead 2 → B (vòng tròn); A, B nhận NTF-CRM-01 | ☐ |
| 4 | Không ghi nhật ký; chờ tới 50% / 80% hạn | A nhận NTF-CRM-03; cột SLA chuyển màu hổ phách | ☐ |
| 5 | Chờ quá hạn | Dải SLA "Quá hạn SLA"; A + M nhận NTF-CRM-04 (in-app + email .eml); báo cáo vi phạm ở `/crm/leads/sla?tab=violations` | ☐ |
| 6 | M không mở thông báo trong 60 phút | Người có `crm.lead.assign` khác trong khối nhận bản "Leo thang:" | ☐ |
| 7 | Chờ thêm 120 phút làm việc | Lead thu hồi về `New` rồi giao cho B (trừ khi B đạt WIP → nằm "Chưa giao" + M được báo) | ☐ |
| 8 | Trên lead khác: ghi "Ghi chú" (không phải cuộc gọi) | SLA **không** dừng | ☐ |
| 9 | Ghi cuộc gọi kết quả "Kết nối" | SLA dừng, lead → Đã liên hệ | ☐ |
| 10 | Hôm sau 08:00 | Email "Bản tin SHD OneERP … — N mục" (thông báo chưa đọc 24h, mục bản tin) | ☐ |
| 11 | `/comm/templates`: soạn mẫu Email Marketing không có `{{unsubscribe.url}}` | Bị từ chối khi lưu | ☐ |
| 12 | Người soạn gửi duyệt mẫu Marketing, rồi tự bấm duyệt | Bị chặn (BR-CRM-039); người khác duyệt được; mẫu CustomerCare tự duyệt | ☐ |
| 13 | Trên lead chưa có đồng ý: "Gửi tin" SMS mẫu CustomerCare | Bước "Đồng ý của khách" Không đạt → tin ghi `Blocked / NO_CONSENT` ở nhật ký gửi | ☐ |
| 14 | Giả lập khách nhắn Zalo OA (webhook Sandbox, ký `X-Sandbox-Signature`) | Hội thoại xuất hiện ở `/comm/inbox`, gắn lead nếu khớp SĐT, người phụ trách nhận NTF-CRM-06 | ☐ |
| 15 | Trả lời OA trong cửa sổ; gửi lại SMS CustomerCare | Gửi được (khách nhắn đến ≤ 7 ngày), trạng thái `Đã tới khách`; SLA dừng nếu người gửi là người phụ trách | ☐ |
| 16 | Đặt hạn mức SMS của khối = 1, gửi 2 tin | Tin 2 `Blocked / QUOTA`; quản trị nhận NTF-COMM-01 ở ngưỡng cảnh báo | ☐ |
| 17 | Gửi Email Marketing cho phụ huynh đã đồng ý; mở file .eml, bấm link hủy đăng ký | Trang hủy theo thương hiệu; xác nhận → sổ đồng ý `Withdrawn`; người phụ trách nhận NTF-CRM-14; bấm lại → "đã hủy trước đó" | ☐ |
| 18 | Trang lead: thẻ "Dòng thời gian" | Đủ loại mục theo thời gian; lọc chip; "Xem thêm"; người không phụ trách và không có quyền PII thấy SĐT / nội dung tin bị che | ☐ |

## 3. Còn mở / ngoài phạm vi Phase B

- TBD-CRM-B04: danh sách thương hiệu, danh tính gửi chính thức (hiện SHD, SHD_KOREA tạm).
- TBD-CRM-B06: số hạn mức gửi theo khối × kênh (hiện chưa cấu hình = không giới hạn).
- TBD-CRM-B02: quy định Zalo (cửa sổ OA 48 giờ, giới hạn ký tự ZNS) cần đối chiếu tài liệu chính thức trước khi bật adapter thật.
- Adapter thật Zalo OpenAPI / nhà cung cấp SMS: chờ hợp đồng (ASN-14).
- Trả lời trong hộp thư OA gửi tới người liên hệ chính của lead — nếu người nhắn Zalo là thành viên khác trong gia đình cần quyết định thêm (chọn người nhận theo hội thoại).
- Diễn giải đã áp dụng: tin `Transactional` chỉ chặn khi `CONSULT_ON_REQUEST` bị rút / từ chối; bản tin chạy bằng job nền quét mỗi phút (không dùng hẹn giờ theo người); ZNS Sandbox duyệt phía nhà cung cấp ngay khi duyệt nội bộ.
