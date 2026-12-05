import React, { useEffect, useMemo, useState } from 'react';
import { Button, ChoiceButtons, CustomSelect, DatePicker, OrgUnitTreeSelect, SideDrawer } from '@/components/common';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { EmployeeMultiSelect, FormSection, TaMutationBanner, fieldId, formGrid, inclusiveDayCount, monthRange, currentMonth } from '../../shared';
import { useStartCalcRun } from '../hooks/useTaTimecard';
import {
  MAX_RUN_LISTED_EMPLOYEES,
  buildStartRunRequest,
  validateStartRunForm,
  type StartRunForm,
  type StartRunFormErrors,
  type StartRunScope,
} from '../utils/calcRuns';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  legalEntities: LegalEntityLookupDto[];
  /** Pháp nhân đang lọc ở danh sách — chọn sẵn. */
  defaultLegalEntityId?: string;
}

const SCOPE = 'calc-run';

const SCOPE_OPTIONS: { value: StartRunScope; label: string }[] = [
  { value: 'LegalEntity', label: 'Cả pháp nhân' },
  { value: 'OrgUnit', label: 'Một đơn vị' },
  { value: 'Employees', label: 'Chọn nhân viên' },
];

const initialForm = (legalEntityId: string): StartRunForm => {
  const month = monthRange(currentMonth())!;
  return { legalEntityId, scope: 'LegalEntity', orgUnitId: '', employeeIds: [], fromDate: month.from, toDate: month.to };
};

/**
 * HR tính lại bảng công NỀN: chọn pháp nhân, phạm vi (cả pháp nhân / một đơn vị kèm đơn vị con / danh sách nhân viên) và khoảng
 * ngày (tối đa 62 ngày). Bấm "Tính lại" trả về ngay — lần chạy hiện ở đầu danh sách với trạng thái "Đang chờ" và tự cập nhật
 * tiến độ; worker nền tính theo lô 200 nhân viên.
 */
export const StartCalcRunDrawer: React.FC<Props> = ({ isOpen, onClose, legalEntities, defaultLegalEntityId }) => {
  const mutation = useStartCalcRun();
  const fallbackLegalEntity = defaultLegalEntityId ?? (legalEntities.length === 1 ? legalEntities[0].id : '');
  const [form, setForm] = useState<StartRunForm>(() => initialForm(fallbackLegalEntity));
  const [errors, setErrors] = useState<StartRunFormErrors>({});
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    mutation.reset();
    setForm(initialForm(fallbackLegalEntity));
    setErrors({});
    setDirty(false);
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (next: Partial<StartRunForm>) => {
    setForm((f) => ({ ...f, ...next }));
    setDirty(true);
    setErrors((e) => {
      const cleared = { ...e };
      (Object.keys(next) as (keyof StartRunForm)[]).forEach((k) => delete cleared[k]);
      if ('fromDate' in next) delete cleared.toDate;
      return cleared;
    });
  };

  const legalEntityOptions = useMemo(() => legalEntities.map((le) => ({ value: le.id, label: le.name })), [legalEntities]);
  const days = inclusiveDayCount(form.fromDate, form.toDate);

  const submit = async () => {
    const found = validateStartRunForm(form);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      document.getElementById(fieldId(SCOPE, Object.keys(found)[0]))?.focus();
      return;
    }
    try {
      await mutation.mutateAsync(buildStartRunRequest(form));
      onClose();
    } catch {
      // Lỗi hiện ở banner phía trên form (403, lỗi kiểm tra của máy chủ…).
    }
  };

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty}
      title="Tính lại bảng công"
      subtitle="Chạy nền theo lô 200 nhân viên — không phải chờ; theo dõi tiến độ ở danh sách lần chạy"
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button onClick={submit} isLoading={mutation.isPending} data-testid="ta-calc-run-submit">
            Tính lại
          </Button>
        </div>
      }
    >
      <form
        className="space-y-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <TaMutationBanner error={mutation.error} />

        <FormSection title="Phạm vi" hint="Ngày công có sửa tay vẫn giữ phần sửa tay">
          <div className={formGrid(2)}>
            <CustomSelect
              id={fieldId(SCOPE, 'legalEntityId')}
              label="Pháp nhân"
              required
              options={legalEntityOptions}
              value={form.legalEntityId || null}
              onChange={(v) => patch({ legalEntityId: v ?? '', orgUnitId: '', employeeIds: [] })}
              isClearable={false}
              searchable={legalEntities.length > 8}
              placeholder="Chọn pháp nhân"
              error={errors.legalEntityId}
            />
            <ChoiceButtons<StartRunScope>
              label="Tính cho"
              ariaLabel="Phạm vi tính lại"
              value={form.scope}
              options={SCOPE_OPTIONS}
              onChange={(scope) => patch({ scope })}
            />
          </div>
          {form.scope === 'OrgUnit' && (
            <OrgUnitTreeSelect
              id={fieldId(SCOPE, 'orgUnitId')}
              label="Đơn vị"
              required
              value={form.orgUnitId || null}
              onChange={(id) => patch({ orgUnitId: id ?? '' })}
              legalEntityId={form.legalEntityId || undefined}
              disabled={!form.legalEntityId}
              placeholder={form.legalEntityId ? 'Chọn đơn vị' : 'Chọn pháp nhân trước'}
              helperText="Gồm cả các đơn vị con."
              error={errors.orgUnitId}
            />
          )}
          {form.scope === 'Employees' && (
            <EmployeeMultiSelect
              id={fieldId(SCOPE, 'employeeIds')}
              value={form.employeeIds}
              onChange={(employeeIds) => patch({ employeeIds })}
              legalEntityId={form.legalEntityId || undefined}
              max={MAX_RUN_LISTED_EMPLOYEES}
              error={errors.employeeIds}
            />
          )}
        </FormSection>

        <FormSection title="Khoảng ngày" hint={days > 0 ? `${days} ngày` : undefined}>
          <div className={formGrid(2)}>
            <DatePicker
              id={fieldId(SCOPE, 'fromDate')}
              label="Từ ngày"
              required
              value={form.fromDate}
              onChange={(v) => patch({ fromDate: v ?? '' })}
              maxDate={form.toDate || undefined}
            />
            <DatePicker
              id={fieldId(SCOPE, 'toDate')}
              label="Đến ngày"
              required
              value={form.toDate}
              onChange={(v) => patch({ toDate: v ?? '' })}
              minDate={form.fromDate || undefined}
              error={errors.toDate}
              helperText="Tối đa 62 ngày một lần."
            />
          </div>
        </FormSection>
      </form>
    </SideDrawer>
  );
};
