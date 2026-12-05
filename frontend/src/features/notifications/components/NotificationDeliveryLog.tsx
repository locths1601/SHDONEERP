import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarRange, Check, RefreshCw, RotateCcw, ScrollText } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { CustomSelect } from '@/components/common/CustomSelect';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { DatePicker } from '@/components/common/DatePicker';
import { SearchInput } from '@/components/common/Input';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { cn } from '@/lib/utils';
import {
  CHANNEL_OPTIONS,
  channelLabel,
  DEFAULT_DELIVERY_PAGE_SIZE,
  DELIVERY_PAGE_SIZES,
  DELIVERY_STATUS_OPTIONS,
  deliveryRangeLabel,
  formatDateTimeVi,
  getDeliveryStatusMeta,
  parseDeliveryParams,
  skipReasonLabel,
} from '../helpers';
import { useNotificationDeliveries, useNotificationEvents } from '../hooks';
import type { NotificationDeliveryDto } from '../types';

/** Các khóa URL của tab Nhật ký gửi (giữ bộ lọc khi chuyển tab / quay lại — Rule 25 mục 2). */
const FILTER_KEYS = ['event', 'channel', 'status', 'q', 'from', 'to'] as const;

const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return isoDay(d);
};

/**
 * SCR-SYS-NTF — tab "Nhật ký gửi": từng lượt gửi thông báo theo người nhận × kênh (đã gửi / bỏ qua / chờ / lỗi + lý do),
 * phân trang server. Bộ lọc nằm chung toolbar của lưới (QUY TẮC 2 HÀNG); trạng thái lọc giữ trên URL.
 */
export const NotificationDeliveryLog: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const query = useMemo(() => parseDeliveryParams(params), [params]);
  const list = useNotificationDeliveries(query);
  const events = useNotificationEvents();
  const [search, setSearch] = useState(query.searchTerm ?? '');

  const patch = (next: Record<string, string | null>, resetPage = true) => {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        Object.entries(next).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
        if (resetPage) p.delete('page');
        return p;
      },
      { replace: true }
    );
  };

  // Ô tìm kiếm: gõ cục bộ, đẩy lên URL sau 300ms.
  useEffect(() => {
    const term = search.trim();
    if (term === (query.searchTerm ?? '')) return;
    const t = setTimeout(() => patch({ q: term || null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
  // URL đổi từ ngoài (xoá lọc, quay lại) → đồng bộ ô tìm kiếm.
  useEffect(() => {
    setSearch((s) => (s.trim() === (query.searchTerm ?? '') ? s : (query.searchTerm ?? '')));
  }, [query.searchTerm]);

  const eventOptions = useMemo(
    () => [...(events.data ?? [])].sort((a, b) => a.code.localeCompare(b.code)).map((e) => ({ value: e.code, label: `${e.code} · ${e.name}` })),
    [events.data]
  );

  const hasFilter = FILTER_KEYS.some((k) => Boolean(params.get(k)));
  const hasRange = Boolean(query.fromDate || query.toDate);
  const clearAll = () => {
    setSearch('');
    patch(Object.fromEntries(FILTER_KEYS.map((k) => [k, null])));
  };

  const columns: Column<NotificationDeliveryDto>[] = [
    {
      key: 'attemptedAt',
      header: 'Thời gian',
      width: '140px',
      filterType: 'datetime',
      accessorFn: (d) => formatDateTimeVi(d.attemptedAtUtc),
      render: (d) => <span className="tabular-nums text-[13px] whitespace-nowrap">{formatDateTimeVi(d.attemptedAtUtc)}</span>,
    },
    {
      key: 'event',
      header: 'Sự kiện',
      minWidth: '200px',
      groupable: true,
      accessorFn: (d) => `${d.eventCode} · ${d.eventName}`,
      render: (d) => (
        <div className="min-w-0 leading-tight">
          <div className="font-mono text-[12px] font-medium truncate">{d.eventCode}</div>
          <div className="text-[11px] text-slate-500 truncate" title={d.eventName}>
            {d.eventName}
          </div>
        </div>
      ),
    },
    {
      key: 'title',
      header: 'Tiêu đề',
      minWidth: '240px',
      accessorFn: (d) => d.title,
      render: (d) => (
        <span className="block text-[13px] truncate" title={d.title}>
          {d.title}
        </span>
      ),
    },
    {
      key: 'recipient',
      header: 'Người nhận',
      minWidth: '180px',
      groupable: true,
      accessorFn: (d) => d.recipientName,
      render: (d) =>
        d.recipientName ? (
          <EmployeeNameTag name={d.recipientName} userId={d.recipientUserId} className="text-[13px]" />
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      key: 'channel',
      header: 'Kênh',
      width: '130px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (d) => channelLabel(d.channel),
      render: (d) => <span className="text-[13px] whitespace-nowrap">{channelLabel(d.channel)}</span>,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '110px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (d) => getDeliveryStatusMeta(d.status).label,
      render: (d) => {
        const m = getDeliveryStatusMeta(d.status);
        return <StatusBadge status={d.status} label={m.label} tone={m.tone} size="sm" />;
      },
    },
    {
      key: 'reason',
      header: 'Lý do',
      minWidth: '190px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (d) => skipReasonLabel(d.skipReason),
      render: (d) => {
        const label = skipReasonLabel(d.skipReason);
        return label ? (
          <span className="block text-[13px] text-slate-600 dark:text-slate-300 truncate" title={d.skipReason ?? undefined}>
            {label}
          </span>
        ) : (
          <span className="text-slate-400">—</span>
        );
      },
    },
    {
      key: 'escalation',
      header: 'Leo thang',
      width: '100px',
      filterType: 'enum',
      groupable: true,
      accessorFn: (d) => (d.escalationLevel >= 1 ? 'Leo thang' : ''),
      render: (d) =>
        d.escalationLevel >= 1 ? (
          <span title="Gửi lại cho quản lý vì người nhận ban đầu chưa đọc">
            <StatusBadge status="Escalated" label="Leo thang" tone="purple" size="sm" />
          </span>
        ) : null,
    },
    {
      key: 'read',
      header: 'Đã đọc',
      width: '90px',
      align: 'center',
      filterType: 'enum',
      groupable: true,
      accessorFn: (d) => (d.isRead ? 'Đã đọc' : 'Chưa đọc'),
      render: (d) =>
        d.isRead ? (
          <span className="inline-flex items-center justify-center text-emerald-600 dark:text-emerald-400" title="Đã đọc" aria-label="Đã đọc">
            <Check className="w-4 h-4" />
          </span>
        ) : (
          <span className="text-[11px] text-slate-400" title="Chưa đọc">
            Chưa đọc
          </span>
        ),
    },
  ];

  const toolbarLeft = (
    <>
      <div className="w-40 shrink-0 sm:w-52 xl:w-60">
        <SearchInput
          value={search}
          onChange={setSearch}
          onClear={() => setSearch('')}
          placeholder="Tiêu đề, người nhận…"
          aria-label="Tìm theo tiêu đề, người nhận"
        />
      </div>
      <CustomSelect
        size="sm"
        ariaLabel="Lọc theo sự kiện"
        options={eventOptions}
        value={query.eventCode || null}
        onChange={(v) => patch({ event: v || null })}
        placeholder="Mọi sự kiện"
        searchable
        isClearable
        containerClassName="w-40 sm:w-52 shrink-0"
      />
      <CustomSelect
        size="sm"
        ariaLabel="Lọc theo kênh"
        options={CHANNEL_OPTIONS}
        value={query.channel || null}
        onChange={(v) => patch({ channel: v || null })}
        placeholder="Mọi kênh"
        isClearable
        containerClassName="w-32 sm:w-36 shrink-0"
      />
      <CustomSelect
        size="sm"
        ariaLabel="Lọc theo trạng thái gửi"
        options={DELIVERY_STATUS_OPTIONS}
        value={query.status || null}
        onChange={(v) => patch({ status: v || null })}
        placeholder="Mọi trạng thái"
        isClearable
        containerClassName="w-32 sm:w-36 shrink-0"
      />
    </>
  );

  const toolbarRight = (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              'inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
              hasRange
                ? 'border-blue-300 bg-blue-50 font-semibold text-blue-700 dark:border-blue-700 dark:bg-blue-950/60 dark:text-sky-300'
                : 'border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
            )}
            title="Khoảng thời gian gửi (mặc định 7 ngày qua)"
            aria-label={`Khoảng thời gian: ${deliveryRangeLabel(query.fromDate, query.toDate)}`}
          >
            <CalendarRange className="h-3.5 w-3.5" />
            <span className="hidden md:inline whitespace-nowrap tabular-nums">{deliveryRangeLabel(query.fromDate, query.toDate)}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" sideOffset={6} className="z-50 w-80 space-y-3 p-3.5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">Khoảng thời gian gửi</span>
            {hasRange && (
              <button
                type="button"
                onClick={() => patch({ from: null, to: null })}
                className="text-[11px] font-semibold text-rose-600 hover:underline dark:text-rose-400 cursor-pointer"
              >
                Về mặc định
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: 'Hôm nay', from: daysAgo(0) },
              { label: '7 ngày', from: daysAgo(6) },
              { label: '30 ngày', from: daysAgo(29) },
            ].map((p) => (
              <Button key={p.label} size="xs" variant="outline" onClick={() => patch({ from: p.from, to: daysAgo(0) })}>
                {p.label}
              </Button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <DatePicker
              size="sm"
              label="Từ ngày"
              value={query.fromDate ?? ''}
              maxDate={query.toDate ?? undefined}
              onChange={(v) => patch({ from: v || null })}
              isClearable
            />
            <DatePicker
              size="sm"
              label="Đến ngày"
              value={query.toDate ?? ''}
              minDate={query.fromDate ?? undefined}
              onChange={(v) => patch({ to: v || null })}
              isClearable
              align="end"
            />
          </div>
          <p className="text-[11px] text-slate-500">Để trống cả hai = 7 ngày gần nhất.</p>
        </PopoverContent>
      </Popover>
      {hasFilter && (
        <Button
          variant="ghost"
          size="sm"
          icon={RotateCcw}
          onClick={clearAll}
          title="Xoá toàn bộ bộ lọc"
          aria-label="Xoá lọc"
          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
        >
          <span className="hidden xl:inline">Xoá lọc</span>
        </Button>
      )}
      <Button variant="ghost" size="sm" onClick={() => void list.refetch()} disabled={list.isFetching} title="Làm mới" aria-label="Làm mới nhật ký gửi">
        <RefreshCw className={cn('h-3.5 w-3.5', list.isFetching && 'animate-spin')} />
      </Button>
    </>
  );

  return (
    <DataGrid<NotificationDeliveryDto>
      gridStorageKey="system_notification_deliveries"
      columns={columns}
      data={list.data?.items ?? []}
      rowKey={(d) => d.id}
      isLoading={list.isLoading}
      isError={list.isError}
      error={list.error}
      onRetry={() => void list.refetch()}
      errorTitle="Không tải được nhật ký gửi thông báo"
      defaultRowHeight="normal"
      toolbarExtraLeft={toolbarLeft}
      toolbarExtraRight={toolbarRight}
      page={list.data?.page ?? query.pageNumber}
      pageSize={query.pageSize ?? DEFAULT_DELIVERY_PAGE_SIZE}
      pageSizeOptions={[...DELIVERY_PAGE_SIZES]}
      totalItems={list.data?.totalItems ?? 0}
      totalPages={list.data?.totalPages}
      onPageChange={(p) => patch({ page: p > 1 ? String(p) : null }, false)}
      onPageSizeChange={(s) => patch({ size: s === DEFAULT_DELIVERY_PAGE_SIZE ? null : String(s) })}
      rowHighlight={(d) => (d.status === 'Failed' ? { className: 'bg-rose-50/50 dark:bg-rose-950/20' } : null)}
      emptyIcon={<ScrollText className="w-6 h-6" />}
      emptyTitle={hasFilter ? 'Không có lượt gửi khớp bộ lọc' : 'Chưa có lượt gửi nào trong 7 ngày qua'}
      emptyDescription={
        hasFilter
          ? 'Thử bỏ bớt bộ lọc hoặc mở rộng khoảng thời gian.'
          : 'Mỗi lần sự kiện sinh thông báo, hệ thống ghi một dòng cho từng người nhận × kênh (gửi, bỏ qua do tùy chọn / giờ yên lặng, gom vào bản tin, leo thang).'
      }
      emptyAction={
        hasFilter ? (
          <Button size="sm" variant="outline" onClick={clearAll}>
            Xoá bộ lọc
          </Button>
        ) : undefined
      }
    />
  );
};
