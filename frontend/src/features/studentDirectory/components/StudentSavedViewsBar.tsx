import React, { useState } from 'react';
import {
  Bookmark,
  BookmarkPlus,
  Star,
  Pin,
  Edit2,
  Trash2,
  AlertTriangle,
  Users,
  Copy,
  Clock,
  Sparkles,
  CalendarX,
  ClipboardList,
  ChevronDown,
  ChevronUp,
  LayoutDashboard,
  FileX,
  Check,
  Filter,
  RotateCcw,
  Table2,
  LayoutGrid,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { CONTROL_HEIGHT } from '@/lib/controlSize';
import { Button } from '@/components/common/Button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  StudentDataQualitySummary,
  UserWorkspaceView,
} from '../types/studentDirectory';

export type BuiltInViewType =
  | 'all'
  | 'incomplete'
  | 'duplicates'
  | 'unassigned_sales'
  | 'anomalies'
  | 'new_30_days'
  | 'dossier_overdue'
  | 'no_checklist'
  | 'no_processing_staff'
  | 'due_soon'
  | 'expiring_soon'
  | 'docs_expired'
  | 'custom';

interface BuiltInTabItem {
  key: BuiltInViewType;
  group: 'progress' | 'quality';
  label: string;
  short?: string;
  title?: string;
  icon: React.ReactNode;
  count?: number;
  badgeColor?: string;
}

interface StudentSavedViewsBarProps {
  /** Nội dung đặt đầu hàng (ô tìm kiếm, Bộ lọc, chip đang lọc) để toolbar chỉ còn 1 hàng. */
  leading?: React.ReactNode;
  currentViewType: BuiltInViewType;
  activeCustomViewId?: string | null;
  userViews: UserWorkspaceView[];
  dataQuality?: StudentDataQualitySummary | null;
  newLast30DaysCount?: number;
  totalCount?: number;
  onSelectBuiltInView: (type: BuiltInViewType) => void;
  onSelectCustomView: (view: UserWorkspaceView) => void;
  onOpenSaveViewModal: () => void;
  onEditCustomView: (view: UserWorkspaceView) => void;
  onDeleteCustomView: (viewId: string) => void;
  onSetDefaultCustomView: (view: UserWorkspaceView) => void;
  isCustomModified?: boolean;
  /** Số cảnh báo hồ sơ (phễu). */
  dossierSummary?: Partial<Record<'overdueCount' | 'dueSoonCount' | 'expiringSoonCount' | 'expiredDocsCount' | 'noChecklistCount' | 'noProcessingStaffCount', number>> | null;
  overviewOpen?: boolean;
  onToggleOverview?: () => void;
  /** Chỉ hiện nút Đặt lại khi đang có bộ lọc hoặc view khác mặc định. */
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
  /** Chuyển đổi nhanh Bảng <-> Thẻ Card Profile ngay trên toolbar. */
  displayMode?: 'table' | 'cards';
  onChangeDisplayMode?: (mode: 'table' | 'cards') => void;
  /** Khi nhúng trực tiếp vào DataGridToolbar: bỏ khung viền dưới riêng và ẩn cụm nút phải (dùng toolbarExtraRight). */
  embedded?: boolean;
  hideRightControls?: boolean;
}

export const StudentSavedViewsBar: React.FC<StudentSavedViewsBarProps> = ({
  leading,
  currentViewType,
  activeCustomViewId,
  userViews,
  dataQuality,
  newLast30DaysCount = 0,
  totalCount = 0,
  onSelectBuiltInView,
  onSelectCustomView,
  onOpenSaveViewModal,
  onEditCustomView,
  onDeleteCustomView,
  onSetDefaultCustomView,
  isCustomModified,
  dossierSummary,
  overviewOpen,
  onToggleOverview,
  hasActiveFilters,
  onResetFilters,
  displayMode = 'table',
  onChangeDisplayMode,
  embedded = false,
  hideRightControls = false,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const builtInTabs: BuiltInTabItem[] = [
    {
      key: 'all',
      group: 'progress',
      label: 'Tất cả học viên',
      short: 'Tất cả',
      icon: <Users className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />,
      count: totalCount,
    },
    {
      key: 'dossier_overdue',
      group: 'progress',
      label: 'Hồ sơ quá hạn',
      short: 'Quá hạn',
      title: 'Học viên đã áp checklist có hạng mục quá hạn',
      icon: <CalendarX className="w-3.5 h-3.5 text-rose-500" />,
      count: dossierSummary?.overdueCount,
      badgeColor: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
    },
    {
      key: 'due_soon',
      group: 'progress',
      label: 'Sắp đến hạn (7 ngày)',
      short: 'Sắp đến hạn',
      title: 'Học viên đã áp checklist có hạn nộp hồ sơ trong 7 ngày tới',
      icon: <Clock className="w-3.5 h-3.5 text-amber-500" />,
      count: dossierSummary?.dueSoonCount,
      badgeColor: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    },
    {
      key: 'expiring_soon',
      group: 'progress',
      label: 'Giấy tờ sắp hết hạn',
      short: 'GT sắp hết hạn',
      title: 'Giấy tờ trong checklist sắp hết hiệu lực, hoặc hộ chiếu hết hạn trong 180 ngày tới',
      icon: <AlertTriangle className="w-3.5 h-3.5 text-orange-500" />,
      count: dossierSummary?.expiringSoonCount,
      badgeColor: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300',
    },
    {
      key: 'docs_expired',
      group: 'progress',
      label: 'Giấy tờ hết hiệu lực',
      short: 'GT hết hiệu lực',
      title: 'Giấy tờ đã duyệt nhưng đã hết hiệu lực, cần xin cấp lại (chỉ tính HV chưa có visa/bay)',
      icon: <FileX className="w-3.5 h-3.5 text-rose-500" />,
      count: dossierSummary?.expiredDocsCount,
      badgeColor: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
    },
    {
      key: 'no_checklist',
      group: 'progress',
      label: 'Chưa áp checklist',
      short: 'Chưa checklist',
      icon: <ClipboardList className="w-3.5 h-3.5 text-slate-500" />,
      count: dossierSummary?.noChecklistCount,
    },
    {
      key: 'no_processing_staff',
      group: 'progress',
      label: 'Chưa có cán bộ xử lý',
      short: 'Chưa cán bộ',
      icon: <Users className="w-3.5 h-3.5 text-amber-500" />,
      count: dossierSummary?.noProcessingStaffCount,
    },
    {
      key: 'incomplete',
      group: 'quality',
      label: 'Thiếu thông tin',
      short: 'Thiếu TT',
      icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />,
      count: dataQuality?.missingInfoCount ?? dataQuality?.incompleteCount,
      badgeColor: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    },
    {
      key: 'duplicates',
      group: 'quality',
      label: 'Nghi vấn trùng lặp',
      short: 'Trùng lặp',
      icon: <Copy className="w-3.5 h-3.5 text-rose-500" />,
      count: dataQuality?.suspectedDuplicateCount,
      badgeColor: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
    },
    {
      key: 'unassigned_sales',
      group: 'quality',
      label: 'Chưa phân công Sales',
      short: 'Chưa Sales',
      icon: <Bookmark className="w-3.5 h-3.5 text-indigo-500" />,
      count: dataQuality?.unassignedSalesCount,
      badgeColor: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300',
    },
    {
      key: 'anomalies',
      group: 'quality',
      label: 'Dữ liệu bất thường',
      short: 'Bất thường',
      icon: <Sparkles className="w-3.5 h-3.5 text-purple-500" />,
      count: dataQuality?.invalidDataCount,
      badgeColor: 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300',
    },
    {
      key: 'new_30_days',
      group: 'quality',
      label: 'Mới tiếp nhận 30 ngày',
      short: 'Mới 30 ngày',
      icon: <Clock className="w-3.5 h-3.5 text-sky-500" />,
      count: newLast30DaysCount,
      badgeColor: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
    },
  ];

  const activeBuiltIn = builtInTabs.find((t) => t.key === currentViewType);
  const activeCustomView =
    currentViewType === 'custom' && activeCustomViewId
      ? userViews.find((v) => v.id === activeCustomViewId)
      : undefined;

  const activeTriggerLabel = activeCustomView
    ? activeCustomView.name
    : activeBuiltIn
      ? activeBuiltIn.short ?? activeBuiltIn.label
      : 'Lọc tùy chỉnh';

  const activeTriggerCount = activeBuiltIn?.count;
  const activeTriggerIcon = activeCustomView ? (
    activeCustomView.isDefault ? (
      <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
    ) : (
      <Bookmark className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
    )
  ) : activeBuiltIn ? (
    activeBuiltIn.icon
  ) : (
    <Filter className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
  );

  const overdueCount = dossierSummary?.overdueCount ?? 0;
  const isOverdueActive = currentViewType === 'dossier_overdue';

  const progressTabs = builtInTabs.filter((t) => t.group === 'progress');
  const qualityTabs = builtInTabs.filter((t) => t.group === 'quality');

  const renderBuiltInOption = (tab: BuiltInTabItem) => {
    const isActive = currentViewType === tab.key;
    const count = tab.count ?? 0;
    return (
      <button
        key={tab.key}
        type="button"
        onClick={() => {
          onSelectBuiltInView(tab.key);
          setDropdownOpen(false);
        }}
        title={tab.title || tab.label}
        className={cn(
          'w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer',
          isActive
            ? 'bg-sky-50 text-sky-700 font-semibold dark:bg-sky-950/60 dark:text-sky-300'
            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
        )}
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="shrink-0">{tab.icon}</span>
          <span className="truncate">{tab.label}</span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {tab.count !== undefined && (
            <span
              className={cn(
                'rounded-full px-1.5 py-0.5 text-[10.5px] font-bold leading-none tabular-nums',
                isActive
                  ? 'bg-sky-600 text-white dark:bg-sky-500'
                  : count > 0
                    ? tab.badgeColor || 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    : 'bg-slate-100 text-slate-400 dark:bg-slate-800/50 dark:text-slate-500'
              )}
            >
              {count.toLocaleString('vi-VN')}
            </span>
          )}
          {isActive && <Check className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />}
        </span>
      </button>
    );
  };

  return (
    <div
      className={cn(
        // Rule 25 §5: một thanh công cụ = một hàng (không flex-wrap). Bản mobile (không nhúng) cuộn ngang.
        'flex flex-nowrap items-center gap-1.5 min-w-0',
        // Nhúng trong vùng cuộn ngang của DataGridToolbar: shrink-0 để vùng cha cuộn, tránh tràn đè lên cụm nút bên phải.
        embedded ? 'shrink-0' : 'border-b border-slate-200 dark:border-slate-800 pb-1.5 mb-2 w-full overflow-x-auto scrollbar-none'
      )}
    >
      {leading}

      {/* Đường phân cách gọn trên desktop */}
      {leading && <div className="hidden sm:block h-4 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />}

      {/* Phương án 1: Dropdown Chế độ xem (gộp toàn bộ 12 chế độ dựng sẵn + View cá nhân + Lưu view) */}
      <Popover open={dropdownOpen} onOpenChange={setDropdownOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="Chọn chế độ xem danh sách học viên"
            title="Chuyển nhanh chế độ xem dựng sẵn hoặc chế độ xem cá nhân đã lưu"
            className={cn(
              'px-2.5 font-semibold shrink-0',
              currentViewType !== 'all' &&
                'border-sky-300 bg-sky-50/90 text-sky-800 hover:bg-sky-100/80 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200'
            )}
          >
            <span className="shrink-0">{activeTriggerIcon}</span>
            <span className="max-w-[140px] sm:max-w-[180px] truncate">{activeTriggerLabel}</span>
            {activeTriggerCount !== undefined && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums',
                  currentViewType !== 'all'
                    ? 'bg-sky-600 text-white dark:bg-sky-500'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                )}
              >
                {activeTriggerCount.toLocaleString('vi-VN')}
              </span>
            )}
            {activeCustomView && isCustomModified && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" title="Đã thay đổi so với view gốc" />
            )}
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </Button>
        </PopoverTrigger>

        <PopoverContent
          align="start"
          sideOffset={6}
          className="w-[min(92vw,340px)] p-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        >
          <div className="max-h-[420px] overflow-y-auto p-2 space-y-2.5">
            {/* Nhóm 1: Tiến độ & Cảnh báo */}
            <div>
              <div className="px-2 pb-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Tiến độ & Cảnh báo hồ sơ
              </div>
              <div className="space-y-0.5">{progressTabs.map(renderBuiltInOption)}</div>
            </div>

            {/* Nhóm 2: Chất lượng dữ liệu & Tiếp nhận */}
            <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800">
              <div className="px-2 pb-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Chất lượng dữ liệu & Tiếp nhận
              </div>
              <div className="space-y-0.5">{qualityTabs.map(renderBuiltInOption)}</div>
            </div>

            {/* Nhóm 3: Chế độ xem cá nhân đã lưu */}
            <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800">
              <div className="px-2 pb-1 flex items-center justify-between text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                <span>Chế độ xem đã lưu ({userViews.length})</span>
              </div>
              {userViews.length === 0 ? (
                <p className="px-2.5 py-1.5 text-[11px] text-slate-400 italic">
                  Chưa có chế độ xem cá nhân nào.
                </p>
              ) : (
                <div className="space-y-0.5">
                  {userViews.map((view) => {
                    const isActive = currentViewType === 'custom' && activeCustomViewId === view.id;
                    return (
                      <div
                        key={view.id}
                        className={cn(
                          'group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-xs transition-colors',
                          isActive
                            ? 'bg-sky-50 text-sky-700 font-semibold dark:bg-sky-950/60 dark:text-sky-300'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectCustomView(view);
                            setDropdownOpen(false);
                          }}
                          title={view.description || view.name}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {view.isDefault ? (
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                          ) : view.isPinned ? (
                            <Pin className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                          ) : (
                            <Bookmark className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          <span className="truncate">{view.name}</span>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0 opacity-75 group-hover:opacity-100">
                          {!view.isDefault && (
                            <button
                              type="button"
                              onClick={() => onSetDefaultCustomView(view)}
                              title="Đặt làm mặc định"
                              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-amber-500 cursor-pointer"
                            >
                              <Star className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setDropdownOpen(false);
                              onEditCustomView(view);
                            }}
                            title="Chỉnh sửa"
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCustomView(view.id)}
                            title="Xóa chế độ xem"
                            className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950/60 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Tích hợp nút Lưu chế độ xem ngay chân Dropdown */}
          <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 p-1.5">
            <button
              type="button"
              onClick={() => {
                setDropdownOpen(false);
                onOpenSaveViewModal();
              }}
              className="w-full flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/50 transition-colors cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>Lưu chế độ xem hiện tại</span>
            </button>
          </div>
        </PopoverContent>
      </Popover>

      {/* Chip cảnh báo khẩn Quá hạn (chỉ giữ 1 chip ưu tiên cao nhất khi overdueCount > 0) */}
      {overdueCount > 0 && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onSelectBuiltInView(isOverdueActive ? 'all' : 'dossier_overdue')}
          aria-pressed={isOverdueActive}
          title={
            isOverdueActive
              ? 'Đang lọc hồ sơ quá hạn — nhấn để quay lại Tất cả học viên'
              : `Xem nhanh ${overdueCount.toLocaleString('vi-VN')} hồ sơ quá hạn checklist`
          }
          className={cn(
            'gap-1 px-2 font-semibold shrink-0',
            isOverdueActive
              ? 'border-rose-500 bg-rose-600 text-white hover:bg-rose-700 hover:text-white hover:border-rose-600 dark:border-rose-500 dark:bg-rose-600 dark:text-white dark:hover:bg-rose-700'
              : 'border-rose-200 bg-rose-50/80 text-rose-700 hover:bg-rose-100/80 hover:text-rose-800 hover:border-rose-300 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/60 dark:hover:text-rose-200'
          )}
        >
          <CalendarX className="w-3.5 h-3.5 shrink-0" />
          <span>Quá hạn</span>
          <span
            className={cn(
              'rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums',
              isOverdueActive
                ? 'bg-white/20 text-white'
                : 'bg-rose-600 text-white dark:bg-rose-500'
            )}
          >
            {overdueCount.toLocaleString('vi-VN')}
          </span>
        </Button>
      )}

      {!hideRightControls && (
        <StudentSavedViewsRightControls
          overviewOpen={overviewOpen}
          onToggleOverview={onToggleOverview}
          hasActiveFilters={hasActiveFilters}
          onResetFilters={onResetFilters}
          displayMode={displayMode}
          onChangeDisplayMode={onChangeDisplayMode}
        />
      )}
    </div>
  );
};

export interface StudentSavedViewsRightControlsProps {
  overviewOpen?: boolean;
  onToggleOverview?: () => void;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
  displayMode?: 'table' | 'cards';
  onChangeDisplayMode?: (mode: 'table' | 'cards') => void;
}

export const StudentSavedViewsRightControls: React.FC<StudentSavedViewsRightControlsProps> = ({
  overviewOpen,
  onToggleOverview,
  hasActiveFilters,
  onResetFilters,
  displayMode = 'table',
  onChangeDisplayMode,
}) => {
  return (
    <div className="flex items-center gap-1 shrink-0">
      {/* Phương án 3: Chỉ hiện Đặt lại khi thực sự đang có bộ lọc / chế độ xem khác mặc định */}
      {hasActiveFilters && onResetFilters && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onResetFilters}
          title="Đặt lại toàn bộ bộ lọc về mặc định"
          aria-label="Đặt lại bộ lọc"
          className="gap-1 px-2 shrink-0 text-rose-600 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 hover:bg-rose-100/80 hover:text-rose-700 hover:border-rose-300 dark:hover:bg-rose-950/50 dark:hover:text-rose-300 dark:hover:border-rose-800"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Đặt lại</span>
        </Button>
      )}

      {onChangeDisplayMode && (
        <div
          role="group"
          aria-label="Kiểu hiển thị Bảng hoặc Thẻ hồ sơ"
          className={cn(
            // Segmented control cỡ sm: khung 32px (lib/controlSize.ts), nút con lấp đầy chiều cao trừ đệm.
            'inline-flex items-stretch rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 p-0.5 shrink-0',
            CONTROL_HEIGHT.sm
          )}
        >
          <button
            type="button"
            aria-pressed={displayMode === 'table'}
            onClick={() => onChangeDisplayMode('table')}
            title="Hiển thị dạng bảng chi tiết"
            aria-label="Hiển thị dạng bảng"
            className={cn(
              'inline-flex items-center gap-1 rounded px-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40',
              displayMode === 'table'
                ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-2xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            )}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Bảng</span>
          </button>
          <button
            type="button"
            aria-pressed={displayMode === 'cards'}
            onClick={() => onChangeDisplayMode('cards')}
            title="Hiển thị dạng Thẻ Card Profile"
            aria-label="Hiển thị dạng thẻ hồ sơ"
            className={cn(
              'inline-flex items-center gap-1 rounded px-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40',
              displayMode === 'cards'
                ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-2xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            )}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Thẻ</span>
          </button>
        </div>
      )}

      {onToggleOverview && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onToggleOverview}
          aria-expanded={overviewOpen}
          className={cn(
            'gap-1 px-2 shrink-0',
            overviewOpen &&
              'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-100/80 dark:hover:bg-sky-950/60'
          )}
          title={overviewOpen ? 'Thu gọn Tổng quan & phễu 13 mốc' : 'Mở dải Tổng quan (KPI) & 13 mốc'}
          aria-label={overviewOpen ? 'Thu gọn Tổng quan' : 'Mở Tổng quan KPI'}
        >
          <LayoutDashboard className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">Tổng quan</span>
          {overviewOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </Button>
      )}
    </div>
  );
};
