using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Giả lập một ngày của ca đã lưu (spec 2026-12-05-ta-shift-copy-simulation §6.3). Chỉ đọc.
/// Thứ tự: người gọi → đầu vào (không cần đọc DB) → quyền <c>ta.setup.view</c> tại pháp nhân (kiểm lại ở service; thủ tục cũng tự
/// kiểm) → thủ tục.
/// <c>sp_Ta_Timecard_Simulate</c> fail-closed: mọi đầu vào sai đều thành result set rỗng, không phân biệt được với "không thấy ca".
/// Vì vậy mọi luật thủ tục kiểm (0178, khối "Kiểm tra đầu vào") được lặp ở <see cref="Validate"/> để báo đúng trường; rỗng còn lại
/// chỉ có thể là ca không tồn tại / ngoài phạm vi hoặc loại nghỉ không dùng được cho pháp nhân / đơn vị → <c>TA_SIMULATION_NOT_FOUND</c>.
/// </summary>
public class TaShiftSimulationService : ITaShiftSimulationService
{
    public const string SetupViewPermission = "ta.setup.view";

    /// <summary>Trần số giờ OT ByHour của một vế — một ngày không có quá 24 giờ (thủ tục chỉ chặn số âm và DECIMAL(5, 2)).</summary>
    private const decimal MaxOtHours = 24m;

    private readonly ITaShiftSimulator _simulator;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public TaShiftSimulationService(ITaShiftSimulator simulator, ICurrentUser currentUser, IPermissionResolver permissionResolver)
    {
        _simulator = simulator;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
    }

    public async Task<Result<TaShiftSimulationResult>> SimulateAsync(Guid shiftId, TaShiftSimulationRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId)
            return Result<TaShiftSimulationResult>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        request.Punches ??= new();
        request.Leaves ??= new();
        request.Missions ??= new();
        request.Ots ??= new();

        var errors = Validate(request);
        if (errors.Count > 0)
            return Result<TaShiftSimulationResult>.Fail(TaShiftSimulation.InvalidInput, "Dữ liệu giả lập không hợp lệ.", errors);

        // Không có quyền tại pháp nhân = không thấy ca: cùng mã với ca không tồn tại, không lộ ca có hay không.
        if (!await TaPermissions.HasAsync(_permissionResolver, userId, SetupViewPermission, request.LegalEntityId, ct))
            return NotFound();

        var simulated = await _simulator.SimulateAsync(userId, shiftId, request, ct);
        if (simulated is null)
            return NotFound();

        return Result<TaShiftSimulationResult>.Ok(simulated with
        {
            // Nhân viên ảo và mẫu ngày ảo của thủ tục là NEWID() mỗi lần gọi — không có ý nghĩa với người dùng nên không trả ra:
            // DailyPatternId = null ("không có mẫu ngày"), EmployeeId = Guid.Empty (cột không nhận null).
            Day = simulated.Day with { DailyPatternId = null, EmployeeId = Guid.Empty },
            OtRows = simulated.OtRows.Select(o => new TaTimecardEngineOtRow
            {
                EmployeeId = Guid.Empty,
                WorkDate = o.WorkDate,
                OtRequestId = o.OtRequestId,
                Compensation = o.Compensation,
                PeriodSeq = o.PeriodSeq,
                OtIndex = o.OtIndex,
                RatePercent = o.RatePercent,
                RawMinutes = o.RawMinutes,
                RealMinutes = o.RealMinutes,
                ApprovedMinutes = o.ApprovedMinutes,
            }).ToList(),
            // Phút nghỉ bù được ghi sổ = đúng phép quy đổi mà tính công thật dùng (đã nhân hệ số: 90 phút ở 150 % = 135).
            CompOffCreditMinutes = TaCompOffConversion.Earnings(simulated.OtRows).Sum(e => e.Minutes),
        });
    }

    private static Result<TaShiftSimulationResult> NotFound()
        => Result<TaShiftSimulationResult>.Fail(TaShiftSimulation.NotFound,
            "Không giả lập được: ca không tồn tại hoặc nằm ngoài phạm vi bạn được xem, hoặc loại nghỉ không dùng được cho pháp nhân / đơn vị này.");

    /// <summary>Mọi luật của 0178 (khối kiểm tra đầu vào), cộng: ByHour cần ít nhất một số giờ dương; số giờ không quá 24.</summary>
    private static List<ErrorDetail> Validate(TaShiftSimulationRequest r)
    {
        var errors = new List<ErrorDetail>();
        void Add(string field, string message) => errors.Add(new ErrorDetail(field, message));

        if (r.LegalEntityId == Guid.Empty)
            Add("legalEntityId", "Chưa chọn pháp nhân.");
        if (r.DayKind is null || !TaShiftSimulation.DayKinds.Contains(r.DayKind, StringComparer.Ordinal))
            Add("dayKind", "Loại ngày phải là Required, Optional hoặc Holiday.");

        if (r.Punches.Count > TaShiftSimulation.MaxPunches)
            Add("punches", $"Tối đa {TaShiftSimulation.MaxPunches} lần chấm.");
        if (r.Leaves.Count > TaShiftSimulation.MaxLeaves)
            Add("leaves", $"Tối đa {TaShiftSimulation.MaxLeaves} đơn nghỉ.");
        if (r.Missions.Count > TaShiftSimulation.MaxMissions)
            Add("missions", $"Tối đa {TaShiftSimulation.MaxMissions} đơn công tác.");
        if (r.Ots.Count > TaShiftSimulation.MaxOts)
            Add("ots", $"Tối đa {TaShiftSimulation.MaxOts} đơn làm thêm giờ.");

        for (var i = 0; i < r.Punches.Count; i++)
            CheckMinute(r.Punches[i]?.Minute, $"punches[{i}].minute", required: true);

        for (var i = 0; i < r.Leaves.Count; i++)
        {
            var l = r.Leaves[i];
            var path = $"leaves[{i}]";
            if (l is null) { Add(path, "Thiếu đơn nghỉ."); continue; }
            if (l.LeaveTypeId == Guid.Empty)
                Add($"{path}.leaveTypeId", "Chưa chọn loại nghỉ.");
            if (!TaLeaveUnits.All.Contains(l.Unit, StringComparer.Ordinal))
                Add($"{path}.unit", "Đơn vị nghỉ phải là Day, HalfDay hoặc Hour.");
            // Buổi được kiểm với MỌI đơn vị khi có giá trị: thủ tục đọc nó vào cột NVARCHAR(2) trước khi xét đơn vị, nên chuỗi dài
            // hơn làm lỗi SQL (Msg 2628) thay vì 400.
            if (l.Unit == TaLeaveUnits.HalfDay && l.HalfDaySession is null)
                Add($"{path}.halfDaySession", "Nghỉ nửa ngày cần chọn buổi AM hoặc PM.");
            else if (l.HalfDaySession is not null && !IsSession(l.HalfDaySession))
                Add($"{path}.halfDaySession", "Buổi phải là AM hoặc PM.");
            var startOk = CheckMinute(l.StartMinute, $"{path}.startMinute", required: l.Unit == TaLeaveUnits.Hour);
            var endOk = CheckMinute(l.EndMinute, $"{path}.endMinute", required: l.Unit == TaLeaveUnits.Hour);
            if (l.Unit == TaLeaveUnits.Hour && startOk && endOk)
                CheckRange(l.StartMinute!.Value, l.EndMinute!.Value, $"{path}.endMinute");
        }

        for (var i = 0; i < r.Missions.Count; i++)
        {
            var m = r.Missions[i];
            var path = $"missions[{i}]";
            if (m is null) { Add(path, "Thiếu đơn công tác."); continue; }
            if (!TaMissionUnits.All.Contains(m.Unit, StringComparer.Ordinal))
                Add($"{path}.unit", "Đơn vị công tác phải là Hour, HalfDay, Day hoặc MultiDay.");
            if (m.HalfDaySession is not null && !IsSession(m.HalfDaySession))
                Add($"{path}.halfDaySession", "Buổi phải là AM hoặc PM.");
            var needsRange = m.Unit is TaMissionUnits.Hour or TaMissionUnits.HalfDay;
            var startOk = CheckMinute(m.StartMinute, $"{path}.startMinute", required: needsRange);
            var endOk = CheckMinute(m.EndMinute, $"{path}.endMinute", required: needsRange);
            if (needsRange && startOk && endOk)
                CheckRange(m.StartMinute!.Value, m.EndMinute!.Value, $"{path}.endMinute");
        }

        for (var i = 0; i < r.Ots.Count; i++)
        {
            var o = r.Ots[i];
            var path = $"ots[{i}]";
            if (o is null) { Add(path, "Thiếu đơn làm thêm giờ."); continue; }
            if (!TaOtCompensations.All.Contains(o.Compensation, StringComparer.Ordinal))
                Add($"{path}.compensation", "Hình thức bù phải là Pay hoặc CompOff.");
            if (!TaOtModes.All.Contains(o.Mode, StringComparer.Ordinal))
                Add($"{path}.mode", "Cách khai OT phải là TimeRange hoặc ByHour.");

            var hoursOk = CheckHours(o.BeforeHours, $"{path}.beforeHours")
                          & CheckHours(o.CenterHours, $"{path}.centerHours")
                          & CheckHours(o.AfterHours, $"{path}.afterHours");

            if (o.Mode == TaOtModes.TimeRange)
            {
                var startOk = CheckMinute(o.StartMinute, $"{path}.startMinute", required: true);
                var endOk = CheckMinute(o.EndMinute, $"{path}.endMinute", required: true);
                if (startOk && endOk)
                    CheckRange(o.StartMinute!.Value, o.EndMinute!.Value, $"{path}.endMinute");
            }
            else if (o.Mode == TaOtModes.ByHour && hoursOk
                     && (o.BeforeHours ?? 0m) <= 0m && (o.CenterHours ?? 0m) <= 0m && (o.AfterHours ?? 0m) <= 0m)
            {
                Add(path, "OT theo số giờ cần ít nhất một số giờ lớn hơn 0 (trước, giữa hoặc sau ca).");
            }
        }

        if (r.LateEarly is { } le)
        {
            // Trần 1440 phút / ngày: Calc_Allowance cộng số này với phút của quy định dưới dạng INT, số quá lớn làm tràn (500).
            CheckLateEarly(le.LateInMinutes, "lateEarly.lateInMinutes");
            CheckLateEarly(le.EarlyOutMinutes, "lateEarly.earlyOutMinutes");
        }

        return errors;

        // Phút trong 0…2880 (vắng được phép khi không bắt buộc). Trả true khi có giá trị hợp lệ.
        bool CheckMinute(int? minute, string field, bool required)
        {
            if (minute is null)
            {
                if (required) Add(field, "Chưa nhập giờ.");
                return false;
            }
            if (minute < 0 || minute > TaShiftSimulation.MaxMinute)
            {
                Add(field, $"Giờ phải nằm trong 0…{TaShiftSimulation.MaxMinute} phút kể từ 00:00 của ngày công.");
                return false;
            }
            return true;
        }

        void CheckLateEarly(int minutes, string field)
        {
            if (minutes < 0) Add(field, "Số phút không được âm.");
            else if (minutes > TaShiftSimulation.MaxLateEarlyMinutes) Add(field, $"Tối đa {TaShiftSimulation.MaxLateEarlyMinutes} phút.");
        }

        void CheckRange(int start, int end, string field)
        {
            if (end <= start) Add(field, "Giờ kết thúc phải sau giờ bắt đầu.");
        }

        bool CheckHours(decimal? hours, string field)
        {
            if (hours is null) return true;
            if (hours < 0m || hours > MaxOtHours)
            {
                Add(field, $"Số giờ phải nằm trong 0…{MaxOtHours:0}.");
                return false;
            }
            return true;
        }
    }

    private static bool IsSession(string? session) => session is not null && TaHalfDaySessions.All.Contains(session, StringComparer.Ordinal);
}
