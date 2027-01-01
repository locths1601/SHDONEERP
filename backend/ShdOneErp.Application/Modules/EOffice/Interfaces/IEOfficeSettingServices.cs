using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.DTOs;

namespace ShdOneErp.Application.Modules.EOffice.Interfaces;

/// <summary>Đọc cài đặt chung Văn phòng số qua SP; SP tự lọc pháp nhân theo quyền của người đang dùng.</summary>
public interface IEOfficeSettingReadService
{
    Task<IReadOnlyList<EOfficeLegalEntitySettingDto>> GetLegalEntitySettingsAsync(CancellationToken ct = default);
}

public interface IEOfficeSettingWriteService
{
    Task<Result> SaveLegalEntitySettingAsync(Guid legalEntityId, SaveEOfficeLegalEntitySettingRequest request, CancellationToken ct = default);
}
