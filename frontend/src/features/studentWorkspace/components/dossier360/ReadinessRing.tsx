import React from 'react';
import { cn } from '@/lib/utils';

export function readinessTone(score: number) {
  if (score >= 85) return { text: 'text-emerald-600 dark:text-emerald-400', stroke: 'stroke-emerald-500', bar: 'bg-emerald-500', label: 'Sẵn sàng nộp' };
  if (score >= 50) return { text: 'text-blue-600 dark:text-sky-400', stroke: 'stroke-blue-500', bar: 'bg-blue-500', label: 'Đang hoàn thiện' };
  return { text: 'text-amber-600 dark:text-amber-400', stroke: 'stroke-amber-500', bar: 'bg-amber-500', label: 'Cần bổ sung' };
}

interface ReadinessRingProps {
  score: number;
  size?: number;
  className?: string;
}

/** Vòng tròn tiến độ (0–100) — dùng cho mức sẵn sàng hồ sơ. */
export const ReadinessRing: React.FC<ReadinessRingProps> = ({ score, size = 56, className }) => {
  const stroke = Math.max(4, Math.round(size / 11));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, score));
  const tone = readinessTone(clamped);

  return (
    <div
      className={cn('relative shrink-0', className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Mức sẵn sàng hồ sơ ${clamped}% — ${tone.label}`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-muted" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - clamped / 100)}
          className={cn('transition-[stroke-dashoffset] duration-700 ease-out', tone.stroke)}
        />
      </svg>
      <span className={cn('absolute inset-0 flex items-center justify-center text-sm font-bold tabular-nums', tone.text)}>
        {clamped}%
      </span>
    </div>
  );
};
