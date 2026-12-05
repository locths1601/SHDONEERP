import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Save } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input, Textarea } from '@/components/common/Input';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { FIELD_LABEL, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { LegalEntitySelect } from '@/features/crm/components/CrmUi';
import { brandToForm, buildBrandRequest, EMPTY_BRAND, normalizeBrandCode, SMS_SIGNATURE_MAX, validateBrand, type BrandFormValue } from '../helpers';
import { COMM_KEYS, toastCommError, useSaveBrand } from '../hooks';
import type { CommBrandDto } from '../types';
import { ActiveBadge, ToggleRow } from './CommUi';
import { HtmlSandbox } from './TemplatePreviewPanel';

interface Props {
  isOpen: boolean;
  /** null = tạo mới. */
  brand: CommBrandDto | null;
  canEdit: boolean;
  onClose: () => void;
}

const errCode = (e: unknown) => (e as { code?: string } | null)?.code;

/** Thêm / sửa thương hiệu: mã (khi tạo), tên, pháp nhân, chữ ký SMS, footer email HTML (xem trước cô lập). */
export const BrandDrawer: React.FC<Props> = ({ isOpen, brand, canEdit, onClose }) => {
  const save = useSaveBrand();
  const qc = useQueryClient();
  const [form, setForm] = useState<BrandFormValue>(EMPTY_BRAND);
  const [baseline, setBaseline] = useState('');
  const [touched, setTouched] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);
  const isNew = !brand?.id;

  const load = (f: BrandFormValue) => {
    setForm(f);
    setBaseline(JSON.stringify(f));
    setTouched(false);
    setCodeError(null);
    setServerError(null);
  };

  useEffect(() => {
    if (!isOpen) return;
    load(brand ? brandToForm(brand) : EMPTY_BRAND);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, brand?.id, brand?.code, brand?.rowVersion]);

  const errors = validateBrand(form);
  const err = (k: string) => (touched ? errors[k] : undefined);
  const dirty = canEdit && JSON.stringify(form) !== baseline;
  const patch = (p: Partial<BrandFormValue>) => setForm((f) => ({ ...f, ...p }));

  const submit = async () => {
    setTouched(true);
    if (Object.keys(errors).length) return;
    setCodeError(null);
    setServerError(null);
    try {
      await save.mutateAsync({ id: brand?.id ?? null, payload: buildBrandRequest(form, brand?.id ?? null, isNew ? null : brand?.rowVersion ?? null) });
      onClose();
    } catch (e) {
      const code = errCode(e);
      if (code === 'DUPLICATE_CODE') setCodeError((e as { message?: string }).message || 'Mã thương hiệu đã tồn tại.');
      else if (code === 'CONCURRENCY_CONFLICT' || code === 'VALIDATION_ERROR' || code === 'FORBIDDEN') setServerError(e);
      else toastCommError(e, 'Không lưu được thương hiệu.');
    }
  };

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty && !save.isPending}
      icon={<BadgeCheck className="w-5 h-5" />}
      title={isNew ? 'Thêm thương hiệu' : `${brand?.code} · ${brand?.name}`}
      subtitle="Thương hiệu dùng trên lead / cơ hội / sổ đồng ý, danh tính gửi và mẫu tin (AS-B-11)"
      headerActions={brand?.id ? <ActiveBadge active={brand.isActive} /> : undefined}
      footer={
        <div className="flex items-center gap-2 w-full">
          {dirty && <span className="text-[11px] text-amber-700 dark:text-amber-300 mr-auto">Có thay đổi chưa lưu</span>}
          <div className="flex items-center gap-2 ml-auto">
            <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
              {canEdit ? 'Hủy' : 'Đóng'}
            </Button>
            {canEdit && (
              <Button icon={Save} loading={save.isPending} disabled={!isNew && !dirty} onClick={() => void submit()}>
                {isNew ? 'Tạo thương hiệu' : 'Lưu'}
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
            errCode(serverError) === 'CONCURRENCY_CONFLICT'
              ? async () => {
                  setReloading(true);
                  try {
                    await qc.refetchQueries({ queryKey: COMM_KEYS.brands });
                    onClose();
                  } finally {
                    setReloading(false);
                  }
                }
              : undefined
          }
        />
        <section className={FORM_SECTION} aria-label="Thông tin thương hiệu">
          <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]`}>
            <Input
              label="Mã thương hiệu"
              required
              value={form.code}
              disabled={!canEdit || !isNew}
              onChange={(e) => {
                setCodeError(null);
                patch({ code: normalizeBrandCode(e.target.value) });
              }}
              className="font-mono uppercase"
              placeholder="SHD_KOREA"
              error={codeError ?? err('code')}
              helperText={isNew ? 'Chữ in hoa, số, gạch dưới. Không đổi sau khi tạo.' : 'Không đổi mã — mã đã gắn trên lead / cơ hội.'}
            />
            <Input label="Tên thương hiệu" required value={form.name} disabled={!canEdit} maxLength={200} onChange={(e) => patch({ name: e.target.value })} placeholder="SHD Korea" error={err('name')} />
          </div>
          <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-2 items-start`}>
            <LegalEntitySelect required value={form.legalEntityId} disabled={!canEdit} onChange={(v) => patch({ legalEntityId: v || '' })} error={err('legalEntityId')} />
            <Input
              label="Chữ ký SMS"
              value={form.smsSignature}
              disabled={!canEdit}
              maxLength={SMS_SIGNATURE_MAX + 10}
              onChange={(e) => patch({ smsSignature: e.target.value })}
              placeholder="SHD Korea"
              error={err('smsSignature')}
              helperText={`${form.smsSignature.length}/${SMS_SIGNATURE_MAX} ký tự — nên viết không dấu.`}
            />
          </div>
          <ToggleRow label="Đang dùng" hint="Tắt để ngừng chọn thương hiệu này cho lead / mẫu mới (dữ liệu cũ vẫn giữ)." checked={form.isActive} disabled={!canEdit} onChange={(v) => patch({ isActive: v })} />
        </section>
        <section className={FORM_SECTION} aria-label="Footer email">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
            <Textarea
              label="Footer email (HTML)"
              rows={8}
              value={form.emailFooterHtml}
              disabled={!canEdit}
              onChange={(e) => patch({ emailFooterHtml: e.target.value })}
              className="font-mono text-[12px]"
              placeholder={'<p><b>Công ty ...</b><br>Địa chỉ ... · Hotline ...</p>'}
              helperText="Thông tin pháp lý gắn cuối mọi email của thương hiệu. Script / sự kiện không chạy khi hiển thị."
            />
            <div className="min-w-0">
              <span className={FIELD_LABEL}>Xem trước footer</span>
              {form.emailFooterHtml.trim() ? (
                <HtmlSandbox title="Xem trước footer email" html={form.emailFooterHtml} minHeight={150} />
              ) : (
                <p className="rounded-md border border-dashed border-slate-300 dark:border-slate-700 px-3 py-8 text-center text-xs text-slate-500">Chưa có footer.</p>
              )}
            </div>
          </div>
        </section>
        {brand?.id && (
          <p className="text-[11px] text-slate-500 tabular-nums">
            Đang dùng ở {brand.leadCount ?? 0} lead · {brand.templateCount ?? 0} mẫu tin · {brand.senderIdentityCount ?? 0} danh tính gửi.
          </p>
        )}
      </div>
    </SideDrawer>
  );
};
