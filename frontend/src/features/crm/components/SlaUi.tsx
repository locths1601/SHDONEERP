import React from 'react';
import { AlarmClock, CalendarClock, RefreshCcw, TriangleAlert } from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { cn } from '@/lib/utils';
import { formatDateTimeVi } from '../crmHelpers';
import { formatMinutesVi, getLeadSlaStateMeta, shouldShowSlaStrip, slaChipView, slaElapsedPercent, slaProgressTone, type SlaRowLike } from '../slaHelpers';
import { useLeadSla } from '../slaHooks';

const BAR_TONE: Record<string, string> = {
  success: 'bg-emerald-500',
  info: 'bg-sky-500',
  warning: 'bg-amber-500',
  danger: 'bg-rose-500',
  neutral: 'bg-slate-400',
  purple: 'bg-violet-500',
};

/** Chip SLA trên lưới lead — đếm ngược theo giờ đồng hồ tới hạn phản hồi lần đầu. */
export const LeadSlaChip: React.FC<{ row: SlaRowLike; now: number }> = ({ row, now }) => {
  const v = slaChipView(row, now);
  if (v.kind === 'none') return <span className="text-slate-400">—</span>;
  return (
    <span title={`${v.title}${row.slaDeadlineUtc ? ` — hạn ${formatDateTimeVi(row.slaDeadlineUtc)}` : ''}`} className="inline-flex tabular-nums whitespace-nowrap">
      <StatusBadge status={v.kind === 'breached' ? 'Overdue' : 'Running'} label={v.label} tone={v.tone} size="sm" />
    </span>
  );
};

/** Huy hiệu "Mới tương tác lại" — khách gửi lại form khi lead đang mở. */
export const ReinteractedBadge: React.FC<{ at?: string | null }> = ({ at }) =>
  at ? (
    <span
      title={`Khách vừa tương tác lại lúc ${formatDateTimeVi(at)}`}
      className="inline-flex items-center gap-1 h-5 px-1.5 rounded border border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/40 text-[11px] font-semibold text-violet-700 dark:text-violet-300 whitespace-nowrap"
    >
      <RefreshCcw className="w-3 h-3" /> Mới tương tác lại
    </span>
  ) : null;

/**
 * Dải SLA trên trang lead: trạng thái, hạn (giờ máy người xem), phút làm việc còn lại, tiến độ, số lần vi phạm, lịch áp dụng.
 * Ẩn khi lead không chạy SLA (state None) hoặc khi không tải được (không chặn trang lead).
 */
export const LeadSlaStrip: React.FC<{ leadId: string }> = ({ leadId }) => {
  const { data: sla } = useLeadSla(leadId);
  if (!sla || !shouldShowSlaStrip(sla)) return null;
  const meta = getLeadSlaStateMeta(sla.state);
  const elapsed = slaElapsedPercent(sla);
  const tone = slaProgressTone(sla.state, elapsed);
  const breached = sla.state === 'Breached';
  return (
    <section
      data-tour="crm-lead-sla"
      aria-label="SLA phản hồi lần đầu"
      className={cn(
        'flex items-center gap-x-3 gap-y-1.5 flex-wrap rounded-md border px-3 py-2 short:py-1.5 text-xs min-w-0',
        breached
          ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30'
          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
      )}
    >
      <span className="inline-flex items-center gap-1.5 shrink-0 font-medium text-slate-700 dark:text-slate-200">
        {breached ? <TriangleAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" /> : <AlarmClock className="w-4 h-4 text-sky-600 dark:text-sky-400" />}
        SLA
      </span>
      <StatusBadge status={sla.state} label={meta.label} tone={meta.tone} size="sm" />
      <span className="text-slate-600 dark:text-slate-300 whitespace-nowrap">
        Hạn <span className="tabular-nums font-medium text-slate-800 dark:text-slate-100">{formatDateTimeVi(sla.slaDeadlineUtc)}</span>
      </span>
      {sla.state === 'Running' && (
        <span className="text-slate-600 dark:text-slate-300 whitespace-nowrap" title="Tính theo giờ làm việc của lịch áp dụng">
          Còn <span className="tabular-nums font-medium text-slate-800 dark:text-slate-100">{formatMinutesVi(sla.remainingWorkingMinutes)}</span>
          {sla.totalWorkingMinutes ? <span className="text-slate-400"> / {formatMinutesVi(sla.totalWorkingMinutes)} làm việc</span> : null}
        </span>
      )}
      {sla.state === 'Met' && sla.firstContactedAtUtc && (
        <span className="text-slate-600 dark:text-slate-300 whitespace-nowrap">
          Liên hệ lúc <span className="tabular-nums">{formatDateTimeVi(sla.firstContactedAtUtc)}</span>
        </span>
      )}
      {elapsed != null && (
        <div
          className="h-1.5 w-24 sm:w-32 shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
          role="progressbar"
          aria-label="Thời gian làm việc đã dùng"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={elapsed}
          title={`Đã dùng ${elapsed}% thời gian làm việc`}
        >
          <div className={cn('h-full rounded-full', BAR_TONE[tone])} style={{ width: `${elapsed}%` }} />
        </div>
      )}
      {sla.violationCount > 0 && (
        <span className="text-rose-700 dark:text-rose-300 whitespace-nowrap tabular-nums" title="Số lần lead này vi phạm SLA (mọi lần giao)">
          {sla.violationCount} lần vi phạm
        </span>
      )}
      {/* Mã lịch làm việc là mã kỹ thuật — chỉ hiện qua icon + tooltip (Rule 25 mục 6). */}
      {sla.calendarCode && (
        <span
          className="relative ml-auto inline-flex items-center text-slate-400 shrink-0"
          title={`Lịch làm việc ${sla.calendarCode}${sla.timeZoneId ? ` · múi giờ ${sla.timeZoneId}` : ''}`}
        >
          <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden />
          <span className="sr-only">Lịch làm việc {sla.calendarCode}</span>
        </span>
      )}
    </section>
  );
};
