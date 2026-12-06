import { useId, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ListChecks, X } from 'lucide-react';
import { Button, CustomSelect, SearchInput } from '@/components/common';
import type { SelectOption } from '@/components/common';
import { Checkbox } from '@/components/ui/checkbox';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { FIELD_ERROR, FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { employeeService } from '@/services/employeeService';
import type { EmployeeLookup } from '@/types/employee';

/** Nhân sự đang làm việc (lookup HRM, quyền hrm.employee.view) — lọc theo pháp nhân nếu có. */
export const useEmployeeLookup = (legalEntityId?: string, enabled = true) =>
  useQuery({
    queryKey: ['ta', 'employee-lookup', legalEntityId ?? 'all'],
    queryFn: async () => (await employeeService.getLookup({ legalEntityId: legalEntityId || undefined, onlyActive: true })) || [],
    enabled,
    staleTime: 5 * 60 * 1000,
  });

/** Tra một nhân viên trong lookup theo id (GUID trên URL có thể khác hoa/thường so với API). */
export function useEmployeeById(employeeId: string | undefined, legalEntityId?: string): EmployeeLookup | undefined {
  const { data } = useEmployeeLookup(legalEntityId, Boolean(employeeId));
  return useMemo(() => {
    if (!employeeId) return undefined;
    const key = employeeId.toLowerCase();
    return (data ?? []).find((e) => e.id.toLowerCase() === key);
  }, [data, employeeId]);
}

export const employeeOption = (e: EmployeeLookup): SelectOption => ({
  value: e.id,
  label: `${e.employeeCode} — ${e.fullName}`,
  sublabel: [e.department, e.legalEntityName].filter(Boolean).join(' · ') || undefined,
});

const norm = (s: string | null | undefined) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

interface EmployeeSelectProps {
  id?: string;
  label?: string;
  required?: boolean;
  /** Tên cho trình đọc màn hình khi không hiện `label` (bộ lọc trên thanh công cụ). */
  ariaLabel?: string;
  title?: string;
  value: string;
  onChange: (employeeId: string) => void;
  legalEntityId?: string;
  error?: string;
  helperText?: string;
  placeholder?: string;
  size?: 'sm' | 'md';
  isClearable?: boolean;
  disabled?: boolean;
  /** Giữ hiển thị nhân viên đang chọn dù không còn trong danh sách lookup. */
  fallbackLabel?: string;
}

/** Ô chọn một nhân viên (có tìm kiếm). */
export function EmployeeSelect({
  id,
  label,
  required,
  ariaLabel,
  title,
  value,
  onChange,
  legalEntityId,
  error,
  helperText,
  placeholder = 'Chọn nhân viên',
  size = 'md',
  isClearable = true,
  disabled,
  fallbackLabel,
}: EmployeeSelectProps) {
  const { data = [], isLoading } = useEmployeeLookup(legalEntityId, !disabled);
  // GUID trên URL có thể khác hoa/thường so với API → so khớp không phân biệt hoa thường.
  const matched = useMemo(
    () => (value ? data.find((e) => e.id.toLowerCase() === value.toLowerCase())?.id : undefined),
    [data, value]
  );
  const options = useMemo(() => {
    const opts = data.map(employeeOption);
    if (value && !matched && fallbackLabel) opts.unshift({ value, label: fallbackLabel });
    return opts;
  }, [data, value, matched, fallbackLabel]);
  return (
    <CustomSelect
      id={id}
      label={label}
      required={required}
      ariaLabel={ariaLabel ?? label ?? 'Chọn nhân viên'}
      title={title}
      options={options}
      value={matched ?? value}
      onChange={onChange}
      placeholder={isLoading ? 'Đang tải nhân viên…' : placeholder}
      searchable
      isClearable={isClearable}
      error={error}
      helperText={helperText}
      size={size}
      disabled={disabled}
      containerClassName="w-full"
    />
  );
}

interface EmployeeMultiSelectProps {
  /** Tiền tố id cho ô tìm (để focus ban đầu) và liên kết nhãn / lỗi. */
  id?: string;
  value: string[];
  onChange: (ids: string[]) => void;
  legalEntityId?: string;
  max: number;
  error?: string;
  /** Nhân viên không đưa vào danh sách chọn (vd. đã có trên lưới nhập); so khớp id không phân biệt hoa thường. */
  excludeIds?: readonly string[];
  /** Câu báo khi mọi nhân viên trong phạm vi đều đã bị loại bởi `excludeIds`. */
  allExcludedText?: string;
}

const LIST_LIMIT = 300;

/** Chọn nhiều nhân viên: ô tìm + danh sách đánh dấu (cuộn trong khung) + dải nhân viên đã chọn. */
export function EmployeeMultiSelect({ id, value, onChange, legalEntityId, max, error, excludeIds, allExcludedText }: EmployeeMultiSelectProps) {
  const autoId = useId();
  const baseId = id ?? `ta-employee-multi-${autoId}`;
  const labelId = `${baseId}-label`;
  const messageId = `${baseId}-message`;
  const { data: lookup = [], isLoading, isError, refetch } = useEmployeeLookup(legalEntityId);
  const data = useMemo(() => {
    if (!excludeIds?.length) return lookup;
    const skip = new Set(excludeIds.map((x) => x.toLowerCase()));
    return lookup.filter((e) => !skip.has(e.id.toLowerCase()));
  }, [lookup, excludeIds]);
  const allExcluded = lookup.length > 0 && data.length === 0;
  const [search, setSearch] = useState('');
  const selected = useMemo(() => new Set(value), [value]);
  const byId = useMemo(() => new Map(data.map((e) => [e.id, e])), [data]);
  const matchedAll = useMemo(() => {
    const q = norm(search.trim());
    return q ? data.filter((e) => norm(`${e.employeeCode} ${e.fullName} ${e.department ?? ''}`).includes(q)) : data;
  }, [data, search]);
  const filtered = useMemo(() => matchedAll.slice(0, LIST_LIMIT), [matchedAll]);
  const full = value.length >= max;

  const toggle = (employeeId: string) => {
    if (selected.has(employeeId)) onChange(value.filter((x) => x !== employeeId));
    else if (value.length < max) onChange([...value, employeeId]);
  };
  const addAllFiltered = () => {
    const next = [...value];
    for (const e of filtered) {
      if (next.length >= max) break;
      if (!selected.has(e.id)) next.push(e.id);
    }
    onChange(next);
  };

  return (
    <div role="group" aria-labelledby={labelId} aria-describedby={messageId}>
      <span id={labelId} className={FIELD_LABEL}>
        Nhân viên <span className="text-rose-500" aria-hidden="true">*</span>{' '}
        <span className="font-normal normal-case tracking-normal tabular-nums text-slate-500 dark:text-slate-400">
          (đã chọn {value.length}/{max})
        </span>
      </span>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <SearchInput
            id={`${baseId}-search`}
            size="md"
            value={search}
            onChange={setSearch}
            onClear={() => setSearch('')}
            placeholder="Tìm mã, tên, phòng ban…"
            aria-label="Tìm nhân viên theo mã, tên hoặc phòng ban"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          className="shrink-0"
          onClick={addAllFiltered}
          disabled={!filtered.length || full}
          title={`Chọn tất cả ${filtered.length} nhân viên đang hiện (tối đa ${max})`}
          aria-label="Chọn tất cả nhân viên đang lọc"
        >
          <ListChecks className="h-4 w-4 sm:mr-1.5" />
          <span className="hidden sm:inline">Chọn tất cả đang lọc</span>
        </Button>
        {value.length > 0 && (
          <Button type="button" variant="ghost" className="shrink-0" onClick={() => onChange([])} title="Bỏ chọn tất cả nhân viên" aria-label="Bỏ chọn tất cả nhân viên">
            <X className="h-4 w-4 sm:mr-1.5" />
            <span className="hidden sm:inline">Bỏ chọn</span>
          </Button>
        )}
      </div>

      <div
        className={cn(
          'mt-2 max-h-56 overflow-y-auto rounded-md border bg-white short:max-h-40 dark:bg-slate-900',
          error ? 'border-rose-500' : 'border-slate-200 dark:border-slate-700'
        )}
        role="group"
        aria-label="Danh sách nhân viên"
        aria-busy={isLoading || undefined}
      >
        {isLoading ? (
          <div className="space-y-2 p-3" role="status" aria-label="Đang tải nhân viên">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="h-4 animate-pulse rounded bg-slate-200 dark:bg-slate-700/60" />
            ))}
          </div>
        ) : isError ? (
          <div className="flex items-center justify-between gap-2 p-3 text-xs text-rose-600 dark:text-rose-400" role="alert">
            <span>Không tải được danh sách nhân viên (có thể bạn chưa có quyền xem hồ sơ nhân sự).</span>
            <Button type="button" size="xs" variant="outline" onClick={() => refetch()}>
              Thử lại
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <p className="p-3 text-xs text-slate-500 dark:text-slate-400">
            {search
              ? 'Không có nhân viên khớp từ khoá.'
              : allExcluded
                ? (allExcludedText ?? 'Mọi nhân viên trong phạm vi này đều đã được chọn.')
                : 'Không có nhân viên đang làm việc trong phạm vi này.'}
          </p>
        ) : (
          filtered.map((e) => {
            const checked = selected.has(e.id);
            const rowId = `${baseId}-opt-${e.id}`;
            return (
              <label
                key={e.id}
                htmlFor={rowId}
                className={cn(
                  'flex cursor-pointer items-center gap-2 border-b border-slate-100 px-3 py-1.5 text-sm last:border-b-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60',
                  checked && 'bg-primary-soft/50',
                  !checked && full && 'cursor-not-allowed opacity-60'
                )}
              >
                <Checkbox id={rowId} checked={checked} disabled={!checked && full} onCheckedChange={() => toggle(e.id)} />
                <span className="min-w-0 flex-1 truncate text-slate-800 dark:text-slate-100">
                  {e.fullName} <span className="font-mono text-2xs text-slate-500 dark:text-slate-400">{e.employeeCode}</span>
                </span>
                {e.department && <span className="hidden max-w-[40%] truncate text-xs text-slate-400 dark:text-slate-500 sm:inline">{e.department}</span>}
              </label>
            );
          })
        )}
      </div>
      {matchedAll.length > LIST_LIMIT && (
        <p className={FIELD_HELP}>
          Đang hiện {LIST_LIMIT}/{matchedAll.length} nhân viên — gõ thêm từ khoá để thu hẹp.
        </p>
      )}

      {value.length > 0 && (
        <ul className="mt-2 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto short:max-h-16" aria-label="Nhân viên đã chọn">
          {value.map((employeeId) => {
            const e = byId.get(employeeId);
            const name = e?.fullName ?? 'Nhân viên đã chọn';
            return (
              <li
                key={employeeId}
                className="inline-flex max-w-full items-center gap-1 rounded-md border border-slate-200 bg-slate-50 py-0.5 pl-2 pr-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <EmployeeNameTag employeeId={employeeId} name={name} code={e?.employeeCode} nameClassName="text-xs font-medium" />
                <button
                  type="button"
                  className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                  aria-label={`Bỏ chọn ${name}${e ? ` (${e.employeeCode})` : ''}`}
                  title={`Bỏ chọn ${name}`}
                  onClick={() => toggle(employeeId)}
                >
                  <X className="h-3 w-3" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {error ? (
        <p id={messageId} role="alert" className={FIELD_ERROR}>
          {error}
        </p>
      ) : (
        <p id={messageId} className={FIELD_HELP}>
          Tối đa {max} nhân viên mỗi lần đổi ca.
        </p>
      )}
    </div>
  );
}
