using FluentAssertions;
using ShdOneErp.Application.Modules.Party360.DTOs;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Regression test (QA 19/11/2026 — BUG-STU-02): trang "Hồ sơ du học 360°" báo thiếu CCCD / hộ chiếu
/// dù học viên đã có giấy tờ. sp_Party_Student_GetDetailById trả cột IdType / IdNumber / IssuePlace /
/// IsPrimary (đúng contract FE <c>idType/idNumber</c>) nhưng <see cref="PartyIdentificationDto"/> không
/// có các thuộc tính này nên Dapper bỏ qua => JSON trả chuỗi rỗng.
/// </summary>
public class PartyStudentIdentificationMappingTests
{
    [Theory]
    [InlineData("IdType")]
    [InlineData("IdNumber")]
    [InlineData("IssuePlace")]
    [InlineData("IsPrimary")]
    public void PartyIdentificationDto_Should_Expose_Student_Sp_Columns(string column)
    {
        var prop = typeof(PartyIdentificationDto).GetProperty(column);

        prop.Should().NotBeNull($"cột {column} của sp_Party_Student_GetDetailById phải map được vào DTO");
        prop!.CanWrite.Should().BeTrue();
    }
}
