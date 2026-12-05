import type { Column } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { formatUtcDateTime } from '@/lib/utils';
import { REQUEST_STATUS_LABELS } from '../constants';
import type { TaLeaveRequestListItem } from '../types';
import { formatLeaveRange, formatLeaveTotal } from '../utils/leave';
import { RequestStatusBadge } from './RequestStatusBadge';

const dash = <span className="text-xs text-slate-400 dark:text-slate-500">—</span>;

/** Ai đang giữ đơn / đã quyết định: người duyệt được giao (đơn chờ), người quyết định (đơn đã xử lý). */
const handlerOf = (r: TaLeaveRequestListItem): { userId: string | null; name: string } | null => {
  if (r.status === 'Submitted') return { userId: r.approverUserId, name: r.approverUserId ? (r.approverName ?? 'Quản lý trực tiếp') : 'Phòng Nhân sự' };
  if (r.decidedByUserId) return { userId: r.decidedByUserId, name: r.decidedByName ?? 'Tài khoản' };
  return null;
};

/** Cột của lưới đơn nghỉ — dùng chung cho "đơn của tôi" và danh sách của HR (thêm cột nhân viên). */
export function leaveRequestColumns({ withEmployee }: { withEmployee: boolean }): Column<TaLeaveRequestListItem>[] {
  const columns: Column<TaLeaveRequestListItem>[] = [
    {
      key: 'leaveType',
      header: 'Loại nghỉ',
      minWidth: '170px',
      accessorFn: (r) => `${r.leaveTypeCode} ${r.leaveTypeName}`,
      render: (r) => (
        <span className="truncate text-xs text-slate-700 dark:text-slate-200" title={r.leaveTypeName}>
          <span className="font-mono font-semibold">{r.leaveTypeCode}</span> — {r.leaveTypeName}
        </span>
      ),
    },
    {
      key: 'fromDate',
      header: 'Thời gian nghỉ',
      width: '210px',
      accessorFn: (r) => formatLeaveRange(r),
      render: (r) => <span className="whitespace-nowrap text-xs tabular-nums text-slate-700 dark:text-slate-200">{formatLeaveRange(r)}</span>,
    },
    {
      key: 'totalDays',
      header: 'Tổng nghỉ',
      width: '110px',
      align: 'right',
      accessorFn: (r) => formatLeaveTotal(r.totalDays, r.totalMinutes, r.unit),
      render: (r) => (
        <span className="whitespace-nowrap text-xs tabular-nums text-slate-700 dark:text-slate-200" title={`${r.totalMinutes} phút`}>
          {formatLeaveTotal(r.totalDays, r.totalMinutes, r.unit)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '120px',
      accessorFn: (r) => REQUEST_STATUS_LABELS[r.status] ?? r.status,
      render: (r) => <RequestStatusBadge status={r.status} />,
    },
    {
      key: 'handler',
      header: 'Người duyệt',
      sortable: false,
      minWidth: '170px',
      accessorFn: (r) => handlerOf(r)?.name ?? '',
      render: (r) => {
        const handler = handlerOf(r);
        if (!handler) return dash;
        return handler.userId ? (
          <EmployeeNameTag userId={handler.userId} name={handler.name} nameClassName="text-xs font-medium" />
        ) : (
          <span className="text-xs text-slate-700 dark:text-slate-200">{handler.name}</span>
        );
      },
    },
    {
      key: 'reason',
      header: 'Lý do',
      sortable: false,
      minWidth: '160px',
      accessorFn: (r) => r.reason ?? '',
      render: (r) => (r.reason ? <span className="line-clamp-1 text-xs text-slate-600 dark:text-slate-300" title={r.reason}>{r.reason}</span> : dash),
    },
    {
      key: 'submittedAt',
      header: 'Gửi lúc',
      width: '150px',
      accessorFn: (r) => (r.submittedAtUtc ? formatUtcDateTime(r.submittedAtUtc) : ''),
      render: (r) => (r.submittedAtUtc ? <span className="whitespace-nowrap text-xs tabular-nums text-slate-600 dark:text-slate-300">{formatUtcDateTime(r.submittedAtUtc)}</span> : dash),
    },
  ];

  if (!withEmployee) return columns;
  return [
    {
      key: 'employee',
      header: 'Nhân viên',
      minWidth: '220px',
      accessorFn: (r) => `${r.employeeName ?? ''} ${r.employeeCode}`.trim(),
      render: (r) => <EmployeeNameTag employeeId={r.employeeId} name={r.employeeName ?? r.employeeCode} code={r.employeeCode} nameClassName="text-sm" />,
    },
    ...columns,
  ];
}
