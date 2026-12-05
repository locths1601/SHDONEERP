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

    private const string TaSelfService =
        "TA self-service (docs/hrm/TA_CORE_SPEC_V1.md section 6): no ta.* permission by decision; the service derives the employee from the "
        + "account and the approval kernel enforces assignee-or-approve-permission; pinned by "
        + "TaRequestsApiWiringTests.SelfServiceEndpoints_RequireSignIn_AndNeverAcceptAnEmployeeId";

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
        ["MyTaAttendanceController.CheckIn"] = "TA self-service (docs/hrm/TA_CORE_SPEC_V1.md section 6, ticket T07): no request body; the service derives the employee from the account and requires the profile's web check-in switch; pinned by TaLogsMyAttendanceApiSecurityTests and TaLogsCheckInServiceTests.CheckIn_UsesOnlyTheSignedInUsersOwnProfile_AColleaguesSwitchNeverLetsThemIn",
        ["MyTaAttendanceController.GetMyAttendance"] = "TA self-service (docs/hrm/TA_CORE_SPEC_V1.md section 6, ticket T07): the procedure derives the employee from the account; pinned by TaLogsMyAttendanceApiSecurityTests and TaLogsMineSqlIntegrationTests.Mine_ReturnsOnlyTheSignedInEmployeesOwnLogs_AndNeverAColleagues",
        ["MyTaLeaveBalanceController.GetMyLeaveBalance"] = "TA self-service (docs/hrm/TA_CORE_SPEC_V1.md section 6): the procedure derives the employee from the account; pinned by TaBalanceApiSecurityTests.SelfServiceBalance_RequiresSignIn_AndNeverAcceptsAnEmployeeId and TaLeaveBalanceSqlIntegrationTests.Mine_ReturnsOnlyTheSignedInEmployeesOwnBalance",
        ["MyTaRequestsController.ApproveLeaveRequest"] = TaSelfService,
        ["MyTaRequestsController.CancelMyLeaveRequest"] = TaSelfService,
        ["MyTaRequestsController.CreateMyLeaveRequest"] = TaSelfService,
        ["MyTaRequestsController.GetLeaveRequest"] = TaSelfService,
        ["MyTaRequestsController.GetMyApprovals"] = TaSelfService,
        ["MyTaRequestsController.GetMyLeaveRequests"] = TaSelfService,
        ["MyTaRequestsController.GetMyLeaveTypeOptions"] = TaSelfService,
        ["MyTaRequestsController.RejectLeaveRequest"] = TaSelfService,
        ["MyTaRequestsController.SubmitMyLeaveRequest"] = TaSelfService,
        ["MyTaRequestsController.UploadMyAttachment"] = TaSelfService,
        ["UsersController.Lookup"] ="user picker; the SP fails closed; pinned by UserAccountApiWiringTests.UsersController_EveryActionGatedByIdentityUserPolicy_ExceptLookup",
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
