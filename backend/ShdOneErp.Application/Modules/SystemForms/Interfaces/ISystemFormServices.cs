using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.SystemForms.DTOs;

namespace ShdOneErp.Application.Modules.SystemForms.Interfaces;

public interface ISystemFormReadService
{
    Task<IReadOnlyList<ConfigurableScreenDto>> GetConfigurableScreensAsync(CancellationToken cancellationToken = default);
    Task<FormDefinitionDetailDto?> GetDefinitionByCodeAsync(string formCode, CancellationToken cancellationToken = default);
    Task<FormDraftDetailsDto?> GetDraftDetailsAsync(string formCode, CancellationToken cancellationToken = default);
    Task<FormPublishedSchemaDto?> GetPublishedSchemaAsync(string formCode, CancellationToken cancellationToken = default);
    Task<FormGridPublishedSchemaDto?> GetGridPublishedSchemaAsync(string formCode, string gridKey, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<FormFieldValueDto>> GetFieldValuesByRecordAsync(string formTargetType, Guid recordId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<BulkRecordFieldValueDto>> GetFieldValuesByRecordsAsync(string formTargetType, IEnumerable<Guid> recordIds, CancellationToken cancellationToken = default);
    Task<FormRepeatableGroupDto?> GetCollectionPublishedSchemaAsync(string formCode, string groupCode, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<CustomCollectionRowDto>> GetCustomCollectionRowsAsync(string formTargetType, Guid recordId, string groupCode, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<CollectionSummaryDto>> GetCollectionSummariesAsync(string formTargetType, IEnumerable<Guid> recordIds, string groupCode, CancellationToken cancellationToken = default);
}

public interface ISystemFormService
{
    Task<Result<Guid>> CreateDefinitionAsync(CreateFormDefinitionRequest request, CancellationToken cancellationToken = default);
    Task<Result<FormDraftDetailsDto>> CreateDraftAsync(string formCode, CancellationToken cancellationToken = default);
    Task<Result<FormDraftDetailsDto>> UpdateDraftAsync(string formCode, UpdateFormDraftRequest request, CancellationToken cancellationToken = default);
    Task<Result<FormDraftDetailsDto>> PreviewDraftAsync(string formCode, CancellationToken cancellationToken = default);
    Task<Result<FormPublishedSchemaDto>> PublishDraftAsync(string formCode, CancellationToken cancellationToken = default);
    Task<Result<FormPublishedSchemaDto>> RollbackToVersionAsync(string formCode, int targetVersionNo, CancellationToken cancellationToken = default);
}

public interface ISystemFormRuntimeService
{
    Task<Result> SaveCustomValuesAsync(string formTargetType, Guid recordId, Dictionary<string, object?> values, int? schemaVersion = null, CancellationToken cancellationToken = default);
    Task<Result> SaveBatchGridValuesAsync(string formTargetType, List<(Guid recordId, Dictionary<string, object?> values)> batchRecords, int? schemaVersion = null, CancellationToken cancellationToken = default);

    /// <summary>
    /// Lưu giá trị theo MÃ biểu mẫu (dùng khi một TargetType có nhiều biểu mẫu, ví dụ layout theo pipeline CRM).
    /// autoSave = false: chỉ áp vào DbContext để caller lưu cùng transaction. Nếu kết quả thất bại,
    /// caller KHÔNG được gọi SaveChangesAsync (thay đổi đang track có thể dở dang).
    /// </summary>
    Task<Result> SaveCustomValuesByFormCodeAsync(string formCode, Guid recordId, Dictionary<string, object?> values, bool autoSave = true, CancellationToken cancellationToken = default);
}

public interface ISystemFormCollectionService
{
    Task<Result> SaveCustomCollectionRowsAsync(string formTargetType, Guid recordId, string groupCode, SaveCustomCollectionRowsRequest request, CancellationToken cancellationToken = default);
}
