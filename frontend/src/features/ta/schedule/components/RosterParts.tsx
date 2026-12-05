import React from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { Repeat, ShieldAlert } from 'lucide-react';
import { Button, Can } from '@/components/common';
import { Popover, PopoverContent } from '@/components/ui/popover';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { cn } from '@/lib/utils';
import { TA_SCHEDULE_EDIT_PERMISSION } from '../constants';
import type { TaRosterDay, TaRosterRow } from '../types';
import { asTaApiError } from '../../shared';
import { shiftColor, shortShiftLabel, toResolvedDay, type RosterLegendShift } from '../utils/roster';
import { ROSTER_KIND_LABELS, type RosterMode } from '../utils/rosterOverlay';
import type { TaRosterRequestType } from '../types';
import { DayDetail } from './ResolvedDayParts';
import { RosterMarkerSwatch } from './RosterMarkers';

/** Nền gạch chéo của ô "không có quá trình công tác" — dùng chung cho ô lưới và chú giải (đọc được ở cả sáng lẫn tối). */
export const ROSTER_HATCH =
  'bg-[image:repeating-linear-gradient(135deg,transparent_0,transparent_4px,rgb(148_163_184_/_0.3)_4px,rgb(148_163_184_/_0.3)_5px)]';

/** Chip mã ca, màu ổn định theo mã (bảng màu ở `utils/roster.ts`). */
export function ShiftChip({ code, label, className }: { code: string; label?: string; className?: string }) {
  return (
    <span
      title={label && label !== code ? code : undefined}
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
  { key: 'planned', label: 'Giờ kế hoạch (giờ chuẩn − phép đã duyệt)', swatch: <span className="font-semibold text-slate-700 dark:text-slate-200">8h</span> },
  { key: 'risk', label: 'có thể −: mất nếu phép chờ duyệt được duyệt', swatch: <span className="font-medium text-amber-700 dark:text-amber-300">−2h</span> },
  { key: 'holiday', label: 'Ngày lễ', swatch: <span className="font-semibold text-rose-600 dark:text-rose-300">Lễ</span> },
  { key: 'zero', label: 'Không phải ngày làm', swatch: <span className="text-slate-400 dark:text-slate-500">0h</span> },
];

/** Ký hiệu của chú giải theo chế độ: ô ca như hôm nay + dấu hiệu đơn (nét liền / nét đứt) của chế độ đó. */
function legendMarks(mode: RosterMode): LegendMark[] {
  switch (mode) {
    case 'overview':
      return [...LEGEND_MARKS, ...(['Leave', 'Mission', 'Ot', 'LateEarly'] as const).map(kindMark), ...STATUS_MARKS('Leave')];
    case 'leave':
      return [...LEGEND_MARKS, kindMark('Leave'), kindMark('Mission'), ...STATUS_MARKS('Leave')];
    case 'ot':
      return [
        ...LEGEND_MARKS,
        ...STATUS_MARKS('Ot'),
        { key: 'ot-comp', label: 'Trả lương / Nghỉ bù' },
      ];
    case 'hours':
      return HOURS_MARKS;
    default:
      return LEGEND_MARKS;
  }
}

/**
 * Chú giải một dòng: chip các ca có trên trang (mã — tên — giờ) + ký hiệu ô của chế độ đang xem. Tràn thì cuộn ngang;
 * màn thấp chỉ còn chip / ký hiệu, toàn văn nằm ở tooltip. Chế độ "Giờ làm việc" không hiện ca nên không có chip ca.
 * `compactLabels`: kiểu xem Tháng — chip hiện nhãn rút gọn như trong ô, kèm mã đầy đủ bên cạnh để đối chiếu.
 * `notice`: cảnh báo đang xảy ra (vd. không tải được đơn) — đứng đầu dòng.
 */
export function RosterLegend({
  shifts,
  mode,
  compactLabels = false,
  notice,
}: {
  shifts: RosterLegendShift[];
  mode: RosterMode;
  compactLabels?: boolean;
  notice?: React.ReactNode;
}) {
  const marks = legendMarks(mode);
  const shownShifts = mode === 'hours' ? [] : shifts;
  const title = [
    shownShifts.length ? `Ca: ${shownShifts.map((s) => s.text).join('; ')}` : null,
    `Ký hiệu: ${marks.map((m) => m.label).join(', ')}`,
    'Bấm một ô để xem chi tiết',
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
        <span key={m.key} className="inline-flex shrink-0 items-center gap-1">
          {m.swatch && (
            <span aria-hidden className="inline-flex items-center">
              {m.swatch}
            </span>
          )}
          {m.key !== 'off' && !m.swatchOnly && <span className="short:hidden">{m.label}</span>}
          {m.swatchOnly && <span className="sr-only">{m.label}</span>}
        </span>
      ))}
      <span className="shrink-0 text-slate-400 short:hidden dark:text-slate-500">· Bấm một ô để xem chi tiết</span>
    </div>
  );
}

interface RosterCellPopoverProps {
  /** Ô đang mở; null = đóng. */
  row: TaRosterRow | null;
  day: TaRosterDay | null;
  /** Nút ô lưới làm mốc neo — MỘT popover dùng chung cho cả lưới (không tạo popover theo từng ô). */
  anchorRef: React.RefObject<HTMLElement | null>;
  today: string;
  onClose: () => void;
  onChangeShift: (row: TaRosterRow, day: TaRosterDay) => void;
}

/** Popover chi tiết của ô đang chọn: nhân viên + chi tiết ngày (dùng lại `DayDetail`) + "Đổi ca ngày này" nếu có quyền. */
export function RosterCellPopover({ row, day, anchorRef, today, onClose, onChangeShift }: RosterCellPopoverProps) {
  const open = Boolean(row && day);
  return (
    <Popover open={open} onOpenChange={(next) => !next && onClose()}>
      <PopoverPrimitive.Anchor virtualRef={anchorRef as React.RefObject<HTMLElement>} />
      {row && day && (
        <PopoverContent
          key={`${row.employeeId}-${day.workDate}`}
          align="start"
          sideOffset={6}
          collisionPadding={8}
          // Bấm sang ô khác (hoặc bấm lại chính ô đó) do lưới xử lý — không đóng rồi mở lại gây nháy.
          onInteractOutside={(e) => {
            if ((e.target as HTMLElement | null)?.closest?.('[data-roster-cell]')) e.preventDefault();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            anchorRef.current?.focus({ preventScroll: true });
          }}
          aria-label={`Chi tiết lịch của ${row.employeeName}`}
          className="z-50 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          data-testid="ta-roster-popover"
        >
          <div className="mb-2 min-w-0 border-b border-slate-100 pb-2 dark:border-slate-800">
            <EmployeeNameTag employeeId={row.employeeId} name={row.employeeName} code={row.employeeCode} nameClassName="text-sm" />
            {(row.orgUnitName || row.jobTitle) && (
              <p className="truncate text-2xs text-slate-500 dark:text-slate-400">{[row.jobTitle, row.orgUnitName].filter(Boolean).join(' · ')}</p>
            )}
          </div>
          <DayDetail day={toResolvedDay(row, day)} today={today} />
          <Can permission={TA_SCHEDULE_EDIT_PERMISSION}>
            <div className="mt-3 flex justify-end border-t border-slate-100 pt-2 dark:border-slate-800">
              <Button
                size="sm"
                variant="outline"
                disabled={!day.hasEmployment}
                title={day.hasEmployment ? 'Đổi ca của nhân viên trong ngày này' : 'Nhân viên không có quá trình công tác trong ngày này'}
                onClick={() => onChangeShift(row, day)}
              >
                <Repeat className="mr-1 h-3.5 w-3.5" /> Đổi ca ngày này
              </Button>
            </div>
          </Can>
        </PopoverContent>
      )}
    </Popover>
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
