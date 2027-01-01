using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.DTOs;
using ShdOneErp.Application.Modules.EOffice.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc cài đặt chung Văn phòng số qua SP (migration 20261210_0196). SP tự lọc pháp nhân theo @CurrentUserId.</summary>
public class EOfficeSettingReadService : IEOfficeSettingReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public EOfficeSettingReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<IReadOnlyList<EOfficeLegalEntitySettingDto>> GetLegalEntitySettingsAsync(CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<EOfficeLegalEntitySettingDto>("sp_EOffice_Setting_LegalEntity_GetList",
            new { CurrentUserId = _currentUser.UserId }, ct);
}
