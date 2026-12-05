import React from 'react';
import { AlertOctagon, AlertTriangle, Archive, Check, Info, TrendingUp } from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { cn } from '@/lib/utils';
import { formatDateTimeVi, getSeverityMeta, isEscalatedTitle, moduleLabel, relativeTimeVi, stripEscalationPrefix } from '../helpers';
import type { NotificationItemDto } from '../types';

const SEVERITY_ICON: Record<string, { icon: React.ElementType; tile: string }> = {
  Critical: {
    icon: AlertOctagon,
    tile: 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400',
  },
  Warning: {
    icon: AlertTriangle,
    tile: 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400',
  },
  Info: {
    icon: Info,
    tile: 'bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400',
  },
};

export const SeverityIcon: React.FC<{
  severity: string;
  className?: string;
}> = ({ severity, className }) => {
  const m = SEVERITY_ICON[severity] ?? SEVERITY_ICON.Info;
  const Icon = m.icon;
  return (
    <span className={cn('w-7 h-7 rounded-md inline-flex items-center justify-center shrink-0', m.tile, className)} title={getSeverityMeta(severity).label}>
      <Icon className="w-4 h-4" />
    </span>
  );
};

export const SeverityBadge: React.FC<{ severity: string }> = ({ severity }) => {
  const m = getSeverityMeta(severity);
  return <StatusBadge status={severity} label={m.label} tone={m.tone} size="sm" />;
};

interface RowProps {
  item: NotificationItemDto;
  onOpen: (item: NotificationItemDto) => void;
  onMarkRead?: (item: NotificationItemDto) => void;
  onArchive?: (item: NotificationItemDto) => void;
  /** Bản gọn trong popover chuông: 2 dòng nội dung, không hiện nút lưu trữ. */
  compact?: boolean;
  busy?: boolean;
}

/** Huy hiệu nhỏ "Leo thang" — thông báo gửi lại cho quản lý vì người nhận ban đầu chưa đọc. */
export const EscalationTag: React.FC<{ className?: string }> = ({ className }) => (
  <span
    className={cn(
      'inline-flex items-center gap-0.5 px-1 rounded text-[10px] font-semibold leading-4 shrink-0 bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300',
      className
    )}
    title="Leo thang: người nhận ban đầu chưa đọc nên thông báo được gửi tới quản lý"
  >
    <TrendingUp className="w-2.5 h-2.5" aria-hidden />
    Leo thang
  </span>
);

/** Một dòng thông báo — dùng chung cho popover chuông và hộp thư /notifications. */
export const NotificationRow: React.FC<RowProps> = ({ item, onOpen, onMarkRead, onArchive, compact, busy }) => {
  const unread = !item.isRead;
  const escalated = isEscalatedTitle(item.title);
  const title = escalated ? stripEscalationPrefix(item.title) : item.title;
  return (
    <div
      className={cn(
        'group relative flex items-start gap-2.5 px-3.5 py-2.5 short:py-2 transition-colors',
        unread ? 'bg-sky-50/50 dark:bg-sky-950/20' : 'bg-transparent',
        'hover:bg-slate-50 dark:hover:bg-slate-800/60'
      )}
    >
      <SeverityIcon severity={item.severity} className="mt-0.5" />
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded"
        aria-label={`${unread ? 'Chưa đọc: ' : ''}${item.title}`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          {unread && <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-sky-400 shrink-0" aria-hidden />}
          {escalated && <EscalationTag />}
          <span
            className={cn(
              'text-[13px] truncate',
              unread ? 'font-semibold text-slate-900 dark:text-slate-50' : 'font-medium text-slate-700 dark:text-slate-200'
            )}
            title={item.title}
          >
            {title}
          </span>
        </span>
        {item.body && (
          <span className={cn('block text-xs text-slate-600 dark:text-slate-400 mt-0.5', compact ? 'line-clamp-2' : 'line-clamp-3')} title={item.body}>
            {item.body}
          </span>
        )}
        <span className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-500 dark:text-slate-400 min-w-0">
          <span className="tabular-nums shrink-0" title={formatDateTimeVi(item.createdAtUtc)}>
            {relativeTimeVi(item.createdAtUtc)}
          </span>
          <span aria-hidden>·</span>
          <span className="truncate">{moduleLabel(item.module)}</span>
          {!compact && (
            <>
              <span aria-hidden>·</span>
              <span className="font-mono truncate">{item.eventCode}</span>
            </>
          )}
        </span>
      </button>
      {(onMarkRead || onArchive) && (
        <div className={cn('flex items-center gap-1 shrink-0', compact && 'opacity-0 group-hover:opacity-100 focus-within:opacity-100')}>
          {onMarkRead && unread && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onMarkRead(item)}
              title="Đánh dấu đã đọc"
              aria-label="Đánh dấu đã đọc"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          )}
          {onArchive && !item.isArchived && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onArchive(item)}
              title="Lưu trữ"
              aria-label="Lưu trữ thông báo"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-100 disabled:opacity-50 cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
