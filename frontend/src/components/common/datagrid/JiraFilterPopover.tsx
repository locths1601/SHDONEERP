import React, { useState, useEffect, useMemo } from 'react';
import {
  SlidersHorizontal,
  X,
  Search,
  Plus,
  RotateCcw,
  Check,
  Bookmark,
  BookmarkPlus,
  Trash2,
  Calendar,
  Hash,
  FileText,
  Layers,
  CircleDot,
  User,
  Flame,
  CheckSquare,
  Tag,
  Info,
  type LucideIcon,
} from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { UserAvatar } from '@/components/common/UserAvatar';
import { cn } from '@/lib/utils';
import type { DataGridColumn } from './types';
import type { FilterOption } from './filter';

export interface JiraFilterCustomField<TFilter = Record<string, any>> {
  id: string;
  label: string;
  icon?: LucideIcon;
  badgeText?: string;
  hasActive?: boolean;
  options?: FilterOption[];
  /** Ghi đè chế độ chọn nhiều của popover cho riêng trường này. */
  multiSelect?: boolean;
  onClear?: () => void;
  renderEditor?: (props: {
    state: TFilter;
    onChange: (patch: Partial<TFilter>) => void;
    onClose: () => void;
  }) => React.ReactNode;
}

export interface JiraSavedFilterPreset<TFilter = Record<string, any>> {
  id: string;
  name: string;
  patch: Partial<TFilter>;
  description?: string;
  isCustom?: boolean;
}

export interface JiraFilterPopoverProps<TRow = any, TFilter = Record<string, any>> {
  /**
   * Tất cả các cột của DataGrid.
   * Tự động trích xuất các cột có thể lọc (filterable !== false) vào danh mục trường.
   */
  columns?: DataGridColumn<TRow>[];

  /**
   * Dữ liệu hiện tại của DataGrid (dùng để trích xuất danh sách giá trị phân biệt tự động).
   */
  data?: TRow[];

  /**
   * Các trường tùy biến bổ sung (ví dụ: bộ lọc nhanh, dự án, phạm vi, guard).
   */
  customFields?: JiraFilterCustomField<TFilter>[];

  /**
   * State bộ lọc hiện tại.
   */
  state: TFilter;

  /**
   * Callback khi thay đổi bộ lọc.
   */
  onChange: (patch: Partial<TFilter>) => void;

  /**
   * Callback khi đặt lại tất cả bộ lọc.
   */
  onReset: () => void;

  /**
   * Số lượng bộ lọc đang kích hoạt.
   */
  activeCount?: number;

  /**
   * Danh sách ID các trường được ghim sẵn ở cột trái khi khởi tạo.
   */
  defaultPinnedFieldIds?: string[];

  /**
   * Khóa lưu bộ lọc tùy biến vào localStorage (độc lập cho từng màn hình).
   * Mặc định: 'ezhr_jira_saved_filters_common'
   */
  storageKey?: string;

  /**
   * Danh sách bộ lọc mẫu (Presets) được cấu hình sẵn cho màn hình.
   */
  presets?: JiraSavedFilterPreset<TFilter>[];

  /**
   * Số lượng bản ghi khớp điều kiện lọc hiển thị ở footer.
   */
  matchCount?: number;

  /**
   * Đơn vị bản ghi hiển thị cạnh `matchCount` (VD: "ticket"). Mặc định: "công việc".
   */
  matchUnitLabel?: string;

  /**
   * Tiêu đề nút mở bộ lọc. Mặc định: "Bộ lọc"
   */
  triggerLabel?: string;

  /**
   * Bật/tắt phím tắt Shift + F để mở/đóng bộ lọc. Mặc định: true
   */
  enableKeyboardShortcut?: boolean;

  /**
   * ClassName tùy biến cho nút trigger.
   */
  className?: string;

  /**
   * Chế độ xem hiện tại ('list' | 'sprint', v.v.)
   */
  view?: string;

  /**
   * Cho phép chọn nhiều giá trị trong 1 tiêu chí (danh sách lựa chọn). Khi bật, giá trị của
   * trường luôn được phát ra dạng mảng (VD `{ type: ['Bug', 'Config'] }`), `undefined` khi bỏ hết.
   * Giữa các tiêu chí vẫn là AND; trong 1 tiêu chí là OR. Mặc định: false (chọn 1 — giữ hành vi cũ).
   */
  multiSelect?: boolean;

  /**
   * Các trường luôn chọn 1 giá trị dù `multiSelect` bật (VD cờ boolean).
   */
  singleSelectFieldIds?: string[];
}

/** Chuẩn hóa giá trị lọc (đơn hoặc mảng) → mảng, bỏ rỗng. */
export function toFilterValueList(value: unknown): unknown[] {
  if (value === undefined || value === null || value === '' || value === 'all') return [];
  return Array.isArray(value) ? value.filter((v) => v !== undefined && v !== null && v !== '') : [value];
}

function getHeaderLabel(header: React.ReactNode, fallbackId: string): string {
  if (typeof header === 'string') return header;
  if (typeof header === 'number') return String(header);
  if (React.isValidElement(header)) {
    const props = header.props as any;
    if (props && typeof props.children === 'string') return props.children;
    if (props && typeof props['aria-label'] === 'string') return props['aria-label'];
    if (props && typeof props.title === 'string') return props.title;
  }
  return fallbackId;
}

function resolveDefaultColumnIcon(colId: string, filterType?: string): LucideIcon {
  const lower = colId.toLowerCase();
  if (
    lower.includes('date') ||
    lower.includes('time') ||
    lower.includes('ngay') ||
    lower.includes('han') ||
    filterType === 'date' ||
    filterType === 'datetime'
  ) {
    return Calendar;
  }
  if (lower.includes('prio') || lower.includes('ưu_tiên') || lower.includes('uutien')) {
    return Flame;
  }
  if (
    lower.includes('status') ||
    lower.includes('trang_thai') ||
    lower.includes('step') ||
    lower.includes('workflow')
  ) {
    return CircleDot;
  }
  if (
    lower.includes('user') ||
    lower.includes('pic') ||
    lower.includes('assignee') ||
    lower.includes('creator') ||
    lower.includes('nguoi')
  ) {
    return User;
  }
  if (lower.includes('tag') || lower.includes('label') || lower.includes('nhan')) {
    return Tag;
  }
  if (
    lower.includes('point') ||
    lower.includes('score') ||
    lower.includes('count') ||
    lower.includes('num') ||
    filterType === 'number' ||
    filterType === 'currency'
  ) {
    return Hash;
  }
  if (
    lower.includes('type') ||
    lower.includes('loai') ||
    lower.includes('category') ||
    lower.includes('nhom')
  ) {
    return Layers;
  }
  if (filterType === 'boolean') {
    return CheckSquare;
  }
  return FileText;
}

function getDistinctValuesFromData<T>(
  data: T[] | undefined,
  column: DataGridColumn<T>
): FilterOption[] {
  if (!data || data.length === 0) return [];
  const map = new Map<string, { count: number; rawValue: any }>();
  const getter =
    column.filterValueGetter ||
    column.accessorFn ||
    ((row: any) => {
      const key = (column.accessorKey || column.id) as string;
      return row ? row[key] : undefined;
    });

  for (const row of data) {
    const val = getter(row);
    if (val === undefined || val === null || val === '') continue;
    if (Array.isArray(val)) {
      for (const item of val) {
        if (item === undefined || item === null || item === '') continue;
        const s = String(item);
        const cur = map.get(s) || { count: 0, rawValue: item };
        cur.count++;
        map.set(s, cur);
      }
    } else {
      const s = String(val);
      const cur = map.get(s) || { count: 0, rawValue: val };
      cur.count++;
      map.set(s, cur);
    }
  }

  const options: FilterOption[] = [];
  for (const [key, { count, rawValue }] of map.entries()) {
    const label = column.filterFormatter ? column.filterFormatter(rawValue) : key;
    options.push({
      value: rawValue,
      label,
      sublabel: `(${count})`,
    });
  }
  return options.slice(0, 50);
}

/**
 * Common Jira-style 2-column flexible Filter Popover.
 * Kế thừa tự động tất cả các cột của DataGrid, hỗ trợ ghim trường, tìm kiếm giá trị,
 * lưu bộ lọc tùy biến vào localStorage và phím tắt Shift + F.
 */
export function JiraFilterPopover<TRow = any, TFilter extends Record<string, any> = Record<string, any>>({
  columns = [],
  data = [],
  customFields = [],
  state,
  onChange,
  onReset,
  activeCount: propActiveCount,
  defaultPinnedFieldIds,
  storageKey = 'ezhr_jira_saved_filters_common',
  presets = [],
  matchCount,
  matchUnitLabel = 'công việc',
  triggerLabel = 'Bộ lọc',
  enableKeyboardShortcut = true,
  className,
  multiSelect = false,
  singleSelectFieldIds,
}: JiraFilterPopoverProps<TRow, TFilter>) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'basic' | 'saved'>('basic');
  const [selectedFieldId, setSelectedFieldId] = useState<string>('');
  const [valueSearch, setValueSearch] = useState('');
  const [fieldSearch, setFieldSearch] = useState('');
  const [isAddFieldOpen, setIsAddFieldOpen] = useState(false);

  // Custom Saved Filters (localStorage)
  const [customFilters, setCustomFilters] = useState<JiraSavedFilterPreset<TFilter>[]>([]);
  const [isSavingFilter, setIsSavingFilter] = useState(false);
  const [filterNameToSave, setFilterNameToSave] = useState('');

  // Load custom filters from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        setCustomFilters(JSON.parse(saved));
      }
    } catch {
      // Ignore localStorage read errors
    }
  }, [storageKey]);

  const saveCustomFilter = () => {
    if (!filterNameToSave.trim()) return;
    const newFilter: JiraSavedFilterPreset<TFilter> = {
      id: `custom_${Date.now()}`,
      name: filterNameToSave.trim(),
      patch: { ...state },
      isCustom: true,
    };
    const nextList = [newFilter, ...customFilters];
    setCustomFilters(nextList);
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextList));
    } catch {}
    setFilterNameToSave('');
    setIsSavingFilter(false);
    setActiveTab('saved');
  };

  const deleteCustomFilter = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextList = customFilters.filter((f) => f.id !== id);
    setCustomFilters(nextList);
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextList));
    } catch {}
  };

  // Keyboard shortcut: Shift + F to toggle popover
  useEffect(() => {
    if (!enableKeyboardShortcut) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey && (e.key === 'F' || e.key === 'f')) {
        const target = e.target as HTMLElement;
        if (
          target &&
          (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enableKeyboardShortcut]);

  // Merge DataGrid columns and customFields into a unified field catalog
  interface UnifiedFieldDef {
    id: string;
    label: string;
    icon: LucideIcon;
    filterType?: string;
    hasActive: boolean;
    badgeText?: string;
    options: FilterOption[];
    multiSelect: boolean;
    onClear?: () => void;
    renderEditor?: (props: {
      state: TFilter;
      onChange: (patch: Partial<TFilter>) => void;
      onClose: () => void;
    }) => React.ReactNode;
  }

  const resolveMulti = (fieldId: string, override?: boolean) =>
    override ?? (multiSelect && !(singleSelectFieldIds ?? []).includes(fieldId));

  const allFieldDefinitions = useMemo<UnifiedFieldDef[]>(() => {
    const list: UnifiedFieldDef[] = [];
    const seenIds = new Set<string>();

    // 1. Process customFields first (allows custom domain overrides)
    for (const cf of customFields) {
      seenIds.add(cf.id);
      const val = state[cf.id];
      const hasActive =
        cf.hasActive !== undefined
          ? cf.hasActive
          : val !== undefined && val !== null && val !== '' && val !== 'all' && val !== false;
      let badgeText = cf.badgeText;
      if (!badgeText && hasActive) {
        badgeText = Array.isArray(val) ? String(val.length) : '1';
      }

      list.push({
        id: cf.id,
        label: cf.label,
        icon: cf.icon || Layers,
        hasActive,
        badgeText,
        options: cf.options || [],
        multiSelect: resolveMulti(cf.id, cf.multiSelect),
        onClear: cf.onClear || (() => onChange({ [cf.id]: undefined } as any)),
        renderEditor: cf.renderEditor,
      });
    }

    // 2. Process all eligible DataGrid columns
    for (const col of columns) {
      if (col.filterable === false) continue;
      if (col.id === 'selection' || col.id === 'actions' || col.id === 'stt') continue;
      if (seenIds.has(col.id)) continue;
      seenIds.add(col.id);

      const label = getHeaderLabel(col.header, col.id);
      const icon = col.icon || resolveDefaultColumnIcon(col.id, col.filterType);

      // Resolve options
      let options: FilterOption[] = [];
      if (Array.isArray(col.filterOptions)) {
        options = col.filterOptions;
      } else if (Array.isArray(col.editorOptions)) {
        options = col.editorOptions.map((o) => ({
          value: o.value,
          label: o.label,
          sublabel: o.sublabel,
        }));
      } else if (col.filterType !== 'number' && col.filterType !== 'date' && col.filterType !== 'datetime') {
        // Distinct values computed from data (only for text/discrete columns)
        options = getDistinctValuesFromData(data, col);
      }

      const val = state[col.id];
      const hasActive =
        val !== undefined && val !== null && val !== '' && val !== 'all' && !(Array.isArray(val) && val.length === 0);
      let badgeText: string | undefined;
      if (hasActive) {
        badgeText = Array.isArray(val) ? String(val.length) : '1';
      }

      list.push({
        id: col.id,
        label,
        icon,
        filterType: col.filterType,
        hasActive,
        badgeText,
        options,
        multiSelect: resolveMulti(col.id),
        onClear: () => onChange({ [col.id]: undefined } as any),
      });
    }

    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns, data, customFields, state, onChange, multiSelect, singleSelectFieldIds]);

  // Pinned fields on left pane
  const [pinnedFieldIds, setPinnedFieldIds] = useState<string[]>(() => {
    if (defaultPinnedFieldIds && defaultPinnedFieldIds.length > 0) {
      return defaultPinnedFieldIds;
    }
    // Default to first 6-7 fields
    return allFieldDefinitions.slice(0, 7).map((f) => f.id);
  });

  // Ensure any field that currently has an active filter is visible in the left pane
  useEffect(() => {
    const activeFieldIds = allFieldDefinitions.filter((f) => f.hasActive).map((f) => f.id);
    setPinnedFieldIds((prev) => {
      const missing = activeFieldIds.filter((id) => !prev.includes(id));
      if (missing.length === 0) return prev;
      return [...prev, ...missing];
    });
  }, [allFieldDefinitions]);

  // Set initial selected field to the first pinned field
  useEffect(() => {
    if (!selectedFieldId || !pinnedFieldIds.includes(selectedFieldId)) {
      if (pinnedFieldIds.length > 0) {
        setSelectedFieldId(pinnedFieldIds[0]);
      } else if (allFieldDefinitions.length > 0) {
        setSelectedFieldId(allFieldDefinitions[0].id);
      }
    }
  }, [selectedFieldId, pinnedFieldIds, allFieldDefinitions]);

  // Filter visible fields in left pane
  const visibleFields = useMemo(() => {
    return allFieldDefinitions.filter((f) => pinnedFieldIds.includes(f.id));
  }, [allFieldDefinitions, pinnedFieldIds]);

  // Fields available to add via "+ Thêm trường lọc"
  const availableToAddFields = useMemo(() => {
    return allFieldDefinitions.filter(
      (f) =>
        !pinnedFieldIds.includes(f.id) &&
        (fieldSearch === '' || f.label.toLowerCase().includes(fieldSearch.toLowerCase()))
    );
  }, [allFieldDefinitions, pinnedFieldIds, fieldSearch]);

  const addField = (fieldId: string) => {
    setPinnedFieldIds((prev) => [...prev, fieldId]);
    setSelectedFieldId(fieldId);
    setIsAddFieldOpen(false);
    setFieldSearch('');
    setValueSearch('');
  };

  const removeField = (fieldId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const fieldDef = allFieldDefinitions.find((f) => f.id === fieldId);
    if (fieldDef?.onClear) {
      fieldDef.onClear();
    }
    setPinnedFieldIds((prev) => prev.filter((id) => id !== fieldId));
    if (selectedFieldId === fieldId) {
      const remaining = pinnedFieldIds.filter((id) => id !== fieldId);
      if (remaining.length > 0) {
        setSelectedFieldId(remaining[0]);
      }
    }
  };

  // Calculate active filter count
  const calculatedActiveCount = useMemo(() => {
    if (propActiveCount !== undefined) return propActiveCount;
    return allFieldDefinitions.filter((f) => f.hasActive).length;
  }, [propActiveCount, allFieldDefinitions]);

  // Currently selected field definition (prioritize selected or first pinned)
  const currentSelectedField = useMemo(() => {
    if (selectedFieldId) {
      const found = allFieldDefinitions.find((f) => f.id === selectedFieldId);
      if (found) return found;
    }
    if (pinnedFieldIds.length > 0) {
      const firstPinned = allFieldDefinitions.find((f) => f.id === pinnedFieldIds[0]);
      if (firstPinned) return firstPinned;
    }
    return allFieldDefinitions[0] || null;
  }, [allFieldDefinitions, selectedFieldId, pinnedFieldIds]);

  // Render right-side value picker
  const renderRightValuePicker = () => {
    if (!currentSelectedField) {
      return (
        <div className="flex flex-col items-center justify-center h-full py-12 text-center text-muted-foreground">
          <Info className="h-8 w-8 text-muted-foreground/40 mb-2" />
          <p className="text-xs font-medium">Chọn một trường ở bên trái để lọc.</p>
        </div>
      );
    }

    // 1. If custom renderEditor provided, use it
    if (currentSelectedField.renderEditor) {
      return currentSelectedField.renderEditor({
        state,
        onChange,
        onClose: () => setOpen(false),
      });
    }

    const fieldId = currentSelectedField.id;
    const currentValue = state[fieldId];
    const isDateType =
      currentSelectedField.filterType === 'date' ||
      currentSelectedField.filterType === 'datetime' ||
      fieldId.toLowerCase().includes('date') ||
      fieldId.toLowerCase().includes('ngay');
    const isNumberType =
      currentSelectedField.filterType === 'number' ||
      currentSelectedField.filterType === 'currency' ||
      fieldId.toLowerCase().includes('point') ||
      fieldId.toLowerCase().includes('score');

    // 2. Date Editor
    if (isDateType) {
      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-border/50">
            <span className="text-xs font-semibold text-foreground">{currentSelectedField.label}</span>
            {currentValue && (
              <button
                type="button"
                onClick={() => onChange({ [fieldId]: undefined } as any)}
                className="text-[11px] text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Xóa lọc ngày
              </button>
            )}
          </div>

          <div className="space-y-2">
            <label className="text-[11px] font-medium text-muted-foreground block">Chọn ngày:</label>
            <input
              type="date"
              value={typeof currentValue === 'string' ? currentValue.split('T')[0] : ''}
              onChange={(e) => onChange({ [fieldId]: e.target.value || undefined } as any)}
              className="w-full h-[26px] px-2.5 text-xs rounded-md border border-border/80 bg-background text-foreground"
            />
          </div>

          <div className="pt-2 border-t border-border/50">
            <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide block mb-1.5">
              Chọn nhanh:
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const today = new Date().toISOString().split('T')[0];
                  onChange({ [fieldId]: today } as any);
                }}
                className="px-2 py-1 text-xs rounded border border-border/70 hover:bg-muted text-foreground cursor-pointer"
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => onChange({ [fieldId]: 'overdue' } as any)}
                className="px-2 py-1 text-xs rounded border border-red-300 text-red-600 dark:border-red-800 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
              >
                Quá hạn
              </button>
              <button
                type="button"
                onClick={() => onChange({ [fieldId]: undefined } as any)}
                className="px-2 py-1 text-xs rounded border border-border/70 hover:bg-muted text-muted-foreground cursor-pointer"
              >
                Tất cả
              </button>
            </div>
          </div>
        </div>
      );
    }

    // 3. Number Editor
    if (isNumberType && currentSelectedField.options.length === 0) {
      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-border/50">
            <span className="text-xs font-semibold text-foreground">{currentSelectedField.label}</span>
            {currentValue !== undefined && currentValue !== '' && (
              <button
                type="button"
                onClick={() => onChange({ [fieldId]: undefined } as any)}
                className="text-[11px] text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Xóa lọc
              </button>
            )}
          </div>

          <div className="space-y-2">
            <label className="text-[11px] font-medium text-muted-foreground block">Giá trị bằng:</label>
            <input
              type="number"
              placeholder="Nhập số..."
              value={currentValue ?? ''}
              onChange={(e) =>
                onChange({ [fieldId]: e.target.value === '' ? undefined : Number(e.target.value) } as any)
              }
              className="w-full h-[26px] px-2.5 text-xs rounded-md border border-border/80 bg-background text-foreground"
            />
          </div>
        </div>
      );
    }

    // 4. Options List Editor (Enum / Select / Distinct values)
    const filteredOptions = currentSelectedField.options.filter(
      (opt) =>
        valueSearch === '' ||
        opt.label.toLowerCase().includes(valueSearch.toLowerCase()) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(valueSearch.toLowerCase()))
    );

    const isMulti = currentSelectedField.multiSelect;
    const selectedList = toFilterValueList(currentValue);

    const isOptionSelected = (optVal: any) =>
      selectedList.some((v) => String(v) === String(optVal));

    const handleToggleOption = (optVal: any) => {
      if (isMulti) {
        // Chọn nhiều: luôn phát mảng; bỏ hết → undefined. So sánh theo chuỗi vì giá trị
        // khôi phục từ URL có thể là string trong khi option là number.
        const exists = selectedList.some((v) => String(v) === String(optVal));
        const next = exists
          ? selectedList.filter((v) => String(v) !== String(optVal))
          : [...selectedList, optVal];
        onChange({ [fieldId]: next.length > 0 ? next : undefined } as any);
        return;
      }
      if (Array.isArray(currentValue)) {
        if (currentValue.includes(optVal)) {
          const next = currentValue.filter((v: any) => v !== optVal);
          onChange({ [fieldId]: next.length > 0 ? next : undefined } as any);
        } else {
          onChange({ [fieldId]: [...currentValue, optVal] } as any);
        }
      } else {
        if (String(currentValue) === String(optVal)) {
          onChange({ [fieldId]: undefined } as any);
        } else {
          onChange({ [fieldId]: optVal } as any);
        }
      }
    };

    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/50">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-semibold text-foreground truncate">{currentSelectedField.label}</span>
            {isMulti && (
              <span className="text-[10px] text-muted-foreground shrink-0">
                {selectedList.length > 0 ? `· đã chọn ${selectedList.length}` : '· chọn được nhiều'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isMulti && filteredOptions.length > 1 && filteredOptions.some((o) => !isOptionSelected(o.value)) && (
              <button
                type="button"
                onClick={() => {
                  const merged = [...selectedList];
                  for (const o of filteredOptions) {
                    if (!merged.some((v) => String(v) === String(o.value))) merged.push(o.value);
                  }
                  onChange({ [fieldId]: merged } as any);
                }}
                className="text-[11px] text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
                title={valueSearch ? 'Chọn tất cả giá trị khớp từ khóa tìm' : 'Chọn tất cả giá trị'}
              >
                Chọn tất cả
              </button>
            )}
            {currentSelectedField.hasActive && (
              <button
                type="button"
                onClick={currentSelectedField.onClear}
                className="text-[11px] text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Bỏ chọn
              </button>
            )}
          </div>
        </div>

        {/* Search inside options */}
        {currentSelectedField.options.length > 5 && (
          <div className="relative">
            <Search className="h-3 w-3 absolute left-2 top-2.5 text-muted-foreground" />
            <input
              type="text"
              placeholder={`Tìm trong ${currentSelectedField.label.toLowerCase()}...`}
              value={valueSearch}
              onChange={(e) => setValueSearch(e.target.value)}
              className="w-full h-[26px] pl-6 pr-2 text-xs rounded-md border border-border/80 bg-background text-foreground outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        )}

        <div className="max-h-[280px] overflow-y-auto space-y-0.5 pt-1 pr-1">
          {filteredOptions.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              {currentSelectedField.options.length === 0 ? (
                <div className="space-y-2">
                  <p>Nhập giá trị để tìm:</p>
                  <input
                    type="text"
                    placeholder="Nhập giá trị lọc..."
                    value={typeof currentValue === 'string' ? currentValue : ''}
                    onChange={(e) => onChange({ [fieldId]: e.target.value || undefined } as any)}
                    className="w-full h-[26px] px-2.5 text-xs rounded-md border border-border/80 bg-background text-foreground"
                  />
                </div>
              ) : (
                'Không tìm thấy giá trị phù hợp'
              )}
            </div>
          ) : (
            filteredOptions.map((opt) => {
              const selected = isOptionSelected(opt.value);
              const isUserField =
                fieldId.toLowerCase().includes('pic') ||
                fieldId.toLowerCase().includes('user') ||
                fieldId.toLowerCase().includes('assignee');

              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleToggleOption(opt.value)}
                  className={cn(
                    'w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs transition-colors text-left cursor-pointer',
                    selected
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-sky-300 font-medium'
                      : 'hover:bg-muted/70 text-foreground'
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isUserField ? (
                      <UserAvatar name={opt.label} size="xs" />
                    ) : opt.badgeClass ? (
                      <span className={cn('h-2 w-2 rounded-full', opt.badgeClass)} />
                    ) : (
                      <span
                        className={cn(
                          'h-3.5 w-3.5 rounded border flex items-center justify-center shrink-0',
                          selected
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'border-muted-foreground/40 bg-background'
                        )}
                      >
                        {selected && <Check className="h-2.5 w-2.5" />}
                      </span>
                    )}
                    <span className="truncate">{opt.label}</span>
                    {opt.sublabel && (
                      <span className="text-[10px] text-muted-foreground truncate">{opt.sublabel}</span>
                    )}
                  </div>

                  {selected && (!isUserField || isMulti) && (
                    <Check className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-expanded={open}
          className={cn(
            'inline-flex items-center gap-1.5 h-[26px] px-2.5 rounded-md border text-xs font-medium transition-colors select-none cursor-pointer shrink-0',
            open || calculatedActiveCount > 0
              ? 'bg-blue-50 border-blue-300 text-blue-700 dark:bg-blue-950/60 dark:border-blue-700 dark:text-blue-300 font-semibold'
              : 'bg-background hover:bg-muted text-muted-foreground border-border/70 hover:text-foreground',
            className
          )}
          title={`Mở bộ lọc nâng cao linh hoạt kiểu Jira (Phím tắt Shift + F)`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
          <span>{triggerLabel}</span>
          {calculatedActiveCount > 0 && (
            <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">
              {calculatedActiveCount}
            </span>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        sideOffset={6}
        collisionPadding={8}
        // Co theo khoảng trống thật của viewport (Radix available-height) để footer "Áp dụng" không bị tràn
        // ở màn hình thấp; thân popover co lại thay vì cố định 370px.
        className="flex flex-col w-[700px] max-w-[calc(100vw-16px)] max-h-[min(560px,var(--radix-popover-content-available-height,560px))] p-0 shadow-2xl rounded-xl border border-border/80 bg-card overflow-hidden text-foreground"
      >
        {/* HEADER: Tabs + Saved Filters + Clear + Close */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-y-1.5 px-2.5 sm:px-3.5 py-2 sm:py-2.5 border-b border-border/70 bg-muted/30">
          <div className="flex items-center gap-2 min-w-0">
            {/* Tabs: Basic vs Saved */}
            <div className="inline-flex rounded-lg border border-border/70 bg-muted/50 p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab('basic')}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer',
                  activeTab === 'basic'
                    ? 'bg-background text-foreground shadow-2xs font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Cơ bản<span className="hidden sm:inline"> (Basic)</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('saved')}
                className={cn(
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer',
                  activeTab === 'saved'
                    ? 'bg-background text-foreground shadow-2xs font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Bookmark className="h-3 w-3" />
                <span className="sm:hidden">Đã lưu</span>
                <span className="hidden sm:inline">Bộ lọc đã lưu</span>
              </button>
            </div>

            {/* Save current filter button */}
            {calculatedActiveCount > 0 && !isSavingFilter && (
              <button
                type="button"
                onClick={() => setIsSavingFilter(true)}
                className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-blue-600 px-2 py-1 rounded hover:bg-muted/50 transition-colors cursor-pointer"
                title="Lưu bộ lọc hiện tại để dùng lại sau"
              >
                <BookmarkPlus className="h-3 w-3" />
                <span>Lưu</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {calculatedActiveCount > 0 && (
              <button
                type="button"
                onClick={onReset}
                className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-destructive px-1.5 py-1 rounded hover:bg-destructive/10 transition-colors cursor-pointer"
                title="Xóa tất cả bộ lọc và đặt lại danh sách mặc định"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Xóa hết ({calculatedActiveCount})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer"
              title="Đóng (Esc)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* INLINE PROMPT: Save Custom Filter */}
        {isSavingFilter && (
          <div className="shrink-0 flex flex-wrap items-center gap-2 px-2.5 sm:px-3.5 py-2 bg-blue-50/70 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-900">
            <span className="text-xs font-medium text-blue-900 dark:text-blue-200 shrink-0">
              Đặt tên bộ lọc:
            </span>
            <input
              type="text"
              autoFocus
              value={filterNameToSave}
              onChange={(e) => setFilterNameToSave(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveCustomFilter();
                if (e.key === 'Escape') setIsSavingFilter(false);
              }}
              placeholder="VD: Task quan trọng tuần này..."
              className="flex-1 min-w-[140px] h-[23px] text-xs px-2 rounded border border-blue-300 dark:border-blue-700 bg-background outline-none focus:ring-1 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={saveCustomFilter}
              disabled={!filterNameToSave.trim()}
              className="h-[23px] px-2.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              Lưu
            </button>
            <button
              type="button"
              onClick={() => setIsSavingFilter(false)}
              className="h-[23px] px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Hủy
            </button>
          </div>
        )}

        {/* TAB 1: BASIC (Jira 2-pane Split View) */}
        {activeTab === 'basic' && (
          // Mobile (<640px): xếp dọc — danh sách trường ở trên (giới hạn cao), giá trị ở dưới.
          // ≥640px: 2 cột 5/7 như Jira. Chiều cao co giãn (basis 370px) theo max-h của popover.
          <div className="flex-1 min-h-[220px] basis-[370px] flex flex-col sm:grid sm:grid-cols-12 overflow-hidden">
            {/* LEFT COLUMN: Active Fields List (width 5/12) */}
            <div className="shrink-0 max-h-[38%] sm:max-h-none sm:col-span-5 border-b sm:border-b-0 sm:border-r border-border/70 p-2 overflow-y-auto flex flex-col justify-between bg-muted/10">
              <div className="space-y-0.5">
                {visibleFields.map((field) => {
                  const isSelected = selectedFieldId === field.id;
                  const Icon = field.icon;
                  return (
                    <div
                      key={field.id}
                      role="button"
                      tabIndex={0}
                      aria-label={field.label}
                      onClick={() => {
                        setSelectedFieldId(field.id);
                        setValueSearch('');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          setSelectedFieldId(field.id);
                          setValueSearch('');
                        }
                      }}
                      className={cn(
                        'group flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors',
                        isSelected
                          ? 'bg-blue-600 text-white font-semibold shadow-xs'
                          : 'text-foreground hover:bg-muted'
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon
                          className={cn(
                            'h-3.5 w-3.5 shrink-0',
                            isSelected ? 'text-white' : 'text-muted-foreground'
                          )}
                        />
                        <span className="truncate">{field.label}</span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {field.badgeText && (
                          <span
                            className={cn(
                              'flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold',
                              isSelected
                                ? 'bg-white text-blue-700'
                                : 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-200'
                            )}
                          >
                            {field.badgeText}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => removeField(field.id, e)}
                          className={cn(
                            'p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity',
                            isSelected && 'hover:bg-blue-700 text-white'
                          )}
                          title="Ẩn trường này khỏi bộ lọc"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* "+ Thêm trường lọc" (+ Add Field Dropdown with Search) */}
              <div className="pt-2 border-t border-border/50 mt-2 relative">
                {isAddFieldOpen ? (
                  <div className="p-1 rounded-lg border border-border/80 bg-popover shadow-md space-y-1">
                    <div className="relative">
                      <Search className="h-3 w-3 absolute left-2 top-2 text-muted-foreground" />
                      <input
                        type="text"
                        autoFocus
                        value={fieldSearch}
                        onChange={(e) => setFieldSearch(e.target.value)}
                        placeholder="Tìm trường lọc..."
                        className="w-full h-[23px] pl-6 pr-2 text-xs bg-muted/40 rounded border-none outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                    <div className="max-h-36 overflow-y-auto space-y-0.5">
                      {availableToAddFields.length === 0 ? (
                        <p className="text-[11px] text-muted-foreground text-center py-2">
                          Đã thêm hết các trường
                        </p>
                      ) : (
                        availableToAddFields.map((def) => {
                          const Icon = def.icon;
                          return (
                            <button
                              key={def.id}
                              type="button"
                              onClick={() => addField(def.id)}
                              className="w-full flex items-center gap-2 px-2 py-1 rounded text-xs text-left hover:bg-muted text-foreground cursor-pointer"
                            >
                              <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                              <span>{def.label}</span>
                            </button>
                          );
                        })
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsAddFieldOpen(false)}
                      className="w-full text-center text-[10px] text-muted-foreground hover:underline py-1"
                    >
                      Đóng
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsAddFieldOpen(true)}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-md border border-dashed border-border/80 text-xs font-semibold text-blue-600 dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Thêm trường lọc (+ Add field)</span>
                  </button>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: Field Value Options (width 7/12) */}
            <div className="flex-1 min-h-0 sm:col-span-7 p-2.5 sm:p-3.5 overflow-y-auto">{renderRightValuePicker()}</div>
          </div>
        )}

        {/* TAB 2: SAVED FILTERS */}
        {activeTab === 'saved' && (
          <div className="flex-1 min-h-[220px] basis-[370px] overflow-y-auto p-3 sm:p-4 space-y-4">
            {/* Presets */}
            {presets.length > 0 && (
              <div className="space-y-2">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                  Bộ lọc mẫu (Presets)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {presets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        onChange(preset.patch);
                        setOpen(false);
                      }}
                      className="flex flex-col items-start p-2.5 rounded-lg border border-border/70 bg-card hover:bg-muted/60 transition-colors text-left cursor-pointer group"
                    >
                      <div className="flex items-center gap-1.5 w-full">
                        <Bookmark className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                        <span className="text-xs font-semibold text-foreground group-hover:text-blue-600">
                          {preset.name}
                        </span>
                      </div>
                      {preset.description && (
                        <p className="text-[10px] text-muted-foreground mt-0.5 line-clamp-1">
                          {preset.description}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Custom Saved Filters */}
            <div className="space-y-2">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                Bộ lọc đã lưu của bạn ({customFilters.length})
              </span>
              {customFilters.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground border border-dashed rounded-lg">
                  <BookmarkPlus className="h-6 w-6 text-muted-foreground/40 mx-auto mb-1.5" />
                  <p>Chưa có bộ lọc tùy biến nào được lưu.</p>
                  <p className="text-[11px] text-muted-foreground/80 mt-0.5">
                    Chọn các tiêu chí ở tab Cơ bản rồi nhấn nút &quot;Lưu&quot; ở góc trên.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {customFilters.map((filter) => (
                    <div
                      key={filter.id}
                      onClick={() => {
                        onChange(filter.patch);
                        setOpen(false);
                      }}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-border/70 bg-card hover:bg-muted/50 transition-colors cursor-pointer group"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Bookmark className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span className="text-xs font-semibold text-foreground truncate group-hover:text-blue-600">
                          {filter.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => deleteCustomFilter(filter.id, e)}
                        className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                        title="Xóa bộ lọc đã lưu này"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* FOOTER: Shortcut Hint + Match Count + Apply & Close */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-2.5 sm:px-3.5 py-2 border-t border-border/70 bg-muted/20 text-xs text-muted-foreground">
          <div className="hidden sm:flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border/80 text-[10px] font-mono text-foreground font-semibold">
              Shift + F
            </kbd>
            <span className="text-[11px]">để mở hoặc đóng bộ lọc</span>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto">
            {matchCount !== undefined && (
              <span className="text-[11px] font-medium text-foreground">
                <strong>{matchCount}</strong> {matchUnitLabel} phù hợp
              </span>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer shadow-xs"
            >
              Áp dụng & Đóng
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
