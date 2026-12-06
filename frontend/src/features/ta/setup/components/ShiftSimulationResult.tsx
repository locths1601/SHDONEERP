import React from 'react';
import { CollapsibleCard, StatusBadge } from '@/components/common';
import type { StatusTone } from '@/components/common/StatusBadge';
import { cn } from '@/lib/utils';
import { formatNumberVi } from '../../shared';
import type { TaShiftSimulationResult, TaSimDay, TaSimOtRow } from '../types';
import { formatSimMinutes } from '../utils/simulationForm';

/**
 * Kết quả giả lập một ngày: các chỉ số mà bảng công sẽ ghi (Rule 25 mục 6 — mỗi ô một nhãn chính + tối đa một dòng phụ
 * là dữ liệu; giải thích nằm ở tooltip của nhãn; số 0 làm mờ, không thêm câu) + "Diễn giải" thu gọn mặc định.
 */

// Nhãn / tông trạng thái tính công: cùng bộ với khu vực Bảng công (timecard/constants.ts). Không import `../../timecard`
// vì khu vực đó gián tiếp import lại `setup` (vòng import).
const STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  NoSchedule: { label: 'Chưa có lịch', tone: 'warning' },
  InvalidPeriodBalance: { label: 'Lệch cân đối công', tone: 'danger' },
  MissingIn: { label: 'Thiếu giờ vào', tone: 'danger' },
  MissingOut: { label: 'Thiếu giờ ra', tone: 'danger' },
  NeedsExplanation: { label: 'Cần giải trình', tone: 'warning' },
  Exempt: { label: 'Miễn chấm công', tone: 'info' },
};

const SEGMENT_LABELS: Record<string, string> = {
  Working: 'Làm việc',
  Break: 'Nghỉ giữa ca',
  Leave: 'Nghỉ phép',
  Mission: 'Công tác',
  Absent: 'Vắng',
  Outside: 'Ngoài ca',
};

const LEAVE_PAY_LABELS: Record<string, string> = { Paid: 'có lương', Unpaid: 'không lương', SocialInsurance: 'BHXH' };

const CARD_FORMAT = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
const formatCard = (v: number) => CARD_FORMAT.format(v);

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/;

/** Thời điểm trên ngày công danh nghĩa → "06:02", khác ngày → "06:02 (+1)". */
export function formatSimTime(value: string | null | undefined, workDate: string): string {
  const at = LOCAL_DATE_TIME.exec(value ?? '');
  if (!at) return '';
  const base = /^(\d{4})-(\d{2})-(\d{2})/.exec(workDate);
  const time = `${at[4]}:${at[5]}`;
  if (!base) return time;
  const diff = Math.round(
    (Date.UTC(+at[1], +at[2] - 1, +at[3]) - Date.UTC(+base[1], +base[2] - 1, +base[3])) / 86_400_000
  );
  return diff === 0 ? time : `${time} (${diff > 0 ? '+' : ''}${diff})`;
}

interface MetricProps {
  testId: string;
  label: string;
  /** Giải thích chỉ số — chỉ ở tooltip của nhãn. */
  hint: string;
  value: React.ReactNode;
  zero: boolean;
  /** Một dòng phụ là dữ liệu (không hiện khi rỗng). */
  sub?: React.ReactNode;
  subTitle?: string;
}

function Metric({ testId, label, hint, value, zero, sub, subTitle }: MetricProps) {
  return (
    <div
      data-testid={testId}
      data-zero={zero ? 'true' : undefined}
      className="min-w-0 rounded-md border border-slate-200 bg-white px-3 py-2 short:py-1.5 dark:border-slate-700 dark:bg-slate-800/60"
    >
      <span className="block cursor-help break-words text-xs font-medium text-slate-600 line-clamp-2 dark:text-slate-300" title={hint}>
        {label}
      </span>
      <div
        className={cn(
          'text-base font-semibold tabular-nums short:text-sm',
          zero ? 'text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-slate-100'
        )}
      >
        {value}
      </div>
      {sub && (
        <p data-testid="sim-metric-sub" className="truncate text-xs text-slate-500 dark:text-slate-400" title={subTitle}>
          {sub}
        </p>
      )}
    </div>
  );
}

const minutesMetric = (testId: string, label: string, hint: string, minutes: number, sub?: string) => (
  <Metric testId={testId} label={label} hint={hint} value={formatSimMinutes(minutes)} zero={minutes <= 0} sub={minutes > 0 ? sub : undefined} />
);

/** Thành phần công khác 0: "làm việc 0,5 · phép có lương 0,5". */
const cardParts = (d: TaSimDay): string =>
  (
    [
      ['làm việc', d.workingCardCount],
      ['phép có lương', d.leavePaidCardCount],
      ['không lương', d.leaveUnpaidCardCount],
      ['BHXH', d.leaveSocialInsuranceCardCount],
      ['công tác', d.missionCardCount],
      ['công lễ', d.holidayCardCount],
    ] as [string, number][]
  )
    .filter(([, v]) => v > 0)
    .map(([k, v]) => `${k} ${formatCard(v)}`)
    .join(' · ');

/** Phút OT đã duyệt theo từng mức hệ số, tăng dần. */
const otByRate = (rows: TaSimOtRow[]) => {
  const map = new Map<number | null, number>();
  rows.forEach((r) => map.set(r.ratePercent ?? null, (map.get(r.ratePercent ?? null) ?? 0) + r.approvedMinutes));
  return [...map.entries()]
    .filter(([, m]) => m > 0)
    .sort(([a], [b]) => (a ?? Number.MAX_VALUE) - (b ?? Number.MAX_VALUE))
    .map(([rate, minutes]) => ({ rate, minutes }));
};

const rateLabel = (rate: number | null) => (rate === null ? 'OT (chưa có hệ số)' : `OT ${formatNumberVi(rate)} %`);

export const ShiftSimulationResult: React.FC<{ result: TaShiftSimulationResult; isRefreshing?: boolean }> = ({ result, isRefreshing }) => {
  const d = result.day;
  const workDate = d.workDate;
  const status = d.calculationStatus ? STATUS_META[d.calculationStatus] ?? { label: d.calculationStatus, tone: 'neutral' as StatusTone } : null;
  const parts = cardParts(d);
  const ot = otByRate(result.otRows);
  const otTotal = ot.reduce((s, x) => s + x.minutes, 0);
  const firstIn = formatSimTime(d.firstIn, workDate);
  const lastOut = formatSimTime(d.lastOut, workDate);
  const lateSub = d.realLateMinutes !== d.calculatedLateMinutes ? `thực tế ${formatSimMinutes(d.realLateMinutes)}` : undefined;
  const earlySub = d.realEarlyMinutes !== d.calculatedEarlyMinutes ? `thực tế ${formatSimMinutes(d.realEarlyMinutes)}` : undefined;

  return (
    <section
      data-testid="sim-result"
      aria-label="Kết quả giả lập"
      aria-busy={isRefreshing || undefined}
      className={cn('space-y-3 transition-opacity', isRefreshing && 'opacity-60')}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span title="Trạng thái tính công của ngày giả lập">
          <StatusBadge status={d.calculationStatus || 'Normal'} label={status?.label ?? 'Bình thường'} tone={status?.tone ?? 'success'} />
        </span>
        {d.holidayName && <StatusBadge status="Holiday" label={d.holidayName} tone="danger" size="sm" />}
        {d.hasOutOfZoneLog && <StatusBadge status="OutOfZone" label="Có log ngoài vị trí" tone="warning" size="sm" />}
        {d.hasOverlapConflict && <StatusBadge status="Overlap" label="Đơn chồng lấn" tone="warning" size="sm" />}
        {(firstIn || lastOut) && (
          <span data-testid="sim-in-out" className="font-mono text-xs text-slate-600 dark:text-slate-300" title="Giờ vào → giờ ra bộ tính công đã ghép">
            {firstIn || '—'} → {lastOut || '—'}
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        <Metric
          testId="sim-metric-card"
          label="Công ghi nhận"
          hint={`Công bảng công ghi cho ngày này (công chuẩn của ca: ${formatCard(d.shiftCardCount)}).`}
          value={formatCard(d.recognizedCardCount)}
          zero={d.recognizedCardCount <= 0}
          sub={parts || undefined}
          subTitle={parts}
        />
        {minutesMetric(
          'sim-metric-working',
          'Giờ làm',
          `Phút làm việc tính công (giờ chuẩn của ca: ${formatSimMinutes(d.requiredMinutes)}).`,
          d.workingMinutes
        )}
        {minutesMetric('sim-metric-late', 'Đi muộn', 'Phút đi muộn bị tính sau khi trừ phần cho phép và đơn trễ đã duyệt.', d.calculatedLateMinutes, lateSub)}
        {minutesMetric('sim-metric-early', 'Về sớm', 'Phút về sớm bị tính sau khi trừ phần cho phép và đơn sớm đã duyệt.', d.calculatedEarlyMinutes, earlySub)}
        {minutesMetric('sim-metric-night', 'Giờ đêm', 'Phút làm việc rơi vào khung giờ đêm của pháp nhân.', d.nightMinutes)}
        {minutesMetric('sim-metric-paid-leave', 'Nghỉ có lương', 'Phút nghỉ phép có lương nằm trong khoảng làm việc của ca.', d.paidLeaveMinutes)}
        {minutesMetric('sim-metric-unpaid-leave', 'Nghỉ không lương', 'Phút nghỉ không lương nằm trong khoảng làm việc của ca.', d.unpaidLeaveMinutes)}
        {minutesMetric('sim-metric-si-leave', 'Nghỉ BHXH', 'Phút nghỉ hưởng BHXH nằm trong khoảng làm việc của ca.', d.socialInsuranceLeaveMinutes)}
        {minutesMetric('sim-metric-mission', 'Công tác', 'Phút công tác nằm trong khoảng làm việc của ca.', d.missionMinutes)}
        {minutesMetric('sim-metric-absent', 'Vắng', 'Phút trong khoảng bắt buộc không có log, phép hay công tác.', d.absentMinutes)}
        <Metric
          testId="sim-metric-ot"
          label="OT"
          hint="Phút OT được duyệt, chia theo mức hệ số của bộ hệ số OT."
          value={formatSimMinutes(otTotal)}
          zero={otTotal <= 0}
          sub={
            ot.length > 0 ? (
              <>
                {ot.map((x, i) => (
                  <React.Fragment key={x.rate ?? 'none'}>
                    {i > 0 && ' · '}
                    <span>{`${rateLabel(x.rate)}: ${formatSimMinutes(x.minutes)}`}</span>
                  </React.Fragment>
                ))}
              </>
            ) : undefined
          }
          subTitle={ot.map((x) => `${rateLabel(x.rate)}: ${formatSimMinutes(x.minutes)}`).join(' · ')}
        />
        <Metric
          testId="sim-metric-compoff"
          label="Nghỉ bù"
          hint="Phút được cộng vào sổ nghỉ bù: phút OT chọn nghỉ bù × hệ số, làm tròn theo từng đơn."
          value={result.compOffCreditMinutes > 0 ? `+${formatSimMinutes(result.compOffCreditMinutes)}` : '0'}
          zero={result.compOffCreditMinutes <= 0}
        />
      </div>

      <CollapsibleCard title="Diễn giải" defaultOpen={false}>
        <div className="space-y-3 p-3">
          {d.debugNote && (
            <p className="text-xs text-slate-600 dark:text-slate-300" title="Ghi chú của bộ tính công">
              <span className="font-mono">{d.debugNote}</span>
            </p>
          )}
          <div className="overflow-x-auto">
            <table data-testid="sim-periods" className="w-full min-w-[560px] text-xs">
              <caption className="pb-1 text-left font-semibold text-slate-700 dark:text-slate-200">Khung giờ của ca</caption>
              <thead className="text-left text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-1 pr-2 font-medium">#</th>
                  <th className="py-1 pr-2 font-medium">Khung giờ</th>
                  <th className="py-1 pr-2 font-medium">Loại</th>
                  <th className="py-1 pr-2 text-right font-medium">Làm</th>
                  <th className="py-1 pr-2 text-right font-medium">Phép</th>
                  <th className="py-1 pr-2 text-right font-medium">Công tác</th>
                  <th className="py-1 pr-2 text-right font-medium">Vắng</th>
                  <th className="py-1 pr-2 text-right font-medium">Muộn / sớm</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800">
                {result.periods.map((p) => (
                  <tr key={p.periodSeq}>
                    <td className="py-1 pr-2">{p.periodSeq}</td>
                    <td className="py-1 pr-2 font-mono">{`${formatSimTime(p.pStart, workDate)} – ${formatSimTime(p.pEnd, workDate)}`}</td>
                    <td className="py-1 pr-2">{p.isWorking ? (p.otIndex > 0 ? `OT mức ${p.otIndex}` : 'Làm việc') : 'Nghỉ giữa ca'}</td>
                    <td className="py-1 pr-2 text-right">{formatSimMinutes(p.workMinutes)}</td>
                    <td className="py-1 pr-2 text-right">{formatSimMinutes(p.paidMinutes + p.siMinutes + p.unpaidMinutes)}</td>
                    <td className="py-1 pr-2 text-right">{formatSimMinutes(p.missionMinutes)}</td>
                    <td className="py-1 pr-2 text-right">{formatSimMinutes(p.absentMinutes)}</td>
                    <td className="py-1 pr-2 text-right">{`${formatSimMinutes(p.lateMinutes)} / ${formatSimMinutes(p.earlyMinutes)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto">
            <table data-testid="sim-segments" className="w-full min-w-[480px] text-xs">
              <caption className="pb-1 text-left font-semibold text-slate-700 dark:text-slate-200">Đoạn thời gian</caption>
              <thead className="text-left text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-1 pr-2 font-medium">Khung</th>
                  <th className="py-1 pr-2 font-medium">Từ – đến</th>
                  <th className="py-1 pr-2 font-medium">Loại</th>
                  <th className="py-1 pr-2 text-right font-medium">Phút</th>
                  <th className="py-1 pr-2 text-right font-medium">Đêm</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800">
                {result.segments.map((s, i) => (
                  <tr key={`${s.periodSeq}-${s.segStart}-${i}`}>
                    <td className="py-1 pr-2">{s.periodSeq}</td>
                    <td className="py-1 pr-2 font-mono">{`${formatSimTime(s.segStart, workDate)} – ${formatSimTime(s.segEnd, workDate)}`}</td>
                    <td className="py-1 pr-2">
                      {SEGMENT_LABELS[s.segType ?? ''] ?? s.segType ?? ''}
                      {s.leavePay ? ` (${LEAVE_PAY_LABELS[s.leavePay] ?? s.leavePay})` : ''}
                      {s.hasOt ? ' · OT' : ''}
                    </td>
                    <td className="py-1 pr-2 text-right">{s.segMinutes}</td>
                    <td className="py-1 pr-2 text-right">{s.nightMinutes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </CollapsibleCard>
    </section>
  );
};
