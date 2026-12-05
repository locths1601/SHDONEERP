import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileText, Plus } from 'lucide-react';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { useHasPermission } from '@/hooks/usePermission';
import { cn } from '@/lib/utils';
import { formatDateTimeVi, formatDateVi } from '@/features/crm/crmHelpers';
import { LegalEntitySelect } from '@/features/crm/components/CrmUi';
import { getNoticeStatusMeta, noticeGroupKey, shortHash, sortNotices } from '../helpers';
import { usePrivacyNotices } from '../hooks';
import { PRIVACY_PERMISSIONS, type PrivacyNoticeDto } from '../types';
import { NoticeStatusBadge } from './PrivacyUi';
import { NoticeDrawer, type NoticeDrawerTarget } from './NoticeDrawer';

const VIEWS = [
  { value: '', label: 'Tất cả' },
  { value: 'Draft', label: 'Nháp' },
  { value: 'Published', label: 'Đang hiệu lực' },
  { value: 'Retired', label: 'Đã thay thế' },
];

/** Tab "Thông báo bảo mật" — phiên bản theo mã + pháp nhân (privacy.consent.admin). */
export const NoticesTab: React.FC = () => {
  const canEdit = useHasPermission(PRIVACY_PERMISSIONS.admin);
  const [params, setParams] = useSearchParams();
  const status = params.get('ns') ?? '';
  const legalEntityId = params.get('nle') ?? '';
  const q = usePrivacyNotices({ legalEntityId: legalEntityId || null, status: status || null });
  const [drawer, setDrawer] = useState<{ open: boolean; target: NoticeDrawerTarget }>({ open: false, target: { kind: 'new' } });

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const rows = useMemo(() => sortNotices(q.data ?? []), [q.data]);
  // Giữ drawer theo bản mới nhất trong danh sách (sau khi lưu / xuất bản danh sách tải lại).
  const target: NoticeDrawerTarget =
    drawer.target.kind === 'notice'
      ? (() => {
          const id = drawer.target.notice.id;
          const listed = rows.find((n) => n.id === id);
          return { kind: 'notice', notice: listed && !q.isFetching ? listed : drawer.target.notice };
        })()
      : drawer.target;

  const columns: Column<PrivacyNoticeDto>[] = [
    {
      key: 'code',
      header: 'Mã',
      stickyLeft: true,
      minWidth: '170px',
      accessorFn: (n) => n.code,
      render: (n) => <span className="font-mono text-[13px] font-medium">{n.code}</span>,
    },
    {
      key: 'version',
      header: 'Phiên bản',
      width: '90px',
      align: 'right',
      accessorFn: (n) => n.versionNo,
      render: (n) => <span className="tabular-nums text-[13px]">v{n.versionNo}</span>,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '130px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (n) => getNoticeStatusMeta(n.status).label,
      render: (n) => <NoticeStatusBadge status={n.status} />,
    },
    {
      key: 'le',
      header: 'Pháp nhân',
      minWidth: '160px',
      groupable: true,
      accessorFn: (n) => n.legalEntityName ?? '',
      render: (n) => <span className="text-[13px] truncate block">{n.legalEntityName ?? '—'}</span>,
    },
    {
      key: 'title',
      header: 'Tiêu đề',
      minWidth: '220px',
      accessorFn: (n) => n.title,
      render: (n) => (
        <span className="text-[13px] truncate block" title={n.title}>
          {n.title}
        </span>
      ),
    },
    {
      key: 'brand',
      header: 'Thương hiệu',
      width: '110px',
      accessorFn: (n) => n.brandCode ?? '',
      render: (n) => (n.brandCode ? <span className="font-mono text-xs">{n.brandCode}</span> : <span className="text-[13px] text-slate-400">Mọi</span>),
    },
    {
      key: 'lang',
      header: 'Ngôn ngữ',
      width: '90px',
      accessorFn: (n) => n.language,
      render: (n) => <span className="font-mono text-xs uppercase">{n.language}</span>,
    },
    {
      key: 'effective',
      header: 'Hiệu lực từ',
      width: '110px',
      filterType: 'date',
      accessorFn: (n) => n.effectiveFrom ?? '',
      render: (n) => <span className="tabular-nums text-[13px]">{formatDateVi(n.effectiveFrom)}</span>,
    },
    {
      key: 'published',
      header: 'Xuất bản',
      minWidth: '180px',
      accessorFn: (n) => n.publishedAtUtc ?? '',
      render: (n) =>
        n.publishedAtUtc ? (
          <div className="leading-tight min-w-0">
            <div className="tabular-nums text-[13px]">{formatDateTimeVi(n.publishedAtUtc)}</div>
            {n.publishedByName && <div className="text-[11px] text-slate-500 truncate">{n.publishedByName}</div>}
          </div>
        ) : (
          <span className="text-[13px] text-slate-400">—</span>
        ),
    },
    {
      key: 'events',
      header: 'Sự kiện',
      width: '90px',
      align: 'right',
      accessorFn: (n) => n.eventCount,
      render: (n) => <span className="tabular-nums text-[13px]">{n.eventCount.toLocaleString('vi-VN')}</span>,
    },
    {
      key: 'hash',
      header: 'Mã băm',
      width: '120px',
      accessorFn: (n) => n.contentHash,
      render: (n) => (
        <span className="font-mono text-[11px] text-slate-500" title={n.contentHash}>
          {shortHash(n.contentHash)}
        </span>
      ),
    },
  ];

  const toolbar = (
    <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
      <div role="radiogroup" aria-label="Lọc theo trạng thái" className="inline-flex h-[26px] rounded-md border border-slate-200 dark:border-slate-700 p-0.5 shrink-0 overflow-x-auto [scrollbar-width:none]">
        {VIEWS.map((v) => {
          const active = status === v.value;
          return (
            <button
              key={v.value || 'all'}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => update({ ns: v.value || null })}
              className={cn(
                'px-2.5 rounded text-xs font-medium whitespace-nowrap transition-colors',
                active ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              )}
            >
              {v.label}
            </button>
          );
        })}
      </div>
      <LegalEntitySelect
        ariaLabel="Lọc theo pháp nhân"
        size="sm"
        value={legalEntityId}
        onChange={(v) => update({ nle: v || null })}
        isClearable
        placeholder="Mọi pháp nhân"
        containerClassName="w-44 sm:w-56 shrink-0"
      />
    </div>
  );

  const openNew = () => setDrawer({ open: true, target: { kind: 'new' } });
  const hasFilters = Boolean(status || legalEntityId);

  return (
    <>
      <DataGrid<PrivacyNoticeDto>
        gridStorageKey="privacy_notices"
        columns={columns}
        data={rows}
        rowKey={(n) => n.id}
        isLoading={q.isLoading}
        isError={q.isError}
        error={q.error}
        onRetry={() => q.refetch()}
        errorTitle="Không tải được thông báo bảo mật"
        pageSize={50}
        onRowClick={(n) => setDrawer({ open: true, target: { kind: 'notice', notice: n } })}
        toolbarExtraLeft={toolbar}
        toolbarExtraRight={
          canEdit ? (
            <Button size="sm" icon={Plus} onClick={openNew} title="Tạo bản nháp thông báo" aria-label="Tạo bản nháp thông báo">
              <span className="hidden sm:inline">Tạo bản nháp</span>
            </Button>
          ) : null
        }
        defaultGroupBy="notice"
        groupOptions={[
          {
            key: 'notice',
            label: 'Mã + pháp nhân',
            getGroupKey: (n: PrivacyNoticeDto) => noticeGroupKey(n),
            getGroupLabel: (n: PrivacyNoticeDto) => `${n.code} · ${n.legalEntityName ?? '—'}`,
          },
          { key: 'status', label: 'Trạng thái', getGroupKey: (n: PrivacyNoticeDto) => n.status, getGroupLabel: (n: PrivacyNoticeDto) => getNoticeStatusMeta(n.status).label },
        ]}
        rowHighlight={(n) => (n.status === 'Retired' ? { className: 'opacity-60' } : null)}
        emptyIcon={<FileText className="w-6 h-6" />}
        emptyTitle={hasFilters ? 'Không có thông báo phù hợp bộ lọc' : 'Chưa có thông báo bảo mật nào'}
        emptyDescription={
          hasFilters ? 'Thử bỏ bộ lọc trạng thái hoặc pháp nhân.' : 'Tạo bản nháp thông báo xử lý dữ liệu cá nhân cho từng pháp nhân, rồi xuất bản để form thu thập tham chiếu.'
        }
        emptyAction={
          hasFilters ? (
            <Button size="sm" variant="outline" onClick={() => update({ ns: null, nle: null })}>
              Xoá bộ lọc
            </Button>
          ) : canEdit ? (
            <Button size="sm" icon={Plus} onClick={openNew}>
              Tạo bản nháp
            </Button>
          ) : undefined
        }
      />
      <NoticeDrawer
        isOpen={drawer.open}
        target={target}
        allNotices={q.data ?? []}
        canEdit={canEdit}
        onClose={() => setDrawer((d) => ({ ...d, open: false }))}
        onOpenNotice={(n) => setDrawer({ open: true, target: { kind: 'notice', notice: n } })}
        onOpenDraftFrom={(n) => {
          const existing = (q.data ?? []).find((x) => x.status === 'Draft' && x.code === n.code && x.legalEntityId === n.legalEntityId);
          setDrawer({ open: true, target: existing ? { kind: 'notice', notice: existing } : { kind: 'new', seed: n } });
        }}
        onReload={async () => {
          const res = await q.refetch();
          return drawer.target.kind === 'notice' ? res.data?.find((n) => n.id === (drawer.target as { notice: PrivacyNoticeDto }).notice.id) : undefined;
        }}
      />
    </>
  );
};
