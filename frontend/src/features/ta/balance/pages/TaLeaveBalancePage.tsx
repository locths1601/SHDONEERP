import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Edit2, Eye, FileUp, Plus, RefreshCw, Wallet } from 'lucide-react';
import { Button, Can, CustomSelect, FilterChip, InlineFilterChips, OrgUnitTreeSelect, PageContainer, SearchInput } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { orgUnitService } from '@/services/orgUnitService';
import { useAuthStore } from '@/stores/authStore';
import type { OrgUnitTreeItem } from '@/types/organization';
import { ALL_SCOPES, readServerSort, serverSortPatch, type ServerSortMap } from '../../shared';
import { BALANCE_COLUMN_HINTS, DaysCell, RemainingCell } from '../components/BalanceCells';
import { EntitlementDrawer } from '../components/EntitlementDrawer';
import { EntitlementImportDrawer } from '../components/EntitlementImportDrawer';
import { TA_LEAVE_BALANCE_EDIT_PERMISSION, TA_LEAVE_BALANCE_IMPORT_PERMISSION } from '../constants';
import { useTaBalanceLeaveTypes, useTaLeaveBalances } from '../hooks/useTaBalance';
import { useUrlSearchDraft } from '../hooks/useUrlSearchDraft';
import type { EntitlementTarget, TaBalanceSortBy, TaLeaveBalanceQuery, TaLeaveBalanceRow } from '../types';
import { balanceYearOptions, readBalanceYear } from '../utils/balance';

/** Cột của lưới → cột sắp xếp phía server (sp_Ta_LeaveBalance_GetPaged, migration 0123). */
const BALANCE_SORT: Readonly<Record<string, TaBalanceSortBy>> & ServerSortMap = {
  employee: 'EmployeeName',
  orgUnit: 'OrgUnitName',
  legalEntity: 'LegalEntityName',
  leaveType: 'LeaveTypeName',
  entitled: 'EntitledDays',
  available: 'AvailableDays',
  used: 'UsedDays',
  pending: 'PendingDays',
  remaining: 'RemainingDays',
};

const PAGE_SIZES = [25, 50, 100];
const DEFAULT_PAGE_SIZE = 25;
const ORG_UNIT_SELECT_ID = 'ta-leave-balance-org-unit';

const findOrgUnit = (nodes: readonly OrgUnitTreeItem[], id: string): OrgUnitTreeItem | null => {
  const key = id.toLowerCase();
  for (const node of nodes) {
    if (node.id.toLowerCase() === key) return node;
    const hit = node.children?.length ? findOrgUnit(node.children, id) : null;
    if (hit) return hit;
  }
  return null;
};

const Muted = ({ children }: { children: React.ReactNode }) => <span className="text-xs text-slate-400 dark:text-slate-500">{children}</span>;

type BalanceGridRow = TaLeaveBalanceRow & { id: string };

const toTarget = (r: TaLeaveBalanceRow): EntitlementTarget => ({
  employeeId: r.employeeId,
  employeeCode: r.employeeCode,
  employeeName: r.employeeName,
  legalEntityId: r.legalEntityId,
  legalEntityName: r.legalEntityName,
  leaveTypeId: r.leaveTypeId,
  leaveTypeName: `${r.leaveTypeCode} — ${r.leaveTypeName}`,
  year: r.year,
});

/**
 * Quỹ phép (TA-4, T21) — màn HR: mỗi dòng một nhân viên × loại nghỉ có trừ quỹ của năm đang chọn, với quỹ khai báo,
 * đã nghỉ, chờ duyệt và còn lại. Khai báo / sửa từng dòng trong ngăn kéo; nhập hàng loạt từ Excel.
 * Trạng thái nằm trên URL: `year`, `le`, `ou`, `lt`, `q`, `sort`, `dir`, `page`, `size`.
 */
export const TaLeaveBalancePage: React.FC = () => {
  const [params, setSearchParams] = useSearchParams();
  // Lưới gọi liền hai bản vá trong cùng một nhịp (đổi cỡ trang rồi về trang 1): luôn vá trên tham số mới nhất.
  const latestParams = useRef(params);
  latestParams.current = params;
  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(latestParams.current);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    latestParams.current = next;
    setSearchParams(next, { replace: true });
  };

  const currentYear = new Date().getFullYear();
  const year = readBalanceYear(params.get('year'), currentYear);
  const legalEntityId = params.get('le') || undefined;
  const orgUnitId = params.get('ou') || undefined;
  const leaveTypeId = params.get('lt') || undefined;
  const searchTerm = params.get('q') ?? '';
  const pageNumber = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const rawSize = Number(params.get('size'));
  const pageSize = PAGE_SIZES.includes(rawSize) ? rawSize : DEFAULT_PAGE_SIZE;
  const sort = readServerSort(params, BALANCE_SORT);

  const canEdit = useAuthStore((s) => s.hasPermission(TA_LEAVE_BALANCE_EDIT_PERMISSION));

  const query = useMemo<TaLeaveBalanceQuery>(
    () => ({
      year,
      legalEntityId,
      orgUnitId,
      leaveTypeId,
      searchTerm: searchTerm.trim() || undefined,
      sortBy: sort.sortBy as TaBalanceSortBy | undefined,
      sortOrder: sort.sortOrder,
      pageNumber,
      pageSize,
    }),
    [year, legalEntityId, orgUnitId, leaveTypeId, searchTerm, sort.sortBy, sort.sortOrder, pageNumber, pageSize]
  );
  const { data, isLoading, isFetching, isError, error, refetch, isPlaceholderData } = useTaLeaveBalances(query);
  const items = useMemo<BalanceGridRow[]>(() => (data?.items ?? []).map((r) => ({ ...r, id: `${r.employeeId}:${r.leaveTypeId}` })), [data]);

  const search = useUrlSearchDraft(searchTerm, updateParams);

  // Trang vượt quá tổng số trang (vd. lọc làm số dòng giảm) → về trang 1 thay vì hiện lưới trống.
  useEffect(() => {
    if (data && !isPlaceholderData && data.items.length === 0 && data.totalItems > 0 && pageNumber > 1) updateParams({ page: null });
  }, [data, isPlaceholderData, pageNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: legalEntities = [] } = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
    staleTime: 5 * 60 * 1000,
  });
  const { data: leaveTypes = [] } = useTaBalanceLeaveTypes(legalEntityId);
  // Tên đơn vị đang lọc (chung cache với OrgUnitTreeSelect).
  const { data: orgTree } = useQuery<OrgUnitTreeItem[]>({
    queryKey: ['org-units-tree', legalEntityId || 'all'],
    queryFn: async () => (await orgUnitService.getTree(legalEntityId || undefined, false)) || [],
    enabled: Boolean(orgUnitId),
    staleTime: 2 * 60 * 1000,
  });

  // Ngăn kéo: `target` = dòng đang mở; `creating` = khai báo cho nhân viên do người dùng chọn.
  const [target, setTarget] = useState<EntitlementTarget | null>(null);
  const [creating, setCreating] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const orgUnitName = useMemo(() => (orgUnitId && orgTree ? findOrgUnit(orgTree, orgUnitId)?.name ?? null : null), [orgTree, orgUnitId]);
  const legalEntityName = legalEntityId ? legalEntities.find((le) => le.id === legalEntityId)?.name ?? 'đã chọn' : null;
  const leaveTypeName = leaveTypeId ? leaveTypes.find((t) => t.id.toLowerCase() === leaveTypeId.toLowerCase())?.name ?? 'đã chọn' : null;
  const activeSearch = searchTerm.trim();
  const hasChipFilter = Boolean(legalEntityId || orgUnitId || leaveTypeId);
  const hasFilter = hasChipFilter || Boolean(activeSearch);
  const clearChipFilters = () => updateParams({ le: null, ou: null, lt: null, page: null });
  const clearAll = () => search.clear({ le: null, ou: null, lt: null });

  const yearOptions = useMemo(() => balanceYearOptions(currentYear, year).map((y) => ({ value: String(y), label: `Năm ${y}` })), [currentYear, year]);
  const legalEntityOptions = useMemo(
    () => [{ value: ALL_SCOPES, label: 'Mọi pháp nhân' }, ...legalEntities.map((le) => ({ value: le.id, label: le.name }))],
    [legalEntities]
  );
  const leaveTypeOptions = useMemo(
    () => [{ value: ALL_SCOPES, label: 'Mọi loại nghỉ' }, ...leaveTypes.map((t) => ({ value: t.id, label: `${t.code} — ${t.name}` }))],
    [leaveTypes]
  );

  const columns: Column<BalanceGridRow>[] = [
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
      key: 'leaveType',
      header: 'Loại nghỉ',
      minWidth: '150px',
      accessorFn: (r) => `${r.leaveTypeCode} ${r.leaveTypeName}`,
      render: (r) => (
        <span className="block truncate text-xs text-slate-700 dark:text-slate-200" title={`${r.leaveTypeCode} — ${r.leaveTypeName}`}>
          <span className="font-mono font-semibold">{r.leaveTypeCode}</span> — {r.leaveTypeName}
        </span>
      ),
    },
    {
      key: 'entitled',
      header: 'Quỹ năm',
      width: '100px',
      align: 'right',
      accessorFn: (r) => r.entitledDays,
      render: (r) => <DaysCell value={r.entitledDays} title={BALANCE_COLUMN_HINTS.entitled} />,
    },
    {
      key: 'available',
      header: 'Dùng được',
      width: '108px',
      align: 'right',
      accessorFn: (r) => r.availableDays,
      render: (r) => <DaysCell value={r.availableDays} title={BALANCE_COLUMN_HINTS.available} />,
    },
    {
      key: 'used',
      header: 'Đã nghỉ',
      width: '96px',
      align: 'right',
      accessorFn: (r) => r.usedDays,
      render: (r) => <DaysCell value={r.usedDays} title={BALANCE_COLUMN_HINTS.used} />,
    },
    {
      key: 'pending',
      header: 'Chờ duyệt',
      width: '104px',
      align: 'right',
      accessorFn: (r) => r.pendingDays,
      render: (r) => <DaysCell value={r.pendingDays} className={r.pendingDays > 0 ? 'text-amber-700 dark:text-amber-400' : undefined} title={BALANCE_COLUMN_HINTS.pending} />,
    },
    {
      key: 'remaining',
      header: 'Còn lại',
      width: '150px',
      align: 'right',
      accessorFn: (r) => r.remainingDays,
      render: (r) => (
        <span title={BALANCE_COLUMN_HINTS.remaining}>
          <RemainingCell value={r.remainingDays} testId={`ta-balance-remaining-${r.employeeCode}-${r.leaveTypeCode}`} />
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
        const who = `${r.employeeName ?? r.employeeCode} (${r.employeeCode}) — ${r.leaveTypeName} ${r.year}`;
        const what = canEdit ? `Khai báo quỹ của ${who}` : `Xem các dòng khai báo của ${who}`;
        return (
          <Button
            variant="ghost"
            size="xs"
            className="w-7 px-0"
            title={what}
            aria-label={what}
            onClick={(e) => {
              e.stopPropagation();
              setTarget(toTarget(r));
            }}
          >
            {canEdit ? <Edit2 className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </Button>
        );
      },
    },
  ];

  const createButton = (
    <Can permission={TA_LEAVE_BALANCE_EDIT_PERMISSION}>
      <Button size="sm" className="shrink-0" onClick={() => setCreating(true)} title="Khai báo quỹ phép cho một nhân viên" aria-label="Khai báo quỹ">
        <Plus className="h-4 w-4 sm:mr-1.5" />
        <span className="hidden sm:inline">Khai báo quỹ</span>
      </Button>
    </Can>
  );

  return (
    <PageContainer
      compact
      title="Quỹ phép"
      subtitle="Quỹ phép HR khai báo theo nhân viên, loại nghỉ và năm; số dư = quỹ − đơn nghỉ đã duyệt, đơn chờ duyệt giữ chỗ"
      breadcrumbs={[{ label: 'Chấm công (TA)' }, { label: 'Quỹ phép' }]}
    >
      <DataGrid
        columns={columns}
        data={items}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được quỹ phép"
        density="compact"
        stickyHeader
        gridStorageKey="ta-leave-balance"
        onRowClick={(r) => setTarget(toTarget(r))}
        activeRowKey={target ? `${target.employeeId}:${target.leaveTypeId}` : null}
        // Sắp xếp trên toàn bộ dữ liệu (server), không chỉ trong trang đang xem.
        sortBy={sort.columnKey}
        sortOrder={sort.direction}
        onSortChange={(next) => updateParams(serverSortPatch(next, BALANCE_SORT))}
        page={pageNumber}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZES}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages}
        onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : null })}
        onPageSizeChange={(s) => updateParams({ size: s === DEFAULT_PAGE_SIZE ? null : String(s), page: null })}
        // Một hàng (Rule 25): năm + tìm kiếm + bộ lọc + chip đang lọc cuộn ngang trong vùng trái; thao tác ghim bên phải.
        toolbarExtraLeft={
          <>
            <div className="w-28 shrink-0">
              <CustomSelect
                options={yearOptions}
                value={String(year)}
                onChange={(next) => updateParams({ year: next && Number(next) !== currentYear ? next : null, page: null })}
                isClearable={false}
                size="sm"
                ariaLabel="Năm của quỹ phép"
                title="Năm của quỹ phép"
              />
            </div>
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
                onChange={(next) => updateParams({ le: next && next !== ALL_SCOPES ? next : null, ou: null, lt: null, page: null })}
                isClearable={false}
                searchable={legalEntities.length > 8}
                size="sm"
                ariaLabel="Lọc theo pháp nhân"
                title="Lọc theo pháp nhân"
              />
            </div>
            {/* `relative`: nhãn sr-only (absolute) phải neo trong vùng cuộn ngang này, không kéo giãn trang */}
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
            <div className="w-36 shrink-0 xl:w-44">
              <CustomSelect
                options={leaveTypeOptions}
                value={leaveTypeId ?? ALL_SCOPES}
                onChange={(next) => updateParams({ lt: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                searchable={leaveTypes.length > 8}
                size="sm"
                ariaLabel="Lọc theo loại nghỉ"
                title="Lọc theo loại nghỉ (chỉ loại có trừ quỹ)"
              />
            </div>
            {hasChipFilter && (
              <InlineFilterChips onClearAll={clearChipFilters} className="min-w-[96px]">
                {legalEntityName && <FilterChip label={`Pháp nhân: ${legalEntityName}`} onRemove={() => updateParams({ le: null, ou: null, lt: null, page: null })} />}
                {orgUnitId && <FilterChip label={`Đơn vị: ${orgUnitName ?? 'đã chọn'}`} onRemove={() => updateParams({ ou: null, page: null })} />}
                {leaveTypeName && <FilterChip label={`Loại nghỉ: ${leaveTypeName}`} onRemove={() => updateParams({ lt: null, page: null })} />}
              </InlineFilterChips>
            )}
          </>
        }
        toolbarExtraRight={
          <>
            <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới quỹ phép" aria-label="Làm mới quỹ phép" onClick={() => refetch()}>
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            </Button>
            <Can permission={TA_LEAVE_BALANCE_IMPORT_PERMISSION}>
              <Button variant="outline" size="sm" className="shrink-0" onClick={() => setImportOpen(true)} title="Nhập quỹ phép từ Excel" aria-label="Nhập Excel">
                <FileUp className="h-3.5 w-3.5 lg:mr-1.5" />
                <span className="hidden lg:inline">Nhập Excel</span>
              </Button>
            </Can>
            {createButton}
          </>
        }
        emptyIcon={<Wallet className="h-6 w-6" />}
        emptyTitle={hasFilter ? 'Không có quỹ phép khớp bộ lọc' : `Chưa có quỹ phép nào cho năm ${year}`}
        emptyDescription={
          hasFilter
            ? 'Thử từ khoá khác hoặc bỏ bớt bộ lọc.'
            : 'Lưới liệt kê nhân viên đã được khai báo quỹ hoặc đã có đơn nghỉ trừ quỹ trong năm. Khai báo từng nhân viên hoặc nhập hàng loạt từ Excel.'
        }
        emptyAction={
          hasFilter ? (
            <Button size="sm" variant="outline" onClick={clearAll}>
              Xoá tìm kiếm và bộ lọc
            </Button>
          ) : (
            <Can
              permission={TA_LEAVE_BALANCE_EDIT_PERMISSION}
              fallback={
                <Button size="sm" variant="outline" onClick={() => refetch()}>
                  <RefreshCw className="mr-1.5 h-4 w-4" /> Làm mới
                </Button>
              }
            >
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus className="mr-1.5 h-4 w-4" /> Khai báo quỹ
              </Button>
            </Can>
          )
        }
      />

      <EntitlementDrawer
        isOpen={Boolean(target) || creating}
        onClose={() => {
          setTarget(null);
          setCreating(false);
        }}
        target={target}
        legalEntities={legalEntities}
        defaultLegalEntityId={legalEntityId}
        defaultYear={year}
        canEdit={canEdit}
      />
      <EntitlementImportDrawer isOpen={importOpen} onClose={() => setImportOpen(false)} />
    </PageContainer>
  );
};

export default TaLeaveBalancePage;
