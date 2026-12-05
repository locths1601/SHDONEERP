using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của TA — bảng công (kết quả ngày, lần chạy tính công). Khu vực TA mới: thêm file partial riêng, không sửa file này.
public partial class ShdOneErpDbContext
{
    public DbSet<TaTimecardDay> TaTimecardDays => Set<TaTimecardDay>();
    public DbSet<TaCalcRun> TaCalcRuns => Set<TaCalcRun>();

    /// <inheritdoc />
    /// <remarks>
    /// SQL Server: một câu UPDATE với <c>UPDLOCK, READPAST</c> — instance thứ hai bỏ qua dòng đang bị instance kia khóa và lấy dòng
    /// kế tiếp, nên không chờ nhau và không nhận trùng. Ngoài giao dịch thì câu lệnh tự commit; thay đổi đang theo dõi của context
    /// không bị lưu theo.
    /// </remarks>
    public async Task<Guid?> ClaimNextTaCalcRunAsync(DateTime startedAtUtc, CancellationToken ct = default)
    {
        if (!Database.IsRelational())
        {
            // EF InMemory (unit test): một luồng, không có ghi đồng thời.
            var next = await TaCalcRuns.Where(r => r.Status == TaCalcRunStatuses.Queued)
                .OrderBy(r => r.CreatedAtUtc).ThenBy(r => r.Id).FirstOrDefaultAsync(ct);
            if (next == null) return null;
            next.Claim(startedAtUtc);
            await SaveChangesAsync(ct);
            return next.Id;
        }

        var claimed = new SqlParameter("@claimed", SqlDbType.UniqueIdentifier) { Direction = ParameterDirection.Output };
        var startedAt = new SqlParameter("@startedAt", SqlDbType.DateTime2) { Value = startedAtUtc };
        await Database.ExecuteSqlRawAsync(
            @"DECLARE @ids TABLE ([Id] UNIQUEIDENTIFIER);
              WITH [next] AS (
                  SELECT TOP (1) [Id], [Status], [StartedAtUtc]
                  FROM [dbo].[Ta_CalcRuns] WITH (UPDLOCK, READPAST, ROWLOCK)
                  WHERE [Status] = N'Queued'
                  ORDER BY [CreatedAtUtc], [Id])
              UPDATE [next] SET [Status] = N'Running', [StartedAtUtc] = @startedAt
              OUTPUT inserted.[Id] INTO @ids;
              SET @claimed = (SELECT TOP (1) [Id] FROM @ids);",
            new object[] { claimed, startedAt }, ct);
        return claimed.Value is Guid id ? id : null;
    }

    /// <inheritdoc />
    /// <remarks>Cùng cách với <see cref="LockTaScheduleTargetAsync"/>: <c>sp_getapplock</c> theo giao dịch, khóa tên chứ không khóa dòng.</remarks>
    public async Task<bool> LockTaTimecardLegalEntityAsync(Guid legalEntityId, TimeSpan timeout, CancellationToken ct = default)
    {
        if (!Database.IsRelational()) return true;
        if (Database.CurrentTransaction == null)
            throw new InvalidOperationException("Khóa ghi bảng công phải được lấy trong một giao dịch đang mở (khóa nhả khi giao dịch kết thúc).");

        var outcome = new SqlParameter("@outcome", SqlDbType.Int) { Direction = ParameterDirection.Output };
        var resource = new SqlParameter("@resource", SqlDbType.NVarChar, 255) { Value = $"Ta.Timecard:{legalEntityId:N}" };
        var timeoutMs = new SqlParameter("@timeoutMs", SqlDbType.Int) { Value = (int)timeout.TotalMilliseconds };
        await Database.ExecuteSqlRawAsync(
            "EXEC @outcome = sp_getapplock @Resource = @resource, @LockMode = N'Exclusive', @LockOwner = N'Transaction', @LockTimeout = @timeoutMs;",
            new object[] { outcome, resource, timeoutMs }, ct);
        return (int)outcome.Value >= 0;
    }
}
