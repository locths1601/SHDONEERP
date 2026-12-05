import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Layers, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Button, Can, ConfirmDialog, CustomSelect, DataGrid, FilterChip, InlineFilterChips, PageContainer, SearchInput, StatusBadge } from '@/components/common';
import type { Column } from '@/components/common/DataGrid';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { formatUtcDateTime } from '@/lib/utils';
import { ALL_SCOPES, ConfirmConflictNote, readServerSort, serverSortPatch, useRowConfirm, type ServerSortMap } from '../../shared';
import { TA_SETUP_MANAGE_PERMISSION } from '../../setup';
import { ApprovalLevelRuleDrawer } from '../components/ApprovalLevelRuleDrawer';
import { LISTED_REQUEST_TYPE_OPTIONS, REQUEST_TYPE_LABELS, REQUEST_TYPE_TONES } from '../constants';
import { useDeleteTaApprovalLevelRule, useLegalEntityLookup, useTaApprovalLevelRules } from '../hooks/useTaApprovalLevels';
import type { TaApprovalLevelRule, TaListedRequestType } from '../types';
import { describeApprovalCondition } from '../utils/approvalLevels';

/** Cột của lưới → cột sắp xếp phía server (whitelist của sp_Ta_ApprovalLevelRule_GetPaged, migration 0170). */
const SORT: ServerSortMap = {
  legalEntity: 'LegalEntityName',
  requestType: 'RequestType',
  sortOrder: 'SortOrder',
  approver: 'ApproverName',
  updatedAt: 'UpdatedAtUtc',
};

const STATUS_OPTIONS = [
  { value: ALL_SCOPES, label: 'Mọi trạng thái' },
  { value: 'active', label: 'Đang áp dụng' },
  { value: 'inactive', label: 'Tạm ngừng' },
];

const statusLabel = (active: boolean) => (active ? 'Đang áp dụng' : 'Tạm ngừng');
const cell = 'block truncate text-sm text-slate-700 dark:text-slate-200';

/**
 * Cấp duyệt bổ sung theo điều kiện (T29, TA-DEC-04): theo pháp nhân + loại đơn, đơn khớp điều kiện (nghỉ dài, công tác nước
 * ngoài, OT trong tháng vượt ngưỡng, hoặc mọi đơn) phải qua thêm một cấp sau quản lý trực tiếp. Không có quy tắc = một cấp như
 * cũ. Xem: ta.setup.view; thêm / sửa / xóa: ta.setup.manage tại pháp nhân của quy tắc. Bộ lọc, sắp xếp, trang giữ trên URL.
 */
export const TaApprovalLevelPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const legalEntityId = params.get('le') || undefined;
  const requestType = (params.get('type') || undefined) as TaListedRequestType | undefined;
  const rawStatus = params.get('st');
  const isActive = rawStatus === 'active' ? true : rawStatus === 'inactive' ? false : undefined;
  const searchTerm = params.get('q') ?? '';
  const pageNumber = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = Number(params.get('size')) || 50;
  const sort = readServerSort(params, SORT);

  const query = useMemo(
    () => ({ legalEntityId, requestType, isActive, searchTerm: searchTerm.trim() || undefined, sortBy: sort.sortBy, sortOrder: sort.sortOrder, pageNumber, pageSize }),
    [legalEntityId, requestType, isActive, searchTerm, sort.sortBy, sort.sortOrder, pageNumber, pageSize]
  );
  const { data, isLoading, isFetching, isError, error, refetch, isPlaceholderData } = useTaApprovalLevelRules(query);
  const items = useMemo(() => data?.items ?? [], [data]);
  const { data: legalEntities = [] } = useLegalEntityLookup();

  // Trang vượt quá tổng số trang → về trang 1 thay vì hiện lưới trống.
  useEffect(() => {
    if (data && !isPlaceholderData && data.items.length === 0 && data.totalItems > 0 && pageNumber > 1) update({ page: null });
  }, [data, isPlaceholderData, pageNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ngăn kéo: null = đóng; { row: null } = thêm; có dòng = sửa (luôn nhận bản mới nhất của danh sách).
  const [drawer, setDrawer] = useState<{ row: TaApprovalLevelRule | null } | null>(null);
  const liveRow = useMemo(() => (drawer?.row ? items.find((i) => i.id === drawer.row!.id) ?? drawer.row : null), [drawer, items]);

  const remove = useDeleteTaApprovalLevelRule();
  const deleteConfirm = useRowConfirm<TaApprovalLevelRule>({
    run: (row) => remove.mutateAsync({ id: row.id, rowVersionBase64: row.rowVersionBase64 }),
    reload: async () => (await refetch()).data?.items ?? [],
  });
  const deleteTarget = deleteConfirm.target;

  const legalEntityName = legalEntityId ? legalEntities.find((le) => le.id === legalEntityId)?.name ?? 'đã chọn' : null;
  const hasChipFilter = Boolean(legalEntityId || requestType || isActive !== undefined);
  const hasFilter = hasChipFilter || Boolean(searchTerm.trim());
  const clearChips = () => update({ le: null, type: null, st: null, page: null });
  const legalEntityOptions = useMemo(
    () => [{ value: ALL_SCOPES, label: 'Mọi pháp nhân' }, ...legalEntities.map((le) => ({ value: le.id, label: le.name }))],
    [legalEntities]
  );

  const columns: Column<TaApprovalLevelRule>[] = [
    {
      key: 'legalEntity',
      header: 'Pháp nhân',
      minWidth: '180px',
      accessorFn: (r) => r.legalEntityName ?? '',
      render: (r) => (
        <span className={cell} title={r.legalEntityName ?? undefined}>
          {r.legalEntityName ?? '—'}
        </span>
      ),
    },
    {
      key: 'requestType',
      header: 'Loại đơn',
      width: '170px',
      accessorFn: (r) => REQUEST_TYPE_LABELS[r.requestType] ?? r.requestType,
      render: (r) => <StatusBadge status={r.requestType} label={REQUEST_TYPE_LABELS[r.requestType] ?? r.requestType} tone={REQUEST_TYPE_TONES[r.requestType] ?? 'info'} size="sm" />,
    },
    {
      key: 'condition',
      header: 'Điều kiện',
      minWidth: '200px',
      sortable: false,
      accessorFn: (r) => describeApprovalCondition(r),
      render: (r) => <span className={`${cell} tabular-nums`}>{describeApprovalCondition(r)}</span>,
    },
    {
      key: 'approver',
      header: 'Người duyệt cấp thêm',
      minWidth: '220px',
      accessorFn: (r) => r.approverName ?? 'Phòng Nhân sự',
      render: (r) =>
        r.approverEmployeeId ? (
          <div className="flex min-w-0 items-center gap-2">
            <EmployeeNameTag employeeId={r.approverEmployeeId} name={r.approverName ?? r.approverEmployeeCode ?? '—'} code={r.approverEmployeeCode ?? undefined} nameClassName="text-sm" />
            {r.approverHasNoAccount && (
              <span title="Người này không còn tài khoản đang hoạt động — đơn mới sẽ chuyển cấp này cho người có quyền duyệt thay.">
                <StatusBadge status="NoAccount" label="Chưa có tài khoản" tone="warning" size="sm" />
              </span>
            )}
          </div>
        ) : (
          <span className={cell} title="Người có quyền duyệt đơn của pháp nhân (duyệt thay)">
            Phòng Nhân sự
          </span>
        ),
    },
    {
      key: 'sortOrder',
      header: 'Thứ tự',
      width: '80px',
      align: 'right',
      accessorFn: (r) => r.sortOrder,
      render: (r) => <span className={`${cell} tabular-nums`}>{r.sortOrder}</span>,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '130px',
      sortable: false,
      accessorFn: (r) => statusLabel(r.isActive),
      render: (r) => <StatusBadge status={r.isActive ? 'Active' : 'Inactive'} label={statusLabel(r.isActive)} size="sm" />,
    },
    {
      key: 'note',
      header: 'Ghi chú',
      minWidth: '160px',
      sortable: false,
      accessorFn: (r) => r.note ?? '',
      render: (r) => (
        <span className={cell} title={r.note ?? undefined}>
          {r.note || '—'}
        </span>
      ),
    },
    {
      key: 'updatedAt',
      header: 'Cập nhật',
      width: '140px',
      accessorFn: (r) => r.updatedAtUtc ?? r.createdAtUtc,
      render: (r) => <span className={`${cell} tabular-nums`}>{formatUtcDateTime(r.updatedAtUtc ?? r.createdAtUtc)}</span>,
    },
    {
      key: 'actions',
      header: '',
      width: '76px',
      align: 'right',
      stickyRight: true,
      sortable: false,
      hideable: false,
      render: (r) =>
        r.canManage ? (
          <Can permission={TA_SETUP_MANAGE_PERMISSION}>
            <div className="flex items-center justify-end gap-0.5">
              <Button variant="ghost" size="xs" className="w-7 px-0" title="Sửa cấp duyệt" aria-label={`Sửa cấp duyệt ${describeApprovalCondition(r)}`} onClick={() => setDrawer({ row: r })}>
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="xs"
                className="w-7 px-0 text-red-600 hover:text-red-700 dark:text-red-400"
                title="Xóa cấp duyệt"
                aria-label={`Xóa cấp duyệt ${describeApprovalCondition(r)}`}
                onClick={() => deleteConfirm.open(r)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </Can>
        ) : null,
    },
  ];

  return (
    <PageContainer
      compact
      title="Cấp duyệt bổ sung"
      subtitle="Đơn khớp điều kiện phải qua thêm cấp duyệt sau quản lý trực tiếp. Không có quy tắc: đơn chỉ cần quản lý trực tiếp duyệt"
      breadcrumbs={[{ label: 'Chấm công (TA)' }, { label: 'Cấp duyệt bổ sung' }]}
      headerMeta={data ? <span className="whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400">{data.totalItems} quy tắc</span> : undefined}
      actions={
        <Can permission={TA_SETUP_MANAGE_PERMISSION}>
          <Button onClick={() => setDrawer({ row: null })} className="shrink-0" title="Thêm cấp duyệt bổ sung" aria-label="Thêm cấp duyệt bổ sung">
            <Plus className="h-4 w-4 sm:mr-1.5" />
            <span className="hidden sm:inline">Thêm cấp duyệt</span>
          </Button>
        </Can>
      }
    >
      <DataGrid
        columns={columns}
        data={items}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được danh sách cấp duyệt bổ sung"
        density="compact"
        stickyHeader
        gridStorageKey="ta-approval-levels"
        hideToolbarSearch
        sortBy={sort.columnKey}
        sortOrder={sort.direction}
        onSortChange={(next) => update(serverSortPatch(next, SORT))}
        page={pageNumber}
        pageSize={pageSize}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages}
        onPageChange={(p) => update({ page: p > 1 ? String(p) : null })}
        onPageSizeChange={(s) => update({ size: String(s), page: null })}
        // Một hàng: tìm kiếm + bộ lọc + chip đang lọc bên trái; "Làm mới" ghim bên phải.
        toolbarExtraLeft={
          <>
            <div className="w-40 shrink-0 sm:w-44 xl:w-56">
              <SearchInput
                value={searchTerm}
                onChange={(q) => update({ q, page: null })}
                onClear={() => update({ q: null, page: null })}
                placeholder="Tìm người duyệt, ghi chú…"
                aria-label="Tìm theo người duyệt hoặc ghi chú"
              />
            </div>
            <div className="w-36 shrink-0 xl:w-44">
              <CustomSelect
                options={legalEntityOptions}
                value={legalEntityId ?? ALL_SCOPES}
                onChange={(next) => update({ le: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                searchable={legalEntities.length > 8}
                size="sm"
                ariaLabel="Lọc theo pháp nhân"
                title="Lọc theo pháp nhân"
              />
            </div>
            <div className="w-36 shrink-0 xl:w-44">
              <CustomSelect
                options={[{ value: ALL_SCOPES, label: 'Mọi loại đơn' }, ...LISTED_REQUEST_TYPE_OPTIONS]}
                value={requestType ?? ALL_SCOPES}
                onChange={(next) => update({ type: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo loại đơn"
                title="Lọc theo loại đơn"
              />
            </div>
            <div className="w-32 shrink-0 xl:w-36">
              <CustomSelect
                options={STATUS_OPTIONS}
                value={rawStatus === 'active' || rawStatus === 'inactive' ? rawStatus : ALL_SCOPES}
                onChange={(next) => update({ st: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo trạng thái"
                title="Lọc theo trạng thái"
              />
            </div>
            {hasChipFilter && (
              <InlineFilterChips onClearAll={clearChips} className="min-w-[96px]">
                {legalEntityName && <FilterChip label={`Pháp nhân: ${legalEntityName}`} onRemove={() => update({ le: null, page: null })} />}
                {requestType && <FilterChip label={`Loại đơn: ${REQUEST_TYPE_LABELS[requestType] ?? requestType}`} onRemove={() => update({ type: null, page: null })} />}
                {isActive !== undefined && <FilterChip label={`Trạng thái: ${statusLabel(isActive)}`} onRemove={() => update({ st: null, page: null })} />}
              </InlineFilterChips>
            )}
          </>
        }
        toolbarExtraRight={
          <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới danh sách" aria-label="Làm mới danh sách cấp duyệt" onClick={() => refetch()}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
        }
        emptyIcon={<Layers className="h-6 w-6" />}
        emptyTitle={hasFilter ? 'Không có cấp duyệt bổ sung khớp bộ lọc' : 'Chưa cấu hình cấp duyệt bổ sung'}
        emptyDescription={
          hasFilter ? 'Đổi hoặc xóa bộ lọc để xem các quy tắc khác.' : 'Mọi đơn hiện chỉ cần quản lý trực tiếp duyệt. Thêm quy tắc khi đơn nghỉ dài, công tác nước ngoài hay OT vượt ngưỡng cần thêm người duyệt.'
        }
        emptyAction={
          hasFilter ? (
            <Button size="sm" variant="outline" onClick={() => update({ le: null, type: null, st: null, q: null, page: null })}>
              Xóa tìm kiếm và bộ lọc
            </Button>
          ) : (
            <Can permission={TA_SETUP_MANAGE_PERMISSION}>
              <Button size="sm" onClick={() => setDrawer({ row: null })}>
                <Plus className="mr-1.5 h-4 w-4" /> Thêm cấp duyệt đầu tiên
              </Button>
            </Can>
          )
        }
      />

      <ApprovalLevelRuleDrawer isOpen={Boolean(drawer)} onClose={() => setDrawer(null)} row={liveRow} legalEntities={legalEntities} defaultLegalEntityId={legalEntityId} />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={deleteConfirm.close}
        isLoading={deleteConfirm.busy}
        title="Xóa cấp duyệt bổ sung?"
        description={
          deleteTarget ? (
            <div className="space-y-2">
              {deleteConfirm.conflict && <ConfirmConflictNote />}
              <p>
                <strong className="text-foreground">{REQUEST_TYPE_LABELS[deleteTarget.requestType] ?? deleteTarget.requestType}</strong> · {describeApprovalCondition(deleteTarget)} ·{' '}
                {deleteTarget.legalEntityName ?? '—'}.
              </p>
              <p>Đơn gửi từ nay không còn qua cấp này. Đơn đã gửi vẫn đi đủ các cấp đã chốt lúc gửi. Không khôi phục được — muốn tạm ngừng thì sửa và tắt "Đang áp dụng".</p>
            </div>
          ) : undefined
        }
        confirmLabel="Xóa"
        cancelLabel="Đóng"
        variant="danger"
        onConfirm={() => void deleteConfirm.confirm()}
      />
    </PageContainer>
  );
};
