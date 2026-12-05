import React, { useEffect, useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Button, CustomSelect, DatePicker, Input, SideDrawer } from '@/components/common';
import { FormSection, InlineError, TaMutationBanner, asTaApiError, dateOnly, fieldId, formGrid, inclusiveDayCount } from '../../shared';
import { PERIOD_CODE_MAX_LENGTH, PERIOD_MAX_DAYS } from '../constants';
import { useCreateTaPeriod, useTaPeriodProposal } from '../hooks/useTaPeriods';
import { periodRangeError } from '../utils/periods';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  legalEntities: { id: string; name: string }[];
  /** Pháp nhân đang lọc trên danh sách — chọn sẵn. */
  defaultLegalEntityId?: string;
}

interface FormValues {
  legalEntityId: string;
  code: string;
  fromDate: string;
  toDate: string;
}

const SCOPE = 'period-create';
const EMPTY: FormValues = { legalEntityId: '', code: '', fromDate: '', toDate: '' };
/** Mã lỗi backend gắn vào ô cần sửa thay vì banner chung. */
const CODE_ERRORS = new Set(['DUPLICATE_CODE', 'TA_PERIOD_CODE_INVALID']);
const RANGE_ERRORS = new Set(['TA_PERIOD_OVERLAP', 'TA_PERIOD_INVALID_RANGE', 'TA_PERIOD_RANGE_TOO_LONG']);

/**
 * HR tạo kỳ công cho một pháp nhân (Q-PERIOD-1: HR tạo, không sinh tự động). Chọn pháp nhân → ngày và mã được điền sẵn theo
 * ngày bắt đầu kỳ trong cài đặt pháp nhân, nối tiếp kỳ muộn nhất; HR sửa được trước khi lưu. Kỳ không được chồng lấn kỳ khác
 * của cùng pháp nhân, tối đa 62 ngày. Ngày công đã tính trong khoảng này được gắn vào kỳ ngay khi tạo.
 */
export const CreatePeriodDrawer: React.FC<Props> = ({ isOpen, onClose, legalEntities, defaultLegalEntityId }) => {
  const mutation = useCreateTaPeriod();
  const { control, handleSubmit, reset, setError, setValue, watch, formState } = useForm<FormValues>({ defaultValues: EMPTY });
  const legalEntityId = watch('legalEntityId');
  const fromDate = watch('fromDate');
  const toDate = watch('toDate');
  const proposal = useTaPeriodProposal(legalEntityId || undefined, isOpen);

  useEffect(() => {
    if (!isOpen) return;
    mutation.reset();
    reset({ ...EMPTY, legalEntityId: defaultLegalEntityId ?? (legalEntities.length === 1 ? legalEntities[0].id : '') });
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Điền sẵn theo kỳ đề xuất của pháp nhân vừa chọn (không đè lên ô người dùng đã sửa).
  useEffect(() => {
    const p = proposal.data;
    if (!isOpen || !p || p.legalEntityId !== legalEntityId) return;
    if (!formState.dirtyFields.code) setValue('code', p.code);
    if (!formState.dirtyFields.fromDate) setValue('fromDate', dateOnly(p.fromDate));
    if (!formState.dirtyFields.toDate) setValue('toDate', dateOnly(p.toDate));
  }, [proposal.data, legalEntityId, isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const legalEntityOptions = useMemo(() => legalEntities.map((le) => ({ value: le.id, label: le.name })), [legalEntities]);
  const days = fromDate && toDate && toDate >= fromDate ? inclusiveDayCount(fromDate, toDate) : 0;

  const onSubmit = async (v: FormValues) => {
    try {
      await mutation.mutateAsync({ legalEntityId: v.legalEntityId, code: v.code.trim(), fromDate: v.fromDate, toDate: v.toDate });
      onClose();
    } catch (error) {
      const e = asTaApiError(error);
      if (e.code && CODE_ERRORS.has(e.code)) setError('code', { type: 'server', message: e.message || 'Mã kỳ công không hợp lệ.' });
      if (e.code && RANGE_ERRORS.has(e.code)) setError('toDate', { type: 'server', message: e.message || 'Khoảng ngày không hợp lệ.' });
    }
  };

  const errorCode = asTaApiError(mutation.error).code ?? '';
  const shownAtField = CODE_ERRORS.has(errorCode) || RANGE_ERRORS.has(errorCode);

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty}
      title="Tạo kỳ công"
      subtitle="Ngày được điền sẵn theo ngày bắt đầu kỳ của pháp nhân — sửa được trước khi lưu"
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button onClick={handleSubmit(onSubmit)} isLoading={mutation.isPending}>
            Tạo kỳ
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
        <TaMutationBanner error={shownAtField ? null : mutation.error} />
        {proposal.isError && legalEntityId && (
          <InlineError>Không lấy được kỳ đề xuất cho pháp nhân này — nhập ngày bằng tay, hoặc kiểm tra quyền quản lý kỳ công tại pháp nhân.</InlineError>
        )}

        <FormSection title="Kỳ công" hint={`Tối đa ${PERIOD_MAX_DAYS} ngày, không chồng lấn kỳ khác của cùng pháp nhân`}>
          <div className={formGrid(2)}>
            <Controller
              name="legalEntityId"
              control={control}
              rules={{ required: 'Phải chọn pháp nhân.' }}
              render={({ field, fieldState }) => (
                <CustomSelect
                  id={fieldId(SCOPE, 'legalEntityId')}
                  label="Pháp nhân"
                  required
                  options={legalEntityOptions}
                  value={field.value || null}
                  onChange={(next) => field.onChange(next ?? '')}
                  isClearable={false}
                  searchable={legalEntities.length > 8}
                  placeholder="Chọn pháp nhân"
                  error={fieldState.error?.message}
                />
              )}
            />
            <Controller
              name="code"
              control={control}
              rules={{
                validate: (value) =>
                  !value.trim() ? 'Phải nhập mã kỳ công.' : value.trim().length > PERIOD_CODE_MAX_LENGTH ? `Mã tối đa ${PERIOD_CODE_MAX_LENGTH} ký tự.` : true,
              }}
              render={({ field, fieldState }) => (
                <Input
                  id={fieldId(SCOPE, 'code')}
                  label="Mã kỳ"
                  required
                  maxLength={PERIOD_CODE_MAX_LENGTH}
                  value={field.value}
                  onChange={(e) => field.onChange(e.target.value)}
                  onBlur={field.onBlur}
                  placeholder="Ví dụ: 2026-12"
                  error={fieldState.error?.message}
                  helperText="Duy nhất trong pháp nhân"
                />
              )}
            />
            <Controller
              name="fromDate"
              control={control}
              rules={{ required: 'Phải chọn ngày bắt đầu.' }}
              render={({ field, fieldState }) => (
                <DatePicker
                  id={fieldId(SCOPE, 'fromDate')}
                  label="Từ ngày"
                  required
                  value={field.value}
                  onChange={(value) => field.onChange(value ?? '')}
                  error={fieldState.error?.message}
                />
              )}
            />
            <Controller
              name="toDate"
              control={control}
              rules={{ validate: (value, all) => periodRangeError(all.fromDate, value) ?? true }}
              render={({ field, fieldState }) => (
                <DatePicker
                  id={fieldId(SCOPE, 'toDate')}
                  label="Đến ngày"
                  required
                  value={field.value}
                  onChange={(value) => field.onChange(value ?? '')}
                  minDate={fromDate || undefined}
                  error={fieldState.error?.message}
                  helperText={days > 0 ? `${days} ngày` : undefined}
                />
              )}
            />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kỳ mới ở trạng thái <strong>Đang mở</strong>. Tính công không cần có kỳ: ngày công đã tính trong khoảng này được gắn vào kỳ khi lưu, các lần
            tính sau tự gắn.
          </p>
        </FormSection>
      </form>
    </SideDrawer>
  );
};
