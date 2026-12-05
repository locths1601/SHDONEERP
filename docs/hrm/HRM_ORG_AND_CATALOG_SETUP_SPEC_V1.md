# SHD ONEERP — ĐẶC TẢ THIẾT LẬP TỔ CHỨC & DANH MỤC NHÂN SỰ

**Mã tài liệu:** HRM-SETUP-001
**Ngày lập:** 16/11/2026
**Trạng thái:** `PO DECISIONS CONFIRMED (16/11/2026)` — DEC-ORG-01…11 đã chốt (mục 15). Chưa triển khai. Riêng các tham số pháp lý (mục 7.1, 8.1) chờ Pháp chế xác nhận.
**Liên quan:** ORG-CR-001, HRM-ARC-002 (to-be V2), DEC-HRM-04/18/19.

Phạm vi: 9 nhóm thiết lập PO yêu cầu rà soát.
1. Sơ đồ tổ chức (LegalEntity → Khối → Phòng/Bộ phận cha-con)
2. Chức danh
3. Chức vụ và chức vụ theo bộ phận
4. Cấp bậc (theo công ty hoặc theo bộ phận)
5. Loại hình lao động
6. Loại hợp đồng, loại phụ lục
7. Loại quyết định nhân sự
8. Lý do nghỉ việc + nhóm lý do
9. Thế hệ (Gen) / nhóm tuổi

---

## 0. Hiện trạng tóm tắt

| # | Nhóm | Đang có trong hệ thống | Vấn đề |
|---|---|---|---|
| 1 | Sơ đồ tổ chức | `Org_Units` (cây `ParentOrgUnitId`, loại Division/Department/Section/Team/Unit, hiệu lực, lịch sử cha-con `OrgUnitHierarchyHistory`); màn hình `OrgUnitsPage` | Đã khá đầy đủ. Còn thiếu: trưởng đơn vị là **text** `LeaderName`; chưa có quy tắc loại nào được làm cha của loại nào; HRM chưa bắt buộc dùng `OrgUnitId` |
| 2 | Chức danh | **Không có riêng** — trộn trong MasterData `JOB_POSITION` (vd. "Chuyên viên Tư vấn Tuyển sinh") | Chức danh và chức vụ bị gộp làm một |
| 3 | Chức vụ | MasterData `JOB_POSITION` (CEO, Trưởng phòng, Phó phòng…) — **dùng chung toàn hệ thống** | Không có chức vụ theo bộ phận, không có định biên, không xác định được "ai là trưởng phòng X" |
| 4 | Cấp bậc | MasterData `JOB_GRADE` Level 1–8 — **chung toàn tập đoàn** | Không theo công ty/bộ phận; Level 7 "Manager" trộn với chức vụ |
| 5 | Loại hình lao động | Chuỗi cố định trong code: FullTime/PartTime/Probation/Contractor | Không cấu hình được; "Probation" là trạng thái, không phải loại hình |
| 6 | Loại HĐ / phụ lục | Chuỗi cố định: DefinitePeriod/IndefinitePeriod/ProbationAgreement; phụ lục không có loại | Không có thuộc tính pháp lý (thời hạn tối đa, có đóng BHXH…) |
| 7 | Loại quyết định | Không có. Chỉ có EventCode chuỗi trong code | Chưa có khái niệm "Quyết định nhân sự" |
| 8 | Lý do nghỉ việc | Text tự do `TerminationReason` | Không thống kê được tỷ lệ nghỉ việc theo nhóm |
| 9 | Thế hệ | Không có | — |

Hạn chế kỹ thuật chung: MasterData hiện chỉ hỗ trợ `ScopePolicy = GLOBAL`, item không gắn pháp nhân/bộ phận, nên **không đáp ứng được yêu cầu "theo bộ phận / theo công ty"**.

---

## 1. Nguyên tắc thiết kế

1. **Tách 3 khái niệm** thường bị nhầm (theo thông lệ HR Việt Nam):

   | Khái niệm | Trả lời câu hỏi | Ví dụ | Gắn với |
   |---|---|---|---|
   | **Chức danh** (Job) | Làm *nghề/chuyên môn* gì? | Chuyên viên tư vấn tuyển sinh, Kế toán viên, Giảng viên tiếng Hàn | Mô tả công việc, yêu cầu năng lực, hồ sơ bắt buộc |
   | **Chức vụ** (Position) | Giữ *vai trò quản lý/thẩm quyền* gì trong đơn vị? | Trưởng phòng Tuyển sinh, Phó phòng, Trưởng nhóm Hàn Quốc, Nhân viên | Tuyến báo cáo, phê duyệt, ủy quyền, phụ cấp chức vụ, định biên |
   | **Cấp bậc** (Grade) | Ở *bậc* nào trong thang năng lực/lương? | Bậc 1–8, Junior/Middle/Senior | Khung lương, lộ trình thăng tiến |

   Một nhân sự tại một thời điểm có: **1 đơn vị + 1 chức vụ (theo bộ phận) + 1 chức danh + 1 cấp bậc** (và có thể có thêm chức vụ kiêm nhiệm).

2. **Phạm vi áp dụng của danh mục (DEC-ORG-01)**: **dùng chung tập đoàn, pháp nhân được bổ sung mục riêng**. Mỗi danh mục có `LegalEntityId` (NULL = dùng chung). Danh sách hiển thị cho một pháp nhân = mục dùng chung + mục riêng của pháp nhân đó. Pháp nhân không được sửa hay ẩn mục dùng chung; mã (`Code`) không được trùng giữa mục chung và mục riêng. Riêng chức vụ và cấp bậc còn cho thêm phạm vi **theo bộ phận** (áp dụng cho bộ phận đó và các đơn vị con).
3. **Danh mục có thuộc tính nghiệp vụ thì dùng bảng riêng** (vì code cần đọc các thuộc tính đó để xử lý); danh sách đơn giản thì dùng MasterData sẵn có.
4. **Mã hệ thống ≠ tên hiển thị**: PO/HR tự đổi tên, thêm mục; nhưng mỗi mục phải gắn với một **mã hành vi cố định** mà code hiểu (vd. loại quyết định "Sa thải" gắn với hành vi `TERMINATE`).
5. **Không xóa cứng khi đã dùng**: chỉ được ngừng sử dụng (`Inactive`); có ngày hiệu lực để giữ đúng lịch sử.

---

## 2. Sơ đồ tổ chức

### 2.1. Cấu trúc

```mermaid
graph TD
  LE["Pháp nhân (Org_LegalEntities)"] --> K1["Khối Kinh doanh (Division)"]
  LE --> K2["Khối Vận hành (Division)"]
  LE --> P0["Phòng HCNS (Department) — trực thuộc công ty, không qua Khối"]
  K1 --> P1["Phòng Tuyển sinh (Department)"]
  P1 --> B1["Bộ phận Tư vấn (Section)"]
  B1 --> T1["Team Hàn Quốc (Team)"]
  B1 --> T2["Team Nhật Bản (Team)"]
  K2 --> P2["Phòng Hồ sơ & Visa (Department)"]
```

- Giữ nguyên mô hình hiện có: `Org_Units` với `ParentOrgUnitId`; root (`Parent = NULL`) là đơn vị trực thuộc pháp nhân. **Cấp Khối là tùy chọn.**
- **Khối ≠ Business Unit.** Khối là đơn vị trên sơ đồ tổ chức; BU là đơn vị kinh doanh chịu trách nhiệm doanh thu/chi phí. Một Khối *có thể* gắn với một BU (`BusinessUnitId`), nhưng không bắt buộc.
- **Chi nhánh (Branch)** là địa điểm làm việc thực tế, không nằm trong cây tổ chức. Nhân sự có `BranchId` riêng trên phân công công tác.
- **Giám đốc chi nhánh (DEC-ORG-07)** là vai trò gắn trên Chi nhánh: thêm `Org_BranchManagers` (`BranchId`, `EmployeeId`, `EffectiveFrom/To`), tách khỏi sơ đồ tổ chức. Vai trò này dùng cho phê duyệt theo địa điểm (vd. nghỉ phép, tài sản tại chi nhánh), không thay thế tuyến báo cáo theo chức vụ.

### 2.2. Bổ sung

| Hạng mục | Đề xuất |
|---|---|
| Loại đơn vị | Chuyển từ danh sách cố định sang danh mục `Org_UnitTypes` (Code, Name, `Level` gợi ý, `AllowedParentTypes`, `CanHaveEmployees`). Seed: Khối, Phòng, Bộ phận, Nhóm/Team, Ban dự án |
| Quy tắc cha–con | Kiểm tra theo `AllowedParentTypes` (vd. Team không được làm cha của Phòng). **Chỉ cảnh báo, vẫn cho lưu** (DEC-ORG-02); ghi nhận vào audit log và hiển thị biểu tượng cảnh báo trên sơ đồ để HR rà soát. Các quy tắc ORG-BR-003/004 (cùng pháp nhân, chống vòng lặp) vẫn chặn cứng |
| Trưởng đơn vị | **Bỏ `LeaderName` text.** Trưởng đơn vị = người đang giữ chức vụ có cờ `IsHead` của đơn vị đó (mục 4). Hệ thống tự hiển thị trên sơ đồ |
| Mã đơn vị | Duy nhất trong pháp nhân (ORG-BR-006) |
| Thay đổi cơ cấu | Sáp nhập, tách, đổi tên, giải thể, chuyển đơn vị cha → có ngày hiệu lực và số quyết định; chặn giải thể khi còn nhân sự/đơn vị con đang hiệu lực |
| Trung tâm chi phí | Ngoài phạm vi đợt này; để sẵn cột `CostCenterCode?` |

---

## 3. Chức danh (Job)

**Bảng `Hrm_Jobs`** + **`Hrm_JobFamilies`** (nhóm chức danh: Kinh doanh, Học thuật, Vận hành hồ sơ, Tài chính, Nhân sự, CNTT, Marketing).

| Trường | Ghi chú |
|---|---|
| `Code`, `Name`, `JobFamilyId` | |
| `LegalEntityId?` | NULL = dùng chung tập đoàn |
| `Description`, `JobDescriptionDocumentId?` | Bản mô tả công việc (JD) |
| `DefaultEmployeeRoleType` | Thay cho `EmployeeRoleType`/`IsSalesman`: vd. chức danh "Chuyên viên tư vấn tuyển sinh" ⇒ có năng lực Sales |
| `AllowedGradeScaleId?`, `MinGradeId?`, `MaxGradeId?` | Khung cấp bậc hợp lệ cho chức danh |
| `RequiredDocumentSetCode?` | Bộ hồ sơ bắt buộc (DEC-HRM-06) |
| `Status`, `EffectiveFrom/To` | |

Ghi chú về chuyển đổi: các mục "chuyên môn" trong `JOB_POSITION` hiện tại (SALES_SPECIALIST, PROCESSING_OFFICER, ACADEMIC_TEACHER, HR_SPECIALIST, ACCOUNTANT, MARKETING_SPECIALIST, IT_ADMIN) chuyển thành **Chức danh**.

---

## 4. Chức vụ & Chức vụ theo bộ phận

PO yêu cầu: *mỗi phòng ban có một bộ chức vụ riêng, nhiều nghiệp vụ tương lai dựa vào chức vụ.* Đề xuất **2 tầng**:

### 4.1. Tầng 1 — Chức vụ chuẩn `Hrm_PositionTypes` (dùng chung, ít thay đổi)

| Code | Tên | `AuthorityLevel` | `IsManagerial` | `IsHeadOfUnit` |
|---|---|---|---|---|
| GM | Tổng Giám đốc / Giám đốc | 1 | ✓ | ✓ (cấp pháp nhân) |
| DIV_HEAD | Giám đốc Khối | 2 | ✓ | ✓ |
| DEPT_HEAD | Trưởng phòng | 3 | ✓ | ✓ |
| DEPT_DEPUTY | Phó phòng | 4 | ✓ | |
| SECTION_HEAD | Trưởng bộ phận | 5 | ✓ | ✓ |
| TEAM_LEAD | Trưởng nhóm | 6 | ✓ | ✓ |
| STAFF | Nhân viên | 9 | | |

Dùng để: so sánh thẩm quyền giữa các phòng, quy tắc phê duyệt chung ("cần cấp ≤ 3 duyệt"), báo cáo.

### 4.2. Tầng 2 — Chức vụ theo bộ phận `Hrm_OrgUnitPositions` (mỗi phòng một bộ)

| Trường | Ghi chú |
|---|---|
| `OrgUnitId` | Thuộc đơn vị nào |
| `PositionTypeId` | Thuộc chức vụ chuẩn nào |
| `Code`, `Name` | Tên riêng: "Trưởng phòng Tuyển sinh", "Trưởng nhóm Hàn Quốc", "Điều phối viên du học" |
| `IsHead` | Trưởng đơn vị (tối đa 1 chức vụ `IsHead` cho mỗi đơn vị) |
| `ReportsToOrgUnitPositionId?` | Chức vụ cấp trên (mặc định: chức vụ `IsHead` của đơn vị cha) |
| `HeadcountQuota?` | Định biên (vd. Phó phòng: 2). **Vượt định biên chỉ cảnh báo, vẫn cho phân công** (DEC-ORG-04); quyết định vượt định biên phải ghi lý do |
| `DefaultJobId?`, `MinGradeId?`, `MaxGradeId?` | Gợi ý / ràng buộc |
| `AllowConcurrent` | Cho phép kiêm nhiệm chức vụ này. **Không giới hạn số chức vụ kiêm nhiệm, nhưng chỉ trong cùng pháp nhân** với quan hệ lao động chính (DEC-ORG-10) |
| `Status`, `EffectiveFrom/To` | |

**Giá trị mang lại cho các nghiệp vụ sau này:**
- Xác định tự động trưởng đơn vị và tuyến báo cáo theo chức vụ (giải quyết DEC-HRM-19). Khi người đổi, tuyến báo cáo không phải sửa tay.
- Workflow phê duyệt chọn người duyệt theo chức vụ ("Trưởng phòng của người đề xuất"), không theo tên người.
- Định biên: số đang có / định biên / còn trống theo từng phòng.
- Kiêm nhiệm, quyền ủy quyền, phụ cấp chức vụ gắn vào chức vụ.

**Bộ chức vụ mẫu (DEC-ORG-03):** khi tạo đơn vị mới, hệ thống **tự sinh** bộ chức vụ theo mẫu của loại đơn vị (bảng `Hrm_PositionTemplates`: `OrgUnitTypeId` → danh sách `PositionTypeId`, tên mặc định, `IsHead`, định biên gợi ý). Ví dụ Phòng → Trưởng phòng + Phó phòng + Nhân viên; Team → Trưởng nhóm + Nhân viên. HR được thêm, bớt, đổi tên sau đó. Sửa mẫu không ảnh hưởng các đơn vị đã tạo.

---

## 5. Cấp bậc — theo Công ty hoặc theo Bộ phận

**`Hrm_GradeScales`** (Thang cấp bậc) + **`Hrm_Grades`** (các bậc trong thang).

| `Hrm_GradeScales` | Ghi chú |
|---|---|
| `Code`, `Name` | vd. "Thang chung SHD", "Thang Giảng viên", "Thang Sales" |
| `ScopeType` | `Group` / `LegalEntity` / `OrgUnit` |
| `LegalEntityId?`, `OrgUnitId?` | Theo ScopeType; `OrgUnit` áp dụng cho đơn vị đó và các đơn vị con |
| `Status`, `EffectiveFrom/To` | |

| `Hrm_Grades` | Ghi chú |
|---|---|
| `GradeScaleId`, `Code`, `Name`, `Rank` (thứ tự tăng dần) | |
| `SalaryMin?`, `SalaryMid?`, `SalaryMax?` | Khung lương tham chiếu — **chỉ người có quyền lương được xem**; tùy chọn |

**Quy tắc chọn thang khi phân công:** lấy thang của bộ phận gần nhất trên cây (đi ngược lên cha) → nếu không có, lấy thang của pháp nhân → nếu không có, lấy thang tập đoàn. Chức danh/chức vụ có thể giới hạn khoảng bậc (Min/Max).

**Điều chuyển giữa 2 thang khác nhau (DEC-ORG-05):** quyết định điều chuyển **bắt buộc chọn lại bậc** trong thang của bộ phận mới; hệ thống không tự quy đổi. Bậc cũ được lưu trong snapshot của sổ cái.

**Khung lương (DEC-ORG-06):** có sẵn cột `SalaryMin/Mid/Max`, **không bắt buộc nhập**, chỉ người có `hrm.compensation.view` xem được; đợt này chưa kiểm tra gói lương so với khung.

**Lưu ý:** tách "Level 6 Lead / Level 7 Manager / Level 8 Director" khỏi cấp bậc. Đó là chức vụ; cấp bậc chỉ nên là năng lực / thâm niên.

---

## 6. Loại hình lao động `Hrm_EmploymentTypes`

| Code | Tên | `RequiresLaborContract` | `SocialInsurance` | `CountsInHeadcount` |
|---|---|---|---|---|
| PERMANENT | Chính thức toàn thời gian | ✓ | ✓ | ✓ |
| PART_TIME | Bán thời gian | ✓ | Theo HĐ | ✓ |
| SEASONAL | Thời vụ | ✓ (HĐ xác định thời hạn) | Theo thời hạn | ✓ |
| SHORT_TERM | Ngắn hạn / theo dự án | ✓ | Theo thời hạn | ✓ |
| COLLABORATOR | Cộng tác viên | ✗ (HĐ dịch vụ) | ✗ | ✗ |
| INTERN | Thực tập sinh | ✗ (thỏa thuận thực tập) | ✗ | ✗ |
| SECONDED | Biệt phái từ pháp nhân khác | — | Theo pháp nhân gốc | Tùy chọn |

- **"Thử việc" không phải loại hình lao động** (DEC-ORG-11): bỏ `Probation` khỏi danh mục này. Thử việc **đi theo hợp đồng** — xem cờ `IsProbation` của loại hợp đồng (mục 7.1).
- Thuộc tính khác: `AllowedContractTypeIds` (loại hình nào dùng được loại HĐ nào).

---

## 7. Loại hợp đồng & Loại phụ lục

### 7.1. `Hrm_ContractTypes`

| Trường | Ghi chú |
|---|---|
| `Code`, `Name` | |
| `LegalCategory` (cố định) | `LaborContract` (HĐLĐ) / `ProbationAgreement` (thỏa thuận thử việc) / `ServiceContract` (HĐ dịch vụ, CTV) / `InternshipAgreement` / `Other` |
| **`IsProbation`** | **Cờ thử việc (DEC-ORG-11).** Nhân sự đang trong thời gian thử việc khi hợp đồng đang hiệu lực của họ thuộc loại có `IsProbation = 1` |
| `MaxProbationDays?` | Chỉ dùng khi `IsProbation = 1`; thời gian thử việc tối đa |
| `HasFixedTerm`, `MinMonths?`, `MaxMonths?` | Kiểm tra thời hạn khi lập HĐ |
| `MaxRenewals?` | Số lần ký tiếp tối đa trước khi bắt buộc chuyển sang không xác định thời hạn |
| `NextContractTypeIds` | Gợi ý loại HĐ kế tiếp khi hết hạn |
| `SocialInsuranceApplicable` | |
| `NumberingPattern` | vd. `{LE}/{YYYY}/HĐLĐ-{SEQ:0000}` |
| `TemplateDocumentId?` | Mẫu HĐ |

Seed đề xuất: Thỏa thuận thử việc (`IsProbation = 1`); HĐLĐ xác định thời hạn (12/24/36 tháng); HĐLĐ không xác định thời hạn; HĐ dịch vụ / CTV; Thỏa thuận thực tập.

**Hệ quả của DEC-ORG-11 đối với vòng đời:**
- Trạng thái "Thử việc" của quan hệ lao động được **suy ra** từ hợp đồng đang hiệu lực, không nhập tay.
- Ngày hết thử việc = `EffectiveTo` của hợp đồng thử việc; hệ thống cảnh báo trước T-7 ngày.
- Quyết định "Công nhận hết thử việc" (`CONFIRM_PROBATION`) đi kèm việc ký hợp đồng chính thức kế tiếp. Không đạt thử việc → chấm dứt với lý do thuộc nhóm "Không tự nguyện – Hiệu suất".
- Không được ký 2 hợp đồng thử việc liên tiếp cho cùng một công việc trong cùng quan hệ lao động (cần Pháp chế xác nhận).

> ⚖️ **Cần Pháp chế xác nhận:** theo hiểu biết của nhóm kỹ thuật, Bộ luật Lao động 2019 chỉ còn 2 loại HĐLĐ (xác định thời hạn ≤ 36 tháng và không xác định thời hạn) và không còn "HĐ mùa vụ" như một loại riêng; HĐ xác định thời hạn chỉ được ký thêm tối đa 1 lần. Vì vậy "Thời vụ" nên là **loại hình lao động**, còn hợp đồng là "xác định thời hạn". Pháp chế cần xác nhận các tham số `MaxMonths` và `MaxRenewals` trước khi bật kiểm tra cứng.

### 7.2. `Hrm_ContractAmendmentTypes`

| Code | Tên | Hành vi kèm theo |
|---|---|---|
| SALARY_ADJUST | Điều chỉnh lương / phụ cấp | Bắt buộc gắn gói lương mới |
| TITLE_CHANGE | Thay đổi chức danh / chức vụ | Bắt buộc gắn quyết định nhân sự |
| WORKPLACE_CHANGE | Thay đổi địa điểm làm việc | Cập nhật chi nhánh |
| TERM_EXTEND | Gia hạn / thay đổi thời hạn | Kiểm tra `MaxMonths` |
| WORKING_TIME | Thay đổi thời giờ làm việc | — |
| OTHER | Sửa đổi khác | Bắt buộc ghi nội dung |

Thuộc tính: `RequiresCompensationPackage`, `RequiresDecision`, `AppliesToContractTypeIds`.

---

## 8. Loại quyết định nhân sự `Hrm_DecisionTypes`

PO/HR được tự thêm và đặt tên loại quyết định. Mỗi loại **bắt buộc gắn với 1 hành vi hệ thống** (`SystemAction`, danh sách cố định do kỹ thuật cung cấp), nhờ đó hệ thống biết khi quyết định được duyệt thì phải làm gì.

| Nhóm | Loại quyết định (ví dụ) | `SystemAction` | Thay đổi gì |
|---|---|---|---|
| Tiếp nhận | Tiếp nhận / tuyển dụng | `HIRE` | Tạo quan hệ lao động + phân công |
| | Tái tuyển dụng | `REHIRE` | Quan hệ lao động mới, giữ mã NV |
| | Công nhận hết thử việc | `CONFIRM_PROBATION` | Trạng thái → Chính thức |
| Bổ nhiệm & điều động | Bổ nhiệm | `APPOINT` | Chức vụ (lên chức vụ quản lý) |
| | Miễn nhiệm | `DISMISS_POSITION` | Thôi chức vụ quản lý, vẫn làm việc |
| | Thăng chức | `PROMOTE` | Chức vụ và/hoặc cấp bậc tăng |
| | Giáng chức / hạ bậc | `DEMOTE` | Chức vụ và/hoặc cấp bậc giảm |
| | Điều chuyển | `TRANSFER` | Đơn vị / chi nhánh |
| | Luân chuyển / biệt phái | `SECONDMENT` | Phân công tạm thời có ngày kết thúc |
| | Kiêm nhiệm | `CONCURRENT_ASSIGN` | Thêm chức vụ phụ |
| | Thôi kiêm nhiệm | `END_CONCURRENT` | Kết thúc chức vụ phụ |
| | Chuyển pháp nhân | `LEGAL_ENTITY_TRANSFER` | Kết thúc QHLĐ cũ + mở QHLĐ mới |
| Lương | Điều chỉnh lương / nâng bậc lương | `CHANGE_COMPENSATION` | Gói lương |
| Tạm dừng | Tạm hoãn HĐ / nghỉ không lương dài hạn | `SUSPEND` | Trạng thái → Tạm hoãn |
| | Trở lại làm việc | `RESUME` | Trạng thái → Đang làm việc |
| Kỷ luật & khen thưởng | Khiển trách / kéo dài thời hạn nâng lương / cách chức | `DISCIPLINE` (cách chức kèm `DISMISS_POSITION`) | Ghi hồ sơ kỷ luật |
| | Khen thưởng | `RECOGNITION` | Ghi hồ sơ khen thưởng |
| Chấm dứt | Cho thôi việc (theo nguyện vọng) | `TERMINATE` | Lý do thuộc nhóm "Tự nguyện" |
| | Chấm dứt do hết hạn HĐ | `TERMINATE` | Nhóm "Hết hạn / khách quan" |
| | **Sa thải** | `TERMINATE` | Nhóm "Không tự nguyện – Kỷ luật"; bắt buộc biên bản kỷ luật |
| | Cắt giảm / tái cơ cấu | `TERMINATE` | Nhóm "Không tự nguyện – Tổ chức" |

Thuộc tính của `Hrm_DecisionTypes`:

| Trường | Ghi chú |
|---|---|
| `Code`, `Name`, `Category`, `SystemAction` | |
| `LegalDocumentMode` | `None` / `Optional` / `Amendment` / `NewContract` — thay đổi có cần kèm phụ lục hay HĐ mới không (HRM-EMP-001 mục 5.1) |
| `DecisionNumberMode`, `NumberingPattern` | `Hidden` / `Optional` / `Required` / `Auto`; mẫu số vd. `{SEQ}/{YYYY}/QĐ-{LE}` |
| `ApprovalMode` | `ApplyImmediately` / `RequiresApproval` |
| `RequiresSignedDocument`, `RequiredAttachments` | vd. sa thải cần biên bản họp xử lý kỷ luật |
| `ApprovalWorkflowCode` | Quy trình duyệt áp dụng (liên kết Workflow Engine) |
| `AllowBackdateDays?` | Số ngày được phép hồi tố |
| `TemplateDocumentId?` | Mẫu quyết định để in |
| `AllowedTerminationReasonGroupIds` | Riêng nhóm Chấm dứt: lý do nào được chọn |

### 8.1. Kỷ luật & Khen thưởng — làm đủ quy trình trong đợt này (DEC-ORG-09)

**Danh mục**

| Bảng | Nội dung | Thuộc tính chính |
|---|---|---|
| `Hrm_ViolationTypes` | Loại vi phạm: đi muộn nhiều lần, tự ý bỏ việc, tiết lộ bí mật, gian lận, vi phạm an toàn… (theo Nội quy lao động) | `Severity`, `DefaultDisciplineFormId`, `IsFinancialRelated` (ảnh hưởng thời hiệu), `NoticeReference` (điều khoản nội quy) |
| `Hrm_DisciplineForms` | Hình thức kỷ luật: Khiển trách; Kéo dài thời hạn nâng lương; Cách chức; Sa thải | `SystemAction` (Cách chức → `DISMISS_POSITION`; Sa thải → `TERMINATE`), `MaxDurationMonths?`, `RecordExpiryMonths` (thời hạn xóa kỷ luật), `RequiresUnionRepresentative` |
| `Hrm_RecognitionForms` | Hình thức khen thưởng: Giấy khen; Bằng khen; Thưởng nóng; Danh hiệu nhân viên xuất sắc… | `Level` (Team/Phòng/Pháp nhân/Tập đoàn), `HasMonetaryValue` |

**Hồ sơ kỷ luật `Hrm_DisciplineCases`** — quy trình:

```mermaid
stateDiagram-v2
  [*] --> Reported : Ghi nhận vi phạm (biên bản sự việc)
  Reported --> Investigating : Xác minh, thu thập chứng cứ
  Investigating --> Closed_NoAction : Không đủ căn cứ
  Investigating --> MeetingScheduled : Triệu tập họp xử lý
  MeetingScheduled --> MeetingHeld : Họp (NLĐ + đại diện tổ chức đại diện NLĐ)
  MeetingHeld --> DecisionIssued : Ra quyết định kỷ luật (HrAction loại DISCIPLINE)
  DecisionIssued --> InEffect
  InEffect --> Expunged : Hết thời hạn → xóa kỷ luật
  Reported --> Cancelled
```

| Trường | Ghi chú |
|---|---|
| `EmployeeId`, `EmploymentId`, `ViolationTypeId`, `IncidentDate`, `DiscoveredDate` | |
| `IncidentReportDocumentId`, `EvidenceDocumentIds` | Biên bản sự việc, chứng cứ |
| `MeetingDate`, `MeetingMinutesDocumentId`, `Attendees` | Biên bản họp xử lý kỷ luật |
| `DisciplineFormId`, `HrActionId` | Quyết định kỷ luật đi qua `HrAction` → sổ cái |
| `EffectiveFrom`, `ExpungeDate` | Ngày xóa kỷ luật, hệ thống tự tính và tự chuyển trạng thái |
| `StatuteDeadline` | Hạn chót xử lý; hệ thống cảnh báo khi sắp hết |

Quy tắc hệ thống (⚖️ **tham số cần Pháp chế xác nhận** trước khi chặn cứng):
- Chặn ra quyết định khi chưa có biên bản họp xử lý.
- Cảnh báo khi quá thời hiệu xử lý kỷ luật (tham khảo: 6 tháng kể từ ngày vi phạm, 12 tháng với vi phạm liên quan tài chính/tài sản/bí mật).
- Không xử lý kỷ luật trong các thời gian được pháp luật bảo vệ (nghỉ ốm, nghỉ thai sản, đang nuôi con nhỏ…) — cảnh báo và yêu cầu Pháp chế xác nhận.
- Mỗi hành vi vi phạm chỉ áp dụng một hình thức kỷ luật.
- Sa thải → `TERMINATE` với nhóm lý do "Không tự nguyện – Kỷ luật", `RehireEligible = false` mặc định.
- Dữ liệu kỷ luật là dữ liệu nhạy cảm: quyền riêng `hrm.discipline.view` / `hrm.discipline.manage`; quản lý trực tiếp chỉ xem được hồ sơ còn hiệu lực của cấp dưới.

**Hồ sơ khen thưởng `Hrm_RecognitionRecords`**: `EmployeeId` hoặc tập thể (`OrgUnitId`), `RecognitionFormId`, `Reason`, `DecisionDate`, `HrActionId` (loại `RECOGNITION`), `MonetaryAmount?` (chỉ ghi nhận để tham chiếu; **việc chi tiền thuộc Payroll/Finance**, HRM không tính — giữ DEC-HRM-08/10). Quyền: `hrm.recognition.view` / `hrm.recognition.manage`.

---

## 9. Lý do nghỉ việc & Nhóm lý do

**Cấu trúc 2 cấp**: `Hrm_TerminationReasonGroups` → `Hrm_TerminationReasons` (có thể dùng MasterData với `ParentItemId`; đề xuất dùng bảng riêng vì có thuộc tính dùng cho báo cáo).

| Nhóm | `Nature` | Ví dụ lý do |
|---|---|---|
| Tự nguyện | `Voluntary` | Thu nhập/đãi ngộ; Cơ hội tốt hơn; Môi trường/quản lý; Gia đình/cá nhân; Chuyển nơi ở; Đi học; Sức khỏe |
| Không tự nguyện – Kỷ luật | `Involuntary` | Vi phạm nội quy; Tự ý bỏ việc ≥ 5 ngày; Gian lận |
| Không tự nguyện – Hiệu suất | `Involuntary` | Không hoàn thành công việc; Không đạt thử việc |
| Không tự nguyện – Tổ chức | `Involuntary` | Tái cơ cấu; Giải thể bộ phận; Cắt giảm |
| Khách quan / Tự nhiên | `Neutral` | Hết hạn HĐ không gia hạn; Nghỉ hưu; Qua đời; Chuyển pháp nhân nội bộ |

Thuộc tính lý do: `IsRegrettable` (mất người giỏi, có đáng tiếc không), `DefaultRehireEligible`, `CountsInTurnover` (chuyển pháp nhân nội bộ **không** tính vào tỷ lệ nghỉ việc), `RequiresExitInterview`, `LegalBasisNote`.

Báo cáo nhận được: tỷ lệ nghỉ việc tự nguyện/không tự nguyện theo phòng ban, quản lý, thâm niên, thế hệ.

---

## 10. Thế hệ / Nhóm tuổi

> ⚠️ **Điểm cần PO quyết định:** "Thế hệ" (Gen Z, Gen Y…) theo định nghĩa phổ biến được xác định theo **năm sinh**, không theo tuổi. Nếu cấu hình theo *tuổi* (vd. 18–28 tuổi), một người sẽ tự chuyển nhóm mỗi năm và không còn là "thế hệ" nữa mà thành **nhóm tuổi**.

Đề xuất hỗ trợ **cả hai danh mục**, dùng cho báo cáo (không lưu vào hồ sơ, hệ thống tự tính từ ngày sinh):

**`Hrm_Generations`** — theo năm sinh

| Code | Tên | Năm sinh từ | Đến |
|---|---|---|---|
| BOOMER | Baby Boomers | 1946 | 1964 |
| GEN_X | Gen X | 1965 | 1980 |
| GEN_Y | Gen Y (Millennials) | 1981 | 1996 |
| GEN_Z | Gen Z | 1997 | 2012 |
| GEN_ALPHA | Gen Alpha | 2013 | — |

(Mốc năm sinh lấy theo cách chia phổ biến hiện nay; HR được chỉnh lại.)

**`Hrm_AgeBands`** — theo tuổi tại ngày báo cáo: `< 25`, `25–34`, `35–44`, `45–54`, `≥ 55` (cấu hình `AgeFrom`, `AgeTo`).

Quy tắc: các khoảng không chồng lấn, không bỏ trống; hệ thống kiểm tra khi lưu.

---

## 11. Phân công công tác sau khi có các danh mục

```
WorkAssignment
  ├─ OrgUnitId            (bắt buộc)  → Sơ đồ tổ chức
  ├─ OrgUnitPositionId    (bắt buộc)  → Chức vụ theo bộ phận  ⇒ suy ra trưởng đơn vị, cấp trên
  ├─ JobId                (bắt buộc)  → Chức danh
  ├─ GradeId              (tùy chọn)  → Cấp bậc trong thang áp dụng cho bộ phận
  ├─ BranchId             (tùy chọn)  → Nơi làm việc
  └─ EmploymentTypeId (trên Employment) → Loại hình lao động
```

Mặc định, quản lý trực tiếp được suy ra từ `ReportsToOrgUnitPositionId`. HR vẫn được chỉ định người khác nếu cần (ghi đè có lý do).

---

## 12. Màn hình thiết lập (menu "Thiết lập Tổ chức & Nhân sự")

| Màn hình | Đối tượng | Quyền đề xuất |
|---|---|---|
| Sơ đồ tổ chức (cây + kéo thả + xem theo ngày) | Org_Units, loại đơn vị | `org.unit.manage` |
| Chức vụ theo bộ phận (chọn đơn vị → bộ chức vụ, định biên, đang giữ) | Hrm_PositionTypes, Hrm_OrgUnitPositions | `hrm.setup.position` |
| Chức danh & nhóm chức danh | Hrm_Jobs, Hrm_JobFamilies | `hrm.setup.job` |
| Thang cấp bậc | Hrm_GradeScales, Hrm_Grades | `hrm.setup.grade` (khung lương cần thêm `hrm.compensation.view`) |
| Loại hình lao động | Hrm_EmploymentTypes | `hrm.setup_catalog.view` / `.manage` |
| Loại hợp đồng, loại phụ lục | Hrm_ContractTypes, Hrm_ContractAmendmentTypes | `hrm.setup_catalog.view` / `.manage` |
| Loại quyết định nhân sự | Hrm_DecisionTypes | `hrm.setup.decision` |
| Lý do nghỉ việc | Nhóm + lý do | `hrm.setup_catalog.view` / `.manage` |
| Thế hệ / nhóm tuổi | Hrm_Generations, Hrm_AgeBands | `hrm.setup_catalog.view` / `.manage` |

---

## 13. Chuyển đổi dữ liệu hiện có

| Dữ liệu cũ | Chuyển thành |
|---|---|
| `JOB_POSITION`: CEO, BRANCH_DIRECTOR, DEPT_MANAGER, DEPT_DEPUTY, TEAM_LEAD | `Hrm_PositionTypes` (GM, DEPT_HEAD, DEPT_DEPUTY, TEAM_LEAD; BRANCH_DIRECTOR cần PO xác định là chức vụ của đơn vị nào) |
| `JOB_POSITION`: các mục chuyên môn | `Hrm_Jobs` |
| `JOB_GRADE` Level 1–8 | Thang "Thang chung SHD" (Group); Level 6–8 xem xét bỏ (trùng chức vụ) |
| `Hrm_WorkAssignments.PositionId` | Tách thành `JobId` + `OrgUnitPositionId` (bảng mapping HR xác nhận) |
| `DepartmentName` text | `OrgUnitId` (bảng mapping HR xác nhận) |
| `OrgUnit.LeaderName` | Gán người vào chức vụ `IsHead` của đơn vị |
| `EmploymentType` chuỗi, `ContractType` chuỗi, `TerminationReason` text | Map sang mã danh mục; text cũ giữ trong ghi chú |

---

## 14. Thứ tự triển khai đề xuất

1. **S1 — Nền danh mục:** Loại hình lao động, Loại HĐ/phụ lục, Lý do nghỉ việc, Thế hệ/nhóm tuổi (ít phụ thuộc, có thể làm ngay sau khi PO chốt seed).
2. **S2 — Sơ đồ tổ chức:** loại đơn vị cấu hình được, quy tắc cha–con, bỏ `LeaderName`.
3. **S3 — Chức danh, Chức vụ chuẩn, Chức vụ theo bộ phận, Thang cấp bậc** + màn hình + migration tách `JOB_POSITION`. ✅ *đã làm 16/11/2026* (migration 0047):
   - Bảng `Hrm_JobFamilies`, `Hrm_Jobs`, `Hrm_PositionTypes`, `Hrm_PositionTemplates`, `Hrm_OrgUnitPositions`, `Hrm_GradeScales`, `Hrm_Grades`; phân công thêm `OrgUnitPositionId`, `JobId`, `GradeId`.
   - Màn: tab Nhóm chức danh / Chức danh / Chức vụ chuẩn trong "Thiết lập danh mục"; màn "Chức vụ theo bộ phận" (cây đơn vị, định biên, người đang giữ, báo cáo cho, bộ mẫu); màn "Thang cấp bậc" (khung lương chỉ hiện với `hrm.compensation.view`).
   - Tạo đơn vị mới tự sinh bộ chức vụ theo mẫu (DEC-ORG-03); "Thêm theo bộ mẫu" bổ sung chức vụ còn thiếu cho đơn vị đã có.
   - Tiếp nhận nhân sự chọn Đơn vị → Chức vụ (kèm định biên) → Chức danh (gợi ý theo chức vụ) → Bậc (theo thang áp dụng, trong khoảng Min/Max); vượt định biên bắt buộc lý do (DEC-ORG-04); quản lý trực tiếp tự gợi ý theo chức vụ cấp trên.
   - Chuyển đổi dữ liệu cũ: mục chuyên môn của `JOB_POSITION` → chức danh; CEO/Trưởng phòng/Phó phòng/Trưởng nhóm → chức vụ chuẩn; `JOB_GRADE` Level 1–5 → "Thang chung SHD" (Level 6–8 để ngừng dùng vì trùng chức vụ). Phân công cũ được gắn chức vụ của đơn vị (không khớp thì "Nhân viên").
   - Chưa làm: loại đơn vị cấu hình được (S2 — bộ mẫu đang theo `OrgUnitType` cũ); JD / bộ hồ sơ bắt buộc / khoảng bậc trên chức danh; trưởng đơn vị hiển thị trên sơ đồ tổ chức (thay `LeaderName`).
4. **S4 — Loại quyết định nhân sự** (đi cùng `HrAction` ở Phase P1 của HRM-ARC-002). ✅ *đã làm phần dùng cho E2, 16/11/2026* (migration 0048): `Hrm_DecisionTypes` với 3 cấu hình (văn bản đi kèm, số quyết định + mẫu số, phê duyệt), số ngày được ghi lùi, ghi đè riêng theo pháp nhân (`Hrm_DecisionTypeOverrides`), cấu hình pháp nhân DEC-EMP-04 (`Hrm_LegalEntitySettings`). Chưa làm: tệp bắt buộc, mẫu in quyết định, lý do nghỉ việc theo loại (E5).
4b. **S4b — Kỷ luật & Khen thưởng:** danh mục vi phạm, hình thức kỷ luật, hình thức khen thưởng; hồ sơ kỷ luật theo quy trình mục 8.1; hồ sơ khen thưởng. Cần `HrAction` (S4) chạy trước.
5. **S5 — Gắn vào phân công công tác** + mapping dữ liệu cũ.

---

## 15. Quyết định PO đã chốt (16/11/2026)

| ID | Nội dung | Quyết định | Áp dụng tại |
|---|---|---|---|
| DEC-ORG-01 | Phạm vi danh mục | Dùng chung tập đoàn, pháp nhân được bổ sung mục riêng | Mục 1 |
| DEC-ORG-02 | Quy tắc loại đơn vị cha–con | **Chỉ cảnh báo**, vẫn cho lưu (khác đề xuất ban đầu) | Mục 2.2 |
| DEC-ORG-03 | Bộ chức vụ khi tạo đơn vị | Tự sinh bộ mẫu theo loại đơn vị, HR chỉnh sau | Mục 4.2 |
| DEC-ORG-04 | Định biên | Có lưu, vượt định biên chỉ cảnh báo | Mục 4.2 |
| DEC-ORG-05 | Thang cấp bậc theo bộ phận | Cho phép; điều chuyển sang thang khác phải chọn lại bậc | Mục 5 |
| DEC-ORG-06 | Khung lương theo cấp bậc | Có cột, không bắt buộc, chỉ C&B xem; chưa kiểm tra | Mục 5 |
| DEC-ORG-07 | Giám đốc chi nhánh | Vai trò gắn trên Chi nhánh, tách khỏi sơ đồ tổ chức | Mục 2.1 |
| DEC-ORG-08 | Thế hệ | Cả hai: Thế hệ theo năm sinh + Nhóm tuổi theo tuổi | Mục 10 |
| DEC-ORG-09 | Loại quyết định, kỷ luật/khen thưởng | **Làm đủ, gồm cả quy trình kỷ luật và khen thưởng** (khác đề xuất ban đầu) | Mục 8, 8.1 |
| DEC-ORG-10 | Kiêm nhiệm | **Không giới hạn số lượng**, chỉ trong cùng pháp nhân | Mục 4.2 |
| DEC-ORG-11 | Thử việc | **Đi theo hợp đồng**: loại HĐ có cờ `IsProbation`; không phải loại hình lao động | Mục 6, 7.1 |

### Việc còn treo
- ⚖️ Pháp chế xác nhận: `MaxMonths`/`MaxRenewals` của HĐ xác định thời hạn; quy tắc thử việc (thời gian tối đa, không thử việc 2 lần); thời hiệu và các trường hợp không được xử lý kỷ luật; thời hạn xóa kỷ luật.
- HR cung cấp: danh sách loại vi phạm theo Nội quy lao động; bảng mapping phòng ban text → OrgUnit và `JOB_POSITION` cũ → Chức danh/Chức vụ; danh mục lý do nghỉ việc chi tiết.
