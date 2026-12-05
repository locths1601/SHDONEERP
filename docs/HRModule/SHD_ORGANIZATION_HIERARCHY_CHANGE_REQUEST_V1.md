# SHD OneERP — CHANGE REQUEST ORG-CR-001

**Chủ đề:** Sơ đồ tổ chức phân cấp theo pháp nhân (Legal Entity → Khối tùy chọn → Phòng/Bộ phận cha-con → Team)

**Trạng thái:** Proposed architecture / Chờ đối chiếu repository và xác nhận phạm vi; **không** xác nhận đã triển khai.

**Được kích hoạt bởi:** PO xác nhận Phòng ban/Bộ phận là thực thể trong Organizational Hierarchy, không phải text tự do trên Employee.

## 1. Quyết định nghiệp vụ từ PO

1. Mỗi Phòng ban/Bộ phận có pháp nhân (`LegalEntityId`) sở hữu xác định.
2. Phòng ban có thể thuộc một Khối (Division) hoặc trực thuộc công ty.
3. Phòng ban/Bộ phận có thể thuộc một đơn vị cha bằng `ParentOrgUnitId`, hình thành cây tổ chức linh hoạt nhiều cấp; cấp Khối là **tùy chọn**.
4. Employee/Employment/WorkAssignment **tham chiếu** Organization qua khóa định danh, không tự nhập tên phòng ban hay tự tạo cây bên HRM.

## 2. Phân định khái niệm bắt buộc

| Thực thể | Ý nghĩa | Sở hữu |
|---|---|---|
| `Org_LegalEntities` | Pháp nhân/công ty | Organization |
| `Org_BusinessUnits` | Đơn vị kinh doanh chiến lược: sở hữu mảng hoạt động, doanh thu/chi phí tùy chính sách | Organization |
| `Org_Units` (đề xuất) | Các nút org-chart chức năng: Division, Department, Section, Team... | Organization |
| `Org_Branches` | Chi nhánh/cơ sở/địa điểm vật lý | Organization |
| `Hrm_WorkAssignments` | Một nhân viên được phân vào Org Unit, vị trí nào trong giai đoạn nào | HRM |

**Không đồng nhất** `Division` với `Org_BusinessUnits`: Khối Tài chính/Khối Nhân sự có thể là `Org_Unit` loại Division nhưng không phải BU. Một OrgUnit có thể **tùy chọn** liên kết BusinessUnitId nếu có quan hệ nghiệp vụ đã được xác định. Chi nhánh/campus không buộc là cha của phòng ban trong cây; có thể là chiều độc lập, liên kết qua assignment/địa điểm theo use case.

## 3. Cây minh họa (không phải dữ liệu cơ cấu SHD chính thức)

```mermaid
graph TD
    A["Pháp nhân A"] --> B["Khối Kinh doanh — Division"]
    A --> C["Khối Tài chính — Division"]
    A --> D["Phòng Hành chính Nhân sự — Department"]
    B --> E["Phòng Tuyển sinh — Department"]
    E --> F["Bộ phận Tư vấn — Section"]
    F --> G["Team Hàn Quốc — Team"]
    F --> H["Team Nhật Bản — Team"]
    C --> I["Phòng Kế toán — Department"]
    I --> J["Bộ phận Công nợ — Section"]
```

**Root rule:** `ParentOrgUnitId = NULL` nghĩa là đơn vị trực thuộc `Org_LegalEntities` theo `LegalEntityId`. `ParentOrgUnitId` trỏ `Org_Units.Id`, không trỏ sang `Org_LegalEntities.Id`. Không dùng một FK polymorphic cho cả LegalEntity lẫn OrgUnit.

## 4. Logical data model đề xuất — phải fit-gap trước khi code

`Org_Units`:

- `Id` UUID PK; `LegalEntityId` FK NOT NULL.
- `ParentOrgUnitId` UUID FK NULL (self-reference).
- `Code`, `Name`, `ShortName?`, `OrgUnitType` (Division/Department/Section/Team/Other; danh mục mở rộng), `Description?`, `SortOrder`.
- `BusinessUnitId?` (optional mapping, không mang nghĩa mọi Division là BU).
- `Status` (Draft/Active/Inactive hoặc bộ mã đã chuẩn hóa), `EffectiveFrom`, `EffectiveTo?`.
- `CreatedAtUtc`, `UpdatedAtUtc`, `RowVersion`; xử lý soft delete/audit theo chuẩn repo.

Nếu cần **lịch sử thay đổi cơ cấu**, định nghĩa `Org_UnitHierarchyHistory`/`Org_UnitParentAssignments` là sổ quan hệ cha-con với `OrgUnitId`, `ParentOrgUnitId?`, `EffectiveFrom`, `EffectiveTo?`, `ChangeReason`, `DecisionDocumentId?`, `ApprovalId?`. `Org_Units.ParentOrgUnitId` khi đó là **current projection**, tránh hai nguồn dữ liệu gốc mâu thuẫn; truy vấn org-chart tại quá khứ (`AsOfDate`) phải đọc lịch sử hiệu lực. Thay đổi parent không được âm thầm ghi đè lịch sử.

Kỹ thuật chọn adjacency list (`ParentOrgUnitId`) làm mô hình ghi; dùng recursive CTE/`hierarchyid` read-optimization khi thực sự cần và phải nhất quán với lịch sử. Không giới hạn cứng số tầng, nhưng có bảo vệ độ sâu tối đa theo guardrail kỹ thuật.

## 5. Business invariants tối thiểu

- `ORG-BR-001`: Mọi OrgUnit có `LegalEntityId` hợp lệ.
- `ORG-BR-002`: `ParentOrgUnitId = NULL` cho phép root trực thuộc công ty; Division không bắt buộc.
- `ORG-BR-003`: Parent và child bắt buộc cùng `LegalEntityId`.
- `ORG-BR-004`: Không cho parent trỏ chính mình, không được tạo cycle A→B→A (kiểm tra cả khi move).
- `ORG-BR-005`: Không xóa/disable/move gây mất liên kết con hoặc assignment đang hiệu lực; hành vi xử lý phải có kiểm tra phụ thuộc hoặc workflow duyệt.
- `ORG-BR-006`: Mã OrgUnit duy nhất trong phạm vi pháp nhân theo chiến lược được thống nhất; tên được phép trùng giữa các nhánh nếu khác định danh.
- `ORG-BR-007`: OrgUnit tham chiếu BU (nếu có) phải thuộc cùng pháp nhân; không ép khối chức năng tạo BU giả.
- `ORG-BR-008`: Employee/WorkAssignment tham chiếu `OrgUnitId`, không sử dụng Department/Team free text làm nguồn sự thật.
- `ORG-BR-009`: Mọi chuyển parent, đổi loại, đổi tên và giải thể đều có audit; các biến động ảnh hưởng lịch sử cần ngày hiệu lực và snapshot/history.
- `ORG-BR-010`: GBAC action + scope của pháp nhân luôn được kiểm tra ở backend và Stored Procedures; **quyền theo cây OrgUnit không tự động phát sinh** chỉ vì user làm quản lý.

## 6. Phân công nhân sự và phân quyền

- HRM lưu `WorkAssignment.EmploymentId`, `OrgUnitId`, `PositionId?`, `GradeId?`, `ManagerEmployeeId?`, `EffectiveFrom`, `EffectiveTo?`, `IsPrimary` (và các metadata đã thống nhất trong BRD).
- Một nhân sự có thể thuộc OrgUnit khác nhau theo từng assignment và từng giai đoạn; không ghi đè lịch sử khi chuyển đơn vị.
- `OrgUnit.ParentOrgUnitId` thể hiện cấu trúc **đơn vị**, không nhất thiết đồng nghĩa `Employee.ManagerEmployeeId` hay approval chain. Phân cấp quản lý cá nhân, quyền truy cập và vị trí tổ chức cần được mô hình hóa tách biệt.
- Direct GBAC hiện có scope Global/LegalEntity/BusinessUnit/Branch; nếu cần scope theo `OrgUnit`/subtree, đây là **quyết định mở rộng GBAC riêng**, không tùy tiện thêm giá trị scope làm phá vỡ hệ thống.

## 7. Gate triển khai bắt buộc cho AI Agent

1. Audit `Org_*`, `Hrm_Employees`, migration và UI; xác nhận các entity/logic đã có.
2. Cập nhật BRD/ERD, API contracts, business rules; đánh dấu `TBD` về mapping BU ↔ Division và scope OrgUnit nếu chưa rõ.
3. Triển khai Organization Hierarchy vertical slice trước hoặc tối thiểu đồng thời với HRM-EP03, không viết bảng `Hrm_Departments` song song.
4. Migration bằng SQL viết tay **mới**, bảo vệ dữ liệu cũ. Khi chuyển từ `Employee.Department` text: mapping theo pháp nhân và đường dẫn tổ chức; records ambiguous chuyển manual review, giữ legacy value trong giai đoạn quá độ.
5. API đọc GET dùng SP + `ISpExecutor`: tree theo pháp nhân, ancestor/descendant, lookup, list/detail, as-of nếu đã hỗ trợ. Write dùng EF Core, RowVersion, audit và workflow khi phù hợp.
6. UI Organization: quản lý cây công ty, thêm/sửa node, tạo node con, move/reparent có kiểm soát, tra cứu sơ đồ; UI HRM chọn OrgUnit bằng selector cây theo LegalEntity, không nhập tên tự do.
7. Test root không có Division; nhiều cấp parent-child; same-entity; cross-entity reject; self/cycle reject; inactive parent; move có children/assignments; as-of tree; GBAC; migration legacy text ambiguous; regression.
8. Báo cáo file/migration/API/test evidence và danh sách quyết định còn chờ PO. Không được claim DONE khi chưa chạy tests.

## 8. PO decisions còn mở (không được tự quyết thành quy tắc chính thức)

- `ORG-DEC-01`: Các loại OrgUnit ban đầu và khả năng thêm loại mới qua MasterData.
- `ORG-DEC-02`: Mã OrgUnit duy nhất theo pháp nhân hay theo parent và chính sách tái sử dụng mã.
- `ORG-DEC-03`: BusinessUnit liên kết tới một hay nhiều OrgUnit? Có cho nhiều Khối chức năng phục vụ nhiều BU?
- `ORG-DEC-04`: Có cần sơ đồ tổ chức xuyên pháp nhân/hệ tập đoàn riêng bên cạnh cây theo từng pháp nhân?
- `ORG-DEC-05`: OrgUnit có cần liên kết nhiều Branch? Nếu có, dùng association thay vì BranchId đơn trong OrgUnit.
- `ORG-DEC-06`: Vai trò của người quản lý đơn vị, vị trí quản lý và phạm vi phê duyệt; có cần OrgUnit-level GBAC scope không?
- `ORG-DEC-07`: Thay đổi cơ cấu effective-dated/backdated, ngày duyệt và xử lý lịch sử báo cáo.

## 9. Definition of Done

Có mô hình cây Organization thuộc LegalEntity với optional Division, tham chiếu ParentOrgUnitId đệ quy; không có cycle/cross-entity; HRM tham chiếu OrgUnitId; UI/API đầy đủ với security+history+test; migration dữ liệu cũ an toàn; không tạo trùng khái niệm BusinessUnit/Department/HRM.
