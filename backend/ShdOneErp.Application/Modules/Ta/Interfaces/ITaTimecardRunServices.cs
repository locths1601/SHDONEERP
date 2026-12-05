using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// HR tính lại bảng công NỀN (T17): yêu cầu trả về ngay một lần chạy ở trạng thái Queued; worker nền xử lý theo lô.
/// Quyền <c>ta.timecard.manage</c> (và <c>ta.timecard.view</c>, vì engine chặn theo quyền xem) tại pháp nhân — kiểm tra ở đây,
/// không chỉ ở policy của endpoint.
/// </summary>
public interface ITaCalcRunService
{
    /// <summary>
    /// Xếp một lần tính lại vào hàng đợi (trigger Manual, người yêu cầu = người đăng nhập). Lỗi: <c>UNAUTHORIZED</c>, <c>FORBIDDEN</c>,
    /// <c>TA_CALC_INVALID_RANGE</c>, <c>TA_CALC_RANGE_TOO_LONG</c>, <c>TA_CALC_SCOPE_AMBIGUOUS</c>, <c>TA_CALC_TOO_MANY_EMPLOYEES</c>,
    /// <c>TA_CALC_EMPLOYEE_NOT_FOUND</c> (nhân viên không tồn tại / không thuộc pháp nhân), <c>TA_CALC_ORG_UNIT_NOT_FOUND</c>.
    /// </summary>
    Task<Result<TaCalcRunDto>> StartAsync(StartTaCalcRunRequest request, CancellationToken ct = default);

    /// <summary>
    /// Danh sách lần chạy, mới nhất trước, chỉ gồm lần chạy của pháp nhân mà người gọi có quyền <c>ta.timecard.manage</c>.
    /// Lọc theo một pháp nhân không được quản lý → <c>FORBIDDEN</c>.
    /// </summary>
    Task<Result<PagedResult<TaCalcRunListItemDto>>> GetRunsAsync(TaCalcRunQuery query, CancellationToken ct = default);
}

/// <summary>
/// Hàng đợi cho lần chạy do HỆ THỐNG kích hoạt (đêm — T33, log thay đổi — T18, đơn được duyệt — T20). Không có người đăng nhập:
/// lần chạy không có người yêu cầu và được xử lý dưới tài khoản dịch vụ tính công (<see cref="ITaServiceUser"/>, A19).
/// Không kiểm tra quyền ở đây — người gọi là mã của hệ thống; quyền được kiểm khi xử lý (tài khoản dịch vụ + engine).
/// </summary>
public interface ITaCalcRunQueue
{
    /// <param name="trigger">Nightly | RequestApproved | LogChanged (Manual dành cho HR, đi qua <see cref="ITaCalcRunService"/>).</param>
    /// <param name="employeeIds">null = cả pháp nhân; có giá trị = đúng các nhân viên đó (không được rỗng).</param>
    /// <param name="runId">
    /// Id cố định cho lần chạy theo sự kiện (T20): đã có lần chạy mang Id này thì KHÔNG xếp hàng thêm và trả Id đó — xử lý lại cùng
    /// một sự kiện không tạo lần chạy thứ hai. null = Id mới.
    /// </param>
    /// <returns>Id của lần chạy vừa xếp hàng (chưa SaveChanges bên ngoài — hàm tự lưu).</returns>
    Task<Guid> EnqueueSystemRunAsync(string trigger, Guid legalEntityId, IReadOnlyCollection<Guid>? employeeIds, DateOnly fromDate, DateOnly toDate,
        Guid? runId = null, CancellationToken ct = default);
}

/// <summary>Worker nền: nhận và xử lý lần chạy đang chờ. Mỗi lần chạy chỉ được nhận MỘT lần, kể cả khi nhiều instance cùng chạy.</summary>
public interface ITaCalcRunProcessor
{
    /// <summary>Nhận lần chạy chờ lâu nhất và xử lý hết theo lô 200 nhân viên. false = không còn lần chạy nào đang chờ.</summary>
    Task<bool> ProcessNextAsync(CancellationToken ct = default);

    /// <summary>
    /// Lần chạy kẹt ở Running quá <paramref name="olderThan"/> (instance bị tắt giữa chừng) được đánh dấu Failed để không treo mãi.
    /// Trả số lần chạy đã đánh dấu.
    /// </summary>
    Task<int> FailStaleRunsAsync(TimeSpan olderThan, CancellationToken ct = default);
}

/// <summary>
/// Tài khoản dịch vụ tính công (A19): người dùng thật, đang hoạt động, không đăng nhập được bằng mật khẩu, thành viên nhóm có quyền
/// bảng công — dùng cho lần chạy không có người yêu cầu. Engine vẫn fail-closed khi không có người dùng.
/// </summary>
public interface ITaServiceUser
{
    /// <summary>Id tài khoản dịch vụ; null khi chưa có (migration chưa chạy) hoặc đã bị khóa — lần chạy hệ thống khi đó thất bại.</summary>
    Task<Guid?> GetUserIdAsync(CancellationToken ct = default);
}

/// <summary>Đọc qua stored procedure cho tính lại nền (migration 20261205_0135).</summary>
public interface ITaCalcRunReadService
{
    /// <summary>Danh sách lần chạy của người đăng nhập (SP lọc theo quyền ta.timecard.manage tại pháp nhân của từng dòng).</summary>
    Task<PagedResult<TaCalcRunListItemDto>> GetPagedAsync(TaCalcRunQuery query, CancellationToken ct = default);

    /// <summary>
    /// Nhân viên thuộc phạm vi của một lần chạy (cả pháp nhân hoặc một đơn vị kèm đơn vị con) trong khoảng ngày — cùng điều kiện với
    /// engine khi danh sách rỗng, cộng nhân viên còn ngày công trong khoảng (để ngày không còn hiệu lực được xoá mềm).
    /// Rỗng khi <paramref name="actingUserId"/> không có quyền xem bảng công tại pháp nhân (fail-closed).
    /// </summary>
    Task<IReadOnlyList<Guid>> GetScopeEmployeeIdsAsync(Guid actingUserId, Guid legalEntityId, Guid? orgUnitId, DateOnly fromDate, DateOnly toDate,
        CancellationToken ct = default);
}
