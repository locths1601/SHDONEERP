import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarOff, Plus, RefreshCw } from 'lucide-react';
import { Button, CustomSelect, DataGrid } from '@/components/common';
import { ALL_SCOPES } from '../../shared';
import { REQUEST_STATUS_OPTIONS } from '../constants';
import { useMyLeaveRequests } from '../hooks/useTaRequests';
import { LeaveRequestDetailDrawer } from './LeaveRequestDetailDrawer';
import { LeaveRequestFormDrawer } from './LeaveRequestFormDrawer';
import { leaveRequestColumns } from './leaveColumns';

const COLUMNS = leaveRequestColumns({ withEmployee: false });

/**
 * "Đơn nghỉ của tôi": danh sách đơn của chính người đăng nhập + tạo đơn + xem / gửi / hủy. Tự chứa (lưới, form, chi tiết)
 * để đặt được làm một tab của màn "Công của tôi" (T07) — trạng thái lọc và đơn đang mở nằm trên URL với tiền tố `lr`.
 */
export const MyLeaveRequestsPanel: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const status = params.get('lrStatus') || undefined;
  const pageNumber = Math.max(1, Number(params.get('lrPage')) || 1);
  const pageSize = Number(params.get('lrSize')) || 20;
  const openId = params.get('lrOpen');
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const query = useMemo(() => ({ status, pageNumber, pageSize }), [status, pageNumber, pageSize]);
  const { data, isLoading, isFetching, isError, error, refetch } = useMyLeaveRequests(query);
  const [createOpen, setCreateOpen] = useState(false);

  const createButton = (
    <Button size="sm" className="shrink-0" onClick={() => setCreateOpen(true)} title="Tạo đơn nghỉ" aria-label="Tạo đơn nghỉ">
      <Plus className="h-4 w-4 sm:mr-1.5" />
      <span className="hidden sm:inline">Tạo đơn nghỉ</span>
    </Button>
  );

  return (
    <>
      <DataGrid
        columns={COLUMNS}
        data={data?.items ?? []}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được đơn nghỉ của bạn"
        density="compact"
        stickyHeader
        gridStorageKey="ta-my-leave-requests"
        hideToolbarSearch
        onRowClick={(r) => update({ lrOpen: r.id })}
        activeRowKey={openId}
        page={pageNumber}
        pageSize={pageSize}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages}
        onPageChange={(p) => update({ lrPage: p > 1 ? String(p) : null })}
        onPageSizeChange={(s) => update({ lrSize: String(s), lrPage: null })}
        toolbarExtraLeft={
          <div className="w-40 shrink-0 sm:w-48">
            <CustomSelect
              options={[{ value: ALL_SCOPES, label: 'Mọi trạng thái' }, ...REQUEST_STATUS_OPTIONS]}
              value={status ?? ALL_SCOPES}
              onChange={(next) => update({ lrStatus: next && next !== ALL_SCOPES ? next : null, lrPage: null })}
              isClearable={false}
              size="sm"
              ariaLabel="Lọc theo trạng thái đơn"
              title="Lọc theo trạng thái đơn"
            />
          </div>
        }
        toolbarExtraRight={
          <>
            <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới đơn nghỉ" aria-label="Làm mới đơn nghỉ" onClick={() => refetch()}>
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            </Button>
            {createButton}
          </>
        }
        emptyIcon={<CalendarOff className="h-6 w-6" />}
        emptyTitle={status ? 'Không có đơn nghỉ ở trạng thái này' : 'Bạn chưa có đơn nghỉ nào'}
        emptyDescription={status ? 'Chọn trạng thái khác để xem các đơn còn lại.' : 'Tạo đơn nghỉ để gửi quản lý trực tiếp duyệt.'}
        emptyAction={
          status ? (
            <Button size="sm" variant="outline" onClick={() => update({ lrStatus: null, lrPage: null })}>
              Xem mọi trạng thái
            </Button>
          ) : (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Tạo đơn nghỉ
            </Button>
          )
        }
      />

      <LeaveRequestFormDrawer isOpen={createOpen} onClose={() => setCreateOpen(false)} scope="me" />
      <LeaveRequestDetailDrawer requestId={openId} onClose={() => update({ lrOpen: null })} scope="me" />
    </>
  );
};
