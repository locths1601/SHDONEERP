namespace ShdOneErp.Application.Modules.SystemForms.DTOs;

public class ConfigurableScreenDto
{
    public Guid FeatureId { get; set; }
    public string FeatureCode { get; set; } = string.Empty;
    public string FeatureName { get; set; } = string.Empty;
    public string? FeatureDescription { get; set; }
    public string? RoutePath { get; set; }
    public string ModuleCode { get; set; } = string.Empty;
    public string ModuleName { get; set; } = string.Empty;
    public Guid? FormDefinitionId { get; set; }
    public string? FormCode { get; set; }
    public string? FormName { get; set; }
    public string? TargetType { get; set; }
    public string? FormStatus { get; set; }
    public int? PublishedVersionNo { get; set; }
    public DateTime? PublishedAtUtc { get; set; }
    public string? PublishedBy { get; set; }
}

public class FormSectionDto
{
    public Guid SectionId { get; set; }
    public string SectionKey { get; set; } = string.Empty;
    public string TabKey { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public int DisplayOrder { get; set; }
    public bool IsConfigurable { get; set; } = true;
}

public class FormDefinitionDetailDto
{
    public Guid FormDefinitionId { get; set; }
    public string FormCode { get; set; } = string.Empty;
    public string FormName { get; set; } = string.Empty;
    public string TargetType { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public byte[] RowVersion { get; set; } = [];
    public string FeatureCode { get; set; } = string.Empty;
    public string FeatureName { get; set; } = string.Empty;
    public string? RoutePath { get; set; }
    public string ModuleCode { get; set; } = string.Empty;
    public string ModuleName { get; set; } = string.Empty;
    public int? PublishedVersionNo { get; set; }
    public int? DraftVersionNo { get; set; }
    public List<FormSectionDto> Sections { get; set; } = new();
}

public class FormVersionDto
{
    public Guid VersionId { get; set; }
    public Guid FormDefinitionId { get; set; }
    public int VersionNo { get; set; }
    public string State { get; set; } = string.Empty;
    public DateTime? PublishedAtUtc { get; set; }
    public string? PublishedBy { get; set; }
    public byte[] RowVersion { get; set; } = [];
    public DateTime CreatedAtUtc { get; set; }
}

public class FormFieldDto
{
    public Guid FieldId { get; set; }
    public string FieldCode { get; set; } = string.Empty;
    public string SectionKey { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string ControlType { get; set; } = "TEXT";
    public string BindingMode { get; set; } = "DYNAMIC_VALUE";
    public string? BindingKey { get; set; }
    public Guid? CatalogId { get; set; }
    public string? CatalogCode { get; set; }
    public string? CatalogName { get; set; }
    public bool? CatalogIsActive { get; set; }
    public bool Required { get; set; }
    public bool ReadOnly { get; set; }
    public bool Visible { get; set; } = true;
    public int DisplayOrder { get; set; }
    public string DataClassification { get; set; } = "INTERNAL";
    public string? ValidationJson { get; set; }
    public string? DefaultValue { get; set; }
}

public class FormFieldPlacementDto
{
    public Guid PlacementId { get; set; }
    public string FieldCode { get; set; } = string.Empty;
    public string Surface { get; set; } = "DRAWER"; // DRAWER, QUICK_ENTRY_GRID, RECORD_PAGE, KANBAN_CARD, STAGE_POPUP (xem FormSurfaces)
    public string? GridKey { get; set; }
    public string? TabKey { get; set; }
    public string? SectionKey { get; set; }
    public int ColumnOrder { get; set; }
    public bool DefaultVisible { get; set; } = true;
    public bool GridEditable { get; set; } = true;
    public int Width { get; set; } = 150;
}

public class FormRepeatableColumnDto
{
    public Guid ColumnId { get; set; }
    public string? GroupCode { get; set; }
    public string ColumnCode { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string ColumnType { get; set; } = "TEXT";
    public Guid? CatalogId { get; set; }
    public string? CatalogCode { get; set; }
    public string? CatalogName { get; set; }
    public bool? CatalogIsActive { get; set; }
    public bool Required { get; set; }
    public bool ReadOnly { get; set; }
    public int DisplayOrder { get; set; }
    public int Width { get; set; } = 150;
}

public class FormRepeatableGroupDto
{
    public Guid GroupId { get; set; }
    public string GroupCode { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string ComponentType { get; set; } = "REPEATABLE_GRID";
    public string BindingMode { get; set; } = "CUSTOM_COLLECTION";
    public string? BindingKey { get; set; }
    public string DrawerTabKey { get; set; } = string.Empty;
    public string DrawerSectionKey { get; set; } = string.Empty;
    public string? QuickEntryGridKey { get; set; }
    public string QuickEntryMode { get; set; } = "SUMMARY_EDITOR";
    public string? QuickEntrySummaryLabel { get; set; }
    public int MaxRows { get; set; } = 50;
    public int DisplayOrder { get; set; }
    public List<FormRepeatableColumnDto> Columns { get; set; } = new();
}

public class FormDraftDetailsDto
{
    public FormVersionDto Version { get; set; } = new();
    public List<FormFieldDto> Fields { get; set; } = new();
    public List<FormFieldPlacementDto> Placements { get; set; } = new();
    public List<FormRepeatableGroupDto> RepeatableGroups { get; set; } = new();
}

public class FormPublishedSchemaDto
{
    public FormVersionDto Version { get; set; } = new();
    public List<FormFieldDto> Fields { get; set; } = new();
    public List<FormFieldPlacementDto> DrawerPlacements { get; set; } = new();
    public List<FormRepeatableGroupDto> RepeatableGroups { get; set; } = new();
}

public class FormGridColumnDto
{
    public string FieldCode { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string DataType { get; set; } = "TEXT";
    public string BindingMode { get; set; } = "DYNAMIC_VALUE";
    public string? BindingKey { get; set; }
    public Guid? CatalogId { get; set; }
    public string? CatalogCode { get; set; }
    public string? CatalogName { get; set; }
    public bool? CatalogIsActive { get; set; }
    public bool Required { get; set; }
    public bool ReadOnly { get; set; }
    public int ColumnOrder { get; set; }
    public bool DefaultVisible { get; set; } = true;
    public bool Editable { get; set; } = true;
    public int Width { get; set; } = 150;
}

public class FormGridRepeatableSummaryDto
{
    public string GroupCode { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string BindingMode { get; set; } = "BUSINESS_COLLECTION";
    public string? BindingKey { get; set; }
    public string QuickEntryMode { get; set; } = "SUMMARY_EDITOR";
    public string SummaryLabel { get; set; } = string.Empty;
    public int DisplayOrder { get; set; }
}

public class FormGridPublishedSchemaDto
{
    public FormVersionDto Version { get; set; } = new();
    public string GridKey { get; set; } = string.Empty;
    public List<FormGridColumnDto> Columns { get; set; } = new();
    public List<FormGridRepeatableSummaryDto> RepeatableSummaryColumns { get; set; } = new();
}

public class FormFieldValueDto
{
    public string FieldCode { get; set; } = string.Empty;
    public string? StringValue { get; set; }
    public decimal? DecimalValue { get; set; }
    public DateTime? DateValue { get; set; }
    public bool? BoolValue { get; set; }
    public Guid? SelectedItemId { get; set; }
    public string? SelectedItemCode { get; set; }
    public string? SelectedItemName { get; set; }
    public string? MultiSelectedItemsJson { get; set; }
}

public class BulkRecordFieldValueDto
{
    public Guid RecordId { get; set; }
    public string FieldCode { get; set; } = string.Empty;
    public string? StringValue { get; set; }
    public decimal? DecimalValue { get; set; }
    public DateTime? DateValue { get; set; }
    public bool? BoolValue { get; set; }
    public Guid? SelectedItemId { get; set; }
    public string? SelectedItemCode { get; set; }
    public string? SelectedItemName { get; set; }
}

public class CustomCollectionCellValueDto
{
    public Guid RowId { get; set; }
    public string ColumnCode { get; set; } = string.Empty;
    public string? StringValue { get; set; }
    public decimal? DecimalValue { get; set; }
    public DateTime? DateValue { get; set; }
    public bool? BoolValue { get; set; }
    public Guid? SelectedItemId { get; set; }
    public string? SelectedItemCode { get; set; }
    public string? SelectedItemName { get; set; }
}

public class CustomCollectionRowDto
{
    public Guid RowId { get; set; }
    public Guid RecordId { get; set; }
    public string GroupCode { get; set; } = string.Empty;
    public int RowOrder { get; set; }
    public byte[] RowVersion { get; set; } = [];
    public Dictionary<string, object?> CellValues { get; set; } = new();
}

public class CollectionSummaryDto
{
    public Guid RecordId { get; set; }
    public int ItemCount { get; set; }
}

// Request Models
public class CreateFormDefinitionRequest
{
    public Guid FeatureId { get; set; }
    public string FormCode { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string TargetType { get; set; } = string.Empty;
}

public class UpdateFormDraftRequest
{
    public List<FormFieldDraftInput> Fields { get; set; } = new();
    public List<FormFieldPlacementDraftInput> Placements { get; set; } = new();
    public List<FormRepeatableGroupDraftInput> RepeatableGroups { get; set; } = new();
}

public class FormFieldDraftInput
{
    public string FieldCode { get; set; } = string.Empty;
    public string SectionKey { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string ControlType { get; set; } = "TEXT";
    public string BindingMode { get; set; } = "DYNAMIC_VALUE";
    public string? BindingKey { get; set; }
    public Guid? CatalogId { get; set; }
    public bool Required { get; set; }
    public bool ReadOnly { get; set; }
    public bool Visible { get; set; } = true;
    public int DisplayOrder { get; set; }
    public string DataClassification { get; set; } = "INTERNAL";
    public string? ValidationJson { get; set; }
    public string? DefaultValue { get; set; }
}

public class FormFieldPlacementDraftInput
{
    public string FieldCode { get; set; } = string.Empty;
    public string Surface { get; set; } = "DRAWER"; // DRAWER, QUICK_ENTRY_GRID, RECORD_PAGE, KANBAN_CARD, STAGE_POPUP (xem FormSurfaces)
    public string? GridKey { get; set; }
    public string? TabKey { get; set; }
    public string? SectionKey { get; set; }
    public int ColumnOrder { get; set; }
    public bool DefaultVisible { get; set; } = true;
    public bool GridEditable { get; set; } = true;
    public int Width { get; set; } = 150;
}

public class FormRepeatableGroupDraftInput
{
    public string GroupCode { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string ComponentType { get; set; } = "REPEATABLE_GRID";
    public string BindingMode { get; set; } = "CUSTOM_COLLECTION";
    public string? BindingKey { get; set; }
    public string DrawerTabKey { get; set; } = string.Empty;
    public string DrawerSectionKey { get; set; } = string.Empty;
    public string? QuickEntryGridKey { get; set; }
    public string QuickEntryMode { get; set; } = "SUMMARY_EDITOR";
    public string? QuickEntrySummaryLabel { get; set; }
    public int MaxRows { get; set; } = 50;
    public int DisplayOrder { get; set; }
    public List<FormRepeatableColumnDraftInput> Columns { get; set; } = new();
}

public class FormRepeatableColumnDraftInput
{
    public string ColumnCode { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string ColumnType { get; set; } = "TEXT";
    public Guid? CatalogId { get; set; }
    public bool Required { get; set; }
    public bool ReadOnly { get; set; }
    public int DisplayOrder { get; set; }
    public int Width { get; set; } = 150;
}

public class SaveCustomFieldValuesRequest
{
    public Dictionary<string, object?> Values { get; set; } = new();
    public int? SchemaVersion { get; set; }
    public string? RowVersion { get; set; }
}

public class SaveCustomCollectionRowsRequest
{
    public List<CustomCollectionRowInput> Rows { get; set; } = new();
    public List<Guid>? RemovedRowIds { get; set; }
    public int? SchemaVersion { get; set; }
}

public class CustomCollectionRowInput
{
    public Guid? RowId { get; set; }
    public int RowOrder { get; set; }
    public Dictionary<string, object?> Values { get; set; } = new();
}

public class BulkQueryRecordsRequest
{
    public List<Guid> RecordIds { get; set; } = new();
}
