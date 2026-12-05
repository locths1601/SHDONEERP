using System.Security.Claims;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Api.Authorization;
using ShdOneErp.Api.Controllers;
using ShdOneErp.Api.Middlewares;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Identity.DTOs;
using ShdOneErp.Application.Modules.Identity.Interfaces;
using ShdOneErp.Application.Modules.Identity.Services;
using ShdOneErp.Application.Modules.Organization.DTOs;
using ShdOneErp.Application.Modules.Organization.Interfaces;
using ShdOneErp.Application.Modules.Organization.Services;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// Ticket E02: người dùng ĐÃ đăng nhập nhưng thiếu quyền phải nhận 403 (FORBIDDEN), không phải 401.
/// SPA coi 401 là "phiên hết hạn" (làm mới token / đăng xuất) còn 403 là trạng thái "không có quyền" —
/// trả nhầm 401 sẽ đá người dùng ra khỏi phiên chỉ vì bấm vào thao tác mình không được phép.
/// </summary>
public class PermissionDenialStatusTests
{
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _legalEntityId = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _signedInUser = new();
    private readonly Mock<IPermissionResolver> _noPermissions = new();

    public PermissionDenialStatusTests()
    {
        _signedInUser.Setup(u => u.UserId).Returns(_userId);
        _signedInUser.Setup(u => u.IsAuthenticated).Returns(true);
        _signedInUser.Setup(u => u.IsAdmin).Returns(false);
        // Moq mặc định trả false cho mọi câu hỏi "có quyền không".
    }

    private static ShdOneErpDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private UserGroupWriteService UserGroups(ShdOneErpDbContext db) =>
        new(db, _signedInUser.Object, _noPermissions.Object, Mock.Of<IPermissionCacheInvalidator>());

    private OrgUnitWriteService OrgUnits(ShdOneErpDbContext db) =>
        new(db, _signedInUser.Object, _noPermissions.Object);

    private static T OnRequest<T>(T controller) where T : ControllerBase
    {
        controller.ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() };
        return controller;
    }

    private static (int? Status, string? Code) Read(IActionResult result)
    {
        var objectResult = result.Should().BeAssignableTo<ObjectResult>().Subject;
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(objectResult.Value));
        return (objectResult.StatusCode, doc.RootElement.GetProperty("error").GetProperty("code").GetString());
    }

    // ------------------------------------------------------------------
    // Qua HTTP: mã trạng thái mà trình duyệt thực sự nhận
    // ------------------------------------------------------------------

    [Fact]
    public async Task CreateUserGroup_SignedInWithoutPermission_Returns403Forbidden()
    {
        await using var db = CreateDb();
        var controller = OnRequest(new UserGroupsController(Mock.Of<IUserGroupReadService>(), UserGroups(db)));

        var result = await controller.Create(
            new CreateUserGroupRequest { Code = "E02_GROUP", Name = "Nhóm kiểm thử", ScopeType = ScopeType.LegalEntity },
            CancellationToken.None);

        Read(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
    }

    [Fact]
    public async Task CreateOrgUnit_SignedInWithoutPermission_Returns403Forbidden()
    {
        await using var db = CreateDb();
        var controller = OnRequest(new OrgUnitsController(Mock.Of<IOrgUnitReadService>(), OrgUnits(db)));

        var result = await controller.Create(
            new CreateOrgUnitRequest { LegalEntityId = _legalEntityId, Code = "E02", Name = "Phòng kiểm thử" },
            CancellationToken.None);

        Read(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
    }

    // ------------------------------------------------------------------
    // Mọi thao tác ghi còn lại của hai service: cùng một mã lỗi thiếu quyền
    // ------------------------------------------------------------------

    [Fact]
    public async Task UserGroupWrites_SignedInWithoutPermission_AllFailWithForbidden()
    {
        await using var db = CreateDb();
        var group = new UserGroup("E02_EXISTING", "Nhóm có sẵn", null, ScopeType.LegalEntity);
        db.UserGroups.Add(group);
        await db.SaveChangesAsync();
        var service = UserGroups(db);

        var denials = new Dictionary<string, Result>
        {
            ["update"] = await service.UpdateAsync(group.Id, new UpdateUserGroupRequest { Name = "Tên mới" }),
            ["delete"] = await service.DeleteAsync(group.Id),
            ["assign member"] = await service.AssignMemberAsync(group.Id, new AssignUserGroupMemberRequest { UserId = Guid.NewGuid() }),
            ["remove member"] = await service.RemoveMemberAsync(group.Id, Guid.NewGuid()),
            ["update permissions"] = await service.UpdatePermissionsAsync(group.Id, new UpdateGroupPermissionsRequest()),
        };

        denials.Select(d => (d.Key, d.Value.ErrorCode)).Should().OnlyContain(d => d.ErrorCode == "FORBIDDEN");
        (await db.UserGroups.SingleAsync()).Name.Should().Be("Nhóm có sẵn");
    }

    [Fact]
    public async Task OrgUnitWrites_SignedInWithoutPermission_AllFailWithForbidden()
    {
        await using var db = CreateDb();
        var unit = new OrgUnit(_legalEntityId, null, "E02", "Phòng có sẵn", null, "Department");
        db.OrgUnits.Add(unit);
        await db.SaveChangesAsync();
        var service = OrgUnits(db);

        var denials = new Dictionary<string, Result>
        {
            ["update"] = await service.UpdateAsync(unit.Id, new UpdateOrgUnitRequest { Name = "Tên mới" }),
            ["move"] = await service.MoveAsync(unit.Id, new MoveOrgUnitRequest()),
            ["delete"] = await service.DeleteAsync(unit.Id),
        };

        denials.Select(d => (d.Key, d.Value.ErrorCode)).Should().OnlyContain(d => d.ErrorCode == "FORBIDDEN");
        (await db.OrgUnits.SingleAsync()).Name.Should().Be("Phòng có sẵn");
    }

    // ------------------------------------------------------------------
    // Ngoại lệ "không có quyền truy cập" rơi tới middleware toàn cục
    // ------------------------------------------------------------------

    [Fact]
    public async Task Middleware_MapsUnauthorizedAccessException_To403Forbidden()
    {
        var middleware = new GlobalExceptionHandlerMiddleware(
            _ => throw new UnauthorizedAccessException("no access"),
            NullLogger<GlobalExceptionHandlerMiddleware>.Instance);
        var context = new DefaultHttpContext();
        context.Response.Body = new MemoryStream();

        await middleware.InvokeAsync(context);

        context.Response.StatusCode.Should().Be(StatusCodes.Status403Forbidden);
        context.Response.Body.Position = 0;
        using var doc = await JsonDocument.ParseAsync(context.Response.Body);
        doc.RootElement.GetProperty("error").GetProperty("code").GetString().Should().Be("FORBIDDEN");
    }

    // ------------------------------------------------------------------
    // Cổng [Authorize(Policy = "Permission:…")] ở tầng endpoint
    // ------------------------------------------------------------------

    private async Task<PolicyAuthorizationResult> EvaluatePermissionPolicy(bool signedIn)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddAuthorization();
        services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();
        services.AddScoped<IAuthorizationHandler, PermissionAuthorizationHandler>();
        services.AddSingleton(_signedInUser.Object);
        services.AddSingleton(_noPermissions.Object);
        await using var provider = services.BuildServiceProvider();

        var policy = await provider.GetRequiredService<IAuthorizationPolicyProvider>().GetPolicyAsync("Permission:ta.shift.view");
        var principal = signedIn
            ? new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim("sub", _userId.ToString()) }, "Bearer"))
            : new ClaimsPrincipal(new ClaimsIdentity());
        var authentication = signedIn
            ? AuthenticateResult.Success(new AuthenticationTicket(principal, "Bearer"))
            : AuthenticateResult.NoResult();
        var context = new DefaultHttpContext { RequestServices = provider, User = principal };

        return await provider.GetRequiredService<IPolicyEvaluator>().AuthorizeAsync(policy!, authentication, context, resource: null);
    }

    [Fact]
    public async Task EndpointPolicy_SignedInWithoutPermission_IsForbidden_NotChallenged()
    {
        var result = await EvaluatePermissionPolicy(signedIn: true);

        result.Forbidden.Should().BeTrue("thiếu quyền là 403");
        result.Challenged.Should().BeFalse("401 chỉ dành cho phiên không hợp lệ");
    }

    [Fact]
    public async Task EndpointPolicy_NotSignedIn_IsChallenged()
    {
        var result = await EvaluatePermissionPolicy(signedIn: false);

        result.Challenged.Should().BeTrue();
        result.Forbidden.Should().BeFalse();
    }
}
