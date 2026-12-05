import React, { useEffect, useMemo, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useIsFetching, useQuery } from '@tanstack/react-query';
import { Button, Select, SideDrawer, TimePicker } from '@/components/common';
import type { SelectOption } from '@/components/common';
import { calendarService } from '@/features/calendars/service';
import { NONE_OPTION } from '../../constants';
import { useDrawerInitialFocus } from '../../hooks/useDrawerInitialFocus';
import { TA_SETUP_QUERY_KEY, useSaveTaLegalEntitySetting } from '../../hooks/useTaSetup';
import type { TaLegalEntitySetting } from '../../types';
import { minutesToTime, parseTimeOfDay } from '../../utils/timeOffset';
import { TaMutationBanner } from '../TaMutationBanner';
import { FormSection, NumberField, SwitchRow, fieldId, formGrid, selectValue, toInt, type TaForm, type TaFormValues } from './formParts';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  setting: TaLegalEntitySetting | null;
}

const s = 'le-settings';

const buildDefaults = (x: TaLegalEntitySetting | null): TaFormValues => ({
  code: x?.legalEntityCode ?? '',
  name: x?.legalEntityName ?? '',
  legalEntityId: x?.legalEntityId ?? '',
  nightStart: minutesToTime(x?.nightStartMinutes ?? 1320),
  nightEnd: minutesToTime(x?.nightEndMinutes ?? 360),
  periodStartDay: x?.periodStartDay ?? 1,
  compOffEnabled: x?.compOffEnabled ?? false,
  compOffExpiryMonths: x?.compOffExpiryMonths ?? 0,
  confirmationDays: x?.confirmationDays ?? 3,
  otLateRegistrationDays: x?.otLateRegistrationDays ?? 0,
  mobilePhotoRequired: x?.mobilePhotoRequired ?? false,
  defaultCalendarId: x?.defaultCalendarId ?? NONE_OPTION,
});

/** Cài đặt chấm công của một pháp nhân (tạo bản ghi nếu chưa có). */
export const LegalEntitySettingDrawer: React.FC<Props> = ({ isOpen, onClose, setting }) => {
  const saveMutation = useSaveTaLegalEntitySetting();
  const isListFetching = useIsFetching({ queryKey: TA_SETUP_QUERY_KEY }) > 0;
  // Như TaCatalogDrawer: giữ rowVersion lúc mở form; chỉ nạp lại khi bấm "Tải lại mới nhất".
  const rowVersionRef = useRef<string | null>(setting?.hasSetting ? setting.rowVersionBase64 : null);
  const form: TaForm = useForm<TaFormValues>({ defaultValues: buildDefaults(setting) });
  const { control, handleSubmit, reset, watch, setError, clearErrors, formState } = form;

  useEffect(() => {
    if (isOpen) {
      saveMutation.reset();
      rowVersionRef.current = setting?.hasSetting ? setting.rowVersionBase64 : null;
      reset(buildDefaults(setting));
    }
  }, [isOpen, setting?.legalEntityId]); // eslint-disable-line react-hooks/exhaustive-deps

  useDrawerInitialFocus(isOpen, `#${fieldId(s, 'nightStart')}`, setting?.legalEntityId);

  // Lịch nghỉ lễ (FND-CAL): lịch dùng chung hoặc cùng pháp nhân.
  const { data: calendars = [], isLoading: calendarsLoading } = useQuery({
    queryKey: ['system-calendars', 'list'],
    queryFn: async () => (await calendarService.getList()) || [],
    enabled: isOpen,
    staleTime: 5 * 60 * 1000,
  });
  const calendarOptions = useMemo<SelectOption[]>(() => {
    const list = calendars.filter((c) => c.isActive && (!c.legalEntityId || c.legalEntityId === setting?.legalEntityId));
    const opts: SelectOption[] = [
      { value: NONE_OPTION, label: '— Theo lịch mặc định hệ thống —' },
      ...list.map((c) => ({ value: c.id, label: `${c.code} — ${c.name}`, sublabel: c.legalEntityName ?? 'Dùng chung' })),
    ];
    if (setting?.defaultCalendarId && !list.some((c) => c.id === setting.defaultCalendarId)) {
      opts.push({ value: setting.defaultCalendarId, label: setting.defaultCalendarName ?? 'Lịch hiện tại' });
    }
    return opts;
  }, [calendars, setting]);

  const compOffEnabled = watch('compOffEnabled');
  const nightStart = watch('nightStart') as string;
  const nightEnd = watch('nightEnd') as string;
  const nightSpansMidnight = (() => {
    const a = parseTimeOfDay(nightStart);
    const b = parseTimeOfDay(nightEnd);
    return a !== null && b !== null && b <= a;
  })();

  const onSubmit = async (v: TaFormValues) => {
    const start = parseTimeOfDay(v.nightStart);
    const end = parseTimeOfDay(v.nightEnd);
    if (start === null) return setError('nightStart', { type: 'manual', message: 'Nhập giờ dạng HH:mm.' });
    if (end === null) return setError('nightEnd', { type: 'manual', message: 'Nhập giờ dạng HH:mm.' });
    if (start === end) return setError('nightEnd', { type: 'manual', message: 'Giờ kết thúc phải khác giờ bắt đầu.' });
    if (!setting) return;
    try {
      await saveMutation.mutateAsync({
        legalEntityId: setting.legalEntityId,
        payload: {
          nightStartMinutes: start,
          nightEndMinutes: end,
          periodStartDay: toInt(v.periodStartDay, 1),
          compOffEnabled: Boolean(v.compOffEnabled),
          compOffExpiryMonths: toInt(v.compOffExpiryMonths),
          confirmationDays: toInt(v.confirmationDays),
          otLateRegistrationDays: toInt(v.otLateRegistrationDays),
          mobilePhotoRequired: Boolean(v.mobilePhotoRequired),
          defaultCalendarId: v.defaultCalendarId && v.defaultCalendarId !== NONE_OPTION ? v.defaultCalendarId : null,
          rowVersionBase64: rowVersionRef.current,
        },
      });
      onClose();
    } catch {
      // Lỗi hiển thị qua banner (409 có nút "Tải lại mới nhất").
    }
  };

  const isSubmitting = saveMutation.isPending;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty}
      title={`Cài đặt chấm công: ${setting?.legalEntityName ?? ''}`}
      subtitle={setting?.hasSetting ? 'Cài đặt pháp nhân' : 'Pháp nhân chưa có cài đặt — đang hiển thị giá trị mặc định'}
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Hủy
          </Button>
          <Button onClick={handleSubmit(onSubmit)} isLoading={isSubmitting}>
            Lưu cài đặt
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
        <TaMutationBanner
          error={saveMutation.error}
          isReloading={isListFetching}
          onReloadLatest={() => {
            saveMutation.reset();
            rowVersionRef.current = setting?.hasSetting ? setting.rowVersionBase64 : null;
            reset(buildDefaults(setting));
          }}
        />

        <FormSection title="Giờ đêm" hint="Khung giờ tính OT / phụ cấp ban đêm">
          <div className={formGrid(2)}>
            {(['nightStart', 'nightEnd'] as const).map((name) => (
              <Controller
                key={name}
                name={name}
                control={control}
                render={({ field }) => (
                  <TimePicker
                    id={fieldId(s, name)}
                    label={name === 'nightStart' ? 'Bắt đầu' : 'Kết thúc'}
                    required
                    value={field.value}
                    onChange={(v) => {
                      field.onChange(v);
                      clearErrors(name);
                    }}
                    isClearable={false}
                    error={formState.errors[name]?.message as string | undefined}
                    helperText={
                      name === 'nightEnd' && nightSpansMidnight ? 'Sang ngày hôm sau (nhỏ hơn giờ bắt đầu).' : undefined
                    }
                  />
                )}
              />
            ))}
          </div>
        </FormSection>

        <FormSection title="Kỳ công & xác nhận">
          <div className={formGrid(3)}>
            <NumberField form={form} idScope={s} name="periodStartDay" label="Ngày bắt đầu kỳ công" min={1} max={28} required helperText="1 – 28 hằng tháng." />
            <NumberField form={form} idScope={s} name="confirmationDays" label="Số ngày xác nhận công" min={0} max={31} required suffix="ngày" />
            <NumberField form={form} idScope={s} name="otLateRegistrationDays" label="Đăng ký OT bổ sung" min={0} max={62} required suffix="ngày" helperText="Số ngày được đăng ký OT sau khi làm." />
          </div>
        </FormSection>

        <FormSection title="Nghỉ bù">
          <div className={formGrid(2)}>
            <SwitchRow control={control} idScope={s} name="compOffEnabled" label="Cho phép quy đổi OT thành nghỉ bù" className={compOffEnabled ? 'self-start sm:mt-5' : undefined} />
            {compOffEnabled && (
              <NumberField form={form} idScope={s} name="compOffExpiryMonths" label="Hạn dùng nghỉ bù" min={0} max={60} required suffix="tháng" helperText="0 = không hết hạn." />
            )}
          </div>
        </FormSection>

        <FormSection title="Khác">
          <SwitchRow control={control} idScope={s} name="mobilePhotoRequired" label="Bắt buộc chụp ảnh khi chấm công trên di động" />
          <Controller
            name="defaultCalendarId"
            control={control}
            render={({ field }) => (
              <Select
                id={fieldId(s, 'defaultCalendarId')}
                label="Lịch nghỉ lễ mặc định"
                options={calendarOptions}
                value={(field.value as string) || NONE_OPTION}
                onChange={(v: unknown) => field.onChange(selectValue(v) || NONE_OPTION)}
                isClearable={false}
                searchable={calendarOptions.length > 8}
                placeholder={calendarsLoading ? 'Đang tải lịch nghỉ lễ…' : undefined}
                helperText="Ngày lễ của lịch này dùng để xác định loại ngày (ngày lễ) khi tính công."
              />
            )}
          />
        </FormSection>
      </form>
    </SideDrawer>
  );
};
