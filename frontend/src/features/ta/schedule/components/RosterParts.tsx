import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { asTaApiError } from '../../shared';
import { OT_COMPENSATION_LABELS } from '../../requests';
import { shiftColor, shortShiftLabel, type RosterLegendShift } from '../utils/roster';
import { ROSTER_KIND_LABELS, type RosterMode } from '../utils/rosterOverlay';
import type { TaRosterRequestType } from '../types';
import { RosterMarkerSwatch } from './RosterMarkers';

/** Nền gạch chéo của ô "không có quá trình công tác" — dùng chung cho ô lưới và chú giải (đọc được ở cả sáng lẫn tối). */
export const ROSTER_HATCH =
  'bg-[image:repeating-linear-gradient(135deg,transparent_0,transparent_4px,rgb(148_163_184_/_0.3)_4px,rgb(148_163_184_/_0.3)_5px)]';

/** Chip mã ca, màu ổn định theo mã (bảng màu ở `utils/roster.ts`). */
export function ShiftChip({ code, label, className, title }: { code: string; label?: string; className?: string; title?: string }) {
  return (
    <span
      title={title ?? (label && label !== code ? code : undefined)}
      className={cn(
        'inline-flex h-[18px] min-w-0 max-w-full items-center rounded border px-1 font-mono text-2xs font-semibold leading-none',
        shiftColor(code).chip,
        className
      )}
    >
      <span className="min-w-0 truncate">{label ?? code}</span>
    </span>
  );
}

const LEGEND_MARKS: LegendMark[] = [
  { key: 'off', label: 'Nghỉ', swatch: <span className="text-slate-400 dark:text-slate-500">Nghỉ</span> },
  {
    key: 'holiday',
    label: 'Ngày lễ',
    swatch: <span className="inline-block h-3 w-4 rounded-sm border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/60" />,
  },
  {
    key: 'comp',
    label: 'Làm bù',
    swatch: <span className="inline-block h-3 w-4 rounded-sm border border-sky-200 bg-sky-50 dark:border-sky-900 dark:bg-sky-950/60" />,
  },
  {
    key: 'none',
    label: 'Chưa gán lịch',
    swatch: <span className="inline-block h-3 w-4 rounded-sm border border-dashed border-amber-400 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40" />,
  },
  {
    key: 'override',
    label: 'Đổi ca theo ngày',
    swatch: (
      <span className="relative inline-block h-3 w-4 rounded-sm border border-slate-200 dark:border-slate-700">
        <OverrideCorner />
      </span>
    ),
  },
  {
    key: 'unemployed',
    label: 'Không công tác',
    swatch: <span className={cn('inline-block h-3 w-4 rounded-sm border border-slate-200 dark:border-slate-700', ROSTER_HATCH)} />,
  },
];

/** Tam giác hổ phách ở góc trên phải của ô có đổi ca theo ngày (phần tử cha phải `relative`). */
export function OverrideCorner({ title, testId }: { title?: string; testId?: string }) {
  return (
    <span
      title={title}
      data-testid={testId}
      className="absolute right-0 top-0 h-0 w-0 rounded-tr-[5px] border-l-[8px] border-t-[8px] border-l-transparent border-t-amber-500 dark:border-t-amber-400"
    />
  );
}

interface LegendMark {
  key: string;
  label: string;
  swatch?: React.ReactNode;
  /** Ẩn chữ, chỉ còn mẫu (chữ vẫn có trong tooltip của chú giải). */
  swatchOnly?: boolean;
  /** Câu giải thích — chỉ ở tooltip của ký hiệu và của chú giải, không thành chữ trên màn hình (Rule 25 §6). */
  hint?: string;
}

const kindMark = (kind: TaRosterRequestType): LegendMark => ({
  key: `kind-${kind}`,
  label: ROSTER_KIND_LABELS[kind],
  swatch: <RosterMarkerSwatch kind={kind} pending={false} label={ROSTER_KIND_LABELS[kind]} />,
  swatchOnly: true,
});
const STATUS_MARKS = (kind: TaRosterRequestType): LegendMark[] => [
  { key: 'approved', label: 'Đã duyệt', swatch: <RosterMarkerSwatch kind={kind} pending={false} label={ROSTER_KIND_LABELS[kind]} /> },
  { key: 'pending', label: 'Chờ duyệt', swatch: <RosterMarkerSwatch kind={kind} pending label={ROSTER_KIND_LABELS[kind]} /> },
];
const HOURS_MARKS: LegendMark[] = [
  {
    key: 'planned',
    label: 'Giờ kế hoạch',
    hint: 'Giờ chuẩn của ca trừ phép đã duyệt',
    swatch: <span className="font-semibold text-slate-700 dark:text-slate-200">8h</span>,
  },
  {
    key: 'risk',
    label: 'Có thể mất',
    hint: 'Số giờ mất đi nếu phép chờ duyệt được duyệt',
    swatch: <span className="font-medium text-amber-700 dark:text-amber-300">−2h</span>,
  },
  { key: 'holiday', label: 'Ngày lễ', swatch: <span className="font-semibold text-rose-600 dark:text-rose-300">Lễ</span> },
  { key: 'zero', label: 'Không phải ngày làm', swatch: <span className="text-slate-400 dark:text-slate-500">0h</span> },
];

/** Ký hiệu trạng thái đơn: chỉ khác nhau ở nét viền, nên nhãn chữ luôn hiện. */
const LABELLED_STATUS_KEYS: ReadonlySet<string> = new Set(['approved', 'pending']);

/** Ký hiệu của chú giải theo chế độ: ô ca như hôm nay + dấu hiệu đơn (nét liền / nét đứt) của chế độ đó. */
function legendMarks(mode: RosterMode): LegendMark[] {
  switch (mode) {
    case 'overview':
      return [...LEGEND_MARKS, ...(['Leave', 'Mission', 'Ot', 'LateEarly'] as const).map(kindMark), ...STATUS_MARKS('Leave')];
    case 'leave':
      // §9: chỉ dấu phép (nét liền / nét đứt) — ô không hiện ca nên không có ký hiệu ca / đổi ca.
      return STATUS_MARKS('Leave');
    case 'ot':
      return [
        ...LEGEND_MARKS,
        ...STATUS_MARKS('Ot'),
        // Hình thức bù bằng màu dấu hiệu (nhãn chung với phân hệ đơn từ — `OT_COMPENSATION_LABELS`).
        { key: 'ot-pay', label: OT_COMPENSATION_LABELS.Pay, swatch: <RosterMarkerSwatch kind="Ot" pending={false} label="2h" /> },
        { key: 'ot-compoff', label: OT_COMPENSATION_LABELS.CompOff, swatch: <RosterMarkerSwatch kind="Ot" pending={false} label="2h" variant="compOff" /> },
      ];
    case 'hours':
      return HOURS_MARKS;
    default:
      return LEGEND_MARKS;
  }
}

/**
 * Chú giải một dòng: chip các ca có trên trang (mã — tên — giờ) + ký hiệu ô của chế độ đang xem. Tràn thì cuộn ngang;
 * màn thấp chỉ còn chip / ký hiệu, toàn văn nằm ở tooltip. Chế độ "Giờ làm việc" và "Nghỉ phép" không hiện ca nên không có chip ca.
 * `compactLabels`: kiểu xem Tháng — chip hiện nhãn rút gọn như trong ô, kèm mã đầy đủ bên cạnh để đối chiếu.
 * `notice`: cảnh báo đang xảy ra (vd. không tải được đơn) — đứng đầu dòng.
 */
export function RosterLegend({
  shifts,
  mode,
  compactLabels = false,
  notice,
  hint = 'Bấm một ô để xem chi tiết',
}: {
  shifts: RosterLegendShift[];
  mode: RosterMode;
  compactLabels?: boolean;
  notice?: React.ReactNode;
  /** Gợi ý thao tác cuối chú giải (vd. chế độ Nghỉ phép có quyền tạo đơn: bấm / kéo để gán phép). */
  hint?: string;
}) {
  const marks = legendMarks(mode);
  // Giờ làm việc và Nghỉ phép (§9) không hiện ca trên ô → không có chip ca.
  const shownShifts = mode === 'hours' || mode === 'leave' ? [] : shifts;
  const title = [
    shownShifts.length ? `Ca: ${shownShifts.map((s) => s.text).join('; ')}` : null,
    `Ký hiệu: ${marks.map((m) => (m.hint ? `${m.label} (${m.hint})` : m.label)).join(', ')}`,
    hint,
  ]
    .filter(Boolean)
    .join('. ');
  return (
    <div
      className="flex min-w-0 shrink-0 items-center gap-x-3 overflow-x-auto whitespace-nowrap border-b border-slate-100 px-2.5 py-1 text-2xs text-slate-500 scrollbar-none short:py-0.5 dark:border-slate-800 dark:text-slate-400"
      title={title}
      aria-label="Chú giải bảng phân ca"
      data-testid="ta-roster-legend"
      data-mode={mode}
    >
      {notice}
      {shownShifts.map((s) => (
        <span key={s.code} className="inline-flex shrink-0 items-center gap-1">
          <ShiftChip code={s.code} label={compactLabels ? shortShiftLabel(s.code) : undefined} />
          {compactLabels && shortShiftLabel(s.code) !== s.code && <span className="font-mono text-slate-600 dark:text-slate-300">{s.code}</span>}
          {(s.name || s.range) && (
            <span className="short:hidden">
              {s.name}
              {s.name && s.range ? ' — ' : ''}
              {s.range && <span className="tabular-nums">{s.range}</span>}
            </span>
          )}
        </span>
      ))}
      {shownShifts.length > 0 && <span className="h-3 w-px shrink-0 bg-slate-200 dark:bg-slate-700" aria-hidden />}
      {marks.map((m) => (
        <span key={m.key} className="inline-flex shrink-0 items-center gap-1" title={m.hint ? `${m.label}: ${m.hint}` : undefined} data-legend-mark={m.key}>
          {m.swatch && (
            <span aria-hidden className="inline-flex items-center">
              {m.swatch}
            </span>
          )}
          {/* "Đã duyệt" / "Chờ duyệt" có ký hiệu cùng chữ (khác nét viền) — bỏ nhãn thì hai ký hiệu đọc như nhau, nên giữ ở màn thấp. */}
          {m.key !== 'off' && !m.swatchOnly && <span className={LABELLED_STATUS_KEYS.has(m.key) ? undefined : 'short:hidden'}>{m.label}</span>}
          {m.swatchOnly && <span className="sr-only">{m.label}</span>}
        </span>
      ))}
      <span className="shrink-0 text-slate-400 short:hidden max-sm:hidden dark:text-slate-500">· {hint}</span>
    </div>
  );
}

/** 403 của bảng phân ca: báo rõ không có quyền (không có nút thử lại vì thử lại cũng không qua). */
export function RosterForbidden({ error }: { error: unknown }) {
  const e = asTaApiError(error);
  return (
    <div role="alert" className="flex flex-col items-center gap-2 px-4 py-12 text-center short:py-8" data-testid="ta-roster-forbidden">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300">
        <ShieldAlert className="h-5 w-5" aria-hidden />
      </span>
      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Bạn không có quyền xem bảng phân ca</p>
      <p className="max-w-md text-xs text-slate-500 dark:text-slate-400">
        Cần quyền xem lịch làm việc (ta.schedule.view). Liên hệ quản trị hệ thống hoặc quản lý đơn vị nếu bạn cần được cấp quyền.
      </p>
      {e.traceId && (
        <p className="text-2xs text-slate-400">
          Mã tra cứu: <span className="select-all font-mono">{e.traceId}</span>
        </p>
      )}
    </div>
  );
}
