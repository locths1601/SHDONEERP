import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Building2, Check, ChevronDown, Columns3, LayoutGrid, MoreHorizontal, Plus, RefreshCw, RotateCcw, SearchX, Shield, Table2, UserCheck, Users, X, Zap } from 'lucide-react';
import { toast } from 'sonner';

import { Button, ChoiceButtons, ConfirmDialog, EmptyState, OrgUnitTreeSelect, PageContainer, SearchInput } from '@/components/common';
import type { ChoiceOption } from '@/components/common/ChoiceButtons';
import { HrmDataTable } from './components/columns';
import { EmployeeCardProfileGrid, EmployeeCardToolbarControls } from './components/EmployeeCardProfileGrid';
import { Can } from '@/components/common/AuthGuards';
import { QuickFilterPopover } from '@/components/common/datagrid/QuickFilterPopover';
import { ServerPagination } from '@/components/common/ServerPagination';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
// Import trực tiếp file (không qua index) để tránh vòng lặp module
import { RecordChangeDrawer } from '@/features/hrm-actions/components/RecordChangeDrawer';
import { BulkActionDrawer } from '@/features/hrm-actions/components/BulkActionDrawer';
import { HrmBulkActionToolbar } from '@/features/hrm-actions/components/HrmBulkActionToolbar';
import { hrActionBulkService } from '@/features/hrm-actions/api';
import { TerminateEmploymentModal } from '@/features/hrm-profile/components/TerminateEmploymentModal';
import { employeeProfilePath, formatDateTime, hrmProfileService, useOnboardingDrafts } from '@/features/hrm-profile/api';
import { EmployeeOnboardingModal } from './components/EmployeeOnboardingModal';
import { DEFAULT_VISIBLE_COLUMNS, EMPLOYEE_COLUMNS, RowAlerts, loadVisibleColumns, saveVisibleColumns, type RowAlertKind } from './components/employeeListColumns';
import { employeeService } from '../../services/employeeService';
import type { EmployeeFilterQuery, EmployeeItem } from '../../types/employee';
import { EMPLOYEE_STATUS_LABELS } from '@/lib/hrmLabels';
import { HrmStatusBadge } from '@/features/hrm-shared/HrmStatusBadge';
import { QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { useUrlQueryState, useUrlState } from '@/hooks/useUrlState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { useAuthStore } from '@/stores/authStore';

/** Chế độ xem theo trạng thái vòng đời — `ChoiceButtons size="sm"` (32px, cùng cỡ ô tìm) trong vùng cuộn ngang của toolbar. */
const LIFECYCLE_TABS: { id: string; label: string; status?: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'active', label: 'Đang làm', status: 'Active' },
  { id: 'probation', label: 'Thử việc', status: 'Probation' },
  { id: 'resigned', label: 'Đã nghỉ', status: 'Resigned' },
];

/** Nhóm lọc nhanh việc cần làm của HR (HRM-EMP-001 mục 9.3) — gom vào menu "⚡ Cần xử lý" để không tràn/cắt chữ. */
const ALERT_PRESETS: { id: string; label: string; quickFilter: string; dotClass: string }[] = [
  { id: 'contract', label: 'HĐ sắp hết hạn', quickFilter: 'ContractExpiring', dotClass: 'bg-amber-500' },
  { id: 'probationEnding', label: 'Sắp hết thử việc', quickFilter: 'ProbationEnding', dotClass: 'bg-amber-500' },
  { id: 'contractIssue', label: 'Chưa ký / thiếu HĐ', quickFilter: 'ContractIssue', dotClass: 'bg-rose-500' },
  { id: 'pending', label: 'Quyết định chờ duyệt', quickFilter: 'PendingAction', dotClass: 'bg-blue-500' },
  { id: 'leaving', label: 'Sắp nghỉ việc', quickFilter: 'LeavingSoon', dotClass: 'bg-slate-400' },
];


const LIFECYCLE_OPTIONS: ChoiceOption<string>[] = LIFECYCLE_TABS.map(({ id, label }) => ({ value: id, label }));

const DEFAULT_FILTERS: EmployeeFilterQuery = { page: 1, pageSize: 25, sortBy: 'CreatedAtUtc', sortOrder: 'DESC' };
/** Khoá lọc giữ trên URL — quay lại từ hồ sơ vẫn đúng trang / bộ lọc (Rule 25 mục 2). */
const URL_KINDS = { page: 'number', pageSize: 'number', isSalesman: 'boolean' } as const;
const URL_KEYS: Array<keyof EmployeeFilterQuery & string> = ['searchTerm', 'legalEntityId', 'branchId', 'department', 'employeeRoleType', 'status', 'isSalesman', 'quickFilter', 'sortBy', 'sortOrder', 'page', 'pageSize'];

/**
 * Danh sách nhân sự (HRM-EMP-001 mục 9.3): một ô tìm (tên không dấu, mã NV, SĐT, CCCD), chip lọc nhanh,
 * nhãn nhắc việc trên dòng, menu "⋯" để Ghi nhận thay đổi / Ký tiếp HĐ / Nghỉ việc mà không cần mở hồ sơ (UX-10).
 */
export const EmployeesPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canCreateAction = hasPermission('hrm.action.create');
  const canCreateEmployee = hasPermission('hrm.employee.create');
  const [filters, setFilters] = useUrlQueryState<EmployeeFilterQuery>(DEFAULT_FILTERS, URL_KINDS, URL_KEYS);
  const [chip, setChip] = useUrlState('chip', 'all');
  const [viewMode, setViewMode] = useUrlState('view', 'table');
  const isCardView = viewMode === 'cards';
  const [searchText, setSearchText] = useState(filters.searchTerm ?? '');
  const [orgUnitId, setOrgUnitId] = useUrlState('ou');

  useEffect(() => {
    setSearchText(filters.searchTerm ?? '');
  }, [filters.searchTerm]);

  // Tìm sau khi ngừng gõ 300ms — không gọi máy chủ mỗi phím
  useEffect(() => {
    const t = window.setTimeout(() => setFilters((f) => (f.searchTerm === (searchText.trim() || undefined) ? f : { ...f, searchTerm: searchText.trim() || undefined, page: 1 })), 300);
    return () => window.clearTimeout(t);
  }, [searchText]);

  const activeLifecycle = LIFECYCLE_TABS.find((t) => t.id === chip);
  const activeAlert = ALERT_PRESETS.find((a) => a.id === chip);

  const query = useMemo(
    () => ({
      ...filters,
      status: activeLifecycle?.status ?? filters.status,
      quickFilter: activeAlert?.quickFilter,
    }),
    [filters, activeLifecycle, activeAlert]
  );

  const { data: paged, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: ['hrm-employees', query],
    queryFn: () => employeeService.getPaged(query),
    placeholderData: (prev) => prev,
  });
  const items = paged?.items ?? [];
  const totalItems = paged?.totalItems ?? 0;

  // Thao tác trên dòng (không cần mở hồ sơ — UX-10) & Chọn nhiều dòng hàng loạt (DEC-EMP-10)
  const [record, setRecord] = useState<{ employeeId: string; action?: string } | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDrawer, setBulkDrawer] = useState<{ open: boolean; systemAction?: string }>({ open: false });
  const [terminate, setTerminate] = useState<EmployeeItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeItem | null>(null);
  const deleteMutation = useMutation({
    mutationFn: (target: EmployeeItem) => employeeService.delete(target.id, target.rowVersion),
    onSuccess: () => {
      toast.success('Đã ngưng sử dụng hồ sơ.');
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['hrm-employees'] });
    },
    onError: (err: any) => toast.error(err?.message || 'Không ngưng được hồ sơ.'),
  });

  const handleRowAlert = (kind: RowAlertKind, e: EmployeeItem) => {
    if ((kind === 'ContractExpiring' || kind === 'NoContract') && canCreateAction && e.status !== 'Resigned') {
      setRecord({ employeeId: e.id, action: 'RENEW_CONTRACT' });
    } else if (kind === 'ProbationEnding' && canCreateAction && e.status !== 'Resigned') {
      setRecord({ employeeId: e.id, action: 'CONFIRM_PROBATION' });
    } else if (kind === 'ContractUnsigned') {
      navigate(`${employeeProfilePath(e.id)}?tab=legal`);
    } else if (kind === 'PendingAction') {
      navigate(`${employeeProfilePath(e.id)}?tab=work`);
    } else if (kind === 'LeavingSoon') {
      navigate(`/hrm/offboarding?searchTerm=${encodeURIComponent(e.employeeCode)}`);
    } else {
      navigate(`${employeeProfilePath(e.id)}?tab=legal`);
    }
  };

  // Tiếp nhận + bản nháp (UX-08)
  const [onboarding, setOnboarding] = useState<{ open: boolean; draftId: string | null; key: number }>({ open: false, draftId: null, key: 0 });
  const { data: drafts = [] } = useOnboardingDrafts();
  const openOnboarding = (draftId: string | null) => setOnboarding((o) => ({ open: true, draftId, key: o.draftId === draftId && !o.open ? o.key : o.key + 1 }));
  const [draftsMenuOpen, setDraftsMenuOpen] = useState(false);
  const [draftToDelete, setDraftToDelete] = useState<{ id: string; displayName: string; updatedAtUtc: string } | null>(null);
  const deleteDraft = useMutation({
    mutationFn: (id: string) => hrmProfileService.deleteDraft(id),
    onSuccess: () => {
      toast.success('Đã bỏ bản nháp tiếp nhận.');
      setDraftToDelete(null);
      queryClient.invalidateQueries({ queryKey: ['hrm-onboarding-drafts'] });
    },
    onError: (err: any) => toast.error(err?.message || 'Không bỏ được bản nháp.'),
  });

  // Liên kết sâu `/hrm/employees?action=onboard` → mở ngay màn Tiếp nhận (để menu / màn khác dẫn thẳng tới).
  const [urlAction, setUrlAction] = useUrlState('action');
  useEffect(() => {
    if (urlAction !== 'onboard') return;
    if (canCreateEmployee) openOnboarding(null);
    else toast.error('Bạn chưa được cấp quyền tiếp nhận nhân sự (hrm.employee.create).');
    setUrlAction('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlAction, canCreateEmployee]);

  // Cột hiển thị (nút "Cột") — lưu theo trình duyệt
  const [visibleIds, setVisibleIds] = useState<string[]>(loadVisibleColumns);
  const setColumns = (ids: string[]) => { setVisibleIds(ids); saveVisibleColumns(ids); };
  const columns = EMPLOYEE_COLUMNS.filter((c) => visibleIds.includes(c.id));
  const isCustomColumns =
    visibleIds.length !== DEFAULT_VISIBLE_COLUMNS.length ||
    visibleIds.some((id) => !DEFAULT_VISIBLE_COLUMNS.includes(id));
  const today = new Date().toLocaleDateString('en-CA');
  const colSpan = columns.length + 3;

  const hasExtraFilter = Boolean(filters.department || filters.employeeRoleType || filters.isSalesman !== undefined);
  const isFiltering = Boolean(searchText || orgUnitId || hasExtraFilter || chip !== 'all');
  const resetAllFilters = () => {
    setChip('all');
    setSearchText('');
    setOrgUnitId('');
    setFilters(DEFAULT_FILTERS);
  };

  /*
   * QUY TẮC 2 HÀNG (Rule 25 mục 4–5): chỉ MỘT thanh công cụ phía trên dữ liệu, không xuống dòng.
   * Chế độ Bảng: hai cụm dưới đây được ghép vào toolbar của lưới (toolbarExtraLeft/Right của BaseDataGrid),
   * nên không còn hàng icon công cụ lưới riêng. Chế độ Thẻ / lỗi / chưa có dữ liệu: trang tự dựng toolbar.
   * Cụm trái cuộn ngang (flex-1 min-w-0 overflow-x-auto); cụm phải shrink-0.
   */
  const toolbarLeft = (
    <>
      <div
        className="w-36 shrink-0 sm:w-44 2xl:w-60"
        title="Tìm theo họ tên (có hoặc không dấu), mã nhân viên, số điện thoại hoặc số CCCD (phím tắt /)"
      >
        <SearchInput
          value={searchText}
          onChange={setSearchText}
          onClear={() => setSearchText('')}
          placeholder="Tìm tên, mã NV, SĐT…"
          aria-label="Tìm nhân sự"
        />
      </div>

      <ChoiceButtons
        size="sm"
        ariaLabel="Trạng thái làm việc"
        value={activeLifecycle ? chip : ''}
        options={LIFECYCLE_OPTIONS}
        onChange={(id) => {
          setChip(id);
          setFilters((f) => ({ ...f, status: undefined, page: 1 }));
        }}
        className="shrink-0"
      />

      <div className="hidden w-48 shrink-0 2xl:block">
        <OrgUnitTreeSelect
          placeholder="Mọi đơn vị"
          value={orgUnitId || null}
          onChange={(id: string, node?: any) => {
            setOrgUnitId(id || '');
            setFilters((f) => ({ ...f, department: node ? node.name : undefined, page: 1 }));
          }}
          clearable
          size="sm"
        />
      </div>

      {/* Lọc nhanh việc cần Phòng Nhân sự xử lý (HRM-EMP-001 mục 9.3) */}
      <div className="inline-flex shrink-0 items-center gap-0.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className={
                activeAlert
                  ? 'border-amber-400 bg-amber-50 font-semibold text-amber-900 hover:border-amber-500 hover:bg-amber-100/80 dark:border-amber-500/70 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-950/70'
                  : 'border-dashed border-amber-300/90 bg-amber-50/50 text-amber-800 hover:border-amber-400 hover:bg-amber-100/60 hover:text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/25 dark:text-amber-300 dark:hover:bg-amber-950/45'
              }
              title="Lọc nhanh các hồ sơ cần Phòng Nhân sự xử lý"
            >
              <Zap className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true" />
              <span>{activeAlert ? activeAlert.label : 'Cần xử lý'}</span>
              <ChevronDown className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuLabel className="text-[11px] uppercase tracking-wider text-slate-400">
              Lọc nhanh việc cần làm (HR)
            </DropdownMenuLabel>
            {ALERT_PRESETS.map((preset) => {
              const selected = chip === preset.id;
              return (
                <DropdownMenuItem
                  key={preset.id}
                  onSelect={() => {
                    setChip(selected ? 'all' : preset.id);
                    setFilters((f) => ({ ...f, status: undefined, page: 1 }));
                  }}
                  className="flex cursor-pointer items-center justify-between gap-2 text-xs"
                >
                  <span className="flex items-center gap-2">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${preset.dotClass}`} aria-hidden="true" />
                    <span className={selected ? 'font-semibold text-blue-700 dark:text-sky-300' : ''}>{preset.label}</span>
                  </span>
                  {selected && <Check className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />}
                </DropdownMenuItem>
              );
            })}
            <DropdownMenuSeparator />
            {activeAlert && (
              <DropdownMenuItem onSelect={() => setChip('all')} className="cursor-pointer text-xs text-slate-600 dark:text-slate-300">
                Bỏ lọc cảnh báo
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => navigate('/hrm')} className="cursor-pointer text-xs font-medium text-blue-600 dark:text-sky-400">
              Mở Việc cần làm nhân sự →
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {activeAlert && (
          <Button
            variant="ghost"
            size="sm"
            className="w-8 shrink-0 px-0 text-amber-700 hover:text-rose-700 dark:text-amber-300"
            onClick={() => setChip('all')}
            title="Bỏ lọc cảnh báo"
            aria-label="Bỏ lọc cảnh báo"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      {/* Chế độ Thẻ: chọn cả trang + sắp xếp nằm ngay trên thanh này (không tạo hàng thứ 3) */}
      {isCardView && items.length > 0 && (
        <>
          <span role="separator" aria-orientation="vertical" className="h-4 w-0 shrink-0 border-l border-slate-200 dark:border-slate-700" />
          <EmployeeCardToolbarControls
            items={items}
            selectable={canCreateAction}
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            sortBy={filters.sortBy}
            sortOrder={filters.sortOrder}
            onSortChange={(sortBy, sortOrder) => setFilters((f) => ({ ...f, sortBy, sortOrder, page: 1 }))}
          />
        </>
      )}
    </>
  );

  const toolbarRight = (
    <div className="flex shrink-0 items-center gap-1 border-l border-slate-100 pl-2 dark:border-slate-800">
      {isFiltering && (
        <Button
          variant="ghost"
          size="sm"
          className="shrink-0 px-2 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
          onClick={resetAllFilters}
          title="Xóa toàn bộ bộ lọc"
          aria-label="Xóa toàn bộ bộ lọc"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Xóa lọc</span>
        </Button>
      )}

      <QuickFilterPopover
        query={{
          department: filters.department || '',
          employeeRoleType: filters.employeeRoleType || '',
          isSalesman: filters.isSalesman === true ? 'true' : '',
        }}
        storageKey="shd_filters_employees_v2"
        matchCount={paged?.totalItems}
        className={!hasExtraFilter ? 'border-transparent bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100' : undefined}
        onChange={(patch) => {
          if ('department' in patch && !patch.department) setOrgUnitId('');
          setFilters((f) => ({
            ...f,
            ...('department' in patch ? { department: patch.department || undefined } : {}),
            ...('employeeRoleType' in patch ? { employeeRoleType: patch.employeeRoleType || undefined } : {}),
            ...('isSalesman' in patch ? { isSalesman: patch.isSalesman === 'true' ? true : undefined } : {}),
            page: 1,
          }));
        }}
        fields={[
          {
            id: 'department',
            label: 'Đơn vị / Phòng ban',
            icon: Building2,
            renderEditor: () => (
              <div className="p-2">
                <OrgUnitTreeSelect
                  size="sm"
                  placeholder="Mọi đơn vị"
                  value={orgUnitId || null}
                  onChange={(id: string, node?: any) => {
                    setOrgUnitId(id || '');
                    setFilters((f) => ({ ...f, department: node ? node.name : undefined, page: 1 }));
                  }}
                  clearable
                />
              </div>
            ),
          },
          {
            id: 'employeeRoleType', label: 'Vai trò', icon: Briefcase,
            options: [
              { value: 'Salesman', label: 'Tư vấn tuyển sinh' },
              { value: 'ProcessingOfficer', label: 'Xử lý hồ sơ' },
              { value: 'Teacher', label: 'Giáo viên' },
              { value: 'Manager', label: 'Quản lý' },
              { value: 'Accountant', label: 'Kế toán' },
              { value: 'Other', label: 'Khác' },
            ],
          },
          { id: 'isSalesman', label: 'Nhận lead', icon: UserCheck, options: [{ value: 'true', label: 'Chỉ người nhận lead tuyển sinh' }] },
        ]}
      />

      <div role="group" aria-label="Chế độ hiển thị" className="inline-flex shrink-0 items-center gap-0.5">
        <Button
          variant={isCardView ? 'ghost' : 'outline'}
          size="sm"
          className={`w-8 px-0 ${isCardView ? 'text-slate-500 dark:text-slate-400' : 'text-blue-700 dark:text-sky-400'}`}
          aria-pressed={!isCardView}
          onClick={() => setViewMode('table')}
          title="Xem dạng bảng"
          aria-label="Xem dạng bảng"
        >
          <Table2 className="h-4 w-4" />
        </Button>
        <Button
          variant={isCardView ? 'outline' : 'ghost'}
          size="sm"
          className={`w-8 px-0 ${isCardView ? 'text-blue-700 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'}`}
          aria-pressed={isCardView}
          onClick={() => setViewMode('cards')}
          title="Xem dạng thẻ hồ sơ"
          aria-label="Xem dạng thẻ hồ sơ"
        >
          <LayoutGrid className="h-4 w-4" />
        </Button>
      </div>

      {!isCardView && (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="relative hidden w-8 shrink-0 px-0 text-slate-500 sm:inline-flex dark:text-slate-400"
            aria-label={`Chọn cột hiển thị (đang hiện ${columns.length}/${EMPLOYEE_COLUMNS.length} cột)`}
            title={`Cột hiển thị (${columns.length}/${EMPLOYEE_COLUMNS.length} cột)`}
          >
            <Columns3 className="h-4 w-4" />
            {isCustomColumns && (
              <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-sky-400" aria-hidden="true" />
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-[70dvh] w-64 overflow-y-auto">
          <DropdownMenuLabel className="flex items-center justify-between">
            <span>Cột hiển thị</span>
            <span className="font-mono text-[11px] font-normal tabular-nums text-slate-400">
              {columns.length}/{EMPLOYEE_COLUMNS.length}
            </span>
          </DropdownMenuLabel>
          {EMPLOYEE_COLUMNS.map((c) => (
            <DropdownMenuCheckboxItem key={c.id} checked={visibleIds.includes(c.id)}
              onSelect={(ev) => ev.preventDefault()}
              onCheckedChange={(on) => setColumns(on
                ? EMPLOYEE_COLUMNS.filter((x) => x.id === c.id || visibleIds.includes(x.id)).map((x) => x.id)
                : visibleIds.filter((id) => id !== c.id))}>
              {c.label}
            </DropdownMenuCheckboxItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={(ev) => { ev.preventDefault(); setColumns(EMPLOYEE_COLUMNS.map((c) => c.id)); }}>Hiện tất cả</DropdownMenuItem>
          <DropdownMenuItem onSelect={(ev) => { ev.preventDefault(); setColumns(DEFAULT_VISIBLE_COLUMNS); }}>Khôi phục mặc định</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      )}

      <Button
        variant="ghost"
        size="sm"
        className="hidden w-8 shrink-0 px-0 text-slate-500 sm:inline-flex dark:text-slate-400"
        onClick={() => refetch()}
        aria-label="Làm mới dữ liệu"
        title="Làm mới dữ liệu"
        disabled={isFetching}
      >
        <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
      </Button>
    </div>
  );

  /** Lưới Bảng hiển thị (kể cả khi đang tải / lọc ra 0 dòng) → toolbar nằm trong lưới; ô tìm không bị gắn lại khi gõ. */
  const gridIntegrated = !isCardView && !isError && (isLoading || items.length > 0 || isFiltering);

  const pagination = (
    <ServerPagination
      page={query.page ?? 1}
      pageSize={query.pageSize ?? 25}
      totalItems={paged?.totalItems ?? 0}
      isFetching={isFetching}
      itemLabel="nhân sự"
      onPageChange={(page) => setFilters((f) => ({ ...f, page }))}
      onPageSizeChange={(pageSize) => setFilters((f) => ({ ...f, pageSize, page: 1 }))}
    />
  );

  return (
    <PageContainer
      title="Danh sách nhân sự"
      compact
      breadcrumbs={[{ label: 'Nhân sự', href: '/hrm' }, { label: 'Danh sách nhân sự' }]}
      headerMeta={<span className="whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400">{totalItems.toLocaleString('vi-VN')} nhân sự</span>}
      actions={
        <div className="flex items-center gap-2">
          {drafts.length > 0 && (
            <DropdownMenu open={draftsMenuOpen} onOpenChange={setDraftsMenuOpen}>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">Bản nháp ({drafts.length})</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuLabel>Tiếp nhận đang làm dở</DropdownMenuLabel>
                {drafts.map((d) => (
                  <DropdownMenuItem key={d.id} onSelect={() => openOnboarding(d.id)} className="flex items-start justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{d.displayName}</span>
                      <span className="block text-xs text-slate-500">Lưu lúc {formatDateTime(d.updatedAtUtc)}</span>
                    </span>
                    <Button
                      variant="ghost"
                      size="xs"
                      className="shrink-0 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      aria-label={`Bỏ bản nháp ${d.displayName}`}
                      onClick={(ev) => {
                        ev.preventDefault();
                        ev.stopPropagation();
                        setDraftsMenuOpen(false);
                        setDraftToDelete(d);
                      }}
                    >
                      Bỏ
                    </Button>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Can permission="hrm.employee.create">
            <Button size="sm" className="gap-1.5" onClick={() => openOnboarding(null)}>
              <Plus className="h-4 w-4" /> Tiếp nhận nhân sự
            </Button>
          </Can>
        </div>
      }
    >
      {/* Khung bảng tích hợp thanh công cụ phẳng ngay đầu thẻ (Phương án A — xóa bỏ hộp lồng hộp, tuân thủ Quy tắc 2 Hàng) */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {!gridIntegrated && (
          <div
            role="toolbar"
            aria-label="Bộ lọc nhân sự"
            className="flex min-w-0 items-center gap-2 border-b border-slate-200/80 bg-white px-3 py-1.5 short:py-1 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none">{toolbarLeft}</div>
            {toolbarRight}
          </div>
        )}

        {/* Rule 25 mục 4–5: lưới cao theo màn hình, tiêu đề cột dính khi cuộn, tích hợp đầy đủ BaseDataGrid */}
        {isError ? (
          <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được danh sách nhân sự" />
        ) : !gridIntegrated && isLoading ? (
          <TableSkeleton rows={10} cols={Math.min(colSpan, 6)} />
        ) : !gridIntegrated && items.length === 0 ? (
          isFiltering ? (
            <EmptyState
              className="m-3 short:m-2"
              icon={<SearchX className="h-5 w-5" />}
              title="Không tìm thấy nhân sự nào"
              description="Thử bỏ bớt bộ lọc hoặc tìm bằng số điện thoại / CCCD."
              action={{ label: 'Xóa toàn bộ bộ lọc', onClick: resetAllFilters, icon: <RotateCcw className="h-3.5 w-3.5" /> }}
            />
          ) : (
            <EmptyState
              className="m-3 short:m-2"
              icon={<Users className="h-5 w-5" />}
              title="Chưa có nhân sự nào"
              description="Bắt đầu bằng việc tiếp nhận nhân sự đầu tiên của đơn vị."
              action={canCreateEmployee ? { label: 'Tiếp nhận nhân sự', onClick: () => openOnboarding(null), icon: <Plus className="h-4 w-4" /> } : undefined}
            />
          )
        ) : isCardView ? (
          <EmployeeCardProfileGrid
            items={items}
            today={today}
            isLoading={isLoading}
            selectable={canCreateAction}
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            onAlertClick={handleRowAlert}
            onRecordChange={(employeeId, action) => setRecord({ employeeId, action })}
            onTerminate={setTerminate}
            onDelete={setDeleteTarget}
          />
        ) : (
          <HrmDataTable<EmployeeItem>
            fit
            footer={pagination}
            gridStorageKey="hrm_employees_directory"
            toolbarExtraLeft={toolbarLeft}
            toolbarExtraRight={toolbarRight}
            loading={isLoading}
            emptyText="Không tìm thấy nhân sự nào — thử bỏ bớt bộ lọc (nút Xóa lọc) hoặc tìm bằng số điện thoại / CCCD."
            rows={items}
            rowKey={(e) => e.id}
            selectable={canCreateAction}
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            isRowSelectable={(e) => e.status !== 'Resigned'}
            today={today}
            onRowClick={(e) => navigate(employeeProfilePath(e.id))}
            serverSort={{
              sort: filters.sortBy
                ? { key: filters.sortBy, dir: filters.sortOrder === 'ASC' ? 'asc' : 'desc' }
                : null,
              onChange: (next) =>
                setFilters((f) => ({
                  ...f,
                  page: 1,
                  sortBy: next?.key ?? 'CreatedAtUtc',
                  sortOrder: next ? (next.dir === 'asc' ? 'ASC' : 'DESC') : 'DESC',
                })),
              keys: ['FullName', 'Status', 'CreatedAtUtc', ...EMPLOYEE_COLUMNS.map((c) => c.sortKey).filter((k): k is string => Boolean(k))],
            }}
            first={{
              label: 'Họ tên',
              sortKey: 'FullName',
              sortValue: (e) => `${e.fullName} ${e.employeeCode}`,
              render: (e) => {
                return (
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-tr from-blue-700 to-indigo-600 text-2xs font-bold text-white">
                      {`${e.lastName?.[0] ?? ''}${e.firstName?.[0] ?? ''}`.toUpperCase() || 'NV'}
                    </div>
                    <span className="inline-flex min-w-0 items-start gap-1">
                      <EmployeeNameTag
                        name={e.fullName}
                        code={e.employeeCode}
                        employeeId={e.id}
                        to={employeeProfilePath(e.id)}
                        layout="stacked"
                      />
                      {e.userId && (
                        <span title="Có tài khoản đăng nhập" className="shrink-0 pt-0.5">
                          <Shield className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" aria-label="Có tài khoản đăng nhập" />
                        </span>
                      )}
                    </span>
                  </div>
                );
              },
            }}
            columns={columns.map((c) => ({
              id: c.id,
              label: c.label,
              defaultVisible: true,
              sortKey: c.sortKey,
              render: (e, td) =>
                c.id === 'alerts' ? <RowAlerts e={e} onAlertClick={handleRowAlert} /> : c.render(e, td),
            }))}
            last={[
              {
                label: 'Trạng thái',
                sortKey: 'Status',
                sortValue: (e) => e.statusName ?? EMPLOYEE_STATUS_LABELS[e.status]?.label ?? e.status,
                render: (e) => <HrmStatusBadge map={EMPLOYEE_STATUS_LABELS} code={e.status} label={e.statusName} tone={e.statusTone} />,
              },
              {
                label: 'Thao tác',
                align: 'right',
                render: (e) => {
                  const resigned = e.status === 'Resigned';
                  const open = () => navigate(employeeProfilePath(e.id));
                  return (
                    <div onClick={(ev) => ev.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="sm" aria-label={`Thao tác với ${e.fullName}`}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                          <DropdownMenuItem onSelect={open}>Mở hồ sơ</DropdownMenuItem>
                          {!resigned && (
                            <Can permission="hrm.action.create">
                              <DropdownMenuItem onSelect={() => setRecord({ employeeId: e.id })}>Ghi nhận thay đổi</DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => setRecord({ employeeId: e.id, action: 'RENEW_CONTRACT' })}>Ký tiếp hợp đồng</DropdownMenuItem>
                              {e.status === 'Probation' && (
                                <DropdownMenuItem onSelect={() => setRecord({ employeeId: e.id, action: 'CONFIRM_PROBATION' })}>Công nhận hết thử việc</DropdownMenuItem>
                              )}
                            </Can>
                          )}
                          {!resigned && (
                            <Can permission="hrm.offboarding.manage">
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-rose-600 focus:text-rose-700" onSelect={() => setTerminate(e)}>Nghỉ việc</DropdownMenuItem>
                            </Can>
                          )}
                          <Can permission="hrm.employee.delete">
                            <DropdownMenuItem className="text-slate-500" onSelect={() => setDeleteTarget(e)}>Ngưng sử dụng hồ sơ (nhập nhầm)</DropdownMenuItem>
                          </Can>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  );
                },
              },
            ]}
          />
        )}
          <HrmBulkActionToolbar
            selectedCount={selectedIds.length}
            onClear={() => setSelectedIds([])}
            onQuickAction={(sa) => setBulkDrawer({ open: true, systemAction: sa })}
            onDownloadExcelTemplate={() =>
              hrActionBulkService
                .downloadExcelTemplate({ employeeIds: selectedIds, legalEntityId: filters.legalEntityId })
                .catch((err) => toast.error(err?.message || 'Không tải được file mẫu Excel.'))
            }
          />
          {/* Dạng bảng: phân trang nằm trong chân lưới (prop footer). Dạng thẻ: phân trang riêng dưới danh sách. */}
          {isCardView && <div className="border-t border-slate-100 px-4 py-2 dark:border-slate-800">{pagination}</div>}
      </div>

      {record && (
        <RecordChangeDrawer isOpen employeeId={record.employeeId} initialSystemAction={record.action} onClose={() => setRecord(null)}
          onTerminate={() => { const emp = items.find((x) => x.id === record.employeeId); setRecord(null); if (emp) setTerminate(emp); }} />
      )}
      <BulkActionDrawer
        isOpen={bulkDrawer.open}
        onClose={() => setBulkDrawer({ open: false })}
        initialMode="BulkSelection"
        initialSystemAction={bulkDrawer.systemAction}
        initialEmployees={items
          .filter((e) => selectedIds.includes(e.id))
          .map((e) => ({
            id: e.id,
            employeeCode: e.employeeCode,
            fullName: e.fullName,
            department: e.department,
            jobTitle: e.jobTitle,
          }))}
        onCreated={(res) => {
          setSelectedIds([]);
          navigate(`/hrm/work-history?tab=batches`);
          toast.info(`Đã chuyển sang theo dõi đợt ${res.batchCode}.`);
        }}
      />
      {terminate && (
        <TerminateEmploymentModal isOpen employeeId={terminate.id} fullName={terminate.fullName} hasUserAccount={Boolean(terminate.userId)} onClose={() => setTerminate(null)} />
      )}
      <EmployeeOnboardingModal
        key={onboarding.key}
        isOpen={onboarding.open}
        draftId={onboarding.draftId}
        onClose={() => setOnboarding((o) => ({ ...o, open: false }))}
        onSuccess={(newId) => {
          setOnboarding((o) => ({ open: false, draftId: null, key: o.key + 1 }));
          navigate(employeeProfilePath(newId));
        }}
      />
      <ConfirmDialog
        isOpen={Boolean(draftToDelete)}
        title="Bỏ bản nháp tiếp nhận?"
        message={`Bản nháp "${draftToDelete?.displayName ?? ''}" (lưu lúc ${draftToDelete ? formatDateTime(draftToDelete.updatedAtUtc) : ''}) sẽ bị xoá vĩnh viễn — mọi thông tin đã nhập không khôi phục được.`}
        confirmLabel="Bỏ bản nháp"
        cancelLabel="Giữ lại"
        variant="danger"
        isLoading={deleteDraft.isPending}
        onConfirm={() => draftToDelete && deleteDraft.mutate(draftToDelete.id)}
        onClose={() => setDraftToDelete(null)}
      />
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Ngưng sử dụng hồ sơ?"
        message={`Chỉ dùng khi tạo nhầm hồ sơ ${deleteTarget?.fullName ?? ''} (${deleteTarget?.employeeCode ?? ''}). Người nghỉ việc thì dùng "Nghỉ việc".`}
        confirmLabel="Ngưng sử dụng"
        cancelLabel="Không"
        variant="danger"
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
      />
    </PageContainer>
  );
};
