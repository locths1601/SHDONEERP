using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;

namespace ShdOneErp.Application.Modules.StudentDirectory.Services;

/// <inheritdoc />
public class StudentVisaOutcomeSync : IStudentVisaOutcomeSync
{
    private readonly IShdOneErpDbContext _context;

    public StudentVisaOutcomeSync(IShdOneErpDbContext context)
    {
        _context = context;
    }

    public async Task<bool> ApplyAsync(Guid studentPartyId, string? visaResult, DateOnly? visaResultDate, Guid? userId, CancellationToken cancellationToken = default)
    {
        var profile = await _context.StudentProfiles
            .FirstOrDefaultAsync(p => p.PartyId == studentPartyId && !p.IsDeleted, cancellationToken);
        if (profile is null) return false;

        if (profile.VisaResult == visaResult && profile.VisaResultDate == visaResultDate) return true;
        profile.SetVisaOutcome(visaResult, visaResultDate, userId);
        return true;
    }
}
