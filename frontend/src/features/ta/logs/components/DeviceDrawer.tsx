import React, { useEffect, useMemo, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useIsFetching, useQuery } from '@tanstack/react-query';
import { Button, CustomSelect, Input, SideDrawer } from '@/components/common';
import { branchService } from '@/features/organization/services/branchService';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { FIELD_LABEL } from '@/lib/controlSize';
import { FormSection, TaMutationBanner, asTaApiError, fieldId, formGrid, useDrawerInitialFocus } from '../../shared';
import { DEVICE_NAME_MAX_LENGTH, DEVICE_SERIAL_MAX_LENGTH } from '../constants';
import { TA_LOGS_QUERY_KEY, useCreateTaDevice, useUpdateTaDevice } from '../hooks/useTaLogs';
import type { TaDeviceKeyIssued, TaDeviceRow } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** null = khai báo thiết bị mới; có dòng = sửa (luôn là bản mới nhất của danh sách để "Tải lại mới nhất" có phiên bản mới). */
  row: TaDeviceRow | null;
  legalEntities: LegalEntityLookupDto[];
  /** Pháp nhân đang lọc trên lưới — mặc định cho thiết bị mới. */
  defaultLegalEntityId?: string;
  /** Khai báo xong: chuyển khóa (hiện MỘT lần) cho hộp thoại hiện khóa. */
  onKeyIssued: (issued: TaDeviceKeyIssued, deviceName: string) => void;
}

interface FormValues {
  legalEntityId: string;
  branchId: string;
  serial: string;
  name: string;
}

const SCOPE = 'log-device';
const NO_BRANCH = '';

const buildDefaults = (row: TaDeviceRow | null, defaultLegalEntityId: string): FormValues => ({
  legalEntityId: row?.legalEntityId ?? defaultLegalEntityId,
  branchId: row?.branchId ?? NO_BRANCH,
  serial: row?.serial ?? '',
  name: row?.name ?? '',
});

const required = (message: string, max: number, tooLong: string) => ({
  validate: (value: string) => (!value.trim() ? message : value.trim().length > max ? tooLong : true),
});

/**
 * Khai báo / sửa thiết bị chấm công. Khai báo xong máy chủ trả khóa API một lần — chuyển ngay cho hộp thoại hiện khóa và xóa
 * kết quả khỏi mutation. Pháp nhân không đổi được sau khi tạo (mã chấm công trên máy thuộc pháp nhân đó).
 */
export const DeviceDrawer: React.FC<Props> = ({ isOpen, onClose, row, legalEntities, defaultLegalEntityId, onKeyIssued }) => {
  const isEdit = Boolean(row);
  const createMutation = useCreateTaDevice();
  const updateMutation = useUpdateTaDevice();
  const mutation = isEdit ? updateMutation : createMutation;
  const isListFetching = useIsFetching({ queryKey: TA_LOGS_QUERY_KEY }) > 0;

  // Mặc định: pháp nhân đang lọc, hoặc pháp nhân duy nhất người dùng thấy.
  const fallbackLegalEntityId = defaultLegalEntityId ?? (legalEntities.length === 1 ? legalEntities[0].id : '');
  const rowVersionRef = useRef<string | null>(row?.rowVersionBase64 ?? null);
  const { control, register, handleSubmit, reset, setError, setFocus, setValue, watch, formState } = useForm<FormValues>({
    defaultValues: buildDefaults(row, fallbackLegalEntityId),
  });

  const loadLatest = () => {
    createMutation.reset();
    updateMutation.reset();
    rowVersionRef.current = row?.rowVersionBase64 ?? null;
    reset(buildDefaults(row, fallbackLegalEntityId));
  };

  useEffect(() => {
    if (isOpen) loadLatest();
  }, [isOpen, row?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Danh sách pháp nhân về sau khi mở form → điền mặc định nếu ô còn trống.
  const legalEntityId = watch('legalEntityId');
  useEffect(() => {
    if (isOpen && !isEdit && !legalEntityId && fallbackLegalEntityId) setValue('legalEntityId', fallbackLegalEntityId);
  }, [isOpen, isEdit, legalEntityId, fallbackLegalEntityId, setValue]);

  const { data: branches = [] } = useQuery({
    queryKey: ['branches-lookup', legalEntityId],
    queryFn: async () => (await branchService.getLookup(legalEntityId)) || [],
    enabled: isOpen && Boolean(legalEntityId),
    staleTime: 5 * 60 * 1000,
  });
  const branchOptions = useMemo(
    () => [{ value: NO_BRANCH, label: 'Không gắn chi nhánh' }, ...branches.map((b) => ({ value: b.id, label: b.name, sublabel: b.code }))],
    [branches]
  );
  const legalEntityOptions = useMemo(() => legalEntities.map((le) => ({ value: le.id, label: le.name })), [legalEntities]);

  const serialId = fieldId(SCOPE, 'serial');
  useDrawerInitialFocus(isOpen, `#${serialId}`, row?.id);

  const onSubmit = async (v: FormValues) => {
    const serial = v.serial.trim();
    const name = v.name.trim();
    const branchId = v.branchId || null;
    try {
      if (row) {
        await updateMutation.mutateAsync({ id: row.id, payload: { branchId, serial, name, rowVersionBase64: rowVersionRef.current } });
        onClose();
        return;
      }
      const issued = await createMutation.mutateAsync({ legalEntityId: v.legalEntityId, branchId, serial, name });
      // Khóa chỉ sống trong state của hộp thoại hiện khóa — không để lại trong kết quả mutation.
      createMutation.reset();
      onKeyIssued(issued, name);
      onClose();
    } catch (error) {
      // Trùng sê-ri: báo tại ô sê-ri. 403 / xung đột phiên bản / lỗi khác: banner phía trên form.
      const e = asTaApiError(error);
      if (e.code === 'DUPLICATE_CODE') {
        setError('serial', { type: 'server', message: e.message || 'Số sê-ri đã được khai báo cho một thiết bị khác của pháp nhân này.' });
        setFocus('serial');
      }
    }
  };

  const isDuplicate = asTaApiError(mutation.error).code === 'DUPLICATE_CODE';
  const lockedLegalEntityName = row ? row.legalEntityName ?? legalEntities.find((le) => le.id === row.legalEntityId)?.name ?? '—' : null;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty}
      title={isEdit ? 'Sửa thiết bị chấm công' : 'Khai báo thiết bị chấm công'}
      subtitle={isEdit ? 'Đổi tên, số sê-ri, chi nhánh — khóa API giữ nguyên' : 'Khai báo xong hệ thống tạo khóa API cho thiết bị và hiện khóa một lần'}
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button onClick={handleSubmit(onSubmit)} isLoading={mutation.isPending}>
            {isEdit ? 'Lưu thiết bị' : 'Khai báo và tạo khóa'}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
        <TaMutationBanner error={isDuplicate ? null : mutation.error} isReloading={isListFetching} onReloadLatest={isEdit ? loadLatest : undefined} />

        <FormSection title="Thiết bị">
          <div className={formGrid(2)}>
            {isEdit ? (
              <div className="min-w-0">
                <span className={FIELD_LABEL}>Pháp nhân</span>
                <p className="truncate text-sm text-slate-900 dark:text-slate-100" title="Pháp nhân của thiết bị không đổi được sau khi khai báo">
                  {lockedLegalEntityName}
                </p>
              </div>
            ) : (
              <Controller
                control={control}
                name="legalEntityId"
                rules={{ validate: (value) => Boolean(value) || 'Phải chọn pháp nhân của thiết bị.' }}
                render={({ field, fieldState }) => (
                  <CustomSelect
                    id={fieldId(SCOPE, 'legalEntityId')}
                    label="Pháp nhân *"
                    options={legalEntityOptions}
                    value={field.value}
                    onChange={(next) => {
                      field.onChange(next);
                      setValue('branchId', NO_BRANCH);
                    }}
                    isClearable={false}
                    searchable={legalEntities.length > 8}
                    placeholder="Chọn pháp nhân"
                    error={fieldState.error?.message}
                    helperText="Mã chấm công máy gửi lên được tìm trong hồ sơ chấm công của pháp nhân này. Không đổi được sau khi khai báo."
                  />
                )}
              />
            )}
            <Controller
              control={control}
              name="branchId"
              render={({ field }) => (
                <CustomSelect
                  id={fieldId(SCOPE, 'branchId')}
                  label="Chi nhánh"
                  options={branchOptions}
                  value={field.value}
                  onChange={(next) => field.onChange(next ?? NO_BRANCH)}
                  isClearable={false}
                  searchable={branches.length > 8}
                  disabled={!legalEntityId}
                  helperText="Nơi đặt máy (không bắt buộc)."
                />
              )}
            />
            <Input
              id={serialId}
              label="Số sê-ri *"
              autoComplete="off"
              placeholder="Ví dụ: ZK-0012345"
              maxLength={DEVICE_SERIAL_MAX_LENGTH}
              error={formState.errors.serial?.message}
              helperText="In trên tem / màn hình thông tin của máy. Không trùng trong cùng pháp nhân."
              {...register('serial', required('Phải nhập số sê-ri của thiết bị.', DEVICE_SERIAL_MAX_LENGTH, `Số sê-ri tối đa ${DEVICE_SERIAL_MAX_LENGTH} ký tự.`))}
            />
            <Input
              id={fieldId(SCOPE, 'name')}
              label="Tên thiết bị *"
              autoComplete="off"
              placeholder="Ví dụ: Máy cổng chính"
              maxLength={DEVICE_NAME_MAX_LENGTH}
              error={formState.errors.name?.message}
              {...register('name', required('Phải nhập tên thiết bị.', DEVICE_NAME_MAX_LENGTH, `Tên thiết bị tối đa ${DEVICE_NAME_MAX_LENGTH} ký tự.`))}
            />
          </div>
        </FormSection>
      </form>
    </SideDrawer>
  );
};
