using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Validators;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T05 — HR thêm log chấm công bằng tay và hủy (void) log: giờ địa phương cắt về phút, nguồn "Manual", không nhận log
/// trùng (cùng nhân viên, cùng phút, còn hiệu lực); hủy phải có lý do, không sửa / xóa dòng; mỗi lần thêm / hủy phát sự kiện
/// "log thay đổi" (nhân viên + ngày) qua outbox và có dòng audit; quyền kiểm theo pháp nhân.
/// Context dùng đúng interceptor của hệ thống để thấy outbox và audit như khi chạy thật.
/// </summary>
public class TaLogsWriteServiceTests
{
    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();

    public TaLogsWriteServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        _currentUser.Setup(u => u.Username).Returns("hr.thu");
        Grant("ta.log.create", _le);
        Grant("ta.log.delete", _le);
    }

    /// <summary>Cấp một mã quyền tại các pháp nhân nêu tên; mọi câu hỏi quyền khác trả "không" (mặc định của Moq).</summary>
    private void Grant(string permissionCode, params Guid[] legalEntityIds)
    {
        foreach (var legalEntityId in legalEntityIds)
        {
            _permissions.Setup(p => p.HasPermissionAsync(_userId, permissionCode, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
        }
    }

    private ShdOneErpDbContext CreateContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .AddInterceptors(new AuditSaveChangesInterceptor(_currentUser.Object))
            .Options);

    private TaLogsWriteService Service(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object);

    private static async Task<Employee> AddEmployeeAsync(ShdOneErpDbContext c, Guid legalEntityId, string code)
    {
        var e = new Employee(code, Guid.NewGuid(), null, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        c.Employees.Add(e);
        await c.SaveChangesAsync();
        return e;
    }

    private static AddTaManualLogRequest Add(Employee employee, string localTime)
        => new() { EmployeeId = employee.Id, LogTime = DateTime.Parse(localTime, System.Globalization.CultureInfo.InvariantCulture) };

    private static async Task<List<TaAttendanceLogChangedEvent>> LogChangedEventsAsync(ShdOneErpDbContext c)
    {
        var messages = await c.Set<OutboxMessage>().Where(m => m.EventType == typeof(TaAttendanceLogChangedEvent).FullName).ToListAsync();
        return messages.OrderBy(m => m.OccurredOnUtc).Select(m => JsonSerializer.Deserialize<TaAttendanceLogChangedEvent>(m.PayloadJson)!).ToList();
    }

    // ------------------------------------------------------------------ Thêm log bằng tay

    [Fact]
    public async Task AddManual_StoresLocalTimeTruncatedToTheMinute_WithTheManualSource()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");

        var result = await Service(c).AddManualAsync(Add(employee, "2026-12-01T08:03:47"));

        result.Success.Should().BeTrue(result.Message);
        var log = await c.TaAttendanceLogs.SingleAsync();
        result.Data.Should().Be(log.Id);
        log.EmployeeId.Should().Be(employee.Id);
        log.LegalEntityId.Should().Be(_le);
        log.LogTime.Should().Be(new DateTime(2026, 12, 1, 8, 3, 0));
        log.Source.Should().Be("Manual");
        log.Status.Should().Be("Active");
        log.IsOutOfZone.Should().BeFalse();
        log.CreatedByUserId.Should().Be(_userId);
    }

    [Fact]
    public async Task AddManual_RaisesTheLogChangedEvent_WithEmployeeAndDate_ThroughTheOutbox()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");

        var result = await Service(c).AddManualAsync(Add(employee, "2026-12-01T23:59:30"));

        result.Success.Should().BeTrue(result.Message);
        var changed = (await LogChangedEventsAsync(c)).Should().ContainSingle().Subject;
        changed.Change.Should().Be("Added");
        changed.EmployeeId.Should().Be(employee.Id);
        changed.LegalEntityId.Should().Be(_le);
        changed.LogDate.Should().Be(new DateOnly(2026, 12, 1));
        changed.LogTime.Should().Be(new DateTime(2026, 12, 1, 23, 59, 0));
        changed.LogId.Should().Be(result.Data);
        changed.ActorUserId.Should().Be(_userId);
    }

    [Fact]
    public async Task AddManual_SameEmployeeSameMinuteStillActive_IsRejectedAsDuplicate()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        (await Service(c).AddManualAsync(Add(employee, "2026-12-01T08:03:05"))).Success.Should().BeTrue();

        var result = await Service(c).AddManualAsync(Add(employee, "2026-12-01T08:03:59"));

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("DUPLICATE_LOG");
        result.Message.Should().Contain("08:03").And.Contain("01/12/2026");
        (await c.TaAttendanceLogs.CountAsync()).Should().Be(1);
        (await LogChangedEventsAsync(c)).Should().HaveCount(1, "log bị từ chối không được phát sự kiện");
    }

    [Fact]
    public async Task AddManual_WhenAConcurrentWriteOfTheSameMinuteWinsTheUniqueIndex_IsRejectedAsDuplicate_NotA500()
    {
        // Hai lần ghi đồng thời đều qua bước kiểm trùng; lần đến sau bị index UX_Ta_AttendanceLogs_ActiveEmployeeMinute (0129) từ chối.
        await using var c = new RejectingContext(
            "Cannot insert duplicate key row in object 'dbo.Ta_AttendanceLogs' with unique index 'UX_Ta_AttendanceLogs_ActiveEmployeeMinute'.");
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        c.RejectWrites = true;

        var result = await Service(c).AddManualAsync(Add(employee, "2026-12-01T08:03:05"));

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("DUPLICATE_LOG");
        result.Message.Should().Contain("08:03").And.Contain("01/12/2026");
    }

    /// <summary>DbContext mà lần ghi bị SQL Server từ chối vì trùng khóa duy nhất (lỗi 2601).</summary>
    private sealed class RejectingContext : ShdOneErpDbContext
    {
        private readonly string _sqlServerMessage;
        public bool RejectWrites { get; set; }

        public RejectingContext(string sqlServerMessage)
            : base(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options)
            => _sqlServerMessage = sqlServerMessage;

        public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
            => RejectWrites
                ? throw new DbUpdateException("An error occurred while saving the entity changes.", new InvalidOperationException(_sqlServerMessage))
                : base.SaveChangesAsync(cancellationToken);
    }

    [Fact]
    public async Task AddManual_AnotherMinuteOrAnotherEmployee_IsNotADuplicate()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        var colleague = await AddEmployeeAsync(c, _le, "NV002");
        (await Service(c).AddManualAsync(Add(employee, "2026-12-01T08:03:00"))).Success.Should().BeTrue();

        (await Service(c).AddManualAsync(Add(employee, "2026-12-01T08:04:00"))).Success.Should().BeTrue();
        (await Service(c).AddManualAsync(Add(colleague, "2026-12-01T08:03:00"))).Success.Should().BeTrue();

        (await c.TaAttendanceLogs.CountAsync()).Should().Be(3);
    }

    [Fact]
    public async Task AddManual_SameMinuteAsAVoidedLog_IsAllowed()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        var first = await Service(c).AddManualAsync(Add(employee, "2026-12-01T08:03:00"));
        (await Service(c).VoidAsync(first.Data, new VoidTaAttendanceLogRequest { Reason = "Nhập nhầm nhân viên" })).Success.Should().BeTrue();

        var again = await Service(c).AddManualAsync(Add(employee, "2026-12-01T08:03:00"));

        again.Success.Should().BeTrue(again.Message);
        (await c.TaAttendanceLogs.Select(l => l.Status).ToListAsync()).Should().BeEquivalentTo("Voided", "Active");
    }

    [Fact]
    public async Task AddManual_WithoutLogCreateInTheEmployeesLegalEntity_IsForbidden_AndWritesNothing()
    {
        await using var c = CreateContext();
        var outsider = await AddEmployeeAsync(c, _otherLe, "NV900");

        var result = await Service(c).AddManualAsync(Add(outsider, "2026-12-01T08:00:00"));

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaAttendanceLogs.AnyAsync()).Should().BeFalse();
        (await LogChangedEventsAsync(c)).Should().BeEmpty();
    }

    /// <summary>T38 (TBD – default applied, tách nhiệm vụ): HR không thêm log cho hồ sơ nhân viên của chính mình, dù có quyền.</summary>
    [Fact]
    public async Task AddManual_ForTheSignedInUsersOwnEmployeeRecord_IsForbidden_AndWritesNothing()
    {
        await using var c = CreateContext();
        var me = new Employee("NV777", Guid.NewGuid(), _userId, _le, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        c.Employees.Add(me);
        await c.SaveChangesAsync();

        var result = await Service(c).AddManualAsync(Add(me, "2026-12-01T08:00:00"));

        result.ErrorCode.Should().Be("FORBIDDEN");
        result.Message.Should().Contain("chính mình");
        (await c.TaAttendanceLogs.AnyAsync()).Should().BeFalse();
        (await LogChangedEventsAsync(c)).Should().BeEmpty();
    }

    [Fact]
    public async Task AddManual_WithLogDeleteButNotLogCreate_IsForbidden()
    {
        await using var c = CreateContext();
        Grant("ta.log.delete", _otherLe);
        var employee = await AddEmployeeAsync(c, _otherLe, "NV900");

        var result = await Service(c).AddManualAsync(Add(employee, "2026-12-01T08:00:00"));

        result.ErrorCode.Should().Be("FORBIDDEN", "quyền hủy log không thay được quyền thêm log");
    }

    [Fact]
    public async Task AddManual_UnknownOrDeletedEmployee_IsNotFound()
    {
        await using var c = CreateContext();

        var result = await Service(c).AddManualAsync(new AddTaManualLogRequest { EmployeeId = Guid.NewGuid(), LogTime = new DateTime(2026, 12, 1, 8, 0, 0) });

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("NOT_FOUND");
    }

    [Fact]
    public async Task AddManual_OnADateAfterToday_IsRejected()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        // Xa hơn một ngày để không phụ thuộc múi giờ của máy chạy test.
        var future = DateTime.SpecifyKind(DateTime.UtcNow.AddDays(3), DateTimeKind.Unspecified);

        var result = await Service(c).AddManualAsync(new AddTaManualLogRequest { EmployeeId = employee.Id, LogTime = future });

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("LOG_TIME_IN_FUTURE");
        (await c.TaAttendanceLogs.AnyAsync()).Should().BeFalse();
    }

    // ------------------------------------------------------------------ Hủy (void) log

    private async Task<TaAttendanceLog> AddLogAsync(ShdOneErpDbContext c, Employee employee, string localTime)
    {
        var added = await Service(c).AddManualAsync(Add(employee, localTime));
        added.Success.Should().BeTrue(added.Message);
        return await c.TaAttendanceLogs.SingleAsync(l => l.Id == added.Data);
    }

    [Fact]
    public async Task Void_KeepsTheRow_MarksItVoided_WithReasonActorAndTime()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        var log = await AddLogAsync(c, employee, "2026-12-01T08:03:00");

        var result = await Service(c).VoidAsync(log.Id, new VoidTaAttendanceLogRequest { Reason = "  Nhập nhầm giờ  " });

        result.Success.Should().BeTrue(result.Message);
        var stored = await c.TaAttendanceLogs.SingleAsync();
        stored.Id.Should().Be(log.Id);
        stored.Status.Should().Be("Voided");
        stored.VoidReason.Should().Be("Nhập nhầm giờ");
        stored.VoidedByUserId.Should().Be(_userId);
        stored.VoidedAtUtc.Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromMinutes(1));
        // Log không bị sửa: giờ và nguồn giữ nguyên.
        stored.LogTime.Should().Be(new DateTime(2026, 12, 1, 8, 3, 0));
        stored.Source.Should().Be("Manual");
    }

    [Fact]
    public async Task Void_RaisesTheLogChangedEvent_WithEmployeeAndDate_ThroughTheOutbox()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        var log = await AddLogAsync(c, employee, "2026-12-01T08:03:00");

        (await Service(c).VoidAsync(log.Id, new VoidTaAttendanceLogRequest { Reason = "Nhập nhầm giờ" })).Success.Should().BeTrue();

        var events = await LogChangedEventsAsync(c);
        events.Select(e => e.Change).Should().BeEquivalentTo("Added", "Voided");
        var voided = events.Single(e => e.Change == "Voided");
        voided.EmployeeId.Should().Be(employee.Id);
        voided.LogDate.Should().Be(new DateOnly(2026, 12, 1));
        voided.LogId.Should().Be(log.Id);
    }

    [Fact]
    public async Task Void_IsAudited_WithTheActor_TheOldStatusAndTheReason()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        var log = await AddLogAsync(c, employee, "2026-12-01T08:03:00");

        (await Service(c).VoidAsync(log.Id, new VoidTaAttendanceLogRequest { Reason = "Nhập nhầm giờ" })).Success.Should().BeTrue();

        var audit = (await c.Set<AuditLog>().Where(a => a.EntityName == nameof(TaAttendanceLog) && a.Action == "Update").ToListAsync())
            .Should().ContainSingle().Subject;
        audit.EntityId.Should().Be(log.Id.ToString());
        audit.UserId.Should().Be(_userId);
        audit.LegalEntityId.Should().Be(_le);
        using var oldValues = JsonDocument.Parse(audit.OldValues!);
        using var newValues = JsonDocument.Parse(audit.NewValues!);
        oldValues.RootElement.GetProperty("Status").GetString().Should().Be("Active");
        newValues.RootElement.GetProperty("Status").GetString().Should().Be("Voided");
        newValues.RootElement.GetProperty("VoidReason").GetString().Should().Be("Nhập nhầm giờ");
        newValues.RootElement.GetProperty("VoidedByUserId").GetGuid().Should().Be(_userId);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Void_WithoutAReason_IsRejected_AndTheLogStaysActive(string? reason)
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        var log = await AddLogAsync(c, employee, "2026-12-01T08:03:00");

        var result = await Service(c).VoidAsync(log.Id, new VoidTaAttendanceLogRequest { Reason = reason });

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("VOID_REASON_REQUIRED");
        (await c.TaAttendanceLogs.SingleAsync()).Status.Should().Be("Active");
    }

    [Fact]
    public async Task Void_WithOnlyLogCreate_IsForbidden_AndTheLogStaysActive()
    {
        await using var c = CreateContext();
        Grant("ta.log.create", _otherLe); // thêm được log ở pháp nhân này nhưng không có quyền hủy
        var employee = await AddEmployeeAsync(c, _otherLe, "NV900");
        var log = await AddLogAsync(c, employee, "2026-12-01T08:03:00");

        var result = await Service(c).VoidAsync(log.Id, new VoidTaAttendanceLogRequest { Reason = "Nhập nhầm giờ" });

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaAttendanceLogs.SingleAsync()).Status.Should().Be("Active");
        (await LogChangedEventsAsync(c)).Select(e => e.Change).Should().Equal("Added");
    }

    [Fact]
    public async Task Void_AnAlreadyVoidedLog_IsAConflict_AndKeepsTheFirstReason()
    {
        await using var c = CreateContext();
        var employee = await AddEmployeeAsync(c, _le, "NV001");
        var log = await AddLogAsync(c, employee, "2026-12-01T08:03:00");
        (await Service(c).VoidAsync(log.Id, new VoidTaAttendanceLogRequest { Reason = "Lý do đầu" })).Success.Should().BeTrue();

        var result = await Service(c).VoidAsync(log.Id, new VoidTaAttendanceLogRequest { Reason = "Lý do sau" });

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        (await c.TaAttendanceLogs.SingleAsync()).VoidReason.Should().Be("Lý do đầu");
        (await LogChangedEventsAsync(c)).Should().HaveCount(2, "lần hủy thứ hai không được phát thêm sự kiện");
    }

    [Fact]
    public async Task Void_UnknownLog_IsNotFound()
    {
        await using var c = CreateContext();

        var result = await Service(c).VoidAsync(Guid.NewGuid(), new VoidTaAttendanceLogRequest { Reason = "Nhập nhầm giờ" });

        result.ErrorCode.Should().Be("NOT_FOUND");
    }

    // ------------------------------------------------------------------ Kiểm tra đầu vào (FluentValidation)

    [Fact]
    public void AddValidator_RequiresAnEmployee_AndALocalTimeWithoutTimeZone()
    {
        var validator = new AddTaManualLogValidator();
        var employeeId = Guid.NewGuid();

        validator.Validate(new AddTaManualLogRequest { EmployeeId = employeeId, LogTime = new DateTime(2026, 12, 1, 8, 3, 0) }).IsValid.Should().BeTrue();
        validator.Validate(new AddTaManualLogRequest { EmployeeId = Guid.Empty, LogTime = new DateTime(2026, 12, 1, 8, 3, 0) }).IsValid.Should().BeFalse();
        validator.Validate(new AddTaManualLogRequest { EmployeeId = employeeId }).IsValid.Should().BeFalse("chưa nhập giờ");
        // Giờ kèm múi giờ ("…Z", "…+07:00") sẽ bị máy chủ đổi sang giờ của máy chủ → từ chối thay vì lưu sai giờ.
        validator.Validate(new AddTaManualLogRequest { EmployeeId = employeeId, LogTime = new DateTime(2026, 12, 1, 8, 3, 0, DateTimeKind.Utc) }).IsValid.Should().BeFalse();
        validator.Validate(new AddTaManualLogRequest { EmployeeId = employeeId, LogTime = new DateTime(2026, 12, 1, 8, 3, 0, DateTimeKind.Local) }).IsValid.Should().BeFalse();
    }

    [Fact]
    public void VoidValidator_RequiresAReason_OfAtMost500Characters()
    {
        var validator = new VoidTaAttendanceLogValidator();

        validator.Validate(new VoidTaAttendanceLogRequest { Reason = "Nhập nhầm giờ" }).IsValid.Should().BeTrue();
        validator.Validate(new VoidTaAttendanceLogRequest { Reason = "  " }).IsValid.Should().BeFalse();
        validator.Validate(new VoidTaAttendanceLogRequest { Reason = new string('x', 500) }).IsValid.Should().BeTrue();
        validator.Validate(new VoidTaAttendanceLogRequest { Reason = new string('x', 501) }).IsValid.Should().BeFalse();
    }
}
