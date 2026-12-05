using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.HrmSetup.Interfaces;
using ShdOneErp.Domain.Entities.Hrm.Setup;

namespace ShdOneErp.Application.Modules.HrmSetup.Services;

/// <summary>
/// Kiểm tra lựa chọn đơn vị / chức vụ / chức danh / bậc của một phân công (HRM-SETUP-001 mục 4, 5, 11).
/// Dùng chung cho tiếp nhận nhân sự và ghi nhận thay đổi (E2).
/// </summary>
public class AssignmentCatalogResolver : IAssignmentCatalogResolver
{
    private readonly IShdOneErpDbContext _context;

    public AssignmentCatalogResolver(IShdOneErpDbContext context)
    {
        _context = context;
    }

    public async Task<Result<AssignmentCatalogSelection>> ResolveAsync(AssignmentCatalogInput input, CancellationToken ct = default)
    {
        var date = input.EffectiveDate.Date;

        var unit = await _context.OrgUnits.AsNoTracking().FirstOrDefaultAsync(u => u.Id == input.OrgUnitId, ct);
        if (unit == null) return Fail("ORG_UNIT_NOT_FOUND", "Không tìm thấy đơn vị.");
        if (unit.LegalEntityId != input.LegalEntityId)
            return Fail("ORG_UNIT_LEGAL_ENTITY_MISMATCH", "Đơn vị không thuộc pháp nhân của quan hệ lao động.");
        if (!string.Equals(unit.Status, "Active", StringComparison.OrdinalIgnoreCase))
            return Fail("ORG_UNIT_INACTIVE", $"Đơn vị '{unit.Name}' đang ngừng hoạt động.");

        var position = await _context.OrgUnitPositions.AsNoTracking().FirstOrDefaultAsync(p => p.Id == input.OrgUnitPositionId, ct);
        if (position == null || position.OrgUnitId != unit.Id)
            return Fail("POSITION_NOT_IN_UNIT", "Chức vụ không thuộc đơn vị đã chọn. Hãy chọn lại chức vụ.");
        if (!position.IsActive)
            return Fail("POSITION_INACTIVE", $"Chức vụ '{position.Name}' đang ngừng sử dụng.");
        if (!input.IsPrimary && !position.AllowConcurrent)
            return Fail("CONCURRENT_NOT_ALLOWED", $"Chức vụ '{position.Name}' không cho phép kiêm nhiệm.");

        var positionType = await _context.PositionTypes.AsNoTracking().FirstAsync(t => t.Id == position.PositionTypeId, ct);

        var selection = new AssignmentCatalogSelection
        {
            OrgUnitId = unit.Id,
            OrgUnitName = unit.Name,
            BusinessUnitId = unit.BusinessUnitId,
            OrgUnitPositionId = position.Id,
            PositionName = position.Name,
            PositionTypeCode = positionType.Code,
            IsManagerial = positionType.IsManagerial,
            IsHead = position.IsHead,
            HeadcountQuota = position.HeadcountQuota
        };

        // Chức danh: chọn hoặc lấy mặc định của chức vụ
        var jobId = input.JobId ?? position.DefaultJobId;
        if (jobId.HasValue)
        {
            var job = await _context.Jobs.AsNoTracking().FirstOrDefaultAsync(j => j.Id == jobId.Value, ct);
            if (job == null || !job.IsActive) return Fail("JOB_NOT_FOUND", "Chức danh không tồn tại hoặc đang ngừng sử dụng.");
            if (job.LegalEntityId.HasValue && job.LegalEntityId != unit.LegalEntityId)
                return Fail("JOB_SCOPE_MISMATCH", "Chức danh phải là chức danh dùng chung hoặc của cùng pháp nhân.");
            selection.JobId = job.Id;
            selection.JobName = job.Name;
            selection.JobRoleType = job.DefaultEmployeeRoleType;
        }

        // Bậc: phải thuộc thang áp dụng cho đơn vị (DEC-ORG-05) và trong khoảng Min/Max của chức vụ
        var scaleId = await GradeScaleResolution.ResolveAsync(_context, unit, ct);
        selection.GradeScaleId = scaleId;
        if (input.GradeId.HasValue)
        {
            var grade = await _context.Grades.AsNoTracking().FirstOrDefaultAsync(g => g.Id == input.GradeId.Value, ct);
            if (grade == null || !grade.IsActive) return Fail("GRADE_NOT_FOUND", "Bậc không tồn tại hoặc đang ngừng sử dụng.");
            if (grade.GradeScaleId != scaleId)
                return Fail("GRADE_NOT_IN_SCALE", $"Bậc '{grade.Name}' không thuộc thang cấp bậc áp dụng cho '{unit.Name}'. Hãy chọn lại bậc.");

            var bounds = await _context.Grades.AsNoTracking()
                .Where(g => g.Id == position.MinGradeId || g.Id == position.MaxGradeId)
                .Select(g => new { g.Id, g.Rank, g.Name })
                .ToListAsync(ct);
            var min = bounds.FirstOrDefault(b => b.Id == position.MinGradeId);
            var max = bounds.FirstOrDefault(b => b.Id == position.MaxGradeId);
            if ((min != null && grade.Rank < min.Rank) || (max != null && grade.Rank > max.Rank))
                return Fail("GRADE_OUT_OF_RANGE",
                    $"Chức vụ '{position.Name}' chỉ nhận bậc {min?.Name ?? "thấp nhất"} – {max?.Name ?? "cao nhất"}.");

            selection.GradeId = grade.Id;
            selection.GradeName = grade.Name;
            selection.GradeRank = grade.Rank;
        }

        // Định biên (DEC-ORG-04): chỉ tính phân công chính; vượt thì phải có lý do
        if (input.IsPrimary && position.HeadcountQuota.HasValue)
        {
            var holders = await _context.WorkAssignments.AsNoTracking()
                .Where(w => w.OrgUnitPositionId == position.Id && w.IsPrimary
                            && w.EffectiveFrom <= date && (w.EffectiveTo == null || w.EffectiveTo >= date)
                            && (!input.EmployeeId.HasValue || w.EmployeeId != input.EmployeeId.Value))
                .Select(w => w.EmployeeId).Distinct().CountAsync(ct);
            selection.CurrentHolders = holders;
            if (position.WouldExceedQuota(holders))
            {
                selection.QuotaExceeded = true;
                if (string.IsNullOrWhiteSpace(input.OverQuotaReason))
                    return Fail("HEADCOUNT_REASON_REQUIRED",
                        $"Chức vụ '{position.Name}' đã đủ định biên ({holders}/{position.HeadcountQuota}). Vẫn có thể phân công nhưng phải ghi lý do vượt định biên.");
            }
        }

        var manager = await SuggestManagerAsync(position.Id, date, input.EmployeeId, ct);
        selection.SuggestedManagerEmployeeId = manager.EmployeeId;

        return Result<AssignmentCatalogSelection>.Ok(selection);
    }

    public async Task<SuggestedManagerDto> SuggestManagerAsync(Guid orgUnitPositionId, DateTime asOfDate, Guid? excludeEmployeeId, CancellationToken ct = default)
    {
        var date = asOfDate.Date;
        var position = await _context.OrgUnitPositions.AsNoTracking().FirstOrDefaultAsync(p => p.Id == orgUnitPositionId, ct);
        if (position == null) return new SuggestedManagerDto();

        var bossId = position.ReportsToOrgUnitPositionId ?? await DefaultBossAsync(position, ct);
        if (!bossId.HasValue) return new SuggestedManagerDto();

        var boss = await _context.OrgUnitPositions.AsNoTracking().FirstAsync(p => p.Id == bossId.Value, ct);
        var result = new SuggestedManagerDto { ReportsToPositionId = boss.Id, ReportsToPositionName = boss.Name };

        var holder = await (from w in _context.WorkAssignments.AsNoTracking()
                            join e in _context.Employees.AsNoTracking() on w.EmployeeId equals e.Id
                            where w.OrgUnitPositionId == boss.Id && w.IsPrimary
                                  && w.EffectiveFrom <= date && (w.EffectiveTo == null || w.EffectiveTo >= date)
                                  && (!excludeEmployeeId.HasValue || e.Id != excludeEmployeeId.Value)
                            orderby w.EffectiveFrom
                            select new { e.Id, e.EmployeeCode, e.PartyId }).FirstOrDefaultAsync(ct);
        if (holder == null) return result;

        var person = await _context.Persons.AsNoTracking().FirstOrDefaultAsync(p => p.PartyId == holder.PartyId, ct);
        result.EmployeeId = holder.Id;
        result.EmployeeCode = holder.EmployeeCode;
        result.FullName = person == null ? holder.EmployeeCode : $"{person.LastName} {person.FirstName}".Trim();
        return result;
    }

    /// <summary>Chức vụ thường → trưởng cùng đơn vị; chức vụ trưởng → trưởng đơn vị tổ tiên gần nhất.</summary>
    private async Task<Guid?> DefaultBossAsync(OrgUnitPosition position, CancellationToken ct)
    {
        var unitId = (Guid?)position.OrgUnitId;
        var skipOwnUnit = position.IsHead;
        var guard = 0;
        while (unitId.HasValue && guard++ < 30)
        {
            var currentUnitId = unitId.Value;
            if (!skipOwnUnit)
            {
                var head = await _context.OrgUnitPositions.AsNoTracking()
                    .Where(p => p.OrgUnitId == currentUnitId && p.IsHead && p.IsActive && p.Id != position.Id)
                    .Select(p => (Guid?)p.Id).FirstOrDefaultAsync(ct);
                if (head.HasValue) return head;
            }
            skipOwnUnit = false;
            unitId = await _context.OrgUnits.AsNoTracking().Where(u => u.Id == currentUnitId).Select(u => u.ParentOrgUnitId).FirstOrDefaultAsync(ct);
        }
        return null;
    }

    private static Result<AssignmentCatalogSelection> Fail(string code, string message) => Result<AssignmentCatalogSelection>.Fail(code, message);
}
