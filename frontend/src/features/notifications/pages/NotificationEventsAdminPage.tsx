import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BellRing, ListChecks, ScrollText } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useHasPermission } from '@/hooks/usePermission';
import { cn } from '@/lib/utils';
import { channelsLabel, getSeverityMeta, moduleLabel } from '../helpers';
import { useNotificationEvents } from '../hooks';
import { NOTIFICATION_PERMISSIONS, type NotificationEventDefinitionDto } from '../types';
import { SeverityBadge } from '../components/NotificationUi';
import { NotificationEventDrawer } from '../components/NotificationEventDrawer';
import { NotificationDeliveryLog } from '../components/NotificationDeliveryLog';

type AdminTab = 'events' | 'log';
const ADMIN_TABS: {
  key: AdminTab;
  label: string;
  short: string;
  icon: React.ElementType;
}[] = [
  {
    key: 'events',
    label: 'Danh mục sự kiện',
    short: 'Sự kiện',
    icon: ListChecks,
  },
  { key: 'log', label: 'Nhật ký gửi', short: 'Nhật ký', icon: ScrollText },
];
/**
 * SCR-SYS-NTF — quản trị thông báo (system.notification.manage): tab "Danh mục sự kiện" (bật / tắt, kênh mặc định, nội dung, leo thang)
 * và tab "Nhật ký gửi" (từng lượt gửi theo người nhận × kênh). Tab giữ trên URL `?tab=log`; nút chọn tab nằm ở cụm actions của header.
 */
export const NotificationEventsAdminPage: React.FC = () => {
  const canEdit = useHasPermission(NOTIFICATION_PERMISSIONS.manage);
  const [params, setParams] = useSearchParams();
  const tab: AdminTab = params.get('tab') === 'log' ? 'log' : 'events';
  const switchTab = (next: AdminTab) => {
    if (next === tab) return;
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        // Bộ lọc của tab Nhật ký giữ nguyên trên URL khi chuyển tab (Rule 50 DO #6).
        if (next === 'log') p.set('tab', 'log');
        else p.delete('tab');
        return p;
      },
      { replace: true }
    );
  };
  const q = useNotificationEvents();
  const [openCode, setOpenCode] = useState<string | null>(null);
  const rows = useMemo(() => [...(q.data ?? [])].sort((a, b) => a.module.localeCompare(b.module) || a.code.localeCompare(b.code)), [q.data]);
  const current = openCode ? (rows.find((r) => r.code === openCode) ?? null) : null;

  const columns: Column<NotificationEventDefinitionDto>[] = [
    {
      key: 'code',
      header: 'Mã',
      stickyLeft: true,
      minWidth: '130px',
      accessorFn: (e) => e.code,
      render: (e) => <span className="font-mono text-[13px] font-medium">{e.code}</span>,
    },
    {
      key: 'name',
      header: 'Sự kiện',
      minWidth: '260px',
      accessorFn: (e) => e.name,
      render: (e) => (
        <div className="min-w-0 leading-tight">
          <div className="text-[13px] truncate" title={e.name}>
            {e.name}
          </div>
          <div className="text-[11px] text-slate-500 truncate" title={e.titleTemplate}>
            {e.titleTemplate}
          </div>
        </div>
      ),
    },
    {
      key: 'module',
      header: 'Module',
      width: '110px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (e) => moduleLabel(e.module),
    },
    {
      key: 'severity',
      header: 'Mức độ',
      width: '120px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (e) => getSeverityMeta(e.severity).label,
      render: (e) => <SeverityBadge severity={e.severity} />,
    },
    {
      key: 'mandatory',
      header: 'Bắt buộc',
      width: '100px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (e) => (e.isMandatory ? 'Bắt buộc' : 'Tùy chọn'),
      render: (e) => (
        <span className={e.isMandatory ? 'text-[13px] font-medium text-slate-800 dark:text-slate-100' : 'text-[13px] text-slate-400'}>
          {e.isMandatory ? 'Bắt buộc' : 'Tùy chọn'}
        </span>
      ),
    },
    {
      key: 'channels',
      header: 'Kênh mặc định',
      minWidth: '180px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (e) => channelsLabel(e.defaultChannels),
    },
    {
      key: 'escalate',
      header: 'Leo thang (phút)',
      width: '130px',
      align: 'right',
      filterType: 'number',
      accessorFn: (e) => e.escalateAfterMinutes ?? null,
      render: (e) => <span className="tabular-nums text-[13px]">{e.escalateAfterMinutes ?? '—'}</span>,
    },
    {
      key: 'sent7',
      header: 'Gửi 7 ngày',
      width: '110px',
      align: 'right',
      filterType: 'number',
      accessorFn: (e) => e.sentLast7Days,
      render: (e) => <span className="tabular-nums text-[13px]">{e.sentLast7Days.toLocaleString('vi-VN')}</span>,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '120px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (e) => (e.isActive ? 'Đang bật' : 'Đã tắt'),
      render: (e) => <StatusBadge status={e.isActive ? 'Active' : 'Inactive'} label={e.isActive ? 'Đang bật' : 'Đã tắt'} size="sm" />,
    },
  ];

  const tabs = (
    <div role="tablist" aria-label="Quản trị thông báo" className="inline-flex h-[26px] shrink-0 rounded-md border border-slate-200 dark:border-slate-700 p-0.5">
      {ADMIN_TABS.map((t) => {
        const selected = t.key === tab;
        const Icon = t.icon;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={selected}
            title={t.label}
            onClick={() => switchTab(t.key)}
            className={cn(
              'px-2.5 rounded text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
              selected ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            )}
          >
            <Icon className="w-3.5 h-3.5" />
            <span className="sm:hidden">{t.short}</span>
            <span className="hidden sm:inline">{t.label}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <PageContainer
      compact
      title="Sự kiện thông báo"
      subtitle="Danh mục sự kiện sinh thông báo (bật / tắt, kênh mặc định, nội dung, leo thang khi chưa đọc) và nhật ký từng lượt gửi."
      breadcrumbs={[{ label: 'Quản trị hệ thống' }, { label: 'Sự kiện thông báo' }]}
      headerMeta={
        tab === 'events' && q.data ? <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">{q.data.length} sự kiện</span> : undefined
      }
      actions={tabs}
    >
      {tab === 'log' ? (
        <NotificationDeliveryLog />
      ) : (
        <DataGrid<NotificationEventDefinitionDto>
          gridStorageKey="system_notification_events"
          columns={columns}
          data={rows}
          rowKey={(e) => e.code}
          isLoading={q.isLoading}
          isError={q.isError}
          error={q.error}
          onRetry={() => void q.refetch()}
          errorTitle="Không tải được danh mục sự kiện thông báo"
          pageSize={50}
          defaultRowHeight="normal"
          onRowClick={(e) => setOpenCode(e.code)}
          activeRowKey={openCode}
          rowHighlight={(e) => (!e.isActive ? { className: 'opacity-60' } : null)}
          emptyIcon={<BellRing className="w-6 h-6" />}
          emptyTitle="Chưa có sự kiện thông báo"
          emptyDescription="Danh mục sự kiện được khởi tạo cùng dữ liệu nền (NTF-CRM-01…). Kiểm tra migration / seed của FND-NTF."
        />
      )}
      <NotificationEventDrawer
        isOpen={openCode !== null}
        event={current}
        canEdit={canEdit}
        onClose={() => setOpenCode(null)}
        onReload={async () => {
          const res = await q.refetch();
          return res.data?.find((e) => e.code === openCode);
        }}
      />
    </PageContainer>
  );
};
