using ShdOneErp.Application.Modules.Hrm.Offboarding;

namespace ShdOneErp.Application.Modules.Ta.Shared;

/// <summary>
/// Đọc ô của tệp nhập (Excel / CSV) cho các màn nhập liệu của TA. Dùng lại đúng cách đọc của nhập nghỉ việc (HRM)
/// để một tệp mẫu được hiểu như nhau ở mọi nơi: tiêu đề cột so khớp không phân biệt dấu / hoa thường / dấu "*",
/// ngày nhận dd/MM/yyyy, yyyy-MM-dd và số sê-ri của Excel.
/// </summary>
public static class TaImportText
{
    /// <summary>Khóa so khớp tiêu đề cột: bỏ "*", phần trong ngoặc, dấu tiếng Việt, khoảng trắng thừa.</summary>
    public static string HeaderKey(string header) => OffboardingImportService.Key(header);

    public static bool TryParseDate(string text, out DateOnly date)
    {
        if (OffboardingImportService.TryDate(text, out var parsed))
        {
            date = DateOnly.FromDateTime(parsed);
            return true;
        }
        date = default;
        return false;
    }
}
