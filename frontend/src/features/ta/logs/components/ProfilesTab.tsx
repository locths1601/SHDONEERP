import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Edit2, RefreshCw, UserCog } from 'lucide-react';
import { Button, Can, CustomSelect, FilterChip, InlineFilterChips, OrgUnitTreeSelect, SearchInput } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { orgUnitService } from '@/services/orgUnitService';
import type { OrgUnitTreeItem } from '@/types/organization';
import { ALL_SCOPES, YesNoBadge, readServerSort, serverSortPatch, type ServerSortMap } from '../../shared';
import { TA_LOG_CREATE_PERMISSION } from '../constants';
import { useTaProfiles } from '../hooks/useTaLogs';
import { useUrlSearchDraft } from '../hooks/useUrlSearchDraft';
import type { TaEmployeeTimeProfileQuery, TaEmployeeTimeProfileRow, TaProfileSortBy } from '../types';
import { ExemptBadge, ResignedBadge } from './ProfileBadges';
import { ProfileDrawer } from './ProfileDrawer';

/** Cột của lưới → cột sắp xếp phía server (sp_Ta_Log_Profile_GetPaged, migration 0105). */
const PROFILE_SORT: Readonly<Record<string, TaProfileSortBy>> & ServerSortMap = {
  employee: 'EmployeeName',
  orgUnit: 'OrgUnitName',
  legalEntity: 'LegalEntityName',
  code: 'AttendanceCode',
  web: 'WebCheckInAllowed',
  mobile: 'MobileCheckInAllowed',
  exempt: 'IsAttendanceExempt',
};

const PAGE_SIZES = [25, 50, 100];
const DEFAULT_PAGE_SIZE = 25;
const ORG_UNIT_SELECT_ID = 'ta-log-profile-org-unit';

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

type ProfileGridRow = TaEmployeeTimeProfileRow & { id: string };

interface Props {
  params: URLSearchParams;
  updateParams: (patch: Record<string, string | null>) => void;
  legalEntities: LegalEntityLookupDto[];
}

/**
 * Tab "Hồ sơ chấm công": mỗi dòng một nhân viên với mã trên máy chấm công, quyền check-in web / điện thoại và
 * miễn chấm công; sửa trong ngăn kéo. Trạng thái nằm trên URL: `le`, `ou`, `q`, `sort`, `dir`, `page`, `size`.
 */
export const ProfilesTab: React.FC<Props> = ({ params, updateParams, legalEntities }) => {
  const legalEntityId = params.get('le') || undefined;
  const orgUnitId = params.get('ou') || undefined;
  const searchTerm = params.get('q') ?? '';
  const pageNumber = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const rawSize = Number(params.get('size'));
  const pageSize = PAGE_SIZES.includes(rawSize) ? rawSize : DEFAULT_PAGE_SIZE;
  const sort = readServerSort(params, PROFILE_SORT);

  const query = useMemo<TaEmployeeTimeProfileQuery>(
    () => ({
      legalEntityId,
      orgUnitId,
      searchTerm: searchTerm.trim() || undefined,
      sortBy: sort.sortBy as TaProfileSortBy | undefined,
      sortOrder: sort.sortOrder,
      pageNumber,
      pageSize,
    }),
    [legalEntityId, orgUnitId, searchTerm, sort.sortBy, sort.sortOrder, pageNumber, pageSize]
  );
  const { data, isLoading, isFetching, isError, error, refetch, isPlaceholderData } = useTaProfiles(query);
  // Lưới dùng chung nhận dòng có `id`; mỗi nhân viên một dòng nên id của dòng là id nhân viên.
  const items = useMemo<ProfileGridRow[]>(() => (data?.items ?? []).map((r) => ({ ...r, id: r.employeeId })), [data]);

  const search = useUrlSearchDraft(searchTerm, updateParams);

  // Trang vượt quá tổng số trang (vd. lọc làm số nhân viên giảm) → về trang 1 thay vì hiện lưới trống.
  useEffect(() => {
    if (data && !isPlaceholderData && data.items.length === 0 && data.totalItems > 0 && pageNumber > 1) updateParams({ page: null });
  }, [data, isPlaceholderData, pageNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ngăn kéo luôn nhận bản mới nhất của dòng đang sửa để "Tải lại mới nhất" có phiên bản mới sau khi danh sách tải lại.
  const [editing, setEditing] = useState<TaEmployeeTimeProfileRow | null>(null);
  const liveEditing = useMemo(() => (editing ? items.find((i) => i.employeeId === editing.employeeId) ?? editing : null), [editing, items]);

  // Tên đơn vị đang lọc (chung cache với OrgUnitTreeSelect).
  const { data: orgTree } = useQuery<OrgUnitTreeItem[]>({
    queryKey: ['org-units-tree', legalEntityId || 'all'],
    queryFn: async () => (await orgUnitService.getTree(legalEntityId || undefined, false)) || [],
    enabled: Boolean(orgUnitId),
    staleTime: 2 * 60 * 1000,
  });
  const orgUnitName = useMemo(() => (orgUnitId && orgTree ? findOrgUnit(orgTree, orgUnitId)?.name ?? null : null), [orgTree, orgUnitId]);
  const legalEntityName = legalEntityId ? legalEntities.find((le) => le.id === legalEntityId)?.name ?? 'đã chọn' : null;
  const activeSearch = searchTerm.trim();
  const hasChipFilter = Boolean(legalEntityId || orgUnitId);
  const hasFilter = hasChipFilter || Boolean(activeSearch);
  const clearChipFilters = () => updateParams({ le: null, ou: null, page: null });
  const clearAll = () => search.clear({ le: null, ou: null });

  const legalEntityOptions = useMemo(
    () => [{ value: ALL_SCOPES, label: 'Mọi pháp nhân' }, ...legalEntities.map((le) => ({ value: le.id, label: le.name }))],
    [legalEntities]
  );

  const columns: Column<ProfileGridRow>[] = [
    {
      key: 'employee',
      header: 'Nhân viên',
      minWidth: '240px',
      accessorFn: (r) => `${r.employeeName ?? ''} ${r.employeeCode}`.trim(),
      render: (r) => (
        <span className="flex min-w-0 items-center gap-2">
          <EmployeeNameTag employeeId={r.employeeId} name={r.employeeName ?? r.employeeCode} code={r.employeeCode} nameClassName="text-sm" />
          <ResignedBadge status={r.employeeStatus} />
        </span>
      ),
    },
    {
      key: 'orgUnit',
      header: 'Đơn vị',
      minWidth: '160px',
      accessorFn: (r) => r.orgUnitName ?? '',
      render: (r) =>
        r.orgUnitName ? (
          <span className="block truncate text-xs text-slate-700 dark:text-slate-200" title={[r.orgUnitName, r.jobTitle].filter(Boolean).join(' · ')}>
            {r.orgUnitName}
          </span>
        ) : (
          <Muted>—</Muted>
        ),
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
      key: 'code',
      header: 'Mã chấm công',
      width: '150px',
      accessorFn: (r) => r.attendanceCode ?? '',
      render: (r) => (
        <span data-testid={`ta-profile-code-${r.employeeCode}`} className="block min-w-0">
          {r.attendanceCode ? (
            <span className="block truncate font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-100" title={`Mã trên máy chấm công: ${r.attendanceCode}`}>
              {r.attendanceCode}
            </span>
          ) : (
            <Muted>Chưa có mã</Muted>
          )}
        </span>
      ),
    },
    {
      key: 'web',
      header: 'Check-in web',
      width: '124px',
      accessorFn: (r) => (r.webCheckInAllowed ? 'Cho phép' : 'Không'),
      render: (r) => (
        <span data-testid={`ta-profile-web-${r.employeeCode}`}>
          <YesNoBadge value={r.webCheckInAllowed} yes="Cho phép" no="Không" />
        </span>
      ),
    },
    {
      key: 'mobile',
      header: 'Check-in điện thoại',
      width: '156px',
      accessorFn: (r) => (r.mobileCheckInAllowed ? 'Cho phép' : 'Không'),
      render: (r) => (
        <span data-testid={`ta-profile-mobile-${r.employeeCode}`}>
          <YesNoBadge value={r.mobileCheckInAllowed} yes="Cho phép" no="Không" />
        </span>
      ),
    },
    {
      key: 'exempt',
      header: 'Miễn chấm công',
      width: '148px',
      accessorFn: (r) => (r.isAttendanceExempt ? 'Miễn chấm công' : ''),
      render: (r) => (
        <span data-testid={`ta-profile-exempt-${r.employeeCode}`}>
          <ExemptBadge exempt={r.isAttendanceExempt} />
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
        const what = `Sửa hồ sơ chấm công của ${r.employeeName ?? r.employeeCode} (${r.employeeCode})`;
        return (
          <Can permission={TA_LOG_CREATE_PERMISSION}>
            <Button variant="ghost" size="xs" className="w-7 px-0" title={what} aria-label={what} onClick={() => setEditing(r)}>
              <Edit2 className="h-3.5 w-3.5" />
            </Button>
          </Can>
        );
      },
    },
  ];

  return (
    <>
      <DataGrid
        columns={columns}
        data={items}
        rowKey={(r) => r.employeeId}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được hồ sơ chấm công"
        density="compact"
        stickyHeader
        gridStorageKey="ta-log-profiles"
        // Sắp xếp trên toàn bộ dữ liệu (server), không chỉ trong trang đang xem.
        sortBy={sort.columnKey}
        sortOrder={sort.direction}
        onSortChange={(next) => updateParams(serverSortPatch(next, PROFILE_SORT))}
        page={pageNumber}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZES}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages}
        onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : null })}
        onPageSizeChange={(s) => updateParams({ size: s === DEFAULT_PAGE_SIZE ? null : String(s), page: null })}
        // Một hàng (Rule 25): tìm kiếm + bộ lọc + chip đang lọc cuộn ngang trong vùng trái; "Làm mới" ghim bên phải.
        toolbarExtraLeft={
          <>
            <div className="w-44 shrink-0 sm:w-52 xl:w-64">
              <SearchInput
                value={search.draft}
                onChange={search.setDraft}
                onClear={() => search.clear()}
                placeholder="Tìm mã / tên NV, mã chấm công…"
                aria-label="Tìm theo mã, tên nhân viên hoặc mã chấm công"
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
            {/* `relative`: nhãn sr-only (absolute) phải neo trong vùng cuộn ngang này, không kéo giãn trang */}
            <div className="relative w-40 shrink-0 xl:w-52" title="Lọc theo đơn vị (gồm cả đơn vị con)">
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
            {hasChipFilter && (
              <InlineFilterChips onClearAll={clearChipFilters} className="min-w-[96px]">
                {legalEntityName && <FilterChip label={`Pháp nhân: ${legalEntityName}`} onRemove={() => updateParams({ le: null, ou: null, page: null })} />}
                {orgUnitId && <FilterChip label={`Đơn vị: ${orgUnitName ?? 'đã chọn'}`} onRemove={() => updateParams({ ou: null, page: null })} />}
              </InlineFilterChips>
            )}
          </>
        }
        toolbarExtraRight={
          <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới hồ sơ chấm công" aria-label="Làm mới hồ sơ chấm công" onClick={() => refetch()}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
        }
        emptyIcon={<UserCog className="h-6 w-6" />}
        emptyTitle={hasFilter ? 'Không có nhân viên khớp bộ lọc' : 'Chưa có nhân viên nào'}
        emptyDescription={
          hasFilter
            ? 'Thử từ khoá khác hoặc bỏ bớt bộ lọc.'
            : 'Hồ sơ chấm công được lập cho nhân viên thuộc các pháp nhân bạn được xem. Nhân viên được thêm ở phân hệ Nhân sự.'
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

      <ProfileDrawer isOpen={Boolean(editing)} onClose={() => setEditing(null)} row={liveEditing} />
    </>
  );
};
