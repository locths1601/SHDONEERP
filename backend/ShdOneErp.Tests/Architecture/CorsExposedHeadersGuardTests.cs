using System.Runtime.CompilerServices;
using FluentAssertions;
using Xunit;

namespace ShdOneErp.Tests.Architecture;

/// <summary>
/// Frontend (cổng 3111) gọi API (cổng 3110) khác origin: trình duyệt chỉ cho JavaScript đọc header
/// đã khai báo trong Access-Control-Expose-Headers. Thiếu khai báo thì bản scan tải về / trang xem file
/// mất tên file chuẩn (Content-Disposition) và gói ZIP mất số tệp (X-File-Count) — lỗi đã gặp 05/12/2026.
/// </summary>
public class CorsExposedHeadersGuardTests
{
    [Fact]
    public void FrontendCorsPolicy_ExposesTheFileNameAndFileCountHeaders()
    {
        var program = File.ReadAllText(FindProgramCs());

        program.Should().Contain(".WithExposedHeaders(")
            .And.Contain("\"Content-Disposition\"")
            .And.Contain("\"X-File-Count\"");
    }

    // Đường dẫn tệp nguồn lúc biên dịch: đúng cả khi test chạy từ thư mục build bên ngoài repo.
    private static string FindProgramCs([CallerFilePath] string thisFile = "")
    {
        var path = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(thisFile)!, "..", "..", "ShdOneErp.Api", "Program.cs"));
        if (!File.Exists(path)) throw new FileNotFoundException("Không tìm thấy ShdOneErp.Api/Program.cs.", path);
        return path;
    }
}
