import React, { useEffect, useMemo, useState } from 'react';
import { FileUp, History, ListX, RefreshCw } from 'lucide-react';
import { Button, Can, CustomSelect, FilterChip, InlineFilterChips, Modal } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { formatUtcDate } from '@/lib/utils';
import { ALL_SCOPES, readServerSort, serverSortPatch, type ServerSortMap } from '../../shared';
import { TA_LOG_IMPORT_PERMISSION } from '../constants';
import { useTaLogImportBatches } from '../hooks/useTaLogs';
import type { TaLogImportBatchError, TaLogImportBatchQuery, TaLogImportBatchRow, TaLogImportBatchSortBy } from '../types';
import { parseBatchErrors } from '../utils/importBatch';
import { LogImportResultBadge } from './LogBadges';
import { LogImportDrawer } from './LogImportDrawer';

/** Cột của lưới → cột sắp xếp phía server (sp_Ta_Log_ImportBatch_GetPaged, migration 0130). */
const BATCH_SORT: Readonly<Record<string, TaLogImportBatchSortBy>> & ServerSortMap = {
  file: 'FileName',
  legalEntity: 'LegalEntityName',
  total: 'TotalRows',
  accepted: 'AcceptedRows',
  rejected: 'RejectedRows',
  createdAt: 'CreatedAtUtc',
};

const PAGE_SIZES = [25, 50, 100];
const DEFAULT_PAGE_SIZE = 25;

const Count = ({ value, className }: { value: number; className?: string }) => (
  <span className={`block text-right font-mono text-xs tabular-nums ${className ?? 'text-slate-700 dark:text-slate-200'}`}>{value.toLocaleString('vi-VN')}</span>
);

interface Props {
  params: URLSearchParams;
  updateParams: (patch: Record<string, string | null>) => void;
  legalEntities: LegalEntityLookupDto[];
}

/**
 * Tab "Lịch sử nhập": mỗi dòng một đợt nhập log từ tệp (tệp, pháp nhân, số dòng đã thành log / bị bỏ qua, người nhập).
 * Chỉ thấy các đợt nhập của pháp nhân mà mình có quyền `ta.log.import`. Trạng thái trên URL: `le`, `sort`, `dir`, `page`, `size`.
 */
export const ImportBatchesTab: React.FC<Props> = ({ params, updateParams, legalEntities }) => {
  const legalEntityId = params.get('le') || undefined;
  const pageNumber = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const rawSize = Number(params.get('size'));
  const pageSize = PAGE_SIZES.includes(rawSize) ? rawSize : DEFAULT_PAGE_SIZE;
  const sort = readServerSort(params, BATCH_SORT);

  const query = useMemo<TaLogImportBatchQuery>(
    () => ({ legalEntityId, sortBy: sort.sortBy as TaLogImportBatchSortBy | undefined, sortOrder: sort.sortOrder, pageNumber, pageSize }),
    [legalEntityId, sort.sortBy, sort.sortOrder, pageNumber, pageSize]
  );
  const { data, isLoading, isFetching, isError, error, refetch, isPlaceholderData } = useTaLogImportBatches(query);
  const items = data?.items ?? [];

  // Trang vượt quá tổng số trang → về trang 1 thay vì hiện lưới trống.
  useEffect(() => {
    if (data && !isPlaceholderData && data.items.length === 0 && data.totalItems > 0 && pageNumber > 1) updateParams({ page: null });
  }, [data, isPlaceholderData, pageNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  const [importing, setImporting] = useState(false);
  const [detail, setDetail] = useState<TaLogImportBatchRow | null>(null);
  const detailErrors = useMemo<TaLogImportBatchError[]>(() => parseBatchErrors(detail?.errorsJson), [detail]);

  const legalEntityName = legalEntityId ? legalEntities.find((le) => le.id === legalEntityId)?.name ?? 'đã chọn' : null;
  const legalEntityOptions = useMemo(
    () => [{ value: ALL_SCOPES, label: 'Mọi pháp nhân' }, ...legalEntities.map((le) => ({ value: le.id, label: le.name }))],
    [legalEntities]
  );

  const columns: Column<TaLogImportBatchRow>[] = [
    {
      key: 'createdAt',
      header: 'Thời điểm nhập',
      width: '150px',
      accessorFn: (r) => formatUtcDate(r.createdAtUtc),
      render: (r) => <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-100">{formatUtcDate(r.createdAtUtc)}</span>,
    },
    {
      key: 'file',
      header: 'Tệp',
      minWidth: '220px',
      accessorFn: (r) => r.fileName,
      render: (r) => (
        <span className="block truncate text-sm text-slate-800 dark:text-slate-100" title={r.fileName}>
          {r.fileName}
        </span>
      ),
    },
    {
      key: 'total',
      header: 'Số dòng',
      width: '96px',
      align: 'right',
      accessorFn: (r) => r.totalRows,
      render: (r) => <Count value={r.totalRows} />,
    },
    {
      key: 'accepted',
      header: 'Thành log',
      width: '104px',
      align: 'right',
      accessorFn: (r) => r.acceptedRows,
      render: (r) => <Count value={r.acceptedRows} className="font-semibold text-emerald-700 dark:text-emerald-400" />,
    },
    {
      key: 'rejected',
      header: 'Bỏ qua',
      width: '96px',
      align: 'right',
      accessorFn: (r) => r.rejectedRows,
      render: (r) => <Count value={r.rejectedRows} className={r.rejectedRows > 0 ? 'font-semibold text-amber-700 dark:text-amber-400' : 'text-slate-400 dark:text-slate-500'} />,
    },
    {
      key: 'createdBy',
      header: 'Người nhập',
      minWidth: '180px',
      sortable: false,
      accessorFn: (r) => r.createdByName ?? '',
      render: (r) => <EmployeeNameTag userId={r.createdByUserId} name={r.createdByName ?? 'Không rõ'} nameClassName="text-sm" />,
    },
    {
      key: 'legalEntity',
      header: 'Pháp nhân',
      width: '180px',
      accessorFn: (r) => r.legalEntityName ?? '',
      render: (r) => (
        <span className="block truncate text-xs text-slate-700 dark:text-slate-200" title={r.legalEntityName ?? undefined}>
          {r.legalEntityName ?? '—'}
        </span>
      ),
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
        if (r.rejectedRows === 0) return null;
        const what = `Xem ${r.rejectedRows} dòng bị bỏ qua của tệp ${r.fileName}`;
        return (
          <Button variant="ghost" size="xs" className="w-7 px-0" title={what} aria-label={what} onClick={() => setDetail(r)}>
            <ListX className="h-3.5 w-3.5" />
          </Button>
        );
      },
    },
  ];

  const importButton = (
    <Can permission={TA_LOG_IMPORT_PERMISSION}>
      <Button size="sm" className="shrink-0" title="Nhập log chấm công từ tệp Excel / CSV" aria-label="Nhập từ tệp" onClick={() => setImporting(true)}>
        <FileUp className="h-3.5 w-3.5 sm:mr-1.5" />
        <span className="hidden sm:inline">Nhập từ tệp</span>
      </Button>
    </Can>
  );

  return (
    <>
      <DataGrid
        columns={columns}
        data={items}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được lịch sử nhập"
        density="compact"
        stickyHeader
        gridStorageKey="ta-log-import-batches"
        sortBy={sort.columnKey}
        sortOrder={sort.direction}
        onSortChange={(next) => updateParams(serverSortPatch(next, BATCH_SORT))}
        page={pageNumber}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZES}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages}
        onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : null })}
        onPageSizeChange={(s) => updateParams({ size: s === DEFAULT_PAGE_SIZE ? null : String(s), page: null })}
        // Một hàng (Rule 25): bộ lọc + chip đang lọc bên trái; "Làm mới" và "Nhập từ tệp" ghim bên phải.
        toolbarExtraLeft={
          <>
            <div className="w-44 shrink-0 xl:w-56">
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
            {legalEntityName && (
              <InlineFilterChips onClearAll={() => updateParams({ le: null, page: null })} className="min-w-[96px]">
                <FilterChip label={`Pháp nhân: ${legalEntityName}`} onRemove={() => updateParams({ le: null, page: null })} />
              </InlineFilterChips>
            )}
          </>
        }
        toolbarExtraRight={
          <>
            <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới lịch sử nhập" aria-label="Làm mới lịch sử nhập" onClick={() => refetch()}>
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            </Button>
            {importButton}
          </>
        }
        emptyIcon={<History className="h-6 w-6" />}
        emptyTitle={legalEntityId ? 'Pháp nhân này chưa có đợt nhập nào' : 'Chưa có đợt nhập log nào'}
        emptyDescription="Mỗi lần lưu một tệp log tạo một đợt nhập ở đây — trong các pháp nhân bạn được nhập log."
        emptyAction={
          <Can
            permission={TA_LOG_IMPORT_PERMISSION}
            fallback={
              <Button size="sm" variant="outline" onClick={() => refetch()}>
                <RefreshCw className="mr-1.5 h-4 w-4" /> Làm mới
              </Button>
            }
          >
            <Button size="sm" onClick={() => setImporting(true)}>
              <FileUp className="mr-1.5 h-4 w-4" /> Nhập từ tệp
            </Button>
          </Can>
        }
      />

      <LogImportDrawer isOpen={importing} onClose={() => setImporting(false)} legalEntities={legalEntities} defaultLegalEntityId={legalEntityId} />

      <Modal
        isOpen={Boolean(detail)}
        onClose={() => setDetail(null)}
        title="Dòng bị bỏ qua"
        description={detail ? `${detail.fileName} — ${detail.rejectedRows.toLocaleString('vi-VN')} dòng không thành log` : undefined}
        size="lg"
        footer={
          <div className="flex justify-end">
            <Button variant="outline" onClick={() => setDetail(null)}>
              Đóng
            </Button>
          </div>
        }
      >
        {detail && (
          <div className="space-y-2">
            {detailErrors.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-300">Đợt nhập này không lưu chi tiết các dòng bị bỏ qua.</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="ta-log-import-batch-errors">
                {detailErrors.map((e) => (
                  <li key={e.row} className="grid grid-cols-[3rem_minmax(0,1fr)] items-start gap-x-3 py-1.5 text-xs">
                    <span className="text-right font-mono tabular-nums text-slate-500 dark:text-slate-400" title="Số dòng trong tệp">
                      {e.row}
                    </span>
                    <span className="min-w-0 space-y-0.5">
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                        <LogImportResultBadge result={e.result} />
                        <span className="font-mono text-slate-700 dark:text-slate-200">{e.code || '—'}</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">{e.time || '—'}</span>
                      </span>
                      {e.message && <span className="block break-words text-slate-600 dark:text-slate-300">{e.message}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {detail.rejectedRows > detailErrors.length && detailErrors.length > 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Chỉ lưu {detailErrors.length} dòng đầu; còn {(detail.rejectedRows - detailErrors.length).toLocaleString('vi-VN')} dòng khác. Chọn lại tệp gốc ở “Nhập từ tệp” để
                xem đủ từng dòng.
              </p>
            )}
          </div>
        )}
      </Modal>
    </>
  );
};
