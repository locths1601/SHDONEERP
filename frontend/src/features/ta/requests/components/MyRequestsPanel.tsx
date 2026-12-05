import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Briefcase, CalendarOff, Clock, Clock4, FileClock, FileText, RefreshCw } from 'lucide-react';
import { Button, CustomSelect, DataGrid } from '@/components/common';
import { ALL_SCOPES } from '../../shared';
import { LISTED_REQUEST_TYPES, LISTED_REQUEST_TYPE_OPTIONS, REQUEST_STATUS_OPTIONS, REQUEST_TYPE_LABELS } from '../constants';
import { useMyRequests } from '../hooks/useTaRequests';
import type { TaListedRequestType } from '../types';
import { readMyExplanationPrefill } from '../utils/explanation';
import { ExplanationDetailDrawer } from './ExplanationDetailDrawer';
import { ExplanationFormDrawer } from './ExplanationFormDrawer';
import { LateEarlyRequestDetailDrawer } from './LateEarlyRequestDetailDrawer';
import { LateEarlyRequestFormDrawer } from './LateEarlyRequestFormDrawer';
import { LeaveRequestDetailDrawer } from './LeaveRequestDetailDrawer';
import { LeaveRequestFormDrawer } from './LeaveRequestFormDrawer';
import { MissionRequestDetailDrawer } from './MissionRequestDetailDrawer';
import { MissionRequestFormDrawer } from './MissionRequestFormDrawer';
import { myRequestColumns } from './missionColumns';
import { OtRequestDetailDrawer } from './OtRequestDetailDrawer';
import { OtRequestFormDrawer } from './OtRequestFormDrawer';

const COLUMNS = myRequestColumns();

const asListedType = (value: string | null): TaListedRequestType | undefined =>
  LISTED_REQUEST_TYPES.find((t) => t === value);

/**
 * "Đơn của tôi": đơn nghỉ, công tác, làm thêm giờ, giải trình công và vào trễ / ra sớm của chính người đăng nhập trong MỘT danh sách
 * (lọc theo loại đơn, trạng thái) + tạo đơn + xem / gửi / hủy. Tự chứa (lưới, form, chi tiết) để đặt được làm một tab của màn
 * "Công của tôi" (T07) — trạng thái lọc và đơn đang mở nằm trên URL với tiền tố `lr`. `lrExplain=<ngày>&lrMissing=<In|Out|Both>`
 * mở sẵn form giải trình cho ngày đó (liên kết `ExplainDayLink` từ một ngày thiếu chấm công).
 */
export const MyRequestsPanel: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const requestType = asListedType(params.get('lrType'));
  const status = params.get('lrStatus') || undefined;
  const pageNumber = Math.max(1, Number(params.get('lrPage')) || 1);
  const pageSize = Number(params.get('lrSize')) || 20;
  const openId = params.get('lrOpen');
  // Liên kết cũ chỉ có `lrOpen` (trước khi có đơn công tác) là đơn nghỉ.
  const openType: TaListedRequestType = asListedType(params.get('lrOpenType')) ?? 'Leave';
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const query = useMemo(() => ({ requestType, status, pageNumber, pageSize }), [requestType, status, pageNumber, pageSize]);
  const { data, isLoading, isFetching, isError, error, refetch } = useMyRequests(query);
  const [createType, setCreateType] = useState<TaListedRequestType | null>(null);
  const explainPrefill = readMyExplanationPrefill(params);
  const closeCreate = () => {
    setCreateType(null);
    if (explainPrefill) update({ lrExplain: null, lrMissing: null });
  };

  const hasFilter = Boolean(requestType || status);
  const closeDetail = () => update({ lrOpen: null, lrOpenType: null });

  const createLeave = (
    <Button size="sm" className="shrink-0" onClick={() => setCreateType('Leave')} title="Tạo đơn nghỉ" aria-label="Tạo đơn nghỉ">
      <CalendarOff className="h-4 w-4 sm:mr-1.5" />
      <span className="hidden sm:inline">Tạo đơn nghỉ</span>
    </Button>
  );
  const createMission = (
    <Button size="sm" className="shrink-0" onClick={() => setCreateType('Mission')} title="Tạo đơn công tác" aria-label="Tạo đơn công tác">
      <Briefcase className="h-4 w-4 sm:mr-1.5" />
      <span className="hidden sm:inline">Tạo đơn công tác</span>
    </Button>
  );

  const createOt = (
    <Button size="sm" className="shrink-0" onClick={() => setCreateType('Ot')} title="Tạo đơn làm thêm giờ" aria-label="Tạo đơn làm thêm giờ">
      <Clock className="h-4 w-4 sm:mr-1.5" />
      <span className="hidden sm:inline">Tạo đơn OT</span>
    </Button>
  );

  // Nhãn hiện từ `lg`: bốn nút tạo đơn cùng hàng với hai ô lọc vẫn vừa một hàng ở 900px.
  const createExplanation = (
    <Button size="sm" className="shrink-0" onClick={() => setCreateType('Explanation')} title="Tạo đơn giải trình công" aria-label="Tạo đơn giải trình công">
      <FileClock className="h-4 w-4 lg:mr-1.5" />
      <span className="hidden lg:inline">Giải trình công</span>
    </Button>
  );

  // Nhãn chỉ hiện từ `xl`: năm nút tạo đơn cùng hai ô lọc vẫn vừa một hàng ở 900px và 1280px.
  const createLateEarly = (
    <Button size="sm" className="shrink-0" onClick={() => setCreateType('LateEarly')} title="Tạo đơn vào trễ / ra sớm" aria-label="Tạo đơn vào trễ / ra sớm">
      <Clock4 className="h-4 w-4 xl:mr-1.5" />
      <span className="hidden xl:inline">Vào trễ / ra sớm</span>
    </Button>
  );

  return (
    <>
      <DataGrid
        columns={COLUMNS}
        data={data?.items ?? []}
        rowKey={(r) => `${r.requestType}-${r.id}`}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được đơn của bạn"
        density="compact"
        stickyHeader
        gridStorageKey="ta-my-requests"
        hideToolbarSearch
        onRowClick={(r) => update({ lrOpen: r.id, lrOpenType: r.requestType })}
        activeRowKey={openId ? `${openType}-${openId}` : null}
        page={pageNumber}
        pageSize={pageSize}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages}
        onPageChange={(p) => update({ lrPage: p > 1 ? String(p) : null })}
        onPageSizeChange={(s) => update({ lrSize: String(s), lrPage: null })}
        toolbarExtraLeft={
          <>
            <div className="w-36 shrink-0 sm:w-44">
              <CustomSelect
                options={[{ value: ALL_SCOPES, label: 'Mọi loại đơn' }, ...LISTED_REQUEST_TYPE_OPTIONS]}
                value={requestType ?? ALL_SCOPES}
                onChange={(next) => update({ lrType: next && next !== ALL_SCOPES ? next : null, lrPage: null })}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo loại đơn"
                title="Lọc theo loại đơn"
              />
            </div>
            <div className="w-36 shrink-0 sm:w-44">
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
          </>
        }
        toolbarExtraRight={
          <>
            <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới danh sách đơn" aria-label="Làm mới danh sách đơn" onClick={() => refetch()}>
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            </Button>
            {createLeave}
            {createMission}
            {createOt}
            {createExplanation}
            {createLateEarly}
          </>
        }
        emptyIcon={<FileText className="h-6 w-6" />}
        emptyTitle={
          hasFilter
            ? `Không có ${requestType ? REQUEST_TYPE_LABELS[requestType].toLowerCase() : 'đơn'} nào${status ? ' ở trạng thái này' : ''}`
            : 'Bạn chưa có đơn nào'
        }
        emptyDescription={
          hasFilter
            ? 'Chọn loại đơn hoặc trạng thái khác để xem các đơn còn lại.'
            : 'Tạo đơn nghỉ, công tác, làm thêm giờ, vào trễ / ra sớm hoặc giải trình ngày thiếu chấm công để gửi quản lý trực tiếp duyệt.'
        }
        emptyAction={
          hasFilter ? (
            <Button size="sm" variant="outline" onClick={() => update({ lrType: null, lrStatus: null, lrPage: null })}>
              Xem mọi đơn
            </Button>
          ) : (
            <div className="flex flex-wrap items-center justify-center gap-2">
              {createLeave}
              {createMission}
              {createOt}
              {createExplanation}
              {createLateEarly}
            </div>
          )
        }
      />

      <LeaveRequestFormDrawer isOpen={createType === 'Leave'} onClose={() => setCreateType(null)} scope="me" />
      <MissionRequestFormDrawer isOpen={createType === 'Mission'} onClose={() => setCreateType(null)} scope="me" />
      <LeaveRequestDetailDrawer requestId={openType === 'Leave' ? openId : null} onClose={closeDetail} scope="me" />
      <MissionRequestDetailDrawer requestId={openType === 'Mission' ? openId : null} onClose={closeDetail} scope="me" />
      <OtRequestFormDrawer isOpen={createType === 'Ot'} onClose={() => setCreateType(null)} scope="me" />
      <OtRequestDetailDrawer requestId={openType === 'Ot' ? openId : null} onClose={closeDetail} scope="me" />
      <ExplanationFormDrawer isOpen={createType === 'Explanation' || Boolean(explainPrefill)} onClose={closeCreate} scope="me" prefill={explainPrefill} />
      <ExplanationDetailDrawer requestId={openType === 'Explanation' ? openId : null} onClose={closeDetail} scope="me" />
      <LateEarlyRequestFormDrawer isOpen={createType === 'LateEarly'} onClose={() => setCreateType(null)} scope="me" />
      <LateEarlyRequestDetailDrawer requestId={openType === 'LateEarly' ? openId : null} onClose={closeDetail} scope="me" />
    </>
  );
};
