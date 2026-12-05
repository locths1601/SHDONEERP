import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlarmClock, Save } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Switch } from '@/components/ui/switch';
import { FIELD_HELP, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { getPriorityMeta } from '../crmHelpers';
import {
  buildPolicyMatrix,
  buildPolicyRequest,
  effectivePolicy,
  formatMinutesVi,
  policyToTierForm,
  SLA_TIERS,
  tierFormKey,
  validateTierForm,
  type SlaPolicyTierForm,
} from '../slaHelpers';
import { toastSlaError, useSaveSlaPolicies, useSlaPolicies } from '../slaHooks';
import { BusinessUnitSelect } from './CrmUi';

/** 'new' = thêm ghi đè cho một khối; null businessUnitId = mặc định hệ thống. */
export type SlaPolicyTarget = { mode: 'edit'; businessUnitId: string | null } | { mode: 'new' };

interface Props {
  target: SlaPolicyTarget | null;
  canEdit: boolean;
  onClose: () => void;
  /** Sau khi thêm ghi đè: mở lại ở chế độ sửa khối vừa lưu. */
  onSaved: (businessUnitId: string | null) => void;
}

const isConflict = (e: unknown) => (e as { code?: string } | null)?.code === 'CONCURRENCY_CONFLICT';

const SwitchRow: React.FC<{ checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string; hint?: string }> = ({ checked, onChange, disabled, label, hint }) => (
  <label className={cn('flex items-start gap-3', disabled ? 'cursor-not-allowed' : 'cursor-pointer')}>
    <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={label} className="mt-0.5 shrink-0" />
    <span className="min-w-0">
      <span className="block text-[13px] font-medium text-slate-800 dark:text-slate-100">{label}</span>
      {hint && <span className={FIELD_HELP + ' !mt-0 block'}>{hint}</span>}
    </span>
  </label>
);

const TierSection: React.FC<{
  form: SlaPolicyTierForm;
  isSystem: boolean;
  changed: boolean;
  disabled: boolean;
  showErrors: boolean;
  onChange: (p: Partial<SlaPolicyTierForm>) => void;
}> = ({ form, isSystem, changed, disabled, showErrors, onChange }) => {
  const errors = validateTierForm(form);
  const err = (k: string) => (showErrors || changed ? errors[k] : undefined);
  const pm = getPriorityMeta(form.tier);
  const minutes = Number(form.firstResponseMinutes);
  return (
    <section className={FORM_SECTION} aria-label={`Mức ${pm.label}`}>
      <div className="flex items-center gap-2 min-w-0">
        <StatusBadge status={form.tier} label={pm.label} tone={pm.tone} size="sm" />
        {!isSystem &&
          (form.exists ? (
            <span className="text-[11px] text-slate-500">Ghi đè riêng của khối</span>
          ) : (
            <span className="text-[11px] text-slate-500">{changed ? 'Sẽ tạo ghi đè khi lưu' : 'Đang kế thừa mặc định hệ thống'}</span>
          ))}
        {changed && <span className="ml-auto text-[11px] text-amber-700 dark:text-amber-300">Đã sửa</span>}
      </div>
      <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-3`}>
        <Input
          label="Hạn phản hồi lần đầu"
          required
          type="number"
          inputMode="numeric"
          min={1}
          suffix="phút"
          value={form.firstResponseMinutes}
          disabled={disabled}
          onChange={(e) => onChange({ firstResponseMinutes: e.target.value })}
          onWheel={(e) => (e.target as HTMLInputElement).blur()}
          error={err('firstResponseMinutes')}
          helperText={!errors.firstResponseMinutes && Number.isFinite(minutes) ? `= ${formatMinutesVi(minutes)} làm việc` : undefined}
        />
        <Input
          label="Mốc cảnh báo"
          value={form.warnAtPercents}
          disabled={disabled}
          suffix="%"
          placeholder="50,80"
          onChange={(e) => onChange({ warnAtPercents: e.target.value })}
          error={err('warnAtPercents')}
          helperText={errors.warnAtPercents ? undefined : 'Phần trăm thời gian đã dùng, phân tách dấu phẩy'}
        />
        <div className="space-y-1.5">
          <SwitchRow checked={form.reclaimEnabled} onChange={(v) => onChange({ reclaimEnabled: v })} disabled={disabled} label="Tự thu hồi khi quá hạn" />
          {form.reclaimEnabled && (
            <Input
              aria-label="Thu hồi sau khi quá hạn"
              controlSize="md"
              type="number"
              inputMode="numeric"
              min={1}
              suffix="phút"
              value={form.reclaimAfterMinutes}
              disabled={disabled}
              onChange={(e) => onChange({ reclaimAfterMinutes: e.target.value })}
              onWheel={(e) => (e.target as HTMLInputElement).blur()}
              error={err('reclaimAfterMinutes')}
              helperText={errors.reclaimAfterMinutes ? undefined : 'Phút làm việc sau hạn'}
            />
          )}
        </div>
      </div>
      {!isSystem && (form.exists || changed) && (
        <SwitchRow
          checked={form.isActive}
          onChange={(v) => onChange({ isActive: v })}
          disabled={disabled}
          label="Áp dụng ghi đè"
          hint="Tắt để khối dùng lại mặc định hệ thống cho mức này (hạn đã tính giữ nguyên)."
        />
      )}
    </section>
  );
};

/** SCR-CRM-13 — sửa chính sách SLA của một khối (3 mức Hot / Warm / Cold) hoặc thêm ghi đè cho khối mới. */
export const SlaPolicyDrawer: React.FC<Props> = ({ target, canEdit, onClose, onSaved }) => {
  const isOpen = Boolean(target);
  const policiesQ = useSlaPolicies(isOpen);
  const matrix = useMemo(() => buildPolicyMatrix(policiesQ.data ?? []), [policiesQ.data]);
  const save = useSaveSlaPolicies();
  const isNew = target?.mode === 'new';
  const [buId, setBuId] = useState<string | null>(null);
  const [forms, setForms] = useState<SlaPolicyTierForm[]>([]);
  const [baseline, setBaseline] = useState<string[]>([]);
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);

  const isSystem = !isNew && target?.mode === 'edit' && target.businessUnitId === null;
  const row = buId ? matrix.find((r) => r.businessUnitId === buId) : isSystem ? matrix.find((r) => r.isSystem) : undefined;
  const existingBuIds = useMemo(() => new Set(matrix.filter((r) => !r.isSystem).map((r) => r.businessUnitId as string)), [matrix]);

  const loadFor = (businessUnitId: string | null, m = matrix) => {
    const own = businessUnitId === null ? m.find((r) => r.isSystem) : m.find((r) => r.businessUnitId === businessUnitId);
    const fs = SLA_TIERS.map((t) => {
      const fallback = effectivePolicy(m, null, t);
      const ownPolicy = own?.tiers[t];
      // Dòng mặc định chưa lưu DB (isDefaultInCode) vẫn sửa được như dòng thật.
      return policyToTierForm(t, ownPolicy, fallback);
    });
    setForms(fs);
    setBaseline(fs.map(tierFormKey));
    setTouched(false);
    setServerError(null);
  };

  // Nạp lại form khi đổi đối tượng; dữ liệu làm mới nền chỉ nạp lại khi chưa sửa gì (không ghi đè thao tác dở).
  const loadedTarget = useRef<SlaPolicyTarget | null>(null);
  useEffect(() => {
    if (!target || !policiesQ.data) return;
    const sameTarget = loadedTarget.current === target;
    if (sameTarget && forms.some((f, i) => tierFormKey(f) !== baseline[i])) return;
    loadedTarget.current = target;
    if (target.mode === 'new') {
      if (sameTarget) return;
      setBuId(null);
      loadFor('__none__');
    } else {
      setBuId(target.businessUnitId);
      loadFor(target.businessUnitId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, policiesQ.dataUpdatedAt]);

  const changedIdx = forms.map((f, i) => tierFormKey(f) !== baseline[i]);
  const changedCount = changedIdx.filter(Boolean).length;
  const dirty = canEdit && (changedCount > 0 || (isNew && Boolean(buId)));
  const hasErrors = forms.some((f, i) => changedIdx[i] && Object.keys(validateTierForm(f)).length > 0);
  const patch = (i: number, p: Partial<SlaPolicyTierForm>) => setForms((list) => list.map((f, j) => (j === i ? { ...f, ...p } : f)));

  const submit = async () => {
    setTouched(true);
    if (hasErrors || changedCount === 0 || (isNew && !buId)) return;
    setServerError(null);
    const targetBu = isSystem ? null : buId;
    const items = forms.filter((_, i) => changedIdx[i]).map((f) => buildPolicyRequest(targetBu, f));
    try {
      await save.mutateAsync(items);
      onSaved(targetBu);
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (isConflict(e) || code === 'VALIDATION_ERROR' || code === 'FORBIDDEN') setServerError(e);
      else toastSlaError(e, 'Không lưu được chính sách SLA.');
    }
  };

  const title = isNew ? 'Thêm chính sách SLA cho khối' : isSystem ? 'Chính sách SLA mặc định hệ thống' : `Chính sách SLA · ${row?.businessUnitName ?? 'Khối'}`;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty && !save.isPending}
      icon={<AlarmClock className="w-5 h-5" />}
      title={title}
      subtitle="Thời hạn tính bằng phút làm việc theo lịch của chi nhánh → khối → pháp nhân → mặc định (BR-CRM-034)"
      headerActions={isSystem ? <StatusBadge status="Default" label="Mặc định" tone="info" size="sm" /> : undefined}
      footer={
        <div className="flex items-center gap-2 w-full">
          {dirty && changedCount > 0 && <span className="text-[11px] text-amber-700 dark:text-amber-300 mr-auto">{changedCount} mức có thay đổi chưa lưu</span>}
          <div className="flex items-center gap-2 ml-auto">
            <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
              {canEdit ? 'Hủy' : 'Đóng'}
            </Button>
            {canEdit && (
              <Button icon={Save} loading={save.isPending} disabled={changedCount === 0 || (isNew && !buId) || (touched && hasErrors)} onClick={() => void submit()}>
                Lưu
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        <MutationErrorBanner
          error={serverError}
          isReloading={reloading}
          onReloadLatest={
            isConflict(serverError)
              ? async () => {
                  setReloading(true);
                  try {
                    const res = await policiesQ.refetch();
                    loadFor(isSystem ? null : buId, buildPolicyMatrix(res.data ?? []));
                  } finally {
                    setReloading(false);
                  }
                }
              : undefined
          }
        />
        {!canEdit && (
          <p className="rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
            Bạn chỉ có quyền xem (cần crm.sla.manage để sửa).
          </p>
        )}
        {isNew && (
          <section className={FORM_SECTION} aria-label="Khối áp dụng">
            <BusinessUnitSelect
              label="Khối áp dụng"
              required
              value={buId}
              onChange={(v) => {
                if (v && existingBuIds.has(v)) {
                  // Khối đã có ghi đè → chuyển sang sửa dòng đó.
                  onSaved(v);
                  return;
                }
                setBuId(v || null);
              }}
              error={touched && !buId ? 'Chọn khối' : undefined}
              placeholder="Chọn khối kinh doanh"
            />
            <p className={FIELD_HELP + ' !mt-0'}>
              Các mức chưa sửa tiếp tục kế thừa mặc định hệ thống. Chỉ những mức bạn thay đổi mới được lưu thành ghi đè riêng của khối.
            </p>
          </section>
        )}
        {isSystem && (
          <p className={FIELD_HELP + ' !mt-0'}>Áp dụng cho mọi khối không có ghi đè riêng. Mặc định BR-CRM-004: Nóng 15 phút · Ấm 2 giờ · Lạnh 24 giờ làm việc; thu hồi sau 120 phút quá hạn.</p>
        )}
        {forms.map((f, i) => (
          <TierSection key={f.tier} form={f} isSystem={isSystem} changed={changedIdx[i]} disabled={!canEdit || (isNew && !buId)} showErrors={touched} onChange={(p) => patch(i, p)} />
        ))}
      </div>
    </SideDrawer>
  );
};

