using FluentAssertions;
using ShdOneErp.Application.Modules.StudentDirectory.Services;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Regression (QA 22/11/2026 — BUG-TZ-01): mã học viên tự sinh lấy ngày UTC nên hồ sơ tạo lúc 01:03 sáng 22/11 (giờ VN)
/// nhận mã STU-20261121-xxxx. Mã phải theo ngày giờ Việt Nam (UTC+7).
/// </summary>
public class StudentCodePrefixTests
{
    [Theory]
    [InlineData("2026-11-21T18:03:14Z", "STU-20261122-")] // 01:03 sáng 22/11 giờ VN
    [InlineData("2026-11-21T16:59:59Z", "STU-20261121-")] // 23:59 ngày 21/11 giờ VN
    [InlineData("2026-12-31T17:00:00Z", "STU-20270101-")] // 00:00 ngày 01/01/2027 giờ VN
    public void Prefix_UsesVietnamLocalDate(string utc, string expected)
    {
        var utcNow = DateTime.Parse(utc, null, System.Globalization.DateTimeStyles.AdjustToUniversal);

        StudentDirectoryWriteService.BuildStudentCodePrefix(utcNow).Should().Be(expected);
    }

    [Fact]
    public void ApplicationCode_UsesVietnamLocalDate()
    {
        var utcNow = DateTime.Parse("2026-11-21T18:03:14Z", null, System.Globalization.DateTimeStyles.AdjustToUniversal);
        var salt = Guid.Parse("209f56aa-0000-0000-0000-000000000000");

        ShdOneErp.Application.Modules.AdmissionVisa.Services.StudentApplicationWriteService
            .BuildApplicationCode(utcNow, salt).Should().Be("APP-20261122-209F56");
    }
}
