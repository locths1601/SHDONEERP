import React, { useEffect, useMemo, useState } from 'react';
import { DoorOpen, FileSpreadsheet, RefreshCw, RotateCcw, Rows3, SlidersHorizontal } from 'lucide-react';
import { Button, ChoiceButtons, CustomSelect, DatePicker, EmptyState, PageContainer, SearchInput, StatusBadge } from '@/components/common';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Can } from '@/components/common/AuthGuards';
import { ServerPagination } from '@/components/common/ServerPagination';
import { formatUtcDateTime } from '@/lib/utils';
import { ColumnPicker, Dash, HrmDataTable, useGridColumns, type GridColumn, type SortState } from '@/pages/hrm/components/columns';
import {
  CASE_STATUS, CHANNEL_LABELS, LOCK_MODE_LABELS, daysBetween, dmy, todayIso, useOffboardingList,
  type OffboardingListItem, type OffboardingListQuery, type OffboardingStatus,
} from '../api';
import { CaseStatusPill, OffboardingCaseDrawer } from '../components';
import { EXIT_STATUS, type ExitInterviewStatus } from '../exitInterviewApi';
import { OffboardingImportModal } from '../list/OffboardingImportModal';
import { QuickOffboardingRow } from '../list/QuickOffboardingRow';
import { QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { useLegalEntityLookup } from '@/features/hrm-shared/useLegalEntityLookup';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';

const sv = (v?: string | null) => v ?? undefined;
const ALL = '__all__';

/** Mỗi cột một trường (quy ước lưới HRM). */
export const OFFBOARDING_COLUMNS: GridColumn<OffboardingListItem>[] = [
  { id: 'code', label: 'Mã NV', defaultVisible: false, sortKey: 'code', sortValue: (r) => r.employeeCode, render: (r) => <span className="font-mono">{r.employeeCode}</span> },
  { id: 'caseNumber', label: 'Số hồ sơ', defaultVisible: true, sortKey: 'caseNumber', sortValue: (r) => r.caseNumber, render: (r) => <span className="whitespace-nowrap font-mono">{r.caseNumber}</span> },
  { id: 'jobTitle', label: 'Vị trí', defaultVisible: false, sortKey: 'jobTitle', sortValue: (r) => sv(r.jobTitle), render: (r) => r.jobTitle || <Dash /> },
  { id: 'department', label: 'Đơn vị', defaultVisible: true, sortKey: 'department', sortValue: (r) => sv(r.department), render: (r) => r.department || <Dash /> },
  { id: 'legalEntity', label: 'Pháp nhân', defaultVisible: false, sortKey: 'legalEntity', sortValue: (r) => r.legalEntityName, render: (r) => r.legalEntityName },
  { id: 'submitted', label: 'Ngày nộp đơn', defaultVisible: true, sortKey: 'submitted', sortValue: (r) => r.submittedDate, render: (r) => <span className="whitespace-nowrap tabular-nums">{dmy(r.submittedDate)}</span> },
  { id: 'lastDay', label: 'Ngày làm việc cuối', defaultVisible: true, sortKey: 'lastDay', sortValue: (r) => r.lastDay, render: (r) => <span className="whitespace-nowrap tabular-nums font-medium">{dmy(r.lastDay)}</span> },
  {
    id: 'daysLeft', label: 'Còn lại', defaultVisible: true, align: 'right', sortKey: 'daysLeft', sortValue: (r) => daysBetween(todayIso(), r.lastDay),
    render: (r, today) => {
      if (!['InApproval', 'Recorded', 'Draft'].includes(r.status)) return <Dash />;
      const d = daysBetween(today, r.lastDay);
      return <span className={`whitespace-nowrap tabular-nums ${d <= 7 ? 'font-semibold text-rose-600 dark:text-rose-400' : ''}`}>{d < 0 ? 'Đã qua' : `${d} ngày`}</span>;
    },
  },
  { id: 'notice', label: 'Báo trước (ngày)', defaultVisible: false, align: 'right', sortKey: 'notice', sortValue: (r) => daysBetween(r.submittedDate, r.lastDay), render: (r) => <span className="tabular-nums">{daysBetween(r.submittedDate, r.lastDay)}</span> },
  { id: 'reason', label: 'Lý do', defaultVisible: true, sortKey: 'reason', sortValue: (r) => r.reasonName, render: (r) => r.reasonName },
  { id: 'rehire', label: 'Tái tuyển', defaultVisible: false, sortKey: 'rehire', sortValue: (r) => (r.rehireEligible ? 1 : 0), render: (r) => (r.rehireEligible ? 'Có' : 'Không') },
  { id: 'exit', label: 'Cần phỏng vấn', defaultVisible: false, sortKey: 'exit', sortValue: (r) => (r.exitInterviewRequired ? 1 : 0), render: (r) => (r.exitInterviewRequired ? 'Cần' : 'Không') },
  {
    id: 'exitStatus', label: 'Phiếu phỏng vấn', defaultVisible: true, sortKey: 'exitStatus', sortValue: (r) => sv(r.exitInterviewStatus),
    render: (r) => {
      const st = r.exitInterviewStatus as ExitInterviewStatus | null | undefined;
      return st && EXIT_STATUS[st] ? <StatusBadge status={st} label={EXIT_STATUS[st].label} tone={EXIT_STATUS[st].tone} size="sm" /> : <Dash />;
    },
  },
  { id: 'lock', label: 'Khóa tài khoản', defaultVisible: false, sortKey: 'lock', sortValue: (r) => sv(r.accountLockMode), render: (r) => (r.accountLockMode ? LOCK_MODE_LABELS[r.accountLockMode] : <Dash />) },
  { id: 'channel', label: 'Kênh tạo', defaultVisible: true, sortKey: 'channel', sortValue: (r) => r.channel, render: (r) => <span className="whitespace-nowrap">{CHANNEL_LABELS[r.channel] ?? r.channel}</span> },
  { id: 'step', label: 'Bước đang chờ', defaultVisible: true, sortKey: 'step', sortValue: (r) => sv(r.currentStepName), render: (r) => r.currentStepName || <Dash /> },
  { id: 'approver', label: 'Người duyệt', defaultVisible: false, sortKey: 'approver', sortValue: (r) => sv(r.currentApprover), render: (r) => r.currentApprover || <Dash /> },
  {
    id: 'due', label: 'Hạn duyệt', defaultVisible: false, sortKey: 'due', sortValue: (r) => sv(r.dueAtUtc),
    render: (r, today) => (r.dueAtUtc
      ? <span className={`whitespace-nowrap tabular-nums ${r.dueAtUtc.slice(0, 10) < today ? 'font-semibold text-rose-600 dark:text-rose-400' : ''}`}>{dmy(r.dueAtUtc)}</span>
      : <Dash />),
  },
  { id: 'createdBy', label: 'Người tạo', defaultVisible: false, sortKey: 'createdBy', sortValue: (r) => sv(r.createdByName), render: (r) => r.createdByName || <Dash /> },
  { id: 'createdAt', label: 'Thời điểm tạo', defaultVisible: false, sortKey: 'createdAt', sortValue: (r) => r.createdAtUtc, render: (r) => <span className="whitespace-nowrap tabular-nums">{formatUtcDateTime(r.createdAtUtc)}</span> },
];

const STATUS_OPTIONS = (Object.keys(CASE_STATUS) as OffboardingStatus[]).map((s) => ({ value: s, label: CASE_STATUS[s].label }));

/** Cột sắp xếp được phía server (whitelist của sp_Hrm_Offboarding_GetPagedList). */
const SERVER_SORT: Record<string, string> = {
  name: 'EmployeeName', caseNumber: 'CaseNumber', lastDay: 'LastDay', submitted: 'SubmittedDate', status: 'Status', createdAt: 'CreatedAtUtc',
};
const QUICK_KEY = 'shd.hrm.offboarding.quickRow.v1';
const LIST_DEFAULTS: OffboardingListQuery = { pageNumber: 1, pageSize: 25 };
const LIST_KINDS = { pageNumber: 'number', pageSize: 'number', openOnly: 'boolean' } as const;
const LIST_KEYS: Array<keyof OffboardingListQuery & string> = ['legalEntityId', 'status', 'channel', 'searchTerm', 'openOnly', 'lastDayFrom', 'lastDayTo', 'sortBy', 'sortOrder', 'pageNumber', 'pageSize'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const readQuick = () => {
  try { return localStorage.getItem(QUICK_KEY) === '1'; } catch { return false; }
};

/**
 * HRM → Hồ sơ nghỉ việc (E5.2): mọi hồ sơ (tự tạo, HR tạo, tạo nhanh, nhập file) theo pháp nhân được xem.
 * Phân trang / lọc / sắp xếp phía server (SP). Rule 25: header + 1 thanh công cụ; dòng tạo nhanh chỉ hiện khi người dùng bật (ghi nhớ).
 */
export const OffboardingListPage: React.FC = () => {
  // Bộ lọc nằm trên URL (Rule 25 mục 2) — cũng là cách "Việc cần làm hôm nay" mở sẵn ?status=Recorded&lastDayFrom=…
  const [rawQuery, setQuery] = useUrlQueryState<OffboardingListQuery>(LIST_DEFAULTS, LIST_KINDS, LIST_KEYS);
  const query = useMemo<OffboardingListQuery>(() => ({
    ...rawQuery,
    status: rawQuery.status && CASE_STATUS[rawQuery.status as OffboardingStatus] ? rawQuery.status : undefined,
    lastDayFrom: rawQuery.lastDayFrom && ISO_DATE.test(rawQuery.lastDayFrom) ? rawQuery.lastDayFrom : undefined,
    lastDayTo: rawQuery.lastDayTo && ISO_DATE.test(rawQuery.lastDayTo) ? rawQuery.lastDayTo : undefined,
  }), [rawQuery]);
  const [search, setSearch] = useState(query.searchTerm ?? '');
  const [sort, setSort] = useState<SortState>(() => {
    const key = Object.keys(SERVER_SORT).find((k) => SERVER_SORT[k] === query.sortBy);
    return key ? { key, dir: query.sortOrder === 'ASC' ? 'asc' : 'desc' } : null;
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(readQuick);
  const set = (patch: Partial<OffboardingListQuery>) => setQuery((q) => ({ ...q, pageNumber: 1, ...patch }));

  useEffect(() => {
    const term = search.trim() || undefined;
    const t = setTimeout(() => setQuery((q) => (q.searchTerm === term ? q : { ...q, pageNumber: 1, searchTerm: term })), 300);
    return () => clearTimeout(t);
  }, [search]);
  const toggleQuick = () => setQuickOpen((v) => {
    try { localStorage.setItem(QUICK_KEY, v ? '0' : '1'); } catch { /* bộ nhớ trình duyệt bị chặn — chỉ nhớ trong phiên */ }
    return !v;
  });
  const onSort = (next: SortState) => {
    setSort(next);
    set({ sortBy: next ? SERVER_SORT[next.key] : undefined, sortOrder: next ? (next.dir === 'asc' ? 'ASC' : 'DESC') : undefined });
  };

  const { data: legalEntities = [] } = useLegalEntityLookup();
  const { data: page, isLoading, isError, error, refetch, isFetching } = useOffboardingList(query);
  const rows = page?.items ?? [];
  const total = page?.totalItems ?? 0;
  const grid = useGridColumns('shd.hrm.offboarding.columns.v2', OFFBOARDING_COLUMNS);

  const hasActiveFilters = Boolean(query.searchTerm || query.legalEntityId || query.status || query.channel || query.lastDayFrom || query.lastDayTo);
  const resetFilters = () => {
    setSearch('');
    setQuery((q) => ({
      pageNumber: 1,
      pageSize: q.pageSize ?? 25,
      sortBy: q.sortBy,
      sortOrder: q.sortOrder,
    }));
  };

  const PRIMARY_STATUS_TABS: { id: string; label: string }[] = [
    { id: '', label: 'Tất cả' },
    { id: 'InApproval', label: 'Chờ duyệt' },
    { id: 'Recorded', label: 'Đã ghi nhận' },
    { id: 'Closed', label: 'Đã đóng' },
  ];
  const extraFilterCount =
    (query.status && !PRIMARY_STATUS_TABS.some((t) => t.id === query.status) ? 1 : 0) +
    (query.channel ? 1 : 0) +
    (query.lastDayFrom || query.lastDayTo ? 1 : 0);

  /*
   * QUY TẮC 2 HÀNG: khi có lưới, cụm lọc của trang ghép vào CHÍNH toolbar của HrmDataTable (toolbarExtraLeft/Right);
   * chỉ khi lỗi / chưa có dữ liệu (không lọc) trang mới tự dựng toolbar.
   */
  const toolbarLeft = (
    <>
      <ChoiceButtons<string>
        size="sm"
        className="shrink-0"
        ariaLabel="Trạng thái hồ sơ nghỉ việc"
        value={PRIMARY_STATUS_TABS.some((t) => t.id === (query.status ?? '')) ? (query.status || ALL) : ''}
        onChange={(v) => set({ status: v === ALL ? undefined : (v as OffboardingStatus) })}
        options={PRIMARY_STATUS_TABS.map((t) => ({ value: t.id || ALL, label: t.label }))}
      />

      <span role="separator" aria-orientation="vertical" className="h-4 w-0 shrink-0 border-l border-slate-200 dark:border-slate-700" />

      <div className="w-44 shrink-0 sm:w-52 xl:w-64">
        <SearchInput
          value={search}
          onChange={setSearch}
          onClear={() => setSearch('')}
          placeholder="Họ tên, mã NV, số hồ sơ…"
          className="bg-slate-50/70 dark:bg-slate-800/50"
        />
      </div>

      <div className="w-40 shrink-0 xl:w-52">
        <CustomSelect size="sm" value={query.legalEntityId ?? ''} onChange={(v) => set({ legalEntityId: v || undefined })} ariaLabel="Pháp nhân" placeholder="Tất cả pháp nhân"
          options={[{ value: '', label: 'Tất cả pháp nhân' }, ...legalEntities.map((l) => ({ value: l.id, label: l.name }))]} />
      </div>
    </>
  );
  const toolbarRight = (
    <div className="flex shrink-0 items-center gap-1 border-l border-slate-100 pl-2 dark:border-slate-800">
      {hasActiveFilters && (
        <Button variant="ghost" size="sm" onClick={resetFilters} title="Xóa toàn bộ bộ lọc" aria-label="Xóa lọc"
          className="shrink-0 gap-1 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/40">
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Xóa lọc</span>
        </Button>
      )}

      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={`inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
              extraFilterCount > 0
                ? 'border-blue-300 bg-blue-50 font-semibold text-blue-700 dark:border-blue-700 dark:bg-blue-950/60 dark:text-sky-300'
                : 'border-transparent bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
            }`}
            title="Lọc nâng cao theo trạng thái khác, kênh tạo và khoảng ngày làm việc cuối"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Bộ lọc</span>
            {extraFilterCount > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">
                {extraFilterCount}
              </span>
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" sideOffset={6} className="z-50 w-80 space-y-3 p-3.5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">Bộ lọc hồ sơ nghỉ việc</span>
            {extraFilterCount > 0 && (
              <button
                type="button"
                onClick={() => set({ status: undefined, channel: undefined, lastDayFrom: undefined, lastDayTo: undefined })}
                className="text-[11px] font-semibold text-rose-600 hover:underline dark:text-rose-400 cursor-pointer"
              >
                Đặt lại
              </button>
            )}
          </div>
          <CustomSelect
            size="sm"
            label="Trạng thái chi tiết"
            value={query.status ?? ''}
            onChange={(v) => set({ status: (v as OffboardingStatus) || undefined })}
            options={[{ value: '', label: 'Mọi trạng thái' }, ...STATUS_OPTIONS]}
          />
          <CustomSelect
            size="sm"
            label="Kênh tạo"
            value={query.channel ?? ''}
            onChange={(v) => set({ channel: v || undefined })}
            options={[{ value: '', label: 'Mọi kênh tạo' }, ...Object.entries(CHANNEL_LABELS).map(([value, label]) => ({ value, label }))]}
          />
          <div className="grid grid-cols-2 gap-2">
            <DatePicker size="sm" label="Ngày cuối từ" value={query.lastDayFrom ?? ''} onChange={(v) => set({ lastDayFrom: v || undefined })} placeholder="Từ ngày" isClearable />
            <DatePicker size="sm" label="Đến ngày" value={query.lastDayTo ?? ''} onChange={(v) => set({ lastDayTo: v || undefined })} placeholder="Đến ngày" isClearable />
          </div>
        </PopoverContent>
      </Popover>

      <span role="separator" aria-orientation="vertical" className="mx-0.5 h-4 w-0 shrink-0 border-l border-slate-200 dark:border-slate-700" />

      <ColumnPicker columns={OFFBOARDING_COLUMNS} state={grid} />
      <Button
        variant="ghost"
        size="icon"
        onClick={() => refetch()}
        disabled={isFetching}
        className="h-[26px] w-[26px] text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        aria-label="Làm mới dữ liệu"
        title="Làm mới dữ liệu"
      >
        <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
      </Button>
    </div>
  );
  const gridIntegrated = !isError && (isLoading || rows.length > 0 || hasActiveFilters);

  return (
    <PageContainer compact title="Hồ sơ nghỉ việc" subtitle="Đơn nhân viên tự tạo, HR ghi nhận trực tiếp, tạo nhanh và nhập từ file"
      headerMeta={<span className="whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400">{total.toLocaleString('vi-VN')} hồ sơ</span>}
      breadcrumbs={[{ label: 'Trang chủ', href: '/' }, { label: 'Nhân sự (HRM)', href: '/hrm' }, { label: 'Hồ sơ nghỉ việc' }]}
      actions={
        <div className="flex items-center gap-2">
          <Can permission="hrm.offboarding.manage">
            <Button variant={quickOpen ? 'primary' : 'outline'} size="sm" className="gap-1.5" onClick={toggleQuick} aria-pressed={quickOpen}
              title="Bật / tắt dòng tạo nhanh trên đầu bảng" aria-label="Tạo nhanh">
              <Rows3 className="h-4 w-4" /><span className="hidden sm:inline">Tạo nhanh</span>
            </Button>
          </Can>
          <Can permission="hrm.offboarding.import">
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setImportOpen(true)} title="Nhập danh sách nghỉ việc từ Excel" aria-label="Nhập Excel">
              <FileSpreadsheet className="h-4 w-4" /><span className="hidden sm:inline">Nhập Excel</span>
            </Button>
          </Can>
        </div>
      }>
      <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {!gridIntegrated && (
          <div
            role="toolbar"
            aria-label="Bộ lọc hồ sơ nghỉ việc"
            className="flex min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 py-2 short:py-1.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none py-0.5">{toolbarLeft}</div>
            {toolbarRight}
          </div>
        )}

        <div>
          {quickOpen && <Can permission="hrm.offboarding.manage"><QuickOffboardingRow /></Can>}
          {isError ? (
            <QueryErrorState error={error} onRetry={() => refetch()} />
          ) : !gridIntegrated && isLoading ? (
            <TableSkeleton />
          ) : !gridIntegrated && rows.length === 0 ? (
            <EmptyState
              icon={<DoorOpen className="h-6 w-6" />}
              title={hasActiveFilters ? 'Không tìm thấy hồ sơ nghỉ việc phù hợp' : 'Chưa có hồ sơ nghỉ việc nào'}
              description={
                hasActiveFilters
                  ? 'Không có hồ sơ nào khớp với điều kiện tìm kiếm hoặc bộ lọc hiện tại.'
                  : 'Hồ sơ nghỉ việc sẽ xuất hiện khi nhân viên tự gửi đơn hoặc Phòng Nhân sự tạo trực tiếp / tạo nhanh / nhập Excel.'
              }
              action={hasActiveFilters ? (
                <Button variant="outline" size="sm" onClick={resetFilters}>Xóa bộ lọc</Button>
              ) : !quickOpen ? (
                <Can permission="hrm.offboarding.manage">
                  <Button size="sm" className="gap-1.5" onClick={toggleQuick}>
                    <Rows3 className="h-4 w-4" />Tạo nhanh hồ sơ nghỉ việc
                  </Button>
                </Can>
              ) : undefined}
            />
          ) : (
            <HrmDataTable fit toolbarExtraLeft={toolbarLeft} toolbarExtraRight={toolbarRight} loading={isLoading}
                emptyText="Không tìm thấy hồ sơ nghỉ việc phù hợp — thử bỏ bớt bộ lọc (nút Xóa lọc)."
                rows={rows} rowKey={(r) => r.id} columns={grid.visible} onRowClick={(r) => setOpenId(r.id)}
                serverSort={{ sort, onChange: onSort, keys: Object.keys(SERVER_SORT) }}
                first={{ label: 'Họ tên', sortKey: 'name', sortValue: (r) => r.employeeName,
                  render: (r) => <EmployeeNameTag employeeId={r.employeeId} name={r.employeeName} code={r.employeeCode} className="whitespace-nowrap" /> }}
                last={[{ label: 'Trạng thái', sortKey: 'status', sortValue: (r) => CASE_STATUS[r.status]?.label, render: (r) => <CaseStatusPill status={r.status} /> }]} />
          )}
          <ServerPagination page={query.pageNumber ?? 1} pageSize={query.pageSize ?? 25} totalItems={total} isFetching={isFetching} itemLabel="hồ sơ"
            onPageChange={(p) => setQuery((q) => ({ ...q, pageNumber: p }))} onPageSizeChange={(size) => set({ pageSize: size })} />
        </div>
      </div>
      <OffboardingCaseDrawer caseId={openId} onClose={() => setOpenId(null)} />
      <OffboardingImportModal isOpen={importOpen} onClose={() => setImportOpen(false)} />
    </PageContainer>
  );
};
