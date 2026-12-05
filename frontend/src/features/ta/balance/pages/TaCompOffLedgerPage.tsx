import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { AlarmClock, Clock, Eye, RefreshCw } from 'lucide-react';
import { Button, CustomSelect, FilterChip, InlineFilterChips, OrgUnitTreeSelect, PageContainer, SearchInput } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { cn } from '@/lib/utils';
import { ALL_SCOPES, readServerSort, serverSortPatch, type ServerSortMap } from '../../shared';
import { COMP_OFF_HINTS, ExpiryWarning, MinutesCell } from '../components/CompOffParts';
import { CompOffLedgerDrawer } from '../components/CompOffLedgerDrawer';
import { useTaCompOffBalances } from '../hooks/useTaCompOff';
import { useUrlSearchDraft } from '../hooks/useUrlSearchDraft';
import type { TaCompOffBalanceQuery, TaCompOffBalanceRow, TaCompOffSortBy } from '../types';

/** Cột của lưới → cột sắp xếp phía server (sp_Ta_CompOffBalance_GetPaged, migration 0162). */
const COMP_OFF_SORT: Readonly<Record<string, TaCompOffSortBy>> & ServerSortMap = {
  employee: 'EmployeeName',
  orgUnit: 'OrgUnitName',
  legalEntity: 'LegalEntityName',
  earned: 'EarnedMinutes',
  used: 'UsedMinutes',
  adjusted: 'AdjustedMinutes',
  balance: 'BalanceMinutes',
  pending: 'PendingMinutes',
  available: 'AvailableMinutes',
  expiry: 'ExpiringSoonMinutes',
};

const PAGE_SIZES = [25, 50, 100];
const DEFAULT_PAGE_SIZE = 25;
const ORG_UNIT_SELECT_ID = 'ta-comp-off-org-unit';

const Muted = ({ children }: { children: React.ReactNode }) => <span className="text-xs text-slate-400 dark:text-slate-500">{children}</span>;

type CompOffGridRow = TaCompOffBalanceRow & { id: string };

/**
 * Sổ nghỉ bù (TA-4, T26) — màn HR: mỗi dòng một nhân viên có dòng sổ hoặc đơn nghỉ bù đang giữ chỗ, với phút phát sinh (OT bù đã
 * nhân hệ số), đã dùng, điều chỉnh, số dư, giữ chỗ, còn xin được và cảnh báo hạn. Mở một dòng để xem sổ và điều chỉnh.
 * Trạng thái nằm trên URL: `le`, `ou`, `q`, `exp`, `sort`, `dir`, `page`, `size`.
 */
export const TaCompOffLedgerPage: React.FC = () => {
  const [params, setSearchParams] = useSearchParams();
  const latestParams = useRef(params);
  latestParams.current = params;
  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(latestParams.current);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    latestParams.current = next;
    setSearchParams(next, { replace: true });
  };

  const legalEntityId = params.get('le') || undefined;
  const orgUnitId = params.get('ou') || undefined;
  const expiringOnly = params.get('exp') === '1';
  const searchTerm = params.get('q') ?? '';
  const pageNumber = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const rawSize = Number(params.get('size'));
  const pageSize = PAGE_SIZES.includes(rawSize) ? rawSize : DEFAULT_PAGE_SIZE;
  const sort = readServerSort(params, COMP_OFF_SORT);

  const query = useMemo<TaCompOffBalanceQuery>(
    () => ({
      legalEntityId,
      orgUnitId,
      searchTerm: searchTerm.trim() || undefined,
      expiringOnly: expiringOnly || undefined,
      sortBy: sort.sortBy as TaCompOffSortBy | undefined,
      sortOrder: sort.sortOrder,
      pageNumber,
      pageSize,
    }),
    [legalEntityId, orgUnitId, searchTerm, expiringOnly, sort.sortBy, sort.sortOrder, pageNumber, pageSize]
  );
  const { data, isLoading, isFetching, isError, error, refetch, isPlaceholderData } = useTaCompOffBalances(query);
  const items = useMemo<CompOffGridRow[]>(() => (data?.items ?? []).map((r) => ({ ...r, id: r.employeeId })), [data]);

  const search = useUrlSearchDraft(searchTerm, updateParams);

  useEffect(() => {
    if (data && !isPlaceholderData && data.items.length === 0 && data.totalItems > 0 && pageNumber > 1) updateParams({ page: null });
  }, [data, isPlaceholderData, pageNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: legalEntities = [] } = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
    staleTime: 5 * 60 * 1000,
  });

  const [target, setTarget] = useState<TaCompOffBalanceRow | null>(null);

  const legalEntityName = legalEntityId ? legalEntities.find((le) => le.id === legalEntityId)?.name ?? 'đã chọn' : null;
  const activeSearch = searchTerm.trim();
  const hasChipFilter = Boolean(legalEntityId || orgUnitId || expiringOnly);
  const hasFilter = hasChipFilter || Boolean(activeSearch);
  const clearChipFilters = () => updateParams({ le: null, ou: null, exp: null, page: null });
  const clearAll = () => search.clear({ le: null, ou: null, exp: null });

  const legalEntityOptions = useMemo(
    () => [{ value: ALL_SCOPES, label: 'Mọi pháp nhân' }, ...legalEntities.map((le) => ({ value: le.id, label: le.name }))],
    [legalEntities]
  );

  const minutesColumn = (key: string, header: string, field: keyof TaCompOffBalanceRow, hint: string, width = '120px', extra?: Partial<Column<CompOffGridRow>>): Column<CompOffGridRow> => ({
    key,
    header,
    width,
    align: 'right',
    accessorFn: (r) => r[field] as number,
    render: (r) => <MinutesCell value={r[field] as number} title={hint} />,
    ...extra,
  });

  const columns: Column<CompOffGridRow>[] = [
    {
      key: 'employee',
      header: 'Nhân viên',
      minWidth: '240px',
      accessorFn: (r) => `${r.employeeName ?? ''} ${r.employeeCode}`.trim(),
      render: (r) => <EmployeeNameTag employeeId={r.employeeId} name={r.employeeName ?? r.employeeCode} code={r.employeeCode} nameClassName="text-sm" />,
    },
    {
      key: 'orgUnit',
      header: 'Đơn vị',
      minWidth: '150px',
      accessorFn: (r) => r.orgUnitName ?? '',
      render: (r) =>
        r.orgUnitName ? (
          <span className="block truncate text-xs text-slate-700 dark:text-slate-200" title={[r.orgUnitName, r.legalEntityName].filter(Boolean).join(' · ')}>
            {r.orgUnitName}
          </span>
        ) : (
          <Muted>—</Muted>
        ),
    },
    {
      key: 'legalEntity',
      header: 'Pháp nhân',
      width: '150px',
      hidden: true,
      accessorFn: (r) => r.legalEntityName ?? '',
      render: (r) => (r.legalEntityName ? <span className="block truncate text-xs text-slate-700 dark:text-slate-200">{r.legalEntityName}</span> : <Muted>—</Muted>),
    },
    minutesColumn('earned', 'Phát sinh', 'earnedMinutes', COMP_OFF_HINTS.earned),
    minutesColumn('used', 'Đã dùng', 'usedMinutes', COMP_OFF_HINTS.used, '112px'),
    minutesColumn('adjusted', 'Điều chỉnh', 'adjustedMinutes', COMP_OFF_HINTS.adjusted, '112px', { hidden: true }),
    minutesColumn('balance', 'Số dư', 'balanceMinutes', COMP_OFF_HINTS.balance),
    {
      ...minutesColumn('pending', 'Giữ chỗ', 'pendingMinutes', COMP_OFF_HINTS.pending, '112px'),
      render: (r) => <MinutesCell value={r.pendingMinutes} title={COMP_OFF_HINTS.pending} className={r.pendingMinutes > 0 ? 'text-amber-700 dark:text-amber-400' : undefined} />,
    },
    {
      ...minutesColumn('available', 'Còn xin được', 'availableMinutes', COMP_OFF_HINTS.available, '130px'),
      render: (r) => (
        <MinutesCell
          value={r.availableMinutes}
          strong
          title={COMP_OFF_HINTS.available}
          testId={`ta-comp-off-available-${r.employeeCode}`}
          className={cn(r.availableMinutes > 0 && 'text-emerald-700 dark:text-emerald-400')}
        />
      ),
    },
    {
      key: 'expiry',
      header: 'Hạn dùng',
      minWidth: '190px',
      accessorFn: (r) => r.expiringSoonMinutes + r.expiredMinutes,
      render: (r) => <ExpiryWarning row={r} />,
    },
    {
      key: 'actions',
      header: '',
      width: '48px',
      align: 'right',
      stickyRight: true,
      sortable: false,
      hideable: false,
      render: (r) => {
        const what = `Xem sổ nghỉ bù của ${r.employeeName ?? r.employeeCode} (${r.employeeCode})`;
        return (
          <Button
            variant="ghost"
            size="xs"
            className="w-7 px-0"
            title={what}
            aria-label={what}
            onClick={(e) => {
              e.stopPropagation();
              setTarget(r);
            }}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
        );
      },
    },
  ];

  return (
    <PageContainer
      compact
      title="Sổ nghỉ bù"
      subtitle="Phút OT chọn nghỉ bù (đã nhân hệ số mức OT), phút đã dùng qua đơn nghỉ bù, điều chỉnh của HR và cảnh báo hạn dùng"
      breadcrumbs={[{ label: 'Chấm công (TA)' }, { label: 'Sổ nghỉ bù' }]}
    >
      <DataGrid
        columns={columns}
        data={items}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được sổ nghỉ bù"
        density="compact"
        stickyHeader
        gridStorageKey="ta-comp-off-ledger"
        onRowClick={(r) => setTarget(r)}
        activeRowKey={target?.employeeId ?? null}
        sortBy={sort.columnKey}
        sortOrder={sort.direction}
        onSortChange={(next) => updateParams(serverSortPatch(next, COMP_OFF_SORT))}
        page={pageNumber}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZES}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages}
        onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : null })}
        onPageSizeChange={(s) => updateParams({ size: s === DEFAULT_PAGE_SIZE ? null : String(s), page: null })}
        // Một hàng (Rule 25): tìm kiếm + bộ lọc + chip đang lọc cuộn ngang bên trái; làm mới ghim bên phải.
        toolbarExtraLeft={
          <>
            <div className="w-40 shrink-0 sm:w-48 xl:w-60">
              <SearchInput
                value={search.draft}
                onChange={search.setDraft}
                onClear={() => search.clear()}
                placeholder="Tìm mã / tên nhân viên…"
                aria-label="Tìm theo mã hoặc tên nhân viên"
              />
            </div>
            <div className="w-36 shrink-0 xl:w-44">
              <CustomSelect
                options={legalEntityOptions}
                value={legalEntityId ?? ALL_SCOPES}
                onChange={(next) => updateParams({ le: next && next !== ALL_SCOPES ? next : null, ou: null, page: null })}
                isClearable={false}
                searchable={legalEntities.length > 8}
                size="sm"
                ariaLabel="Lọc theo pháp nhân"
                title="Lọc theo pháp nhân"
              />
            </div>
            <div className="relative w-40 shrink-0 xl:w-48" title="Lọc theo đơn vị (gồm cả đơn vị con)">
              <label htmlFor={ORG_UNIT_SELECT_ID} className="sr-only">
                Lọc theo đơn vị
              </label>
              <OrgUnitTreeSelect
                id={ORG_UNIT_SELECT_ID}
                value={orgUnitId ?? null}
                onChange={(nextId) => updateParams({ ou: nextId || null, page: null })}
                legalEntityId={legalEntityId}
                placeholder="Mọi đơn vị"
                size="sm"
                isClearable
              />
            </div>
            <Button
              variant={expiringOnly ? 'default' : 'outline'}
              size="sm"
              className="shrink-0"
              aria-pressed={expiringOnly}
              title="Chỉ nhân viên có phút sắp hết hạn hoặc đã quá hạn"
              aria-label="Chỉ sắp hết hạn / quá hạn"
              onClick={() => updateParams({ exp: expiringOnly ? null : '1', page: null })}
            >
              <AlarmClock className="h-3.5 w-3.5 lg:mr-1.5" />
              <span className="hidden lg:inline">Sắp hết hạn</span>
            </Button>
            {hasChipFilter && (
              <InlineFilterChips onClearAll={clearChipFilters} className="min-w-[96px]">
                {legalEntityName && <FilterChip label={`Pháp nhân: ${legalEntityName}`} onRemove={() => updateParams({ le: null, ou: null, page: null })} />}
                {orgUnitId && <FilterChip label="Đơn vị: đã chọn" onRemove={() => updateParams({ ou: null, page: null })} />}
                {expiringOnly && <FilterChip label="Sắp hết hạn / quá hạn" onRemove={() => updateParams({ exp: null, page: null })} />}
              </InlineFilterChips>
            )}
          </>
        }
        toolbarExtraRight={
          <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới sổ nghỉ bù" aria-label="Làm mới sổ nghỉ bù" onClick={() => refetch()}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
        }
        emptyIcon={<Clock className="h-6 w-6" />}
        emptyTitle={hasFilter ? 'Không có nhân viên khớp bộ lọc' : 'Chưa có sổ nghỉ bù nào'}
        emptyDescription={
          hasFilter
            ? 'Thử từ khoá khác hoặc bỏ bớt bộ lọc.'
            : 'Sổ được ghi khi tính công gặp OT chọn nghỉ bù hoặc đơn nghỉ bù, hoặc khi HR điều chỉnh. Loại nghỉ trừ sổ được bật ở Cấu hình chấm công → Loại nghỉ.'
        }
        emptyAction={
          hasFilter ? (
            <Button size="sm" variant="outline" onClick={clearAll}>
              Xoá tìm kiếm và bộ lọc
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              <RefreshCw className="mr-1.5 h-4 w-4" /> Làm mới
            </Button>
          )
        }
      />

      <CompOffLedgerDrawer isOpen={Boolean(target)} onClose={() => setTarget(null)} target={target} />
    </PageContainer>
  );
};

export default TaCompOffLedgerPage;
