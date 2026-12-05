import { useState } from 'react';
import { Filter, Plus, Trash2 } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CrudButton } from '@/components/ui/CrudButton';
import { DataGridFilterCondition } from './filterTypes';
import {
  resolveColumnFilterType,
  DEFAULT_OPERATOR_BY_TYPE,
} from './filterConstants';
import { isConditionValid } from './filterValidation';
import { FilterConditionRow } from './FilterConditionRow';
import type { DataGridColumn } from '../types';

interface AdvancedFilterPopoverProps<T = any> {
  columns: DataGridColumn<T>[];
  appliedFilters: DataGridFilterCondition[];
  onApplyFilters: (filters: DataGridFilterCondition[]) => void;
  activeFilterCount: number;
}

export function AdvancedFilterPopover<T = any>({
  columns,
  appliedFilters,
  onApplyFilters,
  activeFilterCount,
}: AdvancedFilterPopoverProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState<DataGridFilterCondition[]>([]);
  const [hasAttemptedApply, setHasAttemptedApply] = useState(false);

  const filterableColumns = columns.filter((col) => col.filterable !== false);

  // Khi mở popup: Khởi tạo bản nháp (draftFilters) độc lập từ appliedFilters
  const handleOpenChange = (open: boolean) => {
    if (open) {
      setDraftFilters(
        appliedFilters.map((f) => ({
          ...f,
          value:
            typeof f.value === 'object' && f.value !== null
              ? Array.isArray(f.value)
                ? [...f.value]
                : { ...f.value }
              : f.value,
        }))
      );
      setHasAttemptedApply(false);
    } else {
      // Đóng ngoài hoặc phím Escape: bỏ qua thay đổi chưa áp dụng
      setDraftFilters([]);
      setHasAttemptedApply(false);
    }
    setIsOpen(open);
  };

  // Thêm điều kiện mới vào bản nháp
  const handleAddCondition = () => {
    if (filterableColumns.length === 0) return;
    const defaultCol = filterableColumns[0];
    const defaultType = resolveColumnFilterType(defaultCol);
    const defaultOp = DEFAULT_OPERATOR_BY_TYPE[defaultType] || 'contains';

    let initialVal: any = '';
    if (defaultType === 'enum') initialVal = [];
    else if (defaultType === 'date' || defaultType === 'datetime') {
      initialVal = defaultOp === 'date_between' ? { from: '', to: '' } : '';
    } else if (defaultType === 'number' || defaultType === 'currency') {
      initialVal = defaultOp === 'between' ? { min: undefined, max: undefined } : undefined;
    } else if (defaultType === 'boolean') {
      initialVal = true;
    }

    const newCond: DataGridFilterCondition = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      field: defaultCol.id,
      operator: defaultOp,
      value: initialVal,
    };

    setDraftFilters((prev) => [...prev, newCond]);
  };

  // Cập nhật một điều kiện trong bản nháp
  const handleUpdateCondition = (id: string, updates: Partial<DataGridFilterCondition>) => {
    setDraftFilters((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );
  };

  // Xóa một điều kiện trong bản nháp
  const handleRemoveCondition = (id: string) => {
    setDraftFilters((prev) => prev.filter((item) => item.id !== id));
  };

  // Xóa tất cả trong bản nháp (chỉ ảnh hưởng bản nháp cho đến khi Áp dụng)
  const handleClearDraft = () => {
    setDraftFilters([]);
  };

  // Áp dụng bộ lọc
  const handleApply = () => {
    setHasAttemptedApply(true);

    if (draftFilters.length === 0) {
      onApplyFilters([]);
      setIsOpen(false);
      return;
    }

    // Kiểm tra tính hợp lệ của toàn bộ điều kiện trong draft
    const allValid = draftFilters.every((cond) => {
      const col = columns.find((c) => c.id === cond.field);
      return isConditionValid(cond, col);
    });

    if (!allValid) {
      // Có điều kiện chưa hợp lệ: giữ popup mở để hiển thị lỗi inline
      return;
    }

    // Áp dụng thành công
    onApplyFilters(draftFilters);
    setIsOpen(false);
  };

  // Hủy bản nháp
  const handleCancel = () => {
    setIsOpen(false);
  };

  return (
    <Popover open={isOpen} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <div className="relative inline-flex shrink-0">
          <CrudButton
            action="filter"
            tooltip="Bộ lọc dữ liệu nâng cao"
            aria-label="Bộ lọc dữ liệu nâng cao"
            size="sm"
            variant={activeFilterCount > 0 ? 'secondary' : 'ghost'}
            className={`h-8 w-8 text-xs rounded-lg border border-slate-200 dark:border-slate-700 shadow-2xs ${
              activeFilterCount > 0
                ? 'border-blue-500/80 bg-blue-50/80 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800 font-semibold'
                : 'bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/60'
            }`}
          />
          {activeFilterCount > 0 && (
            <span
              className="absolute -top-1 -right-1 min-w-[15px] h-3.5 px-0.5 rounded-full bg-blue-600 dark:bg-sky-500 text-white text-[9px] font-bold flex items-center justify-center pointer-events-none shadow-xs"
              title={`${activeFilterCount} điều kiện đang hoạt động`}
            >
              {activeFilterCount}
            </span>
          )}
        </div>
      </PopoverTrigger>
      <PopoverContent
        className="w-[95vw] sm:w-[680px] md:w-[740px] lg:w-[780px] p-3.5 sm:p-4 text-xs bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xl rounded-2xl z-50 flex flex-col max-h-[85vh]"
        align="start"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100 text-sm">
            <Filter className="w-4 h-4 text-blue-600 dark:text-sky-400" />
            <span>Bộ lọc dữ liệu nâng cao</span>
          </div>
          {draftFilters.length > 0 && (
            <button
              type="button"
              onClick={handleClearDraft}
              className="text-[11px] text-rose-600 dark:text-rose-400 hover:underline cursor-pointer flex items-center gap-1 font-medium"
            >
              <Trash2 className="w-3 h-3" />
              <span>Xóa tất cả</span>
            </button>
          )}
        </div>

        {/* Notice logic AND */}
        {draftFilters.length > 1 && (
          <div className="mb-2 px-2 py-1 rounded bg-blue-50/60 dark:bg-blue-950/30 text-[11px] text-blue-700 dark:text-blue-300 font-medium border border-blue-100 dark:border-blue-900/50">
            Kết hợp: Thỏa mãn <strong>TẤT CẢ</strong> các điều kiện bên dưới (AND)
          </div>
        )}

        {/* Conditions List Area (Scrollable) */}
        <div className="space-y-2 overflow-y-auto max-h-[380px] scrollbar-thin pr-1 py-1">
          {draftFilters.length === 0 ? (
            <div className="py-6 text-center text-slate-400 text-xs flex flex-col items-center justify-center gap-2">
              <Filter className="w-8 h-8 text-slate-300 dark:text-slate-600 stroke-[1.5]" />
              <p>Chưa có điều kiện lọc nào.</p>
              <p className="text-[11px] text-slate-400">
                Nhấp nút <strong>"Thêm điều kiện"</strong> bên dưới để bắt đầu.
              </p>
            </div>
          ) : (
            draftFilters.map((cond, idx) => (
              <FilterConditionRow
                key={cond.id || idx}
                condition={cond}
                index={idx}
                columns={filterableColumns}
                onUpdate={(updates) => handleUpdateCondition(cond.id, updates)}
                onRemove={() => handleRemoveCondition(cond.id)}
                showError={hasAttemptedApply}
              />
            ))
          )}
        </div>

        {/* Footer Actions (Sticky Bottom) */}
        <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handleAddCondition}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-dashed border-blue-400 dark:border-blue-700 text-blue-600 dark:text-sky-400 font-semibold hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors cursor-pointer text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm điều kiện</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCancel}
              className="px-2.5 py-1 rounded-md text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium transition-colors cursor-pointer text-xs"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="px-3.5 py-1 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 transition-colors cursor-pointer text-xs shadow-xs"
            >
              Áp dụng
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
