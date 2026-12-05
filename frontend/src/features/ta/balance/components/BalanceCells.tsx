import React from 'react';
import { StatusBadge } from '@/components/common';
import { cn } from '@/lib/utils';
import { formatDays, remainingTone } from '../utils/balance';

/** Ô số ngày trong lưới quỹ phép; 0 hiện mờ để mắt dừng ở các số có nghĩa. */
export const DaysCell: React.FC<{ value: number; strong?: boolean; className?: string; title?: string }> = ({ value, strong, className, title }) => (
  <span
    title={title}
    className={cn(
      'block text-right font-mono text-xs tabular-nums',
      value === 0 ? 'text-slate-400 dark:text-slate-500' : 'text-slate-800 dark:text-slate-100',
      strong && value !== 0 && 'font-semibold',
      className
    )}
  >
    {formatDays(value)}
  </span>
);

/**
 * Ô "Còn lại": số ngày còn xin thêm được. Hết quỹ / âm quỹ là TRẠNG THÁI nên có nhãn màu (rule 20), không chỉ đổi màu chữ.
 */
export const RemainingCell: React.FC<{ value: number; testId?: string }> = ({ value, testId }) => {
  const tone = remainingTone(value);
  return (
    <span data-testid={testId} className="flex items-center justify-end gap-1.5">
      {tone === 'negative' && <StatusBadge status="Overdrawn" label="Âm quỹ" tone="danger" size="sm" />}
      {tone === 'empty' && <StatusBadge status="Empty" label="Hết quỹ" tone="warning" size="sm" />}
      <span
        className={cn(
          'font-mono text-xs font-semibold tabular-nums',
          tone === 'negative' ? 'text-rose-700 dark:text-rose-400' : tone === 'empty' ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
        )}
      >
        {formatDays(value)}
      </span>
    </span>
  );
};

/** Tooltip của các cột số — giải thích một lần ở tiêu đề cột thay cho khối hướng dẫn phía trên lưới (rule 25). */
export const BALANCE_COLUMN_HINTS = {
  entitled: 'Tổng quỹ HR khai báo cho cả năm (dòng cả năm + mọi dòng theo tháng).',
  available: 'Phần quỹ đã tới tháng dùng được: dòng theo tháng chỉ dùng được từ tháng đó trở đi.',
  used: 'Ngày nghỉ của các đơn đã duyệt (nghỉ theo giờ quy đổi theo phút chuẩn của ca).',
  pending: 'Ngày nghỉ của các đơn đang chờ duyệt — đang giữ chỗ trong quỹ.',
  remaining: 'Số ngày còn xin thêm được lúc này = quỹ dùng được − đã nghỉ − chờ duyệt (đã tính cả đơn đặt cho các tháng sau).',
} as const;
