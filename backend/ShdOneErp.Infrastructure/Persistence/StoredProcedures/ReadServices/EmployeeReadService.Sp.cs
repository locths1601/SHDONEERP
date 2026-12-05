using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

public class EmployeeReadService : IEmployeeReadService
{
    private readonly ISpExecutor _spExecutor;
    private readonly ICurrentUser _currentUser;

    public EmployeeReadService(ISpExecutor spExecutor, ICurrentUser currentUser)
    {
        _spExecutor = spExecutor;
        _currentUser = currentUser;
    }

    public Task<PagedResult<EmployeeItemDto>> GetPagedAsync(
        EmployeeFilterQuery query,
        CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedurePagedAsync<EmployeeItemDto>(
            "sp_Hrm_Employee_GetPagedList",
            new
            {
                PageNumber = query.Page,
                PageSize = query.PageSize,
                query.SearchTerm,
                query.LegalEntityId,
                query.BranchId,
                query.Department,
                query.EmployeeRoleType,
                query.Status,
                query.IsSalesman,
                query.QuickFilter,
                query.SortBy,
                query.SortOrder,
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken: cancellationToken);
    }

    public Task<EmployeeItemDto?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureSingleAsync<EmployeeItemDto>(
            "sp_Hrm_Employee_GetById",
            new { Id = id },
            cancellationToken);
    }

    public async Task<IReadOnlyList<EmployeeLookupDto>> GetLookupAsync(
        bool? isSalesman = null,
        string? roleType = null,
        Guid? branchId = null,
        Guid? legalEntityId = null,
        bool onlyActive = true,
        CancellationToken cancellationToken = default)
    {
        return await _spExecutor.ExecuteStoredProcedureListAsync<EmployeeLookupDto>(
            "sp_Hrm_Employee_Lookup",
            new
            {
                IsSalesman = isSalesman,
                RoleType = roleType,
                BranchId = branchId,
                LegalEntityId = legalEntityId,
                OnlyActive = onlyActive,
                // 0080: SP lọc theo membership của người gọi (fail closed khi NULL)
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken);
    }

    public Task<EmployeeDetail360Response?> GetDetail360Async(
        Guid employeeId,
        bool canViewPii,
        bool canViewCompensation,
        CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureMultipleAsync<EmployeeDetail360Response?>(
            "sp_Hrm_Employee_GetDetail360",
            async reader =>
            {
                var master = await reader.ReadFirstOrDefaultAsync<EmployeeMaster360Dto>();
                if (master == null) return null;

                var addresses = await reader.ReadListAsync<EmployeeAddressDto>();
                var contracts = await reader.ReadListAsync<EmploymentContractDto>();
                var compPackages = await reader.ReadListAsync<CompensationPackageDto>();
                var events = await reader.ReadListAsync<EmploymentEventDto>();

                return new EmployeeDetail360Response
                {
                    Master = master,
                    Addresses = addresses,
                    Contracts = contracts,
                    CompensationPackages = compPackages,
                    Events = events
                };
            },
            new
            {
                EmployeeId = employeeId,
                CanViewPii = canViewPii,
                CanViewCompensation = canViewCompensation
            },
            cancellationToken);
    }

    public Task<IReadOnlyList<WorkAssignmentDto>> GetAssignmentsAsync(Guid employeeId, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureListAsync<WorkAssignmentDto>(
            "sp_Hrm_WorkAssignment_GetList",
            new { EmployeeId = employeeId },
            cancellationToken);
    }

    public Task<IReadOnlyList<CompensationPackageDto>> GetCompensationAsync(
        Guid employeeId,
        bool canViewCompensation,
        CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureMultipleAsync<IReadOnlyList<CompensationPackageDto>>(
            "sp_Hrm_Compensation_GetListByEmployeeId",
            async reader =>
            {
                var packages = (await reader.ReadListAsync<CompensationPackageDto>()).ToList();
                var components = await reader.ReadListAsync<CompensationComponentDto>();

                var componentsByPackage = components.GroupBy(c => c.PackageId)
                    .ToDictionary(g => g.Key, g => (IReadOnlyList<CompensationComponentDto>)g.ToList());

                for (int i = 0; i < packages.Count; i++)
                {
                    var pkg = packages[i];
                    if (componentsByPackage.TryGetValue(pkg.Id, out var comps))
                    {
                        packages[i] = pkg with { Components = comps };
                    }
                }

                return packages;
            },
            new
            {
                EmployeeId = employeeId,
                CanViewCompensation = canViewCompensation
            },
            cancellationToken);
    }

    public Task<IReadOnlyList<EmployeeAsOfDateDto>> GetAsOfDateAsync(
        DateTime asOfDate,
        Guid? legalEntityId = null,
        string? departmentName = null,
        CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureListAsync<EmployeeAsOfDateDto>(
            "sp_Hrm_Employee_AsOfDate",
            new
            {
                AsOfDate = asOfDate.Date,
                LegalEntityId = legalEntityId,
                DepartmentName = departmentName
            },
            cancellationToken);
    }

    public Task<IReadOnlyList<EnterpriseContractDto>> GetContractsAsync(
        Guid? legalEntityId = null,
        string? searchTerm = null,
        CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureListAsync<EnterpriseContractDto>(
            "sp_Hrm_EmploymentContract_GetAll",
            new
            {
                LegalEntityId = legalEntityId,
                SearchTerm = searchTerm
            },
            cancellationToken);
    }

    public Task<IReadOnlyList<EnterpriseCompensationDto>> GetCompensationSummaryAsync(
        Guid? legalEntityId = null,
        bool canViewCompensation = false,
        CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureListAsync<EnterpriseCompensationDto>(
            "sp_Hrm_Compensation_GetAllPackages",
            new
            {
                LegalEntityId = legalEntityId,
                CanViewCompensation = canViewCompensation
            },
            cancellationToken);
    }

    public Task<IReadOnlyList<EnterpriseLifecycleEventDto>> GetLifecycleEventsAsync(
        Guid? legalEntityId = null,
        string? eventCode = null,
        CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureListAsync<EnterpriseLifecycleEventDto>(
            "sp_Hrm_EmploymentEvent_GetAll",
            new
            {
                LegalEntityId = legalEntityId,
                EventCode = eventCode
            },
            cancellationToken);
    }
}
