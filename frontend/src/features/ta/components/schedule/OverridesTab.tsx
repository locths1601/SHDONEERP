import React, { useMemo, useState } from 'react';
import { CalendarClock, Edit2, RefreshCw, Repeat, Trash2 } from 'lucide-react';
import { Button, Can, ConfirmDialog, CustomSelect, DatePicker, FilterChip, InlineFilterChips, SearchInput } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { ALL_SCOPES, ISO_WEEKDAYS, OVERRIDE_SOURCE_LABELS, TA_SCHEDULE_EDIT_PERMISSION } from '../../constants';
import { useRowConfirm } from '../../hooks/useRowConfirm';
import { useDeleteTaOverride, useTaDailyOverrides } from '../../hooks/useTaSchedule';
import type { TaDailyOverride } from '../../types';
import { formatDateVi, isoDayOfWeek } from '../../utils/dates';
import { formatWeekdayDateVi } from '../../utils/schedule';
import { readServerSort, serverSortPatch, type ServerSortMap } from '../../utils/serverSort';
import { ConfirmConflictNote } from '../ConfirmConflictNote';
import { OffDayBadge, OverrideSourceBadge } from '../TaBadges';
import { BulkOverrideDrawer } from './BulkOverrideDrawer';
import { EmployeeSelect, useEmployeeById } from './EmployeePicker';
import { OverrideEditDrawer } from './OverrideEditDrawer';

/** Cột của lưới → cột sắp xếp phía server (sp_Ta_Schedule_DailyOverride_GetPaged, migration 0102). */
const OVERRIDE_SORT: ServerSortMap = {
  workDate: 'WorkDate',
  employee: 'EmployeeName',
  legalEntity: 'LegalEntityName',
  pattern: 'DailyPatternCode',
  shift: 'ShiftCode',
  source: 'Source',
};

interface Props {
  params: URLSearchParams;
  updateParams: (patch: Record<string, string | null>) => void;
  legalEntities: LegalEntityLookupDto[];
  bulkOpen: boolean;
  onBulkClose: () => void;
  onBulkOpen: () => void;
}

/** Tab "Đổi ca theo ngày": danh sách ngày đã đổi ca, sửa / xoá từng ngày, đổi ca hàng loạt. */
export const OverridesTab: React.FC<Props> = ({ params, updateParams, legalEntities, bulkOpen, onBulkClose, onBulkOpen }) => {
  const legalEntityId = params.get('le') || undefined;
  const employeeId = params.get('emp') || undefined;
  const fromDate = params.get('from') || undefined;
  const toDate = params.get('to') || undefined;
  const searchTerm = params.get('q') ?? '';
  const pageNumber = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = Number(params.get('size')) || 20;

  const sort = readServerSort(params, OVERRIDE_SORT);

  const query = useMemo(
    () => ({
      legalEntityId, employeeId, fromDate, toDate, searchTerm: searchTerm.trim() || undefined,
      sortBy: sort.sortBy, sortOrder: sort.sortOrder, pageNumber, pageSize,
    }),
    [legalEntityId, employeeId, fromDate, toDate, searchTerm, sort.sortBy, sort.sortOrder, pageNumber, pageSize]
  );
  const { data, isLoading, isFetching, isError, error, refetch } = useTaDailyOverrides(query);
  const items = useMemo(() => data?.items ?? [], [data]);
  const deleteMutation = useDeleteTaOverride();
  const [editing, setEditing] = useState<TaDailyOverride | null>(null);
  const liveEditing = useMemo(() => (editing ? items.find((i) => i.id === editing.id) ?? editing : null), [editing, items]);
  const filterEmployee = useEmployeeById(employeeId, legalEntityId);

  const deleteConfirm = useRowConfirm<TaDailyOverride>({
    run: (row) => deleteMutation.mutateAsync({ id: row.id, rowVersionBase64: row.rowVersionBase64 }),
    reload: async () => (await refetch()).data?.items ?? [],
  });
  const deleteTarget = deleteConfirm.target;

  const columns: Column<TaDailyOverride>[] = [
    {
      key: 'workDate',
      header: 'Ngày',
      width: '128px',
      accessorFn: (o) => `${ISO_WEEKDAYS[isoDayOfWeek(o.workDate) - 1]?.short ?? ''} ${formatDateVi(o.workDate)}`,
      render: (o) => {
        const iso = isoDayOfWeek(o.workDate);
        return (
          <span className="whitespace-nowrap font-mono text-xs tabular-nums text-slate-700 dark:text-slate-200" title={formatWeekdayDateVi(o.workDate, iso)}>
            <span className={`mr-1 inline-block w-6 ${iso >= 6 ? 'text-rose-500 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>{ISO_WEEKDAYS[iso - 1]?.short}</span>
            {formatDateVi(o.workDate)}
          </span>
        );
      },
    },
    {
      key: 'employee',
      header: 'Nhân viên',
      minWidth: '220px',
      accessorFn: (o) => `${o.employeeName ?? ''} ${o.employeeCode}`.trim(),
      render: (o) => <EmployeeNameTag employeeId={o.employeeId} name={o.employeeName ?? o.employeeCode} code={o.employeeCode} nameClassName="text-sm" />,
    },
    {
      key: 'legalEntity',
      header: 'Pháp nhân',
      width: '150px',
      accessorFn: (o) => o.legalEntityName ?? '',
      render: (o) =>
        o.legalEntityName ? (
          <span className="truncate text-xs text-slate-700 dark:text-slate-200" title={o.legalEntityName}>{o.legalEntityName}</span>
        ) : (
          <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
        ),
    },
    {
      key: 'pattern',
      header: 'Mẫu ngày',
      minWidth: '170px',
      accessorFn: (o) => `${o.dailyPatternCode} ${o.dailyPatternName}`,
      render: (o) => (
        <span className="truncate text-xs text-slate-700 dark:text-slate-200" title={o.dailyPatternName}>
          <span className="font-mono font-semibold">{o.dailyPatternCode}</span> — {o.dailyPatternName}
        </span>
      ),
    },
    {
      key: 'shift',
      header: 'Ca',
      width: '130px',
      accessorFn: (o) => o.shiftCode ?? 'Nghỉ',
      render: (o) =>
        o.shiftCode ? (
          <span className="truncate font-mono text-xs text-slate-700 dark:text-slate-200" title={[o.shiftCode, o.shiftName].filter(Boolean).join(' — ')}>
            {o.shiftCode}
          </span>
        ) : (
          <OffDayBadge />
        ),
    },
    {
      key: 'source',
      header: 'Nguồn',
      width: '160px',
      accessorFn: (o) => OVERRIDE_SOURCE_LABELS[o.source] ?? o.source,
      render: (o) => <OverrideSourceBadge source={o.source} />,
    },
    {
      key: 'reason',
      sortable: false, // không có cột tương ứng phía server — tránh sắp xếp chỉ trong 1 trang
      header: 'Lý do',
      minWidth: '160px',
      accessorFn: (o) => o.reason ?? '',
      render: (o) =>
        o.reason ? (
          <span className="line-clamp-1 text-xs text-slate-600 dark:text-slate-300" title={o.reason}>{o.reason}</span>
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
      render: (o) => {
        const what = `${o.employeeName ?? ''} ${o.employeeCode} ngày ${formatDateVi(o.workDate)}`.trim();
        return (
          <Can permission={TA_SCHEDULE_EDIT_PERMISSION}>
            <div className="flex items-center justify-end gap-1">
              <Button variant="ghost" size="xs" className="w-7 px-0" title={`Sửa đổi ca ${what}`} aria-label={`Sửa đổi ca ${what}`} onClick={() => setEditing(o)}>
                <Edit2 className="h-3.5 w-3.5" />
              </Button>
              <Button variant="ghost" size="xs" className="w-7 px-0" title={`Xoá đổi ca ${what}`} aria-label={`Xoá đổi ca ${what}`} onClick={() => deleteConfirm.open(o)}>
                <Trash2 className="h-3.5 w-3.5 text-rose-500 dark:text-rose-400" />
              </Button>
            </div>
          </Can>
        );
      },
    },
  ];

  const legalEntityName = legalEntityId ? legalEntities.find((le) => le.id === legalEntityId)?.name ?? 'đã chọn' : null;
  const hasChipFilter = Boolean(legalEntityId || employeeId || fromDate || toDate);
  const hasFilter = hasChipFilter || Boolean(searchTerm);
  const clearChipFilters = () => updateParams({ le: null, emp: null, from: null, to: null, page: null });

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
        errorTitle="Không tải được danh sách đổi ca"
        density="compact"
        stickyHeader
        gridStorageKey="ta-schedule-overrides"
        // Sắp xếp trên toàn bộ dữ liệu (server), không chỉ trong trang đang xem.
        sortBy={sort.columnKey}
        sortOrder={sort.direction}
        onSortChange={(next) => updateParams(serverSortPatch(next, OVERRIDE_SORT))}
        page={pageNumber}
        pageSize={pageSize}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages}
        onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : null })}
        onPageSizeChange={(s) => updateParams({ size: String(s), page: null })}
        // Một hàng: tìm kiếm + bộ lọc + chip đang lọc cuộn ngang trong vùng trái; "Làm mới" ghim bên phải.
        toolbarExtraLeft={
          <>
            <div className="w-40 shrink-0 sm:w-44 xl:w-56">
              <SearchInput
                value={searchTerm}
                onChange={(q) => updateParams({ q, page: null })}
                onClear={() => updateParams({ q: null, page: null })}
                placeholder="Tìm mã / tên NV, mẫu ngày…"
                aria-label="Tìm theo mã, tên nhân viên hoặc mẫu ngày"
              />
            </div>
            <div className="w-44 shrink-0 xl:w-52">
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
                options={[{ value: ALL_SCOPES, label: 'Mọi pháp nhân' }, ...legalEntities.map((le) => ({ value: le.id, label: le.name }))]}
                value={legalEntityId ?? ALL_SCOPES}
                onChange={(next) => updateParams({ le: next && next !== ALL_SCOPES ? next : null, emp: null, page: null })}
                isClearable={false}
                searchable={legalEntities.length > 8}
                size="sm"
                ariaLabel="Lọc theo pháp nhân"
                title="Lọc theo pháp nhân"
              />
            </div>
            <div className="w-32 shrink-0" title="Từ ngày">
              <DatePicker value={fromDate ?? ''} onChange={(v) => updateParams({ from: v || null, page: null })} placeholder="Từ ngày" size="sm" maxDate={toDate} />
            </div>
            <div className="w-32 shrink-0" title="Đến ngày">
              <DatePicker value={toDate ?? ''} onChange={(v) => updateParams({ to: v || null, page: null })} placeholder="Đến ngày" size="sm" minDate={fromDate} />
            </div>
            {hasChipFilter && (
              <InlineFilterChips onClearAll={clearChipFilters} className="min-w-[96px]">
                {employeeId && (
                  <FilterChip
                    label={`Nhân viên: ${filterEmployee ? `${filterEmployee.fullName} (${filterEmployee.employeeCode})` : 'đã chọn'}`}
                    onRemove={() => updateParams({ emp: null, page: null })}
                  />
                )}
                {legalEntityName && <FilterChip label={`Pháp nhân: ${legalEntityName}`} onRemove={() => updateParams({ le: null, emp: null, page: null })} />}
                {(fromDate || toDate) && (
                  <FilterChip
                    label={
                      fromDate && toDate
                        ? `Ngày ${formatDateVi(fromDate)} → ${formatDateVi(toDate)}`
                        : fromDate
                          ? `Từ ngày ${formatDateVi(fromDate)}`
                          : `Đến ngày ${formatDateVi(toDate)}`
                    }
                    onRemove={() => updateParams({ from: null, to: null, page: null })}
                  />
                )}
              </InlineFilterChips>
            )}
          </>
        }
        toolbarExtraRight={
          <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới đổi ca" aria-label="Làm mới đổi ca" onClick={() => refetch()}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
        }
        emptyIcon={<CalendarClock className="h-6 w-6" />}
        emptyTitle={hasFilter ? 'Không có ngày đổi ca khớp bộ lọc' : 'Chưa có ngày đổi ca nào'}
        emptyDescription={hasFilter ? 'Thử từ khoá khác hoặc bỏ bớt bộ lọc.' : 'Đổi ca theo ngày ghi đè lịch tuần đã gán cho nhân viên.'}
        emptyAction={
          hasFilter ? (
            <Button size="sm" variant="outline" onClick={() => updateParams({ le: null, emp: null, from: null, to: null, q: null, page: null })}>
              Xoá tìm kiếm và bộ lọc
            </Button>
          ) : (
            <Can permission={TA_SCHEDULE_EDIT_PERMISSION}>
              <Button size="sm" onClick={onBulkOpen}>
                <Repeat className="mr-1.5 h-4 w-4" /> Đổi ca hàng loạt
              </Button>
            </Can>
          )
        }
      />

      <BulkOverrideDrawer isOpen={bulkOpen} onClose={onBulkClose} legalEntities={legalEntities} defaultLegalEntityId={legalEntityId} />
      <OverrideEditDrawer isOpen={Boolean(editing)} onClose={() => setEditing(null)} item={liveEditing} />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={deleteConfirm.close}
        isLoading={deleteConfirm.busy}
        title="Xoá đổi ca?"
        description={
          deleteTarget ? (
            <div className="space-y-2">
              {deleteConfirm.conflict && <ConfirmConflictNote />}
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 text-xs">
                <dt className="text-muted-foreground">Nhân viên</dt>
                <dd className="min-w-0 text-foreground">
                  <EmployeeNameTag employeeId={deleteTarget.employeeId} name={deleteTarget.employeeName ?? deleteTarget.employeeCode} code={deleteTarget.employeeCode} nameClassName="text-sm" />
                </dd>
                <dt className="text-muted-foreground">Ngày</dt>
                <dd className="tabular-nums text-foreground">{formatWeekdayDateVi(deleteTarget.workDate, isoDayOfWeek(deleteTarget.workDate))}</dd>
                <dt className="text-muted-foreground">Đang đổi sang</dt>
                <dd className="flex min-w-0 flex-wrap items-center gap-2 text-foreground">
                  <span className="truncate">
                    <span className="font-mono font-semibold">{deleteTarget.dailyPatternCode}</span> — {deleteTarget.dailyPatternName}
                  </span>
                  <OverrideSourceBadge source={deleteTarget.source} />
                </dd>
              </dl>
              <p>
                Ngày này sẽ <strong className="text-foreground">quay về lịch tuần đã gán</strong> cho nhân viên (theo tầng nhân viên → đơn vị → chi nhánh → pháp nhân →
                toàn tập đoàn); lịch đã tính của ngày đó thay đổi ngay. Không hoàn tác được — muốn đổi lại phải tạo đổi ca mới.
              </p>
            </div>
          ) : undefined
        }
        confirmLabel="Xoá đổi ca"
        variant="danger"
        onConfirm={deleteConfirm.confirm}
      />
    </>
  );
};
