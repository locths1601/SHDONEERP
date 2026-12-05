import React, { useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Wallet } from 'lucide-react';
import { Button, CustomSelect, EmptyState, Input, SideDrawer } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { FIELD_LABEL } from '@/lib/controlSize';
import { EmployeeSelect, FormSection, TaMutationBanner, asTaApiError, fieldId, formGrid, isTaForbidden } from '../../shared';
import { ENTITLEMENT_NOTE_MAX_LENGTH } from '../constants';
import { useCreateTaLeaveEntitlement, useTaBalanceLeaveTypes, useTaLeaveEntitlements } from '../hooks/useTaBalance';
import type { EntitlementTarget } from '../types';
import { availableEntitlementPeriods, balanceYearOptions, entitlementPeriodLabel, entitlementPeriodOrder, parseDaysInput } from '../utils/balance';
import { EntitlementRowEditor } from './EntitlementRowEditor';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Dòng quỹ đang mở; null = khai báo cho một nhân viên / loại nghỉ / năm do người dùng chọn trong ngăn kéo. */
  target: EntitlementTarget | null;
  legalEntities: LegalEntityLookupDto[];
  /** Giá trị gợi ý khi khai báo mới: pháp nhân và năm đang lọc trên lưới. */
  defaultLegalEntityId?: string;
  defaultYear: number;
  /** Có quyền `ta.leave_balance.edit` — không có thì ngăn kéo chỉ để xem. */
  canEdit: boolean;
}

const SCOPE = 'entitlement';
const WHOLE_YEAR = 'year';
const Dash = () => <span className="text-slate-400 dark:text-slate-500">—</span>;

/**
 * Khai báo quỹ phép của MỘT nhân viên × loại nghỉ × năm: danh sách các dòng (cả năm + theo tháng), mỗi dòng sửa và lưu
 * riêng kèm phiên bản dòng; thêm dòng cho kỳ chưa có. Dòng theo tháng chỉ dùng được từ tháng đó trở đi.
 */
export const EntitlementDrawer: React.FC<Props> = ({ isOpen, onClose, target, legalEntities, defaultLegalEntityId, defaultYear, canEdit }) => {
  // ---- Chọn đối tượng khi khai báo mới
  const [legalEntityId, setLegalEntityId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [year, setYear] = useState(defaultYear);
  // ---- Dòng sắp thêm
  const [period, setPeriod] = useState<string>(WHOLE_YEAR);
  const [days, setDays] = useState('');
  const [note, setNote] = useState('');
  const [daysError, setDaysError] = useState<string | undefined>();
  const create = useCreateTaLeaveEntitlement();

  useEffect(() => {
    if (!isOpen) return;
    create.reset();
    setLegalEntityId(target?.legalEntityId ?? defaultLegalEntityId ?? (legalEntities.length === 1 ? legalEntities[0].id : ''));
    setEmployeeId(target?.employeeId ?? '');
    setLeaveTypeId(target?.leaveTypeId ?? '');
    setYear(target?.year ?? defaultYear);
    setDays('');
    setNote('');
    setDaysError(undefined);
  }, [isOpen, target?.employeeId, target?.leaveTypeId, target?.year]); // eslint-disable-line react-hooks/exhaustive-deps

  const isNew = !target;
  const leaveTypes = useTaBalanceLeaveTypes(legalEntityId || undefined, isOpen && isNew && Boolean(legalEntityId));
  const leaveTypeOptions = useMemo(
    () => (leaveTypes.data ?? []).filter((t) => t.isActive).map((t) => ({ value: t.id, label: `${t.code} — ${t.name}` })),
    [leaveTypes.data]
  );

  const ready = Boolean(employeeId && leaveTypeId && year);
  const entitlements = useTaLeaveEntitlements(isOpen && ready ? employeeId : undefined, leaveTypeId, year);
  const rows = useMemo(
    () => [...(entitlements.data ?? [])].sort((a, b) => entitlementPeriodOrder(a.month) - entitlementPeriodOrder(b.month)),
    [entitlements.data]
  );
  const freePeriods = useMemo(() => availableEntitlementPeriods(rows.map((r) => r.month)), [rows]);
  const periodOptions = useMemo(
    () => freePeriods.map((m) => ({ value: m === null ? WHOLE_YEAR : String(m), label: entitlementPeriodLabel(m) })),
    [freePeriods]
  );
  // Kỳ đang chọn vừa được thêm (hoặc người khác thêm) → chuyển sang kỳ còn trống đầu tiên.
  useEffect(() => {
    if (periodOptions.length > 0 && !periodOptions.some((o) => o.value === period)) setPeriod(periodOptions[0].value);
  }, [periodOptions, period]);

  const totalDays = rows.reduce((sum, r) => sum + r.days, 0);

  const addRow = async () => {
    const parsed = parseDaysInput(days);
    if (parsed.error !== undefined) {
      setDaysError(parsed.error);
      return;
    }
    setDaysError(undefined);
    try {
      await create.mutateAsync({
        employeeId,
        leaveTypeId,
        year,
        month: period === WHOLE_YEAR ? null : Number(period),
        days: parsed.value,
        note: note.trim() || null,
      });
      setDays('');
      setNote('');
    } catch {
      // Lỗi hiển thị bằng banner phía trên form thêm dòng.
    }
  };

  const yearOptions = balanceYearOptions(new Date().getFullYear(), year).map((y) => ({ value: String(y), label: `Năm ${y}` }));
  const legalEntityOptions = legalEntities.map((le) => ({ value: le.id, label: le.name }));
  const createCode = asTaApiError(create.error).code;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={Boolean(days.trim() || note.trim())}
      title={isNew ? 'Khai báo quỹ phép' : 'Quỹ phép của nhân viên'}
      subtitle="Quỹ theo nhân viên, loại nghỉ và năm. Dòng theo tháng chỉ dùng được từ tháng đó; quỹ không chuyển sang năm sau."
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose}>
            Đóng
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {target ? (
          <FormSection title="Đối tượng">
            <dl className={formGrid(2)}>
              <div className="min-w-0">
                <dt className={FIELD_LABEL}>Nhân viên</dt>
                <dd className="flex min-w-0 flex-wrap items-center gap-2">
                  <EmployeeNameTag employeeId={target.employeeId} name={target.employeeName ?? target.employeeCode} code={target.employeeCode} nameClassName="text-sm" />
                </dd>
              </div>
              <div className="min-w-0">
                <dt className={FIELD_LABEL}>Pháp nhân</dt>
                <dd className="truncate text-sm text-slate-900 dark:text-slate-100" title={target.legalEntityName ?? undefined}>
                  {target.legalEntityName ?? <Dash />}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className={FIELD_LABEL}>Loại nghỉ</dt>
                <dd className="truncate text-sm text-slate-900 dark:text-slate-100" title={target.leaveTypeName}>
                  {target.leaveTypeName}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className={FIELD_LABEL}>Năm</dt>
                <dd className="text-sm tabular-nums text-slate-900 dark:text-slate-100">{target.year}</dd>
              </div>
            </dl>
          </FormSection>
        ) : (
          <FormSection title="Đối tượng" hint="Chọn đủ bốn ô để xem và khai báo quỹ">
            <div className={formGrid(2)}>
              <CustomSelect
                id={fieldId(SCOPE, 'legalEntity')}
                label="Pháp nhân"
                required
                options={legalEntityOptions}
                value={legalEntityId}
                onChange={(next) => {
                  setLegalEntityId(next ?? '');
                  setEmployeeId('');
                  setLeaveTypeId('');
                }}
                placeholder="Chọn pháp nhân"
                isClearable={false}
                searchable={legalEntities.length > 8}
              />
              <EmployeeSelect
                id={fieldId(SCOPE, 'employee')}
                label="Nhân viên"
                required
                value={employeeId}
                onChange={setEmployeeId}
                legalEntityId={legalEntityId || undefined}
                disabled={!legalEntityId}
                isClearable={false}
                helperText={legalEntityId ? undefined : 'Chọn pháp nhân trước.'}
              />
              <CustomSelect
                id={fieldId(SCOPE, 'leaveType')}
                label="Loại nghỉ"
                required
                options={leaveTypeOptions}
                value={leaveTypeId}
                onChange={(next) => setLeaveTypeId(next ?? '')}
                placeholder={leaveTypes.isLoading ? 'Đang tải loại nghỉ…' : 'Chọn loại nghỉ'}
                disabled={!legalEntityId}
                isClearable={false}
                helperText={
                  legalEntityId && !leaveTypes.isLoading && leaveTypeOptions.length === 0
                    ? 'Chưa có loại nghỉ nào trừ quỹ. Bật "Trừ quỹ phép" cho loại nghỉ ở Cấu hình chấm công.'
                    : 'Chỉ loại nghỉ có trừ quỹ.'
                }
              />
              <CustomSelect
                id={fieldId(SCOPE, 'year')}
                label="Năm"
                required
                options={yearOptions}
                value={String(year)}
                onChange={(next) => setYear(Number(next))}
                isClearable={false}
              />
            </div>
          </FormSection>
        )}

        <FormSection
          title="Các dòng khai báo"
          hint={ready && rows.length > 0 ? `Tổng quỹ năm ${year}: ${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(totalDays)} ngày` : undefined}
        >
          {!ready ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Chọn pháp nhân, nhân viên, loại nghỉ và năm để xem các dòng đã khai báo.</p>
          ) : entitlements.isLoading ? (
            <div role="status" aria-label="Đang tải các dòng khai báo" className="space-y-2">
              <div className="h-16 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" />
              <div className="h-16 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" />
            </div>
          ) : entitlements.isError ? (
            <div className="space-y-2">
              <TaMutationBanner error={entitlements.error} />
              {!isTaForbidden(entitlements.error) && (
                <Button size="sm" variant="outline" onClick={() => entitlements.refetch()}>
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Thử lại
                </Button>
              )}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<Wallet className="h-6 w-6" />}
              title="Chưa có dòng khai báo nào"
              description={
                canEdit
                  ? 'Thêm dòng "Cả năm" cho quỹ cấp đầu năm, hoặc dòng theo tháng cho nhân viên mới vào giữa năm.'
                  : 'Nhân viên này chưa được khai báo quỹ cho loại nghỉ và năm đã chọn.'
              }
            />
          ) : (
            <ul className="space-y-2">
              {rows.map((r) => (
                <EntitlementRowEditor key={r.id} row={r} canEdit={canEdit} isReloading={entitlements.isFetching} />
              ))}
            </ul>
          )}
        </FormSection>

        {canEdit && ready && !entitlements.isLoading && !entitlements.isError && (
          <FormSection title="Thêm dòng" hint={periodOptions.length === 0 ? 'Đã có đủ dòng cả năm và 12 tháng' : undefined}>
            <TaMutationBanner error={create.error} />
            {periodOptions.length > 0 && (
              <div className="grid grid-cols-1 items-start gap-x-4 gap-y-3 sm:grid-cols-[9rem_8rem_minmax(0,1fr)_auto]">
                <CustomSelect
                  id={fieldId(SCOPE, 'new-period')}
                  label="Kỳ"
                  options={periodOptions}
                  value={period}
                  onChange={(next) => setPeriod(next || WHOLE_YEAR)}
                  isClearable={false}
                  error={createCode === 'DUPLICATE_ENTITLEMENT' ? 'Kỳ này vừa có dòng khai báo.' : undefined}
                />
                <Input
                  id={fieldId(SCOPE, 'new-days')}
                  label="Số ngày"
                  required
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="VD: 12 hoặc 1,5"
                  value={days}
                  error={daysError}
                  onChange={(e) => setDays(e.target.value)}
                  suffix="ngày"
                />
                <Input
                  id={fieldId(SCOPE, 'new-note')}
                  label="Ghi chú"
                  autoComplete="off"
                  maxLength={ENTITLEMENT_NOTE_MAX_LENGTH}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <div className="sm:pt-5">
                  <Button onClick={addRow} isLoading={create.isPending}>
                    <Plus className="mr-1.5 h-4 w-4" /> Thêm dòng
                  </Button>
                </div>
              </div>
            )}
          </FormSection>
        )}
      </div>
    </SideDrawer>
  );
};
