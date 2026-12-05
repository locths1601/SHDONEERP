using System.Data;
using Dapper;
using Microsoft.Data.SqlClient;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>Fact chạy trên SQL Server thật có engine tính công (migration 20261205_0108); không có thì SKIP, không PASS.</summary>
public sealed class TaEngineFactAttribute : FactAttribute
{
    public TaEngineFactAttribute()
    {
        Skip = TestDatabase.SkipReason(
            "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Timecard_Calculate') IS NULL THEN 0 ELSE 1 END",
            "DB chưa chạy migration 20261205_0108 (sp_Ta_Timecard_Calculate).");
    }
}

/// <summary>Period của ca: (Seq, Start, End, IsWorking, UseForCardCount, IsRequired, OtIndex, AutoApproveOt) — đúng thứ tự của notes 12 §1.</summary>
public readonly record struct GoldenPeriod(int Seq, int Start, int End, bool IsWorking, bool UseForCardCount, bool IsRequired, int OtIndex = 0, bool AutoApproveOt = false);

/// <summary>
/// Dữ liệu dùng chung F0 của bộ golden test engine tính công (notes 12 §1): pháp nhân riêng, lịch nghiệp vụ có ngày lễ,
/// quy tắc, bộ hệ số OT, loại nghỉ, ca, mẫu ngày, mẫu tuần T2–T6 và gán lịch cấp pháp nhân — tất cả năm 2099.
/// Mọi thứ nằm trong MỘT transaction, rollback khi dispose: không để lại gì trong database test.
///
/// Ticket engine sau chỉ THÊM DỮ LIỆU cho một ca kiểm thử: <see cref="NewEmployeeAsync"/>, <see cref="LogAsync"/>,
/// <see cref="OverrideAsync"/>, các hàm tạo đơn, rồi <see cref="CalculateDayAsync"/> và so bằng
/// <see cref="GoldenAssert.ShouldMatch"/>. Ca / quy tắc mới: thêm vào <see cref="SeedAsync"/> (một dòng).
/// </summary>
public sealed class TaGoldenFixture : IAsyncDisposable
{
    /// <summary>Ngày làm việc mặc định của mọi ca kiểm thử: Thứ 2, 02/03/2099.</summary>
    public static readonly DateOnly D0 = new(2099, 3, 2);
    public static readonly DateOnly Holiday = new(2099, 3, 12);          // Thứ 5 — 'Lễ thử'
    public static readonly DateOnly HolidayOnSaturday = new(2099, 3, 14); // 'Lễ thứ 7'
    public static readonly DateOnly CompensatoryDay = new(2099, 3, 21);   // Thứ 7 — 'Làm bù thử' (IsWorkingDay = 1)
    public static readonly DateOnly Saturday = new(2099, 3, 7);

    public const string ViewPermission = "ta.timecard.view";
    public const string ManagePermission = "ta.timecard.manage";

    public SqlConnection Connection { get; }
    public SqlTransaction Transaction { get; }
    public string Tag { get; }

    /// <summary>Pháp nhân có lịch (mẫu tuần T2–T6 ca HC).</summary>
    public Guid LegalEntityId { get; } = Guid.NewGuid();
    /// <summary>Pháp nhân thứ hai KHÔNG có gán lịch nào (E3, G19).</summary>
    public Guid OtherLegalEntityId { get; } = Guid.NewGuid();
    public Guid CalendarId { get; } = Guid.NewGuid();

    /// <summary>HR có quyền xem + tính lại bảng công ở CẢ HAI pháp nhân (nhóm phạm vi pháp nhân, không phải quản trị).</summary>
    public Guid HrUserId { get; } = Guid.NewGuid();
    /// <summary>HR chỉ có quyền ở <see cref="OtherLegalEntityId"/> — dùng để thử "ngoài phạm vi pháp nhân".</summary>
    public Guid OtherEntityHrUserId { get; } = Guid.NewGuid();
    /// <summary>Người xem cấu hình chấm công (<c>ta.setup.view</c>) ở <see cref="LegalEntityId"/> — người gọi mặc định của giả lập.</summary>
    public Guid SetupUserId { get; } = Guid.NewGuid();

    public IReadOnlyDictionary<string, Guid> LogRules => _logRules;
    public IReadOnlyDictionary<string, Guid> LateEarlyRules => _lateEarlyRules;
    public IReadOnlyDictionary<string, Guid> GeneralRules => _generalRules;
    public IReadOnlyDictionary<string, Guid> OtScaleSets => _otScaleSets;
    public IReadOnlyDictionary<string, Guid> LeaveTypes => _leaveTypes;
    public IReadOnlyDictionary<string, Guid> Shifts => _shifts;
    /// <summary>Mẫu ngày: D_HC, D_OFF, D_HC_OPT, D_HC_SANG, D_CTCT, D_NIGHT, D_HC_LUNCH, D_HC_OT9, D_HC_LATE, D_HC_AUTO.</summary>
    public IReadOnlyDictionary<string, Guid> Patterns => _patterns;

    private readonly Dictionary<string, Guid> _logRules = new(), _lateEarlyRules = new(), _generalRules = new(), _otScaleSets = new(),
        _leaveTypes = new(), _shifts = new(), _patterns = new();
    private int _employeeSeq;

    private TaGoldenFixture(SqlConnection connection, SqlTransaction transaction)
    {
        Connection = connection;
        Transaction = transaction;
        Tag = $"G{Guid.NewGuid():N}"[..9].ToUpperInvariant();
    }

    public static async Task<TaGoldenFixture> CreateAsync()
    {
        var connection = new SqlConnection(TestDatabase.ConnectionString);
        await connection.OpenAsync();
        var fixture = new TaGoldenFixture(connection, (SqlTransaction)await connection.BeginTransactionAsync());
        await fixture.SeedAsync();
        return fixture;
    }

    public async ValueTask DisposeAsync()
    {
        try { await Transaction.RollbackAsync(); }
        catch (InvalidOperationException) { /* transaction đã kết thúc */ }
        await Transaction.DisposeAsync();
        await Connection.DisposeAsync();
    }

    public Task<int> ExecAsync(string sql, object? args = null) => Connection.ExecuteAsync(sql, args, Transaction);

    // ------------------------------------------------------------------ F0

    private async Task SeedAsync()
    {
        await ExecAsync(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN golden ' + @Tag), (@Le2, @Tag + '2', N'PN golden không lịch ' + @Tag);
              INSERT INTO [dbo].[Sys_BusinessCalendars] ([Id],[Code],[Name],[TimeZoneId]) VALUES (@Cal, @Tag, N'Lịch golden', 'SE Asia Standard Time');
              INSERT INTO [dbo].[Sys_BusinessCalendarHolidays] ([CalendarId],[Date],[Name],[IsWorkingDay]) VALUES
                  (@Cal, '2099-03-12', N'Lễ thử', 0), (@Cal, '2099-03-14', N'Lễ thứ 7', 0), (@Cal, '2099-03-21', N'Làm bù thử', 1);
              INSERT INTO [dbo].[Ta_LegalEntitySettings] ([LegalEntityId],[NightStartMinutes],[NightEndMinutes],[CompOffEnabled],[DefaultCalendarId])
              VALUES (@Le, 1320, 360, 1, @Cal);",
            new { Le = LegalEntityId, Le2 = OtherLegalEntityId, Cal = CalendarId, Tag });

        await SeedUsersAsync();

        // Quy tắc log: vào [−120, +360] quanh giờ vào ca, ra [−360, +360] quanh giờ ra ca
        await LogRuleAsync("LOG_G", 120, 360, 360, 360);

        await LateEarlyRuleAsync("LE_10", 10, 10, basedOnShiftEndPoints: true);
        await LateEarlyRuleAsync("LE_0", 0, 0, basedOnShiftEndPoints: true);
        await LateEarlyRuleAsync("LE_10P", 10, 10, basedOnShiftEndPoints: false);

        // (WorkingRoundingMinutes, WorkingRoundingFormula, CardCountDecimals, CardCountRoundingFormula, HalfCardCountRounding,
        //  OtMinimumMinutes, OtBlockMinutes, OtRoundingFormula, CardCountMode, CardCountThresholdsJson, CardCountIfMissingLog)
        await GeneralRuleAsync("GR_RATIO", 0, 1, 2, 1, false, 0, 0, 2, "Ratio");
        await GeneralRuleAsync("GR_M0", 0, 1, 2, 1, false, 0, 0, 2, "Ratio", missingLog: 0m);
        await GeneralRuleAsync("GR_M05", 0, 1, 2, 1, false, 0, 0, 2, "Ratio", missingLog: 0.5m);
        await GeneralRuleAsync("GR_M1", 0, 1, 2, 1, false, 0, 0, 2, "Ratio", missingLog: 1m);
        await GeneralRuleAsync("GR_HS_FLOOR", 0, 1, 2, 2, false, 0, 0, 2, "HalfStep");
        await GeneralRuleAsync("GR_HS_ROUND", 0, 1, 2, 1, false, 0, 0, 2, "HalfStep");
        await GeneralRuleAsync("GR_TH", 0, 1, 2, 1, false, 0, 0, 2, "Threshold",
            thresholds: @"[{""minMinutes"":240,""cardCount"":0.5},{""minMinutes"":420,""cardCount"":1}]");
        await GeneralRuleAsync("GR_PF", 0, 1, 2, 1, false, 0, 0, 2, "PresenceFixed");
        await GeneralRuleAsync("GR_WR30F", 30, 2, 2, 1, false, 0, 0, 2, "Ratio");
        await GeneralRuleAsync("GR_WR30R", 30, 1, 2, 1, false, 0, 0, 2, "Ratio");
        await GeneralRuleAsync("GR_WR30C", 30, 0, 2, 1, false, 0, 0, 2, "Ratio");
        await GeneralRuleAsync("GR_OT30", 0, 1, 2, 1, false, 30, 30, 2, "Ratio");
        await GeneralRuleAsync("GR_OTMIN60", 0, 1, 2, 1, false, 60, 0, 2, "Ratio");

        await OtScaleSetAsync("OT_VN", (1, "Workday", false, 150), (2, "Weekend", false, 200), (3, "Holiday", false, 300),
            (4, "Workday", true, 210), (5, "Weekend", true, 270), (6, "Holiday", true, 390));
        await OtScaleSetAsync("OT_9", (9, "Workday", false, 150));

        await LeaveTypeAsync("T_PAID", "Paid");
        await LeaveTypeAsync("T_UNPAID", "Unpaid");
        await LeaveTypeAsync("T_SI", "SocialInsurance");

        GoldenPeriod morning = new(1, 480, 720, true, true, true), lunchBreak = new(2, 720, 810, false, false, false),
            afternoon = new(3, 810, 1050, true, true, true), ot1 = new(4, 1050, 1200, true, false, false, 1);
        await ShiftAsync("HC", 1m, "OT_VN", morning, lunchBreak, afternoon, ot1);
        await ShiftAsync("HC_SANG", 0.5m, null, morning);
        await ShiftAsync("CTCT", 1m, null, morning, lunchBreak, afternoon);
        await ShiftAsync("NIGHT", 1m, null, new GoldenPeriod(1, 1320, 1800, true, true, true));
        await ShiftAsync("HC_LUNCH", 1m, "OT_VN", morning, new GoldenPeriod(2, 720, 810, true, false, false, 1), afternoon, ot1);
        await ShiftAsync("HC_OT9", 1m, "OT_9", morning, lunchBreak, afternoon, ot1 with { OtIndex = 9 });
        await ShiftAsync("HC_LATE", 1m, "OT_VN", morning, lunchBreak, afternoon, ot1 with { End = 1410 });
        await ShiftAsync("HC_AUTO", 1m, "OT_VN", morning, lunchBreak, afternoon, ot1 with { AutoApproveOt = true });

        await PatternAsync("D_HC", "HC", required: true);
        await PatternAsync("D_OFF", null, required: false);
        await PatternAsync("D_HC_OPT", "HC", required: false);
        await PatternAsync("D_HC_SANG", "HC_SANG", required: true);
        await PatternAsync("D_CTCT", "CTCT", required: true);
        await PatternAsync("D_NIGHT", "NIGHT", required: true);
        await PatternAsync("D_HC_LUNCH", "HC_LUNCH", required: true);
        await PatternAsync("D_HC_OT9", "HC_OT9", required: true);
        await PatternAsync("D_HC_LATE", "HC_LATE", required: true);
        await PatternAsync("D_HC_AUTO", "HC_AUTO", required: true);

        var weekly = Guid.NewGuid();
        await ExecAsync(
            @"INSERT INTO [dbo].[Ta_WeeklyPatterns] ([Id],[LegalEntityId],[Code],[Name],[MonPatternId],[TuePatternId],[WedPatternId],[ThuPatternId],[FriPatternId],[SatPatternId],[SunPatternId])
              VALUES (@Weekly, @Le, @Tag + 'W_STD', N'W_STD', @Hc, @Hc, @Hc, @Hc, @Hc, @Off, @Off);
              INSERT INTO [dbo].[Ta_ScheduleAssignments] ([Id],[ScopeType],[ScopeId],[LegalEntityId],[WeeklyPatternId],[EffectiveFrom])
              VALUES (NEWID(), N'LegalEntity', @Le, @Le, @Weekly, '2099-01-01');",
            new { Weekly = weekly, Le = LegalEntityId, Tag, Hc = _patterns["D_HC"], Off = _patterns["D_OFF"] });
    }

    private async Task SeedUsersAsync()
    {
        var group = Guid.NewGuid();
        await ExecAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive]) VALUES
                  (@Hr, @Tag + '_hr', @Tag + '_hr@golden.test', N'x', N'HR golden', 1),
                  (@Other, @Tag + '_hr2', @Tag + '_hr2@golden.test', N'x', N'HR pháp nhân khác', 1);
              INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES (@Group, @Tag + '_TA', N'HR chấm công golden', 'LegalEntity');
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
              SELECT @Group, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] IN (@View, @Manage);
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES
                  (@Hr, @Group, @Le), (@Hr, @Group, @Le2), (@Other, @Group, @Le2);",
            new { Hr = HrUserId, Other = OtherEntityHrUserId, Group = group, Tag, Le = LegalEntityId, Le2 = OtherLegalEntityId, View = ViewPermission, Manage = ManagePermission });

        // Giả lập ca (sp_Ta_Timecard_Simulate) cần ta.setup.view; nhóm riêng để không đổi quyền của HR chấm công.
        await ExecAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive]) VALUES
                  (@Setup, @Tag + '_setup', @Tag + '_setup@golden.test', N'x', N'Người xem cấu hình golden', 1);
              INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES (@Group, @Tag + '_TASETUP', N'Xem cấu hình chấm công golden', 'LegalEntity');
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
              SELECT @Group, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'ta.setup.view';
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES (@Setup, @Group, @Le);",
            new { Setup = SetupUserId, Group = Guid.NewGuid(), Tag, Le = LegalEntityId });
    }

    public async Task<Guid> LogRuleAsync(string code, int beforeIn, int afterIn, int beforeOut, int afterOut, int rejectDuplicateWithin = 1)
    {
        var id = _logRules[code] = Guid.NewGuid();
        await ExecAsync(
            @"INSERT INTO [dbo].[Ta_LogRules] ([Id],[LegalEntityId],[Code],[Name],[BeforeTimeInMinutes],[AfterTimeInMinutes],[BeforeTimeOutMinutes],[AfterTimeOutMinutes],[RejectDuplicateWithinMinutes])
              VALUES (@Id, @Le, @Code, @Code, @BeforeIn, @AfterIn, @BeforeOut, @AfterOut, @Duplicate);",
            new { Id = id, Le = LegalEntityId, Code = Tag + code, BeforeIn = beforeIn, AfterIn = afterIn, BeforeOut = beforeOut, AfterOut = afterOut, Duplicate = rejectDuplicateWithin });
        return id;
    }

    public async Task<Guid> LateEarlyRuleAsync(string code, int allowLate, int allowEarly, bool basedOnShiftEndPoints, bool applyOnHoliday = false)
    {
        var id = _lateEarlyRules[code] = Guid.NewGuid();
        await ExecAsync(
            @"INSERT INTO [dbo].[Ta_LateEarlyRules] ([Id],[LegalEntityId],[Code],[Name],[AllowLateInMinutes],[AllowEarlyOutMinutes],[BasedOnShiftEndPoints],[ApplyOnHoliday])
              VALUES (@Id, @Le, @Code, @Code, @AllowLate, @AllowEarly, @EndPoints, @Holiday);",
            new { Id = id, Le = LegalEntityId, Code = Tag + code, AllowLate = allowLate, AllowEarly = allowEarly, EndPoints = basedOnShiftEndPoints, Holiday = applyOnHoliday });
        return id;
    }

    public async Task<Guid> GeneralRuleAsync(string code, int workingRoundingMinutes, int workingRoundingFormula, int cardCountDecimals,
        int cardCountRoundingFormula, bool halfCardCountRounding, int otMinimumMinutes, int otBlockMinutes, int otRoundingFormula,
        string cardCountMode, string? thresholds = null, decimal? missingLog = null)
    {
        var id = _generalRules[code] = Guid.NewGuid();
        await ExecAsync(
            @"INSERT INTO [dbo].[Ta_GeneralRules] ([Id],[LegalEntityId],[Code],[Name],[WorkingRoundingMinutes],[WorkingRoundingFormula],[CardCountDecimals],
                  [CardCountRoundingFormula],[HalfCardCountRounding],[OtMinimumMinutes],[OtBlockMinutes],[OtRoundingFormula],[CardCountMode],[CardCountThresholdsJson],[CardCountIfMissingLog])
              VALUES (@Id, @Le, @Code, @Code, @Wrm, @Wrf, @Ccd, @Ccf, @Half, @OtMin, @OtBlock, @OtF, @Mode, @Thresholds, @MissingLog);",
            new
            {
                Id = id, Le = LegalEntityId, Code = Tag + code, Wrm = workingRoundingMinutes, Wrf = workingRoundingFormula, Ccd = cardCountDecimals,
                Ccf = cardCountRoundingFormula, Half = halfCardCountRounding, OtMin = otMinimumMinutes, OtBlock = otBlockMinutes, OtF = otRoundingFormula,
                Mode = cardCountMode, Thresholds = thresholds, MissingLog = missingLog
            });
        return id;
    }

    public async Task<Guid> OtScaleSetAsync(string code, params (int OtIndex, string DayType, bool IsNight, decimal RatePercent)[] lines)
    {
        var id = _otScaleSets[code] = Guid.NewGuid();
        await ExecAsync("INSERT INTO [dbo].[Ta_OtScaleSets] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@Id, @Le, @Code, @Code);",
            new { Id = id, Le = LegalEntityId, Code = Tag + code });
        foreach (var line in lines)
            await ExecAsync(
                @"INSERT INTO [dbo].[Ta_OtScaleLines] ([OtScaleSetId],[OtIndex],[Name],[DayType],[IsNight],[RatePercent])
                  VALUES (@Set, @OtIndex, N'OT' + CAST(@OtIndex AS NVARCHAR(2)), @DayType, @IsNight, @RatePercent);",
                new { Set = id, line.OtIndex, line.DayType, line.IsNight, line.RatePercent });
        return id;
    }

    public async Task<Guid> LeaveTypeAsync(string code, string payType)
    {
        var id = _leaveTypes[code] = Guid.NewGuid();
        await ExecAsync(
            "INSERT INTO [dbo].[Ta_LeaveTypes] ([Id],[LegalEntityId],[Code],[Name],[PayType],[AllowHour]) VALUES (@Id, @Le, @Code, @Code, @PayType, 1);",
            new { Id = id, Le = LegalEntityId, Code = Tag + code, PayType = payType });
        return id;
    }

    /// <summary>Ca mới: quy tắc mặc định LOG_G / LE_10 / GR_RATIO; TheoryNonOtMinutes = tổng phút period làm việc không phải OT.</summary>
    public async Task<Guid> ShiftAsync(string code, decimal cardCount, string? otScaleSet, params GoldenPeriod[] periods)
    {
        var id = _shifts[code] = Guid.NewGuid();
        await ExecAsync(
            @"INSERT INTO [dbo].[Ta_Shifts] ([Id],[LegalEntityId],[Code],[Name],[ShiftCardCount],[TheoryNonOtMinutes],[LogRuleId],[LateEarlyRuleId],[GeneralRuleId],[OtScaleSetId])
              VALUES (@Id, @Le, @Code, @Name, @CardCount, @Theory, @LogRule, @LateEarlyRule, @GeneralRule, @OtScaleSet);",
            new
            {
                Id = id, Le = LegalEntityId, Code = Tag + code, Name = code, CardCount = cardCount,
                Theory = periods.Where(p => p.IsWorking && p.OtIndex == 0).Sum(p => p.End - p.Start),
                LogRule = _logRules["LOG_G"], LateEarlyRule = _lateEarlyRules["LE_10"], GeneralRule = _generalRules["GR_RATIO"],
                OtScaleSet = otScaleSet == null ? (Guid?)null : _otScaleSets[otScaleSet]
            });
        foreach (var p in periods)
            await ExecAsync(
                @"INSERT INTO [dbo].[Ta_ShiftPeriods] ([Id],[ShiftId],[Seq],[StartOffsetMinutes],[EndOffsetMinutes],[IsWorking],[UseForCardCount],[IsRequired],[OtIndex],[AutoApproveOt])
                  VALUES (NEWID(), @Shift, @Seq, @Start, @End, @IsWorking, @UseForCardCount, @IsRequired, @OtIndex, @AutoApproveOt);",
                new { Shift = id, p.Seq, p.Start, p.End, p.IsWorking, p.UseForCardCount, p.IsRequired, p.OtIndex, p.AutoApproveOt });
        return id;
    }

    /// <summary>Mẫu ngày: tên = <paramref name="code"/> (để so trong kết quả); <paramref name="shift"/> null = ngày nghỉ.</summary>
    public async Task<Guid> PatternAsync(string code, string? shift, bool required)
    {
        var id = _patterns[code] = Guid.NewGuid();
        await ExecAsync(
            "INSERT INTO [dbo].[Ta_DailyPatterns] ([Id],[LegalEntityId],[Code],[Name],[ShiftId],[RequiredOneShift]) VALUES (@Id, @Le, @Code, @Name, @Shift, @Required);",
            new { Id = id, Le = LegalEntityId, Code = Tag + code, Name = code, Shift = shift == null ? (Guid?)null : _shifts[shift], Required = required });
        return id;
    }

    // ------------------------------------------------------------------ Nhân viên

    /// <summary>
    /// Mỗi ca kiểm thử một nhân viên riêng. Mặc định: thuộc <see cref="LegalEntityId"/>, hợp đồng từ 01/01/2098, chưa kết thúc.
    /// </summary>
    public async Task<Guid> NewEmployeeAsync(Guid? legalEntityId = null, string employmentStart = "2098-01-01", string? employmentEnd = null,
        bool withEmployment = true)
    {
        var seq = ++_employeeSeq;
        var ids = new
        {
            Party = Guid.NewGuid(), Emp = Guid.NewGuid(), Employment = Guid.NewGuid(), Le = legalEntityId ?? LegalEntityId,
            Code = $"{Tag}E{seq}", Start = employmentStart, End = employmentEnd
        };
        await ExecAsync(
            @"INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@Party, 'Person', @Code);
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@Party, N'Golden', N'NV ' + @Code);
              INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status])
              VALUES (@Emp, @Code, @Party, @Le, N'Thử', N'NV', 'Active');", ids);
        if (withEmployment)
            await ExecAsync(
                @"INSERT INTO [dbo].[Hrm_Employments] ([Id],[EmployeeId],[LegalEntityId],[StartDate],[EndDate],[IsPrimary]) VALUES (@Employment, @Emp, @Le, @Start, @End, 1);
                  INSERT INTO [dbo].[Hrm_WorkAssignments] ([EmploymentId],[EmployeeId],[DepartmentName],[PositionTitle],[IsPrimary],[EffectiveFrom])
                  VALUES (@Employment, @Emp, N'Phòng thử', N'NV', 1, @Start);", ids);
        return ids.Emp;
    }

    public Task SetEmploymentEndAsync(Guid employeeId, string? endDate)
        => ExecAsync("UPDATE [dbo].[Hrm_Employments] SET [EndDate] = @End WHERE [EmployeeId] = @Emp;", new { Emp = employeeId, End = endDate });

    public Task ExemptProfileAsync(Guid employeeId)
        => ExecAsync("INSERT INTO [dbo].[Ta_EmployeeTimeProfiles] ([EmployeeId],[LegalEntityId],[IsAttendanceExempt]) VALUES (@Emp, @Le, 1);",
            new { Emp = employeeId, Le = LegalEntityId });

    // ------------------------------------------------------------------ Log, đổi ca, đơn

    /// <summary>Giờ viết "HH:mm" (thuộc <paramref name="date"/>) hoặc đủ "yyyy-MM-dd HH:mm".</summary>
    public static DateTime At(DateOnly date, string time)
        => time.Length > 5 ? DateTime.Parse(time, System.Globalization.CultureInfo.InvariantCulture) : date.ToDateTime(TimeOnly.Parse(time, System.Globalization.CultureInfo.InvariantCulture));

    public async Task<Guid> LogAsync(Guid employeeId, DateOnly date, string time, bool voided = false, string source = "Web", bool outOfZone = false)
    {
        var id = Guid.NewGuid();
        await ExecAsync(
            @"INSERT INTO [dbo].[Ta_AttendanceLogs] ([Id],[EmployeeId],[LegalEntityId],[LogTime],[Source],[IsOutOfZone],[Status],[VoidReason])
              SELECT @Id, e.[Id], e.[LegalEntityId], @LogTime, @Source, @OutOfZone, CASE WHEN @Voided = 1 THEN N'Voided' ELSE N'Active' END, CASE WHEN @Voided = 1 THEN N'thử' END
              FROM [dbo].[Hrm_Employees] e WHERE e.[Id] = @Emp;",
            new { Id = id, Emp = employeeId, LogTime = At(date, time), Source = source, OutOfZone = outOfZone, Voided = voided });
        return id;
    }

    public async Task LogsAsync(Guid employeeId, DateOnly date, params string[] times)
    {
        foreach (var time in times) await LogAsync(employeeId, date, time);
    }

    /// <summary>Đổi ca theo ngày: mẫu ngày khác và / hoặc thay quy tắc của ngày đó.</summary>
    public Task OverrideAsync(Guid employeeId, DateOnly date, string pattern, string? logRule = null, string? lateEarlyRule = null,
        string? generalRule = null, string source = "Manual")
        => ExecAsync(
            @"INSERT INTO [dbo].[Ta_DailyOverrides] ([Id],[EmployeeId],[LegalEntityId],[WorkDate],[DailyPatternId],[Source],[Reason],[LogRuleId],[LateEarlyRuleId],[GeneralRuleId])
              VALUES (NEWID(), @Emp, @Le, @Date, @Pattern, @Source, N'golden', @LogRule, @LateEarlyRule, @GeneralRule);",
            new
            {
                Emp = employeeId, Le = LegalEntityId, Date = date.ToDateTime(TimeOnly.MinValue), Pattern = _patterns[pattern], Source = source,
                LogRule = logRule == null ? (Guid?)null : _logRules[logRule],
                LateEarlyRule = lateEarlyRule == null ? (Guid?)null : _lateEarlyRules[lateEarlyRule],
                GeneralRule = generalRule == null ? (Guid?)null : _generalRules[generalRule]
            });

    /// <summary>Đơn nghỉ một ngày, một khoảng. <paramref name="unit"/>: Day | HalfDay | Hour; <paramref name="session"/>: AM | PM khi HalfDay.</summary>
    public async Task<Guid> LeaveAsync(Guid employeeId, DateOnly date, string leaveType, string unit, string? session, string start, string end,
        string status = "Approved")
    {
        var id = Guid.NewGuid();
        var (startAt, endAt) = (At(date, start), At(date, end));
        var minutes = (int)(endAt - startAt).TotalMinutes;
        await ExecAsync(
            @"INSERT INTO [dbo].[Ta_LeaveRequests] ([Id],[EmployeeId],[LegalEntityId],[LeaveTypeId],[FromDate],[ToDate],[TotalMinutes],[TotalDays],[Status])
              VALUES (@Id, @Emp, @Le, @Type, @Date, @Date, @Minutes, 1, @Status);
              INSERT INTO [dbo].[Ta_LeaveRequestIntervals] ([LeaveRequestId],[WorkDate],[Unit],[HalfDaySession],[StartAt],[EndAt],[Minutes])
              VALUES (@Id, @Date, @Unit, @Session, @StartAt, @EndAt, @Minutes);",
            new { Id = id, Emp = employeeId, Le = LegalEntityId, Type = _leaveTypes[leaveType], Date = date.ToDateTime(TimeOnly.MinValue), Unit = unit, Session = session, StartAt = startAt, EndAt = endAt, Minutes = minutes, Status = status });
        return id;
    }

    /// <summary>Đơn công tác một ngày. <paramref name="unit"/>: Hour | HalfDay | Day | MultiDay.</summary>
    public async Task<Guid> MissionAsync(Guid employeeId, DateOnly date, string unit, string start, string end, string status = "Approved")
    {
        var id = Guid.NewGuid();
        var (startAt, endAt) = (At(date, start), At(date, end));
        await ExecAsync(
            @"INSERT INTO [dbo].[Ta_MissionRequests] ([Id],[EmployeeId],[LegalEntityId],[MissionKind],[Unit],[FromDate],[ToDate],[Status])
              VALUES (@Id, @Emp, @Le, N'Domestic', @Unit, @Date, @Date, @Status);
              INSERT INTO [dbo].[Ta_MissionRequestIntervals] ([MissionRequestId],[WorkDate],[StartAt],[EndAt],[Minutes])
              VALUES (@Id, @Date, @StartAt, @EndAt, @Minutes);",
            new { Id = id, Emp = employeeId, Le = LegalEntityId, Unit = unit, Date = date.ToDateTime(TimeOnly.MinValue), StartAt = startAt, EndAt = endAt, Minutes = (int)(endAt - startAt).TotalMinutes, Status = status });
        return id;
    }

    /// <summary>Đơn OT theo khoảng giờ (Mode = TimeRange).</summary>
    public async Task<Guid> OtTimeRangeAsync(Guid employeeId, DateOnly date, string start, string end, string compensation = "Pay", string status = "Approved")
    {
        var id = Guid.NewGuid();
        await ExecAsync(
            @"INSERT INTO [dbo].[Ta_OtRequests] ([Id],[EmployeeId],[LegalEntityId],[WorkDate],[Mode],[StartAt],[EndAt],[Compensation],[Status])
              VALUES (@Id, @Emp, @Le, @Date, N'TimeRange', @StartAt, @EndAt, @Compensation, @Status);",
            new { Id = id, Emp = employeeId, Le = LegalEntityId, Date = date.ToDateTime(TimeOnly.MinValue), StartAt = At(date, start), EndAt = At(date, end), Compensation = compensation, Status = status });
        return id;
    }

    /// <summary>Đơn OT theo số giờ (Mode = ByHour): trước ca / giữa ca / sau ca.</summary>
    public async Task<Guid> OtByHourAsync(Guid employeeId, DateOnly date, decimal? before = null, decimal? center = null, decimal? after = null,
        string compensation = "Pay", string status = "Approved")
    {
        var id = Guid.NewGuid();
        await ExecAsync(
            @"INSERT INTO [dbo].[Ta_OtRequests] ([Id],[EmployeeId],[LegalEntityId],[WorkDate],[Mode],[BeforeNonOtHours],[CenterNonOtHours],[AfterNonOtHours],[Compensation],[Status])
              VALUES (@Id, @Emp, @Le, @Date, N'ByHour', @Before, @Center, @After, @Compensation, @Status);",
            new { Id = id, Emp = employeeId, Le = LegalEntityId, Date = date.ToDateTime(TimeOnly.MinValue), Before = before, Center = center, After = after, Compensation = compensation, Status = status });
        return id;
    }

    public async Task<Guid> LateEarlyRequestAsync(Guid employeeId, DateOnly from, DateOnly to, int lateInMinutes, int earlyOutMinutes, string status = "Approved")
    {
        var id = Guid.NewGuid();
        await ExecAsync(
            @"INSERT INTO [dbo].[Ta_LateEarlyRequests] ([Id],[EmployeeId],[LegalEntityId],[FromDate],[ToDate],[LateInMinutes],[EarlyOutMinutes],[ReasonType],[Status])
              VALUES (@Id, @Emp, @Le, @From, @To, @Late, @Early, N'Personal', @Status);",
            new { Id = id, Emp = employeeId, Le = LegalEntityId, From = from.ToDateTime(TimeOnly.MinValue), To = to.ToDateTime(TimeOnly.MinValue), Late = lateInMinutes, Early = earlyOutMinutes, Status = status });
        return id;
    }

    // ------------------------------------------------------------------ Gọi engine

    /// <summary>Gọi <c>sp_Ta_Timecard_Calculate</c> trong transaction của fixture. Mặc định: người gọi là <see cref="HrUserId"/>, pháp nhân có lịch.</summary>
    public async Task<GoldenEngineResult> CalculateAsync(IEnumerable<Guid> employeeIds, DateOnly from, DateOnly to, GoldenCaller? caller = null,
        Guid? legalEntityId = null, bool debug = false)
    {
        var ids = new DataTable();
        ids.Columns.Add("Id", typeof(Guid));
        foreach (var id in employeeIds.Distinct()) ids.Rows.Add(id);

        using var multi = await Connection.QueryMultipleAsync("sp_Ta_Timecard_Calculate",
            new
            {
                CurrentUserId = (caller ?? GoldenCaller.User(HrUserId)).UserId,
                LegalEntityId = legalEntityId ?? LegalEntityId,
                EmployeeIds = ids.AsTableValuedParameter("dbo.GuidList"),
                FromDate = from.ToDateTime(TimeOnly.MinValue),
                ToDate = to.ToDateTime(TimeOnly.MinValue),
                IsDebug = debug
            }, Transaction, commandType: CommandType.StoredProcedure);

        var days = (await multi.ReadAsync<GoldenDayRow>()).ToList();
        var otRows = (await multi.ReadAsync<GoldenOtRow>()).ToList();
        var debugSets = new List<IReadOnlyList<IDictionary<string, object>>>();
        while (!multi.IsConsumed)
            debugSets.Add((await multi.ReadAsync()).Select(r => (IDictionary<string, object>)r).ToList());
        return new GoldenEngineResult(days, otRows, debugSets);
    }

    /// <summary>Tính đúng một ngày của một nhân viên và trả đúng một dòng (fail nếu engine trả số dòng khác 1).</summary>
    public async Task<GoldenDayRow> CalculateDayAsync(Guid employeeId, DateOnly date, Guid? legalEntityId = null)
    {
        var result = await CalculateAsync(new[] { employeeId }, date, date, legalEntityId: legalEntityId);
        Assert.Single(result.Days);
        return result.Days[0];
    }

    // ------------------------------------------------------------------ Giả lập ca (migration 20261206_0178)

    private static readonly System.Text.Json.JsonSerializerOptions SimulateJson = new() { PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase };

    /// <summary>
    /// Gọi <c>sp_Ta_Timecard_Simulate</c> trong transaction của fixture: một ngày giả định của ca <paramref name="shiftId"/>.
    /// <paramref name="input"/> được tuần tự hoá JSON camelCase (punches / leaves / missions / ots / lateEarly; giờ = phút từ 00:00
    /// của ngày công). Mặc định: người gọi là <see cref="SetupUserId"/>, pháp nhân có lịch.
    /// </summary>
    public Task<GoldenEngineResult> SimulateAsync(Guid shiftId, string dayKind, object input, Guid? userId = null)
        => SimulateRawAsync(shiftId, dayKind, System.Text.Json.JsonSerializer.Serialize(input, SimulateJson), userId);

    /// <summary>Như <see cref="SimulateAsync"/> nhưng truyền thẳng chuỗi JSON (để thử JSON hỏng) và mọi tham số khác.</summary>
    public async Task<GoldenEngineResult> SimulateRawAsync(Guid? shiftId, string? dayKind, string? inputJson, Guid? userId = null,
        Guid? legalEntityId = null, bool debug = false)
    {
        using var multi = await Connection.QueryMultipleAsync("sp_Ta_Timecard_Simulate",
            new
            {
                CurrentUserId = userId ?? SetupUserId,
                LegalEntityId = legalEntityId ?? LegalEntityId,
                ShiftId = shiftId,
                DayKind = dayKind,
                InputJson = inputJson,
                IsDebug = debug
            }, Transaction, commandType: CommandType.StoredProcedure);

        var days = (await multi.ReadAsync<GoldenDayRow>()).ToList();
        var otRows = (await multi.ReadAsync<GoldenOtRow>()).ToList();
        var debugSets = new List<IReadOnlyList<IDictionary<string, object>>>();
        while (!multi.IsConsumed)
            debugSets.Add((await multi.ReadAsync()).Select(r => (IDictionary<string, object>)r).ToList());
        return new GoldenEngineResult(days, otRows, debugSets);
    }
}

/// <summary>Người gọi engine: người dùng thật, người dùng không tồn tại, hoặc không có người dùng (NULL).</summary>
public readonly record struct GoldenCaller(Guid? UserId)
{
    public static GoldenCaller User(Guid userId) => new(userId);
    public static GoldenCaller UnknownUser => new(Guid.NewGuid());
    public static GoldenCaller Nobody => new((Guid?)null);
}

public sealed record GoldenEngineResult(
    IReadOnlyList<GoldenDayRow> Days,
    IReadOnlyList<GoldenOtRow> OtRows,
    IReadOnlyList<IReadOnlyList<IDictionary<string, object>>> DebugSets);
