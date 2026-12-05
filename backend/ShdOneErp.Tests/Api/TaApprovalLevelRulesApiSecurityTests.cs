using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using ShdOneErp.Api.Authorization;
using ShdOneErp.Api.Controllers;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// T29 — cấu hình cấp duyệt bổ sung chỉ dành cho người có <c>ta.setup.manage</c>: policy của endpoint chặn người chỉ có quyền
/// xem, VÀ service xét lại quyền tại pháp nhân của quy tắc (có quyền ở pháp nhân khác cũng không sửa được). Kèm các quy tắc
/// nội dung (điều kiện phải đúng loại đơn, người duyệt phải có tài khoản) và xung đột phiên bản.
/// </summary>
public class TaApprovalLevelRulesApiSecurityTests
{
    private const string ViewPolicy = "Permission:ta.setup.view";
    private const string ManagePolicy = "Permission:ta.setup.manage";
    private const string Manage = "ta.setup.manage";

    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _signedInUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly ShdOneErpDbContext _db;
    private readonly Employee _director;
    private readonly Employee _noAccount;

    public TaApprovalLevelRulesApiSecurityTests()
    {
        _signedInUser.Setup(u => u.UserId).Returns(_userId);
        _signedInUser.Setup(u => u.IsAuthenticated).Returns(true);
        _db = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        foreach (var (id, code) in new[] { (_le, "SHD"), (_otherLe, "KHAC") })
        {
            var le = new LegalEntity(code, code, status: ShdOneErp.Domain.Enums.EntityStatus.Active);
            typeof(LegalEntity).GetProperty("Id")!.SetValue(le, id);
            _db.LegalEntities.Add(le);
        }
        var directorUser = new User("gd" + Guid.NewGuid().ToString("N")[..8], "gd@thu.local", "x", "Giám đốc");
        _db.Users.Add(directorUser);
        _director = NewEmployee("GD001", directorUser.Id);
        _noAccount = NewEmployee("NV009", null);
        _db.SaveChanges();
    }

    private Employee NewEmployee(string code, Guid? userId)
    {
        var e = new Employee(code, Guid.NewGuid(), userId, _le, null, null, "Ban GĐ", "Giám đốc", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        _db.Employees.Add(e);
        return e;
    }

    private void Grant(string permission, Guid legalEntityId)
    {
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(_userId, permission, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(_userId, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
    }

    private TaApprovalLevelRulesController Controller() =>
        new(Mock.Of<ITaApprovalLevelRuleReadService>(), new TaApprovalLevelRuleService(_db, _signedInUser.Object, _permissions.Object))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

    private static (int? Status, string? Code) ReadError(IActionResult result)
    {
        var objectResult = result.Should().BeAssignableTo<ObjectResult>().Subject;
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(objectResult.Value));
        return (objectResult.StatusCode, doc.RootElement.GetProperty("error").GetProperty("code").GetString());
    }

    private SaveTaApprovalLevelRuleRequest LongLeave(Guid? legalEntityId = null) => new()
    {
        LegalEntityId = legalEntityId ?? _le, RequestType = "Leave", ConditionType = "LeaveDaysAbove", Threshold = 3m, ApproverEmployeeId = _director.Id
    };

    private TaApprovalLevelRule SeedRule(Guid legalEntityId)
    {
        var rule = new TaApprovalLevelRule(legalEntityId, new TaApprovalLevelRuleValues("Leave", "Always", null, null, 1, true, null), null);
        _db.TaApprovalLevelRules.Add(rule);
        _db.SaveChanges();
        return rule;
    }

    // ------------------------------------------------------------------ Policy của endpoint

    private static IEnumerable<MethodInfo> Actions() =>
        typeof(TaApprovalLevelRulesController).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Any());

    private static string? PolicyOf(string action) =>
        typeof(TaApprovalLevelRulesController).GetMethod(action)!.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy;

    [Theory]
    [InlineData(nameof(TaApprovalLevelRulesController.GetRules), ViewPolicy)]
    [InlineData(nameof(TaApprovalLevelRulesController.CreateRule), ManagePolicy)]
    [InlineData(nameof(TaApprovalLevelRulesController.UpdateRule), ManagePolicy)]
    [InlineData(nameof(TaApprovalLevelRulesController.DeleteRule), ManagePolicy)]
    public void EveryAction_DeclaresItsSetupPolicy(string action, string expected)
    {
        Actions().Should().HaveCount(4);
        PolicyOf(action).Should().Be(expected);
        typeof(TaApprovalLevelRulesController).GetMethod(action)!.GetCustomAttributes<AllowAnonymousAttribute>(inherit: true).Should().BeEmpty();
    }

    private async Task<PolicyAuthorizationResult> EvaluatePolicyOf(string action)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddAuthorization();
        services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();
        services.AddScoped<IAuthorizationHandler, PermissionAuthorizationHandler>();
        services.AddSingleton(_signedInUser.Object);
        services.AddSingleton(_permissions.Object);
        await using var provider = services.BuildServiceProvider();

        var policy = await provider.GetRequiredService<IAuthorizationPolicyProvider>().GetPolicyAsync(PolicyOf(action)!);
        var principal = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim("sub", _userId.ToString()) }, "Bearer"));
        var authentication = AuthenticateResult.Success(new AuthenticationTicket(principal, "Bearer"));
        var context = new DefaultHttpContext { RequestServices = provider, User = principal };
        return await provider.GetRequiredService<IPolicyEvaluator>().AuthorizeAsync(policy!, authentication, context, resource: null);
    }

    [Theory]
    [InlineData(nameof(TaApprovalLevelRulesController.CreateRule))]
    [InlineData(nameof(TaApprovalLevelRulesController.UpdateRule))]
    [InlineData(nameof(TaApprovalLevelRulesController.DeleteRule))]
    public async Task Changing_WithOnlySetupView_IsForbiddenByTheEndpointPolicy(string action)
    {
        Grant("ta.setup.view", _le);

        var result = await EvaluatePolicyOf(action);

        result.Forbidden.Should().BeTrue("xem cấu hình không có nghĩa là được đổi chuỗi duyệt");
        result.Challenged.Should().BeFalse();
    }

    [Fact]
    public async Task Changing_WithSetupManage_PassesTheEndpointPolicy()
    {
        Grant(Manage, _le);

        (await EvaluatePolicyOf(nameof(TaApprovalLevelRulesController.CreateRule))).Succeeded.Should().BeTrue();
    }

    // ------------------------------------------------------------------ Kiểm lại ở service theo pháp nhân

    [Fact]
    public async Task Create_WithSetupManageOnlyInAnotherLegalEntity_Returns403_AndWritesNothing()
    {
        Grant(Manage, _otherLe);

        var result = await Controller().CreateRule(LongLeave(_le), CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        (await _db.TaApprovalLevelRules.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task UpdateAndDelete_OfARuleInALegalEntityWithoutSetupManage_Return403_AndChangeNothing()
    {
        var rule = SeedRule(_le);
        Grant(Manage, _otherLe);

        var update = await Controller().UpdateRule(rule.Id, LongLeave(_otherLe), CancellationToken.None);
        var delete = await Controller().DeleteRule(rule.Id, string.Empty, CancellationToken.None);

        ReadError(update).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        ReadError(delete).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        var stored = await _db.TaApprovalLevelRules.AsNoTracking().SingleAsync();
        stored.ConditionType.Should().Be("Always", "pháp nhân trong body không được dùng để xét quyền");
        stored.LegalEntityId.Should().Be(_le);
    }

    [Fact]
    public async Task WithSetupManageInTheLegalEntity_CreateUpdateAndDelete_Succeed()
    {
        Grant(Manage, _le);

        var created = await Controller().CreateRule(LongLeave(), CancellationToken.None);
        created.Should().BeOfType<OkObjectResult>();
        var rule = await _db.TaApprovalLevelRules.SingleAsync();
        rule.Should().BeEquivalentTo(new { LegalEntityId = _le, RequestType = "Leave", ConditionType = "LeaveDaysAbove", Threshold = (decimal?)3m, ApproverEmployeeId = (Guid?)_director.Id });

        var edit = LongLeave();
        edit.Threshold = 5m;
        edit.RowVersionBase64 = Convert.ToBase64String(rule.RowVersion);
        (await Controller().UpdateRule(rule.Id, edit, CancellationToken.None)).Should().BeOfType<OkObjectResult>();
        (await _db.TaApprovalLevelRules.AsNoTracking().SingleAsync()).Threshold.Should().Be(5m);

        (await Controller().DeleteRule(rule.Id, Convert.ToBase64String(rule.RowVersion), CancellationToken.None)).Should().BeOfType<OkObjectResult>();
        (await _db.TaApprovalLevelRules.AnyAsync()).Should().BeFalse();
    }

    [Theory]
    [InlineData("Ot", "LeaveDaysAbove", 3, "CONDITION_NOT_FOR_TYPE")]
    [InlineData("Leave", "LeaveDaysAbove", null, "THRESHOLD_REQUIRED")]
    public async Task Create_RefusesAConditionThatDoesNotFitTheRequestType(string type, string condition, int? threshold, string code)
    {
        Grant(Manage, _le);

        var result = await Controller().CreateRule(new SaveTaApprovalLevelRuleRequest { LegalEntityId = _le, RequestType = type, ConditionType = condition, Threshold = threshold },
            CancellationToken.None);

        ReadError(result).Code.Should().Be(code);
    }

    [Fact]
    public async Task Create_RefusesAnApproverWithoutAnActiveAccount()
    {
        Grant(Manage, _le);
        var request = LongLeave();
        request.ApproverEmployeeId = _noAccount.Id;

        ReadError(await Controller().CreateRule(request, CancellationToken.None)).Code.Should().Be("APPROVER_NO_ACCOUNT");
    }
}
