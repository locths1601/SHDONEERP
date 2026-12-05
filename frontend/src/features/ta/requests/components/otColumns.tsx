import type { Column } from '@/components/common';
import { StatusBadge } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { OT_COMPENSATION_LABELS, OT_MODE_LABELS } from '../constants';
import type { TaOtRequestListItem } from '../types';
import { formatMinutes } from '../utils/mission';
import { formatOtHoursBreakdown, formatOtRange } from '../utils/ot';
import { cell, handlerColumn, statusColumn, submittedColumn, textColumn } from './missionColumns';

/** Nhãn "Đăng ký bổ sung" (đơn lập sau ngày làm thêm, trong hạn cấu hình — vẫn phải duyệt). */
export const LateRegistrationBadge = () => <StatusBadge status="LateRegistration" label="Đăng ký bổ sung" tone="warning" size="sm" />;

/** Hình thức: trả lương / nghỉ bù (nghỉ bù quy đổi × hệ số OT, không vào cột OT trả lương). */
export const CompensationBadge = ({ value }: { value: TaOtRequestListItem['compensation'] }) => (
  <StatusBadge status={value} label={OT_COMPENSATION_LABELS[value] ?? value} tone={value === 'CompOff' ? 'purple' : 'info'} size="sm" />
);

/** Cột của lưới đơn làm thêm giờ cho HR (sp_Ta_OtRequest_GetPaged). */
export function otRequestColumns(): Column<TaOtRequestListItem>[] {
  return [
    {
      key: 'employee',
      header: 'Nhân viên',
      minWidth: '220px',
      accessorFn: (r) => `${r.employeeName ?? ''} ${r.employeeCode}`.trim(),
      render: (r) => <EmployeeNameTag employeeId={r.employeeId} name={r.employeeName ?? r.employeeCode} code={r.employeeCode} nameClassName="text-sm" />,
    },
    {
      key: 'workDate',
      header: 'Ngày · giờ làm thêm',
      width: '230px',
      accessorFn: (r) => formatOtRange(r),
      render: (r) => (
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cell}>{formatOtRange(r)}</span>
          {r.isLateRegistration && <LateRegistrationBadge />}
        </span>
      ),
    },
    {
      key: 'mode',
      header: 'Cách đăng ký',
      width: '200px',
      sortable: false,
      accessorFn: (r) => (r.mode === 'ByHour' ? formatOtHoursBreakdown(r) : OT_MODE_LABELS[r.mode]),
      render: (r) => (
        <span className="line-clamp-1 text-xs text-slate-700 dark:text-slate-200" title={OT_MODE_LABELS[r.mode]}>
          {r.mode === 'ByHour' ? formatOtHoursBreakdown(r) : OT_MODE_LABELS[r.mode]}
        </span>
      ),
    },
    {
      key: 'requestedMinutes',
      header: 'Số giờ',
      width: '110px',
      align: 'right',
      accessorFn: (r) => formatMinutes(r.requestedMinutes),
      render: (r) => <span className={cell}>{formatMinutes(r.requestedMinutes)}</span>,
    },
    {
      key: 'compensation',
      header: 'Hình thức',
      width: '110px',
      accessorFn: (r) => OT_COMPENSATION_LABELS[r.compensation] ?? r.compensation,
      render: (r) => <CompensationBadge value={r.compensation} />,
    },
    statusColumn<TaOtRequestListItem>(),
    handlerColumn<TaOtRequestListItem>(),
    textColumn<TaOtRequestListItem>('reason', 'Lý do', (r) => r.reason),
    submittedColumn<TaOtRequestListItem>(),
  ];
}
