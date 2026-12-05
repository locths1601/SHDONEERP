using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.HrmSetup.DTOs;
using ShdOneErp.Application.Modules.HrmSetup.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Read-side danh mục thiết lập nhân sự qua Stored Procedures (migration 20261116_0044).</summary>
public class HrmSetupReadService : IHrmSetupReadService
{
    private readonly ISpExecutor _spExecutor;

    public HrmSetupReadService(ISpExecutor spExecutor)
    {
        _spExecutor = spExecutor;
    }

    public Task<IReadOnlyList<EmployeeStatusDto>> GetEmployeeStatusesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default)
        => GlobalListAsync<EmployeeStatusDto>("sp_Hrm_Setup_EmployeeStatus_GetList", query, cancellationToken);

    public Task<IReadOnlyList<EmploymentTypeDto>> GetEmploymentTypesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default)
        => ScopedListAsync<EmploymentTypeDto>("sp_Hrm_Setup_EmploymentType_GetList", query, cancellationToken);

    public Task<IReadOnlyList<ContractTypeDto>> GetContractTypesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default)
        => ScopedListAsync<ContractTypeDto>("sp_Hrm_Setup_ContractType_GetList", query, cancellationToken);

    public Task<IReadOnlyList<ContractAmendmentTypeDto>> GetContractAmendmentTypesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default)
        => ScopedListAsync<ContractAmendmentTypeDto>("sp_Hrm_Setup_ContractAmendmentType_GetList", query, cancellationToken);

    public Task<IReadOnlyList<TerminationReasonGroupDto>> GetTerminationReasonGroupsAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default)
        => ScopedListAsync<TerminationReasonGroupDto>("sp_Hrm_Setup_TerminationReasonGroup_GetList", query, cancellationToken);

    public Task<IReadOnlyList<TerminationReasonDto>> GetTerminationReasonsAsync(HrmSetupListQuery query, Guid? groupId = null, CancellationToken cancellationToken = default)
        => _spExecutor.ExecuteStoredProcedureListAsync<TerminationReasonDto>(
            "sp_Hrm_Setup_TerminationReason_GetList",
            new
            {
                query.LegalEntityId,
                query.IncludeInactive,
                SearchTerm = Normalize(query.SearchTerm),
                GroupId = groupId
            },
            cancellationToken: cancellationToken);

    public Task<IReadOnlyList<GenerationDto>> GetGenerationsAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default)
        => GlobalListAsync<GenerationDto>("sp_Hrm_Setup_Generation_GetList", query, cancellationToken);

    public Task<IReadOnlyList<AgeBandDto>> GetAgeBandsAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default)
        => GlobalListAsync<AgeBandDto>("sp_Hrm_Setup_AgeBand_GetList", query, cancellationToken);

    public Task<IReadOnlyList<PayComponentTypeDto>> GetPayComponentTypesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default)
        => ScopedListAsync<PayComponentTypeDto>("sp_Hrm_Setup_PayComponentType_GetList", query, cancellationToken);

    public Task<IReadOnlyList<JobFamilyDto>> GetJobFamiliesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default)
        => ScopedListAsync<JobFamilyDto>("sp_Hrm_Setup_JobFamily_GetList", query, cancellationToken);

    public Task<IReadOnlyList<JobDto>> GetJobsAsync(HrmSetupListQuery query, Guid? jobFamilyId = null, CancellationToken cancellationToken = default)
        => _spExecutor.ExecuteStoredProcedureListAsync<JobDto>(
            "sp_Hrm_Setup_Job_GetList",
            new
            {
                query.LegalEntityId,
                query.IncludeInactive,
                SearchTerm = Normalize(query.SearchTerm),
                JobFamilyId = jobFamilyId
            },
            cancellationToken: cancellationToken);

    public Task<IReadOnlyList<PositionTypeDto>> GetPositionTypesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default)
        => GlobalListAsync<PositionTypeDto>("sp_Hrm_Setup_PositionType_GetList", query, cancellationToken);

    public Task<IReadOnlyList<ShdOneErp.Application.Modules.Hrm.Actions.DecisionTypeDto>> GetDecisionTypesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default)
        => ScopedListAsync<ShdOneErp.Application.Modules.Hrm.Actions.DecisionTypeDto>("sp_Hrm_Setup_DecisionType_GetList", query, cancellationToken);

    private Task<IReadOnlyList<T>> ScopedListAsync<T>(string procedure, HrmSetupListQuery query, CancellationToken cancellationToken)
        => _spExecutor.ExecuteStoredProcedureListAsync<T>(
            procedure,
            new
            {
                query.LegalEntityId,
                query.IncludeInactive,
                SearchTerm = Normalize(query.SearchTerm)
            },
            cancellationToken: cancellationToken);

    private Task<IReadOnlyList<T>> GlobalListAsync<T>(string procedure, HrmSetupListQuery query, CancellationToken cancellationToken)
        => _spExecutor.ExecuteStoredProcedureListAsync<T>(
            procedure,
            new
            {
                query.IncludeInactive,
                SearchTerm = Normalize(query.SearchTerm)
            },
            cancellationToken: cancellationToken);

    private static string? Normalize(string? searchTerm)
        => string.IsNullOrWhiteSpace(searchTerm) ? null : searchTerm.Trim();
}
