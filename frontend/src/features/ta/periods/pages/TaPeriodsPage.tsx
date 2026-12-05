import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, CalendarCheck, CalendarRange, ClipboardCheck, Lock, LockOpen, Plus, RefreshCw, Users } from 'lucide-react';
import { Button, Can, CustomSelect, FilterChip, InlineFilterChips, PageContainer, SearchInput } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { useAuthStore } from '@/stores/authStore';
import { ALL_SCOPES, formatNumberVi, readServerSort, serverSortPatch, useRowConfirm, type ServerSortMap } from '../../shared';
import { CreatePeriodDrawer } from '../components/CreatePeriodDrawer';
import { PeriodApprovalsDrawer } from '../components/PeriodApprovalsDrawer';
import { PeriodConfirmationsDrawer } from '../components/PeriodConfirmationsDrawer';
import { PeriodStatusBadge } from '../components/PeriodStatusBadge';
import { PeriodTransitionDialog } from '../components/PeriodTransitionDialog';
import { PERIOD_STATUSES, PERIOD_STATUS_META, TA_PERIOD_MANAGE_PERMISSION } from '../constants';
import { useTaPeriods, useTransitionTaPeriod } from '../hooks/useTaPeriods';
import type { TaPeriod, TaPeriodQuery, TaPeriodSortBy, TaPeriodStatus } from '../types';
import { formatPeriodRange, nextPeriodStep, periodYearOptions, timecardLinkFor } from '../utils/periods';

/** Cột của lưới → cột sắp xếp phía server (sp_Ta_Period_GetPaged, migration 0137). */
const PERIOD_SORT: Readonly<Record<string, TaPeriodSortBy>> & ServerSortMap = {
  code: 'Code',
  range: 'FromDate',
  status: 'Status',
  legalEntity: 'LegalEntityName',
};

const PAGE_SIZES = [25, 50, 100];
const DEFAULT_PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 300;

const Muted = ({ children }: { children: React.ReactNode }) => <span className="text-xs text-slate-400 dark:text-slate-500">{children}</span>;

const STEP_ICONS: Record<TaPeriodStatus, React.ReactNode> = {
  Open: <ArrowRight className="h-3.5 w-3.5" />,
  EmployeeConfirming: <ArrowRight className="h-3.5 w-3.5" />,
  ManagerApproving: <Lock className="h-3.5 w-3.5" />,
  Locked: <LockOpen className="h-3.5 w-3.5" />,
};

const formatDateTimeVi = (utc: string | null | undefined): string => {
  if (!utc) return '';
  const d = new Date(/[zZ]|[+-]\d{2}:\d{2}$/.test(utc) ? utc : `${utc}Z`);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * Kỳ công (TA-5, T30) — danh sách kỳ theo pháp nhân; tạo kỳ (ngày điền sẵn theo ngày bắt đầu kỳ); chuyển Đang mở → Nhân viên
 * xác nhận → Quản lý duyệt → Đã khóa và mở lại có lý do; mở bảng công của kỳ.
 * Xem cần `ta.timecard.view`; thao tác cần `ta.period.manage`. Trạng thái trên URL: `year`, `le`, `st`, `q`, `sort`, `dir`, `page`, `size`.
 */
export const TaPeriodsPage: React.FC = () => {
  const [params, setSearchParams] = useSearchParams();
  const latestParams = useRef(params);
  latestParams.current = params;
  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(latestParams.current);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    latestParams.current = next;
    setSearchParams(next, { replace: true });
  };

  const currentYear = new Date().getFullYear();
  const rawYear = Number(params.get('year'));
  const year = Number.isInteger(rawYear) && rawYear >= 2000 && rawYear <= 2100 ? rawYear : undefined;
  const legalEntityId = params.get('le') || undefined;
  const rawStatus = params.get('st');
  const status = PERIOD_STATUSES.includes(rawStatus as TaPeriodStatus) ? (rawStatus as TaPeriodStatus) : undefined;
  const searchTerm = params.get('q') ?? '';
  const pageNumber = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const rawSize = Number(params.get('size'));
  const pageSize = PAGE_SIZES.includes(rawSize) ? rawSize : DEFAULT_PAGE_SIZE;
  const sort = readServerSort(params, PERIOD_SORT);

  const canManage = useAuthStore((s) => s.hasPermission(TA_PERIOD_MANAGE_PERMISSION));

  const query = useMemo<TaPeriodQuery>(
    () => ({
      year,
      legalEntityId,
      status,
      searchTerm: searchTerm.trim() || undefined,
      sortBy: sort.sortBy as TaPeriodSortBy | undefined,
      sortOrder: sort.sortOrder,
      pageNumber,
      pageSize,
    }),
    [year, legalEntityId, status, searchTerm, sort.sortBy, sort.sortOrder, pageNumber, pageSize]
  );
  const { data, isLoading, isFetching, isError, error, refetch, isPlaceholderData } = useTaPeriods(query);
  const items = useMemo(() => data?.items ?? [], [data]);

  // Trang vượt quá tổng số trang (vd. lọc làm số dòng giảm) → về trang 1 thay vì hiện lưới trống.
  useEffect(() => {
    if (data && !isPlaceholderData && data.items.length === 0 && data.totalItems > 0 && pageNumber > 1) updateParams({ page: null });
  }, [data, isPlaceholderData, pageNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- Tìm theo mã: gõ tại chỗ, đẩy lên URL sau một nhịp
  const [searchDraft, setSearchDraft] = useState(searchTerm);
  const pushedSearch = useRef(searchTerm);
  useEffect(() => {
    if (searchTerm !== pushedSearch.current) {
      pushedSearch.current = searchTerm;
      setSearchDraft(searchTerm);
    }
  }, [searchTerm]);
  useEffect(() => {
    if (searchDraft === pushedSearch.current) return;
    const timer = window.setTimeout(() => {
      pushedSearch.current = searchDraft;
      updateParams({ q: searchDraft.trim() ? searchDraft : null, page: null });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchDraft]); // eslint-disable-line react-hooks/exhaustive-deps
  const clearSearch = () => {
    pushedSearch.current = '';
    setSearchDraft('');
    updateParams({ q: null, page: null });
  };

  const { data: legalEntities = [] } = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
    staleTime: 5 * 60 * 1000,
  });

  // ---------------------------------------------------------------- Chuyển trạng thái (409 → tải lại, giữ hộp thoại)
  const transition = useTransitionTaPeriod();
  const reasonRef = useRef<string | undefined>(undefined);
  const step = useRowConfirm<TaPeriod>({
    run: (p) =>
      transition.mutateAsync({
        id: p.id,
        code: p.code,
        payload: { toStatus: nextPeriodStep(p.status).toStatus, reason: reasonRef.current, rowVersionBase64: p.rowVersionBase64 },
      }),
    reload: async () => (await refetch()).data?.items ?? [],
    // Người khác đã chuyển kỳ sang trạng thái khác: bước định làm không còn đúng.
    stillApplies: (fresh, previous) => fresh.status === previous.status,
  });

  const [creating, setCreating] = useState(false);
  // Bảng công đơn vị của một kỳ (T35). Giữ theo id để ngăn kéo thấy trạng thái kỳ mới nhất sau khi danh sách tải lại.
  const [approvalsOfId, setApprovalsOfId] = useState<string | null>(null);
  const setApprovalsOf = (p: TaPeriod) => setApprovalsOfId(p.id);
  const approvalsOf = approvalsOfId ? (items.find((p) => p.id === approvalsOfId) ?? null) : null;
  // Xác nhận công của nhân viên trong một kỳ (T34) — cùng cách giữ theo id.
  const [confirmationsOfId, setConfirmationsOfId] = useState<string | null>(null);
  const confirmationsOf = confirmationsOfId ? (items.find((p) => p.id === confirmationsOfId) ?? null) : null;

  const legalEntityName = legalEntityId ? legalEntities.find((le) => le.id === legalEntityId)?.name ?? 'đã chọn' : null;
  const activeSearch = searchTerm.trim();
  const hasChipFilter = Boolean(legalEntityId || status || year);
  const hasFilter = hasChipFilter || Boolean(activeSearch);
  const clearChipFilters = () => updateParams({ le: null, st: null, year: null, page: null });
  const clearAll = () => {
    pushedSearch.current = '';
    setSearchDraft('');
    updateParams({ le: null, st: null, year: null, q: null, page: null });
  };

  const yearOptions = useMemo(
    () => [{ value: ALL_SCOPES, label: 'Mọi năm' }, ...periodYearOptions(currentYear, year).map((y) => ({ value: String(y), label: `Năm ${y}` }))],
    [currentYear, year]
  );
  const legalEntityOptions = useMemo(
    () => [{ value: ALL_SCOPES, label: 'Mọi pháp nhân' }, ...legalEntities.map((le) => ({ value: le.id, label: le.name }))],
    [legalEntities]
  );
  const statusOptions = useMemo(
    () => [{ value: ALL_SCOPES, label: 'Mọi trạng thái' }, ...PERIOD_STATUSES.map((s) => ({ value: s, label: PERIOD_STATUS_META[s].label }))],
    []
  );

  const columns: Column<TaPeriod>[] = [
    {
      key: 'code',
      header: 'Mã kỳ',
      width: '110px',
      accessorFn: (r) => r.code,
      render: (r) => <span className="font-mono text-sm font-semibold text-slate-800 dark:text-slate-100">{r.code}</span>,
    },
    {
      key: 'range',
      header: 'Khoảng ngày',
      minWidth: '200px',
      accessorFn: (r) => r.fromDate,
      render: (r) => (
        <span className="block truncate text-xs tabular-nums text-slate-700 dark:text-slate-200" title={`${formatPeriodRange(r)} · ${r.dayCount} ngày`}>
          {formatPeriodRange(r)} <span className="text-slate-400 dark:text-slate-500">· {r.dayCount} ngày</span>
        </span>
      ),
    },
    {
      key: 'legalEntity',
      header: 'Pháp nhân',
      minWidth: '150px',
      accessorFn: (r) => r.legalEntityName,
      render: (r) => (
        <span className="block truncate text-xs text-slate-700 dark:text-slate-200" title={r.legalEntityName}>
          {r.legalEntityName}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '160px',
      accessorFn: (r) => r.status,
      render: (r) => <PeriodStatusBadge status={r.status} />,
    },
    {
      key: 'days',
      header: 'Ngày công',
      width: '140px',
      align: 'right',
      sortable: false,
      accessorFn: (r) => r.timecardDayCount,
      render: (r) =>
        r.timecardDayCount > 0 ? (
          <span className="text-xs tabular-nums text-slate-700 dark:text-slate-200" title="Ngày công đã tính thuộc kỳ · số nhân viên">
            {formatNumberVi(r.timecardDayCount)} <span className="text-slate-400 dark:text-slate-500">· {formatNumberVi(r.employeeCount)} NV</span>
          </span>
        ) : (
          <Muted>Chưa có</Muted>
        ),
    },
    {
      key: 'locked',
      header: 'Khóa / mở lại',
      minWidth: '200px',
      sortable: false,
      accessorFn: (r) => r.lockedAtUtc ?? r.reopenReason ?? '',
      render: (r) =>
        r.status === 'Locked' && r.lockedAtUtc ? (
          <span className="block truncate text-xs text-slate-700 dark:text-slate-200" title={`Khóa lúc ${formatDateTimeVi(r.lockedAtUtc)} bởi ${r.lockedByName ?? '—'}`}>
            {formatDateTimeVi(r.lockedAtUtc)} · {r.lockedByName ?? '—'}
          </span>
        ) : r.reopenReason ? (
          <span className="block truncate text-xs text-amber-800 dark:text-amber-300" title={`Lý do mở lại gần nhất: ${r.reopenReason}`}>
            Mở lại: {r.reopenReason}
          </span>
        ) : (
          <Muted>—</Muted>
        ),
    },
    {
      key: 'actions',
      header: '',
      width: canManage ? '248px' : '76px',
      align: 'right',
      stickyRight: true,
      sortable: false,
      hideable: false,
      render: (r) => {
        const next = nextPeriodStep(r.status);
        return (
          <div className="flex items-center justify-end gap-1">
            <Button asChild variant="ghost" size="xs" className="w-7 px-0" title={`Xem bảng công kỳ ${r.code}`} aria-label={`Xem bảng công kỳ ${r.code}`}>
              <Link to={timecardLinkFor(r)} onClick={(e) => e.stopPropagation()}>
                <CalendarCheck className="h-3.5 w-3.5" />
              </Link>
            </Button>
            <Button
              variant="ghost"
              size="xs"
              className="w-7 px-0"
              title={`Bảng công đơn vị — kỳ ${r.code}`}
              aria-label={`Xem bảng công đơn vị kỳ ${r.code}`}
              onClick={(e) => {
                e.stopPropagation();
                setApprovalsOf(r);
              }}
            >
              <Users className="h-3.5 w-3.5" />
            </Button>
            {canManage && (
              <Button
                variant="ghost"
                size="xs"
                className="w-7 px-0"
                title={`Xác nhận công của nhân viên — kỳ ${r.code}`}
                aria-label={`Xem xác nhận công kỳ ${r.code}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmationsOfId(r.id);
                }}
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
              </Button>
            )}
            {canManage && (
              <Button
                variant={r.status === 'ManagerApproving' ? 'outline' : 'ghost'}
                size="xs"
                className="shrink-0"
                title={`${next.label} — kỳ ${r.code}`}
                aria-label={`${next.label} kỳ ${r.code}`}
                onClick={(e) => {
                  e.stopPropagation();
                  reasonRef.current = undefined;
                  step.open(r);
                }}
              >
                {STEP_ICONS[r.status]}
                <span className="ml-1 hidden xl:inline">{next.label}</span>
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <PageContainer
      compact
      title="Kỳ công"
      subtitle="Kỳ công theo pháp nhân: mở cho nhân viên xác nhận, các đơn vị duyệt bảng công, khóa và mở lại (có lý do)"
      breadcrumbs={[{ label: 'Chấm công (TA)' }, { label: 'Kỳ công' }]}
    >
      <DataGrid
        columns={columns}
        data={items}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được danh sách kỳ công"
        density="compact"
        stickyHeader
        gridStorageKey="ta-periods"
        sortBy={sort.columnKey}
        sortOrder={sort.direction}
        onSortChange={(next) => updateParams(serverSortPatch(next, PERIOD_SORT))}
        page={pageNumber}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZES}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages}
        onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : null })}
        onPageSizeChange={(s) => updateParams({ size: s === DEFAULT_PAGE_SIZE ? null : String(s), page: null })}
        // Một hàng (Rule 25): bộ lọc + chip đang lọc cuộn ngang trong vùng trái; "Làm mới" và "Tạo kỳ" ghim bên phải.
        toolbarExtraLeft={
          <>
            <div className="w-36 shrink-0 sm:w-40">
              <SearchInput value={searchDraft} onChange={setSearchDraft} onClear={clearSearch} placeholder="Tìm mã kỳ…" aria-label="Tìm theo mã kỳ" />
            </div>
            <div className="w-36 shrink-0 xl:w-44">
              <CustomSelect
                options={legalEntityOptions}
                value={legalEntityId ?? ALL_SCOPES}
                onChange={(next) => updateParams({ le: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                searchable={legalEntities.length > 8}
                size="sm"
                ariaLabel="Lọc theo pháp nhân"
                title="Lọc theo pháp nhân"
              />
            </div>
            <div className="w-28 shrink-0">
              <CustomSelect
                options={yearOptions}
                value={year ? String(year) : ALL_SCOPES}
                onChange={(next) => updateParams({ year: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo năm"
                title="Kỳ có ngày nằm trong năm"
              />
            </div>
            <div className="w-40 shrink-0">
              <CustomSelect
                options={statusOptions}
                value={status ?? ALL_SCOPES}
                onChange={(next) => updateParams({ st: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo trạng thái kỳ"
                title="Lọc theo trạng thái kỳ"
              />
            </div>
            {hasChipFilter && (
              <InlineFilterChips onClearAll={clearChipFilters} className="min-w-[96px]">
                {legalEntityName && <FilterChip label={`Pháp nhân: ${legalEntityName}`} onRemove={() => updateParams({ le: null, page: null })} />}
                {year && <FilterChip label={`Năm: ${year}`} onRemove={() => updateParams({ year: null, page: null })} />}
                {status && <FilterChip label={`Trạng thái: ${PERIOD_STATUS_META[status].label}`} onRemove={() => updateParams({ st: null, page: null })} />}
              </InlineFilterChips>
            )}
          </>
        }
        toolbarExtraRight={
          <>
            <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới danh sách kỳ" aria-label="Làm mới danh sách kỳ" onClick={() => refetch()}>
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            </Button>
            <Can permission={TA_PERIOD_MANAGE_PERMISSION}>
              <Button size="sm" className="shrink-0" onClick={() => setCreating(true)} title="Tạo kỳ công cho một pháp nhân" aria-label="Tạo kỳ">
                <Plus className="h-4 w-4 sm:mr-1.5" />
                <span className="hidden sm:inline">Tạo kỳ</span>
              </Button>
            </Can>
          </>
        }
        emptyIcon={<CalendarRange className="h-6 w-6" />}
        emptyTitle={hasFilter ? 'Không có kỳ công khớp bộ lọc' : 'Chưa có kỳ công nào'}
        emptyDescription={
          hasFilter
            ? 'Thử mã khác hoặc bỏ bớt bộ lọc.'
            : 'Kỳ công do HR tạo cho từng pháp nhân; ngày được điền sẵn theo ngày bắt đầu kỳ. Bảng công vẫn tính được khi chưa có kỳ.'
        }
        emptyAction={
          hasFilter ? (
            <Button size="sm" variant="outline" onClick={clearAll}>
              Xoá tìm kiếm và bộ lọc
            </Button>
          ) : (
            <Can
              permission={TA_PERIOD_MANAGE_PERMISSION}
              fallback={
                <Button size="sm" variant="outline" onClick={() => refetch()}>
                  <RefreshCw className="mr-1.5 h-4 w-4" /> Làm mới
                </Button>
              }
            >
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus className="mr-1.5 h-4 w-4" /> Tạo kỳ
              </Button>
            </Can>
          )
        }
      />

      <PeriodApprovalsDrawer period={approvalsOf} onClose={() => setApprovalsOfId(null)} />
      <PeriodConfirmationsDrawer period={confirmationsOf} onClose={() => setConfirmationsOfId(null)} />
      <CreatePeriodDrawer isOpen={creating} onClose={() => setCreating(false)} legalEntities={legalEntities} defaultLegalEntityId={legalEntityId} />
      <PeriodTransitionDialog
        period={step.target}
        conflict={step.conflict}
        busy={step.busy}
        onClose={step.close}
        onConfirm={(reason) => {
          reasonRef.current = reason;
          void step.confirm();
        }}
      />
    </PageContainer>
  );
};

export default TaPeriodsPage;
