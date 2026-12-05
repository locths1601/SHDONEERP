import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Clock, Plus, RefreshCw } from 'lucide-react';
import { Button, Can, CustomSelect, DataGrid, DatePicker, FilterChip, InlineFilterChips, PageContainer, SearchInput } from '@/components/common';
import { ALL_SCOPES, EmployeeSelect, formatDateVi, readServerSort, serverSortPatch, useEmployeeById, type ServerSortMap } from '../../shared';
import { HrRequestTypeSelect } from '../components/HrRequestTypeSelect';
import { OtRequestDetailDrawer } from '../components/OtRequestDetailDrawer';
import { OtRequestFormDrawer } from '../components/OtRequestFormDrawer';
import { otRequestColumns } from '../components/otColumns';
import {
  OT_COMPENSATION_LABELS,
  OT_COMPENSATION_OPTIONS,
  OT_MODE_LABELS,
  OT_MODE_OPTIONS,
  REQUEST_STATUS_LABELS,
  REQUEST_STATUS_OPTIONS,
  TA_OT_REQUEST_CREATE_PERMISSION,
} from '../constants';
import { useHrOtRequests } from '../hooks/useTaRequests';
import type { TaOtCompensation, TaOtMode, TaRequestStatus } from '../types';

const COLUMNS = otRequestColumns();

/** Cột của lưới → cột sắp xếp phía server (sp_Ta_OtRequest_GetPaged, migration 0141). */
const SORT: ServerSortMap = {
  employee: 'EmployeeName',
  workDate: 'WorkDate',
  requestedMinutes: 'RequestedMinutes',
  compensation: 'Compensation',
  status: 'Status',
  submittedAt: 'SubmittedAtUtc',
};

/**
 * Đơn làm thêm giờ (HR) — danh sách đơn OT trong các pháp nhân người dùng có quyền xem; lập đơn thay nhân viên (kể cả đăng
 * ký bổ sung trong hạn); mở đơn để xem lũy kế tháng, duyệt / từ chối / hủy thay. Bộ lọc, sắp xếp, trang và đơn đang mở được
 * giữ trên URL.
 */
export const TaOtRequestPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const status = params.get('status') || undefined;
  const mode = params.get('mode') || undefined;
  const compensation = params.get('comp') || undefined;
  const employeeId = params.get('emp') || undefined;
  const fromDate = params.get('from') || undefined;
  const toDate = params.get('to') || undefined;
  const searchTerm = params.get('q') ?? '';
  const pageNumber = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = Number(params.get('size')) || 20;
  const openId = params.get('open');
  const sort = readServerSort(params, SORT);

  const query = useMemo(
    () => ({
      status, mode, compensation, employeeId, fromDate, toDate, searchTerm: searchTerm.trim() || undefined, sortBy: sort.sortBy, sortOrder: sort.sortOrder, pageNumber, pageSize,
    }),
    [status, mode, compensation, employeeId, fromDate, toDate, searchTerm, sort.sortBy, sort.sortOrder, pageNumber, pageSize]
  );
  const { data, isLoading, isFetching, isError, error, refetch } = useHrOtRequests(query);
  const filterEmployee = useEmployeeById(employeeId);
  const [createOpen, setCreateOpen] = useState(false);

  const hasChipFilter = Boolean(status || mode || compensation || employeeId || fromDate || toDate);
  const hasFilter = hasChipFilter || Boolean(searchTerm);
  const clearChips = () => update({ status: null, mode: null, comp: null, emp: null, from: null, to: null, page: null });

  return (
    <PageContainer
      compact
      title="Đơn làm thêm giờ"
      subtitle="Đơn làm thêm giờ của nhân viên trong phạm vi bạn được xem — lập thay, duyệt thay và hủy thay"
      breadcrumbs={[{ label: 'Chấm công (TA)' }, { label: 'Đơn làm thêm giờ' }]}
      headerMeta={data ? <span className="whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400">{data.totalItems} đơn làm thêm giờ</span> : undefined}
      actions={
        <Can permission={TA_OT_REQUEST_CREATE_PERMISSION}>
          <Button onClick={() => setCreateOpen(true)} className="shrink-0" title="Lập đơn làm thêm giờ thay nhân viên" aria-label="Lập đơn làm thêm giờ thay nhân viên">
            <Plus className="h-4 w-4 sm:mr-1.5" />
            <span className="hidden sm:inline">Lập đơn OT</span>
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
        errorTitle="Không tải được danh sách đơn làm thêm giờ"
        density="compact"
        stickyHeader
        gridStorageKey="ta-ot-requests"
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
        // Một hàng: loại đơn + tìm kiếm + bộ lọc + chip đang lọc cuộn ngang trong vùng trái; "Làm mới" ghim bên phải.
        toolbarExtraLeft={
          <>
            <HrRequestTypeSelect current="Ot" />
            <div className="w-40 shrink-0 sm:w-44 xl:w-56">
              <SearchInput
                value={searchTerm}
                onChange={(q) => update({ q, page: null })}
                onClear={() => update({ q: null, page: null })}
                placeholder="Tìm mã / tên NV, lý do…"
                aria-label="Tìm theo mã, tên nhân viên hoặc lý do"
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
            <div className="w-36 shrink-0 xl:w-40">
              <CustomSelect
                options={[{ value: ALL_SCOPES, label: 'Mọi hình thức' }, ...OT_COMPENSATION_OPTIONS]}
                value={compensation ?? ALL_SCOPES}
                onChange={(next) => update({ comp: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo hình thức (trả lương / nghỉ bù)"
                title="Lọc theo hình thức (trả lương / nghỉ bù)"
              />
            </div>
            <div className="w-40 shrink-0 xl:w-44">
              <CustomSelect
                options={[{ value: ALL_SCOPES, label: 'Mọi cách đăng ký' }, ...OT_MODE_OPTIONS]}
                value={mode ?? ALL_SCOPES}
                onChange={(next) => update({ mode: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo cách đăng ký"
                title="Lọc theo cách đăng ký"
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
            <div className="w-32 shrink-0" title="Làm thêm từ ngày">
              <DatePicker value={fromDate ?? ''} onChange={(v) => update({ from: v || null, page: null })} placeholder="Từ ngày" size="sm" maxDate={toDate} />
            </div>
            <div className="w-32 shrink-0" title="Làm thêm đến ngày">
              <DatePicker value={toDate ?? ''} onChange={(v) => update({ to: v || null, page: null })} placeholder="Đến ngày" size="sm" minDate={fromDate} />
            </div>
            {hasChipFilter && (
              <InlineFilterChips onClearAll={clearChips} className="min-w-[96px]">
                {status && <FilterChip label={`Trạng thái: ${REQUEST_STATUS_LABELS[status as TaRequestStatus] ?? status}`} onRemove={() => update({ status: null, page: null })} />}
                {compensation && <FilterChip label={`Hình thức: ${OT_COMPENSATION_LABELS[compensation as TaOtCompensation] ?? compensation}`} onRemove={() => update({ comp: null, page: null })} />}
                {mode && <FilterChip label={OT_MODE_LABELS[mode as TaOtMode] ?? mode} onRemove={() => update({ mode: null, page: null })} />}
                {employeeId && (
                  <FilterChip
                    label={`Nhân viên: ${filterEmployee ? `${filterEmployee.fullName} (${filterEmployee.employeeCode})` : 'đã chọn'}`}
                    onRemove={() => update({ emp: null, page: null })}
                  />
                )}
                {(fromDate || toDate) && (
                  <FilterChip
                    label={fromDate && toDate ? `Làm thêm ${formatDateVi(fromDate)} → ${formatDateVi(toDate)}` : fromDate ? `Làm thêm từ ${formatDateVi(fromDate)}` : `Làm thêm đến ${formatDateVi(toDate)}`}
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
        emptyIcon={<Clock className="h-6 w-6" />}
        emptyTitle={hasFilter ? 'Không có đơn làm thêm giờ khớp bộ lọc' : 'Chưa có đơn làm thêm giờ nào'}
        emptyDescription={hasFilter ? 'Thử từ khoá khác hoặc bỏ bớt bộ lọc.' : 'Đơn làm thêm giờ nhân viên tự lập hoặc do HR lập thay sẽ hiện ở đây.'}
        emptyAction={
          hasFilter ? (
            <Button size="sm" variant="outline" onClick={() => update({ status: null, mode: null, comp: null, emp: null, from: null, to: null, q: null, page: null })}>
              Xoá tìm kiếm và bộ lọc
            </Button>
          ) : (
            <Can permission={TA_OT_REQUEST_CREATE_PERMISSION}>
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" /> Lập đơn làm thêm giờ
              </Button>
            </Can>
          )
        }
      />

      <OtRequestFormDrawer isOpen={createOpen} onClose={() => setCreateOpen(false)} scope="hr" />
      <OtRequestDetailDrawer requestId={openId} onClose={() => update({ open: null })} scope="hr" />
    </PageContainer>
  );
};
