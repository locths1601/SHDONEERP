using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// Đọc sổ nghỉ bù qua stored procedure (migration 20261205_0162). Thủ tục tự lọc theo quyền <c>ta.leave_balance.view</c> tại pháp
/// nhân hiện tại của nhân viên; bản "của tôi" suy ra nhân viên từ tài khoản đăng nhập.
/// </summary>
public interface ITaCompOffLedgerReadService
{
    Task<PagedResult<TaCompOffBalanceRowDto>> GetPagedAsync(TaCompOffBalanceQuery query, CancellationToken ct = default);

    /// <summary>Tổng + dòng sổ của một nhân viên; <c>null</c> khi nhân viên không tồn tại hoặc ngoài phạm vi xem.</summary>
    Task<TaCompOffLedgerDto?> GetLedgerAsync(Guid employeeId, CancellationToken ct = default);

    /// <summary>Sổ của chính người đăng nhập; <c>null</c> khi tài khoản không gắn với nhân viên nào.</summary>
    Task<TaCompOffLedgerDto?> GetMineAsync(CancellationToken ct = default);
}

/// <summary>
/// Sổ nghỉ bù cho HR (TA_CORE_SPEC_V1 §3.4, §6; ticket T26). Xem cần <c>ta.leave_balance.view</c>, điều chỉnh cần
/// <c>ta.leave_balance.edit</c> — mỗi quyền được kiểm Ở TẦNG SERVICE tại pháp nhân của nhân viên, sau policy của endpoint (fail-closed).
/// </summary>
public interface ITaCompOffLedgerService
{
    /// <summary>Lỗi: <c>FORBIDDEN</c> khi lọc theo một pháp nhân mà người gọi không có quyền xem ở đó.</summary>
    Task<Result<PagedResult<TaCompOffBalanceRowDto>>> GetPagedAsync(TaCompOffBalanceQuery query, CancellationToken ct = default);

    /// <summary>Lỗi: <c>FORBIDDEN</c> (không có quyền xem tại pháp nhân của nhân viên, hoặc nhân viên không tồn tại).</summary>
    Task<Result<TaCompOffLedgerDto>> GetLedgerAsync(Guid employeeId, CancellationToken ct = default);

    /// <summary>
    /// Thêm một dòng điều chỉnh (+ / −). Dòng cộng nhận hạn dùng theo <c>CompOffExpiryMonths</c> của pháp nhân. Không chặn số dư âm
    /// (HR thấy và xử lý). Lỗi: <c>FORBIDDEN</c>, <c>INVALID_MINUTES</c>, <c>NOTE_REQUIRED</c>, <c>INVALID_DATE</c>.
    /// </summary>
    Task<Result<Guid>> AdjustAsync(CreateTaCompOffAdjustmentRequest request, CancellationToken ct = default);
}
