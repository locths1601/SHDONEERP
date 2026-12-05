using System.Text.Json;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>
/// Giả lập ca = stored procedure <c>sp_Ta_Timecard_Simulate</c> (migration 20261206_0178): chỉ đọc; RS1 DailyResult, RS2
/// OtRequestResult, và vì luôn gọi với <c>@IsDebug = 1</c>, RS3 PeriodCalculation + RS4 Timeline. Thủ tục tự kiểm phạm vi.
/// </summary>
public class TaShiftSimulator : ITaShiftSimulator
{
    /// <summary>Khóa JSON camelCase — đúng tên mà OPENJSON của thủ tục đọc (punches, leaves, missions, ots, lateEarly, …).</summary>
    private static readonly JsonSerializerOptions InputJsonOptions = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };

    private readonly ISpExecutor _sp;

    public TaShiftSimulator(ISpExecutor sp) => _sp = sp;

    public Task<TaShiftSimulationResult?> SimulateAsync(Guid currentUserId, Guid shiftId, TaShiftSimulationRequest request, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync<TaShiftSimulationResult?>(
            "sp_Ta_Timecard_Simulate",
            async reader =>
            {
                var days = await reader.ReadListAsync<TaTimecardEngineDayRow>();
                var otRows = await reader.ReadListAsync<TaTimecardEngineOtRow>();
                var periods = await reader.ReadListAsync<TaSimPeriodRow>();
                var segments = await reader.ReadListAsync<TaSimSegmentRow>();
                return days.Count == 0 ? null : new TaShiftSimulationResult(days[0], otRows, 0, periods, segments);
            },
            new SpParameters(new
                {
                    CurrentUserId = currentUserId,
                    request.LegalEntityId,
                    ShiftId = shiftId,
                    request.DayKind,
                    InputJson = InputJson(request),
                    IsDebug = true
                })
                .WithTimeout(TaTimecardEngine.CommandTimeout),
            ct);

    /// <summary>Chỉ phần đầu vào của ngày (không gồm pháp nhân / loại ngày — hai thứ đó là tham số riêng của thủ tục).</summary>
    private static string InputJson(TaShiftSimulationRequest request)
        => JsonSerializer.Serialize(new
        {
            punches = request.Punches ?? new(),
            leaves = request.Leaves ?? new(),
            missions = request.Missions ?? new(),
            ots = request.Ots ?? new(),
            lateEarly = request.LateEarly,
        }, InputJsonOptions);
}
