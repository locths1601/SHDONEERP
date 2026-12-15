using System.Reflection;
using FluentAssertions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using ShdOneErp.Api.Controllers;
using Xunit;
using Xunit.Abstractions;

namespace ShdOneErp.Tests.Architecture;

/// <summary>
/// Rule 40 section 3 (deny by default): every controller action declares a permission policy
/// (<c>[Authorize(Policy = "Permission:...")]</c> or <c>[RequireAnyPermission]</c>, on the action or its
/// controller), or is explicitly <c>[AllowAnonymous]</c>, or is on a list with a reason:
/// <see cref="SignedInOnlyByDesign"/> (decided, each entry cites where) or the baseline
/// <c>Baselines/controller-actions-without-permission-policy.txt</c> (actions that had no policy when this
/// guard was written and that nobody has reviewed yet).
/// A new action that is none of these fails here, so it cannot join silently.
/// </summary>
[Trait("Category", "Guard")]
public class ControllerActionPolicyGuardTests
{
    private const string Baseline = "controller-actions-without-permission-policy";
    private const string PermissionPolicyPrefix = "Permission:";

    // TA self-service (docs/hrm/TA_CORE_SPEC_V1.md section 6): no ta.* permission by decision. An action may be listed here only
    // when the service restricts it to the caller's own data AND a test proves another user's request is refused; each entry
    // names that test. No action accepts an employee id (TaRequestsApiWiringTests.SelfServiceEndpoints_RequireSignIn_AndNeverAcceptAnEmployeeId).
    private const string TaOwn = "TA self-service, the employee comes from the account; another user's request is refused: ";
    private const string TaDecide = "TA self-service, only the assigned approver or a holder of the type's approve permission decides; anyone else is refused: ";
    // T35: the approver of a unit's timecard is the unit head (Q-UNIT-1), who usually holds no ta.* permission.
    private const string TaUnitDecide = "TA unit timecard approval, only the assigned approver or a holder of ta.timecard.approve at the period's legal entity sees or decides; anyone else is refused: ";
    private const string UnitSql = "TaPeriodApprovalsSqlIntegrationTests.";
    private const string ConfirmService = "TaPeriodConfirmationServiceTests.";
    private const string ConfirmSql = "TaPeriodConfirmationsSqlIntegrationTests.";
    private const string UnitApi = "TaPeriodApprovalsApiSecurityTests.";
    private const string LeaveService = "TaRequestsLeaveServiceTests.";
    private const string LeaveSql = "TaLeaveRequestSqlIntegrationTests.";
    private const string MissionService = "TaRequestsMissionServiceTests.";
    private const string MissionSql = "TaMissionRequestSqlIntegrationTests.";
    private const string OtService = "TaRequestsOtServiceTests.";
    private const string OtSql = "TaOtRequestSqlIntegrationTests.";
    private const string ExplanationService = "TaRequestsExplanationServiceTests.";
    private const string ExplanationSql = "TaExplanationSqlIntegrationTests.";
    private const string LateEarlyService = "TaRequestsLateEarlyServiceTests.";
    private const string LateEarlySql = "TaLateEarlyRequestSqlIntegrationTests.";

    /// <summary>
    /// Actions that any signed-in user may call, by a recorded decision. Key: <c>Controller.Action</c>.
    /// Add an entry only with the place where the decision is written down.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string> SignedInOnlyByDesign = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["AuthController.ChangePassword"] = "acts on the caller's own session: a signed-in user changes their own password",
        ["AuthController.GetCurrentUserProfile"] = "acts on the caller's own session: returns the caller's own profile and permissions",
        ["AuthController.Logout"] = "acts on the caller's own session: revokes the caller's own refresh token",
        ["EmployeeContactCardController.ByEmployee"] = "work contact card for every signed-in user; pinned by UserAccountApiWiringTests.EmployeeContactCardController_AnySignedInUser_NoPermissionPolicy",
        ["EmployeeContactCardController.ByUser"] = "work contact card for every signed-in user; pinned by UserAccountApiWiringTests.EmployeeContactCardController_AnySignedInUser_NoPermissionPolicy",
        ["MyWorkController.HomeOverview"] = "home page figures for every signed-in user: each block (HR, CRM) is read only when the caller holds that module's view permission at some scope, and the procedures filter by the caller's own memberships, failing closed; pinned by HomeOverviewServiceTests.NoPermission_ReturnsEmptyBlocks_AndNeverQueries and HomeOverviewSqlIntegrationTests (fail closed without a viewer)",
        ["MyTaAttendanceController.CheckIn"] = "TA self-service (docs/hrm/TA_CORE_SPEC_V1.md section 6, ticket T07): no request body; the service derives the employee from the account and requires the profile's web check-in switch; pinned by TaLogsMyAttendanceApiSecurityTests and TaLogsCheckInServiceTests.CheckIn_UsesOnlyTheSignedInUsersOwnProfile_AColleaguesSwitchNeverLetsThemIn",
        ["MyTaAttendanceController.GetMyAttendance"] = "TA self-service (docs/hrm/TA_CORE_SPEC_V1.md section 6, ticket T07): the procedure derives the employee from the account; pinned by TaLogsMyAttendanceApiSecurityTests and TaLogsMineSqlIntegrationTests.Mine_ReturnsOnlyTheSignedInEmployeesOwnLogs_AndNeverAColleagues",
        ["MyTaCompOffLedgerController.GetMyCompOffLedger"] = "TA self-service (docs/hrm/TA_CORE_SPEC_V1.md section 6, ticket T26): no parameter, the procedure derives the employee from the account; pinned by TaCompOffLedgerApiSecurityTests.SelfServiceLedger_RequiresSignIn_AndNeverAcceptsAnEmployeeId and TaCompOffLedgerReadSqlIntegrationTests.Mine_ReturnsOnlyTheSignedInEmployeesOwnLedger",
        ["MyTaLeaveBalanceController.GetMyLeaveBalance"] = "TA self-service (docs/hrm/TA_CORE_SPEC_V1.md section 6): the procedure derives the employee from the account; pinned by TaBalanceApiSecurityTests.SelfServiceBalance_RequiresSignIn_AndNeverAcceptsAnEmployeeId and TaLeaveBalanceSqlIntegrationTests.Mine_ReturnsOnlyTheSignedInEmployeesOwnBalance",
        ["MyTaRequestsController.ApproveMissionRequest"] = TaDecide + MissionService + "Decide_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden_AndChangesNothing",
        ["MyTaRequestsController.CancelMyMissionRequest"] = TaOwn + MissionService + "AnotherEmployee_CanNeitherSubmitNorCancelSomeoneElsesMission_ThroughTheSelfServicePath",
        ["MyTaRequestsController.CreateMyMissionRequest"] = TaOwn + MissionService + "CreateMine_IgnoresAnyEmployeeIdInThePayload",
        ["MyTaRequestsController.DownloadRequestAttachment"] = "TA self-service, a file opens only for the owner, the assigned approver or an approve-permission holder of that request: "
            + MissionSql + "Attachments_AreListedAndOpenedOnlyForThoseWhoMaySeeTheRequest",
        ["MyTaRequestsController.GetMissionRequest"] = TaOwn + MissionSql + "AnotherEmployee_SeesNothingOfSomeoneElsesMission_ThroughSelfService",
        ["MyTaRequestsController.GetMyRequests"] = TaOwn + MissionSql + "AnotherEmployee_SeesNothingOfSomeoneElsesMission_ThroughSelfService",
        ["MyTaRequestsController.GetRequestAttachments"] = "TA self-service, attachments are listed only for the owner, the assigned approver or an approve-permission holder of that request: "
            + MissionSql + "Attachments_AreListedAndOpenedOnlyForThoseWhoMaySeeTheRequest",
        ["MyTaRequestsController.RejectMissionRequest"] = TaDecide + MissionService + "Decide_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden_AndChangesNothing",
        ["MyTaRequestsController.SubmitMyMissionRequest"] = TaOwn + MissionService + "AnotherEmployee_CanNeitherSubmitNorCancelSomeoneElsesMission_ThroughTheSelfServicePath",
        ["MyTaRequestsController.ApproveOtRequest"] = TaDecide + OtService + "Decide_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden_AndChangesNothing",
        ["MyTaRequestsController.CancelMyOtRequest"] = TaOwn + OtService + "AnotherEmployee_CanNeitherSubmitNorCancelSomeoneElsesOtRequest_ThroughTheSelfServicePath",
        ["MyTaRequestsController.CreateMyOtRequest"] = TaOwn + OtService + "CreateMine_IgnoresAnyEmployeeIdInThePayload",
        ["MyTaRequestsController.GetMyOtRequestOptions"] = "TA self-service, returns no request data: the OT settings of the caller's own legal entity, nothing without an employee profile; "
            + OtSql + "OtRequestOptions_AreThoseOfTheCallersOwnLegalEntity_AndHrNeedsTheCreatePermission",
        ["MyTaRequestsController.GetOtRequest"] = TaOwn + OtSql + "AnotherEmployee_SeesNothingOfSomeoneElsesOtRequest_ThroughSelfService",
        ["MyTaRequestsController.RejectOtRequest"] = TaDecide + OtService + "Decide_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden_AndChangesNothing",
        ["MyTaRequestsController.SubmitMyOtRequest"] = TaOwn + OtService + "AnotherEmployee_CanNeitherSubmitNorCancelSomeoneElsesOtRequest_ThroughTheSelfServicePath",
        ["MyTaRequestsController.ApproveExplanation"] = TaDecide + ExplanationService + "Decide_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden_AndCreatesNoLog",
        ["MyTaRequestsController.CancelMyExplanation"] = TaOwn + ExplanationService + "AnotherEmployee_CanNeitherSubmitNorCancelSomeoneElsesExplanation_ThroughTheSelfServicePath",
        ["MyTaRequestsController.CreateMyExplanation"] = TaOwn + ExplanationService + "CreateMine_IgnoresAnyEmployeeIdInThePayload",
        ["MyTaRequestsController.GetExplanation"] = TaOwn + ExplanationSql + "AnotherEmployee_SeesNothingOfSomeoneElsesExplanation_ThroughSelfService",
        ["MyTaRequestsController.RejectExplanation"] = TaDecide + ExplanationService + "Decide_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden_AndCreatesNoLog",
        ["MyTaRequestsController.SubmitMyExplanation"] = TaOwn + ExplanationService + "AnotherEmployee_CanNeitherSubmitNorCancelSomeoneElsesExplanation_ThroughTheSelfServicePath",
        ["MyTaRequestsController.ApproveLateEarlyRequest"] = TaDecide + LateEarlyService + "Decide_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden",
        ["MyTaRequestsController.CancelMyLateEarlyRequest"] = TaOwn + LateEarlyService + "AnotherEmployee_CanNeitherSubmitNorCancelSomeoneElsesRequest_ThroughTheSelfServicePath",
        ["MyTaRequestsController.CreateMyLateEarlyRequest"] = TaOwn + LateEarlyService + "CreateMine_IgnoresAnyEmployeeIdInThePayload",
        ["MyTaRequestsController.GetLateEarlyRequest"] = TaOwn + LateEarlySql + "AnotherEmployee_SeesNothingOfSomeoneElsesRequest_ThroughSelfService",
        ["MyTaRequestsController.RejectLateEarlyRequest"] = TaDecide + LateEarlyService + "Decide_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden",
        ["MyTaRequestsController.SubmitMyLateEarlyRequest"] = TaOwn + LateEarlyService + "AnotherEmployee_CanNeitherSubmitNorCancelSomeoneElsesRequest_ThroughTheSelfServicePath",
        ["MyTaRequestsController.ApproveLeaveRequest"] = TaDecide + LeaveService + "Approve_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden_AndChangesNothing",
        ["MyTaRequestsController.CancelMyLeaveRequest"] = TaOwn + LeaveService + "AnotherEmployee_CannotCancelSomeoneElsesRequest_ThroughTheSelfServicePath",
        ["MyTaRequestsController.CreateMyLeaveRequest"] = TaOwn + LeaveService + "CreateMine_IgnoresAnyEmployeeIdInThePayload",
        ["MyTaRequestsController.GetLeaveRequest"] = TaOwn + LeaveSql + "AnotherEmployee_SeesNeitherTheListNorTheDetail_OfSomeoneElsesRequest_ThroughSelfService",
        ["MyTaRequestsController.GetMyApprovals"] = TaDecide + LeaveSql + "AnotherEmployee_SeesNeitherTheListNorTheDetail_OfSomeoneElsesRequest_ThroughSelfService",
        ["MyTaRequestsController.GetMyLeaveRequests"] = TaOwn + LeaveSql + "AnotherEmployee_SeesNeitherTheListNorTheDetail_OfSomeoneElsesRequest_ThroughSelfService",
        ["MyTaRequestsController.GetMyLeaveTypeOptions"] = "TA self-service, returns no request data: the leave types of the caller's own legal entity, nothing without an employee profile; "
            + LeaveSql + "RequestWithoutAManager_GoesToTheApproversOfTheLegalEntity_AndLeaveTypeOptionsAreScoped",
        ["MyTaRequestsController.RejectLeaveRequest"] = TaDecide + LeaveService + "Reject_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden_AndChangesNothing",
        ["MyTaRequestsController.SubmitMyLeaveRequest"] = TaOwn + LeaveService + "AnotherEmployee_CannotSubmitSomeoneElsesDraft_ThroughTheSelfServicePath",
        ["MyTaRequestsController.UploadMyAttachment"] = "TA self-service, the file is stored for the caller and only its uploader can attach it to a request: "
            + LeaveService + "Create_Fails_WhenAnAttachmentWasUploadedByAnotherUser_OrForAnotherLegalEntity",
        ["MyTaTimecardApprovalsController.ApproveTimecard"] = TaUnitDecide + UnitSql + "Deciding_NeedsTheAssignment_OrTheApprovePermissionAtThePeriodsLegalEntity_AndARejectionNeedsAComment",
        ["MyTaTimecardApprovalsController.GetMyTimecardApprovals"] = TaUnitDecide + UnitSql + "Inbox_ShowsAUnitToItsAssignee_AndUnassignedUnitsToApprovePermissionHolders_OfThatLegalEntityOnly",
        ["MyTaTimecardApprovalsController.GetTimecardApproval"] = TaUnitDecide + UnitApi + "Detail_ForAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden",
        ["MyTaTimecardApprovalsController.GetTimecardApprovalEmployees"] = TaUnitDecide + UnitApi + "Detail_ForAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden",
        ["MyTaTimecardApprovalsController.RejectTimecard"] = TaUnitDecide + UnitSql + "Deciding_NeedsTheAssignment_OrTheApprovePermissionAtThePeriodsLegalEntity_AndARejectionNeedsAComment",
        // T34: the employee confirms or disputes their own timecard of a period (spec section 5.1 / 6).
        ["MyTaPeriodConfirmationsController.ConfirmMyTimecard"] = TaOwn + ConfirmService + "Confirm_ActsOnlyOnTheSignedInUsersOwnRow",
        ["MyTaPeriodConfirmationsController.DisputeMyTimecard"] = TaOwn + ConfirmService + "AUserWithoutARowInThePeriod_CanNeitherConfirmNorDispute_AndChangesNothing",
        ["MyTaPeriodConfirmationsController.GetMyConfirmations"] = TaOwn + ConfirmSql + "Mine_ReturnsOnlyTheSignedInEmployeesOwnRows_AndNeverAColleagues",
        ["UsersController.Lookup"] ="user picker; the SP fails closed; pinned by UserAccountApiWiringTests.UsersController_EveryActionGatedByIdentityUserPolicy_ExceptLookup",
    };

    /// <summary>
    /// Actions anyone may call without signing in ([AllowAnonymous]), each with its reason. Key: <c>Controller.Action</c>.
    /// A machine endpoint (no user session, e.g. a TA device) must authenticate the caller some other way and cite, as the last
    /// word of its reason, the test proving that an unknown or revoked caller is refused.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string> AnonymousByDesign = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["AuthController.Bootstrap"] = "creates the first administrator; once an administrator exists the service requires the configured bootstrap secret",
        ["AuthController.Login"] = "the caller has no session yet: it is how a session starts",
        ["AuthController.RefreshToken"] = "the access token has expired; the refresh token in the body is the credential",
        ["CommPublicController.Unsubscribe"] = "one-click unsubscribe link from an e-mail (SCR-PUB-01); the token in the URL is the credential",
        ["CommPublicController.UnsubscribeInfo"] = "one-click unsubscribe link from an e-mail (SCR-PUB-01); the token in the URL is the credential",
        ["CommPublicController.Webhook"] = "provider webhook; the adapter verifies the provider's signature",
        ["EOfficeMediaController.Content"] = "E-Office file view (ADR-014, EO-M3): <img>/<video>/<iframe> cannot send the Authorization header; "
            + "the short-lived media token in the URL is the credential (Data Protection, bound to one user and one file) and the "
            + "service re-checks that user's view right on every request; pinned by "
            + "EOfficeFileServiceTests.MediaToken_IsBoundToItsUserAndFile_AndRechecksTheViewRight",
        ["HealthController.Check"] = "liveness probe; returns no business data",
        ["SsoController.Callback"] = "identity-provider redirect back to the API; the SSO service validates the state and code",
        ["SsoController.Exchange"] = "trades a one-time SSO code for a session; the code is the credential",
        ["SsoController.Providers"] = "lists the sign-in buttons shown before signing in; no user data",
        ["SsoController.Start"] = "starts the identity-provider redirect before a session exists",
        ["TaDevicePushController.Push"] = "TA device push (docs/hrm/TA_CORE_SPEC_V1.md section 3.3 TA-DEC-05, ticket T08): a machine with no user session; "
            + "TaDeviceKeyAuthorizationFilter authenticates the per-device API key (only its SHA-256 hash is stored) before the body is read; "
            + "a missing, unknown, rotated or inactive key gets the same 401; pinned by "
            + "TaLogsDeviceApiSecurityTests.Push_IsRefusedWith401_ForAMissingUnknownRotatedOrInactiveKey_WithTheSameBodyAndNoDetail",
    };

    private readonly ITestOutputHelper _output;

    public ControllerActionPolicyGuardTests(ITestOutputHelper output) => _output = output;

    public enum Protection { PermissionPolicy, Anonymous, SignedInOnly, NoAuthorizeAttribute }

    public sealed record ActionInfo(string Key, string Controller, Protection Protection);

    [Fact]
    public void EveryAction_DeclaresAPermissionPolicy_OrIsAnonymous_OrIsListedWithAReason()
    {
        var actions = Inventory(typeof(ApiControllerBase).Assembly);
        var unprotected = actions.Where(a => a.Protection is Protection.SignedInOnly or Protection.NoAuthorizeAttribute).ToList();
        var notDecided = unprotected.Where(a => !SignedInOnlyByDesign.ContainsKey(a.Key)).ToList();

        _output.WriteLine($"controllers {actions.Select(a => a.Controller).Distinct().Count()}, actions {actions.Count}: "
            + $"permission policy {actions.Count(a => a.Protection == Protection.PermissionPolicy)}, "
            + $"anonymous {actions.Count(a => a.Protection == Protection.Anonymous)}, "
            + $"without a permission policy {unprotected.Count} "
            + $"(by design {unprotected.Count - notDecided.Count}, baseline {notDecided.Count})");
        foreach (var group in notDecided.GroupBy(a => a.Controller).OrderByDescending(g => g.Count()).ThenBy(g => g.Key))
            _output.WriteLine($"  {group.Count(),3}  {group.Key}");

        var failure = GuardBaseline.Compare(
            Baseline,
            notDecided.Select(a => a.Key),
            "Rule 40 section 3: every controller action declares a permission policy, [AllowAnonymous], or is listed with a reason.",
            "add [Authorize(Policy = \"Permission:<module>.<resource>.<action>\")] to the action. Only when any signed-in user may "
            + "call it by a recorded decision: add it to SignedInOnlyByDesign in ControllerActionPolicyGuardTests with that reason.");
        failure.Should().BeNull();
    }

    [Fact]
    public void NoAction_IsReachableWithoutSigningIn_UnlessItSaysAllowAnonymous()
    {
        // There is no fallback policy (Program.cs): an action with no [Authorize] on it or its controller is public.
        var silentlyPublic = Inventory(typeof(ApiControllerBase).Assembly)
            .Where(a => a.Protection == Protection.NoAuthorizeAttribute)
            .Select(a => a.Key)
            .ToList();

        silentlyPublic.Should().BeEmpty(
            "an action that is meant to be public says [AllowAnonymous]; every other action needs [Authorize] on it or on its controller");
    }

    [Fact]
    public void EveryAnonymousAction_IsListedWithAReason_AndNoListedEntryIsStale()
    {
        var anonymous = Inventory(typeof(ApiControllerBase).Assembly)
            .Where(a => a.Protection == Protection.Anonymous)
            .Select(a => a.Key)
            .ToHashSet(StringComparer.Ordinal);

        anonymous.Where(key => !AnonymousByDesign.ContainsKey(key)).Should().BeEmpty(
            "an action reachable without signing in needs a recorded reason in AnonymousByDesign; a machine endpoint also needs a test "
            + "proving an unknown or revoked caller is refused");
        AnonymousByDesign.Keys.Where(key => !anonymous.Contains(key)).Should().BeEmpty(
            "an entry whose action is gone or is no longer anonymous must be removed");
        AnonymousByDesign.Where(entry => string.IsNullOrWhiteSpace(entry.Value)).Should().BeEmpty("every entry needs its reason");
    }

    /// <summary>A TA machine endpoint is only as good as the refusal test it cites: the cited test must exist.</summary>
    [Fact]
    public void EveryTaAnonymousEntry_CitesATestThatExists()
    {
        var tests = typeof(ControllerActionPolicyGuardTests).Assembly.GetTypes()
            .SelectMany(t => t.GetMethods().Select(m => $"{t.Name}.{m.Name}"))
            .ToHashSet(StringComparer.Ordinal);

        var taEntries = AnonymousByDesign.Where(e => e.Key.StartsWith("Ta", StringComparison.Ordinal)).ToList();
        taEntries.Should().NotBeEmpty();
        foreach (var (action, reason) in taEntries)
        {
            var cited = reason[(reason.LastIndexOf(' ') + 1)..];
            tests.Should().Contain(cited, $"{action} is anonymous only because of the test it cites");
        }
    }

    /// <summary>A TA self-service entry is only as good as the test it cites: the cited test must exist.</summary>
    [Fact]
    public void EveryTaSelfServiceEntry_CitesATestThatExists()
    {
        var tests = typeof(ControllerActionPolicyGuardTests).Assembly.GetTypes()
            .SelectMany(t => t.GetMethods().Select(m => $"{t.Name}.{m.Name}"))
            .ToHashSet(StringComparer.Ordinal);

        var taEntries = SignedInOnlyByDesign.Where(e => e.Key.StartsWith("MyTa", StringComparison.Ordinal)).ToList();
        taEntries.Should().NotBeEmpty();
        foreach (var (action, reason) in taEntries)
        {
            var cited = reason[(reason.LastIndexOf(' ') + 1)..];
            tests.Should().Contain(cited, $"{action} is signed-in only because of the test it cites");
        }
    }

    [Fact]
    public void SignedInOnlyByDesign_HasNoStaleOrUnexplainedEntry()
    {
        var withoutPolicy = Inventory(typeof(ApiControllerBase).Assembly)
            .Where(a => a.Protection is Protection.SignedInOnly or Protection.NoAuthorizeAttribute)
            .Select(a => a.Key)
            .ToHashSet(StringComparer.Ordinal);

        SignedInOnlyByDesign.Keys.Where(key => !withoutPolicy.Contains(key)).Should().BeEmpty(
            "an entry whose action is gone or now has a permission policy must be removed");
        SignedInOnlyByDesign.Where(entry => string.IsNullOrWhiteSpace(entry.Value)).Select(entry => entry.Key).Should().BeEmpty(
            "every entry needs its reason");
    }

    /// <summary>Every routable action of the assembly with how it is protected. Key: <c>Controller.Action</c>.</summary>
    public static IReadOnlyList<ActionInfo> Inventory(Assembly assembly)
    {
        var actions = new List<(Type Controller, MethodInfo Method)>();
        foreach (var controller in assembly.GetTypes().Where(t => !t.IsAbstract && typeof(ControllerBase).IsAssignableFrom(t)))
        {
            actions.AddRange(controller
                .GetMethods(BindingFlags.Public | BindingFlags.Instance)
                .Where(m => m.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Any() && m.GetCustomAttribute<NonActionAttribute>() is null)
                .Select(m => (controller, m)));
        }

        // Overloads share a name: tell them apart by their parameter types.
        var overloaded = actions.GroupBy(a => (a.Controller, a.Method.Name)).Where(g => g.Count() > 1).Select(g => g.Key).ToHashSet();

        return actions
            .Select(a =>
            {
                var name = overloaded.Contains((a.Controller, a.Method.Name))
                    ? $"{a.Method.Name}({string.Join(",", a.Method.GetParameters().Select(p => p.ParameterType.Name))})"
                    : a.Method.Name;
                return new ActionInfo($"{a.Controller.Name}.{name}", a.Controller.Name, Classify(a.Controller, a.Method));
            })
            .OrderBy(a => a.Key, StringComparer.Ordinal)
            .ToList();
    }

    public static Protection Classify(Type controller, MethodInfo action)
    {
        if (action.GetCustomAttributes<AllowAnonymousAttribute>(inherit: true).Any()) return Protection.Anonymous;

        var onAction = action.GetCustomAttributes<AuthorizeAttribute>(inherit: true).ToList();
        var onController = controller.GetCustomAttributes<AuthorizeAttribute>(inherit: true).ToList();
        var anyOfPermissions = action.GetCustomAttributes<RequireAnyPermissionAttribute>(inherit: true).Any()
            || controller.GetCustomAttributes<RequireAnyPermissionAttribute>(inherit: true).Any();

        if (anyOfPermissions || onAction.Concat(onController).Any(IsPermissionPolicy)) return Protection.PermissionPolicy;
        if (controller.GetCustomAttributes<AllowAnonymousAttribute>(inherit: true).Any()) return Protection.Anonymous;
        return onAction.Count + onController.Count > 0 ? Protection.SignedInOnly : Protection.NoAuthorizeAttribute;
    }

    private static bool IsPermissionPolicy(AuthorizeAttribute attribute) =>
        attribute.Policy is { } policy
        && policy.StartsWith(PermissionPolicyPrefix, StringComparison.Ordinal)
        && policy.Length > PermissionPolicyPrefix.Length;
}
