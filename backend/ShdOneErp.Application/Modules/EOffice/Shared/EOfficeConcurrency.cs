using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.EOffice.Shared;

/// <summary>Kiểm tra phiên bản dữ liệu (rowversion) và nhận diện lỗi ghi đồng thời của Văn phòng số.</summary>
public static class EOfficeConcurrency
{
    public const string ConflictCode = "CONCURRENCY_CONFLICT";
    public const string ConflictMessage = "Dữ liệu đã bị người khác thay đổi. Vui lòng tải lại trang.";

    /// <summary><c>null</c> khi phiên bản client gửi lên trùng phiên bản đang lưu; ngược lại là lỗi để trả về.</summary>
    public static Result? Check(byte[] current, string? rowVersionBase64)
    {
        byte[] client;
        try
        {
            client = Convert.FromBase64String((rowVersionBase64 ?? string.Empty).Trim().Replace(' ', '+'));
        }
        catch (FormatException)
        {
            return Result.Fail("INVALID_ROW_VERSION", "Phiên bản dữ liệu không hợp lệ. Vui lòng tải lại trang.");
        }

        return current.SequenceEqual(client) ? null : Result.Fail(ConflictCode, ConflictMessage);
    }

    /// <summary>Vi phạm unique index / unique constraint của SQL Server (lỗi 2601 / 2627).</summary>
    public static bool IsDuplicateKey(DbUpdateException ex)
    {
        if (ex is DbUpdateConcurrencyException) return false;
        var message = ex.InnerException?.Message ?? string.Empty;
        return message.Contains("duplicate key", StringComparison.OrdinalIgnoreCase)
               || message.Contains("UNIQUE KEY constraint", StringComparison.OrdinalIgnoreCase);
    }
}
