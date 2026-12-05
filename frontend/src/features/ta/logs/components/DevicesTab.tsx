import React, { useEffect, useMemo, useState } from 'react';
import { KeyRound, Pencil, Plus, Power, PowerOff, RefreshCw, Router } from 'lucide-react';
import { Button, Can, ConfirmDialog, CustomSelect, FilterChip, InlineFilterChips, SearchInput, StatusBadge } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { ALL_SCOPES, ConfirmConflictNote, readServerSort, serverSortPatch, useRowConfirm, type ServerSortMap } from '../../shared';
import { TA_LOG_CREATE_PERMISSION } from '../constants';
import { useRegenerateTaDeviceKey, useSetTaDeviceStatus, useTaDevices } from '../hooks/useTaLogs';
import { useUrlSearchDraft } from '../hooks/useUrlSearchDraft';
import type { TaDeviceKeyIssued, TaDeviceQuery, TaDeviceRow, TaDeviceSortBy } from '../types';
import { formatUtcStampVi } from '../utils/logTime';
import { DeviceDrawer } from './DeviceDrawer';
import { DeviceKeyDialog } from './DeviceKeyDialog';

/** Cột của lưới → cột sắp xếp phía server (sp_Ta_Device_GetPaged, migration 0149). */
const DEVICE_SORT: Readonly<Record<string, TaDeviceSortBy>> & ServerSortMap = {
  name: 'Name',
  serial: 'Serial',
  legalEntity: 'LegalEntityName',
  branch: 'BranchName',
  lastSeen: 'LastSeenAtUtc',
  status: 'IsActive',
  createdAt: 'CreatedAtUtc',
};

const PAGE_SIZES = [25, 50, 100];
const DEFAULT_PAGE_SIZE = 25;

/** Bộ lọc trạng thái trên URL (`st`). */
const STATUS_OPTIONS = [
  { value: ALL_SCOPES, label: 'Mọi trạng thái' },
  { value: 'active', label: 'Đang dùng' },
  { value: 'inactive', label: 'Ngừng dùng' },
];

const statusLabel = (isActive: boolean) => (isActive ? 'Đang dùng' : 'Ngừng dùng');

interface Props {
  params: URLSearchParams;
  updateParams: (patch: Record<string, string | null>) => void;
  legalEntities: LegalEntityLookupDto[];
}

/**
 * Tab "Thiết bị": máy chấm công / middleware được đẩy log thẳng vào hệ thống bằng khóa API riêng của từng máy. Xem bằng
 * `ta.log.view`; khai báo, sửa, tạo khóa mới, ngừng dùng bằng `ta.log.create` (Q-PERM-1, TBD – default applied). Lưới không bao
 * giờ có khóa — khóa chỉ hiện một lần ngay sau khi tạo. Trạng thái trên URL: `q`, `le`, `st`, `sort`, `dir`, `page`, `size`.
 */
export const DevicesTab: React.FC<Props> = ({ params, updateParams, legalEntities }) => {
  const legalEntityId = params.get('le') || undefined;
  const searchTerm = params.get('q') ?? '';
  const rawStatus = params.get('st');
  const isActive = rawStatus === 'active' ? true : rawStatus === 'inactive' ? false : undefined;
  const pageNumber = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const rawSize = Number(params.get('size'));
  const pageSize = PAGE_SIZES.includes(rawSize) ? rawSize : DEFAULT_PAGE_SIZE;
  const sort = readServerSort(params, DEVICE_SORT);

  const query = useMemo<TaDeviceQuery>(
    () => ({
      legalEntityId,
      searchTerm: searchTerm.trim() || undefined,
      isActive,
      sortBy: sort.sortBy as TaDeviceSortBy | undefined,
      sortOrder: sort.sortOrder,
      pageNumber,
      pageSize,
    }),
    [legalEntityId, searchTerm, isActive, sort.sortBy, sort.sortOrder, pageNumber, pageSize]
  );
  const { data, isLoading, isFetching, isError, error, refetch, isPlaceholderData } = useTaDevices(query);
  const items = useMemo(() => data?.items ?? [], [data]);
  const search = useUrlSearchDraft(searchTerm, updateParams);

  // Trang vượt quá tổng số trang → về trang 1 thay vì hiện lưới trống.
  useEffect(() => {
    if (data && !isPlaceholderData && data.items.length === 0 && data.totalItems > 0 && pageNumber > 1) updateParams({ page: null });
  }, [data, isPlaceholderData, pageNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ngăn kéo: null = đóng; { row: null } = khai báo mới; có dòng = sửa (luôn nhận bản mới nhất của danh sách).
  const [drawer, setDrawer] = useState<{ row: TaDeviceRow | null } | null>(null);
  const liveRow = useMemo(() => (drawer?.row ? items.find((i) => i.id === drawer.row!.id) ?? drawer.row : null), [drawer, items]);

  // Khóa vừa cấp: chỉ ở đây (state của trang) cho tới khi người dùng đóng hộp thoại.
  const [issued, setIssued] = useState<{ key: TaDeviceKeyIssued; deviceName: string } | null>(null);
  const showKey = (key: TaDeviceKeyIssued, deviceName: string) => setIssued({ key, deviceName });

  const reload = async () => (await refetch()).data?.items ?? [];

  const regenerate = useRegenerateTaDeviceKey();
  const regenerateConfirm = useRowConfirm<TaDeviceRow>({
    run: async (row) => {
      const key = await regenerate.mutateAsync({ id: row.id, rowVersionBase64: row.rowVersionBase64 });
      regenerate.reset();
      showKey(key, row.name);
    },
    reload,
  });

  const setStatus = useSetTaDeviceStatus();
  const statusConfirm = useRowConfirm<TaDeviceRow>({
    run: (row) => setStatus.mutateAsync({ id: row.id, payload: { isActive: !row.isActive, rowVersionBase64: row.rowVersionBase64 } }),
    reload,
    stillApplies: (fresh, previous) => fresh.isActive === previous.isActive,
  });
  const statusTarget = statusConfirm.target;
  const regenerateTarget = regenerateConfirm.target;

  const legalEntityName = legalEntityId ? legalEntities.find((le) => le.id === legalEntityId)?.name ?? 'đã chọn' : null;
  const hasFilter = Boolean(legalEntityId || rawStatus || searchTerm.trim());
  const clearAll = () => search.clear({ le: null, st: null });
  const legalEntityOptions = useMemo(
    () => [{ value: ALL_SCOPES, label: 'Mọi pháp nhân' }, ...legalEntities.map((le) => ({ value: le.id, label: le.name }))],
    [legalEntities]
  );

  const columns: Column<TaDeviceRow>[] = [
    {
      key: 'name',
      header: 'Thiết bị',
      minWidth: '200px',
      accessorFn: (r) => r.name,
      render: (r) => (
        <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100" title={r.name}>
          {r.name}
        </span>
      ),
    },
    {
      key: 'serial',
      header: 'Số sê-ri',
      width: '150px',
      accessorFn: (r) => r.serial,
      render: (r) => (
        <span className="block truncate font-mono text-xs text-slate-700 dark:text-slate-200" title={r.serial}>
          {r.serial}
        </span>
      ),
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
      key: 'branch',
      header: 'Chi nhánh',
      width: '160px',
      accessorFn: (r) => r.branchName ?? '',
      render: (r) =>
        r.branchName ? (
          <span className="block truncate text-xs text-slate-700 dark:text-slate-200" title={r.branchName}>
            {r.branchName}
          </span>
        ) : (
          <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
        ),
    },
    {
      key: 'lastSeen',
      header: 'Đẩy log gần nhất',
      width: '150px',
      accessorFn: (r) => (r.lastSeenAtUtc ? formatUtcStampVi(r.lastSeenAtUtc) : 'Chưa đẩy log'),
      render: (r) =>
        r.lastSeenAtUtc ? (
          <span className="whitespace-nowrap text-xs tabular-nums text-slate-800 dark:text-slate-100">{formatUtcStampVi(r.lastSeenAtUtc)}</span>
        ) : (
          <span className="whitespace-nowrap text-xs italic text-slate-400 dark:text-slate-500">Chưa đẩy log</span>
        ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '120px',
      accessorFn: (r) => statusLabel(r.isActive),
      render: (r) => <StatusBadge status={r.isActive ? 'Active' : 'Inactive'} label={statusLabel(r.isActive)} size="sm" />,
    },
    {
      key: 'actions',
      header: '',
      width: '104px',
      align: 'right',
      stickyRight: true,
      sortable: false,
      hideable: false,
      render: (r) => (
        <Can permission={TA_LOG_CREATE_PERMISSION}>
          <div className="flex items-center justify-end gap-0.5">
            <Button variant="ghost" size="xs" className="w-7 px-0" title={`Sửa thiết bị ${r.name}`} aria-label={`Sửa thiết bị ${r.name}`} onClick={() => setDrawer({ row: r })}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="xs"
              className="w-7 px-0"
              title={`Tạo khóa mới cho ${r.name}`}
              aria-label={`Tạo khóa mới cho ${r.name}`}
              onClick={() => regenerateConfirm.open(r)}
            >
              <KeyRound className="h-3.5 w-3.5" />
            </Button>
            {r.isActive ? (
              <Button
                variant="ghost"
                size="xs"
                className="w-7 px-0 text-red-600 hover:text-red-700 dark:text-red-400"
                title={`Ngừng dùng thiết bị ${r.name}`}
                aria-label={`Ngừng dùng thiết bị ${r.name}`}
                onClick={() => statusConfirm.open(r)}
              >
                <PowerOff className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="xs"
                className="w-7 px-0 text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
                title={`Dùng lại thiết bị ${r.name}`}
                aria-label={`Dùng lại thiết bị ${r.name}`}
                onClick={() => statusConfirm.open(r)}
              >
                <Power className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </Can>
      ),
    },
  ];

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
        errorTitle="Không tải được danh sách thiết bị"
        density="compact"
        stickyHeader
        gridStorageKey="ta-log-devices"
        sortBy={sort.columnKey}
        sortOrder={sort.direction}
        onSortChange={(next) => updateParams(serverSortPatch(next, DEVICE_SORT))}
        page={pageNumber}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZES}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages}
        onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : null })}
        onPageSizeChange={(s) => updateParams({ size: s === DEFAULT_PAGE_SIZE ? null : String(s), page: null })}
        // Một hàng (Rule 25): tìm kiếm + bộ lọc + chip đang lọc bên trái; "Làm mới" và "Khai báo thiết bị" ghim bên phải.
        toolbarExtraLeft={
          <>
            <div className="w-44 shrink-0 sm:w-52 xl:w-64">
              <SearchInput
                value={search.draft}
                onChange={search.setDraft}
                onClear={() => search.clear()}
                placeholder="Tìm tên / số sê-ri…"
                aria-label="Tìm theo tên hoặc số sê-ri thiết bị"
              />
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
            <div className="w-32 shrink-0 xl:w-36">
              <CustomSelect
                options={STATUS_OPTIONS}
                value={rawStatus === 'active' || rawStatus === 'inactive' ? rawStatus : ALL_SCOPES}
                onChange={(next) => updateParams({ st: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo trạng thái"
                title="Lọc theo trạng thái"
              />
            </div>
            {(legalEntityName || isActive !== undefined) && (
              <InlineFilterChips onClearAll={() => updateParams({ le: null, st: null, page: null })} className="min-w-[96px]">
                {legalEntityName && <FilterChip label={`Pháp nhân: ${legalEntityName}`} onRemove={() => updateParams({ le: null, page: null })} />}
                {isActive !== undefined && <FilterChip label={`Trạng thái: ${statusLabel(isActive)}`} onRemove={() => updateParams({ st: null, page: null })} />}
              </InlineFilterChips>
            )}
          </>
        }
        toolbarExtraRight={
          <>
            <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới danh sách thiết bị" aria-label="Làm mới danh sách thiết bị" onClick={() => refetch()}>
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            </Button>
            <Can permission={TA_LOG_CREATE_PERMISSION}>
              <Button size="sm" className="shrink-0" title="Khai báo máy chấm công / middleware được đẩy log" aria-label="Khai báo thiết bị" onClick={() => setDrawer({ row: null })}>
                <Plus className="h-3.5 w-3.5 sm:mr-1.5" />
                <span className="hidden sm:inline">Khai báo thiết bị</span>
              </Button>
            </Can>
          </>
        }
        emptyIcon={<Router className="h-6 w-6" />}
        emptyTitle={hasFilter ? 'Không có thiết bị khớp bộ lọc' : 'Chưa khai báo thiết bị nào'}
        emptyDescription={
          hasFilter
            ? 'Đổi hoặc xóa bộ lọc để xem các thiết bị khác.'
            : 'Khai báo máy chấm công (hoặc middleware) để nó tự đẩy log vào hệ thống bằng khóa API riêng của máy.'
        }
        emptyAction={
          hasFilter ? (
            <Button size="sm" variant="outline" onClick={clearAll}>
              Xóa bộ lọc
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
              <Button size="sm" onClick={() => setDrawer({ row: null })}>
                <Plus className="mr-1.5 h-4 w-4" /> Thêm thiết bị đầu tiên
              </Button>
            </Can>
          )
        }
      />

      <DeviceDrawer
        isOpen={Boolean(drawer)}
        onClose={() => setDrawer(null)}
        row={liveRow}
        legalEntities={legalEntities}
        defaultLegalEntityId={legalEntityId}
        onKeyIssued={showKey}
      />

      <DeviceKeyDialog issued={issued?.key ?? null} deviceName={issued?.deviceName ?? null} onClose={() => setIssued(null)} />

      <ConfirmDialog
        isOpen={Boolean(regenerateTarget)}
        onClose={regenerateConfirm.close}
        isLoading={regenerateConfirm.busy}
        title="Tạo khóa mới?"
        description={
          regenerateTarget ? (
            <div className="space-y-2">
              {regenerateConfirm.conflict && <ConfirmConflictNote />}
              <p>
                Thiết bị <strong className="text-foreground">{regenerateTarget.name}</strong> ({regenerateTarget.serial}).
              </p>
              <p>
                Khóa đang dùng sẽ hết hiệu lực ngay: máy / middleware còn gửi khóa cũ sẽ không đẩy được log cho tới khi nhập khóa mới. Khóa mới chỉ hiện một lần.
              </p>
            </div>
          ) : undefined
        }
        confirmLabel="Tạo khóa mới"
        cancelLabel="Đóng"
        variant="danger"
        onConfirm={() => void regenerateConfirm.confirm()}
      />

      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        onClose={statusConfirm.close}
        isLoading={statusConfirm.busy}
        title={statusTarget?.isActive === false ? 'Dùng lại thiết bị?' : 'Ngừng dùng thiết bị?'}
        description={
          statusTarget ? (
            <div className="space-y-2">
              {statusConfirm.conflict && <ConfirmConflictNote />}
              <p>
                Thiết bị <strong className="text-foreground">{statusTarget.name}</strong> ({statusTarget.serial}).
              </p>
              {statusTarget.isActive ? (
                <p>Từ giờ mọi lần thiết bị đẩy log đều bị từ chối. Log đã nhận trước đó vẫn giữ nguyên. Có thể dùng lại thiết bị sau.</p>
              ) : (
                <p>Thiết bị đẩy log lại được bằng khóa hiện có. Nếu không còn giữ khóa, hãy tạo khóa mới.</p>
              )}
            </div>
          ) : undefined
        }
        confirmLabel={statusTarget?.isActive === false ? 'Dùng lại' : 'Ngừng dùng'}
        cancelLabel="Đóng"
        variant={statusTarget?.isActive === false ? 'primary' : 'danger'}
        onConfirm={() => void statusConfirm.confirm()}
      />
    </>
  );
};
