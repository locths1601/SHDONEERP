using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Documents;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc thiết lập Văn thư qua SP (migration 20261213_0210). Quyền theo pháp nhân tính trong SQL.</summary>
public sealed class DocumentSetupReader : IDocumentSetupReader
{
    private readonly ISpExecutor _sp;

    public DocumentSetupReader(ISpExecutor sp) => _sp = sp;

    public Task<IReadOnlyList<DocumentTypeDto>> GetTypesAsync(bool includeInactive, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<DocumentTypeDto>("sp_EOffice_Document_Type_GetList", new { IncludeInactive = includeInactive }, ct);

    public Task<IReadOnlyList<DocumentBookDto>> GetBooksAsync(Guid userId, bool manageOnly, bool includeInactive, Guid? legalEntityId,
        CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<DocumentBookDto>("sp_EOffice_Document_Book_GetList", new
        {
            CurrentUserId = userId, ManageOnly = manageOnly, IncludeInactive = includeInactive, LegalEntityId = legalEntityId,
        }, ct);
}
