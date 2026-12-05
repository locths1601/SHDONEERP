import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileText, Hourglass, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { FilterChip } from '@/components/common/InlineFilterChips';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { DataGridGroupOption } from '@/components/common/datagrid/types';
import { cn } from '@/lib/utils';
import { formatDateTimeVi } from '@/features/crm/crmHelpers';
import { channelLabel, countTemplateFilters, currentVersionLabel, getMessageClassMeta, getVersionStatusMeta, parseTemplateQuery, TEMPLATE_PAGE_SIZES } from '../helpers';
import { useCommBrands, useCommTemplates } from '../hooks';
import type { CommTemplateListItemDto } from '../types';
import { BrandSelect, CHANNEL_OPTIONS, ExternalStatusBadge, MESSAGE_CLASS_OPTIONS, MessageClassBadge, TemplateStatusBadge, ToggleRow, VersionStatusBadge } from './CommUi';
import { TemplateCreateDrawer } from './TemplateCreateDrawer';
import { TemplateDetailDrawer } from './TemplateDetailDrawer';

const STATUS_OPTIONS: SelectOption[] = [
  { value: 'Active', label: 'Đang dùng' },
  { value: 'Archived', label: 'Lưu trữ' },
  { value: 'All', label: 'Tất cả' },
];

const GROUP_OPTIONS: DataGridGroupOption[] = [
  { key: 'channel', label: 'Kênh', getGroupKey: (r: CommTemplateListItemDto) => r.channel, getGroupLabel: (r: CommTemplateListItemDto) => channelLabel(r.channel) },
  { key: 'brand', label: 'Thương hiệu', getGroupKey: (r: CommTemplateListItemDto) => r.brandCode ?? 'none', getGroupLabel: (r: CommTemplateListItemDto) => r.brandName ?? r.brandCode ?? 'Mọi thương hiệu' },
  { key: 'class', label: 'Loại tin', getGroupKey: (r: CommTemplateListItemDto) => r.messageClass, getGroupLabel: (r: CommTemplateListItemDto) => getMessageClassMeta(r.messageClass).label },
  {
    key: 'version',
    label: 'Trạng thái phiên bản',
    getGroupKey: (r: CommTemplateListItemDto) => r.latestVersionStatus ?? 'none',
    getGroupLabel: (r: CommTemplateListItemDto) => getVersionStatusMeta(r.latestVersionStatus).label,
  },
];

/** Tab "Mẫu tin": lưới phân trang máy chủ; bộ lọc / tìm / trang / mẫu đang mở (?tpl=) giữ trên URL. */
export const TemplatesTab: React.FC<{ canManage: boolean }> = ({ canManage }) => {
  const [params, setParams] = useSearchParams();
  const query = useMemo(() => parseTemplateQuery(params), [params]);
  const openId = params.get('tpl');
  const [creating, setCreating] = useState(false);
  const [searchText, setSearchText] = useState(query.searchTerm ?? '');
  useEffect(() => setSearchText(query.searchTerm ?? ''), [query.searchTerm]);

  const q = useCommTemplates(query, canManage);
  const brandsQ = useCommBrands();
  const brandName = (code?: string) => (code ? brandsQ.data?.find((b) => b.code === code)?.name ?? code : '');

  const update = (patch: Record<string, string | null>, keepPage = false) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!keepPage && !('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (query.channel) chips.push({ key: 'ch', label: `Kênh: ${channelLabel(query.channel)}`, clear: () => update({ ch: null }) });
  if (query.brandCode) chips.push({ key: 'brand', label: `Thương hiệu: ${brandName(query.brandCode)}`, clear: () => update({ brand: null }) });
  if (query.messageClass) chips.push({ key: 'cls', label: `Loại: ${getMessageClassMeta(query.messageClass).label}`, clear: () => update({ cls: null }) });
  if (query.status && query.status !== 'Active') chips.push({ key: 'st', label: query.status === 'Archived' ? 'Lưu trữ' : 'Mọi trạng thái', clear: () => update({ st: null }) });
  const filterCount = countTemplateFilters(query) - (query.pendingApprovalOnly ? 1 : 0);
  const hasFilters = chips.length > 0 || Boolean(query.searchTerm) || Boolean(query.pendingApprovalOnly);
  const clearAll = () => update({ q: null, ch: null, brand: null, cls: null, st: null, pending: null });

  const columns: Column<CommTemplateListItemDto>[] = [
    {
      key: 'code',
      header: 'Mã / tên mẫu',
      stickyLeft: true,
      minWidth: '240px',
      accessorFn: (r) => `${r.code} ${r.name}`,
      // Nút → click lan lên dòng (onRowClick) kể cả ở chế độ Excel (ô thường chặn click để chọn ô).
      render: (r) => (
        <button type="button" className="block min-w-0 w-full text-left leading-tight group/open focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded" title={`Mở ${r.code}`}>
          <span className="block font-mono text-[12px] font-medium text-slate-500 truncate">{r.code}</span>
          <span className="block text-[13px] font-medium truncate text-blue-700 dark:text-sky-300 group-hover/open:underline">{r.name}</span>
        </button>
      ),
    },
    {
      key: 'channel',
      header: 'Kênh',
      width: '110px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (r) => channelLabel(r.channel),
      render: (r) => <span className="text-[13px] whitespace-nowrap">{channelLabel(r.channel)}</span>,
    },
    {
      key: 'brand',
      header: 'Thương hiệu',
      minWidth: '150px',
      groupable: true,
      accessorFn: (r) => r.brandName ?? r.brandCode ?? '',
      render: (r) => (r.brandCode ? <span className="text-[13px] truncate block" title={r.brandCode}>{r.brandName ?? r.brandCode}</span> : <span className="text-slate-400 text-[13px]">Mọi thương hiệu</span>),
    },
    {
      key: 'class',
      header: 'Loại tin',
      width: '130px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (r) => getMessageClassMeta(r.messageClass).label,
      render: (r) => <MessageClassBadge messageClass={r.messageClass} />,
    },
    {
      key: 'latest',
      header: 'Phiên bản mới nhất',
      minWidth: '200px',
      filterType: 'enum',
      accessorFn: (r) => `v${r.latestVersionNo} ${getVersionStatusMeta(r.latestVersionStatus).label}`,
      render: (r) => (
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-mono text-[12px] text-slate-500 tabular-nums shrink-0">v{r.latestVersionNo}</span>
          <VersionStatusBadge status={r.latestVersionStatus} />
          {r.channel === 'Zns' && <ExternalStatusBadge status={r.externalStatus} />}
        </div>
      ),
    },
    {
      key: 'current',
      header: 'Bản đang dùng',
      width: '150px',
      accessorFn: (r) => currentVersionLabel(r.currentVersionNo),
      render: (r) =>
        r.currentVersionNo ? (
          <span className="text-[13px] text-emerald-700 dark:text-emerald-300 font-medium whitespace-nowrap">{currentVersionLabel(r.currentVersionNo)}</span>
        ) : (
          <span className="text-[13px] text-slate-400 whitespace-nowrap">{currentVersionLabel(null)}</span>
        ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '120px',
      filterType: 'enum',
      accessorFn: (r) => (r.status === 'Archived' ? 'Lưu trữ' : 'Đang dùng'),
      render: (r) => <TemplateStatusBadge status={r.status} />,
    },
    {
      key: 'updated',
      header: 'Cập nhật',
      width: '150px',
      accessorFn: (r) => formatDateTimeVi(r.updatedAtUtc ?? r.createdAtUtc, ''),
      render: (r) => <span className="tabular-nums text-[13px]">{formatDateTimeVi(r.updatedAtUtc ?? r.createdAtUtc)}</span>,
    },
  ];

  const toolbar = (
    <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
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
          placeholder="Tìm mã, tên mẫu…"
          aria-label="Tìm mẫu tin"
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
      <button
        type="button"
        aria-pressed={Boolean(query.pendingApprovalOnly)}
        onClick={() => update({ pending: query.pendingApprovalOnly ? null : '1' })}
        title="Chỉ mẫu có phiên bản chờ duyệt"
        aria-label="Chỉ mẫu chờ duyệt"
        className={cn(
          'shrink-0 inline-flex items-center gap-1.5 h-[26px] px-2.5 rounded-md border text-xs font-medium',
          query.pendingApprovalOnly
            ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400'
        )}
      >
        <Hourglass className="w-3.5 h-3.5" />
        <span className="hidden md:inline">Chờ duyệt</span>
      </button>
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
        <PopoverContent align="start" sideOffset={6} className="w-[min(92vw,340px)] max-h-[min(var(--radix-popover-content-available-height,80dvh),600px)] overflow-y-auto p-4 space-y-3 short:space-y-2">
          <CustomSelect label="Kênh" options={CHANNEL_OPTIONS} value={query.channel ?? null} onChange={(v) => update({ ch: v || null })} isClearable placeholder="Mọi kênh" modal={false} />
          <BrandSelect value={query.brandCode ?? null} onChange={(v) => update({ brand: v || null })} isClearable placeholder="Mọi thương hiệu" activeOnly={false} />
          <CustomSelect label="Loại tin" options={MESSAGE_CLASS_OPTIONS} value={query.messageClass ?? null} onChange={(v) => update({ cls: v || null })} isClearable placeholder="Mọi loại tin" modal={false} />
          <CustomSelect label="Trạng thái mẫu" options={STATUS_OPTIONS} value={query.status ?? 'Active'} onChange={(v) => update({ st: v && v !== 'Active' ? v : null })} modal={false} />
          <ToggleRow label="Chỉ mẫu chờ duyệt" checked={Boolean(query.pendingApprovalOnly)} onChange={(v) => update({ pending: v ? '1' : null })} />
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
      <DataGrid<CommTemplateListItemDto>
        gridStorageKey="comm_templates_list"
        columns={columns}
        data={data?.items ?? []}
        rowKey={(r) => r.id}
        isLoading={q.isLoading}
        isError={q.isError}
        error={q.error}
        onRetry={() => void q.refetch()}
        errorTitle="Không tải được mẫu tin"
        page={data?.page ?? query.pageNumber}
        pageSize={query.pageSize}
        pageSizeOptions={[...TEMPLATE_PAGE_SIZES]}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages ?? 0}
        onPageChange={(p) => update({ page: p > 1 ? String(p) : null }, true)}
        onPageSizeChange={(s) => update({ size: String(s), page: null })}
        defaultRowHeight="normal"
        groupOptions={GROUP_OPTIONS}
        onRowClick={(r) => update({ tpl: r.id }, true)}
        activeRowKey={openId}
        rowHighlight={(r) => (r.status === 'Archived' ? { className: 'opacity-60' } : r.latestVersionStatus === 'PendingApproval' ? { isWarning: true } : null)}
        hideToolbarSearch
        toolbarExtraLeft={toolbar}
        toolbarExtraRight={
          canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setCreating(true)} title="Tạo mẫu tin" aria-label="Tạo mẫu tin">
              <span className="hidden sm:inline">Tạo mẫu</span>
            </Button>
          ) : undefined
        }
        emptyIcon={<FileText className="w-6 h-6" />}
        emptyTitle={hasFilters ? 'Không có mẫu phù hợp bộ lọc' : 'Chưa có mẫu tin'}
        emptyDescription={hasFilters ? 'Thử bỏ bớt bộ lọc.' : 'Tạo mẫu Email / Zalo / SMS với trường trộn, gửi duyệt rồi dùng khi liên hệ khách.'}
        emptyAction={
          hasFilters ? (
            <Button size="sm" variant="outline" onClick={clearAll}>
              Xoá bộ lọc
            </Button>
          ) : canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setCreating(true)}>
              Tạo mẫu
            </Button>
          ) : undefined
        }
      />
      <TemplateCreateDrawer
        isOpen={creating}
        onClose={() => setCreating(false)}
        onCreated={(id) => {
          setCreating(false);
          update({ tpl: id }, true);
        }}
      />
      <TemplateDetailDrawer templateId={creating ? null : openId} onClose={() => update({ tpl: null }, true)} />
    </>
  );
};
