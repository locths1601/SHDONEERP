import React, { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Save, Send } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input, Textarea } from '@/components/common/Input';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import {
  buildIdentityRequest,
  channelLabel,
  EMPTY_IDENTITY,
  identityToForm,
  providerLabel,
  providersForChannel,
  senderAddressHint,
  validateIdentity,
  type IdentityFormValue,
} from '../helpers';
import { COMM_KEYS, toastCommError, useSaveSenderIdentity } from '../hooks';
import type { CommSenderIdentityDto } from '../types';
import { ActiveBadge, BrandSelect, CHANNEL_OPTIONS, ToggleRow } from './CommUi';

interface Props {
  isOpen: boolean;
  /** null = tạo mới. */
  identity: CommSenderIdentityDto | null;
  /** Thương hiệu điền sẵn khi tạo (đang lọc). */
  defaultBrandCode?: string | null;
  canEdit: boolean;
  onClose: () => void;
}

const errCode = (e: unknown) => (e as { code?: string } | null)?.code;

/** Thêm / sửa danh tính gửi (thương hiệu × kênh). Thương hiệu + kênh không đổi sau khi tạo; ConfigJson không chứa bí mật. */
export const SenderIdentityDrawer: React.FC<Props> = ({ isOpen, identity, defaultBrandCode, canEdit, onClose }) => {
  const save = useSaveSenderIdentity();
  const qc = useQueryClient();
  const [form, setForm] = useState<IdentityFormValue>(EMPTY_IDENTITY);
  const [baseline, setBaseline] = useState('');
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);
  const isNew = !identity?.id;

  useEffect(() => {
    if (!isOpen) return;
    const f = identity ? identityToForm(identity) : { ...EMPTY_IDENTITY, brandCode: defaultBrandCode ?? '' };
    setForm(f);
    setBaseline(JSON.stringify(f));
    setTouched(false);
    setServerError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, identity?.id, identity?.rowVersion]);

  const errors = validateIdentity(form);
  const err = (k: string) => (touched ? errors[k] : undefined);
  const dirty = canEdit && JSON.stringify(form) !== baseline;
  const patch = (p: Partial<IdentityFormValue>) => setForm((f) => ({ ...f, ...p }));
  const providerOptions: SelectOption[] = useMemo(() => providersForChannel(form.channel).map((p) => ({ value: p, label: providerLabel(p), sublabel: p })), [form.channel]);

  const submit = async () => {
    setTouched(true);
    if (Object.keys(errors).length) return;
    setServerError(null);
    try {
      await save.mutateAsync({ id: identity?.id ?? null, payload: buildIdentityRequest(form, identity?.id ?? null, isNew ? null : identity?.rowVersion ?? null) });
      onClose();
    } catch (e) {
      const code = errCode(e);
      if (code === 'CONCURRENCY_CONFLICT' || code === 'VALIDATION_ERROR' || code === 'FORBIDDEN' || code === 'DUPLICATE_CODE') setServerError(e);
      else toastCommError(e, 'Không lưu được danh tính gửi.');
    }
  };

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty && !save.isPending}
      icon={<Send className="w-5 h-5" />}
      title={isNew ? 'Thêm danh tính gửi' : `${identity?.displayName} · ${channelLabel(identity?.channel)}`}
      subtitle="Địa chỉ / OA / brandname gửi tin theo thương hiệu × kênh. Bí mật nhà cung cấp nằm ở cấu hình máy chủ."
      headerActions={identity?.id ? <ActiveBadge active={identity.isActive} /> : undefined}
      footer={
        <div className="flex items-center gap-2 w-full">
          {dirty && <span className="text-[11px] text-amber-700 dark:text-amber-300 mr-auto">Có thay đổi chưa lưu</span>}
          <div className="flex items-center gap-2 ml-auto">
            <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
              {canEdit ? 'Hủy' : 'Đóng'}
            </Button>
            {canEdit && (
              <Button icon={Save} loading={save.isPending} disabled={!isNew && !dirty} onClick={() => void submit()}>
                {isNew ? 'Tạo danh tính' : 'Lưu'}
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
                    await qc.refetchQueries({ queryKey: COMM_KEYS.identities });
                    onClose();
                  } finally {
                    setReloading(false);
                  }
                }
              : undefined
          }
        />
        <section className={FORM_SECTION} aria-label="Danh tính gửi">
          <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-3`}>
            <BrandSelect
              required
              value={form.brandCode}
              disabled={!canEdit || !isNew}
              onChange={(v) => patch({ brandCode: v || '' })}
              error={err('brandCode')}
              helperText={isNew ? undefined : 'Không đổi — tạo danh tính mới.'}
            />
            <CustomSelect
              label="Kênh"
              required
              options={CHANNEL_OPTIONS}
              value={form.channel}
              disabled={!canEdit || !isNew}
              onChange={(v) => patch({ channel: v, providerCode: (providersForChannel(v) as string[]).includes(form.providerCode) ? form.providerCode : 'Sandbox' })}
              error={err('channel')}
              helperText={isNew ? undefined : 'Không đổi — tạo danh tính mới.'}
              modal={false}
            />
            <CustomSelect
              label="Nhà cung cấp"
              required
              options={providerOptions}
              value={form.providerCode}
              disabled={!canEdit}
              onChange={(v) => patch({ providerCode: v })}
              error={err('providerCode')}
              helperText={form.channel === 'Email' ? 'SmtpQueue chỉ dùng cho Email.' : undefined}
              modal={false}
            />
          </div>
          <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-2`}>
            <Input
              label="Địa chỉ gửi"
              required
              value={form.senderAddress}
              disabled={!canEdit}
              maxLength={256}
              type={form.channel === 'Email' ? 'email' : 'text'}
              onChange={(e) => patch({ senderAddress: e.target.value })}
              placeholder={senderAddressHint(form.channel)}
              error={err('senderAddress')}
              helperText={err('senderAddress') ? undefined : senderAddressHint(form.channel)}
            />
            <Input label="Tên hiển thị" required value={form.displayName} disabled={!canEdit} maxLength={200} onChange={(e) => patch({ displayName: e.target.value })} placeholder="SHD Korea — Tuyển sinh" error={err('displayName')} />
          </div>
          <Textarea
            label="Cấu hình (JSON)"
            rows={5}
            value={form.configJson}
            disabled={!canEdit}
            onChange={(e) => patch({ configJson: e.target.value })}
            className="font-mono text-[12px]"
            placeholder={'{\n  "secretRef": "Comm:Zalo:ShdKorea",\n  "oaId": "1234567890"\n}'}
            error={err('configJson')}
            helperText={
              err('configJson')
                ? undefined
                : 'Object JSON, KHÔNG chứa mật khẩu / token / API key. Bí mật khai báo ở cấu hình máy chủ và tham chiếu bằng "secretRef".'
            }
          />
          <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-2`}>
            <ToggleRow label="Mặc định cho kênh" hint="Mỗi thương hiệu × kênh chỉ một danh tính mặc định — bật sẽ bỏ mặc định của danh tính khác." checked={form.isDefault} disabled={!canEdit} onChange={(v) => patch({ isDefault: v })} />
            <ToggleRow label="Đang dùng" checked={form.isActive} disabled={!canEdit} onChange={(v) => patch({ isActive: v })} />
          </div>
        </section>
      </div>
    </SideDrawer>
  );
};
