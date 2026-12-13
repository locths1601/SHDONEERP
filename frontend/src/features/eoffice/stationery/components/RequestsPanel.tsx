import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { BaseDataGrid, type DataGridColumn } from '@/components/common/datagrid/index';
import { CustomSelect, SearchInput, ServerPagination, StatusBadge } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { formatUtcDate } from '@/lib/utils';
import { useStationeryRequests } from '../hooks/useStationery';
import { itemsSummary, REQUEST_STATUS_LABEL, REQUEST_STATUS_TONE } from '../stationeryUi';
import type { StationeryLegalEntityOption, StationeryRequestListItem, StationeryRequestQuery, StationeryRequestStatus, StationeryRequestView } from '../types';

interface Props {
  view: StationeryRequestView;
  /** Pháp nhân để lọc (chỉ hiện ô lọc khi có từ hai pháp nhân). */
  legalEntities: StationeryLegalEntityOption[];
  status: StationeryRequestStatus | '';
  onStatusChange: (status: StationeryRequestStatus | '') => void;
  onOpen: (id: string) => void;
}

/** Danh sách đề nghị VPP: của tôi (view=Mine) hoặc cần duyệt cấp (view=All). Tìm theo người đề nghị, ghi chú, tên / mã hàng ở máy chủ. */
export function RequestsPanel({ view, legalEntities, status, onStatusChange, onOpen }: Props) {
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [legalEntityId, setLegalEntityId] = useState('');
  const [page, setPage] = useState({ pageNumber: 1, pageSize: 25 });

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (search !== searchText.trim()) {
        setSearch(searchText.trim());
        setPage((p) => ({ ...p, pageNumber: 1 }));
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchText, search]);

  const query: StationeryRequestQuery = {
    view,
    status: status || undefined,
    searchTerm: search || undefined,
    legalEntityId: legalEntityId || undefined,
    ...page,
  };
  const { data, isLoading, isFetching, isError, error, refetch } = useStationeryRequests(query);
  const rows = data?.items ?? [];

  const columns = useMemo<DataGridColumn<StationeryRequestListItem>[]>(
    () => [
      {
        id: 'createdAtUtc',
        header: 'Ngày lập',
        accessorKey: 'createdAtUtc',
        width: 135,
        cell: ({ row }) => <span className="text-xs tabular-nums">{formatUtcDate(row.createdAtUtc)}</span>,
      },
      ...(view === 'All'
        ? [
            {
              id: 'requester',
              header: 'Người đề nghị',
              accessorFn: (r: StationeryRequestListItem) => `${r.requesterName} ${r.requesterEmployeeCode ?? ''}`,
              minWidth: 200,
              cell: ({ row }: { row: StationeryRequestListItem }) => (
                <div className="min-w-0">
                  <EmployeeNameTag userId={row.requesterUserId} name={row.requesterName} code={row.requesterEmployeeCode} />
                  {row.requesterOrgUnitName && <div className="truncate text-[11px] text-muted-foreground">{row.requesterOrgUnitName}</div>}
                </div>
              ),
            } satisfies DataGridColumn<StationeryRequestListItem>,
          ]
        : []),
      {
        id: 'items',
        header: 'Mặt hàng',
        accessorFn: (r) => itemsSummary(r.firstItemName, r.lineCount),
        minWidth: 220,
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate" title={row.note ?? undefined}>{itemsSummary(row.firstItemName, row.lineCount)}</span>
            {row.hasShortage && (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400" title="Có mặt hàng xin nhiều hơn tồn hiện có">
                <AlertTriangle className="h-3 w-3" aria-hidden />
                Vượt tồn
              </span>
            )}
          </div>
        ),
      },
      {
        id: 'status',
        header: 'Trạng thái',
        accessorKey: 'status',
        width: 120,
        cell: ({ row }) => (
          <StatusBadge status={row.status} label={REQUEST_STATUS_LABEL[row.status]} tone={REQUEST_STATUS_TONE[row.status]} size="sm" />
        ),
      },
      {
        id: 'decided',
        header: 'Xử lý',
        accessorFn: (r) => r.decidedByName ?? '',
        minWidth: 170,
        cell: ({ row }) =>
          row.decidedAtUtc ? (
            <div className="min-w-0 text-xs">
              <div className="truncate">{row.decidedByName ?? '—'}</div>
              <div className="tabular-nums text-[11px] text-muted-foreground">{formatUtcDate(row.decidedAtUtc)}</div>
            </div>
          ) : (
            <span className="text-xs text-slate-400">—</span>
          ),
      },
      ...(legalEntities.length > 1
        ? [
            {
              id: 'legalEntityName',
              header: 'Pháp nhân',
              accessorKey: 'legalEntityName',
              minWidth: 160,
              cell: ({ row }: { row: StationeryRequestListItem }) => <span className="truncate text-xs">{row.legalEntityName}</span>,
            } satisfies DataGridColumn<StationeryRequestListItem>,
          ]
        : []),
    ],
    [view, legalEntities.length],
  );

  return (
    <BaseDataGrid<StationeryRequestListItem>
      data={rows}
      columns={columns}
      keyExtractor={(r) => r.id}
      gridStorageKey={`eoffice_stationery_requests_${view}`}
      defaultRowHeight="normal"
      enablePagination={false}
      hideToolbarSearch
      loading={isLoading}
      isError={isError}
      errorMessage={(error as { message?: string } | null)?.message ?? 'Không tải được danh sách đề nghị.'}
      onRetry={() => refetch()}
      emptyText={
        status || search || legalEntityId
          ? 'Không có đề nghị nào khớp bộ lọc.'
          : view === 'Mine'
            ? 'Bạn chưa lập đề nghị văn phòng phẩm nào. Bấm "Lập đề nghị" để bắt đầu.'
            : 'Chưa có đề nghị nào cần cấp.'
      }
      onRefresh={() => refetch()}
      onRowClick={(row) => onOpen(row.id)}
      // Lưới chỉ để xem và mở chi tiết: chế độ Excel chặn sự kiện bấm ô nên onRowClick không chạy.
      enableExcelMode={false}
      fitViewport
      className="min-h-[360px] short:min-h-[240px]"
      toolbarExtraLeft={
        <div className="flex min-w-0 items-center gap-2">
          <SearchInput
            value={searchText}
            onChange={setSearchText}
            placeholder={view === 'All' ? 'Tìm người đề nghị, mặt hàng…' : 'Tìm mặt hàng, ghi chú…'}
            className="w-44 sm:w-60"
            aria-label="Tìm đề nghị"
          />
          <CustomSelect
            size="sm"
            isClearable
            ariaLabel="Trạng thái"
            placeholder="Mọi trạng thái"
            containerClassName="w-32 sm:w-40 shrink-0"
            value={status}
            onChange={(v) => {
              onStatusChange((v || '') as StationeryRequestStatus | '');
              setPage((p) => ({ ...p, pageNumber: 1 }));
            }}
            options={(Object.keys(REQUEST_STATUS_LABEL) as StationeryRequestStatus[]).map((s) => ({ value: s, label: REQUEST_STATUS_LABEL[s] }))}
          />
          {legalEntities.length > 1 && (
            <CustomSelect
              size="sm"
              isClearable
              ariaLabel="Pháp nhân"
              placeholder="Mọi pháp nhân"
              containerClassName="hidden w-40 shrink-0 md:block xl:w-52"
              value={legalEntityId}
              onChange={(v) => {
                setLegalEntityId(v || '');
                setPage((p) => ({ ...p, pageNumber: 1 }));
              }}
              options={legalEntities.map((le) => ({ value: le.id, label: le.name }))}
            />
          )}
        </div>
      }
      footerSummary={() => (
        <ServerPagination
          page={page.pageNumber}
          pageSize={page.pageSize}
          totalItems={data?.totalItems ?? 0}
          isFetching={isFetching}
          itemLabel="đề nghị"
          onPageChange={(pageNumber) => setPage((p) => ({ ...p, pageNumber }))}
          onPageSizeChange={(pageSize) => setPage({ pageNumber: 1, pageSize })}
        />
      )}
    />
  );
}
