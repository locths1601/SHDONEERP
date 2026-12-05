using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// Cổng quỹ phép cho đơn nghỉ — khu vực Đơn từ gọi khi GỬI DUYỆT một đơn (nhân viên tự lập hay HR lập thay đều qua đây, Q-BAL-1).
/// Chỉ loại nghỉ có <c>DeductBalance</c> mới bị kiểm. Đơn đang chờ duyệt và đã duyệt của cùng nhân viên + loại nghỉ chiếm quỹ;
/// đơn nháp, bị từ chối, đã hủy thì không. Quỹ tính theo năm của từng ngày nghỉ; dòng khai báo theo tháng chỉ dùng được
/// từ tháng đó (Q-BAL-3). Không ghi gì: "giữ chỗ" chính là trạng thái chờ duyệt của đơn.
/// </summary>
public interface ITaLeaveBalanceGuard
{
    /// <summary>
    /// <paramref name="request"/> đã có khoảng nghỉ và tổng ngày (sau <c>SetIntervals</c>). Trả NULL khi được gửi;
    /// vượt quỹ → <c>LEAVE_BALANCE_EXCEEDED</c> kèm số còn lại và số đơn cần.
    /// </summary>
    Task<Result?> CheckAsync(TaLeaveRequest request, TaLeaveType leaveType, CancellationToken ct = default);
}

/// <summary>Đọc quỹ phép qua stored procedure (migration 20261205_0123).</summary>
public interface ITaLeaveBalanceReadService
{
    /// <summary>Danh sách cho HR — chỉ pháp nhân mà người dùng có quyền <c>ta.leave_balance.view</c>.</summary>
    Task<PagedResult<TaLeaveBalanceRowDto>> GetPagedAsync(TaLeaveBalanceQuery query, CancellationToken ct = default);

    /// <summary>Quỹ của chính người đăng nhập (nhân viên suy ra từ tài khoản); không cần quyền <c>ta.*</c>.</summary>
    Task<IReadOnlyList<TaLeaveBalanceRowDto>> GetMineAsync(MyTaLeaveBalanceQuery query, CancellationToken ct = default);

    /// <summary>Các dòng khai báo của một nhân viên, một loại nghỉ, một năm; ngoài phạm vi xem → danh sách rỗng.</summary>
    Task<IReadOnlyList<TaLeaveEntitlementDto>> GetEntitlementsAsync(TaLeaveEntitlementQuery query, CancellationToken ct = default);

    /// <summary>
    /// Loại nghỉ có trừ quỹ thuộc phạm vi của người dùng. <paramref name="forImport"/> = true: phạm vi theo quyền
    /// <c>ta.leave_balance.import</c> (sheet danh mục của file mẫu) thay vì quyền xem.
    /// </summary>
    Task<IReadOnlyList<TaLeaveBalanceLeaveTypeDto>> GetLeaveTypesAsync(Guid? legalEntityId, bool forImport = false, CancellationToken ct = default);
}

/// <summary>Khai báo / sửa quỹ phép. Quyền <c>ta.leave_balance.edit</c> tại pháp nhân của nhân viên (fail-closed).</summary>
public interface ITaLeaveEntitlementWriteService
{
    /// <summary>
    /// Lỗi: <c>FORBIDDEN</c> (không có quyền tại pháp nhân của nhân viên, hoặc nhân viên không tồn tại), <c>REFERENCE_*</c> /
    /// <c>LEAVE_TYPE_NOT_DEDUCTING</c> (loại nghỉ), <c>DUPLICATE_ENTITLEMENT</c> (đã có dòng cho nhân viên × loại nghỉ × năm × tháng).
    /// </summary>
    Task<Result<Guid>> CreateAsync(CreateTaLeaveEntitlementRequest request, CancellationToken ct = default);

    /// <summary>Sửa số ngày / ghi chú, có kiểm phiên bản dòng (<c>CONCURRENCY_CONFLICT</c>).</summary>
    Task<Result> UpdateAsync(Guid id, UpdateTaLeaveEntitlementRequest request, CancellationToken ct = default);
}

/// <summary>
/// Nhập quỹ phép từ Excel / CSV (mỗi dòng: nhân viên × loại nghỉ × năm × tháng → số ngày). Quyền <c>ta.leave_balance.import</c>
/// theo pháp nhân của nhân viên — độc lập với <c>ta.leave_balance.edit</c> (rule 40). Xem trước không ghi gì; lưu thì đọc lại
/// chính tệp đó, còn dòng lỗi thì không dòng nào được ghi. Dòng đã có khai báo thì ghi đè số ngày.
/// </summary>
public interface ITaLeaveEntitlementImportService
{
    Task<Result<DownloadedFile>> TemplateAsync(CancellationToken ct = default);
    Task<Result<TaLeaveEntitlementImportPreviewDto>> PreviewAsync(IUploadedFile file, CancellationToken ct = default);
    Task<Result<TaLeaveEntitlementImportCommitResultDto>> CommitAsync(IUploadedFile file, CancellationToken ct = default);
}
