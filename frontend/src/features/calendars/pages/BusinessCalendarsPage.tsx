import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarClock, Plus } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { Can } from '@/components/common/Can';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useHasPermission } from '@/hooks/usePermission';
import { timeZoneMeta } from '../helpers';
import { useBusinessCalendars } from '../hooks';
import { CALENDAR_PERMISSIONS, type BusinessCalendarListItemDto } from '../types';
import { CalendarDrawer } from '../components/CalendarDrawer';

/**
 * SCR-SYS-CAL — "Lịch làm việc": danh sách lịch (mặc định, giờ theo tuần, số ngày nghỉ, số phạm vi gán).
 * Đọc: mọi người dùng đăng nhập; tạo / sửa: system.calendar.manage. Lịch đang mở giữ trên URL (?id=).
 */
export const BusinessCalendarsPage: React.FC = () => {
  const canEdit = useHasPermission(CALENDAR_PERMISSIONS.manage);
  const q = useBusinessCalendars();
  const [params, setParams] = useSearchParams();
  const openId = params.get('id');
  const [creating, setCreating] = useState(false);

  const setOpen = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('id', id);
    else next.delete('id');
    setParams(next, { replace: true });
  };

  const rows = [...(q.data ?? [])].sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.code.localeCompare(b.code));

  const columns: Column<BusinessCalendarListItemDto>[] = [
    {
      key: 'code',
      header: 'Mã',
      stickyLeft: true,
      minWidth: '150px',
      accessorFn: (c) => c.code,
      render: (c) => (
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <span className="font-mono text-[13px] font-medium truncate">{c.code}</span>
          {c.isDefault && <StatusBadge status="Default" label="Mặc định" tone="info" size="sm" />}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Tên lịch',
      minWidth: '220px',
      accessorFn: (c) => c.name,
      render: (c) => (
        <div className="min-w-0 leading-tight">
          <div className="text-[13px] truncate" title={c.name}>
            {c.name}
          </div>
          <div className="text-[11px] text-slate-500 truncate">{c.legalEntityName || 'Dùng chung toàn tập đoàn'}</div>
        </div>
      ),
    },
    {
      key: 'tz',
      header: 'Múi giờ',
      width: '110px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (c) => timeZoneMeta(c.timeZoneId)?.short ?? c.timeZoneId,
      render: (c) => (
        <span className="text-[13px] tabular-nums" title={timeZoneMeta(c.timeZoneId)?.label ?? c.timeZoneId}>
          {timeZoneMeta(c.timeZoneId)?.short ?? c.timeZoneId}
        </span>
      ),
    },
    {
      key: 'weekly',
      header: 'Giờ làm việc trong tuần',
      minWidth: '240px',
      accessorFn: (c) => c.weeklySummary ?? '',
      render: (c) => (
        <span className="text-[13px] truncate block" title={c.weeklySummary ?? ''}>
          {c.weeklySummary || '—'}
        </span>
      ),
    },
    {
      key: 'holidays',
      header: 'Ngày nghỉ',
      width: '100px',
      align: 'right',
      filterType: 'number',
      accessorFn: (c) => c.holidayCount,
      render: (c) => <span className="tabular-nums text-[13px]">{c.holidayCount}</span>,
    },
    {
      key: 'assignments',
      header: 'Phạm vi gán',
      width: '110px',
      align: 'right',
      filterType: 'number',
      accessorFn: (c) => c.assignmentCount,
      render: (c) => <span className="tabular-nums text-[13px]">{c.assignmentCount}</span>,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '120px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (c) => (c.isActive ? 'Đang dùng' : 'Ngừng dùng'),
      render: (c) => <StatusBadge status={c.isActive ? 'Active' : 'Inactive'} label={c.isActive ? 'Đang dùng' : 'Ngừng dùng'} size="sm" />,
    },
  ];

  const createBtn = (
    <Can permission={CALENDAR_PERMISSIONS.manage}>
      <Button size="sm" icon={Plus} onClick={() => setCreating(true)} title="Thêm lịch làm việc" aria-label="Thêm lịch làm việc">
        <span className="hidden sm:inline">Thêm lịch</span>
      </Button>
    </Can>
  );

  return (
    <PageContainer
      compact
      title="Lịch làm việc"
      subtitle="Giờ làm theo thứ, ngày nghỉ theo năm và phạm vi áp dụng (pháp nhân / khối / chi nhánh) — dùng để tính hạn SLA theo giờ làm việc."
      breadcrumbs={[{ label: 'Quản trị hệ thống' }, { label: 'Lịch làm việc' }]}
      headerMeta={q.data ? <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">{q.data.length} lịch</span> : undefined}
    >
      <DataGrid<BusinessCalendarListItemDto>
        gridStorageKey="system_business_calendars"
        columns={columns}
        data={rows}
        rowKey={(c) => c.id}
        isLoading={q.isLoading}
        isError={q.isError}
        error={q.error}
        onRetry={() => void q.refetch()}
        errorTitle="Không tải được danh sách lịch làm việc"
        pageSize={50}
        defaultRowHeight="normal"
        onRowClick={(c) => setOpen(c.id)}
        activeRowKey={openId}
        toolbarExtraRight={createBtn}
        rowHighlight={(c) => (!c.isActive ? { className: 'opacity-60' } : null)}
        emptyIcon={<CalendarClock className="w-6 h-6" />}
        emptyTitle="Chưa có lịch làm việc"
        emptyDescription="Tạo lịch (vd. 08:00–18:00 Thứ hai – Thứ bảy, nghỉ lễ Việt Nam) và đặt làm mặc định để hệ thống tính hạn SLA."
        emptyAction={
          canEdit ? (
            <Button size="sm" icon={Plus} onClick={() => setCreating(true)}>
              Thêm lịch
            </Button>
          ) : undefined
        }
      />
      <CalendarDrawer
        isOpen={creating || Boolean(openId)}
        calendarId={creating ? null : openId}
        canEdit={canEdit}
        onClose={() => {
          setCreating(false);
          setOpen(null);
        }}
        onCreated={(id) => {
          setCreating(false);
          setOpen(id);
        }}
      />
    </PageContainer>
  );
};
