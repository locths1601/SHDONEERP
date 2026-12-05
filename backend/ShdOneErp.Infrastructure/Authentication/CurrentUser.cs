using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using ShdOneErp.Application.Common.Interfaces;

namespace ShdOneErp.Infrastructure.Authentication;

public class CurrentUser : ICurrentUser
{
    private readonly IHttpContextAccessor _httpContextAccessor;

    public CurrentUser(IHttpContextAccessor httpContextAccessor)
    {
        _httpContextAccessor = httpContextAccessor;
    }

    public Guid? UserId
    {
        get
        {
            var idClaim = _httpContextAccessor.HttpContext?.User?.FindFirst(ClaimTypes.NameIdentifier)?.Value
                ?? _httpContextAccessor.HttpContext?.User?.FindFirst("sub")?.Value;

            if (Guid.TryParse(idClaim, out var id)) return id;
            // Tác vụ nền (outbox / hẹn giờ) — CRM Phase B AS-B-14
            return _httpContextAccessor.HttpContext?.User?.Identity?.IsAuthenticated == true ? null : ShdOneErp.Application.Common.Scheduling.SystemActor.UserId;
        }
    }

    public string? Username =>
        _httpContextAccessor.HttpContext?.User?.FindFirst(ClaimTypes.Name)?.Value
        ?? _httpContextAccessor.HttpContext?.User?.FindFirst("unique_name")?.Value
        ?? (_httpContextAccessor.HttpContext is null && ShdOneErp.Application.Common.Scheduling.SystemActor.UserId is not null ? "system" : null);

    public string? Email =>
        _httpContextAccessor.HttpContext?.User?.FindFirst(ClaimTypes.Email)?.Value
        ?? _httpContextAccessor.HttpContext?.User?.FindFirst("email")?.Value;

    public bool IsAuthenticated => _httpContextAccessor.HttpContext?.User?.Identity?.IsAuthenticated ?? false;

    public bool IsAdmin
    {
        get
        {
            var adminClaim = _httpContextAccessor.HttpContext?.User?.FindFirst("isAdmin")?.Value;
            if (bool.TryParse(adminClaim, out var isAdmin) && isAdmin) return true;
            return _httpContextAccessor.HttpContext is null && ShdOneErp.Application.Common.Scheduling.SystemActor.UserId is not null;
        }
    }

    public IReadOnlyList<string> Permissions
    {
        get
        {
            var user = _httpContextAccessor.HttpContext?.User;
            if (user == null) return Array.Empty<string>();

            return user.FindAll("permission").Select(c => c.Value).Distinct().ToList();
        }
    }

    public IReadOnlyList<Guid> AllowedLegalEntityIds
    {
        get
        {
            var user = _httpContextAccessor.HttpContext?.User;
            if (user == null) return Array.Empty<Guid>();

            return user.FindAll("scopeLegalEntityId")
                .Select(c => Guid.TryParse(c.Value, out var id) ? id : Guid.Empty)
                .Where(id => id != Guid.Empty)
                .Distinct()
                .ToList();
        }
    }
}
