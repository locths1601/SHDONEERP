using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Legal;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Tab Pháp lý + "Việc cần làm" qua Stored Procedures (migration 20261116_0050).</summary>
public class HrmLegalReadService : IHrmLegalReadService
{
    private readonly ISpExecutor _spExecutor;

    public HrmLegalReadService(ISpExecutor spExecutor)
    {
        _spExecutor = spExecutor;
    }

    public Task<LegalRaw> GetLegalAsync(Guid employeeId, CancellationToken ct = default)
        => _spExecutor.ExecuteStoredProcedureMultipleAsync("sp_Hrm_Employee_GetLegal", async reader => new LegalRaw
        {
            Header = await reader.ReadFirstOrDefaultAsync<LegalHeaderRow>(),
            Contracts = await reader.ReadListAsync<LegalContractRow>(),
            Amendments = await reader.ReadListAsync<LegalAmendmentRow>(),
            Packages = await reader.ReadListAsync<LegalPackageRow>(),
            Components = await reader.ReadListAsync<LegalComponentDto>()
        }, new { EmployeeId = employeeId }, ct);

    public Task<IReadOnlyList<HrmTodoRow>> GetTodoAsync(Guid? legalEntityId, DateTime today, CancellationToken ct = default)
        => _spExecutor.ExecuteStoredProcedureListAsync<HrmTodoRow>("sp_Hrm_Todo_GetList",
            new { LegalEntityId = legalEntityId, Today = today.Date }, cancellationToken: ct);
}
