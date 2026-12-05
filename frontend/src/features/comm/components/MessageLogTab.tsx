import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SendHorizontal, SlidersHorizontal, X } from 'lucide-react';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { CustomSelect } from '@/components/common/CustomSelect';
import { DatePicker } from '@/components/common/DatePicker';
import { FilterChip } from '@/components/common/InlineFilterChips';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { DataGridGroupOption } from '@/components/common/datagrid/types';
import { FIELD_HELP } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { formatDateTimeVi, formatDateVi } from '@/features/crm/crmHelpers';
import { BusinessUnitSelect, useBusinessUnitLookup } from '@/features/crm/components/CrmUi';
import { channelLabel, getMessageClassMeta } from '../helpers';
import { countMessageFilters, directionLabel, getBlockReasonMeta, getMessageStatusMeta, MESSAGE_PAGE_SIZES, parseMessageQuery } from '../hubHelpers';
import { useCommBrands, useCommMessages } from '../hooks';
import type { CommMessageListItemDto } from '../types';
import { BrandSelect, CHANNEL_OPTIONS, MessageClassBadge } from './CommUi';
import { BLOCK_REASON_OPTIONS, DIRECTION_OPTIONS, DirectionIcon, MESSAGE_STATUS_OPTIONS, MessageStatusBadge, BlockReasonBadge } from './HubUi';
import { MessageDetailDrawer } from './MessageDetailDrawer';

const GROUP_OPTIONS: DataGridGroupOption[] = [
  { key: 'status', label: 'Trạng thái', getGroupKey: (r: CommMessageListItemDto) => r.status, getGroupLabel: (r: CommMessageListItemDto) => getMessageStatusMeta(r.status).label },
  { key: 'channel', label: 'Kênh', getGroupKey: (r: CommMessageListItemDto) => r.channel, getGroupLabel: (r: CommMessageListItemDto) => channelLabel(r.channel) },
  {
    key: 'block',
    label: 'Lý do chặn',
    getGroupKey: (r: CommMessageListItemDto) => r.blockReason ?? 'none',
    getGroupLabel: (r: CommMessageListItemDto) => (r.blockReason ? getBlockReasonMeta(r.blockReason).label : 'Không bị chặn'),
  },
  { key: 'brand', label: 'Thương hiệu', getGroupKey: (r: CommMessageListItemDto) => r.brandCode ?? 'none', getGroupLabel: (r: CommMessageListItemDto) => r.brandCode ?? 'Không thương hiệu' },
  { key: 'sender', label: 'Người gửi', getGroupKey: (r: CommMessageListItemDto) => r.senderUserId ?? 'none', getGroupLabel: (r: CommMessageListItemDto) => r.senderName ?? (r.direction === 'In' ? 'Khách hàng' : 'Hệ thống') },
];

/** Tab "Nhật ký gửi" (SCR-CRM-16): lưới phân trang máy chủ; bộ lọc / tìm / trang / tin đang mở (?msg=) giữ trên URL. */
export const MessageLogTab: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const query = useMemo(() => parseMessageQuery(params), [params]);
  const openId = params.get('msg');
  const [searchText, setSearchText] = useState(query.searchTerm ?? '');
  useEffect(() => setSearchText(query.searchTerm ?? ''), [query.searchTerm]);

  const q = useCommMessages(query);
  const brandsQ = useCommBrands();
  const buQ = useBusinessUnitLookup();
  const brandName = (code?: string) => (code ? brandsQ.data?.find((b) => b.code === code)?.name ?? code : '');
  const buName = (id?: string) => (id ? buQ.data?.items.find((b) => b.id === id)?.name ?? 'Khối đã chọn' : '');

  const update = (patch: Record<string, string | null>, keepPage = false) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!keepPage && !('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (query.channel) chips.push({ key: 'ch', label: `Kênh: ${channelLabel(query.channel)}`, clear: () => update({ ch: null }) });
  if (query.status) chips.push({ key: 'st', label: `Trạng thái: ${getMessageStatusMeta(query.status).label}`, clear: () => update({ st: null }) });
  if (query.blockReason) chips.push({ key: 'br', label: `Lý do: ${getBlockReasonMeta(query.blockReason).label}`, clear: () => update({ br: null }) });
  if (query.brandCode) chips.push({ key: 'brand', label: `Thương hiệu: ${brandName(query.brandCode)}`, clear: () => update({ brand: null }) });
  if (query.businessUnitId) chips.push({ key: 'bu', label: `Khối: ${buName(query.businessUnitId)}`, clear: () => update({ bu: null }) });
  if (query.direction) chips.push({ key: 'dir', label: directionLabel(query.direction), clear: () => update({ dir: null }) });
  if (query.fromDate || query.toDate)
    chips.push({ key: 'date', label: `Ngày: ${query.fromDate ? formatDateVi(query.fromDate) : '…'} – ${query.toDate ? formatDateVi(query.toDate) : 'nay'}`, clear: () => update({ from: null, to: null }) });
  const filterCount = countMessageFilters(query);
  const hasFilters = chips.length > 0 || Boolean(query.searchTerm);
  const clearAll = () => update({ q: null, ch: null, st: null, br: null, brand: null, bu: null, dir: null, from: null, to: null });

  const columns: Column<CommMessageListItemDto>[] = [
    {
      key: 'to',
      header: 'Người nhận / lead',
      stickyLeft: true,
      minWidth: '220px',
      accessorFn: (r) => `${r.toName ?? ''} ${r.toAddress} ${r.leadCode ?? ''} ${r.leadName ?? ''}`,
      render: (r) => (
        <button type="button" className="block min-w-0 w-full text-left leading-tight group/open focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded" title="Xem chi tiết tin">
          <span className="flex items-center gap-1 min-w-0">
            <DirectionIcon direction={r.direction} />
            <span className="text-[13px] font-medium truncate text-blue-700 dark:text-sky-300 group-hover/open:underline">{r.toName || r.toAddress || '—'}</span>
          </span>
          <span className="block text-[11px] text-slate-500 truncate tabular-nums">
            {r.leadCode ? `${r.leadCode}${r.leadName ? ` · ${r.leadName}` : ''}` : r.toAddress}
          </span>
        </button>
      ),
    },
    {
      key: 'channel',
      header: 'Kênh',
      width: '100px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (r) => channelLabel(r.channel),
      render: (r) => <span className="text-[13px] whitespace-nowrap">{channelLabel(r.channel)}</span>,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '120px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (r) => getMessageStatusMeta(r.status).label,
      render: (r) => <MessageStatusBadge status={r.status} />,
    },
    {
      key: 'block',
      header: 'Lý do chặn / lỗi',
      minWidth: '160px',
      filterType: 'enum',
      accessorFn: (r) => (r.blockReason ? getBlockReasonMeta(r.blockReason).label : r.errorCode ?? ''),
      render: (r) =>
        r.blockReason ? (
          <BlockReasonBadge reason={r.blockReason} />
        ) : r.errorCode || r.errorMessage ? (
          <span className="text-xs text-rose-700 dark:text-rose-300 truncate block" title={r.errorMessage ?? undefined}>
            {r.errorCode ?? r.errorMessage}
          </span>
        ) : (
          <span className="text-slate-400 text-xs">—</span>
        ),
    },
    {
      key: 'content',
      header: 'Nội dung',
      minWidth: '240px',
      accessorFn: (r) => r.renderedSubject || r.renderedBody,
      render: (r) => (
        <span className="block min-w-0 leading-tight">
          <span className="block text-[13px] truncate" title={r.renderedSubject || r.renderedBody}>
            {r.renderedSubject || r.renderedBody}
          </span>
          {r.templateCode && <span className="block text-[11px] font-mono text-slate-500 truncate">{r.templateCode}</span>}
        </span>
      ),
    },
    {
      key: 'class',
      header: 'Loại tin',
      width: '120px',
      filterType: 'enum',
      accessorFn: (r) => getMessageClassMeta(r.messageClass).label,
      render: (r) => (r.messageClass ? <MessageClassBadge messageClass={r.messageClass} /> : <span className="text-slate-400 text-xs">—</span>),
    },
    {
      key: 'brand',
      header: 'Thương hiệu',
      width: '120px',
      groupable: true,
      accessorFn: (r) => r.brandCode ?? '',
      render: (r) => <span className="text-[13px] truncate block">{r.brandCode ?? '—'}</span>,
    },
    {
      key: 'sender',
      header: 'Người gửi',
      minWidth: '140px',
      accessorFn: (r) => r.senderName ?? '',
      render: (r) => <span className="text-[13px] truncate block">{r.senderName ?? (r.direction === 'In' ? 'Khách hàng' : 'Hệ thống')}</span>,
    },
    {
      key: 'created',
      header: 'Thời gian',
      width: '140px',
      accessorFn: (r) => formatDateTimeVi(r.createdAtUtc, ''),
      render: (r) => <span className="tabular-nums text-[13px] whitespace-nowrap">{formatDateTimeVi(r.createdAtUtc)}</span>,
    },
  ];

  const toolbar = (
    <div className="flex items-center gap-1.5 flex-nowrap min-w-0">
      <form
        className="relative w-40 sm:w-56 xl:w-64 shrink-0"
        onSubmit={(e) => {
          e.preventDefault();
          update({ q: searchText.trim() || null });
        }}
      >
        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          onBlur={() => searchText.trim() !== (query.searchTerm ?? '') && update({ q: searchText.trim() || null })}
          placeholder="Tìm lead, người nhận, nội dung…"
          aria-label="Tìm tin"
          className="w-full h-[26px] pl-8 pr-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:border-blue-600 dark:focus:border-sky-400 focus:ring-2 focus:ring-blue-500/20 outline-none"
        />
        {searchText && (
          <button
            type="button"
            aria-label="Xoá tìm kiếm"
            title="Xoá tìm kiếm"
            onClick={() => {
              setSearchText('');
              update({ q: null });
            }}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </form>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Bộ lọc"
            title="Bộ lọc"
            className={cn(
              'shrink-0 inline-flex items-center gap-1.5 h-[26px] px-2.5 rounded-md border text-xs font-medium',
              filterCount
                ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400'
            )}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Bộ lọc</span>
            {filterCount > 0 && <span className="min-w-[16px] h-4 px-1 inline-flex items-center justify-center rounded-full bg-blue-600 text-white text-[10px]">{filterCount}</span>}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" sideOffset={6} className="w-[min(92vw,380px)] max-h-[min(var(--radix-popover-content-available-height,80dvh),640px)] overflow-y-auto p-4 space-y-3 short:space-y-2">
          <div className="grid grid-cols-2 gap-x-3 gap-y-3 short:gap-y-2">
            <CustomSelect label="Kênh" options={CHANNEL_OPTIONS} value={query.channel ?? null} onChange={(v) => update({ ch: v || null })} isClearable placeholder="Mọi kênh" modal={false} />
            <CustomSelect label="Hướng" options={DIRECTION_OPTIONS} value={query.direction ?? null} onChange={(v) => update({ dir: v || null })} isClearable placeholder="Cả hai" modal={false} />
            <CustomSelect label="Trạng thái" options={MESSAGE_STATUS_OPTIONS} value={query.status ?? null} onChange={(v) => update({ st: v || null })} isClearable placeholder="Mọi trạng thái" modal={false} />
            <CustomSelect label="Lý do chặn" options={BLOCK_REASON_OPTIONS} value={query.blockReason ?? null} onChange={(v) => update({ br: v || null })} isClearable placeholder="Mọi lý do" modal={false} />
          </div>
          <BrandSelect value={query.brandCode ?? null} onChange={(v) => update({ brand: v || null })} isClearable placeholder="Mọi thương hiệu" activeOnly={false} />
          <BusinessUnitSelect label="Khối" value={query.businessUnitId ?? null} onChange={(v) => update({ bu: v || null })} isClearable placeholder="Mọi khối" />
          <div className="grid grid-cols-2 gap-x-3">
            <DatePicker label="Từ ngày" value={query.fromDate ?? null} onChange={(v) => update({ from: v || null })} isClearable maxDate={query.toDate} />
            <DatePicker label="Đến ngày" value={query.toDate ?? null} onChange={(v) => update({ to: v || null })} isClearable minDate={query.fromDate} align="end" />
          </div>
          <p className={FIELD_HELP}>Bỏ trống khoảng ngày = 30 ngày gần nhất.</p>
          {hasFilters && (
            <button type="button" onClick={clearAll} className="text-xs font-medium text-rose-600 hover:underline">
              Xoá tất cả bộ lọc
            </button>
          )}
        </PopoverContent>
      </Popover>
      {chips.length > 0 && (
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto [scrollbar-width:none]">
          <div className="relative flex items-center gap-1 w-max">
            {chips.map((c) => (
              <FilterChip key={c.key} label={c.label} onRemove={c.clear} />
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const data = q.data;

  return (
    <>
      <DataGrid<CommMessageListItemDto>
        gridStorageKey="comm_message_log"
        columns={columns}
        data={data?.items ?? []}
        rowKey={(r) => r.id}
        isLoading={q.isLoading}
        isError={q.isError}
        error={q.error}
        onRetry={() => void q.refetch()}
        errorTitle="Không tải được nhật ký gửi"
        page={data?.page ?? query.pageNumber}
        pageSize={query.pageSize}
        pageSizeOptions={[...MESSAGE_PAGE_SIZES]}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages ?? 0}
        onPageChange={(p) => update({ page: p > 1 ? String(p) : null }, true)}
        onPageSizeChange={(s) => update({ size: String(s), page: null })}
        defaultRowHeight="normal"
        groupOptions={GROUP_OPTIONS}
        onRowClick={(r) => update({ msg: r.id }, true)}
        activeRowKey={openId}
        rowHighlight={(r) => (r.status === 'Blocked' || r.status === 'Failed' ? { isWarning: true } : null)}
        hideToolbarSearch
        toolbarExtraLeft={toolbar}
        emptyIcon={<SendHorizontal className="w-6 h-6" />}
        emptyTitle={hasFilters ? 'Không có tin phù hợp bộ lọc' : 'Chưa có tin trong 30 ngày gần nhất'}
        emptyDescription={hasFilters ? 'Thử bỏ bớt bộ lọc hoặc mở rộng khoảng ngày.' : 'Tin gửi từ trang lead / cơ hội và tin khách nhắn đến Zalo OA sẽ hiện ở đây.'}
        emptyAction={
          hasFilters ? (
            <Button size="sm" variant="outline" onClick={clearAll}>
              Xoá bộ lọc
            </Button>
          ) : undefined
        }
      />
      <MessageDetailDrawer messageId={openId} onClose={() => update({ msg: null }, true)} onOpenMessage={(id) => update({ msg: id }, true)} />
    </>
  );
};
