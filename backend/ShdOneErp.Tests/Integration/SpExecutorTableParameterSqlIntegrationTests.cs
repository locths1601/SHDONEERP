using System.Data.SqlTypes;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T03 — <see cref="ISpExecutor"/> trên SQL Server thật: truyền danh sách GUID bằng tham số kiểu bảng
/// <c>dbo.GuidList</c> (migration 20261205_0104) và đặt thời gian chờ cho từng lần gọi.
/// Executor tự mở kết nối riêng nên không dùng chung transaction với test được: mỗi test tạo một thủ tục thăm dò
/// tên duy nhất (<c>dbo.sp_Test_T03_GuidListProbe_…</c>) rồi xóa khi xong. Thủ tục tạm (<c>#…</c>) không dùng được
/// vì nó phân giải kiểu bảng trong tempdb.
/// </summary>
[Collection("SqlServer")]
public class SpExecutorTableParameterSqlIntegrationTests : IAsyncLifetime
{
    public sealed class GuidListFactAttribute : FactAttribute
    {
        public GuidListFactAttribute()
        {
            try
            {
                using var probe = new SqlConnection(HrActionSqlIntegrationTests.Resolve());
                probe.Open();
                using var cmd = new SqlCommand("SELECT CASE WHEN TYPE_ID(N'dbo.GuidList') IS NULL THEN 0 ELSE 1 END", probe);
                if ((int)cmd.ExecuteScalar()! == 0) Skip = "DB chưa chạy migration 20261205_0104 (dbo.GuidList).";
            }
            catch (Exception ex)
            {
                Skip = $"Không kết nối được SQL Server: {ex.Message}";
            }
        }
    }

    private sealed class ProbeRow
    {
        public Guid Id { get; set; }
        public string? Tag { get; set; }
    }

    private readonly string _probe = $"sp_Test_T03_GuidListProbe_{Guid.NewGuid():N}";
    private bool _created;

    private static ISpExecutor Executor() =>
        new SpExecutor(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:DefaultConnection"] = HrActionSqlIntegrationTests.Resolve(),
        }).Build(), NullLogger<SpExecutor>.Instance);

    public async Task InitializeAsync()
    {
        try
        {
            await using var conn = new SqlConnection(HrActionSqlIntegrationTests.Resolve());
            await conn.OpenAsync();
            if (await conn.ExecuteScalarAsync<int?>("SELECT 1 WHERE TYPE_ID(N'dbo.GuidList') IS NOT NULL") is null) return;
            await conn.ExecuteAsync($@"
CREATE PROCEDURE [dbo].[{_probe}]
    @Ids dbo.GuidList READONLY,
    @Tag NVARCHAR(20) = NULL,
    @DelaySeconds INT = 0,
    @PageNumber INT = 1,
    @PageSize INT = 100000,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    IF @DelaySeconds > 0
    BEGIN
        DECLARE @Delay DATETIME = DATEADD(SECOND, @DelaySeconds, 0);
        WAITFOR DELAY @Delay;
    END
    SELECT @TotalCount = COUNT(*) FROM @Ids;
    SELECT i.[Id], @Tag AS [Tag]
    FROM @Ids i
    ORDER BY i.[Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
    SELECT @TotalCount AS [IdCount];
END");
            _created = true;
        }
        catch (SqlException)
        {
            // Không có SQL Server: các test đã tự bỏ qua qua GuidListFact.
        }
    }

    public async Task DisposeAsync()
    {
        if (!_created) return;
        await using var conn = new SqlConnection(HrActionSqlIntegrationTests.Resolve());
        await conn.ExecuteAsync($"DROP PROCEDURE IF EXISTS [dbo].[{_probe}]");
    }

    [GuidListFact]
    public async Task List_ReceivesTheGuidsPassedAsTableParameter()
    {
        var id = Guid.NewGuid();

        var rows = await Executor().ExecuteStoredProcedureListAsync<ProbeRow>(
            _probe,
            new SpParameters(new { Tag = "one" }).AddGuidList("Ids", new[] { id }));

        rows.Should().ContainSingle();
        rows[0].Id.Should().Be(id);
        rows[0].Tag.Should().Be("one");
    }

    [GuidListFact]
    public async Task List_WithNoIds_PassesAnEmptyTable()
    {
        var fromEmpty = await Executor().ExecuteStoredProcedureListAsync<ProbeRow>(
            _probe, new SpParameters().AddGuidList("Ids", Array.Empty<Guid>()));
        var fromNull = await Executor().ExecuteStoredProcedureListAsync<ProbeRow>(
            _probe, new SpParameters().AddGuidList("Ids", null));

        fromEmpty.Should().BeEmpty();
        fromNull.Should().BeEmpty();
    }

    [GuidListFact]
    public async Task List_WithOneThousandIds_ReturnsEveryId()
    {
        var ids = Enumerable.Range(0, 1000).Select(_ => Guid.NewGuid()).ToList();

        var rows = await Executor().ExecuteStoredProcedureListAsync<ProbeRow>(
            _probe, new SpParameters().AddGuidList("Ids", ids));

        rows.Select(r => r.Id).Should().BeEquivalentTo(ids);
    }

    [GuidListFact]
    public async Task List_WithRepeatedIds_SendsEachIdOnce()
    {
        var a = Guid.NewGuid();
        var b = Guid.NewGuid();

        var rows = await Executor().ExecuteStoredProcedureListAsync<ProbeRow>(
            _probe, new SpParameters().AddGuidList("@Ids", new[] { a, b, a }));

        rows.Select(r => r.Id).Should().BeEquivalentTo(new[] { a, b });
    }

    [GuidListFact]
    public async Task Single_ReceivesTheGuidsPassedAsTableParameter()
    {
        var id = Guid.NewGuid();

        var row = await Executor().ExecuteStoredProcedureSingleAsync<ProbeRow>(
            _probe, new SpParameters(new { Tag = "single" }).AddGuidList("Ids", new[] { id }));

        row.Should().NotBeNull();
        row!.Id.Should().Be(id);
        row.Tag.Should().Be("single");
    }

    [GuidListFact]
    public async Task Paged_ReceivesTheGuids_AndStillReadsTotalCount()
    {
        var ids = Enumerable.Range(0, 7).Select(_ => Guid.NewGuid()).ToList();

        var page = await Executor().ExecuteStoredProcedurePagedAsync<ProbeRow>(
            _probe, new SpParameters(new { PageNumber = 2, PageSize = 3 }).AddGuidList("Ids", ids));

        page.TotalItems.Should().Be(7);
        page.Page.Should().Be(2);
        page.PageSize.Should().Be(3);
        page.Items.Select(r => r.Id).Should().Equal(ids.OrderBy(id => new SqlGuid(id)).Skip(3).Take(3),
            "trang 2 của 7 id xếp theo thứ tự uniqueidentifier của SQL Server");
    }

    [GuidListFact]
    public async Task Multiple_ReceivesTheGuids_AndReadsEveryResultSet()
    {
        var ids = Enumerable.Range(0, 4).Select(_ => Guid.NewGuid()).ToList();

        var (rows, count) = await Executor().ExecuteStoredProcedureMultipleAsync(
            _probe,
            async reader => (await reader.ReadListAsync<ProbeRow>(), await reader.ReadFirstOrDefaultAsync<int>()),
            new SpParameters().AddGuidList("Ids", ids));

        rows.Select(r => r.Id).Should().BeEquivalentTo(ids);
        count.Should().Be(4);
    }

    /// <summary>Thủ tục chờ 4 giây, lời gọi chỉ cho 1 giây: SQL Server client phải hủy lệnh (lỗi -2) trước khi thủ tục xong.</summary>
    [GuidListFact]
    public async Task Timeout_ShorterThanTheProcedure_AbortsTheCall_OnEveryMethod()
    {
        var sp = Executor();
        SpParameters Slow() => new SpParameters(new { DelaySeconds = 4 })
            .AddGuidList("Ids", new[] { Guid.NewGuid() })
            .WithTimeout(TimeSpan.FromSeconds(1));

        var calls = new Dictionary<string, Func<Task>>
        {
            ["List"] = () => sp.ExecuteStoredProcedureListAsync<ProbeRow>(_probe, Slow()),
            ["Single"] = () => sp.ExecuteStoredProcedureSingleAsync<ProbeRow>(_probe, Slow()),
            ["Paged"] = () => sp.ExecuteStoredProcedurePagedAsync<ProbeRow>(_probe, Slow()),
            ["Multiple"] = () => sp.ExecuteStoredProcedureMultipleAsync(_probe, reader => reader.ReadListAsync<ProbeRow>(), Slow()),
        };

        foreach (var (method, call) in calls)
        {
            var watch = System.Diagnostics.Stopwatch.StartNew();
            var error = await Assert.ThrowsAsync<SqlException>(call);
            watch.Stop();

            error.Number.Should().Be(-2, $"{method}: lỗi phải là hết thời gian chờ lệnh");
            watch.Elapsed.Should().BeLessThan(TimeSpan.FromSeconds(3.5), $"{method}: phải dừng trước khi thủ tục 4 giây chạy xong");
        }
    }

    /// <summary>ADO.NET tính thời gian chờ theo giây nguyên và 0 nghĩa là không giới hạn — dưới 1 giây phải làm tròn lên.</summary>
    [GuidListFact]
    public async Task Timeout_BelowOneSecond_StillAbortsTheCall()
    {
        var watch = System.Diagnostics.Stopwatch.StartNew();
        var error = await Assert.ThrowsAsync<SqlException>(() => Executor().ExecuteStoredProcedureListAsync<ProbeRow>(
            _probe,
            new SpParameters(new { DelaySeconds = 4 }).AddGuidList("Ids", null).WithTimeout(TimeSpan.FromMilliseconds(200))));
        watch.Stop();

        error.Number.Should().Be(-2);
        watch.Elapsed.Should().BeLessThan(TimeSpan.FromSeconds(3.5));
    }

    [GuidListFact]
    public async Task Timeout_LongerThanTheProcedure_LetsTheCallFinish()
    {
        var id = Guid.NewGuid();

        var rows = await Executor().ExecuteStoredProcedureListAsync<ProbeRow>(
            _probe,
            new SpParameters(new { DelaySeconds = 2 }).AddGuidList("Ids", new[] { id }).WithTimeout(TimeSpan.FromSeconds(20)));

        rows.Select(r => r.Id).Should().Equal(id);
    }
}
