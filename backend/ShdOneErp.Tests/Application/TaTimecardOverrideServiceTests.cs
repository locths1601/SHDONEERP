using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T32 — sửa tay ngày công ở tầng service (EF InMemory): danh sách trường được sửa, lý do bắt buộc, tối đa một sửa tay đang hiệu
/// lực cho mỗi trường (dòng cũ bị vô hiệu, lịch sử giữ lại), gỡ sửa tay, quyền <c>ta.timecard.edit</c> theo pháp nhân của ngày,
/// phiên bản dòng, kỳ đã khóa, nhật ký. Giữ qua tính lại (G17) và chỉ mục duy nhất thật: Integration/TaTimecardOverrideSqlIntegrationTests.
/// </summary>
public class TaTimecardOverrideServiceTests
{
    private const string Edit = "ta.timecard.edit";
    private const string View = "ta.timecard.view";

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private static readonly DateOnly Day = new(2099, 3, 2);

    public TaTimecardOverrideServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        _currentUser.Setup(u => u.Username).Returns("hr");
        Grant(Edit, _le);
        Grant(View, _le);
    }

    private void Grant(string permission, Guid legalEntityId)
        => _permissions.Setup(p => p.HasPermissionAsync(_userId, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

    private void Revoke(string permission, Guid legalEntityId)
        => _permissions.Setup(p => p.HasPermissionAsync(_userId, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(false);

    private ShdOneErpDbContext CreateContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .AddInterceptors(new AuditSaveChangesInterceptor(_currentUser.Object))
            .Options);

    private TaTimecardOverrideService Service(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object, new TaPeriodLockGuard(c));

    private static async Task<TaTimecardDay> AddDayAsync(ShdOneErpDbContext c, Guid legalEntityId, decimal workingCard = 0.99m)
    {
        var day = new TaTimecardDay(Guid.NewGuid(), Day,
            new TaTimecardDayValues { LegalEntityId = legalEntityId, WorkingMinutes = 465, WorkingCardCount = workingCard, RecognizedCardCount = workingCard },
            Guid.NewGuid(), DateTime.UtcNow)
        {
            RowVersion = Guid.NewGuid().ToByteArray()[..8]
        };
        c.TaTimecardDays.Add(day);
        await c.SaveChangesAsync();
        return day;
    }

    private static SetTaTimecardOverrideRequest Set(TaTimecardDay day, string field, decimal value, string? reason = "HR xác nhận đi làm đủ")
        => new() { FieldName = field, Value = value, Reason = reason, RowVersionBase64 = Convert.ToBase64String(day.RowVersion) };

    private static string Version(TaTimecardDay day) => Convert.ToBase64String(day.RowVersion);

    private static Task<List<TaTimecardDayOverride>> OverridesAsync(ShdOneErpDbContext c, Guid dayId)
        => c.TaTimecardDayOverrides.AsNoTracking().Where(o => o.TimecardDayId == dayId).OrderBy(o => o.CreatedAtUtc).ToListAsync();

    // ------------------------------------------------------------------ Ghi sửa tay

    [Fact]
    public async Task Set_RecordsTheOverride_WithItsReasonAuthorAndTime_AndFlagsTheDay_WithoutTouchingTheEngineValue()
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _le);

        var result = await Service(c).SetAsync(day.Id, Set(day, "WorkingCardCount", 1m));

        result.Success.Should().BeTrue(result.Message);
        var saved = (await OverridesAsync(c, day.Id)).Should().ContainSingle().Subject;
        (saved.FieldName, saved.OverrideValue, saved.Reason, saved.IsActive, saved.CreatedByUserId).Should().Be(("WorkingCardCount", 1m, "HR xác nhận đi làm đủ", true, _userId));
        saved.CreatedAtUtc.Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromMinutes(1));
        result.Data!.OverrideId.Should().Be(saved.Id);

        var stored = await c.TaTimecardDays.AsNoTracking().SingleAsync(d => d.Id == day.Id);
        stored.HasOverride.Should().BeTrue();
        stored.WorkingCardCount.Should().Be(0.99m, "cột engine giữ giá trị bộ tính công (D11)");
    }

    [Theory]
    [InlineData("FirstIn")]
    [InlineData("DayType")]
    [InlineData("CalculationStatus")]
    [InlineData("RequiredMinutes")]           // thông số của ca, không phải kết quả
    [InlineData("ShiftCardCount")]
    [InlineData("LeaveMinutes")]              // tổng, suy từ ba loại nghỉ
    [InlineData("TotalOtMinutes")]            // tổng, suy từ 10 mức
    [InlineData("workingCardCount")]          // phân biệt hoa thường: đúng tên cột
    [InlineData("")]
    public async Task Set_RefusesAFieldOutsideTheWhitelist(string field)
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _le);

        var result = await Service(c).SetAsync(day.Id, Set(day, field, 1m));

        result.ErrorCode.Should().Be("TA_OVERRIDE_FIELD_NOT_ALLOWED");
        (await OverridesAsync(c, day.Id)).Should().BeEmpty();
    }

    [Fact]
    public void TheWhitelist_IsTheNumericResultColumns_EachMappedToAnEngineColumnOfTheDay()
    {
        TaTimecardOverrideFields.All.Should().HaveCount(30);
        foreach (var field in TaTimecardOverrideFields.All)
        {
            var property = typeof(TaTimecardDayValues).GetProperty(field.Name);
            property.Should().NotBeNull($"{field.Name} phải là một cột engine của ngày công");
            property!.PropertyType.Should().Be(field.Kind == TaTimecardOverrideKind.Minutes ? typeof(int) : typeof(decimal));
        }
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Set_RequiresAReason(string? reason)
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _le);

        var result = await Service(c).SetAsync(day.Id, Set(day, "WorkingCardCount", 1m, reason));

        result.ErrorCode.Should().Be("TA_OVERRIDE_REASON_REQUIRED");
        (await OverridesAsync(c, day.Id)).Should().BeEmpty();
    }

    [Fact]
    public async Task Set_RefusesAReasonLongerThanTheColumn()
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _le);

        (await Service(c).SetAsync(day.Id, Set(day, "WorkingCardCount", 1m, new string('x', 1001)))).ErrorCode.Should().Be("TA_OVERRIDE_REASON_TOO_LONG");
    }

    [Theory]
    [InlineData("WorkingMinutes", -1)]
    [InlineData("WorkingMinutes", 1441)]
    [InlineData("WorkingMinutes", 30.5)]       // phút là số nguyên
    [InlineData("WorkingCardCount", -0.5)]
    [InlineData("WorkingCardCount", 10.001)]
    [InlineData("WorkingCardCount", 0.1234)]   // công tối đa 3 chữ số thập phân
    public async Task Set_RefusesAValueOutOfRangeForTheField(string field, double value)
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _le);

        (await Service(c).SetAsync(day.Id, Set(day, field, (decimal)value))).ErrorCode.Should().Be("TA_OVERRIDE_VALUE_INVALID");
    }

    [Theory]
    [InlineData("WorkingMinutes", 0)]
    [InlineData("Ot10Minutes", 1440)]
    [InlineData("AbsentCardCount", 0)]
    [InlineData("RecognizedCardCount", 10)]
    [InlineData("HolidayCardCount", 0.125)]
    public async Task Set_AcceptsTheBoundsOfEachKindOfField(string field, double value)
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _le);

        (await Service(c).SetAsync(day.Id, Set(day, field, (decimal)value))).Success.Should().BeTrue();
    }

    [Fact]
    public async Task Set_AgainOnTheSameField_DeactivatesTheOldOverride_KeepsItAsHistory_AndLeavesOneActive()
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _le);
        var service = Service(c);
        (await service.SetAsync(day.Id, Set(day, "WorkingCardCount", 1m))).Success.Should().BeTrue();
        (await service.SetAsync(day.Id, Set(day, "CalculatedLateMinutes", 0m))).Success.Should().BeTrue();

        var second = await service.SetAsync(day.Id, Set(day, "WorkingCardCount", 0.5m, "Chỉ làm buổi sáng"));

        second.Success.Should().BeTrue(second.Message);
        var rows = (await OverridesAsync(c, day.Id)).Where(o => o.FieldName == "WorkingCardCount").ToList();
        rows.Should().HaveCount(2, "lịch sử sửa tay được giữ");
        var old = rows.Single(o => !o.IsActive);
        (old.OverrideValue, old.DeactivatedByUserId).Should().Be((1m, _userId));
        old.DeactivatedAtUtc.Should().NotBeNull();
        var active = rows.Single(o => o.IsActive);
        (active.OverrideValue, active.Reason).Should().Be((0.5m, "Chỉ làm buổi sáng"));
        (await OverridesAsync(c, day.Id)).Single(o => o.FieldName == "CalculatedLateMinutes").IsActive.Should().BeTrue("trường khác không bị đụng");
    }

    // ------------------------------------------------------------------ Gỡ sửa tay

    [Fact]
    public async Task Remove_DeactivatesTheActiveOverride_KeepsTheRow_AndClearsTheFlagWhenNoneIsLeft()
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _le);
        var service = Service(c);
        await service.SetAsync(day.Id, Set(day, "WorkingCardCount", 1m));
        await service.SetAsync(day.Id, Set(day, "CalculatedLateMinutes", 0m));

        (await service.RemoveAsync(day.Id, "WorkingCardCount", Version(day))).Success.Should().BeTrue();
        (await c.TaTimecardDays.AsNoTracking().SingleAsync(d => d.Id == day.Id)).HasOverride.Should().BeTrue("còn sửa tay giờ trễ");

        (await service.RemoveAsync(day.Id, "CalculatedLateMinutes", Version(day))).Success.Should().BeTrue();

        var rows = await OverridesAsync(c, day.Id);
        rows.Should().HaveCount(2).And.OnlyContain(o => !o.IsActive && o.DeactivatedByUserId == _userId && o.DeactivatedAtUtc != null);
        var stored = await c.TaTimecardDays.AsNoTracking().SingleAsync(d => d.Id == day.Id);
        stored.HasOverride.Should().BeFalse();
        stored.WorkingCardCount.Should().Be(0.99m, "gỡ sửa tay = quay về giá trị bộ tính công");
    }

    [Fact]
    public async Task Remove_WithoutAnActiveOverrideForThatField_IsNotFound()
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _le);

        (await Service(c).RemoveAsync(day.Id, "WorkingCardCount", Version(day))).ErrorCode.Should().Be("NOT_FOUND");
    }

    // ------------------------------------------------------------------ Quyền, phiên bản, kỳ khóa, ngày không tồn tại

    [Fact]
    public async Task ViewWithoutEdit_IsForbidden_ForSettingAndRemoving()
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _le);
        await Service(c).SetAsync(day.Id, Set(day, "WorkingCardCount", 1m));
        Revoke(Edit, _le);

        (await Service(c).SetAsync(day.Id, Set(day, "WorkingCardCount", 0.5m))).ErrorCode.Should().Be("FORBIDDEN");
        (await Service(c).RemoveAsync(day.Id, "WorkingCardCount", Version(day))).ErrorCode.Should().Be("FORBIDDEN");
        (await OverridesAsync(c, day.Id)).Should().ContainSingle().Which.OverrideValue.Should().Be(1m);
    }

    [Fact]
    public async Task EditAtAnotherLegalEntity_DoesNotOpenThisDay()
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _otherLe);

        (await Service(c).SetAsync(day.Id, Set(day, "WorkingCardCount", 1m))).ErrorCode.Should().Be("FORBIDDEN");
    }

    /// <summary>T38 (TBD – default applied, tách nhiệm vụ): HR không sửa tay / gỡ sửa tay ngày công của hồ sơ nhân viên của chính mình.</summary>
    [Fact]
    public async Task TheSignedInUsersOwnTimecardDay_CannotBeOverridden_NorHaveAnOverrideRemoved()
    {
        await using var c = CreateContext();
        var me = new ShdOneErp.Domain.Entities.Hrm.Employee("NV777", Guid.NewGuid(), _userId, _le, null, null, "Phòng thử", "Nhân viên", "Other",
            "FullTime", null, new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        c.Employees.Add(me);
        var day = new TaTimecardDay(me.Id, Day,
            new TaTimecardDayValues { LegalEntityId = _le, WorkingMinutes = 465, WorkingCardCount = 0.99m, RecognizedCardCount = 0.99m },
            Guid.NewGuid(), DateTime.UtcNow)
        {
            RowVersion = Guid.NewGuid().ToByteArray()[..8]
        };
        c.TaTimecardDays.Add(day);
        // Sửa tay có sẵn do người khác ghi.
        c.TaTimecardDayOverrides.Add(new TaTimecardDayOverride(day.Id, "WorkingCardCount", 1m, "HR khác xác nhận", Guid.NewGuid(), DateTime.UtcNow));
        await c.SaveChangesAsync();

        var set = await Service(c).SetAsync(day.Id, Set(day, "WorkingMinutes", 480m));
        var removed = await Service(c).RemoveAsync(day.Id, "WorkingCardCount", Version(day));

        set.ErrorCode.Should().Be("FORBIDDEN");
        set.Message.Should().Contain("chính mình");
        removed.ErrorCode.Should().Be("FORBIDDEN");
        (await OverridesAsync(c, day.Id)).Should().ContainSingle().Which.IsActive.Should().BeTrue();
    }

    [Fact]
    public async Task WithoutASession_IsUnauthorized()
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _le);
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);

        (await Service(c).SetAsync(day.Id, Set(day, "WorkingCardCount", 1m))).ErrorCode.Should().Be("UNAUTHORIZED");
    }

    [Fact]
    public async Task AStaleVersionOfTheDay_IsAConflict()
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _le);
        var stale = Convert.ToBase64String(Guid.NewGuid().ToByteArray()[..8]);

        (await Service(c).SetAsync(day.Id, Set(day, "WorkingCardCount", 1m) with { RowVersionBase64 = stale })).ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        (await Service(c).RemoveAsync(day.Id, "WorkingCardCount", stale)).ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        (await OverridesAsync(c, day.Id)).Should().BeEmpty();
    }

    [Fact]
    public async Task ADayInsideALockedPeriod_IsRefused()
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _le);
        var period = new TaTimecardPeriod(_le, "2099-03", new DateOnly(2099, 3, 1), new DateOnly(2099, 3, 31), null);
        foreach (var step in new[] { TaPeriodStatuses.EmployeeConfirming, TaPeriodStatuses.ManagerApproving, TaPeriodStatuses.Locked })
            period.TransitionTo(step, null, Guid.NewGuid(), DateTime.UtcNow);
        c.TaTimecardPeriods.Add(period);
        await c.SaveChangesAsync();

        (await Service(c).SetAsync(day.Id, Set(day, "WorkingCardCount", 1m))).ErrorCode.Should().Be(TaPeriodLock.ErrorCode);
        (await Service(c).RemoveAsync(day.Id, "WorkingCardCount", Version(day))).ErrorCode.Should().Be(TaPeriodLock.ErrorCode);
    }

    [Fact]
    public async Task AnUnknownOrSoftDeletedDay_IsNotFound()
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _le);
        day.SoftDelete(Guid.NewGuid(), DateTime.UtcNow);
        await c.SaveChangesAsync();

        (await Service(c).SetAsync(Guid.NewGuid(), Set(day, "WorkingCardCount", 1m))).ErrorCode.Should().Be("NOT_FOUND");
        (await Service(c).SetAsync(day.Id, Set(day, "WorkingCardCount", 1m))).ErrorCode.Should().Be("NOT_FOUND");
    }

    [Fact]
    public async Task SettingAndRemoving_AreAudited()
    {
        await using var c = CreateContext();
        var day = await AddDayAsync(c, _le);
        await Service(c).SetAsync(day.Id, Set(day, "WorkingCardCount", 1m));
        await Service(c).RemoveAsync(day.Id, "WorkingCardCount", Version(day));

        var audits = await c.Set<AuditLog>().AsNoTracking().Where(a => a.EntityName == nameof(TaTimecardDayOverride)).ToListAsync();
        audits.Select(a => a.Action).Should().Contain("Insert").And.HaveCountGreaterThanOrEqualTo(2);
        audits.Should().OnlyContain(a => a.UserId == _userId);
        audits.Should().Contain(a => a.Action == "Insert" && a.NewValues != null && a.NewValues.Contains("WorkingCardCount") && a.NewValues.Contains("Reason"));
        audits.Should().Contain(a => a.Action != "Insert" && a.AffectedColumns != null && a.AffectedColumns.Contains("IsActive"), "gỡ sửa tay ghi nhật ký vô hiệu");
    }
}
