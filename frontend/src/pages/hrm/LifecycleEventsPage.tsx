import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ColumnPicker, HrmDataTable, useGridColumns } from './components/columns';
import { EVENT_COLUMNS as COLS } from './components/hrmGridColumns';
import {
  Eye,
  History,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';

import { PageContainer, Button, CustomSelect, EmptyState, SearchInput, StatusBadge } from '../../components/common';
import { employeeService } from '../../services/employeeService';
import { employeeProfilePath } from '@/features/hrm-profile/api';
import { hrmEventLabel } from '@/lib/hrmLabels';
import { QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { useLegalEntityLookup } from '@/features/hrm-shared/useLegalEntityLookup';
import { useUrlState } from '@/hooks/useUrlState';

const EVENT_FILTER_CODES = [
  'HIRED', 'CONTRACT_SIGNED', 'CONTRACT_AMENDED', 'COMPENSATION_CHANGED', 'CONFIRM_PROBATION', 'RENEW_CONTRACT', 'TRANSFER',
  'PROMOTE', 'CHANGE_MANAGER', 'CHANGE_COMPENSATION', 'ACTION_REVERTED', 'ACTION_CORRECTED', 'EMPLOYMENT_TERMINATED',
];

const normalizeVi = (s?: string | null) =>
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

export const LifecycleEventsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useUrlState('q');
  const [legalEntityId, setLegalEntityId] = useUrlState('le');
  const [eventCode, setEventCode] = useUrlState('event');

  // Load Legal Entities for Filter
  const { data: legalEntities = [] } = useLegalEntityLookup();

  // Query Enterprise Lifecycle Events
  const { data: events = [], isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['hrm-enterprise-events', legalEntityId, eventCode],
    queryFn: () =>
      employeeService.getLifecycleEvents({
        legalEntityId: legalEntityId || undefined,
        eventCode: eventCode || undefined,
      }),
  });

  const filteredEvents = useMemo(() => {
    const q = normalizeVi(searchTerm.trim());
    if (!q) return events;
    return events.filter((ev) =>
      normalizeVi(`${ev.employeeFullName} ${ev.employeeCode} ${ev.decisionNumber ?? ''} ${ev.reason ?? ''} ${ev.actionSummary ?? ''} ${hrmEventLabel(ev.eventCode)}`).includes(q)
    );
  }, [events, searchTerm]);

  const hasFilters = Boolean(searchTerm || legalEntityId || eventCode);
  const resetFilters = () => {
    setSearchTerm('');
    setLegalEntityId('');
    setEventCode('');
  };

  const getEventBadge = (code: string) => {
    const tone =
      ['HIRED', 'REHIRED', 'CONFIRM_PROBATION', 'PROBATION_PASSED'].includes(code) ? 'success'
      : ['TERMINATED', 'EMPLOYMENT_TERMINATED', 'TERMINATE', 'CONTRACT_CANCELLED'].includes(code) ? 'danger'
      : ['ACTION_REVERTED', 'ACTION_CORRECTED'].includes(code) ? 'warning'
      : code.startsWith('CONTRACT_') || code === 'RENEW_CONTRACT' ? 'info'
      : 'neutral';
    return <StatusBadge status={code} label={hrmEventLabel(code)} tone={tone} size="sm" />;
  };

  const grid = useGridColumns('shd.hrm.events.columns.v2', COLS);
  const showGrid = !isLoading && !isError && filteredEvents.length > 0;

  const toolbarLeft = (
    <>
      <div className="w-48 shrink-0 xl:w-64">
        <SearchInput
          placeholder="Họ tên, mã NV, số QĐ, lý do…"
          value={searchTerm}
          onChange={setSearchTerm}
          onClear={() => setSearchTerm('')}
          className="bg-slate-50/70 dark:bg-slate-800/50"
        />
      </div>

      <div className="w-44 shrink-0 xl:w-56">
        <CustomSelect
          size="sm"
          value={legalEntityId}
          onChange={(v) => setLegalEntityId(v)}
          placeholder="Tất cả pháp nhân"
          ariaLabel="Lọc theo pháp nhân"
          options={[
            { value: '', label: 'Tất cả pháp nhân' },
            ...legalEntities.map((le) => ({ value: le.id, label: le.name })),
          ]}
        />
      </div>

      <div className="w-48 shrink-0 xl:w-60">
        <CustomSelect
          size="sm"
          value={eventCode}
          onChange={(v) => setEventCode(v)}
          placeholder="Mọi loại sự kiện"
          ariaLabel="Lọc theo loại sự kiện"
          options={[
            { value: '', label: 'Mọi loại sự kiện' },
            ...EVENT_FILTER_CODES.map((code) => ({ value: code, label: hrmEventLabel(code) })),
          ]}
        />
      </div>
    </>
  );

  const toolbarRight = (
    <div className="flex shrink-0 items-center gap-1 border-l border-slate-100 pl-2 dark:border-slate-800">
      {hasFilters && (
        <Button
          variant="ghost"
          size="sm"
          onClick={resetFilters}
          title="Xóa toàn bộ bộ lọc"
          aria-label="Xóa toàn bộ bộ lọc"
          className="shrink-0 gap-1 px-2 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Xóa lọc</span>
        </Button>
      )}
      <ColumnPicker columns={COLS} state={grid} />
      <Button
        variant="ghost"
        size="icon"
        onClick={() => refetch()}
        disabled={isFetching}
        className="h-[26px] w-[26px] text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        title="Làm mới dữ liệu"
        aria-label="Làm mới dữ liệu"
      >
        <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
      </Button>
    </div>
  );

  return (
    <PageContainer
      compact
      title="Nhật ký biến động"
      subtitle="Nhật ký bất biến ghi nhận toàn bộ diễn biến quá trình công tác: Tiếp nhận, Bổ nhiệm, Ký hợp đồng, Điều chỉnh lương và Nghỉ việc."
      headerMeta={<span className="whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400">{filteredEvents.length.toLocaleString('vi-VN')} sự kiện</span>}
      breadcrumbs={[
        { label: 'Trang chủ', href: '/' },
        { label: 'Nhân sự (HRM)', href: '/hrm' },
        { label: 'Nhật ký biến động' },
      ]}
    >
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {/* Thanh công cụ phẳng gắn liền đầu bảng (Phương án A — Quy tắc 2 Hàng) */}
        {/* Quy tắc 2 hàng: khi có lưới, bộ lọc nằm trong toolbar của lưới (toolbarExtraLeft/Right) để không sinh hàng icon thứ 3;
            đang tải / lỗi / trống thì hiện thanh riêng. */}
        {!showGrid && (
          <div
            role="toolbar"
            aria-label="Bộ lọc nhật ký biến động"
            className="flex min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 py-2 short:py-1.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none py-0.5">{toolbarLeft}</div>
            {toolbarRight}
          </div>
        )}

        {/* Table of Events */}
        <div>
          {isLoading ? (
            <TableSkeleton />
          ) : isError ? (
            <QueryErrorState error={error} onRetry={() => refetch()} />
          ) : filteredEvents.length === 0 ? (
            <EmptyState
              icon={<History className="h-6 w-6" />}
              title={hasFilters ? 'Không tìm thấy sự kiện phù hợp' : 'Chưa có sự kiện biến động nào'}
              description={
                hasFilters
                  ? 'Không có sự kiện nào khớp với từ khóa hoặc bộ lọc đang chọn.'
                  : 'Mọi thay đổi về tiếp nhận, công tác, hợp đồng, lương và nghỉ việc sẽ được lưu vết tại đây.'
              }
              action={hasFilters ? <Button variant="outline" size="sm" onClick={resetFilters}>Xóa bộ lọc</Button> : undefined}
            />
          ) : (
            <HrmDataTable fit
              toolbarExtraLeft={toolbarLeft}
              toolbarExtraRight={toolbarRight}
              rows={filteredEvents} rowKey={(ev) => ev.id} columns={grid.visible}
              first={{ label: 'Loại sự kiện', sortKey: 'event', sortValue: (ev) => hrmEventLabel(ev.eventCode), render: (ev) => getEventBadge(ev.eventCode) }}
              onRowClick={(ev) => navigate(`${employeeProfilePath(ev.employeeId)}?tab=work`)}
              last={[{ label: 'Thao tác', align: 'right', render: (r) => (
                <span onClick={(e) => e.stopPropagation()}>
                  <Button variant="ghost" size="xs" className="gap-1 text-blue-700 hover:bg-blue-50 dark:text-sky-400 dark:hover:bg-slate-800"
                    onClick={() => navigate(`${employeeProfilePath(r.employeeId)}?tab=work`)}>
                    <Eye className="h-3.5 w-3.5" /><span>Hồ sơ</span>
                  </Button>
                </span>
              ) }]} />
          )}
        </div>
      </div>
    </PageContainer>
  );
};
