export interface ConfigurableScreen {
  featureId: string;
  featureCode: string;
  featureName: string;
  featureDescription?: string;
  routePath?: string;
  moduleCode: string;
  moduleName: string;
  formDefinitionId?: string;
  formCode?: string;
  formName?: string;
  targetType?: string;
  formStatus?: string;
  publishedVersionNo?: number;
  publishedAtUtc?: string;
  publishedBy?: string;
}

export interface FormSection {
  sectionId: string;
  sectionKey: string;
  tabKey: string;
  name: string;
  displayOrder: number;
  isConfigurable: boolean;
}

export interface FormDefinitionDetail {
  formDefinitionId: string;
  formCode: string;
  formName: string;
  targetType: string;
  status: string;
  rowVersion: string;
  featureCode: string;
  featureName: string;
  routePath?: string;
  moduleCode: string;
  moduleName: string;
  publishedVersionNo?: number;
  draftVersionNo?: number;
  sections: FormSection[];
}

export interface FormVersion {
  versionId: string;
  formDefinitionId: string;
  versionNo: number;
  state: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  publishedAtUtc?: string;
  publishedBy?: string;
  rowVersion: string;
  createdAtUtc: string;
}

export interface FormField {
  fieldId?: string;
  fieldCode: string;
  sectionKey: string;
  label: string;
  controlType: 'TEXT' | 'TEXTAREA' | 'NUMBER' | 'DATE' | 'BOOLEAN' | 'SELECT' | 'RADIO' | 'MULTISELECT';
  bindingMode: 'DYNAMIC_VALUE' | 'EXISTING_FIELD';
  bindingKey?: string | null;
  catalogId?: string | null;
  catalogCode?: string | null;
  catalogName?: string | null;
  catalogIsActive?: boolean;
  required: boolean;
  readOnly: boolean;
  visible: boolean;
  displayOrder: number;
  dataClassification: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED';
  validationJson?: string | null;
  defaultValue?: string | null;
}

export interface FormFieldPlacement {
  placementId?: string;
  fieldCode: string;
  surface: 'DRAWER' | 'QUICK_ENTRY_GRID';
  gridKey?: string | null;
  tabKey?: string | null;
  sectionKey?: string | null;
  columnOrder: number;
  defaultVisible: boolean;
  gridEditable: boolean;
  width: number;
}

export interface FormRepeatableColumn {
  columnId?: string;
  groupCode?: string;
  columnCode: string;
  label: string;
  columnType: 'TEXT' | 'NUMBER' | 'DATE' | 'BOOLEAN' | 'SELECT';
  catalogId?: string | null;
  catalogCode?: string | null;
  catalogName?: string | null;
  catalogIsActive?: boolean;
  required: boolean;
  readOnly: boolean;
  displayOrder: number;
  width: number;
}

export interface FormRepeatableGroup {
  groupId?: string;
  groupCode: string;
  label: string;
  componentType: 'REPEATABLE_GRID';
  bindingMode: 'BUSINESS_COLLECTION' | 'CUSTOM_COLLECTION';
  bindingKey?: string | null;
  drawerTabKey: string;
  drawerSectionKey: string;
  quickEntryGridKey?: string | null;
  quickEntryMode: 'SUMMARY_EDITOR' | 'NONE';
  quickEntrySummaryLabel?: string | null;
  maxRows: number;
  displayOrder: number;
  columns: FormRepeatableColumn[];
}

export interface FormFieldDraftInput {
  fieldCode: string;
  sectionKey: string;
  label: string;
  controlType: 'TEXT' | 'TEXTAREA' | 'NUMBER' | 'DATE' | 'BOOLEAN' | 'SELECT' | 'RADIO' | 'MULTISELECT';
  bindingMode: 'DYNAMIC_VALUE' | 'EXISTING_FIELD';
  bindingKey?: string | null;
  catalogId?: string | null;
  catalogCode?: string | null;
  catalogName?: string | null;
  catalogIsActive?: boolean;
  required: boolean;
  readOnly: boolean;
  visible: boolean;
  displayOrder: number;
  dataClassification: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED';
  validationJson?: string | null;
  defaultValue?: string | null;
}

export interface FormFieldPlacementDraftInput {
  fieldCode: string;
  surface: 'DRAWER' | 'QUICK_ENTRY_GRID';
  gridKey?: string | null;
  tabKey?: string | null;
  sectionKey?: string | null;
  columnOrder: number;
  defaultVisible: boolean;
  gridEditable: boolean;
  width: number;
}

export interface FormRepeatableColumnDraftInput {
  columnCode: string;
  label: string;
  columnType: 'TEXT' | 'NUMBER' | 'DATE' | 'BOOLEAN' | 'SELECT';
  catalogId?: string | null;
  catalogCode?: string | null;
  catalogName?: string | null;
  catalogIsActive?: boolean;
  required: boolean;
  readOnly: boolean;
  displayOrder: number;
  width: number;
}

export interface FormRepeatableGroupDraftInput {
  groupCode: string;
  label: string;
  componentType: 'REPEATABLE_GRID';
  bindingMode: 'BUSINESS_COLLECTION' | 'CUSTOM_COLLECTION';
  bindingKey?: string | null;
  drawerTabKey: string;
  drawerSectionKey: string;
  quickEntryGridKey?: string | null;
  quickEntryMode: 'SUMMARY_EDITOR' | 'NONE';
  quickEntrySummaryLabel?: string | null;
  maxRows: number;
  displayOrder: number;
  columns: FormRepeatableColumnDraftInput[];
}

export interface FormDraftDetails {
  version: FormVersion;
  fields: FormField[];
  placements: FormFieldPlacement[];
  repeatableGroups: FormRepeatableGroup[];
}

export interface FormPublishedSchema {
  version: FormVersion;
  fields: FormField[];
  drawerPlacements: FormFieldPlacement[];
  repeatableGroups: FormRepeatableGroup[];
}

export interface FormGridColumn {
  fieldCode: string;
  label: string;
  dataType: string;
  bindingMode: string;
  bindingKey?: string | null;
  catalogId?: string | null;
  catalogCode?: string | null;
  catalogName?: string | null;
  catalogIsActive?: boolean;
  required: boolean;
  readOnly: boolean;
  columnOrder: number;
  defaultVisible: boolean;
  editable: boolean;
  width: number;
}

export interface FormGridRepeatableSummary {
  groupCode: string;
  label: string;
  bindingMode: string;
  bindingKey?: string | null;
  quickEntryMode: string;
  summaryLabel: string;
  displayOrder: number;
}

export interface FormGridPublishedSchema {
  version: FormVersion;
  gridKey: string;
  columns: FormGridColumn[];
  repeatableSummaryColumns: FormGridRepeatableSummary[];
}

export interface FormFieldValue {
  fieldCode: string;
  stringValue?: string | null;
  decimalValue?: number | null;
  dateValue?: string | null;
  boolValue?: boolean | null;
  selectedItemId?: string | null;
  selectedItemCode?: string | null;
  selectedItemName?: string | null;
  multiSelectedItemsJson?: string | null;
}

export interface BulkRecordFieldValue {
  recordId: string;
  fieldCode: string;
  stringValue?: string | null;
  decimalValue?: number | null;
  dateValue?: string | null;
  boolValue?: boolean | null;
  selectedItemId?: string | null;
  selectedItemCode?: string | null;
  selectedItemName?: string | null;
}

export interface CustomCollectionRow {
  rowId: string;
  recordId: string;
  groupCode: string;
  rowOrder: number;
  rowVersion: string;
  cellValues: Record<string, any>;
}

export interface CollectionSummary {
  recordId: string;
  itemCount: number;
}
