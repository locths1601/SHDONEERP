import type { Column } from '@/components/common';
import { StatusBadge } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { formatUtcDateTime } from '@/lib/utils';
import { EXPLANATION_MISSING_TYPE_LABELS, LATE_EARLY_REASON_TYPE_LABELS, MISSION_KIND_LABELS, OT_COMPENSATION_LABELS, REQUEST_STATUS_LABELS, REQUEST_TYPE_LABELS, REQUEST_TYPE_TONES } from '../constants';
import type { MyTaRequestListItem, TaLateEarlyReasonType, TaLeaveUnit, TaMissionKind, TaMissionRequestListItem, TaMissionUnit, TaExplanationMissingType, TaOtCompensation, TaRequestStatus } from '../types';
import { formatLeaveRange, formatLeaveTotal } from '../utils/leave';
import { formatMinutes, formatMissionCost, formatMissionRange, formatMissionTotal } from '../utils/mission';
import { formatOtRange } from '../utils/ot';
import { formatExplanationTimes } from '../utils/explanation';
import { formatLateEarlyMinutes, formatLateEarlyRange } from '../utils/lateEarly';
import { formatDateVi } from '../../shared';
import { RequestStatusBadge } from './RequestStatusBadge';

export const dash = <span className="text-xs text-slate-400 dark:text-slate-500">—</span>;
export const cell = 'whitespace-nowrap text-xs tabular-nums text-slate-700 dark:text-slate-200';

interface Handled {
  status: TaRequestStatus;
  approverUserId: string | null;
  approverName: string | null;
  decidedByUserId: string | null;
  decidedByName: string | null;
}

/** Ai đang giữ đơn / đã quyết định: người duyệt được giao (đơn chờ), người quyết định (đơn đã xử lý). */
const handlerOf = (r: Handled): { userId: string | null; name: string } | null => {
  if (r.status === 'Submitted') return { userId: r.approverUserId, name: r.approverUserId ? (r.approverName ?? 'Quản lý trực tiếp') : 'Phòng Nhân sự' };
  if (r.decidedByUserId) return { userId: r.decidedByUserId, name: r.decidedByName ?? 'Tài khoản' };
  return null;
};

export const handlerColumn = <T extends Handled>(): Column<T> => ({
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
});

export const statusColumn = <T extends { status: TaRequestStatus }>(): Column<T> => ({
  key: 'status',
  header: 'Trạng thái',
  width: '120px',
  accessorFn: (r) => REQUEST_STATUS_LABELS[r.status] ?? r.status,
  render: (r) => <RequestStatusBadge status={r.status} />,
});

export const submittedColumn = <T extends { submittedAtUtc: string | null }>(): Column<T> => ({
  key: 'submittedAt',
  header: 'Gửi lúc',
  width: '150px',
  accessorFn: (r) => (r.submittedAtUtc ? formatUtcDateTime(r.submittedAtUtc) : ''),
  render: (r) => (r.submittedAtUtc ? <span className="whitespace-nowrap text-xs tabular-nums text-slate-600 dark:text-slate-300">{formatUtcDateTime(r.submittedAtUtc)}</span> : dash),
});

export const textColumn = <T,>(key: string, header: string, value: (r: T) => string | null, minWidth = '160px'): Column<T> => ({
  key,
  header,
  sortable: false,
  minWidth,
  accessorFn: (r) => value(r) ?? '',
  render: (r) => {
    const text = value(r);
    return text ? <span className="line-clamp-1 text-xs text-slate-600 dark:text-slate-300" title={text}>{text}</span> : dash;
  },
});

/** Cột của lưới đơn công tác cho HR (sp_Ta_MissionRequest_GetPaged). */
export function missionRequestColumns(): Column<TaMissionRequestListItem>[] {
  return [
    {
      key: 'employee',
      header: 'Nhân viên',
      minWidth: '220px',
      accessorFn: (r) => `${r.employeeName ?? ''} ${r.employeeCode}`.trim(),
      render: (r) => <EmployeeNameTag employeeId={r.employeeId} name={r.employeeName ?? r.employeeCode} code={r.employeeCode} nameClassName="text-sm" />,
    },
    {
      key: 'missionKind',
      header: 'Loại',
      width: '170px',
      accessorFn: (r) => MISSION_KIND_LABELS[r.missionKind] ?? r.missionKind,
      render: (r) => <span className="whitespace-nowrap text-xs text-slate-700 dark:text-slate-200">{MISSION_KIND_LABELS[r.missionKind] ?? r.missionKind}</span>,
    },
    textColumn<TaMissionRequestListItem>('location', 'Địa điểm', (r) => [r.location, r.countryCode ? `(${r.countryCode})` : null].filter(Boolean).join(' ') || null, '180px'),
    {
      key: 'fromDate',
      header: 'Thời gian',
      width: '230px',
      accessorFn: (r) => formatMissionRange(r),
      render: (r) => <span className={cell}>{formatMissionRange(r)}</span>,
    },
    {
      key: 'totalMinutes',
      header: 'Tổng',
      width: '110px',
      align: 'right',
      accessorFn: (r) => formatMissionTotal(r.unit, r.totalMinutes, r.dayCount),
      render: (r) => <span className={cell} title={formatMinutes(r.totalMinutes)}>{formatMissionTotal(r.unit, r.totalMinutes, r.dayCount)}</span>,
    },
    {
      key: 'estimatedCost',
      header: 'Chi phí dự kiến',
      width: '150px',
      align: 'right',
      accessorFn: (r) => formatMissionCost(r.estimatedCost, r.currencyCode),
      render: (r) => (r.estimatedCost === null ? dash : <span className={cell}>{formatMissionCost(r.estimatedCost, r.currencyCode)}</span>),
    },
    statusColumn<TaMissionRequestListItem>(),
    handlerColumn<TaMissionRequestListItem>(),
    textColumn<TaMissionRequestListItem>('purpose', 'Mục đích', (r) => r.purpose),
    submittedColumn<TaMissionRequestListItem>(),
  ];
}

// ------------------------------------------------------------------ "Đơn của tôi": đơn nghỉ + công tác + làm thêm giờ chung một lưới

/**
 * Nội dung chính của một đơn: tên loại nghỉ, loại công tác kèm địa điểm, "Làm thêm giờ · hình thức" hoặc "Giải trình · phía
 * bị thiếu" (sp_Ta_Request_GetMine trả phía bị thiếu ở `title` / `unit` và giờ đề xuất ở `startAt` / `endAt`), hoặc "Vào trễ /
 * ra sớm · lý do" (mã lý do ở `title`, số phút ở `lateInMinutes` / `earlyOutMinutes`).
 */
export const myRequestTitle = (r: MyTaRequestListItem): string => {
  if (r.requestType === 'Mission') return [MISSION_KIND_LABELS[r.title as TaMissionKind] ?? r.title, r.place].filter(Boolean).join(' · ');
  if (r.requestType === 'Ot') return `Làm thêm giờ · ${OT_COMPENSATION_LABELS[r.title as TaOtCompensation] ?? r.title ?? ''}`;
  if (r.requestType === 'Explanation') return `Giải trình · ${EXPLANATION_MISSING_TYPE_LABELS[r.title as TaExplanationMissingType] ?? r.title ?? ''}`;
  if (r.requestType === 'LateEarly') return `Vào trễ / ra sớm · ${LATE_EARLY_REASON_TYPE_LABELS[r.title as TaLateEarlyReasonType] ?? r.title ?? ''}`;
  return r.title ?? '';
};

export const myRequestRange = (r: MyTaRequestListItem): string => {
  if (r.requestType === 'Mission')
    return formatMissionRange({ fromDate: r.fromDate, toDate: r.toDate, unit: r.unit as TaMissionUnit | null, startAt: r.startAt, endAt: r.endAt });
  if (r.requestType === 'Ot') return formatOtRange({ workDate: r.fromDate, mode: r.unit, startAt: r.startAt, endAt: r.endAt, requestedMinutes: r.totalMinutes });
  if (r.requestType === 'Explanation') {
    const times = formatExplanationTimes({ workDate: r.fromDate, missingType: r.unit ?? '', proposedIn: r.startAt, proposedOut: r.endAt });
    return [formatDateVi(r.fromDate), times].filter(Boolean).join(' · ');
  }
  if (r.requestType === 'LateEarly') return formatLateEarlyRange(r);
  return formatLeaveRange({ fromDate: r.fromDate, toDate: r.toDate, unit: r.unit as TaLeaveUnit | null, halfDaySession: r.halfDaySession });
};

export const myRequestTotal = (r: MyTaRequestListItem): string => {
  if (r.requestType === 'Mission') return formatMissionTotal(r.unit as TaMissionUnit | null, r.totalMinutes, r.dayCount);
  if (r.requestType === 'Ot') return formatMinutes(r.totalMinutes);
  // Đơn giải trình không có số giờ / số ngày.
  if (r.requestType === 'Explanation') return '—';
  // Đơn vào trễ / ra sớm: số phút được phép mỗi ngày.
  if (r.requestType === 'LateEarly') return formatLateEarlyMinutes(r) || '—';
  return formatLeaveTotal(r.totalDays, r.totalMinutes, r.unit as TaLeaveUnit | null);
};

/** Cột của lưới "Đơn của tôi" (sp_Ta_Request_GetMine). */
export function myRequestColumns(): Column<MyTaRequestListItem>[] {
  return [
    {
      key: 'requestType',
      header: 'Loại đơn',
      width: '130px',
      sortable: false,
      accessorFn: (r) => REQUEST_TYPE_LABELS[r.requestType] ?? r.requestType,
      render: (r) => <StatusBadge status={r.requestType} label={REQUEST_TYPE_LABELS[r.requestType] ?? r.requestType} tone={REQUEST_TYPE_TONES[r.requestType] ?? 'info'} size="sm" />,
    },
    textColumn<MyTaRequestListItem>('title', 'Nội dung', myRequestTitle, '200px'),
    {
      key: 'fromDate',
      header: 'Thời gian',
      width: '230px',
      sortable: false,
      accessorFn: myRequestRange,
      render: (r) => <span className={cell}>{myRequestRange(r)}</span>,
    },
    {
      key: 'total',
      header: 'Tổng',
      width: '110px',
      align: 'right',
      sortable: false,
      accessorFn: myRequestTotal,
      render: (r) => (
        <span className={`${cell} block truncate`} title={r.requestType === 'LateEarly' ? `${myRequestTotal(r)} mỗi ngày` : `${r.totalMinutes} phút`}>
          {myRequestTotal(r)}
        </span>
      ),
    },
    { ...statusColumn<MyTaRequestListItem>(), sortable: false },
    handlerColumn<MyTaRequestListItem>(),
    textColumn<MyTaRequestListItem>('reason', 'Lý do / mục đích', (r) => r.reason),
    { ...submittedColumn<MyTaRequestListItem>(), sortable: false },
  ];
}
