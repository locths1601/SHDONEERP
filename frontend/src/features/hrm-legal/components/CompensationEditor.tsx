import React, { useMemo } from 'react';
import { AlertTriangle, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Badge, Button, CustomSelect, Input, MoneyInput } from '@/components/common';
import { formatMoneyVnd } from '@/lib/money';
import { usePayComponents, type PayComponentItem } from '../api';

/** Một dòng phụ cấp đang nhập. */
export interface AllowanceDraft {
  key: string;
  payComponentTypeId: string | null;
  name: string;
  amount: number | null;
  percent: number | null;
}

/** Gói lương đang nhập (lương cơ bản + phụ cấp + lương đóng BHXH sửa tay). */
export interface CompensationDraft {
  baseSalary: number | null;
  allowances: AllowanceDraft[];
  insuranceOverride: number | null;
  insuranceReason: string;
}

/** Dạng gửi lên backend (CompensationInput). */
export interface CompensationPayload {
  baseSalary: number;
  allowances: { payComponentTypeId?: string | null; name: string; amount: number; percent?: number | null }[];
  insuranceSalary?: number | null;
  insuranceSalaryReason?: string | null;
}

export interface SnapshotLike {
  baseSalary?: number | null;
  allowances?: { payComponentTypeId?: string | null; name: string; amount: number; percent?: number | null }[] | null;
  insuranceSalary?: number | null;
}

let seq = 0;
const newKey = () => `a${++seq}`;

export const emptyDraft = (): CompensationDraft => ({ baseSalary: null, allowances: [], insuranceOverride: null, insuranceReason: '' });

export const draftFromSnapshot = (s?: SnapshotLike | null): CompensationDraft => ({
  baseSalary: s?.baseSalary ?? null,
  allowances: (s?.allowances ?? []).map((a) => ({
    key: newKey(), payComponentTypeId: a.payComponentTypeId ?? null, name: a.name, amount: a.amount, percent: a.percent ?? null,
  })),
  insuranceOverride: null,
  insuranceReason: '',
});

/** Số tiền quy đổi của từng phụ cấp + lương đóng BHXH tự tính (giống CompensationBuilder ở backend). */
export const computeDraft = (draft: CompensationDraft, components: PayComponentItem[]) => {
  const base = draft.baseSalary ?? 0;
  const baseType = components.find((c) => c.category === 'BaseSalary');
  const items = draft.allowances.map((a) => {
    const type = components.find((c) => c.id === a.payComponentTypeId);
    const isPercent = type?.calculationMethod === 'PercentOfBase';
    const amount = isPercent ? Math.round((base * (a.percent ?? 0)) / 100) : a.amount ?? 0;
    return { ...a, rawAmount: a.amount, type, isPercent, amount, insurable: Boolean(type?.isInsurable), monthly: (type?.frequency ?? 'Monthly') === 'Monthly' };
  });
  const allowanceTotal = items.filter((i) => i.monthly).reduce((s, i) => s + i.amount, 0);
  const insuranceSalary = ((baseType?.isInsurable ?? true) ? base : 0) + items.filter((i) => i.insurable && i.monthly).reduce((s, i) => s + i.amount, 0);
  return { items, allowanceTotal, insuranceSalary };
};

export const draftToPayload = (draft: CompensationDraft, components: PayComponentItem[]): CompensationPayload => {
  const { insuranceSalary } = computeDraft(draft, components);
  const override = draft.insuranceOverride != null && draft.insuranceOverride !== insuranceSalary;
  return {
    baseSalary: draft.baseSalary ?? 0,
    allowances: draft.allowances
      .filter((a) => a.payComponentTypeId || a.name.trim())
      .map((a) => ({ payComponentTypeId: a.payComponentTypeId, name: a.name.trim(), amount: a.amount ?? 0, percent: a.percent })),
    insuranceSalary: override ? draft.insuranceOverride : null,
    insuranceSalaryReason: override ? draft.insuranceReason.trim() : null,
  };
};

/** So với hiện tại: có đổi lương cơ bản / phụ cấp / lương đóng BHXH không. */
export const draftChanged = (draft: CompensationDraft, current: SnapshotLike | null | undefined, components: PayComponentItem[]) => {
  if ((draft.baseSalary ?? 0) !== (current?.baseSalary ?? 0)) return true;
  if (draft.insuranceOverride != null && draft.insuranceOverride !== computeDraft(draft, components).insuranceSalary) return true;
  const now = computeDraft(draft, components).items.map((i) => `${i.payComponentTypeId ?? i.name}:${i.amount}:${i.percent ?? ''}`).sort();
  const before = (current?.allowances ?? []).map((a) => `${a.payComponentTypeId ?? a.name}:${a.amount}:${a.percent ?? ''}`).sort();
  return now.join('|') !== before.join('|');
};

/** Lỗi nhập (để chặn nút Lưu) — cùng quy tắc với backend. */
export const draftError = (draft: CompensationDraft, components: PayComponentItem[]): string | null => {
  if (!draft.baseSalary || draft.baseSalary <= 0) return 'Hãy nhập lương cơ bản.';
  for (const a of draft.allowances) {
    const type = components.find((c) => c.id === a.payComponentTypeId);
    if (!type && !a.name.trim()) return 'Hãy chọn khoản phụ cấp cho dòng còn trống (hoặc xóa dòng).';
    if (type?.calculationMethod === 'PercentOfBase' ? !(a.percent && a.percent > 0) : !(a.amount && a.amount > 0))
      return `Hãy nhập ${type?.calculationMethod === 'PercentOfBase' ? 'tỷ lệ %' : 'số tiền'} cho "${type?.name ?? a.name}".`;
  }
  const ids = draft.allowances.map((a) => a.payComponentTypeId).filter(Boolean);
  const dupId = ids.find((id, i) => ids.indexOf(id) !== i && components.find((c) => c.id === id)?.code !== 'PC_KHAC');
  if (dupId) return `Khoản "${components.find((c) => c.id === dupId)?.name}" bị nhập hai lần.`;
  const { insuranceSalary } = computeDraft(draft, components);
  if (draft.insuranceOverride != null && draft.insuranceOverride !== insuranceSalary && !draft.insuranceReason.trim())
    return 'Sửa lương đóng BHXH thì phải ghi lý do.';
  return null;
};

interface Props {
  legalEntityId?: string;
  value: CompensationDraft;
  onChange: (draft: CompensationDraft) => void;
  /** Gói hiện tại — để hiện cột "Hiện tại". */
  current?: SnapshotLike | null;
  /** Cấp thẩm quyền của chức vụ (số nhỏ = cấp cao) — để cảnh báo khoản chỉ dành cho cấp cao hơn. */
  authorityLevel?: number | null;
  idPrefix?: string;
}

/**
 * Nhập lương & phụ cấp theo danh mục (HRM-EMP-001 mục 6.3): khoản cố định hoặc % lương cơ bản (hiện số quy đổi),
 * lương đóng BHXH tự tính từ các khoản có cờ BHXH, HR sửa kèm lý do (DEC-EMP-08).
 */
export const CompensationEditor: React.FC<Props> = ({ legalEntityId, value, onChange, current, authorityLevel, idPrefix = 'comp' }) => {
  const { data: components = [] } = usePayComponents(legalEntityId);
  const allowanceTypes = useMemo(() => components.filter((c) => c.category === 'Allowance'), [components]);
  const { items, allowanceTotal, insuranceSalary } = computeDraft(value, components);
  const set = (patch: Partial<CompensationDraft>) => onChange({ ...value, ...patch });
  const setRow = (key: string, patch: Partial<AllowanceDraft>) =>
    set({ allowances: value.allowances.map((a) => (a.key === key ? { ...a, ...patch } : a)) });
  const editingInsurance = value.insuranceOverride != null;
  const showCurrent = current !== undefined;

  const pickType = (row: AllowanceDraft, id: string) => {
    const type = allowanceTypes.find((c) => c.id === id);
    setRow(row.key, {
      payComponentTypeId: id || null,
      name: type?.code === 'PC_KHAC' ? row.name : type?.name ?? row.name,
      amount: type?.calculationMethod === 'Fixed' ? row.amount ?? type.defaultAmount ?? null : null,
      percent: type?.calculationMethod === 'PercentOfBase' ? row.percent ?? type.defaultPercent ?? null : null,
    });
  };

  const usedIds = new Set(value.allowances.map((a) => a.payComponentTypeId).filter(Boolean));
  const gridCols = showCurrent ? 'sm:grid-cols-[1fr_130px_200px_36px]' : 'sm:grid-cols-[1fr_200px_36px]';

  return (
    <div className="space-y-3">
      <div className={`grid grid-cols-1 gap-2 sm:items-center ${gridCols}`}>
        <span className="text-sm font-medium text-slate-700 dark:text-slate-200">Lương cơ bản</span>
        {showCurrent && <span className="text-sm text-slate-500">{current?.baseSalary != null ? formatMoneyVnd(current.baseSalary) : '—'}</span>}
        <MoneyInput id={`${idPrefix}-base`} aria-label="Lương cơ bản" value={value.baseSalary} onChange={(v) => set({ baseSalary: v })} />
        <span />
      </div>

      {items.map((row) => {
        const type = row.type;
        const notEligible = type?.minAuthorityLevel != null && authorityLevel != null && authorityLevel > type.minAuthorityLevel;
        const before = current?.allowances?.find((a) => (a.payComponentTypeId ?? a.name) === (row.payComponentTypeId ?? row.name));
        return (
          <div key={row.key} className="space-y-1">
            <div className={`grid grid-cols-1 gap-2 sm:items-start ${gridCols}`}>
              <div className="space-y-1.5">
                <CustomSelect
                  options={allowanceTypes.map((c) => ({
                    value: c.id,
                    label: c.name,
                    sublabel: [c.calculationMethod === 'PercentOfBase' ? `${c.defaultPercent ?? ''}% lương cơ bản` : null, c.isInsurable ? 'tính BHXH' : null,
                      c.minPositionTypeName ? `từ ${c.minPositionTypeName}` : null].filter(Boolean).join(' · ') || undefined,
                    disabled: usedIds.has(c.id) && c.id !== row.payComponentTypeId && c.code !== 'PC_KHAC',
                  }))}
                  value={row.payComponentTypeId ?? ''}
                  onChange={(v) => pickType(row, String(v || ''))}
                  placeholder={row.payComponentTypeId ? '-- Chọn khoản --' : row.name ? `${row.name} (nhập tự do)` : '-- Chọn khoản phụ cấp --'}
                  searchable={allowanceTypes.length > 6}
                  size="md"
                />
                {(type?.code === 'PC_KHAC' || (!type && row.name)) && (
                  <Input aria-label="Tên phụ cấp" placeholder="Tên phụ cấp" value={row.name} onChange={(e) => setRow(row.key, { name: e.target.value })} />
                )}
              </div>
              {showCurrent && <span className="pt-2 text-sm text-slate-500">{before ? formatMoneyVnd(before.amount) : '—'}</span>}
              {row.isPercent ? (
                <div>
                  <Input
                    aria-label={`Tỷ lệ % ${type?.name ?? ''}`}
                    inputMode="decimal"
                    value={row.percent ?? ''}
                    suffix={<span className="text-xs text-slate-400">%</span>}
                    onChange={(e) => {
                      const n = Number(e.target.value.replace(',', '.'));
                      setRow(row.key, { percent: e.target.value === '' || !Number.isFinite(n) ? null : n });
                    }}
                    helperText={`= ${formatMoneyVnd(row.amount)} đ`}
                  />
                </div>
              ) : (
                <MoneyInput aria-label={`Số tiền ${type?.name ?? row.name}`} value={row.rawAmount} onChange={(v) => setRow(row.key, { amount: v })} />
              )}
              <Button variant="ghost" size="icon" aria-label="Xóa phụ cấp" onClick={() => set({ allowances: value.allowances.filter((a) => a.key !== row.key) })}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2 pl-0.5">
              {row.insurable && <Badge variant="info" size="sm">Tính BHXH</Badge>}
              {type && !type.isTaxable && <Badge variant="neutral" size="sm">Không chịu thuế</Badge>}
              {notEligible && (
                <span className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5" /> Khoản này thường chỉ áp dụng từ {type?.minPositionTypeName} trở lên.
                </span>
              )}
            </div>
          </div>
        );
      })}

      <Button variant="outline" size="sm" onClick={() => set({ allowances: [...value.allowances, { key: newKey(), payComponentTypeId: null, name: '', amount: null, percent: null }] })}>
        <Plus className="mr-1 h-4 w-4" /> Thêm phụ cấp
      </Button>

      <div className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-slate-600 dark:text-slate-300">Phụ cấp / tháng</span>
          <span className="font-medium text-slate-900 dark:text-slate-100">{formatMoneyVnd(allowanceTotal)} đ</span>
        </div>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
          <span className="text-slate-600 dark:text-slate-300">
            Lương đóng BHXH
            <span className="block text-xs text-slate-400">Tự tính từ các khoản có "Tính BHXH"</span>
          </span>
          {editingInsurance ? (
            <div className="flex items-start gap-1">
              <MoneyInput id={`${idPrefix}-insurance`} aria-label="Lương đóng BHXH" value={value.insuranceOverride} onChange={(v) => set({ insuranceOverride: v ?? 0 })} />
              <Button variant="ghost" size="icon" aria-label="Dùng số tự tính" onClick={() => set({ insuranceOverride: null, insuranceReason: '' })}><X className="h-4 w-4" /></Button>
            </div>
          ) : (
            <span className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
              {formatMoneyVnd(insuranceSalary)} đ
              <Button variant="ghost" size="sm" onClick={() => set({ insuranceOverride: insuranceSalary })}><Pencil className="mr-1 h-3.5 w-3.5" /> Sửa</Button>
            </span>
          )}
        </div>
        {editingInsurance && value.insuranceOverride !== insuranceSalary && (
          <Input id={`${idPrefix}-insurance-reason`} className="mt-2" label="Lý do sửa lương đóng BHXH *" placeholder="VD: Theo thang lương đã đăng ký với BHXH"
            value={value.insuranceReason} onChange={(e) => set({ insuranceReason: e.target.value })} helperText={`Hệ thống tính: ${formatMoneyVnd(insuranceSalary)} đ`} />
        )}
      </div>
    </div>
  );
};
