import React, { useMemo, useState } from 'react';
import { CalendarRange, Edit2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Button, Can, ConfirmDialog, CustomSelect, DatePicker, FilterChip, InlineFilterChips, SearchInput } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { useAuthStore } from '@/stores/authStore';
import { ALL_SCOPES, SCOPE_TYPE_LABELS, SCOPE_TYPE_OPTIONS, TA_SCHEDULE_EDIT_PERMISSION, TA_SETUP_VIEW_PERMISSION } from '../../constants';
import { useRowConfirm } from '../../hooks/useRowConfirm';
import { useDeleteTaAssignment, useTaAssignments } from '../../hooks/useTaSchedule';
import { useTaActiveItems } from '../../hooks/useTaSetup';
import type { TaScheduleAssignment, TaScheduleScopeType } from '../../types';
import { formatDateVi, toIsoDate } from '../../utils/dates';
import { ASSIGNMENT_STATUS_LABELS, getAssignmentStatus, weeklyPatternSummary } from '../../utils/schedule';
import { readServerSort, serverSortPatch, type ServerSortMap } from '../../utils/serverSort';
import { ConfirmConflictNote } from '../ConfirmConflictNote';
import { AssignmentStatusBadge, ScopeTypeBadge } from '../TaBadges';
import { useDailyPatternMap } from '../setup/WeekChips';
import { AssignmentDrawer } from './AssignmentDrawer';
import { AssignmentScopeTarget } from './AssignmentScopeTarget';

interface Props {
  params: URLSearchParams;
  updateParams: (patch: Record<string, string | null>) => void;
  legalEntities: LegalEntityLookupDto[];
  createOpen: boolean;
  onCreateClose: () => void;
  onCreate: () => void;
}

const SCOPE_TYPES = new Set<string>(Object.keys(SCOPE_TYPE_LABELS));

/** Cột của lưới → cột sắp xếp phía server (sp_Ta_Schedule_Assignment_GetPaged, migration 0102). Cột khác không sắp xếp được. */
const ASSIGNMENT_SORT: ServerSortMap = {
  scope: 'ScopeName',
  legalEntity: 'LegalEntityName',
  pattern: 'WeeklyPatternCode',
  period: 'EffectiveFrom',
};

/** Tab "Gán lịch": danh sách gán mẫu tuần theo phạm vi, phân trang phía server. */
export const AssignmentsTab: React.FC<Props> = ({ params, updateParams, legalEntities, createOpen, onCreateClose, onCreate }) => {
  const rawScope = params.get('scope');
  const scopeType = rawScope && SCOPE_TYPES.has(rawScope) ? (rawScope as TaScheduleScopeType) : undefined;
  const legalEntityId = params.get('le') || undefined;
  const activeOn = params.get('on') || undefined;
  const searchTerm = params.get('q') ?? '';
  const pageNumber = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = Number(params.get('size')) || 20;
  const today = toIsoDate(new Date());

  const sort = readServerSort(params, ASSIGNMENT_SORT);

  const query = useMemo(
    () => ({
      scopeType, legalEntityId, activeOn, searchTerm: searchTerm.trim() || undefined,
      sortBy: sort.sortBy, sortOrder: sort.sortOrder, pageNumber, pageSize,
    }),
    [scopeType, legalEntityId, activeOn, searchTerm, sort.sortBy, sort.sortOrder, pageNumber, pageSize]
  );
  const { data, isLoading, isFetching, isError, error, refetch } = useTaAssignments(query);
  const items = useMemo(() => data?.items ?? [], [data]);
  const deleteMutation = useDeleteTaAssignment();

  // Tóm tắt 7 ngày của mẫu tuần cho tooltip (dùng chung cache với ngăn kéo). Chỉ tải khi có quyền xem cấu hình;
  // thiếu quyền / thiếu dữ liệu thì tooltip chỉ hiện tên mẫu.
  const canViewSetup = useAuthStore((st) => st.hasPermission(TA_SETUP_VIEW_PERMISSION));
  const { data: weeklyPatterns } = useTaActiveItems('weekly-patterns', canViewSetup);
  const dailyById = useDailyPatternMap(canViewSetup);
  const weeklyById = useMemo(() => new Map((weeklyPatterns ?? []).map((w) => [w.id, w])), [weeklyPatterns]);
  const patternTitle = (a: TaScheduleAssignment) => {
    const pattern = weeklyById.get(a.weeklyPatternId);
    return pattern ? `${a.weeklyPatternName}\n${weeklyPatternSummary(pattern, dailyById)}` : a.weeklyPatternName;
  };

  const [editing, setEditing] = useState<TaScheduleAssignment | null>(null);
  const liveEditing = useMemo(() => (editing ? items.find((i) => i.id === editing.id) ?? editing : null), [editing, items]);

  const deleteConfirm = useRowConfirm<TaScheduleAssignment>({
    run: (row) => deleteMutation.mutateAsync({ id: row.id, rowVersionBase64: row.rowVersionBase64 }),
    reload: async () => (await refetch()).data?.items ?? [],
  });
  const deleteTarget = deleteConfirm.target;

  const columns: Column<TaScheduleAssignment>[] = [
    {
      key: 'scope',
      header: 'Phạm vi',
      minWidth: '340px',
      accessorFn: (a) => [SCOPE_TYPE_LABELS[a.scopeType] ?? a.scopeType, a.scopeCode, a.scopeName].filter(Boolean).join(' '),
      render: (a) => (
        <div className="flex min-w-0 items-center gap-2">
          <ScopeTypeBadge scopeType={a.scopeType} />
          <AssignmentScopeTarget assignment={a} />
        </div>
      ),
    },
    {
      key: 'legalEntity',
      header: 'Pháp nhân',
      width: '160px',
      accessorFn: (a) => a.legalEntityName ?? '',
      render: (a) =>
        a.legalEntityName ? (
          <span className="truncate text-xs text-slate-700 dark:text-slate-200" title={a.legalEntityName}>{a.legalEntityName}</span>
        ) : (
          <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
        ),
    },
    {
      key: 'pattern',
      header: 'Mẫu tuần',
      minWidth: '180px',
      accessorFn: (a) => `${a.weeklyPatternCode} ${a.weeklyPatternName}`,
      render: (a) => (
        <span className="truncate text-xs text-slate-700 dark:text-slate-200" title={patternTitle(a)}>
          <span className="font-mono font-semibold">{a.weeklyPatternCode}</span> — {a.weeklyPatternName}
        </span>
      ),
    },
    {
      key: 'period',
      header: 'Hiệu lực',
      width: '190px',
      accessorFn: (a) => `${formatDateVi(a.effectiveFrom)} → ${a.effectiveTo ? formatDateVi(a.effectiveTo) : 'không hạn'}`,
      render: (a) => (
        <span className="whitespace-nowrap font-mono text-xs tabular-nums text-slate-700 dark:text-slate-200">
          {formatDateVi(a.effectiveFrom)} → {a.effectiveTo ? formatDateVi(a.effectiveTo) : <span className="font-sans text-slate-400 dark:text-slate-500">không hạn</span>}
        </span>
      ),
    },
    {
      key: 'effectiveStatus',
      sortable: false, // không có cột tương ứng phía server — tránh sắp xếp chỉ trong 1 trang
      header: 'Trạng thái',
      width: '130px',
      accessorFn: (a) => ASSIGNMENT_STATUS_LABELS[getAssignmentStatus(a.effectiveFrom, a.effectiveTo, today)],
      render: (a) => <AssignmentStatusBadge effectiveFrom={a.effectiveFrom} effectiveTo={a.effectiveTo} today={today} />,
    },
    {
      key: 'note',
      sortable: false, // không có cột tương ứng phía server — tránh sắp xếp chỉ trong 1 trang
      header: 'Ghi chú',
      minWidth: '160px',
      accessorFn: (a) => a.note ?? '',
      render: (a) =>
        a.note ? (
          <span className="line-clamp-1 text-xs text-slate-600 dark:text-slate-300" title={a.note}>{a.note}</span>
        ) : (
          <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
        ),
    },
    {
      key: 'actions',
      header: '',
      width: '76px',
      align: 'right',
      stickyRight: true,
      render: (a) => {
        const what = `${SCOPE_TYPE_LABELS[a.scopeType].toLowerCase()} ${a.scopeName ?? a.scopeCode ?? ''}`.trim();
        return (
          <Can permission={TA_SCHEDULE_EDIT_PERMISSION}>
            <div className="flex items-center justify-end gap-1">
              <Button variant="ghost" size="xs" className="w-7 px-0" title={`Sửa gán lịch ${what}`} aria-label={`Sửa gán lịch ${what}`} onClick={() => setEditing(a)}>
                <Edit2 className="h-3.5 w-3.5" />
              </Button>
              <Button variant="ghost" size="xs" className="w-7 px-0" title={`Xoá gán lịch ${what}`} aria-label={`Xoá gán lịch ${what}`} onClick={() => deleteConfirm.open(a)}>
                <Trash2 className="h-3.5 w-3.5 text-rose-500 dark:text-rose-400" />
              </Button>
            </div>
          </Can>
        );
      },
    },
  ];

  const legalEntityName = legalEntityId ? legalEntities.find((le) => le.id === legalEntityId)?.name ?? 'đã chọn' : null;
  const hasChipFilter = Boolean(scopeType || legalEntityId || activeOn);
  const hasFilter = hasChipFilter || Boolean(searchTerm);
  const clearChipFilters = () => updateParams({ scope: null, le: null, on: null, page: null });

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
        errorTitle="Không tải được danh sách gán lịch"
        density="compact"
        stickyHeader
        gridStorageKey="ta-schedule-assignments"
        // Sắp xếp trên toàn bộ dữ liệu (server), không chỉ trong trang đang xem.
        sortBy={sort.columnKey}
        sortOrder={sort.direction}
        onSortChange={(next) => updateParams(serverSortPatch(next, ASSIGNMENT_SORT))}
        page={pageNumber}
        pageSize={pageSize}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages}
        onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : null })}
        onPageSizeChange={(s) => updateParams({ size: String(s), page: null })}
        // Một hàng: tìm kiếm + bộ lọc + chip đang lọc cuộn ngang trong vùng trái; "Làm mới" ghim bên phải.
        toolbarExtraLeft={
          <>
            <div className="w-40 shrink-0 sm:w-44 xl:w-60">
              <SearchInput
                value={searchTerm}
                onChange={(q) => updateParams({ q, page: null })}
                onClear={() => updateParams({ q: null, page: null })}
                placeholder="Tìm mã / tên đối tượng, mẫu…"
                aria-label="Tìm theo mã, tên đối tượng hoặc mẫu tuần"
              />
            </div>
            <div className="w-32 shrink-0 xl:w-40">
              <CustomSelect
                options={[{ value: ALL_SCOPES, label: 'Mọi phạm vi' }, ...SCOPE_TYPE_OPTIONS]}
                value={scopeType ?? ALL_SCOPES}
                onChange={(next) => updateParams({ scope: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo loại phạm vi"
                title="Lọc theo loại phạm vi được gán"
              />
            </div>
            <div className="w-36 shrink-0 xl:w-48">
              <CustomSelect
                options={[{ value: ALL_SCOPES, label: 'Mọi pháp nhân' }, ...legalEntities.map((le) => ({ value: le.id, label: le.name }))]}
                value={legalEntityId ?? ALL_SCOPES}
                onChange={(next) => updateParams({ le: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                searchable={legalEntities.length > 8}
                size="sm"
                ariaLabel="Lọc theo pháp nhân"
                title="Lọc theo pháp nhân"
              />
            </div>
            <div className="w-36 shrink-0" title="Chỉ hiện gán lịch còn hiệu lực vào ngày này">
              <DatePicker
                value={activeOn ?? ''}
                onChange={(v) => updateParams({ on: v || null, page: null })}
                placeholder="Hiệu lực ngày"
                size="sm"
              />
            </div>
            {hasChipFilter && (
              <InlineFilterChips onClearAll={clearChipFilters} className="min-w-[96px]">
                {scopeType && <FilterChip label={`Phạm vi: ${SCOPE_TYPE_LABELS[scopeType]}`} onRemove={() => updateParams({ scope: null, page: null })} />}
                {legalEntityName && <FilterChip label={`Pháp nhân: ${legalEntityName}`} onRemove={() => updateParams({ le: null, page: null })} />}
                {activeOn && <FilterChip label={`Hiệu lực ngày ${formatDateVi(activeOn)}`} onRemove={() => updateParams({ on: null, page: null })} />}
              </InlineFilterChips>
            )}
          </>
        }
        toolbarExtraRight={
          <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới gán lịch" aria-label="Làm mới gán lịch" onClick={() => refetch()}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
        }
        emptyIcon={<CalendarRange className="h-6 w-6" />}
        emptyTitle={hasFilter ? 'Không có gán lịch khớp bộ lọc' : 'Chưa có gán lịch nào'}
        emptyDescription={hasFilter ? 'Thử từ khoá khác hoặc bỏ bớt bộ lọc.' : 'Gán mẫu tuần cho toàn tập đoàn, pháp nhân, chi nhánh, đơn vị hoặc nhân viên.'}
        emptyAction={
          hasFilter ? (
            <Button size="sm" variant="outline" onClick={() => updateParams({ scope: null, le: null, on: null, q: null, page: null })}>
              Xoá tìm kiếm và bộ lọc
            </Button>
          ) : (
            <Can permission={TA_SCHEDULE_EDIT_PERMISSION}>
              <Button size="sm" onClick={onCreate}>
                <Plus className="mr-1.5 h-4 w-4" /> Gán lịch
              </Button>
            </Can>
          )
        }
      />

      <AssignmentDrawer
        isOpen={createOpen || Boolean(editing)}
        onClose={() => {
          setEditing(null);
          onCreateClose();
        }}
        item={createOpen ? null : liveEditing}
        legalEntities={legalEntities}
        defaultLegalEntityId={legalEntityId}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={deleteConfirm.close}
        isLoading={deleteConfirm.busy}
        title="Xoá gán lịch?"
        description={
          deleteTarget ? (
            <div className="space-y-2">
              {deleteConfirm.conflict && <ConfirmConflictNote />}
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 text-xs">
                <dt className="text-muted-foreground">Phạm vi</dt>
                <dd className="flex min-w-0 items-center gap-2 text-foreground">
                  <ScopeTypeBadge scopeType={deleteTarget.scopeType} />
                  <AssignmentScopeTarget assignment={deleteTarget} />
                </dd>
                <dt className="text-muted-foreground">Mẫu tuần</dt>
                <dd className="min-w-0 truncate text-foreground">
                  <span className="font-mono font-semibold">{deleteTarget.weeklyPatternCode}</span> — {deleteTarget.weeklyPatternName}
                </dd>
                <dt className="text-muted-foreground">Hiệu lực</dt>
                <dd className="flex flex-wrap items-center gap-2 tabular-nums text-foreground">
                  {formatDateVi(deleteTarget.effectiveFrom)} → {deleteTarget.effectiveTo ? formatDateVi(deleteTarget.effectiveTo) : 'không hạn'}
                  <AssignmentStatusBadge effectiveFrom={deleteTarget.effectiveFrom} effectiveTo={deleteTarget.effectiveTo} today={today} />
                </dd>
              </dl>
              <p>
                Lịch làm việc đã tính của{' '}
                <strong className="text-foreground">
                  {deleteTarget.scopeType === 'Employee' ? 'nhân viên này' : 'mọi nhân viên thuộc phạm vi này'}
                </strong>{' '}
                sẽ thay đổi từ ngày {formatDateVi(deleteTarget.effectiveFrom)}: các ngày đó lấy theo tầng gán lịch rộng hơn (đơn vị → chi nhánh → pháp nhân →
                toàn tập đoàn), nếu không còn tầng nào thì thành “Chưa gán lịch”. Đổi ca theo ngày không bị ảnh hưởng. Không hoàn tác được.
              </p>
            </div>
          ) : undefined
        }
        confirmLabel="Xoá gán lịch"
        variant="danger"
        onConfirm={deleteConfirm.confirm}
      />
    </>
  );
};
