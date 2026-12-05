import React, { useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { useIsFetching } from '@tanstack/react-query';
import { Button, Input, SideDrawer } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { FIELD_LABEL } from '@/lib/controlSize';
import { FormSection, SwitchRow, TaMutationBanner, asTaApiError, fieldId, formGrid, useDrawerInitialFocus } from '../../shared';
import { ATTENDANCE_CODE_MAX_LENGTH } from '../constants';
import { TA_LOGS_QUERY_KEY, useSaveTaProfile } from '../hooks/useTaLogs';
import type { TaEmployeeTimeProfileRow } from '../types';
import { ResignedBadge } from './ProfileBadges';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Dòng đang sửa — luôn là bản mới nhất của danh sách để "Tải lại mới nhất" có phiên bản mới. */
  row: TaEmployeeTimeProfileRow | null;
}

interface FormValues {
  attendanceCode: string;
  webCheckInAllowed: boolean;
  mobileCheckInAllowed: boolean;
  isAttendanceExempt: boolean;
}

const SCOPE = 'log-profile';

const buildDefaults = (row: TaEmployeeTimeProfileRow | null): FormValues => ({
  attendanceCode: row?.attendanceCode ?? '',
  webCheckInAllowed: row?.webCheckInAllowed ?? false,
  mobileCheckInAllowed: row?.mobileCheckInAllowed ?? false,
  isAttendanceExempt: row?.isAttendanceExempt ?? false,
});

const Dash = () => <span className="text-slate-400 dark:text-slate-500">—</span>;

/** Sửa hồ sơ chấm công của một nhân viên: mã trên máy, check-in web / điện thoại, miễn chấm công. Chưa có hồ sơ thì lần lưu đầu tạo hồ sơ. */
export const ProfileDrawer: React.FC<Props> = ({ isOpen, onClose, row }) => {
  const mutation = useSaveTaProfile();
  const isListFetching = useIsFetching({ queryKey: TA_LOGS_QUERY_KEY }) > 0;
  // Giữ phiên bản lúc mở form; chỉ nạp phiên bản mới khi người dùng bấm "Tải lại mới nhất".
  const rowVersionRef = useRef<string | null>(row?.rowVersionBase64 ?? null);
  const { control, register, handleSubmit, reset, setError, setFocus, formState } = useForm<FormValues>({ defaultValues: buildDefaults(row) });

  const loadLatest = () => {
    mutation.reset();
    rowVersionRef.current = row?.rowVersionBase64 ?? null;
    reset(buildDefaults(row));
  };

  useEffect(() => {
    if (isOpen) loadLatest();
  }, [isOpen, row?.employeeId]); // eslint-disable-line react-hooks/exhaustive-deps

  const codeId = fieldId(SCOPE, 'attendanceCode');
  useDrawerInitialFocus(isOpen, `#${codeId}`, row?.employeeId);

  const onSubmit = async (v: FormValues) => {
    if (!row) return;
    try {
      await mutation.mutateAsync({
        employeeId: row.employeeId,
        payload: {
          attendanceCode: v.attendanceCode.trim() || null,
          webCheckInAllowed: v.webCheckInAllowed,
          mobileCheckInAllowed: v.mobileCheckInAllowed,
          isAttendanceExempt: v.isAttendanceExempt,
          rowVersionBase64: rowVersionRef.current,
        },
      });
      onClose();
    } catch (error) {
      // Trùng mã: báo ngay tại ô mã (chỗ cần sửa). 403 / xung đột phiên bản / lỗi khác: banner phía trên form.
      const e = asTaApiError(error);
      if (e.code === 'DUPLICATE_CODE') {
        setError('attendanceCode', { type: 'server', message: e.message || 'Mã chấm công đã được dùng cho nhân viên khác trong cùng pháp nhân.' });
        setFocus('attendanceCode');
      }
    }
  };

  const isDuplicateCode = asTaApiError(mutation.error).code === 'DUPLICATE_CODE';
  const hasProfile = Boolean(row?.profileId);

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty}
      title="Hồ sơ chấm công"
      subtitle={hasProfile ? 'Mã trên máy chấm công, check-in và miễn chấm công' : 'Nhân viên chưa có hồ sơ chấm công — lần lưu đầu tiên sẽ tạo hồ sơ'}
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button onClick={handleSubmit(onSubmit)} isLoading={mutation.isPending}>
            Lưu hồ sơ
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
        <TaMutationBanner error={isDuplicateCode ? null : mutation.error} isReloading={isListFetching} onReloadLatest={hasProfile ? loadLatest : undefined} />

        {row && (
          <FormSection title="Nhân viên">
            <dl className={formGrid(3)}>
              <div className="min-w-0">
                <dt className={FIELD_LABEL}>Nhân viên</dt>
                <dd className="flex min-w-0 flex-wrap items-center gap-2">
                  <EmployeeNameTag employeeId={row.employeeId} name={row.employeeName ?? row.employeeCode} code={row.employeeCode} nameClassName="text-sm" />
                  <ResignedBadge status={row.employeeStatus} />
                </dd>
              </div>
              <div className="min-w-0">
                <dt className={FIELD_LABEL}>Pháp nhân</dt>
                <dd className="truncate text-sm text-slate-900 dark:text-slate-100" title={row.legalEntityName ?? undefined}>
                  {row.legalEntityName ?? <Dash />}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className={FIELD_LABEL}>Đơn vị</dt>
                <dd className="truncate text-sm text-slate-900 dark:text-slate-100" title={row.orgUnitName ?? undefined}>
                  {row.orgUnitName ?? <Dash />}
                </dd>
              </div>
            </dl>
          </FormSection>
        )}

        <FormSection title="Máy chấm công">
          <div className={formGrid(2)}>
            <Input
              id={codeId}
              label="Mã chấm công"
              autoComplete="off"
              placeholder="Ví dụ: 1001"
              error={formState.errors.attendanceCode?.message}
              helperText="Mã của nhân viên trên máy chấm công — dùng để ghép log của máy với nhân viên. Không trùng trong cùng pháp nhân; để trống nếu chưa có."
              {...register('attendanceCode', {
                validate: (value) => value.trim().length <= ATTENDANCE_CODE_MAX_LENGTH || `Mã chấm công tối đa ${ATTENDANCE_CODE_MAX_LENGTH} ký tự.`,
              })}
            />
          </div>
        </FormSection>

        <FormSection title="Check-in ngoài máy chấm công" hint="Mặc định không cho phép">
          <div className={formGrid(2)}>
            <SwitchRow
              control={control}
              name="webCheckInAllowed"
              idScope={SCOPE}
              label="Cho phép check-in trên web"
              helper="Nhân viên tự bấm chấm công trên trình duyệt."
            />
            <SwitchRow
              control={control}
              name="mobileCheckInAllowed"
              idScope={SCOPE}
              label="Cho phép check-in trên điện thoại"
              helper="Chấm công bằng ứng dụng di động tại điểm chấm công (GPS / Wi-Fi)."
            />
          </div>
        </FormSection>

        <FormSection title="Miễn chấm công">
          <SwitchRow
            control={control}
            name="isAttendanceExempt"
            idScope={SCOPE}
            label="Miễn chấm công"
            helper="Nhân viên không phải chấm công; bảng công không yêu cầu log vào / ra của người này."
          />
        </FormSection>
      </form>
    </SideDrawer>
  );
};
