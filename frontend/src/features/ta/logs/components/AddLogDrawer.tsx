import React, { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Button, DatePicker, SideDrawer } from '@/components/common';
import { EmployeeSelect, FormSection, InlineError, TaMutationBanner, asTaApiError, fieldId, formGrid, toIsoDate, useEmployeeLookup } from '../../shared';
import { useAddTaLog } from '../hooks/useTaLogs';
import { toLogTimePayload } from '../utils/logTime';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Pháp nhân đang lọc trên danh sách — thu hẹp ô chọn nhân viên. */
  legalEntityId?: string;
  /** Nhân viên đang lọc trên danh sách — chọn sẵn để thêm tiếp log cho người đó. */
  defaultEmployeeId?: string;
}

interface FormValues {
  employeeId: string;
  /** Giá trị của ô chọn ngày giờ: "yyyy-MM-ddTHH:mm" (giờ địa phương). */
  logTime: string;
}

const SCOPE = 'log-add';
/** Mã lỗi backend gắn vào ô giờ (chỗ cần sửa) thay vì banner chung. */
const LOG_TIME_ERROR_CODES = new Set(['DUPLICATE_LOG', 'LOG_TIME_IN_FUTURE']);

/**
 * HR thêm một log chấm công bằng tay. Log lưu với nguồn "HR nhập tay", giờ địa phương tới phút; trùng log còn hiệu lực
 * của cùng nhân viên trong cùng phút thì bị từ chối. Log đã thêm không sửa được — nhập nhầm thì hủy log rồi thêm lại.
 */
export const AddLogDrawer: React.FC<Props> = ({ isOpen, onClose, legalEntityId, defaultEmployeeId }) => {
  const mutation = useAddTaLog();
  const { control, handleSubmit, reset, setError, formState } = useForm<FormValues>({
    defaultValues: { employeeId: defaultEmployeeId ?? '', logTime: '' },
  });
  // Ô chọn nhân viên dùng lookup của HRM (quyền hrm.employee.view — Q-PERM-2); không tải được thì phải nói rõ vì sao.
  const lookup = useEmployeeLookup(legalEntityId, isOpen);

  useEffect(() => {
    if (!isOpen) return;
    mutation.reset();
    reset({ employeeId: defaultEmployeeId ?? '', logTime: '' });
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const onSubmit = async (v: FormValues) => {
    const logTime = toLogTimePayload(v.logTime);
    if (!logTime) return;
    try {
      await mutation.mutateAsync({ employeeId: v.employeeId, logTime });
      onClose();
    } catch (error) {
      const e = asTaApiError(error);
      if (e.code && LOG_TIME_ERROR_CODES.has(e.code)) {
        setError('logTime', { type: 'server', message: e.message || 'Giờ chấm công không hợp lệ.' });
      }
    }
  };

  const shownAtField = LOG_TIME_ERROR_CODES.has(asTaApiError(mutation.error).code ?? '');

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty}
      title="Thêm log chấm công"
      subtitle="Log do HR nhập tay — dùng khi nhân viên quên chấm công hoặc máy không ghi nhận"
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button onClick={handleSubmit(onSubmit)} isLoading={mutation.isPending}>
            Thêm log
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
        <TaMutationBanner error={shownAtField ? null : mutation.error} />

        {lookup.isError && (
          <InlineError>
            Không tải được danh sách nhân viên. Tài khoản cần thêm quyền xem hồ sơ nhân sự (hrm.employee.view) tại pháp nhân này — liên hệ quản trị hệ thống.
          </InlineError>
        )}

        <FormSection title="Log chấm công" hint="Lưu với nguồn “HR nhập tay”">
          <div className={formGrid(2)}>
            <Controller
              name="employeeId"
              control={control}
              rules={{ required: 'Phải chọn nhân viên.' }}
              render={({ field, fieldState }) => (
                <EmployeeSelect
                  id={fieldId(SCOPE, 'employeeId')}
                  label="Nhân viên"
                  required
                  value={field.value}
                  onChange={(employeeId) => field.onChange(employeeId ?? '')}
                  legalEntityId={legalEntityId}
                  error={fieldState.error?.message}
                  isClearable={false}
                />
              )}
            />
            <Controller
              name="logTime"
              control={control}
              rules={{ validate: (value) => Boolean(toLogTimePayload(value)) || 'Phải nhập ngày và giờ chấm công.' }}
              render={({ field, fieldState }) => (
                <DatePicker
                  id={fieldId(SCOPE, 'logTime')}
                  label="Ngày giờ chấm công"
                  required
                  showTime
                  value={field.value}
                  onChange={(value) => field.onChange(value ?? '')}
                  maxDate={toIsoDate(new Date())}
                  error={fieldState.error?.message}
                  helperText="Giờ địa phương của pháp nhân, lưu tới phút. Không nhập được ngày chưa tới."
                />
              )}
            />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Log đã thêm không sửa được. Nhập nhầm thì hủy log đó (kèm lý do) rồi thêm log mới.
          </p>
        </FormSection>
      </form>
    </SideDrawer>
  );
};
