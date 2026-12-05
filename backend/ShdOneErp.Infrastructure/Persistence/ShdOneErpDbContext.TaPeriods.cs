using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của TA — kỳ công. Khu vực TA mới: thêm file partial riêng, không sửa file này.
public partial class ShdOneErpDbContext
{
    public DbSet<TaTimecardPeriod> TaTimecardPeriods => Set<TaTimecardPeriod>();
    public DbSet<TaTimecardApproval> TaTimecardApprovals => Set<TaTimecardApproval>();
    public DbSet<TaTimecardApprovalEmployee> TaTimecardApprovalEmployees => Set<TaTimecardApprovalEmployee>();
    public DbSet<TaTimecardConfirmation> TaTimecardConfirmations => Set<TaTimecardConfirmation>();

    /// <summary>
    /// T35: mỗi lần lưu, thay đổi dữ liệu ngày công đưa đơn vị đã duyệt về chờ duyệt (<see cref="TaPeriodsApprovalResetOnSave"/>).
    /// Gắn vào sự kiện <c>SavingChanges</c> — chạy trước mọi SaveChanges interceptor (nhật ký, outbox) nên thay đổi phát sinh được
    /// ghi nhật ký và lưu cùng giao dịch. <c>OnConfiguring</c> chạy một lần cho mỗi instance, trước khi DbContext theo dõi entity nào.
    /// </summary>
    protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder)
    {
        base.OnConfiguring(optionsBuilder);
        SavingChanges -= ResetTaUnitApprovalsOnDataChange;
        SavingChanges += ResetTaUnitApprovalsOnDataChange;
    }

    private void ResetTaUnitApprovalsOnDataChange(object? sender, SavingChangesEventArgs e) => TaPeriodsApprovalResetOnSave.Apply(this);

    /// <inheritdoc />
    /// <remarks>SQL Server <c>sp_getapplock</c> theo giao dịch — khóa tên, không khóa dòng (cùng cách với khóa gán lịch của T37).</remarks>
    public async Task<bool> LockTaPeriodsAsync(Guid legalEntityId, TimeSpan timeout, CancellationToken ct = default)
    {
        if (!Database.IsRelational()) return true;
        if (Database.CurrentTransaction == null)
            throw new InvalidOperationException("Khóa kỳ công của pháp nhân phải được lấy trong một giao dịch đang mở (khóa nhả khi giao dịch kết thúc).");

        var outcome = new SqlParameter("@outcome", SqlDbType.Int) { Direction = ParameterDirection.Output };
        var resource = new SqlParameter("@resource", SqlDbType.NVarChar, 255) { Value = $"Ta.Periods:{legalEntityId:N}" };
        var timeoutMs = new SqlParameter("@timeoutMs", SqlDbType.Int) { Value = (int)timeout.TotalMilliseconds };
        await Database.ExecuteSqlRawAsync(
            "EXEC @outcome = sp_getapplock @Resource = @resource, @LockMode = N'Exclusive', @LockOwner = N'Transaction', @LockTimeout = @timeoutMs;",
            new object[] { outcome, resource, timeoutMs }, ct);

        // 0 = được cấp ngay, 1 = được cấp sau khi chờ; số âm = hết thời gian chờ / bị hủy / bị chọn làm nạn nhân deadlock.
        return (int)outcome.Value >= 0;
    }

    /// <inheritdoc />
    /// <remarks>SQL Server <c>sp_getapplock</c> theo giao dịch, chế độ Shared / Exclusive trên tên riêng của pháp nhân.</remarks>
    public async Task<bool> HoldTaPeriodLockStateAsync(Guid legalEntityId, bool exclusive, TimeSpan timeout, CancellationToken ct = default)
    {
        if (!Database.IsRelational()) return true;
        if (Database.CurrentTransaction == null)
            throw new InvalidOperationException("Khóa trạng thái khóa kỳ phải được lấy trong một giao dịch đang mở (khóa nhả khi giao dịch kết thúc).");

        var outcome = new SqlParameter("@outcome", SqlDbType.Int) { Direction = ParameterDirection.Output };
        var resource = new SqlParameter("@resource", SqlDbType.NVarChar, 255) { Value = $"Ta.PeriodLockState:{legalEntityId:N}" };
        var mode = new SqlParameter("@mode", SqlDbType.NVarChar, 32) { Value = exclusive ? "Exclusive" : "Shared" };
        var timeoutMs = new SqlParameter("@timeoutMs", SqlDbType.Int) { Value = (int)timeout.TotalMilliseconds };
        await Database.ExecuteSqlRawAsync(
            "EXEC @outcome = sp_getapplock @Resource = @resource, @LockMode = @mode, @LockOwner = N'Transaction', @LockTimeout = @timeoutMs;",
            new object[] { outcome, resource, mode, timeoutMs }, ct);
        return (int)outcome.Value >= 0;
    }

    /// <inheritdoc />
    /// <remarks>
    /// SQL Server: một câu UPDATE (không nạp từng dòng, không sinh hàng chục nghìn dòng nhật ký cho một kỳ của cả pháp nhân).
    /// Provider không quan hệ (EF InMemory của unit test) không có UPDATE hàng loạt: đặt giá trị trên từng entity rồi lưu.
    /// </remarks>
    public async Task<int> LinkTaTimecardDaysToPeriodAsync(Guid periodId, Guid legalEntityId, DateOnly fromDate, DateOnly toDate, CancellationToken ct = default)
    {
        var days = TaTimecardDays.Where(d => d.LegalEntityId == legalEntityId && d.WorkDate >= fromDate && d.WorkDate <= toDate && d.PeriodId == null);
        if (Database.IsRelational())
            return await days.ExecuteUpdateAsync(s => s.SetProperty(d => d.PeriodId, periodId), ct);

        var rows = await days.ToListAsync(ct);
        foreach (var day in rows) Entry(day).Property(d => d.PeriodId).CurrentValue = periodId;
        await SaveChangesAsync(ct);
        return rows.Count;
    }
}
