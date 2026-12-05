import React, { useMemo } from 'react';
import { Info } from 'lucide-react';
import { Input } from '@/components/common/Input';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { FIELD_HELP, FORM_GRID } from '@/lib/controlSize';
import { useConsentPurposes } from '@/features/crm/householdHooks';
import { canUseSmsFallback, normalizeTemplateCode, type TemplateMetaForm } from '../helpers';
import { useSmsTemplatesForFallback } from '../hooks';
import { BrandSelect, CHANNEL_OPTIONS, LANGUAGE_OPTIONS, MESSAGE_CLASS_OPTIONS, ToggleRow } from './CommUi';

interface Props {
  value: TemplateMetaForm;
  onChange: (patch: Partial<TemplateMetaForm>) => void;
  errors: Record<string, string>;
  showErrors: boolean;
  isNew: boolean;
  readOnly?: boolean;
  /** Đã có bản duyệt / chờ duyệt → backend không cho đổi loại tin. */
  lockMessageClass?: boolean;
  /** Mẫu đang mở (loại khỏi danh sách mẫu dự phòng). */
  selfId?: string | null;
}

/** BR-CRM-039 — nhắc quy tắc mẫu Marketing. */
export const MarketingRuleHint: React.FC<{ channel: string }> = ({ channel }) => (
  <p className="flex items-start gap-1.5 rounded-md border border-violet-200 dark:border-violet-900/60 bg-violet-50/70 dark:bg-violet-950/30 px-2.5 py-1.5 text-xs text-violet-900 dark:text-violet-200">
    <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
    <span className="min-w-0">
      BR-CRM-039: mẫu Marketing phải được <b>người khác người soạn</b> duyệt (không tự duyệt)
      {channel === 'Email' ? (
        <>
          {' '}và email phải chứa link hủy đăng ký <code className="font-mono">{'{{unsubscribe.url}}'}</code>.
        </>
      ) : (
        '.'
      )}{' '}
      Chỉ gửi cho người đã đồng ý mục đích tương ứng.
    </span>
  </p>
);

/** Thông tin mẫu: mã, tên, kênh, thương hiệu, ngôn ngữ, loại tin, mục đích đồng ý, dự phòng SMS (ZNS). */
export const TemplateMetaFields: React.FC<Props> = ({ value: f, onChange, errors, showErrors, isNew, readOnly, lockMessageClass, selfId }) => {
  const err = (k: string) => (showErrors ? errors[k] : undefined);
  const purposesQ = useConsentPurposes(!readOnly);
  const purposeOptions: SelectOption[] = useMemo(
    () => (purposesQ.data ?? []).map((p) => ({ value: p.code, label: p.name, sublabel: p.code })),
    [purposesQ.data]
  );
  const fallbackAllowed = canUseSmsFallback(f.channel, f.messageClass);
  const smsQ = useSmsTemplatesForFallback(fallbackAllowed && f.allowSmsFallback && !readOnly);
  const smsOptions: SelectOption[] = useMemo(
    () => (smsQ.data?.items ?? []).filter((t) => t.id !== selfId).map((t) => ({ value: t.id, label: t.name, sublabel: t.code + (t.currentVersionNo ? '' : ' · chưa có bản duyệt') })),
    [smsQ.data, selfId]
  );

  return (
    <div className="space-y-3">
      <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]`}>
        <Input
          label="Mã mẫu"
          required
          value={f.code}
          disabled={readOnly || !isNew}
          onChange={(e) => onChange({ code: normalizeTemplateCode(e.target.value) })}
          className="font-mono uppercase"
          placeholder="KR_WELCOME_EMAIL"
          error={err('code')}
          helperText={isNew ? 'Chữ in hoa, số, _ hoặc -. Không đổi sau khi tạo.' : undefined}
        />
        <Input label="Tên mẫu" required value={f.name} disabled={readOnly} maxLength={200} onChange={(e) => onChange({ name: e.target.value })} placeholder="Chào mừng lead mới — du học Hàn" error={err('name')} />
      </div>
      <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`}>
        <CustomSelect
          label="Kênh"
          required
          options={CHANNEL_OPTIONS}
          value={f.channel}
          disabled={readOnly || !isNew}
          onChange={(v) => onChange({ channel: v, allowSmsFallback: false, fallbackTemplateId: '' })}
          error={err('channel')}
          helperText={isNew ? undefined : 'Không đổi kênh — tạo mẫu mới.'}
          modal={false}
        />
        <CustomSelect
          label="Loại tin"
          required
          options={MESSAGE_CLASS_OPTIONS}
          value={f.messageClass}
          disabled={readOnly || lockMessageClass}
          onChange={(v) => onChange({ messageClass: v, ...(v === 'Marketing' ? { allowSmsFallback: false, fallbackTemplateId: '' } : {}) })}
          error={err('messageClass')}
          helperText={lockMessageClass ? 'Đã có bản duyệt / chờ duyệt — không đổi loại tin.' : undefined}
          modal={false}
        />
        <BrandSelect value={f.brandCode} disabled={readOnly} onChange={(v) => onChange({ brandCode: v || '' })} isClearable placeholder="Mọi thương hiệu" />
        <CustomSelect label="Ngôn ngữ" options={LANGUAGE_OPTIONS} value={f.language} disabled={readOnly} onChange={(v) => onChange({ language: v || 'vi' })} modal={false} />
      </div>
      <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-2 items-start`}>
        <CustomSelect
          label="Mục đích đồng ý"
          options={purposeOptions}
          value={f.consentPurposeCode || null}
          disabled={readOnly || purposesQ.isLoading}
          onChange={(v) => onChange({ consentPurposeCode: v || '' })}
          isClearable
          searchable
          placeholder={purposesQ.isLoading ? 'Đang tải…' : 'Không gắn mục đích'}
          helperText={f.messageClass === 'Marketing' ? 'Nên gắn mục đích để kiểm tra đồng ý khi gửi.' : undefined}
          modal={false}
        />
        {f.channel === 'Zns' && (
          <div className="space-y-2 md:pt-5">
            <ToggleRow
              label="Dự phòng sang SMS"
              hint={fallbackAllowed ? 'Gửi SMS khi ZNS thất bại (BR-CRM-041).' : 'Chỉ mẫu ZNS không phải Marketing mới được dự phòng SMS.'}
              checked={f.allowSmsFallback && fallbackAllowed}
              disabled={readOnly || !fallbackAllowed}
              onChange={(v) => onChange({ allowSmsFallback: v, fallbackTemplateId: v ? f.fallbackTemplateId : '' })}
            />
            {err('allowSmsFallback') && <p className="text-xs text-rose-600">{err('allowSmsFallback')}</p>}
          </div>
        )}
      </div>
      {f.channel === 'Zns' && f.allowSmsFallback && fallbackAllowed && (
        <CustomSelect
          label="Mẫu SMS dự phòng"
          required
          options={smsOptions}
          value={f.fallbackTemplateId || null}
          disabled={readOnly || smsQ.isLoading}
          onChange={(v) => onChange({ fallbackTemplateId: v || '' })}
          searchable
          placeholder={smsQ.isLoading ? 'Đang tải…' : smsOptions.length ? 'Chọn mẫu SMS đang dùng' : 'Chưa có mẫu SMS nào'}
          error={err('fallbackTemplateId')}
          modal={false}
        />
      )}
      {f.messageClass === 'Marketing' && <MarketingRuleHint channel={f.channel} />}
      {readOnly && <p className={FIELD_HELP}>Chỉ xem.</p>}
    </div>
  );
};
