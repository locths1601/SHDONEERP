using Microsoft.EntityFrameworkCore;

namespace ShdOneErp.Application.Modules.Ta.Shared;

public static class TaDbErrors
{
    /// <summary>Vi phạm unique index / unique constraint của SQL Server (lỗi 2601 / 2627).</summary>
    public static bool IsDuplicateKey(DbUpdateException ex)
    {
        if (ex is DbUpdateConcurrencyException) return false;
        var message = ex.InnerException?.Message ?? string.Empty;
        return message.Contains("duplicate key", StringComparison.OrdinalIgnoreCase)
               || message.Contains("UNIQUE KEY constraint", StringComparison.OrdinalIgnoreCase);
    }
}
