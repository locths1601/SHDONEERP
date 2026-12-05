using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.System;

public class FormDefinition
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid FeatureId { get; private set; }
    public string FormCode { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string TargetType { get; private set; } = string.Empty;
    public string Status { get; private set; } = "ACTIVE";
    public byte[] RowVersion { get; private set; } = [];
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }

    public ICollection<FormSection> Sections { get; private set; } = new List<FormSection>();
    public ICollection<FormVersion> Versions { get; private set; } = new List<FormVersion>();

    private FormDefinition() { }

    public FormDefinition(Guid featureId, string formCode, string name, string targetType)
    {
        if (string.IsNullOrWhiteSpace(formCode))
            throw new BusinessRuleViolationException("INVALID_FORM_CODE", "Mã biểu mẫu không được để trống.");
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("INVALID_FORM_NAME", "Tên biểu mẫu không được để trống.");

        FeatureId = featureId;
        FormCode = formCode.Trim().ToUpperInvariant();
        Name = name.Trim();
        TargetType = targetType.Trim().ToUpperInvariant();
        Status = "ACTIVE";
    }

    public void UpdateName(string name)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("INVALID_FORM_NAME", "Tên biểu mẫu không được để trống.");
        Name = name.Trim();
        UpdatedAtUtc = DateTime.UtcNow;
    }
}

public class FormSection
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid FormDefinitionId { get; private set; }
    public string SectionKey { get; private set; } = string.Empty;
    public string TabKey { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public int DisplayOrder { get; private set; }
    public bool IsConfigurable { get; private set; } = true;
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    public FormDefinition FormDefinition { get; private set; } = null!;

    private FormSection() { }

    public FormSection(Guid formDefinitionId, string sectionKey, string tabKey, string name, int displayOrder = 0)
    {
        FormDefinitionId = formDefinitionId;
        SectionKey = sectionKey.Trim().ToUpperInvariant();
        TabKey = tabKey.Trim().ToUpperInvariant();
        Name = name.Trim();
        DisplayOrder = displayOrder;
        IsConfigurable = true;
    }
}

public class FormVersion
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid FormDefinitionId { get; private set; }
    public int VersionNo { get; private set; }
    public string State { get; private set; } = "DRAFT"; // DRAFT, PUBLISHED, ARCHIVED
    public DateTime? PublishedAtUtc { get; private set; }
    public string? PublishedBy { get; private set; }
    public byte[] RowVersion { get; private set; } = [];
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    public FormDefinition FormDefinition { get; private set; } = null!;
    public ICollection<FormField> Fields { get; private set; } = new List<FormField>();
    public ICollection<FormFieldPlacement> Placements { get; private set; } = new List<FormFieldPlacement>();
    public ICollection<FormRepeatableGroup> RepeatableGroups { get; private set; } = new List<FormRepeatableGroup>();

    private FormVersion() { }

    public FormVersion(Guid formDefinitionId, int versionNo, string state = "DRAFT")
    {
        FormDefinitionId = formDefinitionId;
        VersionNo = versionNo;
        State = state.Trim().ToUpperInvariant();
    }

    public void Publish(string? publishedBy = null)
    {
        State = "PUBLISHED";
        PublishedAtUtc = DateTime.UtcNow;
        PublishedBy = publishedBy;
    }

    public void Archive()
    {
        State = "ARCHIVED";
    }
}

public class FormField
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid FormVersionId { get; private set; }
    public string FieldCode { get; private set; } = string.Empty;
    public string SectionKey { get; private set; } = string.Empty;
    public string Label { get; private set; } = string.Empty;
    public string ControlType { get; private set; } = "TEXT";
    public string BindingMode { get; private set; } = "DYNAMIC_VALUE"; // DYNAMIC_VALUE, EXISTING_FIELD
    public string? BindingKey { get; private set; }
    public Guid? CatalogId { get; private set; }
    public bool Required { get; private set; }
    public bool ReadOnly { get; private set; }
    public bool Visible { get; private set; } = true;
    public int DisplayOrder { get; private set; }
    public string DataClassification { get; private set; } = "INTERNAL";
    public string? ValidationJson { get; private set; }
    public string? DefaultValue { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    public FormVersion FormVersion { get; private set; } = null!;

    private FormField() { }

    public FormField(
        Guid formVersionId,
        string fieldCode,
        string sectionKey,
        string label,
        string controlType,
        string bindingMode = "DYNAMIC_VALUE",
        string? bindingKey = null,
        Guid? catalogId = null,
        bool required = false,
        bool readOnly = false,
        bool visible = true,
        int displayOrder = 0,
        string dataClassification = "INTERNAL",
        string? validationJson = null,
        string? defaultValue = null)
    {
        FormVersionId = formVersionId;
        FieldCode = fieldCode.Trim().ToLowerInvariant();
        SectionKey = sectionKey.Trim().ToUpperInvariant();
        Label = label.Trim();
        ControlType = controlType.Trim().ToUpperInvariant();
        BindingMode = bindingMode.Trim().ToUpperInvariant();
        BindingKey = bindingKey?.Trim();
        CatalogId = catalogId;
        Required = required;
        ReadOnly = readOnly;
        Visible = visible;
        DisplayOrder = displayOrder;
        DataClassification = dataClassification.Trim().ToUpperInvariant();
        ValidationJson = validationJson;
        DefaultValue = defaultValue;
    }
}

public class FormFieldPlacement
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid FormVersionId { get; private set; }
    public string FieldCode { get; private set; } = string.Empty;
    public string Surface { get; private set; } = "DRAWER"; // DRAWER, QUICK_ENTRY_GRID
    public string? GridKey { get; private set; }
    public string? TabKey { get; private set; }
    public string? SectionKey { get; private set; }
    public int ColumnOrder { get; private set; }
    public bool DefaultVisible { get; private set; } = true;
    public bool GridEditable { get; private set; } = true;
    public int Width { get; private set; } = 150;
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    public FormVersion FormVersion { get; private set; } = null!;

    private FormFieldPlacement() { }

    public FormFieldPlacement(
        Guid formVersionId,
        string fieldCode,
        string surface,
        string? gridKey = null,
        string? tabKey = null,
        string? sectionKey = null,
        int columnOrder = 0,
        bool defaultVisible = true,
        bool gridEditable = true,
        int width = 150)
    {
        FormVersionId = formVersionId;
        FieldCode = fieldCode.Trim().ToLowerInvariant();
        Surface = surface.Trim().ToUpperInvariant();
        GridKey = gridKey?.Trim().ToUpperInvariant();
        TabKey = tabKey?.Trim().ToUpperInvariant();
        SectionKey = sectionKey?.Trim().ToUpperInvariant();
        ColumnOrder = columnOrder;
        DefaultVisible = defaultVisible;
        GridEditable = gridEditable;
        Width = width > 0 ? width : 150;
    }
}

public class FormFieldValue
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public string FormTargetType { get; private set; } = string.Empty;
    public Guid RecordId { get; private set; }
    public string FieldCode { get; private set; } = string.Empty;
    public string? ScopeContext { get; private set; }
    public string? StringValue { get; private set; }
    public decimal? DecimalValue { get; private set; }
    public DateTime? DateValue { get; private set; }
    public bool? BoolValue { get; private set; }
    public Guid? SelectedItemId { get; private set; }
    public byte[] RowVersion { get; private set; } = [];
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }

    public ICollection<FormFieldSelectedItem> SelectedItems { get; private set; } = new List<FormFieldSelectedItem>();

    private FormFieldValue() { }

    public FormFieldValue(string formTargetType, Guid recordId, string fieldCode, string? scopeContext = null)
    {
        FormTargetType = formTargetType.Trim().ToUpperInvariant();
        RecordId = recordId;
        FieldCode = fieldCode.Trim().ToLowerInvariant();
        ScopeContext = scopeContext?.Trim();
    }

    public void SetValue(
        string? stringVal,
        decimal? decimalVal,
        DateTime? dateVal,
        bool? boolVal,
        Guid? selectedItemId)
    {
        StringValue = stringVal;
        DecimalValue = decimalVal;
        DateValue = dateVal;
        BoolValue = boolVal;
        SelectedItemId = selectedItemId;
        UpdatedAtUtc = DateTime.UtcNow;
    }
}

public class FormFieldSelectedItem
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid FieldValueId { get; private set; }
    public Guid ItemId { get; private set; }
    public int DisplayOrder { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    public FormFieldValue FieldValue { get; private set; } = null!;

    private FormFieldSelectedItem() { }

    public FormFieldSelectedItem(Guid fieldValueId, Guid itemId, int displayOrder = 0)
    {
        FieldValueId = fieldValueId;
        ItemId = itemId;
        DisplayOrder = displayOrder;
    }
}

public class FormRepeatableGroup
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid FormVersionId { get; private set; }
    public string GroupCode { get; private set; } = string.Empty;
    public string Label { get; private set; } = string.Empty;
    public string ComponentType { get; private set; } = "REPEATABLE_GRID";
    public string BindingMode { get; private set; } = "CUSTOM_COLLECTION"; // BUSINESS_COLLECTION, CUSTOM_COLLECTION
    public string? BindingKey { get; private set; }
    public string DrawerTabKey { get; private set; } = string.Empty;
    public string DrawerSectionKey { get; private set; } = string.Empty;
    public string? QuickEntryGridKey { get; private set; }
    public string QuickEntryMode { get; private set; } = "SUMMARY_EDITOR";
    public string? QuickEntrySummaryLabel { get; private set; }
    public int MaxRows { get; private set; } = 50;
    public int DisplayOrder { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    public FormVersion FormVersion { get; private set; } = null!;
    public ICollection<FormRepeatableColumn> Columns { get; private set; } = new List<FormRepeatableColumn>();

    private FormRepeatableGroup() { }

    public FormRepeatableGroup(
        Guid formVersionId,
        string groupCode,
        string label,
        string bindingMode,
        string drawerTabKey,
        string drawerSectionKey,
        string? bindingKey = null,
        string? quickEntryGridKey = null,
        string quickEntryMode = "SUMMARY_EDITOR",
        string? quickEntrySummaryLabel = null,
        int maxRows = 50,
        int displayOrder = 0)
    {
        FormVersionId = formVersionId;
        GroupCode = groupCode.Trim().ToUpperInvariant();
        Label = label.Trim();
        ComponentType = "REPEATABLE_GRID";
        BindingMode = bindingMode.Trim().ToUpperInvariant();
        BindingKey = bindingKey?.Trim();
        DrawerTabKey = drawerTabKey.Trim().ToUpperInvariant();
        DrawerSectionKey = drawerSectionKey.Trim().ToUpperInvariant();
        QuickEntryGridKey = quickEntryGridKey?.Trim().ToUpperInvariant();
        QuickEntryMode = quickEntryMode.Trim().ToUpperInvariant();
        QuickEntrySummaryLabel = quickEntrySummaryLabel?.Trim();
        MaxRows = maxRows > 0 ? maxRows : 50;
        DisplayOrder = displayOrder;
    }
}

public class FormRepeatableColumn
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid GroupId { get; private set; }
    public string ColumnCode { get; private set; } = string.Empty;
    public string Label { get; private set; } = string.Empty;
    public string ColumnType { get; private set; } = "TEXT";
    public Guid? CatalogId { get; private set; }
    public bool Required { get; private set; }
    public bool ReadOnly { get; private set; }
    public int DisplayOrder { get; private set; }
    public int Width { get; private set; } = 150;
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    public FormRepeatableGroup Group { get; private set; } = null!;

    private FormRepeatableColumn() { }

    public FormRepeatableColumn(
        Guid groupId,
        string columnCode,
        string label,
        string columnType,
        Guid? catalogId = null,
        bool required = false,
        bool readOnly = false,
        int displayOrder = 0,
        int width = 150)
    {
        GroupId = groupId;
        ColumnCode = columnCode.Trim().ToLowerInvariant();
        Label = label.Trim();
        ColumnType = columnType.Trim().ToUpperInvariant();
        CatalogId = catalogId;
        Required = required;
        ReadOnly = readOnly;
        DisplayOrder = displayOrder;
        Width = width > 0 ? width : 150;
    }
}

public class FormCollectionRow
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public string FormTargetType { get; private set; } = string.Empty;
    public Guid RecordId { get; private set; }
    public string GroupCode { get; private set; } = string.Empty;
    public int RowOrder { get; private set; }
    public bool IsActive { get; private set; } = true;
    public byte[] RowVersion { get; private set; } = [];
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }

    public ICollection<FormCollectionCellValue> CellValues { get; private set; } = new List<FormCollectionCellValue>();

    private FormCollectionRow() { }

    public FormCollectionRow(string formTargetType, Guid recordId, string groupCode, int rowOrder = 0)
    {
        FormTargetType = formTargetType.Trim().ToUpperInvariant();
        RecordId = recordId;
        GroupCode = groupCode.Trim().ToUpperInvariant();
        RowOrder = rowOrder;
        IsActive = true;
    }

    public void UpdateOrder(int rowOrder)
    {
        RowOrder = rowOrder;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public void Deactivate()
    {
        IsActive = false;
        UpdatedAtUtc = DateTime.UtcNow;
    }
}

public class FormCollectionCellValue
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid RowId { get; private set; }
    public string ColumnCode { get; private set; } = string.Empty;
    public string? StringValue { get; private set; }
    public decimal? DecimalValue { get; private set; }
    public DateTime? DateValue { get; private set; }
    public bool? BoolValue { get; private set; }
    public Guid? SelectedItemId { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }

    public FormCollectionRow Row { get; private set; } = null!;

    private FormCollectionCellValue() { }

    public FormCollectionCellValue(
        Guid rowId,
        string columnCode,
        string? stringVal = null,
        decimal? decimalVal = null,
        DateTime? dateVal = null,
        bool? boolVal = null,
        Guid? selectedItemId = null)
    {
        RowId = rowId;
        ColumnCode = columnCode.Trim().ToLowerInvariant();
        StringValue = stringVal;
        DecimalValue = decimalVal;
        DateValue = dateVal;
        BoolValue = boolVal;
        SelectedItemId = selectedItemId;
    }

    public void SetValue(
        string? stringVal,
        decimal? decimalVal,
        DateTime? dateVal,
        bool? boolVal,
        Guid? selectedItemId)
    {
        StringValue = stringVal;
        DecimalValue = decimalVal;
        DateValue = dateVal;
        BoolValue = boolVal;
        SelectedItemId = selectedItemId;
        UpdatedAtUtc = DateTime.UtcNow;
    }
}
