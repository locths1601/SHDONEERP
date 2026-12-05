import  { useState, useEffect, useMemo } from 'react';
import { Search,  ChevronDown, Loader2, RotateCcw, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Checkbox } from '@/components/ui/checkbox';
import { FilterOption } from '../filterTypes';
import type { DataGridColumn } from '../../types';

interface EnumFilterDropdownProps<T = any> {
  column?: DataGridColumn<T>;
  value: any;
  onChange: (val: (string | number | boolean)[]) => void;
  className?: string;
}

export function EnumFilterDropdown<T = any>({
  column,
  value,
  onChange,
  className = '',
}: EnumFilterDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [options, setOptions] = useState<FilterOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Normalize selected items to array of string/number/boolean
  const selectedValues: (string | number | boolean)[] = useMemo(() => {
    if (Array.isArray(value)) return value;
    if (value !== undefined && value !== null && value !== '') return [value];
    return [];
  }, [value]);

  // Load options (static or async)
  const fetchOptions = async () => {
    setError(null);
    try {
      if (typeof column?.filterOptions === 'function') {
        setLoading(true);
        const res = await column.filterOptions();
        setOptions(res || []);
      } else if (Array.isArray(column?.filterOptions)) {
        setOptions(column.filterOptions);
      } else if (Array.isArray(column?.editorOptions)) {
        setOptions(
          column.editorOptions.map((opt: any) => ({
            label: opt.label,
            value: opt.value,
            badgeClass: opt.badgeClass,
          }))
        );
      } else {
        setOptions([]);
      }
    } catch (err: any) {
      setError(err?.message || 'Lỗi khi tải danh mục');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOptions();
  }, [column]);

  // Merge saved selections that might not be in options list (fallback items)
  const allDisplayOptions = useMemo<FilterOption[]>(() => {
    const list: FilterOption[] = [...options];
    selectedValues.forEach((val) => {
      const exists = list.some((o) => String(o.value) === String(val));
      if (!exists) {
        list.push({
          label: String(val),
          value: val,
        });
      }
    });
    return list;
  }, [options, selectedValues]);

  // Filter options by search text
  const filteredOptions = useMemo(() => {
    if (!search.trim()) return allDisplayOptions;
    const q = search.toLowerCase().trim();
    return allDisplayOptions.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        String(opt.value).toLowerCase().includes(q)
    );
  }, [allDisplayOptions, search]);

  const toggleSelect = (optVal: string | number | boolean) => {
    const isSelected = selectedValues.some((v) => String(v) === String(optVal));
    if (isSelected) {
      onChange(selectedValues.filter((v) => String(v) !== String(optVal)));
    } else {
      onChange([...selectedValues, optVal]);
    }
  };

  const handleSelectAll = () => {
    const allFilteredVals = filteredOptions.map((o) => o.value);
    const combined = Array.from(new Set([...selectedValues, ...allFilteredVals]));
    onChange(combined);
  };

  const handleClear = () => {
    onChange([]);
  };

  // Button label
  const getButtonText = () => {
    if (selectedValues.length === 0) return 'Chọn mục...';
    if (selectedValues.length === 1) {
      const match = allDisplayOptions.find((o) => String(o.value) === String(selectedValues[0]));
      return match ? match.label : String(selectedValues[0]);
    }
    return `Đã chọn (${selectedValues.length})`;
  };

  return (
    <div className={`relative flex-1 min-w-0 ${className}`}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="h-[26px] w-full px-2.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 flex items-center justify-between gap-1 hover:bg-slate-50 dark:hover:bg-slate-750 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer shadow-2xs"
            aria-label="Chọn danh mục lọc"
          >
            <span className="truncate text-left font-medium">
              {getButtonText()}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="w-56 p-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl rounded-xl z-50"
          align="start"
        >
          {/* Search box */}
          <div className="relative mb-2">
            <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm kiếm..."
              className="w-full h-[23px] pl-6 pr-6 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            )}
          </div>

          {/* Quick Select All / Clear */}
          <div className="flex items-center justify-between px-1 mb-1.5 text-[10px] text-slate-500 border-b border-slate-100 dark:border-slate-800 pb-1">
            <button
              type="button"
              onClick={handleSelectAll}
              className="hover:text-blue-600 dark:hover:text-sky-400 font-semibold cursor-pointer"
            >
              Chọn tất cả
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="hover:text-rose-600 font-semibold cursor-pointer"
            >
              Bỏ chọn
            </button>
          </div>

          {/* Items list */}
          <div className="max-h-48 overflow-y-auto space-y-0.5 pr-0.5">
            {loading ? (
              <div className="py-4 flex items-center justify-center gap-1.5 text-slate-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Đang tải...</span>
              </div>
            ) : error ? (
              <div className="py-3 px-1 text-center text-rose-500 text-[11px]">
                <p>{error}</p>
                <button
                  type="button"
                  onClick={fetchOptions}
                  className="mt-1 inline-flex items-center gap-1 text-[10px] text-blue-600 hover:underline"
                >
                  <RotateCcw className="w-2.5 h-2.5" /> Thử lại
                </button>
              </div>
            ) : filteredOptions.length === 0 ? (
              <div className="py-3 text-center text-slate-400 text-[11px]">
                Không tìm thấy mục nào
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = selectedValues.some(
                  (v) => String(v) === String(opt.value)
                );
                return (
                  <label
                    key={String(opt.value)}
                    className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-slate-700 dark:text-slate-300 transition-colors"
                  >
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={() => toggleSelect(opt.value)}
                      className="h-3.5 w-3.5"
                    />
                    {opt.color && (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: opt.color }}
                      />
                    )}
                    <span className="truncate flex-1 select-none text-xs">
                      {opt.label}
                    </span>
                    {opt.sublabel && (
                      <span className="text-[10px] text-slate-400">
                        {opt.sublabel}
                      </span>
                    )}
                  </label>
                );
              })
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
