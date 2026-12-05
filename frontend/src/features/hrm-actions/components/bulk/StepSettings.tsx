import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { Badge, Button, CustomSelect, DatePicker, Input, MoneyInput, OrgUnitTreeSelect } from '@/components/common';
import { FIELD_ERROR, FIELD_HELP, FIELD_LABEL, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import type { OrgUnitPosition } from '@/features/hrm-setup/orgStructure';
import { formatMoney, type BulkCompensationFormulaInput, type BulkHrActionPreviewItem, type BulkHrActionRowInput, type HrActionChanges, type LegalDocumentMode } from '../../api';
import { BulkSettingsGrid } from '../BulkActionGrids';
import type { BulkFieldKey, BulkSharedValues, PersonSeed, StepErrors } from './bulkModel';

type Opt = { value: string; label: string };

const payrollText = (d: number | null) =>
  d == null ? undefined : `Quỹ lương/tháng: ${d >= 0 ? '+' : '−'}${formatMoney(Math.abs(d))} ₫`;

interface Props {
  rows: BulkHrActionRowInput[];
  people: Record<string, PersonSeed>;
  shared: BulkSharedValues;
  patchShared: (p: Partial<BulkSharedValues>) => void;
  visible: (k: BulkFieldKey) => boolean;
  required: (k: BulkFieldKey) => boolean;
  legalDocMode: LegalDocumentMode;
  canCompManage: boolean;
  errors: StepErrors;
  showErrors: boolean;
  lookups: {
    orgUnitOptions: Opt[];
    positionsByUnitId: Map<string, OrgUnitPosition[]>;
    /** Đơn vị dùng để lấy danh sách chức vụ chung (đơn vị mới, hoặc đơn vị chung của mọi người). */
    sharedPositionUnitId: string;
    grades: { id: string; name: string }[];
    managerOptions: Opt[];
    branchOptions: Opt[];
    jobOptions: Opt[];
    contractTypeOptions: Opt[];
    contractHasFixedTerm: boolean;
  };
  previewByEmpId: Map<string, BulkHrActionPreviewItem>;
  showSalary: boolean;
  formulaSalary: (row: BulkHrActionRowInput) => number | null;
  payrollDelta: number | null;
  decisionNumberInput: 'hidden' | 'optional' | 'required';
  onUpdate: (employeeId: string, patch: { decisionNumber?: string; overrides?: Partial<HrActionChanges> }) => void;
  onResetOverride: (employeeId: string, keys: (keyof HrActionChanges)[]) => void;
  onRemove: (employeeId: string) => void;
  onCheck: () => void;
  checking: boolean;
  checkedAt: Date | null;
  overrideCount: number;
}

/** Bước 3 — "Áp dụng chung" (chỉ trường của kịch bản) + lưới từng người Hiện tại → Mới + nút Kiểm tra. */
export const StepSettings: React.FC<Props> = (p) => {
  const { shared, patchShared, visible, required, errors, showErrors, lookups, legalDocMode, canCompManage } = p;
  const err = (k: string) => (showErrors ? errors[k] : undefined);
  const sharedPositions = lookups.sharedPositionUnitId ? lookups.positionsByUnitId.get(lookups.sharedPositionUnitId) ?? [] : [];
  const compVisible = visible('compensation');
  const compRequired = required('compensation');
  const compOn = compVisible && canCompManage && (compRequired || shared.compEnabled);
  const amendOptional = visible('amendment') && legalDocMode === 'Optional';
  const [showOverQuota, setShowOverQuota] = React.useState(false);
  const needsOverQuota = [...p.previewByEmpId.values()].some((i) => i.needsOverQuotaReason);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto lg:overflow-hidden short:lg:overflow-y-auto">
      <div className="shrink-0 p-4 pb-3 short:py-2">
        <section className={cn(FORM_SECTION, 'short:p-3')} aria-labelledby="bulk-shared-heading">
          <div className="flex items-center justify-between gap-2">
            <h3 id="bulk-shared-heading" className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Áp dụng chung cho {p.rows.length} người
            </h3>
            <div className="flex items-center gap-3 text-xs">
              {visible('position') && !showOverQuota && !shared.overQuotaReason && !needsOverQuota && (
                <button type="button" onClick={() => setShowOverQuota(true)} className="font-medium text-blue-700 hover:underline dark:text-sky-400">
                  + Lý do vượt định biên
                </button>
              )}
              <span className="hidden text-slate-500 lg:inline dark:text-slate-400">Sửa riêng từng người ở lưới bên dưới.</span>
            </div>
          </div>
          <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4')}>
            {visible('orgUnit') && (
              <OrgUnitTreeSelect
                id="bulk-shared-org-unit"
                label="Đơn vị mới"
                required={required('orgUnit')}
                value={shared.orgUnitId}
                onChange={(id) => patchShared({ orgUnitId: id || '', orgUnitPositionId: '', gradeId: '' })}
                placeholder={required('orgUnit') ? 'Chọn đơn vị…' : 'Giữ nguyên'}
                error={err('orgUnit')}
              />
            )}
            {visible('position') && (
              <CustomSelect
                id="bulk-shared-position"
                label="Chức vụ mới"
                required={required('position')}
                searchable
                disabled={!lookups.sharedPositionUnitId}
                value={shared.orgUnitPositionId}
                onChange={(v) => patchShared({ orgUnitPositionId: String(v || '') })}
                placeholder={lookups.sharedPositionUnitId ? 'Chọn chức vụ…' : 'Theo từng người'}
                helperText={
                  !lookups.sharedPositionUnitId
                    ? visible('orgUnit')
                      ? 'Chọn đơn vị mới trước.'
                      : 'Mọi người không cùng đơn vị — chọn chức vụ ở lưới.'
                    : undefined
                }
                options={sharedPositions.map((x) => ({
                  value: x.id,
                  label: `${x.name}${x.headcountQuota != null ? ` (${x.occupiedCount}/${x.headcountQuota})` : ''}`,
                }))}
                error={err('position')}
              />
            )}
            {visible('job') && (
              <CustomSelect
                id="bulk-shared-job"
                label="Chức danh"
                required={required('job')}
                searchable
                value={shared.jobId}
                onChange={(v) => patchShared({ jobId: String(v || '') })}
                placeholder="Giữ nguyên"
                options={[{ value: '', label: 'Giữ nguyên' }, ...lookups.jobOptions]}
                error={err('job')}
              />
            )}
            {visible('grade') && (
              <CustomSelect
                id="bulk-shared-grade"
                label="Cấp bậc mới"
                required={required('grade')}
                searchable
                value={shared.gradeId}
                onChange={(v) => patchShared({ gradeId: String(v || '') })}
                placeholder={lookups.grades.length ? (required('grade') ? 'Chọn cấp bậc…' : 'Giữ nguyên') : 'Theo từng người'}
                options={[...(required('grade') ? [] : [{ value: '', label: 'Giữ nguyên' }]), ...lookups.grades.map((g) => ({ value: g.id, label: g.name }))]}
                error={err('grade')}
              />
            )}
            {visible('branch') && (
              <CustomSelect
                id="bulk-shared-branch"
                label="Nơi làm việc"
                required={required('branch')}
                searchable
                value={shared.branchId}
                onChange={(v) => patchShared({ branchId: String(v || '') })}
                placeholder={required('branch') ? 'Chọn nơi làm việc…' : 'Giữ nguyên'}
                options={lookups.branchOptions}
                error={err('branch')}
              />
            )}
            {visible('manager') && (
              <CustomSelect
                id="bulk-shared-manager"
                label="Quản lý trực tiếp mới"
                required={required('manager')}
                searchable
                value={shared.managerId}
                onChange={(v) => patchShared({ managerId: String(v || '') })}
                placeholder={required('manager') ? 'Chọn quản lý…' : 'Giữ nguyên'}
                options={lookups.managerOptions}
                error={err('manager')}
              />
            )}
            {visible('position') && (showOverQuota || shared.overQuotaReason || needsOverQuota) && (
              <Input
                id="bulk-shared-over-quota"
                label="Lý do vượt định biên"
                placeholder="Áp dụng cho người vào vị trí đã đủ định biên"
                value={shared.overQuotaReason}
                autoFocus={showOverQuota && !shared.overQuotaReason}
                onChange={(e) => patchShared({ overQuotaReason: e.target.value })}
              />
            )}
            {visible('contract') && (
              <>
                <CustomSelect
                  id="bulk-shared-contract-type"
                  label="Loại hợp đồng mới"
                  required
                  searchable
                  value={shared.contractType}
                  onChange={(v) => patchShared({ contractType: String(v || '') })}
                  options={lookups.contractTypeOptions}
                  error={err('contract')}
                />
                <DatePicker
                  id="bulk-shared-contract-to"
                  label="Hết hạn hợp đồng"
                  disabled={!lookups.contractHasFixedTerm}
                  value={lookups.contractHasFixedTerm ? shared.contractEffectiveTo : ''}
                  onChange={(v) => patchShared({ contractEffectiveTo: v })}
                  helperText={!lookups.contractHasFixedTerm ? 'Không xác định thời hạn.' : undefined}
                />
              </>
            )}
            {(amendOptional || (visible('amendment') && legalDocMode === 'Amendment')) && (
              <div>
                <span className={FIELD_LABEL}>Phụ lục HĐ</span>
                {amendOptional ? (
                  <label className="flex h-[30px] cursor-pointer select-none items-center gap-2 text-[13px] text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={shared.includeAmendment}
                      onChange={(e) => patchShared({ includeAmendment: e.target.checked })}
                      className="h-4 w-4 cursor-pointer rounded border-slate-300 text-blue-600"
                    />
                    Lập phụ lục hợp đồng kèm quyết định
                  </label>
                ) : (
                  <div className="flex h-9 items-center">
                    <Badge variant="info" size="sm">Bắt buộc kèm phụ lục</Badge>
                  </div>
                )}
              </div>
            )}
            {compVisible && !canCompManage && (
              <p className={cn(compRequired ? FIELD_ERROR : FIELD_HELP, 'col-span-full')}>
                {compRequired
                  ? err('compensation') ?? 'Cần quyền điều chỉnh lương (hrm.compensation.manage) để dùng kịch bản này.'
                  : 'Lương: bạn không có quyền điều chỉnh lương — giữ nguyên lương hiện tại.'}
              </p>
            )}
            {compVisible && canCompManage && (
              <>
                <div>
                  <span className={FIELD_LABEL}>
                    Lương{compRequired && <span className="text-rose-500"> *</span>}
                  </span>
                  {compRequired ? (
                    <p className="flex h-9 items-center text-sm text-slate-700 dark:text-slate-200">Điều chỉnh lương cơ bản</p>
                  ) : (
                    <label className="flex h-[30px] cursor-pointer select-none items-center gap-2 text-[13px] text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={shared.compEnabled}
                        onChange={(e) => patchShared({ compEnabled: e.target.checked })}
                        className="h-4 w-4 cursor-pointer rounded border-slate-300 text-blue-600"
                      />
                      Điều chỉnh lương kèm theo
                    </label>
                  )}
                </div>
                {compOn && (
                  <>
                    <CustomSelect
                      id="bulk-comp-mode"
                      label="Công thức lương chung"
                      value={shared.compMode}
                      onChange={(v) => patchShared({ compMode: (v as BulkCompensationFormulaInput['mode']) || 'KeepCurrent' })}
                      options={[
                        { value: 'PercentIncrease', label: 'Tăng / giảm theo %' },
                        { value: 'DeltaAmount', label: 'Cộng / trừ số tiền' },
                        { value: 'FixedAmount', label: 'Đặt chung mức lương mới' },
                        { value: 'KeepCurrent', label: 'Nhập tay từng người' },
                      ]}
                      error={err('compensation')}
                    />
                    {shared.compMode === 'PercentIncrease' ? (
                      <Input
                        id="bulk-comp-pct"
                        type="number"
                        label="Tỷ lệ"
                        suffix="%"
                        value={String(shared.compValue)}
                        onChange={(e) => patchShared({ compValue: Number(e.target.value) || 0 })}
                        helperText={payrollText(p.payrollDelta)}
                      />
                    ) : shared.compMode !== 'KeepCurrent' ? (
                      <MoneyInput
                        id="bulk-comp-amt"
                        label={shared.compMode === 'FixedAmount' ? 'Mức lương mới (₫)' : 'Chênh lệch (₫, âm = giảm)'}
                        value={shared.compValue}
                        onChange={(v) => patchShared({ compValue: v ?? 0 })}
                        helperText={payrollText(p.payrollDelta)}
                      />
                    ) : (
                      <p className={cn(FIELD_HELP, 'self-end pb-2')}>{payrollText(p.payrollDelta)}</p>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </section>
      </div>

      {/* Thanh công cụ 1 hàng của lưới */}
      <div className="flex shrink-0 items-center gap-2 border-y border-slate-200 bg-white px-4 py-1.5 short:py-1 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-0 flex-1 items-center gap-3 overflow-x-auto whitespace-nowrap text-xs text-slate-600 scrollbar-none dark:text-slate-300">
          <span className="font-semibold text-slate-800 dark:text-slate-100">Từng người</span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-3 w-3 rounded-sm bg-amber-100 ring-1 ring-amber-300 dark:bg-amber-950/50 dark:ring-amber-800" />
            Ghi đè riêng{p.overrideCount > 0 ? ` (${p.overrideCount})` : ''}
          </span>
          {p.checkedAt && <span className="hidden md:inline">Kiểm tra lúc {p.checkedAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>}
        </div>
        <Button size="sm" variant="outline" isLoading={p.checking} disabled={p.rows.length === 0} onClick={p.onCheck} className="shrink-0">
          <ShieldCheck className="mr-1.5 h-3.5 w-3.5" /> Kiểm tra
        </Button>
      </div>

      <div className="flex min-h-[320px] flex-1 flex-col bg-white lg:min-h-0 short:lg:min-h-[300px] dark:bg-slate-900">
        <BulkSettingsGrid
          rows={p.rows}
          people={p.people}
          previewByEmpId={p.previewByEmpId}
          visible={visible}
          required={required}
          shared={shared}
          orgUnitOptions={lookups.orgUnitOptions}
          positionsByUnitId={lookups.positionsByUnitId}
          defaultGrades={lookups.grades}
          managerOptions={lookups.managerOptions}
          branchOptions={lookups.branchOptions}
          showSalary={p.showSalary}
          formulaSalary={p.formulaSalary}
          decisionNumberInput={p.decisionNumberInput}
          onUpdate={p.onUpdate}
          onResetOverride={p.onResetOverride}
          onRemove={p.onRemove}
        />
      </div>
    </div>
  );
};
