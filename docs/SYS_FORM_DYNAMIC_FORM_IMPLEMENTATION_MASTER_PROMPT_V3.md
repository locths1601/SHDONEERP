# SHD OneERP — MASTER AI AGENT IMPLEMENTATION PROMPT
## SYS-FORM-01 + SYS-FORM-02 + SYS-FORM-03 — Dynamic Form, Custom Fields, Repeatable Grid & Student Quick Entry

**Bản hợp nhất V3:** Thay thế prompt V1/V2. Gồm toàn bộ năng lực cấu hình trường đơn, ánh xạ Drawer/DataGrid, lưu custom fields, **và cấu hình nhóm lặp nhiều dòng (Repeatable Group)**. Đây là yêu cầu triển khai source code thực tế, không chỉ tạo design/spec.

> **Vai trò:** Master AI Agent / Solution Architect / Tech Lead, điều phối Database, Backend, Frontend, QA Agents  
> **Workspace:** `F:\MyProjectSHD\SHDONEERP`  
> **Mức ưu tiên:** P0 — Nền tảng mở rộng biểu mẫu dùng chung  
> **Quyết định PO:** Cho phép triển khai MVP cho cấu hình và tự hiển thị trường trên màn hình ERP  
> **Chế độ thực thi:** `AUDIT → IMPLEMENT → INTEGRATE → VERIFY → HANDOFF`  
> **Điểm tích hợp đầu tiên:** `STUDENT_PROFILE` Drawer **và** `STUDENT_QUICK_ENTRY` DataGrid / menu **Hồ sơ học viên**
> **PO Change Request:** Runtime DataGrid **và Repeatable Group/Sub-Grid** đều bắt buộc. Case chuẩn: bảng GPA Đại học/Cao đẳng với các cột Bậc học / Năm học / GPA / Thang điểm; tương lai dùng chung cho gia đình và thu nhập.
> **Ưu tiên cải tiến UX:** Thay ba card GPA cao, lặp lại thành **một editable sub-grid** gọn trong tab Học vấn & Nhân thân; màn hình Nhập nhanh Excel hiển thị tóm tắt + mở editor danh sách con.
> **Quan trọng:** Mọi nội dung tên bảng/API bên dưới chỉ là **đề xuất để kiểm tra với codebase**. Không khẳng định chúng đã tồn tại.  
> **Không mở rộng sang:** Dynamic Workflow, drag-and-drop builder toàn diện, sinh bảng SQL theo metadata, arbitrary SQL/JS execution, và thiết kế lại toàn bộ ERP.

---

## 0. GATE BẮT BUỘC — TUÂN THỦ `.cursor/rules/` TRƯỚC MỌI THAY ĐỔI

**Yêu cầu không thể thương lượng:** Master Agent và mọi sub-agent **phải đọc toàn bộ quy tắc áp dụng trực tiếp trong workspace** trước khi sửa code, kể cả những file rule chưa được đính kèm trong cuộc trò chuyện. Không được lấy bản prompt này để thay thế Code Rules. Thứ tự làm việc: đọc rules → kiểm tra thực tế code/database → lập implementation checklist ngắn → thực thi → test → đối chiếu compliance.

1. Đọc `.cursor/rules/` và kiểm tra ít nhất các quy tắc: `00-stack-reality.mdc`, `10-migration-workflow.mdc`, `15-backend-stored-procedure.mdc`; kiểm tra và tuân thủ `20-frontend-component-rules.mdc`, `25-ui-ux-experience.mdc`, `30-bug-fix-protocol.mdc`, `40-permission-codes.mdc`, `50-do-and-dont.mdc`, `99-reference-index.mdc` **nếu có tại workspace**. Kiểm tra mọi rule khác có `globs` áp dụng lên file đang sửa. Không bịa nội dung của rule chưa đọc.
2. **Stack reality:** .NET 10 + ASP.NET Core, `ShdOneErp.*`, Clean Architecture / Modular Monolith; Domain thuần; Application use cases/validators; Infrastructure EF/SP; API controllers và DI. Frontend React 18, TS strict, Vite, Tailwind, TanStack Query/Zustand, react-hook-form + zod theo convention repo.
3. **Persistence split:** EF Core chỉ cho Write-side. **Mọi API GET nghiệp vụ phải qua SQL Server Stored Procedure bằng `ISpExecutor`**, gồm đọc published schema, records, collection rows và bulk grid data. Không dùng LINQ thay SP cho GET; chỉ exception theo rule.
4. **Migration:** `database/migrations/YYYYMMDD_HHMM_PascalCaseDescription.sql` (theo phiên bản file thật), handwritten SQL; áp dụng bằng `database/scripts/run-migrations.ps1` hoặc runner chính thức; kiểm tra `__DbMigrationHistory` và checksum. Cấm `dotnet ef migrations add`, `Database.Migrate()`, startup DDL, sửa migration đã áp dụng, reset DB hoặc bypass checksum.
5. **SP:** Quy ước `sp_{Module}_{Resource}_{Action}`; parameterized; sort whitelist; paging + `TotalCount` nếu là danh sách; bảo vệ scope và dữ liệu nhạy cảm; không viết dynamic SQL tùy ý từ metadata.
6. **Frontend:** Bắt buộc dùng `frontend/src/components/common/` (`DataGrid`, `SideDrawer`, `PageContainer`, biểu mẫu, confirm/toast, permission components nếu đúng tên thực tế); không copy component hoặc cài thêm grid/spreadsheet library; giữ 6 trạng thái Loading / Empty / Error / Success / Forbidden / Conflict và responsive / accessibility theo rule.
7. **Security:** Direct GBAC fail-closed, scope, classification, ownership, Audit và RowVersion; không hardcode quyền bằng tên group `ADMINISTRATORS`. API errors và routes theo `06_API_CONVENTIONS.md`.
8. **File ownership / code quality:** Không nhiều agent cùng sửa một file; giữ module boundaries; không bypass validator, không tạo duplicate entity/service, không thay đổi behavior cũ ngoài scope; không Git commit/push/pull/reset/clean/stash nếu PO chưa duyệt riêng.
9. **ISSUE-013 về SQL/JWT secrets:** `DEFERRED_BY_PO` trong DEV; không tự mở đợt rotation theo task này, nhưng tuyệt đối không sao chép/hardcode thêm secret hoặc đưa vào log/report; không suy diễn DEV an toàn cho Production.
10. **Compliance report:** Với mỗi rule áp dụng, ghi file/code evidence, test executed và trạng thái `PASS / PARTIAL / BLOCKED / NOT VERIFIED`. Không tự tuyên bố “100% PASS” dựa trên lời kể.

**Nếu prompt này mâu thuẫn rule đang có, không âm thầm bỏ rule:** xác định mâu thuẫn cụ thể, ưu tiên kiến trúc/guardrails hiện hành và chỉ đề xuất ngoại lệ cần PO duyệt; thực hiện các phần không bị chặn.

---

## 1. YÊU CẦU NGHIỆP VỤ CỦA PRODUCT OWNER

Tại `/admin/reference-data`, hệ thống đã có chức năng quản lý **nhóm danh mục (Catalog)** và **giá trị danh mục (Items)**. Hiện tại, việc thêm một trường danh mục vào Hồ sơ học viên thường đòi hỏi viết lại DTO, API, DB mapping và JSX.

**Mục tiêu của hai story:** Quản trị viên có thể thao tác:

1. Tạo/chọn **Catalog** và quản lý Items bằng chức năng sẵn có.
2. Chọn **phân hệ sử dụng** (khác với phân hệ sở hữu danh mục).
3. Chọn **màn hình được phép cấu hình**.
4. Chọn **tab/section/slot** đã đăng ký của màn hình.
5. Khai báo **tên trường, mã trường ổn định, loại input, danh mục nguồn, thứ tự, bắt buộc/không, hiển thị/ẩn, phân loại dữ liệu**.
6. Chọn **ánh xạ trường nghiệp vụ đã đăng ký** hoặc **tạo trường mở rộng (Custom Field)**.
7. **Preview** → **Publish** phiên bản cấu hình.
8. Chọn **nơi áp dụng**: `DRAWER`, `QUICK_ENTRY_GRID`, hoặc `BOTH`; nếu Grid thì chọn Grid đã đăng ký, thứ tự cột, ẩn/hiện mặc định, kiểu Cell Editor và quyền sửa.
9. Khi mở màn hình, trường mới **xuất hiện tự động** ở đúng Drawer và/hoặc DataGrid đã chọn, có thể nhập/sửa/lưu/đọc lại bằng backend hiện có mà **không viết CRUD riêng cho mỗi Catalog hoặc Custom Field**.
10. Với **nhóm lặp nhiều dòng**, chọn `ComponentType=REPEATABLE_GRID`, khai báo cột, binding và placement. Nếu `BUSINESS_COLLECTION` dùng adapter nghiệp vụ đã đăng ký; nếu `CUSTOM_COLLECTION` dùng storage generic có validation/GBAC. Drawer render editable sub-grid; Quick Entry render cột tóm tắt + thao tác mở editor nhiều dòng, **không ép 3 năm GPA thành 3 cột hay JSON trong một ô**.

**Ví dụ E2E bắt buộc (Drawer + Grid):** Tạo Catalog `STUDENT_LEAD_SOURCE` (nếu chưa có), khai báo Items mẫu ở DEV, cấu hình trường “Nguồn biết đến SHD” dạng Select, gắn vào `STUDENT_PROFILE` → tab `GENERAL` → section/slot đã đăng ký **và** `STUDENT_QUICK_ENTRY` → Grid column. Publish; mở Drawer thấy field và Quick Entry thấy cột tự động. Sửa một học viên qua Drawer, đọc lại trên Grid; sửa học viên khác qua Grid/Batch Save, đọc lại trong Drawer; tạo một dòng học viên mới kèm custom field trên Grid; reload vẫn đúng. Thay đổi Catalog Items phải phản ánh ở cả hai dropdown sau invalidation/refetch, **không cần build/deploy frontend hoặc backend cho mỗi field mới**.

**Không được hiểu sai:** Reference Data chỉ cung cấp nguồn lựa chọn. Muốn field mới thật sự No-Code, cần **Form Metadata + Runtime Renderer + Dynamic Value Storage**. Không tạo cột SQL riêng hoặc controller riêng cho mỗi custom field.

---

## 2. RANH GIỚI NỀN TẢNG & BASELINE AUDIT (PHẢI THỰC HIỆN TRƯỚC KHI CODE)

Đọc source, migration và các quy tắc thực tế, đặc biệt:

- `.cursor/rules/` (stack, migration workflow, stored procedures, permission codes, frontend conventions).
- `00_PROJECT_VISION.md`, `02_ARCHITECTURE.md`, `05_AUTHORIZATION.md`, `06_API_CONVENTIONS.md`, `07_UI_UX_STANDARDS.md`.
- `12_FOUNDATION_ARCHITECTURE_SPECIFICATION.md`, `13_ORGANIZATION_AND_GBAC_ARCHITECTURE.md`, `14_ENTERPRISE_DATA_MODEL.md`.
- `15_MODULE_ARCHITECTURE_AND_DEPENDENCY_MAP.md`, `16_PLATFORM_SERVICES_CONTRACTS.md`, `21_MODULE_AND_FEATURE_REGISTRY_FOUNDATION.md`.
- Module/Feature Registry, SYS-REF-01/02, Student Directory/Profile, Direct GBAC, audit, API conventions, current migration history.
- `frontend/src/components/common/`: `PageContainer`, `DataGrid`, `SideDrawer`, `Select`, `Form`, `Can`, `RequireAuth` và các tiện ích được xác minh thực sự tồn tại.
- **Quick Entry hiện có:** xác định đường dẫn thực tế của màn hình nhập nhanh học viên, DataGrid APIs, column defs, cell editors, paste Excel, keyboard/focus, add rows, row statuses và batch save, để tích hợp thay vì thay mới.

**Bắt buộc kiểm kê trước code:** `EXISTS/REUSABLE`, `NEEDS_EXTENSION`, `MISSING`, `BLOCKED`; không viết lại một thành phần đã tồn tại. Tìm chính xác các bảng/types/migrations từ codebase; **những tên bảng, route, DTO bên dưới là hợp đồng đề xuất, không khẳng định đã tồn tại**.

**Phải tái sử dụng:**

| Nền tảng hiện có | Vai trò trong giải pháp mới |
|---|---|
| `System_Modules` | Danh sách phân hệ; không tạo Module Registry khác |
| `System_Features` | Registry feature/màn hình và route; không tạo Screen Registry trùng nếu đủ dùng |
| `System_MasterDataCatalogs` | Catalog nguồn; `OwnerModule` là sở hữu, **không phải phạm vi màn hình được phép dùng** |
| `System_MasterDataItems`, `IMasterDataService` | Items/lookup, active status, thứ tự hiển thị |
| Direct GBAC + `IScopeResolver` | Quyền hành động, scope và phân loại dữ liệu |
| Audit/RowVersion/Outbox hiện có | Kiểm toán và bảo vệ đồng thời |
| Party 360 + Student Profile API | Kiểm tra quyền đối tượng và nghiệp vụ gốc |
| Common Components | UI configuration và runtime renderer; không tạo form/grid framework mới |

**Kiến trúc không thay đổi:** .NET 10, Clean Architecture/Modular Monolith, SQL Server, **EF Core Write**, **Stored Procedures + `ISpExecutor` Read**, React 18 + TS strict + Vite, TanStack Query, Direct GBAC fail-closed, handwritten SQL migrations qua runner hiện hành. Không EF automatic migrations; không DDL tại startup. Không reset/drop DB, không sửa migration đã áp dụng, không tự Git commit/push/reset/clean.

---

## 3. SCOPE MVP VÀ TÍNH NĂNG KHÔNG ĐƯỢC LẪN LỘN

### SYS-FORM-01 — Form Registration & Reference Binding

- Đăng ký/đọc danh sách `FeatureType=Screen` **được phép cấu hình**.
- Mỗi màn hình công bố danh sách **Tab/Section/Slot keys ổn định**, ví dụ `STUDENT_PROFILE`, `GENERAL`, `GENERAL_EXTRA`. Chỉ nhận keys có trong registry, không cho nhập tên React component tùy ý.
- Khai báo field sử dụng Catalog sẵn có, Label, ControlType, DisplayOrder, Required, Visibility, Editable, DefaultValue, Classification.
- Cho phép kiểu binding `EXISTING_FIELD` **chỉ với những trường đã được backend cho phép ánh xạ**. Ví dụ binding key `student.educationLevelId` được đăng ký và có adapter/handler theo đúng Student Profile Service. Không diễn giải thành tên SQL column hay đường dẫn reflection tùy ý.
- Draft → Preview → Publish → Runtime render **trên cả Drawer và Quick Entry DataGrid khi được cấu hình**. Cấu hình không được phép tự tạo business API hay schema mới.
- Mỗi field có **một stable identity và storage**, có thể có nhiều **placements theo surface** (`DRAWER`, `QUICK_ENTRY_GRID`) mà không tạo hai giá trị độc lập.
- Phải hỗ trợ chọn nơi hiển thị: chỉ Drawer, chỉ Grid, hoặc cả hai; không mặc nhiên đẩy tất cả fields lên Grid.

### SYS-FORM-02 — Dynamic Custom Field Values

- Cho phép field mới có `BindingMode=DYNAMIC_VALUE`, không tồn tại trong DTO/schema Student Profile.
- Lưu/đọc/sửa các giá trị bằng **dịch vụ generic theo form target**, một lần triển khai dùng lại cho nhiều custom fields.
- MVP field types: `TEXT`, `TEXTAREA`, `NUMBER`, `DATE`, `BOOLEAN`, `SELECT`, `RADIO`, `MULTISELECT`.
- Giá trị Select/Radio/MultiSelect phải trỏ đến đúng Catalog/Item được cấu hình và hợp lệ.
- Chỉ triển khai endpoint runtime đầu tiên cho `STUDENT_PROFILE`; kiến trúc có registry cho module sau nhưng **không tuyên bố các màn hình khác hỗ trợ runtime nếu chưa thực sự tích hợp**.
- Form có thể cấu hình nhiều Catalog và trường, không chỉ một trường/một screen.
- **Bắt buộc dynamic columns trên Student Quick Entry**: schema published sinh column definitions, dùng Common DataGrid cell editors, paste/validation và Batch Save hiện có. Sửa/tạo nhiều học viên phải lưu dynamic values bền vững và không làm sai bản ghi Party/Student.
- Chỉ cho phép field types được Grid Adapter thực sự hỗ trợ; nếu `MULTISELECT` hoặc loại khác chưa có editor an toàn thì phải không cho publish placement Grid dạng editable (có thể chọn readonly hoặc Drawer-only), báo lỗi rõ; không tạo input giả.

### SYS-FORM-03 — Repeatable Group & Collection Binding (BẮT BUỘC trong V3)

- Bổ sung `ComponentType=REPEATABLE_GRID`: một field group chứa danh sách có nhiều dòng, mỗi dòng nhiều cột; metadata cấu hình được `GroupCode`, Label, Section/Tab, Columns, Validation, RowOrder, MaxRows, EmptyState, Permissions, StorageBinding`, schema version và placement.
- **Hai nguồn lưu độc lập, cùng renderer:** `BUSINESS_COLLECTION` (adapter **allowlist** gọi domain service đã có: Student Academic Results/GPA; có thể đăng ký Family/Income khi services đã hiện hữu) và `CUSTOM_COLLECTION` (generic storage typed, không cần tạo SQL table riêng cho mỗi nhóm cấu hình mới).
- `BUSINESS_COLLECTION` **không có nghĩa no-code cho nghiệp vụ mới**: mỗi collection nghiệp vụ cần một adapter/service được dev đăng ký và kiểm thử. Admin **chỉ cấu hình trình bày những bindings đã cho phép**, không thể tạo phép tính/ràng buộc domain bằng metadata tự do.
- `CUSTOM_COLLECTION` cho phép admin định nghĩa nhóm đơn giản hoàn toàn mới, ví dụ **Lịch sử tham gia câu lạc bộ** (Tên CLB, Năm tham gia, Ghi chú), thêm/xóa/sửa từng dòng qua generic API. Bản MVP chỉ hỗ trợ primitive types/Reference select; không làm dynamic nested collections, cross-row formulas, file attachment hoặc accounting-sensitive data khi chưa có guardrails.
- Form Drawer hiển thị `RepeatableGridRenderer` bằng **Common DataGrid**; gồm thêm/sửa/xóa dòng theo quyền, validation theo cell, dirty state, save/reload, phân trang/scroll phù hợp.
- `STUDENT_QUICK_ENTRY`: thay vì nhiều cột lặp, dùng **summary cell** (ví dụ `3 năm học`) và action **Mở chỉnh sửa danh sách** trong Drawer/Popover được hỗ trợ, đồng bộ cùng dataset. Không nhúng nested DataGrid quá nặng vào mọi hàng.
- Publish/rollback/versioning có hiệu lực với cấu trúc cột và values: stable group/column identity, không làm mất dữ liệu khi đổi label/order. Backend không cho phép thay data type/binding phá dữ liệu cũ mà không có migration plan.
- **E2E bắt buộc:** GPA 3 năm (Business Collection) và ít nhất một nhóm minh họa Custom Collection được tạo/publish/lưu/đọc lại không phải viết thêm CRUD riêng.

### Ngoài MVP

Không triển khai kéo-thả tự do, formulas, complex conditional logic, collection lồng collection, arbitrary/custom SQL, tự động thêm SQL column hoặc bảng SQL từ admin config, tự động sinh domain services chưa tồn tại, workflow designer, report builder, file-upload dynamic field, arbitrary API endpoints, automation. Không đưa dữ liệu nghiệp vụ tài chính/visa vào custom collection không kiểm soát.

> **Business invariant:** GPA, kỳ thu nhập, thành viên gia đình, hợp đồng, visa và tài chính có business rules riêng **vẫn dùng domain model và application services chính thức** qua allowlisted `BUSINESS_COLLECTION` adapter; không tự chuyển chúng sang generic EAV/JSON. Không tự động mở rộng xử lý domain sang Family/Income nếu adapter/services chưa được xác minh.

> **Business invariant:** Một custom field cấu hình động không thay thế trường nghiệp vụ cốt lõi hoặc quan hệ phức tạp. GPA, kỳ thu nhập, thành viên gia đình, hợp đồng, visa, tài chính có business rules riêng vẫn dùng domain model và APIs chính thức.

---

## 4. REGISTRY & DATA MODEL ĐỀ XUẤT

Kiểm tra schema thật trước khi chọn tên cuối cùng. Thiết kế tối giản, quan hệ rõ, không duplicate `System_Modules`/`System_Features`.

| Cấu trúc logic (tên đề xuất) | Chức năng | Các trường/constraint chính |
|---|---|---|
| `System_FormDefinitions` | Form theo Screen Feature | `Id`, `FeatureId` (FK Screen), `FormCode` unique, `Name`, `TargetType`, `Status`, `RowVersion` |
| `System_FormSections` | Tab/section/slot được phép cấu hình | `Id`, `FormDefinitionId`, `SectionKey` unique theo form, `TabKey`, `DisplayOrder`, `IsConfigurable` |
| `System_FormVersions` | Draft/Published snapshot | `Id`, `FormDefinitionId`, `VersionNo`, `State` (`DRAFT/PUBLISHED/ARCHIVED`), `PublishedAtUtc`, `PublishedBy`, `RowVersion` |
| `System_FormFields` | Field metadata thuộc một version | `Id`, `FormVersionId`, `FieldCode` (immutable), `SectionKey`, `Label`, `ControlType`, `BindingMode`, `BindingKey`, `CatalogId?`, `Required`, `ReadOnly`, `Visible`, `DisplayOrder`, `DataClassification`, `ValidationJson?`, `DefaultValue?` |
| `System_FormFieldPlacements` (hoặc cấu hình tương đương) | Vị trí hiển thị theo từng surface, dùng chung stable field | `FormVersionId`, `StableFieldId`, `Surface` (`DRAWER`/`QUICK_ENTRY_GRID`), `RegisteredScreen/GridKey`, `TabKey/SectionKey` cho Drawer, `ColumnOrder`, `DefaultVisible`, `GridEditable`, `Width`, `Pinned` (nếu hỗ trợ), unique theo vị trí |
| `System_FormFieldValues` | Giá trị custom field theo đối tượng | `Id`, `FieldDefinitionId` hoặc stable FieldId, `FormTargetType`, `RecordId`, `ScopeContext` do server xác định, typed value, `RowVersion`, timestamps |
| `System_FormFieldSelectedItems` (nếu cần) | Giá trị MULTISELECT chuẩn hóa | FK tới FieldValue và MasterDataItem, unique `(FieldValueId, ItemId)` |

**Bổ sung mô hình cho `REPEATABLE_GRID` (tên bảng chỉ là đề xuất):**

| Cấu trúc logic | Mục đích | Ràng buộc tối thiểu |
|---|---|---|
| `System_FormRepeatableGroups` / Group Version metadata | Đăng ký group với stable `GroupCode`, `ComponentType=REPEATABLE_GRID`, binding `BUSINESS_COLLECTION/CUSTOM_COLLECTION`, target, section, display mode, version | Unique group code theo form, draft/published immutable; không cho đổi source type khi có dữ liệu |
| `System_FormRepeatableColumns` / Column Version metadata | `ColumnCode`, label, type (`TEXT/NUMBER/DATE/BOOLEAN/SELECT`...), catalog, required, order, width, validators, readonly | Stable ColumnCode; unique `(GroupId, ColumnCode)`; type/catalog kiểm chứng khi publish |
| `System_FormCollectionRows` (chỉ Custom Collection) | RowId, target record, stable GroupId, scope/server ownership, row order, rowversion, timestamps, lifecycle | FK form/target phù hợp; không nhận arbitrary target/record; không xóa vật lý nếu cần giữ audit |
| `System_FormCollectionCellValues` (chỉ Custom Collection; hoặc typed payload tương đương có schema validator) | RowId + Stable ColumnId + typed value, selected ItemId khi SELECT | Unique `(RowId, ColumnId)`; type/catalog validation, không ghi cell key lạ |

Agent phải kiểm tra xem có thể mở rộng cấu trúc `System_FormFields/FieldValues` đã tạo trong SYS-FORM-02 hay không; **không bắt buộc tạo bốn bảng mới**. Ưu tiên schema tối giản, dễ audit, với indexes theo target/GroupId/row order. Không lưu collection phức tạp chỉ dưới dạng một `string` hay JSON mù để né integrity.

**Thiết kế bắt buộc:**

1. **Không dùng metadata chứa SQL table/column tùy ý** để backend chạy query/update. Existing field phải đi qua `BindingKey` allowlist và adapter đã đăng ký trong code.
2. `FormCode`, `FieldCode`, `SectionKey`, `BindingKey` ổn định/bất biến sau khi publish; unique constraints theo scope có nghĩa.
3. Published version **immutable**; sửa phải clone bản nháp mới rồi publish, có thể rollback về phiên bản đã phát hành.
4. Chỉ có **một published active version** cho mỗi FormDefinition; publish trong transaction và concurrency-safe.
5. Cần định nghĩa **field identity bền vững qua các version**, không tạo orphan values khi clone version. Có thể tách `FieldDefinition` khỏi `FieldVersion`, hoặc dùng `StableFieldId/FieldCode` có unique mapping; hãy chọn thiết kế nhất quán và giải thích trong báo cáo.
6. Giá trị custom field được kiểm tra kiểu và giới hạn tại backend; tránh JSON blob không kiểm soát và tránh dữ liệu một-nhiều phức tạp trong một ô.
7. Không cho thay đổi type/binding/catalog của field đã có dữ liệu theo cách làm hỏng giá trị lịch sử; thay đổi không tương thích cần migration/transformation do dev phê duyệt hoặc tạo field mới.
8. Đối với `SELECT/MULTISELECT`: kiểm tra Item thuộc Catalog, active khi chọn mới; **giá trị đã lưu từ Item inactive vẫn phải đọc/hiển thị được** mà không cho chọn lại nếu không hợp lệ.
9. `RecordId` phải chỉ tới một entity hợp lệ qua target resolver/registry; không cho phép người dùng ghi vào GUID tùy ý hoặc vượt phạm vi quyền.
10. Nếu record scope khác nhau theo pháp nhân/chi nhánh, khóa của giá trị phải phản ánh đúng context và không cho ghi đè chéo; không lấy scope từ input client làm nguồn tin cậy.
11. Có `RowVersion`, Audit và định nghĩa unique một giá trị đơn theo `(target, record, stable field, applicable scope)`; multi-values dùng bảng con hoặc format typed có validation.
12. Chỉ cho phép lưu dữ liệu nhạy cảm ở mức classification mà Foundation có thể kiểm soát đầy đủ; **không mở `Confidential/Restricted` custom fields cho người dùng tự tạo khi quyền/ẩn/masking chưa được chứng minh**.
13. `Placement` chỉ điều khiển hiển thị/tương tác, không tạo storage khác nhau. Một FieldCode gắn BOTH, sửa ở Drawer phải đọc thấy trên Grid và ngược lại.
14. Không tin `GridKey`, `ColumnKey`, `RecordId`, `Scope`, `EditorType` hoặc `Editable` từ client. Backend kiểm tra published registry, target access, field access và active schema; không dùng dynamic column names để tạo SQL tùy ý.
15. `ColumnOrder`, `DefaultVisible`, `ColumnWidth` chỉ là presentation metadata; Required/Validation là rule dùng chung theo field, không được bypass khi nhập nhanh. Field required nhưng không thể nhập trên Grid phải được xử lý bằng UX/validation rõ hoặc bị chặn publish một cấu hình Grid không thể tạo record hợp lệ.
16. Phải có đường đọc **theo tập RecordIds** hoặc tích hợp trực tiếp vào SP trả Student Quick Entry để tránh N+1 queries cho mỗi dòng/cột. Chỉ trả các field có quyền xem; trường không cho phép phải bị loại ở backend, không chỉ ẩn cột.
17. Schema version/RowVersion bảo vệ batch writes; khi cấu hình vừa publish mới hoặc dữ liệu bị sửa bởi người khác, trả conflict rõ, bảo toàn các dirty rows ở UI.

### Kiểu dữ liệu giá trị

Ưu tiên typed storage có validator nhất quán (ví dụ StringValue, DecimalValue, DateValue, BoolValue, SelectedItemId) hoặc một cấu trúc typed JSON được giới hạn rõ schema; không dùng `sql_variant`/dynamic SQL để đơn giản hóa. Với multi-select phải bảo toàn thứ tự/định danh nếu cần và kiểm soát tham chiếu Items.

### Read-side Stored Procedures

Bổ sung các SP theo quy tắc `sp_{Module}_{Resource}_{Action}`, ví dụ:

- `sp_System_Form_GetConfigurableScreens`.
- `sp_System_Form_GetDefinitionByCode`.
- `sp_System_Form_GetDraftDetails`.
- `sp_System_Form_GetPublishedSchema`.
- `sp_System_Form_FieldValue_GetByRecord`.
- `sp_System_Form_FieldValue_GetByRecords` hoặc mở rộng SP Student Quick Entry hiện có để đọc hàng loạt typed values, tránh N+1 và bảo đảm scope/data-classification.
- `sp_System_Form_Collection_GetPublishedSchema` (Group/Columns/Binding/Placement đã được cấp quyền).
- `sp_System_Form_CustomCollection_GetRowsByTarget` và bulk query theo tập target IDs nếu Quick Entry hiển thị summary; server kiểm soát target/scope.
- Business Collection đọc qua **SP nghiệp vụ hiện có** hoặc mở rộng SP StudentAcademicResults phù hợp, không cho metadata chỉ định tên SP tùy ý.

Các SP GET phải dùng `ISpExecutor`, parameterized, whitelist sort, paging/TotalCount khi là danh sách; resource-scoped read chỉ trả các field và value được phép theo GBAC/target access. Không để SP có thể nhận bất kỳ `RecordId` nào rồi trả dữ liệu người khác.

### Migration

Handwritten SQL migration mới với thứ tự tiếp theo **theo file và history thực tế**, chạy runner chính thức, kiểm tra idempotency. Không sửa checksum lịch sử hay bypass migration runner. Nếu runner còn blocker nền tảng không thể xử lý trong phạm vi, báo `BLOCKED` và không báo migration PASS dựa trên script thay thế.

---

## 5. BACKEND SERVICE CONTRACTS & API

### 5.1. Các khái niệm và services

- `IFormRegistryService`: xác minh Screen, Tab, Section, các BindingKeys hợp lệ.
- `IFormDefinitionService`: tạo/sửa draft, field configuration, preview/publish/rollback.
- `IFormRuntimeReadService`: trả Published Schema và giá trị theo record, qua SP.
- `IFormValueWriteService`: validate và lưu giá trị động theo `TargetType/RecordId` đã xác thực.
- `IFormFieldBindingAdapter`: whitelist các existing business fields, thực thi qua Application Service của module sở hữu dữ liệu, không cross-module DbContext write tùy tiện.
- `IFormTargetResolver`: xác minh record có thật, hiệu lực quyền/scope, và ánh xạ target key → domain resource.
- `IFormGridSchemaService` (hoặc mở rộng runtime read service): trả **column metadata đã publish** cho registered GridKey cùng quyền xem/sửa và supported editors.
- `IFormGridBatchValueService` (hoặc tích hợp vào Student Quick Entry batch service): validate và lưu theo từng row cùng Student create/update, tránh hai đường ghi không nhất quán. Ưu tiên mở rộng service/contract hiện có, không tạo duplicate.
- `IFormCollectionRegistry` / `IFormBusinessCollectionAdapter` (hoặc abstraction tương đương hiện có): **code-registered allowlist** cho collection nghiệp vụ (GPA/Academic Results) với capability read/add/update/remove, row validators, scope/classification và RowVersion.
- `IFormCustomCollectionService`: generic Create/Update/Remove Rows + typed cell validation; không cho client tự chọn SQL table, service endpoint hoặc domain adapter.
- `IFormCollectionRuntimeReadService`: published group/columns, authorized row values và summary counts qua SP, tránh N+1.
- `IFormCollectionWriteService`: một entrypoint ứng dụng kiểm tra `GroupCode`, `ColumnCode`, schema version, target resource, rights, concurrency và đi đúng adapter/storage. Không tạo lớp trùng nếu service SYS-FORM-02 đã đủ dùng.

Nếu hệ thống đã có các interface tương đương, mở rộng thay vì nhân đôi.

### 5.2. API đề xuất — Admin

Dùng route chuẩn `/api/v1/system/forms` hoặc convention thực tế:

| Method | Route | Mục đích |
|---|---|---|
| GET | `/configurable-screens` | Screen/slot registry mà người dùng được phép cấu hình |
| GET | `/` | Danh sách form definitions |
| GET | `/{formCode}` | Chi tiết form, published/draft metadata |
| POST | `/` | Tạo form configuration cho screen đã đăng ký |
| POST | `/{formCode}/draft` | Tạo/clone draft version |
| PUT | `/{formCode}/draft` | Cập nhật sections/fields/validation/bindings |
| POST | `/{formCode}/preview` | Compile + validate + preview schema không publish |
| POST | `/{formCode}/publish` | Publish atomic với RowVersion |
| POST | `/{formCode}/rollback` | Publish lại snapshot đã phát hành bằng version mới hoặc áp quy tắc rollback an toàn |

Mỗi thao tác thay đổi phải kiểm tra permission. Không cho publish nếu slot/binding, Catalog, control type không hợp lệ hoặc field code trùng.

### 5.3. API đề xuất — Runtime

| Method | Route | Mục đích |
|---|---|---|
| GET | `/api/v1/system/form-runtime/{formCode}/schema` | Published schema đã lọc theo quyền của người xem |
| GET | `/api/v1/system/form-runtime/{formCode}/records/{recordId}/values` | Giá trị của record sau khi kiểm tra quyền đối tượng |
| PUT | `/api/v1/system/form-runtime/{formCode}/records/{recordId}/values` | Validate + lưu custom values (write permissions + RowVersion) |

**Grid Runtime API/contract bắt buộc (chọn cách mở rộng ít phá vỡ nhất):**

- `GET /api/v1/system/form-runtime/{formCode}/grid-schema?gridKey=STUDENT_QUICK_ENTRY`: trả cột động theo published version, thứ tự, visibility, editor, lookup binding, quyền, classification; chỉ từ GridKey đã đăng ký.
- `POST /api/v1/system/form-runtime/{formCode}/grid-values/query`: đọc typed values theo **tập RecordIds** đã được server xác thực scope (hoặc tích hợp vào existing Student Quick Entry GET/SP; không N+1).
- **Batch save:** ưu tiên mở rộng Student Quick Entry Batch Create/Update request với `customFields: { stableFieldCode: typedValue }`, `schemaVersion`, `rowVersion`, `clientRowId` và trả `rowResults` chứa `clientRowId/recordId/fieldErrors/status/newRowVersion`; không bắt client gửi tùy ý SQL column or target. Có thể dùng route tương đương theo convention hiện hành.
- Với dòng học viên mới chưa có PartyId: transaction tạo Party/Student → nhận ID → lưu custom values trong **cùng đơn vị giao dịch**, tránh orphan/partial data; trả PartyId và per-row status. Với chỉnh sửa, cùng validation/audit/concurrency giữa Drawer và Grid.
- Nếu module Batch API hiện có không thể atomic, thiết kế lại boundary ở Application Service (không thêm endpoint ghi độc lập dễ gây partial truth) và báo giới hạn thực tế; không tuyên bố cả dòng thành công khi chỉ Student lưu mà custom fields thất bại.

**Không xem runtime endpoints là kênh bypass Student Business APIs.** Khi lưu từ Student Profile Drawer, reuse transaction/application command hiện có nếu API có thể hỗ trợ atomic save. Nếu chưa thể atomic giữa Student Profile và custom fields, thiết kế rõ cơ chế commit/trạng thái lỗi và không báo toàn bộ Save thành công khi chỉ một phần được ghi. Không cho client tự chọn `TargetType` hoặc gán `RecordId` ngoài form target registry.

### 5.3B. Collection Runtime API/Contract (nếu chưa có tương đương)

Tất cả routes là **đề xuất**: điều chỉnh theo REST/API conventions và existing student endpoints, không tạo đường ghi thứ hai nếu đã có service domain.

| Method | Route minh họa | Ý nghĩa |
|---|---|---|
| GET | `/api/v1/system/form-runtime/{formCode}/collections/{groupCode}/schema` | Metadata group/cột đã publish được lọc theo quyền và placement |
| GET | `/api/v1/system/form-runtime/{formCode}/records/{recordId}/collections/{groupCode}` | Row list của record thuộc scope; Read SP hoặc Business SP |
| PUT/POST | `/api/v1/system/form-runtime/{formCode}/records/{recordId}/collections/{groupCode}/rows` | Create/Update/Remove batch theo row ID, `rowVersion`, `schemaVersion`, `clientRowId` |
| POST | `/api/v1/system/form-runtime/{formCode}/collections/{groupCode}/summaries/query` | Summary theo tập authorized RecordIds phục vụ Quick Entry, tránh N+1 |

**Bảo đảm:**
- Với `BUSINESS_COLLECTION`, controller gọi application adapter của bounded context, giữ nguyên domain rules; không trực tiếp `DbContext.Set<StudentAcademicResult>` từ module SystemForm.
- Với `CUSTOM_COLLECTION`, dùng generic storage, validate schema/cell types/Catalog membership tại backend và ghi Audit/RowVersion.
- User chỉ được gửi row values cho **group/columns đã publish**, `ReadOnly/Hidden/Restricted` không được ghi, mọi target/record được resolve từ server.
- Update/Delete xác định dòng bằng RowId thật và RowVersion; không dùng index dòng làm identity. ClientRowId tạm chỉ phục vụ báo lỗi batch.
- `removedRowIds` không gây xóa toàn bộ collection rồi insert lại. Transaction đảm bảo không partial row silent success; phản hồi per-row/per-cell errors theo API envelope hiện hành.
- Parent student chưa tồn tại: không cho ghi orphan collection. Nếu cần lưu cùng lệnh tạo Student thì mở rộng application transaction thích hợp; nếu chưa hỗ trợ transactional create+collection, UX yêu cầu lưu học viên trước rồi mới thêm collection và báo rõ.
- `BUSINESS_COLLECTION` bảo mật không yếu hơn resource gốc. `CUSTOM_COLLECTION` chỉ hỗ trợ classification đã được enforce end-to-end. Không expose GPA/thu nhập nhạy cảm qua generic form lookup.

**Contract minh họa (không phải API đã tồn tại):**

```json
{
  "formCode": "STUDENT_PROFILE",
  "groupCode": "ACADEMIC_RESULTS",
  "componentType": "REPEATABLE_GRID",
  "bindingMode": "BUSINESS_COLLECTION",
  "bindingKey": "student.academicResults",
  "display": {
    "drawer": {"tabKey": "EDUCATION", "sectionKey": "ACADEMIC_RESULTS"},
    "quickEntry": {"gridKey": "STUDENT_QUICK_ENTRY", "mode": "SUMMARY_EDITOR", "label": "GPA ĐH/CĐ"}
  },
  "columns": [
    {"code":"education_type","type":"SELECT","label":"Bậc học","required":true},
    {"code":"year_number","type":"NUMBER","label":"Năm học","required":true},
    {"code":"gpa","type":"NUMBER","label":"Điểm GPA","required":false},
    {"code":"grading_scale","type":"SELECT","label":"Thang điểm","required":false}
  ]
}
```

**Chú ý GPA:** không tạo mặc định 3 bản ghi thực chứa `GPA=0`. Nếu UX muốn sẵn 3 dòng, chỉ tạo **draft rows chưa lưu**, GPA trống = `null`. Không bắt buộc người dùng có GPA đủ 3 năm. Validate điểm theo đúng thang được chọn và quy tắc nghiệp vụ đã có, không tự chuyển 4↔10.

### 5.4. Quy tắc validate backend

- Type, max length, min/max, required, default, number precision, date formatting, Catalog membership, active selection, no duplicate values.
- Validate field thuộc **published** definition đang hiệu lực; client submit version/ETag và kiểm soát stale metadata (409 nếu không tương thích).
- Không nhận keys không định nghĩa, không nhận field `ReadOnly`, không cho set `EXISTING_FIELD` qua generic custom values endpoint.
- Strict JSON parsing và giới hạn số trường, kích thước payload, số giá trị select.
- Normalize lỗi theo API Error Envelope hiện có; lỗi field-specific, 403, 404, 409 rõ ràng.
- Dynamic form không tạo quyền mới trên business object; quyền xem/sửa phải thỏa **cả form-field access và Student/target resource access**.

### 5.5. Caching

Cache Published Schema và Catalog Lookup bằng cơ chế sẵn có. Publish/rollback và Catalog Item changes phải invalidate cache liên quan. Tránh reload/redeploy ứng dụng, nhưng không cam kết realtime tuyệt đối nếu kiến trúc không có cơ chế push; bảo đảm dữ liệu mới xuất hiện khi tải lại hoặc refetch/invalidation.

---

## 6. DIRECT GBAC, DATA CLASSIFICATION, AUDIT

Đề xuất các permission codes (kiểm tra convention và registry trước):

- `system.form.view` — xem cấu hình.
- `system.form.manage` — sửa draft.
- `system.form.publish` — publish/rollback; không mặc định bao gồm trong manage.

Runtime phải kiểm tra **permission của target module**, ví dụ quyền Student Profile đã đăng ký; không chỉ `system.form.view`.

**Fail-closed** trong Controller/Application Services và Read-side theo scope. Field-level visibility không chỉ là ẩn JSX: backend phải lọc field và field value không được phép. Không cho cấu hình field đánh dấu `Public` để đọc dữ liệu gốc `Confidential` bị hạn chế. Classification hiệu lực không được yếu hơn classification của field nguồn/record.

- Audit đầy đủ: draft changed, publish/rollback (actor, old/new version, timestamp), custom value CRUD, không ghi raw sensitive values nếu auditing policy yêu cầu masking.
- RowVersion xung đột trả 409.
- Không tạo role/hardcode `ADMINISTRATORS` để bypass.
- Không dùng form metadata để gọi arbitrary SQL, arbitrary API hoặc thực thi JavaScript do admin nhập (XSS/RCE).
- Cấu hình label/help text xử lý như text an toàn; không render HTML trực tiếp từ metadata.
- Hạn chế quyền publish ở nhóm quản trị được ủy quyền qua GBAC.

---

## 7. FRONTEND — CẤU HÌNH DANH MỤC VÀ MÀN HÌNH

### 7.1. Entry point

Giữ nguyên `/admin/reference-data`. Từ Catalog Detail, thêm nút hoặc tab **“Áp dụng vào biểu mẫu”**. Cho xem nơi Catalog đang được dùng, thêm binding mới, preview và điều hướng tới quản trị Form Configuration. Không sao chép CRUD Catalog/Items.

Nếu có một trang quản trị form riêng thì đăng ký trong System Features và menu phù hợp, nhưng **đường vào từ Reference Data phải dễ sử dụng**.

### 7.2. Luồng Wizard quản trị

1. **Chọn Catalog**: lấy từ `System_MasterDataCatalogs`.
2. **Chọn phân hệ sử dụng**: `System_Modules`, không thay đổi `OwnerModule` của Catalog.
3. **Chọn màn hình**: chỉ Screen Features đã được `FormRegistry` cho phép cấu hình.
4. **Chọn tab/section/slot**: lấy từ registered locations, không nhập tùy ý route/component.
5. **Cấu hình field**: `FieldCode`, Label, ControlType, Required, Default, DisplayOrder, Visible/Editable, Classification, BindingMode.
6. **Preview** trong UI layout thật (ở mức có thể chứng minh), nêu các validation issues.
7. **Đối với mỗi field**, chọn vị trí hiển thị: `Drawer`, `Quick Entry DataGrid` hoặc `Both` và cấu hình riêng **GridKey đã đăng ký**, Cell Editor, Column Header, DisplayOrder, Width, DefaultVisible, ReadOnly/Editable (theo quyền); bắt buộc kiểm tra khả năng editor trong Common DataGrid.
8. **Preview cả Drawer và Grid**: thấy field ở tab và cột Grid đúng vị trí, kiểm tra editor trên dòng mẫu nhưng không ghi dữ liệu runtime.
9. **Save Draft / Publish**; confirm và hiển thị version, trạng thái, lịch sử. Chỉ publish khi toàn bộ placements hợp lệ và không trùng cột hiện tại.
10. **Repeatable Group Wizard:** cho chọn `ComponentType=REPEATABLE_GRID`, nguồn `BUSINESS_COLLECTION` từ allowlist (ví dụ `student.academicResults`) **hoặc** `CUSTOM_COLLECTION`; nhập Group Label, cột, loại cell editor, required, thứ tự, max rows, placement Drawer và Quick Entry `SUMMARY_EDITOR`; preview dữ liệu nhiều dòng và error states.
11. **Publish validation:** bắt buộc xác minh binding/adapter tồn tại, các cột tương thích với domain contract, common grid cell editor thực sự hỗ trợ; không cho publish group không có quyền đọc/ghi đúng hoặc không thể lưu. Custom collection phải được chứng minh lưu/đọc thật qua generic service.

Khi `EXISTING_FIELD` thì người dùng chỉ chọn từ whitelist binding keys backend trả về. Khi `DYNAMIC_VALUE` tạo field mở rộng mà không cần sửa schema nghiệp vụ.

### 7.3. Common UI Components

Bắt buộc reuse `frontend/src/components/common/`: `PageContainer`, `SideDrawer`, `DataGrid`, Form Inputs, `Select`, `ConfirmDialog`, `Can/RequireAuth`; React TS strict, TanStack Query. Không đưa thêm UI library nếu không cần. Không xây Form Builder drag/drop mới.

### 7.4. Runtime Renderer

Tạo **một shared `DynamicFieldRenderer`** đọc metadata đã publish và hiển thị đúng slot tại `STUDENT_PROFILE` Drawer:

- TEXT → Input, TEXTAREA → Textarea.
- NUMBER → numeric input có locale-safe parsing.
- DATE → DatePicker/input date theo convention.
- BOOLEAN → checkbox/switch.
- SELECT/RADIO → items từ Catalog lookup.
- MULTISELECT → multi-option input từ Common Components nếu sẵn có; nếu thiếu, mở rộng tối thiểu.
- Required/disabled/readonly/field-errors/unsaved changes.
- Chỉ render field được backend cho phép; không tin field visibility client để bảo mật.
- Loading, Empty, Error, Success, 403, 409 đầy đủ.

Gắn renderer vào slot thật trong Drawer **không tạo trang Student Profile mới và không phá layout tab đã có**. Giữ trạng thái khi chuyển tab. Đồng thời field có placement Grid phải được `DynamicGridColumnFactory` render trên Quick Entry. Một field mới publish phải xuất hiện ở các surface được chọn sau reload/refetch, không rebuild frontend.

### 7.5. Quick Entry/DataGrid — **BẮT BUỘC TRONG MVP**

**Đây là thay đổi PO ưu tiên cao, thay thế mọi câu trước đó nói Grid optional / OUT OF MVP.** Màn hình Quick Entry của Student Directory đang sử dụng Common DataGrid và có thêm dòng, sửa ô, paste Excel, lưu batch. Bắt buộc **tái sử dụng chính DataGrid và tiện ích có sẵn** ở `frontend/src/components/common/`, không copy/replace grid, không cài spreadsheet library mới.

**Runtime flow (không code riêng theo field):**

1. Khi mở `STUDENT_QUICK_ENTRY`, gọi **published Grid schema** của registered form/feature; trả danh sách field placements có `Surface=QUICK_ENTRY_GRID`, được phép xem, cùng `FieldCode`, `Label`, `Type`, `CatalogCode/Id`, `Editable`, `DefaultVisible`, `ColumnOrder`, `ColumnWidth`, `SchemaVersion`.
2. Tạo `dynamicColumnDefs` bằng **one shared `DynamicGridColumnFactory` / column adapter** dựa trên field type, **merge với static columns** hiện có theo stable key; không đăng ký thủ công JSX/column mỗi lần tạo danh mục. Không cho trùng/bẻ khóa cột sẵn có. Cột mới publish tự xuất hiện sau schema refetch/reload, không deploy.
3. `DefaultVisible=true` → tự hiện trên Grid; `false` → xuất hiện trong **Cột hiển thị** nếu user có quyền. User column preferences hiện có phải được **merge với schema mới**, không khiến cột newly published vô tình biến mất vì một snapshot preferences cũ.
4. Map cell editors qua Common DataGrid: `TEXT/TEXTAREA` → text editor (textarea chỉ nếu Grid hỗ trợ), `NUMBER` → number editor, `DATE` → date editor, `BOOLEAN` → checkbox, `SELECT` → searchable lookup select, `RADIO` → select tương đương nếu approved, `MULTISELECT` → multi-select editor nếu thực sự hỗ trợ. Nếu không có editor an toàn, reject Grid-editable placement ở bước Preview/Publish; cho phép Drawer-only hoặc readonly grid khi đã xác minh.
5. Khi dán nhiều ô từ Excel, mapping theo **column field identity**, không dựa vào column index thuần khi có ẩn/hiện; chuẩn hóa kiểu dữ liệu, parse date/number theo convention, map label/code của Item sang ItemId chỉ khi không mơ hồ; các giá trị không tồn tại hoặc ambiguous phải báo lỗi từng ô, **không tự tạo Item** và **không ghi DB lúc Paste**.
6. Hiển thị dirty/invalid/saving/saved/conflict theo cell và row; không mất draft khi filter, thay đổi cột, chuyển chế độ hoặc API thất bại. Hỗ trợ focus/navigation/scroll theo khả năng grid hiện hữu; không tạo Excel engine mới.
7. Grid load values của nhiều students **theo bulk/SP** hoặc qua Student Quick Entry read contract hiện có, tránh từng cell/row gọi API (N+1). Mỗi row có stable PartyId/RecordId từ server, draft mới dùng `clientRowId` tạm, không tự tạo GUID như identity thật nếu chưa lưu.
8. **Batch Save** dùng Student Business Application Service hiện hành, gửi static fields cùng custom field values và schema version; backend phân quyền, validate, xử lý transaction và audit từng row; trả thành công/thất bại theo row+field. Dòng mới phải tạo Student + custom fields một cách nhất quán. Cho sửa nhiều dòng, retry dòng lỗi, không double-submit.
9. **Drawer/Grid đồng bộ 2 chiều** qua cùng stable field/code, một nguồn typed values, invalidation của Student data + Form Field Values + Catalog lookups. Đóng Grid, mở Drawer và ngược lại phải thấy giá trị vừa lưu.
10. `Required`, read-only, field-level/target-scope GBAC và data classification phải có hiệu lực tại API/SP. Cột hidden hoặc user không có quyền không được trả sensitive value. Quick Entry không được gửi/ghi vào existing business field nếu binding adapter không được whitelist cho Grid writes.
11. **Versioning:** Publish/rollback cấu hình phải cập nhật Grid schema; đang nhập dở và schema đổi thì không được tự xóa dữ liệu; khi save stale schema, trả conflict có thể xử lý và preserve dirty rows. Removed/hidden fields phải giữ historical values hợp lệ.
12. Grid chỉ hỗ trợ **primitive/simple custom fields** (Text, Number, Date, Boolean, Reference Data single-select; MultiSelect nếu supported). Các collection/sub-grid GPA, gia đình, thu nhập, tài liệu vẫn qua Drawer/domain APIs, không tự tạo cột lưu JSON/string để né model.

**Mẫu contract khái niệm (Agent chuẩn hóa theo DTO hiện có):**

```json
{
  "gridKey": "STUDENT_QUICK_ENTRY",
  "formCode": "STUDENT_PROFILE",
  "schemaVersion": 3,
  "columns": [
    {
      "fieldCode": "student_lead_source",
      "label": "Nguồn biết đến SHD",
      "dataType": "SELECT",
      "bindingMode": "DYNAMIC_VALUE",
      "catalogCode": "STUDENT_LEAD_SOURCE",
      "defaultVisible": true,
      "editable": true,
      "columnOrder": 80
    }
  ]
}
```

Đây là **hợp đồng minh họa**, không phải yêu cầu tạo DTO/API trùng với code hiện có. Bắt buộc ánh xạ sang đúng registry và API conventions thực tế.

### 7.5B. Repeatable Group Renderer — Editable Sub-Grid + Quick Entry Summary

**Case bắt buộc từ màn hình thực tế:** `KẾT QUẢ HỌC TẬP ĐẠI HỌC / CAO ĐẲNG (3)` đang hiển thị thành **3 card lớn** (`Bậc học`, `Năm học`, `Điểm GPA`, `Thang điểm`). Phải cải tiến thành **một bảng nhập nhiều dòng** trong tab `Học vấn & Nhân thân`, theo Common DataGrid thực tế. Không làm lại cả Drawer hoặc phá các tab khác.

**Drawer Editable Sub-Grid:**
1. Header gọn: `Kết quả học tập Đại học / Cao đẳng` + số dòng + nút `Thêm năm học`.
2. Cột: `Bậc học | Năm học | GPA | Thang điểm | Thao tác` (cấu hình từ published group metadata; với Business Adapter GPA, giữ đúng domain semantics).
3. Cell editors: Select bậc học, Number/Year index, Decimal GPA, Select thang điểm; hỗ trợ keyboard/Tab và validation theo ô nếu Common DataGrid có.
4. Cho thêm dòng, cập nhật, gỡ dòng (theo quyền và chính sách); hiển thị dirty/error/disabled/saving/conflict rõ ràng; giữ draft khi chuyển tab hoặc API lỗi.
5. Nếu hồ sơ chưa có academic result, hiển thị empty state + CTA hoặc gợi ý dòng mẫu trong UI **không ghi DB**; GPA rỗng hiển thị `—` thay vì `0` giả.
6. Dùng lại React hooks/Query cache/DTOs của Student hiện tại; cập nhật state ở cùng nguồn cho child rows, không fetch mỗi cell; giữ sticky Save/Cancel của Drawer.
7. Nếu Common DataGrid không hỗ trợ dense sub-grid trong Drawer, dùng **adapter/wrapper mỏng** quanh Common DataGrid hoặc repeating rows hiện có theo rules; không copy DataGrid hay thêm grid library.
8. Chỉ hiển thị GPA hợp lệ, không cho cùng một target có bản ghi trùng cùng `(educationType, yearNumber)` trong phạm vi domain xác định; không tự trộn Cao đẳng và Đại học nếu dataset có nhiều chương trình khác nhau.

**Student Quick Entry chính (Excel-like):**
1. Với nhóm lặp, xuất hiện **một cột summary** theo metadata `SUMMARY_EDITOR`, ví dụ `GPA ĐH/CĐ: 3 năm` hoặc `Chưa có`; không dàn 4×N columns và không ép JSON/text.
2. Click summary cell hoặc nút edit mở đúng **Drawer/Popover editor theo học viên của dòng đó**, dùng cùng RepeatableGridRenderer/adapter và quyền.
3. Với dòng Student đã lưu, có thể đọc và chỉnh sửa collection qua entry editor, save/reload và trở về Grid thấy summary cập nhật.
4. Với dòng Student mới chưa lưu, giữ collection draft theo `clientRowId` nếu workflow đang có cơ chế transaction đúng; nếu chưa có, yêu cầu **Lưu học viên trước khi nhập GPA** và không tạo orphan. Không hứa batch atomic khi contract chưa hỗ trợ.
5. Publish group mới được đăng ký cho Grid làm summary column tự xuất hiện sau refetch/reload; user column visibility merge theo convention; thay đổi hidden/readonly không được mất persisted rows.
6. Không bắt buộc Excel paste nhiều hàng *bên trong collection* ở MVP nếu Common DataGrid không có; **Quick Entry chính phải giữ** paste và batch save trường đơn đang hoạt động.

**Khả năng tái sử dụng cho các bảng khác:** Với `FamilyMembers` và `FamilyIncomePeriods`, khi có Business Collection Adapter đã đăng ký, dùng cùng renderer và summary-editor mà không viết lại Grid; không tự mở thêm nghiệp vụ thu nhập hoặc chuyển dữ liệu Confidential thành Custom Collection.

### 7.6. UX

Full-width ERP layouts như hiện hành; toolbar gọn, preview rõ, feedback publish; không khoảng trắng dư, không phình modal vô lý, keyboard access, focus management, unsaved changes guard; breadcrumbs: Reference Data → Catalog → Form Application. Không sửa Global Layout không liên quan.

---

## 8. VERSIONING, PUBLISH, SAFETY & MIGRATION CỦA FIELD

Các tình huống bắt buộc xử lý:

- Draft thay đổi **không ảnh hưởng** màn hình đang dùng published schema.
- Publish với config invalid → bị chặn, trả field-level errors.
- Hai admin publish đồng thời → 409, không tạo hai active versions.
- Rollback → restore schema snapshot mà không xóa custom field values.
- Rename label/order/required không làm mất dữ liệu.
- Field đang có dữ liệu: không hard delete hoặc đổi FieldCode/TargetType vô điều kiện.
- Item Catalog inactive → dữ liệu cũ hiển thị dạng lịch sử; new selection theo active rules.
- Hidden/disabled field **không bị xóa giá trị khi form save** trừ khi có action rõ ràng và được phép.
- Field có data classification nhạy cảm: backend enforce masking/permissions; không để Admin UI cấu hình bypass.
- Registry screen/tab/slot **hoặc GridKey** thay đổi theo code deploy: phát hiện orphan bindings, không render sai vị trí im lặng.
- Khi hai surface cùng sửa một custom field, **cùng concurrency và cùng value**; không có `DrawerValue`/`GridValue` độc lập.
- Grid schema đang được người dùng chỉnh sửa mà Publish phiên bản mới → bảo toàn dữ liệu nháp, hiển thị conflict nếu field/type không còn tương thích; không tự ghi dữ liệu cũ vào schema mới.
- Thay đổi `DefaultVisible`, `ColumnOrder` không phá vỡ user column preferences; không lộ trường restricted chỉ vì preference cũ giữ key.
- Kiểm tra quota: tối đa fields/columns hiển thị, field count per batch, bulk fetch paging/limits phù hợp codebase, chống payload quá lớn.
- Collection `GroupCode/ColumnCode` immutable khi có dữ liệu; thay đổi label/order hợp lệ, còn đổi column type/catalog/source binding cần compatibility check và migration rõ; rollback không xóa persisted rows.
- Draft/Preview không tạo dữ liệu người dùng; 3 dòng GPA mẫu không phải 3 SQL records; `null GPA` khác `0 GPA`.
- Dữ liệu `BUSINESS_COLLECTION` do bounded context sở hữu; metadata không tự cấp quyền bỏ qua domain validation và không tự cho phép hard-delete.
- Xóa/gỡ dòng custom collection cần tombstone/audit hoặc chính sách giữ lịch sử phù hợp; không ghi đè mọi RowId bằng delete-all+insert-all; kiểm tra optimistic concurrency trên từng row.
- Summary Quick Entry chỉ trả count/summary mà user được quyền biết. Nếu không có quyền xem collection, không trả count; không suy ra sự tồn tại hồ sơ nhạy cảm.

---

## 9. PHÂN CÔNG AGENTS & THỨ TỰ THỰC THI

| Giai đoạn | Chủ trì | Giao việc |
|---|---|---|
| 1. Audit baseline | Master + Agents | Tìm existing entities/contracts/slots, xác định reuse và gaps, chốt minimal design dựa trên code |
| 2. DB | Database Agent | Registry metadata, versions, stable field IDs, typed values, constraints/indexes, SP reads, migrations |
| 3. Backend | Backend Agent | Validators, GBAC, field binding adapters, target resolver, config/publish/runtime APIs, Audit |
| 4. Admin UI | Frontend Agent | Catalog → Applied Forms, wizard, draft, preview, publish, version history |
| 5. Student Integration | Frontend + Backend | Register `STUDENT_PROFILE` slots **và** `STUDENT_QUICK_ENTRY` GridKey; Drawer renderer + Grid column factory + read bulk + Batch Save dynamic fields |
| 5B. Repeatable Groups | Database + Backend + Frontend | Business Collection allowlist + Custom Collection typed storage + Common DataGrid sub-grid + Quick Entry summary/editor; GPA thực tế từ card → grid |
| 6. QA | QA Agent | Unit, DB integration, HTTP E2E, authorization, publish, rollback, value persistence |
| 7. Handoff | Master | Một báo cáo, kết luận theo AC, blockers và next actions |

Có thể thực thi song song những phần độc lập; **không cho nhiều agents cùng sửa một file**. Không dừng ở spec/report. Không vượt scope vào nghiệp vụ Student Directory đang ổn định.

---

## 10. ACCEPTANCE CRITERIA — BẮT BUỘC

| AC | Kiểm chứng |
|---|---|
| FORM-01 | Quản trị viên xem được các module/screen/section/slot thực sự có trong registry |
| FORM-02 | Từ Catalog đã có, chọn được màn hình và tab để áp dụng mà không sửa `OwnerModule` |
| FORM-03 | Tạo được draft field Select dùng Catalog và Items hiện có |
| FORM-04 | Preview hiển thị cấu hình nhưng không ảnh hưởng published runtime |
| FORM-05 | Publish tạo một active immutable version, đồng thời refresh/invalidate schema cache |
| FORM-06 | Dropdown tự xuất hiện trong Student Profile Drawer đúng tab/section/slot sau publish, không frontend redeploy |
| FORM-07 | Giá trị Custom Field Save → SQL Server → GET → đóng/mở Drawer vẫn giữ nguyên |
| FORM-08 | Cập nhật Items của Catalog phản ánh tới dropdown sau refetch/invalidation, không code CRUD mới |
| FORM-09 | Existing business field binding dùng allowlisted adapter, không generic direct SQL writes |
| FORM-10 | Field dynamic không nhận values sai type, sai Catalog, inactive new Item, unknown/readonly FieldCode |
| FORM-11 | MULTISELECT lưu/đọc đủ nhiều Items cùng Catalog, chống duplicate |
| FORM-12 | Cấu hình required/visible/readonly/ordering hoạt động và không xóa giá trị ẩn |
| FORM-13 | Permission: admin draft không mặc định được publish; non-admin không thể bypass qua API |
| FORM-14 | Target record/LegalEntity/Branch ngoài scope trả 403/404 phù hợp, không rò field values |
| FORM-15 | Concurrency 409 trên sửa draft/publish và sửa field values |
| FORM-16 | Rollback phục hồi schema hợp lệ, giữ nguyên dữ liệu có trước |
| FORM-17 | Không XSS/injection qua Label, Description, JSON validation/binding config |
| FORM-18 | Audit có dấu vết thay đổi field config/publish/values với masking cần thiết |
| FORM-19 | Không regression CRUD Reference Data, Items, Student Directory hoặc Common DataGrid/Drawer |
| FORM-20 | Migration runner/idempotency, backend build/tests, frontend production build có log thực tế |
| FORM-21 | HTTP E2E trên SQL Server thật thực thi đủ Create Catalog/Items → Bind → Publish → Student Save/Reload → Permissions |
| FORM-22 | Các màn hình chưa tích hợp runtime được báo rõ `NOT IMPLEMENTED`, không quảng cáo hỗ trợ toàn ERP |

**Acceptance Criteria bổ sung — Dynamic Quick Entry bắt buộc:**

| AC | Kiểm chứng |
|---|---|
| GRID-01 | Admin chọn được `DRAWER`, `QUICK_ENTRY_GRID` hoặc `BOTH` theo registered screen/slot/grid |
| GRID-02 | Preview hiển thị đúng tab Drawer và vị trí cột Grid, chưa ảnh hưởng published runtime |
| GRID-03 | Publish `DefaultVisible=true` làm cột tự xuất hiện trên Student Quick Entry **không sửa code/deploy**, với đúng label/order |
| GRID-04 | `DefaultVisible=false` ẩn mặc định nhưng có thể bật trong Cột hiển thị nếu có quyền; preferences cũ không che cột mới ngoài ý muốn |
| GRID-05 | Cell editor tương ứng Text/Number/Date/Boolean/Select hoạt động bằng Common DataGrid; loại không hỗ trợ bị chặn publish Grid-editable |
| GRID-06 | Select tải đúng Items của Catalog, từ chối value không tồn tại, không thuộc Catalog hoặc inactive khi chọn mới |
| GRID-07 | Paste Excel nhiều ô/dòng map đúng dynamic field, validate theo ô, không tự save hoặc tự tạo Reference Data |
| GRID-08 | Tạo mới 2+ học viên trên Grid, Batch Save đồng thời static/custom values, SQL Server có đủ values và không có orphan |
| GRID-09 | Sửa nhiều học viên đã tồn tại trên Grid, lưu thành công, mở Drawer thấy giá trị mới và ngược lại |
| GRID-10 | Partial failures trả lỗi đúng row/cell, bảo toàn dirty rows; double-submit bị ngăn |
| GRID-11 | User ngoài quyền target/field/scope không xem hoặc sửa được cột/giá trị qua UI **và** API/SP; non-admin 403 được kiểm chứng |
| GRID-12 | Stale RowVersion hoặc schema version trả 409, Grid giữ draft và cho retry hợp lệ |
| GRID-13 | Grid load values theo bulk/SP, không có API call N+1 theo số lượng row/cell |
| GRID-14 | Publish/rollback/hide field không gây mất values lịch sử và không gây regression static columns/keyboard/paste của Common DataGrid |
| GRID-15 | Browser E2E có bằng chứng: Catalog→Both→Publish→cột tự hiện→Paste→Batch Save→Reload→Drawer cross-check; không chỉ test bằng mock |

**Acceptance Criteria bổ sung — SYS-FORM-03 Repeatable Groups (bắt buộc):**

| AC | Kiểm chứng |
|---|---|
| COLL-01 | Registry/admin có `ComponentType=REPEATABLE_GRID`, group stable code, columns, source binding và Drawer/Grid placement |
| COLL-02 | Chọn `BUSINESS_COLLECTION` chỉ từ allowlist adapters; không nhận tùy ý tên bảng, SP, API hoặc JS |
| COLL-03 | Preview render editable sub-grid, nhưng không tạo dữ liệu thật trước Publish/Save |
| COLL-04 | Publish group GPA `student.academicResults` làm sub-grid xuất hiện đúng tab Học vấn & Nhân thân không code riêng theo field |
| COLL-05 | Giao diện GPA từ 3 card thành 1 editable grid với Bậc học/Năm học/GPA/Thang điểm/Thao tác, tái sử dụng Common DataGrid |
| COLL-06 | Có thể thêm/sửa/gỡ năm học; 3 dòng mẫu nếu có chỉ là client draft, không tự ghi GPA=0 hoặc phát sinh 3 rows không có dữ liệu |
| COLL-07 | GPA null khác 0; decimals/range kiểm tra theo grading scale; cấm duplicate `(educationType, academicYear)` theo business scope đã xác nhận |
| COLL-08 | Đóng/mở lại Drawer, reload và đọc từ SQL Server thấy row identity, data và RowVersion chính xác |
| COLL-09 | Sửa một row không delete-all/reinsert-all các row khác; audit và concurrency per-row hoạt động |
| COLL-10 | Quick Entry tự có **summary column GPA** khi được Publish `SUMMARY_EDITOR`, mở editor dòng con đúng Student và lưu/refresh summary |
| COLL-11 | Dòng học viên mới chưa có PartyId không tạo orphan; nếu chưa hỗ trợ atomic, UI buộc Save Student trước và có thông báo rõ |
| COLL-12 | Admin cấu hình **CUSTOM_COLLECTION** mới, ví dụ Lịch sử CLB (Tên, Năm, Ghi chú), Publish → thêm/sửa/xóa/reload không cần code CRUD/schema riêng |
| COLL-13 | Custom rows validate kiểu dữ liệu, required, catalog lookup, max rows, schema version và payload size từ backend |
| COLL-14 | Không chuyển GPA/Family/Income với business rules sang generic Custom Collection để bypass domain rules |
| COLL-15 | GBAC/Scope/Classification, 403 khi thiếu quyền; summary hidden nếu thiếu quyền xem; không lộ dữ liệu qua bulk endpoint |
| COLL-16 | Stale RowVersion/schema version → 409, dữ liệu đang sửa còn trong UI; retry hợp lệ không ghi đè im lặng |
| COLL-17 | Rename/reorder/publish/rollback giữ rows; thay đổi incompatible type/source bị chặn hoặc có migration plan được duyệt |
| COLL-18 | Một bảng Gia đình/Thu nhập có adapter hợp lệ có thể tái dùng renderer mà không tạo form grid khác; nếu chưa có adapter, thể hiện `NOT IMPLEMENTED` rõ ràng |
| COLL-19 | API/SQL integration test thật cho Business GPA và Custom Collection, test xóa/sửa đồng thời, không orphan/N+1 |
| COLL-20 | Browser E2E có ảnh/bằng chứng: Publish → Drawer subgrid + Quick Entry summary → Save → Reload; các form/danh sách cũ không regression |

**Lưu ý:** Test giao diện không thay thế test permission/DB. PASS phải có lệnh và kết quả thực thi hoặc browser evidence; phần chưa kiểm chứng dùng `NOT VERIFIED`.

---

## 11. HƯỚNG DẪN QA & E2E CHI TIẾT

**Positive flow:**

1. Đăng nhập DEV với account có quyền phù hợp; vào `/admin/reference-data`.
2. Tạo Catalog `STUDENT_LEAD_SOURCE` *chỉ nếu chưa tồn tại*; thêm Items `FACEBOOK`, `TIKTOK`, `WEBSITE` và `REFERRAL` theo quy tắc hiện có; không biến dữ liệu demo thành seed chính thức Production.
3. Vào “Áp dụng vào biểu mẫu”; chọn Student → Hồ sơ học viên → Thông tin chung → section đã đăng ký.
4. FieldCode `student_lead_source`, Control `SELECT`, Binding `DYNAMIC_VALUE`, Catalog `STUDENT_LEAD_SOURCE`.
5. Save Draft; kiểm tra field **chưa hiển thị** trong runtime.
6. Preview; Publish.
7. Mở một học viên DEV có quyền; kiểm tra field tự hiện đúng vị trí.
8. Chọn `FACEBOOK`; Save qua API thực; verify SQL; reload trang, field giữ nguyên.
9. Thêm Item `ZALO` và kiểm tra dropdown được cập nhật sau refetch/invalidation, không frontend deploy.
10. Chuyển field sang readonly/hidden bằng draft+publish; dữ liệu cũ không bị xóa.
11. Rollback; xác nhận field/giá trị vẫn toàn vẹn.

**Bắt buộc thêm Quick Entry E2E:**

1. Trong wizard của `STUDENT_LEAD_SOURCE`, chọn `DisplayTargets=BOTH`, GridKey `STUDENT_QUICK_ENTRY`, `DefaultVisible=true`, `Editable=true`, ColumnOrder ở cuối nhóm thông tin liên hệ.
2. Preview phải cho thấy Dropdown trong Drawer **và cột Select trên Grid**; draft chưa làm cột xuất hiện runtime.
3. Publish; mở **Nhập nhanh Excel**: cột “Nguồn biết đến SHD” tự xuất hiện mà không thay TSX/column defs hoặc rebuild.
4. Nhập một bản ghi mới cùng `FACEBOOK` ở cột động; paste 2 dòng kèm `TIKTOK`/`WEBSITE`; Save; xác minh Party/Student và typed custom field values trong SQL Server.
5. Sửa một học viên hiện có từ `FACEBOOK` → `TIKTOK` trên Grid; Batch Save; mở Drawer thấy `TIKTOK`. Sửa từ Drawer → `WEBSITE`; refresh Grid thấy `WEBSITE`.
6. Thử value không thuộc Catalog, value inactive, item label mơ hồ, Required trống; kiểm chứng lỗi đúng cell, không ghi sai và không mất draft.
7. Thử non-admin chỉ có quyền view hoặc ngoài scope; xác minh không thể xem/sửa dữ liệu bị cấm cả trong bulk API lẫn Grid.
8. Publish thêm một cột mới `TEXT` và thử `DefaultVisible=false`; bảo đảm user preferences merge với registry để có thể bật cột trong “Cột hiển thị”.
9. Giữ Grid đang sửa dở trong khi publish schema version mới; thử Batch Save, kiểm chứng conflict có xử lý, không mất dữ liệu nháp.
10. Thử edit/paste/keyboard cơ bản của Common DataGrid sau thay đổi trên ít nhất một màn hình khác, xác minh không regression.

**Repeatable Group E2E — BẮT BUỘC:**

1. Kiểm tra UI GPA thật: chụp trước/sau, xác minh trước là 3 card (nếu code hiện tại vẫn như vậy) và sau là một bảng con gọn. Không dùng ảnh mockup làm bằng chứng.
2. Registry khai báo `ACADEMIC_RESULTS` → `REPEATABLE_GRID` → `BUSINESS_COLLECTION` → `student.academicResults`; columns level, year, gpa, grading scale; Drawer slot `EDUCATION`; Quick Entry `SUMMARY_EDITOR`.
3. Draft/Preview chưa thay đổi runtime; Publish rồi reload hồ sơ thì Sub-grid xuất hiện; không phải sửa code theo từng group khi admin đổi label/order.
4. Add 3 dòng (năm 1, 2, 3) với GPA hợp lệ và một dòng null để chứng minh không tự coi trống là 0; Save; SQL read / reload kiểm tra đúng rows.
5. Update riêng GPA năm 2, giữ nguyên RowIds năm 1 và 3; thử stale rowversion trả 409, UI không mất draft; thử duplicate năm theo cấp học bị chặn.
6. Quick Entry xuất hiện cột `GPA ĐH/CĐ`, hiển thị số dòng/snapshot mà user được phép biết, click mở đúng editor record, edit/save/refetch; không cần tạo cột `GPA_1...GPA_N`.
7. Tạo Custom Collection `CLUB_HISTORY_TEST` *chỉ trên DEV, dữ liệu synthetic*, columns ClubName (text), Year (number), Notes (textarea), target Student Profile. Publish; thêm hai dòng/sửa/xóa/reload; chứng minh không có migration mới riêng cho group này.
8. Test actor ngoài scope: không đọc danh sách dòng, summary count hoặc ghi được; audit log hợp lệ; rollback field label/order không xóa rows; nếu user có quyền form admin nhưng không có Student data access vẫn 403/404.
9. Kiểm thử ít nhất một màn hình khác sử dụng Common DataGrid để phát hiện regression.

**Negative tests:**

- `SELECT` nhận ItemId thuộc Catalog khác → 400.
- Config field trùng `FieldCode` → 400/409.
- `Required` thiếu giá trị → validation detail có đúng field.
- Non-admin chỉnh cấu hình/publish → 403.
- Có quyền Form Admin nhưng không có quyền Student Record → 403/404; không lộ data.
- `ReadOnly` gửi PUT trực tiếp → 403/400.
- Stale RowVersion/version → 409.
- XSS string trong label/help text → được escape.
- Hai lượt publish cùng lúc → chỉ một active published version.
- RecordId bất kỳ không thuộc phạm vi được phép → không ghi/đọc dữ liệu.
- Reference Item đã inactive → hiển thị lịch sử mà không cho chọn mới.
- Reload tab/Drawer và batch save partial failure → không mất các trường không liên quan.

**Lệnh build/test tối thiểu:**

```powershell
dotnet build backend/ShdOneErp.sln
dotnet test backend/ShdOneErp.sln
cd frontend
npm run build
```

Chạy migration theo đúng runner repository hiện hành. Kiểm tra frontend thật trên `http://localhost:3111` nếu môi trường đang chạy và được phép; không nhúng account/password vào test files. Nếu không có browser capability, ghi `NOT VERIFIED` cho UI interactive testing, không tuyên bố E2E browser PASS.

---

## 12. BÁO CÁO MỘT FILE — KHÔNG TẠO BỘ TÀI LIỆU DƯ THỪA

Chỉ tạo/cập nhật:

`docs/implementation/dynamic-forms/IMPLEMENTATION_STATUS.md`

Nội dung gọn:

1. Baseline: reused vs new; quyết định kiến trúc, hiện trạng screens/slots.
2. Database: migrations, tables, SP, checksum/runner verification.
3. Backend: APIs/services/validators/GBAC/audit.
4. Frontend: UI admin, renderer, Student Profile integration, common components reused.
5. Tests/Logs: `FORM-01..22`, `GRID-01..15`, **`COLL-01..20`** theo `PASS/FAIL/PARTIAL/NOT VERIFIED/BLOCKED` và map rule compliance theo file/line/test evidence.
6. Dòng chứng minh thực tế “Catalog → Screen → Publish → **Drawer + Grid** auto display → **Grid Batch Save** → Drawer/Grid cross-reload”, **và** “`REPEATABLE_GRID` GPA Business Collection → Drawer sub-grid + Quick Entry summary/editor → SQL Save/Reload” cùng “New Custom Collection → Publish → Rows CRUD không code mới”.
7. Changed files; remaining issues; explicit PO decisions needed.
8. Verdict `READY_FOR_PO` hoặc `PARTIAL/BLOCKED` (Master Agent không tự ký PO Acceptance).

Không lặp tám báo cáo trước, không tạo ADR mới trừ khi phải chốt một quyết định kiến trúc khác biệt lớn.

---

## 13. DEFINITION OF DONE / RELEASE GATE

**MVP chỉ DONE khi đồng thời:**

- `SYS-FORM-01` làm được cấu hình vị trí/trường/binding cho **Drawer, Grid hoặc Both**, draft-preview-publish, runtime render ở Student Profile **và Student Quick Entry** theo placement.
- `SYS-FORM-02` lưu được trường mới **không có cột Student mới**, đọc lại đúng **qua Drawer và Grid**, theo typed validation/permissions; Grid Batch Save lưu cùng Student data, không phát sinh orphan/partial row silent success.
- **`SYS-FORM-03` hoạt động end-to-end:** cấu hình `REPEATABLE_GRID` với `BUSINESS_COLLECTION` (GPA) và `CUSTOM_COLLECTION`; Drawer render bảng con Common DataGrid, Quick Entry auto có summary/editor; thêm/sửa/gỡ dòng, reload, Audit, RowVersion, GBAC và versioning đều kiểm chứng.
- GPA hiện có được cải tiến từ Card lặp sang Grid gọn nhưng **không thay đổi business rules**, không mặc định `GPA=0`, không xóa/reinsert dữ liệu đang có, không ép bảng GPA thành JSON text.
- Ít nhất một Custom Collection do admin tạo sau khi platform đã triển khai có thể thêm/cập nhật/gỡ các dòng **không code CRUD hay migration mới cho riêng collection**.
- Không cần code thêm cho *một Catalog/Field đơn giản mới* trong màn hình Student Profile/Student Quick Entry đã đăng ký; **publish xong tự có cột cho Grid** nếu được chọn.
- Không làm thay đổi CRUD cơ bản Reference Data, Student Directory.
- GBAC/record scope/classification/audit/concurrency hoạt động trên backend, không chỉ ở UI.
- Migration idempotency và full build/tests PASS; có API + SQL E2E thật.
- Không làm mất field values sau publish/rollback, thay đổi label hoặc ẩn trường.
- Cập nhật một báo cáo có bằng chứng **đăng ký field cho cả Drawer và Grid, column auto-generation, Batch Save, SQL persistence và cross-surface reload**.

**Không được ghi `DONE` nếu chỉ có admin form cấu hình, hoặc chỉ Drawer hoạt động mà Grid chưa tự sinh cột, chưa nhập/paste/save/reload được; hoặc nếu chỉ có repeatable UI mà không có Business Adapter + Custom Collection persistence thực tế.**

### PO decision / scope reminder

- Chỉ triển khai **MVP tại Student Profile Drawer + Student Quick Entry DataGrid** trước, nhưng dùng registry/scoped contracts đủ để mở rộng module khác mà không tạo lại nền tảng.
- Trường nghiệp vụ core vẫn do bounded context sở hữu; Dynamic Custom Fields chỉ dùng cho thông tin mở rộng đơn giản.
- Không tự mở lại ISSUE-013 secret remediation đang được PO hoãn trong DEV; quyết định hoãn không đồng nghĩa môi trường an toàn để đưa lên Production. Không nhân bản secret ra mã mới hoặc báo cáo.
- Không tự đổi các quyền hiện có, không suy diễn quyền publish từ `manage`; đảm bảo phê duyệt qua GBAC và quy ước permission code thực tế.

---

# FINAL EXECUTION DIRECTIVE

**PRODUCT OWNER APPROVED — EXECUTE SYS-FORM-01 + SYS-FORM-02 + SYS-FORM-03 MVP.**

1. Audit repository và DB hiện tại **trước khi viết code**.
2. **Tái sử dụng** Module Registry, Feature Registry, Reference Data, Party/Student Services, GBAC, Common Components.
3. Thực hiện trọn chuỗi **Create Catalog/Items → Bind to Screen/Tab/Slot + GridKey → chọn Drawer/Grid/Both → Draft/Preview/Publish → Runtime Render Drawer + Grid → Save/Reload/Batch Save 2 chiều**.
4. Field mới đơn giản **không cần thêm SQL column hay viết CRUD riêng**.
5. Không biến metadata thành dynamic SQL, arbitrary endpoints hoặc client-controlled permissions.
6. Không làm lại Student Profile, không viết lại Common DataGrid, không xây form builder kéo-thả, không triển khai toàn ERP khi mới kiểm chứng một module.
7. Implement `REPEATABLE_GRID` cho GPA trên Student Drawer và summary/editor trên Student Quick Entry; hỗ trợ `BUSINESS_COLLECTION` qua registered adapter + `CUSTOM_COLLECTION` generic typed storage.
8. Kiểm tra file rules thực tế, chạy build, tests và E2E thật; bàn giao một báo cáo minh bạch có ma trận rule compliance.

**BẮT ĐẦU TRIỂN KHAI NGAY — ƯU TIÊN CODE CHẠY THẬT, BẢO VỆ DATA INTEGRITY VÀ TRÁNH OVER-ENGINEERING.**
