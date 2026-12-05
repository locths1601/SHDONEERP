import React from 'react';
import { UserPlus, Download, X, Sparkles, ToggleLeft, ClipboardCheck, Flag, Grid3x3 } from 'lucide-react';

interface StudentBulkActionToolbarProps {
  selectedCount: number;
  totalFilteredCount: number;
  isAllFilteredSelected: boolean;
  canManage?: boolean;
  canExport?: boolean;
  onSelectAllFiltered: () => void;
  onClearSelection: () => void;
  onOpenAssignSales: () => void;
  onOpenUpdateStatus: () => void;
  onRunQualityCheck: () => void;
  onOpenExport: () => void;
  onOpenApplyChecklist?: () => void;
  onOpenChangeMilestone?: () => void;
  /** Mở các hồ sơ đang chọn ở chế độ "Sửa trên lưới" (không áp dụng khi chọn toàn bộ theo bộ lọc). */
  onOpenGridEdit?: () => void;
}

interface ActionDef {
  key: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  primary?: boolean;
}

/**
 * Thanh thao tác hàng loạt nổi ở đáy màn hình khi có học viên được chọn.
 * Một dòng duy nhất, nền sáng đồng bộ giao diện; màn hẹp chỉ hiện biểu tượng (có tooltip),
 * cuộn ngang nếu vẫn thiếu chỗ — nhãn nút không bao giờ xuống dòng.
 */
export const StudentBulkActionToolbar: React.FC<StudentBulkActionToolbarProps> = ({
  selectedCount,
  totalFilteredCount,
  isAllFilteredSelected,
  canManage,
  canExport,
  onSelectAllFiltered,
  onClearSelection,
  onOpenAssignSales,
  onOpenUpdateStatus,
  onRunQualityCheck,
  onOpenExport,
  onOpenApplyChecklist,
  onOpenChangeMilestone,
  onOpenGridEdit,
}) => {
  if (selectedCount === 0) return null;

  const actions: ActionDef[] = [
    ...(canManage && onOpenGridEdit && !isAllFilteredSelected
      ? [{ key: 'grid', label: 'Sửa trên lưới', icon: <Grid3x3 className="h-3.5 w-3.5" />, onClick: onOpenGridEdit, primary: true }]
      : []),
    ...(canManage
      ? [
          { key: 'assign', label: 'Phân công', icon: <UserPlus className="h-3.5 w-3.5" />, onClick: onOpenAssignSales },
          { key: 'status', label: 'Đổi trạng thái', icon: <ToggleLeft className="h-3.5 w-3.5" />, onClick: onOpenUpdateStatus },
          ...(onOpenApplyChecklist
            ? [{ key: 'checklist', label: 'Áp checklist', icon: <ClipboardCheck className="h-3.5 w-3.5" />, onClick: onOpenApplyChecklist }]
            : []),
          ...(onOpenChangeMilestone
            ? [{ key: 'milestone', label: 'Chuyển mốc', icon: <Flag className="h-3.5 w-3.5" />, onClick: onOpenChangeMilestone }]
            : []),
        ]
      : []),
    { key: 'quality', label: 'Kiểm tra chất lượng', icon: <Sparkles className="h-3.5 w-3.5" />, onClick: onRunQualityCheck },
    ...(canExport ? [{ key: 'export', label: 'Xuất đã chọn', icon: <Download className="h-3.5 w-3.5" />, onClick: onOpenExport }] : []),
  ];

  return (
    <div
      role="toolbar"
      aria-label="Thao tác với học viên đã chọn"
      className="fixed bottom-4 left-1/2 z-40 flex h-11 w-max max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-1 rounded-xl border border-slate-200 bg-white/95 pl-2 pr-1.5 shadow-[0_8px_30px_rgba(15,23,42,0.18)] backdrop-blur animate-in fade-in slide-in-from-bottom-4 duration-200 dark:border-slate-700 dark:bg-slate-900/95"
    >
      <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap pr-2 text-xs">
        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-blue-600 px-1.5 text-[11px] font-bold tabular-nums text-white">
          {isAllFilteredSelected ? totalFilteredCount.toLocaleString('vi-VN') : selectedCount}
        </span>
        <span className="font-medium text-slate-700 dark:text-slate-200">
          {isAllFilteredSelected ? 'học viên (toàn bộ theo bộ lọc)' : 'đã chọn'}
        </span>
        {!isAllFilteredSelected && totalFilteredCount > selectedCount && (
          <button
            type="button"
            onClick={onSelectAllFiltered}
            className="rounded px-1 font-medium text-blue-600 hover:bg-blue-50 hover:underline dark:text-sky-400 dark:hover:bg-sky-950/40"
          >
            Chọn cả {totalFilteredCount.toLocaleString('vi-VN')}
          </button>
        )}
      </div>

      <span className="h-6 w-px shrink-0 bg-slate-200 dark:bg-slate-700" aria-hidden="true" />

      <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
        {actions.map((a) => (
          <button
            key={a.key}
            type="button"
            onClick={a.onClick}
            title={a.label}
            aria-label={a.label}
            className={`inline-flex h-[26px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 ${
              a.primary
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <span className={a.primary ? '' : 'text-slate-500 dark:text-slate-400'}>{a.icon}</span>
            <span className="hidden xl:inline">{a.label}</span>
          </button>
        ))}
      </div>

      <span className="h-6 w-px shrink-0 bg-slate-200 dark:bg-slate-700" aria-hidden="true" />

      <button
        type="button"
        onClick={onClearSelection}
        className="inline-flex h-[26px] shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        title="Bỏ chọn tất cả"
        aria-label="Bỏ chọn"
      >
        <X className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Bỏ chọn</span>
      </button>
    </div>
  );
};
