using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.SystemForms.DTOs;
using ShdOneErp.Application.Modules.SystemForms.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

public class SystemFormReadService : ISystemFormReadService
{
    private readonly ISpExecutor _spExecutor;
    private readonly ICurrentUser _currentUser;

    public SystemFormReadService(ISpExecutor spExecutor, ICurrentUser currentUser)
    {
        _spExecutor = spExecutor;
        _currentUser = currentUser;
    }

    public Task<IReadOnlyList<ConfigurableScreenDto>> GetConfigurableScreensAsync(CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureListAsync<ConfigurableScreenDto>(
            "sp_System_Form_GetConfigurableScreens",
            cancellationToken: cancellationToken);
    }

    public Task<FormDefinitionDetailDto?> GetDefinitionByCodeAsync(string formCode, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureMultipleAsync<FormDefinitionDetailDto?>(
            "sp_System_Form_GetDefinitionByCode",
            async reader =>
            {
                var detail = await reader.ReadFirstOrDefaultAsync<FormDefinitionDetailDto>();
                if (detail is null) return null;

                var sections = await reader.ReadListAsync<FormSectionDto>();
                detail.Sections = sections.ToList();
                return detail;
            },
            new { FormCode = formCode, CurrentUserId = _currentUser.UserId },
            cancellationToken);
    }

    public Task<FormDraftDetailsDto?> GetDraftDetailsAsync(string formCode, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureMultipleAsync<FormDraftDetailsDto?>(
            "sp_System_Form_GetDraftDetails",
            async reader =>
            {
                var version = await reader.ReadFirstOrDefaultAsync<FormVersionDto>();
                if (version is null) return null;

                var fields = await reader.ReadListAsync<FormFieldDto>();
                var placements = await reader.ReadListAsync<FormFieldPlacementDto>();
                var groups = await reader.ReadListAsync<FormRepeatableGroupDto>();
                var columns = await reader.ReadListAsync<FormRepeatableColumnDto>();

                // Merge columns into groups
                var columnsByGroup = columns.GroupBy(c => c.GroupCode ?? string.Empty).ToDictionary(g => g.Key, g => g.ToList());
                foreach (var grp in groups)
                {
                    if (columnsByGroup.TryGetValue(grp.GroupCode, out var cols))
                    {
                        grp.Columns = cols;
                    }
                }

                return new FormDraftDetailsDto
                {
                    Version = version,
                    Fields = fields.ToList(),
                    Placements = placements.ToList(),
                    RepeatableGroups = groups.ToList()
                };
            },
            new { FormCode = formCode, CurrentUserId = _currentUser.UserId },
            cancellationToken);
    }

    public Task<FormPublishedSchemaDto?> GetPublishedSchemaAsync(string formCode, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureMultipleAsync<FormPublishedSchemaDto?>(
            "sp_System_Form_GetPublishedSchema",
            async reader =>
            {
                var version = await reader.ReadFirstOrDefaultAsync<FormVersionDto>();
                if (version is null) return null;

                var fields = await reader.ReadListAsync<FormFieldDto>();
                var placements = await reader.ReadListAsync<FormFieldPlacementDto>();
                var groups = await reader.ReadListAsync<FormRepeatableGroupDto>();
                var columns = await reader.ReadListAsync<FormRepeatableColumnDto>();

                var columnsByGroup = columns.GroupBy(c => c.GroupCode ?? string.Empty).ToDictionary(g => g.Key, g => g.ToList());
                foreach (var grp in groups)
                {
                    if (columnsByGroup.TryGetValue(grp.GroupCode, out var cols))
                    {
                        grp.Columns = cols;
                    }
                }

                return new FormPublishedSchemaDto
                {
                    Version = version,
                    Fields = fields.ToList(),
                    DrawerPlacements = placements.ToList(),
                    RepeatableGroups = groups.ToList()
                };
            },
            new { FormCode = formCode, CurrentUserId = _currentUser.UserId },
            cancellationToken);
    }

    public Task<FormGridPublishedSchemaDto?> GetGridPublishedSchemaAsync(string formCode, string gridKey, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureMultipleAsync<FormGridPublishedSchemaDto?>(
            "sp_System_Form_GetGridPublishedSchema",
            async reader =>
            {
                var version = await reader.ReadFirstOrDefaultAsync<FormVersionDto>();
                if (version is null) return null;

                var columns = await reader.ReadListAsync<FormGridColumnDto>();
                var summaries = await reader.ReadListAsync<FormGridRepeatableSummaryDto>();

                return new FormGridPublishedSchemaDto
                {
                    Version = version,
                    GridKey = gridKey,
                    Columns = columns.ToList(),
                    RepeatableSummaryColumns = summaries.ToList()
                };
            },
            new { FormCode = formCode, GridKey = gridKey, CurrentUserId = _currentUser.UserId },
            cancellationToken);
    }

    public Task<IReadOnlyList<FormFieldValueDto>> GetFieldValuesByRecordAsync(string formTargetType, Guid recordId, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureListAsync<FormFieldValueDto>(
            "sp_System_Form_FieldValue_GetByRecord",
            new
            {
                FormTargetType = formTargetType,
                RecordId = recordId,
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken);
    }

    public Task<IReadOnlyList<BulkRecordFieldValueDto>> GetFieldValuesByRecordsAsync(string formTargetType, IEnumerable<Guid> recordIds, CancellationToken cancellationToken = default)
    {
        var idList = recordIds.Distinct().ToList();
        if (idList.Count == 0) return Task.FromResult<IReadOnlyList<BulkRecordFieldValueDto>>(Array.Empty<BulkRecordFieldValueDto>());

        var idString = string.Join(",", idList);
        return _spExecutor.ExecuteStoredProcedureListAsync<BulkRecordFieldValueDto>(
            "sp_System_Form_FieldValue_GetByRecords",
            new
            {
                FormTargetType = formTargetType,
                RecordIds = idString,
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken);
    }

    public Task<FormRepeatableGroupDto?> GetCollectionPublishedSchemaAsync(string formCode, string groupCode, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureMultipleAsync<FormRepeatableGroupDto?>(
            "sp_System_Form_Collection_GetPublishedSchema",
            async reader =>
            {
                var group = await reader.ReadFirstOrDefaultAsync<FormRepeatableGroupDto>();
                if (group is null) return null;

                var columns = await reader.ReadListAsync<FormRepeatableColumnDto>();
                group.Columns = columns.ToList();
                return group;
            },
            new { FormCode = formCode, GroupCode = groupCode, CurrentUserId = _currentUser.UserId },
            cancellationToken);
    }

    public Task<IReadOnlyList<CustomCollectionRowDto>> GetCustomCollectionRowsAsync(string formTargetType, Guid recordId, string groupCode, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureMultipleAsync<IReadOnlyList<CustomCollectionRowDto>>(
            "sp_System_Form_CustomCollection_GetRowsByTarget",
            async reader =>
            {
                var rows = await reader.ReadListAsync<CustomCollectionRowHeader>();
                var cells = await reader.ReadListAsync<CustomCollectionCellValueDto>();

                var cellsByRow = cells.GroupBy(c => c.RowId).ToDictionary(g => g.Key, g => g.ToList());
                var result = new List<CustomCollectionRowDto>();

                foreach (var r in rows)
                {
                    var rowDto = new CustomCollectionRowDto
                    {
                        RowId = r.RowId,
                        RecordId = r.RecordId,
                        GroupCode = r.GroupCode,
                        RowOrder = r.RowOrder,
                        RowVersion = r.RowVersion
                    };

                    if (cellsByRow.TryGetValue(r.RowId, out var rowCells))
                    {
                        foreach (var cell in rowCells)
                        {
                            object? val = cell.SelectedItemId.HasValue
                                ? cell.SelectedItemId.Value
                                : (object?)cell.StringValue ?? (object?)cell.DecimalValue ?? (object?)cell.DateValue ?? (object?)cell.BoolValue;
                            rowDto.CellValues[cell.ColumnCode] = val;
                        }
                    }

                    result.Add(rowDto);
                }

                return result;
            },
            new
            {
                FormTargetType = formTargetType,
                RecordId = recordId,
                GroupCode = groupCode,
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken);
    }

    public Task<IReadOnlyList<CollectionSummaryDto>> GetCollectionSummariesAsync(string formTargetType, IEnumerable<Guid> recordIds, string groupCode, CancellationToken cancellationToken = default)
    {
        var idList = recordIds.Distinct().ToList();
        if (idList.Count == 0) return Task.FromResult<IReadOnlyList<CollectionSummaryDto>>(Array.Empty<CollectionSummaryDto>());

        var idString = string.Join(",", idList);
        return _spExecutor.ExecuteStoredProcedureListAsync<CollectionSummaryDto>(
            "sp_System_Form_Collection_GetSummariesByRecords",
            new
            {
                FormTargetType = formTargetType,
                RecordIds = idString,
                GroupCode = groupCode,
                CurrentUserId = _currentUser.UserId
            },
            cancellationToken);
    }

    private sealed class CustomCollectionRowHeader
    {
        public Guid RowId { get; set; }
        public Guid RecordId { get; set; }
        public string GroupCode { get; set; } = string.Empty;
        public int RowOrder { get; set; }
        public byte[] RowVersion { get; set; } = [];
    }
}
