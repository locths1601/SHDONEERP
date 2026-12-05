# CRM — LUỒNG MÀN HÌNH, LUỒNG NGHIỆP VỤ & LUỒNG DỮ LIỆU (UI/UX WORKFLOW & DATAFLOW)
Mã tài liệu: `BUS-DOC-02-15` | Phiên bản: `1.0.0` | Ngày: `2026-12-02`
Phạm vi: hiện trạng sau Phase A (A0–A5) + Phase B (B0–B6). Thay cho bản v1 [CRM_PROCESS_MAP.md](CRM_PROCESS_MAP.md), [CRM_UI_UX_SPEC.md](CRM_UI_UX_SPEC.md).
Đọc kèm: [CRM_SYSTEM_HANDOVER.md](CRM_SYSTEM_HANDOVER.md) (kiến trúc, API, migration, quyền).
Sơ đồ viết bằng Mermaid (xem được trên GitHub / VS Code / Obsidian).

---

## 1. BẢN ĐỒ MÀN HÌNH

### 1.1. Menu & route

| Nhóm menu | Màn | Route | Mã màn | Quyền xem |
|---|---|---|---|---|
| CRM | Lead | `/crm/leads` | SCR-CRM-03 | `crm.lead.view` hoặc `crm.lead.own` (lọc phạm vi trong SP) |
| CRM | Trang lead | `/crm/leads/:id` | SCR-CRM-09 | như trên |
| CRM | Cơ hội (Kanban / List) | `/crm/opportunities` | SCR-CRM-04 | `crm.opportunity.view` hoặc cơ hội của mình |
| CRM | Trang cơ hội | `/crm/opportunities/:id` | SCR-CRM-09 | như trên |
| CRM | SLA & phân bổ lead | `/crm/leads/sla` | SCR-CRM-13 | `crm.sla.view` (sửa: `crm.sla.manage`) |
| CRM | Chương trình & kỳ nhập học | `/crm/admin/programs` | SCR-CRM-08 | `crm.program.view` |
| CRM | Pipeline | `/crm/admin/pipelines` | SCR-CRM-06 | `crm.pipeline.view` |
| CRM | Pipeline Designer | `/crm/admin/pipelines/:pipelineId/versions/:versionId` | SCR-CRM-07 | `crm.pipeline.view` (sửa: `.configure`, xuất bản: `.publish`) |
| CRM | Mẫu checklist | `/crm/admin/checklist-templates` | SCR-CRM-12 | `crm.pipeline.view` |
| CRM | Đồng ý & quyền riêng tư | `/crm/admin/consent` | SCR-CRM-11 | đăng nhập (sửa: `privacy.consent.admin`) |
| CRM | Mẫu tin & thương hiệu | `/comm/templates` | SCR-CRM-14 | `comm.template.manage` hoặc `comm.brand.manage` |
| CRM | Hộp thư khách hàng | `/comm/inbox` | SCR-CRM-15 | `comm.inbox.view` |
| CRM | Nhật ký gửi tin | `/comm/messages` | SCR-CRM-16 | `comm.log.view` |
| Của tôi | Thông báo | `/notifications`, `/notifications/preferences` | SCR-NTF-01 | đăng nhập |
| Quản trị hệ thống | Lịch làm việc | `/admin/calendars` | SCR-SYS-CAL | xem: đăng nhập; sửa: `system.calendar.manage` |
| Quản trị hệ thống | Sự kiện thông báo (+ Nhật ký gửi) | `/admin/notification-events` | SCR-SYS-NTF | `system.notification.manage` |
| Công khai | Hủy đăng ký | `/p/unsubscribe/:token` | SCR-PUB-01 | không đăng nhập |
| Header | Chuông thông báo | mọi trang | SCR-NTF-01 | đăng nhập |

### 1.2. Bố cục chính (quy chuẩn `.claude/rules` 20 / 25 + skill `.agents/skills/erp-*`)

- **Quy tắc 2 hàng:** mỗi trang danh sách tối đa 2 hàng trên lưới (tiêu đề + tab / thanh công cụ). Bộ lọc phụ nằm trong popover, hiện chip trên cùng hàng.
- **Form tạo / sửa** dùng `SideDrawer` (70% / 100% màn hình, bật / tắt toàn màn); xác nhận phá hủy dùng modal.
- **Trạng thái** dùng `StatusBadge`; người dùng hiển thị bằng `EmployeeNameTag`; trạng thái lọc / tab / bản ghi đang mở lưu trong URL.
- **Kiểm tra bố cục** ở 1280×540, 1440×800, 900×600, 375×812 — không cuộn ngang cấp trang (đã kiểm từng sprint).

| Màn | Bố cục |
|---|---|
| Danh sách lead | Thanh view đã lưu (Lead của tôi đang mở, Lead mới 7 ngày, Nghi trùng, …) · tìm kiếm · bộ lọc (trạng thái, ưu tiên, chi nhánh, SLA Running / Breached, "Mới tương tác lại") · lưới: mã + huy hiệu tương tác lại, SĐT (che theo quyền), trạng thái, **SLA đếm ngược** (xanh / hổ phách < 20% hoặc < 30 phút / đỏ "Quá hạn"), ưu tiên, nghi trùng, chương trình, người phụ trách, đơn vị, điểm chạm, tương tác gần nhất · chọn 2–3 dòng → Hợp nhất |
| Trang lead | Header (mã, trạng thái, người phụ trách, nút Gửi tin / Chuyển giao / hành động vòng đời / Chuyển thành cơ hội) · **dải SLA** (trạng thái, hạn, phút làm việc còn lại, thanh tiến độ, số lần vi phạm, mã lịch) · **Dòng thời gian** (thao tác nhanh: Ghi cuộc gọi / Gửi tin / Hẹn gọi lại / Ghi chú; chip lọc loại; nhóm theo ngày; "Xem thêm") · Gia đình · Đồng ý liên lạc (ma trận mục đích × điểm liên lạc) · Nghi trùng · Thẻ cũ (thu gọn, sẽ bỏ) |
| Cơ hội | Chọn pipeline · Kanban theo stage cấu hình (tổng / trọng số theo cột, kéo thả qua popup điều kiện) hoặc List (chọn cột, gom nhóm) · view đã lưu |
| Trang cơ hội | Path bar (stage, hướng dẫn, trường chính) · checklist · gia đình · dòng thời gian (ghi nhật ký tắt — TODO-CRM-01) · popup điều kiện stage (điền trường thiếu ngay trong popup, vượt điều kiện có lý do ≥ 20 ký tự) · hộp thoại "Tạo hồ sơ khách hàng" khi Won |
| Gửi tin (drawer) | Kênh (Email / Zalo ZNS / Zalo OA / SMS) · người nhận trong gia đình (địa chỉ che) · mẫu đã duyệt theo thương hiệu, hoặc soạn tự do (Zalo OA / Email) · xem trước đã trộn · **6 bước kiểm tra** Đạt / Không đạt / Bỏ qua · nút Gửi chỉ bật khi đạt |
| Hộp thư khách hàng | 2 khung (≥ 768px): danh sách hội thoại (Của tôi / Chưa gán / Tất cả, chưa đọc, cửa sổ OA còn N giờ) + luồng tin; trả lời chỉ khi đã gắn lead và cửa sổ mở; "Gán vào lead". < 768px: 1 khung + nút quay lại |
| Mẫu tin & thương hiệu | Tab Mẫu tin (lọc kênh / thương hiệu / loại / trạng thái / chờ duyệt) + drawer chi tiết (chèn trường trộn, bộ đếm SMS / ZNS / tiêu đề, xem trước dữ liệu mẫu hoặc lead thật, lưu nháp / gửi duyệt / duyệt / từ chối, lịch sử phiên bản) · tab Thương hiệu (+ cảnh báo mã chưa có trong danh mục) · tab Danh tính gửi |

---

## 2. HÀNH TRÌNH THEO VAI TRÒ

### 2.1. Tư vấn viên (`crm.lead.own`, `crm.lead.create`, `comm.message.send`)

```mermaid
flowchart LR
  A[Chuông: NTF-CRM-01 / 02<br/>được giao lead] --> B[Danh sách lead<br/>view 'Lead của tôi đang mở'<br/>sắp xếp theo hạn SLA]
  B --> C[Trang lead]
  C --> D{Liên hệ khách}
  D -->|Gọi / gặp| E[Ghi cuộc gọi<br/>kết quả 'Kết nối' → Đã liên hệ<br/>SLA dừng]
  D -->|Nhắn| F[Gửi tin theo mẫu / Zalo OA<br/>kiểm tra đồng ý tự động]
  D -->|Chưa được| G[Hẹn gọi lại / Ghi chú<br/>SLA vẫn chạy]
  E --> H{Đủ điều kiện?}
  H -->|Có| I[Đánh giá đạt → Chuyển thành cơ hội]
  H -->|Không| J[Đánh dấu mất / Loại<br/>bắt buộc lý do]
  I --> K[Trang cơ hội: kéo qua giai đoạn<br/>điền trường / checklist trong popup]
  K --> L[Won → tạo hồ sơ học viên]
```

### 2.2. Trưởng nhóm (`crm.lead.view/edit/assign`, `crm.sla.view`, `comm.log.view`)
- Theo dõi lead chưa giao, giao tay / chuyển giao; nhận NTF-CRM-04 (vi phạm / thu hồi), bản "Leo thang:" nếu thông báo vi phạm chưa ai đọc sau 60 phút; NTF-CRM-16 (vượt điều kiện stage).
- `/crm/leads/sla?tab=violations`: tỷ lệ vi phạm theo tư vấn viên; bản tin 08:00 gồm cơ hội lâu không hoạt động (NTF-CRM-10), sắp hạn kỳ (NTF-CRM-11).

### 2.3. Quản trị CRM / khối
- Chương trình & kỳ → Pipeline (tạo từ mẫu → sửa stage / điều kiện → gửi duyệt → xuất bản → chuyển dữ liệu sang phiên bản mới) → Mẫu checklist.
- SLA: chính sách theo khối × Hot / Warm / Cold, nhóm phân bổ (thứ tự vòng tròn, giới hạn WIP). Lịch làm việc + ngày nghỉ + gán khối / chi nhánh.
- Thông báo: bật / tắt sự kiện, kênh mặc định, nội dung, leo thang; xem nhật ký gửi.

### 2.4. Marketing (`comm.template.manage` / `.approve`, `comm.brand.manage`)
- Soạn mẫu (trường trộn allowlist) → gửi duyệt → người khác duyệt (Marketing bắt buộc, BR-CRM-039) → bản mới thay bản cũ. Quản lý thương hiệu, danh tính gửi, hạn mức.

### 2.5. DPO / pháp chế (`privacy.consent.admin`, `privacy.consent.export`)
- `/crm/admin/consent`: mục đích, thông báo bảo mật có phiên bản, tra cứu theo SĐT / email, xuất bằng chứng, đối soát.

---

## 3. MÁY TRẠNG THÁI

### 3.1. Lead (workflow `CRM_LEAD_LIFECYCLE`)

```mermaid
stateDiagram-v2
  [*] --> New: Tạo tay / ingest
  New --> Assigned: ASSIGN (tay / khi tạo / vòng tròn)
  Recycled --> Assigned: ASSIGN
  Assigned --> New: RECLAIM (quá hạn SLA + 120' làm việc)
  Assigned --> Contacted: LOG_CONTACT (nhật ký 'kết nối' đầu tiên)
  Contacted --> Qualified: QUALIFY
  New --> Disqualified: DISQUALIFY (lý do)
  Contacted --> Disqualified: DISQUALIFY
  Contacted --> Lost: MARK_LOST (lý do)
  Qualified --> Lost: MARK_LOST
  Lost --> Recycled: RECYCLE
  Disqualified --> Recycled: RECYCLE
  Qualified --> Converted: CONVERT (tạo cơ hội)
  Converted --> [*]
```

Ghi chú: ghi chú (kênh `Note`) không đổi trạng thái và không dừng SLA; tin gửi thành công do chính người phụ trách gửi dừng SLA (AS-B-08) nhưng không đổi trạng thái.

### 3.2. SLA phản hồi của một lần giao

```mermaid
stateDiagram-v2
  [*] --> Running: Giao lead → hạn = giao + N phút làm việc
  Running --> Met: Nhật ký liên hệ / tin do người phụ trách gửi
  Running --> Running: Cảnh báo 50%, 80% (NTF-CRM-03, lead Hot báo cả trưởng nhóm)
  Running --> Breached: Đến hạn (NTF-CRM-04, ghi Crm_SlaViolations)
  Breached --> Reclaimed: + 120' làm việc (RECLAIM, giao vòng tròn)
  Breached --> Met: Liên hệ muộn
  Reclaimed --> [*]
  Met --> [*]
```

### 3.3. Cơ hội
Stage do pipeline cấu hình (ví dụ `KR_D41_B2C`: SURVEY → ROADMAP → ELIGIBILITY → QUOTE → NEGOTIATION → (ON_HOLD) → CONTRACT_SIGNED = Won / LOST = Lost).
Mỗi stage có `Category` (Open / OnHold / Won / Lost), điều kiện Entry / Exit (trường bắt buộc, checklist, người trong gia đình, đồng ý, kỳ nhập học, PartyRealization),
chế độ `Free` hoặc `Strict` (ma trận bước chuyển). Won → hiện thực hóa Party (STU-…, REL-…). Pipeline xuất bản phiên bản mới → chuyển cơ hội bằng `MIGRATE_VERSION`.

### 3.4. Phiên bản pipeline / mẫu tin

```mermaid
stateDiagram-v2
  state "Pipeline version" as P {
    [*] --> Draft
    Draft --> PendingApproval: Gửi duyệt (kiểm BR-CRM-018..023)
    PendingApproval --> Draft: Từ chối (lý do)
    PendingApproval --> Published: Xuất bản (biên dịch workflow)
    Published --> Superseded: Bản mới xuất bản
  }
  state "Template version" as T {
    [*] --> TDraft
    TDraft --> Pending: Gửi duyệt
    Pending --> Approved: Duyệt (Marketing: người khác người soạn)
    Pending --> Rejected: Từ chối (lý do)
    Rejected --> TDraft: Sửa
    Approved --> TSuperseded: Bản mới được duyệt
  }
```
Mẫu Transactional / CustomerCare: người soạn có quyền duyệt → gửi duyệt là tự duyệt. ZNS cần thêm `ExternalStatus = Approved` từ nhà cung cấp.

### 3.5. Tin nhắn (Comm_Messages)

```mermaid
stateDiagram-v2
  [*] --> Blocked: Kiểm tra trước khi gửi không đạt
  [*] --> Queued: Đạt 6 bước
  Queued --> Sending: Dispatcher
  Sending --> Sent: Adapter OK
  Sending --> Queued: Lỗi tạm thời (thử lại ≤ 3)
  Sending --> Failed: Lỗi vĩnh viễn → fallback SMS (ZNS, không Marketing)
  Sent --> Delivered: Webhook
  Delivered --> Read: Webhook
  Sent --> Failed: Webhook lỗi → fallback
  [*] --> Received: Tin đến (Zalo OA)
```

---

## 4. LUỒNG DỮ LIỆU

### 4.1. Lead vào hệ thống, trùng lặp, phân bổ

```mermaid
sequenceDiagram
  participant U as Tư vấn viên / Form
  participant API as CrmLeadsController
  participant S as CrmLeadService
  participant D as CrmDuplicateService (Party_DuplicateRules)
  participant WF as Workflow CRM_LEAD_LIFECYCLE
  participant DB as SQL (Crm_Leads, Touchpoints, Participants, Prv_*)
  participant OB as Outbox
  U->>API: POST /crm/leads (hoặc /ingest)
  API->>S: Create
  S->>D: Đánh giá trùng (CRM_LEAD_CREATE)
  alt Block cùng khối
    D-->>S: tạo tay → 409 DUPLICATE_LEAD / ingest → ghi touchpoint vào lead cũ + MarkReinteracted
  else Warn
    D-->>S: tạo + liên kết PossibleDuplicate
  end
  S->>WF: Start (New) → ASSIGN (nếu giao ngay)
  S->>DB: Lead + gia đình + đồng ý (consents[]) + touchpoint
  S->>OB: CrmLeadCreated, CrmLeadAssigned (cùng transaction)
  OB-->>OB: SLA engine: chưa giao → phân bổ vòng tròn (bỏ qua người đạt WIP)
  OB-->>OB: Thông báo NTF-CRM-01 / 02 cho người nhận
```

### 4.2. SLA, hẹn giờ, thông báo, leo thang, bản tin

```mermaid
flowchart TD
  A[CrmLeadAssigned<br/>outbox] --> B[CrmSlaEngine.StartSla<br/>lịch: chi nhánh → khối → pháp nhân → VN_DEFAULT]
  B --> C[(Sys_Timers<br/>WARN 50/80, BREACH, RECLAIM)]
  L[Nhật ký liên hệ / tin của người phụ trách<br/>CrmLeadContacted] --> X[Hủy hẹn giờ SLA]
  C -->|đến hạn, TimerDispatch 30s| D{Lead còn Assigned,<br/>cùng người, chưa liên hệ?}
  D -->|Không| Z[Bỏ qua]
  D -->|WARN| E[NTF-CRM-03]
  D -->|BREACH| F[Crm_SlaViolations + NTF-CRM-04<br/>+ hẹn giờ NTF_ESCALATE 60']
  D -->|RECLAIM| G[Workflow RECLAIM → New<br/>giao vòng tròn + NTF-CRM-04]
  F --> H{Sau 60' chưa đọc?}
  H -->|Có| I[Bản 'Leo thang:' cho người có crm.lead.assign]
  E & F & G & I --> N[(Ntf_Notifications + Ntf_Deliveries)]
  N --> P{Kênh}
  P -->|In-app| Q[Chuông / hộp thư]
  P -->|Email, ngoài giờ yên lặng| R[Sys_EmailMessages]
  P -->|Email trong giờ yên lặng / kênh Bản tin| S[Chờ bản tin]
  S --> T[NotificationDigest 08:00 theo người<br/>+ job 07:30 NTF-CRM-10/11<br/>khóa Ntf_Runs: 1 lần / ngày]
  T --> R
```

### 4.3. Cơ hội, điều kiện stage, Won

```mermaid
sequenceDiagram
  participant U as Người dùng
  participant API as CrmOpportunitiesController
  participant G as CrmStageGateRules
  participant WF as Workflow CRM_PL_mã-pipeline
  participant H as CrmHouseholdService
  U->>API: stage-transitions/preview
  API->>G: Đánh giá Exit (đi tiến) + Entry stage đích<br/>(trường, checklist, gia đình, đồng ý, kỳ, PartyRealization)
  G-->>U: Danh sách chưa đạt (popup)
  U->>API: stage-transitions (giá trị điền thêm / checklist / override + lý do)
  API->>WF: PrepareAction (cùng transaction)
  alt Won
    API->>H: Hiện thực hóa Party (STU-/REL-) nếu không có gì cần quyết định
  end
  API-->>U: OK + outbox CrmOpportunityStageChanged / Won / GateOverridden
```

### 4.4. Đồng ý (sổ đồng ý append-only)

```mermaid
flowchart LR
  A[Ghi đồng ý<br/>form / giấy / lời nói / tại chỗ / hủy đăng ký] --> B[PrivacyConsentLedger.StageEvents<br/>kiểm: bằng chứng, giám hộ (dưới 16), thương hiệu, thông báo bảo mật]
  B --> C[(Prv_ConsentEvents — append-only)]
  B --> D[(Prv_ConsentStates — sự kiện mới nhất theo mục đích × kênh × thương hiệu)]
  B --> E[Outbox ConsentGranted / Withdrawn]
  E --> F[NTF-CRM-14 cho người phụ trách + privacy.consent.admin]
  D --> G[Check trước khi gửi<br/>Unknown = không được liên lạc]
```

### 4.5. Gửi tin cho khách (Communication Hub)

```mermaid
sequenceDiagram
  participant U as Tư vấn viên
  participant Hub as CommHubService / CommSendPlanner
  participant L as Sổ đồng ý
  participant DB as Comm_Messages / Comm_MessageEvents
  participant Dp as MessageDispatch (5s)
  participant Ad as Adapter Sandbox / SmtpQueue (Zalo, SMS thật - backlog)
  participant W as Webhook
  U->>Hub: preview (không lưu)
  Hub-->>U: nội dung đã trộn + 6 bước kiểm tra
  U->>Hub: send
  Hub->>Hub: 1 địa chỉ · 2 mẫu đã duyệt · 3 đồng ý · 4 cửa sổ OA · 5 hạn mức · 6 danh tính gửi
  Hub->>L: CheckAsync(mục đích theo loại tin, kênh, thương hiệu)
  alt Không đạt
    Hub->>DB: Blocked + lý do + ConsentCheckJson
  else Đạt
    Hub->>DB: Queued (+ token hủy đăng ký nếu Email Marketing)
    Dp->>Ad: SendAsync
    Ad-->>Dp: Sent + ProviderMessageId / lỗi
    Dp->>DB: Sent / Retry / Failed (+ fallback SMS con)
    Dp->>Dp: Người gửi = người phụ trách → RecordContact + CrmLeadContacted (dừng SLA)
    W->>DB: Delivered / Read / Failed (idempotent)
  end
```

Mục đích đồng ý theo loại tin (AS-B-13): Marketing → `MARKETING_SAME_BRAND` (theo kênh × thương hiệu); CustomerCare → `CONSULT_ON_REQUEST` **hoặc** khách nhắn đến ≤ 7 ngày;
Transactional → chỉ chặn khi `CONSULT_ON_REQUEST` bị rút / từ chối. Mẫu có thể cấu hình mục đích riêng.

### 4.6. Tin đến Zalo OA & hủy đăng ký

```mermaid
flowchart TD
  A[Webhook POST /comm/webhooks/provider<br/>xác thực chữ ký] --> B{type}
  B -->|status| C[Cập nhật Comm_Messages<br/>idempotent theo ProviderMessageId + EventType]
  B -->|inbound| D[OA → thương hiệu<br/>ZaloUserId → Comm_ExternalIdentities → SĐT]
  D --> E{Khớp lead?}
  E -->|Có| F[Hội thoại gắn lead · Comm_Messages In<br/>lead.MarkReinteracted → NTF-CRM-06]
  E -->|Không| G[Hội thoại 'Chưa gán'<br/>comm.inbox.manage gán tay + lưu ánh xạ]
  H[Khách bấm link trong email Marketing] --> I[/p/unsubscribe/token — công khai/]
  I --> J[Chọn mục đích dừng nhận] --> K[Sổ đồng ý Withdraw<br/>CaptureMethod = Unsubscribe, IP, user agent]
  K --> L[Token dùng 1 lần · NTF-CRM-14]
```

### 4.7. Dòng thời gian hợp nhất

```mermaid
flowchart LR
  subgraph SRC [Nguồn]
    L1[Crm_ConsultationLogs<br/>Call / Meeting / Zalo / Note]
    L2[Crm_LeadTouchpoints]
    L3[Wf_History lead + cơ hội]
    L4[Comm_Messages]
    L5[Prv_ConsentEvents gia đình]
    L6[Crm_SlaViolations]
    L7[Crm_LeadMerges]
    L8[Crm_LeadParticipants thêm / bỏ]
  end
  SRC --> SP[sp_Crm_Timeline_Get<br/>phạm vi: lead xem được hoặc có cơ hội xem được<br/>lọc loại, con trỏ thời gian]
  SP --> Svc[CrmTimelineService<br/>che SĐT / nội dung tin nếu không phụ trách & không có party.pii.view<br/>mục trùng thời điểm ở ranh giới trang dời sang trang sau]
  Svc --> UI[Thẻ Dòng thời gian<br/>chip lọc · nhóm theo ngày · Xem thêm · thao tác nhanh]
```

---

## 5. QUY ƯỚC GIAO DIỆN ĐÃ ÁP DỤNG (tham chiếu khi làm tiếp)

| Chủ đề | Quy ước |
|---|---|
| Nhãn trạng thái tin | Queued "Đang chờ" · Sent "Đã gửi" · Delivered "Đã tới khách" · Read "Đã xem" · Failed "Lỗi" · Blocked "Bị chặn · <lý do>" · Received "Tin đến" |
| Lý do chặn | NO_ADDRESS, TEMPLATE_NOT_APPROVED, NO_CONSENT "Chưa đồng ý", WITHDRAWN "Đã rút đồng ý", WINDOW_CLOSED, QUOTA, NO_SENDER |
| SLA | Running "Còn Xh Ym" (hổ phách khi < 20% hoặc < 30 phút), Breached "Quá hạn"; dải SLA ẩn khi không chạy |
| PII | SĐT / email hiển thị `••••5678` / `a•••@mail.vn`; nội dung tin trong dòng thời gian thay bằng "Nội dung đã ẩn…" |
| Thời gian | Hiển thị giờ Việt Nam `HH:mm dd/MM/yyyy`; tính hạn theo lịch làm việc của chi nhánh / khối |
| Thông báo | Chuông polling 30 giây, đỏ khi có thông báo Khẩn; "Leo thang" là chip tím; bắt buộc (mandatory) không tắt được |
| Tour hướng dẫn | Framework `components/common/onboarding`, phần CRM đang làm theo brief Antigravity (TODO-CRM-08) |
