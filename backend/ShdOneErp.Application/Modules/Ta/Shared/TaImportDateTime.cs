using System.Globalization;

namespace ShdOneErp.Application.Modules.Ta.Shared;

/// <summary>
/// Đọc ô "ngày giờ" của tệp nhập (Excel / CSV) cho các màn nhập liệu của TA — đi cùng <see cref="TaImportText"/> (ô ngày).
/// Nhận dd/MM/yyyy HH:mm[:ss], yyyy-MM-dd HH:mm[:ss], yyyy-MM-ddTHH:mm[:ss] và số sê-ri của Excel (ô ngày giờ chưa định dạng).
/// Giá trị là giờ địa phương, không gắn múi giờ; chuỗi kèm múi giờ ("Z", "+07:00") không được nhận.
/// </summary>
public static class TaImportDateTime
{
    private static readonly string[] Formats =
    {
        "d/M/yyyy H:m", "d/M/yyyy H:m:s", "d-M-yyyy H:m", "d-M-yyyy H:m:s",
        "yyyy-M-d H:m", "yyyy-M-d H:m:s", "yyyy-M-d'T'H:m", "yyyy-M-d'T'H:m:s", "yyyy/M/d H:m", "yyyy/M/d H:m:s",
    };

    public static bool TryParse(string? text, out DateTime localTime)
    {
        localTime = default;
        if (string.IsNullOrWhiteSpace(text)) return false;
        var value = string.Join(' ', text.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries));

        if (DateTime.TryParseExact(value, Formats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
        {
            localTime = DateTime.SpecifyKind(parsed, DateTimeKind.Unspecified);
            return true;
        }
        // Ô ngày giờ của Excel chưa định dạng: số sê-ri, phần lẻ là giờ trong ngày (cùng khoảng năm với ô ngày của HRM).
        if (double.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var serial) && serial is > 20000 and < 80000)
        {
            // Làm tròn tới giây để 08:03 không thành 08:02:59.9999 do sai số số thực.
            var fromSerial = DateTime.FromOADate(serial);
            localTime = new DateTime(fromSerial.Ticks - fromSerial.Ticks % TimeSpan.TicksPerSecond, DateTimeKind.Unspecified)
                .AddSeconds(fromSerial.Millisecond >= 500 ? 1 : 0);
            return true;
        }
        return false;
    }
}
