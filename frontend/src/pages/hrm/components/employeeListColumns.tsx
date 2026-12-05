import React from 'react';
import { formatDateTime } from '@/features/hrm-profile/api';
import type { EmployeeItem } from '../../../types/employee';
import { type GridColumn, daysUntil, formatDay, loadColumnIds, monthsBetween, saveColumnIds } from './columns';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';

/**
 * Cột tùy chọn của lưới "Danh sách nhân sự". Cột "Nhân sự", "Trạng thái" và "Thao tác" luôn hiện;
 * các cột dưới đây người dùng bật / tắt ở nút "Cột" (lưu theo trình duyệt).
 */
export type EmployeeColumn = GridColumn<EmployeeItem> & { className?: string };

const DASH = <span className="text-slate-400">—</span>;
const day = (iso?: string | null) => (iso ? iso.slice(0, 10) : null);
export { formatDay, daysUntil };


/** Thâm niên kiểu "1 năm 3 tháng"; chưa đủ 1 tháng → "dưới 1 tháng"; vào làm ở tương lai → null. */
export const seniority = (joined?: string | null, today?: string) => {
  const from = day(joined);
  if (!from || !today || from > today) return null;
  const months = monthsBetween(from, today);
  if (months < 1) return 'dưới 1 tháng';
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? `${y} năm` : '', m ? `${m} tháng` : ''].filter(Boolean).join(' ');
};

/** Tuổi tròn tại ngày <today>. */
export const ageAt = (dob?: string | null, today?: string) => {
  const from = day(dob);
  if (!from || !today || from > today) return null;
  return Math.floor(monthsBetween(from, today) / 12);
};


export const GENDER_LABELS: Record<string, string> = { Male: 'Nam', Female: 'Nữ', Other: 'Khác' };
export const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  PERMANENT: 'Chính thức toàn thời gian',
  PART_TIME: 'Bán thời gian',
  SEASONAL: 'Thời vụ',
  SHORT_TERM: 'Ngắn hạn / theo dự án',
  COLLABORATOR: 'Cộng tác viên',
  INTERN: 'Thực tập sinh',
  FullTime: 'Toàn thời gian', PartTime: 'Bán thời gian', Probation: 'Thử việc', Contractor: 'Cộng tác viên',
  Intern: 'Thực tập', Seasonal: 'Thời vụ',
};
export const ROLE_LABELS: Record<string, string> = {
  Salesman: 'Tư vấn tuyển sinh', ProcessingOfficer: 'Xử lý hồ sơ', Teacher: 'Giáo viên', Manager: 'Quản lý',
  Accountant: 'Kế toán', Other: 'Khác',
};

const dueText = (days?: number | null) =>
  days == null ? '' : days < 0 ? ` · quá ${-days} ngày` : days === 0 ? ' · hôm nay' : ` · còn ${days} ngày`;

export type RowAlertKind = 'ContractExpiring' | 'ProbationEnding' | 'ContractUnsigned' | 'NoContract' | 'PendingAction' | 'LeavingSoon';

const ROW_ALERT_TONES = {
  amber: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-800/70',
  rose: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:ring-rose-800/70',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-950/40 dark:text-sky-300 dark:ring-blue-800/70',
};

/** Nhãn nhắc việc trên dòng — cùng logic "Việc cần làm hôm nay"; bấm được khi truyền `onAlertClick` (UX-10). */
export const RowAlerts: React.FC<{ e: EmployeeItem; onAlertClick?: (kind: RowAlertKind, e: EmployeeItem) => void }> = ({ e, onAlertClick }) => {
  const kinds = (e.alertKinds ?? '').split(',').filter(Boolean);
  const chips: { kind: RowAlertKind; text: string; tone: string }[] = [];
  if (kinds.includes('ContractExpiring')) chips.push({ kind: 'ContractExpiring', text: `HĐ hết hạn${dueText(e.alertDaysLeft)}`, tone: ROW_ALERT_TONES.amber });
  if (kinds.includes('ProbationEnding')) chips.push({ kind: 'ProbationEnding', text: `Hết thử việc${dueText(e.alertDaysLeft)}`, tone: ROW_ALERT_TONES.amber });
  if (kinds.includes('ContractUnsigned')) chips.push({ kind: 'ContractUnsigned', text: 'HĐ chưa ký', tone: ROW_ALERT_TONES.rose });
  if (kinds.includes('NoContract')) chips.push({ kind: 'NoContract', text: 'Chưa có HĐ', tone: ROW_ALERT_TONES.rose });
  if ((e.pendingActionCount ?? 0) > 0) chips.push({ kind: 'PendingAction', text: `${e.pendingActionCount} chờ duyệt`, tone: ROW_ALERT_TONES.blue });
  if (e.scheduledLastDay) chips.push({ kind: 'LeavingSoon', text: `Sắp nghỉ ${formatDay(e.scheduledLastDay).slice(0, 5)}`, tone: ROW_ALERT_TONES.rose });
  if (chips.length === 0) return DASH;
  return (
    <div className="flex flex-wrap gap-1">
      {chips.map((c) =>
        onAlertClick ? (
          <button
            key={c.text}
            type="button"
            onClick={(ev) => {
              ev.stopPropagation();
              onAlertClick(c.kind, e);
            }}
            className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 transition hover:brightness-95 dark:hover:brightness-110 cursor-pointer ${c.tone}`}
          >
            {c.text}
          </button>
        ) : (
          <span key={c.text} className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${c.tone}`}>
            {c.text}
          </span>
        )
      )}
    </div>
  );
};

const text = (v?: string | number | null) => (v == null || v === '' ? DASH : <span>{v}</span>);
const mono = (v?: string | null) => (v ? <span className="font-mono text-xs">{v}</span> : DASH);
const date = (v?: string | null) => (v ? <span className="whitespace-nowrap tabular-nums">{formatDay(v)}</span> : DASH);
const nowrap = 'whitespace-nowrap';

/** Mỗi cột đúng một trường thông tin (không gộp) — người dùng bật / tắt ở nút "Cột". */
export const EMPLOYEE_COLUMNS: EmployeeColumn[] = [
  { id: 'code', className: nowrap, label: 'Mã NV', defaultVisible: false, sortKey: 'EmployeeCode', render: (e) => mono(e.employeeCode) },
  { id: 'position', className: 'min-w-[180px]', label: 'Vị trí', defaultVisible: true, sortKey: 'JobTitle', render: (e) => text(e.positionName || e.jobTitle) },
  { id: 'department', className: 'min-w-[180px]', label: 'Đơn vị', defaultVisible: true, sortKey: 'Department', render: (e) => text(e.department) },
  { id: 'grade', className: nowrap, label: 'Bậc', defaultVisible: false, render: (e) => text(e.jobGrade) },
  { id: 'branch', className: nowrap, label: 'Nơi làm việc', defaultVisible: false, render: (e) => text(e.branchName || 'Trụ sở chính') },
  { id: 'legalEntity', className: 'min-w-[220px]', label: 'Pháp nhân', defaultVisible: false, render: (e) => text(e.legalEntityName) },
  { id: 'manager', className: 'min-w-[150px]', label: 'Quản lý trực tiếp', defaultVisible: true, render: (e) => (e.directManagerFullName && e.directManagerEmployeeId
      ? <EmployeeNameTag employeeId={e.directManagerEmployeeId} name={e.directManagerFullName} nameClassName="font-normal" />
      : text(e.directManagerFullName)) },
  { id: 'joined', className: nowrap, label: 'Ngày vào làm', defaultVisible: true, sortKey: 'JoinedDate', render: (e) => date(e.joinedDate) },
  { id: 'seniority', className: nowrap, label: 'Thâm niên', defaultVisible: true, render: (e, today) => text(seniority(e.joinedDate, today)) },
  { id: 'contractType', className: nowrap, label: 'Loại HĐ hiện tại', defaultVisible: true,
    render: (e) => (e.currentContractNumber ? text(e.currentContractTypeName) : <span className="text-xs font-medium text-rose-600 dark:text-rose-400">Chưa có HĐ hiệu lực</span>) },
  { id: 'contractNumber', className: nowrap, label: 'Số HĐ hiện tại', defaultVisible: false, render: (e) => mono(e.currentContractNumber) },
  { id: 'contractFrom', className: nowrap, label: 'HĐ hiệu lực từ', defaultVisible: false, render: (e) => date(e.currentContractFrom) },
  { id: 'contractTo', className: nowrap, label: 'HĐ hết hạn', defaultVisible: true,
    render: (e, today) => {
      if (!e.currentContractNumber) return DASH;
      if (!e.currentContractTo) return <span className="text-slate-500 dark:text-slate-400">Không thời hạn</span>;
      const left = daysUntil(e.currentContractTo, today);
      return <span className={`tabular-nums ${left <= 30 ? 'font-semibold text-amber-700 dark:text-amber-400' : ''}`}>{formatDay(e.currentContractTo)}</span>;
    } },
  { id: 'contractLeft', className: nowrap, label: 'HĐ còn lại', defaultVisible: false,
    render: (e, today) => (e.currentContractTo ? <span className="tabular-nums">{daysUntil(e.currentContractTo, today)} ngày</span> : DASH) },
  { id: 'phone', className: nowrap, label: 'Số điện thoại', defaultVisible: true, render: (e) => (e.phoneNumber ? <span className="tabular-nums">{e.phoneNumber}</span> : DASH) },
  { id: 'email', className: nowrap, label: 'Email', defaultVisible: true, render: (e) => text(e.email) },
  { id: 'dob', className: nowrap, label: 'Ngày sinh', defaultVisible: false, render: (e) => date(e.dateOfBirth) },
  { id: 'age', className: nowrap, label: 'Tuổi', defaultVisible: false, render: (e, today) => text(ageAt(e.dateOfBirth, today)) },
  { id: 'gender', className: nowrap, label: 'Giới tính', defaultVisible: false, render: (e) => text(e.gender ? GENDER_LABELS[e.gender] ?? e.gender : null) },
  { id: 'nationality', className: nowrap, label: 'Quốc tịch', defaultVisible: false, render: (e) => text(e.nationality) },
  { id: 'citizenId', className: nowrap, label: 'Số CCCD', defaultVisible: false, render: (e) => mono(e.citizenId) },
  { id: 'taxCode', className: nowrap, label: 'Mã số thuế', defaultVisible: false, render: (e) => mono(e.taxCode) },
  { id: 'socialInsurance', className: nowrap, label: 'Số sổ BHXH', defaultVisible: false, render: (e) => mono(e.socialInsuranceNumber) },
  { id: 'employmentType', className: nowrap, label: 'Loại hình lao động', defaultVisible: false, render: (e) => text(e.employmentTypeName || EMPLOYMENT_TYPE_LABELS[e.employmentType] || e.employmentType) },
  { id: 'role', className: nowrap, label: 'Vai trò', defaultVisible: false, render: (e) => text(ROLE_LABELS[e.employeeRoleType] ?? e.employeeRoleType) },
  { id: 'salesLead', className: nowrap, label: 'Nhận lead', defaultVisible: false, render: (e) => text(e.isSalesman ? 'Có' : 'Không') },
  { id: 'maxLeads', className: nowrap, label: 'Lead tối đa', defaultVisible: false, render: (e) => text(e.isSalesman ? e.maxActiveLeads ?? 0 : null) },
  { id: 'username', className: nowrap, label: 'Tài khoản đăng nhập', defaultVisible: false, render: (e) => mono(e.username) },
  { id: 'accountStatus', className: nowrap, label: 'Trạng thái tài khoản', defaultVisible: false,
    render: (e) => (!e.username ? DASH : <StatusBadge status={e.isUserActive === false ? 'Locked' : 'Active'}
      label={e.isUserActive === false ? 'Đã khóa' : 'Đang hoạt động'} tone={e.isUserActive === false ? 'danger' : 'success'} size="sm" />) },
  { id: 'alerts', className: 'min-w-[140px]', label: 'Nhắc việc', defaultVisible: true, render: (e) => <RowAlerts e={e} /> },
  { id: 'updated', className: nowrap, label: 'Cập nhật lần cuối', defaultVisible: false,
    render: (e) => <span className="text-xs text-slate-500">{formatDateTime(e.updatedAtUtc ?? e.createdAtUtc)}</span> },
];

export const DEFAULT_VISIBLE_COLUMNS = EMPLOYEE_COLUMNS.filter((c) => c.defaultVisible).map((c) => c.id);
/** v2: tách mỗi cột một trường (19/11/2026) — lựa chọn cũ không còn dùng. */
export const COLUMN_STORAGE_KEY = 'shd.hrm.employees.columns.v2';

export const loadVisibleColumns = () => loadColumnIds(COLUMN_STORAGE_KEY, EMPLOYEE_COLUMNS);
export const saveVisibleColumns = (ids: string[]) => saveColumnIds(COLUMN_STORAGE_KEY, ids);
