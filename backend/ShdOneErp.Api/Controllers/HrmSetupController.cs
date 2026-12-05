using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.HrmSetup.DTOs;
using ShdOneErp.Application.Modules.HrmSetup.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Thiết lập danh mục nhân sự (HRM-SETUP-001 / S1): loại hình lao động, loại hợp đồng, loại phụ lục,
/// nhóm & lý do nghỉ việc, thế hệ, nhóm tuổi. Phân quyền theo phạm vi được kiểm tra ở tầng service.
/// </summary>
[Route("api/v1/hrm/setup")]
[Authorize]
public class HrmSetupController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:hrm.setup_catalog.view";
    private const string ManagePolicy = "Permission:hrm.setup_catalog.manage";
    private const string JobPolicy = "Permission:hrm.setup.job";
    private const string PositionPolicy = "Permission:hrm.setup.position";
    private const string DecisionPolicy = "Permission:hrm.setup.decision";
    private const string PayPolicy = "Permission:hrm.setup.pay";

    private readonly IHrmSetupReadService _readService;
    private readonly IHrmSetupWriteService _writeService;

    public HrmSetupController(IHrmSetupReadService readService, IHrmSetupWriteService writeService)
    {
        _readService = readService;
        _writeService = writeService;
    }

    // ---------------------------------------------------------------- Đọc

    [HttpGet(HrmSetupCatalogKeys.EmployeeStatuses)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetEmployeeStatuses([FromQuery] HrmSetupListQuery query, CancellationToken ct)
        => ApiOk(await _readService.GetEmployeeStatusesAsync(query, ct));

    [HttpGet(HrmSetupCatalogKeys.EmploymentTypes)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetEmploymentTypes([FromQuery] HrmSetupListQuery query, CancellationToken ct)
        => ApiOk(await _readService.GetEmploymentTypesAsync(query, ct));

    [HttpGet(HrmSetupCatalogKeys.ContractTypes)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetContractTypes([FromQuery] HrmSetupListQuery query, CancellationToken ct)
        => ApiOk(await _readService.GetContractTypesAsync(query, ct));

    [HttpGet(HrmSetupCatalogKeys.ContractAmendmentTypes)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetContractAmendmentTypes([FromQuery] HrmSetupListQuery query, CancellationToken ct)
        => ApiOk(await _readService.GetContractAmendmentTypesAsync(query, ct));

    [HttpGet(HrmSetupCatalogKeys.TerminationReasonGroups)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetTerminationReasonGroups([FromQuery] HrmSetupListQuery query, CancellationToken ct)
        => ApiOk(await _readService.GetTerminationReasonGroupsAsync(query, ct));

    [HttpGet(HrmSetupCatalogKeys.TerminationReasons)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetTerminationReasons([FromQuery] HrmSetupListQuery query, [FromQuery] Guid? groupId, CancellationToken ct)
        => ApiOk(await _readService.GetTerminationReasonsAsync(query, groupId, ct));

    [HttpGet(HrmSetupCatalogKeys.Generations)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetGenerations([FromQuery] HrmSetupListQuery query, CancellationToken ct)
        => ApiOk(await _readService.GetGenerationsAsync(query, ct));

    [HttpGet(HrmSetupCatalogKeys.AgeBands)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetAgeBands([FromQuery] HrmSetupListQuery query, CancellationToken ct)
        => ApiOk(await _readService.GetAgeBandsAsync(query, ct));

    [HttpGet(HrmSetupCatalogKeys.JobFamilies)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetJobFamilies([FromQuery] HrmSetupListQuery query, CancellationToken ct)
        => ApiOk(await _readService.GetJobFamiliesAsync(query, ct));

    [HttpGet(HrmSetupCatalogKeys.Jobs)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetJobs([FromQuery] HrmSetupListQuery query, [FromQuery] Guid? jobFamilyId, CancellationToken ct)
        => ApiOk(await _readService.GetJobsAsync(query, jobFamilyId, ct));

    [HttpGet(HrmSetupCatalogKeys.PositionTypes)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetPositionTypes([FromQuery] HrmSetupListQuery query, CancellationToken ct)
        => ApiOk(await _readService.GetPositionTypesAsync(query, ct));

    [HttpGet(HrmSetupCatalogKeys.PayComponents)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetPayComponents([FromQuery] HrmSetupListQuery query, CancellationToken ct)
        => ApiOk(await _readService.GetPayComponentTypesAsync(query, ct));

    [HttpGet(HrmSetupCatalogKeys.DecisionTypes)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetDecisionTypes([FromQuery] HrmSetupListQuery query, CancellationToken ct)
        => ApiOk(await _readService.GetDecisionTypesAsync(query, ct));

    [HttpGet("legal-entity-settings/{legalEntityId:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetLegalEntitySetting([FromRoute] Guid legalEntityId, CancellationToken ct)
        => ApiOk(await _writeService.GetLegalEntitySettingAsync(legalEntityId, ct));

    // ---------------------------------------------------------------- Tạo mới

    [HttpPost(HrmSetupCatalogKeys.EmployeeStatuses)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateEmployeeStatus([FromBody] CreateEmployeeStatusRequest request, CancellationToken ct)
        => Created(HrmSetupCatalogKeys.EmployeeStatuses, await _writeService.CreateEmployeeStatusAsync(request, ct));

    [HttpPost(HrmSetupCatalogKeys.EmploymentTypes)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateEmploymentType([FromBody] CreateEmploymentTypeRequest request, CancellationToken ct)
        => Created(HrmSetupCatalogKeys.EmploymentTypes, await _writeService.CreateEmploymentTypeAsync(request, ct));

    [HttpPost(HrmSetupCatalogKeys.ContractTypes)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateContractType([FromBody] CreateContractTypeRequest request, CancellationToken ct)
        => Created(HrmSetupCatalogKeys.ContractTypes, await _writeService.CreateContractTypeAsync(request, ct));

    [HttpPost(HrmSetupCatalogKeys.ContractAmendmentTypes)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateContractAmendmentType([FromBody] CreateContractAmendmentTypeRequest request, CancellationToken ct)
        => Created(HrmSetupCatalogKeys.ContractAmendmentTypes, await _writeService.CreateContractAmendmentTypeAsync(request, ct));

    [HttpPost(HrmSetupCatalogKeys.TerminationReasonGroups)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateTerminationReasonGroup([FromBody] CreateTerminationReasonGroupRequest request, CancellationToken ct)
        => Created(HrmSetupCatalogKeys.TerminationReasonGroups, await _writeService.CreateTerminationReasonGroupAsync(request, ct));

    [HttpPost(HrmSetupCatalogKeys.TerminationReasons)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateTerminationReason([FromBody] CreateTerminationReasonRequest request, CancellationToken ct)
        => Created(HrmSetupCatalogKeys.TerminationReasons, await _writeService.CreateTerminationReasonAsync(request, ct));

    [HttpPost(HrmSetupCatalogKeys.Generations)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateGeneration([FromBody] CreateGenerationRequest request, CancellationToken ct)
        => Created(HrmSetupCatalogKeys.Generations, await _writeService.CreateGenerationAsync(request, ct));

    [HttpPost(HrmSetupCatalogKeys.AgeBands)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateAgeBand([FromBody] CreateAgeBandRequest request, CancellationToken ct)
        => Created(HrmSetupCatalogKeys.AgeBands, await _writeService.CreateAgeBandAsync(request, ct));

    [HttpPost(HrmSetupCatalogKeys.JobFamilies)]
    [Authorize(Policy = JobPolicy)]
    public async Task<IActionResult> CreateJobFamily([FromBody] CreateJobFamilyRequest request, CancellationToken ct)
        => Created(HrmSetupCatalogKeys.JobFamilies, await _writeService.CreateJobFamilyAsync(request, ct));

    [HttpPost(HrmSetupCatalogKeys.Jobs)]
    [Authorize(Policy = JobPolicy)]
    public async Task<IActionResult> CreateJob([FromBody] CreateJobRequest request, CancellationToken ct)
        => Created(HrmSetupCatalogKeys.Jobs, await _writeService.CreateJobAsync(request, ct));

    [HttpPost(HrmSetupCatalogKeys.PayComponents)]
    [Authorize(Policy = PayPolicy)]
    public async Task<IActionResult> CreatePayComponent([FromBody] CreatePayComponentTypeRequest request, CancellationToken ct)
        => Created(HrmSetupCatalogKeys.PayComponents, await _writeService.CreatePayComponentTypeAsync(request, ct));

    [HttpPost(HrmSetupCatalogKeys.PositionTypes)]
    [Authorize(Policy = PositionPolicy)]
    public async Task<IActionResult> CreatePositionType([FromBody] CreatePositionTypeRequest request, CancellationToken ct)
        => Created(HrmSetupCatalogKeys.PositionTypes, await _writeService.CreatePositionTypeAsync(request, ct));

    [HttpPost(HrmSetupCatalogKeys.DecisionTypes)]
    [Authorize(Policy = DecisionPolicy)]
    public async Task<IActionResult> CreateDecisionType([FromBody] ShdOneErp.Application.Modules.Hrm.Actions.CreateDecisionTypeRequest request, CancellationToken ct)
        => Created(HrmSetupCatalogKeys.DecisionTypes, await _writeService.CreateDecisionTypeAsync(request, ct));

    // ---------------------------------------------------------------- Cập nhật

    [HttpPut(HrmSetupCatalogKeys.EmployeeStatuses + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateEmployeeStatus([FromRoute] Guid id, [FromBody] UpdateEmployeeStatusRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdateEmployeeStatusAsync(id, request, ct));

    [HttpPut(HrmSetupCatalogKeys.EmploymentTypes + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateEmploymentType([FromRoute] Guid id, [FromBody] UpdateEmploymentTypeRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdateEmploymentTypeAsync(id, request, ct));

    [HttpPut(HrmSetupCatalogKeys.ContractTypes + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateContractType([FromRoute] Guid id, [FromBody] UpdateContractTypeRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdateContractTypeAsync(id, request, ct));

    [HttpPut(HrmSetupCatalogKeys.ContractAmendmentTypes + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateContractAmendmentType([FromRoute] Guid id, [FromBody] UpdateContractAmendmentTypeRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdateContractAmendmentTypeAsync(id, request, ct));

    [HttpPut(HrmSetupCatalogKeys.TerminationReasonGroups + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateTerminationReasonGroup([FromRoute] Guid id, [FromBody] UpdateTerminationReasonGroupRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdateTerminationReasonGroupAsync(id, request, ct));

    [HttpPut(HrmSetupCatalogKeys.TerminationReasons + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateTerminationReason([FromRoute] Guid id, [FromBody] UpdateTerminationReasonRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdateTerminationReasonAsync(id, request, ct));

    [HttpPut(HrmSetupCatalogKeys.Generations + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateGeneration([FromRoute] Guid id, [FromBody] UpdateGenerationRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdateGenerationAsync(id, request, ct));

    [HttpPut(HrmSetupCatalogKeys.AgeBands + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateAgeBand([FromRoute] Guid id, [FromBody] UpdateAgeBandRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdateAgeBandAsync(id, request, ct));

    [HttpPut(HrmSetupCatalogKeys.JobFamilies + "/{id:guid}")]
    [Authorize(Policy = JobPolicy)]
    public async Task<IActionResult> UpdateJobFamily([FromRoute] Guid id, [FromBody] UpdateJobFamilyRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdateJobFamilyAsync(id, request, ct));

    [HttpPut(HrmSetupCatalogKeys.Jobs + "/{id:guid}")]
    [Authorize(Policy = JobPolicy)]
    public async Task<IActionResult> UpdateJob([FromRoute] Guid id, [FromBody] UpdateJobRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdateJobAsync(id, request, ct));

    [HttpPut(HrmSetupCatalogKeys.PayComponents + "/{id:guid}")]
    [Authorize(Policy = PayPolicy)]
    public async Task<IActionResult> UpdatePayComponent([FromRoute] Guid id, [FromBody] UpdatePayComponentTypeRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdatePayComponentTypeAsync(id, request, ct));

    [HttpPut(HrmSetupCatalogKeys.PositionTypes + "/{id:guid}")]
    [Authorize(Policy = PositionPolicy)]
    public async Task<IActionResult> UpdatePositionType([FromRoute] Guid id, [FromBody] UpdatePositionTypeRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdatePositionTypeAsync(id, request, ct));

    [HttpPut(HrmSetupCatalogKeys.DecisionTypes + "/{id:guid}")]
    [Authorize(Policy = DecisionPolicy)]
    public async Task<IActionResult> UpdateDecisionType([FromRoute] Guid id, [FromBody] ShdOneErp.Application.Modules.Hrm.Actions.UpdateDecisionTypeRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdateDecisionTypeAsync(id, request, ct));

    [HttpPut(HrmSetupCatalogKeys.DecisionTypes + "/{id:guid}/override")]
    [Authorize(Policy = DecisionPolicy)]
    public async Task<IActionResult> SetDecisionTypeOverride([FromRoute] Guid id, [FromBody] ShdOneErp.Application.Modules.Hrm.Actions.SetDecisionTypeOverrideRequest request, CancellationToken ct)
        => FromResult(await _writeService.SetDecisionTypeOverrideAsync(id, request, ct));

    [HttpPut("legal-entity-settings")]
    [Authorize(Policy = DecisionPolicy)]
    public async Task<IActionResult> SetLegalEntitySetting([FromBody] ShdOneErp.Application.Modules.Hrm.Actions.HrmLegalEntitySettingDto request, CancellationToken ct)
        => FromResult(await _writeService.SetLegalEntitySettingAsync(request, ct));

    // ---------------------------------------------------------------- Trạng thái
    // Quyền quản trị theo từng danh mục được kiểm tra ở service (HrmSetupWriteService.PermissionFor).

    [HttpPost("{catalog}/{id:guid}/activate")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> Activate([FromRoute] string catalog, [FromRoute] Guid id, [FromBody] ChangeHrmSetupItemStatusRequest request, CancellationToken ct)
        => FromResult(await _writeService.ChangeStatusAsync(catalog, id, activate: true, request, ct));

    [HttpPost("{catalog}/{id:guid}/deactivate")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> Deactivate([FromRoute] string catalog, [FromRoute] Guid id, [FromBody] ChangeHrmSetupItemStatusRequest request, CancellationToken ct)
        => FromResult(await _writeService.ChangeStatusAsync(catalog, id, activate: false, request, ct));

    private IActionResult Created(string catalogKey, Result<Guid> result)
        => result.Success
            ? ApiCreated($"/api/v1/hrm/setup/{catalogKey}/{result.Data}", new { id = result.Data }, result.Message)
            : FromResult(result);
}
