using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using TaDatabaseFact = ShdOneErp.Tests.Integration.TaScheduleResolveSqlIntegrationTests.TaDatabaseFactAttribute;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T37 — hai người cùng ghi gán lịch cho MỘT đối tượng trong cùng tích tắc (spec §9.3 "Tồn tại đã biết").
/// Mỗi người một DbContext + một kết nối riêng tới SQL Server thật, cấu hình như production (retry on failure).
/// Hai lần lưu được giữ lại cho tới khi CẢ HAI đã đọc xong dữ liệu hiện có (<see cref="SaveRendezvous"/>), tức đúng
/// thời điểm mà kiểm tra chồng lấn ở tầng ứng dụng trước đây để lọt.
/// Dữ liệu thử phải được commit (hai giao dịch độc lập) nên nằm trong một pháp nhân riêng và được xóa ở cuối test.
/// </summary>
[Collection("SqlServer")]
public class TaScheduleConcurrencySqlIntegrationTests
{
    [TaDatabaseFact]
    public async Task TwoSimultaneousCreates_ForTheSameTarget_GiveOneSuccessAndOneOverlapConflict()
    {
        await using var target = await Target.CreateAsync();
        var request = new CreateTaScheduleAssignmentRequest
        {
            ScopeType = TaScheduleScopeTypes.LegalEntity, ScopeId = target.LegalEntityId, WeeklyPatternId = target.WeeklyPatternId,
            EffectiveFrom = new DateTime(2099, 1, 1)
        };

        var results = await target.RaceAsync(async s => await s.CreateAssignmentAsync(request), async s => await s.CreateAssignmentAsync(request));

        results.Count(r => r.Success).Should().Be(1, "chỉ một trong hai lần tạo được ghi");
        results.Single(r => !r.Success).ErrorCode.Should().Be("SCHEDULE_OVERLAP", "người đến sau nhận lỗi nghiệp vụ như khi tạo tuần tự");
        (await target.RangesAsync()).Should().Equal((new DateTime(2099, 1, 1), null));
    }

    [TaDatabaseFact]
    public async Task TwoSimultaneousOpenEndedCreates_AfterAnOpenAssignment_NeverLeaveOverlappingRanges()
    {
        await using var target = await Target.CreateAsync();
        await target.SeedAssignmentAsync(new DateTime(2099, 1, 1), null);
        CreateTaScheduleAssignmentRequest From(int month) => new()
        {
            ScopeType = TaScheduleScopeTypes.LegalEntity, ScopeId = target.LegalEntityId, WeeklyPatternId = target.WeeklyPatternId,
            EffectiveFrom = new DateTime(2099, month, 1)
        };

        var results = await target.RaceAsync(async s => await s.CreateAssignmentAsync(From(2)), async s => await s.CreateAssignmentAsync(From(3)));

        // Tháng 2 ghi trước thì tháng 3 tự cắt nó (cả hai thành công); tháng 3 ghi trước thì tháng 2 bị từ chối.
        results.Should().Contain(r => r.Success);
        results.Where(r => !r.Success).Select(r => r.ErrorCode).Should().BeSubsetOf(new[] { "SCHEDULE_OVERLAP" });
        var ranges = await target.RangesAsync();
        ranges.Should().HaveCount(1 + results.Count(r => r.Success));
        ShouldNotOverlap(ranges);
    }

    [TaDatabaseFact]
    public async Task SimultaneousUpdateAndCreate_ThatWouldOverlap_GiveOneSuccessAndOneOverlapConflict()
    {
        await using var target = await Target.CreateAsync();
        var january = await target.SeedAssignmentAsync(new DateTime(2099, 1, 1), new DateTime(2099, 1, 31));
        var extendJanuary = new UpdateTaScheduleAssignmentRequest
        {
            WeeklyPatternId = target.WeeklyPatternId, EffectiveFrom = new DateTime(2099, 1, 1), EffectiveTo = null,
            RowVersionBase64 = Convert.ToBase64String(january.RowVersion)
        };
        var february = new CreateTaScheduleAssignmentRequest
        {
            ScopeType = TaScheduleScopeTypes.LegalEntity, ScopeId = target.LegalEntityId, WeeklyPatternId = target.WeeklyPatternId,
            EffectiveFrom = new DateTime(2099, 2, 1), EffectiveTo = new DateTime(2099, 2, 28)
        };

        var results = await target.RaceAsync(
            async s => await s.UpdateAssignmentAsync(january.Id, extendJanuary),
            async s => await s.CreateAssignmentAsync(february));

        results.Count(r => r.Success).Should().Be(1);
        results.Single(r => !r.Success).ErrorCode.Should().Be("SCHEDULE_OVERLAP");
        ShouldNotOverlap(await target.RangesAsync());
    }

    private static void ShouldNotOverlap(IReadOnlyList<(DateTime From, DateTime? To)> ranges)
    {
        for (var i = 1; i < ranges.Count; i++)
        {
            var previous = ranges[i - 1];
            previous.To.Should().NotBeNull($"gán lịch từ {previous.From:dd/MM/yyyy} phải kết thúc trước gán lịch kế tiếp");
            previous.To!.Value.Should().BeBefore(ranges[i].From);
        }
    }

    /// <summary>
    /// Giữ mỗi lần SaveChanges cho tới khi đủ số bên cùng tới điểm lưu (hoặc hết thời gian chờ — khi bên kia đang bị
    /// chặn trước lúc đọc, là điều bản sửa phải làm).
    /// </summary>
    private sealed class SaveRendezvous : SaveChangesInterceptor
    {
        private static readonly TimeSpan Wait = TimeSpan.FromSeconds(1.5);
        private readonly TaskCompletionSource _everyoneArrived = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly int _parties;
        private int _arrived;

        public SaveRendezvous(int parties) => _parties = parties;

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (Interlocked.Increment(ref _arrived) >= _parties) _everyoneArrived.TrySetResult();
            await Task.WhenAny(_everyoneArrived.Task, Task.Delay(Wait, cancellationToken));
            return result;
        }
    }

    /// <summary>Một đối tượng gán lịch riêng của test: pháp nhân + mẫu tuần đã commit; xóa sạch khi dispose.</summary>
    private sealed class Target : IAsyncDisposable
    {
        public Guid LegalEntityId { get; } = Guid.NewGuid();
        public Guid WeeklyPatternId { get; } = Guid.NewGuid();
        private readonly Guid _dailyPatternId = Guid.NewGuid();
        private readonly Guid _userId = Guid.NewGuid();

        public static async Task<Target> CreateAsync()
        {
            var target = new Target();
            var tag = $"T37{Guid.NewGuid():N}"[..10].ToUpperInvariant();
            await using var conn = new SqlConnection(TestDatabase.ConnectionString);
            await conn.ExecuteAsync(
                @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN tranh chấp ' + @Tag);
                  INSERT INTO [dbo].[Ta_DailyPatterns] ([Id],[LegalEntityId],[Code],[Name],[ShiftId],[RequiredOneShift]) VALUES (@Daily, @Le, @Tag + 'F', N'Nghỉ', NULL, 0);
                  INSERT INTO [dbo].[Ta_WeeklyPatterns] ([Id],[LegalEntityId],[Code],[Name],[MonPatternId],[TuePatternId],[WedPatternId],[ThuPatternId],[FriPatternId],[SatPatternId],[SunPatternId])
                  VALUES (@Weekly, @Le, @Tag + 'K', N'Cả tuần nghỉ', @Daily, @Daily, @Daily, @Daily, @Daily, @Daily, @Daily);",
                new { Le = target.LegalEntityId, Tag = tag, Daily = target._dailyPatternId, Weekly = target.WeeklyPatternId });
            return target;
        }

        public async Task<(Guid Id, byte[] RowVersion)> SeedAssignmentAsync(DateTime from, DateTime? to)
        {
            var id = Guid.NewGuid();
            await using var conn = new SqlConnection(TestDatabase.ConnectionString);
            var rowVersion = await conn.ExecuteScalarAsync<byte[]>(
                @"INSERT INTO [dbo].[Ta_ScheduleAssignments] ([Id],[ScopeType],[ScopeId],[LegalEntityId],[WeeklyPatternId],[EffectiveFrom],[EffectiveTo])
                  VALUES (@Id, N'LegalEntity', @Le, @Le, @Weekly, @From, @To);
                  SELECT [RowVersion] FROM [dbo].[Ta_ScheduleAssignments] WHERE [Id] = @Id;",
                new { Id = id, Le = LegalEntityId, Weekly = WeeklyPatternId, From = from, To = to });
            return (id, rowVersion!);
        }

        /// <summary>Chạy các thao tác cùng lúc, mỗi thao tác trên một service + DbContext riêng.</summary>
        public async Task<IReadOnlyList<Result>> RaceAsync(params Func<TaScheduleWriteService, Task<Result>>[] calls)
        {
            var rendezvous = new SaveRendezvous(calls.Length);
            var contexts = new List<ShdOneErpDbContext>();
            try
            {
                var runs = new List<Func<Task<Result>>>();
                foreach (var call in calls)
                {
                    var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
                        .UseSqlServer(TestDatabase.ConnectionString, sql => sql.EnableRetryOnFailure(3, TimeSpan.FromSeconds(5), null))
                        .AddInterceptors(rendezvous).Options);
                    contexts.Add(context);
                    // Mở kết nối + dựng model trước, để các bên vào cuộc đua cùng lúc.
                    await context.TaScheduleAssignments.AsNoTracking().AnyAsync(a => a.Id == Guid.Empty);
                    var service = new TaScheduleWriteService(context, CurrentUser(), AllowEverything());
                    runs.Add(() => call(service));
                }
                return await Task.WhenAll(runs.Select(run => Task.Run(run)));
            }
            finally
            {
                foreach (var context in contexts) await context.DisposeAsync();
            }
        }

        /// <summary>Các khoảng hiệu lực đang có của đối tượng, theo ngày bắt đầu.</summary>
        public async Task<IReadOnlyList<(DateTime From, DateTime? To)>> RangesAsync()
        {
            await using var conn = new SqlConnection(TestDatabase.ConnectionString);
            var rows = await conn.QueryAsync<(DateTime, DateTime?)>(
                @"SELECT CAST([EffectiveFrom] AS DATETIME2), CAST([EffectiveTo] AS DATETIME2) FROM [dbo].[Ta_ScheduleAssignments]
                  WHERE [ScopeType] = N'LegalEntity' AND [ScopeId] = @Le ORDER BY [EffectiveFrom]", new { Le = LegalEntityId });
            return rows.ToList();
        }

        public async ValueTask DisposeAsync()
        {
            await using var conn = new SqlConnection(TestDatabase.ConnectionString);
            await conn.ExecuteAsync(
                @"DELETE FROM [dbo].[Ta_ScheduleAssignments] WHERE [LegalEntityId] = @Le;
                  DELETE FROM [dbo].[Ta_WeeklyPatterns] WHERE [LegalEntityId] = @Le;
                  DELETE FROM [dbo].[Ta_DailyPatterns] WHERE [LegalEntityId] = @Le;
                  DELETE FROM [dbo].[Org_LegalEntities] WHERE [Id] = @Le;", new { Le = LegalEntityId });
        }

        private ICurrentUser CurrentUser()
        {
            var currentUser = new Mock<ICurrentUser>();
            currentUser.Setup(u => u.UserId).Returns(_userId);
            return currentUser.Object;
        }

        private static IPermissionResolver AllowEverything()
        {
            var permissions = new Mock<IPermissionResolver>();
            permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
            permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
            return permissions.Object;
        }
    }
}
