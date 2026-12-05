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
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Validators;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// T32 — bảo mật API sửa tay bảng công: cần <c>ta.timecard.edit</c> ở policy của endpoint VÀ ở tầng service theo pháp nhân của ngày.
/// Quyền xem (kể cả xem + tính lại) không sửa tay được → 403.
/// </summary>
public class TaTimecardOverrideApiSecurityTests
{
    private const string Edit = "ta.timecard.edit";
    private const string View = "ta.timecard.view";
    private const string Manage = "ta.timecard.manage";

    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _signedInUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();

    public TaTimecardOverrideApiSecurityTests()
    {
        _signedInUser.Setup(u => u.UserId).Returns(_userId);
        _signedInUser.Setup(u => u.IsAuthenticated).Returns(true);
    }

    private void Grant(string permissionCode)
    {
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(_userId, permissionCode, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(_userId, permissionCode, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
    }

    private static ShdOneErpDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private TaTimecardController Controller(ShdOneErpDbContext db) =>
        new(Mock.Of<ITaTimecardReadService>(), Mock.Of<ITaTimecardViewService>(), Mock.Of<ITaTimecardCalculationService>(), Mock.Of<ITaCalcRunService>(),
            new TaTimecardOverrideService(db, _signedInUser.Object, _permissions.Object, new TaPeriodLockGuard(db)))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

    private async Task<TaTimecardDay> AddDayAsync(ShdOneErpDbContext db)
    {
        var day = new TaTimecardDay(Guid.NewGuid(), new DateOnly(2099, 3, 2), new TaTimecardDayValues { LegalEntityId = _le, WorkingCardCount = 0.99m },
            Guid.NewGuid(), DateTime.UtcNow) { RowVersion = Guid.NewGuid().ToByteArray()[..8] };
        db.TaTimecardDays.Add(day);
        await db.SaveChangesAsync();
        return day;
    }

    private static SetTaTimecardOverrideRequest Set(TaTimecardDay day) => new()
    {
        FieldName = "WorkingCardCount", Value = 1m, Reason = "HR xác nhận", RowVersionBase64 = Convert.ToBase64String(day.RowVersion)
    };

    private static (int? Status, string? Code) ReadError(IActionResult result)
    {
        var objectResult = result.Should().BeAssignableTo<ObjectResult>().Subject;
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(objectResult.Value));
        return (objectResult.StatusCode, doc.RootElement.GetProperty("error").GetProperty("code").GetString());
    }

    private static MethodInfo Action(string name) => typeof(TaTimecardController).GetMethod(name)!;

    // ------------------------------------------------------------------ Policy của endpoint

    [Fact]
    public void SetAndRemove_UseTheTimecardEditPolicy_OnTheDayRoute()
    {
        Action(nameof(TaTimecardController.SetOverride)).GetCustomAttribute<AuthorizeAttribute>()!.Policy.Should().Be($"Permission:{Edit}");
        Action(nameof(TaTimecardController.RemoveOverride)).GetCustomAttribute<AuthorizeAttribute>()!.Policy.Should().Be($"Permission:{Edit}");
        Action(nameof(TaTimecardController.SetOverride)).GetCustomAttribute<HttpPutAttribute>()!.Template.Should().Be("{dayId:guid}/overrides");
        Action(nameof(TaTimecardController.RemoveOverride)).GetCustomAttribute<HttpDeleteAttribute>()!.Template.Should().Be("{dayId:guid}/overrides/{fieldName}");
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

        var policy = await provider.GetRequiredService<IAuthorizationPolicyProvider>()
            .GetPolicyAsync(Action(action).GetCustomAttribute<AuthorizeAttribute>()!.Policy!);
        var principal = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim("sub", _userId.ToString()) }, "Bearer"));
        var authentication = AuthenticateResult.Success(new AuthenticationTicket(principal, "Bearer"));
        var context = new DefaultHttpContext { RequestServices = provider, User = principal };
        return await provider.GetRequiredService<IPolicyEvaluator>().AuthorizeAsync(policy!, authentication, context, resource: null);
    }

    [Theory]
    [InlineData(nameof(TaTimecardController.SetOverride))]
    [InlineData(nameof(TaTimecardController.RemoveOverride))]
    public async Task ViewAndManageWithoutEdit_AreForbiddenByTheEndpointPolicy(string action)
    {
        Grant(View);
        Grant(Manage);

        var denied = await EvaluatePolicyOf(action);
        denied.Forbidden.Should().BeTrue("xem / tính lại không phải quyền sửa tay");
        denied.Challenged.Should().BeFalse();

        Grant(Edit);
        (await EvaluatePolicyOf(action)).Succeeded.Should().BeTrue();
    }

    // ------------------------------------------------------------------ Tầng service, qua controller

    [Fact]
    public async Task Set_WithViewOnly_Returns403_AndWritesNothing()
    {
        await using var db = CreateDb();
        var day = await AddDayAsync(db);
        Grant(View);

        var result = await Controller(db).SetOverride(day.Id, Set(day), CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        (await db.TaTimecardDayOverrides.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task Remove_WithViewOnly_Returns403()
    {
        await using var db = CreateDb();
        var day = await AddDayAsync(db);
        Grant(View);

        var result = await Controller(db).RemoveOverride(day.Id, "WorkingCardCount", Convert.ToBase64String(day.RowVersion), CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
    }

    [Fact]
    public async Task Set_WithEdit_Succeeds_AndAStaleVersionReturns409()
    {
        await using var db = CreateDb();
        var day = await AddDayAsync(db);
        Grant(Edit);

        (await Controller(db).SetOverride(day.Id, Set(day), CancellationToken.None)).Should().BeOfType<OkObjectResult>();

        var stale = Set(day) with { RowVersionBase64 = Convert.ToBase64String(Guid.NewGuid().ToByteArray()[..8]) };
        ReadError(await Controller(db).SetOverride(day.Id, stale, CancellationToken.None)).Should().Be((StatusCodes.Status409Conflict, "CONCURRENCY_CONFLICT"));
    }

    // ------------------------------------------------------------------ Kiểm tra đầu vào

    [Fact]
    public void Validator_RejectsFieldsOutsideTheWhitelist_MissingReason_BadValues_AndMissingVersion()
    {
        var validator = new SetTaTimecardOverrideRequestValidator();

        var result = validator.TestValidate(new SetTaTimecardOverrideRequest { FieldName = "FirstIn", Value = 1m, Reason = " " });
        result.ShouldHaveValidationErrorFor(x => x.FieldName);
        result.ShouldHaveValidationErrorFor(x => x.Reason);
        result.ShouldHaveValidationErrorFor(x => x.RowVersionBase64);

        validator.TestValidate(new SetTaTimecardOverrideRequest { FieldName = "WorkingMinutes", Value = 10.5m, Reason = "x", RowVersionBase64 = "AA==" })
            .ShouldHaveValidationErrorFor(x => x.Value);
        validator.TestValidate(new SetTaTimecardOverrideRequest { FieldName = "WorkingCardCount", Value = 0.5m, Reason = "x", RowVersionBase64 = "AA==" })
            .IsValid.Should().BeTrue();
    }
}
