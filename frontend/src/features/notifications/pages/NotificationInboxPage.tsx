import React, { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Archive, Bell, CheckCheck, Inbox, Settings2, X } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { Button } from '@/components/common/Button';
import { CustomSelect } from '@/components/common/CustomSelect';
import { EmptyState } from '@/components/common/EmptyState';
import { QueryErrorState } from '@/components/common/QueryState';
import { ServerPagination } from '@/components/common/ServerPagination';
import { cn } from '@/lib/utils';
import { buildInboxQuery, INBOX_TABS, moduleLabel, moduleOptionsFrom, safeDeepLink, SEVERITY_OPTIONS } from '../helpers';
import {
  useArchiveNotification,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationCounts,
  useNotificationList,
  useNotificationPreferences,
} from '../hooks';
import type { InboxTab, NotificationItemDto } from '../types';
import { NotificationRow } from '../components/NotificationUi';

const PAGE_SIZES = [20, 50, 100] as const;

/**
 * SCR-NTF-01 — hộp thư thông báo `/notifications`: tab Chưa đọc / Tất cả / Đã lưu trữ, lọc module + mức độ, phân trang server.
 * Hàng 1: tiêu đề + thao tác; hàng 2: tab + bộ lọc (Rule 25 — 2 hàng phía trên danh sách). Bộ lọc giữ trên URL.
 */
export const NotificationInboxPage: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (INBOX_TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'unread') as InboxTab;
  const module = params.get('module') || '';
  const severity = params.get('severity') || '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = PAGE_SIZES.includes(Number(params.get('size')) as (typeof PAGE_SIZES)[number]) ? Number(params.get('size')) : 20;

  const query = useMemo(() => buildInboxQuery(tab, { module, severity, page, pageSize }), [tab, module, severity, page, pageSize]);
  const list = useNotificationList(query);
  const counts = useNotificationCounts();
  const prefs = useNotificationPreferences();
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const archive = useArchiveNotification();

  const moduleOptions = useMemo(() => moduleOptionsFrom((prefs.data?.events ?? []).map((e) => e.module)), [prefs.data]);

  const patch = (next: Record<string, string | null>, resetPage = true) => {
    const p = new URLSearchParams(params);
    Object.entries(next).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    if (resetPage) p.delete('page');
    setParams(p, { replace: true });
  };

  const openItem = (n: NotificationItemDto) => {
    if (!n.isRead) markRead.mutate(n.id);
    const link = safeDeepLink(n.deepLink);
    if (link) navigate(link);
  };

  const unread = counts.data?.unread ?? 0;
  const hasFilter = Boolean(module || severity);
  const items = list.data?.items ?? [];
  const busy = markRead.isPending || archive.isPending;

  const actions = (
    <div className="flex items-center gap-2 lg:flex-nowrap">
      <Button
        size="sm"
        variant="outline"
        icon={CheckCheck}
        disabled={unread === 0 || markAll.isPending}
        loading={markAll.isPending}
        onClick={() => markAll.mutate(module || null)}
        title={module ? `Đánh dấu đã đọc mọi thông báo ${moduleLabel(module)}` : 'Đánh dấu đã đọc tất cả'}
        aria-label="Đọc tất cả"
      >
        <span className="hidden sm:inline">Đọc tất cả</span>
      </Button>
      <Button size="sm" variant="outline" icon={Settings2} onClick={() => navigate('/notifications/preferences')} title="Tùy chọn nhận thông báo" aria-label="Tùy chọn nhận thông báo">
        <span className="hidden sm:inline">Tùy chọn</span>
      </Button>
    </div>
  );

  const emptyTitle = hasFilter
    ? 'Không có thông báo khớp bộ lọc'
    : tab === 'unread'
      ? 'Bạn đã đọc hết thông báo'
      : tab === 'archived'
        ? 'Chưa lưu trữ thông báo nào'
        : 'Chưa có thông báo nào';

  return (
    <PageContainer
      compact
      title="Thông báo"
      subtitle="Hộp thư thông báo của bạn: giao lead, cảnh báo SLA, nhắc hẹn, tin nhắn khách… Bấm một thông báo để mở bản ghi liên quan."
      headerMeta={unread > 0 ? <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">{unread} chưa đọc</span> : undefined}
      actions={actions}
    >
      {/* Hàng 2 — toolbar duy nhất: tab + lọc (một hàng, tab cuộn ngang khi hẹp) */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex-1 min-w-0 overflow-x-auto [scrollbar-width:none]">
          <div role="tablist" aria-label="Hộp thư" className="inline-flex h-[26px] rounded-md border border-slate-200 dark:border-slate-700 p-0.5">
            {INBOX_TABS.map((t) => {
              const selected = t.key === tab;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => patch({ tab: t.key === 'unread' ? null : t.key })}
                  className={cn(
                    'px-2.5 rounded text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                    selected ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                >
                  {t.key === 'archived' ? <Archive className="w-3.5 h-3.5" /> : t.key === 'unread' ? <Bell className="w-3.5 h-3.5" /> : <Inbox className="w-3.5 h-3.5" />}
                  {t.label}
                  {t.key === 'unread' && unread > 0 && (
                    <span className={cn('px-1.5 rounded-full text-[10px] font-bold tabular-nums', selected ? 'bg-white/25' : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-sky-300')}>
                      {unread > 99 ? '99+' : unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <CustomSelect
            size="sm"
            ariaLabel="Lọc theo module"
            options={moduleOptions}
            value={module || null}
            onChange={(v) => patch({ module: v || null })}
            placeholder="Mọi module"
            isClearable
            containerClassName="w-28 sm:w-36"
            align="right"
          />
          <CustomSelect
            size="sm"
            ariaLabel="Lọc theo mức độ"
            options={SEVERITY_OPTIONS}
            value={severity || null}
            onChange={(v) => patch({ severity: v || null })}
            placeholder="Mọi mức độ"
            isClearable
            containerClassName="w-28 sm:w-36"
            align="right"
          />
          {hasFilter && (
            <Button size="sm" variant="ghost" icon={X} onClick={() => patch({ module: null, severity: null })} title="Xoá bộ lọc" aria-label="Xoá bộ lọc">
              <span className="hidden xl:inline">Xoá lọc</span>
            </Button>
          )}
        </div>
      </div>

      <section className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 min-w-0 overflow-hidden" aria-busy={list.isFetching}>
        {list.isLoading ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800" aria-label="Đang tải thông báo">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex gap-2.5 px-3.5 py-3 animate-pulse">
                <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-slate-800" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 w-1/2 rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="h-2.5 w-5/6 rounded bg-slate-100 dark:bg-slate-800" />
                </div>
              </div>
            ))}
          </div>
        ) : list.isError ? (
          <QueryErrorState error={list.error} onRetry={() => void list.refetch()} title="Không tải được thông báo" />
        ) : items.length === 0 ? (
          <EmptyState
            icon={tab === 'archived' ? <Archive className="w-6 h-6" /> : <Bell className="w-6 h-6" />}
            title={emptyTitle}
            description={
              hasFilter
                ? 'Thử bỏ lọc module / mức độ để xem thêm.'
                : tab === 'unread'
                  ? 'Thông báo mới sẽ hiện ở đây và trên chuông ở thanh đầu trang.'
                  : 'Thông báo đã lưu trữ không còn hiện trong hộp thư chính.'
            }
            action={
              hasFilter ? (
                <Button size="sm" variant="outline" onClick={() => patch({ module: null, severity: null })}>
                  Xoá bộ lọc
                </Button>
              ) : tab === 'unread' ? (
                <Button size="sm" variant="outline" onClick={() => patch({ tab: 'all' })}>
                  Xem tất cả thông báo
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800" role="list" aria-label="Danh sách thông báo">
            {items.map((n) => (
              <div role="listitem" key={n.id}>
                <NotificationRow
                  item={n}
                  onOpen={openItem}
                  onMarkRead={(x) => markRead.mutate(x.id)}
                  onArchive={tab === 'archived' ? undefined : (x) => archive.mutate(x.id)}
                  busy={busy}
                />
              </div>
            ))}
          </div>
        )}
        {!list.isError && (list.data?.totalItems ?? 0) > 0 && (
          <div className="border-t border-slate-100 dark:border-slate-800 px-3 py-1.5">
            <ServerPagination
              page={list.data?.page ?? page}
              pageSize={pageSize}
              totalItems={list.data?.totalItems ?? 0}
              pageSizeOptions={PAGE_SIZES}
              isFetching={list.isFetching}
              itemLabel="thông báo"
              onPageChange={(p) => patch({ page: p > 1 ? String(p) : null }, false)}
              onPageSizeChange={(s) => patch({ size: s === 20 ? null : String(s) })}
            />
          </div>
        )}
      </section>
    </PageContainer>
  );
};
