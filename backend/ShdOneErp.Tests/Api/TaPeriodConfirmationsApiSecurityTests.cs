using System.Reflection;
using System.Text.Json;
using FluentAssertions;
using FluentValidation.TestHelper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Moq;
using ShdOneErp.Api.Controllers;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Validators;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// T34 — bảo mật của API xác nhận công. Phía HR: policy <c>ta.period.manage</c> trên endpoint VÀ kiểm lại ở service theo pháp nhân của
/// kỳ. Tự phục vụ: chỉ cần đăng nhập, không action nào nhận mã nhân viên / tài khoản; "chỉ dòng của mình" được chứng minh ở
/// <c>TaPeriodConfirmationServiceTests</c> (ghi) và <c>TaPeriodConfirmationsSqlIntegrationTests</c> (đọc).
/// </summary>
public class TaPeriodConfirmationsApiSecurityTests
{
    private const string Manage = "ta.period.manage";

    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _signedInUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaPeriodConfirmationReadService> _read = new();
    private readonly Mock<ITaPeriodReadService> _periods = new();
    private readonly Mock<ITaPeriodConfirmationService> _write = new();

    public TaPeriodConfirmationsApiSecurityTests()
    {
        _signedInUser.Setup(u => u.UserId).Returns(_userId);
        _signedInUser.Setup(u => u.IsAuthenticated).Returns(true);
        _read.Setup(r => r.GetSummaryAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid id, CancellationToken _) => new TaPeriodConfirmationSummaryDto { PeriodId = id, LegalEntityId = _le });
        _read.Setup(r => r.GetPagedAsync(It.IsAny<Guid>(), It.IsAny<TaPeriodConfirmationQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PagedResult<TaPeriodConfirmationDto>(new List<TaPeriodConfirmationDto>(), 1, 25, 0));
        _read.Setup(r => r.GetMineAsync(It.IsAny<CancellationToken>())).ReturnsAsync(new List<TaMyConfirmationDto>());
    }

    private void Grant(string permission, Guid legalEntityId)
        => _permissions.Setup(p => p.HasPermissionAsync(_userId, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

    private Guid VisiblePeriod()
    {
        var id = Guid.NewGuid();
        _periods.Setup(p => p.GetByIdAsync(id, It.IsAny<CancellationToken>())).ReturnsAsync(new TaPeriodDto { Id = id, LegalEntityId = _le });
        return id;
    }

    private TaPeriodConfirmationViewService View(ICurrentUser? user = null)
        => new(_read.Object, _periods.Object, user ?? _signedInUser.Object, _permissions.Object, TimeProvider.System);

    private TaPeriodConfirmationsController Hr() =>
        new(View(), _write.Object) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };

    private MyTaPeriodConfirmationsController Mine(ICurrentUser? user = null) =>
        new(View(user), _write.Object) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };

    private static (int? Status, string? Code) ReadError(IActionResult result)
    {
        var objectResult = result.Should().BeAssignableTo<ObjectResult>().Subject;
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(objectResult.Value));
        return (objectResult.StatusCode, doc.RootElement.GetProperty("error").GetProperty("code").GetString());
    }

    private static int? StatusOf(IActionResult result) => result.Should().BeAssignableTo<ObjectResult>().Subject.StatusCode;

    // ------------------------------------------------------------------ Policy của endpoint

    private static string? PolicyOf(Type controller, string action) =>
        controller.GetMethod(action)!.GetCustomAttributes<AuthorizeAttribute>(inherit: true).SingleOrDefault()?.Policy;

    [Theory]
    [InlineData(nameof(TaPeriodConfirmationsController.GetPeriodConfirmationSummary))]
    [InlineData(nameof(TaPeriodConfirmationsController.GetPeriodConfirmations))]
    [InlineData(nameof(TaPeriodConfirmationsController.ResolvePeriodConfirmation))]
    public void HrActions_RequireThePeriodManagePolicy(string action)
        => PolicyOf(typeof(TaPeriodConfirmationsController), action).Should().Be("Permission:ta.period.manage");

    [Fact]
    public void SelfService_RequiresSignIn_AndNoActionTakesAnEmployeeOrUserId()
    {
        typeof(TaPeriodConfirmationsController).GetCustomAttributes<AuthorizeAttribute>(inherit: false).Should().NotBeEmpty();
        typeof(MyTaPeriodConfirmationsController).GetCustomAttributes<AuthorizeAttribute>(inherit: false).Should().NotBeEmpty();
        typeof(MyTaPeriodConfirmationsController).GetCustomAttribute<RouteAttribute>()!.Template.Should().Be("api/v1/me/ta/periods");

        var actions = typeof(MyTaPeriodConfirmationsController).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Any()).ToList();
        actions.Should().HaveCount(3);
        actions.SelectMany(m => m.GetParameters()).Select(p => p.Name!.ToLowerInvariant())
            .Should().NotContain(name => name.Contains("employee") || name.Contains("user"));
        typeof(DisputeTaTimecardRequest).GetProperties().Select(p => p.Name.ToLowerInvariant())
            .Should().NotContain(name => name.Contains("employee") || name.Contains("user"));
    }

    // ------------------------------------------------------------------ Phía HR: tầng service

    [Fact]
    public async Task ProgressAndList_WithManageOnlyAtAnotherLegalEntity_AreForbidden_AndReadNothing()
    {
        var periodId = VisiblePeriod();
        Grant(Manage, _otherLe);

        ReadError(await Hr().GetPeriodConfirmationSummary(periodId, CancellationToken.None)).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        ReadError(await Hr().GetPeriodConfirmations(periodId, new TaPeriodConfirmationQuery(), CancellationToken.None))
            .Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        _read.Verify(r => r.GetSummaryAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
        _read.Verify(r => r.GetPagedAsync(It.IsAny<Guid>(), It.IsAny<TaPeriodConfirmationQuery>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task ProgressAndList_AreOpenToAPeriodManagerOfThatLegalEntity_AndAnUnseenPeriodIsNotFound()
    {
        var periodId = VisiblePeriod();
        Grant(Manage, _le);

        StatusOf(await Hr().GetPeriodConfirmationSummary(periodId, CancellationToken.None)).Should().Be(StatusCodes.Status200OK);
        StatusOf(await Hr().GetPeriodConfirmations(periodId, new TaPeriodConfirmationQuery(), CancellationToken.None)).Should().Be(StatusCodes.Status200OK);
        ReadError(await Hr().GetPeriodConfirmationSummary(Guid.NewGuid(), CancellationToken.None)).Should().Be((StatusCodes.Status404NotFound, "NOT_FOUND"));
    }

    [Fact]
    public async Task ResolveRefusedByTheService_IsA403_AndAStaleOneA409()
    {
        _write.SetupSequence(w => w.ResolveAsync(It.IsAny<Guid>(), It.IsAny<ResolveTaConfirmationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result.Fail("FORBIDDEN", "Không có quyền."))
            .ReturnsAsync(Result.Fail("CONCURRENCY_CONFLICT", "Đã đổi."));
        var request = new ResolveTaConfirmationRequest { ResolutionNote = "x", RowVersionBase64 = "AAAAAAAAAAA=" };

        ReadError(await Hr().ResolvePeriodConfirmation(Guid.NewGuid(), request, CancellationToken.None)).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        ReadError(await Hr().ResolvePeriodConfirmation(Guid.NewGuid(), request, CancellationToken.None)).Should().Be((StatusCodes.Status409Conflict, "CONCURRENCY_CONFLICT"));
    }

    // ------------------------------------------------------------------ Tự phục vụ

    [Fact]
    public async Task Mine_WithoutAValidSession_IsUnauthorized_AndReadsNothing()
    {
        var anonymous = new Mock<ICurrentUser>();

        ReadError(await Mine(anonymous.Object).GetMyConfirmations(CancellationToken.None)).Should().Be((StatusCodes.Status401Unauthorized, "UNAUTHORIZED"));
        _read.Verify(r => r.GetMineAsync(It.IsAny<CancellationToken>()), Times.Never);
        StatusOf(await Mine().GetMyConfirmations(CancellationToken.None)).Should().Be(StatusCodes.Status200OK);
    }

    // ------------------------------------------------------------------ Kiểm tra đầu vào

    [Fact]
    public void Validators_RequireDatesAndAComment_ForADispute_AndANoteAndRowVersion_ForAResolution()
    {
        var dispute = new DisputeTaTimecardRequestValidator().TestValidate(new DisputeTaTimecardRequest { Comment = " " });
        dispute.ShouldHaveValidationErrorFor(x => x.Dates);
        dispute.ShouldHaveValidationErrorFor(x => x.Comment);
        new DisputeTaTimecardRequestValidator().TestValidate(new DisputeTaTimecardRequest { Dates = { new DateTime(2099, 3, 2) }, Comment = "Sai" })
            .ShouldNotHaveAnyValidationErrors();

        var resolve = new ResolveTaConfirmationRequestValidator().TestValidate(new ResolveTaConfirmationRequest { ResolutionNote = new string('x', 1001) });
        resolve.ShouldHaveValidationErrorFor(x => x.RowVersionBase64);
        resolve.ShouldHaveValidationErrorFor(x => x.ResolutionNote);
    }
}
