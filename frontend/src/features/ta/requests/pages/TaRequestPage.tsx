import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarOff, Plus, RefreshCw } from 'lucide-react';
import { Button, Can, CustomSelect, DataGrid, DatePicker, FilterChip, InlineFilterChips, PageContainer, SearchInput } from '@/components/common';
import { ALL_SCOPES, EmployeeSelect, formatDateVi, readServerSort, serverSortPatch, useEmployeeById, type ServerSortMap } from '../../shared';
import { HrRequestTypeSelect } from '../components/HrRequestTypeSelect';
import { LeaveRequestDetailDrawer } from '../components/LeaveRequestDetailDrawer';
import { LeaveRequestFormDrawer } from '../components/LeaveRequestFormDrawer';
import { leaveRequestColumns } from '../components/leaveColumns';
import { REQUEST_STATUS_LABELS, REQUEST_STATUS_OPTIONS, TA_LEAVE_REQUEST_CREATE_PERMISSION } from '../constants';
import { useHrLeaveRequests } from '../hooks/useTaRequests';
import type { TaRequestStatus } from '../types';

const COLUMNS = leaveRequestColumns({ withEmployee: true });

/** Cột của lưới → cột sắp xếp phía server (sp_Ta_LeaveRequest_GetPaged, migration 0113). */
const SORT: ServerSortMap = {
  employee: 'EmployeeName',
  leaveType: 'LeaveTypeName',
  fromDate: 'FromDate',
  totalDays: 'TotalDays',
  status: 'Status',
  submittedAt: 'SubmittedAtUtc',
};

/**
 * Đơn từ (HR) — danh sách đơn nghỉ trong các pháp nhân người dùng có quyền xem; lập đơn thay nhân viên; mở đơn để duyệt /
 * từ chối / hủy thay. Bộ lọc, sắp xếp, trang và đơn đang mở được giữ trên URL.
 */
export const TaRequestPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const status = params.get('status') || undefined;
  const employeeId = params.get('emp') || undefined;
  const fromDate = params.get('from') || undefined;
  const toDate = params.get('to') || undefined;
  const searchTerm = params.get('q') ?? '';
  const pageNumber = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = Number(params.get('size')) || 20;
  const openId = params.get('open');
  const sort = readServerSort(params, SORT);

  const query = useMemo(
    () => ({ status, employeeId, fromDate, toDate, searchTerm: searchTerm.trim() || undefined, sortBy: sort.sortBy, sortOrder: sort.sortOrder, pageNumber, pageSize }),
    [status, employeeId, fromDate, toDate, searchTerm, sort.sortBy, sort.sortOrder, pageNumber, pageSize]
  );
  const { data, isLoading, isFetching, isError, error, refetch } = useHrLeaveRequests(query);
  const filterEmployee = useEmployeeById(employeeId);
  const [createOpen, setCreateOpen] = useState(false);

  const hasChipFilter = Boolean(status || employeeId || fromDate || toDate);
  const hasFilter = hasChipFilter || Boolean(searchTerm);
  const clearChips = () => update({ status: null, emp: null, from: null, to: null, page: null });

  return (
    <PageContainer
      compact
      title="Đơn từ"
      subtitle="Đơn nghỉ của nhân viên trong phạm vi bạn được xem — lập thay, duyệt thay và hủy thay"
      breadcrumbs={[{ label: 'Chấm công (TA)' }, { label: 'Đơn từ' }]}
      headerMeta={data ? <span className="whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400">{data.totalItems} đơn nghỉ</span> : undefined}
      actions={
        <Can permission={TA_LEAVE_REQUEST_CREATE_PERMISSION}>
          <Button onClick={() => setCreateOpen(true)} className="shrink-0" title="Lập đơn nghỉ thay nhân viên" aria-label="Lập đơn nghỉ thay nhân viên">
            <Plus className="h-4 w-4 sm:mr-1.5" />
            <span className="hidden sm:inline">Lập đơn nghỉ</span>
          </Button>
        </Can>
      }
    >
      <DataGrid
        columns={COLUMNS}
        data={data?.items ?? []}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được danh sách đơn nghỉ"
        density="compact"
        stickyHeader
        gridStorageKey="ta-leave-requests"
        hideToolbarSearch
        onRowClick={(r) => update({ open: r.id })}
        activeRowKey={openId}
        sortBy={sort.columnKey}
        sortOrder={sort.direction}
        onSortChange={(next) => update(serverSortPatch(next, SORT))}
        page={pageNumber}
        pageSize={pageSize}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages}
        onPageChange={(p) => update({ page: p > 1 ? String(p) : null })}
        onPageSizeChange={(s) => update({ size: String(s), page: null })}
        // Một hàng: tìm kiếm + bộ lọc + chip đang lọc cuộn ngang trong vùng trái; "Làm mới" ghim bên phải.
        toolbarExtraLeft={
          <>
            <HrRequestTypeSelect current="Leave" />
            <div className="w-40 shrink-0 sm:w-44 xl:w-56">
              <SearchInput
                value={searchTerm}
                onChange={(q) => update({ q, page: null })}
                onClear={() => update({ q: null, page: null })}
                placeholder="Tìm mã / tên NV, loại nghỉ, lý do…"
                aria-label="Tìm theo mã, tên nhân viên, loại nghỉ hoặc lý do"
              />
            </div>
            <div className="w-36 shrink-0 xl:w-40">
              <CustomSelect
                options={[{ value: ALL_SCOPES, label: 'Mọi trạng thái' }, ...REQUEST_STATUS_OPTIONS]}
                value={status ?? ALL_SCOPES}
                onChange={(next) => update({ status: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo trạng thái đơn"
                title="Lọc theo trạng thái đơn"
              />
            </div>
            <div className="w-44 shrink-0 xl:w-52">
              <EmployeeSelect
                value={employeeId ?? ''}
                onChange={(emp) => update({ emp: emp || null, page: null })}
                placeholder="Mọi nhân viên"
                ariaLabel="Lọc theo nhân viên"
                title="Lọc theo nhân viên"
                size="sm"
              />
            </div>
            <div className="w-32 shrink-0" title="Nghỉ từ ngày">
              <DatePicker value={fromDate ?? ''} onChange={(v) => update({ from: v || null, page: null })} placeholder="Từ ngày" size="sm" maxDate={toDate} />
            </div>
            <div className="w-32 shrink-0" title="Nghỉ đến ngày">
              <DatePicker value={toDate ?? ''} onChange={(v) => update({ to: v || null, page: null })} placeholder="Đến ngày" size="sm" minDate={fromDate} />
            </div>
            {hasChipFilter && (
              <InlineFilterChips onClearAll={clearChips} className="min-w-[96px]">
                {status && <FilterChip label={`Trạng thái: ${REQUEST_STATUS_LABELS[status as TaRequestStatus] ?? status}`} onRemove={() => update({ status: null, page: null })} />}
                {employeeId && (
                  <FilterChip
                    label={`Nhân viên: ${filterEmployee ? `${filterEmployee.fullName} (${filterEmployee.employeeCode})` : 'đã chọn'}`}
                    onRemove={() => update({ emp: null, page: null })}
                  />
                )}
                {(fromDate || toDate) && (
                  <FilterChip
                    label={fromDate && toDate ? `Nghỉ ${formatDateVi(fromDate)} → ${formatDateVi(toDate)}` : fromDate ? `Nghỉ từ ${formatDateVi(fromDate)}` : `Nghỉ đến ${formatDateVi(toDate)}`}
                    onRemove={() => update({ from: null, to: null, page: null })}
                  />
                )}
              </InlineFilterChips>
            )}
          </>
        }
        toolbarExtraRight={
          <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới danh sách đơn" aria-label="Làm mới danh sách đơn" onClick={() => refetch()}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
        }
        emptyIcon={<CalendarOff className="h-6 w-6" />}
        emptyTitle={hasFilter ? 'Không có đơn nghỉ khớp bộ lọc' : 'Chưa có đơn nghỉ nào'}
        emptyDescription={hasFilter ? 'Thử từ khoá khác hoặc bỏ bớt bộ lọc.' : 'Đơn nghỉ nhân viên tự lập hoặc do HR lập thay sẽ hiện ở đây.'}
        emptyAction={
          hasFilter ? (
            <Button size="sm" variant="outline" onClick={() => update({ status: null, emp: null, from: null, to: null, q: null, page: null })}>
              Xoá tìm kiếm và bộ lọc
            </Button>
          ) : (
            <Can permission={TA_LEAVE_REQUEST_CREATE_PERMISSION}>
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" /> Lập đơn nghỉ
              </Button>
            </Can>
          )
        }
      />

      <LeaveRequestFormDrawer isOpen={createOpen} onClose={() => setCreateOpen(false)} scope="hr" />
      <LeaveRequestDetailDrawer requestId={openId} onClose={() => update({ open: null })} scope="hr" />
    </PageContainer>
  );
};
