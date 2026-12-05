# PHÂN TÍCH BENCHMARK THỊ TRƯỜNG CRM & ĐỘ PHÙ HỢP VỚI SHD (CRM MARKET BENCHMARK & SHD FIT ANALYSIS)
Mã tài liệu: `BUS-DOC-02-09` | Phiên bản: `1.0.0` | Ngày hiệu lực: `2026-11-27`  
Phụ trách: **Senior Product Owner / Enterprise Business Analyst / Solution Architect**  
Mã Module: `CRM` | Phạm vi: **Mở rộng CRM v1 (CRM-FEAT-01..11) — Bước 1: Phân tích chức năng thị trường → Chuẩn hóa → Sàng lọc theo SHD**  
Trạng thái: `PROPOSED` (Chờ PO SHD Corp xem xét và ra quyết định tại Mục 7.2)

---

## 0. TÓM TẮT ĐIỀU HÀNH (EXECUTIVE SUMMARY)

1. **CRM v1 của SHD đang "hard-code một phễu".** `Crm_Opportunities.Stage` là enum cố định 6 giá trị (`Discovery → ... → ClosedWon/ClosedLost`, [CRM_STATE_MACHINES.md](CRM_STATE_MACHINES.md) §2), ma trận scoring là một bảng điểm cố định cho mọi quốc gia ([CRM_FEATURE_CATALOG.md](CRM_FEATURE_CATALOG.md) CRM-FEAT-04). Toàn bộ thị trường (HubSpot, Dynamics 365, Zoho, Pipedrive, Odoo, Agentcis) đều coi **đa pipeline có stage riêng** là năng lực cơ bản. Đây là gap lớn nhất.
2. **Mẫu chung của thị trường để "gác cổng" stage** gồm: trường bắt buộc theo stage (HubSpot conditional stage properties, Dynamics BPF "stage-gating", Zoho Blueprint "During"), checklist bắt buộc (Zoho), hướng dẫn và key fields theo stage (Salesforce Path), hành động tự động sau chuyển stage (Zoho "After"). SHD cần cả 4.
3. **Nền tảng FND-03 (Workflow Engine) đã có ~60% năng lực cần cho đa workflow**: định nghĩa có version, state/transition, `RequiredPermission`, `ConditionExpression`, `RequiresComment`, lịch sử bất biến, outbox. Còn thiếu **timer/SLA/escalation** (chính FND-03 ghi là TBD), **form thu thập dữ liệu khi chuyển trạng thái**, **after-actions** và **automation rule engine** (trigger → condition → action).
4. **Nền tảng SYS-FORM (custom field, layout, version Draft → Publish)** đã chạy production cho `STUDENT_PROFILE`. Đây là chỗ nên đặt "layout theo pipeline" và "required field theo stage", thay vì xây cơ chế custom field riêng cho CRM.
5. **Notification chưa tồn tại ở tầng nền tảng.** [16_PLATFORM_SERVICES_CONTRACTS.md](../../16_PLATFORM_SERVICES_CONTRACTS.md) chưa có `INotificationService`; UI chỉ có toast (`sonner`). CRM v1 lại đã giả định nhiều chỗ "bắn Notification/Zalo/SMS" (nhắc lịch trước 30 phút, cảnh báo SLA). Đề xuất dựng **Notification Platform Service** dùng chung cho CRM/TASK/Contract/Visa.
6. **Email gần như vắng mặt trong v1**: không có template, sync 2 chiều, tracking, sequence hay mass email. Thị trường coi các năng lực này là cốt lõi (HubSpot sequences/connected inbox, Dynamics server-side sync, Zoho Cadences, Pipedrive automations gửi mail).
7. **Ở Việt Nam, Zalo là kênh số 1.** Getfly và Base đều tích hợp Zalo OA/ZNS sâu, có omni-inbox. Với SHD (khách là phụ huynh và học sinh), Zalo ZNS/OA phải là MUST. Email ở bối cảnh SHD đứng thứ hai, chủ yếu dùng với trường đối tác (Hàn/Đức/Nhật) và B2B.
8. **Các CRM giáo dục bổ sung những thứ CRM chung không có**: Application kèm checklist hồ sơ (Agentcis, Salesforce Education Cloud), workflow theo từng dịch vụ (Agentcis tối đa 20 stage), cổng đại lý / sub-agent kèm chia hoa hồng (Agentcis), publisher/channel-partner panel (Meritto), rubric chấm điểm theo program/term (Education Cloud).
9. **Tuân thủ NĐ 13/2023**: sự đồng ý phải theo từng mục đích, im lặng không phải là đồng ý, bên kiểm soát dữ liệu chịu nghĩa vụ chứng minh (Điều 11). Tiếp thị phải được đồng ý và khách phải biết rõ nội dung, phương thức, tần suất (Điều 21). v1 mới có masking (BR-CRM-015), chưa có **Consent Ledger**, **unsubscribe theo brand/mục đích** hay **suppression list**.
10. **Đề xuất 23 tính năng mới `CRM-FEAT-12..34`** chia 4 phase (A–D), cộng một nhóm COULD ở phase E. Phase A tập trung vào "khả năng cấu hình" (pipeline, stage gate, layout, consent, household) vì mọi tính năng sau đều phụ thuộc vào nó.

---

## 1. PHẠM VI & PHƯƠNG PHÁP

### 1.1. Câu hỏi nghiên cứu
- Các CRM phổ biến hiện nay mô hình hóa **object, pipeline, process, automation, notification, email, UI/UX, customization** ra sao?
- Chuẩn hóa thành một **Canonical CRM Capability Model** độc lập sản phẩm.
- Sàng lọc theo đặc thù SHD: hành trình **học sinh + phụ huynh**, **đa pháp nhân / BU / brand / chi nhánh**, **mỗi chương trình quốc gia một quy trình riêng**, **đại lý và trường đối tác**, **kỳ nhập học (intake)**, **Zalo-first**, **vòng phản hồi kết quả visa**, **NĐ 13/2023**.
- Tìm gap so với CRM spec v1 (CRM-FEAT-01..11) và đề xuất bổ sung.

### 1.2. Sản phẩm được chọn & lý do

| Nhóm | Sản phẩm | Lý do chọn | Trọng tâm khai thác |
|---|---|---|---|
| CRM tổng quát (Enterprise) | **Salesforce Sales Cloud** (Path, Kanban, Flow, Assignment Rules) | Chuẩn tham chiếu của thị trường; khái niệm Path / key fields / guidance | Stage guidance, Flow types, orchestration |
| CRM tổng quát (Enterprise) | **Microsoft Dynamics 365 Sales** (Business Process Flow, Work Assignment, Sequences, Server-side sync) | Mô hình BPF đa quy trình trên một bảng, có giới hạn số học rõ ràng | Stage-gating, multi-BPF per table, routing theo capacity |
| CRM tổng quát (Mid-market) | **HubSpot CRM** (Pipelines, Workflows, Sequences, Lead scoring, Connected inbox, Brands) | Tham chiếu tốt nhất cho **email/sequence/scoring/multi-brand** | Pipeline rules, sequences, fit + engagement scoring, opt-out theo brand |
| CRM tổng quát (Mid-market) | **Zoho CRM** (Blueprint, Cadences) | Blueprint là mô hình **process gating** chi tiết nhất (Before/During/After, SLA, checklist) | Meta-model transition, cadence đa kênh có WhatsApp |
| CRM bán hàng tối giản | **Pipedrive** | Chuẩn UX kanban; "rotting" deals | Pipeline UX, automation trigger/condition/action |
| ERP-CRM | **Odoo CRM** | Kiến trúc gần SHD (ERP mô-đun, đa công ty, Sales Team) | Lead → Opportunity, merge, sales team domain, predictive scoring |
| Giáo dục (Higher-ed) | **Salesforce Education Cloud – Recruitment & Admissions** | Mô hình Application / Review / Decision / rubric theo program/term | Admissions object model |
| Agency du học | **Agentcis** | CRM chuyên cho agency du học: workflow theo dịch vụ, partner, sub-agent | Workflow per service, document checklist, agent commission |
| Admissions CRM | **Meritto (NoPaperForms)** | CRM tuyển sinh lớn ở châu Á, đa kênh (WhatsApp/SMS/voice), channel partner | Lead routing theo program/campus, publisher panel |
| Thị trường Việt Nam | **Getfly CRM** | CRM nội địa phổ biến với SME; tích hợp ZNS/Zalo OA, tổng đài | Marketing automation email/SMS/ZNS, Social CRM |
| Thị trường Việt Nam | **Base CRM (base.vn)** | Bộ CRM nội địa thế hệ mới; omni-inbox có Zalo, SLA, forecast | Omni-inbox, auto-assign + SLA, forecast |
| Kênh Việt Nam | **Zalo OA / ZNS** | Kênh liên lạc chủ đạo với phụ huynh/học sinh | Loại tin, template, fallback SMS |

**Tiêu chí chọn:** (1) thị phần/độ phổ biến trong phân khúc; (2) có **tài liệu công khai chính thức** (help center, docs); (3) đại diện cho một **mẫu thiết kế khác biệt** (Path, BPF, Blueprint, Pipeline rules, Rotting, Sales Team domain); (4) liên quan trực tiếp đến **giáo dục/du học** hoặc **thị trường VN**. StudyFirst không được khảo sát vì không tìm thấy tài liệu công khai đủ chi tiết trong đợt này. Meritto được chọn thay thế.

### 1.3. Phương pháp & quy ước độ tin cậy
- Nguồn ưu tiên: help center, docs chính thức, trang tính năng của hãng. **Không dùng blog listicle làm căn cứ.**
- Mỗi khẳng định gắn mã nguồn `[Sxx]` (xem **Phụ lục A**). Mỗi nguồn được đánh dấu: **(F)** = đã đọc trực tiếp; **(SR)** = chỉ thấy qua đoạn trích của kết quả tìm kiếm, chưa mở được trang; **(3P)** = tài liệu của bên thứ ba (nhà cung cấp tích hợp).
- Ký hiệu trong ma trận: `✔` có (đã có nguồn); `✔ᵏ` có theo hiểu biết chung về sản phẩm nhưng **chưa trích nguồn trong đợt này**; `◐` có một phần / cần add-on / gói cao; `✘` không thấy trong nguồn; `?` chưa xác minh.
- **Hạn chế:** Một số trang không truy cập được (help.salesforce.com render bằng JS; developers.zalo.me chỉ trả về tiêu đề; một số URL HubSpot/Pipedrive/Zoho trả về 404). Chi tiết ở Phụ lục B. Số liệu giới hạn (limit) và tính năng theo gói có thể đã thay đổi so với thời điểm đọc.

---

## 2. BENCHMARK THEO TỪNG SẢN PHẨM

### 2.1. Salesforce Sales Cloud
| Khía cạnh | Ghi nhận |
|---|---|
| Object model | Lead → (convert) → Account / Contact / Opportunity; Campaign; Activity (Task/Event). `✔ᵏ` |
| Pipeline/process | **Path** hiển thị các stage của lead/opportunity. Mỗi step có **tối đa 5 key fields** và **guidance tối đa 1.000 ký tự**. Người dùng có thể **lùi lại hoặc nhảy cóc** stage. Admin bật Path theo **record type + picklist** [S11]. Đa quy trình: mỗi record type gắn một "sales process" riêng (`✔ᵏ`). |
| Automation | **Flow** gồm các loại: Screen flow (có UI), Record-triggered (before-save, after-save, before-delete), Schedule-triggered, Autolaunched; **Scheduled paths** trong record-triggered flow; **Approval** nhiều cấp; **Flow Orchestration** điều phối nhiều flow / nhiều team, mỗi step là một interactive step (screen flow) hoặc background step [S12 (SR)]. |
| Assignment | Lead Assignment Rules: tập rule entry đánh giá **từ trên xuống, khớp entry đầu tiên thì dừng**, có thể gán vào **queue**. Không tự cân bằng tải (round-robin cần Flow hoặc trường phụ) [S13 (SR/3P)]. |
| UI/UX | **Kanban** trên list view: kéo thả thẻ để đổi stage, header cột tổng hợp trường số (mặc định Amount), đổi được trường group/summary, filter, chart theo list view [S11]. |
| Notification / Email | Có (Einstein Activity Capture, email templates, notification builder) — `✔ᵏ`, chưa trích nguồn đợt này. |
| Ý tưởng nổi bật cho SHD | **Path = key fields + guidance theo stage** (tư vấn viên mới vào nghề được hướng dẫn ngay trên màn hình); **Scheduled paths** (đặt hành động hẹn giờ tương đối theo một mốc ngày trên record, ví dụ "T-30 ngày trước hạn nộp hồ sơ intake"). |

### 2.2. Microsoft Dynamics 365 Sales
| Khía cạnh | Ghi nhận |
|---|---|
| Object model | Lead, Contact, Account, Opportunity, Quote, Order, Invoice; activity tables (Email, Phone Call, Appointment, Task). Danh sách bảng hỗ trợ BPF có trong [S07]. |
| Pipeline/process | **Business Process Flow (BPF)**: stage → steps (mỗi step là một cột dữ liệu). Step có thể **required**, tức là **"stage-gating"**: phải điền mới qua stage. **Tối đa 10 BPF active trên một bảng, 30 stage mỗi process, 5 bảng trong một process đa bảng** (ví dụ Opportunity → Quote → Order → Invoice). BPF gắn với **security role**; thứ tự BPF quyết định BPF mặc định; người dùng có thể **Switch Process**, process cũ chạy nền và giữ trạng thái. **Concurrent BPF** trên cùng một record. Có thể gọi workflow on-demand theo **Stage Exit** hoặc ở mức global (Process Completed / Abandoned) [S07]. |
| Automation | BPF tự nó "không có logic điều kiện", phải kết hợp business rules, workflows, Power Automate [S07]. |
| Assignment | **Work assignment**: rule áp dụng theo **segment**, tối đa **10 điều kiện**, đánh giá theo thứ tự, khớp rule nào thì dừng. Đích gán: seller bất kỳ, seller có thuộc tính khớp, team, queue. Phân phối **Round robin / Load balancing**, xét **lịch làm việc (availability)** và **capacity** (capacity khả dụng = capacity tối đa − số record đang mở). Có **"dynamic attributes"** (ví dụ `Country = Lead.Country`) để giảm số rule. Bản ghi quá hạn mà không có seller sẽ bị đánh dấu **overdue/unassigned** [S08]. |
| Sequences | Steps gồm Email / Phone call / Task, **Condition** (rẽ nhánh theo kết quả hoạt động), **Command** (rẽ nhánh theo giá trị trường hoặc stage BPF), LinkedIn. Gán theo owner / team; **tối đa 250 sequence active** [S09]. |
| Email | **Server-side sync**: với Exchange thì đồng bộ hai chiều email, contact, task, appointment; POP3 chỉ đồng bộ email. Mỗi user map đúng một mailbox. Chu kỳ khoảng 5 phút; cảnh báo throttling khi gửi hàng loạt qua Gmail/Exchange; folder tracking [S10]. |
| Ý tưởng nổi bật cho SHD | **Nhiều BPF trên cùng một Opportunity, lọc theo role** (khớp với nhu cầu "pipeline theo BU/chương trình"); **BPF đa bảng** (Lead → Opportunity → Quote → Contract); **capacity + availability** khi phân bổ; giới hạn cứng (10/30/5) là tham chiếu tốt để đặt guardrail cho SHD. |

### 2.3. HubSpot CRM
| Khía cạnh | Ghi nhận |
|---|---|
| Object model | Contact, Company, Deal, Ticket, Lead, custom objects… Pipeline hỗ trợ Deals, Leads, Tickets, Orders, custom objects, Appointments/Courses/Listings/Projects/Services (khi bật) [S01]. |
| Pipeline/process | Số pipeline tùy chỉnh: **Starter 15 / Professional 100 / Enterprise 350**. Deal pipeline bắt buộc có stage Won và Lost, mỗi stage có probability. **Conditional stage properties**: hiện thêm trường phụ thuộc, có thể **Required**, khi tạo record hoặc chuyển vào stage. **Pipeline rules** kiểm soát quyền sửa và **yêu cầu approval**. **Manage access** theo pipeline; team-only permission. Không xóa được pipeline đang có record [S01]. |
| Automation | **Workflows**: trigger dạng filter-based, event-based, schedule, webhook, hoặc enroll thủ công. Có re-enrollment (mặc định tắt), unenrollment criteria; action gồm gửi email, gán record, tạo task, internal notification, custom code (tùy gói). Có thể tạo workflow bằng AI [S02]. |
| Sequences | Step: automated email, manual email task, call task, LinkedIn task. **Tối đa 10 template mỗi sequence**, delay tối đa **90 ngày làm việc**, gửi theo ngày làm việc, cửa sổ gửi. Tự **unenroll khi khách reply hoặc đặt lịch hẹn**, có thể áp dụng cho cả công ty của contact. Bắt buộc gửi từ **inbox cá nhân đã kết nối** [S03]. |
| Scoring | **Fit score** (thuộc tính) + **Engagement score** (hành vi) + **Combined**; criteria groups có giới hạn điểm mỗi group; tổng điểm có trần; **decay** sau 1/3/6/12 tháng; phân ngưỡng High/Medium/Low, ma trận **A1–C3** [S04]. |
| Email | Connected inbox: Gmail, Microsoft 365, Exchange, IMAP. Log email vào CRM, tracking, gửi sequence. Phân biệt **individual vs team inbox**; không hỗ trợ M365 shared mailbox [S05]. **Brands add-on**: subscription type gắn theo brand, khách có thể **opt-out một brand mà vẫn nhận brand khác**; frequency cap và dedicated IP theo brand; email 1-1, CSKH, transactional không gắn brand [S06 (SR)]. |
| Notification | Có notification preferences theo user (`✔ᵏ`; trang chi tiết 404, xem Phụ lục B). |
| Ý tưởng nổi bật cho SHD | **Opt-out theo brand** (SHD Korea / SHD Academy / SHD Education…), **Fit + Engagement score có decay**, **conditional required properties theo stage**, **approval trong pipeline rules**. |

### 2.4. Zoho CRM
| Khía cạnh | Ghi nhận |
|---|---|
| Pipeline/process | **Blueprint** gắn vào (module, **layout**, picklist field). State = giá trị picklist; transition = nút trên record. **Before**: ai được chạy + điều kiện hiển thị. **During**: thu thập field (của module hoặc module liên quan), **checklist bắt buộc**, associated items (note/attachment/task/meeting/call/quote… có thể bắt buộc), validation theo field. **After**: gửi email, giao task, tạo meeting/call, cập nhật field, tạo record, webhook, custom function, convert. Ngoài ra có **Common transition** (chạy từ mọi state, ví dụ "Deal Lost"), **Automatic transition** (tự chuyển state sau N ngày không thao tác), **same-state loop** (gọi lại nhiều lần), **SLA theo state kèm escalation** trước/sau hạn (gói Enterprise trở lên), **parallel transitions** [S16]. |
| Cadences | Step: Email (template, sender, reply-to), Task, Call (không áp dụng cho Deals), **WhatsApp template**. Enroll thủ công hoặc theo custom view, tối đa 10.000 record mỗi lần. Unenroll theo criteria / kết quả follow-up / ngày / field change; **un-enroll được ưu tiên trước follow-up trigger**. Điều kiện follow-up: Opened, Bounced, Replied, Clicked, Unsubscribed…; delay theo **business hours/days và ngày lễ**; restart tối đa 3 lần; giới hạn số cadence theo gói [S17]. |
| Customization | Layouts / layout rules quyết định trường bắt buộc (được Blueprint tham chiếu) [S16]. |
| Ý tưởng nổi bật cho SHD | Meta-model **Before / During / After** cho mỗi transition, **checklist hồ sơ bắt buộc tại transition**, **Common transition "Lost"**, **auto-transition do timeout**, **SLA theo state**, **cadence có kênh nhắn tin (WhatsApp ≈ Zalo ở VN)**. |

### 2.5. Pipedrive
| Khía cạnh | Ghi nhận |
|---|---|
| Pipeline | Nhiều pipeline; mỗi deal thuộc đúng **một pipeline tại một thời điểm**; **không xem gộp nhiều pipeline trên một board**; khuyến cáo hạn chế chuyển deal qua lại giữa pipeline vì làm sai báo cáo [S18 (SR)]. |
| Rotting | "Rotting in (days)" cấu hình **theo từng stage**. Đồng hồ reset khi có activity done, note, file, email; **không tính lịch activity tương lai** [S18 (SR)]. |
| Automation | Trigger theo **event** (thêm/sửa/xóa deal, person, activity, lead, org, project) hoặc **date** (trước/sau/đúng ngày); điều kiện **if/else** chia nhánh, **wait for condition**; action gồm CRUD record, email, note, campaign, webhook, Slack/Teams. **Email gửi từ địa chỉ của người tạo automation**; import không kích hoạt event trigger; cần gói Growth trở lên [S19]. |
| Ý tưởng nổi bật cho SHD | **Rotting theo stage** (cảnh báo hồ sơ "nguội"), **wait-for-condition**, bài học **"đổi pipeline làm sai báo cáo"**: cần quy tắc "transfer pipeline" có ghi vết riêng. |

### 2.6. Odoo CRM
| Khía cạnh | Ghi nhận |
|---|---|
| Object model | **Lead (bước sàng lọc, có thể tắt theo Sales Team) → Opportunity**. Khi convert có thể **merge với opportunity tương tự** (nút "Similar Leads"); merge giữ bản ghi tạo trước; liên kết hoặc tạo customer [S21]. |
| Pipeline | **Mỗi Sales Team có pipeline riêng**, trưởng team, company (đa công ty), **email alias tạo lead tự động**; **Multi Teams** (một nhân viên thuộc nhiều team); giới hạn số lead mỗi thành viên nhận trong 30 ngày [S22]. |
| Scoring & Assignment | **Predictive lead scoring** bằng naive Bayes trên dữ liệu won/lost lịch sử (Stage, Team bắt buộc; có thể thêm Country, Source, Language, Tags…); sửa probability thủ công sẽ ngắt tự động. **Rule-based assignment** theo domain của team/nhân viên (ví dụ `Probability >= 20`), chạy định kỳ từ vài phút đến vài tuần, có cờ "Skip auto assignment" [S20]. |
| Ý tưởng nổi bật cho SHD | **Sales Team ≈ BU/Chi nhánh của SHD, mỗi team một pipeline**; **email alias theo team**; **predictive scoring** (giai đoạn sau, khi đã có dữ liệu won/lost và kết quả visa). |

### 2.7. Salesforce Education Cloud — Recruitment & Admissions
| Khía cạnh | Ghi nhận |
|---|---|
| Object model | **Application** (progress bar trạng thái review, Files, Test Results), **Item Status Summary** (danh sách thành phần hồ sơ bắt buộc; reviewer Approve / Reject / **Waive** từng mục), **Application Review** (điểm, rating theo rubric, khuyến nghị của từng reviewer), **Application Decision** (quyết định cuối, công bố cho applicant trên portal vào ngày định sẵn), **Scoring Rubric** (Assessment Questions, Ratings, Weights) [S14]. |
| Process | Flow tự chuyển hồ sơ sang reviewer tiếp theo; giữ trạng thái In Review đến khi đủ review; stage Application Decision chuyển cho Admissions Director; Business Rules Engine tự động hóa quyết định; **rubric riêng theo program, academic term, timeline** [S14]. Portal cho applicant xem/sửa hồ sơ trước khi submit; recommender; import Common App [S15 (SR)]. |
| UI/UX | **Admissions Console**: Ready for Decision, My Reviews, Today's Tasks, metrics tổng quan [S14]. |
| Ý tưởng nổi bật cho SHD | **Item Status Summary có Waive** (khớp với checklist hồ sơ du học), **rubric theo program/term** (scoring riêng cho D4-1 / Ausbildung / Tokutei), **ngày công bố quyết định**. Phần lớn thuộc domain Admission & Visa của SHD; CRM chỉ cần "pre-application checklist". |

### 2.8. Agentcis (CRM cho agency du học)
| Khía cạnh | Ghi nhận |
|---|---|
| Object model | Client, Application, Partner/Institution (PRM), Agent/Sub-agent, Invoice [S23]. |
| Workflow | **Một workflow riêng cho mỗi dịch vụ**, tối đa **20 stage**; stage có ngày bắt đầu/kết thúc, client ID, **application intake**; từ màn hình stage có thể gửi email, tạo task, upload tài liệu, note; có thể **bắt buộc note/tài liệu tại stage** [S24]. |
| Partner/Agent | Agent portal; kết nối **sub-agent/super-agent**, chia sẻ application và tài liệu theo thời gian thực; **chia sẻ thu nhập (income sharing) với sub-agent** trên invoice [S25]. Tích hợp StudyLink (trao đổi dữ liệu với trường), client portal xem trạng thái hồ sơ, web form thu lead, document checklist [S23]. |
| Ý tưởng nổi bật cho SHD | **Workflow theo dịch vụ + trường intake ở mức stage**, **income sharing với sub-agent** (khớp với BR-CRM-003 về CTV), **client portal** cho phụ huynh theo dõi. |

### 2.9. Meritto (NoPaperForms)
| Khía cạnh | Ghi nhận |
|---|---|
| Lead | Gom enquiry online/offline/partner/campaign; **xác minh lead, khử trùng lặp ngay khi vào**; scoring và dự đoán [S26]. |
| Routing | **Phân bổ theo programme, campus, ngôn ngữ, hiệu suất counselor** [S26]. |
| Kênh | WhatsApp Business API, email, SMS, voice broadcast; marketing automation theo intent và stage; campaign management [S26]. |
| Partner | **Publisher panel** chấm điểm chất lượng nguồn; **Channel partner CRM** [S26]. |
| Khác | Form builder, application manager, admission portal, payment manager [S26]. |
| Ý tưởng nổi bật cho SHD | **Chấm điểm chất lượng nguồn/đối tác (publisher quality score)**: đo CTV/đại lý nào mang lại hồ sơ *đậu visa*, không chỉ số lead. |

### 2.10. Getfly CRM (Việt Nam)
| Khía cạnh | Ghi nhận |
|---|---|
| Phạm vi | Quản lý khách hàng (lịch sử, tương tác, giá trị hợp đồng), hành trình trước/trong/sau bán; báo giá, đơn hàng, hợp đồng, kho [S27]. |
| Automation & kênh | **Marketing Automation đa kênh email, SMS, ZNS** trước/trong/sau bán; tự nhắc lịch hẹn; **Social CRM kết nối Fanpage + Zalo OA**; tổng đài tích hợp (gọi từ hệ thống, lưu dữ liệu cuộc gọi); landing page và opt-in form [S27]. |
| Khác | KPI theo phòng ban/cá nhân (khoảng 10 loại báo cáo KPI), app mobile miễn phí, AI Agent (AutoFly) [S27]. |
| Ý tưởng nổi bật cho SHD | **ZNS là kênh mặc định của automation** ở VN; tổng đài tích hợp là kỳ vọng mặc định của telesales VN. |

### 2.11. Base CRM (base.vn)
| Khía cạnh | Ghi nhận |
|---|---|
| Phạm vi | Prospect (omni-inbox), Lead, Sales (pipeline/deal/forecast), Commerce (quote → contract → order), Ads Manager (ROAS, attribution), Radar (làm giàu dữ liệu) [S28]. |
| Kênh | **Một inbox cho Messenger, WhatsApp, Zalo, Instagram, TikTok, Telegram, SMS, live chat**; AI Copilot trả lời 24/7; lịch sử chat lưu vào hồ sơ Lead [S28]. |
| Automation | **Auto-assign theo rule kèm SLA timer và cảnh báo**; tự tạo deal/quote/contract từ bước trước; nurturing sequence tự động [S28]. |
| Báo cáo | Forecast (committed/upside/forecast theo rep), attribution doanh thu theo quảng cáo [S28]. |
| Ý tưởng nổi bật cho SHD | **Omni-inbox gắn vào hồ sơ Lead** là chuẩn kỳ vọng mới của thị trường VN; **attribution từ Ads đến doanh thu**. |

### 2.12. Zalo OA / ZNS — Mẫu tích hợp tại Việt Nam
> Không đọc được tài liệu chính thức developers.zalo.me (trang SPA chỉ trả về tiêu đề). Các điểm dưới đây lấy từ tài liệu **bên thứ ba (3P)**, **bắt buộc đối chiếu lại với Zalo trước khi chốt spec.**

| Chủ đề | Ghi nhận (3P) | Hệ quả thiết kế cho SHD |
|---|---|---|
| ZNS | Tin thông báo chính thức gửi theo **template được Zalo duyệt trước**; có trạng thái template (Active / Pending…); có quota [S29a]. Template ZNS tối đa khoảng **400 ký tự**; template được duyệt từ **10/12/2025** có thể gửi theo **Zalo user ID**, template cũ chỉ gửi theo số điện thoại [S29c (SR)]. | Cần **Template Registry** đồng bộ trạng thái duyệt từ Zalo; merge field phải khớp tham số template; chọn khóa gửi (phone E.164 ↔ ZaloUserId). |
| Phân loại tin | Nhiều nguồn mô tả ZNS có các "tag" (Tag 1 giao dịch như OTP/xác thực; tag chăm sóc; tag quảng cáo/hậu mãi) [S29d (SR)]. | Phân loại mục đích tin ⇄ cơ sở pháp lý NĐ 13 (giao dịch / CSKH / tiếp thị). |
| Tin OA "tư vấn" | Khung thời gian gửi sau tương tác cuối của khách **không thống nhất giữa các nguồn** (48 giờ miễn phí / 7 ngày qua OpenAPI / 365 ngày qua OA Manager) [S29d (SR)]. | Cấu hình được "interaction window" theo chính sách Zalo hiện hành; engine phải kiểm tra cửa sổ trước khi gửi. |
| Fallback | Nhà cung cấp tin nhắn có API đa kênh: **ZNS lỗi → tự động gửi SMS** [S29b (SR)]. | Chính sách **channel fallback** cấu hình theo loại tin (OTP, nhắc lịch). |

### 2.13. Khung pháp lý — NĐ 13/2023/NĐ-CP
- **Điều 11 (Sự đồng ý):** phải tự nguyện, biết rõ loại dữ liệu, mục đích, bên xử lý, quyền và nghĩa vụ; hình thức rõ ràng (văn bản, giọng nói, tích ô, cú pháp tin nhắn…) và **lưu được hoặc kiểm chứng được**; **im lặng không được coi là đồng ý**; đồng ý theo từng mục đích (có nhiều mục đích thì phải liệt kê); cho phép đồng ý một phần hoặc có điều kiện; phải thông báo khi xử lý dữ liệu nhạy cảm; **bên kiểm soát dữ liệu chịu nghĩa vụ chứng minh** khi có tranh chấp [S30a].
- **Điều 21 (Tiếp thị, quảng cáo):** xử lý dữ liệu để tiếp thị phải được khách hàng đồng ý **trên cơ sở biết rõ nội dung, phương thức, hình thức, tần suất**; bên tiếp thị phải tự chứng minh việc tuân thủ [S30b (SR)].
- **Lưu ý pháp chế:** cần pháp chế SHD xác nhận khung pháp lý hiện hành ở thời điểm triển khai (ví dụ Luật Bảo vệ dữ liệu cá nhân, nếu đã có hiệu lực, và văn bản hướng dẫn thay thế/bổ sung NĐ 13). Tài liệu này chưa kiểm chứng điểm đó (xem Q-15).

---

## 3. MÔ HÌNH NĂNG LỰC CRM CHUẨN HÓA (CANONICAL CRM CAPABILITY MODEL)

### 3.1. Danh mục nhóm năng lực (CAP)

| Mã | Nhóm năng lực | Định nghĩa chuẩn hóa (độc lập sản phẩm) | Năng lực con chính |
|---|---|---|---|
| `CAP-01` | Lead capture & dedup | Thu nhận lead đa nguồn, chuẩn hóa, phát hiện và hợp nhất trùng lặp | Web/Ads/Zalo form, email alias, import, API/webhook; duplicate rule cấu hình; merge; similar-records |
| `CAP-02` | Contact / Account / Household | Mô hình người, tổ chức và quan hệ (gia đình, người chi trả, người giám hộ) | Person/Org; relationship (parent-of, payer-of, guardian-of); household; account hierarchy |
| `CAP-03` | Pipeline & stages (multi-pipeline) | Nhiều pipeline độc lập, mỗi pipeline có stage, xác suất, loại stage (open/won/lost) | Pipeline theo team/BU/sản phẩm; quyền truy cập pipeline; chuyển pipeline |
| `CAP-04` | Process / stage gating | Điều kiện vào/ra stage, trường bắt buộc, checklist, hướng dẫn, transition có kiểm soát | Required fields/stage, checklist, guidance/key fields, common transition, auto-transition |
| `CAP-05` | Assignment & routing | Phân bổ owner/queue theo rule, cân bằng tải, theo lịch làm việc | Rule order, round-robin, load-balance, capacity, availability, territory, dynamic match |
| `CAP-06` | SLA & escalation | Đồng hồ cam kết theo lịch làm việc, cảnh báo trước/sau hạn, leo thang, thu hồi | First-response SLA, time-in-stage SLA, rotting, business calendar, escalation chain |
| `CAP-07` | Activities / tasks / calendar | Hoạt động có kết quả, lịch hẹn, nhắc việc, lịch đồng bộ | Call/meeting/task/note; outcome; calendar sync; booking link |
| `CAP-08` | Omnichannel comms | Liên lạc khách qua điện thoại, chat, mạng xã hội, SMS; lưu vào timeline | Click-to-call, ghi âm; Zalo OA/ZNS; FB Messenger; SMS brandname; omni-inbox |
| `CAP-09` | Email | Soạn, gửi, đồng bộ, theo dõi email 1-1 và hàng loạt | Template + merge fields; sender identity; 2-way sync; open/click/bounce/reply; mass email |
| `CAP-10` | Sequences / cadences | Chuỗi tiếp cận đa bước, đa kênh, tự dừng theo phản hồi | Step email/call/task/message; delay ngày làm việc; exit on reply; A/B |
| `CAP-11` | Notification center & rules | Thông báo nội bộ theo sự kiện, đa kênh, theo sở thích, digest, escalation | In-app inbox, push, email, chat; preferences; quiet hours; digest |
| `CAP-12` | Workflow / automation builder | Trigger → condition → action do người dùng nghiệp vụ cấu hình; phê duyệt | Event/field/schedule/date-relative triggers; branches; waits; approvals; webhooks |
| `CAP-13` | Scoring | Chấm điểm fit/engagement/predictive, phân hạng | Rule-based, decay, predictive ML, per-model per segment |
| `CAP-14` | Marketing campaigns & attribution | Chiến dịch, phân đoạn, ngân sách, ROI, đa điểm chạm | Segments/lists; UTM; multi-touch; cost import; ROAS |
| `CAP-15` | Forms / landing / events | Form builder, landing page, đăng ký sự kiện/hội thảo | Form builder; hidden fields/UTM; consent checkbox; event check-in |
| `CAP-16` | Quote → contract handoff | Chuyển giao sang báo giá/hợp đồng/đơn hàng | Convert; product catalog; approval chiết khấu |
| `CAP-17` | Partner / agent (B2B2C) | Đối tác giới thiệu, đại lý, sub-agent, cổng đối tác, hoa hồng | Partner portal; lead registration; attribution & commission; partner scoring |
| `CAP-18` | Reporting / dashboards / forecast | Phễu, chuyển đổi, hiệu suất, dự báo, quota | Funnel; cohort theo intake; forecast; quota/KPI |
| `CAP-19` | Configurability | Custom fields, layouts, views, kanban/list/calendar, saved filters | Field types; layout per pipeline/record type; list/kanban/calendar/timeline; saved/shared views |
| `CAP-20` | Mobile | Ứng dụng di động, offline, click-to-call, check-in | Native/PWA; push; call log sau cuộc gọi |
| `CAP-21` | Data governance & consent | Đồng ý, rút đồng ý, unsubscribe, lưu trữ, phân loại, audit | Consent ledger; subscription types; suppression; retention; masking; DSR |
| `CAP-22` | AI | Tóm tắt, gợi ý bước tiếp theo, soạn nội dung, dự đoán | Summaries; next-best-action; email drafting; predictive scoring; copilots |
| `CAP-23` | Application / document checklist (đặc thù giáo dục) | Hồ sơ ứng tuyển theo chương trình, checklist giấy tờ, review/rubric | Item checklist (approve/reject/waive); intake; rubric; portal |

### 3.2. Ma trận năng lực × sản phẩm

Cột: **SF** = Salesforce Sales Cloud · **D365** = Dynamics 365 Sales · **HS** = HubSpot · **ZO** = Zoho CRM · **PD** = Pipedrive · **OD** = Odoo · **EDU** = SF Education Cloud · **AG** = Agentcis · **ME** = Meritto · **GF** = Getfly · **BA** = Base CRM

| CAP | SF | D365 | HS | ZO | PD | OD | EDU | AG | ME | GF | BA | Nguồn chính |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|
| 01 Lead capture & dedup | ✔ᵏ | ✔ᵏ | ✔ᵏ | ✔ᵏ | ✔ᵏ | ✔ | ✔ᵏ | ✔ | ✔ | ✔ | ✔ | S21, S22, S23, S26, S27, S28 |
| 02 Contact/Account/Household | ✔ᵏ | ✔ᵏ | ✔ᵏ | ✔ᵏ | ◐ᵏ | ✔ᵏ | ✔ᵏ | ◐ | ? | ✔ | ✔ | S27, S28 |
| 03 Multi-pipeline | ✔ | ✔ | ✔ | ✔ᵏ | ✔ | ✔ | ✔ | ✔ | ✔ | ? | ✔ | S11, S07, S01, S18, S22, S14, S24, S26, S28 |
| 04 Stage gating | ✔ | ✔ | ✔ | ✔ | ◐ᵏ | ◐ᵏ | ✔ | ✔ | ? | ? | ? | S11, S07, S01, S16, S14, S24 |
| 05 Assignment & routing | ✔ | ✔ | ✔ | ✔ᵏ | ◐ | ✔ | ✔ᵏ | ? | ✔ | ? | ✔ | S13, S08, S02, S19, S20, S22, S26, S28 |
| 06 SLA & escalation | ✔ᵏ | ✔ᵏ | ◐ᵏ | ✔ | ◐ | ✘ | ? | ? | ? | ? | ✔ | S16, S18, S28 |
| 07 Activities/calendar | ✔ᵏ | ✔ | ✔ | ✔ | ✔ | ✔ᵏ | ✔ | ✔ | ✔ᵏ | ✔ | ✔ᵏ | S10, S14, S24, S27 |
| 08 Omnichannel (call/chat/Zalo) | ◐ᵏ | ◐ᵏ | ◐ᵏ | ✔ (WhatsApp) | ◐ | ◐ᵏ | ? | ? | ✔ (WhatsApp/SMS/voice) | ✔ (Zalo OA, ZNS, tổng đài) | ✔ (Zalo, đa kênh) | S17, S26, S27, S28 |
| 09 Email (template/sync/track/mass) | ✔ᵏ | ✔ | ✔ | ✔ | ✔ | ✔ᵏ | ✔ᵏ | ✔ | ✔ | ✔ | ◐ | S10, S05, S06, S17, S19, S24, S26, S27 |
| 10 Sequences/cadences | ✔ᵏ | ✔ | ✔ | ✔ | ◐ | ✘ᵏ | ? | ? | ✔ | ✔ | ✔ | S09, S03, S17, S26, S27, S28 |
| 11 Notification center | ✔ᵏ | ✔ᵏ | ✔ᵏ | ✔ᵏ | ✔ᵏ | ✔ᵏ | ? | ? | ? | ✔ | ✔ | S02, S16, S27, S28 |
| 12 Automation builder + approvals | ✔ | ◐ (BPF + Power Automate) | ✔ | ✔ | ✔ | ✔ᵏ | ✔ | ◐ | ✔ | ✔ | ✔ | S12, S07, S02, S16, S19, S14, S26, S27, S28 |
| 13 Scoring | ✔ᵏ | ✔ᵏ | ✔ | ✔ᵏ | ◐ᵏ | ✔ (predictive) | ✔ (rubric) | ? | ✔ | ✔ (phân loại) | ? | S04, S20, S14, S26, S27 |
| 14 Campaigns & attribution | ✔ᵏ | ◐ᵏ | ✔ᵏ | ✔ᵏ | ◐ (Campaigns) | ✔ᵏ | ✔ᵏ | ? | ✔ | ✔ | ✔ | S19, S26, S27, S28 |
| 15 Forms/landing/events | ◐ᵏ | ◐ᵏ | ✔ᵏ | ✔ᵏ | ✔ᵏ | ✔ᵏ | ✔ | ✔ | ✔ | ✔ | ? | S15, S23, S26, S27 |
| 16 Quote → contract | ✔ᵏ | ✔ | ✔ᵏ | ✔ | ◐ᵏ | ✔ | ✘ | ✔ (invoice) | ◐ (payment) | ✔ | ✔ | S07, S16, S23, S26, S27, S28 |
| 17 Partner/agent B2B2C | ◐ᵏ (PRM) | ◐ᵏ | ◐ᵏ | ◐ᵏ | ✘ᵏ | ◐ᵏ | ? | ✔ | ✔ | ◐ (affiliate KPI) | ? | S23, S25, S26, S27 |
| 18 Reporting/forecast | ✔ᵏ | ✔ | ✔ᵏ | ✔ᵏ | ✔ᵏ | ✔ | ✔ | ✔ᵏ | ✔ᵏ | ✔ | ✔ | S07, S22, S14, S27, S28 |
| 19 Configurability (fields/layouts/views) | ✔ | ✔ | ✔ | ✔ | ✔ᵏ | ✔ᵏ | ✔ | ◐ | ? | ? | ? | S11, S07, S01, S16 |
| 20 Mobile | ✔ᵏ | ✔ | ✔ᵏ | ✔ᵏ | ✔ᵏ | ✔ᵏ | ✔ᵏ | ? | ? | ✔ | ✔ | S07, S27, S28 |
| 21 Governance & consent | ✔ᵏ | ✔ᵏ | ✔ (theo brand) | ✔ᵏ | ◐ᵏ | ◐ᵏ | ✔ᵏ | ? | ? | ◐ (opt-in) | ? | S06, S17, S27 |
| 22 AI | ✔ᵏ | ✔ᵏ | ✔ | ✔ᵏ | ✔ᵏ | ✔ | ✔ | ? | ✔ | ✔ (AutoFly) | ✔ (Copilot) | S02, S20, S14, S26, S27, S28 |
| 23 Application/document checklist | ✘ | ✘ | ✘ | ◐ (checklist) | ✘ | ✘ | ✔ | ✔ | ✔ | ✘ | ✘ | S16, S14, S23, S24, S26 |

**Đọc ma trận:** (i) CAP-03/04/12/19 là "table stakes" của mọi CRM lớn, nhưng SHD v1 chưa có; (ii) CAP-08 (Zalo) chỉ CRM nội địa làm tốt, CRM quốc tế phải tự tích hợp; (iii) CAP-17 và CAP-23 chỉ CRM giáo dục/agency có sẵn. Đây là vùng khác biệt của SHD, phải tự xây trên nền Party 360 và domain Admission/Visa.

---

## 4. SÀNG LỌC THEO ĐẶC THÙ SHD (MoSCoW)

Quy ước: **MUST** = bắt buộc cho bản mở rộng MVP (CRM v1.1); **SHOULD** = phase kế tiếp, giá trị cao; **COULD** = khi có nguồn lực/dữ liệu; **WON'T** = không làm trong vòng 12 tháng (có thể xem lại).

| CAP | Năng lực con | Phân loại | Lý do gắn với hành trình SHD |
|---|---|:-:|---|
| 01 | Ingest đa nguồn + dedup E.164 60 ngày | MUST (đã có v1) | BR-CRM-001/002 đã có; cần mở rộng **duplicate rule cấu hình được** theo BU (Đức có chu kỳ tư vấn dài hơn Hàn). |
| 01 | Merge thủ công/bán tự động, "Similar records" | MUST | Một phụ huynh có 2 con, một học sinh đăng ký cả HN lẫn HCM; v1 mới có cờ trùng, chưa có màn merge (Odoo [S21]). |
| 01 | Email alias / Zalo OA inbound tạo lead theo BU | SHOULD | Mỗi brand có fanpage/OA riêng; mẫu Odoo [S22]. |
| 02 | **Household: Học sinh – Phụ huynh – Người chi trả ở cấp Lead** | MUST | Payer ≠ student là đặc trưng SHD; v1 chỉ tạo quan hệ Parent ở Party 360 khi sang BUS-02 ([PARTY360_INTEGRATION.md](../04_CROSS_DOMAIN/PARTY360_INTEGRATION.md) §2: `Parent` khởi tạo ở BUS-02). Tư vấn chủ yếu nói chuyện với phụ huynh **trước** hợp đồng. |
| 02 | Org account cho trường đối tác, doanh nghiệp tiếp nhận (E7/Tokutei) | SHOULD | B2B: trường Hàn, nghiệp đoàn Nhật; role `PartnerSchool` đã có trong Party 360. |
| 03 | **Multi-pipeline theo BU × chương trình (D4-1, D2, Ausbildung, JP, E7, Tokutei, Ngoại ngữ)** | MUST | Mỗi chương trình có stage và checklist khác nhau; enum 6 stage cố định trong v1 không mô tả được. |
| 03 | Quyền truy cập pipeline theo GBAC scope | MUST | Đa pháp nhân/BU; tái dùng `IScopeResolver` ([16](../../16_PLATFORM_SERVICES_CONTRACTS.md) §2.1). |
| 03 | Chuyển pipeline có ghi vết (ví dụ trượt visa Hàn → chuyển sang Nhật) | MUST | Bài học Pipedrive [S18]: đổi pipeline làm sai báo cáo nếu không có quy tắc riêng. |
| 04 | Required fields / checklist / guidance / key fields theo stage | MUST | Đúng nhu cầu "mỗi chương trình có checklist riêng"; chuẩn thị trường [S01][S07][S11][S16]. |
| 04 | Common transition (Lost/On-hold từ mọi stage), auto-transition do timeout | MUST | Giảm số transition phải cấu hình; tự đóng lead "nguội". |
| 04 | Parallel/concurrent process trên một record | WON'T | Phức tạp; SHD dùng quy tắc "một opportunity = một pipeline", nhu cầu song song xử lý bằng nhiều opportunity. |
| 05 | Rule-based routing theo BU/brand/chi nhánh/chương trình/ngôn ngữ, round-robin, WIP/capacity, ca trực | MUST (mở rộng v1) | v1 có CRM-FEAT-05 + BR-CRM-007 (WIP soft). Cần **dynamic match** (`Branch = Lead.Branch`) và **availability** theo mẫu D365 [S08]. |
| 05 | Ưu tiên CTV giới thiệu (BR-CRM-003) | MUST (đã có) | Giữ nguyên, đưa thành một rule trong rule-set. |
| 06 | **SLA engine dùng chung**: first-response, time-in-stage, business calendar VN + Hàn, escalation chain | MUST | v1 có SLA 15 phút / thu hồi 120 phút nhưng hard-code; FND-03 chưa có timer (§7 mục 2). Văn phòng Seoul cần lịch làm việc theo múi giờ KST. |
| 06 | Rotting theo stage | SHOULD | Phát hiện hồ sơ "nằm im" trước hạn intake [S18]. |
| 07 | Activity có outcome bắt buộc, lịch hẹn, nhắc lịch | MUST (đã có v1) | BR-CRM-008/009, CRM-FEAT-06/07. |
| 07 | Tích hợp module TASK (giao việc cho bộ phận hồ sơ, kế toán) | MUST | Tái dùng `Task_` đã triển khai (liên kết thực thể F3), không xây task riêng cho CRM. |
| 07 | Đồng bộ lịch Google/M365, booking link | COULD | Tư vấn viên chủ yếu dùng điện thoại/Zalo. |
| 08 | **Zalo ZNS (thông báo) + Zalo OA (chat 2 chiều) gắn vào timeline** | MUST | Zalo-first; Getfly/Base đã chuẩn hóa kỳ vọng này [S27][S28]. |
| 08 | Click-to-call + ghi âm + tự tạo call log | SHOULD | Telesales là nguồn chính; mẫu Getfly [S27]. Phụ thuộc lựa chọn tổng đài (ASN-14 tương tự). |
| 08 | SMS brandname (OTP, fallback) | SHOULD | Fallback khi ZNS lỗi [S29b]; OTP ký hợp đồng (EV-09). |
| 08 | FB Messenger / omni-inbox đầy đủ | COULD | Lead Ads đã vào qua webhook (FEAT-02); inbox chat FB để sau. |
| 09 | Template email + merge field + sender theo brand | MUST | Gửi thư cho phụ huynh, trường đối tác; v1 không có. |
| 09 | 2-way sync Gmail/M365 + log vào timeline | SHOULD | Quan trọng với bộ phận làm việc với trường Hàn/Đức (email là kênh chính); với B2C thì thấp hơn Zalo. |
| 09 | Tracking open/click/bounce/reply | SHOULD | Đi kèm sequence và mass email. |
| 09 | Mass email theo segment + unsubscribe theo brand/mục đích | SHOULD | Bản tin học bổng, hội thảo du học; bắt buộc theo NĐ 13 Điều 21 [S30b]. |
| 10 | Sequence đa kênh (Zalo/Email/Call/Task) dừng khi có phản hồi | SHOULD | Nurture các lead "Warm/Cold" cho intake sau; mẫu Zoho Cadences có kênh nhắn tin [S17]. |
| 11 | **Notification center (in-app inbox + web push) + preferences + digest + escalation** | MUST | v1 đã giả định notification ở nhiều chỗ nhưng nền tảng chưa có. |
| 11 | Mobile push | SHOULD | Phụ thuộc CAP-20. |
| 12 | **Automation rule builder (trigger → condition → action)** do admin BU cấu hình | MUST (phiên bản giới hạn) | Mỗi BU có kịch bản khác; tránh hard-code. MVP: bộ action có allowlist (không có custom code). |
| 12 | Approval steps (chiết khấu, ngoại lệ hồ sơ, chuyển pipeline) | MUST | DEC-03 (hạn mức giảm giá) đã có; tái dùng FND-03. |
| 12 | Webhook / custom code action | WON'T (custom code) / COULD (webhook) | Rủi ro bảo mật đa pháp nhân; webhook outbound qua Outbox khi có nhu cầu tích hợp. |
| 13 | Scoring rule-based **theo model cho từng chương trình** + engagement + decay | SHOULD | v1 dùng một ma trận cho mọi nước (GPA/năm trống/tài chính); tiêu chí D4-1 khác Ausbildung (tuổi, tiếng Đức B1). Mẫu HubSpot [S04]. |
| 13 | Predictive scoring (ML) | COULD | Cần ≥ 1–2 năm dữ liệu won/lost **và kết quả visa**; mẫu Odoo [S20]. |
| 14 | Campaign + UTM + multi-touch (đã có v1) + cost & ROI theo hợp đồng ký | MUST (đã có phần lớn) | CRM-FEAT-01 + `Crm_LeadTouchpoints`. Bổ sung ROI theo **hợp đồng ký / visa đậu**. |
| 15 | Form builder công khai + consent checkbox + hidden UTM | SHOULD | Landing của từng brand; tái dùng SYS-FORM cho schema. |
| 15 | Đăng ký & check-in hội thảo du học / buổi thi thử | SHOULD | Kênh tuyển sinh quan trọng của ngành (hội thảo, ngày hội trường). |
| 16 | Handoff sang Quote/Contract | MUST (đã có v1) | CRM-FEAT-10 + [CRM_TO_CONTRACT_HANDOFF.md](../04_CROSS_DOMAIN/CRM_TO_CONTRACT_HANDOFF.md); chờ DEC-13. |
| 17 | **Partner/Agent: đăng ký lead của CTV/đại lý, xung đột sở hữu, attribution, theo dõi hoa hồng** | MUST (mức CRM) | BR-CRM-003 cần dữ liệu nền; role `Agent` đã có ở Party 360. Tính và chi hoa hồng thuộc Finance (handoff). |
| 17 | Partner portal (đại lý tự nhập lead, xem trạng thái) | SHOULD | Mẫu Agentcis [S25]; cần IAM ngoài (external user). |
| 17 | Partner quality scoring (tỷ lệ đậu visa theo nguồn) | SHOULD | Mẫu Meritto publisher panel [S26]; dùng vòng phản hồi visa. |
| 18 | Dashboard phễu theo pipeline/intake/brand/chi nhánh | MUST (mở rộng v1) | FEAT-11 phải hiểu multi-pipeline; cohort theo **intake**. |
| 18 | Forecast theo intake + quota/KPI tư vấn viên | SHOULD | Mẫu Base forecast [S28]; KPI Getfly [S27]. |
| 19 | **Custom fields + layout theo pipeline (SYS-FORM)** | MUST | SYS-FORM đã production; mở rộng `targetType` = `CrmLead`, `CrmOpportunity`. |
| 19 | Views: list / kanban / calendar; saved & shared filters; cột tùy chọn | MUST | Chuẩn thị trường [S11]; v1 chỉ có list + kanban cố định. |
| 20 | PWA mobile cho tư vấn viên (click-to-call, log nhanh, thông báo) | SHOULD | Tư vấn viên ở hội thảo/trường THPT. Native app là WON'T. |
| 21 | **Consent ledger theo mục đích + kênh + brand; rút đồng ý; suppression list** | MUST | NĐ 13 Điều 11, 21 [S30a][S30b]; nghĩa vụ chứng minh thuộc SHD. |
| 21 | Consent của người giám hộ cho học sinh < 16 / < 18 | MUST | DEC-11 đã có (khóa định danh < 14 tuổi); cần quyết định ngưỡng (Q-09). |
| 21 | Retention & purge lead không chuyển đổi | SHOULD | Giảm rủi ro dữ liệu tồn đọng. |
| 22 | AI tóm tắt cuộc gọi/chat, gợi ý next-best-action, soạn tin | COULD | Giá trị cao nhưng phụ thuộc dữ liệu timeline và chính sách dữ liệu ra bên ngoài. |
| 23 | **Pre-application checklist theo chương trình (Approve/Reject/Waive) ở cấp Opportunity** | SHOULD | Chỉ phần "đủ điều kiện để ký"; checklist hồ sơ đầy đủ thuộc domain Admission & Visa (Công đoạn 11). Mẫu Education Cloud [S14]. |
| 23 | Rubric/review/decision của trường | WON'T (CRM) | Thuộc domain Admission & Visa / Placement. |
| — | **Intake/Program catalog binding** (kỳ nhập học, hạn chót, chỉ tiêu) | MUST | `TargetIntake` trong v1 chỉ là chuỗi (`2026-Q3`). Cần thực thể intake có deadline để dựng automation theo mốc thời gian (kiểu Scheduled paths [S12]). |
| — | **Visa / Admission outcome feedback loop** | MUST | Kết quả CoA/visa phải quay về CRM: timeline, lý do thất bại, chất lượng nguồn, recycle sang chương trình khác, alumni referral. |

---

## 5. PHÂN TÍCH CHUYÊN SÂU 4 TRỤC

### 5.A. Cấu hình đa pipeline / đa workflow

#### 5.A.1. Nguyên tắc
1. **CRM không tự viết state machine.** Mỗi pipeline version **biên dịch thành** một `Wf_DefinitionVersion` của FND-03. Opportunity/Lead giữ `Wf_InstanceId`. Lịch sử stage = `Wf_History` (bất biến).
2. **CRM không tự viết custom field.** Layout và field theo pipeline nằm trong `System_FormDefinitions` / `System_FormVersions` (SYS-FORM). Stage chỉ **tham chiếu `fieldCode`**.
3. **Mọi thay đổi cấu hình đi theo vòng Draft → Preview → Publish** (giống FND-03 và SYS-FORM). Record đang chạy giữ version cũ; có công cụ "migrate instance" khi map stage được.
4. **Phạm vi cấu hình gắn GBAC.** Pipeline thuộc `LegalEntity → BU → (Brand) → (Branch)`; admin BU chỉ sửa được pipeline thuộc BU mình.
5. **Guardrail kiểu D365** [S07]: tối đa **10 pipeline active mỗi BU cho mỗi object**, **20 stage mỗi pipeline** (Agentcis dùng 20 [S24]), **25 automation rule active mỗi pipeline**. Đây là con số đề xuất, PO chốt (Q-03).

#### 5.A.2. Meta-model cấu hình (đề xuất)

```mermaid
erDiagram
    Crm_PipelineDefinitions ||--o{ Crm_PipelineVersions : "versioned"
    Crm_PipelineVersions ||--o{ Crm_PipelineStages : "has"
    Crm_PipelineVersions ||--o{ Crm_StageTransitions : "has"
    Crm_PipelineVersions }o--|| Wf_DefinitionVersions : "compiles to"
    Crm_PipelineVersions }o--|| System_FormVersions : "layout"
    Crm_PipelineStages ||--o{ Crm_StageRequirements : "gates"
    Crm_PipelineStages }o--o| Crm_SlaPolicies : "time-in-stage"
    Crm_StageTransitions }o--o| Crm_ApprovalPolicies : "requires"
    Crm_AutomationRules }o--|| Crm_PipelineVersions : "scoped to"
    Crm_AutomationRules ||--o{ Crm_AutomationActions : "does"
    Crm_ChecklistTemplates ||--o{ Crm_ChecklistItems : "items"
    Crm_StageRequirements }o--o| Crm_ChecklistTemplates : "uses"
    Crm_Intakes }o--|| Crm_Programs : "of"
    Crm_PipelineDefinitions }o--o{ Crm_Programs : "serves"
```

| Thực thể | Thuộc tính chính | Ghi chú / ánh xạ nền tảng |
|---|---|---|
| `Crm_PipelineDefinitions` | `Code` (ví dụ `KR_D41_B2C`), `ObjectType` (`Lead` / `Opportunity`), `ScopeLegalEntityId`, `ScopeBusinessUnitId`, `BrandId?`, `ProgramCodes[]`, `IsDefaultForScope`, `DisplayOrder`, `AllowedGroupCodes[]` | Tương đương "record type + sales process" (SF), "BPF theo role + order" (D365 [S07]), "Sales Team pipeline" (Odoo [S22]). |
| `Crm_PipelineVersions` | `Version`, `Status` (`Draft` / `Published` / `Archived`), `WfDefinitionVersionId`, `FormVersionId` (layout), `PublishedBy/At` | Bất biến sau Publish (giống `Wf_DefinitionVersions`). |
| `Crm_PipelineStages` | `StageCode`, `Name` (đa ngữ), `Order`, `Category` (`Open` / `OnHold` / `Won` / `Lost`), `Probability`, `WfStateCode`, `KeyFieldCodes[≤5]`, `GuidanceMarkdown(≤1000)`, `RottingDays?`, `SlaPolicyId?`, `IsTerminal` | Key fields + guidance theo Path [S11]; Won/Lost bắt buộc như HubSpot [S01]; rotting theo Pipedrive [S18]. |
| `Crm_StageRequirements` | `StageCode`, `Kind` (`EntryCriteria` / `ExitCriteria`), `RequirementType` (`RequiredField` / `Checklist` / `RequiredActivity` / `RequiredDocument` / `ConditionExpression`), `FieldCode?`, `ChecklistTemplateId?`, `ActivityType?` (ví dụ ≥ 1 cuộc gọi Connected), `DocumentTypeCode?`, `Expression?`, `IsBlocking` (chặn hay chỉ cảnh báo) | Gộp "stage-gating" D365 [S07], "conditional required properties" HubSpot [S01], "During: checklist/associated items" Zoho [S16]. |
| `Crm_StageTransitions` | `FromStage` (hoặc `*` = common), `ToStage`, `ActionCode`, `RequiredPermission`, `ConditionExpression`, `RequiresComment`, `RequiresReasonCatalog?` (ví dụ `Crm_LostReasons`), `DuringFieldCodes[]` (form popup khi chuyển), `ApprovalPolicyId?`, `IsAutomatic` + `AutoAfterDuration?` | Các cột `RequiredPermission`, `ConditionExpression`, `RequiresComment` **đã có trong FND-03** ([20](../../20_WORKFLOW_AND_EVENT_FOUNDATION.md) §2.2). Phần mở rộng: `During*`, `IsAutomatic`, `Approval`. Common transition / auto-transition theo Zoho [S16]. |
| `Crm_ApprovalPolicies` | `Code`, `Steps[]` (`ApproverResolver`: `OwnerManager` / `Role@Scope` / `SpecificGroup`; `Threshold?`; `TimeoutHours?`; `EscalateTo?`) | Chạy như một `Wf_Instance` con (definition loại approval). Tái dùng DEC-03. |
| `Crm_SlaPolicies` | `Code`, `Metric` (`FirstResponse` / `TimeInStage` / `NextActivityDue`), `CalendarId` (giờ làm việc + ngày lễ VN/KR), `WarnAt` (%), `BreachAt`, `OnBreachActions[]` (Notify / Reassign / Reclaim / Escalate), `PausedWhenStageCategory=OnHold` | Tổng quát hóa BR-CRM-004/005/006; SLA theo state kiểu Zoho [S16]; business hours như Zoho Cadences [S17]. **Lấp TBD "Timeout & Auto-Escalation" của FND-03.** |
| `Crm_AutomationRules` | `Code`, `Scope` (pipeline/BU), `Trigger` (xem dưới), `Conditions` (JSON cây AND/OR, cho phép tham chiếu `Lead.*`, `Opportunity.*`, `Party.*`, `Owner.*`, `Intake.*`), `ReEnroll` (`Never` / `OnTriggerAgain`), `Status`, `Version` | Kết hợp workflow HubSpot [S02] và automation Pipedrive [S19]. |
| `Crm_AutomationActions` | `Order`, `ActionType` (allowlist), `ParamsJson`, `DelayAfterPrev?` (`Duration` / `BusinessDuration` / `UntilCondition`), `Branch?` (if/else) | "Wait for condition" theo Pipedrive [S19]. |
| `Crm_ChecklistTemplates` / `Items` | `Code`, `ProgramCode`, items có `IsMandatory`, `AllowWaive` + `WaivePermission`, `EvidenceType` (`Document` / `Field` / `Manual`) | Item Approve/Reject/Waive theo Education Cloud [S14]; checklist bắt buộc theo Zoho [S16]. |
| `Crm_Programs` / `Crm_Intakes` | Program: `Code` (`KR_D41`, `DE_AUSB`, `JP_LANG`, `KR_E7`, `JP_TKG`…), `Country`, `BU`; Intake: `Code` (`KR_D41_2027_03`), `StartDate`, `ApplicationDeadline`, `DocumentDeadline`, `VisaDeadline`, `Capacity?` | Thay `TargetIntake NVARCHAR` của v1 bằng FK. Có thể tái dùng `Product Catalog` (BUS-02) nếu PO muốn (Q-05). |

**Danh mục Trigger (MVP):** `RecordCreated`, `FieldChanged(field, from?, to?)`, `StageEntered(stage)`, `StageExited(stage)`, `SlaWarned` / `SlaBreached(policy)`, `ActivityLogged(type, outcome)`, `DateRelative(field | Intake.*, offset)` (ví dụ `Intake.DocumentDeadline − 30d`), `InboundMessage(channel)`, `ExternalEvent(eventType)` (consumer của `System_OutboxMessages`, ví dụ `VisaOutcomeRecorded`), `Schedule(cron)`.

**Danh mục Action (allowlist MVP):** `AssignOwner(ruleSet)`, `UpdateField`, `MoveStage` (đi qua guard của Wf, không bypass), `CreateTask` (module TASK), `CreateActivity`, `SendTemplate(channel=Zalo|Email|SMS, templateCode, recipientResolver)`, `Notify(eventCode)`, `StartSequence` / `StopSequence`, `AddToSegment`, `RequestApproval(policy)`, `CreateOpportunity` (convert), `EmitEvent` (outbox). **Không có** custom code ở MVP.

**Thứ tự thực thi một transition (contract đề xuất):**
1. `Before`: kiểm tra quyền (`RequiredPermission` + GBAC scope) → `ConditionExpression` → `ExitCriteria` của stage nguồn → `EntryCriteria` của stage đích.
2. `During`: hiển thị form popup (`DuringFieldCodes`, lý do, comment, checklist chưa đạt). Lưu giá trị field qua `ISystemFormRuntimeService` **cùng transaction** với transition.
3. Nếu có `ApprovalPolicy`: instance chuyển sang trạng thái chờ duyệt (stage chưa đổi); chỉ đổi khi duyệt xong.
4. Commit: `Wf_History` + domain event `CrmStageChanged` vào outbox (cùng transaction, như FND-03).
5. `After` (bất đồng bộ, qua outbox consumer): chạy `Crm_AutomationRules` có trigger `StageEntered/Exited`, reset/khởi tạo SLA timer, notification.
→ Một transition bị từ chối **không ghi gì** (giữ đúng cam kết của FND-03).

#### 5.A.3. Ví dụ cấu hình: 3 pipeline đại diện

| Pipeline | Stage (rút gọn) | Gate tiêu biểu |
|---|---|---|
| `KR_D41_B2C` (SHD Korea) | Khảo sát → Tư vấn lộ trình + chọn trường → Kiểm tra điều kiện (GPA, năm trống, tài chính) → Báo giá → Đàm phán → Chờ ký → Won / Lost / On-hold | Vào "Kiểm tra điều kiện": bắt buộc `GPA_THPT`, `GraduationYear`, `ParentPhone`; checklist "Học bạ scan, CCCD học sinh và phụ huynh". Vào "Báo giá": `TargetIntakeId` bắt buộc, Intake còn hạn. |
| `DE_AUSB_B2C` (SHD Education) | Khảo sát → Đánh giá ngoại ngữ đầu vào → Ghi danh khóa tiếng Đức → Đạt B1 / B2 → Matching doanh nghiệp → Báo giá → Won / Lost | Chu kỳ dài 6–12 tháng: SLA time-in-stage tính theo tuần, rotting 21 ngày; vào "Matching" bắt buộc chứng chỉ B1. |
| `PARTNER_AGENT_B2B` | Tiếp cận → Thẩm định đối tác → Đàm phán hoa hồng → Ký thỏa thuận → Active | Vào "Ký thỏa thuận": approval của Giám đốc BU; object là Org account (Party role `Agent`). |

#### 5.A.4. Vị trí trên nền tảng hiện có

| Năng lực cần | Nền tảng hiện có | Mức tái dùng | Phần phải bổ sung (đề xuất chủ sở hữu) |
|---|---|:-:|---|
| State/transition có version, permission, condition, comment, history, optimistic lock | FND-03 `Wf_*` | Cao | `During` metadata, `IsAutomatic`, liên kết approval con → **mở rộng FND-03** |
| Timer, SLA, escalation | FND-03 §7 mục 2 "TBD" | Thấp | **Platform Timer/SLA Service** (job nền + outbox), dùng chung cho Contract/Visa |
| Sự kiện liên module | Outbox + `IEventPublisher` + idempotency | Cao | Catalog event CRM (§5.B.1) |
| Custom field, layout, required | SYS-FORM-01/02/03 | Cao | `targetType` mới, placement `KANBAN_CARD`, `STAGE_POPUP` |
| Phân quyền & scope | GBAC v4.2, `IScopeResolver`, Feature Registry FND-04 | Cao | Permission mới: `crm.pipeline.configure`, `crm.automation.manage`, `crm.stage.override` |
| Danh mục (lost reasons, nguồn, chương trình) | `IMasterDataService` | Cao | Catalog `CRM_PROGRAM`, `CRM_LOST_REASON` theo pipeline |
| Task | Module TASK (F1–F8) | Cao | Action `CreateTask` gắn liên kết `CrmOpportunity` |
| Audit | `IAuditLogService` | Cao | Audit cả thay đổi cấu hình pipeline/automation |

### 5.B. Hệ thống Notification hoàn chỉnh

#### 5.B.1. Event catalog CRM (khởi tạo)

| Mã | Sự kiện (nguồn outbox) | Người nhận mặc định | Kênh mặc định | Bắt buộc (không tắt được) |
|---|---|---|---|:-:|
| `NTF-CRM-01` | Lead mới được gán (`LeadAssignedEvent`) | Owner | In-app + Push | ✔ |
| `NTF-CRM-02` | Lead Hot được gán | Owner; Trưởng nhóm nếu chưa liên hệ sau 50% SLA | In-app + Push + Zalo (nội bộ, Q-07) | ✔ |
| `NTF-CRM-03` | SLA sắp vi phạm (`SlaWarned`) | Owner | In-app + Push | ✔ |
| `NTF-CRM-04` | SLA vi phạm / Lead bị thu hồi (`LeadReclaimedEvent`) | Owner cũ, Trưởng nhóm, Owner mới | In-app + Email digest | ✔ |
| `NTF-CRM-05` | Nhắc lịch hẹn (T-30 phút; v1 BR) | Owner (nội bộ); Khách (ZNS) | In-app/Push; ZNS → SMS fallback | ✔ |
| `NTF-CRM-06` | Khách phản hồi (Zalo OA / Email reply) | Owner | In-app + Push | |
| `NTF-CRM-07` | Stage changed (opportunity của tôi / tôi theo dõi) | Owner, Followers | In-app | |
| `NTF-CRM-08` | Yêu cầu phê duyệt / kết quả phê duyệt | Approver / Requester | In-app + Email | ✔ |
| `NTF-CRM-09` | Mention @ trong note | Người được mention | In-app + Push | |
| `NTF-CRM-10` | Rotting: hồ sơ không có hoạt động N ngày | Owner (digest), Trưởng nhóm (digest tuần) | Digest | |
| `NTF-CRM-11` | Hạn intake sắp tới (`DateRelative`) với opportunity chưa đạt stage X | Owner, Trưởng nhóm | In-app + Digest | |
| `NTF-CRM-12` | Kết quả visa/CoA từ domain Visa (`VisaOutcomeRecorded`) | Owner gốc, CTV/Agent giới thiệu | In-app; Agent qua Email/Zalo | |
| `NTF-CRM-13` | Lead trùng phát sinh (dedup hit, BR-CRM-001) | Owner hiện tại | In-app | |
| `NTF-CRM-14` | Khách rút đồng ý / unsubscribe | Owner, DPO | In-app | ✔ |
| `NTF-CRM-15` | Import Excel hoàn tất / có lỗi | Người import | In-app | |

#### 5.B.2. Kiến trúc đề xuất: Notification Platform Service (`FND-NTF`)
- **Đặt ở tầng platform**, không đặt trong CRM. Contract `INotificationService.EnqueueAsync(eventCode, recipients[], payload, correlationId)` được outbox consumer gọi, không gọi trực tiếp trong request (tránh dual-write, đúng nguyên tắc FND-03).
- **Thành phần:**
  1. `Ntf_EventDefinitions` (mã, module, mức độ, mandatory, kênh mặc định, template theo kênh và ngôn ngữ).
  2. `Ntf_RecipientResolvers`: `Owner`, `OwnerManager` (theo cây tổ chức [13](../../13_ORGANIZATION_AND_GBAC_ARCHITECTURE.md)), `RoleInScope(role, BU/Branch)`, `Followers`, `QueueMembers`, `PartyRelation(parent-of / payer-of)` (khách), `ReferringAgent`. Mọi resolver **lọc qua GBAC** (không gửi dữ liệu của BU khác cho người ngoài scope).
  3. `Ntf_UserPreferences`: theo (user, event, channel) = on/off; **quiet hours** (ví dụ 21:00–07:00, trừ mandatory); ngôn ngữ; múi giờ (Seoul).
  4. `Ntf_Inbox`: in-app inbox (đã đọc/chưa đọc, archive, deep-link đến record), badge trên header, realtime qua SignalR (đề xuất kỹ thuật, Q-08).
  5. **Digest engine**: gom các event không khẩn thành bản tin 08:00 hằng ngày / thứ Hai hằng tuần theo user.
  6. **Escalation**: event có `EscalateAfter` (chưa đọc / chưa xử lý sau X phút) → gửi tiếp resolver cấp trên; tích hợp với SLA policy (§5.A).
  7. **Delivery log**: trạng thái theo kênh (queued / sent / delivered / failed / read), retry, fallback (ZNS → SMS), dead-letter.
- **Tách biệt hai loại:** *thông báo nội bộ cho nhân viên* (FND-NTF) và *tin nhắn gửi khách* (Zalo/SMS/Email qua Communication Hub §5.C). Tin gửi khách **luôn** đi qua kiểm tra consent (CAP-21).

### 5.C. Email hoàn chỉnh (trong Communication Hub đa kênh)

> Đề xuất gom Email + Zalo + SMS vào một **Communication Hub** dùng chung template engine, consent check, delivery log và timeline. Email là một kênh trong đó.

| Thành phần | Đặc tả đề xuất | Tham chiếu thị trường |
|---|---|---|
| **Template engine** | Template có version (Draft → Approved → Archived); ngôn ngữ VI/EN/KO/DE/JA; merge field từ `Lead`, `Opportunity`, `Party` (học sinh, phụ huynh), `Owner`, `Brand`, `Branch`, `Intake`, `Program`; fallback giá trị rỗng; phân loại mục đích `Transactional` / `CustomerCare` / `Marketing`; marketing template phải được Marketing Lead duyệt. | HubSpot sequence 10 template [S03]; Zoho email step dùng template [S17]. |
| **Sender identity đa brand** | Mỗi `Brand` có domain gửi riêng (SPF/DKIM/DMARC); mailbox chung theo chi nhánh (ví dụ `tuvan.hcm@shdkorea…`); mailbox cá nhân qua OAuth. Chữ ký, logo, footer pháp lý tự lấy theo **pháp nhân ký** (DEC-05). | HubSpot Brands: dedicated IP theo brand [S06]. |
| **2-way sync Gmail / M365** | OAuth Gmail API / Microsoft Graph; **chỉ log email khớp địa chỉ của Lead/Party/Partner** (không hút toàn bộ hộp thư); có danh sách domain loại trừ (nội bộ, cá nhân); gom theo thread; gửi từ CRM thì email xuất hiện trong Sent Items. Mỗi user một mailbox. | D365 server-side sync: 2 chiều, map 1-1, chu kỳ ~5 phút, cảnh báo throttling [S10]; HubSpot không hỗ trợ M365 shared mailbox [S05]. |
| **Tracking** | Open (pixel, ghi chú độ tin cậy thấp), click (redirect có ký), bounce (hard/soft → tự suppress hard bounce), reply detection (thread-id) → sự kiện cho sequence và scoring. | Zoho follow-up conditions Opened/Bounced/Replied/Clicked/Unsubscribed [S17]. |
| **Sequences** | Step: Email / Zalo template / Call task / Task; delay theo ngày làm việc + cửa sổ gửi; **exit**: reply, đặt lịch hẹn, stage đổi, unsubscribe, owner đổi; un-enroll ưu tiên hơn step kế tiếp; giới hạn số lần restart. | HubSpot [S03], D365 conditions/commands [S09], Zoho [S17]. |
| **Mass email / campaign** | Segment động (saved filter) hoặc tĩnh; preview và test send; throttling theo giới hạn nhà cung cấp; **frequency cap theo brand**; suppression list (unsubscribed, bounced, rút consent, trùng); báo cáo gửi/mở/click/unsubscribe → gắn `Crm_Campaigns` (FEAT-01). Gửi qua ESP (dịch vụ gửi email hàng loạt), **không** gửi qua mailbox cá nhân. | HubSpot frequency cap theo brand [S06]; D365 cảnh báo gửi hàng loạt qua mailbox [S10]. |
| **Unsubscribe & consent** | Link one-click → trang preference theo **brand × mục đích**; tin 1-1 và giao dịch không bị chặn bởi opt-out marketing (giống HubSpot [S06]) nhưng vẫn ghi nhận; mọi thay đổi ghi vào **Consent Ledger** (bằng chứng theo NĐ 13 Điều 11 [S30a]). | |
| **Zalo (cùng hub)** | Template Registry đồng bộ trạng thái duyệt ZNS; kiểm tra interaction window cho tin OA tư vấn; khóa gửi phone ↔ ZaloUserId; delivery callback; fallback SMS theo loại tin. | §2.12 [S29] |

### 5.D. UI/UX linh hoạt

| Thành phần | Đặc tả đề xuất | Hiện trạng v1 ([CRM_UI_UX_SPEC.md](CRM_UI_UX_SPEC.md)) |
|---|---|---|
| **Pipeline switcher** | Dropdown chọn pipeline (lọc theo scope GBAC); nhớ lựa chọn gần nhất; **không gộp nhiều pipeline trên một board** (như Pipedrive [S18]) nhưng có view "Tất cả cơ hội" dạng list. | Một kanban cố định (SCR-CRM-04) |
| **Views** | List (cột tùy chọn, sắp xếp, nhóm), **Kanban** (group theo stage hoặc trường picklist khác; header cột tổng hợp số lượng / giá trị dự kiến [S11]; màu rotting; WIP limit), **Calendar** (lịch hẹn, deadline intake), **Timeline/Gantt theo intake** (COULD). | List + Kanban |
| **Saved filters** | Cá nhân / chia sẻ cho team / mặc định theo role; filter builder AND/OR; tham chiếu tương đối ("của tôi", "chi nhánh tôi", "intake gần nhất"). | Bộ lọc đa chiều, không lưu |
| **Layout theo pipeline** | Section/field do SYS-FORM cấu hình; placement mới `KANBAN_CARD` (≤ 4 trường trên thẻ), `STAGE_POPUP`, `QUICK_CREATE`. | Cố định |
| **Record page** | Header: tên, owner, tag Hot/Warm/Cold, **Path bar** (stage hiện tại, key fields ≤ 5, guidance) [S11]. Trái: thông tin chính + **Household** (học sinh, phụ huynh, người chi trả; số điện thoại masking theo BR-CRM-015). Giữa: **Activity timeline hợp nhất** (call, Zalo OA, ZNS, email, note, stage change, checklist, tài liệu, task, kết quả visa), filter theo loại. Phải: related (opportunity khác trong scope, CTV giới thiệu, campaign touchpoints, task). | Drawer SCR-CRM-03 (log nhanh) |
| **Quick actions** | Ghi cuộc gọi (outcome bắt buộc), gửi template Zalo, gửi email, đặt lịch, tạo task, chuyển stage (mở popup During), convert, gán lại, thêm vào sequence. Có phím tắt. | Có một phần |
| **Bulk actions** | Gán lại, đổi stage (qua guard), thêm vào segment/sequence, gửi template (kiểm tra consent từng record). | Gán hàng loạt |
| **"Hôm nay của tôi" cho tư vấn viên** | Việc đến hạn, lead SLA đỏ, hẹn hôm nay, khách vừa phản hồi, hồ sơ rotting; tái dùng màn F4 của TASK. | Dashboard SCR-CRM-01 |
| **Mobile (PWA)** | Danh sách việc hôm nay, click-to-call (`tel:` hoặc tổng đài), form log sau cuộc gọi, push notification, quét QR check-in hội thảo. | Chưa có |
| **Admin UX cấu hình** | Trình thiết kế pipeline dạng sơ đồ (stage là node, transition là cạnh), panel gate/SLA/automation theo stage, **simulator** chạy thử một record mẫu qua các guard trước khi Publish, diff giữa các version. | Chưa có |

---

## 6. GAP ANALYSIS SO VỚI CRM SPEC v1

### 6.1. Rà soát CRM-FEAT-01..11

| Feature v1 | Đã bao phủ | Thiếu so với chuẩn thị trường / nhu cầu SHD | Hướng xử lý |
|---|---|---|---|
| `CRM-FEAT-01` Nguồn tiếp thị & chiến dịch | Nguồn phân cấp, campaign, touchpoint đa điểm | ROI theo hợp đồng ký / visa đậu; segment; mass send; chi phí import từ Ads | Mở rộng + FEAT-21 |
| `CRM-FEAT-02` Tiếp nhận đa kênh & dedup | Webhook form/FB/Zalo form, E.164, cửa sổ 60 ngày | Duplicate rule cấu hình theo BU; màn merge; inbound Zalo OA chat tạo lead; consent tại điểm thu | Mở rộng + FEAT-22, FEAT-34 |
| `CRM-FEAT-03` Import Excel | Import hàng loạt | Kiểm tra consent nguồn dữ liệu import (danh sách mua/thu thập ngoài) | Bổ sung rule consent |
| `CRM-FEAT-04` Scoring | Ma trận điểm cố định 0–100, Hot/Warm/Cold | Model theo chương trình; engagement + decay; dữ liệu kết quả visa | Thay bằng FEAT-30 (giữ ma trận v1 làm model mặc định) |
| `CRM-FEAT-05` Phân bổ & SLA | Phân bổ theo ca/thị trường/địa bàn, SLA 15', thu hồi 120' | Rule-set cấu hình, dynamic match, capacity/availability, business calendar đa múi giờ, escalation chain, time-in-stage SLA | Tách thành FEAT-15 (SLA engine) + mở rộng routing |
| `CRM-FEAT-06` Nhật ký cuộc gọi & khảo sát | Log, outcome, khảo sát nhu cầu | Timeline hợp nhất đa kênh; click-to-call; câu hỏi khảo sát cấu hình theo chương trình (SYS-FORM) | FEAT-27, FEAT-29 |
| `CRM-FEAT-07` Lịch hẹn & tái tương tác | Lịch hẹn, nhắc 30' | Nền tảng notification thực; ZNS nhắc khách; đồng bộ lịch | FEAT-16, FEAT-17 |
| `CRM-FEAT-08` Opportunity Kanban | Một kanban 6 stage | **Multi-pipeline, stage cấu hình, gate, guidance, rotting, card fields** | FEAT-12, FEAT-13, FEAT-26 |
| `CRM-FEAT-09` Lost reasons | Lý do bắt buộc, phân tích | Lost reasons theo pipeline; lý do từ kết quả visa; recycle sang chương trình khác | Mở rộng + FEAT-31 |
| `CRM-FEAT-10` Chuyển đổi & Party 360 | Convert, liên kết Party, handoff BUS-02 | Household trước hợp đồng (phụ huynh/payer); chờ DEC-13 | FEAT-23 |
| `CRM-FEAT-11` Dashboard phễu | KPI phễu, SLA, chuyển đổi | Theo pipeline/intake/brand; forecast; quota; cohort | FEAT-32 |
| *(không có)* | — | Email, sequences, automation builder, notification center, consent, partner portal, intake, mobile | FEAT-14..33 |

### 6.2. Tính năng đề xuất mới (CRM-FEAT-12+)

| Mã | Tên tính năng | CAP | MoSCoW | Phase | Phụ thuộc nền tảng |
|---|---|:-:|:-:|:-:|---|
| `CRM-FEAT-12` | Cấu hình Đa Pipeline theo BU / Brand / Chương trình (Pipeline Designer, Draft → Publish) | 03 | MUST | A | FND-03, FND-04, GBAC |
| `CRM-FEAT-13` | Stage Gating: Entry/Exit Criteria, Required Fields, Checklist, Guidance & Key Fields, Common/Auto Transition | 04 | MUST | A | FND-03 (mở rộng During), SYS-FORM |
| `CRM-FEAT-14` | Automation Rule Builder (Trigger → Condition → Action, allowlist) | 12 | MUST | C | Outbox, FND-NTF, Comm Hub |
| `CRM-FEAT-15` | SLA Policy & Escalation Engine (business calendar VN/KR, warn/breach, reclaim, rotting) | 06 | MUST | B | **Platform Timer/SLA Service (mới)** |
| `CRM-FEAT-16` | Notification Center CRM (event catalog, inbox, preferences, digest, escalation) | 11 | MUST | B | **FND-NTF (mới)** |
| `CRM-FEAT-17` | Tích hợp Zalo OA / ZNS (template registry, gửi, inbox 2 chiều, delivery status, fallback SMS) | 08 | MUST | B | Comm Hub, Consent |
| `CRM-FEAT-18` | Thư viện Template & Sender Identity đa Brand (Email/Zalo/SMS, merge fields, đa ngữ, duyệt) | 09 | MUST | B | Comm Hub |
| `CRM-FEAT-19` | Đồng bộ Email 2 chiều Gmail/M365 & Tracking | 09 | SHOULD | C | OAuth connector |
| `CRM-FEAT-20` | Sequences / Cadences Đa kênh | 10 | SHOULD | C | FEAT-14, 17, 18, 19 |
| `CRM-FEAT-21` | Segments & Chiến dịch Gửi Hàng loạt (Email/ZNS) có Frequency Cap & Suppression | 14/09 | SHOULD | C | FEAT-22, ESP |
| `CRM-FEAT-22` | Consent Ledger & Communication Preferences (mục đích × kênh × brand; rút đồng ý; người giám hộ) | 21 | MUST | A | Party 360, Audit |
| `CRM-FEAT-23` | Household & Quan hệ Học sinh – Phụ huynh – Người chi trả ở cấp Lead/Opportunity | 02 | MUST | A | Party 360 relationships |
| `CRM-FEAT-24` | Quản lý Đối tác/CTV/Đại lý: đăng ký lead, xung đột sở hữu, attribution, dữ liệu hoa hồng | 17 | MUST | D | Party role `Agent`, Finance handoff |
| `CRM-FEAT-25` | Partner/Agent Portal (người dùng ngoài) | 17 | SHOULD | D | IAM external users |
| `CRM-FEAT-26` | Views cấu hình: Saved/Shared Filters, List/Kanban/Calendar, Card Fields, Layout theo Pipeline | 19 | MUST | A | SYS-FORM |
| `CRM-FEAT-27` | Activity Timeline Hợp nhất & Quick Actions | 07/08 | MUST | B | Comm Hub, TASK |
| `CRM-FEAT-28` | Danh mục Chương trình & Kỳ nhập học (Intake) gắn Opportunity, automation theo mốc hạn | — | MUST | A | Master Data / Product Catalog |
| `CRM-FEAT-29` | Tích hợp Tổng đài: Click-to-call, Ghi âm, Auto Call Log | 08 | SHOULD | D | Nhà cung cấp tổng đài |
| `CRM-FEAT-30` | Scoring Model theo Chương trình (Fit + Engagement + Decay), chuẩn bị cho Predictive | 13 | SHOULD | C | FEAT-31 (dữ liệu) |
| `CRM-FEAT-31` | Vòng Phản hồi Kết quả CoA/Visa → CRM (timeline, lost reason, recycle, partner quality) | — | MUST | D | Domain Admission & Visa events |
| `CRM-FEAT-32` | Forecast theo Intake, Quota/KPI Tư vấn viên, Dashboard đa pipeline | 18 | SHOULD | D | FEAT-12, 28 |
| `CRM-FEAT-33` | Form Builder Công khai & Đăng ký/Check-in Hội thảo | 15 | SHOULD | C | SYS-FORM, FEAT-22 |
| `CRM-FEAT-34` | Quản trị Trùng lặp & Hợp nhất (duplicate rules cấu hình, merge UI, cross-BU) | 01 | MUST | A | Party 360 |
| *(COULD, chưa cấp mã)* | Mobile PWA tư vấn viên; AI tóm tắt/next-best-action; Pre-application checklist (CAP-23); Webhook outbound | 20/22/23 | COULD | E | — |

> Ghi chú: 23 tính năng có mã (`CRM-FEAT-12..34`) thuộc phase A–D; nhóm COULD (phase E) chưa cấp mã. Mọi feature mới phải đăng ký vào **Module & Feature Registry (FND-04)** với `PermissionCode` theo Rule 40.

---

## 7. ĐỀ XUẤT LỘ TRÌNH & CÂU HỎI CHO PO

### 7.1. Lộ trình theo phase

```mermaid
graph LR
    A["Phase A — Nền cấu hình<br/>FEAT-12, 13, 22, 23, 26, 28, 34"] --> B["Phase B — Liên lạc & Kỷ luật<br/>FND-NTF, Timer/SLA svc<br/>FEAT-15, 16, 17, 18, 27"]
    B --> C["Phase C — Tự động hóa & Nurture<br/>FEAT-14, 19, 20, 21, 30, 33"]
    C --> D["Phase D — Hệ sinh thái<br/>FEAT-24, 25, 29, 31, 32"]
    D --> E["Phase E — Mở rộng<br/>Mobile PWA, AI, Predictive"]
```

| Phase | Mục tiêu nghiệp vụ | Hạng mục | Tiêu chí hoàn thành (business) | Ghi chú phụ thuộc |
|---|---|---|---|---|
| **A** | Mỗi BU tự cấu hình pipeline và stage, không cần dev | FEAT-12, 13, 26, 28, 23, 22, 34 | ≥ 3 pipeline thật (KR_D41, DE_AUSB, PARTNER) chạy song song; migrate dữ liệu v1 sang pipeline mặc định; consent được ghi tại mọi điểm thu | Mở rộng FND-03 (During, auto-transition); SYS-FORM targetType mới |
| **B** | Không bỏ sót lead, liên lạc qua Zalo có ghi vết | FND-NTF, Timer/SLA svc, FEAT-15, 16, 17, 18, 27 | SLA đo được theo lịch làm việc; 100% tin ZNS có delivery log và kiểm tra consent; timeline hợp nhất | Hợp đồng Zalo OA/ZNS, nhà cung cấp SMS (ASN-14) |
| **C** | Nurture tự động cho các intake sau | FEAT-14, 19, 20, 21, 30, 33 | Admin BU tự tạo rule; sequence dừng khi có reply; mass send có unsubscribe theo brand | ESP; OAuth Google/Microsoft |
| **D** | Kết nối đối tác và vòng phản hồi visa | FEAT-24, 25, 29, 31, 32 | Báo cáo tỷ lệ đậu visa theo nguồn/CTV; forecast theo intake | Domain Admission & Visa phát event; Finance (hoa hồng); tổng đài |
| **E** | Hiệu suất tư vấn viên | PWA, AI, predictive scoring | Theo KPI PO đặt | Chính sách dữ liệu AI |

### 7.2. Danh sách câu hỏi cần PO quyết định

| Mã | Câu hỏi | Phương án / khuyến nghị kỹ thuật |
|---|---|---|
| `Q-01` | Pipeline phân theo trục nào: **BU × Chương trình** hay **Brand × Chương trình**? Có pipeline riêng theo chi nhánh không? | Khuyến nghị BU × Chương trình; brand/chi nhánh là thuộc tính và filter. |
| `Q-02` | Lead có pipeline riêng (lead qualification process khác nhau theo BU) hay giữ máy trạng thái Lead chung như v1? | Khuyến nghị giữ Lead lifecycle chung (đã ổn định), chỉ đa pipeline cho Opportunity ở Phase A. |
| `Q-03` | Guardrail: số pipeline active / BU, số stage / pipeline, số rule active? | Đề xuất 10 / 20 / 25 (tham chiếu D365 [S07], Agentcis [S24]). |
| `Q-04` | Ai được cấu hình pipeline/automation: chỉ Admin trung tâm, hay Admin BU có quyền Publish? | Admin BU soạn Draft; Admin trung tâm duyệt Publish (2 bước). |
| `Q-05` | Danh mục Chương trình / Intake quản lý ở CRM hay dùng Product Catalog của BUS-02? | Khuyến nghị dùng chung Product Catalog, CRM tham chiếu. |
| `Q-06` | Khi một học sinh đổi nước (trượt visa Hàn → sang Nhật): chuyển pipeline của opportunity cũ hay đóng Lost và tạo opportunity mới? | Khuyến nghị đóng Lost (lý do `VisaRefused-Rerouted`) + tạo opportunity mới có liên kết, để báo cáo không sai lệch [S18]. |
| `Q-07` | Thông báo nội bộ có dùng Zalo không (Zalo OA gửi cho nhân viên), hay chỉ in-app/push/email? | Cần xác nhận chính sách Zalo cho tin gửi nhân viên; mặc định in-app + push. |
| `Q-08` | Thứ tự ưu tiên kênh gửi khách: ZNS → SMS → Email? Ngân sách quota ZNS/SMS theo BU? | Cấu hình theo loại tin; cần ngân sách. |
| `Q-09` | Ngưỡng tuổi cần **đồng ý của người giám hộ** khi thu dữ liệu học sinh (16 hay 18)? | Cần pháp chế; liên quan DEC-11. |
| `Q-10` | Có tách **subscription/opt-out theo brand** (SHD Korea vs SHD Academy) không? | Khuyến nghị có (mẫu HubSpot Brands [S06]). |
| `Q-11` | Email cá nhân của tư vấn viên có được đồng bộ vào CRM không, hay chỉ mailbox chung của chi nhánh? | Khuyến nghị: B2C dùng mailbox chung; B2B (trường đối tác) cho phép mailbox cá nhân, chỉ log email khớp contact. |
| `Q-12` | Đại lý/CTV có được truy cập portal (người dùng ngoài) trong 12 tháng tới không? Hoa hồng tính ở CRM hay Finance? | Khuyến nghị CRM giữ attribution, Finance tính và chi. |
| `Q-13` | Domain Admission & Visa sẽ phát những event nào (CoA issued, visa approved/refused, departed)? Thời điểm? | Cần cho FEAT-31; đăng ký vào [WORKFLOW_EVENT_MAPPING.md](../04_CROSS_DOMAIN/WORKFLOW_EVENT_MAPPING.md). |
| `Q-14` | Chọn nhà cung cấp tổng đài (click-to-call, ghi âm) và lưu ghi âm ở đâu (thời hạn lưu)? | Ghi âm là dữ liệu cá nhân, cần consent và retention. |
| `Q-15` | Pháp chế xác nhận khung pháp lý dữ liệu cá nhân hiện hành (NĐ 13/2023 và các văn bản mới hơn nếu có) để chốt mô hình consent? | Bắt buộc trước Phase A (FEAT-22). |
| `Q-16` | Có cho phép AI (LLM bên ngoài) xử lý nội dung chat/cuộc gọi của khách không? | Mặc định WON'T cho tới khi có chính sách. |
| `Q-17` | Thứ tự triển khai FND-NTF và Timer/SLA service: làm ở platform trước (dùng chung) hay làm tạm trong CRM? | Khuyến nghị platform, vì TASK/Contract/Visa cùng cần. |

---

## PHỤ LỤC A — DANH MỤC NGUỒN

| Mã | Nguồn | Trạng thái |
|---|---|---|
| S01 | HubSpot — Set up and customize pipelines: https://knowledge.hubspot.com/object-settings/set-up-and-customize-pipelines | F |
| S02 | HubSpot — Create workflows: https://knowledge.hubspot.com/workflows/create-workflows | F |
| S03 | HubSpot — Create and edit sequences: https://knowledge.hubspot.com/sequences/create-and-edit-sequences | F |
| S04 | HubSpot — Understand the lead scoring tool: https://knowledge.hubspot.com/scoring/understand-the-lead-scoring-tool | F |
| S05 | HubSpot — Connect your inbox to HubSpot: https://knowledge.hubspot.com/connected-email/connect-your-inbox-to-hubspot | F |
| S06 | HubSpot — Brands / subscription types theo brand: https://knowledge.hubspot.com/branding/manage-your-brands-with-hubspot-brands ; https://knowledge.hubspot.com/records/manage-your-subscription-preferences-and-types ; https://knowledge.hubspot.com/marketing-email/set-up-an-email-frequency-safeguard | SR |
| S07 | Microsoft — Business process flows overview: https://learn.microsoft.com/en-us/power-automate/business-process-flows-overview | F |
| S08 | Microsoft — Create and activate assignment rules (D365 Sales): https://learn.microsoft.com/en-us/dynamics365/sales/create-and-activate-assignment-rule | F |
| S09 | Microsoft — Sequence creation and activation: https://learn.microsoft.com/en-us/dynamics365/sales/create-and-activate-a-sequence | F |
| S10 | Microsoft — Server-side synchronization: https://learn.microsoft.com/en-us/power-platform/admin/server-side-synchronization | F |
| S11 | Salesforce Trailhead — Visualize Success with Path and Kanban: https://trailhead.salesforce.com/content/learn/modules/leads_opportunities_lightning_experience/visualize-success-with-path-and-kanban | F |
| S12 | Salesforce — Flow Types: https://help.salesforce.com/s/articleView?id=flow_concepts_type.htm ; Orchestrator: https://trailhead.salesforce.com/content/learn/modules/orchestrator-basics/get-to-know-orchestrator | SR |
| S13 | Salesforce Lead Assignment Rules (thông tin qua kết quả tìm kiếm, gồm bài hướng dẫn bên thứ ba: https://calendly.com/blog/salesforce-lead-assignment-rules ; API doc https://developer.salesforce.com/docs/atlas.en-us.264.0.api.meta/api/sforce_api_objects_assignmentrule.htm trả về 403) | SR/3P |
| S14 | Salesforce Trailhead — Manage Application Reviews (Education Cloud): https://trailhead.salesforce.com/content/learn/modules/recruitment-and-admissions-with-education-cloud/manage-application-reviews | F |
| S15 | Salesforce — Recruitment & Admissions software / datasheet: https://www.salesforce.com/education/recruitment-admissions-software/ | SR |
| S16 | Zoho CRM — Design Blueprint: https://help.zoho.com/portal/en/kb/crm/automate-business-processes/blueprint/articles/design-a-blueprint | F |
| S17 | Zoho CRM — Cadences: https://help.zoho.com/portal/en/kb/crm/automate-business-processes/cadences-studio/articles/cadences | F |
| S18 | Pipedrive — The Rotting feature: https://support.pipedrive.com/en/article/the-rotting-feature ; Multiple pipelines: https://support.pipedrive.com/en/article/how-can-i-have-multiple-pipelines | SR |
| S19 | Pipedrive — Workflow automation: https://support.pipedrive.com/en/article/workflow-automation | F |
| S20 | Odoo 18 — Lead scoring & assignment: https://www.odoo.com/documentation/18.0/applications/sales/crm/track_leads/lead_scoring.html | F |
| S21 | Odoo 18 — Convert leads into opportunities: https://www.odoo.com/documentation/18.0/applications/sales/crm/acquire_leads/convert.html | F |
| S22 | Odoo 18 — Manage sales teams: https://www.odoo.com/documentation/18.0/applications/sales/crm/pipeline/manage_sales_teams.html | F |
| S23 | Agentcis — Trang chủ / danh mục tính năng: https://agentcis.com/ | F |
| S24 | Agentcis — Workflows: https://agentcis.com/features/workflows/ | F |
| S25 | Agentcis — Agent Management: https://agentcis.com/features/agent-management/ | F |
| S26 | Meritto — Trang chủ / danh mục tính năng: https://www.meritto.com/ (đọc ~100k/378k ký tự đầu) | F |
| S27 | Getfly CRM — https://getfly.vn/ ; https://getfly.vn/tinh-nang-crm.html | F |
| S28 | Base CRM — https://base.vn/crm | F |
| S29a | RedAI Zalo SDK — ZNS Service Guide (3P): https://unpkg.com/@warriorteam/redai-zalo-sdk@1.11.1/docs/ZNS_SERVICE.md | SR/3P |
| S29b | eSMS — Tin đa kênh Zalo → SMS (3P): https://developers.esms.vn/esms-api/ham-gui-tin/tin-mutichanel-zalo-greater-than-sms-otp-cskh | SR/3P |
| S29c | Infobip — Zalo message templates (3P): https://www.infobip.com/docs/zalo/message-templates | SR/3P |
| S29d | Nhanh.vn — Các loại tin của OA (3P): https://pos.manual.nhanh.vn/pos/cai-dat/gui-zalo-zns/cac-loai-tin-cua-oa ; eSMS Zalo OA FAQ: https://helpcenter.esms.vn/cau-hoi-thuong-gap/zalo-oa | SR/3P |
| S30a | NĐ 13/2023/NĐ-CP — Điều 11: https://hethongphapluat.com/nghi-dinh-13-2023-nd-cp-ve-bao-ve-du-lieu-ca-nhan/dieu-11 | F (trang tổng hợp, cần đối chiếu bản chính thức) |
| S30b | NĐ 13/2023/NĐ-CP — Điều 21: https://hethongphapluat.com/nghi-dinh-13-2023-nd-cp-ve-bao-ve-du-lieu-ca-nhan/dieu-21 | SR |

**Tài liệu nội bộ tham chiếu:** [SHD_BUSINESS_CONTEXT.md](../01_DISCOVERY/SHD_BUSINESS_CONTEXT.md), [END_TO_END_CUSTOMER_JOURNEY.md](../01_DISCOVERY/END_TO_END_CUSTOMER_JOURNEY.md), [CRM_FEATURE_CATALOG.md](CRM_FEATURE_CATALOG.md), [CRM_STATE_MACHINES.md](CRM_STATE_MACHINES.md), [CRM_DATA_MODEL.md](CRM_DATA_MODEL.md), [CRM_UI_UX_SPEC.md](CRM_UI_UX_SPEC.md), [CRM_BUSINESS_RULES.md](CRM_BUSINESS_RULES.md), [PO_DECISION_REGISTER.md](../PO_DECISION_REGISTER.md), [20_WORKFLOW_AND_EVENT_FOUNDATION.md](../../20_WORKFLOW_AND_EVENT_FOUNDATION.md), [21_MODULE_AND_FEATURE_REGISTRY_FOUNDATION.md](../../21_MODULE_AND_FEATURE_REGISTRY_FOUNDATION.md), [16_PLATFORM_SERVICES_CONTRACTS.md](../../16_PLATFORM_SERVICES_CONTRACTS.md), [13_ORGANIZATION_AND_GBAC_ARCHITECTURE.md](../../13_ORGANIZATION_AND_GBAC_ARCHITECTURE.md), [CRM_TO_CONTRACT_HANDOFF.md](../04_CROSS_DOMAIN/CRM_TO_CONTRACT_HANDOFF.md), [PARTY360_INTEGRATION.md](../04_CROSS_DOMAIN/PARTY360_INTEGRATION.md), [IMPLEMENTATION_STATUS.md (SYS-FORM)](../../implementation/dynamic-forms/IMPLEMENTATION_STATUS.md), [TASK_MODULE_BUSINESS_ANALYSIS_V1.md](../../task/TASK_MODULE_BUSINESS_ANALYSIS_V1.md).

## PHỤ LỤC B — NGUỒN KHÔNG TRUY CẬP ĐƯỢC / CHƯA XÁC MINH

| Nguồn dự kiến | Vấn đề | Ảnh hưởng & cách xử lý |
|---|---|---|
| help.salesforce.com (Path, Lead Assignment Rules, Flow) | Trang render bằng JS; WebFetch không lấy được nội dung | Dùng Trailhead [S11] và đoạn trích tìm kiếm [S12][S13]; các ô `✔ᵏ` của SF cần kiểm chứng lại |
| developer.salesforce.com AssignmentRule API | HTTP 403 | Thông tin "3.000 rule entries, một rule active" chỉ có từ nguồn bên thứ ba; **chưa xác minh** |
| developers.zalo.me (ZNS, OA API) | Trang SPA chỉ trả về tiêu đề | **Toàn bộ quy định Zalo trong tài liệu này là 3P, phải đối chiếu tài liệu chính thức / hợp đồng với Zalo** trước khi viết spec FEAT-17 |
| Zoho "Blueprint – An Introduction" | HTTP 404 | Thay bằng trang "Design Blueprint" [S16] |
| Pipedrive "pipelines" (URL dự kiến) | HTTP 404 | Dùng đoạn trích tìm kiếm của support.pipedrive.com [S18] |
| HubSpot "subscription types", "notification preferences" | HTTP 404 | Dùng đoạn trích tìm kiếm [S06]; notification preferences HubSpot ghi `✔ᵏ` |
| Infobip Zalo message types | HTTP 404 | Dùng đoạn trích trang message-templates [S29c] |
| Trailhead "record-triggered flows", "business process automation" | Trang badge/404, không có nội dung khái niệm | Dùng đoạn trích Flow Types [S12] |
| StudyFirst | Không tìm thấy tài liệu công khai đủ chi tiết | Thay bằng Meritto |
| Meritto | Chỉ đọc ~26% trang | Chưa có chi tiết về consent/notification của Meritto (ô `?`) |
| NĐ 13/2023 bản chính thức | thuvienphapluat / caselaw yêu cầu đăng nhập | Dùng trang tổng hợp [S30]; **pháp chế cần đối chiếu** (Q-15) |
