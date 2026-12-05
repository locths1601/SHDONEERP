using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// Giả lập một ngày của ca đã lưu (màn thiết lập ca): kiểm tra người gọi và đầu vào rồi gọi <see cref="ITaShiftSimulator"/>.
/// Chỉ đọc — không ghi gì. Quyền <c>ta.setup.view</c> tại pháp nhân của yêu cầu.
/// </summary>
public interface ITaShiftSimulationService
{
    /// <summary>
    /// Lỗi: <c>UNAUTHORIZED</c>; <c>TA_SIMULATION_INVALID_INPUT</c> (chi tiết theo đường dẫn trường, vd. <c>punches[1].minute</c>);
    /// <c>TA_SIMULATION_NOT_FOUND</c> (ca không tồn tại / ngoài phạm vi được xem, không có quyền tại pháp nhân, loại nghỉ không dùng
    /// được cho pháp nhân hoặc cho đơn vị đó).
    /// </summary>
    Task<Result<TaShiftSimulationResult>> SimulateAsync(Guid shiftId, TaShiftSimulationRequest request, CancellationToken ct = default);
}

/// <summary>
/// Gọi <c>sp_Ta_Timecard_Simulate</c> (migration 0178). Thủ tục tự fail-closed: <c>null</c> khi result set 1 rỗng (đầu vào sai,
/// không có quyền, ca / loại nghỉ không dùng được). <see cref="TaShiftSimulationResult.CompOffCreditMinutes"/> trả về bằng 0 —
/// tầng Application tính.
/// </summary>
public interface ITaShiftSimulator
{
    Task<TaShiftSimulationResult?> SimulateAsync(Guid currentUserId, Guid shiftId, TaShiftSimulationRequest request, CancellationToken ct = default);
}
