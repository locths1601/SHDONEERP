# ĐẶC TẢ BACKLOG — TÍCH HỢP KÊNH THẬT & VIỆC CRM ĐỂ SAU (CRM INTEGRATIONS BACKLOG)
Mã tài liệu: `BUS-DOC-02-13` | Phiên bản: `0.1.0` | Ngày: `2026-12-02`
Trạng thái: `BACKLOG` — **chưa làm, chưa xếp sprint**. Mỗi hạng mục cần PO chốt đầu vào ở cột "Điều kiện bắt đầu" trước khi lập kế hoạch.

Tài liệu liên quan: [CRM_PHASE_B_SPECIFICATION.md](CRM_PHASE_B_SPECIFICATION.md) (§5.3, §6.6, AS-B-04/05/12/13, TBD-CRM-B02/B04/B06),
[CRM_SYSTEM_HANDOVER.md](CRM_SYSTEM_HANDOVER.md), [CRM_UIUX_WORKFLOW_AND_DATAFLOW.md](CRM_UIUX_WORKFLOW_AND_DATAFLOW.md).

---

## 0. HIỆN TRẠNG (2026-12-02)

| Kênh | Đang có | Chưa có |
|---|---|---|
| Email | Gửi thật được qua hàng đợi `Sys_EmailMessages` + SMTP; dev chưa cấu hình SMTP nên ghi file `.eml` (`App_Data/mail-pickup`). Adapter `SmtpQueue` của hub dùng hàng đợi này | Email đến (đồng bộ hộp thư, FEAT-19); domain gửi theo thương hiệu (SPF / DKIM) |
| Zalo ZNS | Adapter **Sandbox** (không gửi thật, AS-B-05); mẫu ZNS có `ExternalTemplateId` / `ExternalStatus` (Sandbox tự `Approved` khi duyệt nội bộ) | Adapter Zalo OpenAPI thật, đồng bộ trạng thái duyệt mẫu từ Zalo, token OA |
| Zalo OA | Adapter **Sandbox**; webhook `POST /api/v1/comm/webhooks/Sandbox` (HMAC) cho trạng thái + tin đến; hội thoại, cửa sổ 48 giờ, gán hội thoại vào lead | Webhook Zalo thật (xác thực theo Zalo), lấy SĐT người dùng Zalo, gửi tin OA thật |
| SMS | Adapter **Sandbox** | Nhà cung cấp SMS (brandname), mã nhà cung cấp, webhook trạng thái (DLR) |
| Gọi điện | Tư vấn viên **tự ghi** nhật ký cuộc gọi; mục đích đồng ý `CALL_RECORDING` có trong sổ đồng ý | Tổng đài / click-to-call / ghi âm / tự tạo nhật ký cuộc gọi — **chưa có trong spec Phase B** |

Kiến trúc đã sẵn sàng để cắm adapter: `ICommProviderAdapter { ProviderCode, SendAsync, VerifyWebhook }`
(`backend/ShdOneErp.Application/Modules/Communication/CommHubContracts.cs`), danh tính gửi `Comm_SenderIdentities.ProviderCode` + `ConfigJson.secretRef`
(bí mật ở cấu hình máy chủ, không lưu DB), dispatcher `MessageDispatchHostedService`, webhook `CommWebhookService`.
Mã `ZaloOpenApi` đã có trong danh sách nhà cung cấp nhưng **chưa có adapter** → danh tính gửi chọn mã này sẽ lỗi `NO_ADAPTER` khi gửi.

---

## 1. INT-ZALO — Adapter Zalo OpenAPI (ZNS + OA)

**Điều kiện bắt đầu:** hợp đồng / tài khoản Zalo Cloud cho từng thương hiệu (TBD-CRM-B04), OA đã xác thực, App ID + secret, danh sách mẫu ZNS đã đăng ký; đối chiếu quy định chính thức (TBD-CRM-B02: cửa sổ OA, giới hạn ký tự, loại tin, phí).

| Mã | Hạng mục | Mô tả | Ghi chú thiết kế |
|---|---|---|---|
| INT-ZALO-01 | Adapter `ZaloOpenApiAdapter` | `ProviderCode = ZaloOpenApi`; ZNS: gửi theo `ExternalTemplateId` + tham số (ánh xạ từ `ParametersJson` của phiên bản mẫu); OA: gửi tin tư vấn trong cửa sổ | Lỗi tạm thời (5xx, rate limit) → `Transient = true` (dispatcher thử lại 3 lần); lỗi người nhận / mẫu → vĩnh viễn → fallback SMS nếu mẫu cho phép |
| INT-ZALO-02 | Quản lý token OA | Lưu `access_token` / `refresh_token` theo OA ở kho bí mật máy chủ (không DB), tự làm mới trước hạn; báo quản trị khi làm mới lỗi | Cấu hình `Comm:Zalo:{oaId}:SecretRef` |
| INT-ZALO-03 | Đồng bộ mẫu ZNS | Gửi mẫu lên Zalo khi duyệt nội bộ (hoặc nhập `ExternalTemplateId` tay), job đồng bộ `ExternalStatus` Pending / Approved / Rejected | Chỉ `ExternalStatus = Approved` mới gửi được (đã kiểm ở bước 2) |
| INT-ZALO-04 | Webhook Zalo | `POST /api/v1/comm/webhooks/ZaloOpenApi`: xác thực chữ ký theo tài liệu Zalo; sự kiện trạng thái ZNS, tin đến OA, người dùng follow / unfollow, người dùng chia sẻ SĐT | Idempotent theo (`ProviderMessageId`, `EventType`) — đã có |
| INT-ZALO-05 | Ánh xạ ZaloUserId ↔ SĐT | Khi người dùng chia sẻ SĐT → `Comm_ExternalIdentities.LinkPhone`; khớp lead như luồng Sandbox | Không đoán SĐT; chưa chia sẻ → hội thoại "chưa gán", người có `comm.inbox.manage` gán tay |
| INT-ZALO-06 | Unfollow = rút đồng ý kênh Zalo? | PO / pháp chế quyết định: unfollow OA có ghi `Withdraw` kênh Zalo vào sổ đồng ý không | Câu hỏi mở `Q-INT-01` |

**Acceptance criteria:**
- Gửi ZNS mẫu đã được Zalo duyệt tới SĐT đã đồng ý → `Sent` + `ProviderMessageId` thật; webhook `Delivered` cập nhật trạng thái.
- Zalo trả lỗi số không dùng Zalo → `Failed` vĩnh viễn → nếu mẫu cho phép, tạo SMS con (kiểm tra đồng ý kênh SMS lại).
- Tin đến OA từ người dùng đã chia sẻ SĐT trùng lead → hội thoại gắn lead, NTF-CRM-06.
- Webhook sai chữ ký → 401, không ghi gì.

## 2. INT-SMS — Adapter nhà cung cấp SMS brandname

**Điều kiện bắt đầu:** chọn nhà cung cấp, brandname đã đăng ký theo thương hiệu, bảng giá, hạn mức (TBD-CRM-B06), mẫu tin đăng ký với nhà mạng (nếu nhà cung cấp yêu cầu).

| Mã | Hạng mục | Mô tả |
|---|---|---|
| INT-SMS-01 | Mã nhà cung cấp + adapter | Thêm mã vào `CommProviders.All` (ví dụ `SmsVendorX`) + adapter: gửi, nhận mã tin, phân loại lỗi tạm thời / vĩnh viễn |
| INT-SMS-02 | DLR webhook | `POST /api/v1/comm/webhooks/{vendor}`: trạng thái Delivered / Failed; xác thực theo cơ chế của nhà cung cấp (IP allowlist / chữ ký) |
| INT-SMS-03 | Mẫu đăng ký nhà mạng | Nếu nhà cung cấp bắt buộc: trường "mã mẫu nhà mạng" trên phiên bản mẫu SMS, chặn gửi mẫu chưa đăng ký (`TEMPLATE_NOT_APPROVED`) |
| INT-SMS-04 | Hạn mức thật | PO điền `Comm_Quotas` theo khối × kênh (màn `/comm/messages?tab=quotas`) |
| INT-SMS-05 | Đối soát chi phí | Báo cáo số đoạn SMS theo khối / thương hiệu / tháng từ `Comm_Messages` (độ dài + số đoạn đã tính ở `CommMergeFields.SmsMeasure`) |

**Acceptance criteria:** gửi SMS thật tới số đã đồng ý → `Sent`; DLR `Delivered`; khối đạt hạn mức → `Blocked / QUOTA` + NTF-COMM-01; đối soát khớp hóa đơn nhà cung cấp ±1%.

## 3. INT-CALL — Tổng đài / click-to-call (tính năng mới, cần spec chi tiết riêng)

**Điều kiện bắt đầu:** PO chốt nhà cung cấp tổng đài (cloud PBX / softphone), có ghi âm hay không, lưu ghi âm ở đâu, thời hạn lưu; pháp chế duyệt kịch bản xin đồng ý ghi âm (`CALL_RECORDING`).

| Mã | Hạng mục | Mô tả |
|---|---|---|
| INT-CALL-01 | Click-to-call | Nút gọi trên lead / cơ hội / dòng thời gian → gọi qua tổng đài bằng máy lẻ của tư vấn viên; không lộ SĐT đầy đủ cho người không có quyền PII |
| INT-CALL-02 | Tự tạo nhật ký cuộc gọi | Sự kiện kết thúc cuộc gọi → nháp nhật ký (kênh `PhoneCall`, thời lượng, kết quả gợi ý) để tư vấn viên xác nhận; cuộc gọi kết nối do người phụ trách → dừng SLA như nhật ký tay |
| INT-CALL-03 | Cuộc gọi đến | Nhận diện số gọi đến → mở lead (popup), số lạ → gợi ý tạo lead; gọi nhỡ → thông báo người phụ trách |
| INT-CALL-04 | Ghi âm | Chỉ ghi khi `CALL_RECORDING = Granted` (hoặc thông báo đầu cuộc gọi theo kịch bản pháp chế); lưu ở kho tài liệu, liên kết nhật ký, phân quyền nghe |
| INT-CALL-05 | Dòng thời gian | Loại mục `Call` hiện thời lượng, nút nghe ghi âm (nếu có quyền) |

## 4. VIỆC CRM KHÁC ĐỂ SAU (phát sinh khi làm Phase A / B)

| Mã | Việc | Nguồn | Ghi chú |
|---|---|---|---|
| TODO-CRM-01 | API nhật ký tư vấn trên **cơ hội** (lead đã chuyển đổi bị chặn ghi nhật ký) — hiện 3 thao tác ghi trên trang cơ hội bị tắt | B6 | Bảng `Crm_ConsultationLogs` đã có cột `OpportunityId` |
| TODO-CRM-02 | Trả lời trong hộp thư OA gửi tới **đúng người đang nhắn** (hiện gửi người liên hệ chính của lead) | B5 | Truyền `ConversationId` vào `CommSendRequest`, lấy địa chỉ từ hội thoại |
| TODO-CRM-03 | Webhook ingest lead công khai bằng API key (form / quảng cáo) | TBD-CRM-01, AS-A-17 | Hiện ingest cần người dùng đăng nhập |
| TODO-CRM-04 | Thao tác hàng loạt, sửa nhanh trên dòng, bộ lọc OR | AS-A-30, AS-A-32 | |
| TODO-CRM-05 | Xin gia hạn SLA có duyệt | TBD-CRM-B01 | |
| TODO-CRM-06 | Saved view hệ thống "Vi phạm SLA" / "Sắp vi phạm" | §12 Phase B | Bộ lọc `slaState` đã có ở API |
| TODO-CRM-07 | Bỏ hẳn các "Thẻ cũ (sẽ bỏ)" trên trang lead / cơ hội sau 1 sprint dùng dòng thời gian | B6 | |
| TODO-CRM-08 | Tour hướng dẫn CRM: cập nhật bước theo thẻ "Dòng thời gian" mới | Brief Antigravity | [ANTIGRAVITY_CRM_PRODUCT_TOUR.md](../../handoff/ANTIGRAVITY_CRM_PRODUCT_TOUR.md) |
| TODO-CRM-09 | Kiểm B-2 (tự thu hồi + vòng tròn) end-to-end trên DB thật trong UAT | UAT | Đã có test tự động |
| TODO-CRM-10 | Tắt mã lý do Lost trùng `FINANCE_INSUFFICIENT` (seed 0071) | A3 | |
| TODO-CRM-11 | Nhiều instance backend: khóa `UPDLOCK, READPAST` cho hẹn giờ / tin gửi | Rủi ro Phase B | Hiện thiết kế cho 1 instance |
| TODO-CRM-12 | Mobile push / realtime (SignalR) cho thông báo — hiện polling 30 giây | §1 Phase B | |

## 5. CÂU HỎI MỞ

| Mã | Câu hỏi | Người quyết |
|---|---|---|
| Q-INT-01 | Unfollow OA có coi là rút đồng ý kênh Zalo không? | PO + pháp chế |
| Q-INT-02 | Nhà cung cấp SMS / tổng đài nào; ngân sách tháng | PO |
| Q-INT-03 | Ghi âm cuộc gọi: có dùng không, lưu bao lâu, ai được nghe | PO + pháp chế (DPO) |
| Q-INT-04 | Domain email gửi theo từng thương hiệu (SPF / DKIM / DMARC) | IT |
