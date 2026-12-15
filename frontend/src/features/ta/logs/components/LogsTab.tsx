import React, { useEffect, useMemo, useState } from 'react';
import { Ban, FileDown, FileUp, Fingerprint, MapPinOff, Plus, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Can, ConfirmDialog, CustomSelect, DatePicker, FilterChip, InlineFilterChips, Textarea } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import {
  ALL_SCOPES,
  ConfirmConflictNote,
  EmployeeSelect,
  formatDateVi,
  parseIsoDate,
  readServerSort,
  serverSortPatch,
  useEmployeeById,
  useRowConfirm,
  type ServerSortMap,
} from '../../shared';
import {
  LOG_SOURCE_LABELS,
  LOG_STATUS_LABELS,
  TA_LOG_CREATE_PERMISSION,
  TA_LOG_DELETE_PERMISSION,
  TA_LOG_EXPORT_PERMISSION,
  TA_LOG_IMPORT_PERMISSION,
  LOG_EXPORT_MAX_ROWS,
  VOID_REASON_MAX_LENGTH,
} from '../constants';
import { useExportTaLogs, useTaAttendanceLogs, useVoidTaLog } from '../hooks/useTaLogs';
import type { TaAttendanceLogQuery, TaAttendanceLogRow, TaLogSortBy, TaLogSource, TaLogStatus } from '../types';
import { formatLogTimeVi } from '../utils/logTime';
import { toLogExportQuery } from '../utils/logExport';
import { AddLogDrawer } from './AddLogDrawer';
import { LogSourceBadge, LogStatusBadge, OutOfZoneBadge } from './LogBadges';
import { LogImportDrawer } from './LogImportDrawer';

/** Cột của lưới → cột sắp xếp phía server (sp_Ta_Log_GetPaged, migration 0118). */
const LOG_SORT: Readonly<Record<string, TaLogSortBy>> & ServerSortMap = {
  employee: 'EmployeeName',
  time: 'LogTime',
  source: 'Source',
  status: 'Status',
  legalEntity: 'LegalEntityName',
};

const PAGE_SIZES = [25, 50, 100];
const DEFAULT_PAGE_SIZE = 25;
const VOID_REASON_ID = 'ta-log-void-reason';

const SOURCES = Object.keys(LOG_SOURCE_LABELS) as TaLogSource[];
const STATUSES = Object.keys(LOG_STATUS_LABELS) as TaLogStatus[];
const SOURCE_OPTIONS = [{ value: ALL_SCOPES, label: 'Mọi nguồn' }, ...SOURCES.map((s) => ({ value: s, label: LOG_SOURCE_LABELS[s] }))];
const STATUS_OPTIONS = [{ value: ALL_SCOPES, label: 'Mọi trạng thái' }, ...STATUSES.map((s) => ({ value: s, label: LOG_STATUS_LABELS[s] }))];

/** Ngày trên URL chỉ được dùng khi đúng dạng yyyy-MM-dd. */
const urlDate = (value: string | null) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) && parseIsoDate(value) ? value : undefined);

const Muted = ({ children }: { children: React.ReactNode }) => <span className="text-xs text-slate-400 dark:text-slate-500">{children}</span>;

interface Props {
  params: URLSearchParams;
  updateParams: (patch: Record<string, string | null>) => void;
  legalEntities: LegalEntityLookupDto[];
}

/**
 * Tab "Log chấm công": mỗi dòng một log (kể cả log đã hủy), HR thêm log bằng tay và hủy log kèm lý do.
 * Log không sửa, không xóa. Trạng thái nằm trên URL: `le`, `emp`, `from`, `to`, `src`, `st`, `oz`, `sort`, `dir`, `page`, `size`.
 */
export const LogsTab: React.FC<Props> = ({ params, updateParams, legalEntities }) => {
  const legalEntityId = params.get('le') || undefined;
  const employeeId = params.get('emp') || undefined;
  const fromDate = urlDate(params.get('from'));
  const toDate = urlDate(params.get('to'));
  const rawSource = params.get('src') as TaLogSource | null;
  const source = rawSource && SOURCES.includes(rawSource) ? rawSource : undefined;
  const rawStatus = params.get('st') as TaLogStatus | null;
  const status = rawStatus && STATUSES.includes(rawStatus) ? rawStatus : undefined;
  const outOfZoneOnly = params.get('oz') === '1';
  const pageNumber = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const rawSize = Number(params.get('size'));
  const pageSize = PAGE_SIZES.includes(rawSize) ? rawSize : DEFAULT_PAGE_SIZE;
  const sort = readServerSort(params, LOG_SORT);

  const query = useMemo<TaAttendanceLogQuery>(
    () => ({
      legalEntityId,
      employeeId,
      fromDate,
      toDate,
      source,
      status,
      isOutOfZone: outOfZoneOnly ? true : undefined,
      sortBy: sort.sortBy as TaLogSortBy | undefined,
      sortOrder: sort.sortOrder,
      pageNumber,
      pageSize,
    }),
    [legalEntityId, employeeId, fromDate, toDate, source, status, outOfZoneOnly, sort.sortBy, sort.sortOrder, pageNumber, pageSize]
  );
  const { data, isLoading, isFetching, isError, error, refetch, isPlaceholderData } = useTaAttendanceLogs(query);
  const items = data?.items ?? [];

  // Trang vượt quá tổng số trang (vd. lọc làm số log giảm) → về trang 1 thay vì hiện lưới trống.
  useEffect(() => {
    if (data && !isPlaceholderData && data.items.length === 0 && data.totalItems > 0 && pageNumber > 1) updateParams({ page: null });
  }, [data, isPlaceholderData, pageNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);

  // Xuất Excel (T09): đúng bộ lọc đang xem (không kèm trang / sắp xếp). Khoảng ngày bắt buộc vì tên tệp mang nó.
  const exportMutation = useExportTaLogs();
  const startExport = () => {
    const exportQuery = toLogExportQuery(query);
    if (!exportQuery) {
      toast.warning('Chọn "Từ ngày" và "Đến ngày" trước khi xuất — tệp Excel mang khoảng ngày đó.');
      return;
    }
    exportMutation.mutate(exportQuery);
  };

  // Hủy log: lý do là bắt buộc. 409 = người khác vừa hủy trước → tải lại, không cần hủy nữa.
  const voidMutation = useVoidTaLog();
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();
  const voidConfirm = useRowConfirm<TaAttendanceLogRow>({
    run: (row) => voidMutation.mutateAsync({ id: row.id, reason: reason.trim() }),
    reload: async () => (await refetch()).data?.items ?? [],
    stillApplies: (fresh) => fresh.status === 'Active',
  });
  const voidTarget = voidConfirm.target;
  const openVoid = (row: TaAttendanceLogRow) => {
    setReason('');
    setReasonError(undefined);
    voidConfirm.open(row);
  };
  const confirmVoid = () => {
    if (!reason.trim()) {
      setReasonError('Phải nhập lý do hủy log.');
      document.getElementById(VOID_REASON_ID)?.focus();
      return;
    }
    void voidConfirm.confirm();
  };

  const filterEmployee = useEmployeeById(employeeId, legalEntityId);
  const legalEntityName = legalEntityId ? legalEntities.find((le) => le.id === legalEntityId)?.name ?? 'đã chọn' : null;
  const hasChipFilter = Boolean(legalEntityId || employeeId || fromDate || toDate || source || status);
  const hasFilter = hasChipFilter || outOfZoneOnly;
  const clearChipFilters = () => updateParams({ le: null, emp: null, from: null, to: null, src: null, st: null, page: null });
  const clearAll = () => updateParams({ le: null, emp: null, from: null, to: null, src: null, st: null, oz: null, page: null });

  const legalEntityOptions = useMemo(
    () => [{ value: ALL_SCOPES, label: 'Mọi pháp nhân' }, ...legalEntities.map((le) => ({ value: le.id, label: le.name }))],
    [legalEntities]
  );

  const columns: Column<TaAttendanceLogRow>[] = [
    {
      key: 'employee',
      header: 'Nhân viên',
      minWidth: '220px',
      accessorFn: (r) => `${r.employeeName ?? ''} ${r.employeeCode}`.trim(),
      render: (r) => <EmployeeNameTag employeeId={r.employeeId} name={r.employeeName ?? r.employeeCode} code={r.employeeCode} nameClassName="text-sm" />,
    },
    {
      key: 'time',
      header: 'Giờ chấm công',
      width: '150px',
      accessorFn: (r) => formatLogTimeVi(r.logTime),
      render: (r) => (
        <span
          data-testid={`ta-log-time-${r.id}`}
          className={`block whitespace-nowrap text-xs font-semibold tabular-nums ${
            r.status === 'Voided' ? 'text-slate-400 line-through dark:text-slate-500' : 'text-slate-800 dark:text-slate-100'
          }`}
        >
          {formatLogTimeVi(r.logTime)}
        </span>
      ),
    },
    {
      key: 'source',
      header: 'Nguồn',
      width: '190px',
      accessorFn: (r) => [LOG_SOURCE_LABELS[r.source] ?? r.source, r.deviceName].filter(Boolean).join(' · '),
      render: (r) => {
        const by = r.deviceName ?? (r.source === 'Manual' ? r.createdByName : null);
        return (
          <span data-testid={`ta-log-source-${r.id}`} className="flex min-w-0 items-center gap-1.5">
            <LogSourceBadge source={r.source} />
            {by && (
              <span className="min-w-0 truncate text-xs text-slate-500 dark:text-slate-400" title={r.deviceName ? `Máy chấm công: ${by}` : `Người nhập: ${by}`}>
                {by}
              </span>
            )}
          </span>
        );
      },
    },
    {
      key: 'zone',
      header: 'Vị trí',
      width: '110px',
      sortable: false,
      accessorFn: (r) => (r.isOutOfZone ? 'Ngoài vị trí' : ''),
      render: (r) => (
        <span data-testid={`ta-log-zone-${r.id}`}>
          <OutOfZoneBadge outOfZone={r.isOutOfZone} />
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '110px',
      accessorFn: (r) => LOG_STATUS_LABELS[r.status] ?? r.status,
      render: (r) => (
        <span data-testid={`ta-log-status-${r.id}`}>
          <LogStatusBadge status={r.status} />
        </span>
      ),
    },
    {
      key: 'void',
      header: 'Lý do hủy',
      minWidth: '200px',
      sortable: false,
      accessorFn: (r) => r.voidReason ?? '',
      render: (r) => {
        if (r.status !== 'Voided') return <Muted>—</Muted>;
        const who = [r.voidedByName, r.voidedAtUtc ? formatDateVi(r.voidedAtUtc) : null].filter(Boolean).join(' · ');
        return (
          <span data-testid={`ta-log-void-${r.id}`} className="block min-w-0" title={[r.voidReason, who && `Người hủy: ${who}`].filter(Boolean).join('\n')}>
            <span className="block truncate text-xs text-slate-700 dark:text-slate-200">{r.voidReason}</span>
            {who && <span className="block truncate text-2xs text-slate-500 dark:text-slate-400">{who}</span>}
          </span>
        );
      },
    },
    {
      key: 'legalEntity',
      header: 'Pháp nhân',
      width: '160px',
      accessorFn: (r) => r.legalEntityName ?? '',
      render: (r) =>
        r.legalEntityName ? (
          <span className="block truncate text-xs text-slate-700 dark:text-slate-200" title={r.legalEntityName}>
            {r.legalEntityName}
          </span>
        ) : (
          <Muted>—</Muted>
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
        if (r.status !== 'Active') return null;
        const what = `Hủy log ${formatLogTimeVi(r.logTime)} của ${r.employeeName ?? r.employeeCode} (${r.employeeCode})`;
        return (
          <Can permission={TA_LOG_DELETE_PERMISSION}>
            <Button variant="ghost" size="xs" className="w-7 px-0 text-rose-600 hover:text-rose-700 dark:text-rose-400" title={what} aria-label={what} onClick={() => openVoid(r)}>
              <Ban className="h-3.5 w-3.5" />
            </Button>
          </Can>
        );
      },
    },
  ];

  const addButton = (
    <Can permission={TA_LOG_CREATE_PERMISSION}>
      <Button size="sm" className="shrink-0" title="Thêm log chấm công bằng tay" aria-label="Thêm log" onClick={() => setAdding(true)}>
        <Plus className="h-3.5 w-3.5 sm:mr-1.5" />
        <span className="hidden sm:inline">Thêm log</span>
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
        errorTitle="Không tải được log chấm công"
        density="compact"
        stickyHeader
        gridStorageKey="ta-log-list"
        // Sắp xếp trên toàn bộ dữ liệu (server), không chỉ trong trang đang xem.
        sortBy={sort.columnKey}
        sortOrder={sort.direction}
        onSortChange={(next) => updateParams(serverSortPatch(next, LOG_SORT))}
        page={pageNumber}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZES}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages}
        onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : null })}
        onPageSizeChange={(s) => updateParams({ size: s === DEFAULT_PAGE_SIZE ? null : String(s), page: null })}
        // Một hàng (Rule 25): bộ lọc + chip đang lọc cuộn ngang trong vùng trái; "Làm mới" và "Thêm log" ghim bên phải.
        toolbarExtraLeft={
          <>
            <div className="w-44 shrink-0 xl:w-56">
              <EmployeeSelect
                value={employeeId ?? ''}
                onChange={(emp) => updateParams({ emp: emp || null, page: null })}
                legalEntityId={legalEntityId}
                placeholder="Mọi nhân viên"
                ariaLabel="Lọc theo nhân viên"
                title="Lọc theo nhân viên"
                size="sm"
              />
            </div>
            <div className="w-36 shrink-0 xl:w-44">
              <CustomSelect
                options={legalEntityOptions}
                value={legalEntityId ?? ALL_SCOPES}
                onChange={(next) => updateParams({ le: next && next !== ALL_SCOPES ? next : null, emp: null, page: null })}
                isClearable={false}
                searchable={legalEntities.length > 8}
                size="sm"
                ariaLabel="Lọc theo pháp nhân"
                title="Lọc theo pháp nhân"
              />
            </div>
            <div className="w-32 shrink-0" title="Từ ngày (giờ chấm công)">
              <DatePicker value={fromDate ?? ''} onChange={(v) => updateParams({ from: v || null, page: null })} placeholder="Từ ngày" size="sm" maxDate={toDate} />
            </div>
            <div className="w-32 shrink-0" title="Đến ngày (giờ chấm công)">
              <DatePicker value={toDate ?? ''} onChange={(v) => updateParams({ to: v || null, page: null })} placeholder="Đến ngày" size="sm" minDate={fromDate} />
            </div>
            <div className="w-36 shrink-0">
              <CustomSelect
                options={SOURCE_OPTIONS}
                value={source ?? ALL_SCOPES}
                onChange={(next) => updateParams({ src: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo nguồn log"
                title="Lọc theo nguồn log"
              />
            </div>
            <div className="w-36 shrink-0">
              <CustomSelect
                options={STATUS_OPTIONS}
                value={status ?? ALL_SCOPES}
                onChange={(next) => updateParams({ st: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo trạng thái log"
                title="Lọc theo trạng thái log"
              />
            </div>
            <Button
              variant={outOfZoneOnly ? 'secondary' : 'outline'}
              size="sm"
              className="shrink-0"
              aria-pressed={outOfZoneOnly}
              aria-label="Chỉ hiện log ngoài vị trí"
              title="Chỉ hiện log chấm ngoài bán kính GPS / Wi-Fi cho phép. Log vẫn tính công, ngày đó cần giải trình."
              onClick={() => updateParams({ oz: outOfZoneOnly ? null : '1', page: null })}
            >
              <MapPinOff className="h-3.5 w-3.5 xl:mr-1.5" />
              <span className="hidden xl:inline">Ngoài vị trí</span>
            </Button>
            {hasChipFilter && (
              <InlineFilterChips onClearAll={clearChipFilters} className="min-w-[96px]">
                {employeeId && (
                  <FilterChip
                    label={`Nhân viên: ${filterEmployee ? `${filterEmployee.fullName} (${filterEmployee.employeeCode})` : 'đã chọn'}`}
                    onRemove={() => updateParams({ emp: null, page: null })}
                  />
                )}
                {legalEntityName && <FilterChip label={`Pháp nhân: ${legalEntityName}`} onRemove={() => updateParams({ le: null, emp: null, page: null })} />}
                {fromDate && <FilterChip label={`Từ ${formatDateVi(fromDate)}`} onRemove={() => updateParams({ from: null, page: null })} />}
                {toDate && <FilterChip label={`Đến ${formatDateVi(toDate)}`} onRemove={() => updateParams({ to: null, page: null })} />}
                {source && <FilterChip label={`Nguồn: ${LOG_SOURCE_LABELS[source]}`} onRemove={() => updateParams({ src: null, page: null })} />}
                {status && <FilterChip label={`Trạng thái: ${LOG_STATUS_LABELS[status]}`} onRemove={() => updateParams({ st: null, page: null })} />}
              </InlineFilterChips>
            )}
          </>
        }
        toolbarExtraRight={
          <>
            <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới log chấm công" aria-label="Làm mới log chấm công" onClick={() => refetch()}>
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            </Button>
            {/* Quyền nhập độc lập với quyền thêm log (rule 40): nút chỉ hiện khi có ta.log.import. */}
            <Can permission={TA_LOG_IMPORT_PERMISSION}>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0"
                title="Nhập log chấm công từ tệp Excel / CSV"
                aria-label="Nhập từ tệp"
                onClick={() => setImporting(true)}
              >
                <FileUp className="h-3.5 w-3.5 xl:mr-1.5" />
                <span className="hidden xl:inline">Nhập từ tệp</span>
              </Button>
            </Can>
            {/* Quyền xuất độc lập với quyền xem (rule 40): nút chỉ hiện khi có ta.log.export; máy chủ xét lại theo pháp nhân. */}
            <Can permission={TA_LOG_EXPORT_PERMISSION}>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0"
                title={`Xuất log đang lọc ra Excel — cần chọn khoảng ngày; tối đa ${LOG_EXPORT_MAX_ROWS.toLocaleString('vi-VN')} log mỗi lần`}
                aria-label="Xuất Excel"
                aria-busy={exportMutation.isPending}
                disabled={exportMutation.isPending}
                onClick={startExport}
              >
                <FileDown className={`h-3.5 w-3.5 xl:mr-1.5 ${exportMutation.isPending ? 'animate-pulse' : ''}`} />
                <span className="hidden xl:inline">Xuất Excel</span>
              </Button>
            </Can>
            {addButton}
          </>
        }
        emptyIcon={<Fingerprint className="h-6 w-6" />}
        emptyTitle={hasFilter ? 'Không có log khớp bộ lọc' : 'Chưa có log chấm công nào'}
        emptyDescription={
          hasFilter
            ? 'Thử khoảng ngày khác hoặc bỏ bớt bộ lọc.'
            : 'Log đến từ máy chấm công, check-in web / điện thoại, tệp nhập hoặc do HR nhập tay — trong các pháp nhân bạn được xem.'
        }
        emptyAction={
          hasFilter ? (
            <Button size="sm" variant="outline" onClick={clearAll}>
              Xoá bộ lọc
            </Button>
          ) : (
            <Can
              permission={TA_LOG_CREATE_PERMISSION}
              fallback={
                <Button size="sm" variant="outline" onClick={() => refetch()}>
                  <RefreshCw className="mr-1.5 h-4 w-4" /> Làm mới
                </Button>
              }
            >
              <Button size="sm" onClick={() => setAdding(true)}>
                <Plus className="mr-1.5 h-4 w-4" /> Thêm log bằng tay
              </Button>
            </Can>
          )
        }
      />

      <AddLogDrawer isOpen={adding} onClose={() => setAdding(false)} legalEntityId={legalEntityId} defaultEmployeeId={employeeId} />
      <LogImportDrawer isOpen={importing} onClose={() => setImporting(false)} legalEntities={legalEntities} defaultLegalEntityId={legalEntityId} />

      <ConfirmDialog
        isOpen={Boolean(voidTarget)}
        onClose={voidConfirm.close}
        isLoading={voidConfirm.busy}
        title="Hủy log chấm công?"
        description={
          voidTarget ? (
            <div className="space-y-2">
              {voidConfirm.conflict && <ConfirmConflictNote />}
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 text-xs">
                <dt className="text-muted-foreground">Nhân viên</dt>
                <dd className="min-w-0 text-foreground">
                  <EmployeeNameTag employeeId={voidTarget.employeeId} name={voidTarget.employeeName ?? voidTarget.employeeCode} code={voidTarget.employeeCode} nameClassName="text-sm" />
                </dd>
                <dt className="text-muted-foreground">Giờ chấm công</dt>
                <dd className="font-semibold tabular-nums text-foreground">{formatLogTimeVi(voidTarget.logTime)}</dd>
                <dt className="text-muted-foreground">Nguồn</dt>
                <dd>
                  <LogSourceBadge source={voidTarget.source} />
                </dd>
              </dl>
              <p>
                Log bị hủy <strong className="text-foreground">không còn được tính công</strong> và bảng công ngày đó sẽ được tính lại. Hệ thống không xóa dòng log: nó
                vẫn hiện trong danh sách với trạng thái “Đã hủy” kèm lý do và người hủy. Không hoàn tác được — hủy nhầm thì phải thêm log mới.
              </p>
              <Textarea
                id={VOID_REASON_ID}
                label="Lý do hủy *"
                rows={2}
                maxLength={VOID_REASON_MAX_LENGTH}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reasonError) setReasonError(undefined);
                }}
                error={reasonError}
                placeholder="Ví dụ: nhập nhầm giờ, máy ghi nhầm người…"
                aria-required="true"
              />
            </div>
          ) : undefined
        }
        confirmLabel="Hủy log"
        cancelLabel="Đóng"
        variant="danger"
        onConfirm={confirmVoid}
      />
    </>
  );
};
