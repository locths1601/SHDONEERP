import React, { useEffect, useState } from 'react';
import { Save, Target } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input, Textarea } from '@/components/common/Input';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { Switch } from '@/components/ui/switch';
import { FIELD_HELP, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { buildPurposeRequest, EMPTY_PURPOSE, isConflict, normalizePrivacyCode, purposeToForm, validatePurpose, type PurposeFormValue } from '../helpers';
import { toastPrivacyError, useSaveConsentPurpose } from '../hooks';
import type { ConsentPurposeDto } from '../types';
import { ActiveBadge } from './PrivacyUi';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** null = tạo mới. */
  purpose: ConsentPurposeDto | null;
  canEdit: boolean;
  nextDisplayOrder: number;
  onReload: () => Promise<ConsentPurposeDto | undefined>;
}

const SwitchRow: React.FC<{ checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string; hint: string }> = ({ checked, onChange, disabled, label, hint }) => (
  <label className="flex items-start gap-3 cursor-pointer">
    <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={label} className="mt-0.5 shrink-0" />
    <span className="min-w-0">
      <span className="block text-[13px] font-medium text-slate-800 dark:text-slate-100">{label}</span>
      <span className={FIELD_HELP + ' !mt-0'}>{hint}</span>
    </span>
  </label>
);

/** Tạo / sửa mục đích xử lý dữ liệu. Mã bất biến sau khi tạo (sự kiện đồng ý tham chiếu theo mã). */
export const PurposeDrawer: React.FC<Props> = ({ isOpen, onClose, purpose, canEdit, nextDisplayOrder, onReload }) => {
  const save = useSaveConsentPurpose();
  const [form, setForm] = useState<PurposeFormValue>(EMPTY_PURPOSE);
  const [baseline, setBaseline] = useState('');
  const [rowVersion, setRowVersion] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);

  const load = (p: ConsentPurposeDto | null) => {
    const f = p ? purposeToForm(p) : { ...EMPTY_PURPOSE, displayOrder: nextDisplayOrder };
    setForm(f);
    setBaseline(JSON.stringify(f));
    setRowVersion(p?.rowVersion ?? null);
    setTouched(false);
    setCodeError(null);
    setConflict(null);
  };

  useEffect(() => {
    if (isOpen) load(purpose);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, purpose?.id, purpose?.rowVersion]);

  const isNew = !purpose;
  const dirty = canEdit && JSON.stringify(form) !== baseline;
  const errors = validatePurpose(form);
  const hasErrors = Object.keys(errors).length > 0;
  const err = (k: string) => (touched ? errors[k] : undefined);
  const patch = (p: Partial<PurposeFormValue>) => setForm((f) => ({ ...f, ...p }));

  const submit = async () => {
    setTouched(true);
    if (hasErrors) return;
    setCodeError(null);
    setConflict(null);
    try {
      await save.mutateAsync({ id: purpose?.id ?? null, payload: buildPurposeRequest(form, isNew ? undefined : rowVersion) });
      onClose();
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === 'PRIVACY_PURPOSE_DUPLICATE') setCodeError((e as { message?: string }).message || 'Mã mục đích đã tồn tại.');
      else if (isConflict(e)) setConflict(e);
      else toastPrivacyError(e, 'Không lưu được mục đích.');
    }
  };

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty && !save.isPending}
      icon={<Target className="w-5 h-5" />}
      title={isNew ? 'Thêm mục đích xử lý dữ liệu' : `${purpose.code} · ${purpose.name}`}
      subtitle={isNew ? 'Mục đích dùng khi ghi nhận đồng ý liên lạc' : 'Mã mục đích không đổi được sau khi tạo'}
      headerActions={!isNew ? <ActiveBadge active={purpose.isActive} /> : undefined}
      footer={
        <div className="flex items-center gap-2 w-full">
          {dirty && <span className="text-[11px] text-amber-700 dark:text-amber-300 mr-auto">Có thay đổi chưa lưu</span>}
          <div className="flex items-center gap-2 ml-auto">
            <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
              {canEdit ? 'Hủy' : 'Đóng'}
            </Button>
            {canEdit && (
              <Button icon={Save} loading={save.isPending} disabled={!isNew && !dirty} onClick={() => void submit()}>
                {isNew ? 'Tạo mục đích' : 'Lưu'}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        <MutationErrorBanner
          error={conflict}
          isReloading={reloading}
          onReloadLatest={async () => {
            setReloading(true);
            try {
              const fresh = await onReload();
              load(fresh ?? purpose);
            } finally {
              setReloading(false);
            }
          }}
        />
        {!canEdit && (
          <p className="rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
            Bạn chỉ có quyền xem (cần privacy.consent.admin để sửa).
          </p>
        )}
        <section className={FORM_SECTION}>
          <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_120px]`}>
            <Input
              label="Mã mục đích"
              required
              value={form.code}
              disabled={!canEdit || !isNew}
              onChange={(e) => {
                setCodeError(null);
                patch({ code: normalizePrivacyCode(e.target.value) });
              }}
              className="font-mono uppercase"
              placeholder="MARKETING_SMS"
              error={codeError ?? err('code')}
              helperText={isNew ? 'Không đổi được sau khi tạo.' : undefined}
            />
            <Input label="Tên mục đích" required value={form.name} disabled={!canEdit} maxLength={200} onChange={(e) => patch({ name: e.target.value })} placeholder="Gửi tin tư vấn, ưu đãi" error={err('name')} />
            <Input
              label="Thứ tự"
              type="number"
              min={0}
              value={String(form.displayOrder)}
              disabled={!canEdit}
              onChange={(e) => patch({ displayOrder: e.target.value === '' ? 0 : Number(e.target.value) })}
              className="text-right tabular-nums"
              error={err('displayOrder')}
            />
          </div>
          <Textarea label="Mô tả" value={form.description} disabled={!canEdit} rows={2} maxLength={1000} onChange={(e) => patch({ description: e.target.value })} placeholder="Mục đích này dùng cho…" />
          <Textarea
            label="Cơ sở pháp lý"
            value={form.legalBasisNote}
            disabled={!canEdit}
            rows={3}
            maxLength={2000}
            onChange={(e) => patch({ legalBasisNote: e.target.value })}
            placeholder="VD: Nghị định 13/2023/NĐ-CP, Điều 11 — sự đồng ý của chủ thể dữ liệu…"
            helperText="Ghi chú nội bộ cho pháp chế / kiểm toán (TBD: chờ pháp chế xác nhận nội dung chuẩn)."
          />
        </section>
        <section className={FORM_SECTION}>
          <SwitchRow
            checked={form.requiresExplicitConsent}
            onChange={(v) => patch({ requiresExplicitConsent: v })}
            disabled={!canEdit}
            label="Yêu cầu đồng ý rõ ràng"
            hint="Chỉ liên lạc khi có sự kiện Đồng ý; học sinh dưới tuổi quy định cần người giám hộ đồng ý thay."
          />
          <SwitchRow
            checked={form.requiresBrand}
            onChange={(v) => patch({ requiresBrand: v })}
            disabled={!canEdit}
            label="Theo thương hiệu"
            hint="Đồng ý được ghi nhận riêng cho từng thương hiệu (brand) — bắt buộc chọn thương hiệu khi ghi nhận."
          />
          <SwitchRow
            checked={form.isActive}
            onChange={(v) => patch({ isActive: v })}
            disabled={!canEdit}
            label="Đang dùng"
            hint="Tắt để ẩn khỏi form ghi nhận mới; sự kiện đã có vẫn giữ nguyên."
          />
        </section>
      </div>
    </SideDrawer>
  );
};
