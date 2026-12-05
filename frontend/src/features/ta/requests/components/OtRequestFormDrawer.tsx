import React, { useEffect, useState } from 'react';
import { Button, ChoiceButtons, DatePicker, Input, SideDrawer, Textarea, TimePicker } from '@/components/common';
import { FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { EmployeeSelect, FormSection, TaMutationBanner, formGrid, formatDateVi, toIsoDate, toNumberOrNull, useDrawerInitialFocus } from '../../shared';
import { OT_COMPENSATION_OPTIONS, OT_MODE_OPTIONS } from '../constants';
import { useCreateOtRequest, useOtRequestOptions } from '../hooks/useTaRequests';
import type { TaOtCompensation, TaOtMode, TaRequestScope } from '../types';
import { formatMinutes } from '../utils/mission';
import { buildOtPayload, isOtLateRegistration, otFormMinutes, otServerFieldErrors, validateOtForm, type OtFormErrors, type OtFormValues } from '../utils/ot';
import { LateRegistrationBadge } from './otColumns';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** 'me' = nhân viên tự lập (không có ô chọn nhân viên); 'hr' = HR lập thay. */
  scope: TaRequestScope;
}

const id = (k: string) => `ta-ot-form-${k}`;

const emptyValues = (): OtFormValues => ({
  employeeId: '',
  workDate: toIsoDate(new Date()),
  mode: 'TimeRange',
  startTime: '',
  endTime: '',
  beforeHours: null,
  centerHours: null,
  afterHours: null,
  compensation: 'Pay',
  reason: '',
});

const MODE_HELP: Record<TaOtMode, string> = {
  TimeRange: 'Ghi đúng giờ làm thêm; giờ kết thúc nhỏ hơn giờ bắt đầu = kết thúc vào ngày hôm sau.',
  ByHour: 'Ghi số giờ làm thêm trước giờ làm, trong giờ nghỉ giữa ca và sau giờ làm của ca ngày đó.',
};

/**
 * Lập đơn làm thêm giờ: ngày, theo khoảng giờ hoặc theo số giờ trước / giữa / sau giờ làm, trả lương hoặc nghỉ bù (chỉ khi
 * pháp nhân bật), lý do. Đăng ký sau ngày làm thêm được trong hạn cấu hình — đơn gắn cờ "Đăng ký bổ sung" và vẫn phải duyệt.
 * Ngày không có ca: đơn vẫn lập được nhưng cho 0 giờ OT tới khi HR gán ca cho ngày đó (Q-OT-2).
 */
export const OtRequestFormDrawer: React.FC<Props> = ({ isOpen, onClose, scope }) => {
  const [values, setValues] = useState<OtFormValues>(emptyValues);
  const [errors, setErrors] = useState<OtFormErrors>({});
  const [dirty, setDirty] = useState(false);

  const create = useCreateOtRequest(scope);
  const employeeId = scope === 'hr' ? values.employeeId || undefined : undefined;
  const options = useOtRequestOptions(scope, employeeId, isOpen);
  const compOffEnabled = Boolean(options.data?.available && options.data.compOffEnabled);
  const today = options.data?.today ? options.data.today.slice(0, 10) : toIsoDate(new Date());
  const earliest = options.data?.available ? options.data.earliestWorkDate.slice(0, 10) : null;

  useEffect(() => {
    if (isOpen) {
      create.reset();
      setValues(emptyValues());
      setErrors({});
      setDirty(false);
    }
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pháp nhân của nhân viên không bật nghỉ bù (hoặc đổi sang nhân viên khác): quay về trả lương.
  useEffect(() => {
    if (options.data && !compOffEnabled && values.compensation === 'CompOff') setValues((v) => ({ ...v, compensation: 'Pay' }));
  }, [options.data, compOffEnabled, values.compensation]);

  useDrawerInitialFocus(isOpen, `#${id(scope === 'hr' ? 'employee' : 'workDate')}`);

  const set = (patch: Partial<OtFormValues>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      (Object.keys(patch) as (keyof OtFormValues)[]).forEach((k) => delete next[k]);
      return next;
    });
    setDirty(true);
  };

  const save = async (submit: boolean) => {
    const found = validateOtForm(values, { scope, compOffEnabled, earliestWorkDate: earliest });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    try {
      await create.mutateAsync(buildOtPayload(values, { scope, submit }));
      onClose();
    } catch (error) {
      // Lỗi theo ô (giờ, số giờ, nghỉ bù, hạn đăng ký bổ sung) hiện dưới ô; lỗi còn lại ở banner trong form.
      setErrors(otServerFieldErrors(error));
    }
  };

  const minutes = otFormMinutes(values);
  const late = isOtLateRegistration(values.workDate, today);
  const lateDays = options.data?.lateRegistrationDays ?? 0;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty}
      title={scope === 'hr' ? 'Lập đơn làm thêm giờ thay nhân viên' : 'Tạo đơn làm thêm giờ'}
      subtitle="Đăng ký làm thêm giờ theo khoảng giờ hoặc theo số giờ — gửi quản lý trực tiếp duyệt như đơn nghỉ."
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

        <FormSection title="Ngày làm thêm">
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
            <DatePicker
              id={id('workDate')}
              label="Ngày làm thêm"
              required
              value={values.workDate}
              minDate={earliest ?? undefined}
              error={errors.workDate}
              onChange={(v) => set({ workDate: v })}
            />
            <div className="min-w-0">
              <span className={FIELD_LABEL}>Đăng ký</span>
              <div className="flex items-center gap-2 py-1.5 text-sm text-slate-700 dark:text-slate-200">
                {late ? <LateRegistrationBadge /> : <span>Trước hoặc trong ngày làm thêm</span>}
              </div>
            </div>
          </div>
          <p className={FIELD_HELP}>
            {lateDays > 0
              ? `Được đăng ký bổ sung trong ${lateDays} ngày sau ngày làm thêm${earliest ? ` (từ ${formatDateVi(earliest)})` : ''}; đơn bổ sung vẫn phải duyệt.`
              : 'Làm thêm giờ phải đăng ký trước hoặc trong ngày làm thêm.'}{' '}
            Ngày chưa có ca làm việc: đơn được ghi nhận nhưng chỉ tính giờ làm thêm khi HR gán ca cho ngày đó.
          </p>
        </FormSection>

        <FormSection title="Thời gian làm thêm">
          <ChoiceButtons<TaOtMode> label="Cách đăng ký" required value={values.mode} options={OT_MODE_OPTIONS} onChange={(mode) => set({ mode })} />
          {values.mode === 'TimeRange' ? (
            <div className={formGrid(2)}>
              <TimePicker id={id('start')} label="Từ giờ" required value={values.startTime} onChange={(v) => set({ startTime: v })} error={errors.startTime} />
              <TimePicker id={id('end')} label="Đến giờ" required value={values.endTime} onChange={(v) => set({ endTime: v })} error={errors.endTime} />
            </div>
          ) : (
            <div className={formGrid(3)}>
              {(
                [
                  ['beforeHours', 'Trước giờ làm'],
                  ['centerHours', 'Giữa giờ làm'],
                  ['afterHours', 'Sau giờ làm'],
                ] as const
              ).map(([key, label]) => (
                <Input
                  key={key}
                  id={id(key)}
                  label={label}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={24}
                  step={0.25}
                  value={values[key] ?? ''}
                  onChange={(e) => set({ [key]: toNumberOrNull(e.target.value) } as Partial<OtFormValues>)}
                  suffix="giờ"
                  error={errors[key]}
                />
              ))}
            </div>
          )}
          <p className={FIELD_HELP}>
            {MODE_HELP[values.mode]}
            {minutes > 0 && <span className="ml-1 font-medium tabular-nums text-slate-700 dark:text-slate-200">Tổng: {formatMinutes(minutes)}.</span>}
          </p>
        </FormSection>

        <FormSection title="Hình thức và lý do">
          {compOffEnabled ? (
            <ChoiceButtons<TaOtCompensation>
              label="Hình thức"
              required
              value={values.compensation}
              options={OT_COMPENSATION_OPTIONS}
              onChange={(compensation) => set({ compensation })}
              error={errors.compensation}
            />
          ) : (
            <div className="min-w-0">
              <span className={FIELD_LABEL}>Hình thức</span>
              <p className="text-sm text-slate-700 dark:text-slate-200">Trả lương</p>
              <p className={FIELD_HELP}>
                {scope === 'hr' && !values.employeeId ? 'Chọn nhân viên để biết pháp nhân có bật nghỉ bù không.' : 'Pháp nhân chưa bật nghỉ bù nên chỉ chọn được trả lương.'}
              </p>
            </div>
          )}
          {compOffEnabled && values.compensation === 'CompOff' && (
            <p className={FIELD_HELP}>Giờ làm thêm được quy đổi sang nghỉ bù theo hệ số OT và không tính vào giờ OT trả lương.</p>
          )}
          <Textarea id={id('reason')} label="Lý do" rows={3} maxLength={1000} value={values.reason} onChange={(e) => set({ reason: e.target.value })} error={errors.reason} />
        </FormSection>
      </form>
    </SideDrawer>
  );
};
