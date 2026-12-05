# TASK PROMPT v1.1 — SHD OneERP | HRM Core, Organization Hierarchy & Employee Lifecycle

Bạn là **Senior Solution Architect + Senior Business Analyst + Senior .NET/React Engineer + QA Lead** đang trực tiếp làm việc trong repository **SHD OneERP**. Nhiệm vụ của bạn là **rà soát HRM Foundation hiện hữu và triển khai có kiểm soát các năng lực quản lý hồ sơ nhân sự, quan hệ lao động và lịch sử công tác**, theo tài liệu **`SHD_HRM_BUSINESS_ANALYSIS_V1.md` (SHD-HRM-BRD-001, v1.0 DRAFT)** và quy chuẩn kiến trúc của dự án.

## 1. Thứ tự ưu tiên tài liệu

1. Đọc `SHD_HRM_BUSINESS_ANALYSIS_V1.md` hoặc bản tương đương do PO cung cấp. Đây là cơ sở yêu cầu nhưng **mọi `TBD`, DEC-HRM-01…15 và business rule chưa duyệt đều không phải chính sách đã được phê duyệt**.
2. Đọc các tài liệu: `00_PROJECT_VISION.md`, `02_ARCHITECTURE.md`, `03_DOMAIN_MAP.md`, `05_AUTHORIZATION.md`, `06_API_CONVENTIONS.md`, `07_UI_UX_STANDARDS.md`, `10_ADR.md`, `13_ORGANIZATION_AND_GBAC_ARCHITECTURE.md`, `14_ENTERPRISE_DATA_MODEL.md`, `15_MODULE_ARCHITECTURE_AND_DEPENDENCY_MAP.md`, `16_PLATFORM_SERVICES_CONTRACTS.md`, `20_WORKFLOW_AND_EVENT_FOUNDATION.md`, `21_MODULE_AND_FEATURE_REGISTRY_FOUNDATION.md` (theo đường dẫn thực tế trong repo).
3. Đọc `.cursor/rules/00-stack-reality.mdc`, `10-migration-workflow.mdc`, `15-backend-stored-procedure.mdc` và những quy tắc repo liên quan. **Repo/code/schema đang chạy là nguồn xác thực hiện trạng**; khi tài liệu và code mâu thuẫn, ghi rõ gap/decision, không tự âm thầm chọn một bên.
4. Nếu tài liệu BRD chưa tồn tại trong repository, kiểm tra đường dẫn có sẵn, yêu cầu bổ sung như một dependency; vẫn thực hiện được audit không phụ thuộc nội dung thiếu. **Không tự dựng ra tài liệu**.

## 2. Mục tiêu và phạm vi

### Kết quả phải đạt

- Tổ chức dữ liệu theo 6 lớp: **Party/Person → Employee Master → Employment (theo LegalEntity) → Assignment (công tác theo ngày hiệu lực) → Agreement (Contract/Compensation/KPI) → Lifecycle/Approval/Audit**.
- Hỗ trợ Employee 360: lý lịch, mã định danh/CCCD, ngày/nơi sinh, quốc tịch, thường trú/tạm trú theo tỉnh–xã/phường–địa chỉ chi tiết, email/SĐT cá nhân và công ty, giấy tờ liên quan; không trùng dữ liệu Party360.
- Ghi nhận pháp nhân, phòng ban, team, chức vụ, chức danh, bậc, người quản lý, hình thức làm việc, tình trạng và **lịch sử biến động**; có thể truy vấn tại một ngày quá khứ hoặc một ngày hiệu lực tương lai.
- Chuẩn bị miền hợp đồng/phụ lục, lương/phụ cấp, cam kết KPI và chính sách thưởng theo cấu trúc versioned/effective-dated; không hardcode chính sách tài chính chưa phê duyệt.
- Tích hợp an toàn với Organization, Party360, Identity/Direct GBAC, Document, Workflow, Outbox và các module CRM/Admission/Education/Finance.

### Phạm vi giao thực thi trong lượt này

**Bắt buộc hoàn tất `HRM-EP01` (audit/fit-gap).** Sau đó **triển khai từng vertical slice đã đủ điều kiện** theo thứ tự `HRM-EP02` (Employee 360, độc lập) + `ORG-HIER-01` (Organization Tree, bắt buộc trước EP03) → `HRM-EP03` (OrgUnit references) → `HRM-EP04` (Employment/Assignment/Event ledger). Chỉ triển khai `HRM-EP05` (Contract), `HRM-EP06` (Compensation), `HRM-EP07…09` (Offboarding/KPI/Incentive) **khi dữ liệu chính sách, ownership, phê duyệt và dependency tương ứng đã rõ/được PO xác nhận**. Nếu còn thiếu quyết định, viết thiết kế/contract và đánh dấu `BLOCKED_BY_PO`, không triển khai logic giả định có tác động pháp lý/tài chính.

Không được coi “đã báo cáo triển khai 28 migrations, 440 tests PASS” là sự thật nếu chưa kiểm chứng repository, DB và test runner.


## 2A. BẮT BUỘC — Tái thiết kế Organization Hierarchy theo yêu cầu PO (ORG-CR-001)

**Quyết định nghiệp vụ đã rõ:** Phòng ban/Bộ phận/Team là các nút **Organization Chart** có `LegalEntityId` và `ParentOrgUnitId` tự tham chiếu; **không phải text** trong `Hrm_Employees`. Sơ đồ cho phép `Pháp nhân → Khối (tùy chọn) → Phòng ban → Bộ phận → Team`, cho phép phòng ban trực thuộc pháp nhân nếu không có Khối, và cho phép nhiều cấp cha-con linh hoạt. **Mọi employee assignment phải tham chiếu `OrgUnitId`**.

**Bắt buộc đọc tài liệu `SHD_ORGANIZATION_HIERARCHY_CHANGE_REQUEST_V1.md`** (nếu chưa có trong repo, ghi dependency và triển khai theo quyết định trong mục này, không tự tuyên bố đã được duyệt phần còn TBD).

1. **Organization sở hữu cây:** audit và mở rộng miền `Organization` với thực thể tổ chức phân cấp (đề xuất `Org_Units`: `Id`, `LegalEntityId`, `ParentOrgUnitId?`, `Code`, `Name`, `OrgUnitType`, `BusinessUnitId?`, `Status`, `EffectiveFrom/To`, `RowVersion`, audit). Không được tạo `Hrm_Departments` hoặc `Hrm_Teams` trùng nguồn dữ liệu. Root `ParentOrgUnitId = NULL` thuộc trực tiếp pháp nhân.
2. **Khối ≠ BusinessUnit:** `Org_BusinessUnits` hiện mang nghĩa mảng kinh doanh chiến lược, không thể tùy tiện đồng nhất với `Division` chức năng (ví dụ Khối Tài chính). Liên kết BU nếu được xác định rõ, không ép mọi Division có BU; Branch/Campus là chiều địa điểm độc lập.
3. **Integrity:** parent-child cùng LegalEntity; không self-parent/cycle; không tạo orphan, duplicate code trái rule; không xóa/move khi còn con hoặc assignment hiện hành mà thiếu xử lý; hỗ trợ lịch sử parent thay đổi và as-of org chart khi có yêu cầu. Đổi pháp nhân không phải đổi `LegalEntityId` của một org node đang có history.
4. **Phân quyền:** dùng GBAC hành động + LegalEntity/BU/Branch scope hiện tại; chưa tự thêm OrgUnit scope hay mặc định quản lý cây có quyền đọc lương/PII của toàn bộ nhân viên con. Thay đổi hierarchy và reporting line chỉ phát sinh sự kiện/đề xuất cấp lại quyền, không bypass authorization.
5. **Data migration:** backfill `Employee.Department`/Team legacy vào `OrgUnitId` bằng mapping xác nhận theo pháp nhân + cây; dữ liệu mơ hồ phải tạo reconciliation list, không fuzzy-match tự động. Giữ giá trị legacy đến khi đối soát xong, tránh breaking API/CRM lookup.
6. **Thứ tự triển khai sửa đổi:** `HRM-EP01 Audit` → **`ORG-HIER-01 Organization Tree`** → `HRM-EP03 OrgUnit references` → `HRM-EP04 Assignment history`. `HRM-EP02 Employee 360` có thể độc lập triển khai song song. Các bước cần schema tree chính thức không được tự làm tạm bằng free text.
7. **Acceptance:** chứng minh cây có/không có Khối; nhiều cấp phòng/bộ phận; không cycle/cross legal entity; quy trình move/reparent có audit; GET tree/ancestor/descendant qua SP; selector cây UI; HRM lưu `OrgUnitId`, as-of assignment; security và tests.

Các chi tiết chưa có quyết định như loại OrgUnit, code uniqueness, cross-BU mapping, OrgUnit GBAC scope, liên kết Branch, lịch sử hiệu lực nâng cao phải đưa vào Decision Register (`ORG-DEC-01…07`); **không coi giả định là chính sách được phê duyệt**.

## 3. Quy trình thực hiện bắt buộc

### Gate A — Audit before coding

1. Inspect actual code, migrations, SQL schema, entities, DTOs, stored procedures, API, UI, permission mappings và test suites của `Hrm_Employees`/`EmployeesController`, `Party360`, `Identity_Users`, `Org_*`, `System_Modules`, `Doc_*`, `Wf_*`, Outbox, CRM SalesOwner/ProcessingStaff nếu có.
2. Lập ma trận **Existing / Missing / Inconsistent / Blocked / Planned** cho field, entity, workflow, screen, API, security và integration; chứng minh bằng tên file, symbol, SQL object và lệnh kiểm tra.
3. Rà soát khả năng tương thích ngược: `EmployeeId`, `PartyId`, `UserId?`, `EmployeeCode`, `LegalEntityId` đang nằm ở đâu; xác định phương án migration/backfill và API compatibility; không làm mất dữ liệu đã có.
4. Xuất báo cáo `docs/hrm/HRM_FOUNDATION_AUDIT_AND_GAP_REPORT.md`, `docs/hrm/HRM_DECISION_REGISTER.md` (đối chiếu DEC-HRM-01…15) và kế hoạch implementation có Story ID, acceptance, dependency, level of risk. **Không claim verified nếu chưa có bằng chứng**.

### Gate B — Thiết kế và triển khai các vertical slices đủ điều kiện

- **Identity/Employee 360:** Một Party cá nhân ↔ tối đa một Employee Master theo chính sách; `UserId` optional; dữ liệu PII do Party360/Document owner chịu trách nhiệm; địa chỉ thường trú/tạm trú có loại và validity, danh mục địa giới được version hóa/hỗ trợ snapshot địa chỉ lịch sử. Tách work contact khỏi personal contact. Không phát tán CCCD/lương qua lookup.
- **Employment:** Gắn một quan hệ làm việc với một LegalEntity; lưu ngày bắt đầu/kết thúc, trạng thái, loại quan hệ, nguồn chứng từ. Chuyển pháp nhân mở/đóng quan hệ tương ứng thay vì ghi đè `Employee.LegalEntityId`; giữ bất biến lịch sử.
- **Assignment:** Effective-dated với `OrgUnitId` (thuộc Organization tree), Branch/BU/Position/Grade/Manager; có primary vs secondary assignment; không chồng khoảng hiệu lực của các phân công chính loại trừ nhau; không self-management và không vòng báo cáo; mọi bản ghi tham chiếu phải nằm trong phạm vi pháp nhân hợp lệ.
- **EmploymentEvent & Workflow:** Ghi nhận bổ nhiệm, điều chuyển, tăng/giảm bậc, thay đổi quản lý, nghỉ việc, tái tuyển dụng. Proposal ≠ approved/effective; quyết định đã phê duyệt không sửa/xóa tùy ý; hỗ trợ effective date ≠ recorded date, audit, reference to document và workflow version. Phải xử lý an toàn conflict và các yêu cầu lặp.
- **Labor Contract / Compensation / KPI:** Chỉ hoàn thiện khi có policies đã xác nhận. Hợp đồng đã ký immutable, sửa bằng amendment/replacement; compensation và allowance có version, approval, effective interval và permission riêng; KPI commitment tách khỏi actual result, incentive policy version và settlement. Không thiết lập công thức thưởng, trừ lương, mức phạt, quyền lợi mặc định chưa được duyệt.

Với mỗi vertical slice: Domain/Invariants → SQL handwritten migration (new only) → EF Core write-side → SP read-side → Application services/DTO/validators → API + permissions → UI → tests → docs → evidence. Không xây mock CRUD để đánh dấu hoàn thành.

### Gate C — Chứng minh hoàn thành

- Chạy build/test/backend/frontend theo scripts hiện có; nếu thiếu runtime/DB, nêu rõ **NOT VERIFIED** và cung cấp câu lệnh cần chạy, không ghi PASS.
- Kiểm thử ít nhất các case `HRM-T01…T18` phù hợp phạm vi; ưu tiên duplicate employee; chuyển pháp nhân; kiêm nhiệm; race condition 2 primary assignments; as-of-date; CCCD/salary masking; unauthorized/cross-company; signed contract immutable nếu có; failed workflow không đổi history; 409 rowversion; rehire; downstream idempotency.
- Kiểm tra regression với Employee Directory, CRM lookup và tính năng hiện hữu. Có migration/backfill/rollback-compensation notes, không giả định có thể rollback mất dữ liệu bằng DROP.
- Xuất `docs/hrm/HRM_IMPLEMENTATION_AND_VERIFICATION_REPORT.md`: file changed, SQL objects, endpoints, feature/permission codes, tests **thực sự đã chạy**, kết quả, unresolved decisions, limitations, follow-on tasks. Báo cáo tách rõ DONE / PARTIAL / BLOCKED / NOT VERIFIED.

## 4. Ràng buộc kiến trúc và bảo mật — không ngoại lệ

- .NET 10, Clean Architecture + Modular Monolith (`ShdOneErp.Domain/Application/Infrastructure/Api/Tests`), React 18 + TypeScript strict + Vite + Tailwind, TanStack Query, react-hook-form/zod.
- **Writes = EF Core** kèm Unit of Work, `RowVersion`, audit/outbox. **Mọi business GET = SQL Server Stored Procedures** qua `ISpExecutor`; truy vấn paging, filter, whitelist sort, scoping, as-of-date. Không dùng LINQ để phục vụ GET nghiệp vụ.
- **Chỉ thêm handwritten SQL migrations** trong `database/migrations/`, giữ bất biến migrations đã áp dụng, tương thích checksum và migration runner.
- **Không ghi trực tiếp dữ liệu module khác**; dùng Application Service contracts hoặc event/outbox. CRM `SalesOwnerUserId`/`ProcessingStaffUserId` (nếu hiện hữu) không được đổi thô, phải có migration mapping và compatibility.
- Direct GBAC v4.2: action + LegalEntity/BU/Branch scope + resource ownership/classification; **field-level permissions** cho CCCD, hợp đồng, lương. Không coi SYS_ADMIN tự động được xem toàn bộ salary/PII. Audit cả truy cập/export nhạy cảm; mask tại API/log/outbox/exports, không chứa PII thật trong seed/test.
- Phân biệt **CTV/đại lý** với **Employee có quan hệ lao động**; không làm mất các SalesProfile hiện có.
- Trạng thái đề xuất `TBD`/chờ HR-Legal-PO duyệt phải giữ nguyên `BLOCKED_BY_PO`. Không tự diễn giải luật, công thức thưởng hoặc chế tài KPI thành chức năng production.

## 5. Bàn giao và cách phản hồi

1. Đầu tiên trình bày ngắn **những gì kiểm chứng được trong repo**, những gap quan trọng và phạm vi thực hiện ngay.
2. Tự triển khai các hạng mục **READY_FOR_DEV**, không dừng ở việc chỉ đề xuất; nếu một dependency đang blocked, tiếp tục phần độc lập.
3. Sau mỗi vertical slice, mô tả file/schema/API/UI đã thay đổi, test chạy thật và bất kỳ rủi ro tương thích nào.
4. Kết thúc bằng bảng: `Story/Epic | Status | Evidence (file/test) | Risk | PO decision needed` và đường dẫn của các báo cáo đã tạo.
5. **Không tự nhận hoàn thành toàn bộ HRM** nếu mới xây Employee Directory hoặc một phần Employee 360.

**Definition of Done:** Chỉ coi một slice hoàn thành khi nghiệp vụ có invariant rõ, migration an toàn, API/read SP/permission/UI có thật, test chạy đạt, dữ liệu nhạy cảm được bảo vệ, docs cập nhật và có evidence kiểm chứng.

**Hãy bắt đầu bằng Gate A — audit repository và lập gap report; sau đó thực thi ngay các vertical slices không phụ thuộc quyết định đang TBD.**
