import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Mail, RefreshCw, Send } from 'lucide-react';
import { Button, CustomSelect, DatePicker, EmptyState, Modal, PageContainer, SearchInput, SideDrawer, StatusBadge, Textarea } from '@/components/common';
import { Can } from '@/components/common/AuthGuards';
import { BlockSkeleton, QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { ServerPagination } from '@/components/common/ServerPagination';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { formatUtcDateTime } from '@/lib/utils';
import { ColumnPicker, Dash, HrmDataTable, useGridColumns, type GridColumn, type SortState } from '@/pages/hrm/components/columns';
import {
  EMAIL_STATUS, categoryLabel, emailAdminService, isResendable, useEmailDetail, useEmailList, useEmailMutation, useEmailSummary,
  type EmailListItem, type EmailListQuery, type EmailStatus,
} from './api';
import { useViewportFitHeight } from '@/hooks/useViewportFitHeight';

const STATUS_ORDER: EmailStatus[] = ['Failed', 'Pending', 'Dropped', 'Skipped', 'Sent', 'Cancelled'];

const COLUMNS: GridColumn<EmailListItem>[] = [
  {
    id: 'status', label: 'Trạng thái', defaultVisible: true, sortKey: 'status',
    render: (r) => <StatusBadge status={r.status} label={EMAIL_STATUS[r.status]?.label ?? r.status} tone={EMAIL_STATUS[r.status]?.tone ?? 'neutral'} size="sm" />,
  },
  { id: 'subject', label: 'Tiêu đề', defaultVisible: true, sortKey: 'subject', render: (r) => <span className="block max-w-[28rem] truncate" title={r.subject}>{r.subject}</span> },
  { id: 'category', label: 'Loại mail', defaultVisible: true, sortKey: 'category', render: (r) => <span className="whitespace-nowrap">{categoryLabel(r.category)}</span> },
  { id: 'created', label: 'Tạo lúc', defaultVisible: true, sortKey: 'created', render: (r) => <span className="whitespace-nowrap tabular-nums">{formatUtcDateTime(r.createdAtUtc)}</span> },
  { id: 'sent', label: 'Gửi lúc', defaultVisible: true, sortKey: 'sent', render: (r) => (r.sentAtUtc ? <span className="whitespace-nowrap tabular-nums">{formatUtcDateTime(r.sentAtUtc)}</span> : <Dash />) },
  { id: 'attempts', label: 'Số lần thử', defaultVisible: true, align: 'right', sortKey: 'attempts', render: (r) => <span className="tabular-nums">{r.attempts}</span> },
  {
    id: 'error', label: 'Lỗi gần nhất', defaultVisible: true,
    render: (r) => (r.lastError ? <span className="block max-w-[22rem] truncate text-rose-600 dark:text-rose-400" title={r.lastError}>{r.lastError}</span> : <Dash />),
  },
  { id: 'next', label: 'Thử lại lúc', defaultVisible: false, render: (r) => (r.nextAttemptAtUtc ? <span className="whitespace-nowrap tabular-nums">{formatUtcDateTime(r.nextAttemptAtUtc)}</span> : <Dash />) },
  { id: 'toName', label: 'Tên người nhận', defaultVisible: false, render: (r) => r.toName || <Dash /> },
];

/** Cột sắp xếp phía server (whitelist của sp_Sys_EmailMessage_GetPagedList). */
const SERVER_SORT: Record<string, string> = {
  to: 'ToAddress', subject: 'Subject', category: 'Category', created: 'CreatedAtUtc', sent: 'SentAtUtc', attempts: 'Attempts', status: 'Status',
};

const DEFAULT_QUERY: EmailListQuery = { pageNumber: 1, pageSize: 25 };

/**
 * Quản trị hệ thống → Hàng đợi email: mọi mail hệ thống (nghỉ việc, phỏng vấn nghỉ việc…), trạng thái gửi, lỗi, gửi lại / hủy.
 * `?status=Failed` mở sẵn bộ lọc (liên kết từ "Việc cần làm hôm nay").
 */
export const EmailQueuePage: React.FC = () => {
  // Rule 25 mục 4: chiều cao khung bảng đo theo chỗ còn lại của màn hình, không đoán hằng số.
  const viewportFit = useViewportFitHeight({ minHeight: 300 });
  const [query, setQuery] = useUrlQueryState<EmailListQuery>(
    DEFAULT_QUERY,
    { pageNumber: 'number', pageSize: 'number' },
    ['searchTerm', 'status', 'category', 'createdFrom', 'createdTo', 'sortBy', 'sortOrder', 'pageNumber', 'pageSize']
  );
  const [search, setSearch] = useState(query.searchTerm ?? '');
  const [sort, setSort] = useState<SortState>({ key: 'created', dir: 'desc' });
  const [openId, setOpenId] = useState<string | null>(null);
  const set = (patch: Partial<EmailListQuery>) => setQuery((q) => ({ ...q, pageNumber: 1, ...patch }));

  useEffect(() => {
    const term = search.trim() || undefined;
    const t = setTimeout(() => setQuery((q) => (q.searchTerm === term ? q : { ...q, pageNumber: 1, searchTerm: term })), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const onSort = (next: SortState) => {
    setSort(next);
    set({ sortBy: next ? SERVER_SORT[next.key] : undefined, sortOrder: next ? (next.dir === 'asc' ? 'ASC' : 'DESC') : undefined });
  };

  const { data: summary, refetch: refetchSummary } = useEmailSummary();
  const { data: page, isLoading, isError, error, refetch, isFetching } = useEmailList(query);
  const rows = page?.items ?? [];
  const total = page?.totalItems ?? 0;
  const grid = useGridColumns('shd.system.email-queue.columns.v2', COLUMNS);
  const counts = useMemo(() => Object.fromEntries((summary?.statuses ?? []).map((s) => [s.status, s.count])) as Partial<Record<EmailStatus, number>>, [summary]);
  const resendable = rows.filter(isResendable).map((r) => r.id);
  const resend = useEmailMutation((ids: string[]) => emailAdminService.resend(ids),
    (r) => `Đã đưa ${r.requeued} mail vào hàng đợi gửi lại${r.skipped ? ` · bỏ qua ${r.skipped}` : ''}.`);
  const hasFilter = Boolean(query.searchTerm || query.status || query.category || query.createdFrom || query.createdTo);

  return (
    <PageContainer compact title="Hàng đợi email" subtitle="Mail hệ thống tự gửi — job nền gửi theo lô và tự thử lại khi lỗi"
      breadcrumbs={[{ label: 'Trang chủ', href: '/' }, { label: 'Quản trị hệ thống' }, { label: 'Hàng đợi email' }]}>
      <div className="space-y-2.5">
        {summary && !summary.smtpConfigured && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 short:py-1.5 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="short:truncate" title="Chưa cấu hình máy chủ SMTP (Email:Smtp:Host) — mail đang được ghi thành file ở thư mục thử, người nhận chưa nhận được. Sau khi cấu hình, lọc Ghi ra thư mục thử và bấm Gửi lại.">
              Chưa cấu hình máy chủ SMTP (<code>Email:Smtp:Host</code>) — mail đang được ghi thành file ở thư mục thử, người nhận <b>chưa</b> nhận được. Sau khi cấu hình, lọc “Ghi ra thư mục thử” và bấm Gửi lại.
            </span>
          </div>
        )}

        <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 h-11 short:h-10 shadow-2xs">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none">
            <div className="w-52 shrink-0"><SearchInput value={search} onChange={setSearch} placeholder="Người nhận, tiêu đề" /></div>
            <div className="w-48 shrink-0">
              <CustomSelect size="sm" value={query.status ?? ''} onChange={(v) => set({ status: (v || undefined) as EmailStatus | undefined })} ariaLabel="Trạng thái" placeholder="Mọi trạng thái"
                options={[{ value: '', label: 'Mọi trạng thái' }, ...STATUS_ORDER.map((s) => ({ value: s, label: `${EMAIL_STATUS[s].label} (${(counts[s] ?? 0).toLocaleString('vi-VN')})` }))]} />
            </div>
            <div className="w-56 shrink-0">
              <CustomSelect size="sm" value={query.category ?? ''} onChange={(v) => set({ category: v || undefined })} ariaLabel="Loại mail" placeholder="Mọi loại mail"
                options={[{ value: '', label: 'Mọi loại mail' }, ...(summary?.categories ?? []).map((c) => ({ value: c.category, label: `${categoryLabel(c.category)} (${c.count})` }))]} />
            </div>
            <div className="w-36 shrink-0"><DatePicker size="sm" value={query.createdFrom ?? ''} onChange={(v) => set({ createdFrom: v || undefined })} placeholder="Tạo từ ngày" isClearable /></div>
            <div className="w-36 shrink-0"><DatePicker size="sm" value={query.createdTo ?? ''} onChange={(v) => set({ createdTo: v || undefined })} placeholder="đến" isClearable /></div>
            {hasFilter && (
              <button
                type="button"
                onClick={() => { setSearch(''); setQuery(DEFAULT_QUERY); }}
                className="shrink-0 whitespace-nowrap text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer px-1"
              >
                Xóa lọc
              </button>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Can permission="system.email.manage">
              <Button variant="outline" size="sm" className="gap-1" disabled={resendable.length === 0} isLoading={resend.isPending}
                onClick={() => resend.mutate(resendable)} title="Gửi lại các mail lỗi / ghi ra thư mục thử trên trang này" aria-label="Gửi lại trang này">
                <Send className="h-3.5 w-3.5" /><span className="hidden lg:inline">Gửi lại ({resendable.length})</span>
              </Button>
            </Can>
            <ColumnPicker columns={COLUMNS} state={grid} />
            <Button variant="outline" size="sm" className="h-[26px] w-[26px] p-0" onClick={() => { refetch(); refetchSummary(); }} aria-label="Làm mới" title="Làm mới">
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          {isLoading ? (
            <TableSkeleton rows={8} cols={6} />
          ) : isError ? (
            <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được hàng đợi email" />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<Mail className="h-6 w-6" />}
              className="border-0"
              title={hasFilter ? 'Không có mail nào phù hợp bộ lọc' : 'Hàng đợi email đang trống'}
              description={hasFilter ? 'Thử xóa bộ lọc hoặc mở rộng khoảng thời gian.' : 'Khi hệ thống phát sinh email thông báo, các bản ghi sẽ xuất hiện tại đây.'}
              action={hasFilter ? <Button variant="outline" size="sm" onClick={() => { setSearch(''); setQuery(DEFAULT_QUERY); }}>Xóa bộ lọc</Button> : undefined}
            />
          ) : (
            <div ref={viewportFit.ref} style={viewportFit.style} className="min-h-[300px] overflow-auto short:min-h-[240px]">
              <HrmDataTable rows={rows} rowKey={(r) => r.id} columns={grid.visible} onRowClick={(r) => setOpenId(r.id)}
                serverSort={{ sort, onChange: onSort, keys: Object.keys(SERVER_SORT) }}
                first={{ label: 'Người nhận', sortKey: 'to',
                  render: (r) => <span className="whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{r.toAddress || <span className="text-amber-700 dark:text-amber-400">(không có email)</span>}</span> }} />
            </div>
          )}
          <ServerPagination page={query.pageNumber ?? 1} pageSize={query.pageSize ?? 25} totalItems={total} isFetching={isFetching} itemLabel="mail"
            onPageChange={(p) => setQuery((q) => ({ ...q, pageNumber: p }))} onPageSizeChange={(size) => set({ pageSize: size })} />
        </div>
      </div>
      <EmailMessageDrawer id={openId} onClose={() => setOpenId(null)} maxAttempts={summary?.maxAttempts ?? 5} />
    </PageContainer>
  );
};

const Fact: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="grid grid-cols-[8.5rem_1fr] gap-2 py-1 text-sm">
    <span className="text-slate-500 dark:text-slate-400">{label}</span>
    <span className="min-w-0 break-words text-slate-800 dark:text-slate-100">{children}</span>
  </div>
);

/** Chi tiết một mail: thông tin gửi + nội dung (khung cô lập, không chạy script) + Gửi lại / Hủy. */
const EmailMessageDrawer: React.FC<{ id: string | null; onClose: () => void; maxAttempts: number }> = ({ id, onClose, maxAttempts }) => {
  const { data: m, isLoading } = useEmailDetail(id);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const resend = useEmailMutation((ids: string[]) => emailAdminService.resend(ids), () => 'Đã đưa mail vào hàng đợi gửi lại.');
  const cancel = useEmailMutation((v: { id: string; reason: string; rowVersionBase64?: string | null }) =>
    emailAdminService.cancel(v.id, { reason: v.reason, rowVersionBase64: v.rowVersionBase64 }), () => 'Đã hủy mail.');
  const st = m ? EMAIL_STATUS[m.status] : undefined;

  return (
    <SideDrawer isOpen={Boolean(id)} onClose={onClose} title={m?.subject ?? 'Email'} subtitle={m ? categoryLabel(m.category) : undefined}
      footer={m && (m.canResend || m.canCancel) ? (
        <div className="flex justify-end gap-2">
          {m.canCancel && <Button variant="outline" onClick={() => { setReason(''); setCancelOpen(true); }}>Hủy mail</Button>}
          {m.canResend && <Button isLoading={resend.isPending} onClick={() => resend.mutate([m.id])}><Send className="mr-1 h-4 w-4" /> Gửi lại</Button>}
        </div>
      ) : undefined}>
      {isLoading || !m ? (
        <BlockSkeleton blocks={2} />
      ) : (
        <div className="space-y-4">
          <section className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <Fact label="Trạng thái">
              {st ? <span className="inline-flex flex-wrap items-center gap-2" title={st.hint || undefined}><StatusBadge status={m.status} label={st.label} tone={st.tone} size="sm" /></span> : m.status}
            </Fact>
            <Fact label="Người nhận">{m.toAddress || '—'}{m.toName ? ` (${m.toName})` : ''}</Fact>
            {m.toUserName && <Fact label="Tài khoản">{m.toUserName}</Fact>}
            <Fact label="Tạo lúc"><span className="tabular-nums">{formatUtcDateTime(m.createdAtUtc)}</span></Fact>
            {m.sentAtUtc && <Fact label="Gửi lúc"><span className="tabular-nums">{formatUtcDateTime(m.sentAtUtc)}</span></Fact>}
            <Fact label="Số lần thử"><span className="tabular-nums">{m.attempts} / {maxAttempts}</span></Fact>
            {m.nextAttemptAtUtc && m.status === 'Pending' && <Fact label="Thử lại lúc"><span className="tabular-nums">{formatUtcDateTime(m.nextAttemptAtUtc)}</span></Fact>}
            {m.lastError && <Fact label="Lỗi / ghi chú"><span className="text-rose-600 dark:text-rose-400">{m.lastError}</span></Fact>}
          </section>
          <section>
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Nội dung</h3>
            <iframe title="Nội dung email" sandbox="" srcDoc={m.bodyHtml} className="h-[420px] w-full rounded-xl border border-slate-200 bg-white dark:border-slate-800" />
          </section>
        </div>
      )}

      <Modal isOpen={cancelOpen} onClose={() => setCancelOpen(false)} title="Hủy mail chưa gửi" size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCancelOpen(false)}>Đóng</Button>
            <Button variant="danger" disabled={!reason.trim()} isLoading={cancel.isPending}
              onClick={async () => {
                if (!m) return;
                try { await cancel.mutateAsync({ id: m.id, reason: reason.trim(), rowVersionBase64: m.rowVersionBase64 }); setCancelOpen(false); } catch { /* toast đã hiện */ }
              }}>Hủy mail</Button>
          </div>
        }>
        <Textarea id="email-cancel-reason" label="Lý do hủy *" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Modal>
    </SideDrawer>
  );
};
