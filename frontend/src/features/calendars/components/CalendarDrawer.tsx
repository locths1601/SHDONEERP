import React, { useEffect, useState } from 'react';
import { CalendarClock, Save } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { CustomSelect } from '@/components/common/CustomSelect';
import { BlockSkeleton, MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Switch } from '@/components/ui/switch';
import { FIELD_ERROR, FIELD_HELP, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { LegalEntitySelect } from '@/features/crm/components/CrmUi';
import {
  buildCalendarRequest,
  calendarToForm,
  EMPTY_CALENDAR,
  isCalendarConflict,
  isDuplicateCode,
  normalizeCalendarCode,
  TIMEZONES,
  validateCalendar,
  type CalendarFormValue,
} from '../helpers';
import { toastCalendarError, useBusinessCalendar, useSaveBusinessCalendar } from '../hooks';
import { AssignmentsEditor, CalendarPreviewBox, HolidaysEditor, WeeklyHoursEditor } from './CalendarEditors';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** null = tạo mới. */
  calendarId: string | null;
  canEdit: boolean;
  /** Sau khi tạo mới: mở lại drawer ở chế độ sửa lịch vừa tạo (để thử tính hạn). */
  onCreated: (id: string) => void;
}

const SwitchRow: React.FC<{ checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string; hint: string }> = ({ checked, onChange, disabled, label, hint }) => (
  <label className="flex items-start gap-3 cursor-pointer">
    <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={label} className="mt-0.5 shrink-0" />
    <span className="min-w-0">
      <span className="block text-[13px] font-medium text-slate-800 dark:text-slate-100">{label}</span>
      <span className={FIELD_HELP + ' !mt-0 block'}>{hint}</span>
    </span>
  </label>
);

/** SCR-SYS-CAL — tạo / sửa lịch làm việc: thông tin chung, giờ theo thứ, ngày nghỉ theo năm, phạm vi áp dụng, thử tính hạn. */
export const CalendarDrawer: React.FC<Props> = ({ isOpen, onClose, calendarId, canEdit, onCreated }) => {
  const detail = useBusinessCalendar(isOpen ? calendarId : null);
  const save = useSaveBusinessCalendar();
  const [form, setForm] = useState<CalendarFormValue>(EMPTY_CALENDAR);
  const [baseline, setBaseline] = useState('');
  const [rowVersion, setRowVersion] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);

  const isNew = !calendarId;
  const cal = detail.data ?? null;

  const load = (f: CalendarFormValue, rv: string | null) => {
    setForm(f);
    setBaseline(JSON.stringify(f));
    setRowVersion(rv);
    setTouched(false);
    setCodeError(null);
    setServerError(null);
  };

  useEffect(() => {
    if (!isOpen) return;
    if (isNew) load(EMPTY_CALENDAR, null);
    else if (cal) load(calendarToForm(cal), cal.rowVersion ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isNew, cal?.id, cal?.rowVersion]);

  const ready = isNew || Boolean(cal);
  const dirty = canEdit && ready && JSON.stringify(form) !== baseline;
  const errors = validateCalendar(form);
  const hasErrors = Object.keys(errors).length > 0;
  const err = (k: string) => (touched ? errors[k] : undefined);
  const patch = (p: Partial<CalendarFormValue>) => setForm((f) => ({ ...f, ...p }));

  const submit = async () => {
    setTouched(true);
    if (hasErrors) return;
    setCodeError(null);
    setServerError(null);
    try {
      const res = await save.mutateAsync({ id: calendarId, payload: buildCalendarRequest(form, isNew ? undefined : rowVersion) });
      if (isNew && res?.id) onCreated(res.id);
      else if (res) load(calendarToForm(res), res.rowVersion ?? null);
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (isDuplicateCode(e)) setCodeError((e as { message?: string }).message || 'Mã lịch đã tồn tại.');
      else if (isCalendarConflict(e) || code === 'VALIDATION_ERROR') setServerError(e);
      else toastCalendarError(e, 'Không lưu được lịch làm việc.');
    }
  };

  let body: React.ReactNode;
  if (!isNew && detail.isLoading) body = <BlockSkeleton blocks={4} />;
  else if (!isNew && detail.isError) body = <QueryErrorState error={detail.error} onRetry={() => void detail.refetch()} title="Không tải được lịch" />;
  else
    body = (
      <div className="space-y-3">
        <MutationErrorBanner
          error={serverError}
          isReloading={reloading}
          onReloadLatest={
            isCalendarConflict(serverError)
              ? async () => {
                  setReloading(true);
                  try {
                    const res = await detail.refetch();
                    if (res.data) load(calendarToForm(res.data), res.data.rowVersion ?? null);
                  } finally {
                    setReloading(false);
                  }
                }
              : undefined
          }
        />
        {!canEdit && (
          <p className="rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
            Bạn chỉ có quyền xem (cần system.calendar.manage để sửa).
          </p>
        )}
        <section className={FORM_SECTION} aria-label="Thông tin chung">
          <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]`}>
            <Input
              label="Mã lịch"
              required
              value={form.code}
              disabled={!canEdit || !isNew}
              onChange={(e) => {
                setCodeError(null);
                patch({ code: normalizeCalendarCode(e.target.value) });
              }}
              className="font-mono uppercase"
              placeholder="VN_STANDARD"
              error={codeError ?? err('code')}
              helperText={isNew ? 'Không đổi được sau khi tạo.' : undefined}
            />
            <Input label="Tên lịch" required value={form.name} disabled={!canEdit} maxLength={200} onChange={(e) => patch({ name: e.target.value })} placeholder="Lịch làm việc Việt Nam" error={err('name')} />
          </div>
          <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-2`}>
            <CustomSelect
              label="Múi giờ"
              required
              options={TIMEZONES.map((t) => ({ value: t.value, label: t.label, sublabel: t.value }))}
              value={form.timeZoneId}
              disabled={!canEdit}
              onChange={(v) => patch({ timeZoneId: v })}
              error={err('timeZoneId')}
            />
            <LegalEntitySelect
              label="Pháp nhân sở hữu"
              value={form.legalEntityId}
              disabled={!canEdit}
              onChange={(v) => patch({ legalEntityId: v })}
              isClearable
              placeholder="Dùng chung toàn tập đoàn"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <SwitchRow
              checked={form.isDefault}
              onChange={(v) => patch({ isDefault: v })}
              disabled={!canEdit}
              label="Lịch mặc định"
              hint="Dùng khi chi nhánh / khối / pháp nhân không có lịch riêng. Chỉ một lịch mặc định — bật ở đây sẽ bỏ mặc định của lịch khác."
            />
            <SwitchRow checked={form.isActive} onChange={(v) => patch({ isActive: v })} disabled={!canEdit} label="Đang dùng" hint="Tắt để ngừng áp dụng lịch cho hạn mới (hạn đã tính giữ nguyên)." />
          </div>
        </section>

        <WeeklyHoursEditor hours={form.hours} onChange={(hours) => patch({ hours })} disabled={!canEdit} showErrors={touched} />
        {touched && errors.hours && <p className={FIELD_ERROR}>{errors.hours}</p>}
        <HolidaysEditor holidays={form.holidays} onChange={(holidays) => patch({ holidays })} disabled={!canEdit} />
        <AssignmentsEditor assignments={form.assignments} onChange={(assignments) => patch({ assignments })} disabled={!canEdit} />
        <CalendarPreviewBox key={calendarId ?? 'new'} calendarId={calendarId} timeZoneId={form.timeZoneId} dirty={dirty} />
      </div>
    );

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty && !save.isPending}
      icon={<CalendarClock className="w-5 h-5" />}
      title={isNew ? 'Thêm lịch làm việc' : cal ? `${cal.code} · ${cal.name}` : 'Lịch làm việc'}
      subtitle={isNew ? 'Giờ làm theo thứ, ngày nghỉ và phạm vi áp dụng — dùng để tính hạn SLA' : 'Mã lịch không đổi được sau khi tạo'}
      headerActions={
        cal ? (
          <div className="flex items-center gap-1.5">
            {cal.isDefault && <StatusBadge status="Default" label="Mặc định" tone="info" size="sm" />}
            <StatusBadge status={cal.isActive ? 'Active' : 'Inactive'} label={cal.isActive ? 'Đang dùng' : 'Ngừng dùng'} size="sm" />
          </div>
        ) : undefined
      }
      footer={
        <div className="flex items-center gap-2 w-full">
          {dirty && <span className="text-[11px] text-amber-700 dark:text-amber-300 mr-auto">Có thay đổi chưa lưu</span>}
          <div className="flex items-center gap-2 ml-auto">
            <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
              {canEdit ? 'Hủy' : 'Đóng'}
            </Button>
            {canEdit && (
              <Button icon={Save} loading={save.isPending} disabled={!ready || (!isNew && !dirty)} onClick={() => void submit()}>
                {isNew ? 'Tạo lịch' : 'Lưu'}
              </Button>
            )}
          </div>
        </div>
      }
    >
      {body}
    </SideDrawer>
  );
};
