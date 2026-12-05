using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.DTOs;

namespace ShdOneErp.Application.Modules.Hrm.Interfaces;

public interface IEmployeeReadService
{
    Task<PagedResult<EmployeeItemDto>> GetPagedAsync(EmployeeFilterQuery query, CancellationToken cancellationToken = default);
    Task<EmployeeItemDto?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<EmployeeLookupDto>> GetLookupAsync(
        bool? isSalesman = null,
        string? roleType = null,
        Guid? branchId = null,
        Guid? legalEntityId = null,
        bool onlyActive = true,
        CancellationToken cancellationToken = default);

    Task<EmployeeDetail360Response?> GetDetail360Async(Guid employeeId, bool canViewPii, bool canViewCompensation, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<WorkAssignmentDto>> GetAssignmentsAsync(Guid employeeId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<CompensationPackageDto>> GetCompensationAsync(Guid employeeId, bool canViewCompensation, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<EmployeeAsOfDateDto>> GetAsOfDateAsync(DateTime asOfDate, Guid? legalEntityId = null, string? departmentName = null, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<EnterpriseContractDto>> GetContractsAsync(Guid? legalEntityId = null, string? searchTerm = null, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<EnterpriseCompensationDto>> GetCompensationSummaryAsync(Guid? legalEntityId = null, bool canViewCompensation = false, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<EnterpriseLifecycleEventDto>> GetLifecycleEventsAsync(Guid? legalEntityId = null, string? eventCode = null, CancellationToken cancellationToken = default);
}

public interface IEmployeeWriteService
{
    Task<Result<Guid>> CreateAsync(CreateEmployeeRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> OnboardAsync(OnboardEmployeeRequest request, Guid? actorUserId, CancellationToken cancellationToken = default);
    Task<Result> UpdateAsync(Guid id, UpdateEmployeeRequest request, CancellationToken cancellationToken = default);
    Task<Result> DeleteAsync(Guid id, string? rowVersionBase64 = null, CancellationToken cancellationToken = default);

    Task<Result<Guid>> AddAddressAsync(Guid employeeId, CreateEmployeeAddressRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> CreateAssignmentAsync(Guid employeeId, CreateWorkAssignmentRequest request, Guid? actorUserId, CancellationToken cancellationToken = default);
    Task<Result<Guid>> CreateContractAsync(Guid employeeId, CreateEmploymentContractRequest request, Guid? actorUserId, CancellationToken cancellationToken = default);
    Task<Result<Guid>> AddContractAmendmentAsync(Guid contractId, CreateContractAmendmentRequest request, Guid? actorUserId, CancellationToken cancellationToken = default);
    Task<Result<Guid>> CreateCompensationPackageAsync(Guid employeeId, CreateCompensationPackageRequest request, Guid? actorUserId, CancellationToken cancellationToken = default);
    Task<Result> TerminateEmploymentAsync(Guid employeeId, TerminateEmploymentRequest request, Guid? actorUserId, CancellationToken cancellationToken = default);
}
