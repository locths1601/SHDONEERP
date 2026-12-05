import React from 'react';
import {
  FormField,
  FormFieldPlacement,
  FormRepeatableColumn,
  FormRepeatableGroup,
} from '../types/systemForms';
import { useFormPublishedSchema } from '../hooks/useSystemForms';
import { useItems } from '../../system-reference-data/hooks/useItems';
import { RepeatableSubGrid, type SubGridColumn } from './RepeatableSubGrid';
import { CustomSelect } from '../../../components/common/CustomSelect';
import { ShieldAlert, Sparkles } from 'lucide-react';

interface DynamicFieldRendererProps {
  formCode?: string;
  sectionKey: string;
  values: Record<string, any>;
  onChange: (fieldCode: string, value: any) => void;
  errors?: Record<string, string>;
  readOnly?: boolean;
  title?: string;
  showCardWrapper?: boolean;
}

interface SingleDynamicFieldProps {
  field: FormField;
  placement?: FormFieldPlacement;
  value: any;
  onChange: (val: any) => void;
  error?: string;
  readOnly?: boolean;
}

const CatalogSelectField: React.FC<{
  field: FormField;
  value: any;
  onChange: (val: any) => void;
  error?: string;
  readOnly?: boolean;
}> = ({ field, value, onChange, error, readOnly }) => {
  const catalogId = field.catalogId || '';
  const { data: itemsData, isLoading } = useItems(catalogId, {
    catalogId,
    page: 1,
    pageSize: 100,
    isActive: true,
  });

  const items = itemsData?.items || [];

  return (
    <div>
      <CustomSelect
        size="sm"
        ariaLabel={field.label}
        value={value || ''}
        disabled={readOnly || field.readOnly || isLoading}
        onChange={(v) => onChange(v)}
        placeholder={`-- Chọn ${field.label.toLowerCase()} --`}
        className={error ? '!border-red-300' : ''}
        options={[
          { value: '', label: `-- Chọn ${field.label.toLowerCase()} --` },
          ...items.map((item) => ({ value: item.code, label: `${item.name} (${item.code})` })),
        ]}
      />
      {isLoading && <span className="text-xs text-slate-400 mt-0.5">Đang tải danh mục...</span>}
    </div>
  );
};

/**
 * MULTISELECT / RADIO: hiển thị danh mục dạng chip bấm chọn (gọn, thấy hết lựa chọn, không cần mở dropdown).
 * MULTISELECT gửi mảng ItemId (backend chỉ nhận GUID); RADIO gửi Code giống SELECT.
 */
const CatalogChipField: React.FC<{
  field: FormField;
  value: any;
  onChange: (val: any) => void;
  error?: string;
  readOnly?: boolean;
  multiple: boolean;
}> = ({ field, value, onChange, error, readOnly, multiple }) => {
  const catalogId = field.catalogId || '';
  const { data: itemsData, isLoading } = useItems(catalogId, {
    catalogId,
    page: 1,
    pageSize: 100,
    isActive: true,
  });
  const items = itemsData?.items || [];
  const selected: string[] = multiple
    ? Array.isArray(value)
      ? value.map(String)
      : []
    : value
      ? [String(value)]
      : [];

  const toggle = (key: string) => {
    if (readOnly) return;
    if (multiple) {
      onChange(selected.includes(key) ? selected.filter((v) => v !== key) : [...selected, key]);
    } else {
      onChange(selected[0] === key ? null : key);
    }
  };

  if (isLoading) {
    return <p className="text-xs text-slate-400 py-2">Đang tải danh mục...</p>;
  }
  if (items.length === 0) {
    return <p className="text-xs text-slate-400 italic py-2">Danh mục chưa có giá trị.</p>;
  }

  return (
    <div
      role={multiple ? 'group' : 'radiogroup'}
      aria-label={field.label}
      className={`flex flex-wrap gap-1.5 rounded-lg ${error ? 'ring-1 ring-red-300 p-1' : ''}`}
    >
      {items.map((item) => {
        const key = multiple ? item.id : item.code;
        const isOn = selected.includes(key) || (!multiple && selected.includes(item.id));
        return (
          <button
            key={item.id}
            type="button"
            role={multiple ? 'checkbox' : 'radio'}
            aria-checked={isOn}
            disabled={readOnly}
            onClick={() => toggle(key)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
              isOn
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-400 hover:text-blue-700'
            } ${readOnly ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'}`}
          >
            {multiple && <span aria-hidden>{isOn ? '✓' : '+'}</span>}
            {item.name}
          </button>
        );
      })}
    </div>
  );
};

const SingleDynamicField: React.FC<SingleDynamicFieldProps> = ({
  field,
  value,
  onChange,
  error,
  readOnly,
}) => {
  const isFieldReadOnly = readOnly || field.readOnly;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
          {field.label}
          {field.required && <span className="text-red-500 font-bold">*</span>}
          {field.dataClassification === 'CONFIDENTIAL' && (
            <span
              className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200"
              title="Dữ liệu bảo mật nội bộ"
            >
              <ShieldAlert className="w-2.5 h-2.5 mr-0.5" />
              CONFIDENTIAL
            </span>
          )}
        </label>
        {field.defaultValue && !value && (
          <span className="text-[10px] text-slate-400">Mặc định: {field.defaultValue}</span>
        )}
      </div>

      {/* Render Control Types */}
      {field.controlType === 'TEXT' && (
        <input
          type="text"
          value={value ?? ''}
          readOnly={isFieldReadOnly}
          onChange={(e) => onChange(e.target.value)}
          placeholder={`Nhập ${field.label.toLowerCase()}...`}
          className={`w-full px-3 py-2 text-xs border rounded-lg transition-colors focus:outline-none focus:ring-2 ${
            error
              ? 'border-red-300 focus:ring-red-200 focus:border-red-500'
              : 'border-slate-300 focus:ring-blue-100 focus:border-blue-500'
          } ${isFieldReadOnly ? 'bg-slate-50 cursor-not-allowed text-slate-500' : 'bg-white text-slate-800'}`}
        />
      )}

      {field.controlType === 'TEXTAREA' && (
        <textarea
          rows={3}
          value={value ?? ''}
          readOnly={isFieldReadOnly}
          onChange={(e) => onChange(e.target.value)}
          placeholder={`Nhập ${field.label.toLowerCase()}...`}
          className={`w-full px-3 py-2 text-xs border rounded-lg transition-colors focus:outline-none focus:ring-2 ${
            error
              ? 'border-red-300 focus:ring-red-200 focus:border-red-500'
              : 'border-slate-300 focus:ring-blue-100 focus:border-blue-500'
          } ${isFieldReadOnly ? 'bg-slate-50 cursor-not-allowed text-slate-500' : 'bg-white text-slate-800'}`}
        />
      )}

      {field.controlType === 'NUMBER' && (
        <input
          type="number"
          step="any"
          value={value ?? ''}
          readOnly={isFieldReadOnly}
          onChange={(e) => {
            const v = e.target.value;
            onChange(v === '' ? null : Number(v));
          }}
          placeholder="0"
          className={`w-full px-3 py-2 text-xs border rounded-lg transition-colors focus:outline-none focus:ring-2 ${
            error
              ? 'border-red-300 focus:ring-red-200 focus:border-red-500'
              : 'border-slate-300 focus:ring-blue-100 focus:border-blue-500'
          } ${isFieldReadOnly ? 'bg-slate-50 cursor-not-allowed text-slate-500' : 'bg-white text-slate-800'}`}
        />
      )}

      {field.controlType === 'DATE' && (
        <input
          type="date"
          value={value ? String(value).substring(0, 10) : ''}
          readOnly={isFieldReadOnly}
          onChange={(e) => onChange(e.target.value || null)}
          className={`w-full px-3 py-2 text-xs border rounded-lg transition-colors focus:outline-none focus:ring-2 ${
            error
              ? 'border-red-300 focus:ring-red-200 focus:border-red-500'
              : 'border-slate-300 focus:ring-blue-100 focus:border-blue-500'
          } ${isFieldReadOnly ? 'bg-slate-50 cursor-not-allowed text-slate-500' : 'bg-white text-slate-800'}`}
        />
      )}

      {field.controlType === 'BOOLEAN' && (
        <label className="flex items-center gap-2 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={Boolean(value)}
            disabled={isFieldReadOnly}
            onChange={(e) => onChange(e.target.checked)}
            className="w-4 h-4 rounded text-blue-600 border-slate-300 focus:ring-blue-500 disabled:opacity-50"
          />
          <span className="text-xs text-slate-700 font-medium">Kích hoạt / Đồng ý</span>
        </label>
      )}

      {field.controlType === 'SELECT' && (
        <CatalogSelectField
          field={field}
          value={value}
          onChange={onChange}
          error={error}
          readOnly={isFieldReadOnly}
        />
      )}

      {(field.controlType === 'MULTISELECT' || field.controlType === 'RADIO') && (
        <CatalogChipField
          field={field}
          value={value}
          onChange={onChange}
          error={error}
          readOnly={isFieldReadOnly}
          multiple={field.controlType === 'MULTISELECT'}
        />
      )}

      {error && <p className="text-xs text-red-500 font-medium mt-0.5">{error}</p>}
    </div>
  );
};

const DEFAULT_CHANNEL_OPTIONS = [
  { label: 'Điện thoại / Gọi trực tiếp', value: 'Điện thoại' },
  { label: 'Zalo / Tin nhắn', value: 'Zalo' },
  { label: 'Email', value: 'Email' },
  { label: 'Gặp trực tiếp tại văn phòng', value: 'Trực tiếp' },
];

export function mapRepeatableColumnsToSubGrid(columns: FormRepeatableColumn[] = []): SubGridColumn[] {
  return [...columns]
    .filter((col) => col.catalogIsActive !== false)
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
    .map((col) => {
      const colTypeUpper = (col.columnType || 'TEXT').toUpperCase();
      let type: SubGridColumn['type'] = 'text';
      if (colTypeUpper === 'NUMBER') type = 'number';
      else if (colTypeUpper === 'DATE') type = 'date';
      else if (colTypeUpper === 'SELECT') type = 'select';

      let options: { label: string; value: any }[] | undefined;
      if (type === 'select') {
        const validationJsonStr = (col as any).validationJson;
        if (validationJsonStr) {
          try {
            const parsed = JSON.parse(validationJsonStr);
            if (Array.isArray(parsed.options)) {
              options = parsed.options;
            }
          } catch {
            // ignore invalid JSON
          }
        }
        if (!options && col.columnCode.toLowerCase().includes('channel')) {
          options = DEFAULT_CHANNEL_OPTIONS;
        }
      }

      return {
        key: col.columnCode,
        label: col.label,
        type,
        width: col.width ? `${col.width}px` : undefined,
        required: col.required,
        options,
        placeholder: `Nhập ${col.label.toLowerCase()}...`,
      };
    });
}

export const DynamicFieldRenderer: React.FC<DynamicFieldRendererProps> = ({
  formCode = 'STUDENT_PROFILE',
  sectionKey,
  values,
  onChange,
  errors = {},
  readOnly = false,
  title,
  showCardWrapper = false,
}) => {
  const schemaQuery = useFormPublishedSchema(formCode);

  if (schemaQuery.isLoading) {
    return null;
  }

  const fields = schemaQuery.data?.fields || [];
  const placements = schemaQuery.data?.drawerPlacements || [];
  const repeatableGroups = schemaQuery.data?.repeatableGroups || [];

  // Xác định danh sách fields thuộc sectionKey này cho Drawer
  const sectionPlacements = placements.filter(
    (p) => p.surface === 'DRAWER' && (p.sectionKey === sectionKey || (!p.sectionKey && sectionKey === 'GENERAL_EXTRA'))
  );

  let targetFields: { field: FormField; placement?: FormFieldPlacement }[] = [];

  if (sectionPlacements.length > 0) {
    targetFields = sectionPlacements
      .map((p) => {
        const f = fields.find((item) => item.fieldCode.toLowerCase() === p.fieldCode.toLowerCase());
        return f ? { field: f, placement: p } : null;
      })
      .filter((item): item is { field: FormField; placement: FormFieldPlacement } =>
        Boolean(item && item.field.visible && item.field.catalogIsActive !== false)
      )
      .sort((a, b) => a.placement.columnOrder - b.placement.columnOrder);
  } else {
    targetFields = fields
      .filter((f) => f.sectionKey === sectionKey && f.visible && f.catalogIsActive !== false)
      .map((f) => ({ field: f }))
      .sort((a, b) => a.field.displayOrder - b.field.displayOrder);
  }

  // Xác định các nhóm lặp CUSTOM_COLLECTION thuộc sectionKey / tabKey này
  const customGroups: FormRepeatableGroup[] = repeatableGroups
    .filter(
      (g) =>
        g.bindingMode === 'CUSTOM_COLLECTION' &&
        (g.drawerSectionKey === sectionKey ||
          g.drawerTabKey === sectionKey ||
          (sectionKey === 'GENERAL_EXTRA' && g.drawerTabKey === 'GENERAL' && !g.drawerSectionKey))
    )
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

  if (targetFields.length === 0 && customGroups.length === 0) {
    return null;
  }

  const singleFieldsContent = targetFields.length > 0 && (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-x-4 gap-y-3">
      {targetFields.map(({ field, placement }) => {
        const val = values[field.fieldCode];
        const err = errors[field.fieldCode];
        const isWide =
          field.controlType === 'TEXTAREA' ||
          field.controlType === 'MULTISELECT' ||
          field.controlType === 'RADIO';

        return (
          <div key={field.fieldCode} className={isWide ? 'sm:col-span-2' : ''}>
            <SingleDynamicField
              field={field}
              placement={placement}
              value={val}
              onChange={(newVal) => onChange(field.fieldCode, newVal)}
              error={err}
              readOnly={readOnly}
            />
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-4">
      {targetFields.length > 0 &&
        (showCardWrapper ? (
          <div className="bg-white dark:bg-slate-850 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>{title || 'Thông tin bổ sung cấu hình động'}</span>
            </div>
            {singleFieldsContent}
          </div>
        ) : (
          singleFieldsContent
        ))}

      {customGroups.map((group) => {
        const groupRows = Array.isArray(values[group.groupCode]) ? values[group.groupCode] : [];
        const subGridColumns = mapRepeatableColumnsToSubGrid(group.columns || []);

        return (
          <div key={group.groupCode} data-testid={`repeatable-group-${group.groupCode}`}>
            <RepeatableSubGrid
              title={group.label}
              description="Cho phép nhập nhiều dòng bản ghi chi tiết (lưu tự động cùng hồ sơ học viên)."
              items={groupRows}
              onChange={(nextRows) => onChange(group.groupCode, nextRows)}
              columns={subGridColumns}
              maxRows={group.maxRows || 20}
              readOnly={readOnly}
              emptyMessage={`Chưa có dữ liệu "${group.label}". Nhấn "+ Thêm dòng mới" để bổ sung.`}
              addButtonLabel="Thêm dòng liên hệ"
            />
          </div>
        );
      })}
    </div>
  );
};
