using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.Ta.Shared;

public static class TaRowVersion
{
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

        return current.SequenceEqual(client)
            ? null
            : Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đã bị người khác thay đổi. Vui lòng tải lại trang.");
    }
}
