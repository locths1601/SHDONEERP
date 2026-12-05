import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Palette,
  Plus,
  Trash2,
  Check,
  RotateCcw,
  Info,
  ChevronUp,
  ChevronDown,
  Copy,
  X,
  Search,
  Tags,
  SlidersHorizontal,
  CalendarClock,
  Wand2,
  Ban,
  MoreHorizontal,
  Pencil,
  Flame,
  UserX,
  CheckCircle2,
  Lightbulb,
  Eye,
  ArrowRight,
} from 'lucide-react';
import { ConditionalColorRule, ConditionalCondition, Operator, DataGridColumn } from './types';
import {
  PRESET_COLORS,
  CFFieldInfo,
  CFOption,
  CFSuggestion,
  getRuleConditions,
  getOperatorsForField,
  getDefaultOperatorForField,
  getDefaultValue,
  getValueInputForField,
  getOperatorPhrase,
  getStyleFromColor,
  getTextColor,
  buildRuleStyle,
  buildSmartSuggestions,
  matchRule,
  extractCellValue,
  resolveFieldInfo,
  isEligibleFormattingColumn,
  suggestColorForOption,
} from './conditionalFormatting';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export interface ConditionalFormattingModalProps<T = any> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rules: ConditionalColorRule[];
  onRulesChange: (rules: ConditionalColorRule[]) => void;
  columns: DataGridColumn<T>[];
  /** Dữ liệu grid: gợi ý giá trị danh mục, nhận diện kiểu cột, đếm số dòng khớp */
  data?: T[];
}

const newId = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

const selectClass =
  'h-8 px-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer min-w-0';
const inputClass =
  'h-8 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:ring-1 focus:ring-blue-500 min-w-0';

/** Số giá trị tối đa hiển thị dạng nút bấm trực tiếp (nhiều hơn thì dùng danh sách thả xuống) */
const INLINE_CHIP_LIMIT = 8;

// =====================================================================
// Small building blocks
// =====================================================================

function SectionLabel({ step, children }: { step?: number; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
      {step !== undefined && (
        <span className="w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] inline-flex items-center justify-center shrink-0">{step}</span>
      )}
      {children}
    </div>
  );
}

function Segmented<V extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: V;
  options: { value: V; label: string }[];
  onChange: (v: V) => void;
  ariaLabel: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`h-[23px] px-3 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
              active
                ? 'bg-white dark:bg-slate-700 text-blue-700 dark:text-sky-300 shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function OnOffSwitch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={checked ? 'Đang bật — bấm để tắt' : 'Đang tắt — bấm để bật'}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
        checked ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-600'
      }`}
    >
      <span className={`block h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
    </button>
  );
}

/** Bảng màu hiển thị trực tiếp — bấm một lần là chọn */
function ColorSwatches({
  value,
  onChange,
  mode,
  label,
}: {
  value?: string;
  onChange: (color: string) => void;
  mode: 'bg' | 'text';
  label: string;
}) {
  const current = (value || '').toLowerCase();
  const hasValue = Boolean(value && value !== 'none');
  const isPreset = PRESET_COLORS.some((p) => (mode === 'bg' ? p.hex : p.textColorLight).toLowerCase() === current);
  const custom = hasValue && !isPreset;
  const swatchBase = 'w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer transition-transform hover:scale-110';

  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        role="radio"
        aria-checked={!hasValue}
        title={mode === 'bg' ? 'Không tô nền' : 'Giữ màu chữ mặc định'}
        onClick={() => onChange('')}
        className={`${swatchBase} border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 ${!hasValue ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-slate-900' : ''}`}
      >
        <Ban className="w-3.5 h-3.5 text-slate-400" />
      </button>
      {PRESET_COLORS.map((p) => {
        const color = mode === 'bg' ? p.hex : p.textColorLight;
        const selected = current === color.toLowerCase();
        const bg = mode === 'bg' ? getStyleFromColor(color) : {};
        return (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={p.name}
            title={p.name}
            onClick={() => onChange(color)}
            style={mode === 'bg' ? { backgroundColor: bg.backgroundColor, borderColor: bg.borderColor } : undefined}
            className={`${swatchBase} ${mode === 'text' ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800' : ''} ${
              selected ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-slate-900' : ''
            }`}
          >
            {mode === 'text' ? (
              <span className="font-bold text-sm" style={{ color: getTextColor(color) }}>A</span>
            ) : (
              selected && <Check className="w-3.5 h-3.5 text-slate-700 dark:text-slate-100" />
            )}
          </button>
        );
      })}
      <label
        title="Chọn màu khác"
        className={`${swatchBase} relative overflow-hidden border-slate-200 dark:border-slate-700 ${custom ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-slate-900' : ''}`}
        style={
          custom
            ? mode === 'bg'
              ? { backgroundColor: getStyleFromColor(value!).backgroundColor }
              : { color: value }
            : { background: 'conic-gradient(#f87171, #fbbf24, #4ade80, #38bdf8, #a78bfa, #f87171)' }
        }
      >
        {custom && mode === 'text' && <span className="font-bold text-sm">A</span>}
        <input
          type="color"
          aria-label="Chọn màu khác"
          value={value && /^#[0-9a-f]{6}/i.test(value) ? value.slice(0, 7) : '#3b82f6'}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 opacity-0 cursor-pointer"
        />
      </label>
    </div>
  );
}

function OptionMultiSelect({
  options,
  value,
  onChange,
}: {
  options: CFOption[];
  value: any;
  onChange: (values: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const selected: string[] = (Array.isArray(value) ? value : value ? [value] : []).map(String);
  const isSelected = (v: string) => selected.some((s) => s.toLowerCase() === v.toLowerCase());

  // Giữ lại giá trị đã lưu nhưng không còn trong dữ liệu
  const allOptions = useMemo(() => {
    const list = [...options];
    selected.forEach((s) => {
      if (!list.some((o) => o.value.toLowerCase() === s.toLowerCase())) list.push({ value: s, label: s, count: 0 });
    });
    return list;
  }, [options, selected]);

  const toggle = (v: string) => {
    onChange(isSelected(v) ? selected.filter((s) => s.toLowerCase() !== v.toLowerCase()) : [...selected, v]);
  };

  // Ít giá trị: hiện luôn dạng nút bấm, không cần mở danh sách
  if (allOptions.length <= INLINE_CHIP_LIMIT) {
    return (
      <div className="flex flex-wrap gap-1" role="group" aria-label="Chọn giá trị">
        {allOptions.map((o) => {
          const on = isSelected(o.value);
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(o.value)}
              className={`h-[23px] px-2 inline-flex items-center gap-1 rounded-md border text-xs cursor-pointer transition-colors ${
                on
                  ? 'border-blue-400 bg-blue-50 text-blue-700 font-semibold dark:bg-blue-950/60 dark:text-sky-300 dark:border-blue-700'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300'
              }`}
            >
              {on ? <Check className="w-3 h-3" /> : o.color && <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: o.color }} />}
              {o.label}
            </button>
          );
        })}
      </div>
    );
  }

  const filtered = search.trim()
    ? allOptions.filter((o) => `${o.label} ${o.value}`.toLowerCase().includes(search.trim().toLowerCase()))
    : allOptions;
  const labelOf = (v: string) => allOptions.find((o) => o.value.toLowerCase() === v.toLowerCase())?.label ?? v;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={`${inputClass} w-full flex items-center gap-1 text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/60`}>
          <span className="flex-1 min-w-0 flex items-center gap-1 overflow-hidden">
            {selected.length === 0 ? (
              <span className="text-slate-400">Chọn giá trị...</span>
            ) : (
              <>
                {selected.slice(0, 2).map((s) => (
                  <span key={s} className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-sky-300 text-[11px] font-semibold truncate max-w-[110px]">
                    {labelOf(s)}
                  </span>
                ))}
                {selected.length > 2 && <span className="text-[11px] font-semibold text-slate-500 shrink-0">+{selected.length - 2}</span>}
              </>
            )}
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl rounded-xl z-[100]">
        <div className="relative mb-1.5">
          <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm giá trị..."
            className="w-full h-[23px] pl-6 pr-2 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
        <div className="flex items-center justify-between px-1 pb-1 mb-1 border-b border-slate-100 dark:border-slate-800 text-[10px] font-semibold text-slate-500">
          <button type="button" className="hover:text-blue-600 cursor-pointer" onClick={() => onChange(Array.from(new Set([...selected, ...filtered.map((o) => o.value)])))}>
            Chọn tất cả
          </button>
          <button type="button" className="hover:text-rose-600 cursor-pointer" onClick={() => onChange([])}>
            Bỏ chọn
          </button>
        </div>
        <div className="max-h-56 overflow-y-auto space-y-0.5">
          {filtered.length === 0 ? (
            <div className="py-3 text-center text-slate-400 text-[11px]">Không có giá trị nào</div>
          ) : (
            filtered.map((o) => (
              <label key={o.value} className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-slate-700 dark:text-slate-300">
                <Checkbox checked={isSelected(o.value)} onCheckedChange={() => toggle(o.value)} className="h-3.5 w-3.5" />
                {o.color && <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: o.color }} />}
                <span className="truncate flex-1">{o.label}</span>
                {o.count > 0 && <span className="text-[10px] text-slate-400 tabular-nums">{o.count}</span>}
              </label>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ValueEditor({
  condition,
  info,
  onChange,
}: {
  condition: ConditionalCondition;
  info?: CFFieldInfo;
  onChange: (value: any) => void;
}) {
  const input = getValueInputForField(condition.operator, info);
  const datalistId = `cf-dl-${condition.id}`;

  switch (input) {
    case 'none':
      return null;
    case 'options':
      return <OptionMultiSelect options={info?.options ?? []} value={condition.value} onChange={onChange} />;
    case 'option': {
      const opts = info?.options ?? [];
      const current = condition.value == null ? '' : String(condition.value);
      const missing = current !== '' && !opts.some((o) => o.value === current);
      return (
        <select value={current} onChange={(e) => onChange(e.target.value)} className={`${selectClass} w-full`} aria-label="Giá trị">
          <option value="">Chọn giá trị...</option>
          {missing && <option value={current}>{current}</option>}
          {opts.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
              {o.count > 0 ? ` (${o.count})` : ''}
            </option>
          ))}
        </select>
      );
    }
    case 'range': {
      const range = condition.value && typeof condition.value === 'object' ? condition.value : { from: '', to: '' };
      const type = info?.kind === 'date' ? 'date' : 'number';
      return (
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] text-slate-500 shrink-0">từ</span>
          <input type={type} value={range.from ?? ''} aria-label="Từ" onChange={(e) => onChange({ ...range, from: e.target.value })} className={`${inputClass} flex-1 w-0`} />
          <span className="text-[11px] text-slate-500 shrink-0">đến</span>
          <input type={type} value={range.to ?? ''} aria-label="Đến" onChange={(e) => onChange({ ...range, to: e.target.value })} className={`${inputClass} flex-1 w-0`} />
        </div>
      );
    }
    case 'days':
      return (
        <div className="flex items-center gap-1.5 min-w-0">
          <input
            type="number"
            min={0}
            aria-label="Số ngày"
            value={condition.value ?? ''}
            onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
            className={`${inputClass} w-20`}
          />
          <span className="text-[11px] text-slate-500 shrink-0">ngày</span>
        </div>
      );
    case 'date':
      return <input type="date" aria-label="Ngày" value={condition.value ?? ''} onChange={(e) => onChange(e.target.value)} className={`${inputClass} w-full`} />;
    case 'number':
      return <input type="number" aria-label="Giá trị" placeholder="Nhập số..." value={condition.value ?? ''} onChange={(e) => onChange(e.target.value)} className={`${inputClass} w-full`} />;
    default:
      return (
        <>
          <input
            type="text"
            aria-label="Giá trị"
            list={info?.options.length ? datalistId : undefined}
            placeholder="Nhập từ cần tìm..."
            value={condition.value ?? ''}
            onChange={(e) => onChange(e.target.value)}
            className={`${inputClass} w-full`}
          />
          {info && info.options.length > 0 && (
            <datalist id={datalistId}>
              {info.options.slice(0, 100).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </datalist>
          )}
        </>
      );
  }
}

function TextStyleControls({ rule, onChange }: { rule: ConditionalColorRule; onChange: (patch: Partial<ConditionalColorRule>) => void }) {
  const [open, setOpen] = useState(false);
  const textColor = getTextColor(rule.textColor);
  const toggleClass = (active?: boolean) =>
    `h-7 px-2.5 inline-flex items-center gap-1 rounded-lg border text-xs cursor-pointer transition-colors ${
      active
        ? 'border-blue-400 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-sky-300 dark:border-blue-700'
        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/60'
    }`;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className={toggleClass(Boolean(rule.textColor))} aria-label="Màu chữ">
            <span className="font-bold text-sm leading-none" style={{ color: textColor }}>A</span>
            Màu chữ
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl rounded-xl z-[100]">
          <div className="text-[11px] font-bold text-slate-500 mb-2">Màu chữ</div>
          <ColorSwatches
            mode="text"
            label="Màu chữ"
            value={rule.textColor}
            onChange={(c) => {
              onChange({ textColor: c || undefined });
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      <button type="button" aria-pressed={!!rule.bold} className={toggleClass(rule.bold)} onClick={() => onChange({ bold: !rule.bold || undefined })}>
        <span className="font-bold">Đậm</span>
      </button>
      <button type="button" aria-pressed={!!rule.italic} className={toggleClass(rule.italic)} onClick={() => onChange({ italic: !rule.italic || undefined })}>
        <span className="italic">Nghiêng</span>
      </button>
      <button
        type="button"
        aria-pressed={!!rule.strikethrough}
        className={toggleClass(rule.strikethrough)}
        onClick={() => onChange({ strikethrough: !rule.strikethrough || undefined })}
      >
        <span className="line-through">Gạch ngang</span>
      </button>
    </div>
  );
}

function ScopePicker({
  scope,
  onChange,
  fields,
  defaultCellField,
}: {
  scope: string;
  onChange: (scope: string) => void;
  fields: CFFieldInfo[];
  defaultCellField?: string;
}) {
  const isRow = !scope || scope === 'row';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        ariaLabel="Phạm vi tô màu"
        value={isRow ? 'row' : 'cell'}
        options={[
          { value: 'row', label: 'Cả dòng' },
          { value: 'cell', label: 'Chỉ một ô' },
        ]}
        onChange={(v) => onChange(v === 'row' ? 'row' : defaultCellField || fields[0]?.id || 'row')}
      />
      {!isRow && (
        <>
          <span className="text-[11px] text-slate-500">ở cột</span>
          <select value={scope} onChange={(e) => onChange(e.target.value)} className={`${selectClass} w-44`} aria-label="Cột được tô">
            {!fields.some((f) => f.id === scope) && <option value={scope}>{scope}</option>}
            {fields.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </>
      )}
    </div>
  );
}

function MoreOptions({ rule, onChange }: { rule: ConditionalColorRule; onChange: (patch: Partial<ConditionalColorRule>) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
      >
        {open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        Tùy chọn khác
      </button>
      {open && (
        <div className="mt-2 space-y-2 pl-4">
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="shrink-0 w-20">Đặt tên</span>
            <input
              type="text"
              value={rule.name ?? ''}
              onChange={(e) => onChange({ name: e.target.value || undefined })}
              placeholder="VD: Việc gấp"
              className={`${inputClass} flex-1 max-w-xs`}
              aria-label="Tên quy tắc"
            />
          </label>
          <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <Checkbox
              checked={!!rule.stopIfTrue}
              onCheckedChange={(checked) => onChange({ stopIfTrue: Boolean(checked) || undefined })}
              className="h-3.5 w-3.5 mt-0.5"
            />
            <span>Dòng đã được tô bởi quy tắc này thì không áp dụng các quy tắc nằm bên dưới</span>
          </label>
        </div>
      )}
    </div>
  );
}

// =====================================================================
// Main modal
// =====================================================================

const SUGGESTION_ICON: Record<string, React.ReactNode> = {
  overdue: <CalendarClock className="w-4 h-4 text-rose-500" />,
  'due-soon': <CalendarClock className="w-4 h-4 text-amber-500" />,
  'high-priority': <Flame className="w-4 h-4 text-orange-500" />,
  unassigned: <UserX className="w-4 h-4 text-amber-500" />,
  done: <CheckCircle2 className="w-4 h-4 text-slate-400" />,
};

export function ConditionalFormattingModal<T = any>({
  open,
  onOpenChange,
  rules,
  onRulesChange,
  columns,
  data = [],
}: ConditionalFormattingModalProps<T>) {
  const eligibleColumns = useMemo(() => columns.filter(isEligibleFormattingColumn), [columns]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const addPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setShowAdd(false);
      setConfirmClear(false);
    }
  }, [open]);

  useEffect(() => {
    if (showAdd) addPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [showAdd]);

  // Kiểu dữ liệu + danh sách giá trị của từng cột (chỉ tính khi mở modal)
  const fieldInfos = useMemo(() => {
    const map = new Map<string, CFFieldInfo>();
    if (!open) return map;
    eligibleColumns.forEach((col) => map.set(col.id, resolveFieldInfo(col, data, columns)));
    return map;
  }, [open, eligibleColumns, data, columns]);

  const fieldList = useMemo(() => eligibleColumns.map((c) => fieldInfos.get(c.id)).filter(Boolean) as CFFieldInfo[], [eligibleColumns, fieldInfos]);
  // Cột danh mục khai báo rõ (select / enum) đứng trước cột text được suy luận
  const categoricalFields = useMemo(
    () => fieldList.filter((f) => f.categorical && f.options.length > 1).sort((a, b) => Number(b.kind === 'enum') - Number(a.kind === 'enum')),
    [fieldList]
  );
  const suggestions = useMemo(() => buildSmartSuggestions(fieldList), [fieldList]);
  // Cột "tiêu đề" dùng để minh họa dòng trong phần xem trước
  const primaryField =
    fieldList.find((f) => f.kind === 'text' && !f.categorical && /(tiêu đề|tên|title|name|subject|nội dung)/i.test(`${f.id} ${f.label}`)) ??
    fieldList.find((f) => f.kind === 'text' && !f.categorical) ??
    fieldList[0];

  // Số dòng khớp từng quy tắc
  const matchCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!open) return counts;
    rules.forEach((rule) => {
      let n = 0;
      for (const row of data) if (matchRule(row, rule, columns).matched) n += 1;
      counts[rule.id] = n;
    });
    return counts;
  }, [open, rules, data, columns]);

  // ---------- Mutations ----------
  const updateRule = (id: string, updates: Partial<ConditionalColorRule>) => onRulesChange(rules.map((r) => (r.id === id ? { ...r, ...updates } : r)));

  const setConditions = (rule: ConditionalColorRule, conditions: ConditionalCondition[]) => {
    const first = conditions[0];
    updateRule(rule.id, {
      conditions,
      field: first?.field ?? '',
      operator: first?.operator ?? 'equals',
      value: first?.value ?? '',
    });
  };

  const makeCondition = (fieldId: string): ConditionalCondition => {
    const operator = getDefaultOperatorForField(fieldInfos.get(fieldId));
    return { id: newId('cond'), field: fieldId, operator, value: getDefaultValue(operator) };
  };

  const autoValueColors = (info?: CFFieldInfo): Record<string, string> => {
    const map: Record<string, string> = {};
    (info?.options ?? []).slice(0, 40).forEach((o, i) => {
      map[o.value] = suggestColorForOption(o, i);
    });
    return map;
  };

  const addRule = (rule: ConditionalColorRule, expand: boolean) => {
    onRulesChange([...rules, rule]);
    setExpandedId(expand ? rule.id : null);
    setShowAdd(false);
  };

  const addValueMapRule = (fieldId: string) =>
    addRule(
      {
        id: newId('rule'),
        kind: 'value_map',
        color: '',
        scope: 'row',
        field: fieldId,
        operator: 'in',
        value: [],
        valueColors: autoValueColors(fieldInfos.get(fieldId)),
        enabled: true,
      },
      true
    );

  const addCustomRule = () => {
    const fieldId = categoricalFields[0]?.id ?? fieldList[0]?.id ?? '';
    const cond = makeCondition(fieldId);
    addRule(
      {
        id: newId('rule'),
        kind: 'condition',
        color: PRESET_COLORS[3].hex,
        scope: 'row',
        field: cond.field,
        operator: cond.operator,
        value: cond.value,
        conditions: [cond],
        match: 'all',
        enabled: true,
      },
      true
    );
  };

  const addSuggestion = (s: CFSuggestion) =>
    addRule(
      {
        ...s.rule,
        id: newId('rule'),
        conditions: s.rule.conditions?.map((c) => ({ ...c, id: newId('cond') })),
      },
      false
    );

  const moveRule = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= rules.length) return;
    const next = [...rules];
    [next[index], next[target]] = [next[target], next[index]];
    onRulesChange(next);
  };

  const duplicateRule = (index: number) => {
    const src = rules[index];
    const copy: ConditionalColorRule = {
      ...src,
      id: newId('rule'),
      name: src.name ? `${src.name} (bản sao)` : undefined,
      conditions: src.conditions?.map((c) => ({ ...c, id: newId('cond') })),
      valueColors: src.valueColors ? { ...src.valueColors } : undefined,
    };
    const next = [...rules];
    next.splice(index + 1, 0, copy);
    onRulesChange(next);
    setExpandedId(copy.id);
  };

  // ---------- Câu mô tả dễ hiểu ----------
  const fieldLabel = (id: string) => fieldInfos.get(id)?.label ?? id;
  const optionLabel = (fieldId: string, v: any) =>
    fieldInfos.get(fieldId)?.options.find((o) => o.value.toLowerCase() === String(v).toLowerCase())?.label ?? String(v);

  const describeValue = (cond: ConditionalCondition): string => {
    const info = fieldInfos.get(cond.field);
    const input = getValueInputForField(cond.operator, info);
    if (input === 'none' || input === 'days') return '';
    if (input === 'options') {
      const list = Array.isArray(cond.value) ? cond.value : [];
      return list.length ? list.map((v) => optionLabel(cond.field, v)).join(', ') : '…';
    }
    if (input === 'range') return `${cond.value?.from || '…'} → ${cond.value?.to || '…'}`;
    if (input === 'option') return cond.value ? optionLabel(cond.field, cond.value) : '…';
    return cond.value === '' || cond.value == null ? '…' : `"${cond.value}"`;
  };

  const scopePhrase = (rule: ConditionalColorRule) =>
    !rule.scope || rule.scope === 'row' ? 'tô cả dòng' : (
      <>
        tô ô <b className="font-semibold text-slate-700 dark:text-slate-200">{fieldLabel(rule.scope)}</b>
      </>
    );

  const renderSentence = (rule: ConditionalColorRule): React.ReactNode => {
    const strong = (s: string) => <b className="font-semibold text-slate-700 dark:text-slate-200">{s}</b>;
    if (rule.kind === 'value_map') {
      return (
        <>
          Mỗi giá trị của {strong(fieldLabel(rule.field))} một màu <ArrowRight className="inline w-3 h-3 mx-0.5" /> {scopePhrase(rule)}
        </>
      );
    }
    const conds = getRuleConditions(rule);
    return (
      <>
        Khi{' '}
        {conds.map((c, i) => {
          const v = describeValue(c);
          return (
            <React.Fragment key={c.id}>
              {i > 0 && <span className="font-semibold text-blue-600 dark:text-sky-400"> {rule.match === 'any' ? 'hoặc' : 'và'} </span>}
              {strong(fieldLabel(c.field))} {getOperatorPhrase(c.operator, c.value)}
              {v && <> {strong(v)}</>}
            </React.Fragment>
          );
        })}{' '}
        <ArrowRight className="inline w-3 h-3 mx-0.5" /> {scopePhrase(rule)}
      </>
    );
  };

  const displayValue = (row: T, fieldId: string): string => {
    const raw = extractCellValue(row, fieldId, columns);
    const col = columns.find((c) => c.id === fieldId);
    const one = (v: any) => {
      if (v && typeof v === 'object') return String(v.label ?? v.name ?? v.value ?? '');
      const label = optionLabel(fieldId, v);
      return label !== String(v) ? label : col?.formatValue ? col.formatValue(v) : String(v ?? '');
    };
    if (raw === null || raw === undefined || raw === '') return '(trống)';
    return Array.isArray(raw) ? raw.map(one).join(', ') : one(raw);
  };

  const enabledCount = rules.filter((r) => r.enabled).length;
  const panelOpen = rules.length === 0 || showAdd;

  // ---------- Render pieces ----------
  const renderAddPanel = () => (
    <div ref={addPanelRef} className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 p-4 space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-sm font-bold text-slate-800 dark:text-slate-100">Bạn muốn tô màu như thế nào?</div>
        {rules.length > 0 && (
          <button type="button" onClick={() => setShowAdd(false)} aria-label="Đóng" className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-white dark:hover:bg-slate-800 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {suggestions.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
            <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
            Làm nổi bật dòng cần chú ý <span className="font-normal text-slate-400">— bấm để thêm ngay</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {suggestions.map((s) => {
              const added = rules.some((r) => r.name === s.rule.name);
              const sample = buildRuleStyle({ ...s.rule, id: s.key } as ConditionalColorRule, s.rule.color);
              return (
                <button
                  key={s.key}
                  type="button"
                  disabled={added}
                  onClick={() => addSuggestion(s)}
                  className="group flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-blue-400 hover:shadow-sm text-left cursor-pointer disabled:cursor-default disabled:opacity-60 disabled:hover:border-slate-200 disabled:hover:shadow-none"
                >
                  <span className="w-8 h-8 rounded-lg bg-slate-50 dark:bg-slate-900 flex items-center justify-center shrink-0">{SUGGESTION_ICON[s.key] ?? <Wand2 className="w-4 h-4" />}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">{s.title}</span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate" title={s.description}>
                      {s.description}
                    </span>
                  </span>
                  <span
                    className="shrink-0 px-1.5 h-6 inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 text-[11px]"
                    style={{ ...sample.style, borderColor: sample.borderColor }}
                  >
                    Mẫu
                  </span>
                  {added ? (
                    <span className="text-[10px] font-semibold text-emerald-600 shrink-0">Đã thêm</span>
                  ) : (
                    <Plus className="w-4 h-4 text-slate-300 group-hover:text-blue-500 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {categoricalFields.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
            <Tags className="w-3.5 h-3.5 text-purple-500" />
            Mỗi giá trị một màu riêng <span className="font-normal text-slate-400">— chọn cột muốn phân biệt</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {categoricalFields.slice(0, 8).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => addValueMapRule(f.id)}
                className="inline-flex items-center gap-1.5 h-[26px] px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-purple-400 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <span className="flex -space-x-1">
                  {f.options.slice(0, 3).map((o, i) => (
                    <span
                      key={o.value}
                      className="w-3 h-3 rounded-full border border-white dark:border-slate-800"
                      style={{ backgroundColor: getStyleFromColor(suggestColorForOption(o, i)).borderColor ?? getStyleFromColor(suggestColorForOption(o, i)).backgroundColor }}
                    />
                  ))}
                </span>
                Mỗi {/^.\p{Ll}/u.test(f.label) ? f.label.charAt(0).toLowerCase() + f.label.slice(1) : f.label} một màu
                <span className="text-[10px] font-normal text-slate-400">({f.options.length})</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="pt-3 border-t border-blue-100 dark:border-blue-900/60">
        <button
          type="button"
          onClick={addCustomRule}
          disabled={fieldList.length === 0}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-sky-400 hover:underline cursor-pointer disabled:opacity-50"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Tự đặt điều kiện
          <span className="font-normal text-slate-500">— chọn cột, điều kiện và màu theo ý bạn</span>
        </button>
      </div>
    </div>
  );

  const renderConditionEditor = (rule: ConditionalColorRule) => {
    const conditions = getRuleConditions(rule);
    return (
      <div className="space-y-2">
        <SectionLabel step={1}>Khi nào thì tô màu?</SectionLabel>
        {conditions.length > 1 && (
          <div className="flex items-center gap-2 text-[11px] text-slate-500 pl-5">
            Tô khi
            <Segmented
              ariaLabel="Cách kết hợp điều kiện"
              value={rule.match ?? 'all'}
              options={[
                { value: 'all', label: 'đúng tất cả' },
                { value: 'any', label: 'đúng một trong' },
              ]}
              onChange={(v) => updateRule(rule.id, { match: v })}
            />
            các điều kiện dưới đây
          </div>
        )}
        <div className="space-y-1.5 pl-5">
          {conditions.map((cond, cIdx) => {
            const info = fieldInfos.get(cond.field);
            const ops = getOperatorsForField(info);
            const opList = ops.includes(cond.operator) ? ops : [cond.operator, ...ops];
            const updateCond = (patch: Partial<ConditionalCondition>) =>
              setConditions(
                rule,
                conditions.map((c) => (c.id === cond.id ? { ...c, ...patch } : c))
              );
            return (
              <div key={cond.id} className="flex flex-wrap items-start gap-1.5">
                <span className="w-9 h-8 inline-flex items-center text-xs font-semibold text-slate-500 shrink-0">
                  {cIdx === 0 ? 'Khi' : rule.match === 'any' ? 'hoặc' : 'và'}
                </span>
                <select
                  value={cond.field}
                  onChange={(e) => {
                    const op = getDefaultOperatorForField(fieldInfos.get(e.target.value));
                    updateCond({ field: e.target.value, operator: op, value: getDefaultValue(op) });
                  }}
                  className={`${selectClass} w-40`}
                  aria-label="Cột"
                >
                  {cond.field && !fieldInfos.has(cond.field) && <option value={cond.field}>{cond.field} (không còn trong bảng)</option>}
                  {fieldList.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <select
                  value={cond.operator}
                  onChange={(e) => {
                    const op = e.target.value as Operator;
                    const prevInput = getValueInputForField(cond.operator, info);
                    const nextInput = getValueInputForField(op, info);
                    updateCond({ operator: op, value: prevInput === nextInput ? cond.value : getDefaultValue(op) });
                  }}
                  className={`${selectClass} w-44`}
                  aria-label="Điều kiện"
                >
                  {opList.map((op) => (
                    <option key={op} value={op}>
                      {getOperatorPhrase(op)}
                    </option>
                  ))}
                </select>
                <div className="flex-1 min-w-[180px]">
                  <ValueEditor condition={cond} info={info} onChange={(value) => updateCond({ value })} />
                </div>
                {conditions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setConditions(rule, conditions.filter((c) => c.id !== cond.id))}
                    title="Bỏ điều kiện này"
                    aria-label={`Bỏ điều kiện ${cIdx + 1}`}
                    className="h-[26px] w-[26px] inline-flex items-center justify-center rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => setConditions(rule, [...conditions, makeCondition(conditions[conditions.length - 1]?.field || fieldList[0]?.id || '')])}
            className="ml-10 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Thêm điều kiện
          </button>
        </div>
      </div>
    );
  };

  const renderPreview = (rule: ConditionalColorRule, count: number) => {
    const isRowScope = !rule.scope || rule.scope === 'row';
    const firstCond = getRuleConditions(rule)[0];
    const secondaryId = !isRowScope ? rule.scope : rule.kind === 'value_map' ? rule.field : firstCond?.field;
    const cols = [primaryField?.id, secondaryId].filter((id, i, arr): id is string => Boolean(id) && arr.indexOf(id) === i);
    const samples: { row: T; bg?: string }[] = [];
    for (const row of data) {
      const m = matchRule(row, rule, columns);
      if (m.matched) samples.push({ row, bg: m.backgroundColor });
      if (samples.length >= 3) break;
    }

    return (
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
          <Eye className="w-3.5 h-3.5" />
          Xem trước trên bảng
        </div>
        {count === 0 ? (
          <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-800 dark:text-amber-300">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            Chưa có dòng nào thỏa điều kiện này{data.length ? ' — thử chọn giá trị khác' : ''}.
          </div>
        ) : (
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-xs">
            {samples.map(({ row, bg }, i) => {
              const { style, borderColor } = buildRuleStyle(rule, bg);
              return (
                <div
                  key={i}
                  className="flex border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-200"
                  style={isRowScope ? { ...style, borderColor } : undefined}
                >
                  {cols.map((id, ci) => (
                    <div
                      key={id}
                      className={`px-2.5 py-1.5 truncate ${ci === 0 ? 'flex-[2]' : 'flex-1 border-l border-slate-100 dark:border-slate-800'}`}
                      style={!isRowScope && id === rule.scope ? style : undefined}
                      title={displayValue(row, id)}
                    >
                      {displayValue(row, id)}
                    </div>
                  ))}
                </div>
              );
            })}
            {count > samples.length && (
              <div className="px-2.5 py-1 text-[11px] text-slate-400 bg-slate-50 dark:bg-slate-800/60">… và {count - samples.length} dòng khác</div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderRuleCard = (rule: ConditionalColorRule, idx: number) => {
    const isValueMap = rule.kind === 'value_map';
    const expanded = expandedId === rule.id;
    const count = matchCounts[rule.id] ?? 0;
    const sample = buildRuleStyle(rule, isValueMap ? '' : rule.color);
    const mapColors = Object.values(rule.valueColors ?? {}).filter(Boolean);

    return (
      <div
        key={rule.id}
        className={`rounded-xl border transition-all ${
          expanded
            ? 'border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 shadow-md'
            : rule.enabled
              ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 hover:border-slate-300 dark:hover:border-slate-700'
              : 'border-slate-200/60 dark:border-slate-800/50 bg-slate-50/60 dark:bg-slate-900/40'
        }`}
      >
        {/* Tóm tắt */}
        <div
          role="button"
          tabIndex={0}
          aria-expanded={expanded}
          onClick={() => setExpandedId(expanded ? null : rule.id)}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) return;
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setExpandedId(expanded ? null : rule.id);
            }
          }}
          className="flex items-center gap-3 px-3 py-2.5 cursor-pointer"
        >
          <OnOffSwitch checked={rule.enabled} onChange={(enabled) => updateRule(rule.id, { enabled })} label="Bật/tắt quy tắc" />
          {isValueMap ? (
            <span className="w-10 h-7 shrink-0 inline-flex items-center justify-center -space-x-1.5" aria-hidden>
              {(mapColors.length ? mapColors : ['']).slice(0, 4).map((c, i) => (
                <span
                  key={i}
                  className="w-4 h-4 rounded-full border-2 border-white dark:border-slate-900"
                  style={{ backgroundColor: c ? getStyleFromColor(c).borderColor ?? getStyleFromColor(c).backgroundColor : '#e2e8f0' }}
                />
              ))}
            </span>
          ) : (
            <span
              aria-hidden
              className="w-10 h-7 shrink-0 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200"
              style={{ ...sample.style, borderColor: sample.borderColor }}
            >
              Aa
            </span>
          )}
          <div className={`flex-1 min-w-0 ${rule.enabled ? '' : 'opacity-60'}`}>
            {rule.name && <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">{rule.name}</div>}
            <div className={`text-xs text-slate-500 dark:text-slate-400 ${expanded ? '' : 'line-clamp-2'}`}>{renderSentence(rule)}</div>
          </div>
          <span
            className={`shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums ${
              !rule.enabled
                ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                : count > 0
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
            }`}
            title="Số dòng trong bảng thỏa quy tắc này"
          >
            {!rule.enabled ? 'Đang tắt' : count > 0 ? `${count} dòng` : 'Chưa khớp dòng nào'}
          </span>
          <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setExpandedId(expanded ? null : rule.id)}
              title={expanded ? 'Thu gọn' : 'Chỉnh sửa'}
              aria-label={expanded ? 'Thu gọn' : 'Chỉnh sửa quy tắc'}
              className={`p-1.5 rounded-md cursor-pointer ${expanded ? 'text-blue-600 bg-blue-50 dark:bg-blue-950/40' : 'text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40'}`}
            >
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
            </button>
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" title="Thêm thao tác" aria-label="Thêm thao tác" className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-48 p-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl rounded-xl z-[100]">
                {[
                  { label: 'Đưa lên trên', icon: <ChevronUp className="w-3.5 h-3.5" />, disabled: idx === 0, run: () => moveRule(idx, -1) },
                  { label: 'Đưa xuống dưới', icon: <ChevronDown className="w-3.5 h-3.5" />, disabled: idx === rules.length - 1, run: () => moveRule(idx, 1) },
                  { label: 'Nhân bản', icon: <Copy className="w-3.5 h-3.5" />, disabled: false, run: () => duplicateRule(idx) },
                ].map((a) => (
                  <button
                    key={a.label}
                    type="button"
                    disabled={a.disabled}
                    onClick={a.run}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-left text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-40 disabled:cursor-default disabled:hover:bg-transparent"
                  >
                    {a.icon}
                    {a.label}
                  </button>
                ))}
              </PopoverContent>
            </Popover>
            <button
              type="button"
              onClick={() => onRulesChange(rules.filter((r) => r.id !== rule.id))}
              title="Xóa quy tắc"
              aria-label="Xóa quy tắc"
              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Chỉnh sửa */}
        {expanded && (
          <div className="px-4 pb-4 pt-3 space-y-4 border-t border-slate-100 dark:border-slate-800">
            {isValueMap ? (
              <ValueMapEditor
                rule={rule}
                info={fieldInfos.get(rule.field)}
                categoricalFields={categoricalFields}
                otherFields={fieldList.filter((f) => !categoricalFields.includes(f))}
                onFieldChange={(fieldId) =>
                  updateRule(rule.id, {
                    field: fieldId,
                    valueColors: autoValueColors(fieldInfos.get(fieldId)),
                    scope: rule.scope === 'row' ? 'row' : fieldId,
                  })
                }
                onColorsChange={(valueColors) => updateRule(rule.id, { valueColors })}
                onAutoColors={() => updateRule(rule.id, { valueColors: autoValueColors(fieldInfos.get(rule.field)) })}
              />
            ) : (
              renderConditionEditor(rule)
            )}

            <div className="space-y-2.5">
              <SectionLabel step={2}>Tô màu như thế nào?</SectionLabel>
              <div className="pl-5 space-y-2.5">
                {!isValueMap && (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="w-16 text-[11px] font-semibold text-slate-500 shrink-0">Màu nền</span>
                    <ColorSwatches mode="bg" label="Màu nền" value={rule.color} onChange={(c) => updateRule(rule.id, { color: c })} />
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <span className="w-16 text-[11px] font-semibold text-slate-500 shrink-0">Tô ở</span>
                  <ScopePicker
                    scope={rule.scope}
                    fields={fieldList}
                    defaultCellField={isValueMap ? rule.field : getRuleConditions(rule)[0]?.field}
                    onChange={(scope) => updateRule(rule.id, { scope })}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="w-16 text-[11px] font-semibold text-slate-500 shrink-0">Chữ</span>
                  <TextStyleControls rule={rule} onChange={(patch) => updateRule(rule.id, patch)} />
                </div>
              </div>
            </div>

            {renderPreview(rule, count)}
            <MoreOptions rule={rule} onChange={(patch) => updateRule(rule.id, patch)} />
          </div>
        )}
      </div>
    );
  };

  // ---------- Render ----------
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl p-0 gap-0 overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl">
        <DialogHeader className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-500 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20 shrink-0">
              <Palette className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-base font-bold text-slate-800 dark:text-slate-100">Tô màu có điều kiện</DialogTitle>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {rules.length === 0
                  ? 'Tự động tô màu các dòng theo nội dung để nhìn nhanh việc nào cần chú ý.'
                  : `Đang dùng ${enabledCount}/${rules.length} quy tắc. Bấm vào một quy tắc để chỉnh sửa — bảng cập nhật ngay.`}
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="p-4 sm:p-5 max-h-[68vh] overflow-y-auto space-y-2.5 scrollbar-thin">
          {rules.map(renderRuleCard)}
          {rules.length > 1 && (
            <p className="flex items-center gap-1.5 px-1 text-[11px] text-slate-400">
              <Info className="w-3 h-3 shrink-0" />
              Nếu một dòng thỏa nhiều quy tắc, quy tắc nằm trên được ưu tiên. Đổi thứ tự trong nút <MoreHorizontal className="inline w-3 h-3" />.
            </p>
          )}
          {panelOpen && renderAddPanel()}
        </div>

        <DialogFooter className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex flex-row flex-wrap items-center justify-between sm:justify-between gap-2 w-full">
          <div className="flex items-center gap-1.5 flex-wrap">
            {rules.length > 0 && !showAdd && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowAdd(true);
                  setExpandedId(null);
                }}
                className="text-xs font-bold gap-1.5 bg-white dark:bg-slate-800 text-blue-600 dark:text-sky-400"
              >
                <Plus className="w-3.5 h-3.5" />
                Thêm quy tắc
              </Button>
            )}
            {rules.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (confirmClear) {
                    onRulesChange([]);
                    setConfirmClear(false);
                    setExpandedId(null);
                  } else {
                    setConfirmClear(true);
                  }
                }}
                onBlur={() => setConfirmClear(false)}
                className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                {confirmClear ? 'Bấm lần nữa để xóa hết' : 'Xóa tất cả'}
              </Button>
            )}
          </div>

          <Button type="button" onClick={() => onOpenChange(false)} size="sm" className="text-xs font-bold px-4 bg-blue-600 hover:bg-blue-700 text-white shadow-xs">
            Xong
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// =====================================================================
// Value map editor (Mỗi giá trị một màu)
// =====================================================================

function ValueTile({ option, color, onChange }: { option: CFOption; color: string; onChange: (color: string) => void }) {
  const [open, setOpen] = useState(false);
  const bg = getStyleFromColor(color);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={`Đổi màu cho "${option.label}"`}
          aria-label={`Đổi màu cho "${option.label}"`}
          className={`group flex items-center gap-2 pl-2 pr-2.5 h-[30px] rounded-md border text-left cursor-pointer transition-shadow hover:shadow-sm ${
            color ? '' : 'border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
          }`}
          style={color ? { backgroundColor: bg.backgroundColor, borderColor: bg.borderColor } : undefined}
        >
          <span
            className={`w-4 h-4 rounded-full shrink-0 flex items-center justify-center ${color ? 'border-2 border-white/80 dark:border-slate-900/60' : 'border border-dashed border-slate-300'}`}
            style={color ? { backgroundColor: bg.borderColor ?? bg.backgroundColor } : undefined}
          />
          <span className={`flex-1 min-w-0 truncate text-xs ${color ? 'font-semibold text-slate-800 dark:text-slate-100' : 'text-slate-500'}`}>{option.label}</span>
          {option.count > 0 && <span className="text-[10px] text-slate-500 tabular-nums shrink-0">{option.count}</span>}
          <Palette className="w-3 h-3 text-slate-400 opacity-0 group-hover:opacity-100 shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl rounded-xl z-[100]">
        <div className="text-[11px] font-bold text-slate-500 mb-2">Màu cho "{option.label}"</div>
        <ColorSwatches
          mode="bg"
          label={`Màu cho ${option.label}`}
          value={color}
          onChange={(c) => {
            onChange(c);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

function ValueMapEditor({
  rule,
  info,
  categoricalFields,
  otherFields,
  onFieldChange,
  onColorsChange,
  onAutoColors,
}: {
  rule: ConditionalColorRule;
  info?: CFFieldInfo;
  categoricalFields: CFFieldInfo[];
  otherFields: CFFieldInfo[];
  onFieldChange: (fieldId: string) => void;
  onColorsChange: (colors: Record<string, string>) => void;
  onAutoColors: () => void;
}) {
  const colors = rule.valueColors ?? {};
  const options: CFOption[] = useMemo(() => {
    const list = [...(info?.options ?? [])];
    Object.keys(colors).forEach((k) => {
      if (!list.some((o) => o.value.toLowerCase() === k.toLowerCase())) list.push({ value: k, label: k, count: 0 });
    });
    return list;
  }, [info, colors]);

  const colorOf = (value: string) => {
    const key = Object.keys(colors).find((k) => k.toLowerCase() === value.toLowerCase());
    return key ? colors[key] : '';
  };

  const setColor = (value: string, color: string) => {
    const next = { ...colors };
    Object.keys(next).forEach((k) => {
      if (k.toLowerCase() === value.toLowerCase()) delete next[k];
    });
    if (color) next[value] = color;
    onColorsChange(next);
  };

  return (
    <div className="space-y-2">
      <SectionLabel step={1}>Phân biệt màu theo cột nào?</SectionLabel>
      <div className="pl-5 space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <select value={rule.field} onChange={(e) => onFieldChange(e.target.value)} className={`${selectClass} w-52`} aria-label="Cột phân biệt màu">
            {rule.field && !categoricalFields.some((f) => f.id === rule.field) && !otherFields.some((f) => f.id === rule.field) && (
              <option value={rule.field}>{rule.field} (không còn trong bảng)</option>
            )}
            {categoricalFields.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
            {otherFields.length > 0 && (
              <optgroup label="Cột khác">
                {otherFields.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <span className="text-[11px] text-slate-400">Bấm vào từng giá trị để đổi màu.</span>
          <div className="ml-auto flex items-center gap-3 text-[11px] font-semibold">
            <button type="button" onClick={onAutoColors} className="inline-flex items-center gap-1 text-blue-600 dark:text-sky-400 hover:underline cursor-pointer">
              <Wand2 className="w-3 h-3" />
              Gợi ý màu lại
            </button>
            <button type="button" onClick={() => onColorsChange({})} className="text-slate-500 hover:text-rose-600 hover:underline cursor-pointer">
              Bỏ hết màu
            </button>
          </div>
        </div>

        {options.length === 0 ? (
          <div className="text-[11px] text-slate-400 italic py-2">Cột này chưa có giá trị nào trong bảng.</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-56 overflow-y-auto pr-1">
            {options.map((o) => (
              <ValueTile key={o.value} option={o} color={colorOf(o.value)} onChange={(c) => setColor(o.value, c)} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default ConditionalFormattingModal;
