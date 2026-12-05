import React from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/utils';

export interface PageContainerProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  headerMeta?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /**
   * Màn hình danh sách / bảng dữ liệu: header gọn ĐÚNG 1 dòng (breadcrumb cha cùng dòng tiêu đề,
   * mô tả chuyển thành tooltip của tiêu đề). Kết hợp 1 hàng toolbar → tối đa 2 hàng phía trên bảng.
   */
  compact?: boolean;
}

export const PageContainer: React.FC<PageContainerProps> = ({
  title,
  subtitle,
  breadcrumbs,
  headerMeta,
  actions,
  children,
  className,
  compact = false,
}) => {
  // Bỏ crumb cuối nếu trùng tiêu đề trang.
  const parentCrumbs = (breadcrumbs ?? []).filter((c, i, arr) => !(i === arr.length - 1 && c.label === title));
  return (
    <div className={cn(compact ? 'space-y-2 short:space-y-1.5 w-full min-w-0' : 'space-y-3.5 sm:space-y-4 short:space-y-2.5 w-full min-w-0', className)}>
      <div className={cn('flex flex-col lg:flex-row lg:items-center lg:justify-between', compact ? 'gap-2 lg:gap-3' : 'gap-3 sm:gap-4 short:gap-2')}>
        <div className="min-w-0 flex-1">
          {!compact && breadcrumbs && breadcrumbs.length > 0 && (
            <nav aria-label="Breadcrumb" className="flex items-center flex-wrap gap-1.5 text-xs text-slate-500 dark:text-slate-400 short:hidden mb-1">
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={idx}>
                  {idx > 0 && <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">/</span>}
                  {crumb.href ? (
                    <Link to={crumb.href} className="hover:text-blue-700 dark:hover:text-sky-400 transition-colors">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="text-slate-700 dark:text-slate-200 font-medium">{crumb.label}</span>
                  )}
                </React.Fragment>
              ))}
            </nav>
          )}
          <div className={cn('flex items-center gap-2.5', compact ? 'flex-nowrap min-w-0' : 'flex-wrap')}>
            {/* compact: breadcrumb cha nằm cùng dòng với tiêu đề (không thêm dòng) */}
            {compact && parentCrumbs.length > 0 && (
              <nav aria-label="Breadcrumb" className="hidden xl:flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-0 shrink overflow-hidden whitespace-nowrap">
                {parentCrumbs.map((crumb, idx) => (
                  <React.Fragment key={idx}>
                    {crumb.href ? (
                      <Link to={crumb.href} className="hover:text-blue-700 dark:hover:text-sky-400 transition-colors">
                        {crumb.label}
                      </Link>
                    ) : (
                      <span>{crumb.label}</span>
                    )}
                    <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">/</span>
                  </React.Fragment>
                ))}
              </nav>
            )}
            <h1
              className={cn('font-bold tracking-tight text-slate-900 dark:text-slate-100', compact ? 'text-lg short:text-base shrink-0 whitespace-nowrap' : 'text-xl sm:text-2xl short:text-lg')}
              title={compact && subtitle ? subtitle : undefined}
            >
              {title}
            </h1>
            {headerMeta && <div className={cn(compact && 'min-w-0 shrink overflow-hidden')}>{headerMeta}</div>}
          </div>
          {!compact && subtitle && (
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 truncate short:hidden" title={subtitle}>
              {subtitle}
            </p>
          )}
        </div>
        {actions && <div className={cn('flex min-w-0 flex-wrap items-center gap-2 sm:gap-2.5 lg:justify-end', compact && 'lg:flex-nowrap lg:shrink-0')}>{actions}</div>}
      </div>
      <div className="w-full min-w-0">{children}</div>
    </div>
  );
};
