import React, { useEffect, useMemo, useState } from 'react';
import { BellRing, Save } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input, Textarea } from '@/components/common/Input';
import { CustomSelect } from '@/components/common/CustomSelect';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { FIELD_ERROR, FIELD_HELP, FIELD_LABEL, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import {
  ALL_CHANNELS,
  buildEventRequest,
  CHANNEL_META,
  COMMON_PLACEHOLDERS,
  eventToForm,
  extractPlaceholders,
  isNtfConflict,
  moduleLabel,
  SEVERITY_OPTIONS,
  validateEventForm,
  type EventFormValue,
} from '../helpers';
import { toastNotificationError, useSaveNotificationEvent } from '../hooks';
import type { NotificationEventDefinitionDto } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  event: NotificationEventDefinitionDto | null;
  canEdit: boolean;
  onReload: () => Promise<NotificationEventDefinitionDto | undefined>;
}

const SwitchRow: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label: string;
  hint: string;
}> = ({ checked, onChange, disabled, label, hint }) => (
  <label className="flex items-start gap-3 cursor-pointer">
    <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={label} className="mt-0.5 shrink-0" />
    <span className="min-w-0">
      <span className="block text-[13px] font-medium text-slate-800 dark:text-slate-100">{label}</span>
      <span className={FIELD_HELP + ' !mt-0 block'}>{hint}</span>
    </span>
  </label>
);

/** SCR-SYS-NTF — sửa định nghĩa sự kiện thông báo (mã / module bất biến). */
export const NotificationEventDrawer: React.FC<Props> = ({ isOpen, onClose, event, canEdit, onReload }) => {
  const save = useSaveNotificationEvent();
  const [form, setForm] = useState<EventFormValue | null>(null);
  const [baseline, setBaseline] = useState('');
  const [base, setBase] = useState<NotificationEventDefinitionDto | null>(null);
  const [touched, setTouched] = useState(false);
  const [conflict, setConflict] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);

  const load = (e: NotificationEventDefinitionDto | null) => {
    setBase(e);
    const f = e ? eventToForm(e) : null;
    setForm(f);
    setBaseline(JSON.stringify(f));
    setTouched(false);
    setConflict(null);
  };

  useEffect(() => {
    if (isOpen) load(event);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, event?.code, event?.rowVersion]);

  const placeholders = useMemo(() => (form ? extractPlaceholders(form.titleTemplate, form.bodyTemplate, form.deepLinkTemplate) : []), [form]);

  if (!event) return null;
  const dirty = canEdit && form !== null && JSON.stringify(form) !== baseline;
  const errors = form ? validateEventForm(form) : {};
  const err = (k: string) => (touched ? errors[k] : undefined);
  const patch = (p: Partial<EventFormValue>) => setForm((f) => (f ? { ...f, ...p } : f));

  const submit = async () => {
    if (!form || !base) return;
    setTouched(true);
    if (Object.keys(errors).length) return;
    setConflict(null);
    try {
      await save.mutateAsync(buildEventRequest(base, form));
      onClose();
    } catch (e) {
      if (isNtfConflict(e)) setConflict(e);
      else toastNotificationError(e, 'Không lưu được sự kiện thông báo.');
    }
  };

  const hintTokens = [...new Set([...placeholders, ...COMMON_PLACEHOLDERS])];

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty && !save.isPending}
      icon={<BellRing className="w-5 h-5" />}
      title={`${event.code} · ${event.name}`}
      subtitle={`Module ${moduleLabel(event.module)} · mã sự kiện không đổi được`}
      headerActions={<StatusBadge status={event.isActive ? 'Active' : 'Inactive'} label={event.isActive ? 'Đang bật' : 'Đã tắt'} size="sm" />}
      footer={
        <div className="flex items-center gap-2 w-full">
          {dirty && <span className="text-[11px] text-amber-700 dark:text-amber-300 mr-auto">Có thay đổi chưa lưu</span>}
          <div className="flex items-center gap-2 ml-auto">
            <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
              {canEdit ? 'Hủy' : 'Đóng'}
            </Button>
            {canEdit && (
              <Button icon={Save} loading={save.isPending} disabled={!dirty} onClick={() => void submit()}>
                Lưu
              </Button>
            )}
          </div>
        </div>
      }
    >
      {form && (
        <div className="space-y-3">
          <MutationErrorBanner
            error={conflict}
            isReloading={reloading}
            onReloadLatest={async () => {
              setReloading(true);
              try {
                const fresh = await onReload();
                load(fresh ?? event);
              } finally {
                setReloading(false);
              }
            }}
          />
          {!canEdit && (
            <p className="rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
              Bạn chỉ có quyền xem (cần system.notification.manage để sửa).
            </p>
          )}
          <section className={FORM_SECTION}>
            <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]`}>
              <Input
                label="Tên sự kiện"
                required
                value={form.name}
                disabled={!canEdit}
                maxLength={200}
                onChange={(e) => patch({ name: e.target.value })}
                error={err('name')}
              />
              <CustomSelect
                label="Mức độ"
                required
                options={SEVERITY_OPTIONS}
                value={form.severity}
                disabled={!canEdit}
                onChange={(v) => patch({ severity: v })}
                error={err('severity')}
              />
            </div>
            <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-start`}>
              <Input
                label="Leo thang sau (phút)"
                type="number"
                min={1}
                value={form.escalateAfterMinutes}
                disabled={!canEdit}
                onChange={(e) => patch({ escalateAfterMinutes: e.target.value })}
                className="text-right tabular-nums"
                placeholder="Không leo thang"
                error={err('escalateAfterMinutes')}
              />
              <div className="md:pt-5 text-xs text-slate-600 dark:text-slate-300 leading-snug">
                Nếu người nhận <b>vẫn chưa đọc</b> sau N phút, hệ thống gửi lại cho <b>quản lý trong phạm vi</b> của họ, tiêu đề có tiền tố{' '}
                <span className="whitespace-nowrap">“Leo thang: ”</span>. Chỉ leo thang <b>tối đa 1 cấp</b>; để trống = không leo thang.
              </div>
            </div>
            <div>
              <span className={FIELD_LABEL}>
                Kênh mặc định <span className="text-rose-600">*</span>
              </span>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {ALL_CHANNELS.map((c) => (
                  <label key={c} className="inline-flex items-start gap-2 cursor-pointer min-w-0" title={CHANNEL_META[c].hint}>
                    <Checkbox
                      checked={form.channels.includes(c)}
                      disabled={!canEdit}
                      onCheckedChange={(v) =>
                        patch({
                          channels: v ? [...form.channels, c] : form.channels.filter((x) => x !== c),
                        })
                      }
                      aria-label={CHANNEL_META[c].label}
                      className="mt-0.5"
                    />
                    <span className="min-w-0">
                      <span className="block text-[13px] text-slate-800 dark:text-slate-100">{CHANNEL_META[c].label}</span>
                      <span className="block text-[11px] text-slate-500">{CHANNEL_META[c].hint}</span>
                    </span>
                  </label>
                ))}
              </div>
              {err('channels') && <p className={FIELD_ERROR}>{err('channels')}</p>}
            </div>
          </section>

          <section className={FORM_SECTION}>
            <Input
              label="Mẫu tiêu đề"
              required
              value={form.titleTemplate}
              disabled={!canEdit}
              maxLength={300}
              onChange={(e) => patch({ titleTemplate: e.target.value })}
              error={err('titleTemplate')}
              placeholder="Bạn được giao lead {{leadName}}"
            />
            <Textarea
              label="Mẫu nội dung"
              required
              rows={4}
              value={form.bodyTemplate}
              disabled={!canEdit}
              maxLength={2000}
              onChange={(e) => patch({ bodyTemplate: e.target.value })}
              error={err('bodyTemplate')}
            />
            <Input
              label="Mẫu link mở bản ghi"
              value={form.deepLinkTemplate}
              disabled={!canEdit}
              maxLength={500}
              onChange={(e) => patch({ deepLinkTemplate: e.target.value })}
              error={err('deepLinkTemplate')}
              placeholder="/crm/leads/{{leadId}}"
              className="font-mono"
            />
            <div className="rounded-md border border-dashed border-slate-300 dark:border-slate-700 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
              <p className="font-semibold mb-1">Trường trộn — viết dạng {'{{tenTruong}}'}</p>
              <p className="mb-1.5 text-[11px] text-slate-500">
                Giá trị do sự kiện nguồn cung cấp; trường không có dữ liệu sẽ để trống. Đậm = đang dùng trong mẫu.
              </p>
              <div className="flex flex-wrap gap-1">
                {hintTokens.map((t) => (
                  <code
                    key={t}
                    className={
                      placeholders.includes(t)
                        ? 'px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-sky-300 font-semibold'
                        : 'px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }
                  >{`{{${t}}}`}</code>
                ))}
              </div>
            </div>
          </section>

          <section className={FORM_SECTION}>
            <SwitchRow
              checked={form.isMandatory}
              onChange={(v) => patch({ isMandatory: v })}
              disabled={!canEdit}
              label="Bắt buộc"
              hint="Người dùng không tắt được kênh mặc định của sự kiện này trong tùy chọn cá nhân."
            />
            <SwitchRow
              checked={form.isActive}
              onChange={(v) => patch({ isActive: v })}
              disabled={!canEdit}
              label="Đang bật"
              hint="Tắt để ngừng tạo thông báo cho sự kiện này (không ảnh hưởng thông báo đã gửi)."
            />
          </section>
          <p className="text-[11px] text-slate-500 tabular-nums">Đã gửi 7 ngày qua: {event.sentLast7Days.toLocaleString('vi-VN')} thông báo</p>
        </div>
      )}
    </SideDrawer>
  );
};
