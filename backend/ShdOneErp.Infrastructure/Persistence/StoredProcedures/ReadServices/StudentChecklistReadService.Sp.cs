using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>
/// Read-side checklist hồ sơ học viên (migration 20261112_0038) — chỉ gọi Stored Procedure.
///   sp_Student_ChecklistTemplate_GetList        (@CurrentUserId, @SearchTerm, @Status)
///   sp_Student_ChecklistTemplate_GetById        (@Id, @CurrentUserId)         -> header, stages, items
///   sp_Student_ChecklistTemplate_GetApplicable  (@PartyId, @CurrentUserId, @AsOfDate)
///   sp_Student_Checklist_GetByPartyId           (@PartyId, @CurrentUserId)    -> header, items (Data Scope)
/// </summary>
public class StudentChecklistReadService : IStudentChecklistReadService
{
    private readonly ISpExecutor _spExecutor;
    private readonly ICurrentUser _currentUser;

    public StudentChecklistReadService(ISpExecutor spExecutor, ICurrentUser currentUser)
    {
        _spExecutor = spExecutor;
        _currentUser = currentUser;
    }

    public Task<IReadOnlyList<ChecklistTemplateListItemDto>> GetTemplatesAsync(
        string? searchTerm,
        string? status,
        CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureListAsync<ChecklistTemplateListItemDto>(
            "sp_Student_ChecklistTemplate_GetList",
            new { CurrentUserId = _currentUser.UserId, SearchTerm = searchTerm, Status = status },
            cancellationToken);
    }

    public Task<ChecklistTemplateDetailDto?> GetTemplateByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureMultipleAsync<ChecklistTemplateDetailDto?>(
            "sp_Student_ChecklistTemplate_GetById",
            async reader =>
            {
                var header = await reader.ReadFirstOrDefaultAsync<ChecklistTemplateDetailDto>();
                var stages = (await reader.ReadListAsync<ChecklistTemplateStageDto>()).ToList();
                var items = (await reader.ReadListAsync<ChecklistTemplateItemDto>()).ToList();
                if (header is null)
                    return null;

                header.Stages = stages;
                header.Items = items;
                return header;
            },
            new { Id = id, CurrentUserId = _currentUser.UserId },
            cancellationToken);
    }

    public Task<IReadOnlyList<ApplicableChecklistTemplateDto>> GetApplicableTemplatesAsync(
        Guid partyId,
        DateTime? asOfDate,
        CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureListAsync<ApplicableChecklistTemplateDto>(
            "sp_Student_ChecklistTemplate_GetApplicable",
            new { PartyId = partyId, CurrentUserId = _currentUser.UserId, AsOfDate = asOfDate?.Date },
            cancellationToken);
    }

    public Task<StudentChecklistDto?> GetStudentChecklistAsync(Guid partyId, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureMultipleAsync<StudentChecklistDto?>(
            "sp_Student_Checklist_GetByPartyId",
            async reader =>
            {
                var header = await reader.ReadFirstOrDefaultAsync<StudentChecklistDto>();
                var items = (await reader.ReadListAsync<StudentChecklistItemDto>()).ToList();
                if (header is null)
                    return null;

                header.Items = items;
                return header;
            },
            new { PartyId = partyId, CurrentUserId = _currentUser.UserId },
            cancellationToken);
    }

    public Task<StudentDossierTrackingDto?> GetDossierTrackingAsync(Guid partyId, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureMultipleAsync<StudentDossierTrackingDto?>(
            "sp_Student_Dossier_GetTracking",
            async reader =>
            {
                var header = await reader.ReadFirstOrDefaultAsync<StudentDossierTrackingDto>();
                var history = (await reader.ReadListAsync<DossierMilestoneHistoryDto>()).ToList();
                if (header is null)
                    return null;

                header.History = history;
                return header;
            },
            new { PartyId = partyId, CurrentUserId = _currentUser.UserId },
            cancellationToken);
    }

    public Task<DossierFunnelDto> GetDossierFunnelAsync(Guid? legalEntityId, Guid? businessUnitId, Guid? branchId, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureMultipleAsync<DossierFunnelDto>(
            "sp_Student_Directory_GetDossierFunnel",
            async reader => new DossierFunnelDto
            {
                Summary = await reader.ReadFirstOrDefaultAsync<DossierFunnelSummaryDto>() ?? new DossierFunnelSummaryDto(),
                Milestones = (await reader.ReadListAsync<DossierFunnelBucketDto>()).ToList(),
                TrainingStatuses = (await reader.ReadListAsync<DossierFunnelBucketDto>()).ToList()
            },
            new { CurrentUserId = _currentUser.UserId, LegalEntityId = legalEntityId, BusinessUnitId = businessUnitId, BranchId = branchId },
            cancellationToken);
    }
}
