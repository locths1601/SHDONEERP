import React from 'react';
import {
  ArrowRightLeft,
  Award,
  DollarSign,
  FileSpreadsheet,
  SlidersHorizontal,
  UserCheck,
  X,
} from 'lucide-react';
import { Can } from '@/components/common';

interface Props {
  selectedCount: number;
  onClear: () => void;
  onQuickAction: (systemAction?: string) => void;
  onDownloadExcelTemplate?: () => void;
  /** 'docked' (default): đặt gọn trong card phía trên ServerPagination; 'floating': ghim cuối viewport. */
  variant?: 'docked' | 'floating';
}

interface ActionItem {
  key: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  primary?: boolean;
  permission: string;
}

/**
 * Thanh thao tác hàng loạt nổi ở đáy màn hình khi HR tích chọn >= 1 nhân sự
 * trên `/hrm/employees` hoặc `/hrm/work-history`. Thiết kế 1 hàng, không wrap.
 */
export const HrmBulkActionToolbar: React.FC<Props> = ({
  selectedCount,
  onClear,
  onQuickAction,
  onDownloadExcelTemplate,
  variant = 'docked',
}) => {
  if (selectedCount === 0) return null;

  const actions: ActionItem[] = [
    {
      key: 'transfer',
      label: 'Điều chuyển đơn vị',
      icon: <ArrowRightLeft className="h-3.5 w-3.5" />,
      onClick: () => onQuickAction('TRANSFER'),
      primary: true,
      permission: 'hrm.action.create',
    },
    {
      key: 'promote',
      label: 'Thăng chức / Bổ nhiệm',
      icon: <Award className="h-3.5 w-3.5" />,
      onClick: () => onQuickAction('PROMOTE'),
      permission: 'hrm.action.create',
    },
    {
      key: 'manager',
      label: 'Đổi quản lý',
      icon: <UserCheck className="h-3.5 w-3.5" />,
      onClick: () => onQuickAction('CHANGE_MANAGER'),
      permission: 'hrm.action.create',
    },
    {
      key: 'comp',
      label: 'Điều chỉnh lương',
      icon: <DollarSign className="h-3.5 w-3.5" />,
      onClick: () => onQuickAction('CHANGE_COMPENSATION'),
      permission: 'hrm.compensation.manage',
    },
    {
      key: 'custom',
      label: 'Biến động khác',
      icon: <SlidersHorizontal className="h-3.5 w-3.5" />,
      onClick: () => onQuickAction(undefined),
      permission: 'hrm.action.create',
    },
    ...(onDownloadExcelTemplate
      ? [
          {
            key: 'excel',
            label: 'Tải mẫu Excel',
            icon: <FileSpreadsheet className="h-3.5 w-3.5" />,
            onClick: onDownloadExcelTemplate,
            permission: 'hrm.action.import',
          },
        ]
      : []),
  ];

  const containerClass =
    variant === 'floating'
      ? 'fixed bottom-4 left-1/2 z-40 flex h-11 w-max max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-1 rounded-xl border border-slate-200 bg-white/95 pl-2.5 pr-1.5 shadow-[0_8px_30px_rgba(15,23,42,0.18)] backdrop-blur dark:border-slate-700 dark:bg-slate-900/95'
      : 'flex min-h-10 w-full items-center justify-between gap-2 border-t border-blue-200/80 bg-blue-50/90 px-3 py-1 dark:border-sky-800/60 dark:bg-sky-950/50';

  return (
    <div
      role="toolbar"
      aria-label="Thao tác hàng loạt nhân sự đã chọn"
      className={containerClass}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap pr-1.5 text-xs">
          <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-blue-600 px-1.5 text-[11px] font-bold tabular-nums text-white">
            {selectedCount}
          </span>
          <span className="font-medium text-slate-700 dark:text-slate-200">
            <span className="hidden sm:inline">nhân sự </span>đã chọn
          </span>
        </div>

        <span className="h-5 w-px shrink-0 bg-slate-200 dark:bg-slate-700" aria-hidden="true" />

        <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
          {actions.map((a) => (
            <Can key={a.key} permission={a.permission}>
              <button
                type="button"
                onClick={a.onClick}
                title={a.label}
                className={`inline-flex h-[23px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium transition-colors cursor-pointer ${
                  a.primary
                    ? 'bg-blue-600 text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500'
                    : 'text-slate-700 hover:bg-white/80 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {a.icon}
                <span className="hidden md:inline">{a.label}</span>
              </button>
            </Can>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={onClear}
        title="Bỏ chọn tất cả"
        aria-label="Bỏ chọn tất cả"
        className="inline-flex h-[23px] w-[23px] shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-white/80 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};
