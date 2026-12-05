using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Application.Modules.Ta.Validators;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>TA-1 — thiết lập chấm công và lịch: quy tắc domain + service (phạm vi, tham chiếu, chồng lấn, đổi ca).</summary>
public class TaSetupScheduleTests
{
    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();

    public TaSetupScheduleTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        _permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
    }

    private ShdOneErpDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        var context = new ShdOneErpDbContext(options);
        foreach (var (id, code) in new[] { (_le, "SHD"), (_otherLe, "SHD2") })
        {
            var le = new LegalEntity(code, $"Pháp nhân {code}", status: ShdOneErp.Domain.Enums.EntityStatus.Active);
            typeof(LegalEntity).GetProperty("Id")!.SetValue(le, id);
            context.LegalEntities.Add(le);
        }
        context.SaveChanges();
        return context;
    }

    private TaSetupWriteService Setup(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object);
    private TaScheduleWriteService Schedule(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object);

    private static string Rv(byte[] rowVersion) => Convert.ToBase64String(rowVersion);

    private static TaShiftPeriodValues Work(int from, int to) => new(from, to, true, true, true, 0, false);
    private static TaShiftPeriodValues Break(int from, int to) => new(from, to, false, false, false, 0, false);

    private static TaShiftValues OfficeShift(Guid? otScaleSetId = null, params TaShiftPeriodValues[] extra)
        => new(null, 1m, null, null, null, otScaleSetId, false,
            new[] { Work(480, 720), Break(720, 780), Work(780, 1020) }.Concat(extra).ToList());

    // ------------------------------------------------------------------ Domain: ca

    [Fact]
    public void Shift_ComputesTheoryMinutes_FromWorkingNonOtPeriods()
    {
        var shift = new TaShift(null, "HC", "Hành chính", OfficeShift(), _userId);

        shift.TheoryNonOtMinutes.Should().Be(480);
        shift.Periods.Select(p => p.Seq).Should().Equal(1, 2, 3);
    }

    [Fact]
    public void Shift_OvernightPeriod_IsAllowed()
    {
        var shift = new TaShift(null, "DEM", "Ca đêm", new TaShiftValues(null, 1m, null, null, null, null, false,
            new[] { Work(1320, 1560), Break(1560, 1620), Work(1620, 1800) }), _userId);

        shift.TheoryNonOtMinutes.Should().Be(420);
        TaShift.Format(1800).Should().Be("06:00 (+1)");
    }

    [Fact]
    public void Shift_OverlappingPeriods_Throws()
    {
        var act = () => new TaShift(null, "X", "X", new TaShiftValues(null, 1m, null, null, null, null, false,
            new[] { Work(480, 720), Work(700, 1020) }), _userId);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_PERIOD_OVERLAP");
    }

    [Fact]
    public void Shift_BreakPeriodWithOt_Throws()
    {
        var act = () => new TaShift(null, "X", "X", new TaShiftValues(null, 1m, null, null, null, Guid.NewGuid(), false,
            new[] { Work(480, 720), new TaShiftPeriodValues(720, 780, false, false, false, 1, false) }), _userId);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_BREAK_PERIOD_FLAGS");
    }

    [Fact]
    public void Shift_OtPeriod_RequiresOtScaleSet()
    {
        var act = () => new TaShift(null, "X", "X", OfficeShift(null, new TaShiftPeriodValues(1020, 1140, true, false, false, 1, true)), _userId);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_OT_SCALE_REQUIRED");
    }

    [Fact]
    public void Shift_LunchOt_DeclaredAsWorkingOtPeriod_IsAllowed()
    {
        var shift = new TaShift(null, "HC_OT", "HC có OT trưa", new TaShiftValues(null, 1m, null, null, null, Guid.NewGuid(), false,
            new[] { Work(480, 720), new TaShiftPeriodValues(720, 780, true, false, false, 1, false), Work(780, 1020) }), _userId);

        shift.TheoryNonOtMinutes.Should().Be(480);
        shift.UsedOtIndexes.Should().Equal((byte)1);
    }

    // ------------------------------------------------------------------ Domain: rule chung

    [Fact]
    public void GeneralRule_Threshold_RequiresIncreasingSteps()
    {
        var values = new TaGeneralRuleValues(0, 1, 2, 1, false, 0, 0, 2, TaCardCountModes.Threshold,
            new[] { new TaCardCountThreshold(240, 0.5m), new TaCardCountThreshold(420, 0.5m) }, null);

        var act = () => new TaGeneralRule(null, "TH", "Ngưỡng", values, _userId);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_THRESHOLD_NOT_INCREASING");
    }

    [Fact]
    public void GeneralRule_Threshold_SerializesSortedSteps()
    {
        var values = new TaGeneralRuleValues(0, 1, 2, 1, false, 0, 0, 2, TaCardCountModes.Threshold,
            new[] { new TaCardCountThreshold(420, 1m), new TaCardCountThreshold(240, 0.5m) }, null);

        var rule = new TaGeneralRule(null, "TH", "Ngưỡng", values, _userId);

        rule.GetThresholds().Select(t => t.MinMinutes).Should().Equal(240, 420);
        rule.CardCountThresholdsJson.Should().Contain("minMinutes");
    }

    [Fact]
    public void GeneralRule_RatioMode_DropsThresholds()
    {
        var values = new TaGeneralRuleValues(0, 1, 2, 1, false, 0, 0, 2, TaCardCountModes.Ratio,
            new[] { new TaCardCountThreshold(240, 0.5m) }, null);

        new TaGeneralRule(null, "R", "Tỷ lệ", values, _userId).CardCountThresholdsJson.Should().BeNull();
    }

    [Fact]
    public void OtScaleSet_DuplicateDayTypeNight_Throws()
    {
        var act = () => new TaOtScaleSet(null, "OT", "OT", new[]
        {
            new TaOtScaleLineValues(1, "OT ngày thường", TaDayTypes.Workday, false, 150),
            new TaOtScaleLineValues(2, "OT ngày thường 2", TaDayTypes.Workday, false, 200)
        }, _userId);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_OT_DAYTYPE_DUPLICATE");
    }

    [Fact]
    public void LeaveType_DeductBalance_OnlyForPaid()
    {
        var act = () => new TaLeaveType(null, "BHXH", "Ốm BHXH",
            new TaLeaveTypeValues(TaLeavePayTypes.SocialInsurance, true, true, true, false, false, null, 1), _userId);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_DEDUCT_ONLY_PAID");
    }

    [Fact]
    public void DailyPattern_OffDay_NeverRequired()
    {
        new TaDailyPattern(null, "OFF", "Nghỉ", null, requiredOneShift: true, _userId).RequiredOneShift.Should().BeFalse();
    }

    // ------------------------------------------------------------------ Service: thiết lập

    [Fact]
    public async Task CreateShift_RuleOfOtherLegalEntity_IsRejected()
    {
        await using var c = CreateContext();
        var svc = Setup(c);
        var rule = await svc.CreateLogRuleAsync(new CreateTaLogRuleRequest { LegalEntityId = _otherLe, Code = "LOG2", Name = "Log PN2" });
        rule.Success.Should().BeTrue();

        var result = await svc.CreateShiftAsync(new CreateTaShiftRequest
        {
            LegalEntityId = _le, Code = "HC", Name = "HC", LogRuleId = rule.Data,
            Periods = new() { new TaShiftPeriodDto { StartOffsetMinutes = 480, EndOffsetMinutes = 1020, IsWorking = true, UseForCardCount = true, IsRequired = true } }
        });

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("REFERENCE_SCOPE_MISMATCH");
    }

    [Fact]
    public async Task CreateShift_OtIndexMissingInScale_IsRejected()
    {
        await using var c = CreateContext();
        var svc = Setup(c);
        var set = await svc.CreateOtScaleSetAsync(new CreateTaOtScaleSetRequest
        {
            Code = "OTVN", Name = "OT luật VN",
            Lines = new() { new TaOtScaleLineDto { OtIndex = 1, Name = "Ngày thường", DayType = TaDayTypes.Workday, RatePercent = 150 } }
        });
        set.Success.Should().BeTrue();

        var result = await svc.CreateShiftAsync(new CreateTaShiftRequest
        {
            Code = "HC", Name = "HC", OtScaleSetId = set.Data,
            Periods = new()
            {
                new TaShiftPeriodDto { StartOffsetMinutes = 480, EndOffsetMinutes = 1020, IsWorking = true, UseForCardCount = true, IsRequired = true },
                new TaShiftPeriodDto { StartOffsetMinutes = 1020, EndOffsetMinutes = 1140, IsWorking = true, OtIndex = 2 }
            }
        });

        result.ErrorCode.Should().Be("OT_INDEX_NOT_IN_SCALE");
    }

    [Fact]
    public async Task CreateCode_DuplicateBetweenGlobalAndLegalEntity_IsRejected()
    {
        await using var c = CreateContext();
        var svc = Setup(c);
        (await svc.CreateLogRuleAsync(new CreateTaLogRuleRequest { Code = "std", Name = "Chuẩn" })).Success.Should().BeTrue();

        var dup = await svc.CreateLogRuleAsync(new CreateTaLogRuleRequest { LegalEntityId = _le, Code = "STD", Name = "Chuẩn PN" });

        dup.ErrorCode.Should().Be("DUPLICATE_CODE");
    }

    [Fact]
    public async Task CreateGlobalItem_WithoutGlobalPermission_IsForbidden()
    {
        _permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), TaSetupWriteService.ManagePermission, It.IsAny<CancellationToken>())).ReturnsAsync(false);
        await using var c = CreateContext();

        var result = await Setup(c).CreateLogRuleAsync(new CreateTaLogRuleRequest { Code = "G", Name = "G" });

        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task UpdateShift_ReplacesPeriods_AndChecksRowVersion()
    {
        await using var c = CreateContext();
        var svc = Setup(c);
        var shift = new TaShift(null, "HC", "HC", OfficeShift(), _userId);
        c.TaShifts.Add(shift);
        await c.SaveChangesAsync();

        var update = new UpdateTaShiftRequest
        {
            Name = "HC mới", RowVersionBase64 = Rv(shift.RowVersion),
            Periods = new() { new TaShiftPeriodDto { StartOffsetMinutes = 450, EndOffsetMinutes = 990, IsWorking = true, UseForCardCount = true, IsRequired = true } }
        };
        (await svc.UpdateShiftAsync(shift.Id, update)).Success.Should().BeTrue();

        var reloaded = await c.TaShifts.Include(s => s.Periods).AsNoTracking().FirstAsync(s => s.Id == shift.Id);
        reloaded.Periods.Should().ContainSingle().Which.StartOffsetMinutes.Should().Be(450);
        reloaded.TheoryNonOtMinutes.Should().Be(540);
        (await c.Set<TaShiftPeriod>().CountAsync()).Should().Be(1);

        var stale = await svc.UpdateShiftAsync(shift.Id, new UpdateTaShiftRequest { Name = "X", RowVersionBase64 = "AAAAAAAAB9E=", Periods = update.Periods });
        stale.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
    }

    [Fact]
    public async Task DeactivateShift_UsedByActiveDailyPattern_IsBlocked()
    {
        await using var c = CreateContext();
        var shift = new TaShift(null, "HC", "HC", OfficeShift(), _userId);
        c.TaShifts.Add(shift);
        c.TaDailyPatterns.Add(new TaDailyPattern(null, "D_HC", "Ngày HC", shift.Id, true, _userId));
        await c.SaveChangesAsync();

        var result = await Setup(c).ChangeStatusAsync(TaSetupKeys.Shifts, shift.Id, activate: false, new ChangeTaStatusRequest { RowVersionBase64 = Rv(shift.RowVersion) });

        result.ErrorCode.Should().Be("HAS_DEPENDENT_RECORDS");
    }

    [Fact]
    public async Task SaveLegalEntitySetting_CreatesThenUpdates()
    {
        await using var c = CreateContext();
        var svc = Setup(c);

        (await svc.SaveLegalEntitySettingAsync(_le, new SaveTaLegalEntitySettingRequest { NightStartMinutes = 1320, NightEndMinutes = 360, ConfirmationDays = 5 }))
            .Success.Should().BeTrue();
        var created = await c.TaLegalEntitySettings.SingleAsync();
        created.ConfirmationDays.Should().Be(5);

        (await svc.SaveLegalEntitySettingAsync(_le, new SaveTaLegalEntitySettingRequest
        {
            NightStartMinutes = 1320, NightEndMinutes = 360, ConfirmationDays = 2, RowVersionBase64 = Rv(created.RowVersion)
        })).Success.Should().BeTrue();
        (await c.TaLegalEntitySettings.SingleAsync()).ConfirmationDays.Should().Be(2);
    }

    // ------------------------------------------------------------------ Service: lịch

    private async Task<(Guid weekly, Guid workDay, Guid offDay)> SeedPatternsAsync(ShdOneErpDbContext c, Guid? legalEntityId = null)
    {
        var shift = new TaShift(legalEntityId, "HC" + Guid.NewGuid().ToString("N")[..4], "HC", OfficeShift(), _userId);
        var work = new TaDailyPattern(legalEntityId, "W" + Guid.NewGuid().ToString("N")[..4], "Đi làm", shift.Id, true, _userId);
        var off = new TaDailyPattern(legalEntityId, "O" + Guid.NewGuid().ToString("N")[..4], "Nghỉ", null, false, _userId);
        var weekly = new TaWeeklyPattern(legalEntityId, "T2T6" + Guid.NewGuid().ToString("N")[..4], "T2–T6",
            new[] { work.Id, work.Id, work.Id, work.Id, work.Id, off.Id, off.Id }, _userId);
        c.TaShifts.Add(shift);
        c.TaDailyPatterns.AddRange(work, off);
        c.TaWeeklyPatterns.Add(weekly);
        await c.SaveChangesAsync();
        return (weekly.Id, work.Id, off.Id);
    }

    [Fact]
    public async Task CreateAssignment_AfterOpenEnded_AutoClosesPrevious()
    {
        await using var c = CreateContext();
        var (weekly, _, _) = await SeedPatternsAsync(c);
        var svc = Schedule(c);

        (await svc.CreateAssignmentAsync(new CreateTaScheduleAssignmentRequest
        {
            ScopeType = TaScheduleScopeTypes.LegalEntity, ScopeId = _le, WeeklyPatternId = weekly, EffectiveFrom = new DateTime(2026, 1, 1)
        })).Success.Should().BeTrue();

        var second = await svc.CreateAssignmentAsync(new CreateTaScheduleAssignmentRequest
        {
            ScopeType = TaScheduleScopeTypes.LegalEntity, ScopeId = _le, WeeklyPatternId = weekly, EffectiveFrom = new DateTime(2026, 7, 1)
        });

        second.Success.Should().BeTrue();
        var rows = await c.TaScheduleAssignments.OrderBy(a => a.EffectiveFrom).ToListAsync();
        rows[0].EffectiveTo.Should().Be(new DateOnly(2026, 6, 30));
        rows[1].EffectiveTo.Should().BeNull();
    }

    [Fact]
    public async Task CreateAssignment_OverlapWithClosedRange_IsRejected()
    {
        await using var c = CreateContext();
        var (weekly, _, _) = await SeedPatternsAsync(c);
        var svc = Schedule(c);
        await svc.CreateAssignmentAsync(new CreateTaScheduleAssignmentRequest
        {
            ScopeType = TaScheduleScopeTypes.LegalEntity, ScopeId = _le, WeeklyPatternId = weekly,
            EffectiveFrom = new DateTime(2026, 1, 1), EffectiveTo = new DateTime(2026, 12, 31)
        });

        var result = await svc.CreateAssignmentAsync(new CreateTaScheduleAssignmentRequest
        {
            ScopeType = TaScheduleScopeTypes.LegalEntity, ScopeId = _le, WeeklyPatternId = weekly, EffectiveFrom = new DateTime(2026, 6, 1)
        });

        result.ErrorCode.Should().Be("SCHEDULE_OVERLAP");
    }

    [Fact]
    public async Task CreateAssignment_PatternOfOtherLegalEntity_IsRejected()
    {
        await using var c = CreateContext();
        var (weekly, _, _) = await SeedPatternsAsync(c, _otherLe);

        var result = await Schedule(c).CreateAssignmentAsync(new CreateTaScheduleAssignmentRequest
        {
            ScopeType = TaScheduleScopeTypes.LegalEntity, ScopeId = _le, WeeklyPatternId = weekly, EffectiveFrom = new DateTime(2026, 1, 1)
        });

        result.ErrorCode.Should().Be("REFERENCE_SCOPE_MISMATCH");
    }

    [Fact]
    public async Task CreateAssignment_Global_WithScopeId_IsRejected()
    {
        await using var c = CreateContext();
        var (weekly, _, _) = await SeedPatternsAsync(c);

        var result = await Schedule(c).CreateAssignmentAsync(new CreateTaScheduleAssignmentRequest
        {
            ScopeType = TaScheduleScopeTypes.Global, ScopeId = _le, WeeklyPatternId = weekly, EffectiveFrom = new DateTime(2026, 1, 1)
        });

        result.ErrorCode.Should().Be("GLOBAL_SCOPE_HAS_ID");
    }

    [Fact]
    public void IsoDay_MapsMondayToOne_SundayToSeven()
    {
        TaScheduleWriteService.IsoDay(new DateOnly(2026, 12, 7)).Should().Be(1); // Thứ 2
        TaScheduleWriteService.IsoDay(new DateOnly(2026, 12, 13)).Should().Be(7); // Chủ nhật
    }

    [Fact]
    public void ScheduleAssignment_LegalEntityScope_MustMatchLegalEntity()
    {
        var act = () => new TaScheduleAssignment(TaScheduleScopeTypes.LegalEntity, Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            new DateOnly(2026, 1, 1), null, null, null);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_SCOPE_LEGAL_ENTITY_MISMATCH");
    }

    // ------------------------------------------------------------------ Rà soát TA-1 (2026-12-05)

    [Fact]
    public async Task ActivateShift_WithInactiveRule_IsBlocked()
    {
        await using var c = CreateContext();
        var rule = new TaLogRule(null, "LOG", "Log", 120, 240, 240, 360, 1, _userId);
        c.TaLogRules.Add(rule);
        var shift = new TaShift(null, "HC", "HC", OfficeShift() with { LogRuleId = rule.Id }, _userId);
        c.TaShifts.Add(shift);
        await c.SaveChangesAsync();
        var svc = Setup(c);

        // Ngừng ca → ngừng được rule → bật lại ca phải bị chặn vì rule đã ngừng.
        (await svc.ChangeStatusAsync(TaSetupKeys.Shifts, shift.Id, false, new ChangeTaStatusRequest { RowVersionBase64 = Rv(shift.RowVersion) })).Success.Should().BeTrue();
        (await svc.ChangeStatusAsync(TaSetupKeys.LogRules, rule.Id, false, new ChangeTaStatusRequest { RowVersionBase64 = Rv(rule.RowVersion) })).Success.Should().BeTrue();

        var result = await svc.ChangeStatusAsync(TaSetupKeys.Shifts, shift.Id, true, new ChangeTaStatusRequest { RowVersionBase64 = Rv(shift.RowVersion) });

        result.ErrorCode.Should().Be("REFERENCE_INACTIVE");
        (await c.TaShifts.AsNoTracking().FirstAsync(s => s.Id == shift.Id)).IsActive.Should().BeFalse();
    }

    [Fact]
    public async Task ActivateWeeklyPattern_WithInactiveDailyPattern_IsBlocked()
    {
        await using var c = CreateContext();
        var (weeklyId, workDay, _) = await SeedPatternsAsync(c);
        var svc = Setup(c);
        var weekly = await c.TaWeeklyPatterns.FirstAsync(w => w.Id == weeklyId);
        var day = await c.TaDailyPatterns.FirstAsync(d => d.Id == workDay);

        (await svc.ChangeStatusAsync(TaSetupKeys.WeeklyPatterns, weeklyId, false, new ChangeTaStatusRequest { RowVersionBase64 = Rv(weekly.RowVersion) })).Success.Should().BeTrue();
        (await svc.ChangeStatusAsync(TaSetupKeys.DailyPatterns, workDay, false, new ChangeTaStatusRequest { RowVersionBase64 = Rv(day.RowVersion) })).Success.Should().BeTrue();

        var result = await svc.ChangeStatusAsync(TaSetupKeys.WeeklyPatterns, weeklyId, true, new ChangeTaStatusRequest { RowVersionBase64 = Rv(weekly.RowVersion) });

        result.ErrorCode.Should().Be("REFERENCE_INACTIVE");
    }

    private Employee AddEmployee(ShdOneErpDbContext c, Guid legalEntityId, string code)
    {
        var e = new Employee(code, Guid.NewGuid(), null, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        c.Employees.Add(e);
        return e;
    }

    [Fact]
    public async Task BulkOverride_FiltersIsoDays_ThenUpsertsAndTakesNewSource()
    {
        await using var c = CreateContext();
        var (_, workDay, offDay) = await SeedPatternsAsync(c);
        var emp = AddEmployee(c, _le, "NV001");
        // Dòng có sẵn từ Import vào Thứ 7 12/12/2026
        c.TaDailyOverrides.Add(new TaDailyOverride(emp.Id, _le, new DateOnly(2026, 12, 12), offDay, TaDailyOverrideSources.Import, "Nhập từ Excel", _userId));
        await c.SaveChangesAsync();

        var result = await Schedule(c).BulkUpsertDailyOverridesAsync(new BulkUpsertTaDailyOverridesRequest
        {
            EmployeeIds = new() { emp.Id }, FromDate = new DateTime(2026, 12, 7), ToDate = new DateTime(2026, 12, 20),
            DailyPatternId = workDay, Source = TaDailyOverrideSources.MissionWeekend, Reason = "Công tác", IsoDaysOfWeek = new() { 6, 7 }
        });

        result.Success.Should().BeTrue();
        result.Data!.Created.Should().Be(3);   // 13/12, 19/12, 20/12
        result.Data.Updated.Should().Be(1);    // 12/12
        var rows = await c.TaDailyOverrides.AsNoTracking().OrderBy(o => o.WorkDate).ToListAsync();
        rows.Select(o => o.WorkDate.Day).Should().Equal(12, 13, 19, 20);
        rows.Should().OnlyContain(o => o.DailyPatternId == workDay && o.Source == TaDailyOverrideSources.MissionWeekend);
    }

    [Fact]
    public async Task BulkOverride_EmployeeOfLegalEntityWithoutPermission_IsForbiddenAndWritesNothing()
    {
        await using var c = CreateContext();
        var (_, workDay, _) = await SeedPatternsAsync(c);
        var mine = AddEmployee(c, _le, "NV001");
        var other = AddEmployee(c, _otherLe, "NV002");
        await c.SaveChangesAsync();
        _permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), TaScheduleWriteService.EditPermission, _otherLe, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(false);

        var result = await Schedule(c).BulkUpsertDailyOverridesAsync(new BulkUpsertTaDailyOverridesRequest
        {
            EmployeeIds = new() { mine.Id, other.Id }, FromDate = new DateTime(2026, 12, 7), ToDate = new DateTime(2026, 12, 8), DailyPatternId = workDay
        });

        result.ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaDailyOverrides.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task UpdateAndDeleteAssignment_WithoutPermission_AreForbidden()
    {
        await using var c = CreateContext();
        var (weekly, _, _) = await SeedPatternsAsync(c);
        var svc = Schedule(c);
        var created = await svc.CreateAssignmentAsync(new CreateTaScheduleAssignmentRequest
        {
            ScopeType = TaScheduleScopeTypes.LegalEntity, ScopeId = _le, WeeklyPatternId = weekly, EffectiveFrom = new DateTime(2026, 1, 1)
        });
        var row = await c.TaScheduleAssignments.AsNoTracking().FirstAsync(a => a.Id == created.Data);
        _permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(false);

        (await svc.UpdateAssignmentAsync(row.Id, new UpdateTaScheduleAssignmentRequest
        {
            WeeklyPatternId = weekly, EffectiveFrom = new DateTime(2026, 2, 1), RowVersionBase64 = Rv(row.RowVersion)
        })).ErrorCode.Should().Be("FORBIDDEN");
        (await svc.DeleteAssignmentAsync(row.Id, Rv(row.RowVersion))).ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaScheduleAssignments.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task CreateGlobalAssignment_NeedsGlobalPermission()
    {
        _permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), TaScheduleWriteService.EditPermission, It.IsAny<CancellationToken>())).ReturnsAsync(false);
        await using var c = CreateContext();
        var (weekly, _, _) = await SeedPatternsAsync(c);

        var result = await Schedule(c).CreateAssignmentAsync(new CreateTaScheduleAssignmentRequest
        {
            ScopeType = TaScheduleScopeTypes.Global, WeeklyPatternId = weekly, EffectiveFrom = new DateTime(2026, 1, 1)
        });

        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Theory]
    [InlineData(61, true)]   // 62 ngày tính cả hai đầu
    [InlineData(62, false)]
    [InlineData(-1, false)]
    public void ResolvedQueryValidator_LimitsRangeTo62Days(int addDays, bool expected)
    {
        var from = new DateTime(2026, 12, 1);
        var query = new TaResolvedScheduleQuery { EmployeeId = Guid.NewGuid(), FromDate = from, ToDate = from.AddDays(addDays) };

        new TaResolvedScheduleQueryValidator().Validate(query).IsValid.Should().Be(expected);
    }

    [Fact]
    public void ResolvedQueryValidator_RequiresEmployee()
    {
        var query = new TaResolvedScheduleQuery { FromDate = new DateTime(2026, 12, 1), ToDate = new DateTime(2026, 12, 31) };

        new TaResolvedScheduleQueryValidator().Validate(query).Errors.Should().Contain(e => e.PropertyName == nameof(TaResolvedScheduleQuery.EmployeeId));
    }

    [Fact]
    public void LegalEntitySettingValidator_RejectsOutOfRangeValues()
    {
        var v = new SaveTaLegalEntitySettingValidator();

        v.Validate(new SaveTaLegalEntitySettingRequest()).IsValid.Should().BeTrue();
        v.Validate(new SaveTaLegalEntitySettingRequest { PeriodStartDay = 29 }).IsValid.Should().BeFalse();
        v.Validate(new SaveTaLegalEntitySettingRequest { NightStartMinutes = 600, NightEndMinutes = 600 }).IsValid.Should().BeFalse();
        v.Validate(new SaveTaLegalEntitySettingRequest { ConfirmationDays = 40 }).IsValid.Should().BeFalse();
    }

    [Theory]
    [InlineData(30, true)]   // 31 ngày tính cả hai đầu
    [InlineData(31, false)]
    [InlineData(-1, false)]
    public void RosterQueryValidator_LimitsRangeTo31Days(int addDays, bool expected)
    {
        var from = new DateTime(2026, 12, 1);

        new TaRosterQueryValidator().Validate(new TaRosterQuery { FromDate = from, ToDate = from.AddDays(addDays) }).IsValid.Should().Be(expected);
    }

    [Theory]
    [InlineData(100, true)]
    [InlineData(101, false)]
    public void RosterQueryValidator_LimitsEmployeeIdsToOnePage(int count, bool expected)
    {
        var from = new DateTime(2026, 12, 1);
        var ids = Enumerable.Range(0, count).Select(_ => Guid.NewGuid()).ToList();

        new TaRosterQueryValidator().Validate(new TaRosterQuery { FromDate = from, ToDate = from, EmployeeIds = ids }).IsValid.Should().Be(expected);
    }
}
