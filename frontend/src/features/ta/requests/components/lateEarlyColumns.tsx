import type { Column } from '@/components/common';
import { StatusBadge } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { LATE_EARLY_REASON_TYPE_LABELS } from '../constants';
import type { TaLateEarlyListItem, TaLateEarlyReasonType } from '../types';
import { formatLateEarlyRange } from '../utils/lateEarly';
import { cell, dash, handlerColumn, statusColumn, submittedColumn, textColumn } from './missionColumns';

/** Nhãn lý do của đơn vào trễ / ra sớm (nuôi con nhỏ / việc cá nhân / khác). */
export const LateEarlyReasonBadge = ({ value }: { value: TaLateEarlyReasonType | string }) => (
  <StatusBadge
    status={`LateEarly${value}`}
    label={LATE_EARLY_REASON_TYPE_LABELS[value as TaLateEarlyReasonType] ?? value}
    tone={value === 'ChildCare' ? 'info' : 'neutral'}
    size="sm"
  />
);

const minutesCell = (value: number) => (value > 0 ? <span className={cell}>{value} phút</span> : dash);

/** Cột của lưới đơn vào trễ / ra sớm cho HR (sp_Ta_LateEarlyRequest_GetPaged, migration 0167). */
export function lateEarlyColumns(): Column<TaLateEarlyListItem>[] {
  return [
    {
      key: 'employee',
      header: 'Nhân viên',
      minWidth: '220px',
      accessorFn: (r) => `${r.employeeName ?? ''} ${r.employeeCode}`.trim(),
      render: (r) => <EmployeeNameTag employeeId={r.employeeId} name={r.employeeName ?? r.employeeCode} code={r.employeeCode} nameClassName="text-sm" />,
    },
    {
      key: 'fromDate',
      header: 'Áp dụng',
      width: '200px',
      accessorFn: (r) => formatLateEarlyRange(r),
      render: (r) => (
        <span className={cell} title={`${r.dayCount} ngày`}>
          {formatLateEarlyRange(r)}
        </span>
      ),
    },
    {
      key: 'lateInMinutes',
      header: 'Vào trễ',
      width: '100px',
      accessorFn: (r) => r.lateInMinutes,
      render: (r) => minutesCell(r.lateInMinutes),
    },
    {
      key: 'earlyOutMinutes',
      header: 'Ra sớm',
      width: '100px',
      accessorFn: (r) => r.earlyOutMinutes,
      render: (r) => minutesCell(r.earlyOutMinutes),
    },
    {
      key: 'reasonType',
      header: 'Lý do',
      width: '150px',
      sortable: false,
      accessorFn: (r) => LATE_EARLY_REASON_TYPE_LABELS[r.reasonType] ?? r.reasonType,
      render: (r) => <LateEarlyReasonBadge value={r.reasonType} />,
    },
    statusColumn<TaLateEarlyListItem>(),
    handlerColumn<TaLateEarlyListItem>(),
    textColumn<TaLateEarlyListItem>('reason', 'Ghi chú', (r) => r.reason),
    submittedColumn<TaLateEarlyListItem>(),
  ];
}
