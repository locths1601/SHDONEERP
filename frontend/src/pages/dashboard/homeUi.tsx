import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, RefreshCw } from 'lucide-react';
import { Skeleton } from '@/components/common/Skeleton';
import { cn } from '@/lib/utils';

/* Khối giao diện dùng chung của trang chủ (Tổng quan). */

export const numberVi = (n: number | null | undefined) => (n ?? 0).toLocaleString('vi-VN');

export const Panel: React.FC<{
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}> = ({ title, subtitle, icon, action, className, bodyClassName, children }) => (
  <section
    className={cn(
      'glass-panel flex flex-col min-w-0 rounded-2xl',
      className
    )}
  >
    <header className="glass-divider flex items-center justify-between gap-2 px-3 sm:px-4 h-11 border-b">
      <div className="flex min-w-0 items-center gap-2">
        {icon && (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
            {icon}
          </span>
        )}
        <h2 className="truncate text-[13px] font-semibold text-foreground" title={subtitle ? `${title} · ${subtitle}` : undefined}>
          {title}
          {subtitle && <span className="sr-only"> · {subtitle}</span>}
        </h2>
      </div>
      {action}
    </header>
    <div className={cn('flex-1 p-3 sm:p-4', bodyClassName)}>{children}</div>
  </section>
);

export const PanelLink: React.FC<{ to: string; children: React.ReactNode }> = ({ to, children }) => (
  <Link
    to={to}
    className="inline-flex h-[23px] shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium text-foreground/80 hover:bg-primary-soft hover:text-primary"
  >
    {children}
    <ArrowRight className="w-3.5 h-3.5" />
  </Link>
);

export const InlineError: React.FC<{ message: string; onRetry: () => void }> = ({ message, onRetry }) => (
  <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-300">
    <span className="flex items-center gap-2">
      <AlertTriangle className="w-4 h-4 shrink-0" />
      {message}
    </span>
    <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 font-semibold hover:underline shrink-0">
      <RefreshCw className="w-3.5 h-3.5" /> Thử lại
    </button>
  </div>
);

export const ListSkeleton: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="space-y-3">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="flex items-center gap-3">
        <Skeleton className="w-8 h-8 rounded-full shrink-0" />
        <div className="flex-1 space-y-1.5">
          <Skeleton className="h-3 w-3/4" />
          <Skeleton className="h-2.5 w-1/2" />
        </div>
      </div>
    ))}
  </div>
);

export const EmptyNote: React.FC<{ icon?: React.ReactNode; text: string }> = ({ icon, text }) => (
  <div className="flex flex-col items-center justify-center text-center py-8 text-muted-foreground">
    {icon ?? <CheckCircle2 className="w-7 h-7 text-emerald-500/70" />}
    <p className="mt-2 text-xs text-muted-foreground">{text}</p>
  </div>
);

