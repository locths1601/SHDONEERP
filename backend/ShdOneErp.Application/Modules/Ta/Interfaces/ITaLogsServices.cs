using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>Đọc dữ liệu khu vực log chấm công qua stored procedure. Phạm vi: pháp nhân mà người dùng có <c>ta.log.view</c>.</summary>
public interface ITaLogsReadService
{
    /// <summary>Hồ sơ chấm công — mỗi dòng một nhân viên, kể cả nhân viên chưa có hồ sơ.</summary>
    Task<PagedResult<TaEmployeeTimeProfileRowDto>> GetProfilesAsync(TaEmployeeTimeProfileQuery query, CancellationToken ct = default);

    /// <summary>Log chấm công (kể cả log đã hủy), mới nhất trước.</summary>
    Task<PagedResult<TaAttendanceLogRowDto>> GetLogsAsync(TaAttendanceLogQuery query, CancellationToken ct = default);

    /// <summary>Lịch sử nhập log từ tệp, mới nhất trước. Phạm vi: pháp nhân mà người dùng có <c>ta.log.import</c> (không phải quyền xem).</summary>
    Task<PagedResult<TaLogImportBatchRowDto>> GetImportBatchesAsync(TaLogImportBatchQuery query, CancellationToken ct = default);

    /// <summary>Thiết bị chấm công (T08) trong các pháp nhân người dùng có <c>ta.log.view</c>; không chứa khóa hay hash của khóa.</summary>
    Task<PagedResult<TaDeviceRowDto>> GetDevicesAsync(TaDeviceQuery query, CancellationToken ct = default);

    /// <summary>
    /// "Công của tôi" — tự phục vụ, không cần quyền <c>ta.*</c>: thủ tục suy ra nhân viên từ tài khoản đăng nhập (không nhận mã
    /// nhân viên) nên chỉ trả dữ liệu của chính người gọi. Tài khoản chưa gắn nhân viên / bị khoá → <c>Employee = null</c>, không ngày, không log.
    /// </summary>
    Task<MyTaAttendanceDto> GetMineAsync(MyTaAttendanceQuery query, CancellationToken ct = default);
}

/// <summary>
/// Ghi hồ sơ chấm công của nhân viên. Quyền <c>ta.log.create</c> tại pháp nhân của nhân viên
/// (Q-PERM-1: chưa có mã quyền riêng cho hồ sơ chấm công — TBD, đang áp mặc định).
/// </summary>
public interface ITaLogsProfileWriteService
{
    /// <summary>
    /// Tạo hồ sơ nếu nhân viên chưa có, ngược lại cập nhật. Lỗi: <c>NOT_FOUND</c>, <c>FORBIDDEN</c>,
    /// <c>DUPLICATE_CODE</c> (mã máy đã dùng cho nhân viên khác cùng pháp nhân), <c>CONCURRENCY_CONFLICT</c>.
    /// </summary>
    Task<Result> SaveAsync(Guid employeeId, SaveTaEmployeeTimeProfileRequest request, CancellationToken ct = default);
}

/// <summary>
/// Ghi log chấm công: HR thêm log bằng tay (<c>ta.log.create</c>) và hủy log (<c>ta.log.delete</c>), quyền xét tại pháp nhân
/// của nhân viên / của log. Log không sửa, không xóa. Mỗi lần thêm / hủy phát <c>TaAttendanceLogChangedEvent</c> qua outbox.
/// </summary>
public interface ITaLogsWriteService
{
    /// <summary>
    /// Thêm log nguồn "Manual" với giờ địa phương cắt về phút; trả Id của log. Lỗi: <c>NOT_FOUND</c>, <c>FORBIDDEN</c>,
    /// <c>LOG_TIME_IN_FUTURE</c>, <c>DUPLICATE_LOG</c> (nhân viên đã có log còn hiệu lực đúng phút đó).
    /// </summary>
    Task<Result<Guid>> AddManualAsync(AddTaManualLogRequest request, CancellationToken ct = default);

    /// <summary>
    /// Hủy log kèm lý do. Lỗi: <c>NOT_FOUND</c>, <c>FORBIDDEN</c>, <c>VOID_REASON_REQUIRED</c>,
    /// <c>CONCURRENCY_CONFLICT</c> (log đã được hủy trước đó).
    /// </summary>
    Task<Result> VoidAsync(Guid logId, VoidTaAttendanceLogRequest request, CancellationToken ct = default);
}

/// <summary>
/// Nhân viên tự chấm công trên web ("Công của tôi", T07). Không cần quyền <c>ta.*</c> (spec §6, tự phục vụ): nhân viên LUÔN
/// suy ra từ tài khoản đăng nhập (lời gọi không có tham số nào chỉ tới nhân viên) và hồ sơ chấm công phải bật
/// <c>WebCheckInAllowed</c>. Không giới hạn mạng / IP (Q-WEB, TBD – default applied).
/// </summary>
public interface ITaLogsCheckInService
{
    /// <summary>
    /// Ghi một log nguồn "Web" lúc này (giờ máy chủ đổi sang giờ địa phương của pháp nhân, cắt về phút). Lỗi:
    /// <c>UNAUTHORIZED</c>, <c>NO_EMPLOYEE_PROFILE</c>, <c>WEB_CHECK_IN_NOT_ALLOWED</c>, <c>DUPLICATE_LOG</c> (đã có log còn
    /// hiệu lực đúng phút đó — bấm hai lần).
    /// </summary>
    Task<Result<TaWebCheckInResultDto>> CheckInAsync(CancellationToken ct = default);
}

/// <summary>
/// Nhập log chấm công từ tệp Excel / CSV (mỗi dòng: mã chấm công × thời gian). Quyền <c>ta.log.import</c> tại pháp nhân
/// đã chọn — độc lập với mọi quyền log khác (rule 40). Xem trước không ghi gì; lưu tạo một đợt nhập và các log nguồn
/// "Import". Dòng không nhận được chỉ bị bỏ qua và được báo theo dòng. Lỗi cả tệp: <c>FORBIDDEN</c>,
/// <c>LEGAL_ENTITY_REQUIRED</c>, <c>LEGAL_ENTITY_NOT_FOUND</c>, <c>INVALID_FILE</c>, <c>FILE_TOO_LARGE</c>,
/// <c>TEMPLATE_MISMATCH</c>, <c>EMPTY_FILE</c>, <c>TOO_MANY_ROWS</c>.
/// </summary>
public interface ITaLogsImportService
{
    Task<Result<ShdOneErp.Application.Modules.Hrm.Legal.DownloadedFile>> TemplateAsync(CancellationToken ct = default);

    Task<Result<TaLogImportPreviewDto>> PreviewAsync(ShdOneErp.Application.Modules.Hrm.Legal.IUploadedFile file, Guid legalEntityId, CancellationToken ct = default);

    /// <summary>
    /// Đọc lại và xét lại chính tệp đã xem trước rồi mới ghi — không tin danh sách dòng do trình duyệt gửi lại.
    /// Không còn dòng nào nhập được (vd. tệp đã được nhập trước đó) → <c>NOTHING_TO_IMPORT</c>, không tạo đợt nhập.
    /// </summary>
    Task<Result<TaLogImportCommitResultDto>> CommitAsync(ShdOneErp.Application.Modules.Hrm.Legal.IUploadedFile file, Guid legalEntityId, CancellationToken ct = default);
}
