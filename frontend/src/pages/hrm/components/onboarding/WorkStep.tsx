import React from 'react';
import { Building2, ClipboardCheck, DollarSign, FileText, Landmark, Mail, Phone, Sparkles, UserCheck } from 'lucide-react';

import { ChoiceButtons, CustomSelect, DatePicker, Input, OrgUnitTreeSelect, Textarea, type SelectOption } from '@/components/common';
import { CompensationEditor } from '@/features/hrm-legal/components/CompensationEditor';
import { hrmDate } from '@/lib/hrmFormat';
import type { EmployeeRoleType } from '@/types/employee';
import { FormSection, SectionOff, SectionToggle, fieldId, sectionId } from './FormSection';
import {
  contractEndDate, grossEstimate, syncStatusWithContract,
  type ContractForm, type FieldErrors, type OnboardingForm, type PayForm, type SalesForm, type WorkForm,
} from './onboardingForm';
import type { OnboardingLookups } from './useOnboardingLookups';

const ROLE_TYPE_OPTIONS: SelectOption[] = [
  { value: 'Salesman', label: 'Kinh doanh / tư vấn' },
  { value: 'ProcessingOfficer', label: 'Xử lý hồ sơ' },
  { value: 'Teacher', label: 'Giảng dạy' },
  { value: 'Accountant', label: 'Kế toán' },
  { value: 'Manager', label: 'Quản lý' },
  { value: 'Other', label: 'Khác' },
];

const formatVND = (n: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(n);

interface WorkStepProps {
  form: OnboardingForm;
  update: (fn: (f: OnboardingForm) => OnboardingForm) => void;
  errors: FieldErrors;
  lookups: OnboardingLookups;
  /** Mã sẽ cấp / mã đang dùng — cho phần tóm tắt. */
  codeLabel: string;
  canEditPii?: boolean;
}

/** Màn 2 — công việc, liên hệ công việc, pháp lý/ngân hàng, hợp đồng, lương & phụ cấp, nhận lead và tóm tắt trên một trang cuộn. */
export const WorkStep: React.FC<WorkStepProps> = ({ form, update, errors, lookups, codeLabel, canEditPii = true }) => {
  const { work: w, contract: c, pay, sales } = form;
  const { options, unitPositions, jobs, gradeScale, selectedPosition, positionIsFull, suggestedManager, contractTypes, payComponents } = lookups;

  const setWork = (patch: Partial<WorkForm>) => update((f) => ({ ...f, work: { ...f.work, ...patch } }));
  const setContract = (patch: Partial<ContractForm>) => update((f) => ({ ...f, contract: { ...f.contract, ...patch } }));
  const setPay = (patch: Partial<PayForm>) => update((f) => ({ ...f, pay: { ...f.pay, ...patch } }));
  const setSales = (patch: Partial<SalesForm>) => update((f) => ({ ...f, sales: { ...f.sales, ...patch } }));

  /** Đổi nghiệp vụ thì cờ "nhận lead" theo nghiệp vụ (tư vấn = có). */
  const withRole = (f: OnboardingForm, role: EmployeeRoleType | undefined): OnboardingForm =>
    role && role !== f.work.employeeRoleType
      ? { ...f, work: { ...f.work, employeeRoleType: role }, sales: { ...f.sales, isSalesman: role === 'Salesman' } }
      : f;

  const chooseLegalEntity = (id: string) =>
    setWork({
      legalEntityId: id, branchId: '', orgUnitId: '', department: '', orgUnitPositionId: '', jobId: '', jobTitle: '',
      gradeId: '', overQuotaReason: '', directManagerEmployeeId: '',
    });

  const chooseOrgUnit = (id: string, node?: { name?: string; legalEntityId?: string } | null) =>
    update((f) => ({
      ...f,
      work: {
        ...f.work,
        orgUnitId: id || '',
        department: node?.name ?? '',
        legalEntityId: node?.legalEntityId || f.work.legalEntityId,
        orgUnitPositionId: '', gradeId: '', overQuotaReason: '', directManagerEmployeeId: '',
      },
    }));

  const choosePosition = (positionId: string) =>
    update((f) => {
      const position = unitPositions.find((p) => p.id === positionId);
      const job = jobs.find((j) => j.id === position?.defaultJobId);
      const next = {
        ...f,
        work: {
          ...f.work,
          orgUnitPositionId: positionId,
          jobId: position?.defaultJobId ?? f.work.jobId,
          jobTitle: job?.name ?? position?.name ?? f.work.jobTitle,
          gradeId: '',
          overQuotaReason: '',
          // đổi chức vụ thì gợi ý lại quản lý theo chức vụ mới
          directManagerEmployeeId: '',
        },
      };
      return withRole(next, job?.defaultEmployeeRoleType as EmployeeRoleType | undefined);
    });

  const chooseJob = (jobId: string) =>
    update((f) => {
      const job = jobs.find((j) => j.id === jobId);
      const next = { ...f, work: { ...f.work, jobId, jobTitle: job?.name ?? selectedPosition?.name ?? f.work.jobTitle } };
      return withRole(next, job?.defaultEmployeeRoleType as EmployeeRoleType | undefined);
    });

  const chooseContractType = (code: string) =>
    update((f) => {
      const type = contractTypes.find((t) => t.code === code);
      return {
        ...f,
        contract: { ...f.contract, contractType: code, effectiveTo: type ? contractEndDate(type, f.contract.effectiveFrom) : f.contract.effectiveTo },
        work: syncStatusWithContract(f.work, type),
      };
    });

  const setContractFrom = (v: string) =>
    update((f) => {
      const type = contractTypes.find((t) => t.code === f.contract.contractType);
      return { ...f, contract: { ...f.contract, effectiveFrom: v, effectiveTo: type ? contractEndDate(type, v) : f.contract.effectiveTo } };
    });

  /** Đổi ngày vào làm: các ngày đang trùng ngày vào làm cũ (ký HĐ, hiệu lực HĐ, áp dụng lương) đi theo. */
  const setJoinedDate = (v: string) =>
    update((f) => {
      const old = f.work.joinedDate;
      const follow = (d: string) => (d === old ? v : d);
      const effectiveFrom = follow(f.contract.effectiveFrom);
      const type = contractTypes.find((t) => t.code === f.contract.contractType);
      return {
        ...f,
        work: { ...f.work, joinedDate: v },
        contract: {
          ...f.contract,
          signDate: follow(f.contract.signDate),
          effectiveFrom,
          effectiveTo: type && effectiveFrom !== f.contract.effectiveFrom ? contractEndDate(type, effectiveFrom) : f.contract.effectiveTo,
        },
        pay: { ...f.pay, effectiveFrom: follow(f.pay.effectiveFrom) },
      };
    });

  const contractTypeName = contractTypes.find((t) => t.code === c.contractType)?.name ?? c.contractType;
  const gross = grossEstimate(pay, payComponents);

  return (
    <div className="space-y-4">
      {/* ------------------------------------------------ Công việc */}
      <FormSection
        id={sectionId('work')}
        title="Công việc"
        icon={<Building2 className="h-4 w-4 text-blue-600" />}
        description="Chọn đơn vị rồi chức vụ — chức danh, bậc và quản lý trực tiếp được điền sẵn."
      >
        <div className="grid grid-cols-1 gap-x-4 gap-y-3 md:grid-cols-3">
          <CustomSelect
            id={fieldId('work.legalEntityId')}
            label="Pháp nhân"
            required
            options={options.legalEntityOptions}
            value={w.legalEntityId}
            onChange={chooseLegalEntity}
            error={errors['work.legalEntityId']}
            placeholder="Chọn pháp nhân"
            searchable
            size="md"
          />
          <CustomSelect
            id={fieldId('work.branchId')}
            label="Cơ sở làm việc"
            options={options.branchOptions}
            value={w.branchId}
            onChange={(v) => setWork({ branchId: v })}
            searchable
            size="md"
          />
          <OrgUnitTreeSelect
            id={fieldId('work.orgUnitId')}
            label="Đơn vị"
            required
            legalEntityId={w.legalEntityId || undefined}
            value={w.orgUnitId || null}
            onChange={(id, node) => chooseOrgUnit(id, node)}
            error={errors['work.orgUnitId']}
            placeholder="Chọn khối / phòng"
            clearable
            size="md"
          />
        </div>

        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <CustomSelect
              id={fieldId('work.orgUnitPositionId')}
              label="Chức vụ trong đơn vị"
              required
              options={options.positionOptions}
              value={w.orgUnitPositionId}
              onChange={(v) => choosePosition(String(v || ''))}
              error={errors['work.orgUnitPositionId']}
              placeholder={
                !w.orgUnitId ? 'Chọn đơn vị trước' : lookups.positionsLoading ? 'Đang tải chức vụ…' : options.positionOptions.length ? 'Chọn chức vụ' : 'Đơn vị chưa có chức vụ'
              }
              disabled={!w.orgUnitId}
              searchable={options.positionOptions.length > 6}
              size="md"
            />
            {w.orgUnitId && !lookups.positionsLoading && options.positionOptions.length === 0 && (
              <p className="mt-1 text-xs text-amber-700">Đơn vị này chưa có chức vụ. Thiết lập ở màn "Chức vụ theo bộ phận".</p>
            )}
          </div>
          <CustomSelect
            id={fieldId('work.jobId')}
            label="Chức danh"
            options={options.jobOptions}
            value={w.jobId}
            onChange={(v) => chooseJob(String(v || ''))}
            placeholder="Chọn chức danh"
            searchable={options.jobOptions.length > 6}
            size="md"
          />
          <CustomSelect
            id={fieldId('work.gradeId')}
            label="Bậc"
            options={options.gradeOptions}
            value={w.gradeId}
            onChange={(v) => setWork({ gradeId: String(v || '') })}
            placeholder={!w.orgUnitId ? 'Chọn đơn vị trước' : gradeScale ? 'Chọn bậc' : 'Đơn vị chưa có thang bậc'}
            disabled={!gradeScale}
            helperText={
              gradeScale
                ? `Thang ${gradeScale.name}${
                    selectedPosition?.minGradeName || selectedPosition?.maxGradeName
                      ? ` · chức vụ nhận từ ${selectedPosition.minGradeName ?? 'thấp nhất'} đến ${selectedPosition.maxGradeName ?? 'cao nhất'}`
                      : ''
                  }`
                : undefined
            }
            size="md"
          />
        </div>

        {positionIsFull && selectedPosition && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
            <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
              "{selectedPosition.name}" đã đủ định biên ({selectedPosition.occupiedCount}/{selectedPosition.headcountQuota}). Vẫn tiếp nhận được nhưng cần ghi lý do.
            </p>
            <div className="mt-2" />
            <Input
              id={fieldId('work.overQuotaReason')}
              aria-label="Lý do vượt định biên"
              placeholder="VD: Tăng cường nhân sự mùa tuyển sinh, đã được Giám đốc đồng ý"
              value={w.overQuotaReason}
              error={errors['work.overQuotaReason']}
              onChange={(e) => setWork({ overQuotaReason: e.target.value })}
            />
          </div>
        )}

        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <CustomSelect
              id={fieldId('work.directManagerEmployeeId')}
              label="Quản lý trực tiếp"
              options={options.managerOptions}
              value={w.directManagerEmployeeId}
              onChange={(v) => setWork({ directManagerEmployeeId: v })}
              placeholder="Tìm người quản lý"
              searchable
              size="md"
            />
            {suggestedManager?.reportsToPositionName && (
              <p className="mt-1 text-xs text-slate-500">
                Theo chức vụ cấp trên: {suggestedManager.reportsToPositionName}
                {suggestedManager.fullName ? ` — ${suggestedManager.fullName}` : ' (chưa có người giữ)'}
              </p>
            )}
          </div>
          <CustomSelect
            id={fieldId('work.employeeRoleType')}
            label="Nghiệp vụ"
            options={ROLE_TYPE_OPTIONS}
            value={w.employeeRoleType}
            onChange={(v) => update((f) => withRole(f, v as EmployeeRoleType))}
            helperText="Lấy theo chức danh; sửa nếu khác."
            size="md"
          />
          <DatePicker
            id={fieldId('work.joinedDate')}
            label="Ngày vào làm"
            required
            value={w.joinedDate}
            error={errors['work.joinedDate']}
            onChange={setJoinedDate}
            size="md"
          />
        </div>

        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
          <div>
            {lookups.employeeStatusOptions.length > 0 && lookups.employeeStatusOptions.length <= 4 ? (
              <ChoiceButtons
                label="Trạng thái (từ Thiết lập HRM)"
                value={w.status}
                options={lookups.employeeStatusOptions.map((o) => ({ value: o.value, label: o.label }))}
                onChange={(v) => setWork({ status: v })}
              />
            ) : (
              <CustomSelect
                id={fieldId('work.status')}
                label="Trạng thái (từ Thiết lập HRM)"
                required
                options={lookups.employeeStatusOptions.map((o) => ({ value: o.value, label: o.label }))}
                value={w.status}
                onChange={(v) => setWork({ status: v })}
                placeholder={lookups.statusesLoading ? 'Đang tải trạng thái...' : 'Chưa có trạng thái trong /hrm/setup'}
                error={errors['work.status']}
                helperText={lookups.statusesError ? 'Không tải được danh mục trạng thái (/hrm/setup).' : undefined}
                modal
                size="md"
              />
            )}
          </div>
          <div>
            <CustomSelect
              id={fieldId('work.employmentType')}
              label="Hình thức làm việc (từ Thiết lập HRM)"
              required
              options={lookups.employmentTypeOptions}
              value={w.employmentType}
              onChange={(v) => setWork({ employmentType: v })}
              placeholder={lookups.employmentTypesLoading ? 'Đang tải hình thức...' : 'Chọn hình thức làm việc (/hrm/setup)'}
              error={errors['work.employmentType']}
              helperText={lookups.employmentTypesError ? 'Không tải được danh mục loại hình lao động (/hrm/setup).' : undefined}
              searchable
              modal
              size="md"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
          <Input
            id={fieldId('work.workEmail')}
            label="Email công việc"
            type="email"
            icon={<Mail className="h-4 w-4 text-slate-400" />}
            placeholder="VD: an.nv@shdcorp.vn"
            value={w.workEmail}
            error={errors['work.workEmail']}
            onChange={(e) => setWork({ workEmail: e.target.value })}
            autoComplete="off"
          />
          <Input
            id={fieldId('work.workPhone')}
            label="SĐT công việc"
            type="tel"
            icon={<Phone className="h-4 w-4 text-slate-400" />}
            placeholder="VD: 028 7300 xxxx"
            className="font-mono"
            value={w.workPhone}
            error={errors['work.workPhone']}
            onChange={(e) => setWork({ workPhone: e.target.value })}
            autoComplete="off"
          />
        </div>
      </FormSection>

      {/* ------------------------------------------------ Pháp lý, Thuế & Ngân hàng */}
      <FormSection
        title="Mã số thuế, BHXH & Ngân hàng"
        icon={<Landmark className="h-4 w-4 text-emerald-600" />}
        description="Thông tin pháp lý & trả lương (nhập ngay nếu đã có, hoặc bổ sung sau ở tab Pháp lý)."
      >
        {canEditPii ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <Input
                id={fieldId('work.taxCode')}
                label="Mã số thuế cá nhân"
                className="font-mono"
                placeholder="10 hoặc 12 chữ số"
                value={w.taxCode}
                onChange={(e) => setWork({ taxCode: e.target.value })}
              />
              <Input
                id={fieldId('work.socialInsuranceNumber')}
                label="Số sổ BHXH"
                className="font-mono"
                placeholder="10 chữ số BHXH"
                value={w.socialInsuranceNumber}
                onChange={(e) => setWork({ socialInsuranceNumber: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-3">
              <Input
                id={fieldId('work.bankName')}
                label="Ngân hàng"
                placeholder="VD: Vietcombank, Techcombank..."
                value={w.bankName}
                onChange={(e) => setWork({ bankName: e.target.value })}
              />
              <Input
                id={fieldId('work.bankAccountNumber')}
                label="Số tài khoản"
                className="font-mono"
                value={w.bankAccountNumber}
                onChange={(e) => setWork({ bankAccountNumber: e.target.value })}
              />
              <Input
                id={fieldId('work.bankAccountHolder')}
                label="Chủ tài khoản"
                className="uppercase"
                placeholder="VIẾT HOA KHÔNG DẤU"
                value={w.bankAccountHolder}
                onChange={(e) => setWork({ bankAccountHolder: e.target.value })}
              />
            </div>
          </div>
        ) : (
          <SectionOff>Cần quyền `hrm.employee.pii.edit` để nhập MST, BHXH và tài khoản ngân hàng khi tiếp nhận.</SectionOff>
        )}
      </FormSection>

      {/* ------------------------------------------------ Hợp đồng */}
      <FormSection
        id={sectionId('contract')}
        title="Hợp đồng"
        icon={<FileText className="h-4 w-4 text-blue-600" />}
        description="Đổi loại hợp đồng thì ngày hết hạn tự tính. Số hợp đồng để trống thì hệ thống tự cấp."
        actions={<SectionToggle id="onb-include-contract" checked={c.include} onChange={(v) => setContract({ include: v })} label="Ký hợp đồng ngay" />}
      >
        {c.include ? (
          <>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <div>
                <CustomSelect
                  id={fieldId('contract.contractType')}
                  label="Loại hợp đồng"
                  required
                  options={options.contractTypeOptions}
                  value={c.contractType}
                  onChange={chooseContractType}
                  error={errors['contract.contractType']}
                  placeholder={options.contractTypeOptions.length ? 'Chọn loại hợp đồng' : 'Chưa có loại hợp đồng trong danh mục'}
                  size="md"
                />
              </div>
              <Input
                id={fieldId('contract.contractNumber')}
                label="Số hợp đồng"
                icon={<FileText className="h-4 w-4 text-slate-400" />}
                className="font-mono"
                placeholder="Để trống = tự cấp số"
                value={c.contractNumber}
                onChange={(e) => setContract({ contractNumber: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-3">
              <DatePicker
                id={fieldId('contract.signDate')}
                label="Ngày ký"
                required
                value={c.signDate}
                error={errors['contract.signDate']}
                onChange={(v) => setContract({ signDate: v })}
                size="md"
              />
              <DatePicker
                id={fieldId('contract.effectiveFrom')}
                label="Hiệu lực từ"
                required
                value={c.effectiveFrom}
                error={errors['contract.effectiveFrom']}
                onChange={setContractFrom}
                size="md"
              />
              <DatePicker
                id={fieldId('contract.effectiveTo')}
                label="Hiệu lực đến"
                value={c.effectiveTo}
                error={errors['contract.effectiveTo']}
                onChange={(v) => setContract({ effectiveTo: v })}
                helperText={c.effectiveTo ? undefined : 'Để trống = không thời hạn'}
                size="md"
                isClearable
              />
            </div>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <Input
                id={fieldId('contract.signerRepresentativeName')}
                label="Người đại diện công ty ký"
                icon={<UserCheck className="h-4 w-4 text-slate-400" />}
                placeholder="VD: Giám đốc Nguyễn Văn A"
                value={c.signerRepresentativeName}
                onChange={(e) => setContract({ signerRepresentativeName: e.target.value })}
              />
              <Textarea
                id={fieldId('contract.notes')}
                label="Ghi chú hợp đồng"
                rows={1}
                value={c.notes}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setContract({ notes: e.target.value })}
                placeholder="Điều khoản riêng (nếu có)"
              />
            </div>
          </>
        ) : (
          <SectionOff>Chưa ký hợp đồng lúc tiếp nhận — hồ sơ sẽ có nhãn "Chưa có HĐ" để ký bổ sung ở tab Pháp lý.</SectionOff>
        )}
      </FormSection>

      {/* ------------------------------------------------ Lương & phụ cấp */}
      <FormSection
        id={sectionId('pay')}
        title="Lương & phụ cấp"
        icon={<DollarSign className="h-4 w-4 text-emerald-600" />}
        description="Gõ tắt được: 15tr, 13500k. Lương đóng BHXH tự tính."
        actions={<SectionToggle id="onb-include-pay" checked={pay.include} onChange={(v) => setPay({ include: v })} label="Nhập lương ngay" />}
      >
        {pay.include ? (
          <>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <Input
                id={fieldId('pay.packageName')}
                label="Tên gói thu nhập"
                required
                value={pay.packageName}
                error={errors['pay.packageName']}
                onChange={(e) => setPay({ packageName: e.target.value })}
              />
              <DatePicker
                id={fieldId('pay.effectiveFrom')}
                label="Áp dụng từ"
                required
                value={pay.effectiveFrom}
                error={errors['pay.effectiveFrom']}
                onChange={(v) => setPay({ effectiveFrom: v })}
                size="md"
              />
            </div>
            <div id={fieldId('pay.draft')} className="space-y-2 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 dark:border-emerald-900/40 dark:bg-emerald-950/20">
              <div className="flex items-center justify-end">
                <span className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 font-mono text-xs font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-400">
                  Tổng thu nhập: {formatVND(gross)}
                </span>
              </div>
              <CompensationEditor
                legalEntityId={w.legalEntityId || undefined}
                value={pay.draft}
                onChange={(draft) => setPay({ draft })}
                authorityLevel={selectedPosition?.authorityLevel ?? null}
                idPrefix="onb-comp"
              />
              {errors['pay.draft'] && <p role="alert" className="text-sm font-medium text-rose-600">{errors['pay.draft']}</p>}
            </div>
          </>
        ) : (
          <SectionOff>Chưa nhập lương — ghi nhận sau bằng "Ghi nhận thay đổi" trên trang hồ sơ.</SectionOff>
        )}
      </FormSection>

      {/* ------------------------------------------------ Nhận lead */}
      <FormSection
        id={sectionId('sales')}
        title="Nhận lead tuyển sinh & ghi chú"
        icon={<Sparkles className="h-4 w-4 text-amber-500" />}
        actions={<SectionToggle id="onb-is-salesman" checked={sales.isSalesman} onChange={(v) => setSales({ isSalesman: v })} label="Là tư vấn viên (nhận lead)" />}
      >
        {sales.isSalesman ? (
          <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
            <Input
              id={fieldId('sales.maxActiveLeads')}
              label="Số lead đang xử lý tối đa"
              type="number"
              min={0}
              max={500}
              suffix="lead"
              className="font-mono"
              value={sales.maxActiveLeads}
              error={errors['sales.maxActiveLeads']}
              onChange={(e) => setSales({ maxActiveLeads: Number(e.target.value) })}
            />
            <div className="flex items-end pb-2">
              <SectionToggle
                id="onb-auto-lead"
                checked={sales.isAutoLeadAssigned}
                onChange={(v) => setSales({ isAutoLeadAssigned: v })}
                label="Tự động chia lead theo vòng"
              />
            </div>
          </div>
        ) : (
          <SectionOff>Không nhận lead.</SectionOff>
        )}
        <Textarea
          id={fieldId('sales.notes')}
          label="Ghi chú hồ sơ"
          rows={2}
          placeholder="Thông tin bổ sung khi tiếp nhận (nếu có)..."
          value={sales.notes}
          onChange={(e) => setSales({ notes: e.target.value })}
        />
      </FormSection>

      {/* ------------------------------------------------ Tóm tắt */}
      <section aria-label="Tóm tắt" className="rounded-xl border border-blue-200/80 bg-blue-50/60 p-4 dark:border-blue-900/50 dark:bg-blue-950/30">
        <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-blue-950 dark:text-blue-200">
          <ClipboardCheck className="h-4 w-4" /> Tóm tắt trước khi lưu
        </h4>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
          <SummaryItem label="Nhân sự" value={`${form.personal.lastName} ${form.personal.firstName}`.trim() || '—'} sub={codeLabel} />
          <SummaryItem label="Vị trí · đơn vị" value={w.jobTitle || '—'} sub={w.department || 'Chưa chọn đơn vị'} />
          <SummaryItem
            label="Hợp đồng"
            value={c.include ? contractTypeName || '—' : 'Chưa ký'}
            sub={c.include ? `${hrmDate(c.effectiveFrom, '')} → ${c.effectiveTo ? hrmDate(c.effectiveTo) : 'không thời hạn'}` : undefined}
          />
          <SummaryItem label="Thu nhập" value={pay.include ? formatVND(gross) : 'Chưa nhập'} />
        </dl>
      </section>
    </div>
  );
};

const SummaryItem: React.FC<{ label: string; value: string; sub?: string }> = ({ label, value, sub }) => (
  <div className="min-w-0">
    <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
    <dd className="truncate font-semibold text-slate-900 dark:text-slate-100" title={value}>{value}</dd>
    {sub && <dd className="truncate text-xs text-slate-600 dark:text-slate-400">{sub}</dd>}
  </div>
);
