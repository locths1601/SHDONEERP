using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của TA — bảng công (kết quả ngày, lần chạy tính công). Khu vực TA mới: thêm file partial riêng, không sửa file này.
public partial interface IShdOneErpDbContext
{
    DbSet<TaTimecardDay> TaTimecardDays { get; }
    DbSet<TaCalcRun> TaCalcRuns { get; }

    /// <summary>
    /// Nhận NGUYÊN TỬ lần chạy tính công đang chờ lâu nhất (Queued → Running, ghi <paramref name="startedAtUtc"/>) và trả Id của nó;
    /// null = không còn lần chạy nào chờ. Hai instance gọi cùng lúc không bao giờ nhận cùng một lần chạy (T17).
    /// </summary>
    Task<Guid?> ClaimNextTaCalcRunAsync(DateTime startedAtUtc, CancellationToken ct = default);

    /// <summary>
    /// Khóa ghi bảng công của một pháp nhân trong giao dịch đang mở (nhả khi giao dịch kết thúc): hai lần tính cùng pháp nhân không
    /// ghi chồng nhau (T17, notes 11 §5 mục 2). false = chờ quá <paramref name="timeout"/>.
    /// </summary>
    Task<bool> LockTaTimecardLegalEntityAsync(Guid legalEntityId, TimeSpan timeout, CancellationToken ct = default);
}
