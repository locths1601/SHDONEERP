import React from 'react';
import { cn } from '@/lib/utils';
import type { TaRosterRequestType } from '../types';
import type { RosterMarker } from '../utils/rosterOverlay';

/**
 * Dấu hiệu đơn trong ô roster (spec §6.4 / §7 — cách vẽ do builder chọn):
 * - ô rộng (tuần): nhãn ngắn có viền màu theo loại đơn — "Phép PM", "CT", "OT 2h", "Trễ";
 * - ô hẹp (2 tuần / tháng): một chấm màu cho mỗi loại, chữ nằm trong `title` và nhãn đọc được của ô.
 * Đã duyệt = nét liền (chấm đặc), chờ duyệt = nét đứt (chấm rỗng viền đứt). Màu: Phép xanh dương · Công tác tím ·
 * OT cam · Trễ/sớm xanh ngọc — tách khỏi màu ô lễ (hồng), chưa gán (hổ phách) và chip ca.
 */
const CHIP_TONE: Record<TaRosterRequestType, string> = {
  Leave: 'border-blue-400 text-blue-700 dark:border-blue-500 dark:text-blue-200',
  Mission: 'border-violet-400 text-violet-700 dark:border-violet-500 dark:text-violet-200',
  Ot: 'border-orange-400 text-orange-700 dark:border-orange-500 dark:text-orange-200',
  LateEarly: 'border-teal-400 text-teal-700 dark:border-teal-500 dark:text-teal-200',
};
const CHIP_FILL: Record<TaRosterRequestType, string> = {
  Leave: 'bg-blue-50 dark:bg-blue-950/50',
  Mission: 'bg-violet-50 dark:bg-violet-950/50',
  Ot: 'bg-orange-50 dark:bg-orange-950/50',
  LateEarly: 'bg-teal-50 dark:bg-teal-950/50',
};
/**
 * Chế độ Lịch tăng ca: OT nghỉ bù tông tím (cùng họ `purple` mà cột hình thức bù của màn Đơn OT dùng — `otColumns.tsx`),
 * OT trả lương giữ tông OT (cam): đổi sang xanh dương (`info` bên Đơn OT) sẽ trùng màu dấu hiệu Phép của Lịch tổng hợp.
 * Chế độ này không vẽ công tác nên tím không lẫn với dấu hiệu Công tác; trạng thái vẫn ở nét liền / nét đứt.
 */
export type RosterMarkerVariant = 'default' | 'compOff';
const COMP_OFF_TONE = 'border-purple-400 text-purple-700 dark:border-purple-500 dark:text-purple-200';
const COMP_OFF_FILL = 'bg-purple-50 dark:bg-purple-950/50';
const DOT_TONE: Record<TaRosterRequestType, string> = {
  Leave: 'border-blue-500 dark:border-blue-400',
  Mission: 'border-violet-500 dark:border-violet-400',
  Ot: 'border-orange-500 dark:border-orange-400',
  LateEarly: 'border-teal-500 dark:border-teal-400',
};
const DOT_FILL: Record<TaRosterRequestType, string> = {
  Leave: 'bg-blue-500 dark:bg-blue-400',
  Mission: 'bg-violet-500 dark:bg-violet-400',
  Ot: 'bg-orange-500 dark:bg-orange-400',
  LateEarly: 'bg-teal-500 dark:bg-teal-400',
};

/** Nhãn ngắn có viền — `children` thay chữ khi cần (vd. số giờ OT ở chế độ Lịch tăng ca); `variant` = tông OT nghỉ bù. */
export function RosterMarkerChip({
  marker,
  className,
  children,
  variant = 'default',
}: {
  marker: RosterMarker;
  className?: string;
  children?: React.ReactNode;
  variant?: RosterMarkerVariant;
}) {
  const compOff = variant === 'compOff';
  return (
    <span
      data-roster-marker=""
      data-kind={marker.kind}
      data-pending={marker.pending ? 'true' : 'false'}
      data-variant={variant}
      title={marker.title}
      className={cn(
        'inline-flex h-4 min-w-0 max-w-full shrink items-center rounded-sm border px-1 text-[10px] font-medium leading-none',
        compOff ? COMP_OFF_TONE : CHIP_TONE[marker.kind],
        marker.pending ? 'border-dashed bg-transparent' : cn('border-solid', compOff ? COMP_OFF_FILL : CHIP_FILL[marker.kind]),
        className
      )}
    >
      <span className="min-w-0 truncate">{children ?? marker.label}</span>
    </span>
  );
}

/** Chấm 7px: đặc = đã duyệt, rỗng viền đứt = chờ duyệt. */
export function RosterMarkerDot({ marker }: { marker: RosterMarker }) {
  return (
    <span
      data-roster-marker=""
      data-kind={marker.kind}
      data-pending={marker.pending ? 'true' : 'false'}
      title={marker.title}
      className={cn(
        'inline-block h-[7px] w-[7px] shrink-0 rounded-full border-[1.5px]',
        DOT_TONE[marker.kind],
        marker.pending ? 'border-dashed bg-transparent' : cn('border-solid', DOT_FILL[marker.kind])
      )}
    />
  );
}

const Overflow = ({ count }: { count: number }) =>
  count > 0 ? <span className="shrink-0 text-[10px] font-medium leading-none text-slate-500 dark:text-slate-400">+{count}</span> : null;

/** Hàng dấu hiệu của một ô: nhãn (ô rộng) hoặc chấm (ô hẹp) + "+N". */
export function RosterMarkerRow({ markers, overflow, compact }: { markers: RosterMarker[]; overflow: number; compact: boolean }) {
  if (markers.length === 0) return null;
  return (
    <span className={cn('flex w-full min-w-0 items-center', compact ? 'justify-center gap-0.5' : 'gap-0.5')}>
      {markers.map((m, i) => (compact ? <RosterMarkerDot key={i} marker={m} /> : <RosterMarkerChip key={i} marker={m} />))}
      <Overflow count={overflow} />
    </span>
  );
}

/** Mẫu nét liền / nét đứt cho chú giải. */
export function RosterMarkerSwatch({
  kind,
  pending,
  label,
  variant = 'default',
}: {
  kind: TaRosterRequestType;
  pending: boolean;
  label: string;
  variant?: RosterMarkerVariant;
}) {
  const compOff = variant === 'compOff';
  return (
    <span
      aria-hidden
      data-variant={variant}
      className={cn(
        'inline-flex h-3.5 items-center rounded-sm border px-1 text-[10px] font-medium leading-none',
        compOff ? COMP_OFF_TONE : CHIP_TONE[kind],
        pending ? 'border-dashed bg-transparent' : cn('border-solid', compOff ? COMP_OFF_FILL : CHIP_FILL[kind])
      )}
    >
      {label}
    </span>
  );
}
