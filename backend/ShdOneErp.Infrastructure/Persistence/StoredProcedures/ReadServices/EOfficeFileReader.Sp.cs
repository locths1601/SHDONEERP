using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Files;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc phiên tải và tệp đính kèm Văn phòng số qua SP (migration 20261210_0197).</summary>
public class EOfficeFileReader : IEOfficeFileReader
{
    private readonly ISpExecutor _sp;

    public EOfficeFileReader(ISpExecutor sp) => _sp = sp;

    public Task<EOfficeUploadSessionRow?> GetUploadSessionAsync(Guid uploadId, Guid currentUserId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureSingleAsync<EOfficeUploadSessionRow>("sp_EOffice_UploadSession_GetById",
            new { Id = uploadId, CurrentUserId = currentUserId }, ct);

    public Task<EOfficeAttachmentDto?> GetAttachmentAsync(Guid attachmentId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureSingleAsync<EOfficeAttachmentDto>("sp_EOffice_Attachment_GetById", new { Id = attachmentId }, ct);

    public Task<IReadOnlyList<EOfficeAttachmentDto>> GetAttachmentsByOwnerAsync(string ownerType, Guid ownerId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<EOfficeAttachmentDto>("sp_EOffice_Attachment_GetByOwner",
            new { OwnerType = ownerType, OwnerId = ownerId }, ct);
}
