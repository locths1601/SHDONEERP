using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Hrm.Profile;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Trang hồ sơ nhân sự — tab Lý lịch: sửa từng thẻ, lịch sử từng ô; bản nháp tiếp nhận (HRM-EMP-001 E4).
/// Quyền theo pháp nhân (xem / sửa hồ sơ, thông tin nhạy cảm) được kiểm tra ở service.
/// </summary>
[Route("api/v1/hrm")]
[Authorize]
public class HrmProfileController : ApiControllerBase
{
    private const string EmployeeViewPolicy = "Permission:hrm.employee.view";
    private const string EmployeeEditPolicy = "Permission:hrm.employee.edit";
    private const string EmployeeCreatePolicy = "Permission:hrm.employee.create";

    private readonly IHrmProfileService _service;

    public HrmProfileController(IHrmProfileService service)
    {
        _service = service;
    }

    [HttpGet("employees/{employeeId:guid}/profile")]
    [Authorize(Policy = EmployeeViewPolicy)]
    public async Task<IActionResult> GetProfile([FromRoute] Guid employeeId, CancellationToken ct)
        => FromResult(await _service.GetProfileAsync(employeeId, ct));

    /// <summary>Lịch sử một ô (🕘) hoặc một thẻ (vd. fieldKey=address → mọi địa chỉ).</summary>
    [HttpGet("employees/{employeeId:guid}/field-history")]
    [Authorize(Policy = EmployeeViewPolicy)]
    public async Task<IActionResult> GetFieldHistory([FromRoute] Guid employeeId, [FromQuery] string? fieldKey, CancellationToken ct)
        => FromResult(await _service.GetFieldHistoryAsync(employeeId, fieldKey, ct));

    [HttpPut("employees/{employeeId:guid}/profile/personal")]
    [Authorize(Policy = EmployeeEditPolicy)]
    public async Task<IActionResult> UpdatePersonal([FromRoute] Guid employeeId, [FromBody] UpdatePersonalInfoRequest request, CancellationToken ct)
        => FromResult(await _service.UpdatePersonalAsync(employeeId, request, ct));

    [HttpPut("employees/{employeeId:guid}/profile/contact")]
    [Authorize(Policy = EmployeeEditPolicy)]
    public async Task<IActionResult> UpdateContact([FromRoute] Guid employeeId, [FromBody] UpdateContactInfoRequest request, CancellationToken ct)
        => FromResult(await _service.UpdateContactAsync(employeeId, request, ct));

    [HttpPut("employees/{employeeId:guid}/profile/sales")]
    [Authorize(Policy = EmployeeEditPolicy)]
    public async Task<IActionResult> UpdateSales([FromRoute] Guid employeeId, [FromBody] UpdateSalesSettingsRequest request, CancellationToken ct)
        => FromResult(await _service.UpdateSalesSettingsAsync(employeeId, request, ct));

    [HttpPost("employees/{employeeId:guid}/profile/addresses")]
    [Authorize(Policy = EmployeeEditPolicy)]
    public async Task<IActionResult> AddAddress([FromRoute] Guid employeeId, [FromBody] SaveAddressRequest request, CancellationToken ct)
        => FromResult(await _service.SaveAddressAsync(employeeId, null, request, ct));

    [HttpPut("employees/{employeeId:guid}/profile/addresses/{addressId:guid}")]
    [Authorize(Policy = EmployeeEditPolicy)]
    public async Task<IActionResult> UpdateAddress([FromRoute] Guid employeeId, [FromRoute] Guid addressId, [FromBody] SaveAddressRequest request, CancellationToken ct)
        => FromResult(await _service.SaveAddressAsync(employeeId, addressId, request, ct));

    [HttpDelete("employees/{employeeId:guid}/profile/addresses/{addressId:guid}")]
    [Authorize(Policy = EmployeeEditPolicy)]
    public async Task<IActionResult> DeleteAddress([FromRoute] Guid employeeId, [FromRoute] Guid addressId, [FromQuery] string? rowVersion, CancellationToken ct)
        => FromResult(await _service.DeleteAddressAsync(employeeId, addressId, rowVersion, ct));

    [HttpPost("employees/{employeeId:guid}/profile/dependents")]
    [Authorize(Policy = EmployeeEditPolicy)]
    public async Task<IActionResult> AddDependent([FromRoute] Guid employeeId, [FromBody] SaveDependentRequest request, CancellationToken ct)
        => FromResult(await _service.SaveDependentAsync(employeeId, null, request, ct));

    [HttpPut("employees/{employeeId:guid}/profile/dependents/{dependentId:guid}")]
    [Authorize(Policy = EmployeeEditPolicy)]
    public async Task<IActionResult> UpdateDependent([FromRoute] Guid employeeId, [FromRoute] Guid dependentId, [FromBody] SaveDependentRequest request, CancellationToken ct)
        => FromResult(await _service.SaveDependentAsync(employeeId, dependentId, request, ct));

    [HttpDelete("employees/{employeeId:guid}/profile/dependents/{dependentId:guid}")]
    [Authorize(Policy = EmployeeEditPolicy)]
    public async Task<IActionResult> DeleteDependent([FromRoute] Guid employeeId, [FromRoute] Guid dependentId, [FromQuery] string? rowVersion, CancellationToken ct)
        => FromResult(await _service.DeleteDependentAsync(employeeId, dependentId, rowVersion, ct));

    [HttpPost("employees/{employeeId:guid}/profile/educations")]
    [Authorize(Policy = EmployeeEditPolicy)]
    public async Task<IActionResult> AddEducation([FromRoute] Guid employeeId, [FromBody] SaveEducationRequest request, CancellationToken ct)
        => FromResult(await _service.SaveEducationAsync(employeeId, null, request, ct));

    [HttpPut("employees/{employeeId:guid}/profile/educations/{educationId:guid}")]
    [Authorize(Policy = EmployeeEditPolicy)]
    public async Task<IActionResult> UpdateEducation([FromRoute] Guid employeeId, [FromRoute] Guid educationId, [FromBody] SaveEducationRequest request, CancellationToken ct)
        => FromResult(await _service.SaveEducationAsync(employeeId, educationId, request, ct));

    [HttpDelete("employees/{employeeId:guid}/profile/educations/{educationId:guid}")]
    [Authorize(Policy = EmployeeEditPolicy)]
    public async Task<IActionResult> DeleteEducation([FromRoute] Guid employeeId, [FromRoute] Guid educationId, [FromQuery] string? rowVersion, CancellationToken ct)
        => FromResult(await _service.DeleteEducationAsync(employeeId, educationId, rowVersion, ct));

    // ------------------------------------------------------------------ bản nháp tiếp nhận (chỉ người tạo thấy)

    [HttpGet("onboarding-drafts")]
    [Authorize(Policy = EmployeeCreatePolicy)]
    public async Task<IActionResult> ListDrafts(CancellationToken ct)
        => ApiOk(await _service.ListDraftsAsync(ct));

    [HttpGet("onboarding-drafts/{draftId:guid}")]
    [Authorize(Policy = EmployeeCreatePolicy)]
    public async Task<IActionResult> GetDraft([FromRoute] Guid draftId, CancellationToken ct)
        => FromResult(await _service.GetDraftAsync(draftId, ct));

    [HttpPost("onboarding-drafts")]
    [Authorize(Policy = EmployeeCreatePolicy)]
    public async Task<IActionResult> CreateDraft([FromBody] SaveOnboardingDraftRequest request, CancellationToken ct)
        => FromResult(await _service.SaveDraftAsync(null, request, ct));

    [HttpPut("onboarding-drafts/{draftId:guid}")]
    [Authorize(Policy = EmployeeCreatePolicy)]
    public async Task<IActionResult> UpdateDraft([FromRoute] Guid draftId, [FromBody] SaveOnboardingDraftRequest request, CancellationToken ct)
        => FromResult(await _service.SaveDraftAsync(draftId, request, ct));

    [HttpDelete("onboarding-drafts/{draftId:guid}")]
    [Authorize(Policy = EmployeeCreatePolicy)]
    public async Task<IActionResult> DeleteDraft([FromRoute] Guid draftId, CancellationToken ct)
        => FromResult(await _service.DeleteDraftAsync(draftId, ct));
}
