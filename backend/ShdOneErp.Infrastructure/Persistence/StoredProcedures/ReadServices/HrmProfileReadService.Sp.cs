using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Profile;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Trang hồ sơ — tab Lý lịch + lịch sử từng ô qua Stored Procedures (migration 20261117_0051).</summary>
public class HrmProfileReadService : IHrmProfileReadService
{
    private readonly ISpExecutor _spExecutor;

    public HrmProfileReadService(ISpExecutor spExecutor)
    {
        _spExecutor = spExecutor;
    }

    public Task<ProfileRaw> GetProfileAsync(Guid employeeId, CancellationToken ct = default)
        => _spExecutor.ExecuteStoredProcedureMultipleAsync("sp_Hrm_Employee_GetProfile", async reader => new ProfileRaw
        {
            Header = await reader.ReadFirstOrDefaultAsync<ProfileHeaderRow>(),
            Identifications = await reader.ReadListAsync<ProfileIdentificationRow>(),
            Addresses = await reader.ReadListAsync<ProfileAddressDto>(),
            Dependents = await reader.ReadListAsync<ProfileDependentDto>(),
            Educations = await reader.ReadListAsync<ProfileEducationDto>(),
            HistoryMarkers = await reader.ReadListAsync<FieldHistoryMarkerDto>()
        }, new { EmployeeId = employeeId }, ct);

    public Task<IReadOnlyList<FieldChangeRow>> GetFieldHistoryAsync(Guid employeeId, string? fieldKey, CancellationToken ct = default)
        => _spExecutor.ExecuteStoredProcedureListAsync<FieldChangeRow>("sp_Hrm_Employee_GetFieldHistory",
            new { EmployeeId = employeeId, FieldKey = fieldKey }, cancellationToken: ct);
}
