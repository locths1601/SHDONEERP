using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using FluentAssertions;
using FluentValidation.TestHelper;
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
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Validators;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// T30 — bảo mật của API kỳ công: tạo / chuyển trạng thái / khóa / mở lại cần <c>ta.period.manage</c>, đọc cần
/// <c>ta.timecard.view</c> (Q-PERM-1); mỗi quyền được kiểm ở policy của endpoint VÀ ở tầng service theo pháp nhân.
/// </summary>
public class TaPeriodsApiSecurityTests
{
    private const string Manage = "ta.period.manage";
    private const string View = "ta.timecard.view";

    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _signedInUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaPeriodReadService> _read = new();

    public TaPeriodsApiSecurityTests()
    {
        _signedInUser.Setup(u => u.UserId).Returns(_userId);
        _signedInUser.Setup(u => u.IsAuthenticated).Returns(true);
        _read.Setup(r => r.GetLockBlockersAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>())).ReturnsAsync(new TaPeriodLockBlockersDto());
        _read.Setup(r => r.GetPagedAsync(It.IsAny<TaPeriodQuery>(), It.IsAny<CancellationToken>())).ReturnsAsync(PagedResult<TaPeriodDto>.Empty());
    }

    /// <summary>Cấp một mã quyền tại pháp nhân <see cref="_le"/> (không cấp ở <see cref="_otherLe"/>).</summary>
    private void Grant(string permissionCode)
    {
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(_userId, permissionCode, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(_userId, permissionCode, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
    }

    private static ShdOneErpDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private TaPeriodsController Controller(ShdOneErpDbContext db) =>
        new(new TaPeriodViewService(_read.Object, _signedInUser.Object, _permissions.Object),
            new TaPeriodWriteService(db, _signedInUser.Object, _permissions.Object, _read.Object, ShdOneErp.Tests.Application.TaPeriodsServiceTests.NoUnitApprovals(),
                ShdOneErp.Tests.Application.TaPeriodsServiceTests.NoConfirmations()))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

    private static async Task<TaTimecardPeriod> AddPeriodAsync(ShdOneErpDbContext db, Guid legalEntityId, string status = TaPeriodStatuses.Open)
    {
        var period = new TaTimecardPeriod(legalEntityId, "2099-03", new DateOnly(2099, 3, 1), new DateOnly(2099, 3, 31), null)
        {
            RowVersion = Guid.NewGuid().ToByteArray()[..8]
        };
        foreach (var step in new[] { TaPeriodStatuses.EmployeeConfirming, TaPeriodStatuses.ManagerApproving, TaPeriodStatuses.Locked })
        {
            if (period.Status == status) break;
            period.TransitionTo(step, null, Guid.NewGuid(), DateTime.UtcNow);
        }
        db.TaTimecardPeriods.Add(period);
        await db.SaveChangesAsync();
        return period;
    }

    private static TransitionTaPeriodRequest To(TaTimecardPeriod period, string status, string? reason = null)
        => new() { ToStatus = status, Reason = reason, RowVersionBase64 = Convert.ToBase64String(period.RowVersion) };

    private static (int? Status, string? Code) ReadError(IActionResult result)
    {
        var objectResult = result.Should().BeAssignableTo<ObjectResult>().Subject;
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(objectResult.Value));
        return (objectResult.StatusCode, doc.RootElement.GetProperty("error").GetProperty("code").GetString());
    }

    // ------------------------------------------------------------------ Policy của endpoint

    private static IEnumerable<MethodInfo> Actions() =>
        typeof(TaPeriodsController).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Any());

    private static string? PolicyOf(string action) =>
        typeof(TaPeriodsController).GetMethod(action)!.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy;

    [Fact]
    public void Controller_IsUnderTheTaPeriodsRoute_AndRequiresAuthentication()
    {
        typeof(TaPeriodsController).GetCustomAttribute<RouteAttribute>()!.Template.Should().Be("api/v1/ta/periods");
        typeof(TaPeriodsController).GetCustomAttributes<AuthorizeAttribute>(inherit: false).Should().NotBeEmpty();
    }

    [Theory]
    [InlineData(nameof(TaPeriodsController.GetPaged), View)]
    [InlineData(nameof(TaPeriodsController.GetById), View)]
    [InlineData(nameof(TaPeriodsController.GetProposal), Manage)]
    [InlineData(nameof(TaPeriodsController.Create), Manage)]
    [InlineData(nameof(TaPeriodsController.Transition), Manage)]
    public void EachAction_UsesItsPermissionPolicy(string action, string permission)
        => PolicyOf(action).Should().Be($"Permission:{permission}");

    [Fact]
    public void NoActionIsLeftWithoutAPolicy()
        => Actions().Should().HaveCount(5).And.OnlyContain(a => a.GetCustomAttributes<AuthorizeAttribute>(true).Single().Policy != null);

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

    /// <summary>Quyền xem bảng công không mở được endpoint ghi; quyền quản lý kỳ không mở được endpoint đọc.</summary>
    [Theory]
    [InlineData(nameof(TaPeriodsController.GetPaged), View, Manage)]
    [InlineData(nameof(TaPeriodsController.GetById), View, Manage)]
    [InlineData(nameof(TaPeriodsController.GetProposal), Manage, View)]
    [InlineData(nameof(TaPeriodsController.Create), Manage, View)]
    [InlineData(nameof(TaPeriodsController.Transition), Manage, View)]
    public async Task EndpointPolicy_IsPassedOnlyByItsOwnPermission(string action, string permission, string other)
    {
        Grant(other);
        Grant("ta.timecard.manage");

        var denied = await EvaluatePolicyOf(action);
        denied.Forbidden.Should().BeTrue($"{action} cần quyền {permission}");
        denied.Challenged.Should().BeFalse();

        Grant(permission);
        (await EvaluatePolicyOf(action)).Succeeded.Should().BeTrue();
    }

    // ------------------------------------------------------------------ Tầng service, qua controller

    [Fact]
    public async Task Create_WithoutPeriodManageInThatLegalEntity_Returns403()
    {
        await using var db = CreateDb();
        Grant(View);
        _permissions.Setup(p => p.HasPermissionAsync(_userId, Manage, _otherLe, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);

        var result = await Controller(db).Create(new CreateTaPeriodRequest
        {
            LegalEntityId = _le, Code = "2099-03", FromDate = new DateTime(2099, 3, 1), ToDate = new DateTime(2099, 3, 31)
        }, CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        (await db.TaTimecardPeriods.AnyAsync()).Should().BeFalse();
    }

    [Theory]
    [InlineData(TaPeriodStatuses.Open, TaPeriodStatuses.EmployeeConfirming, null)]
    [InlineData(TaPeriodStatuses.ManagerApproving, TaPeriodStatuses.Locked, null)]
    [InlineData(TaPeriodStatuses.Locked, TaPeriodStatuses.Open, "Sai công")]
    public async Task TransitionLockAndReopen_OfAPeriodInAnotherLegalEntity_Return403(string from, string to, string? reason)
    {
        await using var db = CreateDb();
        var period = await AddPeriodAsync(db, _otherLe, from);
        Grant(Manage); // chỉ tại _le

        var result = await Controller(db).Transition(period.Id, To(period, to, reason), CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        (await db.TaTimecardPeriods.AsNoTracking().SingleAsync()).Status.Should().Be(from);
    }

    [Theory]
    [InlineData(TaPeriodStatuses.Open, TaPeriodStatuses.EmployeeConfirming, null)]
    [InlineData(TaPeriodStatuses.ManagerApproving, TaPeriodStatuses.Locked, null)]
    [InlineData(TaPeriodStatuses.Locked, TaPeriodStatuses.Open, "Sai công")]
    public async Task TransitionLockAndReopen_WithOnlyTimecardPermissions_Return403(string from, string to, string? reason)
    {
        await using var db = CreateDb();
        var period = await AddPeriodAsync(db, _le, from);
        Grant(View);
        Grant("ta.timecard.manage");

        var result = await Controller(db).Transition(period.Id, To(period, to, reason), CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
    }

    [Fact]
    public async Task Transition_WithPeriodManage_Succeeds()
    {
        await using var db = CreateDb();
        var period = await AddPeriodAsync(db, _le, TaPeriodStatuses.Locked);
        Grant(Manage);

        var result = await Controller(db).Transition(period.Id, To(period, TaPeriodStatuses.Open, "Sai công"), CancellationToken.None);

        result.Should().BeOfType<OkObjectResult>();
    }

    [Fact]
    public async Task List_ForALegalEntityWithoutTimecardView_Returns403_EvenWithPeriodManage()
    {
        await using var db = CreateDb();
        Grant(Manage);

        var result = await Controller(db).GetPaged(new TaPeriodQuery { LegalEntityId = _le }, CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
    }

    [Fact]
    public async Task Proposal_ForALegalEntityWithoutPeriodManage_Returns403()
    {
        await using var db = CreateDb();
        Grant(View);

        var result = await Controller(db).GetProposal(_le, CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
    }

    // ------------------------------------------------------------------ Kiểm tra đầu vào

    [Fact]
    public void CreateValidator_RejectsMissingLegalEntityAndCode_AndRangesOver62Days()
    {
        var validator = new CreateTaPeriodRequestValidator();

        var result = validator.TestValidate(new CreateTaPeriodRequest { Code = " ", FromDate = new DateTime(2099, 1, 1), ToDate = new DateTime(2099, 3, 4) });

        result.ShouldHaveValidationErrorFor(x => x.LegalEntityId);
        result.ShouldHaveValidationErrorFor(x => x.Code);
        result.ShouldHaveValidationErrorFor(x => x.ToDate);
        validator.TestValidate(new CreateTaPeriodRequest { LegalEntityId = _le, Code = "Q1", FromDate = new DateTime(2099, 1, 1), ToDate = new DateTime(2099, 3, 3) })
            .ShouldNotHaveAnyValidationErrors();
    }

    [Fact]
    public void TransitionValidator_NeedsAKnownStatusAndARowVersion()
    {
        var validator = new TransitionTaPeriodRequestValidator();

        var result = validator.TestValidate(new TransitionTaPeriodRequest { ToStatus = "Closed", RowVersionBase64 = "" });

        result.ShouldHaveValidationErrorFor(x => x.ToStatus);
        result.ShouldHaveValidationErrorFor(x => x.RowVersionBase64);
        validator.TestValidate(new TransitionTaPeriodRequest { ToStatus = "Locked", RowVersionBase64 = "AAAAAAAAB9E=" }).ShouldNotHaveAnyValidationErrors();
    }

    [Fact]
    public void QueryValidator_BoundsPagingAndStatus()
    {
        var validator = new TaPeriodQueryValidator();

        validator.TestValidate(new TaPeriodQuery { PageSize = 101 }).ShouldHaveValidationErrorFor(x => x.PageSize);
        validator.TestValidate(new TaPeriodQuery { Status = "Closed" }).ShouldHaveValidationErrorFor(x => x.Status);
        validator.TestValidate(new TaPeriodQuery { Status = "Locked", Year = 2099 }).ShouldNotHaveAnyValidationErrors();
    }
}
