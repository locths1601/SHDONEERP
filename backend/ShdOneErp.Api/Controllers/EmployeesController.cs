using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Services;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Hồ sơ nhân sự (api/v1/hrm/employees). Policy ở đây chỉ là cổng "có quyền ở bất kỳ scope nào";
/// kiểm quyền theo pháp nhân của hồ sơ, che PII và chống ghi đè nằm ở <see cref="IEmployeeAccessService"/> (P0 30/11/2026).
/// </summary>
[Route("api/v1/hrm/employees")]
[Authorize]
public class EmployeesController : ApiControllerBase
{
    private const string LegacyDisabledCode = "HRM_LEGACY_ENDPOINT_DISABLED";

    private readonly IEmployeeAccessService _employees;

    public EmployeesController(IEmployeeAccessService employees)
    {
        _employees = employees;
    }

    [HttpGet]
    [Authorize(Policy = "Permission:hrm.employee.view")]
    public async Task<IActionResult> GetPaged([FromQuery] EmployeeFilterQuery query, CancellationToken cancellationToken)
        => FromResult(await _employees.GetPagedAsync(query, cancellationToken));

    [HttpGet("lookup")]
    [Authorize(Policy = "Permission:hrm.employee.view")]
    public async Task<IActionResult> GetLookup(
        [FromQuery] bool? isSalesman,
        [FromQuery] string? roleType,
        [FromQuery] Guid? branchId,
        [FromQuery] Guid? legalEntityId,
        [FromQuery] bool onlyActive = true,
        CancellationToken cancellationToken = default)
        => FromResult(await _employees.GetLookupAsync(isSalesman, roleType, branchId, legalEntityId, onlyActive, cancellationToken));

    [HttpGet("{id:guid}")]
    [Authorize(Policy = "Permission:hrm.employee.view")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken cancellationToken)
        => FromResult(await _employees.GetByIdAsync(id, cancellationToken));

    [HttpGet("{id:guid}/360")]
    [Authorize(Policy = "Permission:hrm.employee.view")]
    public async Task<IActionResult> GetDetail360(Guid id, CancellationToken cancellationToken)
        => FromResult(await _employees.GetDetail360Async(id, cancellationToken));

    [HttpGet("{id:guid}/assignments")]
    [Authorize(Policy = "Permission:hrm.employment.view")]
    public async Task<IActionResult> GetAssignments(Guid id, CancellationToken cancellationToken)
        => FromResult(await _employees.GetAssignmentsAsync(id, cancellationToken));

    [HttpPost("{id:guid}/assignments")]
    [Authorize(Policy = "Permission:hrm.employment.manage")]
    public IActionResult CreateAssignment(Guid id)
        => LegacyDisabled("Phân công công tác được ghi nhận qua \"Ghi nhận thay đổi\" (quyết định nhân sự) trên hồ sơ nhân sự.");

    [HttpPost("{id:guid}/addresses")]
    [Authorize(Policy = "Permission:hrm.employee.edit")]
    public async Task<IActionResult> AddAddress(Guid id, [FromBody] CreateEmployeeAddressRequest request, CancellationToken cancellationToken)
        => FromResult(await _employees.AddAddressAsync(id, request, cancellationToken));

    [HttpPost("{id:guid}/contracts")]
    [Authorize(Policy = "Permission:hrm.contract.manage")]
    public IActionResult CreateContract(Guid id)
        => LegacyDisabled("Hợp đồng lao động được lập qua \"Ghi nhận thay đổi\" hoặc màn hình Hợp đồng & Phụ lục.");

    [HttpPost("contracts/{contractId:guid}/amendments")]
    [Authorize(Policy = "Permission:hrm.contract.manage")]
    public IActionResult AddContractAmendment(Guid contractId)
        => LegacyDisabled("Phụ lục hợp đồng được lập qua api/v1/hrm/legal/contracts/{id}/amendments.");

    [HttpGet("{id:guid}/compensation")]
    [Authorize(Policy = "Permission:hrm.compensation.view")]
    public async Task<IActionResult> GetCompensation(Guid id, CancellationToken cancellationToken)
        => FromResult(await _employees.GetCompensationAsync(id, cancellationToken));

    [HttpPost("{id:guid}/compensation")]
    [Authorize(Policy = "Permission:hrm.compensation.manage")]
    public IActionResult CreateCompensation(Guid id)
        => LegacyDisabled("Thay đổi lương được ghi nhận qua \"Ghi nhận thay đổi\" (quyết định nhân sự, có phê duyệt).");

    [HttpPost("{id:guid}/terminate")]
    [Authorize(Policy = "Permission:hrm.lifecycle.terminate")]
    public IActionResult TerminateEmployment(Guid id)
        => LegacyDisabled("Nghỉ việc được xử lý qua quy trình Nghỉ việc (offboarding) có phê duyệt.");

    [HttpGet("as-of-date")]
    [Authorize(Policy = "Permission:hrm.employee.view")]
    public async Task<IActionResult> GetAsOfDate(
        [FromQuery] DateTime asOfDate,
        [FromQuery] Guid? legalEntityId,
        [FromQuery] string? departmentName,
        CancellationToken cancellationToken)
        => FromResult(await _employees.GetAsOfDateAsync(asOfDate, legalEntityId, departmentName, cancellationToken));

    [HttpGet("contracts")]
    [Authorize(Policy = "Permission:hrm.contract.view")]
    public async Task<IActionResult> GetContracts(
        [FromQuery] Guid? legalEntityId,
        [FromQuery] string? searchTerm,
        CancellationToken cancellationToken)
        => FromResult(await _employees.GetContractsAsync(legalEntityId, searchTerm, cancellationToken));

    [HttpGet("compensation/summary")]
    [Authorize(Policy = "Permission:hrm.compensation.view")]
    public async Task<IActionResult> GetCompensationSummary(
        [FromQuery] Guid? legalEntityId,
        CancellationToken cancellationToken)
        => FromResult(await _employees.GetCompensationSummaryAsync(legalEntityId, cancellationToken));

    [HttpGet("lifecycle-events")]
    [Authorize(Policy = "Permission:hrm.employment.view")]
    public async Task<IActionResult> GetLifecycleEvents(
        [FromQuery] Guid? legalEntityId,
        [FromQuery] string? eventCode,
        CancellationToken cancellationToken)
        => FromResult(await _employees.GetLifecycleEventsAsync(legalEntityId, eventCode, cancellationToken));

    [HttpPost]
    [Authorize(Policy = "Permission:hrm.employee.create")]
    public IActionResult Create()
        => LegacyDisabled("Tạo hồ sơ nhân sự qua POST api/v1/hrm/employees/onboarding (tiếp nhận trọn gói).");

    /// <summary>Tiếp nhận nhân sự trọn gói trong một transaction (hồ sơ, địa chỉ, hợp đồng, gói lương).</summary>
    [HttpPost("onboarding")]
    [Authorize(Policy = "Permission:hrm.employee.create")]
    public async Task<IActionResult> Onboard([FromBody] OnboardEmployeeRequest request, CancellationToken cancellationToken)
    {
        var result = await _employees.OnboardAsync(request, cancellationToken);
        if (!result.Success)
            return FromResult(result);

        return ApiCreated($"/api/v1/hrm/employees/{result.Data}", new { id = result.Data }, result.Message);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = "Permission:hrm.employee.edit")]
    public IActionResult Update(Guid id)
        => LegacyDisabled("Sửa hồ sơ nhân sự qua api/v1/hrm/employees/{id}/profile/* (trang Hồ sơ nhân sự).");

    /// <summary>Ngưng sử dụng hồ sơ. <paramref name="rowVersion"/> (base64, lấy từ danh sách) có giá trị thì lệch phiên bản => 409.</summary>
    [HttpDelete("{id:guid}")]
    [Authorize(Policy = "Permission:hrm.employee.delete")]
    public async Task<IActionResult> Delete(Guid id, [FromQuery] string? rowVersion, CancellationToken cancellationToken)
        => FromResult(await _employees.DeleteAsync(id, rowVersion, cancellationToken));

    /// <summary>API ghi cũ đi vòng quy trình duyệt / offboarding — khóa (410 Gone), không còn caller UI (P0 30/11/2026).</summary>
    private IActionResult LegacyDisabled(string guidance)
        => ApiError(LegacyDisabledCode, $"API cũ này đã ngừng hoạt động. {guidance}", StatusCodes.Status410Gone);
}
