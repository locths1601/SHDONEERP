# ĐẶC TẢ TRIỂN KHAI CRM PHASE A — NỀN CẤU HÌNH ĐA PIPELINE (CRM PHASE A SPECIFICATION)
Mã tài liệu: `BUS-DOC-02-10` | Phiên bản: `1.0.0` | Ngày: `2026-11-27`
Phụ trách: **Product Owner / Business Analyst / Solution Architect**
Trạng thái: `APPROVED_ASSUMPTIONS` — PO đã duyệt 11 giả định ở §2 ngày 2026-11-27; còn chờ pháp chế xác nhận phần consent (AS-A-07, AS-A-09) trước go-live

> **Cập nhật 2026-12-02:** A0–A5 đã triển khai và kiểm thử trên dev (§13.1–13.6). Bàn giao tổng: [CRM_SYSTEM_HANDOVER.md](CRM_SYSTEM_HANDOVER.md) · luồng màn hình / dữ liệu: [CRM_UIUX_WORKFLOW_AND_DATAFLOW.md](CRM_UIUX_WORKFLOW_AND_DATAFLOW.md) · việc để sau: [CRM_INTEGRATIONS_BACKLOG_SPECIFICATION.md](CRM_INTEGRATIONS_BACKLOG_SPECIFICATION.md).

Tài liệu nguồn:
- [CRM_MARKET_BENCHMARK_AND_SHD_FIT_ANALYSIS.md](CRM_MARKET_BENCHMARK_AND_SHD_FIT_ANALYSIS.md) (`BUS-DOC-02-09`): §5.A meta-model, §6.2 danh sách tính năng, §7 lộ trình và câu hỏi Q-01..Q-17.
- Bộ đặc tả CRM v1: [CRM_BRD.md](CRM_BRD.md), [CRM_FEATURE_CATALOG.md](CRM_FEATURE_CATALOG.md), [CRM_DATA_MODEL.md](CRM_DATA_MODEL.md), [CRM_STATE_MACHINES.md](CRM_STATE_MACHINES.md), [CRM_PERMISSION_MATRIX.md](CRM_PERMISSION_MATRIX.md), [CRM_BUSINESS_RULES.md](CRM_BUSINESS_RULES.md).
- Nền tảng: [20_WORKFLOW_AND_EVENT_FOUNDATION.md](../../20_WORKFLOW_AND_EVENT_FOUNDATION.md) (FND-03), [21_MODULE_AND_FEATURE_REGISTRY_FOUNDATION.md](../../21_MODULE_AND_FEATURE_REGISTRY_FOUNDATION.md) (FND-04), [13_ORGANIZATION_AND_GBAC_ARCHITECTURE.md](../../13_ORGANIZATION_AND_GBAC_ARCHITECTURE.md), [dynamic-forms/IMPLEMENTATION_STATUS.md](../../implementation/dynamic-forms/IMPLEMENTATION_STATUS.md) (SYS-FORM-01..03).

---

## 0. TÓM TẮT

Phase A xây **lớp cấu hình** để mỗi Khối kinh doanh (BU) tự định nghĩa phễu bán hàng của mình mà không cần dev, và đặt ba nền dữ liệu bắt buộc mà các phase sau dựa vào: chương trình/kỳ nhập học, hộ gia đình (học sinh, phụ huynh, người chi trả), và sổ đồng ý xử lý dữ liệu.

| Mã | Tính năng | Vai trò trong Phase A |
|---|---|---|
| `CRM-FEAT-28` | Danh mục Chương trình & Kỳ nhập học | Khóa phân loại cho pipeline, opportunity, báo cáo |
| `CRM-FEAT-12` | Cấu hình Đa Pipeline (Pipeline Designer, Draft → Publish) | Lõi của Phase A |
| `CRM-FEAT-13` | Stage Gating (điều kiện vào/ra stage, trường bắt buộc, checklist, guidance) | Kỷ luật dữ liệu theo từng bước |
| `CRM-FEAT-26` | Views cấu hình (Kanban theo pipeline, List, saved/shared filters, card fields) | Trải nghiệm người dùng hằng ngày |
| `CRM-FEAT-23` | Household: Học sinh – Phụ huynh – Người chi trả ở cấp Lead/Opportunity | Phản ánh đúng khách hàng B2C của SHD |
| `CRM-FEAT-34` | Quản trị Trùng lặp & Hợp nhất Lead | Thay cửa sổ 60 ngày cố định bằng rule cấu hình |
| `CRM-FEAT-22` | Consent Ledger & Tùy chọn Liên lạc | Điều kiện pháp lý trước khi mở kênh gửi tin ở Phase B |

**Phát hiện quan trọng khi rà soát repo (2026-11-27):** các bảng `Crm_*` đã có trong migration [20261028_0014](../../../database/migrations/20261028_0014_CrmAndCommercialFoundationRegistryAndSchema.sql) nhưng **chưa có dòng code backend/frontend CRM nào**. Vì vậy Phase A không "nâng cấp" một CRM đang chạy, mà là **lần triển khai đầu tiên**. Khuyến nghị: **không xây kanban 6 stage cố định của v1 (`CRM-FEAT-08`) rồi mới thay**, mà xây thẳng trên pipeline cấu hình. Phase A vì thế phải kèm một **lõi tối thiểu của v1** (§1.3).

---

## 1. PHẠM VI

### 1.1. Mục tiêu nghiệp vụ
1. Admin BU tạo, sửa và xuất bản pipeline cho từng chương trình (ví dụ Du học Hàn D4-1, Ausbildung Đức, Đối tác/đại lý) mà không cần deploy.
2. Tư vấn viên chỉ thấy pipeline thuộc phạm vi của mình, kéo thả cơ hội giữa các stage, và hệ thống chặn hoặc cảnh báo khi thiếu dữ liệu bắt buộc của stage.
3. Mỗi cơ hội gắn với một chương trình và một kỳ nhập học có thật, không còn là chuỗi tự do.
4. Mỗi lead/cơ hội lưu đủ người liên quan (học sinh, bố/mẹ, người giám hộ, người chi trả), và chuyển sang Party 360 khi chuyển đổi.
5. Mọi điểm thu thập liên hệ đều ghi nhận đồng ý xử lý dữ liệu theo mục đích, có bằng chứng, rút lại được.

### 1.2. Tiêu chí hoàn thành Phase A (business)
| # | Tiêu chí | Cách đo |
|---|---|---|
| A-1 | Ít nhất 3 pipeline thật chạy song song: `KR_D41_B2C`, `DE_AUSB_B2C`, `PARTNER_AGENT_B2B` | Kiểm tra trên môi trường UAT với dữ liệu mẫu |
| A-2 | Admin BU tạo pipeline mới đến Publish trong ≤ 30 phút, không cần dev | UAT có người dùng nghiệp vụ |
| A-3 | 100% lần chuyển stage bị chặn do thiếu điều kiện có thông báo rõ từng điều kiện thiếu và cho điền ngay trong popup | Kịch bản AC của FEAT-13 |
| A-4 | 100% lead tạo mới qua mọi kênh có bản ghi consent hoặc trạng thái `Unknown` tường minh | Truy vấn đối soát |
| A-5 | Chuyển đổi cơ hội tạo Party cho học sinh và phụ huynh kèm `Party_PartyRelationships`, không tạo trùng Party | Kịch bản AC của FEAT-23, FEAT-34 |
| A-6 | Lịch sử chuyển stage bất biến, xem được trên timeline cơ hội | `Wf_History` |

### 1.3. Lõi tối thiểu của v1 phải làm cùng Phase A (điều kiện tiên quyết)
| Hạng mục v1 | Phạm vi làm trong Phase A | Phần để lại phase sau |
|---|---|---|
| `CRM-FEAT-02` Tiếp nhận lead | Tạo lead thủ công + API ingest chung (`POST /crm/leads/ingest`), chuẩn hóa E.164, gọi dedup (FEAT-34) và ghi consent (FEAT-22) | Webhook Facebook/Zalo riêng |
| `CRM-FEAT-06` Nhật ký tư vấn | Ghi log cuộc gọi/gặp mặt cơ bản (để gate `RequiredActivity` có dữ liệu) | Khảo sát nhu cầu cấu hình, click-to-call |
| `CRM-FEAT-08` Kanban | **Thay thế hoàn toàn** bằng FEAT-12 + FEAT-26 | — |
| `CRM-FEAT-10` Chuyển đổi | Lead `Qualified` → Opportunity (chọn pipeline, chương trình, kỳ) + tạo Party khi Won | Handoff hợp đồng BUS-02 (chờ DEC-13) |
| `CRM-FEAT-05` Phân bổ | Gán tay + gán lại (`crm.lead.assign`) | Phân bổ tự động và SLA → Phase B (FEAT-15) |
| `CRM-FEAT-03` Import Excel | Không làm | Phase B, kèm rule consent cho dữ liệu import |

### 1.4. Ngoài phạm vi Phase A
Automation rule builder (FEAT-14), SLA/escalation (FEAT-15), notification center (FEAT-16), Zalo/Email/SMS (FEAT-17..21), approval khi chuyển stage, scoring theo chương trình (FEAT-30), partner portal (FEAT-25), forecast (FEAT-32). Thiết kế Phase A **chừa sẵn điểm mở rộng** cho các phần này (§5.3, §9) nhưng không triển khai.

---

## 2. GIẢ ĐỊNH THIẾT KẾ (PO ĐÃ DUYỆT 2026-11-27)

Đặc tả này đi theo khuyến nghị trong `BUS-DOC-02-09` §7.2. **PO đã duyệt toàn bộ 11 giả định dưới đây ngày 2026-11-27**; chúng là quyết định thiết kế của Phase A. Riêng AS-A-07 (ngưỡng tuổi 16) và AS-A-09 (khung pháp lý consent) được duyệt về mặt thiết kế, **giá trị pháp lý vẫn phải được pháp chế xác nhận trước go-live** (đều là dữ liệu cấu hình, không cần đổi code). Nếu sau này đổi quyết định, các mục bị ảnh hưởng ghi ở cột cuối.

| Mã | Câu hỏi gốc | Giả định áp dụng trong đặc tả này | Ảnh hưởng nếu PO chọn khác |
|---|---|---|---|
| `AS-A-01` | Q-01 Trục phân pipeline | Pipeline thuộc **BU × Chương trình**. Brand và chi nhánh là thuộc tính lọc, không tạo pipeline riêng. Một pipeline có thể phục vụ nhiều chương trình cùng BU. | §5.1 `Crm_Pipelines.Scope*`, FEAT-12 |
| `AS-A-02` | Q-02 Lead có đa pipeline? | **Không.** Lead giữ vòng đời chung của v1 (New → Assigned → Contacted → Qualified → Converted / Disqualified / Lost / Recycled), chạy bằng một workflow hệ thống cố định `CRM_LEAD_LIFECYCLE`. Chỉ **Opportunity** có đa pipeline. | FEAT-12 (ObjectType), FEAT-13 |
| `AS-A-03` | Q-03 Guardrail | ≤ **10** pipeline `Active` / BU; ≤ **20** stage / pipeline; ≤ **15** requirement / stage; ≤ **5** key field / stage. | BR-CRM-020 |
| `AS-A-04` | Q-04 Ai được Publish | Admin BU soạn Draft (`crm.pipeline.configure`); Admin CRM trung tâm Publish (`crm.pipeline.publish`). Hai quyền tách để có thể gán cả hai cho một người nếu PO muốn một bước. | Ma trận quyền §8 |
| `AS-A-05` | Q-05 Chương trình/Kỳ ở đâu | CRM có bảng `Crm_Programs` mỏng, **ánh xạ nhiều-nhiều tới `Com_Products`** (sản phẩm có giá của BUS-02). Kỳ nhập học `Crm_Intakes` tham chiếu danh mục dùng chung **`STUDENT_INTAKE_TERM`** đã có (dùng bởi hồ sơ du học) để kỳ của CRM và kỳ của hồ sơ là một. | FEAT-28 |
| `AS-A-06` | Q-06 Đổi nước/chương trình | Cơ hội **không đổi pipeline**. Đóng Lost với lý do `REROUTED` và tạo cơ hội mới có `OriginOpportunityId`. | BR-CRM-024 |
| `AS-A-07` | Q-09 Tuổi cần người giám hộ đồng ý | Ngưỡng cấu hình theo pháp nhân, mặc định **16** (theo cách hiểu NĐ 13/2023 Điều 20 về dữ liệu trẻ em). Pháp chế xác nhận. | FEAT-22, BR-CRM-033 |
| `AS-A-08` | Q-10 Opt-out theo brand | **Có.** Đồng ý và từ chối tính theo (liên hệ × mục đích × kênh × brand). | FEAT-22 |
| `AS-A-09` | Q-15 Khung pháp lý | Đặc tả mô hình consent ở dạng tổng quát (mục đích, bằng chứng, rút lại). Danh mục mục đích và nội dung thông báo là **dữ liệu cấu hình**, pháp chế điền sau mà không đổi code. | FEAT-22 |
| `AS-A-10` | DEC-13 Thời điểm Won | Phase A không phụ thuộc: stage có `Category = Won` do admin chọn. Pipeline mặc định đặt Won = "Đã ký hợp đồng" (phương án 2). | FEAT-12 seed |
| `AS-A-11` | Trùng lead khác BU | Cùng số điện thoại ở **BU khác** không chặn: tạo lead riêng của BU mới, liên kết "cùng người" và chỉ hiện tên BU kia + người phụ trách (không lộ chi tiết). | FEAT-34, BR-CRM-030 |

---

## 3. HIỆN TRẠNG NỀN TẢNG & CHIẾN LƯỢC TÁI SỬ DỤNG

Đã đối chiếu trực tiếp với migrations và code ngày 2026-11-27.

| Nền tảng có sẵn | Bằng chứng | Phase A dùng thế nào | Khoảng trống phải bổ sung |
|---|---|---|---|
| **Workflow engine FND-03** (`Wf_Definitions`, `Wf_DefinitionVersions`, `Wf_Instances`, `Wf_History`) | Migration `0010`, `0013`; `WorkflowExecutionService` có `StartAsync`, `ExecuteActionAsync`, `GetAvailableTransitionsAsync` | Mỗi phiên bản pipeline **biên dịch** thành một `Wf_DefinitionVersion`; mỗi opportunity có một `Wf_Instance`; lịch sử stage = `Wf_History` (có `PayloadJson`) | `ExecuteActionAsync` tự gọi `SaveChangesAsync` → cần biến thể unit-of-work (CR-FND03-01, §10). `Wf_Instances.LegalEntityId` NOT NULL → opportunity bắt buộc có pháp nhân. |
| **Transactional Outbox** | `System_OutboxMessages`, `AuditSaveChangesInterceptor` | Phát `CrmOpportunityStageChanged`, `CrmPipelinePublished`, `ConsentChanged`… | Không |
| **SYS-FORM-01..03** (form động, custom field, giá trị typed, version Draft → Publish) | Migration `0026`; đã verified production | Custom field và layout theo pipeline; field bắt buộc của stage tham chiếu `fieldCode` | `TargetType` mới `CrmLead`, `CrmOpportunity`; `Surface` mới `RECORD_PAGE`, `KANBAN_CARD`, `STAGE_POPUP` (CR-FORM-01) |
| **Party 360** (`Party_Parties`, `Party_Persons`, `Party_PartyRelationships`, `Party_PartyContactMethods`) | Migration `0015` | Đích của chuyển đổi; quan hệ học sinh–phụ huynh dùng `RelationshipType` + cờ `IsLegalGuardian`, `IsFinancialSponsor` | Không |
| **Duplicate rules** (`Party_DuplicateRules`, `…Overrides`, `…Decisions`) | Migration `0046` (đang dùng cho HRM) | FEAT-34 dùng lại engine rule cho ngữ cảnh CRM | Ngữ cảnh `AppliesTo` mới; `SearchIn` mới `CrmLead`; quyết định mới `MergeInto`, `LinkTouchpoint` (CR-PARTY-01) |
| **Checklist template** (`Std_ChecklistTemplates/Stages/Items`, `DocumentCode`) | Migration `0038` (hồ sơ du học) | Checklist của stage dùng **cùng bộ `DocumentCode`** để tài liệu thu ở CRM chuyển thẳng sang hồ sơ khi Won | CRM có template riêng (`Crm_ChecklistTemplates`) vì vòng đời khác hồ sơ (§5.1) |
| **Saved views** (`Std_UserWorkspaceViews`, `ConfigJson`) | Migration `0037`; chỉ cá nhân, `WorkspaceKey` mặc định `STUDENT_DIRECTORY` | Dùng cùng schema `ConfigJson` | Thiếu chia sẻ team/BU → tạo bảng chung `System_SavedViews` (§5.1, CR-SYS-01) |
| **Danh mục dùng chung** (`System_MasterDataCatalogs/Items`) | Có `STUDENT_INTAKE_TERM`, `STUDENT_LEAD_SOURCE` | Kỳ nhập học, nguồn, lý do Lost, mục đích consent | Catalog mới §11.2 |
| **Org + GBAC** | `Org_LegalEntities/BusinessUnits/Branches`, `IScopeResolver` | Phạm vi của pipeline và dữ liệu | Không |
| **Feature Registry FND-04** | `System_Modules`, `System_Features`, `System_FeatureActionPermissions` | Đăng ký feature và quyền mới (§8) | Không |
| **Email queue** (`Sys_EmailMessages`) | Migration `0063`, `0067` | **Không dùng ở Phase A** (gửi tin khách hàng là Phase B) | — |

**Nguyên tắc:** CRM không tự viết state machine, không tự viết custom field, không tự viết engine trùng lặp, không tự viết saved view. Mỗi khoảng trống được giải quyết bằng một change request vào nền tảng (§10) để HRM, Hồ sơ, Hợp đồng dùng lại.

---

## 4. KIẾN TRÚC TỔNG THỂ PHASE A

```mermaid
graph TD
    subgraph Config["Lớp cấu hình (Admin)"]
        PRG["Crm_Programs / Crm_Intakes<br/>(FEAT-28)"]
        PL["Crm_Pipelines → Crm_PipelineVersions<br/>Stages · Requirements · Transitions<br/>(FEAT-12, 13)"]
        CHK["Crm_ChecklistTemplates"]
        FORM["SYS-FORM<br/>CRM_OPP_&lt;PIPELINE&gt; form version"]
        DUP["Party_DuplicateRules<br/>(ngữ cảnh CRM)"]
        PURP["Prv_ConsentPurposes / Prv_PrivacyNotices"]
    end

    subgraph Compile["Publish"]
        COMP["PipelineCompiler<br/>validate → sinh DefinitionJson"]
        WFD["Wf_Definitions / Wf_DefinitionVersions"]
    end

    subgraph Runtime["Vận hành (Tư vấn viên)"]
        LEAD["Crm_Leads + Crm_LeadParticipants<br/>(FEAT-23)"]
        OPP["Crm_Opportunities<br/>(PipelineVersionId, StageCode, ProgramId, IntakeId)"]
        WFI["Wf_Instances / Wf_History"]
        GATE["StageGateEvaluator"]
        CONS["Prv_ConsentEvents → Prv_ConsentStates<br/>(FEAT-22)"]
        VIEW["System_SavedViews<br/>Kanban/List (FEAT-26)"]
        PARTY["Party 360"]
    end

    PL --> COMP --> WFD
    PL -.layout.-> FORM
    PL --> CHK
    PRG --> PL
    LEAD -->|Convert| OPP
    OPP --> WFI
    WFD --> WFI
    OPP -->|chuyển stage| GATE
    GATE --> FORM
    GATE --> CHK
    LEAD --> DUP
    LEAD --> CONS
    PURP --> CONS
    OPP -->|Won| PARTY
    VIEW --> OPP
    WFI -->|outbox| EVT["System_OutboxMessages<br/>(Phase B: SLA, Notification, Automation)"]
```

---

## 5. MÔ HÌNH DỮ LIỆU

Quy ước chung cho mọi bảng mới (giống các bảng hiện có): `Id UNIQUEIDENTIFIER DEFAULT NEWSEQUENTIALID()`, `CreatedAtUtc/ByUserId`, `UpdatedAtUtc/ByUserId`, `RowVersion ROWVERSION`, xóa mềm `IsDeleted` nếu là dữ liệu nghiệp vụ. Bảng cấu hình đã Publish là **bất biến**. Migration viết tay, đặt tên `2026MMDD_00NN_Crm…sql`, không sửa migration cũ.

### 5.1. Bảng mới

#### A. Chương trình & Kỳ nhập học (FEAT-28)

| Bảng | Cột chính | Ràng buộc |
|---|---|---|
| `Crm_Programs` | `Code` (`KR_D41`, `KR_D22`, `KR_E7`, `DE_AUSB`, `JP_LANG`, `JP_TKG`, `LANG_KR_TOPIK`…), `Name`, `CountryCode` (ISO-2), `ProgramType` (cùng giá trị với `Com_Products.ProgramType`), `OwningBusinessUnitId`, `DefaultPipelineId?`, `RequiresIntake BIT`, `DisplayOrder`, `Status` (`Active` / `Inactive`) | `UQ(Code)`; FK BU |
| `Crm_ProgramProducts` | `ProgramId`, `ProductId` (`Com_Products`), `IsDefault` | `UQ(ProgramId, ProductId)` |
| `Crm_Intakes` | `ProgramId`, `IntakeTermItemId` (→ `System_MasterDataItems` của catalog `STUDENT_INTAKE_TERM`), `Code` (`KR_D41_2027_03`), `Name`, `StartDate`, `ApplicationDeadline?`, `DocumentDeadline?`, `VisaDeadline?`, `Capacity?`, `Status` (`Planned` / `Open` / `Closed` / `Archived`) | `UQ(Code)`; `UQ(ProgramId, IntakeTermItemId)`; `CK(ApplicationDeadline <= StartDate)` |

#### B. Pipeline (FEAT-12, FEAT-13)

| Bảng | Cột chính | Ghi chú |
|---|---|---|
| `Crm_Pipelines` | `Code` (`KR_D41_B2C`), `Name`, `ObjectType` (`Opportunity`; giá trị `Lead` để dành), `ScopeLegalEntityId`, `ScopeBusinessUnitId`, `Description`, `IsDefaultForScope BIT`, `DisplayOrder`, `Status` (`Draft` / `Active` / `Retired`), `CurrentPublishedVersionId?`, `WfDefinitionId?` | `UQ(Code)`. Tối đa 1 `IsDefaultForScope` / (BU, ObjectType). |
| `Crm_PipelinePrograms` | `PipelineId`, `ProgramId` | Pipeline phục vụ những chương trình nào (nhiều-nhiều) |
| `Crm_PipelineVersions` | `PipelineId`, `VersionNo`, `Status` (`Draft` / `Published` / `Superseded`), `TransitionMode` (`Free` / `Strict`), `FormVersionId?` (SYS-FORM), `WfDefinitionVersionId?`, `ChangeNote`, `PublishedAtUtc/ByUserId` | `UQ(PipelineId, VersionNo)`; tối đa 1 `Draft` / pipeline |
| `Crm_PipelineStages` | `PipelineVersionId`, `StageCode`, `Name`, `NameEn?`, `DisplayOrder`, `Category` (`Open` / `OnHold` / `Won` / `Lost`), `DefaultProbability` (0–100), `ColorToken`, `GuidanceMarkdown` (≤ 1000), `KeyFieldCodes` (JSON, ≤ 5), `RottingDays?` (lưu cho Phase B), `IsInitial BIT` | `UQ(PipelineVersionId, StageCode)`; `StageCode` regex `^[A-Z][A-Z0-9_]{1,39}$` |
| `Crm_StageRequirements` | `PipelineVersionId`, `StageCode`, `Kind` (`Entry` / `Exit`), `RequirementType` (`RequiredField` / `Checklist` / `RequiredActivity` / `RequiredParticipant` / `IntakeOpen` / `ConsentGranted`), `FieldCode?`, `ChecklistTemplateId?`, `ActivityType?`, `ActivityOutcome?`, `MinCount?`, `ParticipantRole?`, `ConsentPurposeCode?`, `IsBlocking BIT`, `Message` (≤ 300), `DisplayOrder` | Danh sách loại requirement là allowlist; **không có biểu thức tự do ở Phase A** (TBD-CRM-07) |
| `Crm_StageTransitions` | `PipelineVersionId`, `FromStageCode`, `ToStageCode`, `ActionCode`, `RequiresComment BIT`, `RequiresLostReason BIT`, `PopupFieldCodes` (JSON) | Chỉ dùng khi `TransitionMode = Strict`; ở `Free` hệ thống tự sinh (§6.2) |
| `Crm_ChecklistTemplates` | `Code`, `Name`, `ProgramId?`, `VersionNo`, `Status` (`Draft` / `Published` / `Retired`) | Bất biến sau Publish |
| `Crm_ChecklistTemplateItems` | `TemplateId`, `ItemCode`, `Label`, `EvidenceType` (`Manual` / `Document` / `Field`), `DocumentCode?` (cùng bộ mã `Std_ChecklistTemplateItems.DocumentCode`), `FieldCode?`, `IsMandatory BIT`, `AllowWaive BIT`, `DisplayOrder` | |
| `Crm_OpportunityChecklistItems` | `OpportunityId`, `TemplateId`, `ItemCode`, `Status` (`Pending` / `Done` / `Waived`), `DocumentId?` (`Doc_Documents`), `WaiveReason?`, `CompletedByUserId/AtUtc` | Sinh khi opportunity vào stage đầu tiên dùng template |

#### C. Household (FEAT-23)

| Bảng | Cột chính | Ghi chú |
|---|---|---|
| `Crm_LeadParticipants` | `LeadId`, `FullName`, `PhoneE164?`, `Email?`, `ZaloPhoneE164?`, `DateOfBirth?`, `RelationToStudent` (`Self` / `Father` / `Mother` / `Guardian` / `Sibling` / `Relative` / `Other`), `IsStudent BIT`, `IsPrimaryContact BIT`, `IsDecisionMaker BIT`, `IsPayer BIT`, `IsLegalGuardian BIT`, `PartyId?`, `DisplayOrder` | Đúng 1 `IsStudent`; đúng 1 `IsPrimaryContact`; tối đa 1 người cùng `RelationToStudent ∈ {Father, Mother}` mỗi loại |

Opportunity **không có bảng participant riêng**: cơ hội dùng participant của lead gốc (một học sinh có thể có nhiều cơ hội theo thời gian, nhưng gia đình là một). Khi Won, participant được hiện thực hóa vào Party 360 (§6.5).

#### D. Trùng lặp & hợp nhất (FEAT-34)

| Bảng | Cột chính | Ghi chú |
|---|---|---|
| `Crm_LeadMerges` | `SurvivorLeadId`, `MergedLeadId`, `FieldChoicesJson`, `MovedCountsJson` (touchpoint, log, participant, consent, opportunity), `Reason`, `ActorUserId`, `MergedAtUtc` | Append-only |
| `Crm_LeadLinks` | `LeadId`, `LinkedLeadId`, `LinkType` (`SamePersonOtherBU` / `Sibling`), `CreatedBy` (`System` / user) | Liên kết lead cùng người ở BU khác (AS-A-11) |

#### E. Consent (FEAT-22) — đặt ở **tầng platform** (tiền tố `Prv_`), CRM là nơi dùng đầu tiên

| Bảng | Cột chính | Ghi chú |
|---|---|---|
| `Prv_ConsentPurposes` | `Code` (§6.7), `Name`, `Description`, `LegalBasisNote`, `RequiresExplicitConsent BIT`, `IsActive` | Pháp chế quản lý |
| `Prv_PrivacyNotices` | `Code`, `BrandCode?`, `LegalEntityId`, `VersionNo`, `Language`, `ContentMarkdown`, `ContentHash` (SHA-256), `EffectiveFrom`, `Status` (`Draft` / `Published` / `Retired`) | Bất biến sau Publish; mỗi sự kiện consent tham chiếu đúng phiên bản thông báo khách đã thấy |
| `Prv_ContactPoints` | `ChannelType` (`Phone` / `Email` / `Zalo`), `NormalizedValue`, `ValueHash` | `UQ(ChannelType, NormalizedValue)`; khóa nhận diện độc lập với Lead/Party |
| `Prv_ConsentEvents` | `ContactPointId`, `SubjectType` (`CrmLeadParticipant` / `Party`), `SubjectId`, `PurposeCode`, `Channel?` (null = mọi kênh), `BrandCode?` (null = mọi brand), `LegalEntityId`, `Action` (`Grant` / `Withdraw` / `Deny`), `CaptureMethod` (`WebForm` / `PaperForm` / `VerbalCall` / `InPerson` / `Import` / `SelfService` / `Unsubscribe`), `PrivacyNoticeId?`, `EvidenceJson` (URL form, IP, user agent, mã cuộc gọi, ghi chú), `EvidenceDocumentId?`, `GuardianParticipantId?`, `CapturedByUserId?`, `OccurredAtUtc` | **Append-only**, không có API sửa/xóa |
| `Prv_ConsentStates` | `ContactPointId`, `PurposeCode`, `Channel`, `BrandCode`, `Status` (`Granted` / `Withdrawn` / `Denied` / `Unknown`), `LastEventId`, `UpdatedAtUtc` | Bảng chiếu (projection) để tra nhanh khi gửi tin; tái dựng được từ `Prv_ConsentEvents` |

#### F. Saved views (FEAT-26) — tầng platform

| Bảng | Cột chính | Ghi chú |
|---|---|---|
| `System_SavedViews` | `WorkspaceKey` (`CRM_LEADS`, `CRM_OPPORTUNITIES`), `Name`, `ViewType` (`List` / `Kanban`), `OwnerUserId`, `Visibility` (`Private` / `Branch` / `BusinessUnit` / `Global`), `VisibilityLegalEntityId?`, `VisibilityBusinessUnitId?`, `VisibilityBranchId?` (đủ chuỗi LE → BU → Branch để kiểm quyền kế thừa), `ContextId?` (ví dụ PipelineId), `ConfigJson` (cùng schema `Std_UserWorkspaceViews.ConfigJson`: filters, columns, sort, groupBy), `IsDefault`, `IsPinned`, `DisplayOrder`, `IsSystem BIT` | `Std_UserWorkspaceViews` của Hồ sơ học viên giữ nguyên; chuyển sang bảng chung là việc riêng (TBD-CRM-10) |

### 5.2. Thay đổi bảng hiện có

| Bảng | Thay đổi | Lý do |
|---|---|---|
| `Crm_Opportunities` | Thêm `PipelineId`, `PipelineVersionId`, `StageCode NVARCHAR(40)`, `StageCategory`, `StageEnteredAtUtc`, `ProgramId`, `IntakeId?`, `WfInstanceId`, `OriginOpportunityId?`, `IsProbabilityOverridden BIT`, `BrandCode?`. `OwningLegalEntityId`, `OwningBusinessUnitId` thành **NOT NULL** (đã siết ở migration `0071`). Ở A0 các cột pipeline/chương trình mới để NULL; siết NOT NULL ở A2 sau khi seed pipeline `CRM_DEFAULT`. Cột `Stage` cũ giữ lại một sprint rồi bỏ (đổi tên `LegacyStage`). Index `(PipelineId, StageCode) INCLUDE (AssignedToUserId, EstimatedValue, OwningBranchId)`. | `StageCode` là **bản chiếu** của `Wf_Instances.CurrentState`, cập nhật cùng transaction, để kanban/list không phải join workflow. |
| `Crm_Leads` | Thêm `ProgramId?`, `PhoneE164` (chuẩn hóa; `PhoneNumber` giữ bản gốc), `SubmitterRelation` (`Self` / `Parent` / `Other`), `ConsentSummary` (`Granted` / `Partial` / `Unknown` / `Withdrawn`, bản chiếu), `MergedIntoLeadId?`, `BrandCode?`. Index `(PhoneE164, ScopeBusinessUnitId)`. | `TargetProgram` chuỗi tự do giữ làm dữ liệu thô từ form. |
| `Crm_LostReasons` | Thêm `PipelineId?` (null = dùng chung), `AppliesToStageCategory` (`Code` đã có từ `0014`). Đã seed 6 lý do ở `0071`. Seed thêm `REROUTED`. | Lý do Lost theo pipeline |
| `Party_DuplicateRules` | Không đổi schema; seed rule ngữ cảnh mới (§6.6). Mở rộng `CK_Party_DuplicateDecisions_Decision` thêm `MergeInto`, `LinkTouchpoint`, `LinkOtherBU`. | CR-PARTY-01 |
| `System_FormDefinitions` / `System_FormFieldPlacements` | Không đổi schema; dữ liệu `TargetType` mới và `Surface` mới (CR-FORM-01). | |

### 5.3. Điểm mở rộng để dành cho Phase B/C (đặt cột, chưa dùng)
- `Crm_PipelineStages.RottingDays` → Phase B (FEAT-15).
- `Crm_StageTransitions` sẽ thêm `ApprovalPolicyId` (Phase C); Phase A **không** tạo cột này để tránh cấu hình "chết".
- Sự kiện outbox đã đủ trường để automation (FEAT-14) và notification (FEAT-16) tiêu thụ sau mà không đổi payload.

---

## 6. ĐẶC TẢ CHI TIẾT TÍNH NĂNG

Định dạng rút gọn theo chuẩn 22 điểm của [CRM_FEATURE_CATALOG.md](CRM_FEATURE_CATALOG.md); các điểm không có nội dung riêng được gộp.

---

### 6.1. FEATURE: CRM-FEAT-28 — DANH MỤC CHƯƠNG TRÌNH & KỲ NHẬP HỌC

**Mã hệ thống:** `crm.programs` | **Ưu tiên:** P1 – làm đầu tiên (FEAT-12 phụ thuộc)

**Mục tiêu:** Thay chuỗi tự do `TargetProgram`/`TargetIntake` bằng danh mục có cấu trúc, để pipeline, báo cáo và hồ sơ du học dùng chung một ngôn ngữ.

**Actors:** Admin CRM trung tâm (tạo chương trình); Admin BU (tạo kỳ nhập học cho chương trình thuộc BU mình); Tư vấn viên (chọn).

**Main flow – tạo kỳ nhập học:**
1. Admin BU mở `SCR-CRM-08` → chọn chương trình → "Thêm kỳ".
2. Chọn kỳ từ danh mục `STUDENT_INTAKE_TERM` (ví dụ "Tháng 3/2027"); hệ thống gợi ý `Code` = `<ProgramCode>_<YYYY>_<MM>`.
3. Nhập ngày khai giảng, hạn nộp đơn, hạn đủ hồ sơ, hạn visa, chỉ tiêu (tùy chọn).
4. Lưu ở trạng thái `Planned`; chuyển `Open` khi bắt đầu tuyển; `Closed` khi hết hạn nộp đơn (tay hoặc job hằng ngày khi qua `ApplicationDeadline`).

**Business rules:** BR-CRM-016, BR-CRM-017.

**Exception:** kỳ trùng (`ProgramId`, `IntakeTermItemId`) → `409 CRM_INTAKE_DUPLICATE`; xóa chương trình đang có opportunity → chỉ được `Inactive`.

**Permission:** `crm.program.view` (mọi người dùng CRM), `crm.program.manage` (Admin; scope BU cho kỳ nhập học).

**UI:** `SCR-CRM-08` — bảng chương trình bên trái, danh sách kỳ dạng timeline bên phải (màu theo trạng thái), đếm số opportunity mở theo kỳ.

**API:** `GET/POST/PUT /api/v1/crm/programs`, `GET/POST/PUT /api/v1/crm/programs/{id}/intakes`, `POST /api/v1/crm/intakes/{id}/status`.

**Events:** `CrmIntakeStatusChanged` (Phase B dùng để nhắc hạn).

**Acceptance criteria:**
- *Given* chương trình `KR_D41` và kỳ `KR_D41_2027_03` đang `Open`, *When* tư vấn viên tạo opportunity chọn `KR_D41`, *Then* danh sách kỳ chỉ hiện các kỳ `Open` / `Planned` của `KR_D41`.
- *Given* kỳ `KR_D41_2026_09` đã `Closed`, *When* chọn kỳ đó cho opportunity mới, *Then* hệ thống từ chối với `CRM_INTAKE_CLOSED`.
- *Given* opportunity Won gắn kỳ `KR_D41_2027_03`, *When* hồ sơ du học được tạo từ handoff, *Then* `IntakeTermItemId` của hồ sơ bằng `IntakeTermItemId` của kỳ.

**Open:** TBD-CRM-05 (chỉ tiêu có chặn cứng khi đầy không).

---

### 6.2. FEATURE: CRM-FEAT-12 — CẤU HÌNH ĐA PIPELINE

**Mã hệ thống:** `crm.pipelines` | **Ưu tiên:** P1 – lõi

**Mục tiêu:** Mỗi BU có phễu riêng cho từng loại chương trình, cấu hình được, có phiên bản, an toàn với dữ liệu đang chạy.

**Business context:** Du học Hàn chốt trong 2–6 tuần quanh kỳ tháng 3/6/9/12; Ausbildung Đức kéo dài 6–12 tháng qua giai đoạn học tiếng; phễu đối tác B2B là đàm phán hợp tác. Một kanban 6 stage chung (v1) không mô tả được cả ba.

**Actors:** Admin BU (thiết kế Draft), Admin CRM trung tâm (Publish), Tư vấn viên / Trưởng nhóm (dùng).

**Preconditions:** Có ít nhất một chương trình `Active` thuộc BU (FEAT-28). Form SYS-FORM của pipeline (nếu cần custom field) đã có version.

**Main flow – tạo và xuất bản pipeline:**
1. Admin BU mở `SCR-CRM-06` → "Tạo pipeline" → nhập mã, tên, BU (chỉ các BU trong scope), chương trình phục vụ, chế độ chuyển (`Free` mặc định).
2. Hệ thống tạo `Crm_Pipelines (Status=Draft)` và `Crm_PipelineVersions v1 (Draft)` kèm 3 stage mẫu: "Mới" (`Open`, initial), "Thành công" (`Won`), "Thất bại" (`Lost`).
3. Admin mở `SCR-CRM-07` (Pipeline Designer): thêm/sắp xếp stage, đặt category, xác suất, màu, guidance, key fields; cấu hình requirement (FEAT-13); ở chế độ `Strict` thì vẽ các transition được phép.
4. Admin chọn form layout: tạo mới `CRM_OPP_<PipelineCode>` trên SYS-FORM hoặc kế thừa form mặc định `CRM_OPP_DEFAULT`.
5. "Kiểm tra" → `PipelineValidator` chạy toàn bộ BR-CRM-018..021 và trả danh sách lỗi/cảnh báo theo stage.
6. "Xem trước" → kanban giả lập với 3 thẻ mẫu và **simulator**: chọn một opportunity mẫu (hoặc opportunity thật trong scope, chỉ đọc), chọn stage đích, xem gate nào đạt/không đạt.
7. "Gửi duyệt" → Admin CRM trung tâm nhận yêu cầu trên `SCR-CRM-06` (tab "Chờ xuất bản"), xem **diff** với version đang chạy, bấm "Xuất bản".
8. Khi xuất bản, trong **một transaction**:
   1. `PipelineCompiler` sinh `DefinitionJson` (quy tắc biên dịch dưới đây) và tạo `Wf_Definitions` (lần đầu, `Code = CRM_PL_<PipelineCode>`, `EntityType = CrmOpportunity`) + `Wf_DefinitionVersions` mới.
   2. Version cũ (nếu có) chuyển `Superseded`; version mới `Published`; `Crm_Pipelines.CurrentPublishedVersionId` cập nhật; pipeline `Active`.
   3. Ghi audit `CRM_PIPELINE_PUBLISH` (kèm diff) và outbox `CrmPipelinePublished`.

**Quy tắc biên dịch pipeline → FND-03 `DefinitionJson`:**
| Pipeline | Workflow |
|---|---|
| Stage `IsInitial` | `initialState` |
| Stage `Open` / `OnHold` | `stateType = Normal (2)` (initial là `Initial (1)`) |
| Stage `Won` | `stateType = TerminalApproved (3)` |
| Stage `Lost` | `stateType = TerminalRejected (4)` |
| `TransitionMode = Free` | Sinh transition cho **mọi cặp** stage không-terminal (A → B, A ≠ B) với `action = MOVE_<B>`, cộng mỗi stage không-terminal → mỗi stage `Won` (`WIN_<B>`) và → mỗi stage `Lost` (`LOSE_<B>`). 20 stage → tối đa 380 transition, chấp nhận được về kích thước JSON. |
| `TransitionMode = Strict` | Chỉ sinh từ `Crm_StageTransitions`; luôn tự thêm `LOSE_*` từ mọi stage không-terminal (không bao giờ kẹt cơ hội). |
| Quyền | `MOVE_*`: `crm.opportunity.edit`; `WIN_*`: `crm.opportunity.win`; `LOSE_*`: `crm.opportunity.close` (mã quyền thực tế trong DB từ migration `0014`; tài liệu v1 ghi `crm.opportunity.manage` là không khớp) |
| `RequiresComment` | Theo `Crm_StageTransitions` (Strict) hoặc `true` cho `LOSE_*` |

Requirement (gate) **không** nằm trong `DefinitionJson`; chúng được CRM đánh giá trước khi gọi engine (§6.3). Như vậy engine FND-03 giữ nguyên domain-agnostic.

**Alternative flows:**
- **A1. Sửa pipeline đang chạy:** "Tạo bản nháp" sao chép version `Published` thành `Draft` mới; sửa thoải mái; Publish như trên. **Opportunity đang mở giữ version cũ** (BR-CRM-022).
- **A2. Chuyển opportunity sang version mới:** sau Publish, Admin chọn "Chuyển dữ liệu sang v(n)". Hệ thống tính **bảng ánh xạ stage** (mặc định khớp theo `StageCode`; stage bị xóa phải được admin ánh xạ tay), chạy thử (dry-run: số opportunity theo từng stage, số opportunity sẽ không đạt gate mới — chỉ cảnh báo, không chặn), rồi chạy theo lô 200 bản ghi. Mỗi opportunity có một dòng `Wf_History` `Action = MIGRATE_VERSION` (CR-FND03-02).
- **A3. Ngừng pipeline:** `Retired` chỉ khi không còn opportunity mở; nếu còn, bắt buộc A2 sang pipeline/version khác trước.

**Exception flows:**
- E1. Validator lỗi → không cho gửi duyệt; hiển thị lỗi ngay cạnh stage.
- E2. Hai admin cùng sửa Draft → `409 CONCURRENCY_CONFLICT` (RowVersion), giữ bản người lưu trước.
- E3. Lỗi khi biên dịch/ghi Wf → rollback toàn bộ; version vẫn `Draft`.

**Business rules:** BR-CRM-018 đến BR-CRM-024.

**Permission & scope:** `crm.pipeline.view`, `crm.pipeline.configure` (scope BU), `crm.pipeline.publish` (scope BU/Global). Tư vấn viên chỉ thấy pipeline có `ScopeBusinessUnitId` trong scope của mình.

**UI:** `SCR-CRM-06`, `SCR-CRM-07` (§12).

**API:**
- `GET /api/v1/crm/pipelines?objectType=&businessUnitId=&status=`
- `POST /api/v1/crm/pipelines` · `PUT /api/v1/crm/pipelines/{id}`
- `POST /api/v1/crm/pipelines/{id}/drafts` (tạo Draft từ bản đang chạy)
- `GET/PUT /api/v1/crm/pipeline-versions/{versionId}` (toàn bộ cấu hình stage/requirement/transition trong một tài liệu, khóa bằng RowVersion)
- `POST /api/v1/crm/pipeline-versions/{versionId}/validate`
- `POST /api/v1/crm/pipeline-versions/{versionId}/simulate` `{ opportunityId? | sampleValues, toStageCode }`
- `POST /api/v1/crm/pipeline-versions/{versionId}/submit` · `/publish` · `/reject`
- `GET /api/v1/crm/pipeline-versions/{versionId}/diff?against={versionId}`
- `POST /api/v1/crm/pipelines/{id}/migrations` `{ fromVersionId, toVersionId, stageMap, dryRun }`

**Audit:** `CRM_PIPELINE_CREATE`, `CRM_PIPELINE_DRAFT_SAVE`, `CRM_PIPELINE_SUBMIT`, `CRM_PIPELINE_PUBLISH`, `CRM_PIPELINE_REJECT`, `CRM_PIPELINE_MIGRATE`, `CRM_PIPELINE_RETIRE`.

**Acceptance criteria:**
- *Given* Admin BU Hàn Quốc có `crm.pipeline.configure` scope BU Hàn, *When* tạo pipeline cho BU Đức, *Then* bị từ chối `UNAUTHORIZED_SCOPE`.
- *Given* Draft có 2 stage `Won`, 0 stage `Lost`, *When* bấm Kiểm tra, *Then* báo lỗi "Pipeline phải có ít nhất 1 stage Thất bại" và không cho gửi duyệt.
- *Given* version 1 đang chạy với 40 opportunity mở, *When* Publish version 2 bỏ stage `NEGOTIATION`, *Then* 40 opportunity vẫn hiển thị theo version 1, và màn chuyển dữ liệu yêu cầu ánh xạ `NEGOTIATION` trước khi chạy.
- *Given* pipeline `Free` có 6 stage mở, *When* Publish, *Then* `Wf_DefinitionVersions` mới có 6×5 + 6×(số Won) + 6×(số Lost) transition và kanban cho phép kéo giữa mọi stage mở.
- *Given* pipeline `Strict` chỉ cho `SURVEY → ELIGIBILITY`, *When* kéo thẻ từ `SURVEY` sang `QUOTE`, *Then* cột `QUOTE` hiển thị không nhận thả, và API trả `INVALID_TRANSITION` nếu gọi thẳng.

**Dependencies:** FEAT-28, FND-03, SYS-FORM, CR-FND03-01/02.

**Open:** TBD-CRM-06 (có cần duyệt Publish 2 bước với mọi BU, hay BU lớn tự publish).

---

### 6.3. FEATURE: CRM-FEAT-13 — STAGE GATING

**Mã hệ thống:** `crm.stage-gating` | **Ưu tiên:** P1

**Mục tiêu:** Mỗi stage đòi đúng dữ liệu nghiệp vụ cần cho bước tiếp theo (ví dụ không báo giá khi chưa có GPA, năm tốt nghiệp và kỳ nhập học), nhưng không biến kanban thành chuỗi form chặn người dùng.

**Loại requirement (allowlist Phase A):**
| `RequirementType` | Tham số | Đạt khi | Ví dụ SHD |
|---|---|---|---|
| `RequiredField` | `FieldCode` (trường tĩnh trong allowlist §11.3 hoặc `fieldCode` SYS-FORM của form pipeline) | Giá trị khác rỗng | `GPA_THPT`, `GRADUATION_YEAR`, `EstimatedValue` |
| `Checklist` | `ChecklistTemplateId` | Mọi item `IsMandatory` ở trạng thái `Done` hoặc `Waived` | "Học bạ scan, CCCD học sinh, CCCD phụ huynh" |
| `RequiredActivity` | `ActivityType`, `ActivityOutcome?`, `MinCount` | Có ≥ `MinCount` nhật ký tư vấn khớp trên lead/opportunity | ≥ 1 cuộc gọi `Connected`; ≥ 1 buổi gặp `Completed` |
| `RequiredParticipant` | `ParticipantRole` (`Payer` / `LegalGuardian` / `DecisionMaker` / `Parent`) | Household có người với vai trò đó và có số điện thoại | Có người chi trả trước khi báo giá |
| `IntakeOpen` | — | `IntakeId` có giá trị và kỳ đang `Open` | Bắt buộc trước "Báo giá" |
| `ConsentGranted` | `ConsentPurposeCode` | Liên hệ chính có consent `Granted` cho mục đích | `SHARE_WITH_PARTNER_INSTITUTION` trước khi gửi hồ sơ sang trường Hàn |

`Kind = Entry` đánh giá khi **vào** stage; `Kind = Exit` đánh giá khi **rời** stage theo hướng tiến (không đánh giá khi chuyển sang stage `Lost` hoặc lùi về stage có `DisplayOrder` nhỏ hơn — BR-CRM-026).

**Main flow – chuyển stage có gate:**
1. Tư vấn viên kéo thẻ từ `ELIGIBILITY` sang `QUOTE` (hoặc bấm "Chuyển giai đoạn" trên record).
2. Frontend gọi `POST …/opportunities/{id}/stage-transitions:preview` `{ toStageCode }`.
3. `StageGateEvaluator` trả danh sách requirement: `Pass` / `Fail` / `Warn` cho Exit của `ELIGIBILITY` và Entry của `QUOTE`, kèm field nào điền được ngay.
4. Nếu tất cả đạt và transition không yêu cầu comment/lý do → gọi thẳng bước 6 (không popup).
5. Nếu có mục chưa đạt hoặc cần comment/lý do → mở **Stage Popup** (`STAGE_POPUP`): field thiếu render bằng SYS-FORM; checklist tick/đính kèm; requirement không tự điền được (activity, consent) hiển thị kèm nút tắt ("Ghi cuộc gọi", "Ghi nhận đồng ý").
6. Bấm "Xác nhận" → `POST …/stage-transitions` `{ toStageCode, rowVersion, fieldValues, checklistUpdates, lostReasonId?, comment?, gateOverride? }`.
7. Backend, trong **một transaction**:
   1. Đánh giá lại gate với giá trị **hiện có + giá trị gửi kèm** (người dùng điền ngay trong popup và qua gate trong một lần).
   2. Nếu còn requirement `IsBlocking` chưa đạt và không có `gateOverride` hợp lệ → `422 CRM_STAGE_GATE_FAILED` kèm danh sách; **không ghi gì**.
   3. Lưu field qua `ISystemFormRuntimeService`, cập nhật checklist.
   4. Gọi workflow engine (CR-FND03-01) với action đã biên dịch; engine kiểm quyền + scope + RowVersion.
   5. Cập nhật bản chiếu `Crm_Opportunities` (`StageCode`, `StageCategory`, `StageEnteredAtUtc`, `ProbabilityPercent` = `DefaultProbability` nếu chưa override tay, `ClosedAtUtc` khi Won/Lost, `LostReasonId`).
   6. `Wf_History.PayloadJson` lưu: kết quả gate, field đã đổi (mã + giá trị cũ/mới, đã che dữ liệu nhạy cảm), override (nếu có).
   7. Outbox `CrmOpportunityStageChanged`; nếu Won → thêm `CrmOpportunityWon`; nếu override → `CrmStageGateOverridden`.

**Alternative flows:**
- **A1. Requirement không chặn (`IsBlocking = false`):** chỉ hiện cảnh báo màu vàng, cho chuyển.
- **A2. Vượt gate (override):** người có `crm.stage.override` thấy nút "Chuyển dù chưa đủ điều kiện", phải nhập lý do ≥ 20 ký tự. Thẻ opportunity hiện huy hiệu "Vượt điều kiện" đến khi các requirement đạt.
- **A3. Chuyển sang Lost:** popup bắt buộc chọn lý do từ `Crm_LostReasons` của pipeline (hoặc dùng chung) + comment. Lý do `REROUTED` mở tiếp form tạo opportunity mới (AS-A-06).
- **A4. Lùi stage:** cho phép ở `Free`; chỉ đánh giá Entry của stage đích; ghi `Wf_History` bình thường.
- **A5. Thao tác hàng loạt (bulk move):** đánh giá gate từng bản ghi; bản ghi không đạt bị bỏ qua và liệt kê trong kết quả; không popup.

**Exception:** `CONCURRENCY_CONFLICT` (người khác vừa chuyển) → UI tải lại thẻ và báo; `WORKFLOW_TERMINATED` khi thẻ đã Won/Lost; `UNAUTHORIZED_TRANSITION` khi thiếu quyền `crm.opportunity.win`.

**Business rules:** BR-CRM-025 đến BR-CRM-028.

**Key fields & guidance (Path):** thanh stage trên record hiển thị tối đa 5 key field của stage hiện tại (sửa trực tiếp) và đoạn hướng dẫn (markdown, ≤ 1000 ký tự) do admin viết, ví dụ "Gọi phụ huynh xác nhận khả năng tài chính, tối thiểu sổ tiết kiệm 10.000 USD".

**API:**
- `POST /api/v1/crm/opportunities/{id}/stage-transitions:preview`
- `POST /api/v1/crm/opportunities/{id}/stage-transitions`
- `POST /api/v1/crm/opportunities/bulk/stage-transitions`
- `GET /api/v1/crm/opportunities/{id}/available-stages` (dùng `GetAvailableTransitionsAsync` + kết quả gate rút gọn, để kanban tô cột thả được)
- `GET/POST/PUT /api/v1/crm/checklist-templates` · `PUT /api/v1/crm/opportunities/{id}/checklist-items/{itemCode}`

**Audit:** mọi transition qua `Wf_History`; override ghi thêm `CRM_STAGE_GATE_OVERRIDE` vào `Audit_SystemLogs`.

**Acceptance criteria:**
- *Given* stage `QUOTE` có Entry `RequiredField GPA_THPT` (chặn) và `IntakeOpen` (chặn), opportunity chưa có GPA nhưng có kỳ mở, *When* kéo sang `QUOTE`, *Then* popup chỉ hiện ô GPA; điền 7.8 và xác nhận thì chuyển thành công trong một lần gọi API.
- *Given* như trên, *When* gọi API không kèm GPA, *Then* trả `422 CRM_STAGE_GATE_FAILED` với `requirements[0].fieldCode = "GPA_THPT"`, opportunity và `Wf_History` không đổi.
- *Given* Trưởng nhóm có `crm.stage.override`, *When* vượt gate với lý do 25 ký tự, *Then* chuyển thành công, `Wf_History.PayloadJson.override.reason` có lý do, audit `CRM_STAGE_GATE_OVERRIDE` được ghi.
- *Given* checklist có item `AllowWaive = false`, *When* tư vấn viên chọn Miễn, *Then* không có tùy chọn Miễn trên UI và API trả `CRM_CHECKLIST_WAIVE_NOT_ALLOWED`.
- *Given* opportunity ở `ELIGIBILITY` có Exit requirement chưa đạt, *When* chuyển sang `LOST`, *Then* không đánh giá Exit, chỉ yêu cầu lý do Lost.

**Dependencies:** FEAT-12, SYS-FORM (CR-FORM-01), lõi v1 nhật ký tư vấn, FEAT-23, FEAT-22.

**Open:** TBD-CRM-07 (biểu thức điều kiện tự do, ví dụ "GPA ≥ 6.5 nếu chương trình D2"; Phase A chưa làm).

---

### 6.4. FEATURE: CRM-FEAT-26 — VIEWS CẤU HÌNH

**Mã hệ thống:** `crm.views` | **Ưu tiên:** P1

**Mục tiêu:** Mỗi vai trò có màn hình làm việc đúng nhu cầu (tư vấn viên: thẻ của tôi theo stage; trưởng nhóm: cả nhóm theo người phụ trách; giám đốc BU: theo kỳ nhập học) mà không cần dev làm màn riêng.

**Thành phần:**
| Thành phần | Đặc tả |
|---|---|
| **Pipeline switcher** | Dropdown các pipeline `Active` trong scope; nhớ pipeline gần nhất theo người dùng; không gộp nhiều pipeline trên một kanban (stage khác nhau). View "Tất cả cơ hội" chỉ có dạng List, có cột Pipeline và Stage. |
| **Kanban** | Cột = stage của version đang chạy (opportunity còn ở version cũ hiện ở cột cùng `StageCode`, hoặc cột "Phiên bản cũ" nếu stage không còn). Header cột: số thẻ, tổng `EstimatedValue`, tổng có trọng số (`× xác suất`). Thẻ: tên học sinh, người phụ trách (avatar), kỳ nhập học, tối đa **4 field** từ placement `KANBAN_CARD`, huy hiệu (Hot/Warm/Cold, "Vượt điều kiện", số ngày ở stage). Cột Won/Lost thu gọn mặc định. Kéo thả gọi luồng FEAT-13. Tải lười 50 thẻ/cột. |
| **List** | Cột chọn được (trường tĩnh + custom field có trong form pipeline), sắp xếp, nhóm theo (stage, người phụ trách, kỳ, chi nhánh, chương trình), sửa nhanh key field trên dòng, chọn nhiều cho bulk action. |
| **Bộ lọc** | Builder AND/OR một cấp; toán tử theo kiểu dữ liệu; giá trị tương đối: "của tôi", "nhóm của tôi", "chi nhánh của tôi", "kỳ đang mở", "N ngày qua". |
| **Saved views** | Lưu filter + cột + sắp xếp + nhóm + kiểu view vào `System_SavedViews`. `Visibility`: `Private`, `Branch`, `BusinessUnit`, `Global` (cấp "nhóm" dùng `Branch` cho khớp GBAC; nhóm theo đơn vị tổ chức để sau). View hệ thống (`IsSystem`) seed sẵn: "Cơ hội của tôi", "Nhóm tôi", "Sắp đến hạn kỳ nhập học", "Vượt điều kiện". |
| **Phân quyền view** | View chia sẻ **không mở rộng quyền dữ liệu**: người xem luôn chỉ thấy bản ghi trong scope của chính họ (BR-CRM-029). |
| **Danh sách Lead** | Cùng cơ chế List + saved views với `WorkspaceKey = CRM_LEADS` (lead không có kanban ở Phase A). |

**Permission:** `crm.opportunity.view` / `crm.lead.view` để dùng; `crm.view.share` để tạo view `Branch`/`BusinessUnit`; `crm.view.share.global` cho `Global`.

**API:** `GET/POST/PUT/DELETE /api/v1/system/saved-views?workspaceKey=`; `GET /api/v1/crm/opportunities/board?pipelineId=&viewId=&stageCode=&cursor=`; `GET /api/v1/crm/opportunities?…` (list, phân trang server); `GET /api/v1/crm/leads?…`. Read-side dùng stored procedure qua `ISpExecutor` (`sp_Crm_Opportunity_GetBoard`, `sp_Crm_Opportunity_GetPaged`, `sp_Crm_Lead_GetPaged`) như các module hiện có.

**NFR:** board 1 pipeline, 2.000 opportunity mở, mở lần đầu ≤ 1,5 giây (P95); kéo thả phản hồi lạc quan ≤ 200 ms, hoàn tác nếu API lỗi.

**Acceptance criteria:**
- *Given* tư vấn viên scope `Self`, *When* mở view chia sẻ "Cả chi nhánh HCM" của trưởng nhóm, *Then* chỉ thấy opportunity của chính mình.
- *Given* placement `KANBAN_CARD` có 4 field, *When* admin thêm field thứ 5, *Then* SYS-FORM từ chối khi Publish form (`FORM_PLACEMENT_LIMIT`).
- *Given* pipeline có version 1 (40 thẻ) và version 2 bỏ stage `NEGOTIATION`, *When* mở kanban, *Then* thẻ v1 ở `NEGOTIATION` hiện trong cột "Phiên bản cũ – Đàm phán" cho đến khi được chuyển dữ liệu.

**Dependencies:** FEAT-12, SYS-FORM (CR-FORM-01), CR-SYS-01.

---

### 6.5. FEATURE: CRM-FEAT-23 — HOUSEHOLD (HỌC SINH – PHỤ HUYNH – NGƯỜI CHI TRẢ)

**Mã hệ thống:** `crm.household` | **Ưu tiên:** P1

**Mục tiêu:** Phản ánh thực tế khách hàng B2C của SHD: người để lại số điện thoại thường là phụ huynh; người quyết định và người chi trả có thể khác học sinh; học sinh có thể dưới 18 tuổi.

**Main flow – tạo lead:**
1. Form tạo lead hỏi "Người liên hệ là: Học sinh / Phụ huynh / Khác" (`SubmitterRelation`).
2. Nếu là Phụ huynh: hệ thống tạo 2 participant — phụ huynh (`IsPrimaryContact`, `RelationToStudent = Father/Mother/Guardian`) và học sinh (`IsStudent`, tên có thể để trống tạm, BR-CRM-031).
3. Tư vấn viên bổ sung người khác trên tab "Gia đình" của record (`SCR-CRM-09`): tên, quan hệ, số điện thoại, vai trò (quyết định, chi trả, giám hộ hợp pháp).
4. Mỗi participant có số điện thoại/email được **kiểm tra trùng** (FEAT-34, ngữ cảnh `CRM_PARTICIPANT`) và **ghi consent riêng** (FEAT-22).

**Main flow – hiện thực hóa vào Party 360 khi Won (hoặc khi handoff hồ sơ):**
1. Với từng participant chưa có `PartyId`: chạy duplicate rule `CRM_CONVERT` trên Party (`SearchIn = Student, Parent`).
2. Kết quả: không trùng → tạo `Party_Parties` + `Party_Persons` + `Party_PartyContactMethods`; trùng → người dùng chọn "Dùng Party có sẵn" (`UseExisting`) hoặc "Không phải cùng người" (`NotSamePerson`, ghi lý do) trong popup chuyển đổi; quyết định ghi `Party_DuplicateDecisions`.
3. Tạo `Party_PartyRelationships` từ học sinh tới từng người thân: `RelationshipType` ánh xạ `Father/Mother/Guardian/Sponsor/Other`; `IsLegalGuardian`, `IsFinancialSponsor` (= `IsPayer`) chép sang.
4. Gán `Crm_Opportunities.StudentPartyId` và `Crm_LeadParticipants.PartyId`.
5. Consent của participant được **gắn thêm** subject `Party` (sự kiện mới `SubjectType = Party` cùng `ContactPointId`), không sao chép lịch sử.

**Business rules:** BR-CRM-031, BR-CRM-032, BR-CRM-033.

**UI:** tab "Gia đình" dạng thẻ người (vai trò là chip), nút gọi/copy số (theo masking BR-CRM-015 của v1), cảnh báo đỏ "Học sinh dưới 16 tuổi — cần đồng ý của người giám hộ" khi `DateOfBirth` cho thấy dưới ngưỡng.

**API:** `GET/POST/PUT/DELETE /api/v1/crm/leads/{id}/participants`; `POST /api/v1/crm/opportunities/{id}/realize-parties` `{ decisions[] }` (gọi tự động trong luồng Won, có thể gọi tay trước).

**Events:** `CrmParticipantAdded`, `CrmPartiesRealized`.

**Acceptance criteria:**
- *Given* phụ huynh Trần Thị B để lại số 0912…, *When* tạo lead với `SubmitterRelation = Parent`, *Then* lead có 2 participant, phụ huynh là liên hệ chính, học sinh `IsStudent`.
- *Given* participant học sinh trùng CCCD với Party học viên cũ, *When* Won, *Then* popup đề xuất Party có sẵn; chọn "Dùng Party có sẵn" thì không tạo Party mới và ghi `Party_DuplicateDecisions (Decision = UseExisting)`.
- *Given* lead có người chi trả, *When* Won, *Then* `Party_PartyRelationships` của học sinh có một dòng `IsFinancialSponsor = 1` trỏ tới Party người chi trả.
- *Given* lead chưa có participant `IsStudent` có họ tên, *When* chuyển sang stage có `RequiredParticipant` hoặc Won, *Then* bị chặn với thông báo bổ sung tên học sinh.

**Dependencies:** Party 360, FEAT-34, FEAT-22. Liên quan DEC-11 (định danh học sinh dưới 14 tuổi).

---

### 6.6. FEATURE: CRM-FEAT-34 — QUẢN TRỊ TRÙNG LẶP & HỢP NHẤT LEAD

**Mã hệ thống:** `crm.duplicates` | **Ưu tiên:** P1

**Mục tiêu:** Thay luật cố định "trùng số điện thoại trong 60 ngày" (BR-CRM-001) bằng rule cấu hình theo pháp nhân, dùng lại engine `Party_DuplicateRules` đang chạy cho HRM; thêm khả năng hợp nhất lead trùng đã lỡ tạo.

**Rule seed cho ngữ cảnh CRM (dữ liệu, sửa được):**
| Code | `AppliesTo` | `SearchIn` | `Criteria` | `Action` | Ý nghĩa |
|---|---|---|---|---|---|
| `CRM_LEAD_PHONE_SAME_BU` | `CRM_LEAD_INGEST`, `CRM_LEAD_CREATE` | `CrmLead` (cùng BU, chưa Converted/Merged, tương tác trong cửa sổ) | `Phone` | `Block` → chuyển thành touchpoint | Giữ đúng hành vi v1 BR-CRM-001 |
| `CRM_LEAD_EMAIL_SAME_BU` | như trên | `CrmLead` | `Email` | `Warn` | |
| `CRM_LEAD_PHONE_OTHER_BU` | như trên | `CrmLead` (BU khác) | `Phone` | `Warn` → `LinkOtherBU` | AS-A-11 |
| `CRM_PARTICIPANT_PHONE` | `CRM_PARTICIPANT` | `CrmLead`, `Student`, `Parent` | `Phone` | `Warn` | |
| `CRM_CONVERT_ID` | `CRM_CONVERT` | `Student`, `Parent` | `IdNumber` | `Block` (override `crm.duplicate.override`) | Không tạo trùng Party |
| `CRM_CONVERT_NAME_DOB` | `CRM_CONVERT` | `Student` | `FullName`, `DateOfBirth` | `Warn` | |

Cửa sổ thời gian (60 ngày) trở thành tham số của rule: thêm `WindowDays` vào `Criteria` dạng `Phone@60d` (CR-PARTY-01) thay vì hằng số trong code.

**Main flow – ingest có trùng (giữ hành vi v1):** như `CRM-FEAT-02` §9: không tạo lead, thêm touchpoint, cập nhật `LastInteractedAtUtc`, ghi `Party_DuplicateDecisions (Context = CRM_LEAD_INGEST, Decision = LinkTouchpoint)`; thông báo người phụ trách là việc của Phase B (đến lúc đó hiển thị huy hiệu "Mới tương tác lại" trên thẻ).

**Main flow – hợp nhất tay:**
1. Từ danh sách lead (hoặc từ cảnh báo trùng trên record), người dùng có `crm.lead.merge` chọn 2 lead (tối đa 3).
2. Màn `SCR-CRM-10` hiển thị so sánh từng trường; mặc định chọn giá trị mới nhất không rỗng; người dùng chọn lead giữ lại (survivor).
3. Xác nhận (bắt buộc lý do) → trong một transaction: chép field đã chọn vào survivor; chuyển touchpoint, nhật ký tư vấn, participant (gộp theo số điện thoại), consent event (gắn thêm subject, không xóa), opportunity sang survivor; lead bị hợp nhất `MergedIntoLeadId = survivor`, xóa mềm; ghi `Crm_LeadMerges`, audit `CRM_LEAD_MERGE`, outbox `CrmLeadMerged`.

**Exception:** không hợp nhất lead của 2 BU khác nhau (chỉ liên kết); không hợp nhất khi cả hai đều có opportunity đang mở ở **cùng pipeline** (phải đóng một cái trước) → `CRM_MERGE_CONFLICT_OPEN_OPPORTUNITY`; lead `Converted` chỉ được làm survivor.

**Business rules:** BR-CRM-030 (thay thế BR-CRM-001 về mặt cơ chế, giữ nguyên giá trị 60 ngày).

**Permission:** `crm.lead.merge` (Trưởng nhóm trở lên), `crm.duplicate.override`, quản lý rule dùng quyền hiện có của màn Duplicate Rules.

**API:** `POST /api/v1/crm/leads/duplicates:check` `{ context, phone, email, … }`; `GET /api/v1/crm/leads/{id}/duplicates`; `POST /api/v1/crm/leads/merge` `{ survivorId, mergedIds[], fieldChoices, reason }`.

**Acceptance criteria:**
- *Given* lead A số `+84912345678` ở BU Hàn tương tác 10 ngày trước, *When* ingest cùng số vào BU Hàn, *Then* không tạo lead, thêm touchpoint cho A, trả `isDuplicate = true`.
- *Given* như trên, *When* ingest cùng số vào BU Đức, *Then* tạo lead B ở BU Đức, tạo `Crm_LeadLinks (A, B, SamePersonOtherBU)`, tư vấn viên BU Đức thấy "Đã có ở BU Du học Hàn – phụ trách: Nguyễn C" và không xem được chi tiết lead A.
- *Given* admin đổi `CRM_LEAD_PHONE_SAME_BU` của pháp nhân X sang `Warn`, *When* ingest trùng, *Then* tạo lead mới và đánh dấu nghi trùng.
- *Given* 2 lead cùng người, *When* hợp nhất, *Then* survivor có đủ touchpoint của cả hai, lead còn lại không còn trong danh sách, `Crm_LeadMerges` có 1 dòng.

**Dependencies:** `Party_DuplicateRules` (CR-PARTY-01), FEAT-23.

---

### 6.7. FEATURE: CRM-FEAT-22 — CONSENT LEDGER & TÙY CHỌN LIÊN LẠC

**Mã hệ thống:** `privacy.consent` (platform) + `crm.consent` (màn hình CRM) | **Ưu tiên:** P1 – **điều kiện bắt buộc trước Phase B**

**Mục tiêu:** Chứng minh được với mỗi số điện thoại/email: khách đã đồng ý cho mục đích nào, qua kênh nào, với thương hiệu nào, lúc nào, đã thấy thông báo nào, ai ghi nhận; và tôn trọng việc rút lại. Phase B sẽ kiểm tra bảng này trước mọi tin gửi khách.

> **Lưu ý pháp lý:** mô hình dưới đây là thiết kế kỹ thuật dựa trên cách hiểu NĐ 13/2023/NĐ-CP (đồng ý phải rõ ràng theo mục đích, im lặng không là đồng ý, bên xử lý phải chứng minh được đồng ý, chủ thể được rút lại; dữ liệu trẻ em cần người giám hộ). **Pháp chế phải xác nhận danh mục mục đích, cơ sở pháp lý cho từng mục đích, nội dung thông báo và văn bản pháp luật hiện hành (Q-15) trước khi go-live.** Mọi giá trị pháp lý đều là dữ liệu cấu hình.

**Danh mục mục đích seed (đề xuất, pháp chế sửa):**
| Code | Mục đích | Ghi chú |
|---|---|---|
| `CONSULT_ON_REQUEST` | Liên hệ tư vấn theo yêu cầu khách vừa gửi | Pháp chế xác nhận có cần đồng ý riêng hay dựa trên yêu cầu của chủ thể |
| `MARKETING_SAME_BRAND` | Gửi thông tin chương trình, ưu đãi, sự kiện của brand đã đăng ký | Đồng ý rõ ràng, tách khỏi `CONSULT` |
| `MARKETING_GROUP_BRANDS` | Nhận thông tin từ các brand khác của SHD | Không bao giờ mặc định |
| `SHARE_WITH_PARTNER_INSTITUTION` | Chuyển hồ sơ cho trường/đối tác ở nước ngoài | Có yếu tố chuyển dữ liệu ra nước ngoài → pháp chế xác nhận thủ tục |
| `CALL_RECORDING` | Ghi âm cuộc gọi | Để dành cho Phase D (tổng đài) |

**Main flow – ghi nhận khi thu thập:**
1. Mọi đường tạo lead/participant (form web, ingest API, nhập tay, Phase B: Zalo, import) **bắt buộc** gửi kèm khối `consents[]`: `{ purposeCode, action, channel?, brandCode?, captureMethod, privacyNoticeCode+version, evidence }`.
2. Form web: checkbox **không tick sẵn** cho từng mục đích marketing; hiển thị link thông báo bảo mật đúng phiên bản; server lưu IP, user agent, URL, thời điểm.
3. Nhập tay qua điện thoại (`VerbalCall`): tư vấn viên tick mục đích khách đồng ý bằng lời + ghi chú; hệ thống gắn với nhật ký cuộc gọi. Giá trị bằng chứng thấp hơn → `EvidenceStrength = Low` (Phase B có thể chặn marketing hàng loạt với bằng chứng Low; TBD-CRM-08).
4. Giấy (`PaperForm`): bắt buộc đính kèm ảnh/scan (`EvidenceDocumentId`).
5. Không có thông tin consent → hệ thống ghi trạng thái `Unknown` (không tạo sự kiện Grant). `Unknown` **không** được hiểu là đồng ý.
6. Ghi `Prv_ConsentEvents` (append-only) và cập nhật `Prv_ConsentStates` trong cùng transaction; cập nhật `Crm_Leads.ConsentSummary`.

**Main flow – rút lại / từ chối:**
1. Khách yêu cầu qua điện thoại, email, Zalo, trực tiếp → người có `crm.consent.manage` ghi `Withdraw` cho mục đích/kênh/brand tương ứng (hoặc "tất cả").
2. Phase B: link một-chạm trong email/tin nhắn → trang tùy chọn (`SelfService` / `Unsubscribe`).
3. Hiệu lực ngay khi ghi; outbox `ConsentWithdrawn` để Phase B gỡ khỏi sequence/segment.

**Người giám hộ:** khi participant học sinh có tuổi dưới ngưỡng (AS-A-07), sự kiện Grant của học sinh cho mục đích yêu cầu đồng ý rõ ràng phải có `GuardianParticipantId` (người có `IsLegalGuardian`); nếu không, trạng thái giữ `Unknown` (BR-CRM-033).

**UI:** panel "Đồng ý liên lạc" trên record lead/opportunity: ma trận mục đích × kênh với trạng thái màu, lịch sử sự kiện (ai, khi nào, cách thu, bằng chứng); nút "Ghi nhận đồng ý", "Ghi nhận rút lại". Màn admin `SCR-CRM-11`: mục đích, thông báo bảo mật có phiên bản, báo cáo đối soát (số lead theo `ConsentSummary`, theo nguồn).

**Permission:** `crm.consent.view`, `crm.consent.manage`, `privacy.consent.admin` (mục đích, thông báo), `privacy.consent.export` (xuất bằng chứng cho một chủ thể theo yêu cầu).

**API:**
- `GET /api/v1/privacy/consents?contactPoint=` · `GET /api/v1/privacy/consents/subjects/{type}/{id}`
- `POST /api/v1/privacy/consents/events` (một hoặc nhiều sự kiện)
- `GET /api/v1/privacy/consents/check?contactPoint=&purpose=&channel=&brand=` → `{ allowed, status, eventId }` (Phase B gọi trước khi gửi)
- `GET/POST /api/v1/privacy/purposes`, `/api/v1/privacy/notices`, `POST /notices/{id}/publish`
- `GET /api/v1/privacy/consents/subjects/{type}/{id}/evidence-export`

**Events:** `ConsentGranted`, `ConsentWithdrawn`, `ConsentDenied`, `PrivacyNoticePublished`.

**Audit:** sự kiện consent tự nó là bằng chứng bất biến; thao tác admin ghi `Audit_SystemLogs`.

**Acceptance criteria:**
- *Given* form web có checkbox marketing không tick, *When* khách gửi form không tick, *Then* có sự kiện `CONSULT_ON_REQUEST` (nếu pháp chế cấu hình là cần) và **không** có Grant `MARKETING_SAME_BRAND`; trạng thái marketing là `Unknown`.
- *Given* khách đã Grant marketing qua email cho brand SHD Korea, *When* rút lại, *Then* `check(email, MARKETING_SAME_BRAND, Email, SHD_KOREA)` trả `allowed = false` ngay sau lệnh, và lịch sử vẫn còn sự kiện Grant cũ.
- *Given* học sinh 15 tuổi, *When* tư vấn viên ghi Grant marketing mà không chọn người giám hộ, *Then* bị từ chối `PRIVACY_GUARDIAN_REQUIRED`.
- *Given* bất kỳ ai, *When* gọi API sửa/xóa `Prv_ConsentEvents`, *Then* không tồn tại endpoint; truy cập trực tiếp bị chặn bởi quyền DB của app user (chỉ INSERT/SELECT).
- *Given* lead bị hợp nhất, *When* xem consent survivor, *Then* thấy sự kiện của cả hai contact point.

**Dependencies:** Party 360, `Doc_Documents` (bằng chứng giấy), FEAT-23.

**Open:** TBD-CRM-08, TBD-CRM-09.

---

## 7. QUY TẮC NGHIỆP VỤ MỚI (BR-CRM-016 → BR-CRM-033)

Đăng ký bổ sung vào [BUSINESS_RULES_MASTER_REGISTRY.md](../BUSINESS_RULES_MASTER_REGISTRY.md) khi PO duyệt.

| Mã | Quy tắc | Feature |
|---|---|---|
| `BR-CRM-016` | Mỗi opportunity thuộc đúng một chương trình; nếu `Crm_Programs.RequiresIntake = 1` thì phải có kỳ nhập học trước khi vào stage có requirement `IntakeOpen` hoặc trước Won. | 28 |
| `BR-CRM-017` | Chỉ chọn được kỳ `Planned` hoặc `Open` cho opportunity mới; kỳ tự chuyển `Closed` khi qua `ApplicationDeadline` (job hằng ngày 00:30 giờ VN). | 28 |
| `BR-CRM-018` | Pipeline hợp lệ phải có: đúng 1 stage `IsInitial` thuộc `Open`; ≥ 1 stage `Won`; ≥ 1 stage `Lost`; Won xác suất 100, Lost 0, Open/OnHold 1–99. | 12 |
| `BR-CRM-019` | Ở `Strict`, mọi stage không-terminal phải đến được từ stage initial và phải đến được ít nhất một stage Won. | 12 |
| `BR-CRM-020` | Guardrail AS-A-03 được kiểm khi lưu Draft và khi Publish. | 12 |
| `BR-CRM-021` | Mọi `FieldCode` trong requirement, key field và popup phải tồn tại trong allowlist trường tĩnh (§11.3) hoặc trong form version gắn với pipeline version. | 12, 13 |
| `BR-CRM-022` | Version đã Publish là bất biến. Opportunity giữ `PipelineVersionId` lúc tạo cho đến khi được chuyển dữ liệu tường minh. | 12 |
| `BR-CRM-023` | `StageCode` của stage đã từng Publish không được dùng lại cho stage có nghĩa khác trong version sau (đổi nghĩa phải đổi mã), để báo cáo xuyên version không sai. | 12 |
| `BR-CRM-024` | Opportunity không đổi pipeline. Đổi chương trình/nước = đóng Lost lý do `REROUTED` + opportunity mới có `OriginOpportunityId`. | 12, 13 |
| `BR-CRM-025` | Chuyển stage bị từ chối vì bất kỳ lý do gì thì không thay đổi dữ liệu nào (kế thừa bất biến FND-03). | 13 |
| `BR-CRM-026` | Exit requirement chỉ đánh giá khi chuyển tới stage có `DisplayOrder` lớn hơn hoặc tới Won; không đánh giá khi tới Lost hoặc lùi. | 13 |
| `BR-CRM-027` | Vượt gate cần `crm.stage.override`, lý do ≥ 20 ký tự, và luôn được ghi audit; thẻ mang huy hiệu đến khi đạt đủ điều kiện. | 13 |
| `BR-CRM-028` | Chuyển sang Lost luôn bắt buộc lý do thuộc danh mục của pipeline (hoặc dùng chung) và comment. | 13 |
| `BR-CRM-029` | Saved view chia sẻ chỉ chia sẻ cấu hình; dữ liệu luôn lọc theo scope GBAC của người xem. | 26 |
| `BR-CRM-030` | Trùng lặp lead được quyết định bởi rule `Party_DuplicateRules` theo ngữ cảnh và pháp nhân; giá trị mặc định tái hiện BR-CRM-001 (số điện thoại, cùng BU, 60 ngày). Cùng số ở BU khác tạo lead riêng có liên kết. | 34 |
| `BR-CRM-031` | Mỗi lead có đúng 1 participant `IsStudent` và đúng 1 `IsPrimaryContact`; tên học sinh được để trống khi tạo lead nhưng bắt buộc trước Won. | 23 |
| `BR-CRM-032` | Khi Won, mọi participant có vai trò học sinh, giám hộ hoặc chi trả phải được hiện thực hóa thành Party (tạo mới hoặc dùng Party có sẵn qua quyết định trùng lặp). | 23 |
| `BR-CRM-033` | Sự kiện consent là append-only. `Unknown` không bao giờ được coi là đồng ý. Học sinh dưới ngưỡng tuổi của pháp nhân cần người giám hộ cho mục đích yêu cầu đồng ý rõ ràng. | 22 |

---

## 8. PHÂN QUYỀN & ĐĂNG KÝ REGISTRY

### 8.1. Quyền mới
| Permission | Mô tả | Rủi ro |
|---|---|:-:|
| `crm.program.view` | Xem chương trình, kỳ nhập học | Internal |
| `crm.program.manage` | Tạo/sửa chương trình (Global), kỳ nhập học (BU) | Confidential |
| `crm.pipeline.view` | Xem cấu hình pipeline | Internal |
| `crm.pipeline.configure` | Tạo/sửa Draft, gửi duyệt, chuyển dữ liệu version (scope BU) | Confidential |
| `crm.pipeline.publish` | Xuất bản / từ chối / ngừng pipeline | Restricted |
| `crm.opportunity.win` | Chuyển cơ hội sang stage Won | Confidential |
| `crm.stage.override` | Vượt điều kiện stage có lý do | Restricted |
| `crm.checklist.manage` | Quản lý template checklist | Confidential |
| `crm.view.share` | Chia sẻ view cho chi nhánh/khối | Internal |
| `crm.view.share.global` | Chia sẻ view toàn hệ thống | Confidential |
| `crm.lead.merge` | Hợp nhất lead | Confidential |
| `crm.duplicate.override` | Vượt rule trùng lặp `Block` | Restricted |
| `crm.consent.view` | Xem trạng thái và lịch sử đồng ý | Confidential |
| `crm.consent.manage` | Ghi nhận đồng ý/rút lại thay khách | Confidential |
| `privacy.consent.admin` | Quản lý mục đích, thông báo bảo mật | Restricted |
| `privacy.consent.export` | Xuất bằng chứng đồng ý của một chủ thể | Restricted |

### 8.2. Ma trận vai trò (bổ sung cho [CRM_PERMISSION_MATRIX.md](CRM_PERMISSION_MATRIX.md))
| Quyền | AdminGroup | Admin CRM trung tâm | Admin BU | SalesDirector | SalesManager | SalesStaff | MarketingStaff | DPO / Pháp chế |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `crm.program.view` | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | |
| `crm.program.manage` | ✔ | ✔ (Global) | ✔ (kỳ, BU) | | | | | |
| `crm.pipeline.view` | ✔ | ✔ | ✔ | ✔ | ✔ | | | |
| `crm.pipeline.configure` | ✔ | ✔ | ✔ (BU) | | | | | |
| `crm.pipeline.publish` | ✔ | ✔ | | | | | | |
| `crm.opportunity.win` | ✔ | | | ✔ | ✔ | ✔ (của mình) | | |
| `crm.stage.override` | ✔ | | | ✔ | ✔ | | | |
| `crm.checklist.manage` | ✔ | ✔ | ✔ (BU) | | | | | |
| `crm.view.share` | ✔ | ✔ | ✔ | ✔ | ✔ | | ✔ | |
| `crm.view.share.global` | ✔ | ✔ | | | | | | |
| `crm.lead.merge` | ✔ | | | ✔ | ✔ | | | |
| `crm.duplicate.override` | ✔ | | | ✔ | | | | |
| `crm.consent.view` | ✔ | | | ✔ | ✔ | ✔ | ✔ | ✔ |
| `crm.consent.manage` | ✔ | | | ✔ | ✔ | ✔ | | ✔ |
| `privacy.consent.admin` | ✔ | | | | | | | ✔ |
| `privacy.consent.export` | ✔ | | | | | | | ✔ |

"Admin CRM trung tâm", "Admin BU" và "DPO / Pháp chế" là **nhóm mới** cần PO xác nhận người giữ (TBD-CRM-11).

### 8.3. Feature Registry (FND-04)
Đăng ký dưới module `CRM` (theo quy ước mã feature hiện có, đã seed ở migration `0071`): `crm.programs.catalog`, `crm.pipelines.designer`, `crm.pipelines.gating`, `crm.views.saved`, `crm.leads.household`, `crm.leads.merge`, `crm.consent.ledger`. Đăng ký module mới `PRIVACY` (platform, không phụ thuộc CRM; CRM phụ thuộc PRIVACY) với feature `privacy.consent`. Ánh xạ action → permission qua `System_FeatureActionPermissions`.

---

## 9. SỰ KIỆN (OUTBOX)

Bổ sung vào [WORKFLOW_EVENT_MAPPING.md](../04_CROSS_DOMAIN/WORKFLOW_EVENT_MAPPING.md).

| Event | Phát khi | Payload chính | Người dùng ở Phase A | Người dùng dự kiến (Phase B+) |
|---|---|---|---|---|
| `CrmPipelinePublished` | Publish version | `pipelineId`, `versionId`, `versionNo`, `businessUnitId` | Xóa cache cấu hình | Automation nạp lại rule |
| `CrmOpportunityCreated` | Tạo opportunity | `opportunityId`, `pipelineId`, `versionId`, `programId`, `intakeId`, `ownerUserId`, `branchId` | — | SLA, notification |
| `CrmOpportunityStageChanged` | Chuyển stage thành công | `opportunityId`, `fromStage`, `toStage`, `fromCategory`, `toCategory`, `actorUserId`, `wfHistoryId`, `gateOverridden` | — | SLA reset, automation `StageEntered/Exited`, notification `NTF-CRM-07` |
| `CrmOpportunityWon` | Vào stage Won | `opportunityId`, `studentPartyId`, `programId`, `intakeId`, `estimatedValue` | Hiện thực hóa Party | Handoff hợp đồng BUS-02, hồ sơ du học |
| `CrmStageGateOverridden` | Vượt gate | `opportunityId`, `stage`, `failedRequirements[]`, `reason` | — | Notification cho trưởng nhóm |
| `CrmLeadMerged` | Hợp nhất | `survivorId`, `mergedIds[]` | — | Gỡ trùng trong segment/sequence |
| `CrmParticipantAdded` / `CrmPartiesRealized` | Household | `leadId`, `participantId` / `partyIds[]` | — | Đồng bộ Party 360 |
| `CrmIntakeStatusChanged` | Đổi trạng thái kỳ | `intakeId`, `from`, `to` | — | Nhắc hạn, đóng opportunity quá hạn |
| `ConsentGranted` / `ConsentWithdrawn` / `ConsentDenied` | Sự kiện consent | `contactPointId`, `purposeCode`, `channel`, `brandCode`, `eventId` | Cập nhật `ConsentSummary` | Communication Hub, segment |

---

## 10. CHANGE REQUEST VÀO NỀN TẢNG

| Mã | Nền tảng | Nội dung | Lý do | Ưu tiên | Trạng thái (2026-11-27) |
|---|---|---|---|:-:|---|
| `CR-FND03-01` | FND-03 | Biến thể **không tự lưu** `PrepareStartAsync` / `PrepareActionAsync` (trả `WorkflowPreparedStep`); `StartAsync` / `ExecuteActionAsync` giữ nguyên hành vi, nay gọi Prepare rồi lưu. Prepare thất bại thì DbContext không bị workflow thay đổi. | `ExecuteActionAsync` gọi `SaveChangesAsync` bên trong; CRM cần field, checklist, bản chiếu opportunity và history cùng một transaction (BR-CRM-025). | Chặn | **Xong (A0)** |
| `CR-FND03-02` | FND-03 | API **chuyển instance sang version mới** của cùng definition: kiểm stage map, cập nhật `DefinitionVersion` + `CurrentState`, ghi `Wf_History (Action = MIGRATE_VERSION)`. | FEAT-12 A2 | Cao | **Xong (A5)** — `IWorkflowExecutionService.PrepareMigrateVersionAsync`; trạng thái đích phải là trạng thái chưa kết thúc |
| `CR-FND03-03` | FND-03 | `ExecuteWorkflowActionRequest.HistoryPayloadJson`: ghi vào `Wf_History.PayloadJson` mà không ghi đè `Wf_Instances.PayloadJson`. | Lưu kết quả gate, override | Cao | **Xong (A0)** (chưa làm `actionLabel`; nhãn lấy từ tên stage) |
| `CR-FND03-04` | FND-03 | **Sửa lỗi versioning** phát hiện khi làm A0: engine cũ luôn chạy theo `Wf_Definitions.DefinitionJson` mới nhất, bỏ qua phiên bản instance đã ghim. Nay `PrepareAction` / `GetAvailableTransitions` dùng `Wf_DefinitionVersions` đúng `DefinitionVersion` của instance (định nghĩa legacy chưa có bản ghi version vẫn dùng header như cũ). `StartWorkflowRequest.DefinitionVersion` cho phép ghim phiên bản cụ thể. Thêm `IWorkflowDefinitionService.PublishVersionAsync` (tạo version bất biến v(n+1); định nghĩa legacy được chụp lại thành bản ghi version trước). | BR-CRM-022 (opportunity giữ version cũ) không thể đúng nếu engine đọc JSON mới nhất. | Chặn | **Xong (A0)** |
| `CR-FORM-01` | SYS-FORM | Surface mới `RECORD_PAGE`, `KANBAN_CARD` (tối đa 4 trường), `STAGE_POPUP`, kiểm khi Publish (`INVALID_SURFACE`, `FORM_PLACEMENT_LIMIT`); `SaveCustomValuesByFormCodeAsync(formCode, …, autoSave)` vì runtime cũ tìm biểu mẫu theo `TargetType` duy nhất, không chạy được khi mỗi pipeline có layout riêng cùng `TargetType = CrmOpportunity`. TargetType là chuỗi tự do nên không cần đăng ký. | FEAT-13, FEAT-26 | Chặn | **Xong (A0)** (API "render theo danh sách `fieldCode`" để A3 khi làm popup) |
| `CR-PARTY-01` | Party duplicate rules | `AppliesTo` mới `CRM_LEAD_INGEST`, `CRM_LEAD_CREATE`, `CRM_PARTICIPANT`, `CRM_CONVERT`; `SearchIn` mới `CrmLead`; cửa sổ thời gian trong `Criteria` (`Phone@60d`); quyết định mới `MergeInto`, `LinkTouchpoint`, `LinkOtherBU`; bộ tìm kiếm phải lọc theo BU. | FEAT-34 | Chặn | **Xong (A4)** — thêm nhóm `CrmLeadOtherBU` và quyết định `FlagPossibleDuplicate`; xem §13.5 |
| `CR-SYS-01` | Platform | Bảng `System_SavedViews` + API `/api/v1/system/saved-views` dùng chung, cùng schema `ConfigJson` với `Std_UserWorkspaceViews`. Workspace phải đăng ký trong `SavedViewWorkspaces` (hiện có `CRM_LEADS`, `CRM_OPPORTUNITIES`). | FEAT-26 | Cao | **Xong (A0)** |
| `CR-PRV-01` | Platform (mới) | Module `PRIVACY`: `Prv_*` (§5.1 E), API check, quyền DB chỉ INSERT/SELECT trên `Prv_ConsentEvents`. | FEAT-22 | Chặn | **Xong (A5)** — chỉ ghi thêm bằng trigger `TR_Prv_ConsentEvents_AppendOnly` + DENY UPDATE/DELETE cho `public`; xem §13.6 |

---

## 11. DỮ LIỆU KHỞI TẠO & CHUYỂN ĐỔI

### 11.1. Pipeline mẫu (seed ở trạng thái `Draft` để BU rà rồi tự Publish)

**`CRM_DEFAULT` — tái hiện v1 (Published sẵn, dùng làm form/stage mặc định):** `DISCOVERY` (10%) → `VALUE_PROPOSITION` (25%) → `PROPOSAL_SENT` (50%) → `NEGOTIATION` (75%) → `CONTRACT_SIGNED` (Won) / `CLOSED_LOST` (Lost). Nếu có dữ liệu `Crm_Opportunities` cũ: ánh xạ `Discovery→DISCOVERY`, `ValueProposition→VALUE_PROPOSITION`, `ProposalSent→PROPOSAL_SENT`, `Negotiation→NEGOTIATION`, `ClosedWon→CONTRACT_SIGNED`, `ClosedLost→CLOSED_LOST`, tạo `Wf_Instance` tương ứng, history `Action = MIGRATE_V1`.

**`KR_D41_B2C` (BU Du học & Việc làm Hàn Quốc):**
| Stage | Category | % | Gate tiêu biểu |
|---|---|:-:|---|
| `SURVEY` Khảo sát nhu cầu | Open (initial) | 10 | Exit: `RequiredActivity` ≥ 1 cuộc gọi `Connected` |
| `ROADMAP` Tư vấn lộ trình & chọn trường | Open | 25 | Entry: `RequiredParticipant Parent` |
| `ELIGIBILITY` Kiểm tra điều kiện | Open | 40 | Entry: `RequiredField GPA_THPT`, `GRADUATION_YEAR`, `ABSENT_DAYS_THPT`; `Checklist KR_PRE_ELIGIBILITY` (học bạ, CCCD học sinh, CCCD phụ huynh) |
| `QUOTE` Báo giá | Open | 55 | Entry: `IntakeOpen`; `RequiredParticipant Payer`; `RequiredField EstimatedValue` |
| `NEGOTIATION` Đàm phán | Open | 75 | — |
| `ON_HOLD` Tạm dừng | OnHold | 20 | — |
| `CONTRACT_SIGNED` Đã ký hợp đồng | Won | 100 | Entry: `ConsentGranted SHARE_WITH_PARTNER_INSTITUTION`; tên học sinh |
| `LOST` Thất bại | Lost | 0 | Lý do Lost |

**`DE_AUSB_B2C` (BU Du học nghề Đức):** `SURVEY` → `LANGUAGE_ASSESSMENT` → `ENROLLED_GERMAN_COURSE` → `B1_ACHIEVED` (Entry: `Checklist DE_B1_CERT`) → `EMPLOYER_MATCHING` → `QUOTE` → `CONTRACT_SIGNED` (Won) / `LOST`.

**`PARTNER_AGENT_B2B`:** `PROSPECTING` → `DUE_DILIGENCE` (Entry: `Checklist PARTNER_KYC`) → `COMMISSION_NEGOTIATION` → `AGREEMENT_SIGNED` (Won) / `LOST`. Ghi chú: object vẫn là Opportunity nhưng participant là đại diện tổ chức; quản lý đối tác đầy đủ là FEAT-24 (Phase D).

`GPA_THPT`, `GRADUATION_YEAR`, `ABSENT_DAYS_THPT` là custom field SYS-FORM của form `CRM_OPP_KR_D41_B2C` và **dùng cùng `fieldCode` với hồ sơ học viên** nếu đã có ở `STUDENT_PROFILE`, để handoff không phải ánh xạ (TBD-CRM-12).

### 11.2. Danh mục dùng chung mới
`CRM_LOST_REASON` (thêm `REROUTED`, `VISA_REFUSED_PRIOR`, `FINANCE_INSUFFICIENT`, `CHOSE_COMPETITOR`, `NO_RESPONSE`, `PLAN_POSTPONED`), `CRM_ACTIVITY_TYPE` (`Call`, `Meeting`, `Zalo`, `Email`, `Seminar`), `CRM_ACTIVITY_OUTCOME` (`Connected`, `NoAnswer`, `WrongNumber`, `Completed`, `NoShow`), `PRIVACY_CAPTURE_METHOD`. Chương trình seed: `KR_D41`, `KR_D22`, `KR_E7`, `DE_AUSB`, `JP_LANG`, `JP_TKG`, `LANG_KR`, `LANG_DE`, `LANG_JP` (PO duyệt danh sách, TBD-CRM-13).

### 11.3. Allowlist trường tĩnh dùng được trong gate
Opportunity: `EstimatedValue`, `ExpectedClosingDate`, `IntakeId`, `ProgramId`, `OwningBranchId`, `BrandCode`. Lead/participant học sinh: `FullName`, `DateOfBirth`, `PhoneE164`, `Email`. Thêm trường tĩnh mới vào allowlist là thay đổi code (có review).

---

## 12. MÀN HÌNH

| Mã | Màn hình | Nội dung chính | Feature |
|---|---|---|---|
| `SCR-CRM-04` (nâng cấp) | Opportunity Board | Pipeline switcher, kanban theo stage cấu hình, saved views, card fields, kéo thả có gate | 12, 13, 26 |
| `SCR-CRM-06` | Danh sách Pipeline | Theo BU; trạng thái; version đang chạy; số opportunity mở; tab "Chờ xuất bản" có diff | 12 |
| `SCR-CRM-07` | Pipeline Designer | Trái: danh sách stage kéo sắp xếp (màu, category, %). Giữa: chi tiết stage đang chọn — guidance (markdown preview), key fields, Entry/Exit requirements (thêm bằng wizard theo loại). Phải: ở `Strict` là ma trận transition From × To (tick ô); nút Kiểm tra / Xem trước / Simulator / Gửi duyệt. Thanh trên: version, trạng thái, so sánh version. | 12, 13 |
| `SCR-CRM-08` | Chương trình & Kỳ nhập học | Danh sách chương trình; timeline kỳ; sản phẩm liên kết | 28 |
| `SCR-CRM-09` | Record Opportunity / Lead | Header + **Path bar** (stage, key fields, guidance); trái: thông tin (form SYS-FORM `RECORD_PAGE`) + tab "Gia đình"; giữa: timeline (Phase A: nhật ký tư vấn, chuyển stage, checklist, consent, hợp nhất); phải: checklist, panel "Đồng ý liên lạc", lead liên kết khác BU | 13, 22, 23 |
| `SCR-CRM-09P` | Stage Popup | Requirement chưa đạt nhóm theo loại; field render SYS-FORM; checklist; lý do Lost; comment; nút vượt điều kiện (nếu có quyền) | 13 |
| `SCR-CRM-10` | Hợp nhất Lead | So sánh 2–3 cột, chọn giá trị từng trường, tóm tắt dữ liệu sẽ chuyển, lý do | 34 |
| `SCR-CRM-11` | Quản trị Consent | Mục đích, thông báo bảo mật có version, báo cáo đối soát | 22 |
| `SCR-CRM-12` | Checklist Templates | Danh sách template, item, mã tài liệu, cho phép miễn | 13 |

Quy chuẩn UI theo [07_UI_UX_STANDARDS.md](../../07_UI_UX_STANDARDS.md). Mọi màn cấu hình có trạng thái rỗng hướng dẫn ("Chưa có pipeline nào — Tạo từ mẫu Du học Hàn").

---

## 13. KẾ HOẠCH TRIỂN KHAI ĐỀ XUẤT

Giả định sprint 2 tuần. Thứ tự đi theo phụ thuộc.

| Sprint | Hạng mục | Kết quả kiểm chứng được |
|---|---|---|
| **A0** | CR-FND03-01, CR-FND03-03, CR-FORM-01, CR-SYS-01; migration bảng §5.1 A, B, F và thay đổi §5.2; quyền §8 | Test tích hợp: transition + lưu field trong 1 transaction, rollback khi gate fail |
| **A1** | FEAT-28 (chương trình, kỳ); lõi v1: tạo lead tay + API ingest, nhật ký tư vấn cơ bản, gán tay | Tạo lead, ghi cuộc gọi, chọn chương trình/kỳ |
| **A2** | FEAT-12 (designer, validator, compiler, publish, diff) + seed `CRM_DEFAULT`, `KR_D41_B2C` | Publish pipeline, Wf definition sinh đúng |
| **A3** | FEAT-13 (gate evaluator, popup, override, checklist) + convert lead → opportunity | AC FEAT-13 |
| **A4** | FEAT-26 (board, list, saved views) + CR-PARTY-01 + FEAT-34 (rule CRM, ingest dedup, hợp nhất) | AC FEAT-26, FEAT-34 |
| **A5** | CR-PRV-01 + FEAT-22; FEAT-23 (participant, hiện thực hóa Party khi Won); CR-FND03-02 (chuyển version) | AC FEAT-22, FEAT-23; UAT 3 pipeline (tiêu chí A-1..A-6) |

### 13.1. Trạng thái Sprint A0 (2026-11-27)

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| CR-FND03-01, 03, 04 | Xong | `WorkflowExecutionService` (Prepare*), `WorkflowDefinitionService`; test `WorkflowVersioningAndUnitOfWorkTests` (11 test) |
| CR-FORM-01 | Xong | `FormSurfaces`, `SystemFormRuntimeService.SaveCustomValuesByFormCodeAsync`; test `SystemFormCrmSurfaceTests` (7 test) |
| CR-SYS-01 | Xong | `SavedView`, `SavedViewService`, `SavedViewsController`; test `SavedViewServiceTests` (11 test) |
| Migration `20261127_0071_CrmPhaseA0ConfigurationFoundation.sql` | Chạy thử trên DB trống mới (72 migration thành công, chạy lại `0071` không lỗi), rồi **đã áp vào `ShdOneErpDb` ngày 2026-11-27** cùng 8 migration `0063`–`0070` còn tồn. | `__DbMigrationHistory`; `SchemaDriftGuardTests` đạt |
| Toàn bộ test backend | 921/922 đạt; 1 lỗi đã biết: `GeographyApiWiringTests` (đọc file nguồn theo đường dẫn tương đối, lỗi khi build ra thư mục artifacts riêng) | — |

Ghi chú còn lại sang A1+: tiêu chí "transition + lưu field trong 1 transaction, rollback khi gate fail" mới kiểm ở mức đơn vị (workflow và form riêng rẽ, mỗi phần không tự lưu); kiểm tích hợp đầy đủ khi có service chuyển stage CRM ở A3.

### 13.2. Trạng thái Sprint A1 (2026-11-30)

**Quyết định thiết kế phát sinh khi làm A1 (bổ sung cho §2, §8):**
| Mã | Quyết định | Lý do |
|---|---|---|
| `AS-A-12` | Thêm quyền **`crm.lead.own`**: làm việc (xem, sửa, ghi nhật ký, đổi trạng thái) với lead đang giao cho chính mình, không cần grant theo phạm vi. Tư vấn viên nhận `crm.lead.own` + `crm.lead.create`; trưởng nhóm nhận `crm.lead.view/edit/assign` theo phạm vi. | GBAC chỉ có scope Global / LegalEntity / BusinessUnit / Branch, không có "Self" mà ma trận quyền CRM v1 giả định cho `SalesStaff`. |
| `AS-A-13` | Workflow hệ thống `CRM_LEAD_LIFECYCLE` **không gắn `RequiredPermission`** ở transition; CRM service là cổng phân quyền. | Engine FND-03 kiểm quyền theo phạm vi LE/BU, không biết khái niệm "lead của mình". |
| `AS-A-14` | Lead tạo tay mặc định **giao cho người tạo** (trừ khi chọn "để trống"); giao cho người khác cần `crm.lead.assign`. Người nhận phải có `crm.lead.own` hoặc `crm.lead.edit` trong phạm vi lead. | Tư vấn viên tự nhập khách của mình là luồng phổ biến nhất. |
| `AS-A-15` | Ghi nhật ký có kết quả "nói chuyện được" (`Connected_*`, gặp mặt, Zoom) lần đầu tự chuyển `Assigned → Contacted`. Lead chưa giao không ghi nhật ký được (`LEAD_NOT_ASSIGNED`). | CRM_STATE_MACHINES §1.2 (`LOG_CONTACT`). |
| `AS-A-16` | Trùng lặp ở A1 là quy tắc v1 viết cứng (cùng số E.164, cùng khối, lead còn mở, tương tác ≤ 60 ngày): tạo tay → chặn `DUPLICATE_LEAD` (409, báo mã lead và người phụ trách); ingest → ghi touchpoint vào lead cũ. Cùng số nhưng lead cũ đã đóng/quá hạn → lead mới `IsRecycled` trỏ `OriginalLeadId`. Thay bằng `Party_DuplicateRules` ở A4. | Giữ hành vi BR-CRM-001 cho tới FEAT-34. |
| `AS-A-17` | Ingest (`POST /crm/leads/ingest`) tạm yêu cầu người dùng đăng nhập có `crm.lead.create`; webhook công khai bằng API key để sau (TBD-CRM-01). | Chưa có cơ chế khóa API cho nguồn ngoài. |

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| FEAT-28 Chương trình & kỳ nhập học | Xong (backend): CRUD chương trình, kỳ (mã tự sinh `<Program>_<YYYY>_<MM>`, kỳ chọn từ `STUDENT_INTAKE_TERM`), chuyển trạng thái Planned → Open → Closed → Archived (cho mở lại Closed → Open), job tự đóng kỳ quá hạn nộp đơn (BR-CRM-017) | `CrmProgramService`, `CrmIntakeAutoCloseHostedService`, `CrmProgramsController` |
| Lõi lead v1 | Xong (backend): tạo tay, ingest, sửa, giao, hành động QUALIFY / DISQUALIFY / MARK_LOST / RECYCLE, nhật ký tư vấn, che số điện thoại (BR-CRM-015), danh sách/chi tiết qua SP lọc phạm vi | `CrmLeadService`, `CrmLeadReadService`, `CrmLeadsController`, `fn_Crm_VisibleLeads` |
| Migration `20261130_0079_CrmPhaseA1LeadCore.sql` | Chạy trên DB trống mới: 80/80 migration thành công; SP gọi thử trả đúng. **Đã áp riêng vào `ShdOneErpDb` ngày 2026-12-01** bằng `apply-migration-manual.ps1` (không chạy runner để tránh áp các migration `0080`–`0083` của luồng khác đang làm dở). Số `0072` ban đầu trùng migration HRM nên đổi thành `0079`. | `__DbMigrationHistory`; `SchemaDriftGuardTests` đạt |
| Test | `CrmPhaseA1Tests` 41/41; toàn bộ backend 1098/1099 (lỗi còn lại: `GeographyApiWiringTests` đọc file nguồn theo đường dẫn tương đối, hỏng khi build ra thư mục artifacts riêng); frontend `tsc` 0 lỗi phần CRM, vitest CRM 18/18 | — |
| Frontend | Xong: `/crm/leads` (DataGrid chung, lọc Tất cả / Của tôi / Chưa giao), `/crm/leads/:id` (thông tin, ghi nhật ký, giao, hành động vòng đời, điểm chạm, lịch sử), `/crm/admin/programs` (chương trình + kỳ nhập học); nhóm menu "CRM" | — |
| Kiểm tra trên app thật (2026-12-01, API bản mới cổng 3197 + frontend cổng 3116, tài khoản admin) | Đạt: tạo chương trình `KR_D41`, tạo kỳ (mã tự sinh `KR_D41_2027_03`), mở tuyển; tạo lead phụ huynh → tự giao cho người tạo; ghi cuộc gọi "Liên hệ được — quan tâm" → `Assigned → Contacted`; "Đánh dấu mất" bắt buộc lý do + ghi chú → `Lost`, chỉ còn nút "Tái chăm sóc"; danh sách hiển thị lead. **Chưa kiểm tra bằng tài khoản tư vấn viên chỉ có `crm.lead.own`** (tạo tài khoản test bị chặn quyền) và chưa kiểm tra 4 kích thước màn hình / chế độ tối. | Dữ liệu thử: lead `LD-202611-00002` "Lead kiểm thử A1", chương trình `KR_D41`, kỳ `KR_D41_2027_03` |

Lỗi phát hiện khi chạy trên app thật và đã sửa (test InMemory không bắt được):
1. Sinh mã lead lỗi 500: EF bọc `SELECT NEXT VALUE FOR` thành subquery, SQL Server cấm (lỗi 11719) → gọi ADO.NET trực tiếp, dùng chung transaction của DbContext.
2. Tạo lead lỗi FK `FK_Crm_LeadTouchpoints_Lead`: EF không biết thứ tự INSERT vì chưa khai báo quan hệ → khai báo quan hệ lead ↔ touchpoint / nhật ký / instance workflow / chương trình / lý do Lost, intake ↔ chương trình.
3. Mã lead lấy tháng theo UTC → theo giờ Việt Nam (mã `LD-202611-00002` tạo trước khi sửa vẫn mang tháng 11).
4. Dòng lịch sử đầu hiện "Submit — Khởi tạo và gửi quy trình phê duyệt" → thêm `StartWorkflowRequest.InitialComment`; CRM ghi "Tạo lead thủ công" / "Tiếp nhận lead từ form / API", UI hiển thị "Tạo lead".
5. Nút "Chuyển giao" hiện trên lead đã đóng → `Capabilities.CanAssign = false` khi Lost / Disqualified / Converted.

Ngoài phạm vi CRM: `StudentGridEditor.tsx`, `StudentBulkModals.tsx`, `StudentImportWizardModal.tsx` (đang được luồng "Chuẩn hóa UI/UX Hồ sơ học viên" sửa) import `@/components/common/datagrid` — trên Windows đường dẫn này khớp nhầm file `DataGrid.tsx` và làm trắng toàn bộ app; đã đổi thành `.../datagrid/index` như các file khác (PO đồng ý).

### 13.3. Trạng thái Sprint A2 (2026-12-01)

**Quyết định thiết kế phát sinh khi làm A2:**
| Mã | Quyết định | Lý do |
|---|---|---|
| `AS-A-18` | Workflow biên dịch từ pipeline **không gắn `requiredPermission`** (khác §6.2 bảng biên dịch). CRM service kiểm quyền chuyển stage ở A3 (`crm.opportunity.edit` / `.win` / `.close` theo phạm vi, hoặc quyền "cơ hội của mình"). | Giống `AS-A-13`: engine chỉ hiểu quyền theo phạm vi, không hiểu "cơ hội được giao cho mình". |
| `AS-A-19` | **Không seed pipeline bằng migration.** Thay bằng "Tạo từ mẫu": `STARTER`, `CRM_DEFAULT` (6 bước v1), `KR_D41_B2C`, `DE_AUSB_B2C`, `PARTNER_AGENT_B2B` (§11.1). A2 vì vậy không cần migration. | Seed SQL phải gắn cứng mã khối, mà mã khối production chưa chốt (DEC-04); mẫu cho phép admin khối tự chọn. |
| `AS-A-20` | **Lưu nháp cho phép cấu hình chưa hoàn chỉnh** (chưa có Won/Lost, chưa có stage khởi đầu, trường chưa có trong biểu mẫu…), chỉ chặn lỗi vi phạm ràng buộc DB (mã trùng/sai mẫu, xác suất sai loại, 2 stage khởi đầu…). Kiểm tra đầy đủ BR-CRM-018..023 khi **gửi duyệt** và **xuất bản**. | Người soạn cần lưu dở dang khi thiết kế. |
| `AS-A-21` | Từ chối bản chờ xuất bản **bắt buộc lý do**; lý do lưu vào ghi chú phiên bản. Chỉ xóa được bản nháp khi pipeline đã từng xuất bản (không xóa v1 duy nhất). | Người soạn cần biết sửa gì; tránh pipeline không còn phiên bản nào. |

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| FEAT-12 backend | Xong: tạo pipeline (từ mẫu), sửa thông tin, bản nháp sao chép từ bản đang chạy, lưu cả tài liệu phiên bản (stage / điều kiện / bước chuyển), kiểm tra, gửi duyệt, từ chối, xuất bản (biên dịch sang `Wf_DefinitionVersions` cùng transaction, bản cũ → Superseded), diff, guardrail 10 pipeline Active/khối | `CrmPipelineService`, `CrmPipelineValidator`, `CrmPipelineCompiler`, `CrmPipelineTemplates`, `CrmPipelineDiff`, `CrmPipelinesController` |
| Cấu hình điều kiện stage (dữ liệu của FEAT-13) | Lưu và kiểm tra được 6 loại điều kiện; **chưa đánh giá điều kiện khi chuyển stage** (A3) | — |
| Test | `CrmPhaseA2PipelineTests` 27/27; toàn bộ backend 1125/1126 (lỗi còn lại: `GeographyApiWiringTests` do đường dẫn build) | — |
| Frontend | Xong: `/crm/admin/pipelines` (danh sách, tạo từ mẫu), `/crm/admin/pipelines/:id/versions/:versionId` (Designer: danh sách stage kéo thả, sửa stage, điều kiện theo stage, ma trận bước chuyển ở chế độ Strict, kiểm tra, gửi duyệt / từ chối / xuất bản, tạo bản nháp mới, xóa nháp, diff); `tsc` 0 lỗi, vitest CRM 44/44 | — |
| Kiểm tra trên app thật (2026-12-01, tài khoản admin) | Đạt: tạo pipeline `KR_D41_B2C` từ mẫu (8 stage, 6 điều kiện) → gửi duyệt (có ghi chú) → xuất bản (tạo `Wf_Definitions CRM_PL_KR_D41_B2C` + version, pipeline Active) → tạo bản nháp v2 → lưu nháp (DB vẫn đủ 8 stage / 6 điều kiện mỗi phiên bản). Sửa 1 lỗi giao diện: bản nháp sửa được vẫn hiện "Bạn không có quyền sửa bản nháp này". **Chưa kiểm tra:** chế độ Strict, diff và từ chối trên giao diện (đã có test backend); khung trình duyệt chỉ rộng ~660px nên chưa xem bố cục desktop / chế độ tối. | Dữ liệu thử: pipeline `KR_D41_B2C` (v1 Published, v2 Draft) |
| Chưa làm trong A2 | Simulator (cần bộ đánh giá điều kiện của A3); chuyển cơ hội sang phiên bản mới (CR-FND03-02, A5); ngừng pipeline (cần entity cơ hội, A3) | — |

Lỗi phát hiện khi viết test và đã sửa: bản ghi con (stage/điều kiện/bước chuyển) có khóa Guid sinh sẵn, khi gắn vào collection của một phiên bản đang được track thì EF coi là bản ghi cũ (UPDATE) thay vì INSERT — trên SQL thật cũng sẽ lỗi. Đã `Add` tường minh.

### 13.4. Trạng thái Sprint A3 (2026-12-01)

**Quyết định thiết kế phát sinh khi làm A3:**
| Mã | Quyết định | Lý do |
|---|---|---|
| `AS-A-22` | Quyền với cơ hội: theo phạm vi (`crm.opportunity.view / edit / close / win`, `crm.stage.override`) **hoặc** cơ hội đang giao cho mình + `crm.lead.own`. Chốt thành công cơ hội của mình cần thêm `crm.opportunity.win` (ở bất kỳ phạm vi nào); vượt điều kiện luôn cần `crm.stage.override` theo phạm vi. | Cùng lý do `AS-A-12`: GBAC không có scope "Self". |
| `AS-A-23` | Điều kiện **RequiredParticipant** và **ConsentGranted** trả `Skipped` (không chặn) cho tới A5 (household, sổ đồng ý). Ngoại lệ: vai trò `Parent` đạt khi người để lại thông tin là phụ huynh. | Chưa có dữ liệu household / consent để đánh giá; chặn sẽ khóa cứng mẫu Du học Hàn. |
| `AS-A-24` | BR-CRM-016 áp ngầm: chuyển sang **Won** khi chương trình bắt buộc kỳ nhập học mà cơ hội chưa có kỳ → chặn, popup cho chọn kỳ. | Đặc tả yêu cầu kỳ trước Won kể cả khi pipeline quên khai báo điều kiện. |
| `AS-A-25` | Chọn pipeline khi chuyển lead: pipeline chỉ định → pipeline mặc định của chương trình → pipeline mặc định của khối (phục vụ chương trình) → pipeline duy nhất phục vụ chương trình; không xác định được thì báo `CRM_PIPELINE_REQUIRED`. Điều kiện Entry của stage khởi đầu **không** đánh giá khi chuyển lead. | Tránh chặn ngay lúc tạo cơ hội; stage khởi đầu là bước khảo sát. |
| `AS-A-26` | Sự kiện outbox riêng của CRM (`CrmOpportunityStageChanged`, `CrmOpportunityWon`, `CrmStageGateOverridden`) **chưa phát** ở A3; hiện chỉ có `WorkflowTransitionedDomainEvent` / `WorkflowCompletedDomainEvent` do workflow engine phát. Lịch sử chuyển stage (kết quả điều kiện, trường đã điền, vượt điều kiện) nằm trong `Wf_History.PayloadJson`. | Chưa có bên tiêu thụ (Phase B); thêm khi làm notification / SLA. |

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| Chuyển lead → cơ hội | Xong: lead Qualified → `Converted`, cơ hội vào stage khởi đầu của phiên bản pipeline đang chạy, workflow ghim đúng phiên bản; mã `OP-YYYYMM-NNNNN` | `CrmOpportunityService.ConvertLeadAsync` |
| FEAT-13 Stage gating | Xong (backend): xem trước điều kiện, chuyển stage có điều kiện, điền trường thiếu / tích checklist **trong cùng lần chuyển**, vượt điều kiện có lý do ≥ 20 ký tự + quyền, Lost bắt buộc lý do + ghi chú, Exit chỉ xét khi đi tiến, huy hiệu "Vượt điều kiện" | `CrmStageGateRules`, `CrmOpportunityService` |
| Checklist | Xong (backend): mẫu checklist có phiên bản (Draft → Published, tạo phiên bản mới), mục bắt buộc / cho miễn, cập nhật từng mục hoặc trong popup | `CrmChecklistTemplateService` |
| Simulator (hoãn từ A2) | Xong (backend): chạy thử điều kiện giữa hai stage với giá trị mẫu hoặc một cơ hội thật | `SimulateAsync` |
| Migration `20261201_0087_CrmPhaseA3OpportunityCode.sql` | Sequence mã cơ hội + index theo lead. Đã áp riêng vào `ShdOneErpDb` | `__DbMigrationHistory` |
| Test | `CrmPhaseA3GatingTests` 15/15; toàn bộ backend 1170/1172 (2 lỗi không thuộc CRM: `GeographyApiWiringTests` do đường dẫn build; `SchemaDriftGuardTests` vì bảng HRM của migration `0085` chưa áp) | — |
| Frontend | Xong: nút "Chuyển thành cơ hội" ở lead, trang cơ hội có Path bar + hướng dẫn stage + checklist + lịch sử, popup điều kiện (điền trường ngay trong popup, "Kiểm tra lại", vượt điều kiện, Lost có lý do + ghi chú), trang Mẫu checklist (Nháp → Xuất bản → Phiên bản mới), Simulator trong Designer. Vitest CRM 71/71 | `features/crm` |
| Kiểm thử trình duyệt (2026-12-01) | Đạt: chuyển `LD-202612-00003` → `OP-202612-00001` (pipeline `KR_D41_B2C` v1, kỳ `KR_D41_2027_03`); SURVEY → QUOTE bị chặn vì thiếu Giá trị dự kiến, nhập ngay trong popup rồi chuyển thành công; stage không có điều kiện chỉ hỏi xác nhận; popup Lost bắt buộc lý do + ghi chú; tạo + xuất bản mẫu `KR_D41_DOCS` v1; Simulator SURVEY → QUOTE báo đúng 3 điều kiện chặn. Chưa thử vượt điều kiện trên UI (mẫu KR_D41_B2C không có điều kiện cho phép vượt) — đã có test backend | — |
| Sửa sau kiểm thử | Lịch sử hiện mã thô `MOVE_QUOTE` → hiển thị "Chuyển giai đoạn" (`opportunityHistoryLabel`, nhận cả `WIN_` / `LOSE_`); thông báo điều kiện "Nhập trường EstimatedValue" → dùng nhãn ("Nhập Giá trị dự kiến", nhãn trường biểu mẫu với trường tùy biến); danh sách pipeline: tên pipeline thành nút mở Designer (click ô lưới chỉ chọn ô, không điều hướng) | `CrmGateFacts.FieldLabels` |

Việc dọn nhỏ: `0071` seed `FINANCE_INSUFFICIENT` trùng nghĩa với `FINANCIAL_INSUFFICIENT` đã có từ `0014` — tắt một mã ở migration sau.

### 13.5. Trạng thái Sprint A4 (2026-12-01)

**Quyết định thiết kế phát sinh khi làm A4:**
| Mã | Quyết định | Lý do |
|---|---|---|
| `AS-A-27` | Trùng lặp CRM dùng lại `Party_DuplicateRules` với hai nhóm tìm mới: `CrmLead` (lead **cùng khối, còn mở** New/Assigned/Contacted/Qualified) và `CrmLeadOtherBU` (lead khối khác, mọi trạng thái chưa hợp nhất). Tiêu chí trên lead chỉ có `Phone` (E.164) và `Email`; cửa sổ `@Nd` so với mốc tương tác gần nhất (hoặc ngày tạo). Lead cùng khối đã đóng / quá cửa sổ không phải trùng → lead mới là tái tiếp cận như A1. Khi DB **chưa có quy tắc CRM nào** thì dùng bộ mặc định trong code (`CrmDuplicateDefaults`, giống seed) để không thấp hơn hành vi v1. | Giữ BR-CRM-001 mà vẫn cấu hình được (AC "đổi sang Warn"). |
| `AS-A-28` | Quyết định khi tạo / nhập lead: Block cùng khối → ingest ghi touchpoint (`LinkTouchpoint`), tạo tay trả `409 DUPLICATE_LEAD`; người có quyền vượt của quy tắc (mặc định `crm.duplicate.override`) nhập lý do thì vẫn tạo (`OverrideBlock`). Warn cùng khối → tạo lead + liên kết `PossibleDuplicate` (quyết định mới `FlagPossibleDuplicate`). Khối khác → tạo lead + liên kết `SamePersonOtherBU` (`LinkOtherBU`). `Party_DuplicateDecisions` nhận `MatchedLeadId` / `ResultLeadId` (MatchedPartyId thành NULL). | CR-PARTY-01; truy vết được báo cáo nghi trùng. |
| `AS-A-29` | Hợp nhất: 2–3 lead cùng khối, cần `crm.lead.merge` ở phạm vi của **mọi** lead và lý do ≥ 5 ký tự. Chọn được: họ tên, SĐT, email, chương trình, ưu tiên, người liên hệ; **người phụ trách giữ theo lead giữ lại** (giao lại qua luồng giao lead để không lệch trạng thái workflow). Chuyển touchpoint, nhật ký tư vấn, cơ hội, liên kết; participant / consent = 0 cho tới A5. Lead bị hợp nhất: `MergedIntoLeadId` + xóa mềm, instance workflow giữ nguyên. Ghi `Crm_LeadMerges`, quyết định `MergeInto` (ngữ cảnh `CRM_LEAD_MERGE`), audit `CRM_LEAD_MERGE`; outbox `CrmLeadMerged` để sau như `AS-A-26`. | Giữ hợp nhất trong một lần lưu, không đụng máy trạng thái. |
| `AS-A-30` | Bộ lọc view là **danh sách điều kiện AND** có cấu trúc (của tôi, nhóm tôi = chi nhánh mình là thành viên nhóm quyền, người phụ trách, chi nhánh, chương trình, kỳ, ưu tiên, vượt điều kiện, ≥ N ngày ở stage, tạo trong N ngày, kỳ khai giảng trong N ngày, từ khóa). Builder OR một cấp để Phase B. Giá trị tương đối tính ở server theo người xem; dữ liệu luôn qua `fn_Crm_VisibleOpportunities` / `fn_Crm_VisibleLeads` nên view chia sẻ không mở rộng quyền (BR-CRM-029). | Đủ cho 4 view hệ thống và vai trò chính; OR hiếm dùng. |
| `AS-A-31` | Board: thẻ xếp theo **thời gian ở stage lâu nhất trước**; huy hiệu "Vượt điều kiện" = lần vào stage hiện tại dùng override (không đánh giá lại điều kiện trên board; trang cơ hội hiện trạng thái chính xác). Danh sách pipeline trên board liệt kê mọi pipeline đang chạy cho người có quyền xem cơ hội ở bất kỳ phạm vi — tên pipeline là cấu hình, thẻ vẫn lọc theo phạm vi. | Hiệu năng board (không đánh giá gate N thẻ). |
| `AS-A-32` | List: nhóm theo (stage, người phụ trách, kỳ, chi nhánh, chương trình) làm ở client trên trang đang tải; sửa nhanh trên dòng và bulk action (trừ hợp nhất lead) để Phase B. Route kiểm tra trùng là `POST /crm/leads/duplicates/check` (đặc tả ghi `duplicates:check`). | Giữ phạm vi A4. |

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| CR-PARTY-01 | Xong: ngữ cảnh / nhóm / quyết định mới, cửa sổ `Phone@60d`, ghi đè pháp nhân dùng chung engine HRM | `DuplicateCriteria.Parse`, `CrmDuplicateEvaluator` |
| FEAT-34 | Xong (backend): kiểm tra trùng khi tạo, ingest theo quy tắc, gợi ý trùng trên lead (che chi tiết lead khối khác), xem trước + hợp nhất | `CrmDuplicateService`, `CrmLeadService` |
| FEAT-26 | Xong (backend): board một pipeline (tổng / trọng số theo cột, cột "Phiên bản cũ", 4 trường `KANBAN_CARD`, tải thêm theo cột), list phân trang + cột trường tùy biến, lọc lead mở rộng, 7 view hệ thống | `CrmOpportunityViewService`, `sp_Crm_Opportunity_GetBoard/GetPaged` |
| Migration `20261201_0088_CrmPhaseA4ViewsAndDuplicates.sql` | Bảng `Crm_LeadMerges`, `Crm_LeadLinks`; mở rộng `Party_DuplicateDecisions`; seed 6 quy tắc CRM; SP board / list; SP lead mở rộng; view hệ thống | Đã áp riêng vào `ShdOneErpDb` (2026-12-01) |
| Test | `CrmPhaseA4Tests` 24/24; toàn bộ backend 1194/1196 (2 lỗi cũ không thuộc CRM: `GeographyApiWiringTests` do đường dẫn build, `SchemaDriftGuardTests` vì bảng HRM của migration `0085` chưa áp); Vitest CRM + quy tắc trùng 118/118 | — |
| Frontend | Xong: trang `/crm/opportunities` (Kanban kéo thả qua luồng FEAT-13, menu "Chuyển giai đoạn…" thay cho kéo thả, List + chọn cột / gom nhóm, bộ lọc AND, thanh view đã lưu); danh sách lead có view, bộ lọc mới, cột "Nghi trùng", chọn 2–3 dòng để hợp nhất; form tạo lead kiểm tra trùng trực tiếp (chặn / cảnh báo / khối khác, lý do vượt); thẻ "Trùng lặp & liên kết" + hộp thoại hợp nhất SCR-CRM-10; màn quy tắc trùng có nhóm CRM và "trong N ngày" | `features/crm`, `features/party-duplicates` |
| Kiểm thử trình duyệt (2026-12-01) | Đạt: board `KR_D41_B2C` đúng tổng / trọng số; chuyển `OP-202612-00001` Báo giá → Đàm phán qua menu và Đàm phán → Báo giá bằng kéo thả; thả vào "Đã ký hợp đồng" luôn hỏi xác nhận, Huỷ thì thẻ về chỗ cũ; List + view hệ thống ("Vượt điều kiện" 0 thẻ, "Cơ hội của tôi" mở Kanban); lưu view cá nhân; tạo `LD-202612-00004`, tạo lead cùng số → panel chặn, nhập lý do → tạo `LD-202612-00006` + liên kết nghi trùng; hợp nhất 00006 vào 00004 (DB: `Crm_LeadMerges`, quyết định `OverrideBlock` / `MergeInto`, liên kết tự trỏ đã xoá); màn quy tắc hiện 6 quy tắc CRM | — |
| Sửa sau kiểm thử | Lưu lead mới + liên kết trùng lỗi 500 (`FK_Crm_LeadLinks_Lead`, EF chèn liên kết trước lead) → khai báo quan hệ FK cho `CrmLeadLink` / `CrmLeadMerge`; kéo thẻ vào cột Thành công giờ luôn xác nhận; thanh công cụ lưới (lead, cơ hội, pipeline) bị nút của lưới đè lên ở màn ≤ 1280px → thanh công cụ trang không co, chip view ghim chỉ hiện từ màn 2xl | `CrmConfigurations`, `useBoardStageMove`, `CrmSavedViewsBar` |


### 13.6. Trạng thái Sprint A5 (2026-12-01)

**Quyết định thiết kế phát sinh khi làm A5:**
| Mã | Quyết định | Lý do |
|---|---|---|
| `AS-A-33` | `Crm_LeadParticipants` có thêm `IdNumber` (CCCD), xóa mềm `IsDeleted` và `MergedIntoParticipantId`. "Đúng 1 học sinh" có chỉ mục duy nhất ở DB; "đúng 1 liên hệ chính", tối đa 1 Bố / 1 Mẹ kiểm ở ứng dụng. Lead hiện có được điền gia đình từ người để lại thông tin (migration 0089). Liên hệ chính và hồ sơ lead đồng bộ hai chiều (họ tên, SĐT, email). | Quy tắc trùng `CRM_CONVERT_ID` cần CCCD; sự kiện đồng ý tham chiếu participant nên không xóa cứng. |
| `AS-A-34` | Trạng thái đồng ý của (mục đích, kênh, thương hiệu) = **sự kiện mới nhất** trong các dòng áp dụng (kênh khớp hoặc mọi kênh; thương hiệu khớp hoặc mọi thương hiệu). Không có dòng nào → `Unknown`, không được liên lạc. Rút lại "tất cả" = sự kiện với kênh và thương hiệu để trống. | Đáp ứng AC "rút lại có hiệu lực ngay" mà vẫn cho đồng ý lại theo từng kênh. |
| `AS-A-35` | Điểm liên lạc của lần ghi đồng ý = SĐT / email của chủ thể; học sinh chưa có thì dùng của người giám hộ / liên hệ chính (chủ thể vẫn là học sinh). Thiếu bằng chứng: `VerbalCall` cần ghi chú, `PaperForm` cần ảnh / bản scan (API `POST /crm/leads/{id}/consents/evidence`), `WebForm` cần phiên bản thông báo bảo mật. Mục đích `RequiresBrand` lấy thương hiệu của lead. Ngưỡng tuổi trong `Prv_Settings` (mặc định 16, theo pháp nhân). | Học sinh nhỏ tuổi thường không có SĐT riêng. |
| `AS-A-36` | `ConsentSummary` của lead: không có sự kiện → Unknown; chỉ rút / từ chối → Withdrawn; mọi mục đích đang hoạt động đều đồng ý → Granted; còn lại Partial. | Bản chiếu đối soát. |
| `AS-A-37` | Chốt Won tự hiện thực hóa Party trong cùng transaction khi không có gì cần quyết định. Mã Party: học sinh `STU-yyyyMMdd-NNNN` (cùng định dạng Hồ sơ học viên) + vai trò `Student`; người thân `REL-yyyyMMdd-NNNN`. Có ứng viên trùng (quy tắc `CRM_CONVERT`) hoặc thiếu họ tên đầy đủ → điều kiện ngầm `PartyRealization` / tên học sinh **không vượt được**; người dùng xử lý ở "Tạo hồ sơ khách hàng" (`UseExisting` chỉ chọn trong danh sách ứng viên). Đồng ý được gắn thêm chủ thể Party bằng sự kiện `SubjectLink` (sao trạng thái hiện hành, không chép lịch sử). `sp_Party_FindDuplicateCandidates` coi Party có vai trò Student là học viên. | BR-CRM-031 / 032; Party CRM tạo chưa có hồ sơ học viên. |
| `AS-A-38` | Chuyển phiên bản: chỉ sang phiên bản đang chạy; ánh xạ mặc định theo mã stage, stage bị xóa / thành stage kết thúc phải ánh xạ tay; chạy thử báo số cơ hội không đạt Entry của stage đích (không chặn); chạy thật theo lô 200, mỗi lô một lần lưu; mốc vào stage giữ nguyên khi mã stage không đổi. | FEAT-12 A2. |
| `AS-A-39` | Sửa người trong gia đình khi không có quyền xem PII: giá trị còn che (chứa `*`) giữ nguyên dữ liệu đã lưu. Danh mục mục đích đọc được với mọi người dùng đã đăng nhập (cấu hình không nhạy cảm). | Người không có PII vẫn sửa được vai trò mà không xóa SĐT / CCCD. |

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| CR-PRV-01 | Xong: module `PRIVACY` (`Prv_ConsentPurposes`, `Prv_PrivacyNotices`, `Prv_ContactPoints`, `Prv_ConsentEvents`, `Prv_ConsentStates`, `Prv_Settings`), API `/api/v1/privacy` (mục đích, thông báo có phiên bản + xuất bản, tra cứu theo SĐT / email / chủ thể, xuất bằng chứng, kiểm tra trước khi gửi, đối soát, ngưỡng tuổi), quyền `privacy.consent.admin` / `privacy.consent.export`, module + feature registry, outbox `ConsentGranted` / `ConsentWithdrawn` / `ConsentDenied` / `PrivacyNoticePublished` | `PrivacyConsentLedger`, `PrivacyAdminService`, `PrivacyController` |
| FEAT-22 | Xong: `consents[]` khi tạo / nhập lead (ingest trùng ghi vào lead có sẵn), panel "Đồng ý liên lạc" (ma trận mục đích × điểm liên lạc, lịch sử, ghi nhận / rút lại, người giám hộ, phiếu giấy), màn `SCR-CRM-11` `/crm/admin/consent`, điều kiện `ConsentGranted` chặn thật | `CrmHouseholdService`, `LeadConsentPanel`, `PrivacyConsentAdminPage` |
| FEAT-23 | Xong: gia đình khi tạo lead (phụ huynh / người khác → 2 người), tab "Gia đình" trên lead và cơ hội, cảnh báo học sinh dưới ngưỡng tuổi, `RequiredParticipant` chặn thật, hiện thực hóa Party khi Won + hộp thoại "Tạo hồ sơ khách hàng", hợp nhất lead chuyển / gộp người trong gia đình | `CrmHouseholdService`, `LeadHouseholdCard`, `RealizePartiesDialog` |
| CR-FND03-02 + FEAT-12 A2 | Xong: chuyển instance sang phiên bản khác + `MIGRATE_VERSION`; hộp thoại "Chuyển dữ liệu sang v(n)" ở danh sách pipeline và Designer | `PrepareMigrateVersionAsync`, `CrmPipelineMigrationService`, `PipelineMigrationDrawer` |
| Migration `20261201_0089_CrmPhaseA5HouseholdConsentPrivacy.sql` | Bảng gia đình + Privacy, trigger append-only, seed 5 mục đích + ngưỡng 16, quyền, SP đọc (`sp_Crm_LeadParticipant_GetByLead`, `sp_Crm_Lead_GetConsents`, `sp_Prv_*`), sửa `sp_Party_FindDuplicateCandidates` | Chạy thử trong transaction + rollback, rồi áp riêng vào `ShdOneErpDb` (2026-12-01) |
| Test | `CrmPhaseA5Tests` 17/17; toàn bộ backend 1211/1213 (2 lỗi cũ không thuộc CRM: `GeographyApiWiringTests`, `SchemaDriftGuardTests` — bảng HRM của `0085`); Vitest CRM + Privacy + quy tắc trùng 173/173; `tsc` sạch | — |
| Kiểm thử trình duyệt (2026-12-01) | Đạt: `LD-202612-00003` — thêm tên / ngày sinh / CCCD học sinh → cảnh báo dưới 16 tuổi; ghi đồng ý `SHARE_WITH_PARTNER_INSTITUTION` cho học sinh: thiếu người giám hộ bị chặn, chọn mẹ → ghi được (bằng chứng yếu), lead thành "Đồng ý một phần"; xuất bản pipeline `KR_D41_B2C` v2 → "Chuyển dữ liệu sang v2" (chạy thử báo 1 cơ hội chưa đạt Entry của Báo giá) → chuyển `OP-202612-00001` sang v2 (DB: phiên bản 2, `MIGRATE_VERSION`); chốt Won → tạo `STU-20261201-0001` (vai trò Student, CCCD) + `REL-20261201-0001`, quan hệ Guardian giám hộ hợp pháp; tạo + xuất bản thông báo `PRIVACY_NOTICE_VN` v1; tra cứu theo SĐT + xuất bằng chứng (200); tạo `LD-202612-00007` (bố để lại thông tin, tên học sinh, đồng ý tư vấn) → 2 người + "Đồng ý" tư vấn; không có cuộn ngang ở 1280×540; trigger + DENY có trong DB | — |
| Sửa sau kiểm thử | Chốt Won lỗi 500 (`FK_Crm_LeadParticipants_Party`, EF gán PartyId trước khi chèn Party) → khai báo FK Party cho participant và `Crm_Opportunities.StudentPartyId`; đồng ý của học sinh ghi trên SĐT của mẹ không được gắn sang Party → duyệt mọi điểm liên lạc của gia đình (test hồi quy). `OP-202612-00001` đã chốt trước khi sửa nên thiếu sự kiện `SubjectLink` (dữ liệu thử) | `CrmConfigurations`, `CrmHouseholdService` |

Chưa thử trên trình duyệt: ghi đồng ý bằng phiếu giấy (tải tệp), hợp nhất lead có gia đình (đã có test backend), hộp thoại chọn hồ sơ có sẵn khi trùng CCCD (đã có test backend), giao diện tối và 375 px với các ngăn kéo mở.

Rủi ro chính:
| Rủi ro | Giảm thiểu |
|---|---|
| CR nền tảng (FND-03, SYS-FORM, Party) chậm → chặn CRM | Làm A0 trước, có owner riêng cho từng CR; FEAT-28 và lõi v1 không phụ thuộc CR nên làm song song |
| Pháp chế chưa chốt consent (Q-15) | Mô hình dữ liệu tổng quát, danh mục là dữ liệu; go-live Phase A cần pháp chế duyệt seed, không cần đổi code |
| Admin BU cấu hình quá nhiều gate làm chậm tư vấn viên | Guardrail ≤ 15 requirement/stage; simulator; báo cáo tỷ lệ override theo stage để rà |
| Pipeline `Free` 20 stage → JSON lớn | Đo kích thước khi compile; giới hạn cứng 500 transition, vượt thì yêu cầu `Strict` |

---

## 14. YÊU CẦU PHI CHỨC NĂNG

| Hạng mục | Yêu cầu |
|---|---|
| Hiệu năng | Board ≤ 1,5 s P95 (2.000 thẻ mở); preview gate ≤ 300 ms P95; publish pipeline 20 stage ≤ 3 s |
| Nhất quán | Mọi ghi chuyển stage, hợp nhất, consent trong một transaction; sự kiện qua outbox |
| Đồng thời | RowVersion trên opportunity, pipeline version, checklist; trả `409` có thông tin người sửa trước |
| Cache | Cấu hình pipeline Published cache theo `versionId` (bất biến → không cần invalidation); danh sách pipeline active invalidation khi `CrmPipelinePublished` |
| Bảo mật | Mọi API kiểm scope GBAC; dữ liệu SĐT/CCCD che theo BR-CRM-015; `Prv_ConsentEvents` chỉ INSERT/SELECT |
| Kiểm toán | Thay đổi cấu hình có diff trong audit; lịch sử stage không sửa/xóa được |
| Đa ngôn ngữ | Tên stage có `Name` (VI) + `NameEn`; guidance một ngôn ngữ ở Phase A |
| Kiểm thử | Unit test cho validator, compiler, gate evaluator (bảng quyết định đầy đủ loại requirement); integration test cho transaction stage + rollback; E2E Playwright cho kéo thả có popup |

---

## 15. CÂU HỎI MỞ (TBD-CRM-05 → TBD-CRM-13)

| Mã | Câu hỏi | Đề xuất mặc định |
|---|---|---|
| `TBD-CRM-05` | Kỳ nhập học đủ chỉ tiêu có chặn tạo/Won opportunity mới không? | Chỉ cảnh báo ở Phase A |
| `TBD-CRM-06` | Duyệt Publish 2 bước áp dụng mọi BU, hay BU được tự publish? | 2 bước cho đến khi có 3 tháng vận hành |
| `TBD-CRM-07` | Có cần điều kiện dạng biểu thức (ví dụ GPA ≥ 6.5 với D2) ở Phase A không? | Không; làm cùng Automation (Phase C) để dùng chung một ngôn ngữ điều kiện |
| `TBD-CRM-08` | Đồng ý bằng lời qua điện thoại (`VerbalCall`) có đủ cho marketing không? | Đủ cho tư vấn 1-1; marketing hàng loạt cần bằng chứng mạnh hơn — pháp chế chốt |
| `TBD-CRM-09` | Ai là DPO / đầu mối pháp chế dữ liệu cá nhân của từng pháp nhân? | PO chỉ định |
| `TBD-CRM-10` | Chuyển `Std_UserWorkspaceViews` của Hồ sơ học viên sang `System_SavedViews` khi nào? | Sau Phase A, việc riêng |
| `TBD-CRM-11` | Ai giữ nhóm "Admin CRM trung tâm" và "Admin BU" cho từng khối? | PO chỉ định |
| `TBD-CRM-12` | Danh sách field học vấn/tài chính thu ở CRM có trùng mã với `STUDENT_PROFILE` không (GPA, năm tốt nghiệp, số buổi nghỉ…)? | Dùng chung mã; cần rà với chủ sở hữu hồ sơ học viên |
| `TBD-CRM-13` | Danh sách chương trình chính thức và BU sở hữu? | Seed §11.2, PO duyệt |

Các câu hỏi gốc **Q-01, Q-02, Q-03, Q-04, Q-05, Q-06, Q-10** đã đóng theo §2 (PO duyệt 2026-11-27). **Q-09, Q-15** đã chốt thiết kế, còn chờ pháp chế xác nhận giá trị. **DEC-13** vẫn mở nhưng không chặn Phase A.
