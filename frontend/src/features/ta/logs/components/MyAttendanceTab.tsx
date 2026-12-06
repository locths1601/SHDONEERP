import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CalendarClock, ChevronLeft, ChevronRight, Fingerprint, RefreshCw } from 'lucide-react';
import { Button, CustomSelect, StatusBadge } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { ExplainDayLink } from '../../requests';
import { ISO_WEEKDAYS, DAY_TYPE_LABELS, buildMonthOptions, formatDateVi, formatNumberVi, formatOffsetRange, isoDayOfWeek, shiftMonth } from '../../shared';
import { CalculationStatusBadge } from '../../timecard';
import { LOG_SOURCE_LABELS } from '../constants';
import { useMyAttendance, useWebCheckIn } from '../hooks/useTaLogs';
import type { MyTaAttendanceDay, MyTaAttendanceLog } from '../types';
import {
  NO_EMPLOYEE_REASON,
  buildMyAttendanceRows,
  canOfferExplanation,
  checkInAvailability,
  logClock,
  myAttendanceQuery,
  readMyAttendanceMonth,
  type MyAttendanceRow,
} from '../utils/myAttendance';

/** "HC · 08:00 – 17:30" / "Ngày nghỉ tuần" / "Ngày lễ · Quốc khánh" / "Chưa có lịch". */
function scheduleText(day: MyTaAttendanceDay): string {
  if (day.dayType === 'Holiday') return [DAY_TYPE_LABELS.Holiday, day.holidayName].filter(Boolean).join(' · ');
  if (day.shiftCode) return [day.shiftCode, formatOffsetRange(day.startOffsetMinutes, day.endOffsetMinutes)].filter(Boolean).join(' · ');
  if (day.dayType === 'Weekend') return DAY_TYPE_LABELS.Weekend;
  return day.hasEmployment ? 'Chưa có lịch' : 'Ngoài thời gian làm việc';
}

function logTitle(log: MyTaAttendanceLog): string {
  const parts = [`${logClock(log.logTime)} — ${LOG_SOURCE_LABELS[log.source] ?? log.source}`];
  if (log.deviceName) parts.push(`máy "${log.deviceName}"`);
  if (log.isOutOfZone) parts.push('ngoài vị trí chấm công');
  if (log.status === 'Voided') parts.push(`Đã hủy${log.voidReason ? `: ${log.voidReason}` : ''}`);
  return parts.join(' · ');
}

/** Giờ của các log trong ngày; log đã hủy gạch ngang, log ngoài vị trí tô hổ phách — chi tiết ở tooltip. */
function LogTimes({ logs }: { logs: MyTaAttendanceLog[] }) {
  if (logs.length === 0) return <span className="text-xs text-slate-400 dark:text-slate-500">—</span>;
  return (
    <span className="flex min-w-0 items-center gap-1 overflow-hidden">
      {logs.map((log) => (
        <span
          key={log.id}
          title={logTitle(log)}
          className={[
            'shrink-0 rounded px-1 font-mono text-xs tabular-nums',
            log.status === 'Voided'
              ? 'text-slate-400 line-through dark:text-slate-500'
              : log.isOutOfZone
                ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100',
          ].join(' ')}
        >
          {logClock(log.logTime)}
        </span>
      ))}
    </span>
  );
}

const muted = 'text-xs text-slate-400 dark:text-slate-500';

const COLUMNS: Column<MyAttendanceRow>[] = [
  {
    key: 'day',
    header: 'Ngày & ca',
    minWidth: '220px',
    sortable: false,
    accessorFn: (r) => r.id,
    render: (r) => {
      const weekday = ISO_WEEKDAYS[isoDayOfWeek(r.id) - 1]?.short ?? '';
      const schedule = scheduleText(r.day);
      return (
        <span data-testid={`ta-my-day-${r.id}`} className="flex min-w-0 items-center gap-1.5" title={`${formatDateVi(r.id)} · ${schedule}`}>
          <span className="shrink-0 text-sm font-medium tabular-nums text-slate-800 dark:text-slate-100">
            {weekday} {formatDateVi(r.id).slice(0, 5)}
          </span>
          {r.isToday && <StatusBadge status="Today" label="Hôm nay" tone="info" size="sm" />}
          <span className={`min-w-0 truncate text-xs ${r.day.dayType === 'Holiday' ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>
            {schedule}
          </span>
        </span>
      );
    },
  },
  {
    key: 'logs',
    header: 'Log chấm công',
    minWidth: '180px',
    sortable: false,
    accessorFn: (r) => r.logs.map((l) => logClock(l.logTime)).join(' '),
    render: (r) => (
      <span data-testid={`ta-my-logs-${r.id}`} className="block min-w-0">
        <LogTimes logs={r.logs} />
      </span>
    ),
  },
  {
    key: 'inOut',
    header: 'Vào – Ra',
    width: '120px',
    sortable: false,
    accessorFn: (r) => `${logClock(r.day.firstIn)} ${logClock(r.day.lastOut)}`,
    render: (r) =>
      r.day.isCalculated && (r.day.firstIn || r.day.lastOut) ? (
        <span className="font-mono text-xs tabular-nums text-slate-700 dark:text-slate-200">
          {logClock(r.day.firstIn) || '--:--'} – {logClock(r.day.lastOut) || '--:--'}
        </span>
      ) : (
        <span className={muted}>—</span>
      ),
  },
  {
    key: 'card',
    header: 'Công',
    width: '80px',
    align: 'right',
    sortable: false,
    accessorFn: (r) => r.day.recognizedCardCount ?? 0,
    render: (r) => (
      <span data-testid={`ta-my-card-${r.id}`} className="text-sm tabular-nums text-slate-800 dark:text-slate-100" title="Công được hưởng của ngày (đã gồm sửa tay của HR nếu có)">
        {r.day.isCalculated ? formatNumberVi(r.day.recognizedCardCount ?? 0) : <span className={muted}>—</span>}
      </span>
    ),
  },
  {
    key: 'late',
    header: 'Trễ / Sớm',
    width: '120px',
    sortable: false,
    accessorFn: (r) => (r.day.lateMinutes ?? 0) + (r.day.earlyMinutes ?? 0),
    render: (r) => {
      const parts = [
        r.day.lateMinutes ? `Trễ ${r.day.lateMinutes}'` : null,
        r.day.earlyMinutes ? `Sớm ${r.day.earlyMinutes}'` : null,
      ].filter(Boolean);
      return (
        <span data-testid={`ta-my-late-${r.id}`} className={parts.length ? 'text-xs text-amber-700 dark:text-amber-400' : muted} title="Số phút trễ / về sớm đã tính">
          {parts.length ? parts.join(' · ') : '—'}
        </span>
      );
    },
  },
  {
    key: 'status',
    header: 'Trạng thái công',
    width: '220px',
    sortable: false,
    accessorFn: (r) => r.day.calculationStatus ?? '',
    render: (r) => (
      <span data-testid={`ta-my-status-${r.id}`} className="flex min-w-0 items-center gap-1.5">
        {r.day.isCalculated ? (
          <CalculationStatusBadge status={r.day.calculationStatus} />
        ) : (
          <StatusBadge status={r.isFuture ? 'Upcoming' : 'NotCalculated'} label={r.isFuture ? 'Chưa tới' : 'Chưa tính'} tone="neutral" size="sm" />
        )}
        {/* Ngày của chính người đăng nhập (máy chủ lấy nhân viên từ tài khoản); liên kết tự ẩn khi ngày không cần giải trình. */}
        {canOfferExplanation(r) && <ExplainDayLink scope="me" workDate={r.id} calculationStatus={r.day.calculationStatus} className="shrink-0" />}
      </span>
    ),
  },
];

/**
 * Tab "Chấm công" của "Công của tôi": nút chấm công web + mỗi ngày của tháng một dòng (lịch, log, công đã tính). Tháng đang
 * xem nằm trên URL (`month=yyyy-MM`); bỏ trống = tháng hiện tại theo giờ của pháp nhân (máy chủ quyết định).
 */
export const MyAttendanceTab: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const requestedMonth = readMyAttendanceMonth(params.get('month'));
  const query = useMemo(() => myAttendanceQuery(requestedMonth), [requestedMonth]);
  const { data, isLoading, isFetching, isError, error, refetch } = useMyAttendance(query);
  const checkIn = useWebCheckIn();

  const month = requestedMonth ?? data?.fromDate.slice(0, 7) ?? null;
  const currentMonth = data?.today.slice(0, 7) ?? null;
  const setMonth = (next: string) => {
    const copy = new URLSearchParams(params);
    if (next === currentMonth) copy.delete('month');
    else copy.set('month', next);
    setParams(copy, { replace: true });
  };
  const monthOptions = useMemo(() => (month ? buildMonthOptions(month) : []), [month]);

  const rows = useMemo(() => buildMyAttendanceRows(data), [data]);
  const availability = checkInAvailability(data);
  const blocked = Boolean(data) && !availability.allowed;
  const todayRow = rows.find((r) => r.isToday);
  const todayLogs = data ? data.logs.filter((l) => l.logTime.startsWith(data.today) && l.status === 'Active') : [];
  const lastToday = todayLogs[todayLogs.length - 1];

  const todaySummary = data && (
    <span
      data-testid="ta-my-today"
      className="hidden min-w-0 items-center gap-1.5 truncate text-xs text-slate-600 dark:text-slate-300 sm:flex"
      title={availability.reason ?? undefined}
    >
      <CalendarClock className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
      <span className="shrink-0 font-medium text-slate-800 dark:text-slate-100">Hôm nay</span>
      {todayRow && <span className="truncate">{scheduleText(todayRow.day)}</span>}
      <span className="shrink-0 text-slate-400">·</span>
      <span className="truncate">
        {lastToday ? `Đã chấm ${todayLogs.length} lần, gần nhất ${logClock(lastToday.logTime)}` : 'Chưa chấm công'}
      </span>
      {availability.reason && <span className="truncate text-amber-700 dark:text-amber-400">· {availability.reason}</span>}
    </span>
  );

  return (
    <DataGrid
      columns={COLUMNS}
      data={rows}
      rowKey={(r) => r.id}
      rowHighlight={(r) => (r.isToday ? { className: 'bg-sky-50/70 dark:bg-sky-950/30' } : null)}
      isLoading={isLoading}
      isError={isError}
      error={error}
      onRetry={() => refetch()}
      errorTitle="Không tải được công của bạn"
      density="compact"
      stickyHeader
      gridStorageKey="ta-my-attendance"
      hideToolbarSearch
      toolbarExtraLeft={
        <div className="flex min-w-0 items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="w-8 shrink-0 px-0"
            title="Tháng trước"
            aria-label="Tháng trước"
            disabled={!month}
            onClick={() => month && setMonth(shiftMonth(month, -1))}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <div className="w-32 shrink-0 sm:w-36">
            <CustomSelect
              options={monthOptions}
              value={month ?? ''}
              onChange={(next) => next && setMonth(String(next))}
              isClearable={false}
              size="sm"
              ariaLabel="Tháng đang xem"
              title="Tháng đang xem"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            className="w-8 shrink-0 px-0"
            title="Tháng sau"
            aria-label="Tháng sau"
            disabled={!month}
            onClick={() => month && setMonth(shiftMonth(month, 1))}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
          {todaySummary}
        </div>
      }
      toolbarExtraRight={
        <>
          <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới" aria-label="Làm mới công của tôi" onClick={() => refetch()}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
          {/* Không được chấm: nút vẫn bấm được để báo lý do (trên điện thoại không có tooltip), nhưng không gọi máy chủ. */}
          <Button
            size="sm"
            variant={blocked ? 'outline' : 'default'}
            className="shrink-0"
            aria-label="Chấm công ngay"
            aria-disabled={blocked || undefined}
            title={availability.reason ?? 'Ghi một lần chấm công lúc này (giờ máy chủ)'}
            disabled={!data || checkIn.isPending}
            onClick={() => (availability.reason ? toast.warning(availability.reason) : checkIn.mutate())}
          >
            <Fingerprint className="h-4 w-4 sm:mr-1.5" />
            <span className="hidden sm:inline">{checkIn.isPending ? 'Đang chấm…' : 'Chấm công'}</span>
          </Button>
        </>
      }
      emptyIcon={<CalendarClock className="h-6 w-6" />}
      emptyTitle={data && !data.employee ? 'Tài khoản chưa gắn với hồ sơ nhân sự' : 'Chưa có ngày nào trong tháng này'}
      emptyDescription={
        data && !data.employee
          ? `${NO_EMPLOYEE_REASON} Khi tài khoản được gắn, lịch làm việc, log và công của bạn sẽ hiện ở đây.`
          : 'Hãy chọn tháng khác.'
      }
      emptyAction={
        <Button size="sm" variant="outline" onClick={() => refetch()}>
          <RefreshCw className="mr-1.5 h-4 w-4" /> Làm mới
        </Button>
      }
    />
  );
};
