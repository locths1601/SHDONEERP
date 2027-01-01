import React, { useEffect, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useIsFetching } from '@tanstack/react-query';
import { Button, Input, SideDrawer, Switch, TimePicker } from '@/components/common';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import {
  DEFAULT_ROOM_BOOKING_END_MINUTES,
  DEFAULT_ROOM_BOOKING_START_MINUTES,
  UNIT_ABBREVIATION_MAX_LENGTH,
  UNIT_ABBREVIATION_PATTERN,
} from '../constants';
import { EOFFICE_SETTING_KEYS, useSaveEOfficeLegalEntitySetting } from '../hooks/useEOfficeSettings';
import type { EOfficeLegalEntitySetting } from '../types';
import { minutesToTime, timeToMinutes } from '../utils/time';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  setting: EOfficeLegalEntitySetting | null;
}

interface FormValues {
  unitAbbreviation: string;
  bookingStart: string;
  bookingEnd: string;
  newsfeedRequireApproval: boolean;
  newsfeedAllowComments: boolean;
  newsfeedApproverSelfPublish: boolean;
  calendarReminderMinutes: string;
  calendarAttendanceOpenMinutes: string;
}

const REMINDER_MAX = 1440;
const ATTENDANCE_MAX = 240;

const buildDefaults = (x: EOfficeLegalEntitySetting | null): FormValues => ({
  unitAbbreviation: x?.unitAbbreviation ?? '',
  bookingStart: minutesToTime(x?.roomBookingStartMinutes ?? DEFAULT_ROOM_BOOKING_START_MINUTES),
  bookingEnd: minutesToTime(Math.min(x?.roomBookingEndMinutes ?? DEFAULT_ROOM_BOOKING_END_MINUTES, 23 * 60 + 59)),
  newsfeedRequireApproval: x?.newsfeedRequireApproval ?? true,
  newsfeedAllowComments: x?.newsfeedAllowComments ?? true,
  newsfeedApproverSelfPublish: x?.newsfeedApproverSelfPublish ?? true,
  calendarReminderMinutes: String(x?.calendarReminderMinutes ?? 15),
  calendarAttendanceOpenMinutes: String(x?.calendarAttendanceOpenMinutes ?? 30),
});

/** Số phút nguyên trong [0, max]; null khi không hợp lệ. */
const parseMinutes = (value: string, max: number) => {
  const t = value.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n <= max ? n : null;
};

/** Cài đặt chung Văn phòng số của một pháp nhân (lần lưu đầu tạo bản ghi). */
export const LegalEntitySettingDrawer: React.FC<Props> = ({ isOpen, onClose, setting }) => {
  const saveMutation = useSaveEOfficeLegalEntitySetting();
  const isListFetching = useIsFetching({ queryKey: EOFFICE_SETTING_KEYS.all }) > 0;
  // Giữ rowVersion lúc mở form; chỉ nạp lại khi người dùng bấm "Tải lại mới nhất" sau xung đột.
  const rowVersionRef = useRef<string | null>(null);
  const { control, register, handleSubmit, reset, setError, clearErrors, formState, watch } = useForm<FormValues>({
    defaultValues: buildDefaults(setting),
  });

  const loadFrom = (x: EOfficeLegalEntitySetting | null) => {
    rowVersionRef.current = x?.hasSetting ? x.rowVersionBase64 : null;
    reset(buildDefaults(x));
  };

  useEffect(() => {
    if (isOpen) {
      saveMutation.reset();
      loadFrom(setting);
    }
  }, [isOpen, setting?.legalEntityId]); // eslint-disable-line react-hooks/exhaustive-deps

  const onSubmit = async (v: FormValues) => {
    if (!setting) return;
    const abbreviation = v.unitAbbreviation.trim().toUpperCase();
    if (abbreviation && !UNIT_ABBREVIATION_PATTERN.test(abbreviation)) {
      return setError('unitAbbreviation', { type: 'manual', message: 'Chỉ gồm chữ không dấu, số, "-" hoặc "_".' });
    }
    const start = timeToMinutes(v.bookingStart);
    const end = timeToMinutes(v.bookingEnd);
    if (start === null) return setError('bookingStart', { type: 'manual', message: 'Nhập giờ dạng HH:mm.' });
    if (end === null) return setError('bookingEnd', { type: 'manual', message: 'Nhập giờ dạng HH:mm.' });
    if (end <= start) return setError('bookingEnd', { type: 'manual', message: 'Giờ kết thúc phải sau giờ bắt đầu.' });
    const reminder = parseMinutes(v.calendarReminderMinutes, REMINDER_MAX);
    if (reminder === null) return setError('calendarReminderMinutes', { type: 'manual', message: `Từ 0 đến ${REMINDER_MAX} phút.` });
    const attendance = parseMinutes(v.calendarAttendanceOpenMinutes, ATTENDANCE_MAX);
    if (attendance === null) return setError('calendarAttendanceOpenMinutes', { type: 'manual', message: `Từ 0 đến ${ATTENDANCE_MAX} phút.` });

    try {
      await saveMutation.mutateAsync({
        legalEntityId: setting.legalEntityId,
        payload: {
          unitAbbreviation: abbreviation || null,
          roomBookingStartMinutes: start,
          roomBookingEndMinutes: end,
          newsfeedRequireApproval: v.newsfeedRequireApproval,
          newsfeedAllowComments: v.newsfeedAllowComments,
          newsfeedApproverSelfPublish: v.newsfeedApproverSelfPublish,
          calendarReminderMinutes: reminder,
          calendarAttendanceOpenMinutes: attendance,
          rowVersionBase64: rowVersionRef.current,
        },
      });
      onClose();
    } catch {
      // Lỗi hiển thị qua MutationErrorBanner (409 có nút "Tải lại mới nhất").
    }
  };

  const isSubmitting = saveMutation.isPending;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty}
      title={`Cài đặt Văn phòng số: ${setting?.legalEntityName ?? ''}`}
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
        <MutationErrorBanner
          error={saveMutation.error}
          isReloading={isListFetching}
          onReloadLatest={() => {
            saveMutation.reset();
            loadFrom(setting);
          }}
        />

        <section className={FORM_SECTION} aria-label="Văn thư">
          <Input
            id="eoffice-unit-abbreviation"
            label="Mã viết tắt đơn vị"
            placeholder="VD: SHD"
            maxLength={UNIT_ABBREVIATION_MAX_LENGTH}
            autoComplete="off"
            error={formState.errors.unitAbbreviation?.message}
            helperText="Dùng trong số ký hiệu văn bản, ví dụ 12/QĐ-SHD. Để trống nếu chưa chốt."
            {...register('unitAbbreviation', { onChange: () => clearErrors('unitAbbreviation') })}
          />
        </section>

        <section className={FORM_SECTION} aria-label="Lịch họp">
          <div className={`${FORM_GRID} sm:grid-cols-2`}>
            {(['bookingStart', 'bookingEnd'] as const).map((name) => (
              <Controller
                key={name}
                name={name}
                control={control}
                render={({ field }) => (
                  <TimePicker
                    id={`eoffice-${name}`}
                    label={name === 'bookingStart' ? 'Đặt phòng từ' : 'Đặt phòng đến'}
                    required
                    value={field.value}
                    onChange={(v) => {
                      field.onChange(v);
                      clearErrors(name);
                    }}
                    isClearable={false}
                    error={formState.errors[name]?.message}
                    helperText={name === 'bookingStart' ? 'Khung giờ cho phép đặt phòng họp trong ngày.' : undefined}
                  />
                )}
              />
            ))}
          </div>
        </section>

        <section className={FORM_SECTION} aria-label="Lịch công tác">
          <div className={`${FORM_GRID} sm:grid-cols-2`}>
            <Input id="eoffice-calendarReminderMinutes" label="Nhắc lịch trước (phút)" inputMode="numeric" maxLength={4}
              title="Người tham gia nhận thông báo trong phần mềm trước giờ bắt đầu. 0 = không nhắc."
              error={formState.errors.calendarReminderMinutes?.message} {...register('calendarReminderMinutes')} />
            <Input id="eoffice-calendarAttendanceOpenMinutes" label="Mở điểm danh trước (phút)" inputMode="numeric" maxLength={3}
              title="Với loại sự kiện có bật Điểm danh: người tham gia tự điểm danh từ lúc này tới khi kết thúc."
              error={formState.errors.calendarAttendanceOpenMinutes?.message} {...register('calendarAttendanceOpenMinutes')} />
          </div>
        </section>

        <section className={FORM_SECTION} aria-label="Bảng tin">
          {([
            ['newsfeedRequireApproval', 'Bài đăng cần duyệt', 'Tắt: bài gửi lên được đăng ngay, không qua người duyệt.'],
            ['newsfeedApproverSelfPublish', 'Người duyệt tự đăng không cần duyệt', 'Bài của người có quyền duyệt tại pháp nhân này được đăng ngay.'],
            ['newsfeedAllowComments', 'Cho phép bình luận', 'Tắt: mọi bài của pháp nhân đều không bình luận được.'],
          ] as const).map(([name, label, hint]) => (
            <Controller
              key={name}
              name={name}
              control={control}
              render={({ field }) => (
                <label className="flex cursor-pointer items-center justify-between gap-3" title={hint}>
                  <span className="text-[13px] text-slate-700 dark:text-slate-200">{label}</span>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    aria-label={label}
                    disabled={name === 'newsfeedApproverSelfPublish' && !watch('newsfeedRequireApproval')}
                  />
                </label>
              )}
            />
          ))}
        </section>
      </form>
    </SideDrawer>
  );
};
