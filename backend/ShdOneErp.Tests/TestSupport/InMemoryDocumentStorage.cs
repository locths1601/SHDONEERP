using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Tests.TestSupport;

/// <summary>Kho tài liệu giả trong bộ nhớ: giữ byte theo mã tài liệu và loại tài liệu (test Văn phòng số).</summary>
internal sealed class InMemoryDocumentStorage : IDocumentStorageService
{
    public Dictionary<Guid, byte[]> Files { get; } = new();
    public Dictionary<Guid, string> DocumentTypes { get; } = new();

    public Task<StoredDocumentResult> StoreDocumentAsync(Stream fileStream, string fileName, string contentType, DataClassification classification,
        Guid legalEntityId, Guid ownerUserId, CancellationToken cancellationToken = default)
        => StoreDocumentAsync(fileStream, fileName, contentType, classification, legalEntityId, ownerUserId, null, "ChecklistAttachment", cancellationToken);

    public async Task<StoredDocumentResult> StoreDocumentAsync(Stream fileStream, string fileName, string contentType, DataClassification classification,
        Guid legalEntityId, Guid ownerUserId, Guid? partyId, string documentType, CancellationToken cancellationToken = default)
    {
        using var copy = new MemoryStream();
        await fileStream.CopyToAsync(copy, cancellationToken);
        var id = Guid.NewGuid();
        Files[id] = copy.ToArray();
        DocumentTypes[id] = documentType;
        return new StoredDocumentResult { DocumentId = id, StoragePath = id.ToString(), FileSizeBytes = copy.Length };
    }

    public Task<Stream?> GetDocumentStreamAsync(Guid documentId, Guid requesterUserId, CancellationToken cancellationToken = default)
        => Task.FromResult<Stream?>(null);

    public Task<Stream?> GetDocumentStreamAsync(Guid documentId, Guid requesterUserId, string requiredPermissionCode, CancellationToken cancellationToken = default)
        => Task.FromResult<Stream?>(null);

    public Task<Stream?> GetDocumentStreamForModuleAsync(Guid documentId, string documentType, CancellationToken cancellationToken = default)
        => Task.FromResult<Stream?>(Files.TryGetValue(documentId, out var bytes) && DocumentTypes[documentId] == documentType ? new MemoryStream(bytes) : null);

    public Task DiscardStoredBinaryAsync(StoredDocumentResult stored, CancellationToken cancellationToken = default)
    {
        Files.Remove(stored.DocumentId);
        return Task.CompletedTask;
    }
}
