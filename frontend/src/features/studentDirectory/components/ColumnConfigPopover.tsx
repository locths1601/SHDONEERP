import React, { useState, useRef, useEffect } from 'react';
import { SlidersHorizontal, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ColumnDefinitionItem {
  key: string;
  label: string;
  visible: boolean;
  canHide?: boolean;
}

interface ColumnConfigPopoverProps {
  columns: ColumnDefinitionItem[];
  density: 'compact' | 'comfortable';
  pageSize: number;
  onToggleColumn: (key: string) => void;
  onChangeDensity: (density: 'compact' | 'comfortable') => void;
  onChangePageSize: (pageSize: number) => void;
  onResetDefaults: () => void;
}

export const ColumnConfigPopover: React.FC<ColumnConfigPopoverProps> = ({
  columns,
  density,
  pageSize,
  onToggleColumn,
  onChangeDensity,
  onChangePageSize,
  onResetDefaults,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  return (
    <div className="relative inline-block text-left" ref={popoverRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors',
          isOpen
            ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-600'
            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
        )}
        title="Tùy chỉnh cột hiển thị và mật độ bảng"
      >
        <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
        <span>Hiển thị</span>
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-1.5 z-50 w-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-3 text-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Cấu hình bảng
            </span>
            <button
              type="button"
              onClick={onResetDefaults}
              className="inline-flex items-center gap-1 text-[11px] text-sky-600 dark:text-sky-400 hover:underline"
            >
              <RotateCcw className="w-3 h-3" />
              Mặc định
            </button>
          </div>

          {/* Density Selector */}
          <div>
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5 uppercase tracking-wider">
              Mật độ dòng
            </span>
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => onChangeDensity('compact')}
                className={cn(
                  'py-1 text-center font-medium rounded-md transition-colors',
                  density === 'compact'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                )}
              >
                Nhỏ gọn (Compact)
              </button>
              <button
                type="button"
                onClick={() => onChangeDensity('comfortable')}
                className={cn(
                  'py-1 text-center font-medium rounded-md transition-colors',
                  density === 'comfortable'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                )}
              >
                Thoải mái (Comfortable)
              </button>
            </div>
          </div>

          {/* Page Size Selector */}
          <div>
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5 uppercase tracking-wider">
              Số bản ghi mỗi trang
            </span>
            <div className="flex items-center gap-1.5">
              {[10, 20, 50, 100].map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => onChangePageSize(size)}
                  className={cn(
                    'flex-1 py-1 text-center font-medium rounded-md border transition-colors',
                    pageSize === size
                      ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border-sky-300 dark:border-sky-800'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  )}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          {/* Columns Visibility */}
          <div>
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5 uppercase tracking-wider">
              Cột hiển thị
            </span>
            <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
              {columns.map((col) => {
                const isLocked = col.canHide === false;
                return (
                  <label
                    key={col.key}
                    className={cn(
                      'flex items-center justify-between p-1.5 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer',
                      isLocked && 'opacity-60 cursor-not-allowed'
                    )}
                  >
                    <span className="text-slate-700 dark:text-slate-300">
                      {col.label}
                    </span>
                    <input
                      type="checkbox"
                      checked={col.visible}
                      disabled={isLocked}
                      onChange={() => onToggleColumn(col.key)}
                      className="rounded border-slate-300 text-sky-600 focus:ring-sky-500 disabled:opacity-50"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
