import React, { useEffect, useState } from 'react';
import { Button, ChoiceButtons, DatePicker, SideDrawer, Textarea, TimePicker } from '@/components/common';
import { FIELD_HELP } from '@/lib/controlSize';
import { EmployeeSelect, FormSection, TaMutationBanner, formGrid, toIsoDate, useDrawerInitialFocus } from '../../shared';
import { EXPLANATION_MISSING_TYPE_OPTIONS, EXPLANATION_REASON_MAX_LENGTH } from '../constants';
import { useCreateExplanation } from '../hooks/useTaRequests';
import type { TaExplanationMissingType, TaRequestScope } from '../types';
import {
  buildExplanationPayload,
  explanationServerFieldErrors,
  hasIn,
  hasOut,
  validateExplanationForm,
  type ExplanationFormErrors,
  type ExplanationFormValues,
  type ExplanationPrefill,
} from '../utils/explanation';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** 'me' = nhân viên tự lập (không có ô chọn nhân viên); 'hr' = HR lập thay. */
  scope: TaRequestScope;
  /** Điền sẵn khi mở từ một ngày cần giải trình (trang cá nhân / ngăn ngày công của HR). */
  prefill?: ExplanationPrefill | null;
}

const id = (k: string) => `ta-explanation-form-${k}`;

const OUT_DAY_OPTIONS: { value: 'same' | 'next'; label: string }[] = [
  { value: 'same', label: 'Cùng ngày' },
  { value: 'next', label: 'Hôm sau (ca qua đêm)' },
];

const initialValues = (prefill: ExplanationPrefill | null | undefined): ExplanationFormValues => ({
  employeeId: prefill?.employeeId ?? '',
  workDate: prefill?.workDate ?? toIsoDate(new Date()),
  missingType: prefill?.missingType ?? 'Both',
  inTime: '',
  outTime: '',
  outNextDay: false,
  reason: '',
});

/**
 * Lập đơn giải trình công: ngày bị thiếu chấm công, phía bị thiếu (giờ vào / giờ ra / cả hai), giờ đề xuất và lý do. Khi đơn
 * được duyệt, mỗi giờ đề xuất thành một log chấm công nguồn "Giải trình" (giờ đã có log thì không tạo thêm) và bảng công được
 * tính lại; hủy đơn đã duyệt thì các log đó bị hủy theo.
 */
export const ExplanationFormDrawer: React.FC<Props> = ({ isOpen, onClose, scope, prefill }) => {
  const [values, setValues] = useState<ExplanationFormValues>(() => initialValues(prefill));
  const [errors, setErrors] = useState<ExplanationFormErrors>({});
  const [dirty, setDirty] = useState(false);
  const create = useCreateExplanation(scope);
  const today = toIsoDate(new Date());

  useEffect(() => {
    if (isOpen) {
      create.reset();
      setValues(initialValues(prefill));
      setErrors({});
      setDirty(false);
    }
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useDrawerInitialFocus(isOpen, `#${id(scope === 'hr' && !prefill?.employeeId ? 'employee' : 'workDate')}`);

  const set = (patch: Partial<ExplanationFormValues>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      (Object.keys(patch) as (keyof ExplanationFormValues)[]).forEach((k) => delete next[k]);
      return next;
    });
    setDirty(true);
  };

  const save = async (submit: boolean) => {
    const found = validateExplanationForm(values, { scope, today });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    try {
      await create.mutateAsync(buildExplanationPayload(values, { scope, submit }));
      onClose();
    } catch (error) {
      // Lỗi theo ô (ngày, giờ, lý do) hiện dưới ô; lỗi còn lại (trùng đơn khác, quyền…) ở banner trong form.
      setErrors(explanationServerFieldErrors(error));
    }
  };

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty}
      title={scope === 'hr' ? 'Lập đơn giải trình công thay nhân viên' : 'Tạo đơn giải trình công'}
      subtitle="Giải trình ngày thiếu chấm công — khi được duyệt, giờ đề xuất được ghi thành log chấm công và bảng công được tính lại."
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

        <FormSection title="Ngày cần giải trình">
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
            <DatePicker id={id('workDate')} label="Ngày giải trình" required value={values.workDate} maxDate={today} error={errors.workDate} onChange={(v) => set({ workDate: v })} />
          </div>
          <ChoiceButtons<TaExplanationMissingType>
            label="Thiếu chấm công"
            required
            value={values.missingType}
            options={EXPLANATION_MISSING_TYPE_OPTIONS}
            onChange={(missingType) => set({ missingType })}
            error={errors.missingType}
          />
        </FormSection>

        <FormSection title="Giờ đề xuất">
          <div className={formGrid(2)}>
            {hasIn(values.missingType) && (
              <TimePicker id={id('in')} label="Giờ vào" required value={values.inTime} onChange={(v) => set({ inTime: v })} error={errors.inTime} />
            )}
            {hasOut(values.missingType) && (
              <TimePicker id={id('out')} label="Giờ ra" required value={values.outTime} onChange={(v) => set({ outTime: v })} error={errors.outTime} />
            )}
          </div>
          {hasOut(values.missingType) && (
            <ChoiceButtons<'same' | 'next'>
              label="Giờ ra thuộc"
              value={values.outNextDay ? 'next' : 'same'}
              options={OUT_DAY_OPTIONS}
              onChange={(next) => set({ outNextDay: next === 'next', outTime: values.outTime })}
              error={errors.outNextDay}
            />
          )}
          <p className={FIELD_HELP}>
            Mỗi giờ đề xuất thành một log chấm công nguồn "Giải trình" khi đơn được duyệt. Giờ đã có log từ trước thì không tạo thêm.
          </p>
        </FormSection>

        <FormSection title="Lý do">
          <Textarea
            id={id('reason')}
            label="Lý do"
            required
            rows={3}
            maxLength={EXPLANATION_REASON_MAX_LENGTH}
            value={values.reason}
            onChange={(e) => set({ reason: e.target.value })}
            error={errors.reason}
          />
        </FormSection>
      </form>
    </SideDrawer>
  );
};
