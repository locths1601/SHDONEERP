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
/// T35 — bảo mật của API bảng công đơn vị. Phía HR: policy <c>ta.timecard.view</c> / <c>ta.period.manage</c>. Hộp duyệt: chỉ cần
/// đăng nhập (trưởng đơn vị không có quyền ta.*), nên service tự kiểm "người được giao hoặc có quyền tại pháp nhân của kỳ"; quyết
/// định duyệt / từ chối được kiểm trên SQL thật ở <c>TaPeriodApprovalsSqlIntegrationTests</c>.
/// </summary>
public class TaPeriodApprovalsApiSecurityTests
{
    private const string View = "ta.timecard.view";
    private const string Approve = "ta.timecard.approve";

    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _signedInUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaPeriodApprovalReadService> _read = new();
    private readonly Mock<ITaPeriodReadService> _periods = new();
    private readonly Mock<ITaPeriodApprovalService> _write = new();

    public TaPeriodApprovalsApiSecurityTests()
    {
        _signedInUser.Setup(u => u.UserId).Returns(_userId);
        _signedInUser.Setup(u => u.IsAuthenticated).Returns(true);
        _read.Setup(r => r.GetEmployeesAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>())).ReturnsAsync(new List<TaPeriodApprovalEmployeeDto>());
        _read.Setup(r => r.GetByPeriodAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>())).ReturnsAsync(new List<TaPeriodApprovalDto>());
    }

    private void Grant(string permission, Guid legalEntityId)
        => _permissions.Setup(p => p.HasPermissionAsync(_userId, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

    /// <summary>Thủ tục đọc trả về dòng (vd. thủ tục bị nới lỏng nhầm) — service vẫn phải tự chặn.</summary>
    private Guid StoredApproval(bool assignedToMe)
    {
        var id = Guid.NewGuid();
        _read.Setup(r => r.GetByIdAsync(id, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new TaPeriodApprovalDto { Id = id, LegalEntityId = _le, AssignedToMe = assignedToMe, Status = "Pending" });
        return id;
    }

    private MyTaTimecardApprovalsController Inbox() =>
        new(new TaPeriodApprovalViewService(_read.Object, _periods.Object, _signedInUser.Object, _permissions.Object), _write.Object)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

    private TaPeriodApprovalsController Hr() =>
        new(new TaPeriodApprovalViewService(_read.Object, _periods.Object, _signedInUser.Object, _permissions.Object), _write.Object)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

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
    [InlineData(nameof(TaPeriodApprovalsController.GetPeriodApprovals), "Permission:ta.timecard.view")]
    [InlineData(nameof(TaPeriodApprovalsController.SyncPeriodApprovals), "Permission:ta.period.manage")]
    [InlineData(nameof(TaPeriodApprovalsController.ResubmitPeriodApproval), "Permission:ta.period.manage")]
    public void HrActions_UseTheirPermissionPolicy(string action, string policy)
        => PolicyOf(typeof(TaPeriodApprovalsController), action).Should().Be(policy);

    [Fact]
    public void BothControllers_RequireSignIn_AndTheInboxTakesNoEmployeeOrUserId()
    {
        typeof(TaPeriodApprovalsController).GetCustomAttributes<AuthorizeAttribute>(inherit: false).Should().NotBeEmpty();
        typeof(MyTaTimecardApprovalsController).GetCustomAttributes<AuthorizeAttribute>(inherit: false).Should().NotBeEmpty();
        typeof(MyTaTimecardApprovalsController).GetCustomAttribute<RouteAttribute>()!.Template.Should().Be("api/v1/me/ta/timecard-approvals");

        var parameters = typeof(MyTaTimecardApprovalsController).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Any())
            .SelectMany(m => m.GetParameters())
            .Select(p => p.Name!.ToLowerInvariant());
        parameters.Should().NotContain(name => name.Contains("employee") || name.Contains("user"));
    }

    // ------------------------------------------------------------------ Hộp duyệt: tầng service

    [Fact]
    public async Task Detail_ForAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden()
    {
        var id = StoredApproval(assignedToMe: false);

        ReadError(await Inbox().GetTimecardApproval(id, CancellationToken.None)).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        ReadError(await Inbox().GetTimecardApprovalEmployees(id, CancellationToken.None)).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        _read.Verify(r => r.GetEmployeesAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Detail_WithThePermissionOnlyAtAnotherLegalEntity_IsForbidden()
    {
        Grant(Approve, _otherLe);
        Grant(View, _otherLe);
        var id = StoredApproval(assignedToMe: false);

        ReadError(await Inbox().GetTimecardApproval(id, CancellationToken.None)).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
    }

    [Fact]
    public async Task Detail_IsOpenToTheAssignee_AndToAnApproveOrViewHolderAtThePeriodsLegalEntity()
    {
        StatusOf(await Inbox().GetTimecardApproval(StoredApproval(assignedToMe: true), CancellationToken.None)).Should().Be(StatusCodes.Status200OK);

        Grant(Approve, _le);
        StatusOf(await Inbox().GetTimecardApprovalEmployees(StoredApproval(assignedToMe: false), CancellationToken.None)).Should().Be(StatusCodes.Status200OK);
    }

    [Fact]
    public async Task Detail_OutsideTheProceduresScope_IsNotFound()
    {
        ReadError(await Inbox().GetTimecardApproval(Guid.NewGuid(), CancellationToken.None)).Should().Be((StatusCodes.Status404NotFound, "NOT_FOUND"));
    }

    [Fact]
    public async Task ADecisionRefusedByTheService_IsA403_AndAStaleOneA409()
    {
        _write.Setup(w => w.ApproveAsync(It.IsAny<Guid>(), It.IsAny<TaPeriodApprovalDecisionRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result.Fail("FORBIDDEN", "Không được giao."));
        _write.Setup(w => w.RejectAsync(It.IsAny<Guid>(), It.IsAny<TaPeriodApprovalDecisionRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result.Fail("CONCURRENCY_CONFLICT", "Đã đổi."));
        var request = new TaPeriodApprovalDecisionRequest { Comment = "x", RowVersionBase64 = "AAAAAAAAAAA=" };

        ReadError(await Inbox().ApproveTimecard(Guid.NewGuid(), request, CancellationToken.None)).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        ReadError(await Inbox().RejectTimecard(Guid.NewGuid(), request, CancellationToken.None)).Should().Be((StatusCodes.Status409Conflict, "CONCURRENCY_CONFLICT"));
    }

    // ------------------------------------------------------------------ Phía HR: tầng service

    [Fact]
    public async Task PeriodApprovals_WithViewOnlyAtAnotherLegalEntity_IsForbidden_AndAnUnseenPeriodIsNotFound()
    {
        var periodId = Guid.NewGuid();
        _periods.Setup(p => p.GetByIdAsync(periodId, It.IsAny<CancellationToken>())).ReturnsAsync(new TaPeriodDto { Id = periodId, LegalEntityId = _le });
        Grant(View, _otherLe);

        ReadError(await Hr().GetPeriodApprovals(periodId, CancellationToken.None)).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        ReadError(await Hr().GetPeriodApprovals(Guid.NewGuid(), CancellationToken.None)).Should().Be((StatusCodes.Status404NotFound, "NOT_FOUND"));

        Grant(View, _le);
        StatusOf(await Hr().GetPeriodApprovals(periodId, CancellationToken.None)).Should().Be(StatusCodes.Status200OK);
    }

    // ------------------------------------------------------------------ Kiểm tra đầu vào

    [Fact]
    public void Validators_RequireTheRowVersion_AndCapTheComment()
    {
        var decision = new TaPeriodApprovalDecisionRequestValidator().TestValidate(
            new TaPeriodApprovalDecisionRequest { Comment = new string('x', 1001), RowVersionBase64 = null });
        decision.ShouldHaveValidationErrorFor(x => x.RowVersionBase64);
        decision.ShouldHaveValidationErrorFor(x => x.Comment);

        new TaPeriodApprovalResubmitRequestValidator().TestValidate(new TaPeriodApprovalResubmitRequest())
            .ShouldHaveValidationErrorFor(x => x.RowVersionBase64);
    }
}
