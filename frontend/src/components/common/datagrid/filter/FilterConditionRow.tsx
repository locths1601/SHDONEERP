import { useMemo } from 'react';
import { X, AlertCircle } from 'lucide-react';
import {
  DataGridFilterCondition,
  FilterOperator,
} from './filterTypes';
import {
  OPERATOR_DEFINITIONS,
  OPERATORS_BY_TYPE,
  DEFAULT_OPERATOR_BY_TYPE,
  resolveColumnFilterType,
} from './filterConstants';
import { validateCondition } from './filterValidation';
import { formatHeaderTitle } from '../excelUtils';
import type { DataGridColumn } from '../types';
import { TextFilterInput } from './inputs/TextFilterInput';
import { NumberFilterInput } from './inputs/NumberFilterInput';
import { DateFilterInput } from './inputs/DateFilterInput';
import { EnumFilterDropdown } from './inputs/EnumFilterDropdown';
import { BooleanFilterInput } from './inputs/BooleanFilterInput';

interface FilterConditionRowProps<T = any> {
  condition: DataGridFilterCondition;
  index: number;
  columns: DataGridColumn<T>[];
  onUpdate: (updates: Partial<DataGridFilterCondition>) => void;
  onRemove: () => void;
  showError?: boolean;
}

export function FilterConditionRow<T = any>({
  condition,
  index,
  columns,
  onUpdate,
  onRemove,
  showError = false,
}: FilterConditionRowProps<T>) {
  const currentColumn = useMemo(
    () => columns.find((c) => c.id === condition.field),
    [columns, condition.field]
  );

  const filterType = resolveColumnFilterType(currentColumn);

  // Danh sách toán tử cho phép
  const allowedOperators = useMemo(() => {
    if (currentColumn?.allowedOperators && currentColumn.allowedOperators.length > 0) {
      return currentColumn.allowedOperators;
    }
    const standard = OPERATORS_BY_TYPE[filterType] || OPERATORS_BY_TYPE.text;
    // Nếu cột không cho phép null, lọc bỏ is_empty / is_not_empty nếu là boolean
    if (filterType === 'boolean' && !currentColumn?.filterNullable) {
      return standard.filter((op) => op !== 'is_empty' && op !== 'is_not_empty');
    }
    return standard;
  }, [currentColumn, filterType]);

  // Validation
  const validation = validateCondition(condition, currentColumn);

  // Xử lý đổi cột (field)
  const handleFieldChange = (newFieldId: string) => {
    const newCol = columns.find((c) => c.id === newFieldId);
    const newType = resolveColumnFilterType(newCol);
    const newOp = DEFAULT_OPERATOR_BY_TYPE[newType] || 'contains';

    let initialVal: any = '';
    if (newType === 'enum') initialVal = [];
    else if (newType === 'date' || newType === 'datetime') {
      initialVal = newOp === 'date_between' ? { from: '', to: '' } : '';
    } else if (newType === 'number' || newType === 'currency') {
      initialVal = newOp === 'between' ? { min: undefined, max: undefined } : undefined;
    } else if (newType === 'boolean') {
      initialVal = true;
    }

    onUpdate({
      field: newFieldId,
      operator: newOp,
      value: initialVal,
    });
  };

  // Xử lý đổi toán tử (operator)
  const handleOperatorChange = (newOp: FilterOperator) => {
    let newVal = condition.value;

    if (newOp === 'is_empty' || newOp === 'is_not_empty') {
      newVal = null;
    } else if (newOp === 'between') {
      if (typeof newVal !== 'object' || newVal === null) {
        newVal = { min: newVal ?? undefined, max: undefined };
      }
    } else if (newOp === 'date_between') {
      if (typeof newVal !== 'object' || newVal === null) {
        newVal = { from: newVal ? String(newVal) : '', to: '' };
      }
    } else if ((condition.operator as string) === 'between' && (newOp as string) !== 'between') {
      newVal = typeof newVal === 'object' && newVal !== null ? (newVal as any).min : newVal;
    } else if ((condition.operator as string) === 'date_between' && (newOp as string) !== 'date_between') {
      newVal = typeof newVal === 'object' && newVal !== null ? (newVal as any).from : newVal;
    } else if (filterType === 'enum' && !Array.isArray(newVal)) {
      newVal = newVal !== undefined && newVal !== null && newVal !== '' ? [newVal] : [];
    }

    onUpdate({
      operator: newOp,
      value: newVal,
    });
  };

  const opDef = OPERATOR_DEFINITIONS[condition.operator];
  const requiresValue = opDef ? opDef.requiresValue : true;

  return (
    <div className="flex flex-col gap-1.5 p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 hover:border-slate-300 dark:hover:border-slate-600 transition-colors">
      <div className="flex flex-col sm:flex-row sm:items-start gap-2">
        {/* Field & Operator cluster */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Field Selector */}
          <select
            value={condition.field}
            onChange={(e) => handleFieldChange(e.target.value)}
            aria-label={`Trường dữ liệu điều kiện ${index + 1}`}
            className="h-[26px] px-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none w-[145px] sm:w-[155px] shrink-0 font-medium focus:ring-1 focus:ring-blue-500 shadow-2xs cursor-pointer truncate"
          >
            {columns.map((col) => (
              <option key={col.id} value={col.id}>
                {typeof col.header === 'string' ? formatHeaderTitle(col.header) : col.id}
              </option>
            ))}
          </select>

          {/* Operator Selector */}
          <select
            value={condition.operator}
            onChange={(e) => handleOperatorChange(e.target.value as FilterOperator)}
            aria-label={`Toán tử so sánh điều kiện ${index + 1}`}
            className="h-[26px] px-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none w-[165px] sm:w-[175px] shrink-0 focus:ring-1 focus:ring-blue-500 shadow-2xs cursor-pointer truncate"
          >
            {allowedOperators.map((opKey) => {
              const def = OPERATOR_DEFINITIONS[opKey];
              return (
                <option key={opKey} value={opKey}>
                  {def ? def.label : opKey}
                </option>
              );
            })}
          </select>
        </div>

        {/* Value Input (theo filterType) */}
        {requiresValue && (
          <div className="flex-1 min-w-0">
            {filterType === 'enum' ? (
              <EnumFilterDropdown
                column={currentColumn}
                value={condition.value}
                onChange={(val) => onUpdate({ value: val })}
              />
            ) : filterType === 'number' || filterType === 'currency' ? (
              <NumberFilterInput
                operator={condition.operator}
                value={condition.value}
                onChange={(val) => onUpdate({ value: val })}
                unit={currentColumn?.filterUnit}
              />
            ) : filterType === 'date' || filterType === 'datetime' ? (
              <DateFilterInput
                operator={condition.operator}
                value={condition.value}
                onChange={(val) => onUpdate({ value: val })}
                showTime={filterType === 'datetime'}
              />
            ) : filterType === 'boolean' ? (
              <BooleanFilterInput
                value={condition.value}
                onChange={(val) => onUpdate({ value: val })}
              />
            ) : (
              <TextFilterInput
                value={condition.value}
                onChange={(val) => onUpdate({ value: val })}
              />
            )}
          </div>
        )}

        {/* Remove Button */}
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Xóa điều kiện ${index + 1}`}
          className="h-[26px] w-[26px] rounded-md flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer shrink-0 sm:self-start ml-auto sm:ml-0"
          title="Xóa điều kiện này"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Inline Validation Error */}
      {showError && !validation.isValid && validation.errorMessage && (
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400 pl-1 pt-0.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{validation.errorMessage}</span>
        </div>
      )}
    </div>
  );
}
