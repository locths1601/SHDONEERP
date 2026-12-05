import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { BarChart3, ClipboardList, RefreshCw, RotateCcw, Settings2, Zap } from 'lucide-react';
import { Button, ChoiceButtons, CustomSelect, EmptyState, PageContainer, SearchInput, StatusBadge } from '@/components/common';
import { Can } from '@/components/common/AuthGuards';
import { ServerPagination } from '@/components/common/ServerPagination';
import { apiClient } from '@/lib/apiClient';
import { formatUtcDateTime } from '@/lib/utils';
import { ColumnPicker, Dash, HrmDataTable, useGridColumns, type GridColumn, type SortState } from '@/pages/hrm/components/columns';
import { daysBetween, dmy } from '../api';
import {
  EXIT_STATUS, useExitInterviewList, type ExitInterviewListItem, type ExitInterviewListQuery, type ExitInterviewStatus,
} from '../exitInterviewApi';
import { ExitInterviewDrawer } from '../exit/ExitInterviewDrawer';
import { QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';

const sv = (v?: string | null) => v ?? undefined;
const ALL = '__all__';
const OPEN: ExitInterviewStatus[] = ['Pending', 'Submitted'];

export const EXIT_COLUMNS: GridColumn<ExitInterviewListItem>[] = [
  { id: 'code', label: 'Mã NV', defaultVisible: false, sortKey: 'code', sortValue: (r) => r.employeeCode, render: (r) => <span className="font-mono text-slate-700 dark:text-slate-200">{r.employeeCode}</span> },
  { id: 'caseNumber', label: 'Số hồ sơ', defaultVisible: true, sortKey: 'caseNumber', sortValue: (r) => r.caseNumber, render: (r) => <span className="whitespace-nowrap font-mono text-slate-800 dark:text-slate-100">{r.caseNumber}</span> },
  { id: 'jobTitle', label: 'Vị trí', defaultVisible: false, sortKey: 'jobTitle', sortValue: (r) => sv(r.jobTitle), render: (r) => r.jobTitle || <Dash /> },
  { id: 'department', label: 'Đơn vị', defaultVisible: true, sortKey: 'department', sortValue: (r) => sv(r.department), render: (r) => r.department || <Dash /> },
  { id: 'legalEntity', label: 'Pháp nhân', defaultVisible: false, sortKey: 'legalEntity', sortValue: (r) => r.legalEntityName, render: (r) => r.legalEntityName },
  { id: 'lastDay', label: 'Ngày làm việc cuối', defaultVisible: true, sortKey: 'lastDay', sortValue: (r) => r.lastDay, render: (r) => <span className="whitespace-nowrap tabular-nums">{dmy(r.lastDay)}</span> },
  {
    id: 'due', label: 'Hạn điền', defaultVisible: true, sortKey: 'due', sortValue: (r) => r.dueDate,
    render: (r) => <span className={`whitespace-nowrap tabular-nums ${r.isOverdue ? 'font-semibold text-rose-600 dark:text-rose-400' : ''}`}>{dmy(r.dueDate)}</span>,
  },
  {
    id: 'daysLeft', label: 'Còn lại', defaultVisible: true, align: 'right', sortKey: 'daysLeft', sortValue: (r) => daysBetween(new Date().toISOString().slice(0, 10), r.dueDate),
    render: (r, today) => {
      if (!OPEN.includes(r.status)) return <Dash />;
      const d = daysBetween(today, r.dueDate);
      return <span className={`whitespace-nowrap tabular-nums ${d <= 2 ? 'font-semibold text-rose-600 dark:text-rose-400' : ''}`}>{d < 0 ? `Quá ${-d} ngày` : `${d} ngày`}</span>;
    },
  },
  { id: 'reason', label: 'Lý do nghỉ việc', defaultVisible: true, sortKey: 'reason', sortValue: (r) => r.reasonName, render: (r) => r.reasonName },
  { id: 'reasonGroup', label: 'Nhóm lý do', defaultVisible: false, sortKey: 'reasonGroup', sortValue: (r) => sv(r.reasonGroupName), render: (r) => r.reasonGroupName || <Dash /> },
  { id: 'template', label: 'Mẫu phỏng vấn', defaultVisible: false, sortKey: 'template', sortValue: (r) => sv(r.templateName), render: (r) => r.templateName || <span className="text-amber-700 dark:text-amber-400">Chưa có mẫu</span> },
  { id: 'version', label: 'Phiên bản mẫu', defaultVisible: false, align: 'right', sortKey: 'version', sortValue: (r) => r.formVersionNo ?? 0, render: (r) => (r.formVersionNo ? <span className="tabular-nums">v{r.formVersionNo}</span> : <Dash />) },
  { id: 'reminders', label: 'Số lần nhắc', defaultVisible: false, align: 'right', sortKey: 'reminders', sortValue: (r) => r.reminderCount, render: (r) => <span className="tabular-nums">{r.reminderCount}</span> },
  { id: 'lastReminded', label: 'Nhắc gần nhất', defaultVisible: false, sortKey: 'lastReminded', sortValue: (r) => sv(r.lastRemindedAtUtc), render: (r) => (r.lastRemindedAtUtc ? <span className="whitespace-nowrap tabular-nums">{formatUtcDateTime(r.lastRemindedAtUtc)}</span> : <Dash />) },
  { id: 'submitted', label: 'Nhân viên gửi lúc', defaultVisible: true, sortKey: 'submitted', sortValue: (r) => sv(r.submittedAtUtc), render: (r) => (r.submittedAtUtc ? <span className="whitespace-nowrap tabular-nums">{formatUtcDateTime(r.submittedAtUtc)}</span> : <Dash />) },
  { id: 'closed', label: 'Kết thúc lúc', defaultVisible: false, sortKey: 'closed', sortValue: (r) => sv(r.closedAtUtc), render: (r) => (r.closedAtUtc ? <span className="whitespace-nowrap tabular-nums">{formatUtcDateTime(r.closedAtUtc)}</span> : <Dash />) },
  {
    id: 'account', label: 'Tài khoản', defaultVisible: false, sortKey: 'account', sortValue: (r) => (r.accountLocked ? 2 : r.hasUserAccount ? 1 : 0),
    render: (r) => (!r.hasUserAccount ? <span className="text-slate-500 dark:text-slate-400">Không có</span> : r.accountLocked
      ? <StatusBadge status="Locked" label="Đã khóa" tone="danger" size="sm" /> : <StatusBadge status="Active" label="Hoạt động" tone="success" size="sm" />),
  },
];

const SERVER_SORT: Record<string, string> = {
  name: 'EmployeeName', caseNumber: 'CaseNumber', due: 'DueDate', lastDay: 'LastDay', status: 'Status', submitted: 'SubmittedAtUtc',
};
const STATUS_OPTIONS = (Object.keys(EXIT_STATUS) as ExitInterviewStatus[]).map((s) => ({ value: s, label: EXIT_STATUS[s].label }));

/**
 * HRM → Phỏng vấn nghỉ việc (E5.3): theo dõi phiếu theo pháp nhân được xem (quyền hrm.exit_interview.view).
 * Phân trang / lọc / sắp xếp phía server được đồng bộ qua URL query params (Rule 25 mục 3);
 * mở `?id=` để xem một phiếu (liên kết từ hồ sơ nghỉ việc).
 */
export const ExitInterviewListPage: React.FC = () => {
  const [params, setParams] = useSearchParams();

  const openId = params.get('id');
  const qParam = params.get('q') ?? '';
  const leParam = params.get('le') ?? '';
  const statusParam = params.get('status') ?? '';
  const overdueParam = params.get('overdue') === '1';
  const sortKeyParam = params.get('sort') || 'due';
  const sortDirParam = params.get('dir') === 'desc' ? 'desc' : 'asc';
  const pageParam = Math.max(1, Number(params.get('page')) || 1);
  const pageSizeParam = Number(params.get('pageSize')) || 25;

  const [search, setSearch] = useState(qParam);
  useEffect(() => {
    setSearch(qParam);
  }, [qParam]);

  const patchUrl = (updates: Record<string, string | null | undefined>) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(updates)) {
          if (v === undefined || v === null || v === '') next.delete(k);
          else next.set(k, v);
        }
        return next;
      },
      { replace: true }
    );
  };

  useEffect(() => {
    const term = search.trim();
    if (term === qParam) return;
    const t = setTimeout(() => patchUrl({ q: term || null, page: null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, qParam]);

  const sort: SortState = sortKeyParam ? { key: sortKeyParam, dir: sortDirParam } : null;
  const onSort = (next: SortState) => {
    if (!next) {
      patchUrl({ sort: null, dir: null, page: null });
    } else {
      patchUrl({
        sort: next.key === 'due' ? null : next.key,
        dir: next.dir === 'asc' ? null : next.dir,
        page: null,
      });
    }
  };

  const setOpenId = (id: string | null) => patchUrl({ id });

  const query = useMemo<ExitInterviewListQuery>(
    () => ({
      pageNumber: pageParam,
      pageSize: pageSizeParam,
      searchTerm: qParam || undefined,
      legalEntityId: leParam || undefined,
      status: (statusParam as ExitInterviewStatus) || undefined,
      overdueOnly: overdueParam || undefined,
      sortBy: sort ? SERVER_SORT[sort.key] : undefined,
      sortOrder: sort ? (sort.dir === 'asc' ? 'ASC' : 'DESC') : undefined,
    }),
    [pageParam, pageSizeParam, qParam, leParam, statusParam, overdueParam, sortKeyParam, sortDirParam]
  );

  const hasActiveFilters = Boolean(qParam || leParam || statusParam || overdueParam);
  const resetFilters = () => {
    setSearch('');
    patchUrl({ q: null, le: null, status: null, overdue: null, page: null });
  };

  const { data: legalEntities = [] } = useQuery({
    queryKey: ['lookup-legal-entities'],
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>('/organization/legal-entities/lookup')) || [],
  });
  const { data: page, isLoading, isError, error, refetch, isFetching } = useExitInterviewList(query);
  const rows = page?.items ?? [];
  const total = page?.totalItems ?? 0;
  const grid = useGridColumns('shd.hrm.exit-interviews.columns.v1', EXIT_COLUMNS);

  const PRIMARY_EXIT_TABS: { id: string; label: string }[] = [
    { id: '', label: 'Tất cả' },
    { id: 'Pending', label: 'Chờ điền' },
    { id: 'Submitted', label: 'Đã gửi' },
    { id: 'Completed', label: 'Hoàn tất' },
  ];

  /*
   * QUY TẮC 2 HÀNG: khi có lưới, cụm lọc của trang ghép vào CHÍNH toolbar của HrmDataTable (toolbarExtraLeft/Right);
   * chỉ khi lỗi / chưa có dữ liệu (không lọc) trang mới tự dựng toolbar.
   */
  const toolbarLeft = (
    <>
      <ChoiceButtons<string>
        size="sm"
        className="shrink-0"
        ariaLabel="Trạng thái phiếu phỏng vấn"
        value={PRIMARY_EXIT_TABS.some((t) => t.id === statusParam) ? (statusParam || ALL) : ''}
        onChange={(v) => patchUrl({ status: v === ALL ? null : v, page: null })}
        options={PRIMARY_EXIT_TABS.map((t) => ({ value: t.id || ALL, label: t.label }))}
      />

      <span role="separator" aria-orientation="vertical" className="h-4 w-0 shrink-0 border-l border-slate-200 dark:border-slate-700" />

      <div className="w-44 shrink-0 sm:w-52 xl:w-60">
        <SearchInput
          value={search}
          onChange={setSearch}
          onClear={() => setSearch('')}
          placeholder="Họ tên, mã NV, số hồ sơ…"
          className="bg-slate-50/70 dark:bg-slate-800/50"
        />
      </div>

      <div className="w-40 shrink-0 xl:w-48">
        <CustomSelect size="sm" value={leParam} onChange={(v) => patchUrl({ le: v || null, page: null })} ariaLabel="Pháp nhân" placeholder="Tất cả pháp nhân"
          options={[{ value: '', label: 'Tất cả pháp nhân' }, ...legalEntities.map((l) => ({ value: l.id, label: l.name }))]} />
      </div>

      <div className="hidden w-48 shrink-0 xl:block">
        <CustomSelect size="sm" value={statusParam} onChange={(v) => patchUrl({ status: v || null, page: null })} ariaLabel="Mọi trạng thái" placeholder="Mọi trạng thái"
          options={[{ value: '', label: 'Mọi trạng thái (trừ đã hủy)' }, ...STATUS_OPTIONS]} />
      </div>

      <button
        type="button"
        aria-pressed={overdueParam}
        onClick={() => patchUrl({ overdue: overdueParam ? null : '1', page: null })}
        className={`inline-flex h-[26px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs transition-colors cursor-pointer ${
          overdueParam
            ? 'border border-rose-400 bg-rose-50 font-semibold text-rose-800 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200'
            : 'border border-dashed border-amber-300/90 bg-amber-50/50 font-medium text-amber-800 hover:border-amber-400 hover:bg-amber-100/60 dark:border-amber-700/60 dark:bg-amber-950/25 dark:text-amber-300 dark:hover:bg-amber-950/45'
        }`}
      >
        <Zap className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true" />
        <span>Quá hạn chưa điền</span>
      </button>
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
      <ColumnPicker columns={EXIT_COLUMNS} state={grid} />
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
    <PageContainer compact title="Phỏng vấn nghỉ việc" subtitle="Phiếu nhân viên tự điền — chỉ người có quyền xem kết quả mới mở được câu trả lời"
      headerMeta={<span className="whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400">{total.toLocaleString('vi-VN')} phiếu</span>}
      breadcrumbs={[{ label: 'Trang chủ', href: '/' }, { label: 'Quản trị Nhân sự (HRM)', href: '/hrm/employees' }, { label: 'Phỏng vấn nghỉ việc' }]}
      actions={
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link to="/hrm/exit-interviews/report" title="Phân tích nghỉ việc" aria-label="Phân tích nghỉ việc">
              <BarChart3 className="h-4 w-4" /><span className="hidden sm:inline">Phân tích</span>
            </Link>
          </Button>
          <Can permission="hrm.offboarding.config">
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <Link to="/hrm/setup/exit-interview" title="Thiết lập mẫu phỏng vấn" aria-label="Thiết lập mẫu phỏng vấn">
                <Settings2 className="h-4 w-4" /><span className="hidden sm:inline">Thiết lập mẫu</span>
              </Link>
            </Button>
          </Can>
        </div>
      }>
      <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {!gridIntegrated && (
          <div
            className="flex min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 py-2 short:py-1.5 dark:border-slate-800 dark:bg-slate-900"
            role="toolbar"
            aria-label="Bộ lọc phỏng vấn nghỉ việc"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none py-0.5">{toolbarLeft}</div>
            {toolbarRight}
          </div>
        )}

        <div>
          {isError ? (
            <QueryErrorState error={error} onRetry={() => refetch()} />
          ) : !gridIntegrated && isLoading ? (
            <TableSkeleton />
          ) : !gridIntegrated && rows.length === 0 ? (
            <EmptyState
              icon={<ClipboardList className="h-6 w-6" />}
              title={hasActiveFilters ? 'Không tìm thấy phiếu phỏng vấn phù hợp' : 'Chưa có phiếu phỏng vấn nghỉ việc nào'}
              description={
                hasActiveFilters
                  ? 'Không có bản ghi nào khớp với từ khóa hoặc bộ lọc đang chọn. Hãy thử nới lỏng điều kiện tìm kiếm.'
                  : 'Phiếu phỏng vấn được phát hành tự động khi hồ sơ nghỉ việc được tạo kèm yêu cầu phỏng vấn.'
              }
              action={
                hasActiveFilters ? (
                  <Button variant="outline" size="sm" onClick={resetFilters}>
                    Xóa bộ lọc
                  </Button>
                ) : (
                  <div className="flex flex-wrap justify-center gap-2">
                    <Can permission="hrm.offboarding.config">
                      <Button asChild size="sm" className="gap-1.5">
                        <Link to="/hrm/setup/exit-interview"><Settings2 className="h-4 w-4" />Thiết lập mẫu phỏng vấn</Link>
                      </Button>
                    </Can>
                    <Button asChild variant="outline" size="sm">
                      <Link to="/hrm/offboarding">Xem hồ sơ nghỉ việc</Link>
                    </Button>
                  </div>
                )
              }
            />
          ) : (
            <HrmDataTable fit toolbarExtraLeft={toolbarLeft} toolbarExtraRight={toolbarRight} loading={isLoading}
                emptyText="Không tìm thấy phiếu phỏng vấn phù hợp — thử bỏ bớt bộ lọc (nút Xóa lọc)."
                rows={rows} rowKey={(r) => r.id} columns={grid.visible} onRowClick={(r) => setOpenId(r.id)}
                serverSort={{ sort, onChange: onSort, keys: Object.keys(SERVER_SORT) }}
                first={{ label: 'Họ tên', sortKey: 'name', sortValue: (r) => r.employeeName,
                  render: (r) => <EmployeeNameTag employeeId={r.employeeId} name={r.employeeName} code={r.employeeCode} className="whitespace-nowrap" /> }}
                last={[{ label: 'Trạng thái', sortKey: 'status', sortValue: (r) => EXIT_STATUS[r.status]?.label,
                  render: (r) => <StatusBadge status={r.status} label={EXIT_STATUS[r.status].label} tone={EXIT_STATUS[r.status].tone} size="sm" /> }]} />
          )}
          <ServerPagination page={pageParam} pageSize={pageSizeParam} totalItems={total} isFetching={isFetching} itemLabel="phiếu"
            onPageChange={(p) => patchUrl({ page: p <= 1 ? null : String(p) })} onPageSizeChange={(size) => patchUrl({ pageSize: size === 25 ? null : String(size), page: null })} />
        </div>
      </div>
      <ExitInterviewDrawer id={openId} onClose={() => setOpenId(null)} />
    </PageContainer>
  );
};
