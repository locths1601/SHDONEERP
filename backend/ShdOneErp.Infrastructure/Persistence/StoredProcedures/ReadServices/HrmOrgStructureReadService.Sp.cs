using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.HrmSetup.DTOs;
using ShdOneErp.Application.Modules.HrmSetup.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Read-side chức vụ theo bộ phận, bộ mẫu, thang cấp bậc qua Stored Procedures (migration 20261116_0047).</summary>
public class HrmOrgStructureReadService : IHrmOrgStructureReadService
{
    private readonly ISpExecutor _spExecutor;

    public HrmOrgStructureReadService(ISpExecutor spExecutor)
    {
        _spExecutor = spExecutor;
    }

    public Task<IReadOnlyList<OrgUnitPositionDto>> GetPositionsAsync(OrgUnitPositionListQuery query, CancellationToken cancellationToken = default)
        => _spExecutor.ExecuteStoredProcedureListAsync<OrgUnitPositionDto>(
            "sp_Hrm_OrgUnitPosition_GetList",
            new { query.OrgUnitId, query.LegalEntityId, query.IncludeInactive, AsOfDate = query.AsOfDate?.Date },
            cancellationToken: cancellationToken);

    public Task<IReadOnlyList<PositionTemplateDto>> GetPositionTemplatesAsync(bool includeInactive, CancellationToken cancellationToken = default)
        => _spExecutor.ExecuteStoredProcedureListAsync<PositionTemplateDto>(
            "sp_Hrm_PositionTemplate_GetList", new { IncludeInactive = includeInactive }, cancellationToken: cancellationToken);

    public Task<IReadOnlyList<GradeScaleDto>> GetGradeScalesAsync(bool includeInactive, CancellationToken cancellationToken = default)
        => _spExecutor.ExecuteStoredProcedureListAsync<GradeScaleDto>(
            "sp_Hrm_GradeScale_GetList", new { IncludeInactive = includeInactive }, cancellationToken: cancellationToken);

    public async Task<IReadOnlyList<GradeDto>> GetGradesAsync(Guid gradeScaleId, bool includeInactive, bool canViewSalary, CancellationToken cancellationToken = default)
    {
        var grades = await _spExecutor.ExecuteStoredProcedureListAsync<GradeDto>(
            "sp_Hrm_Grade_GetList", new { GradeScaleId = gradeScaleId, IncludeInactive = includeInactive }, cancellationToken: cancellationToken);
        foreach (var grade in grades)
        {
            grade.SalaryVisible = canViewSalary;
            if (canViewSalary) continue;
            grade.SalaryMin = null;
            grade.SalaryMid = null;
            grade.SalaryMax = null;
        }
        return grades;
    }

    public async Task<ResolvedGradeScaleDto?> ResolveGradeScaleAsync(Guid orgUnitId, bool canViewSalary, CancellationToken cancellationToken = default)
    {
        var scales = await _spExecutor.ExecuteStoredProcedureListAsync<ResolvedGradeScaleDto>(
            "sp_Hrm_GradeScale_ResolveForOrgUnit", new { OrgUnitId = orgUnitId }, cancellationToken: cancellationToken);
        var scale = scales.FirstOrDefault();
        if (scale == null) return null;
        scale.Grades = await GetGradesAsync(scale.Id, includeInactive: false, canViewSalary, cancellationToken);
        return scale;
    }
}
