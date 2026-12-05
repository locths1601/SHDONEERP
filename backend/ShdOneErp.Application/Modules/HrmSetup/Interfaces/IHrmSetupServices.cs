using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.HrmSetup.DTOs;

namespace ShdOneErp.Application.Modules.HrmSetup.Interfaces;

public interface IHrmSetupReadService
{
    Task<IReadOnlyList<EmployeeStatusDto>> GetEmployeeStatusesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<EmploymentTypeDto>> GetEmploymentTypesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ContractTypeDto>> GetContractTypesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ContractAmendmentTypeDto>> GetContractAmendmentTypesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<TerminationReasonGroupDto>> GetTerminationReasonGroupsAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<TerminationReasonDto>> GetTerminationReasonsAsync(HrmSetupListQuery query, Guid? groupId = null, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<GenerationDto>> GetGenerationsAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<AgeBandDto>> GetAgeBandsAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<JobFamilyDto>> GetJobFamiliesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<JobDto>> GetJobsAsync(HrmSetupListQuery query, Guid? jobFamilyId = null, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<PositionTypeDto>> GetPositionTypesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<PayComponentTypeDto>> GetPayComponentTypesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ShdOneErp.Application.Modules.Hrm.Actions.DecisionTypeDto>> GetDecisionTypesAsync(HrmSetupListQuery query, CancellationToken cancellationToken = default);
}

public interface IHrmSetupWriteService
{
    Task<Result<Guid>> CreateEmployeeStatusAsync(CreateEmployeeStatusRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateEmployeeStatusAsync(Guid id, UpdateEmployeeStatusRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreateEmploymentTypeAsync(CreateEmploymentTypeRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateEmploymentTypeAsync(Guid id, UpdateEmploymentTypeRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreateContractTypeAsync(CreateContractTypeRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateContractTypeAsync(Guid id, UpdateContractTypeRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreateContractAmendmentTypeAsync(CreateContractAmendmentTypeRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> CreatePayComponentTypeAsync(CreatePayComponentTypeRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdatePayComponentTypeAsync(Guid id, UpdatePayComponentTypeRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateContractAmendmentTypeAsync(Guid id, UpdateContractAmendmentTypeRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreateTerminationReasonGroupAsync(CreateTerminationReasonGroupRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateTerminationReasonGroupAsync(Guid id, UpdateTerminationReasonGroupRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreateTerminationReasonAsync(CreateTerminationReasonRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateTerminationReasonAsync(Guid id, UpdateTerminationReasonRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreateGenerationAsync(CreateGenerationRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateGenerationAsync(Guid id, UpdateGenerationRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreateAgeBandAsync(CreateAgeBandRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateAgeBandAsync(Guid id, UpdateAgeBandRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreateJobFamilyAsync(CreateJobFamilyRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateJobFamilyAsync(Guid id, UpdateJobFamilyRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreateJobAsync(CreateJobRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateJobAsync(Guid id, UpdateJobRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreatePositionTypeAsync(CreatePositionTypeRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdatePositionTypeAsync(Guid id, UpdatePositionTypeRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreateDecisionTypeAsync(ShdOneErp.Application.Modules.Hrm.Actions.CreateDecisionTypeRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateDecisionTypeAsync(Guid id, ShdOneErp.Application.Modules.Hrm.Actions.UpdateDecisionTypeRequest request, CancellationToken cancellationToken = default);
    /// <summary>Pháp nhân tự chỉnh 3 cấu hình của loại quyết định (cả 3 null = bỏ ghi đè).</summary>
    Task<Result> SetDecisionTypeOverrideAsync(Guid id, ShdOneErp.Application.Modules.Hrm.Actions.SetDecisionTypeOverrideRequest request, CancellationToken cancellationToken = default);
    Task<ShdOneErp.Application.Modules.Hrm.Actions.HrmLegalEntitySettingDto> GetLegalEntitySettingAsync(Guid legalEntityId, CancellationToken cancellationToken = default);
    Task<Result> SetLegalEntitySettingAsync(ShdOneErp.Application.Modules.Hrm.Actions.HrmLegalEntitySettingDto request, CancellationToken cancellationToken = default);

    /// <summary>Kích hoạt / ngừng sử dụng một mục theo khóa danh mục (<see cref="HrmSetupCatalogKeys"/>).</summary>
    Task<Result> ChangeStatusAsync(string catalogKey, Guid id, bool activate, ChangeHrmSetupItemStatusRequest request, CancellationToken cancellationToken = default);
}
