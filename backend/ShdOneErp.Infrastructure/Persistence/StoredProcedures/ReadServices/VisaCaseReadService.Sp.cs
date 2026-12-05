using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.AdmissionVisa.DTOs;
using ShdOneErp.Application.Modules.AdmissionVisa.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>
/// Read-side hồ sơ visa (migration 20261206_0179) — chỉ gọi Stored Procedure.
///   sp_Admission_VisaCase_GetByApplicationId (@ApplicationId, @CurrentUserId) -> hồ sơ visa, các lần nộp
/// Không có quyền admission.visa.view theo phạm vi hồ sơ du học → SP trả rỗng → null.
/// </summary>
public class VisaCaseReadService : IVisaCaseReadService
{
    private readonly ISpExecutor _spExecutor;
    private readonly ICurrentUser _currentUser;

    public VisaCaseReadService(ISpExecutor spExecutor, ICurrentUser currentUser)
    {
        _spExecutor = spExecutor;
        _currentUser = currentUser;
    }

    public Task<VisaCaseDto?> GetByApplicationIdAsync(Guid applicationId, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureMultipleAsync<VisaCaseDto?>(
            "sp_Admission_VisaCase_GetByApplicationId",
            async reader =>
            {
                var header = await reader.ReadFirstOrDefaultAsync<VisaCaseDto>();
                var attempts = (await reader.ReadListAsync<VisaAttemptDto>()).ToList();
                if (header is null)
                    return null;

                header.Attempts = attempts;
                return header;
            },
            new { ApplicationId = applicationId, CurrentUserId = _currentUser.UserId },
            cancellationToken);
    }
}
