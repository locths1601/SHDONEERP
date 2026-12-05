import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Loader2, Search, UserRound, X } from 'lucide-react';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Switch } from '@/components/ui/switch';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CONTROL_FOCUS, CONTROL_HEIGHT, FIELD_HELP } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { crmService } from '@/features/crm/service';
import {
  channelLabel,
  COMM_CHANNELS,
  COMM_MESSAGE_CLASSES,
  getExternalStatusMeta,
  getMessageClassMeta,
  getTemplateStatusMeta,
  getVersionStatusMeta,
  type ContentCounter,
} from '../helpers';
import { useCommBrands } from '../hooks';

// ------------------------------------------------------------------ badges

export const VersionStatusBadge: React.FC<{ status?: string | null; size?: 'sm' | 'md' }> = ({ status, size = 'sm' }) => {
  if (!status) return <span className="text-slate-400 text-xs">—</span>;
  const m = getVersionStatusMeta(status);
  return <StatusBadge status={status} label={m.label} tone={m.tone} size={size} />;
};

export const TemplateStatusBadge: React.FC<{ status: string; size?: 'sm' | 'md' }> = ({ status, size = 'sm' }) => {
  const m = getTemplateStatusMeta(status);
  return <StatusBadge status={status} label={m.label} tone={m.tone} size={size} />;
};

export const MessageClassBadge: React.FC<{ messageClass: string }> = ({ messageClass }) => {
  const m = getMessageClassMeta(messageClass);
  return <StatusBadge status={messageClass} label={m.label} tone={m.tone} size="sm" />;
};

export const ExternalStatusBadge: React.FC<{ status?: string | null }> = ({ status }) => {
  if (!status) return null;
  const m = getExternalStatusMeta(status);
  return <StatusBadge status={status} label={m.label} tone={m.tone} size="sm" />;
};

export const ActiveBadge: React.FC<{ active: boolean }> = ({ active }) => (
  <StatusBadge status={active ? 'Active' : 'Inactive'} label={active ? 'Đang dùng' : 'Ngừng'} size="sm" />
);

// ------------------------------------------------------------------ tuỳ chọn

export const CHANNEL_OPTIONS: SelectOption[] = COMM_CHANNELS.map((c) => ({ value: c, label: channelLabel(c) }));
export const MESSAGE_CLASS_OPTIONS: SelectOption[] = COMM_MESSAGE_CLASSES.map((c) => ({ value: c, label: getMessageClassMeta(c).label, sublabel: c }));
export const LANGUAGE_OPTIONS: SelectOption[] = [
  { value: 'vi', label: 'Tiếng Việt' },
  { value: 'en', label: 'English' },
  { value: 'ko', label: '한국어' },
  { value: 'ja', label: '日本語' },
];

interface BrandSelectProps {
  label?: string;
  ariaLabel?: string;
  value?: string | null;
  onChange: (code: string) => void;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  isClearable?: boolean;
  size?: 'sm' | 'md';
  containerClassName?: string;
  activeOnly?: boolean;
  helperText?: string;
}

/** Chọn thương hiệu theo MÃ (danh mục Comm_Brands — đọc được với mọi người đăng nhập). */
export const BrandSelect: React.FC<BrandSelectProps> = ({ label = 'Thương hiệu', activeOnly = true, ...p }) => {
  const q = useCommBrands();
  const options: SelectOption[] = useMemo(
    () =>
      (q.data ?? [])
        .filter((b) => !activeOnly || b.isActive || b.code === p.value)
        .map((b) => ({ value: b.code, label: b.name, sublabel: b.code + (b.isActive ? '' : ' · ngừng') })),
    [q.data, activeOnly, p.value]
  );
  return (
    <CustomSelect
      label={p.ariaLabel ? undefined : label}
      ariaLabel={p.ariaLabel}
      options={options}
      value={p.value || null}
      onChange={p.onChange}
      error={p.error}
      helperText={p.helperText}
      required={p.required}
      disabled={p.disabled || q.isLoading}
      placeholder={q.isLoading ? 'Đang tải…' : q.isError ? 'Không tải được thương hiệu' : p.placeholder ?? 'Chọn thương hiệu'}
      searchable
      isClearable={p.isClearable}
      size={p.size}
      containerClassName={p.containerClassName}
      modal={false}
    />
  );
};

// ------------------------------------------------------------------ dòng bật/tắt

export const ToggleRow: React.FC<{ label: string; hint?: React.ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }> = ({
  label,
  hint,
  checked,
  onChange,
  disabled,
}) => (
  <label className={cn('flex items-start gap-3 min-w-0', disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer')}>
    <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={label} className="mt-0.5 shrink-0" />
    <span className="min-w-0">
      <span className="block text-[13px] font-medium text-slate-800 dark:text-slate-100">{label}</span>
      {hint && <span className={FIELD_HELP + ' !mt-0 block'}>{hint}</span>}
    </span>
  </label>
);

// ------------------------------------------------------------------ bộ đếm ký tự

export const CounterText: React.FC<{ counter: ContentCounter; className?: string }> = ({ counter, className }) => (
  <span
    title={counter.title}
    aria-live="polite"
    className={cn(
      'text-[11px] tabular-nums whitespace-nowrap',
      counter.tone === 'error' ? 'text-rose-600 dark:text-rose-400 font-semibold' : counter.tone === 'warn' ? 'text-amber-700 dark:text-amber-300' : 'text-slate-500',
      className
    )}
  >
    {counter.text}
  </span>
);

// ------------------------------------------------------------------ chọn lead (xem trước)

export interface PickedLead {
  id: string;
  label: string;
}

/**
 * Tìm lead (GET /crm/leads?searchTerm=) để xem trước mẫu với dữ liệu thật.
 * Danh sách đã lọc theo phạm vi xem của người dùng; không có quyền xem lead → báo trong ô.
 */
export const LeadPicker: React.FC<{ value: PickedLead | null; onChange: (v: PickedLead | null) => void; disabled?: boolean }> = ({ value, onChange, disabled }) => {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setTerm(text.trim()), 300);
    return () => window.clearTimeout(t);
  }, [text]);
  const q = useQuery({
    queryKey: ['crm', 'leads', 'comm-preview-picker', term],
    queryFn: () => crmService.getLeads({ searchTerm: term || undefined, pageNumber: 1, pageSize: 8 }),
    enabled: open,
    staleTime: 30_000,
    retry: false,
  });
  const items = q.data?.items ?? [];
  const forbidden = (q.error as { status?: number } | null)?.status === 403;

  return (
    <div className="flex items-center gap-1 min-w-0">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label="Chọn lead để xem trước"
            title={value ? value.label : 'Chọn lead để xem trước'}
            className={cn(
              'flex-1 min-w-0 inline-flex items-center gap-1.5 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-left disabled:opacity-60',
              CONTROL_HEIGHT.sm,
              CONTROL_FOCUS
            )}
          >
            <UserRound className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className={cn('truncate flex-1', !value && 'text-slate-400')}>{value ? value.label : 'Chọn lead…'}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" sideOffset={4} className="w-[min(92vw,340px)] p-2 space-y-1.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Tìm mã, tên, SĐT, email lead…"
              aria-label="Tìm lead"
              className={cn('w-full pl-8 pr-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none', CONTROL_HEIGHT.sm, CONTROL_FOCUS)}
            />
          </div>
          <div className="max-h-64 overflow-y-auto" role="listbox" aria-label="Kết quả tìm lead">
            {q.isFetching && !items.length ? (
              <p className="flex items-center gap-1.5 px-2 py-3 text-xs text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang tìm…
              </p>
            ) : forbidden ? (
              <p className="px-2 py-3 text-xs text-slate-500">Bạn không có quyền xem lead — dùng dữ liệu mẫu để xem trước.</p>
            ) : q.isError ? (
              <p className="px-2 py-3 text-xs text-rose-600">Không tải được danh sách lead.</p>
            ) : items.length === 0 ? (
              <p className="px-2 py-3 text-xs text-slate-500">{term ? 'Không có lead phù hợp.' : 'Nhập từ khoá để tìm lead.'}</p>
            ) : (
              items.map((l) => {
                const selected = value?.id === l.id;
                return (
                  <button
                    key={l.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onChange({ id: l.id, label: `${l.leadCode} · ${l.fullName}` });
                      setOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded text-left hover:bg-slate-100 dark:hover:bg-slate-800 min-w-0"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] truncate">{l.fullName}</span>
                      <span className="block text-[11px] text-slate-500 truncate font-mono">
                        {l.leadCode}
                        {l.programName ? ` · ${l.programName}` : ''}
                      </span>
                    </span>
                    {selected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </PopoverContent>
      </Popover>
      {value && (
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label="Bỏ chọn lead"
          title="Bỏ chọn lead"
          className="inline-flex items-center justify-center h-[26px] w-[26px] rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};
