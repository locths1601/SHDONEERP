# 10 — ARCHITECTURAL DECISION RECORDS (ADR)

---

## ADR-001: Lựa chọn Kiến trúc Modular Monolith thay vì Microservices ban đầu
- **Bối cảnh**: Hệ sinh thái SHD Corp bao gồm nhiều mảng nghiệp vụ (Đào tạo, Du học, Visa, Định cư, Tài chính) cần chia sẻ định danh Party 360 và thông tin tổ chức. Đội ngũ đang trong giai đoạn xây dựng và chuẩn hóa mô hình nghiệp vụ.
- **Quyết định**: Chọn kiến trúc Modular Monolith dựa trên Clean Architecture. Mã nguồn chung một repository và giải pháp triển khai thống nhất, phân tách boundary rõ ràng bằng projects/namespaces (`ShdOneErp.Domain`, `ShdOneErp.Application`, `ShdOneErp.Infrastructure`, `ShdOneErp.Api`).
- **Hệ quả**: Giảm chi phí vận hành hạ tầng, loại bỏ độ trễ và phân tán dữ liệu của distributed transactions, dễ dàng tái cấu trúc domain. Sẵn sàng tách ra Microservices trong tương lai khi có nhu cầu tải riêng biệt.

## ADR-002: Tách biệt Write-side (EF Core) và Read-side (Stored Procedures)
- **Bối cảnh**: Hệ thống ERP yêu cầu tốc độ truy vấn danh sách, tìm kiếm, phân trang và báo cáo tổng hợp cực nhanh; đồng thời cần đảm bảo tính toàn vẹn và concurrency cho các thao tác ghi dữ liệu.
- **Quyết định**:
  - Write-side: Sử dụng EF Core với Unit of Work, Change Tracking, Concurrency Token (`rowversion`), Auditing.
  - Read-side: 100% API GET nghiệp vụ bắt buộc thực thi qua SQL Server Stored Procedures (`sp_*`) thông qua `ISpExecutor`.
- **Hệ quả**: Truy vấn GET được tối ưu triệt để bằng Execution Plan của SQL Server, loại bỏ vấn đề N+1 và chi phí mapping thừa của ORM. Developer phải duy trì Stored Procedures cùng với migrations.

## ADR-003: Phân quyền Direct GBAC v4.2 kết hợp Data Scoping
- **Bối cảnh**: Hệ thống phục vụ nhiều công ty con và đơn vị kinh doanh. Một nhân viên có thể là Kế toán của Công ty A nhưng chỉ có quyền xem báo cáo tại Công ty B.
- **Quyết định**: Áp dụng mô hình Direct Group-Based Access Control kết hợp với Scope (`Global`, `LegalEntity`, `BusinessUnit`, `Branch`). Permission được định nghĩa canonical `module.action`. Kiểm tra quyền được thực thi chặt chẽ ở cả Controller Policy và SQL Query Parameters.
- **Hệ quả**: Phân quyền linh hoạt, bảo mật deny-by-default, ngăn chặn hoàn toàn việc rò rỉ dữ liệu chéo giữa các pháp nhân.

## ADR-004: Quản lý Database bằng Handwritten SQL Migrations
- **Bối cảnh**: EF Core Migrations tự động thường sinh ra code SQL khó kiểm soát, khó tối ưu index và không hỗ trợ trực tiếp quản lý version của Stored Procedures.
- **Quyết định**: Quản lý 100% schema, stored procedures, indexes và seeds thông qua các file SQL viết tay có đánh số thứ tự phiên bản theo ngày giờ (`database/migrations/YYYYMMDD_HHMM_Name.sql`). Quản lý lịch sử bằng bảng `__DbMigrationHistory`.
- **Hệ quả**: DBA kiểm soát hoàn toàn chất lượng câu lệnh SQL, migration an toàn và tương thích với CI/CD pipeline.

## ADR-005: Tự động Ghi vết Kiểm toán (Audit Logging) qua SaveChanges Interceptor
- **Bối cảnh**: Các quy định kiểm soát nội bộ và tuân thủ dữ liệu doanh nghiệp đòi hỏi mọi biến động dữ liệu quan trọng (Insert, Update, SoftDelete) phải được lưu vết đầy đủ ai sửa, sửa lúc nào, giá trị trước và sau.
- **Quyết định**: Triển khai `AuditSaveChangesInterceptor` tích hợp tự động vào EF Core `ShdOneErpDbContext`. Interceptor chụp ảnh JSON snapshot của `OldValues` và `NewValues`, ghi vào bảng `Audit_SystemLogs` trong cùng database transaction.
- **Hệ quả**: Lập trình viên không cần viết code audit thủ công trong từng service. Mọi thao tác ghi dữ liệu đều tự động được giám sát minh bạch.

## ADR-006: Áp dụng Transactional Outbox Pattern cho Sự kiện Miền (Domain Events)
- **Bối cảnh**: Khi một thực thể nghiệp vụ thay đổi trạng thái, các hệ thống vệ tinh hoặc module khác cần nhận sự kiện. Việc gọi trực tiếp event broker bên ngoài trong transaction EF Core có nguy cơ gây mất dữ liệu hoặc dual-write problem nếu mạng lỗi.
- **Quyết định**: Triển khai Transactional Outbox Pattern. Các sự kiện phát sinh từ thực thể (`BaseEntity.DomainEvents`) được `AuditSaveChangesInterceptor` bóc tách và lưu vào bảng `System_OutboxMessages` trong cùng transaction với dữ liệu nghiệp vụ. Một Background Worker sẽ định kỳ quét và phát tán sự kiện ra ngoài.
- **Hệ quả**: Đảm bảo 100% tính nhất quán (At-least-once delivery), loại bỏ hoàn toàn rủi ro mất mát sự kiện khi hệ thống gặp sự cố mạng hoặc khởi động lại.

## ADR-007: Cơ chế Caching & Active Invalidation cho Quyền Hiệu Lực GBAC
- **Bối cảnh**: Mỗi HTTP request đến API đều kích hoạt Authorization Policy để xác thực quyền hạn. Việc liên tục query Stored Procedure `sp_Identity_User_GetEffectivePermissions` vào database cho mỗi request tạo tải không cần thiết.
- **Quyết định**: Áp dụng `IMemoryCache` đệm danh sách quyền hiệu lực của người dùng theo key `auth:effective_perms:{userId}` trong 60 giây. Cung cấp cơ chế `IPermissionCacheInvalidator.InvalidateUser(userId)` để xóa cache ngay lập tức khi quản trị viên phân bổ lại nhóm quyền hoặc thay đổi thành viên.
- **Hệ quả**: Giảm 95% tải truy vấn quyền lên cơ sở dữ liệu mà vẫn đảm bảo tính cập nhật ngay lập tức khi có quyết định phân quyền mới.

## ADR-008: Chống Rò rỉ Dữ liệu Doanh nghiệp bằng Cơ chế Bảo mật 3 Lớp
- **Bối cảnh**: Môi trường đa pháp nhân có nguy cơ rò rỉ dữ liệu chéo giữa các công ty thành viên nếu chỉ kiểm tra permission thông thường. Một số hồ sơ học viên hoặc báo cáo tài chính còn có cấp độ bảo mật cao hơn dữ liệu thông thường.
- **Quyết định**: Triển khai dịch vụ `IScopeResolver` kiểm tra bảo mật 3 lớp chặt chẽ:
  1. *Lớp 1 (Permission)*: Có quyền hành động (`module.action`).
  2. *Lớp 2 (Data Scope)*: Pháp nhân/Đơn vị/Cơ sở mục tiêu phải nằm trong phạm vi được cấp của người dùng.
  3. *Lớp 3 (Classification & Resource Ownership)*: Đối với dữ liệu `Confidential` hoặc `Restricted`, chỉ cho phép chính chủ sở hữu tài nguyên hoặc Quản trị viên tối cao truy cập.
- **Hệ quả**: Chấm dứt hoàn toàn nguy cơ rò rỉ dữ liệu chéo công ty (Cross-company data leakage) và bảo vệ tuyệt đối dữ liệu nhạy cảm.

## ADR-009: Chuẩn hóa Nền tảng Quản lý Tài liệu Số (Document Management Foundation)
- **Bối cảnh**: Các phân hệ Tuyển sinh, Du học, Visa và Tài chính đều có nhu cầu lưu trữ tệp tin (CCCD, Hộ chiếu, Bằng cấp, Hợp đồng, Hóa đơn). Nếu mỗi module tự lưu trữ file sẽ gây phân mảnh và khó quản lý an toàn thông tin.
- **Quyết định**: Xây dựng nền tảng quản lý tài liệu số dùng chung (`Doc_Documents`, `IDocumentStorageService`). Mỗi tài liệu lưu vết mã băm SHA256, phân loại dữ liệu (`DataClassification`), hỗ trợ mã hóa lưu trữ và kiểm soát quyền truy cập tập trung.
- **Hệ quả**: Quản lý tập trung tài liệu toàn doanh nghiệp, chống trùng lặp, dễ dàng tích hợp dịch vụ lưu trữ đám mây (AWS S3, Azure Blob, MinIO) sau này.

## ADR-010: Nền tảng Máy trạng thái Quy trình Phê duyệt Đa cấp (Workflow State Machine)
- **Bối cảnh**: Các nghiệp vụ duyệt hồ sơ visa, duyệt hợp đồng học viên, duyệt chi ngân sách đều cần quy trình phê duyệt nhiều bước và chuyển giao trạng thái.
- **Quyết định**: Xây dựng nền tảng State Machine & Approval Foundation chung (`Wf_Definitions`, `Wf_Instances`, `Wf_History`, `IWorkflowEngine`). Định nghĩa quy trình bằng JSON Schema cấu hình được, lưu vết lịch sử mọi hành động duyệt/từ chối/yêu cầu bổ sung của từng người dùng.
- **Hệ quả**: Tái sử dụng một engine quy trình duy nhất cho toàn bộ hệ thống SHD OneERP, dễ dàng tùy biến luồng duyệt mà không cần viết lại mã nguồn.

## ADR-011: Quản lý Phiên bản Quy trình (Versioned State Machine) & Lịch sử Luân chuyển Bất biến
- **Bối cảnh**: Trong quá trình vận hành doanh nghiệp, quy trình phê duyệt và các bước thẩm định thường xuyên được sửa đổi theo chính sách mới. Các hồ sơ cũ đang luân chuyển không được phép bị đứt gãy hoặc sai lệch logic khi quy trình cập nhật version mới.
- **Quyết định**:
  1. Tách biệt `WorkflowDefinition` (header) và `WorkflowDefinitionVersion` (immutable published version chứa `Version`, `InitialState`, `DefinitionJson`, `PublishedAtUtc`).
  2. Mỗi `WorkflowInstance` khi khởi tạo lưu cố định `DefinitionVersion` tại thời điểm đó để đảm bảo tuân thủ state machine tương ứng suốt vòng đời hồ sơ.
  3. Lịch sử luân chuyển trạng thái (`Wf_History` / `WorkflowTransitionHistory`) là cấu trúc dữ liệu Append-Only bất biến (Immutable), không cung cấp API hoặc phương thức cập nhật/xóa cho nghiệp vụ thông thường.
  4. Mọi transition bị từ chối do thiếu quyền, sai trạng thái, vi phạm điều kiện logic hoặc xung đột đồng thời (`RowVersion`) đều không làm thay đổi trạng thái và không ghi thêm bản ghi lịch sử rác.
- **Hệ quả**: Đảm bảo tính toàn vẹn nghiệp vụ, kiểm soát lịch sử pháp lý tuyệt đối cho các kỳ kiểm toán nội bộ và thanh tra doanh nghiệp.

## ADR-012: Xử lý Sự kiện Miền Đáng tin cậy (Idempotent Event Dispatching & Processing History)
- **Bối cảnh**: Hệ thống xử lý sự kiện bất đồng bộ qua Transactional Outbox có nguy cơ xử lý lặp thông điệp (At-least-once delivery) khi worker thử lại (retry) hoặc khi xảy ra sự cố mạng chập chờn, dẫn đến nguy cơ cộng dồn dữ liệu hoặc gửi thông báo trùng lặp.
- **Quyết định**:
  1. Trang bị `IIdempotencyStore` (`MemoryIdempotencyStore` / Distributed Cache) lưu vết `MessageId` kèm `ConsumerName` với cửa sổ TTL (mặc định 24 giờ). Trước khi dispatch, worker kiểm tra cache idempotency; nếu đã xử lý thì bỏ qua ngay.
  2. Bảng `System_OutboxProcessingHistory` lưu vết bất biến toàn bộ các lần thử xử lý (AttemptNumber, DurationMs, Status, ErrorMessage) để phục vụ quan sát vận hành (Observability) và truy vết sự cố.
  3. Áp dụng Exponential Backoff Retry (tối đa 5 lần) và Dead-Letter Queue khi vượt quá ngưỡng thử lại, cho phép người quản trị can thiệp tái xử lý qua API sau khi khắc phục nguyên nhân gốc rễ.
- **Hệ quả**: Đảm bảo an toàn tuyệt đối chống trùng lặp sự kiện (Exactly-once semantic effect), minh bạch hóa toàn bộ quá trình phát tán sự kiện miền.

## ADR-013 (ADR-TA-01): Engine tính công TA là Stored Procedure chỉ-tính, ứng dụng ghi kết quả
- **Bối cảnh**: Phân hệ Chấm công & Nghỉ phép (TA) kế thừa engine `TA_CalculateTimeCardDate_CORE` của ezHR — một proc T-SQL ~6.000 dòng, pipeline temp table theo phase (lịch → ca/period → nghỉ/công tác → log → timeline → OT → quy công → làm tròn). Viết lại bằng C# tốn công và dễ lệch nghiệp vụ; còn để proc tự `UPDATE` bảng kết quả thì trái rule 00/50 (ghi qua EF, có rowversion, khóa kỳ, audit). Spec: `docs/hrm/TA_CORE_SPEC_V1.md`; PO chấp nhận ở TA-DEC-10 (2026-12-03).
- **Quyết định**:
  1. Port CORE thành `sp_Ta_Timecard_Calculate` ở chế độ **chỉ tính**: tương đương `@IsSave = 0`, chỉ đọc bảng nghiệp vụ, trả `DailyResult` (+ result set debug khi `@IsDebug = 1`). SP không ghi bảng thường, không mở transaction, chỉ dùng temp table; có tham số `@CurrentUserId` và lọc phạm vi pháp nhân fail-closed.
  2. Tầng Application gọi SP qua `ISpExecutor`, rồi **ghi `Ta_TimecardDays` bằng EF Core** theo lô (upsert theo `EmployeeId + WorkDate`). Việc ghi kiểm tra kỳ `Locked`, rowversion, không chạm `Ta_TimecardDayOverrides` (dữ liệu sửa tay), và ghi `Ta_CalcRuns`.
  3. Đây là ngoại lệ có chủ đích với rule 15: SP dài và không phân trang vì là engine tính toán, không phải endpoint GET danh sách. Mọi GET hiển thị bảng công vẫn dùng SP đọc phân trang như thường.
  4. Đảm bảo đúng nghiệp vụ bằng **golden test SQL integration** (spec §10, G1–G20) chạy trên DB test riêng, và đối chiếu số với CORE trên cùng dữ liệu đầu vào.
- **Hệ quả**: Giữ được logic đã kiểm chứng của CORE và hiệu năng set-based. Ranh giới đọc/ghi của dự án không bị phá. Đổi lại, logic tính công nằm trong T-SQL nên khó unit test bằng C#, phải dựa vào bộ golden test; mọi thay đổi engine phải chạy lại bộ golden test trước khi merge.
- **Bổ sung 2026-12-06 — thủ tục nguồn và giả lập** (migration 0177, 0178; spec §2 mục 6):
  - **Bối cảnh**: màn thiết lập ca cần cho người cấu hình xem engine sẽ tính gì cho một ngày giả định, trước khi gán ca cho người thật. Viết một bộ tính riêng cho giả lập sẽ lệch dần khỏi engine thật.
  - **Quyết định**: mỗi phase lấy dữ liệu nhân viên tách thành `sp_Ta_Timecard_Src_<Phase>` (chỉ đọc dữ liệu thật vào bảng tạm nguồn) và `sp_Ta_Timecard_Calc_<Phase>` (chỉ đọc bảng nguồn và cấu hình). Có hai thủ tục điều phối trên cùng bảng tạm và cùng các phase `Calc_*`: `sp_Ta_Timecard_Calculate` gọi `Src_*` để điền nguồn; `sp_Ta_Timecard_Simulate` điền nguồn từ đầu vào người dùng cho một nhân viên ảo, một ngày danh nghĩa, và không gọi `Src_*`. Cả hai đều chỉ đọc; quyết định 1–3 ở trên giữ nguyên. Endpoint giả lập là `POST` chỉ đọc (quyền `ta.setup.view`) vì đầu vào là một bộ lần chấm và đơn.
  - **Hệ quả**: giả lập dùng đúng logic tính công, không có bản sao. Đổi lại có ba ràng buộc. Định nghĩa bảng tạm phải chép giống hệt ở hai thủ tục điều phối. Một phase `Calc_*` mới đọc thêm dữ liệu nhân viên phải đi qua một bảng nguồn và một `Src_*`, không được đọc thẳng bảng nghiệp vụ. Mọi thay đổi engine chạy thêm `TaEngineSimulateParityTests` (giả lập = tính thật trên cùng đầu vào) bên cạnh bộ golden test.

## ADR-014: Xem tệp đính kèm trực tiếp trong phần mềm — chuyển đổi trên máy chủ SHD bằng LibreOffice và FFmpeg
- **Bối cảnh**: Bảng tin, Văn thư và Tài liệu của Văn phòng số cần xem ảnh, video, PDF, Word/Excel/PowerPoint ngay trong phần mềm, không tải về (SPEC Bảng tin BT-V01..V05, PO duyệt 06/12/2026). Trình duyệt tự hiển thị được ảnh thường, PDF và MP4/WEBM; tệp Office, video lạ định dạng (MOV/HEVC, AVI, MKV) và ảnh HEIC thì không. Trình xem Office/Google trực tuyến cần link công khai tới tệp, tức đưa tài liệu nội bộ ra ngoài, trái rule 50 và yêu cầu bảo vệ dữ liệu cá nhân.
- **Quyết định**:
  1. Tệp tải lên theo từng phần (5 MB/phần, tải tiếp được khi mất mạng), lưu bản gốc qua `IDocumentStorageService` loại `EOfficeAttachment` (migration 0185, EO-M1). Định dạng và dung lượng theo danh sách cho phép ở máy chủ (`EOfficeFilePolicy`); kiểu MIME suy từ đuôi tệp, không tin trình duyệt.
  2. Tệp cần chuyển đổi được worker nền `EOfficePreviewHostedService` (EO-M2) xử lý, tệp gốc giữ nguyên: Office → PDF bằng LibreOffice headless; video → MP4 H.264/AAC `faststart` + ảnh bìa JPG bằng FFmpeg; HEIC → JPG bằng FFmpeg. Chương trình chạy trên máy chủ SHD, gọi bằng danh sách đối số (không qua shell), có giới hạn thời gian, mỗi lần chạy một thư mục tạm và một hồ sơ LibreOffice riêng.
  3. Bản xem và ảnh bìa là tài liệu cùng loại `EOfficeAttachment`; endpoint trả tệp theo HTTP Range sau khi kiểm quyền xem chủ (bài đăng, văn bản…), chỉ hiển thị trong trang với ảnh/video/PDF, kèm `X-Content-Type-Options: nosniff`. Không có hoặc không được xem đều trả 404.
  4. Lỗi chuyển đổi thử lại tối đa 3 lần rồi báo "không xem trực tiếp được", vẫn tải bản gốc được. Máy chủ chưa cài chương trình thì báo ngay; khi cài xong, worker tự xếp hàng lại lúc khởi động.
  5. Một chất lượng video (tối đa 1080p) cho đợt đầu; nhiều chất lượng kiểu YouTube chờ SHD trả lời câu hỏi Q2 của SPEC Bảng tin.
- **Hệ quả**: Không có dịch vụ ngoài nào thấy tài liệu nội bộ. Đổi lại, máy chủ chạy API phải cài LibreOffice và FFmpeg (đường dẫn ở `EOffice:Conversion:LibreOfficePath`, `EOffice:Conversion:FfmpegPath`), cần CPU cho chuyển video, và thêm dung lượng lưu trữ cho bản xem. Chuyển đổi thật chỉ kiểm được trên máy có cài hai chương trình này; test tự động dùng bộ chuyển đổi giả.
