import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { SlidersHorizontal } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { Input } from '@/components/common/Input';
import { FilterChip } from '@/components/common/InlineFilterChips';
import { FIELD_LABEL } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { branchService } from '@/features/organization/services/branchService';
import { useAssignableUsers, useCrmIntakes, useCrmPrograms } from '../hooks';
import { opportunityFilterChips, removeOpportunityFilter, sanitizeOpportunityFilters, type FilterLookups } from '../viewHelpers';
import type { OpportunityViewFilters, SavedViewType } from '../viewTypes';
import { BranchSelect, BusinessUnitSelect, ProgramSelect, useBusinessUnitLookup } from './CrmUi';

const STATUS_OPTIONS: SelectOption[] = [
  { value: 'Open', label: 'Đang mở (gồm tạm dừng)' },
  { value: 'Won', label: 'Thành công' },
  { value: 'Lost', label: 'Thất bại' },
  { value: 'All', label: 'Tất cả' },
];

const PRIORITY_OPTIONS: SelectOption[] = [
  { value: 'Hot', label: 'Nóng' },
  { value: 'Warm', label: 'Ấm' },
  { value: 'Cold', label: 'Lạnh' },
];

type DayKey = 'minDaysInStage' | 'createdWithinDays' | 'intakeStartWithinDays';
const DAY_FIELDS: Array<{ key: DayKey; label: string; hint: string }> = [
  { key: 'minDaysInStage', label: 'Ở giai đoạn ≥ N ngày', hint: 'Thẻ đứng lâu' },
  { key: 'createdWithinDays', label: 'Tạo trong N ngày', hint: 'Cơ hội mới' },
  { key: 'intakeStartWithinDays', label: 'Kỳ khai giảng trong N ngày', hint: 'Sắp đến hạn kỳ' },
];

const ToggleRow: React.FC<{ label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }> = ({ label, hint, checked, onChange }) => (
  <label className="flex items-center justify-between gap-3 cursor-pointer select-none" title={hint}>
    <span className="min-w-0">
      <span className="block text-[13px] text-slate-800 dark:text-slate-100">{label}</span>
      {hint && <span className="sr-only">{hint}</span>}
    </span>
    <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
  </label>
);

/** Tên hiển thị cho chip (dùng chung cache với các ô chọn). */
export const useOpportunityFilterLookups = (filters: OpportunityViewFilters, stageName?: (code: string) => string | undefined): FilterLookups => {
  const programs = useCrmPrograms();
  const intakes = useCrmIntakes(filters.programId);
  const bus = useBusinessUnitLookup();
  const branches = useQuery({
    queryKey: ['branches', 'lookup', undefined, filters.businessUnitId || undefined],
    queryFn: () => branchService.getLookup(undefined, filters.businessUnitId || undefined),
    staleTime: 1000 * 60 * 10,
    enabled: Boolean(filters.branchId),
  });
  const users = useAssignableUsers(filters.businessUnitId, filters.branchId, Boolean(filters.assignedToUserId));
  return {
    programName: (id) => programs.data?.find((p) => p.id === id)?.name,
    intakeName: (id) => intakes.data?.find((i) => i.id === id)?.name,
    businessUnitName: (id) => bus.data?.items.find((b) => b.id === id)?.name,
    branchName: (id) => branches.data?.find((b) => b.id === id)?.name,
    assigneeName: (id) => users.data?.find((u) => u.userId === id)?.fullName,
    stageName,
  };
};

interface Props {
  filters: OpportunityViewFilters;
  mode: SavedViewType;
  onChange: (next: OpportunityViewFilters) => void;
  stageName?: (code: string) => string | undefined;
}

/** Bộ lọc có cấu trúc (AND) + chip tóm tắt có nút ×. Nằm trên cùng một hàng toolbar. */
export const OpportunityFilterPanel: React.FC<Props> = ({ filters, mode, onChange, stageName }) => {
  const f = filters;
  const lookups = useOpportunityFilterLookups(f, stageName);
  const chips = opportunityFilterChips(f, lookups, mode);
  const set = (patch: Partial<OpportunityViewFilters>) => onChange(sanitizeOpportunityFilters({ ...f, ...patch }));

  const intakes = useCrmIntakes(f.programId);
  const intakeOptions: SelectOption[] = useMemo(() => (intakes.data ?? []).map((i) => ({ value: i.id, label: i.name, sublabel: i.code })), [intakes.data]);
  const users = useAssignableUsers(f.businessUnitId, f.branchId);
  const userOptions: SelectOption[] = useMemo(() => (users.data ?? []).map((u) => ({ value: u.userId, label: u.fullName, sublabel: u.email ?? undefined })), [users.data]);

  // Ô số: sửa nháp, áp dụng khi rời ô / Enter để không gọi API mỗi phím.
  const [days, setDays] = useState<Record<DayKey, string>>({ minDaysInStage: '', createdWithinDays: '', intakeStartWithinDays: '' });
  useEffect(() => {
    setDays({
      minDaysInStage: f.minDaysInStage ? String(f.minDaysInStage) : '',
      createdWithinDays: f.createdWithinDays ? String(f.createdWithinDays) : '',
      intakeStartWithinDays: f.intakeStartWithinDays ? String(f.intakeStartWithinDays) : '',
    });
  }, [f.minDaysInStage, f.createdWithinDays, f.intakeStartWithinDays]);
  const commitDay = (key: DayKey) => {
    const n = Number.parseInt(days[key], 10);
    const next = Number.isFinite(n) && n > 0 ? n : undefined;
    if (next !== f[key]) set({ [key]: next } as Partial<OpportunityViewFilters>);
  };

  const count = chips.length;

  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Bộ lọc"
            title="Bộ lọc — mọi điều kiện kết hợp theo “VÀ”, chỉ trong phạm vi của bạn"
            className={cn(
              'shrink-0 inline-flex items-center gap-1.5 h-[26px] px-2.5 rounded-md border text-xs font-medium',
              count
                ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400'
            )}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Bộ lọc</span>
            {count > 0 && <span className="min-w-[16px] h-4 px-1 inline-flex items-center justify-center rounded-full bg-blue-600 text-white text-[10px]">{count}</span>}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" sideOffset={6} className="w-[min(94vw,560px)] p-0">
          <div className="relative max-h-[min(72dvh,640px)] overflow-y-auto p-4 space-y-3">
            <p className="sr-only">Mọi điều kiện kết hợp theo “VÀ”. Bạn chỉ thấy cơ hội trong phạm vi của mình.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
              <ToggleRow label="Của tôi" hint="Cơ hội tôi phụ trách" checked={Boolean(f.mine)} onChange={(v) => set({ mine: v || undefined })} />
              <ToggleRow label="Nhóm tôi" hint="Chi nhánh tôi thuộc nhóm quyền" checked={Boolean(f.myBranches)} onChange={(v) => set({ myBranches: v || undefined })} />
              <ToggleRow label="Chỉ vượt điều kiện" hint="Vào giai đoạn bằng vượt điều kiện" checked={Boolean(f.overriddenOnly)} onChange={(v) => set({ overriddenOnly: v || undefined })} />
              {mode === 'List' ? (
                <CustomSelect label="Trạng thái" size="sm" options={STATUS_OPTIONS} value={f.status ?? null} onChange={(v) => set({ status: (v || undefined) as OpportunityViewFilters['status'] })} isClearable placeholder="Mặc định" modal={false} />
              ) : (
                <p className="sr-only">Kanban luôn hiện mọi giai đoạn; cột Thành công / Thất bại thu gọn.</p>
              )}
              <BusinessUnitSelect size="sm" value={f.businessUnitId} onChange={(v) => set({ businessUnitId: v || undefined, branchId: undefined, assignedToUserId: undefined })} isClearable placeholder="Mọi đơn vị" />
              <BranchSelect size="sm" businessUnitId={f.businessUnitId} value={f.branchId} onChange={(v) => set({ branchId: v || undefined })} placeholder="Mọi cơ sở" />
              <CustomSelect
                label="Người phụ trách"
                size="sm"
                options={userOptions}
                value={f.assignedToUserId ?? null}
                onChange={(v) => set({ assignedToUserId: v || undefined })}
                isClearable
                searchable
                disabled={!f.businessUnitId || users.isLoading}
                placeholder={!f.businessUnitId ? 'Chọn đơn vị trước' : users.isLoading ? 'Đang tải…' : 'Mọi người'}
                modal={false}
              />
              <CustomSelect label="Ưu tiên" size="sm" options={PRIORITY_OPTIONS} value={f.priorityTier ?? null} onChange={(v) => set({ priorityTier: (v || undefined) as OpportunityViewFilters['priorityTier'] })} isClearable placeholder="Mọi mức" modal={false} />
              <ProgramSelect size="sm" activeOnly={false} value={f.programId} onChange={(v) => set({ programId: v || undefined, intakeId: undefined })} placeholder="Mọi chương trình" />
              <CustomSelect
                label="Kỳ nhập học"
                size="sm"
                options={intakeOptions}
                value={f.intakeId ?? null}
                onChange={(v) => set({ intakeId: v || undefined })}
                isClearable
                searchable
                disabled={!f.programId || intakes.isLoading}
                placeholder={!f.programId ? 'Chọn chương trình trước' : 'Mọi kỳ'}
                modal={false}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-3">
              {DAY_FIELDS.map((d) => (
                <div key={d.key}>
                  <label className={FIELD_LABEL} htmlFor={`opp-filter-${d.key}`}>
                    {d.label}
                  </label>
                  <Input
                    id={`opp-filter-${d.key}`}
                    controlSize="sm"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={3650}
                    placeholder={d.hint}
                    suffix="ngày"
                    value={days[d.key]}
                    onChange={(e) => setDays((m) => ({ ...m, [d.key]: e.target.value }))}
                    onBlur={() => commitDay(d.key)}
                    onWheel={(e) => (e.target as HTMLInputElement).blur()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitDay(d.key);
                      }
                    }}
                  />
                </div>
              ))}
            </div>
            {count > 0 && (
              <button type="button" onClick={() => onChange({})} className="text-xs font-medium text-rose-600 hover:underline">
                Xoá tất cả bộ lọc
              </button>
            )}
          </div>
        </PopoverContent>
      </Popover>
      {count > 0 && (
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto [scrollbar-width:none]">
          <div className="relative flex items-center gap-1 w-max">
            {chips.map((c) => (
              <FilterChip key={c.key} label={c.label} onRemove={() => onChange(removeOpportunityFilter(f, c.key))} />
            ))}
          </div>
        </div>
      )}
    </>
  );
};
