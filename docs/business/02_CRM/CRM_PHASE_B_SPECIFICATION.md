# ĐẶC TẢ TRIỂN KHAI CRM — PHASE B: LIÊN LẠC & KỶ LUẬT

| Thuộc tính | Giá trị |
|---|---|
| Mã tài liệu | `BUS-DOC-02-11` |
| Phiên bản | 1.0 — PO duyệt giả định AS-B-01..13 ngày 2026-12-01 (DEC-15) |
| Trạng thái | B0–B6 đã triển khai trên dev, chờ UAT ([CRM_PHASE_B_UAT.md](CRM_PHASE_B_UAT.md)); kênh Zalo / SMS / tổng đài thật: [CRM_INTEGRATIONS_BACKLOG_SPECIFICATION.md](CRM_INTEGRATIONS_BACKLOG_SPECIFICATION.md) |
| Bàn giao | [CRM_SYSTEM_HANDOVER.md](CRM_SYSTEM_HANDOVER.md) · [CRM_UIUX_WORKFLOW_AND_DATAFLOW.md](CRM_UIUX_WORKFLOW_AND_DATAFLOW.md) |
| Ngày | 2026-12-01 |
| Phạm vi | FND-NTF, FND-CAL / FND-TMR (Timer & SLA), CRM-FEAT-15, 16, 17, 18, 27 + hạng mục chuyển từ Phase A |
| Tài liệu gốc | [CRM_MARKET_BENCHMARK_AND_SHD_FIT_ANALYSIS.md](CRM_MARKET_BENCHMARK_AND_SHD_FIT_ANALYSIS.md) §5.B, §5.C, §7.1; [CRM_BUSINESS_RULES.md](CRM_BUSINESS_RULES.md) BR-CRM-004..009; [CRM_PHASE_A_SPECIFICATION.md](CRM_PHASE_A_SPECIFICATION.md) |
| Điều kiện bắt đầu | Phase A xong (A0–A5), sổ đồng ý `PRIVACY` đã chạy |

---

## 0. TÓM TẮT

**Mục tiêu nghiệp vụ:** không bỏ sót lead; mọi liên lạc với khách qua Zalo / SMS / Email đều kiểm tra đồng ý trước khi gửi và có ghi vết; tư vấn viên và trưởng nhóm được nhắc đúng lúc thay vì phải tự mở danh sách để tìm việc.

**Tiêu chí hoàn thành (business):**
1. SLA phản hồi lead đo theo **lịch làm việc** của chi nhánh (giờ làm, ngày nghỉ, múi giờ), cảnh báo trước hạn, báo vi phạm và **tự thu hồi** lead quá hạn.
2. **100%** tin gửi khách (ZNS, tin OA, SMS, Email) có nhật ký gửi theo từng kênh và bằng chứng đã kiểm tra đồng ý; tin bị chặn vì thiếu đồng ý được ghi lý do.
3. Trung tâm thông báo trong ứng dụng (chuông + hộp thư + tùy chọn nhận + bản tin tổng hợp hằng ngày).
4. Dòng thời gian hợp nhất trên lead / cơ hội: cuộc gọi, tin nhắn đi / đến, chuyển giai đoạn, đồng ý, SLA, hợp nhất.

| Mã | Tính năng | Ưu tiên |
|---|---|:-:|
| `FND-NTF` | Nền tảng thông báo nội bộ (platform) | Chặn |
| `FND-CAL` / `FND-TMR` | Lịch làm việc + dịch vụ hẹn giờ (platform) | Chặn |
| `CR-SYS-02` | Chạy outbox tự động + idempotency bền vững | Chặn |
| `CRM-FEAT-15` | Chính sách SLA, cảnh báo, thu hồi, phân bổ vòng tròn | MUST |
| `CRM-FEAT-16` | Trung tâm thông báo CRM (danh mục sự kiện, hộp thư, tùy chọn, bản tin, leo thang) | MUST |
| `CRM-FEAT-18` | Thương hiệu, danh tính người gửi, thư viện mẫu tin (Email / Zalo / SMS) | MUST |
| `CRM-FEAT-17` | Communication Hub: Zalo OA / ZNS, SMS, Email gửi khách; hộp thư 2 chiều; fallback | MUST |
| `CRM-FEAT-27` | Dòng thời gian hợp nhất + thao tác nhanh | MUST |

---

## 1. PHẠM VI

### 1.1. Trong phạm vi
| Hạng mục | Nội dung chính | Ngoài phạm vi (phase sau) |
|---|---|---|
| FND-NTF | Danh mục sự kiện, bộ chọn người nhận (lọc GBAC), hộp thư in-app, chuông, tùy chọn theo (sự kiện × kênh), giờ yên lặng, bản tin hằng ngày 08:00, leo thang khi chưa đọc, nhật ký gửi | Web push / mobile push, realtime SignalR (Phase B dùng polling), Zalo nội bộ |
| FND-CAL / FND-TMR | Lịch làm việc theo pháp nhân / chi nhánh (giờ theo thứ, ngày nghỉ, múi giờ); tính "thời điểm + N phút làm việc"; bảng hẹn giờ bền vững + worker | Lịch ca theo cá nhân |
| FEAT-15 | Chính sách SLA theo khối × mức ưu tiên; mốc cảnh báo; vi phạm; thu hồi; nhóm phân bổ vòng tròn có giới hạn WIP; SLA thời gian ở stage (rotting) chỉ cảnh báo | Phân bổ theo năng lực / địa bàn / ngôn ngữ (Phase C) |
| FEAT-16 | 11 sự kiện NTF-CRM (§6.4), nhắc lịch hẹn lại nội bộ | Phê duyệt (NTF-CRM-08, Phase C), mention (NTF-CRM-09), kết quả visa (NTF-CRM-12, Phase D), import (NTF-CRM-15) |
| FEAT-18 | Danh mục thương hiệu, danh tính gửi theo kênh, mẫu tin có phiên bản + duyệt, trường trộn allowlist, phân loại mục đích tin | Trình soạn kéo thả, A/B test |
| FEAT-17 | Gửi 1-1 từ lead / cơ hội theo mẫu; ZNS theo mẫu đã duyệt; tin OA tư vấn trong cửa sổ tương tác; SMS; Email; fallback ZNS → SMS; webhook trạng thái + tin đến; trang hủy đăng ký một chạm | Gửi hàng loạt / segment / sequence (Phase C), đồng bộ Gmail / M365 (FEAT-19), tracking mở email |
| FEAT-27 | Dòng thời gian hợp nhất (SP), lọc theo loại, thao tác nhanh: ghi cuộc gọi, gửi tin, hẹn gọi lại | Ghi chú có mention, tạo việc WorkTasks từ timeline (TBD-CRM-B05) |
| Chuyển từ Phase A | Phát sự kiện outbox CRM (AS-A-26); huy hiệu "Mới tương tác lại"; xử lý `ConsentWithdrawn`; cột "Mới tương tác lại" trên danh sách | Thao tác hàng loạt, sửa nhanh trên dòng (AS-A-32) |

### 1.2. Tiêu chí nghiệm thu Phase B
| Mã | Tiêu chí | Feature |
|---|---|---|
| B-1 | Lead Hot giao lúc 17:55 thứ Sáu (lịch 08:00–18:00 T2–T7) có hạn SLA 08:10 thứ Bảy; lead tạo 19:00 bắt đầu đếm 08:00 hôm sau | FND-CAL, FEAT-15 |
| B-2 | Lead quá hạn SLA + 120 phút làm việc không có nhật ký tư vấn → tự thu hồi về `New`, ghi vi phạm, phân bổ lại theo vòng tròn (bỏ qua người đạt WIP 50) | FEAT-15 |
| B-3 | Tư vấn viên nhận thông báo in-app khi được giao lead, khi SLA còn 50%, khi vi phạm; trưởng nhóm nhận khi vi phạm / thu hồi | FEAT-16 |
| B-4 | Gửi ZNS cho số chưa đồng ý mục đích của mẫu → bị chặn, ghi `BLOCKED_NO_CONSENT`; số đã đồng ý → gửi, có trạng thái từ webhook; ZNS lỗi → SMS fallback | FEAT-17, 18 |
| B-5 | Khách bấm link hủy đăng ký trong email → rút đồng ý ngay (sổ đồng ý), người phụ trách nhận NTF-CRM-14 | FEAT-17, 22 |
| B-6 | Trang lead hiển thị một dòng thời gian gồm cuộc gọi, tin đi / đến, chuyển trạng thái, đồng ý, SLA, theo thứ tự thời gian, lọc được theo loại | FEAT-27 |

---

## 2. GIẢ ĐỊNH THIẾT KẾ (PO ĐÃ DUYỆT 2026-12-01 — DEC-15)

PO chốt: nền tảng dùng chung (Q-17 → AS-B-01), thông báo nội bộ in-app + email (Q-07 → AS-B-02), adapter + Sandbox cho Zalo / SMS khi chưa có hợp đồng (ASN-14 → AS-B-05), giá trị SLA mặc định BR-CRM-004..007 (AS-B-07..09).


| Mã | Câu hỏi gốc | Đề xuất mặc định | Ảnh hưởng |
|---|---|---|---|
| `AS-B-01` | Q-17 FND-NTF / Timer làm ở đâu | **Tầng platform** (tiền tố `Ntf_`, `Sys_`), CRM là nơi dùng đầu tiên; HRM / Công việc / Hồ sơ dùng lại | FND-NTF, FND-TMR |
| `AS-B-02` | Q-07 Thông báo nội bộ dùng Zalo? | **Không** ở Phase B: in-app + email (bản tin / bắt buộc). Kênh nội bộ là dữ liệu cấu hình, thêm Zalo nội bộ sau không đổi code | FEAT-16 |
| `AS-B-03` | Realtime | Chuông **polling 30 giây** + làm mới khi đổi trang; không SignalR ở Phase B | FND-NTF |
| `AS-B-04` | Q-08 Thứ tự kênh gửi khách | Theo **mẫu tin**: ZNS → SMS (fallback bật / tắt theo mẫu); Email độc lập. Quota theo khối × kênh × ngày (cảnh báo 80%, chặn 100%) — số liệu là cấu hình, PO điền | FEAT-17 |
| `AS-B-05` | ASN-14 Hợp đồng Zalo / SMS chưa có | Kiến trúc **adapter nhà cung cấp**; Phase B giao **adapter Sandbox** (ghi nhật ký, giả lập trạng thái / lỗi theo cấu hình) cho ZNS, OA, SMS; Email dùng hàng đợi `Sys_EmailMessages` (dev ghi file .eml). Adapter thật (Zalo OpenAPI, nhà cung cấp SMS) cắm vào khi có hợp đồng — **không gửi thật trong giai đoạn bootstrap** (Rule 50 DON'T #7) | FEAT-17 |
| `AS-B-06` | Lịch làm việc mặc định | BR-CRM-005: 08:00–18:00 T2–T7, giờ Việt Nam; ngày nghỉ lễ nhập theo năm (seed Tết Dương lịch, 30/4, 1/5, 2/9 năm 2027; Tết Âm lịch PO nhập). Chi nhánh Hàn Quốc dùng lịch riêng, múi giờ Seoul | FND-CAL |
| `AS-B-07` | Phân hạng SLA | Theo `PriorityTier` của lead (Hot / Warm / Cold) vì chưa có điểm lead; mặc định 15 / 120 / 1440 phút làm việc (BR-CRM-004); cảnh báo ở 50% và 80% | FEAT-15 |
| `AS-B-08` | Mốc bắt đầu / dừng SLA | Bắt đầu: lúc giao (`AssignedAtUtc`) đẩy về giờ làm việc kế tiếp. Dừng: nhật ký tư vấn đầu tiên **bất kỳ kết quả** (BR-CRM-004 "bản ghi hợp lệ") hoặc tin gửi đi thành công qua hub do chính người phụ trách gửi | FEAT-15 |
| `AS-B-09` | Thu hồi | Quá hạn + **120 phút làm việc** (BR-CRM-006) → action `RECLAIM` của workflow lead (đã có) → `New`; ghi `Crm_SlaViolations`; nếu khối có nhóm phân bổ → giao vòng tròn ngay; không có → nằm ở "Chưa giao" + báo trưởng nhóm. Xin gia hạn có duyệt: **ngoài phạm vi B** (TBD-CRM-B01) | FEAT-15 |
| `AS-B-10` | "Trưởng nhóm" là ai | Chưa có cây quản lý trong CRM → người nhận "trưởng nhóm" = người có `crm.lead.assign` trong phạm vi bản ghi (bộ chọn `ScopePermission`) | FEAT-16 |
| `AS-B-11` | Thương hiệu | Tạo danh mục `Comm_Brands` (mã, tên, pháp nhân, logo, footer pháp lý); `BrandCode` trên lead / cơ hội / đồng ý giữ dạng mã, kiểm theo danh mục từ Phase B | FEAT-18 |
| `AS-B-12` | Cửa sổ tin OA tư vấn | Tham số cấu hình, mặc định **48 giờ** sau tin cuối của khách (nguồn bên thứ ba, phải đối chiếu Zalo — TBD-CRM-B02) | FEAT-17 |
| `AS-B-13` | Mục đích đồng ý theo loại tin | `Transactional` (xác nhận lịch, nhắc hồ sơ): không cần đồng ý tiếp thị nhưng vẫn ghi nhật ký + kiểm tra khách chưa từ chối liên lạc; `CustomerCare` → `CONSULT_ON_REQUEST`; `Marketing` → `MARKETING_SAME_BRAND` theo kênh × thương hiệu. Ánh xạ là cấu hình trên mẫu | FEAT-17 |

---

## 3. HIỆN TRẠNG NỀN TẢNG & CHIẾN LƯỢC TÁI SỬ DỤNG

| Thành phần | Hiện trạng (2026-12-01) | Phase B |
|---|---|---|
| Outbox (`System_OutboxMessages`, `OutboxProcessor`, `EventDispatcher`) | Có; **chỉ chạy khi gọi tay** `POST /system/outbox/process`; idempotency lưu trong bộ nhớ; chỉ workflow phát sự kiện | CR-SYS-02: hosted service chạy định kỳ + bảng `System_OutboxConsumerLog` |
| Email (`Sys_EmailMessages`, `IEmailQueue`, `EmailDispatchHostedService`) | Có; gửi nội bộ; dev ghi file `.eml`; HTML cứng `EmailLayout` | Dùng cho thông báo nội bộ (bản tin, bắt buộc) và làm kênh Email của hub |
| Chuông "Việc cần chú ý" (`Header.tsx`) | Chỉ cộng đếm 3 nguồn ở client; `NotificationBell.tsx` là code chết | Thay bằng chuông FND-NTF, giữ 3 nguồn cũ làm mục "Việc cần làm" |
| Job nền | 4 `BackgroundService` có cờ cấu hình; không Hangfire / Quartz | Thêm `OutboxDispatch`, `TimerDispatch`, `NotificationDigest`, `MessageDispatch` cùng mẫu |
| Lịch làm việc / ngày lễ | **Chưa có** | FND-CAL mới |
| SLA lead (`SlaDeadlineUtc`, `IsSlaBreached`) | Cột có, **không code nào ghi** | FEAT-15 ghi + dùng |
| Workflow lead `RECLAIM` | Có trong định nghĩa `CRM_LEAD_LIFECYCLE`, chưa ai gọi | Worker SLA gọi |
| Sổ đồng ý (`PRIVACY`, A5) | `sp_Prv_Consent_Check`, `PrvConsentEvaluator` | Hub kiểm trước mọi tin gửi khách |
| Thương hiệu | `BrandCode` chuỗi tự do, không danh mục | `Comm_Brands` |
| Nhà cung cấp SMS / Zalo | **Chưa có** | Adapter + Sandbox |

**Nguyên tắc:** thông báo nội bộ (FND-NTF) và tin gửi khách (Communication Hub) là hai đường riêng; tin gửi khách **luôn** qua kiểm tra đồng ý. Mọi sự kiện kích hoạt thông báo / SLA đi qua outbox (không gọi trực tiếp trong request) để không ghi đôi.

---

## 4. KIẾN TRÚC TỔNG THỂ PHASE B

```mermaid
graph TD
    subgraph CRM["CRM (nguồn sự kiện)"]
        LEAD["Crm_Leads / Assign / Log / Reclaim"]
        OPP["Crm_Opportunities / chuyển stage"]
        SEND["Gửi tin 1-1 (lead / cơ hội)"]
    end
    OUT["System_OutboxMessages"] --> DISP["OutboxDispatchHostedService (CR-SYS-02)"]
    LEAD --> OUT
    OPP --> OUT
    DISP --> H1["CrmSlaEventHandler → Sys_Timers"]
    DISP --> H2["CrmNotificationEventHandler → INotificationService"]
    TMR["TimerDispatchHostedService"] --> SLA["CrmSlaTimerHandler: Warn / Breach / Reclaim / Remind"]
    SLA --> OUT
    CAL["FND-CAL: Sys_BusinessCalendars"] --> H1
    H2 --> NTF["FND-NTF: Ntf_Notifications (inbox) + Ntf_Deliveries"]
    NTF --> BELL["Chuông + hộp thư (polling)"]
    NTF --> MAIL["Sys_EmailMessages (bắt buộc / bản tin)"]
    SEND --> HUB["Communication Hub: Comm_Messages"]
    HUB --> CONS["Sổ đồng ý: kiểm tra mục đích × kênh × thương hiệu"]
    HUB --> TPL["Comm_Templates + Comm_Brands + Comm_SenderIdentities"]
    HUB --> MD["MessageDispatchHostedService"]
    MD --> ADP["Adapter: ZNS / OA / SMS (Sandbox) / Email"]
    ADP -.webhook trạng thái / tin đến.-> HUB
    HUB --> OUT
    TL["sp_Crm_Timeline_Get"] --> UI["Dòng thời gian lead / cơ hội"]
```

---

## 5. MÔ HÌNH DỮ LIỆU

Quy ước như Phase A (§5 của spec A): `Id` GUID, `CreatedAtUtc/ByUserId`, `UpdatedAtUtc/ByUserId`, `RowVersion`, migration viết tay `2026MMDD_00NN_…`.

### 5.1. Nền tảng

#### A. CR-SYS-02 — Outbox bền vững
| Bảng | Cột chính | Ghi chú |
|---|---|---|
| `System_OutboxConsumerLog` | `MessageId`, `ConsumerName`, `ProcessedAtUtc`, `Succeeded`, `Error?` | `PK(MessageId, ConsumerName)`; thay `MemoryIdempotencyStore`; mỗi handler chạy đúng 1 lần / message |

#### B. FND-CAL — Lịch làm việc
| Bảng | Cột chính | Ghi chú |
|---|---|---|
| `Sys_BusinessCalendars` | `Code`, `Name`, `TimeZoneId` (`SE Asia Standard Time` / `Korea Standard Time`), `LegalEntityId?`, `IsDefault` | `UQ(Code)`; tối đa 1 mặc định |
| `Sys_BusinessCalendarHours` | `CalendarId`, `DayOfWeek` (0–6), `StartTime`, `EndTime` | Nhiều khoảng / ngày được (nghỉ trưa) |
| `Sys_BusinessCalendarHolidays` | `CalendarId`, `Date`, `Name`, `IsWorkingDay` (ngày làm bù) | `UQ(CalendarId, Date)` |
| `Org_Branches` / `Org_BusinessUnits` (đổi) | thêm `BusinessCalendarId?` | Phân giải: chi nhánh → khối → pháp nhân → mặc định |

#### C. FND-TMR — Hẹn giờ
| Bảng | Cột chính | Ghi chú |
|---|---|---|
| `Sys_Timers` | `TimerType` (`CRM_LEAD_SLA_WARN`, `CRM_LEAD_SLA_BREACH`, `CRM_LEAD_RECLAIM`, `CRM_FOLLOWUP_REMIND`, `NTF_ESCALATE`, `NTF_DIGEST`…), `EntityType`, `EntityId`, `DueAtUtc`, `PayloadJson`, `Status` (`Pending` / `Fired` / `Cancelled` / `Failed`), `Attempts`, `FiredAtUtc?`, `CorrelationKey` | Index `(Status, DueAtUtc)`; `UQ(TimerType, EntityId, CorrelationKey) WHERE Status = Pending` — đặt lại hẹn giờ cùng khóa thì hủy cái cũ |

#### D. FND-NTF — Thông báo
| Bảng | Cột chính | Ghi chú |
|---|---|---|
| `Ntf_EventDefinitions` | `Code` (`NTF-CRM-01`…), `Module`, `Name`, `Severity` (`Info` / `Warning` / `Critical`), `IsMandatory`, `DefaultChannels` (JSON: `InApp`, `Email`, `Digest`), `TitleTemplate`, `BodyTemplate`, `DeepLinkTemplate`, `EscalateAfterMinutes?`, `EscalateToResolver?`, `IsActive` | Seed §6.4; nội dung là dữ liệu |
| `Ntf_Notifications` | `EventCode`, `RecipientUserId`, `Title`, `Body`, `DeepLink`, `EntityType`, `EntityId`, `Severity`, `IsRead`, `ReadAtUtc?`, `IsArchived`, `CorrelationKey`, `EscalationLevel` | Hộp thư in-app; index `(RecipientUserId, IsRead, CreatedAtUtc DESC)`; `UQ(EventCode, RecipientUserId, CorrelationKey)` chống trùng |
| `Ntf_Deliveries` | `NotificationId`, `Channel` (`InApp` / `Email` / `Digest`), `Status` (`Pending` / `Sent` / `Skipped` / `Failed`), `SkipReason?` (`QuietHours`, `PreferenceOff`), `EmailMessageId?`, `AttemptedAtUtc` | Nhật ký gửi |
| `Ntf_UserPreferences` | `UserId`, `EventCode`, `Channel`, `IsEnabled` | Sự kiện bắt buộc bỏ qua tắt |
| `Ntf_UserSettings` | `UserId`, `QuietHoursStart?`, `QuietHoursEnd?`, `DigestEnabled`, `DigestTime` (mặc định 08:00), `TimeZoneId?` | |

### 5.2. CRM — SLA & phân bổ (FEAT-15)
| Bảng | Cột chính | Ghi chú |
|---|---|---|
| `Crm_SlaPolicies` | `BusinessUnitId?` (null = mặc định), `PriorityTier` (`Hot` / `Warm` / `Cold`), `FirstResponseMinutes`, `WarnAtPercents` (JSON, mặc định `[50,80]`), `ReclaimAfterMinutes` (mặc định 120, null = không thu hồi), `IsActive` | `UQ(BusinessUnitId, PriorityTier)` |
| `Crm_SlaViolations` | `LeadId`, `AssignedToUserId`, `SlaDeadlineUtc`, `BreachedAtUtc`, `ReclaimedAtUtc?`, `MinutesOverdue`, `PolicyId` | Append-only; báo cáo theo người |
| `Crm_AssignmentPools` | `Code`, `Name`, `BusinessUnitId`, `BranchId?`, `ProgramId?`, `Strategy` (`RoundRobin`), `WipLimit` (mặc định 50), `IsActive`, `LastAssignedMemberId?` | Ứng viên chọn theo (khối, chi nhánh, chương trình) cụ thể nhất |
| `Crm_AssignmentPoolMembers` | `PoolId`, `UserId`, `IsActive`, `Weight` (mặc định 1), `DisplayOrder` | |
| `Crm_Leads` (đổi) | dùng `SlaDeadlineUtc`, `IsSlaBreached`; thêm `SlaPolicyId?`, `SlaWarnedPercent?`, `ReinteractedAtUtc?` (huy hiệu "Mới tương tác lại") | |
| `Crm_ConsultationLogs` (đổi) | dùng `FollowUpDateUtc` để nhắc (Sys_Timers `CRM_FOLLOWUP_REMIND`, trước 30 phút) | |

### 5.3. Communication Hub (FEAT-17, FEAT-18) — tầng platform, tiền tố `Comm_`
| Bảng | Cột chính | Ghi chú |
|---|---|---|
| `Comm_Brands` | `Code` (`SHD_KOREA`…), `Name`, `LegalEntityId`, `LogoDocumentId?`, `EmailFooterHtml`, `SmsSignature`, `IsActive` | |
| `Comm_SenderIdentities` | `BrandCode`, `Channel` (`Email` / `Zns` / `ZaloOa` / `Sms`), `ProviderCode` (`Sandbox`, `ZaloOpenApi`, `SmsVendorX`, `SmtpQueue`), `SenderAddress` (email from / OA id / brandname SMS), `DisplayName`, `ConfigJson` (không chứa bí mật; bí mật ở cấu hình máy chủ theo `SecretRef`), `IsDefault`, `IsActive` | `UQ(BrandCode, Channel, SenderAddress)` |
| `Comm_Templates` | `Code`, `Name`, `Channel`, `BrandCode?`, `Language`, `MessageClass` (`Transactional` / `CustomerCare` / `Marketing`), `ConsentPurposeCode?`, `CurrentVersionId?`, `AllowSmsFallback`, `FallbackTemplateId?`, `Status` (`Active` / `Archived`) | |
| `Comm_TemplateVersions` | `TemplateId`, `VersionNo`, `Subject?`, `Body` (cú pháp `{{lead.fullName}}`), `Parameters` (JSON: tham số ZNS ↔ trường trộn), `ExternalTemplateId?` (ZNS), `ExternalStatus?` (`Pending` / `Approved` / `Rejected`, đồng bộ từ nhà cung cấp), `Status` (`Draft` / `PendingApproval` / `Approved` / `Rejected` / `Superseded`), `ApprovedByUserId?`, `ApprovedAtUtc?`, `RejectReason?` | Bất biến sau `Approved` |
| `Comm_Messages` | `Direction` (`Out` / `In`), `Channel`, `BrandCode?`, `TemplateVersionId?`, `ContactPointId?` (Prv), `ToAddress` (E.164 / email / ZaloUserId), `RenderedSubject?`, `RenderedBody`, `RelatedEntityType` / `RelatedEntityId` (lead / cơ hội), `LeadId?`, `SenderUserId?`, `Status` (`Queued` / `Sending` / `Sent` / `Delivered` / `Read` / `Failed` / `Blocked` / `Received`), `BlockReason?` (`NO_CONSENT`, `WITHDRAWN`, `QUOTA`, `WINDOW_CLOSED`, `TEMPLATE_NOT_APPROVED`, `NO_ADDRESS`), `ConsentCheckJson` (kết quả kiểm tra + eventId), `ParentMessageId?` (fallback), `ConversationId?`, `ProviderMessageId?`, `ErrorCode?`, `ErrorMessage?`, `QueuedAtUtc`, `SentAtUtc?`, `DeliveredAtUtc?` | Index `(LeadId, CreatedAtUtc)`, `(ProviderMessageId)` |
| `Comm_MessageEvents` | `MessageId`, `EventType` (`Queued` / `Sent` / `Delivered` / `Read` / `Failed` / `FallbackTriggered` / `Blocked`), `PayloadJson`, `OccurredAtUtc` | Append-only — nhật ký gửi |
| `Comm_Conversations` | `Channel` (`ZaloOa`), `BrandCode`, `ExternalUserId` (ZaloUserId), `ContactPointId?`, `LeadId?`, `LastInboundAtUtc`, `LastOutboundAtUtc`, `AssignedToUserId?` | Cửa sổ tương tác tính từ `LastInboundAtUtc` |
| `Comm_ExternalIdentities` | `Channel`, `BrandCode`, `ExternalUserId`, `ContactPointId?`, `VerifiedAtUtc?` | Ánh xạ ZaloUserId ↔ SĐT |
| `Comm_Quotas` | `BusinessUnitId?`, `Channel`, `DailyLimit`, `WarnPercent` | Đếm từ `Comm_Messages` trong ngày (giờ VN) |
| `Comm_UnsubscribeTokens` | `Token` (ngẫu nhiên 32 byte, lưu băm), `ContactPointId`, `BrandCode?`, `PurposeCodes`, `MessageId`, `ExpiresAtUtc`, `UsedAtUtc?` | Trang hủy đăng ký công khai |

---

## 6. ĐẶC TẢ CHI TIẾT

### 6.1. CR-SYS-02 — Chạy outbox tự động
- `OutboxDispatchHostedService` (cờ `Outbox:DispatchEnabled`, chu kỳ `Outbox:DispatchIntervalSeconds` = 5) gọi `OutboxProcessor` theo lô; API xử lý tay giữ nguyên.
- `System_OutboxConsumerLog` thay `MemoryIdempotencyStore`: mỗi (message, handler) xử lý đúng một lần kể cả khi khởi động lại; handler lỗi được thử lại tối đa 5 lần rồi ghi `Failed`.
- Đăng ký handler theo `IEventHandler<T>` hiện có; sự kiện CRM là record trong `ShdOneErp.Domain.Events.Crm`.
- **Sự kiện CRM bắt đầu phát (đóng AS-A-26):** `CrmLeadCreated`, `CrmLeadAssigned` (kèm `SlaDeadlineUtc`), `CrmLeadContacted` (nhật ký tư vấn đầu tiên), `CrmLeadReclaimed`, `CrmLeadReinteracted` (ingest trùng), `CrmOpportunityStageChanged`, `CrmOpportunityWon`, `CrmStageGateOverridden`, `CrmLeadMerged`, `CrmParticipantAdded`, `CrmPartiesRealized`; Privacy: `ConsentWithdrawn` (đã có).

### 6.2. FND-CAL / FND-TMR
- `IBusinessCalendarService.AddWorkingMinutes(calendarId, startUtc, minutes)` và `WorkingMinutesBetween(calendarId, fromUtc, toUtc)`: tính theo múi giờ của lịch, bỏ ngày nghỉ, cộng ngày làm bù; thuần logic có test bảng quyết định (BR-CRM-005).
- Phân giải lịch: chi nhánh → khối → pháp nhân → lịch mặc định.
- `ITimerService.ScheduleAsync(type, entityType, entityId, dueAtUtc, payload, correlationKey)` (thêm vào context, lưu cùng nghiệp vụ); `CancelAsync(type?, entityId, correlationKey?)`.
- `TimerDispatchHostedService` (cờ `Timers:DispatchEnabled`, chu kỳ 30 giây): lấy hẹn giờ đến hạn (`UPDLOCK, READPAST` để chạy song song an toàn), gọi `ITimerHandler` theo `TimerType`, đánh dấu `Fired` / `Failed`.
- Màn `SCR-SYS-CAL` "Lịch làm việc": giờ theo thứ, ngày nghỉ theo năm, gán cho khối / chi nhánh; quyền `system.calendar.manage`.

### 6.3. CRM-FEAT-15 — SLA, cảnh báo, thu hồi, phân bổ vòng tròn
**Main flow — giao lead:**
1. Khi lead chuyển sang `Assigned` (giao tay, tạo có người phụ trách, phân bổ tự động): lấy chính sách SLA (khối + mức ưu tiên → mặc định); `SlaDeadlineUtc = AddWorkingMinutes(lịch của chi nhánh / khối, AssignedAtUtc, FirstResponseMinutes)`.
2. Đặt hẹn giờ `CRM_LEAD_SLA_WARN` cho mỗi mốc % (50%, 80% của số phút làm việc), `CRM_LEAD_SLA_BREACH` tại hạn, `CRM_LEAD_RECLAIM` tại hạn + `ReclaimAfterMinutes` (phút làm việc). Khóa tương quan = `AssignedAtUtc` để giao lại thì hủy hẹn giờ cũ.
3. Phát `CrmLeadAssigned` → NTF-CRM-01 (Hot → NTF-CRM-02).

**Dừng SLA:** nhật ký tư vấn đầu tiên sau khi giao (bất kỳ kết quả) hoặc tin gửi thành công do người phụ trách gửi qua hub → hủy mọi hẹn giờ SLA của lead; ghi `FirstContactedAtUtc`. Đổi mức ưu tiên khi chưa liên hệ → tính lại hạn từ `AssignedAtUtc`.

**Cảnh báo / vi phạm / thu hồi (worker):**
- `SLA_WARN`: còn chưa liên hệ → NTF-CRM-03 cho người phụ trách; mốc ≥ 50% với lead Hot → thêm trưởng nhóm (NTF-CRM-02).
- `SLA_BREACH`: `IsSlaBreached = 1`; ghi `Crm_SlaViolations`; NTF-CRM-04 cho người phụ trách + trưởng nhóm.
- `RECLAIM`: còn chưa liên hệ, lead vẫn `Assigned` → workflow `RECLAIM` (comment hệ thống "Quá hạn SLA N phút"), xóa người phụ trách, `ReclaimedAtUtc`; phát `CrmLeadReclaimed` → NTF-CRM-04 (người cũ, trưởng nhóm, người mới); nếu có nhóm phân bổ → giao vòng tròn ngay (bước 1 lặp lại).

**Phân bổ vòng tròn (BR-CRM-007):** lead mới chưa giao (tạo / ingest / thu hồi) ở khối có nhóm phân bổ đang hoạt động → chọn nhóm cụ thể nhất (chi nhánh + chương trình > chi nhánh > khối); thành viên kế tiếp sau `LastAssignedMemberId` còn hoạt động, có quyền làm việc với lead (như `CheckAssignableAsync`), **chưa đạt WIP** (đếm lead `Assigned` / `Contacted` / `Qualified`); không ai đủ điều kiện → để "Chưa giao" + NTF cho trưởng nhóm. Lead do người dùng tạo và tự nhận không qua vòng tròn.

**Rotting cơ hội:** `Crm_PipelineStages.RottingDays` (đã có) → hằng ngày tính cơ hội mở có `StageEnteredAtUtc` quá N ngày → NTF-CRM-10 vào bản tin (không hẹn giờ từng thẻ).

**UI:**
- Danh sách lead: cột "SLA" đếm ngược (xanh / vàng ≥ 50% / đỏ vi phạm), view hệ thống "Vi phạm SLA" và "Sắp vi phạm".
- Trang lead: dải SLA (hạn, còn lại theo giờ làm việc, lịch áp dụng).
- `SCR-CRM-13` "SLA & phân bổ": chính sách theo khối × mức ưu tiên, nhóm phân bổ + thành viên + WIP, báo cáo vi phạm theo người / tuần.

**Business rules:** BR-CRM-004..007 (giữ giá trị), BR-CRM-034..036 (§7).
**Permission:** `crm.sla.manage` (chính sách, nhóm phân bổ), `crm.sla.view` (báo cáo vi phạm).

**Acceptance criteria:**
- *Given* lịch 08:00–18:00 T2–T7 và lead Hot giao 17:55 thứ Sáu, *Then* `SlaDeadlineUtc` = 08:10 thứ Bảy (giờ VN).
- *Given* lead Warm giao 10:00, *When* 11:00 chưa có nhật ký, *Then* người phụ trách có NTF-CRM-03 "còn 60 phút".
- *Given* lead quá hạn + 120 phút làm việc chưa có nhật ký, *Then* lead về `New`, có `Crm_SlaViolations`, được giao cho thành viên kế tiếp chưa đạt WIP, 3 người nhận NTF-CRM-04.
- *Given* tư vấn viên ghi nhật ký trước hạn, *Then* mọi hẹn giờ SLA của lead bị hủy, không có cảnh báo nào sau đó.

### 6.4. CRM-FEAT-16 — Trung tâm thông báo
**Danh mục sự kiện seed (mã giữ theo benchmark §5.B.1):**
| Mã | Sự kiện nguồn | Người nhận | Kênh mặc định | Bắt buộc |
|---|---|---|---|:-:|
| `NTF-CRM-01` | `CrmLeadAssigned` | Người phụ trách | In-app | ✔ |
| `NTF-CRM-02` | Lead Hot được giao / chưa liên hệ ở 50% SLA | Người phụ trách; trưởng nhóm ở 50% | In-app + Email | ✔ |
| `NTF-CRM-03` | SLA sắp vi phạm | Người phụ trách | In-app | ✔ |
| `NTF-CRM-04` | Vi phạm SLA / thu hồi | Người phụ trách cũ, trưởng nhóm, người mới | In-app + Email | ✔ |
| `NTF-CRM-05` | Nhắc hẹn gọi lại (`FollowUpDateUtc` − 30 phút) | Người ghi nhật ký | In-app | ✔ |
| `NTF-CRM-06` | Khách nhắn tin đến (Zalo OA / Email trả lời) | Người phụ trách lead | In-app | |
| `NTF-CRM-07` | `CrmOpportunityStageChanged` (cơ hội của tôi, người khác chuyển) | Người phụ trách | In-app | |
| `NTF-CRM-10` | Cơ hội "rotting" | Người phụ trách (bản tin), trưởng nhóm (bản tin) | Bản tin | |
| `NTF-CRM-11` | Hạn kỳ nhập học còn ≤ 14 ngày, cơ hội chưa tới stage Báo giá | Người phụ trách, trưởng nhóm | In-app + Bản tin | |
| `NTF-CRM-13` | Lead tương tác lại / ingest trùng (`CrmLeadReinteracted`) | Người phụ trách | In-app | |
| `NTF-CRM-14` | Khách rút đồng ý / hủy đăng ký | Người phụ trách, người có `privacy.consent.admin` | In-app | ✔ |
| `NTF-CRM-16` | Vượt điều kiện stage (`CrmStageGateOverridden`) | Trưởng nhóm | In-app | |

**Bộ chọn người nhận** (đều lọc GBAC — người nhận phải xem được bản ghi): `Owner`, `PreviousOwner`, `Actor`, `ScopePermission(permission)` (AS-B-10), `GlobalPermission(permission)`.

**Quy trình:** handler sự kiện → `INotificationService.PublishAsync(eventCode, entity, payload, correlationKey)` → phân giải người nhận → render tiêu đề / nội dung (trường trộn của sự kiện) → `Ntf_Notifications` (chống trùng theo khóa) → kênh theo tùy chọn người dùng (bắt buộc: không tắt được) → giờ yên lặng: chỉ hoãn Email (in-app vẫn vào hộp thư) → nhật ký `Ntf_Deliveries`.

**Bản tin hằng ngày:** 08:00 theo múi giờ người dùng (`NTF_DIGEST` hẹn giờ theo người): thông báo chưa đọc 24h qua + mục bản tin (rotting, hạn kỳ) → một email qua `Sys_EmailMessages`.

**Leo thang:** sự kiện có `EscalateAfterMinutes` (mặc định NTF-CRM-04 = 60) chưa đọc → gửi tiếp `ScopePermission(crm.lead.assign)` cấp khối, `EscalationLevel + 1`, tối đa 1 lần ở Phase B.

**UI:**
- Chuông trên header: số chưa đọc (polling 30 giây), danh sách 20 mới nhất (mức độ, thời gian tương đối, đánh dấu đã đọc, "Đọc tất cả"), nhóm "Việc cần làm" giữ 3 nguồn cũ (nghỉ việc, quyết định HR, công việc).
- Trang `/notifications`: hộp thư đầy đủ, lọc theo module / đã đọc / mức độ, lưu trữ.
- Trang tùy chọn: ma trận sự kiện × kênh, giờ yên lặng, giờ bản tin.
- Màn quản trị `SCR-SYS-NTF`: danh mục sự kiện (bật / tắt, kênh mặc định, nội dung, leo thang), nhật ký gửi.

**API:** `GET /api/v1/notifications?unreadOnly=&module=&page=`, `GET /notifications/unread-count`, `POST /notifications/{id}/read`, `POST /notifications/read-all`, `POST /notifications/{id}/archive`, `GET/PUT /notifications/preferences`, `GET/PUT /api/v1/system/notification-events/{code}`.
**Permission:** mọi người dùng đăng nhập (hộp thư của mình); `system.notification.manage` (danh mục sự kiện).

**Acceptance criteria:**
- *Given* người dùng tắt Email cho NTF-CRM-07, *Then* vẫn có in-app, `Ntf_Deliveries` ghi `Skipped / PreferenceOff` cho Email.
- *Given* NTF-CRM-04 là bắt buộc, *When* người dùng cố tắt, *Then* API từ chối `NTF_MANDATORY`.
- *Given* tư vấn viên khối Đức, *When* lead khối Hàn vi phạm SLA, *Then* họ không nhận thông báo (GBAC).
- *Given* cùng sự kiện xử lý lại 2 lần (outbox retry), *Then* chỉ có 1 thông báo.

### 6.5. CRM-FEAT-18 — Thương hiệu, danh tính gửi, mẫu tin
- Danh mục `Comm_Brands`; từ Phase B, `BrandCode` nhập trên lead / cơ hội / sổ đồng ý phải thuộc danh mục (dữ liệu cũ không khớp được báo trong màn quản trị, không chặn đọc).
- Danh tính gửi theo (thương hiệu × kênh); bí mật nhà cung cấp không lưu DB (`ConfigJson.SecretRef` trỏ tới cấu hình máy chủ).
- Mẫu tin có phiên bản: `Draft` → gửi duyệt → `Approved` (người có `comm.template.approve`; mẫu `Marketing` bắt buộc duyệt, `Transactional` / `CustomerCare` người soạn có quyền duyệt được tự duyệt) → bản mới thay bản cũ (`Superseded`).
- ZNS: phiên bản phải có `ExternalTemplateId` + `ExternalStatus = Approved` (đồng bộ từ nhà cung cấp; Sandbox tự duyệt sau N giây cấu hình) mới gửi được; tham số ZNS ánh xạ từ trường trộn.
- **Trường trộn allowlist:** `lead.fullName`, `lead.code`, `student.fullName`, `contact.fullName`, `owner.fullName`, `owner.phone`, `branch.name`, `branch.address`, `brand.name`, `program.name`, `intake.name`, `intake.startDate`, `opportunity.code`, `followUp.dateTime`, `unsubscribe.url` (bắt buộc với Email `Marketing`). Trường rỗng → giá trị mặc định khai báo `{{owner.phone | default: "1900…"}}`; trường không thuộc allowlist → lỗi khi lưu mẫu.
- Giới hạn: SMS 160 ký tự không dấu / 70 có dấu mỗi đoạn (cảnh báo số đoạn), ZNS ≤ 400 ký tự (AS-B-12 nguồn bên thứ ba), Email tiêu đề ≤ 200.
- **Xem trước:** render với một lead / cơ hội thật (chỉ trong phạm vi xem của người dùng) hoặc dữ liệu mẫu.
- **UI `SCR-CRM-14` "Mẫu tin & thương hiệu":** tab Thương hiệu, Danh tính gửi, Mẫu tin (lọc kênh / thương hiệu / trạng thái, soạn + chèn trường trộn + xem trước, gửi duyệt, duyệt / từ chối, lịch sử phiên bản).
- **Permission:** `comm.brand.manage`, `comm.template.manage`, `comm.template.approve`.

### 6.6. CRM-FEAT-17 — Communication Hub (gửi khách 1-1, hộp thư 2 chiều)
**Main flow — gửi từ lead / cơ hội:**
1. Tư vấn viên bấm "Gửi tin" → chọn kênh → chọn mẫu đã duyệt (lọc theo thương hiệu của bản ghi) hoặc soạn tự do (chỉ tin OA tư vấn trong cửa sổ, Email `CustomerCare`) → chọn người nhận trong gia đình (participant có SĐT / email / ZaloUserId).
2. Xem trước nội dung đã trộn + kết quả kiểm tra (đồng ý, quota, cửa sổ OA, danh tính gửi).
3. Gửi → `Comm_Messages (Queued)` + `Comm_MessageEvents` trong cùng transaction; kiểm tra lại ở server (không tin kết quả xem trước).
4. `MessageDispatchHostedService` (cờ `Comm:DispatchEnabled`, chu kỳ 5 giây) gọi adapter theo danh tính gửi → `Sent` + `ProviderMessageId`, hoặc `Failed` (thử lại 3 lần với lỗi tạm thời).
5. Webhook trạng thái → `Delivered` / `Read` / `Failed`; ZNS `Failed` + mẫu cho phép fallback → tạo tin SMS con (`ParentMessageId`), kiểm tra đồng ý lại cho kênh SMS.
6. Phát `CommMessageSent` → dòng thời gian; dừng SLA nếu người gửi là người phụ trách (AS-B-08).

**Kiểm tra trước khi gửi (thứ tự, dừng ở lỗi đầu tiên — ghi `Blocked` + lý do):**
| Bước | Điều kiện | Lý do chặn |
|---|---|---|
| 1 | Có địa chỉ đích cho kênh | `NO_ADDRESS` |
| 2 | Mẫu / phiên bản `Approved` (ZNS: `ExternalStatus = Approved`) | `TEMPLATE_NOT_APPROVED` |
| 3 | Đồng ý: `Marketing` → `check(contact, MARKETING_SAME_BRAND, kênh, thương hiệu) = Granted`; `CustomerCare` → `CONSULT_ON_REQUEST` Granted **hoặc** khách nhắn đến trong 7 ngày; `Transactional` → không có trạng thái `Withdrawn/Denied` cho mọi mục đích của thương hiệu | `NO_CONSENT` / `WITHDRAWN` |
| 4 | Tin OA tự do: `now − LastInboundAtUtc ≤ cửa sổ` (AS-B-12) | `WINDOW_CLOSED` |
| 5 | Quota khối × kênh × ngày chưa vượt | `QUOTA` |
Kết quả kiểm tra (trạng thái + `eventId` của sổ đồng ý) lưu ở `ConsentCheckJson` — bằng chứng đã kiểm tra.

**Tin đến (Zalo OA):** webhook → tìm `Comm_ExternalIdentities` (ZaloUserId → contact point → participant → lead) → `Comm_Messages (In, Received)` + cập nhật `Comm_Conversations.LastInboundAtUtc` → `CrmLeadReinteracted` / NTF-CRM-06; không khớp ai → hàng chờ "Tin chưa gán" trong hộp thư hub (người có `comm.inbox.manage` gán vào lead, lưu ánh xạ).
**Email đến:** ngoài phạm vi Phase B (cần đồng bộ hộp thư FEAT-19); trả lời email có thể ghi tay.

**Hủy đăng ký một chạm:** Email `Marketing` bắt buộc có `{{unsubscribe.url}}` → `GET /p/unsubscribe/{token}` (công khai, không đăng nhập) → trang xác nhận theo thương hiệu (chọn mục đích muốn dừng, mặc định mục đích của tin) → sổ đồng ý `Withdraw` (`CaptureMethod = Unsubscribe`, bằng chứng: IP, user agent, mã tin) → NTF-CRM-14. Token dùng một lần, hết hạn 180 ngày, lưu dạng băm.

**Webhook:** `POST /api/v1/comm/webhooks/{providerCode}` (công khai, xác thực chữ ký do adapter thực hiện; Sandbox dùng khóa bí mật cấu hình), idempotent theo `ProviderMessageId + EventType`.

**UI:**
- Nút "Gửi tin" trên trang lead / cơ hội (drawer: kênh, mẫu, người nhận, xem trước, kết quả kiểm tra rõ ràng từng bước).
- `SCR-CRM-15` "Hộp thư khách hàng": hội thoại Zalo OA theo người phụ trách / khối, tin chưa gán, trả lời trong cửa sổ.
- `SCR-CRM-16` "Nhật ký gửi": lọc theo kênh / trạng thái / lý do chặn / thương hiệu / khối; chi tiết sự kiện gửi; quota hôm nay.

**Permission:** `comm.message.send` (gửi 1-1 trong phạm vi bản ghi hoặc lead của mình), `comm.inbox.view`, `comm.inbox.manage`, `comm.log.view`, `comm.quota.manage`.

**Acceptance criteria:**
- *Given* phụ huynh chưa đồng ý `MARKETING_SAME_BRAND` cho Zalo × SHD_KOREA, *When* gửi ZNS mẫu Marketing, *Then* tin `Blocked / NO_CONSENT`, không gọi adapter, nhật ký có kết quả kiểm tra.
- *Given* ZNS thất bại (Sandbox giả lập lỗi), mẫu cho phép fallback, *Then* tạo SMS con, kiểm tra đồng ý kênh SMS, gửi; dòng thời gian hiện cả hai.
- *Given* khách nhắn OA lúc 10:00 hôm qua, cửa sổ 48h, *When* tư vấn viên trả lời tự do lúc 09:00 hôm nay, *Then* gửi được; sau 10:00 ngày kia → `WINDOW_CLOSED`.
- *Given* khách bấm link hủy đăng ký, *Then* `check(...)` trả `Withdrawn` ngay; link bấm lần 2 hiện "đã hủy trước đó".
- *Given* khối đạt quota SMS ngày, *Then* tin SMS mới `Blocked / QUOTA`, quản trị nhận cảnh báo ở 80%.

### 6.7. CRM-FEAT-27 — Dòng thời gian hợp nhất & thao tác nhanh
- `sp_Crm_Timeline_Get(@CurrentUserId, @LeadId?, @OpportunityId?, @Types?, @Before?, @PageSize)`: hợp nhất theo thời gian:
  | Loại | Nguồn |
  |---|---|
  | `Call` / `Meeting` / `Zalo` (nhật ký) | `Crm_ConsultationLogs` |
  | `Touchpoint` | `Crm_LeadTouchpoints` |
  | `Status` | `Wf_History` của lead và các cơ hội của lead (gồm `MIGRATE_VERSION`) |
  | `MessageOut` / `MessageIn` | `Comm_Messages` (+ trạng thái cuối) |
  | `Consent` | `Prv_ConsentEvents` trên điểm liên lạc của gia đình |
  | `Sla` | `Crm_SlaViolations`, thu hồi |
  | `Merge` / `Household` | `Crm_LeadMerges`, thêm / bớt người trong gia đình |
  Phạm vi: lead xem được hoặc có cơ hội xem được (như A5); số điện thoại / nội dung tin che theo quyền PII; phân trang theo con trỏ thời gian.
- **Thao tác nhanh** trên đầu dòng thời gian: Ghi cuộc gọi (composer hiện có), Gửi tin (FEAT-17), Hẹn gọi lại (đặt `FollowUpDateUtc` → nhắc), Ghi chú (nhật ký kênh `Note` — thêm giá trị kênh `Note` không tính là liên hệ, không dừng SLA).
- Trang lead / cơ hội: thay 3 thẻ rời (nhật ký, điểm chạm, lịch sử) bằng một thẻ "Dòng thời gian" có bộ lọc chip theo loại; giữ thẻ cũ thu gọn một sprint rồi bỏ.

---

## 7. QUY TẮC NGHIỆP VỤ MỚI (BR-CRM-034 → BR-CRM-041)

| Mã | Quy tắc | Feature |
|---|---|---|
| `BR-CRM-034` | Thời hạn SLA tính bằng **phút làm việc** theo lịch của chi nhánh (→ khối → pháp nhân → mặc định); lead đến ngoài giờ bắt đầu đếm từ giờ làm việc kế tiếp. | 15 |
| `BR-CRM-035` | Một lead chỉ có một bộ hẹn giờ SLA đang hiệu lực (theo lần giao gần nhất); giao lại / đổi mức ưu tiên trước khi liên hệ thì tính lại, hẹn giờ cũ bị hủy. | 15 |
| `BR-CRM-036` | Thu hồi tự động chỉ áp cho lead còn `Assigned` và chưa có nhật ký tư vấn kể từ lần giao; mỗi lần thu hồi ghi một vi phạm không xóa được. | 15 |
| `BR-CRM-037` | Thông báo chỉ gửi cho người xem được bản ghi (GBAC); sự kiện bắt buộc không tắt được nhưng email của chúng tuân theo giờ yên lặng (hoãn, không bỏ). | 16 |
| `BR-CRM-038` | Mọi tin gửi khách phải qua kiểm tra trước khi gửi (§6.6) và lưu kết quả; không có đường gửi khách nào bỏ qua hub. | 17 |
| `BR-CRM-039` | Mẫu `Marketing` phải được duyệt bởi người khác người soạn; Email `Marketing` phải chứa link hủy đăng ký. | 18 |
| `BR-CRM-040` | Nhật ký gửi (`Comm_MessageEvents`) chỉ ghi thêm; nội dung đã render được lưu nguyên văn tại thời điểm gửi. | 17 |
| `BR-CRM-041` | Fallback ZNS → SMS chỉ khi mẫu cho phép và kênh SMS cũng qua kiểm tra đồng ý; không fallback cho tin `Marketing`. | 17 |

---

## 8. PHÂN QUYỀN & REGISTRY

### 8.1. Quyền mới
| Permission | Mô tả | Rủi ro |
|---|---|:-:|
| `system.calendar.manage` | Quản lý lịch làm việc, ngày nghỉ | Confidential |
| `system.notification.manage` | Danh mục sự kiện thông báo, nhật ký gửi | Confidential |
| `crm.sla.view` | Xem báo cáo vi phạm SLA | Internal |
| `crm.sla.manage` | Chính sách SLA, nhóm phân bổ | Confidential |
| `comm.brand.manage` | Thương hiệu, danh tính gửi | Restricted |
| `comm.template.manage` | Soạn mẫu tin | Confidential |
| `comm.template.approve` | Duyệt mẫu tin | Confidential |
| `comm.message.send` | Gửi tin 1-1 cho khách | Confidential |
| `comm.inbox.view` / `comm.inbox.manage` | Xem / gán hội thoại khách | Confidential |
| `comm.log.view` | Xem nhật ký gửi | Confidential |
| `comm.quota.manage` | Quota theo khối × kênh | Restricted |

### 8.2. Ma trận vai trò (bổ sung)
| Quyền | AdminGroup | Admin CRM trung tâm | Admin BU | SalesManager | SalesStaff | MarketingStaff | DPO |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `crm.sla.view` | ✔ | ✔ | ✔ | ✔ | | | |
| `crm.sla.manage` | ✔ | ✔ | ✔ (BU) | | | | |
| `comm.template.manage` | ✔ | ✔ | ✔ | ✔ | | ✔ | |
| `comm.template.approve` | ✔ | ✔ | | ✔ | | ✔ (Marketing Lead) | |
| `comm.message.send` | ✔ | | | ✔ | ✔ (lead của mình) | | |
| `comm.inbox.view` / `.manage` | ✔ | | | ✔ / ✔ | ✔ / | | |
| `comm.log.view` | ✔ | ✔ | ✔ | ✔ | | ✔ | ✔ |
| `comm.brand.manage`, `comm.quota.manage` | ✔ | ✔ | | | | | |

### 8.3. Registry (FND-04)
Module mới `NOTIFICATION` (platform: `system.notification`), `COMMUNICATION` (platform: `comm.hub`, `comm.templates`), feature CRM `crm.leads.routing_sla` (đã có mã ở catalog FEAT-05), `crm.timeline`.

---

## 9. SỰ KIỆN (OUTBOX)

| Event | Phát khi | Payload chính | Người dùng Phase B |
|---|---|---|---|
| `CrmLeadAssigned` | Giao (tay / tự động / tạo) | `leadId`, `assignedToUserId`, `previousUserId?`, `slaDeadlineUtc`, `priorityTier`, `source` | SLA, NTF-01/02 |
| `CrmLeadContacted` | Nhật ký đầu tiên sau giao | `leadId`, `userId`, `logId` | Hủy hẹn giờ SLA |
| `CrmLeadReclaimed` | Thu hồi | `leadId`, `fromUserId`, `minutesOverdue`, `violationId` | NTF-04, phân bổ lại |
| `CrmLeadReinteracted` | Ingest trùng / tin đến | `leadId`, `channel` | NTF-13 / NTF-06, huy hiệu |
| `CrmOpportunityStageChanged` | Chuyển stage (đã đặc tả ở A) | như spec A §9 | NTF-07 |
| `CrmStageGateOverridden` | Vượt điều kiện | như spec A §9 | NTF-16 |
| `CommMessageSent` / `CommMessageFailed` / `CommMessageReceived` | Hub | `messageId`, `leadId`, `channel`, `status` | Dòng thời gian, SLA, NTF-06 |
| `ConsentWithdrawn` | Sổ đồng ý (đã có) | như A5 | NTF-14, hủy tin đang chờ của contact point |

---

## 10. CHANGE REQUEST VÀO NỀN TẢNG

| Mã | Nền tảng | Nội dung | Ưu tiên |
|---|---|---|:-:|
| `CR-SYS-02` | Outbox | Hosted service chạy outbox + `System_OutboxConsumerLog` thay idempotency trong bộ nhớ | Chặn |
| `CR-SYS-03` | FND-CAL (mới) | Lịch làm việc + `IBusinessCalendarService` | Chặn |
| `CR-SYS-04` | FND-TMR (mới) | `Sys_Timers` + `ITimerService` + worker | Chặn |
| `CR-SYS-05` | FND-NTF (mới) | `Ntf_*` + `INotificationService` + API hộp thư + chuông | Chặn |
| `CR-SYS-06` | Email | Cho phép `IEmailQueue` gửi tới địa chỉ ngoài (khách) với `Category = Comm` và `MessageId` liên kết; giữ `EmailLayout` cho nội bộ | Cao |
| `CR-ORG-01` | Org | `BusinessCalendarId` trên chi nhánh / khối | Cao |

---

## 11. DỮ LIỆU KHỞI TẠO

- Lịch `VN_DEFAULT` (08:00–18:00 T2–T7, `SE Asia Standard Time`) mặc định; `KR_SEOUL` (09:00–18:00 T2–T6, `Korea Standard Time`). Ngày nghỉ 2027: 01/01, 30/04, 01/05, 02/09, 03/09 (TBD-CRM-B03: Tết Âm lịch, Giỗ Tổ — PO nhập).
- Chính sách SLA mặc định: Hot 15 / Warm 120 / Cold 1440 phút, cảnh báo 50% và 80%, thu hồi +120 phút.
- 12 sự kiện NTF-CRM (§6.4) với nội dung tiếng Việt.
- Thương hiệu: tạo từ các `BrandCode` đang dùng trên lead / cơ hội (dữ liệu dev: `SHD_KOREA`, `SHD`), PO bổ sung danh sách chính thức (TBD-CRM-B04).
- Danh tính gửi Sandbox cho mỗi thương hiệu × (ZNS, ZaloOa, Sms); Email dùng `SmtpQueue`.
- 3 mẫu ví dụ (đã duyệt): ZNS "Xác nhận lịch tư vấn" (`Transactional`), SMS "Nhắc bổ sung hồ sơ" (`CustomerCare`), Email "Thông tin kỳ nhập học" (`Marketing`, có link hủy).
- Quota mặc định: ZNS 1000 / SMS 500 / Email 2000 mỗi khối mỗi ngày (cấu hình).

---

## 12. MÀN HÌNH

| Mã | Màn hình | Nội dung chính | Feature |
|---|---|---|---|
| `SCR-SYS-CAL` | Lịch làm việc | Giờ theo thứ, ngày nghỉ theo năm, gán khối / chi nhánh, thử tính hạn | FND-CAL |
| `SCR-SYS-NTF` | Sự kiện thông báo | Danh mục, kênh mặc định, nội dung, leo thang, nhật ký gửi | FND-NTF |
| `SCR-NTF-01` | Chuông + hộp thư + tùy chọn | Header, `/notifications`, `/notifications/preferences` | FEAT-16 |
| `SCR-CRM-13` | SLA & phân bổ | Chính sách, nhóm phân bổ, báo cáo vi phạm | FEAT-15 |
| `SCR-CRM-14` | Mẫu tin & thương hiệu | Thương hiệu, danh tính gửi, mẫu có phiên bản + duyệt | FEAT-18 |
| `SCR-CRM-15` | Hộp thư khách hàng | Hội thoại Zalo OA, tin chưa gán | FEAT-17 |
| `SCR-CRM-16` | Nhật ký gửi | Tin theo trạng thái / lý do chặn, quota | FEAT-17 |
| `SCR-CRM-09` (nâng cấp) | Record lead / cơ hội | Dải SLA, nút Gửi tin, dòng thời gian hợp nhất + thao tác nhanh | 15, 17, 27 |
| `SCR-CRM-03` (nâng cấp) | Danh sách lead | Cột SLA đếm ngược, huy hiệu "Mới tương tác lại", view "Vi phạm SLA" / "Sắp vi phạm" | 15 |
| `SCR-PUB-01` | Hủy đăng ký (công khai) | Trang theo thương hiệu, chọn mục đích, xác nhận | 17 |

---

## 13. KẾ HOẠCH TRIỂN KHAI ĐỀ XUẤT

| Sprint | Hạng mục | Kết quả kiểm chứng được |
|---|---|---|
| **B0** | CR-SYS-02 (outbox tự chạy), CR-SYS-03 (lịch làm việc + màn), CR-SYS-04 (hẹn giờ), phát sự kiện CRM (AS-A-26) | Test bảng quyết định tính phút làm việc; outbox xử lý sự kiện CRM tự động, chạy lại không trùng |
| **B1** | CR-SYS-05 FND-NTF lõi (hộp thư, chuông, tùy chọn, NTF-CRM-01/13/14/16), thay chuông header | Giao lead → người nhận thấy thông báo trong 30 giây |
| **B2** | FEAT-15 (chính sách, hạn SLA, cảnh báo, vi phạm, thu hồi, phân bổ vòng tròn, cột SLA, SCR-CRM-13) + NTF-CRM-02/03/04/05 | Tiêu chí B-1, B-2, B-3 |
| **B3** | FEAT-16 hoàn thiện: bản tin hằng ngày, giờ yên lặng, leo thang, NTF-CRM-07/10/11, SCR-SYS-NTF | Bản tin 08:00 nhận được (file .eml dev); leo thang khi chưa đọc |
| **B4** | FEAT-18 (thương hiệu, danh tính gửi, mẫu + trường trộn + duyệt) | Mẫu Marketing tự duyệt bị từ chối; xem trước với lead thật |
| **B5** | FEAT-17 (hub, adapter Sandbox, kiểm tra trước khi gửi, fallback, webhook, tin đến OA, hủy đăng ký, nhật ký gửi, hộp thư) | Tiêu chí B-4, B-5 |
| **B6** | FEAT-27 (dòng thời gian + thao tác nhanh), dọn thẻ cũ, UAT Phase B | Tiêu chí B-6; UAT trên dữ liệu dev |

**Tiến độ (2026-12-01):**
| Sprint | Trạng thái | Migration | Ghi chú kiểm chứng trên DB dev |
|---|---|---|---|
| B0 | Xong | 0090, 0093 | Outbox tự chạy. Phát hiện khi kiểm thử B2: cột `System_OutboxMessages.Status` là NVARCHAR nhưng EF ghi số → dispatcher lỗi mọi lượt; sửa EF lưu tên enum + 0093 chuẩn hóa dữ liệu cũ |
| B1 | Xong | 0091 | Hộp thư, chuông, tùy chọn, NTF-CRM-01/02/07/13/14/16 |
| B2 | Xong | 0092 | Lead Hot: hạn 15 phút làm việc, 2 cảnh báo NTF-CRM-03, vi phạm NTF-CRM-04 + `Crm_SlaViolations`; SCR-CRM-13 `/crm/leads/sla`, cột SLA, dải SLA. Thu hồi + vòng tròn kiểm bằng test |
| B3 | Xong | 0094 | Bản tin (.eml dev, 1 lần/ngày/người, khóa `Ntf_Runs`), job 07:30 NTF-CRM-10/11, leo thang NTF-CRM-04 sau 60 phút (test), nhật ký gửi ở `/admin/notification-events?tab=log`. Bản tin + job quét chạy bằng hosted service quét mỗi phút (không dùng hẹn giờ `NTF_DIGEST` theo người) |
| B4 | Xong | 0095 | `Comm_Brands` / `Comm_SenderIdentities` / `Comm_Templates` / `Comm_TemplateVersions`; seed tạm SHD, SHD_KOREA + danh tính Sandbox (TBD-CRM-B04). Trên DB dev: mẫu SMS CustomerCare tự duyệt khi gửi; mẫu Email Marketing chờ duyệt, người soạn duyệt bị chặn (BR-CRM-039); trường ngoài allowlist bị từ chối; xem trước với lead thật LD-202612-00008. ZNS Sandbox: duyệt phía nhà cung cấp ngay khi duyệt nội bộ (không chờ N giây). Màn `/comm/templates` (SCR-CRM-14) |
| B5 | Xong | 0096 | Hub + kiểm tra 6 bước (thêm bước 6 `NO_SENDER` — danh tính gửi), adapter Sandbox (lỗi giả lập: địa chỉ kết thúc `0000`; tự phát `Delivered`) + SmtpQueue (.eml), dispatcher 5 giây, fallback ZNS → SMS, webhook ký HMAC idempotent, tin đến OA (khớp SĐT → lead, không khớp → chưa gán), hủy đăng ký một chạm, quota + NTF-COMM-01. Trên DB dev (LD-202612-00008): SMS bị chặn `NO_CONSENT` → khách nhắn OA (webhook) → NTF-CRM-06 → SMS CustomerCare qua (tin đến ≤ 7 ngày) + trả lời OA trong cửa sổ → `Delivered`; tin của người phụ trách hủy hẹn giờ thu hồi (AS-B-08). Diễn giải: tin `Transactional` chỉ chặn khi `CONSULT_ON_REQUEST` bị rút / từ chối (không chặn vì rút đồng ý tiếp thị); thiếu thương hiệu trên lead → lấy thương hiệu của pháp nhân |
| B6 | Xong — chờ UAT PO | 0097 | `sp_Crm_Timeline_Get` + `GET /crm/leads/{id}/timeline`, `/crm/opportunities/{id}/timeline` (con trỏ thời gian; mục trùng thời điểm ở ranh giới trang dời sang trang sau), che SĐT / nội dung tin khi không phụ trách và không có `party.pii.view`. Kênh nhật ký `Note` (ghi chú / hẹn gọi lại) không dừng SLA, không đổi trạng thái. Thẻ "Dòng thời gian" + thao tác nhanh trên trang lead / cơ hội; thẻ cũ thu gọn "Thẻ cũ (sẽ bỏ)". Lead đã chuyển đổi: chưa có API nhật ký trên cơ hội → thao tác ghi bị tắt trên trang cơ hội. Checklist UAT: `CRM_PHASE_B_UAT.md` |

**Rủi ro:**
| Rủi ro | Giảm thiểu |
|---|---|
| Chưa có hợp đồng Zalo / SMS (ASN-14) | Adapter Sandbox, hợp đồng adapter rõ ràng; khi có nhà cung cấp chỉ thêm adapter + cấu hình |
| Quy định Zalo (cửa sổ, tag, giới hạn ký tự) chỉ có từ nguồn bên thứ ba | Mọi giá trị là cấu hình; TBD-CRM-B02 đối chiếu tài liệu chính thức trước khi bật adapter thật |
| Worker chạy trên nhiều instance | `UPDLOCK, READPAST` cho hẹn giờ / tin; consumer log khóa theo (message, consumer) |
| Thông báo quá nhiều gây nhiễu | Tùy chọn theo người, bản tin, chống trùng theo khóa, leo thang tối đa 1 cấp |

---

## 14. YÊU CẦU PHI CHỨC NĂNG

| Hạng mục | Yêu cầu |
|---|---|
| Độ trễ | Sự kiện → thông báo in-app ≤ 15 giây (P95) khi worker chạy 5 giây; hẹn giờ đến hạn được xử lý ≤ 60 giây |
| Bền vững | Hẹn giờ, outbox, tin chờ gửi sống sót khi khởi động lại; xử lý đúng một lần theo (message, consumer) |
| Bảo mật | Webhook xác thực chữ ký; trang hủy đăng ký dùng token băm, một lần; nội dung tin che theo PII; bí mật nhà cung cấp không lưu DB |
| Kiểm toán | Nhật ký gửi append-only; thay đổi chính sách SLA, mẫu, quota ghi `Audit_SystemLogs` |
| Kiểm thử | Bảng quyết định lịch làm việc (qua đêm, cuối tuần, ngày lễ, làm bù, múi giờ Seoul); kiểm tra trước khi gửi (mọi lý do chặn); test tích hợp worker bằng đồng hồ giả (`TimeProvider`) |

---

## 15. CÂU HỎI MỞ (TBD-CRM-B01 → B06)

| Mã | Câu hỏi | Đề xuất mặc định |
|---|---|---|
| `TBD-CRM-B01` | Có cho xin gia hạn SLA (có duyệt) không? | Không ở Phase B; làm cùng phê duyệt Phase C |
| `TBD-CRM-B02` | Quy định Zalo hiện hành: cửa sổ tin OA, tag ZNS, giới hạn ký tự, gửi theo ZaloUserId | Đối chiếu tài liệu Zalo / hợp đồng trước khi bật adapter thật |
| `TBD-CRM-B03` | Lịch nghỉ lễ chính thức SHD (Tết Âm lịch, Giỗ Tổ, nghỉ bù) từng năm | PO / HR nhập trên màn Lịch làm việc |
| `TBD-CRM-B04` | Danh sách thương hiệu chính thức, pháp nhân sở hữu, domain email, OA, brandname SMS | PO cung cấp |
| `TBD-CRM-B05` | Có tạo việc (WorkTasks) từ dòng thời gian CRM không? | Phase C cùng automation |
| `TBD-CRM-B06` | Quota ngày theo khối × kênh và ngân sách | Số mặc định §11, PO điều chỉnh |

Câu hỏi gốc **Q-07, Q-17** đã đóng theo AS-B-02, AS-B-01 (DEC-15); **Q-08** áp dụng mặc định AS-B-04, số quota chờ PO (TBD-CRM-B06). ASN-14 (hợp đồng Zalo / SMS) không chặn Phase B nhờ AS-B-05.
