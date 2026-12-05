using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của TA — lịch làm việc (gán lịch, đổi ca theo ngày). Khu vực TA mới: thêm file partial riêng, không sửa file này.
public partial class ShdOneErpDbContext
{
    public DbSet<TaScheduleAssignment> TaScheduleAssignments => Set<TaScheduleAssignment>();
    public DbSet<TaDailyOverride> TaDailyOverrides => Set<TaDailyOverride>();

    /// <inheritdoc />
    /// <remarks>
    /// SQL Server: <c>sp_getapplock</c> theo giao dịch — khóa tên, không khóa dòng, nên không phụ thuộc mức cô lập
    /// (READ COMMITTED có hay không có snapshot) và không gây deadlock với chính các dòng đang ghi.
    /// </remarks>
    public async Task<bool> LockTaScheduleTargetAsync(string scopeType, Guid? scopeId, TimeSpan timeout, CancellationToken ct = default)
    {
        // Provider không quan hệ (EF InMemory của unit test) không có giao dịch lẫn ghi đồng thời: không có gì để khóa.
        if (!Database.IsRelational()) return true;
        if (Database.CurrentTransaction == null)
            throw new InvalidOperationException("Khóa đối tượng gán lịch phải được lấy trong một giao dịch đang mở (khóa nhả khi giao dịch kết thúc).");

        var outcome = new SqlParameter("@outcome", SqlDbType.Int) { Direction = ParameterDirection.Output };
        var resource = new SqlParameter("@resource", SqlDbType.NVarChar, 255) { Value = $"Ta.ScheduleTarget:{scopeType}:{scopeId?.ToString("N") ?? "-"}" };
        var timeoutMs = new SqlParameter("@timeoutMs", SqlDbType.Int) { Value = (int)timeout.TotalMilliseconds };
        await Database.ExecuteSqlRawAsync(
            "EXEC @outcome = sp_getapplock @Resource = @resource, @LockMode = N'Exclusive', @LockOwner = N'Transaction', @LockTimeout = @timeoutMs;",
            new object[] { outcome, resource, timeoutMs }, ct);

        // 0 = được cấp ngay, 1 = được cấp sau khi chờ; số âm = hết thời gian chờ / bị hủy / bị chọn làm nạn nhân deadlock.
        return (int)outcome.Value >= 0;
    }
}
