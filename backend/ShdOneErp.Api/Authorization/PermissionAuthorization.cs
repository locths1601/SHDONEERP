using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Options;
using ShdOneErp.Application.Common.Interfaces;

namespace ShdOneErp.Api.Authorization;

public class PermissionRequirement : IAuthorizationRequirement
{
    public string PermissionCode { get; }

    public PermissionRequirement(string permissionCode)
    {
        PermissionCode = permissionCode;
    }
}

public class PermissionAuthorizationHandler : AuthorizationHandler<PermissionRequirement>
{
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public PermissionAuthorizationHandler(ICurrentUser currentUser, IPermissionResolver permissionResolver)
    {
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
    }

    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, PermissionRequirement requirement)
    {
        if (context.User.Identity?.IsAuthenticated != true || !_currentUser.UserId.HasValue)
        {
            return;
        }

        // Cổng phân quyền ở tầng endpoint: chỉ kiểm tra user có được cấp MÃ QUYỀN này
        // ở bất kỳ scope nào hay không. Việc thu hẹp theo pháp nhân / đơn vị kinh doanh /
        // cơ sở được kiểm tra ở tầng service (IPermissionResolver.HasPermissionAsync với
        // scope cụ thể). Nếu kiểm tra scope Global ở đây thì mọi nhóm scoped
        // (LegalEntity / BusinessUnit / Branch) sẽ bị từ chối ở mọi endpoint.
        if (await _permissionResolver.HasAnyScopePermissionAsync(
                _currentUser.UserId.Value, requirement.PermissionCode))
        {
            context.Succeed(requirement);
        }
    }
}

public class PermissionPolicyProvider : IAuthorizationPolicyProvider
{
    private const string PolicyPrefix = "Permission:";
    private readonly DefaultAuthorizationPolicyProvider _fallbackPolicyProvider;

    public PermissionPolicyProvider(IOptions<AuthorizationOptions> options)
    {
        _fallbackPolicyProvider = new DefaultAuthorizationPolicyProvider(options);
    }

    public Task<AuthorizationPolicy> GetDefaultPolicyAsync() => _fallbackPolicyProvider.GetDefaultPolicyAsync();

    public Task<AuthorizationPolicy?> GetFallbackPolicyAsync() => _fallbackPolicyProvider.GetFallbackPolicyAsync();

    public Task<AuthorizationPolicy?> GetPolicyAsync(string policyName)
    {
        if (policyName.StartsWith(PolicyPrefix, StringComparison.OrdinalIgnoreCase))
        {
            var permissionCode = policyName[PolicyPrefix.Length..];
            var policy = new AuthorizationPolicyBuilder();
            policy.AddRequirements(new PermissionRequirement(permissionCode));
            return Task.FromResult<AuthorizationPolicy?>(policy.Build());
        }

        return _fallbackPolicyProvider.GetPolicyAsync(policyName);
    }
}
