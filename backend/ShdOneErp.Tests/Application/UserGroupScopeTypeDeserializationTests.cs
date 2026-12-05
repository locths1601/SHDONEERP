using System.Text.Json;
using FluentAssertions;
using ShdOneErp.Application.Modules.Identity.DTOs;
using ShdOneErp.Domain.Enums;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Regression test (QA 19/11/2026 — BUG-ID-01): màn "Tạo nhóm quyền" luôn lỗi 400
/// "Dữ liệu gửi lên không vượt qua kiểm tra tính hợp lệ".
///
/// Lỗi gốc: FE gửi <c>scopeType</c> dạng tên enum ("Global", "LegalEntity"...), còn API
/// không đăng ký JsonStringEnumConverter => System.Text.Json không chuyển được chuỗi sang
/// <see cref="ScopeType"/> => MVC model binding từ chối toàn bộ body.
///
/// Hành vi đúng: nhận được cả tên enum (không phân biệt hoa thường) lẫn giá trị số.
/// </summary>
public class UserGroupScopeTypeDeserializationTests
{
    private static readonly JsonSerializerOptions MvcJsonOptions = new(JsonSerializerDefaults.Web);

    [Theory]
    [InlineData("\"Global\"", ScopeType.Global)]
    [InlineData("\"LegalEntity\"", ScopeType.LegalEntity)]
    [InlineData("\"businessUnit\"", ScopeType.BusinessUnit)]
    [InlineData("\"Branch\"", ScopeType.Branch)]
    [InlineData("2", ScopeType.LegalEntity)]
    public void CreateUserGroupRequest_Should_Accept_Enum_Name_Or_Number(string scopeJson, ScopeType expected)
    {
        var json = $"{{\"code\":\"ADMISSION_TEAM\",\"name\":\"Ban Tuyển sinh\",\"scopeType\":{scopeJson},\"isActive\":true}}";

        var request = JsonSerializer.Deserialize<CreateUserGroupRequest>(json, MvcJsonOptions);

        request.Should().NotBeNull();
        request!.ScopeType.Should().Be(expected);
    }

    [Fact]
    public void CreateUserGroupRequest_Should_Reject_Unknown_Scope()
    {
        var json = "{\"code\":\"X\",\"name\":\"X\",\"scopeType\":\"Planet\"}";

        var act = () => JsonSerializer.Deserialize<CreateUserGroupRequest>(json, MvcJsonOptions);

        act.Should().Throw<JsonException>();
    }
}
