import React, { useEffect, useState } from 'react';
import { Button, ChoiceButtons, DatePicker, Input, SideDrawer, Textarea } from '@/components/common';
import { FIELD_HELP } from '@/lib/controlSize';
import { EmployeeSelect, FormSection, TaMutationBanner, formGrid, inclusiveDayCount, toIsoDate, toNumberOrNull, useDrawerInitialFocus } from '../../shared';
import { LATE_EARLY_MAX_MINUTES, LATE_EARLY_REASON_MAX_LENGTH, LATE_EARLY_REASON_TYPE_OPTIONS } from '../constants';
import { useCreateLateEarly } from '../hooks/useTaRequests';
import type { TaLateEarlyReasonType, TaRequestScope } from '../types';
import {
  buildLateEarlyPayload,
  lateEarlyServerFieldErrors,
  validateLateEarlyForm,
  type LateEarlyFormErrors,
  type LateEarlyFormValues,
} from '../utils/lateEarly';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** 'me' = nhân viên tự lập (không có ô chọn nhân viên); 'hr' = HR lập thay. */
  scope: TaRequestScope;
}

const id = (k: string) => `ta-late-early-form-${k}`;

const initialValues = (): LateEarlyFormValues => {
  const today = toIsoDate(new Date());
  return { employeeId: '', fromDate: today, toDate: today, lateInMinutes: null, earlyOutMinutes: null, reasonType: 'Personal', reason: '' };
};

/**
 * Lập đơn vào trễ / ra sớm: khoảng ngày áp dụng, số phút được vào trễ / ra sớm thêm mỗi ngày và lý do. Khi đơn được duyệt, số
 * phút được cộng vào ngưỡng miễn trễ / sớm của quy định áp cho ca trong mọi ngày của khoảng, rồi bảng công được tính lại.
 */
export const LateEarlyRequestFormDrawer: React.FC<Props> = ({ isOpen, onClose, scope }) => {
  const [values, setValues] = useState<LateEarlyFormValues>(initialValues);
  const [errors, setErrors] = useState<LateEarlyFormErrors>({});
  const [dirty, setDirty] = useState(false);
  const create = useCreateLateEarly(scope);

  useEffect(() => {
    if (isOpen) {
      create.reset();
      setValues(initialValues());
      setErrors({});
      setDirty(false);
    }
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useDrawerInitialFocus(isOpen, `#${id(scope === 'hr' ? 'employee' : 'from')}`);

  const set = (patch: Partial<LateEarlyFormValues>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      (Object.keys(patch) as (keyof LateEarlyFormValues)[]).forEach((k) => delete next[k]);
      // Nhập một phía thì lỗi "ít nhất một phía" (gắn ở ô vào trễ) không còn đúng.
      if ('earlyOutMinutes' in patch) delete next.lateInMinutes;
      return next;
    });
    setDirty(true);
  };

  const save = async (submit: boolean) => {
    const found = validateLateEarlyForm(values, { scope });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    try {
      await create.mutateAsync(buildLateEarlyPayload(values, { scope, submit }));
      onClose();
    } catch (error) {
      // Lỗi theo ô (ngày, số phút, lý do) hiện dưới ô; lỗi còn lại (trùng đơn khác, quyền…) ở banner trong form.
      setErrors(lateEarlyServerFieldErrors(error));
    }
  };

  const dayCount = values.fromDate && values.toDate ? inclusiveDayCount(values.fromDate, values.toDate) : 0;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty}
      title={scope === 'hr' ? 'Lập đơn vào trễ / ra sớm thay nhân viên' : 'Tạo đơn vào trễ / ra sớm'}
      subtitle="Xin vào trễ / ra sớm trong một khoảng ngày — khi được duyệt, số phút của đơn được cộng vào ngưỡng miễn trễ / sớm và bảng công được tính lại."
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={create.isPending}>
            Hủy
          </Button>
          <Button variant="outline" onClick={() => save(false)} disabled={create.isPending}>
            Lưu nháp
          </Button>
          <Button onClick={() => save(true)} isLoading={create.isPending}>
            Gửi duyệt
          </Button>
        </div>
      }
    >
      <form className="space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); void save(true); }}>
        <TaMutationBanner error={create.error} />

        <FormSection title="Thời gian áp dụng">
          {scope === 'hr' && (
            <EmployeeSelect
              id={id('employee')}
              label="Nhân viên"
              required
              value={values.employeeId}
              onChange={(next) => set({ employeeId: next })}
              error={errors.employeeId}
              isClearable={false}
            />
          )}
          <div className={formGrid(2)}>
            <DatePicker id={id('from')} label="Từ ngày" required value={values.fromDate} error={errors.fromDate}
              onChange={(v) => set({ fromDate: v, toDate: values.toDate && v && values.toDate < v ? v : values.toDate })} />
            <DatePicker id={id('to')} label="Đến ngày" required value={values.toDate} minDate={values.fromDate || undefined} error={errors.toDate}
              onChange={(v) => set({ toDate: v })} />
          </div>
          {dayCount > 1 && <p className={FIELD_HELP}>Áp dụng cho {dayCount} ngày (mọi ngày có ca trong khoảng).</p>}
        </FormSection>

        <FormSection title="Số phút mỗi ngày">
          <div className={formGrid(2)}>
            <Input
              id={id('late')}
              label="Được vào trễ"
              type="number"
              inputMode="numeric"
              min={0}
              max={LATE_EARLY_MAX_MINUTES}
              step={1}
              value={values.lateInMinutes ?? ''}
              onChange={(e) => set({ lateInMinutes: toNumberOrNull(e.target.value) })}
              suffix="phút"
              error={errors.lateInMinutes}
            />
            <Input
              id={id('early')}
              label="Được ra sớm"
              type="number"
              inputMode="numeric"
              min={0}
              max={LATE_EARLY_MAX_MINUTES}
              step={1}
              value={values.earlyOutMinutes ?? ''}
              onChange={(e) => set({ earlyOutMinutes: toNumberOrNull(e.target.value) })}
              suffix="phút"
              error={errors.earlyOutMinutes}
            />
          </div>
          <p className={FIELD_HELP}>
            Cộng thêm vào ngưỡng miễn trễ / sớm của quy định đang áp cho ca. Tối đa {LATE_EARLY_MAX_MINUTES} phút mỗi phía; nhập ít nhất một phía.
          </p>
        </FormSection>

        <FormSection title="Lý do">
          <ChoiceButtons<TaLateEarlyReasonType>
            label="Lý do"
            required
            value={values.reasonType}
            options={LATE_EARLY_REASON_TYPE_OPTIONS}
            onChange={(reasonType) => set({ reasonType, reason: values.reason })}
            error={errors.reasonType}
          />
          <Textarea
            id={id('reason')}
            label="Ghi chú"
            required={values.reasonType === 'Other'}
            rows={3}
            maxLength={LATE_EARLY_REASON_MAX_LENGTH}
            value={values.reason}
            onChange={(e) => set({ reason: e.target.value })}
            error={errors.reason}
          />
        </FormSection>
      </form>
    </SideDrawer>
  );
};
