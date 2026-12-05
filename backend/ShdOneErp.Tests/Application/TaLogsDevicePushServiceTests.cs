using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T08 — máy chấm công / middleware đẩy log bằng khóa API, không có phiên người dùng:
///  - xác thực: chỉ thiết bị ĐANG DÙNG với ĐÚNG khóa hiện hành; khóa lạ, khóa đã đổi, thiết bị ngừng dùng đều bị từ chối như nhau;
///  - lô log: mã chấm công tra trong pháp nhân của thiết bị như nhập tệp; log trùng (nhân viên, phút) chỉ bị bỏ qua nên đẩy lại
///    cùng một lô là an toàn; trả số log theo từng kết quả;
///  - mỗi log mới nguồn "Device", gắn thiết bị, phát cùng sự kiện "log thay đổi" như T05 (để tính lại công, T18);
///  - giờ "thấy thiết bị lần cuối" được cập nhật.
/// Context dùng đúng interceptor của hệ thống để thấy outbox như khi chạy thật.
/// </summary>
public class TaLogsDevicePushServiceTests
{
    private readonly Mock<ICurrentUser> _anonymous = new(); // máy gọi: không có người dùng
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly string _databaseName = Guid.NewGuid().ToString();
    // 05/12/2026 10:00 giờ Việt Nam.
    private readonly FixedClock _clock = new(new DateTimeOffset(2026, 12, 5, 3, 0, 0, TimeSpan.Zero));

    private sealed class FixedClock : TimeProvider
    {
        public DateTimeOffset UtcNow { get; set; }
        public FixedClock(DateTimeOffset utcNow) => UtcNow = utcNow;
        public override DateTimeOffset GetUtcNow() => UtcNow;
    }

    private ShdOneErpDbContext CreateContext(params IInterceptor[] extra)
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(_databaseName)
            .AddInterceptors(new IInterceptor[] { new AuditSaveChangesInterceptor(_anonymous.Object) }.Concat(extra))
            .Options);
        if (!context.LegalEntities.Any())
        {
            foreach (var (id, code) in new[] { (_le, "SHD"), (_otherLe, "SHD2") })
            {
                var le = new LegalEntity(code, $"Pháp nhân {code}", status: ShdOneErp.Domain.Enums.EntityStatus.Active);
                typeof(LegalEntity).GetProperty("Id")!.SetValue(le, id);
                context.LegalEntities.Add(le);
            }
            context.SaveChanges();
        }
        return context;
    }

    private TaLogsDevicePushService Service(ShdOneErpDbContext c) => new(c, _clock);

    private static Employee AddEmployee(ShdOneErpDbContext c, Guid legalEntityId, string code, string attendanceCode)
    {
        var e = new Employee(code, Guid.NewGuid(), null, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        c.Employees.Add(e);
        c.TaEmployeeTimeProfiles.Add(new TaEmployeeTimeProfile(e.Id, legalEntityId, attendanceCode, false, false, false, null));
        return e;
    }

    /// <summary>Thiết bị đã có khóa; trả về khóa gốc như HR vừa sao chép.</summary>
    private static (TaDevice Device, string Key) AddDevice(ShdOneErpDbContext c, Guid legalEntityId, string serial = "ZK-001", bool active = true)
    {
        var device = new TaDevice(legalEntityId, serial, "Máy cổng chính", null, null);
        var key = TaDeviceApiKey.Generate();
        device.SetKeyHash(TaDeviceApiKey.Hash(key), null);
        if (!active) device.SetActive(false, null);
        c.TaDevices.Add(device);
        return (device, key);
    }

    private static TaDevicePushRequest Batch(params (string? Code, string? Time)[] logs)
        => new() { Logs = logs.Select(l => new TaDevicePushLogDto { AttendanceCode = l.Code, Time = l.Time }).ToList() };

    private static async Task<List<TaAttendanceLogChangedEvent>> LogChangedEventsAsync(ShdOneErpDbContext c)
    {
        var messages = await c.Set<OutboxMessage>().Where(m => m.EventType == typeof(TaAttendanceLogChangedEvent).FullName).ToListAsync();
        return messages.Select(m => JsonSerializer.Deserialize<TaAttendanceLogChangedEvent>(m.PayloadJson)!).ToList();
    }

    // ------------------------------------------------------------------ Xác thực khóa

    [Fact]
    public async Task Authenticate_WithTheCurrentKeyOfAnActiveDevice_ReturnsThatDeviceAndItsLegalEntity()
    {
        await using var c = CreateContext();
        var (device, key) = AddDevice(c, _le);
        AddDevice(c, _le, "ZK-002");
        await c.SaveChangesAsync();

        var authenticated = await Service(c).AuthenticateAsync(key);

        authenticated.Should().Be(new TaAuthenticatedDevice(device.Id, _le));
    }

    [Fact]
    public async Task Authenticate_IsRefused_ForAMissingKey_AnUnknownKey_ARotatedKey_AndAnInactiveDevice()
    {
        await using var c = CreateContext();
        var (rotated, oldKey) = AddDevice(c, _le);
        var (_, inactiveKey) = AddDevice(c, _le, "ZK-002", active: false);
        await c.SaveChangesAsync();
        rotated.SetKeyHash(TaDeviceApiKey.Hash(TaDeviceApiKey.Generate()), null); // HR vừa tạo lại khóa
        await c.SaveChangesAsync();

        var service = Service(c);
        (await service.AuthenticateAsync(null)).Should().BeNull();
        (await service.AuthenticateAsync("   ")).Should().BeNull();
        (await service.AuthenticateAsync(TaDeviceApiKey.Generate())).Should().BeNull("khóa không thuộc thiết bị nào");
        (await service.AuthenticateAsync(oldKey)).Should().BeNull("khóa cũ hết hiệu lực khi tạo lại khóa");
        (await service.AuthenticateAsync(inactiveKey)).Should().BeNull("thiết bị ngừng dùng bị từ chối");
        (await service.AuthenticateAsync(TaDeviceApiKey.Hash(oldKey))).Should().BeNull("hash không phải khóa");
    }

    // ------------------------------------------------------------------ Đẩy log

    [Fact]
    public async Task Push_MapsCodesInTheDevicesLegalEntity_WritesDeviceLogs_RaisesLogChanged_AndCountsEachResult()
    {
        await using var c = CreateContext();
        var an = AddEmployee(c, _le, "NV001", "1001");
        AddEmployee(c, _otherLe, "NV900", "2002"); // mã của pháp nhân khác: máy này không biết
        var (device, key) = AddDevice(c, _le);
        await c.SaveChangesAsync();
        var authenticated = (await Service(c).AuthenticateAsync(key))!;

        var result = await Service(c).PushAsync(authenticated, Batch(
            ("1001", "2026-12-05T08:03:47"),  // nhận, cắt về phút
            ("1001", "2026-12-05T08:03"),     // trùng log phía trên
            ("2002", "2026-12-05T08:00"),     // mã lạ với pháp nhân của máy
            ("1001", "giờ sai"),              // sai định dạng
            ("1001", "2026-12-06T08:00"),     // ngày chưa tới
            ("1001", "2026-12-05T00:30:00Z"))); // có múi giờ → 07:30 giờ Việt Nam

        result.Success.Should().BeTrue(result.Message);
        var counts = result.Data!;
        (counts.TotalRows, counts.AcceptedRows, counts.DuplicateRows, counts.UnknownCodeRows, counts.InvalidRows, counts.RejectedRows)
            .Should().Be((6, 2, 1, 1, 2, 4));
        counts.Skipped.Select(s => (s.Index, s.Result)).Should().Equal(
            (2, TaLogImportRowResults.Duplicate), (3, TaLogImportRowResults.UnknownCode), (4, TaLogImportRowResults.Invalid), (5, TaLogImportRowResults.Invalid));
        counts.Skipped.Single(s => s.Index == 4).Message.Should().Contain("yyyy-MM-ddTHH:mm");

        var logs = await c.TaAttendanceLogs.OrderBy(l => l.LogTime).ToListAsync();
        logs.Select(l => l.LogTime).Should().Equal(new DateTime(2026, 12, 5, 7, 30, 0), new DateTime(2026, 12, 5, 8, 3, 0));
        logs.Should().AllSatisfy(l =>
        {
            l.EmployeeId.Should().Be(an.Id);
            l.LegalEntityId.Should().Be(_le);
            l.Source.Should().Be(TaLogSources.Device);
            l.DeviceId.Should().Be(device.Id);
            l.Status.Should().Be(TaLogStatuses.Active);
            l.CreatedByUserId.Should().BeNull();
        });

        var events = await LogChangedEventsAsync(c);
        events.Should().HaveCount(2);
        events.Should().AllSatisfy(e =>
        {
            e.EmployeeId.Should().Be(an.Id);
            e.LegalEntityId.Should().Be(_le);
            e.Change.Should().Be(TaAttendanceLogChangedEvent.Added);
            e.ActorUserId.Should().BeNull();
        });
        events.Select(e => e.LogId).Should().BeEquivalentTo(logs.Select(l => l.Id));
    }

    [Fact]
    public async Task Push_TheSameBatchTwice_AddsNothingTheSecondTime_AndReportsTheLogsAsDuplicates_NotAsAnError()
    {
        await using var c = CreateContext();
        AddEmployee(c, _le, "NV001", "1001");
        AddEmployee(c, _le, "NV002", "1002");
        var (_, key) = AddDevice(c, _le);
        await c.SaveChangesAsync();
        var device = (await Service(c).AuthenticateAsync(key))!;
        var batch = Batch(("1001", "2026-12-05T08:00"), ("1002", "2026-12-05T08:01"));

        var first = await Service(c).PushAsync(device, batch);
        var second = await Service(c).PushAsync(device, batch);

        first.Data!.AcceptedRows.Should().Be(2);
        second.Success.Should().BeTrue("đẩy lại là chuyện thường của máy chấm công, không phải lỗi");
        (second.Data!.AcceptedRows, second.Data.DuplicateRows).Should().Be((0, 2));
        (await c.TaAttendanceLogs.CountAsync()).Should().Be(2);
        (await LogChangedEventsAsync(c)).Should().HaveCount(2);
    }

    [Fact]
    public async Task Push_ALogAlreadyEnteredFromAnotherSource_IsADuplicate()
    {
        await using var c = CreateContext();
        var an = AddEmployee(c, _le, "NV001", "1001");
        var (_, key) = AddDevice(c, _le);
        c.TaAttendanceLogs.Add(TaAttendanceLog.CreateManual(an.Id, _le, new DateTime(2026, 12, 5, 8, 0, 0), Guid.NewGuid()));
        await c.SaveChangesAsync();
        var device = (await Service(c).AuthenticateAsync(key))!;

        var result = await Service(c).PushAsync(device, Batch(("1001", "2026-12-05T08:00:59")));

        (result.Data!.AcceptedRows, result.Data.DuplicateRows).Should().Be((0, 1));
        (await c.TaAttendanceLogs.CountAsync()).Should().Be(1);
    }

    /// <summary>Nguồn khác ghi đúng phút đó giữa lúc đọc và lúc lưu: index duy nhất của migration 0129 chặn, chỉ log đó bị bỏ qua.</summary>
    private sealed class CompetingWriter : SaveChangesInterceptor
    {
        private readonly Func<Task> _competingWrite;
        private bool _fired;
        public CompetingWriter(Func<Task> competingWrite) => _competingWrite = competingWrite;

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken ct = default)
        {
            if (_fired || !eventData.Context!.ChangeTracker.Entries<TaAttendanceLog>().Any(e => e.State == EntityState.Added)) return result;
            _fired = true;
            await _competingWrite();
            throw new DbUpdateException("An error occurred while saving the entity changes.", new InvalidOperationException(
                $"Cannot insert duplicate key row in object 'dbo.Ta_AttendanceLogs' with unique index '{TaAttendanceLog.ActiveMinuteIndexName}'."));
        }
    }

    [Fact]
    public async Task Push_WhenAnotherSourceWritesTheSameMinuteFirst_SkipsThatLogAsDuplicate_AndSavesTheRest()
    {
        Guid anId;
        string key;
        await using (var seed = CreateContext())
        {
            anId = AddEmployee(seed, _le, "NV001", "1001").Id;
            AddEmployee(seed, _le, "NV002", "1002");
            key = AddDevice(seed, _le).Key;
            await seed.SaveChangesAsync();
        }
        await using var c = CreateContext(new CompetingWriter(async () =>
        {
            await using var other = CreateContext();
            other.TaAttendanceLogs.Add(TaAttendanceLog.CreateManual(anId, _le, new DateTime(2026, 12, 5, 8, 0, 0), Guid.NewGuid()));
            await other.SaveChangesAsync();
        }));
        var device = (await Service(c).AuthenticateAsync(key))!;

        var result = await Service(c).PushAsync(device, Batch(("1001", "2026-12-05T08:00"), ("1002", "2026-12-05T08:00")));

        result.Success.Should().BeTrue(result.Message);
        (result.Data!.AcceptedRows, result.Data.DuplicateRows).Should().Be((1, 1));
        result.Data.Skipped.Single().Index.Should().Be(1);
        await using var check = CreateContext();
        (await check.TaAttendanceLogs.CountAsync(l => l.Source == TaLogSources.Device)).Should().Be(1);
        (await check.TaAttendanceLogs.CountAsync()).Should().Be(2);
    }

    [Fact]
    public async Task Push_UpdatesTheDevicesLastSeenTime_EvenWhenNothingNewArrives()
    {
        await using var c = CreateContext();
        var (stored, key) = AddDevice(c, _le);
        await c.SaveChangesAsync();
        var device = (await Service(c).AuthenticateAsync(key))!;

        await Service(c).PushAsync(device, Batch(("9999", "2026-12-05T08:00")));

        (await c.TaDevices.SingleAsync(d => d.Id == stored.Id)).LastSeenAtUtc.Should().Be(_clock.UtcNow.UtcDateTime);
    }

    [Fact]
    public async Task Push_ForADeviceDeactivatedAfterItAuthenticated_IsUnauthorized_AndWritesNothing()
    {
        await using var c = CreateContext();
        AddEmployee(c, _le, "NV001", "1001");
        var (stored, key) = AddDevice(c, _le);
        await c.SaveChangesAsync();
        var device = (await Service(c).AuthenticateAsync(key))!;
        stored.SetActive(false, Guid.NewGuid());
        await c.SaveChangesAsync();

        var result = await Service(c).PushAsync(device, Batch(("1001", "2026-12-05T08:00")));

        result.ErrorCode.Should().Be("UNAUTHORIZED");
        (await c.TaAttendanceLogs.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task Push_AnEmptyBatch_OrMoreThanTheLimit_IsRefusedAsAWhole()
    {
        await using var c = CreateContext();
        var (_, key) = AddDevice(c, _le);
        await c.SaveChangesAsync();
        var device = (await Service(c).AuthenticateAsync(key))!;
        var tooMany = new TaDevicePushRequest
        {
            Logs = Enumerable.Range(0, TaLogsDevicePushService.MaxLogsPerPush + 1)
                .Select(_ => new TaDevicePushLogDto { AttendanceCode = "1001", Time = "2026-12-05T08:00" }).ToList()
        };

        (await Service(c).PushAsync(device, new TaDevicePushRequest())).ErrorCode.Should().Be("EMPTY_BATCH");
        (await Service(c).PushAsync(device, Batch())).ErrorCode.Should().Be("EMPTY_BATCH");
        (await Service(c).PushAsync(device, tooMany)).ErrorCode.Should().Be("TOO_MANY_LOGS");
    }
}
