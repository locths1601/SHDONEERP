# TÀI LIỆU BÀN GIAO PHÂN HỆ CRM (CRM SYSTEM HANDOVER)
Mã tài liệu: `BUS-DOC-02-14` | Phiên bản: `1.0.0` | Ngày: `2026-12-02`
Trạng thái: **Phase A (A0–A5) + Phase B (B0–B6) đã triển khai trên môi trường dev, chờ UAT PO**. Toàn bộ code / migration **chưa commit** (nhánh `main`).

Đọc kèm: [CRM_UIUX_WORKFLOW_AND_DATAFLOW.md](CRM_UIUX_WORKFLOW_AND_DATAFLOW.md) (luồng màn hình, luồng dữ liệu, máy trạng thái) ·
[CRM_PHASE_A_SPECIFICATION.md](CRM_PHASE_A_SPECIFICATION.md) · [CRM_PHASE_B_SPECIFICATION.md](CRM_PHASE_B_SPECIFICATION.md) ·
[CRM_PHASE_B_UAT.md](CRM_PHASE_B_UAT.md) · [CRM_INTEGRATIONS_BACKLOG_SPECIFICATION.md](CRM_INTEGRATIONS_BACKLOG_SPECIFICATION.md).

---

## 0. TÓM TẮT

CRM của SHD OneERP quản lý khách du học từ lúc để lại thông tin tới khi ký hợp đồng:
**lead** (khách quan tâm) → **cơ hội** (nhu cầu rõ, đi qua pipeline cấu hình theo khối) → **Won** (tạo hồ sơ học viên / Party).
Xung quanh là các lớp: gia đình (học sinh – phụ huynh – người chi trả), sổ đồng ý (Privacy), SLA phản hồi theo lịch làm việc,
thông báo nội bộ, gửi tin cho khách qua Communication Hub, và dòng thời gian hợp nhất.

| Phase | Nội dung | Trạng thái |
|---|---|---|
| A0 | Nền cấu hình: workflow có phiên bản, form surfaces, saved views | Xong |
| A1 | Lõi lead v1 (tạo / ingest / giao / nhật ký / vòng đời), chương trình & kỳ nhập học (FEAT-28) | Xong |
| A2 | Pipeline Designer (FEAT-12): nháp → duyệt → xuất bản, diff | Xong |
| A3 | Chuyển lead → cơ hội, stage gating (FEAT-13), checklist, simulator | Xong |
| A4 | Board / List + saved views (FEAT-26), trùng lặp & hợp nhất lead (FEAT-34) | Xong |
| A5 | Gia đình (FEAT-23), sổ đồng ý + module PRIVACY (FEAT-22), chuyển phiên bản pipeline, hiện thực hóa Party khi Won | Xong |
| B0 | Lịch làm việc, hẹn giờ, outbox tự chạy, phát sự kiện CRM | Xong |
| B1 | Thông báo nội bộ (hộp thư, chuông, tùy chọn) | Xong |
| B2 | SLA phản hồi lead, phân bổ vòng tròn, thu hồi (FEAT-15) | Xong |
| B3 | Bản tin hằng ngày, giờ yên lặng, leo thang, NTF-CRM-10/11, nhật ký gửi thông báo (FEAT-16) | Xong |
| B4 | Thương hiệu, danh tính gửi, mẫu tin có phiên bản + duyệt (FEAT-18) | Xong |
| B5 | Communication Hub: gửi 1-1, kiểm tra đồng ý, Sandbox, fallback, webhook, hộp thư OA, hủy đăng ký (FEAT-17) | Xong (kênh thật: backlog) |
| B6 | Dòng thời gian hợp nhất + thao tác nhanh (FEAT-27) | Xong |

---

## 1. KIẾN TRÚC

- **Backend** .NET 10, Clean Architecture: `ShdOneErp.Domain` (entity, sự kiện) → `ShdOneErp.Application` (service, quy tắc) →
  `ShdOneErp.Infrastructure` (EF Core ghi, SP đọc, hosted service) → `ShdOneErp.Api` (controller).
  - **Ghi** qua EF Core (`IShdOneErpDbContext`), **đọc nghiệp vụ** qua stored procedure (`ISpExecutor`, Rule 15) — phạm vi xem lọc trong SP
    (`fn_Crm_VisibleLeads`, `fn_Crm_VisibleOpportunities`).
  - Vòng đời lead / cơ hội chạy trên **workflow engine FND-03** (`CRM_LEAD_LIFECYCLE`; mỗi pipeline xuất bản biên dịch thành `Wf_Definitions CRM_PL_<code>`).
    CRM service là cổng phân quyền (AS-A-13, AS-A-18).
  - **Sự kiện**: entity `AddDomainEvent` → interceptor ghi `System_OutboxMessages` cùng transaction → `OutboxDispatchHostedService` (5 giây) gọi handler,
    nhật ký theo handler `System_OutboxConsumerLog` (mỗi (tin, handler) xử lý đúng một lần).
  - **Hẹn giờ** `Sys_Timers` + `TimerDispatchHostedService` (30 giây), handler theo `TimerType`, thử lại lũy thừa tối đa 5 lần.
  - Việc nền chạy dưới danh tính hệ thống `SystemActor` (user seed `B0000000-0000-0000-0000-000000000001`, cấu hình `Platform:SystemActorUserId`).
- **Frontend** React 18 + TypeScript + Vite, Tailwind, Radix, React Query, Zustand. Mã CRM: `frontend/src/features/crm`, `features/comm`,
  `features/notifications`, `features/calendars`, privacy trong `features/crm` + admin consent.
- **DB** SQL Server, migration viết tay, bất biến sau khi áp (Rule 10).

---

## 2. MIGRATION (đã áp vào `ShdOneErpDb` bằng `database/scripts/apply-migration-manual.ps1`, từng file)

| Migration | Nội dung |
|---|---|
| `20261028_0014` | Bảng `Crm_*` gốc v1 (đăng ký module, schema) |
| `20261127_0071` | A0: nền cấu hình (workflow version, form surfaces, saved views, danh mục) |
| `20261130_0079` | A1: lõi lead, chương trình / kỳ, `fn_Crm_VisibleLeads`, SP lead |
| `20261201_0087` | A3: sequence mã cơ hội |
| `20261201_0088` | A4: hợp nhất / liên kết lead, quy tắc trùng CRM, SP board / list cơ hội, view hệ thống |
| `20261201_0089` | A5: gia đình, module PRIVACY (sổ đồng ý append-only), SP |
| `20261201_0090` | B0: lịch làm việc, hẹn giờ, consumer log outbox, quyền `system.calendar.manage` |
| `20261201_0091` | B1: thông báo (`Ntf_*`), 12 sự kiện NTF-CRM |
| `20261201_0092` | B2: SLA (`Crm_SlaPolicies/Violations`, nhóm phân bổ), cột SLA trên lead, SP |
| `20261201_0093` | Sửa lỗi nền tảng: `System_OutboxMessages.Status` lưu tên enum (trước đó outbox lỗi mọi lượt trên DB thật) |
| `20261201_0094` | B3: `Ntf_Runs`, SP nhật ký gửi thông báo |
| `20261201_0095` | B4: `Comm_Brands/SenderIdentities/Templates/TemplateVersions`, seed SHD + SHD_KOREA (tạm) |
| `20261201_0096` | B5: `Comm_Messages/MessageEvents/Conversations/ExternalIdentities/Quotas/UnsubscribeTokens`, NTF-COMM-01 |
| `20261201_0097` | B6: `sp_Crm_Timeline_Get`, feature `crm.timeline` |

Lưu ý môi trường: migration HRM `0085` (luồng khác) **chưa áp** → `SchemaDriftGuardTests` báo thiếu `Hrm_HrActionBatchDrafts`; **không chạy
`run-migrations.ps1`** khi chưa phối hợp với luồng HRM.

---

## 3. MÔ HÌNH DỮ LIỆU (bảng đang dùng)

| Nhóm | Bảng |
|---|---|
| Lead | `Crm_Leads`, `Crm_LeadTouchpoints`, `Crm_ConsultationLogs` (kênh PhoneCall / Zalo / Meeting / Zoom / OfficeVisit / **Note**), `Crm_LeadLinks`, `Crm_LeadMerges`, `Crm_LostReasons`, `Crm_MarketingSources`, `Crm_Campaigns` |
| Gia đình | `Crm_LeadParticipants` (đúng 1 học sinh, 1 liên hệ chính; `PartyId` khi Won) |
| Chương trình | `Crm_Programs`, `Crm_ProgramProducts`, `Crm_Intakes` |
| Pipeline | `Crm_Pipelines`, `Crm_PipelineVersions`, `Crm_PipelineStages`, `Crm_StageRequirements`, `Crm_StageTransitions`, `Crm_PipelinePrograms` |
| Cơ hội | `Crm_Opportunities`, `Crm_OpportunityChecklistItems`, `Crm_ChecklistTemplates`, `Crm_ChecklistTemplateItems` |
| SLA | `Crm_SlaPolicies`, `Crm_SlaViolations`, `Crm_AssignmentPools`, `Crm_AssignmentPoolMembers` |
| Privacy | `Prv_ConsentPurposes`, `Prv_PrivacyNotices`, `Prv_ContactPoints`, `Prv_ConsentEvents` (append-only, trigger), `Prv_ConsentStates`, `Prv_Settings` |
| Thông báo | `Ntf_EventDefinitions`, `Ntf_Notifications`, `Ntf_Deliveries`, `Ntf_UserPreferences`, `Ntf_UserSettings`, `Ntf_Runs` |
| Communication | `Comm_Brands`, `Comm_SenderIdentities`, `Comm_Templates`, `Comm_TemplateVersions`, `Comm_Messages`, `Comm_MessageEvents` (append-only), `Comm_Conversations`, `Comm_ExternalIdentities`, `Comm_Quotas`, `Comm_UnsubscribeTokens` |
| Nền tảng dùng chung | `Sys_BusinessCalendars` (+ `Hours`, `Holidays`, `Assignments`), `Sys_Timers`, `System_OutboxMessages`, `System_OutboxConsumerLog`, `System_SavedViews`, `Party_DuplicateRules`, `Wf_Definitions/Instances/History`, `Sys_EmailMessages` |

Stored procedure đọc (42): `sp_Crm_Lead_*`, `sp_Crm_Opportunity_*`, `sp_Crm_SlaPolicy_GetList`, `sp_Crm_SlaViolation_GetReport`, `sp_Crm_AssignmentPool_*`,
`sp_Crm_Timeline_Get`, `sp_Crm_LeadParticipant_GetByLead`, `sp_Prv_*`, `sp_Ntf_*`, `sp_Comm_*`, `sp_Sys_BusinessCalendar_*`.

---

## 4. PHÂN QUYỀN

| Nhóm | Quyền |
|---|---|
| Lead | `crm.lead.view`, `crm.lead.create`, `crm.lead.edit`, `crm.lead.assign`, `crm.lead.own` (lead giao cho mình), `crm.lead.merge`, `crm.lead.export`, `crm.duplicate.override`, `crm.consultation.view`, `crm.consultation.create` |
| Cơ hội / pipeline | `crm.opportunity.view/create/edit/close/win`, `crm.stage.override`, `crm.pipeline.view/configure/publish`, `crm.checklist.manage`, `crm.program.view/manage` |
| Views | `crm.view.share`, `crm.view.share.global` |
| Đồng ý / PII | `crm.consent.view`, `crm.consent.manage`, `privacy.consent.admin`, `privacy.consent.export`, `party.pii.view` |
| SLA | `crm.sla.view`, `crm.sla.manage` |
| Communication | `comm.brand.manage`, `comm.template.manage`, `comm.template.approve`, `comm.message.send`, `comm.inbox.view`, `comm.inbox.manage`, `comm.log.view`, `comm.quota.manage` |
| Nền tảng | `system.calendar.manage`, `system.notification.manage` |

Quy tắc chính: GBAC theo phạm vi (Global / Pháp nhân / Khối / Chi nhánh); "lead / cơ hội của mình" qua `crm.lead.own` (AS-A-12, AS-A-22);
che SĐT / email / nội dung tin khi không phụ trách và không có `party.pii.view` (BR-CRM-015). Nhóm `ADMINISTRATORS` được cấp toàn bộ quyền trên.
Ma trận vai trò: Phase A §8.2, Phase B §8.2.

---

## 5. API (base `/api/v1`)

| Controller | Endpoint chính |
|---|---|
| `CrmLeadsController` | `GET/POST crm/leads`, `GET/PUT crm/leads/{id}`, `POST crm/leads/ingest`, `/assign`, `/actions`, `/consultation-logs`, `GET crm/leads/assignable-users`, `crm/lost-reasons` |
| `CrmDuplicatesController` | `POST crm/leads/duplicates/check`, `GET crm/leads/{id}/duplicates`, `POST crm/leads/merge/preview`, `POST crm/leads/merge` |
| `CrmHouseholdController` | `crm/leads/{id}/participants` (CRUD), `crm/leads/{id}/consents` (+ `/evidence`), `crm/opportunities/{id}/realize-parties`, `crm/pipelines/{id}/migrations` |
| `CrmOpportunitiesController` | `POST crm/leads/{id}/convert`, `crm/opportunities` (list / board / detail / sửa), `stage-transitions/preview`, `stage-transitions`, `checklist-items`, `crm/checklist-templates/*`, `pipeline-versions/{id}/simulate` |
| `CrmPipelinesController` | `crm/pipeline-templates`, `crm/pipelines/*`, `crm/pipeline-versions/{id}` (+ `validate`, `submit`, `reject`, `publish`, `diff`) |
| `CrmProgramsController` | `crm/programs/*`, `crm/programs/{id}/intakes`, `crm/intakes/{id}` (+ `status`) |
| `CrmSlaController` | `crm/leads/{id}/sla`, `crm/sla/policies`, `crm/sla/pools/*`, `crm/sla/violations` |
| `CrmTimelineController` | `crm/timeline`, `crm/leads/{id}/timeline`, `crm/opportunities/{id}/timeline` (`types`, `before`, `pageSize`) |
| `PrivacyController` | `privacy/purposes`, `privacy/notices` (+ publish), `privacy/consents` (tra cứu, chủ thể, xuất bằng chứng, ghi sự kiện, check), `privacy/reports/reconciliation`, `privacy/settings` |
| `NotificationsController` | `notifications` (+ `counts`, `read`, `read-all`, `archive`, `preferences`), `system/notification-events`, `system/notification-deliveries` |
| `SystemCalendarsController` | `system/calendars` (CRUD + `preview`) |
| `CommTemplatesController` | `comm/brands` (+ `unmatched-codes`), `comm/sender-identities`, `comm/merge-fields`, `comm/templates` (+ `draft`, `submit`, `approve`, `reject`, `archive`, `restore`, `preview`) |
| `CommHubController` | `comm/send-options`, `comm/messages/preview`, `comm/messages` (gửi / nhật ký / chi tiết), `comm/leads/{id}/messages`, `comm/conversations` (+ `messages`, `read`, `assign`), `comm/quotas` |
| `CommPublicController` (không đăng nhập) | `POST comm/webhooks/{providerCode}`, `GET/POST public/unsubscribe/{token}` |
| `SavedViewsController` | Saved views dùng chung (A0) |

Envelope chuẩn `ApiResponse { success, data, message, errorCode, details }`; mã lỗi nghiệp vụ hay gặp: `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`,
`CONCURRENCY_CONFLICT` (409, rowversion base64), `DUPLICATE_LEAD`, `DUPLICATE_CODE`, `LEAD_NOT_ASSIGNED`, `CRM_PIPELINE_REQUIRED`, `NTF_MANDATORY`,
`COMM_SELF_APPROVAL`, `PRIVACY_*`.

---

## 6. VIỆC NỀN & CẤU HÌNH

| Hosted service | Cờ / chu kỳ | Việc |
|---|---|---|
| `OutboxDispatchHostedService` | `Outbox:DispatchEnabled`, `Outbox:DispatchIntervalSeconds` (5) | Chạy handler sự kiện (SLA, thông báo, …) |
| `TimerDispatchHostedService` | `Timers:DispatchEnabled`, `Timers:DispatchIntervalSeconds` (30) | Cảnh báo / vi phạm / thu hồi SLA, nhắc gọi lại, leo thang thông báo |
| `NotificationDigestHostedService` | `Notifications:DigestEnabled`, `Notifications:DigestIntervalSeconds` (60) | Job 07:30 (NTF-CRM-10/11), bản tin theo giờ từng người (mặc định 08:00) |
| `MessageDispatchHostedService` | `Comm:DispatchEnabled`, `Comm:DispatchIntervalSeconds` (5) | Gửi tin Queued qua adapter, thử lại 3 lần, fallback ZNS → SMS |
| `EmailDispatchHostedService` | `Email:*` (dev: `Email:PickupDirectory` → `.eml`) | Gửi `Sys_EmailMessages` |
| `CrmIntakeAutoCloseHostedService` | `Crm:IntakeAutoCloseEnabled` | Tự đóng kỳ quá hạn nộp đơn (BR-CRM-017) |

Cấu hình khác: `App:FrontendBaseUrl` (link trong email / bản tin — **dev chưa đặt**), `Platform:SystemActorUserId`,
`Comm:OaWindowHours` (48), `Comm:CustomerCareInboundDays` (7), `Comm:PublicBaseUrl`, `Comm:SandboxFailSuffix` (`0000`),
`Comm:SandboxAutoDeliver` (true), `Comm:SandboxWebhookSecret`.

Sự kiện thông báo: NTF-CRM-01 (giao lead), 02 (Hot), 03 (sắp vi phạm SLA), 04 (vi phạm / thu hồi, leo thang 60 phút), 05 (nhắc gọi lại),
06 (khách nhắn đến), 07 (đổi giai đoạn), 10 (cơ hội lâu không hoạt động — bản tin), 11 (sắp hạn kỳ), 13 (tương tác lại), 14 (rút đồng ý),
16 (vượt điều kiện), NTF-COMM-01 (hạn mức gửi tin).

---

## 7. KIỂM THỬ

- Backend: `dotnet test backend/ShdOneErp.Tests` — **1272/1274** (2026-12-02). Hai lỗi đã biết, không thuộc CRM: `GeographyApiWiringTests`
  (đọc file nguồn theo đường dẫn tương đối, hỏng khi build ra thư mục artifacts riêng), `SchemaDriftGuardTests` (bảng HRM của `0085` chưa áp).
  Bộ test CRM: `CrmPhaseA1Tests`, `CrmPhaseA2PipelineTests`, `CrmPhaseA3GatingTests`, `CrmPhaseA4Tests`, `CrmPhaseA5Tests`,
  `PhaseB0PlatformTests`, `PhaseB1NotificationTests`, `PhaseB2SlaTests`, `PhaseB3NotificationTests`, `PhaseB4CommTests`, `PhaseB5CommHubTests`, `PhaseB6TimelineTests`.
- Frontend: `npx tsc --noEmit -p tsconfig.json` sạch; `npx vitest run src/features/crm src/features/comm` 263/263; thêm `features/notifications`, `features/calendars`.
- Kiểm thử trình duyệt trên app thật từng sprint: Phase A §13.x, Phase B §13 "Tiến độ"; checklist UAT: [CRM_PHASE_B_UAT.md](CRM_PHASE_B_UAT.md).
- Chạy dev: backend `dotnet ShdOneErp.Api.dll --urls http://localhost:3197`, frontend Vite cổng 3116 (`.claude/launch.json`: `backend-api-crm`, `frontend-crm`).
  Tài khoản dev hiển thị trên trang đăng nhập.

---

## 8. DỮ LIỆU DEV ĐANG CÓ (để UAT tham chiếu)

- Chương trình `KR_D41`, kỳ `KR_D41_2027_03`; pipeline `KR_D41_B2C` (v2 đang chạy, v1 đã thay).
- Lead: `LD-202612-00003` (đã chuyển → `OP-202612-00001` **Won**, hồ sơ `STU-20261201-0001`), `LD-202612-00007`, `LD-202612-00008`
  (Hot, vi phạm SLA, có tin SMS / Zalo OA Sandbox, hội thoại OA `zalo-sbx-0001`, một ghi chú B6).
- Mẫu tin: `CARE_NHAC_LICH` (SMS, đã duyệt), `MKT_UU_DAI_T12` (Email Marketing, chờ duyệt).
- Thương hiệu tạm: `SHD` (pháp nhân SHD_CORP), `SHD_KOREA` (SHD_EDU) + danh tính gửi Sandbox / SmtpQueue.

---

## 9. VẤN ĐỀ ĐÃ BIẾT / VIỆC CÒN MỞ

Xem đầy đủ: [CRM_INTEGRATIONS_BACKLOG_SPECIFICATION.md](CRM_INTEGRATIONS_BACKLOG_SPECIFICATION.md) §4–5. Quan trọng nhất:
1. **Kênh thật chưa có**: Zalo OpenAPI (ZNS / OA), nhà cung cấp SMS, tổng đài — chỉ Sandbox (AS-B-05, ASN-14).
2. Trang cơ hội không ghi được nhật ký (lead đã chuyển đổi bị chặn, chưa có API nhật ký trên cơ hội) — TODO-CRM-01.
3. Trả lời hộp thư OA gửi người liên hệ chính, chưa theo người đang nhắn — TODO-CRM-02.
4. Pháp chế chưa duyệt seed đồng ý (AS-A-07, AS-A-09); danh sách thương hiệu, hạn mức, quy định Zalo chờ PO (TBD-CRM-B02/B04/B06).
5. Thiết kế cho **một instance** backend (hẹn giờ / outbox / gửi tin không khóa phân tán) — TODO-CRM-11.
6. Chưa commit; khi commit nên tách theo sprint (A0–A5, B0–B6) để dễ review.

---

## 10. CHỈ MỤC TÀI LIỆU CRM

| Tài liệu | Mã | Nội dung |
|---|---|---|
| [CRM_BRD.md](CRM_BRD.md) | 02-01.. | Yêu cầu nghiệp vụ v1 |
| [CRM_FEATURE_CATALOG.md](CRM_FEATURE_CATALOG.md) | | Danh mục tính năng (FEAT-xx) |
| [CRM_DATA_MODEL.md](CRM_DATA_MODEL.md) | | Mô hình dữ liệu v1 (gốc, xem §3 tài liệu này cho hiện trạng) |
| [CRM_STATE_MACHINES.md](CRM_STATE_MACHINES.md) | | Máy trạng thái v1 (hiện trạng: tài liệu UI/UX & dataflow §3) |
| [CRM_BUSINESS_RULES.md](CRM_BUSINESS_RULES.md) | | BR-CRM-001..015 (Phase A: 016–033, Phase B: 034–041) |
| [CRM_PERMISSION_MATRIX.md](CRM_PERMISSION_MATRIX.md) | | Ma trận quyền v1 (bổ sung ở Phase A / B §8) |
| [CRM_PROCESS_MAP.md](CRM_PROCESS_MAP.md), [CRM_UI_UX_SPEC.md](CRM_UI_UX_SPEC.md) | | Bản v1 — **thay bằng** [CRM_UIUX_WORKFLOW_AND_DATAFLOW.md](CRM_UIUX_WORKFLOW_AND_DATAFLOW.md) |
| [CRM_MARKET_BENCHMARK_AND_SHD_FIT_ANALYSIS.md](CRM_MARKET_BENCHMARK_AND_SHD_FIT_ANALYSIS.md) | 02-09 | Benchmark, lộ trình |
| [CRM_PHASE_A_SPECIFICATION.md](CRM_PHASE_A_SPECIFICATION.md) | 02-10 | Spec + trạng thái A0–A5 |
| [CRM_PHASE_B_SPECIFICATION.md](CRM_PHASE_B_SPECIFICATION.md) | 02-11 | Spec + tiến độ B0–B6 |
| [CRM_PHASE_B_UAT.md](CRM_PHASE_B_UAT.md) | 02-12 | Checklist UAT Phase B |
| [CRM_INTEGRATIONS_BACKLOG_SPECIFICATION.md](CRM_INTEGRATIONS_BACKLOG_SPECIFICATION.md) | 02-13 | Backlog tích hợp + việc để sau |
| Tài liệu này | 02-14 | Bàn giao hệ thống |
| [CRM_UIUX_WORKFLOW_AND_DATAFLOW.md](CRM_UIUX_WORKFLOW_AND_DATAFLOW.md) | 02-15 | Luồng màn hình, luồng dữ liệu, máy trạng thái |
| [../../handoff/ANTIGRAVITY_CRM_PRODUCT_TOUR.md](../../handoff/ANTIGRAVITY_CRM_PRODUCT_TOUR.md) | — | Brief tour hướng dẫn CRM |
