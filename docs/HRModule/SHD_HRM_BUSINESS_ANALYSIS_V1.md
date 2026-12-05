# SHD ONEERP — PHÂN TÍCH NGHIỆP VỤ MODULE HRM

**Mã tài liệu:** SHD-HRM-BRD-001  
**Tên đầy đủ:** Human Resource Management — Employee 360, Employment Lifecycle, Labor Contracts, Compensation & Performance  
**Phiên bản:** 1.0 — DRAFT FOR BUSINESS REVIEW  
**Ngày lập:** 08/11/2026  
**Đối tượng sử dụng:** Product Owner, BA, HR Director, HR Operations, Payroll/Finance, Technical Architect, QA và AI Development Agents  
**Phạm vi:** Phân tích nghiệp vụ và định hướng kiến trúc; **không phải lệnh triển khai mã nguồn**, các quyết định đánh dấu `TBD` chưa được phê duyệt.

> **Tuyên bố thiết kế:** Một hồ sơ nhân sự không đơn thuần là tờ khai thông tin cá nhân. Nó là tập hợp thông tin định danh, các quan hệ lao động, lịch sử phân công, quyền lợi/nghĩa vụ, chứng từ và các sự kiện có hiệu lực theo thời gian, được kiểm soát bảo mật và truy vết.

---

## 1. TÓM TẮT ĐIỀU HÀNH

SHD OneERP đang hướng tới một hệ sinh thái đa pháp nhân, đa đơn vị kinh doanh, nhiều chi nhánh/cơ sở đào tạo và nhiều nhóm nhân sự (tư vấn viên tuyển sinh, cán bộ hồ sơ, giáo viên, nhân viên vận hành, quản lý). Trong cuộc trao đổi trước, AI đã đề xuất xây dựng HRM Foundation để quản lý nhân viên và hỗ trợ gán Salesman/Processing Officer. Người dùng đã đồng ý triển khai giai đoạn 1; AI sau đó **báo cáo** hoàn thành danh bạ HRM, CRUD Employee, tích hợp Party360/Identity/Organization, `IsSalesman`, hạn mức Lead, các API và bài kiểm thử. Đây là **trạng thái do AI trước mô tả**, chưa thể coi là đã kiểm tra độc lập trên mã nguồn hoặc cơ sở dữ liệu thực tế trong phiên phân tích này.

Yêu cầu mới cho thấy phạm vi HR cần mở rộng đáng kể: lý lịch cá nhân (CCCD, định danh, khai sinh, địa chỉ thường trú/tạm trú, liên hệ cá nhân/công ty); quan hệ công tác (pháp nhân, phòng ban, team, cấp bậc, chức vụ, hợp đồng, lương, phụ cấp, KPI, thưởng); và các biến động trong suốt vòng đời nhân viên (điều chuyển, thăng tiến, giáng chức, chấm dứt và tái tuyển dụng).

**Quyết định kiến trúc đề xuất:** duy trì `Hrm_Employees` làm định danh nhân sự nội bộ, nhưng chuyển các dữ liệu có thời hạn hiệu lực và có khả năng lặp thành thực thể riêng: `Employment`, `Assignment`, `EmploymentEvent`, `EmploymentContract`, `CompensationPackage`, `KpiCommitment`, `IncentivePolicy`. Mọi quyết định có tác động pháp lý/tài chính phải có trạng thái phê duyệt, ngày hiệu lực và lịch sử bất biến.

### 1.1. Kết quả mong đợi

- Hồ sơ 360° thể hiện **hiện tại + toàn bộ quá khứ + các thay đổi đã duyệt trong tương lai**.
- Xác định chính xác một nhân sự đang thuộc pháp nhân nào, có bao nhiêu nhiệm vụ, báo cáo cho ai **tại một ngày bất kỳ**.
- Tra cứu hợp đồng và phụ lục áp dụng tại thời điểm phát sinh nghĩa vụ.
- Tách lương thỏa thuận, khoản phụ cấp, biến động thu nhập, chính sách KPI/thưởng và kết quả thực đạt.
- Hỗ trợ offboarding có kiểm soát: bàn giao Lead, hồ sơ học viên, lớp học, quyền truy cập và công nợ/tài sản.
- Mở rộng an toàn sang CRM, Admission/Visa, Education, Finance và hệ thống kiểm soát quyền.

## 2. CĂN CỨ, PHẠM VI VÀ GIẢ ĐỊNH

### 2.1. Căn cứ từ trao đổi đã cung cấp

1. Salesman là **vai trò nghiệp vụ** của con người/nhân sự; tài khoản `Identity_Users` không thay thế hồ sơ nhân sự.
2. Foundation trước đó dùng Party360, `Hrm_Employees`, `Identity_Users`, Organization và tùy chọn cấu hình Salesman.
3. Yêu cầu bổ sung do PO nêu đích danh: CCCD/mã định danh, ngày sinh, nơi sinh, thường trú/tạm trú ba tầng, quốc tịch, email/SĐT cá nhân/công ty, pháp nhân, phòng ban, team, cấp bậc, chức vụ, hợp đồng, thời hạn, lương, phụ cấp, KPI và lịch sử thăng tiến/điều chuyển/nghỉ việc.
4. Mục 3 trong tin nhắn gốc đang bỏ dở; tài liệu **không coi các nghiệp vụ bổ sung do BA đề xuất là quyết định đã được PO xác nhận**.

### 2.2. Căn cứ kiến trúc dự án

- `00_PROJECT_VISION.md`: đa pháp nhân, Party360, deny-by-default và CQRS light.
- `02_ARCHITECTURE.md`, `10_ADR.md`, `.claude/rules/*.md`: Modular Monolith + Clean Architecture; EF Core cho Command; Stored Procedure cho tất cả GET nghiệp vụ; SQL migration viết tay, bất biến.
- `13_ORGANIZATION_AND_GBAC_ARCHITECTURE.md`: LegalEntity → BusinessUnit/Branch; Direct GBAC v4.2 theo scope.
- `14_ENTERPRISE_DATA_MODEL.md`: Party, Person, PartyIdentifications, ContactMethods, Documents, Audit, Workflow, Outbox.
- `15_MODULE_ARCHITECTURE_AND_DEPENDENCY_MAP.md`: module không được ghi trực tiếp dữ liệu của module khác.
- `20_WORKFLOW_AND_EVENT_FOUNDATION.md`, `21_MODULE_AND_FEATURE_REGISTRY_FOUNDATION.md`: Approval, immutable workflow history, event/outbox, feature/permission mapping.

### 2.3. Những nội dung chưa xác minh

- Code/schema thực tế sau migration `20261108_0028_HrmEmployeeFoundationModuleAndSchema.sql`; số lượng test `440`, migration `28/28`, khả năng chạy API live: **chỉ là khẳng định trong đoạn chat**, chưa đối chiếu repository/runtime.
- Cơ cấu tổ chức, danh mục bậc/chức vụ, mẫu hợp đồng, chính sách lương và KPI áp dụng thực tế SHD: **TBD**.
- Giấy tờ bắt buộc theo từng nhóm nhân sự, chính sách lưu trữ, hợp đồng kiêm nhiệm, pháp nhân trả lương: **TBD**.

## 3. ĐÁNH GIÁ GAP: HRM FOUNDATION SO VỚI HR CORE MỤC TIÊU

| Năng lực | Trạng thái qua lời mô tả của AI trước | Khoảng trống nghiệp vụ / hướng xử lý |
|---|---|---|
| Danh bạ, mã nhân viên, hồ sơ hiện tại | Được báo đã triển khai | Rà soát field và uniqueness; bổ sung 360 view theo nhiều tab |
| Party360, liên hệ, tài khoản Identity | Được báo có tích hợp | Xác định owner of truth; liên hệ cá nhân và liên hệ công ty tách loại |
| Pháp nhân/BU/Branch hiện tại | Được báo có | Tách `Employment` theo pháp nhân và lịch sử có hiệu lực |
| Department/JobTitle | Được báo có các trường | Chuẩn hóa Department/Team/Position/Job/Grade thay vì text tự do |
| Salesman, hạn mức Lead | Được báo có | Phần thuộc Sales/CRM cần rõ chủ sở hữu; thiết lập theo ngày hiệu lực |
| Lịch sử điều chuyển/thăng chức/kiêm nhiệm | Chưa có bằng chứng từ đoạn chat | Xây `Assignment` và `EmploymentEvent` bất biến sau phê duyệt |
| Hợp đồng lao động, phụ lục | Đã được dời sang giai đoạn 2 | Thành phần **cần ưu tiên sớm** của HR Core theo yêu cầu mới |
| Lương, phụ cấp và lịch sử biến động | Chưa có bằng chứng | Compensation có hiệu lực, quyền đọc hạn chế; không ghi đè dữ liệu cũ |
| KPI cam kết/thưởng/phạt | Mới đề xuất cho tương lai | Đặc tả KPI Contract + Policy + Result + Settlement tách lớp |
| Nghỉ việc/điều chuyển/bàn giao | Mới nhắc đến | Workflow offboarding với CRM/Admission/Education/Identity/Finance |
| Báo cáo as-of-date và audit | Chưa có bằng chứng | Truy vấn theo thời điểm, access log dữ liệu nhạy cảm, approval |

**Kết luận gap:** Không nên mở rộng `Hrm_Employees` thành một bảng hàng trăm cột. Cần chuẩn hóa domain HRM theo các đối tượng có vòng đời độc lập và biên giới sở hữu rõ ràng.

## 4. PHẠM VI NGHIỆP VỤ VÀ BOUNDED CONTEXT

### 4.1. Trong phạm vi HRM Core (đề xuất)

1. `Employee Master & Personnel Dossier`: lý lịch, giấy tờ, địa chỉ, thông tin khẩn cấp, hồ sơ đính kèm, mức độ hoàn chỉnh.
2. `Employment Administration`: quan hệ làm việc với từng pháp nhân, ngày bắt đầu/kết thúc, tình trạng lao động, giai đoạn thử việc.
3. `Workforce Organization`: vị trí, bậc, phòng ban, team, người quản lý, điều động, bổ nhiệm, kiêm nhiệm.
4. `Contract Administration`: hợp đồng, phụ lục, gia hạn/thay thế, lịch sử ký, cảnh báo hết hạn.
5. `Compensation Administration`: thỏa thuận lương, phụ cấp, thành phần thu nhập, hiệu lực và phê duyệt thay đổi.
6. `Performance Commitments`: KPI cam kết theo vị trí/giai đoạn/hợp đồng, chính sách thưởng tham chiếu và đánh giá kết quả.
7. `Lifecycle Operations`: onboarding, chuyển đổi, tạm nghỉ, offboarding, tái tuyển dụng; checklist và phối hợp liên module.

### 4.2. Ranh giới không được nhầm

| Khái niệm | Module sở hữu khuyến nghị | Lý do |
|---|---|---|
| Con người, thông tin định danh dùng chung | `Party360` | Một cá nhân có một PartyId xuyên hệ sinh thái; quy trình hợp nhất/trùng lặp tập trung |
| Hồ sơ nhân sự trong SHD | `HRM` | Xác định một Party là nhân sự nội bộ, quản trị lịch sử công tác |
| Tài khoản và quyền truy cập | `Identity & GBAC` | Tài khoản có thể tồn tại/không tồn tại độc lập với nhân viên |
| Pháp nhân/BU/Branch/Department/Team chính thức | `Organization` | Sơ đồ tổ chức thuộc nền tảng dùng chung; HR tham chiếu qua ID |
| Hợp đồng lao động, phụ lục | `HRM` + `Document Foundation` | HR sở hữu nghiệp vụ; Document lưu file, checksum, classification |
| Quy tắc phê duyệt | `HRM` + `Workflow Foundation` | Quy tắc domain do HR quyết định, workflow platform quản trạng thái và lịch sử |
| KPI cam kết nhân sự | `HRM` | Cam kết và hiệu lực thuộc quan hệ công tác |
| Kết quả doanh số, hiệu suất xử lý hồ sơ | `CRM`, `AdmissionVisa`, `Education` | Đơn vị nghiệp vụ tạo số liệu nguồn, HR chỉ tổng hợp/chốt kỳ |
| Tính lương thực trả, thuế, bảo hiểm, hạch toán | `Payroll/Finance` ở giai đoạn mở rộng | HR cung cấp input đã duyệt; không coi Compensation là bảng lương |
| CTV/đại lý/partner độc lập | `Party360` + `Partner/CRM/Commercial` | Không tự coi là Employee nếu không có quan hệ nhân sự được xác nhận |

**Ghi chú kiến trúc:** `PeopleAdmin` trong domain map cũ và `HRM` trong báo cáo triển khai có thể cùng chỉ miền nhân sự. Đề xuất thống nhất **một module code `HRM`**, ghi ADR/module alias nếu đang tồn tại tên `PeopleAdmin` để tránh hai nguồn dữ liệu.

## 5. MÔ HÌNH NGHIỆP VỤ NHÂN SỰ: 6 TẦNG TÁCH BIỆT

| Tầng | Entity/logical object | Câu hỏi trả lời |
|---|---|---|
| 1 — Person | Party/Person/Identification/Contact/Address | **Ai** là người này, lý lịch và thông tin liên lạc là gì? |
| 2 — Employee | Employee | Người này có hồ sơ nhân sự tại tập đoàn không? Mã nhân sự toàn hệ sinh thái là gì? |
| 3 — Employment | Employment/EmploymentPeriod | Họ làm việc với **pháp nhân nào**, theo hình thức và khoảng thời gian nào? |
| 4 — Assignment | WorkAssignment/ManagerLine | Trong một khoảng thời gian, họ đảm nhiệm vị trí nào, thuộc đơn vị/team nào, báo cáo ai? |
| 5 — Agreement | LaborContract/ContractAmendment/Compensation/KPICommitment | Hai bên đã cam kết những gì, theo văn bản/chính sách nào, có hiệu lực khi nào? |
| 6 — Lifecycle | EmploymentEvent/Approval/Document/Checklist | Những thay đổi đã xảy ra, ai duyệt, vì sao, cần bàn giao gì? |

### 5.1. Nguyên tắc ID bắt buộc

- `PartyId`: khóa định danh cá nhân dùng chung; **không lưu bản copy CCCD làm khóa chính của HR**.
- `EmployeeId`: định danh hồ sơ nhân sự SHD trên toàn hệ sinh thái, giữ ổn định ngay cả khi chuyển pháp nhân hoặc tái tuyển dụng.
- `EmploymentId`: một quan hệ lao động với một `LegalEntityId`. Một Employee có thể có **nhiều Employment** theo thời gian và có thể đồng thời nếu được chính sách/chủ thể pháp lý cho phép.
- `AssignmentId`: một lần phân công công tác có phạm vi và hiệu lực.
- `UserId?`: liên kết tài khoản có thể rỗng; **không được dùng `UserId` làm khóa nhân sự nghiệp vụ**.
- `ContractId`: mã định danh văn bản pháp lý trong HR; `DocumentId` tham chiếu file lưu trữ trong nền tảng.

### 5.2. Các tình huống bắt buộc hỗ trợ

**Case A — Điều chuyển nội bộ:** Nhân viên từ Team Sales 1 sang Team Sales 2 của cùng một pháp nhân. Giữ `EmployeeId`, giữ `EmploymentId`, đóng Assignment cũ và tạo Assignment mới; lưu quyết định điều chuyển, thay đổi người quản lý và route CRM.

**Case B — Chuyển pháp nhân:** Người lao động rời công ty A và vào công ty B. Giữ `PartyId`/`EmployeeId`; kết thúc/tái cấu trúc quan hệ tại A và mở `EmploymentId` cho B theo hồ sơ pháp lý được duyệt. Không được hiểu việc đổi `LegalEntityId` trên bảng Employee là đủ để xử lý nghĩa vụ hợp đồng.

**Case C — Kiêm nhiệm:** Một nhân sự là Trưởng phòng Tuyển sinh và kiêm nhiệm phụ trách một dự án tuyển sinh của chi nhánh khác. Một hoặc nhiều Assignment song song; quy định một assignment chính; tổng tỷ lệ FTE hoặc allocation kiểm soát theo cấu hình và quản trị phạm vi.

**Case D — Nghỉ và tái tuyển dụng:** Nhân viên nghỉ ngày X, tái gia nhập ngày Y. Giữ lịch sử Employment/Contract/Compensation trước đây; mở `EmploymentPeriod` hoặc Employment mới tùy mô hình được phê duyệt. Không khôi phục đè trạng thái cũ hoặc xóa lịch sử.

**Case E — Đổi lương nhưng chưa đổi chức danh:** Tạo version Compensation mới có hiệu lực từ ngày E. Assignment và hợp đồng không nhất thiết cùng thay đổi; nếu cần phụ lục thì liên kết đúng văn bản.

## 6. ĐẶC TẢ HỒ SƠ NHÂN SỰ 360°

### 6.1. Nhóm A — Thông tin định danh/lý lịch

| Trường | Mức độ/đặc điểm | Chủ sở hữu gợi ý và quy tắc |
|---|---|---|
| Họ tên khai sinh, tên hiển thị, tên khác (nếu có) | Họ tên bắt buộc | `Party_Persons`; lưu Unicode, không tự ép in hoa |
| Ngày sinh, giới tính, nơi sinh | Ngày sinh bắt buộc khi hồ sơ chính thức | `Party_Persons` hoặc profile mở rộng, tùy schema đã có; nơi sinh có text snapshot |
| Quốc tịch; quốc tịch bổ sung nếu có | Tham chiếu ISO country; có thể nhiều quốc tịch | Master data / Party; không assume mọi người đều có CCCD Việt Nam |
| CCCD/số định danh cá nhân | Có loại định danh, nước cấp, số, ngày cấp, nơi cấp, ngày hết hạn nếu áp dụng | `Party_PartyIdentifications`; unique theo loại + quốc gia + số khi hợp lệ; mã hóa/masking |
| Hộ chiếu/giấy phép lao động | Theo trường hợp | Party Identification + Document; giấy phép lao động khi áp dụng cho người lao động nước ngoài |
| Ảnh nhân sự | Tùy chọn | Document/Media service; cấm lưu base64 vào bảng Employee |
| Tình trạng hôn nhân, người phụ thuộc | Chỉ khi có mục đích nghiệp vụ xác định | Dữ liệu nhạy cảm, quyền riêng, không bắt buộc toàn bộ |
| Mã số thuế cá nhân, thông tin BHXH | Theo nghiệp vụ payroll/tuân thủ | Tách phân vùng hạn chế truy cập |

**Lưu ý:** CCCD và “mã định danh” có thể cùng hoặc khác giấy tờ tùy bối cảnh. Không tạo hai cột mặc định độc lập rồi cho phép sai lệch; quản lý bằng danh sách `IdentificationType`, `Number`, `IssuingCountry`, `IsPrimary`, `VerifiedAt`.

### 6.2. Nhóm B — Địa chỉ thường trú, tạm trú và liên hệ

Đề nghị lưu **nhiều địa chỉ có loại và lịch sử**, thay vì `PermanentProvince`, `TemporaryProvince` cố định ngay trên Employee:

- `AddressType`: `PermanentResidence`, `TemporaryResidence`, `CurrentContact`, `Mailing`, `Other`.
- `CountryCode`, `ProvinceCode`, `CommuneWardCode`, `AddressLine`, `PostalCode?`, `FullAddressSnapshot`, `ValidFrom`, `ValidTo`, `VerificationStatus`.
- Cho phép bổ sung `HistoricalDistrictName` và `AdministrativeVersion` để bảo toàn địa chỉ cũ/giấy tờ cũ khi địa giới hành chính thay đổi; không tự chuyển đổi địa danh có hiệu lực lịch sử.
- Địa chỉ thường trú và tạm trú có thể giống nhau; UI hỗ trợ “Sao chép từ thường trú” nhưng vẫn lưu hai loại có chủ đích.
- Tại Việt Nam, danh mục địa chỉ hiện hành cần hỗ trợ cấp tỉnh và cấp xã (phường/xã/đặc khu) theo tổ chức chính quyền địa phương 2 cấp; không bắt buộc người dùng nhập quận/huyện cho địa chỉ mới.

Thông tin liên hệ phải có **loại + phạm vi sở hữu + ngày hiệu lực**:

| Loại | Ví dụ key | Ghi chú |
|---|---|---|
| Email cá nhân | `PERSONAL_EMAIL` | Thuộc định danh/contact của Party |
| Email do công ty cấp | `WORK_EMAIL` | Gắn Employment/Assignment hoặc account provision; có thời gian cấp/thu hồi |
| SĐT cá nhân | `PERSONAL_MOBILE` | Party contact; có thể có nhiều số |
| SĐT công ty | `WORK_MOBILE` | Tài sản công ty cấp, gắn assignment/asset nếu cần |
| Liên hệ khẩn cấp | `EMERGENCY_CONTACT` | Person name, quan hệ, số điện thoại; giới hạn mục đích và quyền truy cập |

### 6.3. Nhóm C — Hồ sơ pháp lý, chứng chỉ và tài liệu

- Sơ yếu lý lịch, bản sao CCCD, bằng cấp, bảng điểm/chứng chỉ ngoại ngữ, giấy khám sức khỏe khi hợp lệ, hồ sơ thuế/bảo hiểm, thỏa thuận bảo mật, quyết định bổ nhiệm/điều động, hợp đồng và phụ lục.
- Mỗi loại tài liệu có `DocumentType`, `DocumentId`, `IssuedDate`, `ExpiryDate?`, `VerificationStatus`, `VerifiedBy`, `AccessClassification`, `RelatedEntityType/Id`.
- Chứng chỉ giảng viên cần có loại chứng chỉ, cấp độ, đơn vị cấp, thời hạn và kết quả xác minh; lịch dạy và giờ công thuộc Education.
- “Hồ sơ đầy đủ” là **bộ checklist theo pháp nhân/nhóm công việc/tình trạng làm việc**, không phải tất cả nhân sự đều bắt buộc tất cả giấy tờ.

### 6.4. Nhóm D — Trường hiển thị tổng hợp trong Employee 360

`EmployeeCode`, `FullName`, `PrimaryLegalEntity`, `CurrentStatus`, `PrimaryDepartment`, `PrimaryTeam`, `Position`, `JobTitle`, `Grade`, `DirectManager`, `HireDate`, `YearsOfService` (dùng luật tính thâm niên cấu hình), `ActiveContract`, `UpcomingContractExpiry`, `CurrentPayPackage` (chỉ người có quyền), `CurrentKpiCommitment`, `OpenWorkflowTasks`, `DocumentCompleteness`.

Các trường này **nên là read model/projection**, không phải tất cả đều là cột authoritative có thể chỉnh sửa ở `Hrm_Employees`.

## 7. ORGANIZATION, VỊ TRÍ, CẤP BẬC, CHỨC VỤ

### 7.1. Phân biệt 7 khái niệm

| Khái niệm | Ý nghĩa | Ví dụ minh họa (không phải danh mục SHD chính thức) |
|---|---|---|
| Legal Entity | Pháp nhân ký kết và chịu trách nhiệm lao động | Công ty A |
| Business Unit | Khối/mảng kinh doanh | Khối Du học |
| Branch/Campus | Cơ sở vận hành | Cơ sở TP.HCM |
| Department | Đơn vị phòng ban | Phòng Tuyển sinh |
| Team | Nhóm trực thuộc hoặc liên chức năng | Team Tư vấn Hàn Quốc |
| Job/Job Family | Nghề/ngạch chuyên môn | Tư vấn tuyển sinh |
| Position / Grade / Title | Ghế công việc cụ thể / bậc năng lực-lương / chức danh-hiệu danh | Trưởng nhóm Tuyển sinh / G3 / Team Leader |

**Nguyên tắc:** `DepartmentId`, `TeamId`, `PositionId`, `GradeId` phải tham chiếu danh mục versioned; không nên duy trì `Department`/`JobTitle` free text làm nguồn dữ liệu duy nhất. Nếu module Organization hiện chưa có Department/Team, cần mở rộng theo contract của Organization trước hoặc song song, không lén tạo bảng tổ chức thứ hai thuộc HR.

### 7.2. Phân công và tuyến báo cáo

- `WorkAssignment`: `EmployeeId`, `EmploymentId`, `LegalEntityId`, `OrgUnitId`, `PositionId`, `GradeId`, `DirectManagerEmployeeId?`, `FunctionalManagerEmployeeId?`, `IsPrimary`, `AllocationPercent?`, `EffectiveFrom`, `EffectiveTo?`, `DecisionDocumentId?`, `ReasonCode`, `ApprovalId`.
- `IsPrimary = true` chỉ được có **một assignment có hiệu lực** cho một quan hệ công tác tại cùng thời điểm, trừ khi PO phê duyệt ngoại lệ rõ.
- Không cho phép báo cáo trực tiếp cho chính mình; kiểm tra chu trình quản lý (A → B → A).
- Người quản lý phải có assignment phù hợp tại thời gian áp dụng hoặc được xác định bởi chính sách quản lý liên đơn vị.
- Việc thay đổi reporting line chỉ **đề xuất** cập nhật nhóm quyền; quyền thực tế phải được giải bởi Direct GBAC và workflow cấp/quản trị quyền tương ứng.

## 8. HỢP ĐỒNG LAO ĐỘNG VÀ PHỤ LỤC

### 8.1. Đối tượng hợp đồng

`Hrm_EmploymentContracts`: `ContractId`, `EmploymentId`, `LegalEntityId`, `ContractNumber`, `ContractType`, `SignedDate`, `EffectiveFrom`, `EffectiveTo?`, `WorkLocation`, `JobDescriptionSnapshot`, `SalaryTermsSnapshot`, `SignerEmployer`, `SignerEmployee`, `DocumentId`, `Status`, `ReplacesContractId?`, `WorkflowInstanceId?`.

`Hrm_ContractAmendments`: `AmendmentId`, `ContractId`, `AmendmentNumber`, `SignedDate`, `EffectiveFrom`, `ChangedClauses`, `DocumentId`, `Status`, `ApprovalId`.

Phân biệt các chiều sau:

- `EmploymentType`: toàn thời gian/bán thời gian/khác theo chính sách làm việc.
- `ContractType`: xác định thời hạn/không xác định thời hạn hoặc loại phù hợp luật hiện hành.
- `Probation`: giai đoạn/thoả thuận thử việc; **không tự mặc định là một loại hợp đồng lao động thứ ba**.
- `ContractStatus`: `Draft`, `PendingApproval`, `Approved`, `PendingSignature`, `Signed`, `Effective`, `Expired`, `Replaced`, `Terminated`, `Cancelled` (cần PO xác nhận state machine).

### 8.2. Quy tắc dự kiến

- Hợp đồng có `SignedDate`, `EffectiveFrom`, `EffectiveTo?` và `Status` độc lập; ngày ký không luôn là ngày bắt đầu hiệu lực.
- Không cho hai hợp đồng chủ đạo cùng loại xung đột thời hạn của **cùng Employment** nếu không có căn cứ pháp lý/ngoại lệ được phê duyệt.
- Không chỉnh sửa âm thầm hợp đồng đã ký: sử dụng amendment, hợp đồng thay thế hoặc quyết định điều chỉnh với audit.
- Sắp hết hạn cần sinh nhắc việc theo danh mục cấu hình, ví dụ mốc 90/60/30 ngày là **đề xuất, không phải ngưỡng SHD đã duyệt**.
- Phụ lục có phạm vi sửa đổi theo quy định pháp luật; đặc biệt không thiết kế mặc định chức năng kéo dài thời hạn chỉ bằng phụ lục khi pháp luật không cho phép.
- Văn bản pháp lý được quản lý trên Document Foundation; trong HR chỉ lưu metadata, liên kết checksum/version và quyền sử dụng.

## 9. LƯƠNG, PHỤ CẤP, QUYỀN LỢI VÀ LỊCH SỬ ĐIỀU CHỈNH

### 9.1. Phân biệt 5 nhóm tiền

1. **Base Salary / Contractual Salary** — mức lương theo hợp đồng/công việc.
2. **Fixed Allowance** — phụ cấp cố định (chức vụ, điện thoại, đi lại, v.v.) theo chính sách hợp lệ.
3. **Variable Compensation** — thưởng KPI, hoa hồng, thưởng doanh số hoặc khoản biến đổi theo kết quả.
4. **Reimbursement / Expense Claim** — hoàn ứng/chi phí thực tế, **không mặc nhiên là tiền lương**.
5. **Payroll Actuals** — số phải trả/thực trả, thuế/khấu trừ/bảo hiểm; thuộc Payroll/Finance theo phân công module.

### 9.2. Đề xuất dữ liệu

- `Hrm_CompensationPackages`: `PackageId`, `EmploymentId`, `Currency`, `PayBasis` (monthly/hourly/...), `GrossNetBasis`, `EffectiveFrom`, `EffectiveTo?`, `Status`, `ApprovedBy`, `ApprovalId`, `ContractId?`, `ChangeReason`.
- `Hrm_CompensationComponents`: `PackageId`, `ComponentCode`, `ComponentType`, `Amount`, `CalculationMethod`, `TaxTreatmentCode?`, `InsuranceTreatmentCode?`, `RecurringType`, `CapAmount?`, `Notes`.
- `Hrm_CompensationChanges`: lịch sử quyết định, trước/sau, effective date, document/approval reference, lý do, nguồn yêu cầu.
- `Hrm_BenefitEnrollments` (mở rộng): chế độ bảo hiểm tự nguyện, phúc lợi, thiết bị, hỗ trợ đào tạo — **không nhồi vào cột phụ cấp**.

### 9.3. Quy tắc trọng yếu

- **Không ghi đè mức lương cũ:** mức đang áp dụng được xác định bằng thời gian hiệu lực và bản ghi đã phê duyệt.
- Thay đổi lương có thể hiệu lực trong tương lai hoặc hồi tố; hồi tố bắt buộc nêu lý do, cấp duyệt, ảnh hưởng kỳ lương và cơ chế điều chỉnh.
- Không có dữ liệu `Gross/Net` thì không tự quy đổi giả định; tiền tệ và cách trả phải lưu rõ.
- Người quản lý team **không mặc nhiên có quyền xem lương**; nhóm Compensation được đánh dấu `Restricted`, tách quyền xem khỏi hồ sơ chung.
- HRM sở hữu **thỏa thuận chính sách**, Payroll sở hữu **tính toán kỳ và thanh toán thực tế**; không trùng nguồn sự thật.

## 10. KPI CAM KẾT, THƯỞNG, KHÔNG ĐẠT VÀ COMMISSION

### 10.1. Bốn lớp nghiệp vụ khác nhau

| Lớp | Ví dụ | Ai sở hữu |
|---|---|---|
| Cam kết KPI | Nhân viên Sales cam kết đạt X hợp đồng đủ điều kiện trong kỳ | HRM, gắn Employment/Assignment/Contract |
| Định nghĩa chỉ tiêu | Thế nào là Lead hợp lệ, hợp đồng đủ điều kiện, doanh thu ghi nhận, tỷ lệ hoàn/hủy | CRM/Commercial/Finance theo dữ liệu nguồn |
| Chính sách thưởng | Ngưỡng, bậc thưởng, tỷ lệ %, trần, loại trừ, hiệu lực, điều kiện clawback | HRM + chính sách Finance/Commercial; cần PO xác nhận owner cuối |
| Kết quả và quyết toán | Achievement %, tiền thưởng được phê duyệt, điều chỉnh, thu hồi | Kết quả nguồn nghiệp vụ + bước duyệt + Payroll/Finance settlement |

### 10.2. Đề xuất entities

- `Hrm_KpiPlans`: chương trình KPI, kỳ, role/position/BU, version, người sở hữu, trạng thái.
- `Hrm_KpiCommitments`: `EmploymentId`, `AssignmentId?`, `ContractId?`, `PlanVersionId`, `PeriodFrom`, `PeriodTo`, `TargetValue`, `Unit`, `Weight`, `SignedAcknowledgementId?`, `Status`.
- `Hrm_KpiMetricDefinitions`: metric code, numerator/denominator, source system, snapshot time, exclusions, effective version.
- `Hrm_KpiResults`: kết quả kỳ, nguồn số liệu, cut-off, người duyệt, khả năng khiếu nại/điều chỉnh, finalization timestamp.
- `Hrm_IncentivePolicies`: chính sách thưởng/cam kết, version, cách tính, phạm vi pháp nhân/role/grade, effective range, approval.
- `Hrm_IncentiveTiers`: min/max achievement, rate/fixed award, cap, condition, rounding, currency.
- `Hrm_IncentiveAccruals`: mức thưởng dự kiến theo số liệu nguồn và policy version; có `SourceReference`, `CalculationTrace`, `Status`.
- `Hrm_IncentiveAdjustments`: điều chỉnh thủ công có lý do và phê duyệt; không được sửa trực tiếp accrual đã chốt.

### 10.3. Câu hỏi quan trọng: “Không đạt KPI thì sao?”

Không được mặc định một công thức **trừ lương cố định**, phạt tiền, hạ bậc hoặc chấm dứt hợp đồng chỉ vì KPI dưới ngưỡng. Cần phân loại rõ kết quả và biện pháp theo quy chế đã được thẩm định:

- **Không đạt ngưỡng thưởng:** có thể không phát sinh **thưởng biến đổi** theo chính sách đã ký/ban hành, nhưng không tự đồng nghĩa được giảm lương đã cam kết.
- **Kế hoạch cải thiện hiệu suất:** coaching/PIP, mục tiêu khắc phục, thời gian và đánh giá công bằng.
- **Điều chỉnh chức vụ hoặc quan hệ lao động:** đi qua quy trình nhân sự riêng, quyết định hợp lệ và kiểm tra pháp lý.
- **Hoa hồng bị đảo chiều do hoàn/hủy hợp đồng:** phải dựa trên chính sách đã duyệt và dữ liệu giao dịch, không chỉnh sửa kết quả kỳ cũ âm thầm.

### 10.4. Ví dụ mô phỏng tính thưởng — CHỈ MINH HỌA

Một chính sách có version `INC-SALES-DEMO-v1`: dưới 80% KPI → không có thưởng KPI; 80–<100% → 50% mức thưởng mục tiêu; 100–<120% → 100%; từ 120% → 130% nhưng bị giới hạn bởi `AwardCap`. **Các ngưỡng 80/100/120, tỷ lệ và trần chỉ để minh họa cấu trúc rule engine, không phải chính sách SHD.** Hệ thống phải lưu ID chính sách/version, giá trị metric và log công thức thực thi để kiểm toán.

**Tính huống kiểm thử bắt buộc:** nhân viên thay đổi team giữa kỳ; hoàn tiền hợp đồng sau khi chốt KPI; đồng sở hữu Lead/hợp đồng; chốt dữ liệu muộn; chấm dứt lao động giữa kỳ; thay đổi chính sách có hiệu lực tương lai; sai số làm tròn; quyền khiếu nại kết quả.

## 11. EMPLOYEE LIFECYCLE — QUẢN LÝ TOÀN BỘ QUÁ TRÌNH CÔNG TÁC

### 11.1. Mô hình vòng đời khuyến nghị

```mermaid
flowchart LR
    Candidate[Ứng viên / nguồn tuyển] --> Preboard[Chuẩn bị nhận việc]
    Preboard --> Probation[Thử việc / tiếp nhận]
    Probation --> Active[Đang làm việc]
    Active --> Change[Điều chuyển / Bổ nhiệm / Thay đổi lương]
    Change --> Active
    Active --> Leave[Tạm nghỉ có chế độ]
    Leave --> Active
    Active --> Offboard[Quy trình nghỉ việc]
    Offboard --> Ended[Đã kết thúc quan hệ lao động]
    Ended --> Rehire[Tái tuyển dụng]
    Rehire --> Preboard
```

Đây là **business process map**, không phải một state machine đơn giản áp cho mọi bảng. `EmployeeStatus`, `EmploymentStatus`, `ContractStatus`, `AssignmentStatus`, `WorkflowStatus` phải độc lập để tránh xung đột.

### 11.2. Danh mục sự kiện công tác chuẩn hóa

| EventCode | Ý nghĩa | Kết quả thay đổi dữ liệu |
|---|---|---|
| `HIRED` | Bắt đầu quan hệ lao động mới | Tạo Employment/Period, assignment đầu tiên |
| `PROBATION_STARTED` / `PROBATION_COMPLETED` | Bắt đầu/kết thúc thử việc | Ghi mốc thử việc và kết quả |
| `ASSIGNMENT_TRANSFERRED` | Điều chuyển team/phòng/branch | Đóng assignment cũ, mở assignment mới |
| `SECONDMENT_STARTED` / `SECONDMENT_ENDED` | Biệt phái/kiêm nhiệm | Assignment phụ/đơn vị tiếp nhận có hiệu lực |
| `PROMOTED` / `DEMOTED` | Thăng cấp/giáng chức | Position/Grade version mới, có phê duyệt |
| `MANAGER_CHANGED` | Đổi người quản lý | Manager line history |
| `COMPENSATION_CHANGED` | Điều chỉnh lương/phụ cấp | Compensation version mới |
| `CONTRACT_RENEWED` / `CONTRACT_REPLACED` | Gia hạn theo hình thức hợp pháp / thay thế hợp đồng | Contract record mới, link hợp đồng gốc |
| `LEAVE_OF_ABSENCE_STARTED` / `RETURNED_TO_WORK` | Nghỉ/tạm ngưng và quay lại | Employment status period / absence event |
| `TERMINATION_REQUESTED` | Đề xuất kết thúc công tác | Workflow khởi tạo; **chưa tự thu hồi quyền** |
| `EMPLOYMENT_TERMINATED` | Kết thúc quan hệ lao động có hiệu lực | Đóng Employment/Assignment, triggers offboarding |
| `REHIRED` | Tái tuyển dụng | Quan hệ/period mới, giữ EmployeeId |

### 11.3. Mẫu event chuẩn

`Hrm_EmploymentEvents`: `Id`, `EmployeeId`, `EmploymentId?`, `EventCode`, `ReasonCode`, `DecisionNumber?`, `EffectiveDate`, `RecordedAtUtc`, `ActorUserId`, `ApprovedAtUtc?`, `WorkflowInstanceId?`, `DocumentId?`, `OldSnapshotJson`, `NewSnapshotJson`, `CorrelationId`, `ReversalOfEventId?`, `Status`.

**Không xóa hoặc sửa sự kiện đã hiệu lực/được duyệt.** Sai sót phải có sự kiện điều chỉnh hoặc đảo quyết định có bằng chứng; audit kỹ thuật không thay thế lịch sử nghiệp vụ.

### 11.4. Thời gian hiệu lực và thời gian ghi nhận

- `EffectiveFrom/EffectiveTo`: thay đổi có hiệu lực kinh doanh khi nào (valid time).
- `RecordedAtUtc/ApprovedAtUtc`: hệ thống biết/phê duyệt thay đổi khi nào (system time).
- Báo cáo yêu cầu được phép trả lời hai câu hỏi khác nhau: “Ai là quản lý của NV ngày 01/09?” và “Ngày 01/09 hệ thống **đã biết** người đó là quản lý chưa?”
- Chốt lịch sử: dùng khoảng `[EffectiveFrom, EffectiveTo)`; đảm bảo không giao nhau giữa các bản ghi **cùng loại và cùng vai trò độc quyền**.
- Quyết định hồi tố phải đánh giá quyền truy cập, báo cáo, payroll và KPI đã chốt; tuyệt đối không tự áp quá khứ khi không có workflow xử lý hậu quả.

## 12. QUY TRÌNH NGHIỆP VỤ CHI TIẾT

### HR-UC-01 — Tạo hồ sơ nhân sự

**Tác nhân:** HR Officer/HR Admin.  
**Tiền điều kiện:** có quyền `hrm.employee.create` trong scope; xác định Party hiện có hoặc tạo mới qua Party Service.  
**Luồng chính:** tra trùng danh tính (CCCD/giấy tờ có quyền, tên + ngày sinh ở mức gợi ý), chọn/tạo Party → tạo EmployeeCode → nhập hồ sơ cơ bản → thêm liên hệ/địa chỉ/tài liệu → lưu bản nháp → xác thực/hoàn thiện → kích hoạt hồ sơ.  
**Kết quả:** một `EmployeeId` có `PartyId`; chưa tự phát sinh hợp đồng hoặc user login khi không được yêu cầu.  
**Ngoại lệ:** trùng Party, legal scope không hợp lệ, mã nhân viên trùng, tài liệu quá hạn, race condition.  
**Acceptance:** khi Party đã tồn tại, không tạo bản Party mới; có audit/rowversion; không leak CCCD trên danh sách.

### HR-UC-02 — Tiếp nhận nhân sự tại pháp nhân

**Tác nhân:** HR, người duyệt, IT/Admin.  
**Luồng:** chọn pháp nhân → tạo Employment/đợt làm việc → gán Assignment chính, ngày hiệu lực, người quản lý → nhập thỏa thuận hợp đồng/thử việc → hoàn thiện checklist → duyệt → kích hoạt đúng ngày → request tạo tài khoản/nhóm quyền riêng.  
**Chốt:** người lao động có EmployeeId ổn định, EmploymentId theo pháp nhân, Contract và Assignment có hiệu lực, người phê duyệt và chứng từ.

### HR-UC-03 — Điều chuyển / bổ nhiệm / thay đổi cấp bậc

**Luồng:** HR/manager đề xuất sự kiện, ghi lý do và ngày hiệu lực → chọn vị trí/đơn vị/người quản lý mới → kiểm tra slot/grade/scope/conflict → xác nhận thay đổi lương/hợp đồng cần hay không → duyệt → đóng Assignment cũ, tạo Assignment mới trong transaction → phát `EmployeeAssignmentChanged` → các module nhận event để chuyển/điều chỉnh phân công nghiệp vụ → kiểm tra thủ công mọi exception.  
**Chốt:** lịch sử trước/sau không thể mất; sự kiện chưa duyệt không được đổi trạng thái làm việc thực.

### HR-UC-04 — Ký hợp đồng và sửa đổi điều khoản

**Luồng:** tạo nháp theo mẫu đúng pháp nhân → điền các điều khoản → trình duyệt → ký → gắn file/metadata → phê duyệt hiệu lực → lập cảnh báo hết hạn. Khi sửa: tạo amendment/contract replacement riêng, không update file đã ký.  
**Chốt:** kiểm tra loại hợp đồng, thời hạn, giấy tờ và yêu cầu pháp lý; quyền xem tài liệu riêng.

### HR-UC-05 — Điều chỉnh lương/phụ cấp

**Luồng:** người có quyền đề xuất package mới → so sánh package cũ/mới (delta), ngày hiệu lực, lý do, bằng chứng → phê duyệt nhiều cấp (nếu chính sách yêu cầu) → version mới được kích hoạt → thông báo Payroll theo contract event, không gửi lương trong event không cần thiết.  
**Chốt:** chỉ một package chính đã duyệt áp dụng cho Employment tại cùng một thời điểm; phiên bản cũ tồn tại.

### HR-UC-06 — Kết quả KPI và đề xuất thưởng

**Luồng:** công bố kế hoạch & chính sách → ghi cam kết → nhận số liệu nguồn đã xác thực → đối soát dữ liệu và ownership → tính dự kiến theo version chính sách → review tranh chấp/điều chỉnh → duyệt chốt → chuyển settlement request sang Payroll/Finance → ghi nhận đã thanh toán từ Finance.  
**Chốt:** không dùng CRM metric tự nhập tay làm nguồn duy nhất nếu giao dịch đã có source ID.

### HR-UC-07 — Nghỉ việc/Offboarding

**Luồng:** ghi nhận đề nghị/biên bản → xác thực ngày cuối làm việc và cơ sở hợp lệ → duyệt theo chính sách → tạo checklist liên phòng ban → bàn giao CRM Leads/opportunities, visa cases, lớp học, chứng từ, tài sản, email/số công ty, tài khoản thanh toán → xác nhận chốt quyền lợi/nghĩa vụ → chấm dứt Employment khi đến ngày hiệu lực → thu hồi quyền/token trong Identity → đóng checklist, lưu hồ sơ.

**Bảo vệ race condition:** workflow được duyệt trước ngày nghỉ nhưng chưa đến ngày hiệu lực thì quyền không thu hồi sớm nếu chưa có quyết định đình chỉ; sau ngày hiệu lực không được tiếp tục tự động assign Lead/case cho người đã rời vị trí. Nếu downstream fail, tạo task xử lý lỗi, không đánh dấu offboarding hoàn tất giả.

### HR-UC-08 — Tái tuyển dụng

**Luồng:** tìm Party/Employee lịch sử → kiểm tra ràng buộc tái tuyển dụng → mở Employment/Period mới → ký tài liệu mới → gán Assignment và compensation mới → request cấp tài khoản/nhóm quyền mới.  
**Chốt:** không tự khôi phục quyền, lương hoặc KPI cũ; không tạo Party duplicate.

## 13. BUSINESS RULES MASTER — ĐỀ XUẤT CẦN PO XÁC NHẬN

| Rule ID | Quy tắc bất biến / chính sách | Ưu tiên |
|---|---|---|
| `BR-HRM-001` | Một `EmployeeId` ánh xạ đúng một `PartyId`; một Party cá nhân tối đa một Employee Master trong hệ sinh thái, trừ quá trình hợp nhất cần xử lý | P0 |
| `BR-HRM-002` | `UserId` có thể null; không được tạo hồ sơ nhân sự bằng cách bắt buộc tạo tài khoản đăng nhập | P0 |
| `BR-HRM-003` | Employee không tự động thuộc đúng một LegalEntity duy nhất; pháp nhân thuộc Employment | P0 |
| `BR-HRM-004` | Một Employment chỉ thuộc một LegalEntity và một loại quan hệ lao động được quy định | P0 |
| `BR-HRM-005` | Một Employment tại một thời điểm chỉ có một assignment chính; assignment phụ có thể tồn tại nếu được duyệt | P0 |
| `BR-HRM-006` | Không có hai effective intervals cùng exclusive assignment/compensation chính chồng nhau | P0 |
| `BR-HRM-007` | Không có cycle trong reporting hierarchy và manager không thể là chính Employee | P0 |
| `BR-HRM-008` | Hợp đồng đã ký không được sửa nội dung gốc; chỉ sửa bằng quy trình phụ lục/thay thế hợp lệ | P0 |
| `BR-HRM-009` | Lương và phụ cấp chỉ đọc theo permission cụ thể, scope, classification và purpose | P0 |
| `BR-HRM-010` | Không trừ lương theo thiếu KPI bằng rule mặc định; mọi hệ quả phải gắn chính sách hợp lệ đã duyệt | P0 |
| `BR-HRM-011` | EmploymentEvent đã duyệt có hiệu lực chỉ append/compensate, không hard delete | P0 |
| `BR-HRM-012` | Nếu Employment đã kết thúc, không được nhận nhiệm vụ mới có ngày phân công sau ngày kết thúc | P0 |
| `BR-HRM-013` | Chuyển pháp nhân không được update một LegalEntityId và làm mất history; phải xử lý quan hệ từng pháp nhân | P0 |
| `BR-HRM-014` | Tài liệu CCCD, hợp đồng, lương không xuất hiện trong employee lookup dùng cho CRM/Admissions | P0 |
| `BR-HRM-015` | Version chính sách KPI áp dụng được khóa lại khi chốt kỳ; thay đổi sau không tự tính lại kết quả đã duyệt | P0 |
| `BR-HRM-016` | KPI/hoa hồng có dữ liệu nguồn và trace calculation; mọi điều chỉnh có lý do/người duyệt | P1 |
| `BR-HRM-017` | Trường bắt buộc thay đổi theo nhóm nhân sự, pháp nhân, giai đoạn hồ sơ; không áp dụng chung một checklist | P1 |
| `BR-HRM-018` | Ngày hiệu lực và thời gian ghi nhận được lưu riêng; hỗ trợ backdate có phê duyệt | P1 |
| `BR-HRM-019` | Các tác vụ đóng/mở quyền truy cập phải idempotent và có reconciliation khi downstream lỗi | P1 |
| `BR-HRM-020` | CTV/đại lý không được đồng nhất với Employee trừ khi có quan hệ lao động riêng | P1 |
| `BR-HRM-021` | EmployeeCode uniqueness scope toàn tập đoàn hay theo LegalEntity cần được phê duyệt trước khi đặt unique index | P0 — TBD |
| `BR-HRM-022` | Quy tắc FTE/kiêm nhiệm/multiple concurrent Employments phải được xác nhận với HR và pháp chế | P1 — TBD |

## 14. MÔ HÌNH DỮ LIỆU ĐỀ XUẤT (LOGICAL / PHYSICAL MAPPING)

### 14.1. Entity relationship overview

```mermaid
erDiagram
    Party_Parties ||--o| Hrm_Employees : identity_for
    Hrm_Employees ||--o{ Hrm_Employments : participates_in
    Org_LegalEntities ||--o{ Hrm_Employments : contracting_entity
    Hrm_Employments ||--o{ Hrm_WorkAssignments : assigned
    Hrm_Employments ||--o{ Hrm_EmploymentContracts : bound_by
    Hrm_EmploymentContracts ||--o{ Hrm_ContractAmendments : amended_by
    Hrm_Employments ||--o{ Hrm_CompensationPackages : compensated_by
    Hrm_CompensationPackages ||--o{ Hrm_CompensationComponents : contains
    Hrm_Employments ||--o{ Hrm_KpiCommitments : measured_by
    Hrm_Employments ||--o{ Hrm_EmploymentEvents : history
    Hrm_IncentivePolicies ||--o{ Hrm_IncentiveTiers : defines
    Hrm_KpiCommitments ||--o{ Hrm_KpiResults : evaluated
    Hrm_KpiResults ||--o{ Hrm_IncentiveAccruals : may_generate
```

### 14.2. Bảng nghiệp vụ lõi và khóa quan trọng

| Table (đề xuất) | PK / quan hệ chính | Đặc điểm bắt buộc |
|---|---|---|
| `Hrm_Employees` (giữ, nâng cấp an toàn) | `Id`, `PartyId` | Master identity, employee code, status summary; không chứa full history |
| `Hrm_Employments` | `Id`, `EmployeeId`, `LegalEntityId` | Relation type, start/end, lifecycle, rowversion |
| `Hrm_EmploymentPeriods` (tùy quyết định) | `Id`, `EmploymentId` | Hỗ trợ rehire episodes nếu giữ EmploymentId theo pháp nhân |
| `Hrm_WorkAssignments` | `Id`, `EmploymentId`, `OrgUnitId`, `PositionId` | Effective-dated, primary flag, manager links |
| `Hrm_EmploymentEvents` | `Id`, `EmploymentId`, `EventCode` | Business event append-only, correlation/approval/doc references |
| `Hrm_EmploymentContracts` | `Id`, `EmploymentId`, `DocumentId` | Contract classification, effective range, version/replacement |
| `Hrm_ContractAmendments` | `Id`, `ContractId`, `DocumentId` | Structured changed clauses and signed evidence |
| `Hrm_CompensationPackages` | `Id`, `EmploymentId` | Effective-dated, restricted, approved |
| `Hrm_CompensationComponents` | `Id`, `PackageId` | Component code/type, amount, basis, attributes |
| `Hrm_KpiCommitments` | `Id`, `EmploymentId`, `PlanVersionId` | Kỳ, target, weight, assignment/contract links |
| `Hrm_KpiResults` | `Id`, `CommitmentId` | Actual, data provenance, lock/final status |
| `Hrm_IncentivePolicies` + `Tiers` | Policy/version and tier IDs | Effective dates, formula/rules, approval |
| `Hrm_IncentiveAccruals` + `Adjustments` | `AccrualId`, `ResultId`, policy version | Traceability, finalized/reversal |
| `Hrm_EmployeeAddresses` hoặc Party address extension | `Id`, `PartyId`, AddressType | Loại địa chỉ, taxonomy version, lịch sử thay đổi |
| `Hrm_OnboardingOffboardingTasks` | `Id`, `EmploymentId`, `WorkflowInstanceId` | Owner, deadline, completion evidence, downstream status |

### 14.3. Các ràng buộc nên triển khai ở dữ liệu

- Unique keys: `PartyId` trong `Hrm_Employees` (theo quyết định master); employee code uniqueness theo scope phê duyệt; `ContractNumber` unique trong pháp nhân và phạm vi năm/loại nếu cần.
- Foreign keys: `Employment.LegalEntityId` tồn tại; `Assignment.OrgUnitId` thuộc đúng cây pháp nhân; `PositionId`/`GradeId` hợp lệ tại ngày effective.
- `RowVersion` cho bản ghi đang quản lý thay đổi; event immutable và audit.
- SQL Server không cung cấp exclusion constraint chuẩn cho date ranges: cần transaction-level locking/serialization hoặc kiểm tra trùng trong command handler kèm index phù hợp; test concurrency hai request đồng thời.
- Không dùng `IsDeleted` như cơ chế nghỉ việc. `EmploymentEnded` là trạng thái nghiệp vụ, không phải xóa mềm.
- Mọi stored procedure truy vấn theo `@AsOfDate` và scope mà API/permission resolver cho phép. Vùng dữ liệu lương phải có SP/permission riêng, không đưa vào Employee `GetPaged` mặc định.

## 15. QUYỀN HẠN, PII VÀ KIỂM SOÁT TRUY CẬP

### 15.1. Nguyên tắc truy cập

`CanAccess = HasActionPermission AND IsScopeApplicable AND IsFieldClassificationAllowed AND MeetsPurpose/OwnershipPolicy`.

Direct GBAC v4.2 hỗ trợ action permission và scope. Với HR cần **tăng cường column/field-level authorization**: không thể chỉ phân quyền theo toàn bộ `Employee` resource vì hồ sơ cá nhân, hợp đồng và tiền lương có mức nhạy cảm khác nhau.

### 15.2. Quyền đề xuất theo domain

| Permission Code | Ý nghĩa / đối tượng |
|---|---|
| `hrm.employee.view` / `create` / `edit` / `export` | Hồ sơ cơ bản, export có masking |
| `hrm.employee.pii.view` / `edit` | Giấy tờ định danh, địa chỉ nhạy cảm |
| `hrm.employment.view` / `manage` | Quan hệ làm việc và phân công |
| `hrm.assignment.propose` / `approve` | Điều chuyển, bổ nhiệm, kiêm nhiệm |
| `hrm.contract.view` / `manage` / `approve` | Hợp đồng lao động và phụ lục |
| `hrm.compensation.view` / `propose` / `approve` | Thỏa thuận tiền lương và phụ cấp |
| `hrm.kpi.view` / `manage` / `finalize` | Cam kết và kết quả KPI |
| `hrm.lifecycle.terminate` / `approve` | Chấm dứt quan hệ công tác |
| `hrm.employee.self.view` / `update_contact` | Self-service dữ liệu cá nhân theo phạm vi được phép |

**Đây là danh mục đề xuất;** mã đã có của giai đoạn trước `hrm.employee.view/create/edit/delete/export` cần được giữ tương thích. `delete` nếu có chỉ nên dành cho xử lý nháp/xóa mềm theo phê duyệt, không mang nghĩa chấm dứt quan hệ lao động.

### 15.3. Ma trận dữ liệu điển hình (chưa phê duyệt)

| Đối tượng | Danh bạ cơ bản | CCCD/địa chỉ riêng | Hợp đồng | Lương | Duyệt quyết định |
|---|---|---|---|---|---|
| Nhân viên | Hồ sơ của mình | Của mình qua self-service | Hợp đồng của mình | Gói của mình qua portal | Không mặc định |
| Quản lý team | Nhân sự trong phạm vi | Không mặc định | Không mặc định | Không mặc định | Đề xuất/duyệt theo quyền cấp |
| HR Officer | Theo LegalEntity scope | Theo quyền và mục đích | Theo quyền | Không mặc định | Đề xuất |
| HR Manager | Theo scope | Theo quyền | Theo quyền | Theo quyền rõ | Duyệt cấp HR |
| Payroll/Finance | Hạn chế cần thiết | Hạn chế phục vụ chi trả | Điều khoản liên quan | Theo payroll scope | Theo phân cấp |
| IT Admin | Quản trị tài khoản | Không có quyền nghiệp vụ mặc định | Không mặc định | Không mặc định | Quyền kỹ thuật riêng |

**Chú ý:** các nguồn kiến trúc cũ mô tả Global Admin có khả năng truy cập một số dữ liệu Confidential/Restricted. Với HR, cần thiết kế *break-glass / privileged access audit* và giới hạn số liệu nhạy cảm theo mục đích, tránh coi `SYS_ADMIN` là người được xem lương và CCCD không điều kiện.

### 15.4. Các biện pháp bảo vệ bắt buộc

- Mã hóa dữ liệu nhạy cảm phù hợp threat model, key management/rotation và mục đích xử lý; masking CCCD/điện thoại/lương tại UI/API/log/export.
- Search bằng CCCD qua cơ chế định danh/lookup bảo mật; không lộ số đầy đủ qua endpoint nhẹ.
- Audit **cả đọc/xuất** dữ liệu nhạy cảm ngoài audit ghi sửa; hạn chế snapshot chứa plaintext trong `Audit_SystemLogs`/Outbox.
- Export có mục đích, quyền riêng, watermark/trace, tránh xuất toàn bộ hồ sơ nhạy cảm theo quyền `hrm.employee.export` đơn giản.
- Retention, legal hold, xóa/ẩn danh khi đủ điều kiện pháp lý và yêu cầu của chủ thể; **không mặc định lưu PII vĩnh viễn**.
- Ngăn cấp quyền quản lý mới tự động mở dữ liệu nhân sự quá khứ hoặc tiền lương không thuộc phạm vi.

## 16. TÍCH HỢP LIÊN MODULE VÀ EVENT CONTRACT

### 16.1. Dòng thông tin chính

| Consumer | Truy vấn cần dùng | Không được nhận |
|---|---|---|
| CRM / Admissions | nhân viên đang hoạt động, assignment/đơn vị, sales eligibility, manager, current capacity | CCCD, địa chỉ cá nhân, lương |
| Visa/Processing | Processing Officer theo pháp nhân/đơn vị, trạng thái và khả năng nhận hồ sơ | full HR dossier |
| Education | Giáo viên đủ điều kiện/chứng chỉ, cơ sở, trạng thái được phân công | hợp đồng/lương chi tiết |
| Identity | user linkage, event về employment/assignment/end-date để provisioning/reconciliation | PII không cần thiết, mức lương |
| Payroll/Finance | approved compensation, effective periods, incentive accrual/settlement request | cấu hình CRM không liên quan |
| Executive Insights | tổng hợp headcount/FTE/churn/turnover có masking/anonymization | hồ sơ định danh hàng loạt nếu không có quyền |

### 16.2. Event đề xuất

- `EmployeeCreated` — không chứa CCCD/salary.
- `EmploymentStarted`, `EmploymentEnded`, `EmployeeRehired`.
- `EmployeeAssignmentChanged`, `EmployeeManagerChanged`.
- `EmploymentContractActivated`, `EmploymentContractExpiring`.
- `CompensationPackageApproved` — gửi metadata và reference, không phát số tiền cho mọi consumer.
- `KpiCommitmentPublished`, `KpiResultFinalized`, `IncentiveAccrualApproved`.
- `EmployeeOffboardingRequested`, `EmployeeOffboardingCompleted`.

**Envelope:** EventId, EventType, AggregateId, LegalEntityId, EffectiveDate, OccurredOnUtc, CorrelationId, SchemaVersion, MinimalPayload. Các consumer idempotent, retry và reconciliation; transaction domain + outbox phải đồng bộ như foundation hiện có.

### 16.3. Migration tích hợp CRM từ UserId sang EmployeeId

Nếu CRM/Processing đang lưu `AssignedToUserId`/`SalesOwnerUserId`, không đổi column trực tiếp gây mất dữ liệu. Đề nghị migration theo 4 bước: (1) audit mapping `UserId` ↔ `EmployeeId` và kiểm tra một-nhiều; (2) bổ sung `AssignedEmployeeId` optional, backfill có nhật ký; (3) dùng EmployeeId làm nguồn nghiệp vụ mới, vẫn giữ UserId phục vụ audit/actor; (4) loại bỏ phụ thuộc cũ chỉ sau khi toàn bộ query, event và báo cáo được kiểm thử. Không tự cập nhật dữ liệu lịch sử nếu mapping mơ hồ.

## 17. UI/UX — EMPLOYEE 360 VÀ MÀN HÌNH NGHIỆP VỤ

### 17.1. Employee 360 — các tab chính

1. **Tổng quan:** trạng thái, thông tin chức danh hiện tại, pháp nhân, thâm niên, người quản lý, cảnh báo.
2. **Thông tin cá nhân:** giấy tờ, ngày/nơi sinh, quốc tịch, địa chỉ, liên hệ, liên hệ khẩn cấp.
3. **Quan hệ công tác:** các pháp nhân và employment periods.
4. **Quá trình công tác:** timeline dạng quyết định; trước/sau, ngày hiệu lực, bộ lọc loại biến động.
5. **Hợp đồng & phụ lục:** phiên bản, hiệu lực, nhắc hạn, link file đã ký.
6. **Lương & phụ cấp:** lịch sử package, component breakdown, approval; tab **ẩn hoàn toàn khi không có quyền**.
7. **KPI & chính sách thưởng:** commitment, policy version, results, calculation trace; tách tệp/nhật ký thưởng.
8. **Bằng cấp & tài liệu:** checklists và trạng thái xác minh.
9. **Bàn giao / nghỉ việc:** tasks theo module, trách nhiệm và bằng chứng.
10. **Nhật ký nghiệp vụ / kiểm toán:** event timeline và người ra quyết định (quyền riêng).

### 17.2. Giao diện ưu tiên

- `/hrm/employees` giữ route hiện có; chuyển modal chi tiết thành Employee 360 full page hoặc drawer nhiều tab tùy UX đánh giá.
- `/hrm/employees/{id}` chi tiết nhân sự và tab nội dung.
- `/hrm/employments` quan hệ lao động và thời hạn công tác.
- `/hrm/contracts` hợp đồng, cảnh báo hết hạn, workflow ký/duyệt.
- `/hrm/changes` danh sách đề xuất điều chuyển/bổ nhiệm/đổi lương.
- `/hrm/kpi` kế hoạch/cam kết/kết quả thưởng.
- `/hrm/offboarding` theo dõi bàn giao nhân sự nghỉ việc.

Tất cả list/detail tuân thủ UI states, server-side pagination/sort/filter, scope-aware, rowversion conflict, thông báo trạng thái, responsive và phù hợp reusable components theo `07_UI_UX_STANDARDS.md`.

## 18. KPI VẬN HÀNH CỦA CHÍNH MODULE HRM (KHÔNG PHẢI KPI NHÂN VIÊN)

| KPI sản phẩm | Cách đo lường / báo cáo | Mục tiêu đề xuất |
|---|---|---|
| Employee master completeness | % hồ sơ đủ trường bắt buộc theo loại nhân sự | TBD theo rollout |
| Duplicate person rate | số trường hợp Party/Employee nghi trùng hoặc merge được xác nhận | Giảm theo kỳ; không tự đặt 0 khi dữ liệu legacy |
| Active headcount as-of-date | nhân sự có employment active tại ngày T; báo rõ unique employees và số relationships | Đúng với báo cáo HR đối soát |
| Contract expiry risk | số hợp đồng hết hạn trong N ngày, phân pháp nhân | Có cảnh báo và owner xử lý |
| Transfer history integrity | % biến động có quyết định + effective date + old/new snapshot | Mục tiêu 100% sau go-live |
| Offboarding completion | % checklist đóng đúng hạn, % tài khoản được thu hồi sau effective date | Mục tiêu phê duyệt theo SLA |
| Compensation data access incidents | truy cập trái quyền hoặc export sai scope | Mục tiêu 0 sự cố đã xác nhận |
| Payroll reconciliation differences | chênh lệch giữa approved HR input và payroll consumed | Theo SLA/định nghĩa chốt kỳ |

Không gộp `headcount` và `FTE` thành một chỉ số; kiêm nhiệm và nhiều Employment có thể làm tăng FTE/relationship count mà không tăng unique person count.

## 19. LỘ TRÌNH BACKLOG KHUYẾN NGHỊ

**Nguyên tắc:** xây đúng dữ liệu nền trước, sau đó quy trình có hiệu lực, rồi cam kết tiền/KPI. Không cần chờ full Payroll để làm Employee Lifecycle, nhưng cũng không đưa công thức thưởng tùy ý vào giai đoạn hồ sơ.

| Epic | Nội dung | Ưu tiên | Phụ thuộc chính | Điều kiện nghiệm thu |
|---|---|---|---|---|
| `HRM-EP01` | Audit HRM Foundation + schema/data mapping hiện có | P0 | repo/migration/DB access | Báo cáo verified vs claimed, backward compatibility |
| `HRM-EP02` | Employee 360: identity, contacts, addresses, doc checklist | P0 | Party360, Document, privacy rules | hồ sơ đúng nguồn dữ liệu, masking, no duplicates |
| `HRM-EP03` | Organization reference: Dept/Team/Position/Grade/manager | P0 | Organization | cây phân cấp, scope và lịch sử position hợp lệ |
| `HRM-EP04` | Multi-Employment + Assignment/Employment Event ledger | P0 | EP02–03, Workflow | điều chuyển, kiêm nhiệm, rehire không mất history |
| `HRM-EP05` | Labor Contract & Amendment | P0 | Employment, Document, Workflow | hợp đồng được ký/hiệu lực/version/cảnh báo |
| `HRM-EP06` | Compensation & Allowance versioning | P0 | Employment, Contract, restricted access | lương as-of-date, approval, no leak |
| `HRM-EP07` | Onboarding/Offboarding + module handover | P1 | Identity, CRM, Education, Admission | checklists end-to-end + idempotent events |
| `HRM-EP08` | KPI Commitment + Incentive Policy definition | P1 | Commercial/CRM Finance metric definitions | version policy, trace metrics |
| `HRM-EP09` | KPI result, bonus calculation + finance handoff | P1–P2 | EP08, Payroll/Finance | review/finalize/reversal, settlement reconciliation |
| `HRM-EP10` | HR analytics, self-service, benefits, attendance, leave | P2 | Data governance, expansion decisions | báo cáo và quyền được chứng minh |

### 19.1. Thứ tự user stories đủ cụ thể để phân công AI Agents

| Story ID | User story | Acceptance criteria cốt lõi |
|---|---|---|
| `HRM-US-001` | HR xem Employee 360 tổng hợp theo Party + Employment | cùng Party không bị nhân bản; permission theo field |
| `HRM-US-002` | HR ghi nhận địa chỉ thường trú/tạm trú lịch sử | Province/Ward + detail, `ValidFrom/To`, copy/verify |
| `HRM-US-003` | HR tạo Employment theo pháp nhân | `EmployeeId` giữ ổn định; legal scope validation |
| `HRM-US-004` | HR gán Assignment + reporting line | 1 primary, kiểm tra manager cycle, effective-dated |
| `HRM-US-005` | HR điều chuyển hoặc bổ nhiệm qua duyệt | old/new snapshot, workflow, no unapproved mutation |
| `HRM-US-006` | HR quản lý hợp đồng và phụ lục | signed immutable, expiry alert, document version |
| `HRM-US-007` | HR quản lý lịch sử package lương/phụ cấp | as-of-date, encrypted/masked, approval, no overwrite |
| `HRM-US-008` | HR thiết lập KPI cam kết và version chính sách | metric source, period, policy ID, exception |
| `HRM-US-009` | HR/Manager chốt KPI và tính thưởng dự kiến | results provenance, formula trace, separation of duties |
| `HRM-US-010` | HR hoàn tất offboarding và bàn giao đa module | downstream acknowledgments, revoke at effective, audit |
| `HRM-US-011` | HR tái tuyển dụng nhân viên cũ | keep EmployeeId; no auto restore authorization |
| `HRM-US-012` | Người có quyền tra cứu lịch sử tại ngày bất kỳ | `@AsOfDate`/scope, deterministic results, pagination |

### 19.2. Quy định triển khai dành cho AI Development Agents

1. **Discovery trước code:** xác minh schema/callers của `Hrm_Employees`, `Party360`, `Identity`, `Organization`, CRM và current migrations. Không giả định `20261108_0028` thực sự ở repository.
2. **ADR trước breaking change:** quyết định cách giữ Employee vs Employment, uniqueness, nullable fields, legal entity switching, contract policy ownership.
3. **Chỉ tạo migration mới**, không sửa file đã áp dụng; lập migration path backfill dữ liệu legacy và rollback/compensation plan.
4. **EF Core chỉ cho Commands; GET via SP** đúng `15-backend-stored-procedure.md`; có paging/sort whitelisting/scoping/`@AsOfDate`.
5. **Cross-module writes bằng Application Service Interface hoặc Outbox**, không write trực tiếp bảng module khác.
6. **Không bypass GBAC**; kiểm thử field security, data scope, cross-company, audit masking và document authorization.
7. **Workflow versioned + RowVersion** cho state transition; từ chối không làm đổi data/history.
8. **Contract test + integration/UAT** trên dữ liệu giả lập hợp lệ và nhiều legal entities, không chứa PII thực trong test/seed.
9. **Definition of Done:** migration checked, API/DTO/validators, SP, domain invariants, audit/permission, frontend, tests, docs, observability và acceptance evidence.

## 20. TEST SCENARIOS VÀ ĐIỀU KIỆN NGHIỆM THU

| Scenario ID | Given / When | Then |
|---|---|---|
| `HRM-T01` | cùng CCCD hợp lệ xuất hiện tại 2 yêu cầu tạo hồ sơ | hệ thống gợi ý duplicate/chặn tạo Employee trùng theo logic phê duyệt; không lộ data cho user ngoài scope |
| `HRM-T02` | Employee A chuyển từ công ty X sang Y | PartyId/EmployeeId giữ nguyên; Employment cũ vẫn truy vấn as-of-date |
| `HRM-T03` | một nhân sự kiêm nhiệm 2 team | chỉ 1 assignment chính theo Employment; reporting và access riêng |
| `HRM-T04` | hai request tạo assignment primary cùng ngày | không thể commit dữ liệu chồng lấn trong race condition |
| `HRM-T05` | cố chỉnh sửa file/hợp đồng đã signed | từ chối, yêu cầu amendment/replacement |
| `HRM-T06` | salary effective 01/12 nhưng nhập 15/11 | màn hình 30/11 vẫn ra package cũ; 01/12 ra mới sau duyệt |
| `HRM-T07` | manager không có compensation permission | 403 hoặc không hiển thị tab/fields; SP không trả giá trị nhạy cảm |
| `HRM-T08` | KPI under target | chỉ tính hậu quả đã duyệt; không tự trừ lương cứng |
| `HRM-T09` | chính sách incentive đổi giữa kỳ | policy version chốt theo cam kết; có rule prorate/tách kỳ nếu được duyệt |
| `HRM-T10` | hồ sơ visa đang xử lý, nhân sự nghỉ việc | task bàn giao được tạo, case owner được cập nhật có kiểm chứng |
| `HRM-T11` | nghỉ việc duyệt trước effective date | quyền chỉ thu hồi theo mốc được quy định, có tình huống đình chỉ riêng |
| `HRM-T12` | tái tuyển dụng, user account trước đã khóa | tạo/khôi phục theo quy trình quyền mới, không cấp lại group cũ mặc định |
| `HRM-T13` | quản lý truy vấn nhân sự pháp nhân ngoài scope | backend/SP từ chối, không có dữ liệu kể cả export |
| `HRM-T14` | cập nhật hồ sơ có rowversion lỗi thời | trả 409, lưu trạng thái cũ, không sinh sự kiện thành công |
| `HRM-T15` | downstream event xử lý lặp | không nhân đôi checklist/handover/payroll adjustment |
| `HRM-T16` | quyết định hồi tố thay đổi quản lý/lương | ghi lý do, dual time, tác động báo cáo/payroll được reconciliation |
| `HRM-T17` | hồ sơ nhân viên nước ngoài không có CCCD VN | cho phép loại định danh khác theo chính sách, không ép format CCCD |
| `HRM-T18` | export nhân sự | không xuất salary/CCCD đầy đủ nếu thiếu quyền mục đích; có log actor/time |

## 21. RISK REGISTER

| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Ghi đè lịch sử khi thay LegalEntity/Department trực tiếp | Critical | Employment + Assignment ledger + as-of query |
| Rò rỉ CCCD, lương qua danh bạ hoặc API lookup | Critical | separate DTO/SP/permission, masking, access logging |
| Nhầm Salesman là User hoặc CTV là Employee | High | domain identity/relationship mapping tách biệt |
| Hợp đồng sai hiệu lực hoặc sửa file đã ký | High | signed immutability, amendment + document version |
| KPI thiếu nguồn đối soát, tiền thưởng không giải trình được | High | policy version + event source + calc trace |
| Quy tắc không đạt KPI dẫn đến xử lý sai chế độ lương/lao động | Critical | pháp chế/HR duyệt policy, no automatic penalties |
| Offboarding thu hồi quyền sai thời điểm | High | event effective date, task ack, idempotency, retries |
| Phụ thuộc Organization chưa có Department/Team | High | đồng bộ domain roadmap, API contract và migration |
| Thông tin người lao động phân mảnh với Party360 | High | data ownership contract, dedup/matching + reconcile |
| Thay đổi địa giới hành chính làm mất chứng cứ địa chỉ lịch sử | Medium | versioned hierarchy + full text snapshot |
| Technical report được xem như bằng chứng triển khai thật | High | code/DB/test verification gate trước sprint |

## 22. OPEN DECISIONS — DANH MỤC CẦN PRODUCT OWNER/HR/PHÁP CHẾ PHÊ DUYỆT

| Decision ID | Câu hỏi quyết định | Đề xuất mặc định (chưa phê duyệt) | Chủ trì |
|---|---|---|---|
| `DEC-HRM-01` | Mã nhân viên toàn tập đoàn hay riêng pháp nhân? | `EmployeeId` global, EmployeeCode theo chính sách riêng | PO + HR |
| `DEC-HRM-02` | Chuyển pháp nhân là kết thúc và mở Employment mới hay transfer đặc thù? | Mở quan hệ mới, xử lý hợp đồng pháp lý riêng | HR + Legal |
| `DEC-HRM-03` | Có cho phép đồng thời nhiều hợp đồng/Employment pháp nhân? | Support data model, default cần phê duyệt | HR + Legal |
| `DEC-HRM-04` | Department/Team/Position/Grade sẽ được khai báo ở đâu? | Organization sở hữu org tree; HR tham chiếu | Architect + HR |
| `DEC-HRM-05` | Manager phân quyền nhìn gì? | Không xem PII/compensation mặc định | Security + HR |
| `DEC-HRM-06` | Trường thông tin nào bắt buộc theo loại lao động? | Checklist cấu hình, không một form chung cứng | HR Operations |
| `DEC-HRM-07` | Quy trình/mẫu hợp đồng, thời hạn, chữ ký? | Dựa hợp đồng chính thức/pháp chế ký duyệt | HR + Legal |
| `DEC-HRM-08` | Chính sách lương, phụ cấp, thưởng và phê duyệt? | Compensation versioned, policy immutable | C&B + Finance |
| `DEC-HRM-09` | Chỉ tiêu KPI và hậu quả không đạt? | Tách non-award/coach/PIP/discipline, không auto trừ lương | HR + Sales + Legal |
| `DEC-HRM-10` | Ai sở hữu engine commission và reversal? | Contract ownership rõ; chưa quyết định HR/Commercial | PO + Finance + Sales |
| `DEC-HRM-11` | SLA on/offboarding và ngày hiệu lực thu hồi quyền? | Scope + actor per task, condition-driven revoke | IT + HR |
| `DEC-HRM-12` | Retention, mã hóa, audit đọc/export PII? | Data inventory/DPIA và lịch lưu theo pháp luật hiện hành | DPO/Legal + Security |
| `DEC-HRM-13` | Tài khoản làm việc liên kết theo Employee hay Employment? | User link có lịch sử và context khi đa pháp nhân | Identity Architect |
| `DEC-HRM-14` | Mức chi tiết cần triển khai cho Phase HRM kế tiếp? | EP01–06 trước, EP07–09 sau | PO |
| `DEC-HRM-15` | Có tuyển dụng ATS, phép, chấm công, BHXH trong scope ngắn hạn? | Out of scope bản 1, bổ sung roadmap riêng | PO + HR |

## 23. LƯU Ý TUÂN THỦ PHÁP LUẬT (CẦN PHÁP CHẾ KIỂM TRA)

1. **Hợp đồng lao động:** Bộ luật Lao động 45/2019/QH14 là căn cứ nền tảng để thẩm định loại hợp đồng, nội dung hợp đồng, phụ lục và chấm dứt. Cấu hình loại hợp đồng/ngày hiệu lực/giới hạn phải được kiểm tra theo **văn bản có hiệu lực tại thời điểm triển khai và các sửa đổi liên quan**, không hardcode tất cả chế định vào một enum đóng. Nguồn chính thức: https://vanban.chinhphu.vn/?classid=1&docid=198540&pageid=27160.
2. **Dữ liệu cá nhân:** Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 hiệu lực từ **01/01/2026**; Nghị định 356/2025/NĐ-CP cũng hiệu lực từ **01/01/2026**. HR phải thiết kế data inventory, phân loại, mục đích xử lý, kiểm soát truy cập, nhật ký truy cập và quy trình quyền chủ thể. Nguồn chính thức: https://vanban.chinhphu.vn/?classid=1&docid=214590&pageid=27160&typegroup= và https://vanban.chinhphu.vn/?classid=1&docid=216387&pageid=27160.
3. **Địa chỉ:** Luật Tổ chức chính quyền địa phương 72/2025/QH15 quy định hệ thống chính quyền địa phương hai cấp; danh mục địa chỉ mới và địa chỉ lịch sử cần chuẩn hóa theo version dữ liệu địa giới. Nguồn chính thức: https://xaydungchinhsach.chinhphu.vn/toan-van-luat-so-72-2025-qh15-to-chuc-chinh-quyen-dia-phuong-119250618161434371.htm.
4. **KPI và xử lý không đạt:** Mọi chính sách liên quan đánh giá hoàn thành công việc, lương, phụ cấp, thưởng, kỷ luật, chuyển vị trí, chấm dứt quan hệ lao động đều phải được HR/Legal xác thực; hệ thống chỉ thực thi quy chế có hiệu lực, không thay thế tư vấn pháp lý.

## 24. KẾT LUẬN VÀ RECOMMENDATION GATE

**Khuyến nghị PO phê duyệt về mặt định hướng (chưa đồng nghĩa phê duyệt chính sách chi tiết):**

1. **Đồng ý mô hình Employee 360 + Multi-Employment + Effective-Dated Assignment.** Đây là kiến trúc lõi không nên trì hoãn, tránh phải đập đi xây lại khi mở rộng đa pháp nhân.
2. **Chuyển Labor Contracts + Compensation thành HR Core sớm**, không coi là “nâng cao khi có nhu cầu” nữa vì PO đã đưa vào yêu cầu cơ bản.
3. **Thiết kế cam kết KPI ngay ở data model**, nhưng chỉ chạy engine tính thưởng và tác động tài chính khi chính sách/nguồn số liệu đã được duyệt.
4. **Yêu cầu audit code/migration hiện có trước coding**, tránh kết luận hoàn thành chỉ dựa trên thông báo từ AI Agent trước.
5. **Kích hoạt discovery quyết định DEC-HRM-01…15**; chỉ stories không phụ thuộc rule TBD mới được cấp `READY_FOR_DEV`.

### 24.1. Definition of Ready (DoR) cho sprint HRM

- Có danh mục pháp nhân, phòng ban/team/position/grade được HR và Organization Owner chuẩn hóa.
- Có field dictionary với owner, PII classification, requiredness và mapping hiện có.
- Có state diagram và event matrix với effective-date/actor/approval.
- Có compensation/contract/KPI policy **hoặc** những tính năng phụ thuộc chính sách được đánh dấu blocked, không tự giả định.
- Có permission matrix, test cross-legal-entity và sample UAT scenarios.
- Có migration/backfill plan, versioned API contract và cách rollback khi downstream chưa sẵn sàng.

### 24.2. Quyết định cuối cùng của tài liệu

**HRM Foundation là điểm khởi đầu hợp lệ, nhưng chưa đủ để quản trị hồ sơ nhân sự thực tế.** Đối tượng trung tâm cần được thiết kế là **con người (Party) + hồ sơ nhân viên (Employee) + các quan hệ lao động (Employment) + lịch sử công tác (Assignment/Event) + các cam kết theo thời gian (Contract/Compensation/KPI)**. Mô hình này mới đủ sức phục vụ SHD OneERP như một hệ sinh thái ERP đa pháp nhân lâu dài.

---

**Hết tài liệu — SHD-HRM-BRD-001, DRAFT v1.0.**
