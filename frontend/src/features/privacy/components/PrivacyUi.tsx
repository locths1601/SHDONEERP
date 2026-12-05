import React from 'react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { QueryErrorState } from '@/components/common/QueryState';
import { cn } from '@/lib/utils';
import { getConsentActionMeta, getConsentStatusMeta, getConsentSummaryMeta, getNoticeStatusMeta } from '../helpers';

export const ConsentStatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const m = getConsentStatusMeta(status);
  return <StatusBadge status={status} label={m.label} tone={m.tone} size="sm" />;
};

export const ConsentActionBadge: React.FC<{ action: string }> = ({ action }) => {
  const m = getConsentActionMeta(action);
  return <StatusBadge status={action} label={m.label} tone={m.tone} size="sm" />;
};

export const ConsentSummaryBadge: React.FC<{ summary: string }> = ({ summary }) => {
  const m = getConsentSummaryMeta(summary);
  return <StatusBadge status={summary} label={m.label} tone={m.tone} size="sm" />;
};

export const NoticeStatusBadge: React.FC<{ status: string; size?: 'sm' | 'md' }> = ({ status, size = 'sm' }) => {
  const m = getNoticeStatusMeta(status);
  return <StatusBadge status={status} label={m.label} tone={m.tone} size={size} />;
};

export const ActiveBadge: React.FC<{ active: boolean }> = ({ active }) => (
  <StatusBadge status={active ? 'Active' : 'Inactive'} label={active ? 'Đang dùng' : 'Ngừng dùng'} size="sm" />
);

export const YesNo: React.FC<{ value: boolean; yes?: string; no?: string }> = ({ value, yes = 'Có', no = 'Không' }) => (
  <span className={cn('text-[13px]', value ? 'font-medium text-slate-800 dark:text-slate-100' : 'text-slate-400')}>{value ? yes : no}</span>
);

/** Trạng thái 403 cho một tab (không có quyền trên FE) — cùng giao diện với lỗi 403 từ API. */
export const TabForbidden: React.FC<{ permission: string }> = ({ permission }) => (
  <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
    <QueryErrorState error={{ status: 403 }} className="pb-2 short:pb-2" />
    <p className="pb-10 short:pb-6 text-center text-2xs text-slate-400">
      Quyền cần có: <span className="font-mono select-all">{permission}</span>
    </p>
  </div>
);

/** Thẻ khung cho bảng nhỏ / khối nội dung trong tab. */
export const Panel: React.FC<{ title: React.ReactNode; meta?: React.ReactNode; actions?: React.ReactNode; className?: string; children: React.ReactNode }> = ({
  title,
  meta,
  actions,
  className,
  children,
}) => (
  <section className={cn('rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 min-w-0', className)}>
    <header className="flex items-center gap-2 px-3 py-2 short:py-1.5 border-b border-slate-200/80 dark:border-slate-800 min-w-0">
      <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 truncate">{title}</h3>
      {meta && <span className="text-xs text-slate-500 tabular-nums shrink-0">{meta}</span>}
      {actions && <div className="ml-auto flex items-center gap-1.5 shrink-0">{actions}</div>}
    </header>
    {children}
  </section>
);

/** Bảng nhỏ (không phải danh sách nghiệp vụ chính) — cuộn ngang trong khung, có tổ tiên relative trong vùng cuộn. */
export const MiniTable: React.FC<{
  children: React.ReactNode;
  className?: string;
  /** Khung cuộn — dùng với `useViewportFitHeight` để bảng cao tới đáy màn hình (Rule 25 mục 4). */
  containerRef?: React.Ref<HTMLDivElement>;
  style?: React.CSSProperties;
}> = ({ children, className, containerRef, style }) => (
  <div ref={containerRef} style={style} className={cn('overflow-x-auto', className)}>
    <div className="relative min-w-full">
      <table className="w-full text-[13px] border-collapse">{children}</table>
    </div>
  </div>
);

export const Th: React.FC<{ children?: React.ReactNode; align?: 'left' | 'right' | 'center'; className?: string }> = ({ children, align = 'left', className }) => (
  <th
    className={cn(
      'px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 whitespace-nowrap',
      align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left',
      className
    )}
  >
    {children}
  </th>
);

export const Td: React.FC<{ children?: React.ReactNode; align?: 'left' | 'right' | 'center'; className?: string; colSpan?: number }> = ({ children, align = 'left', className, colSpan }) => (
  <td
    colSpan={colSpan}
    className={cn(
      'px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 align-middle',
      align === 'right' ? 'text-right tabular-nums' : align === 'center' ? 'text-center' : 'text-left',
      className
    )}
  >
    {children}
  </td>
);
