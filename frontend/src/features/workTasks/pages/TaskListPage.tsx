import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Check, ChevronDown, Columns3, List, ListTodo, OctagonAlert, Plus, Search, SlidersHorizontal, Star, X } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { Tabs } from '@/components/common/Tabs';
import { FilterChip } from '@/components/common/InlineFilterChips';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Can } from '@/components/common/Can';
import { cn } from '@/lib/utils';
import { useHasPermission } from '@/hooks/usePermission';
import { useAuthStore } from '@/stores/authStore';
import { useMyDay, useRelationTypes, useTasks } from '../hooks';
import {
  daysUntil,
  endOfMonth,
  friendlyDate,
  mondayOf,
  PRIORITY_LABELS,
  SESSION_LABELS,
  STATUS_LABELS,
  sundayOf,
  TASK_PERMISSIONS,
  todayIso,
  type TaskListItem,
  type TaskPriority,
  type TaskStatus,
  type TaskView,
} from '../types';
import { ProgressBar, RecurringMark } from '../components/TaskBadges';
import { AvatarName, OptionPills, PriorityFlag, SegmentedControl, StatusDot } from '../components/TaskUi';
import { TaskDetailDrawer } from '../components/TaskDetailDrawer';
import { TaskFormDrawer } from '../components/TaskFormDrawer';
import { TaskBoard } from '../components/TaskBoard';
import { QuickAddTask } from '../components/QuickAddTask';
import { TaskQuickActions } from '../components/TaskQuickActions';
import { TaskListCards } from '../components/TaskListCards';
import { useMediaQuery } from '@/hooks/useMediaQuery';

const ALL = 'all';
const STATUS_FILTERS = [
  { value: ALL, label: 'Mọi trạng thái' },
  { value: 'Open', label: 'Đang mở (chưa xong)' },
  { value: 'Overdue', label: 'Quá hạn' },
  ...(Object.keys(STATUS_LABELS) as TaskStatus[]).map((s) => ({ value: s, label: STATUS_LABELS[s] })),
];
const PRIORITY_FILTERS = [{ value: '', label: 'Mọi ưu tiên' }, ...(Object.keys(PRIORITY_LABELS) as TaskPriority[]).map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))];

type When = '' | 'today' | 'week' | 'month';
const WHEN_CHIPS: { value: When; label: string }[] = [
  { value: '', label: 'Mọi lúc' },
  { value: 'today', label: 'Hôm nay' },
  { value: 'week', label: 'Tuần này' },
  { value: 'month', label: 'Tháng này' },
];
const whenRange = (w: When): { fromDate?: string; toDate?: string } => {
  const t = todayIso();
  if (w === 'today') return { fromDate: t, toDate: t };
  if (w === 'week') return { fromDate: mondayOf(t), toDate: sundayOf(t) };
  if (w === 'month') return { fromDate: `${t.slice(0, 8)}01`, toDate: endOfMonth(t) };
  return {};
};

const MODE_KEY = 'shd.tasks.listMode';
const readMode = (): 'list' | 'board' => {
  try {
    return localStorage.getItem(MODE_KEY) === 'board' ? 'board' : 'list';
  } catch {
    return 'list';
  }
};

const toggleCls = (active: boolean, tone: 'danger' | 'warning') =>
  cn(
    'h-8 short:h-7 px-2.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors shrink-0 inline-flex items-center gap-1.5',
    active
      ? tone === 'danger'
        ? 'bg-red-600 border-red-600 text-white shadow-sm shadow-red-600/20'
        : 'bg-orange-500 border-orange-500 text-white shadow-sm shadow-orange-500/20'
      : tone === 'danger'
        ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-red-300 hover:text-red-600'
        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-orange-300 hover:text-orange-600'
  );

type ScopeTab = { id: string; label: string; count?: number };

/** Phạm vi xem: ≥ xl là tab; hẹp hơn gom vào 1 nút dropdown để không phải cuộn ngang tìm tab. */
const ScopeSwitcher: React.FC<{ tabs: ScopeTab[]; value: string; onChange: (v: string) => void }> = ({ tabs, value, onChange }) => {
  const isXl = useMediaQuery('(min-width: 1536px)');
  const current = tabs.find((t) => t.id === value) ?? tabs[0];
  const pending = tabs.filter((t) => t.id !== value).reduce((s, t) => s + (t.count ?? 0), 0);
  if (isXl) return <Tabs size="sm" tabs={tabs} activeTab={value} onChange={onChange} showDropdown={false} className="!border-b-0 !bg-transparent" />;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 h-6 short:h-[23px] pl-2.5 pr-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] font-medium text-slate-700 dark:text-slate-200 hover:border-slate-400 max-w-full"
          aria-label="Chọn phạm vi công việc"
        >
          <span className="truncate">{current.label}</span>
          {current.count ? <span className="rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900/50 dark:text-violet-200 text-[10px] font-semibold px-1.5">{current.count}</span> : null}
          {pending > 0 && <span className="w-1.5 h-1.5 rounded-full bg-violet-500 shrink-0" title={`${pending} việc chờ bạn ở phạm vi khác`} />}
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {tabs.map((t) => (
          <DropdownMenuItem key={t.id} onSelect={() => onChange(t.id)} className={cn('flex items-center gap-2 cursor-pointer', t.id === value && 'font-semibold')}>
            <Check className={cn('w-3.5 h-3.5', t.id === value ? 'opacity-100 text-sky-600' : 'opacity-0')} />
            <span className="flex-1">{t.label}</span>
            {t.count ? <span className="rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900/50 dark:text-violet-200 text-[10px] font-semibold px-1.5">{t.count}</span> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const DueCell: React.FC<{ t: TaskListItem }> = ({ t }) => {
  if (!t.dueDate) return <span className="text-slate-400">—</span>;
  const d = daysUntil(t.dueDate);
  const closed = t.status === 'Done' || t.status === 'Cancelled';
  return (
    <div className="leading-tight whitespace-nowrap">
      <div className={cn(t.isOverdue ? 'text-red-600 font-medium' : !closed && d === 0 ? 'text-amber-600 font-medium' : '')}>{friendlyDate(t.dueDate)}</div>
      {t.isOverdue && d != null && <div className="text-[11px] text-red-500">trễ {-d} ngày</div>}
      {!closed && !t.isOverdue && d != null && d > 0 && d <= 3 && <div className="text-[11px] text-slate-500">còn {d} ngày</div>}
    </div>
  );
};

/** Danh sách công việc — trạng thái lọc giữ trên URL để quay lại không mất (Rule 25 mục 2). */
export const TaskListPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const me = useAuthStore((s) => s.user?.id);
  const canManage = useHasPermission(TASK_PERMISSIONS.manage);
  const canApprove = useHasPermission(TASK_PERMISSIONS.approve);
  const canCreate = useHasPermission(TASK_PERMISSIONS.create);
  const isWide = useMediaQuery('(min-width: 1024px)');
  // Điện thoại: nút kiểu xem + tạo việc dời xuống thanh công cụ → header chỉ còn 1 hàng.
  const isPhone = useMediaQuery('(max-width: 639px)');
  const isXl = useMediaQuery('(min-width: 1440px)');
  const { data: relationTypes = [] } = useRelationTypes();
  const { data: myDay } = useMyDay(todayIso());
  const searchRef = useRef<HTMLInputElement>(null);

  const mode = (params.get('mode') as 'list' | 'board') || readMode();
  const view = (params.get('view') as TaskView) || 'mine';
  const status = params.get('status') ?? 'Open';
  const when = (params.get('when') as When) ?? '';
  const priority = params.get('priority') ?? '';
  const relationType = params.get('relationType') ?? '';
  const searchTerm = params.get('q') ?? '';
  const page = Number(params.get('page') ?? '1');
  const pageSize = Number(params.get('size') ?? '20');
  const sortBy = params.get('sortBy') ?? 'PlannedDate';
  const sortOrder = (params.get('sortOrder') as 'ASC' | 'DESC') ?? 'DESC';
  // Lọc theo người thực hiện / đơn vị — đến từ Báo cáo công việc (drill-down); nhãn đi kèm để hiện chip.
  const assigneeId = params.get('assignee') ?? '';
  const orgUnitFilter = params.get('org') ?? '';
  const [searchText, setSearchText] = useState(searchTerm);

  const [detailId, setDetailId] = useState<string | null>(params.get('id'));
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  const setMode = (m: 'list' | 'board') => {
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      /* chế độ xem chỉ là tiện ích, bỏ qua nếu không lưu được */
    }
    update({ mode: m });
  };

  const openCreate = () => {
    setEditId(null);
    setFormOpen(true);
  };

  // Phím tắt: N = tạo việc, / = tìm kiếm (bỏ qua khi đang gõ trong ô nhập).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || formOpen || detailId) return;
      if (e.key === 'n' && canCreate) {
        e.preventDefault();
        openCreate();
      } else if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canCreate, formOpen, detailId]);

  const isBoard = mode === 'board';
  const effectiveStatus = isBoard ? (['Open', ALL].includes(status) ? undefined : status) : status === ALL ? undefined : status;
  const { data, isLoading, isError, error, refetch } = useTasks({
    view,
    status: effectiveStatus || undefined,
    priority: priority || undefined,
    relationEntityType: relationType || undefined,
    recurrenceId: params.get('recurrenceId') || undefined,
    assigneeUserId: assigneeId || undefined,
    orgUnitId: orgUnitFilter || undefined,
    searchTerm: searchTerm || undefined,
    ...whenRange(when),
    pageNumber: isBoard ? 1 : page,
    pageSize: isBoard ? 200 : pageSize,
    sortBy: isBoard ? 'Priority' : sortBy,
    sortOrder: isBoard ? 'DESC' : sortOrder,
  });

  const reviewCount = myDay?.summary.pendingMyReviewCount ?? 0;
  const approveCount = myDay?.summary.pendingMyApprovalCount ?? 0;
  const tabs = useMemo(
    () => [
      { id: 'mine', label: 'Của tôi' },
      { id: 'assigned', label: 'Tôi giao' },
      { id: 'involved', label: 'Tôi là đầu mối' },
      ...(canApprove
        ? [
            { id: 'review', label: 'Chờ tôi rà soát', count: reviewCount || undefined },
            { id: 'approve', label: 'Chờ tôi duyệt', count: approveCount || undefined },
          ]
        : []),
      { id: 'team', label: 'Nhóm của tôi' },
      ...(canManage ? [{ id: 'all', label: 'Tất cả' }] : []),
    ],
    [canApprove, canManage, reviewCount, approveCount]
  );

  const columns: Column<TaskListItem>[] = [
    {
      key: 'Title',
      header: 'Công việc',
      minWidth: '320px',
      sortable: true,
      stickyLeft: true,
      render: (t) => (
        <div className="min-w-0 py-0.5 w-[clamp(240px,28vw,560px)]">
          <div className="flex items-center gap-1.5 min-w-0">
            <PriorityFlag priority={t.priority} />
            <span className={cn('text-[13px] font-medium truncate text-slate-800 dark:text-slate-100', t.status === 'Done' && 'line-through text-slate-400 dark:text-slate-500')} title={t.title}>
              {t.title}
            </span>
            <RecurringMark source={t.source} />
          </div>
          <div className="flex items-center gap-1 text-[11px] text-slate-500 min-w-0 pl-5">
            <span className="shrink-0 tabular-nums">{t.code}</span>
            {t.primaryContactName && (
              <>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <Star className="w-3 h-3 text-amber-500 shrink-0" aria-label="Đầu mối chính" />
                <span className="truncate">{t.primaryContactName}</span>
              </>
            )}
            {t.relationCount > 1 && <span className="shrink-0">+{t.relationCount - 1}</span>}
          </div>
        </div>
      ),
    },
    {
      key: 'Status',
      header: 'Trạng thái',
      sortable: true,
      width: '150px',
      render: (t) => (
        <div className="leading-tight">
          <StatusDot status={t.status} />
          {(t.status === 'InReview' || t.status === 'PendingApproval') && (
            <div className="text-[11px] text-slate-500 truncate pl-3.5">{t.status === 'InReview' ? t.reviewerName : t.approverName}</div>
          )}
          {t.returnCount > 0 && t.status === 'InProgress' && <div className="text-[11px] text-amber-600 pl-3.5">trả lại {t.returnCount}×</div>}
        </div>
      ),
    },
    { key: 'AssigneeName', header: 'Người làm', sortable: true, width: '150px', minWidth: '140px', render: (t) => <AvatarName name={t.assigneeName} you={t.assigneeUserId === me} className="text-[13px]" /> },
    { key: 'DueDate', header: 'Hạn', sortable: true, width: '110px', minWidth: '100px', render: (t) => <DueCell t={t} /> },
    {
      key: 'PlannedDate',
      header: 'Ngày làm',
      sortable: true,
      width: '110px',
      render: (t) => (
        <div className="leading-tight whitespace-nowrap text-[13px]">
          <div>{friendlyDate(t.plannedDate)}</div>
          <div className="text-[11px] text-slate-500">{SESSION_LABELS[t.session]}</div>
        </div>
      ),
    },
    {
      key: 'ProgressPercent',
      header: 'Tiến độ',
      sortable: true,
      width: '120px',
      // Rule 25 §6: "Chưa bắt đầu" đã hiện ở cột Trạng thái → ô tiến độ chỉ để "—" mờ, nghĩa ở tooltip
      render: (t) => (t.status === 'Todo'
        ? <span className="text-[11px] text-slate-400" title="Chưa bắt đầu"><span aria-hidden="true">—</span><span className="sr-only">Chưa bắt đầu</span></span>
        : <ProgressBar value={t.progressPercent} />),
    },
    {
      key: 'quick',
      header: '',
      width: '130px',
      stickyRight: true,
      render: (t) => (t.assigneeUserId === me ? <TaskQuickActions task={t} isAssignee iconOnly className="justify-end" /> : null),
    },
  ];
  // Màn < 1440px: bỏ cột "Ngày làm" (ít quan trọng hơn Hạn) để các cột chính không bị đẩy khuất.
  const visibleColumns = isXl ? columns : columns.filter((c) => c.key !== 'PlannedDate');

  const quickStatus = (s: string) => update({ status: status === s ? 'Open' : s });

  // Bộ lọc nâng cao gom trong popover "Bộ lọc"; giá trị khác mặc định hiện thành chip ngay trên toolbar.
  const relationOptions = [{ value: '', label: 'Mọi loại' }, ...relationTypes.map((t) => ({ value: t.code, label: `Có ${t.name.toLowerCase()}` }))];
  const statusLabel = STATUS_FILTERS.find((f) => f.value === status)?.label ?? status;
  const statusChip = status !== 'Open' && status !== 'Overdue' && status !== 'Blocked';
  const activeChips: { key: string; label: string; clear: () => void }[] = [
    ...(statusChip ? [{ key: 'status', label: statusLabel, clear: () => update({ status: null }) }] : []),
    ...(priority ? [{ key: 'priority', label: `Ưu tiên: ${PRIORITY_LABELS[priority as TaskPriority] ?? priority}`, clear: () => update({ priority: null }) }] : []),
    ...(relationType ? [{ key: 'rel', label: relationOptions.find((o) => o.value === relationType)?.label ?? relationType, clear: () => update({ relationType: null }) }] : []),
    ...(assigneeId ? [{ key: 'assignee', label: `Người thực hiện: ${params.get('assigneeName') || 'đã chọn'}`, clear: () => update({ assignee: null, assigneeName: null }) }] : []),
    ...(orgUnitFilter ? [{ key: 'org', label: `Đơn vị: ${params.get('orgName') || 'đã chọn'}`, clear: () => update({ org: null, orgName: null }) }] : []),
  ];
  // Trên điện thoại mốc thời gian & lọc nhanh cũng nằm trong popover → đếm cả chúng vào huy hiệu.
  const filterCount = activeChips.length;
  const mobileFilterCount = filterCount + (when ? 1 : 0) + (status === 'Overdue' || status === 'Blocked' ? 1 : 0);
  const modeSwitch = (
    <SegmentedControl<'list' | 'board'>
      ariaLabel="Kiểu hiển thị"
      value={isBoard ? 'board' : 'list'}
      onChange={setMode}
      iconOnlyBelow="md"
      options={[
        { value: 'list', label: 'Danh sách', icon: <List className="w-4 h-4" />, title: 'Dạng danh sách' },
        { value: 'board', label: 'Bảng', icon: <Columns3 className="w-4 h-4" />, title: 'Dạng bảng Kanban — kéo thẻ để chuyển trạng thái' },
      ]}
    />
  );
  const clearAll = () => update({ status: null, priority: null, relationType: null, when: null, assignee: null, assigneeName: null, org: null, orgName: null });

  return (
    <PageContainer
      compact
      title="Danh sách công việc"
      subtitle="Theo dõi công việc, đầu mối, rà soát và phê duyệt kết quả · Phím tắt: N tạo việc, / tìm kiếm"
      breadcrumbs={[{ label: 'Công việc' }, { label: 'Danh sách' }]}
      headerMeta={
        /* QUY TẮC 2 HÀNG: phạm vi nằm cùng dòng tiêu đề (hàng 1) — tab ở ≥ xl, dropdown khi hẹp. */
        <ScopeSwitcher tabs={tabs} value={view} onChange={(v) => update({ view: v })} />
      }
      actions={
        isPhone ? undefined : (
        <div className="flex items-center gap-2 max-lg:w-full">
          {modeSwitch}
          <Can permission={TASK_PERMISSIONS.create}>
            <Button icon={Plus} onClick={openCreate} title="Tạo công việc (N)" className="max-lg:ml-auto">
              <span className="hidden sm:inline">Tạo công việc</span>
            </Button>
          </Can>
        </div>
        )
      }
    >
      {/* Hàng 2 (duy nhất): tìm kiếm + thêm nhanh + lọc nhanh + chip đang lọc + nút Bộ lọc — không xuống dòng. */}
      <div className="flex items-center gap-2 min-w-0">
        <form
          className="relative flex-1 sm:flex-none sm:w-52 xl:w-64 min-w-0 sm:shrink-0"
          onSubmit={(e) => {
            e.preventDefault();
            update({ q: searchText.trim() || null });
          }}
        >
          <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            ref={searchRef}
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onBlur={() => searchText.trim() !== searchTerm && update({ q: searchText.trim() || null })}
            placeholder="Tìm mã, tiêu đề, đầu mối…"
            aria-label="Tìm công việc"
            className="w-full h-[30px] short:h-[26px] pl-8 pr-8 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] shadow-sm shadow-slate-900/[0.02] focus:border-sky-400 focus:ring-2 focus:ring-sky-100 dark:focus:ring-sky-900/40 outline-none transition"
          />
          {searchText ? (
            <button
              type="button"
              aria-label="Xoá tìm kiếm"
              onClick={() => {
                setSearchText('');
                update({ q: null });
              }}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="hidden lg:inline absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-slate-400 border border-slate-200 dark:border-slate-700 rounded px-1">/</kbd>
          )}
        </form>
        {canCreate && view === 'mine' && !isBoard && (
          /* Thêm nhanh gọn trong toolbar; dòng gợi ký hiệu (nếu có) nổi phía dưới, không đẩy lưới.
             Chỉ hiện từ lg — màn hẹp đã có nút "+" ở header, để dành chỗ cho bộ lọc (Rule 25). */
          <div className="relative hidden lg:block h-8 w-48 xl:w-72 shrink-0">
            <QuickAddTask compact className="absolute inset-x-0 top-0 z-20" placeholder="Thêm việc nhanh hôm nay… (Enter)" />
          </div>
        )}
        <div className="hidden sm:block flex-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex items-center gap-1.5 w-max">
            <SegmentedControl<When> size="sm" ariaLabel="Khoảng thời gian" value={when} onChange={(v) => update({ when: v || null })} options={WHEN_CHIPS} />
            <button type="button" className={toggleCls(status === 'Overdue', 'danger')} onClick={() => quickStatus('Overdue')} aria-pressed={status === 'Overdue'}>
              <AlertTriangle className="w-3.5 h-3.5" /> Quá hạn
            </button>
            <button type="button" className={toggleCls(status === 'Blocked', 'warning')} onClick={() => quickStatus('Blocked')} aria-pressed={status === 'Blocked'}>
              <OctagonAlert className="w-3.5 h-3.5" /> <span className="hidden md:inline">Gặp khó khăn</span><span className="md:hidden">Vướng</span>
            </button>
            {activeChips.length > 0 && (
              <>
                <span className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-0.5" aria-hidden />
                {activeChips.map((c) => (
                  <FilterChip key={c.key} label={c.label} onRemove={c.clear} className="h-7 text-[11px]" />
                ))}
              </>
            )}
          </div>
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                'relative shrink-0 inline-flex items-center gap-1.5 h-[30px] short:h-6 px-2.5 rounded-md border text-[13px] font-medium transition-colors',
                mobileFilterCount > 0
                  ? 'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-slate-400'
              )}
              aria-label="Bộ lọc"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span className="hidden md:inline">Bộ lọc</span>
              {filterCount > 0 && <span className="hidden sm:inline-flex min-w-[18px] h-[18px] px-1 items-center justify-center rounded-full bg-sky-600 text-white text-[11px] font-semibold">{filterCount}</span>}
              {mobileFilterCount > 0 && <span className="sm:hidden min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-full bg-sky-600 text-white text-[11px] font-semibold">{mobileFilterCount}</span>}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" sideOffset={6} className="w-[min(92vw,360px)] p-0 overflow-hidden">
            <div className="flex items-center justify-between px-4 h-11 border-b border-slate-100 dark:border-slate-800">
              <span className="text-sm font-semibold">Bộ lọc</span>
              {mobileFilterCount > 0 && (
                <button type="button" onClick={clearAll} className="text-xs font-medium text-rose-600 hover:underline">
                  Xoá tất cả
                </button>
              )}
            </div>
            <div className="p-4 space-y-4 max-h-[min(70dvh,520px)] overflow-y-auto">
              <div className="sm:hidden">
                <OptionPills<When> label="Thời gian" options={WHEN_CHIPS} value={when} onChange={(v) => update({ when: v || null })} />
              </div>
              <OptionPills<string>
                label="Trạng thái"
                options={STATUS_FILTERS.filter((f) => !(isBoard && f.value === ALL))}
                value={isBoard && status === ALL ? 'Open' : status}
                onChange={(v) => update({ status: v === 'Open' ? null : v })}
              />
              <OptionPills<string> label="Ưu tiên" options={PRIORITY_FILTERS} value={priority} onChange={(v) => update({ priority: v || null })} />
              {relationTypes.length > 0 && <OptionPills<string> label="Loại đầu mối" options={relationOptions} value={relationType} onChange={(v) => update({ relationType: v || null })} />}
            </div>
          </PopoverContent>
        </Popover>
        {isPhone && (
          <>
            {modeSwitch}
            <Can permission={TASK_PERMISSIONS.create}>
              <Button icon={Plus} onClick={openCreate} aria-label="Tạo công việc" title="Tạo công việc" className="shrink-0 !px-2.5" />
            </Can>
          </>
        )}
      </div>

      {isError ? (
        <div className="rounded-lg border border-red-200 dark:border-red-900 p-6 text-center space-y-2">
          <p className="text-sm text-red-600">
            {(error as any)?.status === 403 ? 'Bạn không có quyền xem danh sách này.' : (error as any)?.message || 'Không tải được danh sách công việc.'}
          </p>
          {(error as any)?.traceId && <p className="text-xs text-slate-400">Mã tra cứu: {(error as any).traceId}</p>}
          <Button size="sm" variant="outline" onClick={() => refetch()}>
            Thử lại
          </Button>
        </div>
      ) : isBoard ? (
        <>
          <TaskBoard tasks={data?.items ?? []} isLoading={isLoading} onOpen={setDetailId} />
          {(data?.totalItems ?? 0) > (data?.items.length ?? 0) && (
            <p className="text-xs text-amber-600">
              Bảng hiển thị {data?.items.length}/{data?.totalItems} việc ưu tiên cao nhất — thu hẹp bộ lọc thời gian để xem đủ.
            </p>
          )}
        </>
      ) : !isWide ? (
        <TaskListCards
          tasks={data?.items ?? []}
          isLoading={isLoading}
          me={me}
          onOpen={setDetailId}
          page={data?.page ?? page}
          totalPages={data?.totalPages ?? 0}
          totalItems={data?.totalItems ?? 0}
          onPageChange={(p) => update({ page: String(p) })}
          empty={
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
              <p className="text-sm font-medium">{view === 'review' || view === 'approve' ? 'Không có công việc chờ bạn xử lý 🎉' : 'Không có công việc phù hợp'}</p>
              <p className="text-xs text-slate-500">Thử chọn "Mọi lúc" hoặc "Mọi trạng thái" để xem thêm.</p>
            </div>
          }
        />
      ) : (
        <DataGrid<TaskListItem>
          density="compact"
          columns={visibleColumns}
          data={data?.items ?? []}
          rowKey={(t) => t.id}
          isLoading={isLoading}
          page={data?.page ?? page}
          pageSize={pageSize}
          totalItems={data?.totalItems ?? 0}
          totalPages={data?.totalPages ?? 0}
          onPageChange={(p) => update({ page: String(p) })}
          onPageSizeChange={(s) => update({ size: String(s) })}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={(k) => update({ sortBy: k, sortOrder: sortBy === k && sortOrder === 'DESC' ? 'ASC' : 'DESC' })}
          onRowClick={(t) => setDetailId(t.id)}
          activeRowKey={detailId}
          emptyTitle={view === 'review' || view === 'approve' ? 'Không có công việc chờ bạn xử lý 🎉' : 'Không có công việc phù hợp'}
          emptyDescription={status !== ALL || when ? 'Thử chọn "Mọi lúc" hoặc "Mọi trạng thái" để xem thêm.' : 'Tạo công việc mới để bắt đầu theo dõi.'}
          emptyAction={
            <Can permission={TASK_PERMISSIONS.create}>
              <Button size="sm" icon={ListTodo} onClick={openCreate}>
                Tạo công việc
              </Button>
            </Can>
          }
        />
      )}

      <TaskDetailDrawer
        taskId={detailId}
        onClose={() => setDetailId(null)}
        onEdit={(id) => {
          setEditId(id);
          setFormOpen(true);
        }}
      />
      <TaskFormDrawer isOpen={formOpen} taskId={editId} onClose={() => setFormOpen(false)} onSaved={(id) => !editId && setDetailId(id)} />
    </PageContainer>
  );
};
