import React, { useEffect, useMemo, useRef } from 'react';
import { Controller, useForm, type Resolver } from 'react-hook-form';
import { useIsFetching } from '@tanstack/react-query';
import { Button, CustomSelect, Input, SideDrawer, Textarea } from '@/components/common';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { FIELD_LABEL } from '@/lib/controlSize';
import { EmployeeSelect, FormSection, SwitchRow, TaMutationBanner, fieldId, formGrid, toNumberOrNull, useDrawerInitialFocus } from '../../shared';
import { APPROVAL_CONDITION_LABELS, APPROVAL_NOTE_MAX_LENGTH, APPROVAL_SORT_ORDER_MAX, LISTED_REQUEST_TYPE_OPTIONS } from '../constants';
import { TA_APPROVAL_LEVELS_QUERY_KEY, useSaveTaApprovalLevelRule } from '../hooks/useTaApprovalLevels';
import type { TaApprovalCondition, TaApprovalLevelRule, TaListedRequestType } from '../types';
import {
  approvalLevelServerFieldErrors,
  buildApprovalLevelPayload,
  conditionNeedsThreshold,
  conditionsForRequestType,
  thresholdUnit,
  validateApprovalLevelForm,
  type ApprovalLevelFormValues,
} from '../utils/approvalLevels';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** null = thêm quy tắc; có dòng = sửa (luôn là bản mới nhất của danh sách để "Tải lại mới nhất" có phiên bản mới). */
  row: TaApprovalLevelRule | null;
  /** Pháp nhân người dùng thấy (lookup chung); chỉ chọn được pháp nhân có quyền quản lý — backend xét lại. */
  legalEntities: LegalEntityLookupDto[];
  /** Pháp nhân đang lọc trên lưới — mặc định cho quy tắc mới. */
  defaultLegalEntityId?: string;
}

const SCOPE = 'approval-level';

const buildDefaults = (row: TaApprovalLevelRule | null, legalEntityId: string): ApprovalLevelFormValues => ({
  legalEntityId: row?.legalEntityId ?? legalEntityId,
  requestType: row?.requestType ?? 'Leave',
  conditionType: row?.conditionType ?? 'LeaveDaysAbove',
  threshold: row ? row.threshold : null,
  approverEmployeeId: row?.approverEmployeeId ?? '',
  sortOrder: row?.sortOrder ?? 1,
  isActive: row?.isActive ?? true,
  note: row?.note ?? '',
});

/** Kiểm form bằng hàm thuần dùng chung với test (cùng luật với backend). */
const resolver: Resolver<ApprovalLevelFormValues> = async (values) => {
  const found = validateApprovalLevelForm(values);
  const keys = Object.keys(found) as (keyof ApprovalLevelFormValues)[];
  if (keys.length === 0) return { values, errors: {} };
  return { values: {}, errors: Object.fromEntries(keys.map((k) => [k, { type: 'validate', message: found[k] }])) };
};

/**
 * Thêm / sửa một cấp duyệt bổ sung: pháp nhân + loại đơn + điều kiện (+ ngưỡng) → người duyệt cấp thêm. Không chọn người duyệt
 * = người có quyền duyệt thay của pháp nhân (Phòng Nhân sự). Đổi quy tắc chỉ áp cho đơn gửi SAU đó — đơn đã gửi giữ chuỗi cấp đã chốt.
 */
export const ApprovalLevelRuleDrawer: React.FC<Props> = ({ isOpen, onClose, row, legalEntities, defaultLegalEntityId }) => {
  const isEdit = Boolean(row);
  const save = useSaveTaApprovalLevelRule();
  const isListFetching = useIsFetching({ queryKey: TA_APPROVAL_LEVELS_QUERY_KEY }) > 0;
  const fallbackLegalEntityId = defaultLegalEntityId ?? (legalEntities.length === 1 ? legalEntities[0].id : '');
  const rowVersionRef = useRef<string | null>(row?.rowVersionBase64 ?? null);
  const { control, register, handleSubmit, reset, setError, setValue, watch, formState } = useForm<ApprovalLevelFormValues>({
    defaultValues: buildDefaults(row, fallbackLegalEntityId),
    resolver,
  });

  const loadLatest = () => {
    save.reset();
    rowVersionRef.current = row?.rowVersionBase64 ?? null;
    reset(buildDefaults(row, fallbackLegalEntityId));
  };

  useEffect(() => {
    if (isOpen) loadLatest();
  }, [isOpen, row?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const legalEntityId = watch('legalEntityId');
  const requestType = watch('requestType');
  const conditionType = watch('conditionType');
  useEffect(() => {
    if (isOpen && !isEdit && !legalEntityId && fallbackLegalEntityId) setValue('legalEntityId', fallbackLegalEntityId);
  }, [isOpen, isEdit, legalEntityId, fallbackLegalEntityId, setValue]);

  const legalEntityOptions = useMemo(() => legalEntities.map((le) => ({ value: le.id, label: le.name })), [legalEntities]);
  const conditionOptions = useMemo(
    () => conditionsForRequestType(requestType).map((value) => ({ value, label: APPROVAL_CONDITION_LABELS[value] })),
    [requestType]
  );
  const needsThreshold = conditionNeedsThreshold(conditionType);
  const unit = thresholdUnit(conditionType);

  const requestTypeId = fieldId(SCOPE, 'requestType');
  useDrawerInitialFocus(isOpen, `#${requestTypeId}`, row?.id);

  const onSubmit = async (v: ApprovalLevelFormValues) => {
    try {
      await save.mutateAsync({ id: row?.id ?? null, payload: buildApprovalLevelPayload(v, isEdit ? rowVersionRef.current : null) });
      onClose();
    } catch (error) {
      const fields = approvalLevelServerFieldErrors(error);
      (Object.keys(fields) as (keyof ApprovalLevelFormValues)[]).forEach((k, i) =>
        setError(k, { type: 'server', message: fields[k] }, { shouldFocus: i === 0 })
      );
    }
  };

  // Lỗi đã hiện dưới ô thì không lặp lại ở banner.
  const bannerError = Object.keys(approvalLevelServerFieldErrors(save.error)).length > 0 ? null : save.error;
  const lockedLegalEntityName = row ? row.legalEntityName ?? legalEntities.find((le) => le.id === row.legalEntityId)?.name ?? '—' : null;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty}
      title={isEdit ? 'Sửa cấp duyệt bổ sung' : 'Thêm cấp duyệt bổ sung'}
      subtitle="Đơn khớp điều kiện phải qua thêm cấp này sau quản lý trực tiếp; chỉ áp cho đơn gửi sau khi lưu"
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            Hủy
          </Button>
          <Button onClick={handleSubmit(onSubmit)} isLoading={save.isPending}>
            {isEdit ? 'Lưu thay đổi' : 'Thêm cấp duyệt'}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
        <TaMutationBanner error={bannerError} isReloading={isListFetching} onReloadLatest={isEdit ? loadLatest : undefined} />

        <FormSection title="Khi nào cần thêm cấp">
          <div className={formGrid(2)}>
            {isEdit ? (
              <div className="min-w-0">
                <span className={FIELD_LABEL}>Pháp nhân</span>
                <p className="truncate text-sm text-slate-900 dark:text-slate-100" title="Pháp nhân của quy tắc không đổi được sau khi tạo">
                  {lockedLegalEntityName}
                </p>
              </div>
            ) : (
              <Controller
                control={control}
                name="legalEntityId"
                render={({ field, fieldState }) => (
                  <CustomSelect
                    id={fieldId(SCOPE, 'legalEntityId')}
                    label="Pháp nhân *"
                    options={legalEntityOptions}
                    value={field.value}
                    onChange={(next) => {
                      field.onChange(next ?? '');
                      setValue('approverEmployeeId', '', { shouldDirty: true });
                    }}
                    isClearable={false}
                    searchable={legalEntities.length > 8}
                    placeholder="Chọn pháp nhân"
                    error={fieldState.error?.message}
                  />
                )}
              />
            )}
            <Controller
              control={control}
              name="requestType"
              render={({ field, fieldState }) => (
                <CustomSelect
                  id={requestTypeId}
                  label="Loại đơn *"
                  options={LISTED_REQUEST_TYPE_OPTIONS}
                  value={field.value}
                  onChange={(next) => {
                    const type = (next ?? 'Leave') as TaListedRequestType;
                    field.onChange(type);
                    // Điều kiện riêng của loại đơn cũ không dùng được cho loại mới → về "Mọi đơn".
                    if (!conditionsForRequestType(type).includes(conditionType)) setValue('conditionType', 'Always', { shouldDirty: true });
                  }}
                  isClearable={false}
                  error={fieldState.error?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="conditionType"
              render={({ field, fieldState }) => (
                <CustomSelect
                  id={fieldId(SCOPE, 'conditionType')}
                  label="Điều kiện *"
                  options={conditionOptions}
                  value={field.value}
                  onChange={(next) => field.onChange((next ?? 'Always') as TaApprovalCondition)}
                  isClearable={false}
                  error={fieldState.error?.message}
                  helperText={conditionType === 'OtMonthHoursAbove' ? 'Tính cả OT đã duyệt và đang chờ duyệt trong tháng, gồm đơn đang gửi.' : undefined}
                />
              )}
            />
            {needsThreshold && (
              <Controller
                control={control}
                name="threshold"
                render={({ field, fieldState }) => (
                  <Input
                    id={fieldId(SCOPE, 'threshold')}
                    label={`Ngưỡng (${unit}) *`}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step={0.5}
                    suffix={unit}
                    value={field.value ?? ''}
                    onChange={(e) => field.onChange(toNumberOrNull(e.target.value))}
                    onBlur={field.onBlur}
                    error={fieldState.error?.message}
                    helperText={`Thêm cấp khi vượt quá (lớn hơn) số ${unit} này.`}
                  />
                )}
              />
            )}
          </div>
        </FormSection>

        <FormSection title="Người duyệt cấp thêm">
          <div className={formGrid(2)}>
            <Controller
              control={control}
              name="approverEmployeeId"
              render={({ field, fieldState }) => (
                <EmployeeSelect
                  id={fieldId(SCOPE, 'approverEmployeeId')}
                  label="Người duyệt"
                  value={field.value}
                  onChange={(id) => field.onChange(id || '')}
                  legalEntityId={legalEntityId || undefined}
                  disabled={!legalEntityId}
                  isClearable
                  placeholder="Phòng Nhân sự (người có quyền duyệt thay)"
                  fallbackLabel={row?.approverName ? `${row.approverEmployeeCode ?? ''} — ${row.approverName}` : undefined}
                  error={fieldState.error?.message}
                  helperText="Để trống: người có quyền duyệt đơn của pháp nhân duyệt cấp này. Người duyệt phải có tài khoản đang hoạt động."
                />
              )}
            />
            <Input
              id={fieldId(SCOPE, 'sortOrder')}
              label="Thứ tự *"
              type="number"
              inputMode="numeric"
              min={1}
              max={APPROVAL_SORT_ORDER_MAX}
              error={formState.errors.sortOrder?.message}
              helperText="Nhiều cấp cùng khớp: cấp có thứ tự nhỏ duyệt trước."
              {...register('sortOrder', { setValueAs: (value) => toNumberOrNull(value) })}
            />
            <SwitchRow control={control} name="isActive" idScope={SCOPE} label="Đang áp dụng" helper="Tắt để tạm ngừng mà không xóa quy tắc." />
          </div>
        </FormSection>

        <FormSection title="Ghi chú">
          <Textarea
            id={fieldId(SCOPE, 'note')}
            rows={2}
            maxLength={APPROVAL_NOTE_MAX_LENGTH}
            placeholder="Ví dụ: theo quy chế duyệt nghỉ dài ngày"
            aria-label="Ghi chú"
            error={formState.errors.note?.message}
            {...register('note')}
          />
        </FormSection>
      </form>
    </SideDrawer>
  );
};
