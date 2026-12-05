using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.SystemGeography.DTOs;

namespace ShdOneErp.Application.Modules.SystemGeography.Interfaces;

/// <summary>
/// Import dữ liệu địa lý hàng loạt: preview (validate, không ghi dữ liệu nghiệp vụ) và commit (ghi hàng loạt).
/// </summary>
public interface IGeographyImportService
{
    Task<Result<GeographyImportPreviewResult>> PreviewAsync(GeographyImportPreviewRequest request, CancellationToken cancellationToken = default);
    Task<Result<GeographyImportCommitResult>> CommitAsync(Guid batchId, CancellationToken cancellationToken = default);
}
