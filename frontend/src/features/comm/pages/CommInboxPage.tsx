import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, Inbox, Link2, Loader2, MessageCircle, Search, SendHorizontal, UserCheck, X } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Textarea } from '@/components/common/Input';
import { MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useHasPermission } from '@/hooks/usePermission';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { CONTROL_FOCUS, CONTROL_HEIGHT } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { formatDateTimeVi } from '@/features/crm/crmHelpers';
import { conversationReplyState, conversationTitle, getBlockReasonMeta, INBOX_VIEW_LABELS, INBOX_VIEWS, parseInboxView } from '../hubHelpers';
import { toastCommError, useAssignConversation, useConversationMessages, useConversations, useMarkConversationRead, useSendMessage } from '../hooks';
import { COMM_PERMISSIONS, type CommConversationDto, type CommMessageListItemDto } from '../types';
import { BrandSelect, LeadPicker, type PickedLead } from '../components/CommUi';
import { MessageStatusCell, WindowBadge } from '../components/HubUi';
import { MessageDetailDrawer } from '../components/MessageDetailDrawer';

const PAGE_STEP = 30;

/** "10:24" hôm nay, "dd/MM" ngày khác. */
const shortTime = (v?: string | null) => {
  const full = formatDateTimeVi(v, '');
  if (!full) return '';
  const today = formatDateTimeVi(new Date(), '').slice(0, 10);
  return full.startsWith(today) ? full.slice(11) : full.slice(0, 5);
};

// ------------------------------------------------------------------ danh sách hội thoại

const ConversationItem: React.FC<{ c: CommConversationDto; active: boolean; onClick: () => void }> = ({ c, active, onClick }) => {
  const title = conversationTitle(c);
  const last = [c.lastInboundAtUtc, c.lastOutboundAtUtc].filter(Boolean).sort().pop();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'true' : undefined}
      className={cn(
        'w-full text-left px-3 py-2 flex gap-2.5 min-w-0 border-l-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500/40',
        active ? 'bg-blue-50/80 dark:bg-sky-950/40 border-blue-600 dark:border-sky-400' : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60'
      )}
    >
      <span className="w-8 h-8 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 flex items-center justify-center text-xs font-semibold shrink-0 uppercase" aria-hidden>
        {title.trim().charAt(0) || 'Z'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 min-w-0">
          <span className={cn('text-[13px] truncate', c.unreadCount > 0 ? 'font-semibold text-slate-900 dark:text-slate-50' : 'font-medium text-slate-800 dark:text-slate-100')}>{title}</span>
          <span className="ml-auto text-[11px] text-slate-500 tabular-nums shrink-0">{shortTime(last)}</span>
        </span>
        <span className="flex items-center gap-1.5 min-w-0 mt-0.5">
          <span className={cn('text-xs truncate flex-1 min-w-0', c.unreadCount > 0 ? 'text-slate-800 dark:text-slate-200' : 'text-slate-500')}>{c.lastMessagePreview || '—'}</span>
          {c.unreadCount > 0 && (
            <span className="min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-full bg-blue-600 text-white text-[11px] font-semibold tabular-nums shrink-0" aria-label={`${c.unreadCount} tin chưa đọc`}>
              {c.unreadCount > 99 ? '99+' : c.unreadCount}
            </span>
          )}
        </span>
        <span className="flex items-center gap-1.5 min-w-0 mt-1">
          <WindowBadge windowOpen={c.windowOpen} lastInboundAtUtc={c.lastInboundAtUtc} compact />
          {c.leadId ? (
            <span className="text-[11px] text-slate-500 truncate min-w-0">
              <span className="tabular-nums">{c.leadCode}</span>
              {c.assignedToName ? ` · ${c.assignedToName}` : ''}
            </span>
          ) : (
            <StatusBadge status="Unassigned" label="Chưa gán lead" tone="warning" size="sm" />
          )}
          <span className="ml-auto text-[10px] font-mono text-slate-400 shrink-0">{c.brandCode}</span>
        </span>
      </span>
    </button>
  );
};

// ------------------------------------------------------------------ gán vào lead

const AssignDialog: React.FC<{ conversation: CommConversationDto | null; onClose: () => void }> = ({ conversation, onClose }) => {
  const [lead, setLead] = useState<PickedLead | null>(null);
  const assign = useAssignConversation();
  useEffect(() => {
    if (!conversation) return;
    setLead(null);
    assign.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation?.id]);
  const submit = async () => {
    if (!conversation || !lead) return;
    try {
      await assign.mutateAsync({ id: conversation.id, leadId: lead.id, leadLabel: lead.label });
      onClose();
    } catch {
      /* banner */
    }
  };
  return (
    <Modal
      isOpen={Boolean(conversation)}
      onClose={onClose}
      size="md"
      title="Gán hội thoại vào lead"
      description={conversation ? `${conversationTitle(conversation)} · Zalo OA ${conversation.brandCode}` : undefined}
      isDirty={Boolean(lead) && !assign.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={assign.isPending}>
            Huỷ
          </Button>
          <Button icon={Link2} loading={assign.isPending} disabled={!lead} onClick={() => void submit()}>
            Gán vào lead
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <MutationErrorBanner error={assign.error} />
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Hệ thống lưu ánh xạ tài khoản Zalo này với lead: tin đến sau tự vào đúng lead và người phụ trách. Chỉ lead trong phạm vi bạn được xem.
        </p>
        <div>
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">Lead</span>
          <LeadPicker value={lead} onChange={setLead} />
        </div>
      </div>
    </Modal>
  );
};

// ------------------------------------------------------------------ luồng tin

const Bubble: React.FC<{ m: CommMessageListItemDto; onOpen: () => void }> = ({ m, onOpen }) => {
  const inbound = m.direction === 'In';
  return (
    <li className={cn('flex min-w-0', inbound ? 'justify-start' : 'justify-end')}>
      <button
        type="button"
        onClick={onOpen}
        title="Xem chi tiết tin"
        className={cn(
          'max-w-[85%] sm:max-w-[70%] text-left rounded-2xl px-3 py-2 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
          inbound
            ? 'rounded-tl-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
            : m.status === 'Blocked' || m.status === 'Failed'
              ? 'rounded-tr-sm bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 text-slate-800 dark:text-slate-100'
              : 'rounded-tr-sm bg-blue-600 text-white'
        )}
      >
        <span className="block text-[13px] whitespace-pre-wrap break-words">{m.renderedBody}</span>
        <span className={cn('mt-1 flex items-center gap-1.5 text-[11px] tabular-nums', inbound || m.status === 'Blocked' || m.status === 'Failed' ? 'text-slate-500' : 'text-blue-100')}>
          {!inbound && m.senderName && <span className="truncate">{m.senderName} ·</span>}
          <span className="shrink-0">{formatDateTimeVi(m.createdAtUtc)}</span>
          {!inbound && (m.status === 'Blocked' || m.status === 'Failed') && <MessageStatusCell status={m.status} blockReason={m.blockReason} />}
          {!inbound && m.status !== 'Blocked' && m.status !== 'Failed' && <span className="shrink-0 opacity-90">· {m.status === 'Read' ? 'Đã xem' : m.status === 'Delivered' ? 'Đã tới khách' : m.status === 'Sent' ? 'Đã gửi' : 'Đang gửi'}</span>}
        </span>
      </button>
    </li>
  );
};

interface ThreadProps {
  conversation: CommConversationDto;
  canSend: boolean;
  canManage: boolean;
  onBack?: () => void;
  onAssign: () => void;
  onOpenMessage: (id: string) => void;
}

const Thread: React.FC<ThreadProps> = ({ conversation: c, canSend, canManage, onBack, onAssign, onOpenMessage }) => {
  const q = useConversationMessages(c.id);
  const markRead = useMarkConversationRead();
  const send = useSendMessage();
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const markedRef = useRef<string | null>(null);
  const reply = conversationReplyState(c, canSend);
  const items = q.data ?? [];

  useEffect(() => setText(''), [c.id]);
  useEffect(() => {
    if (c.unreadCount > 0 && markedRef.current !== c.id) {
      markedRef.current = c.id;
      markRead.mutate(c.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.id, c.unreadCount]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [items.length, c.id]);

  const submit = async () => {
    if (!reply.canReply || !c.leadId || !text.trim()) return;
    try {
      const r = await send.mutateAsync({ leadId: c.leadId, channel: 'ZaloOa', body: text.trim() });
      if (r.status === 'Blocked') {
        const m = getBlockReasonMeta(r.blockReason ?? r.preview?.blockReason);
        toast.warning(`Tin bị chặn: ${m.label}`, { description: r.preview?.blockMessage || m.description || undefined });
      } else {
        setText('');
      }
    } catch (e) {
      toastCommError(e, 'Không gửi được tin trả lời.');
    }
  };

  return (
    <div className="flex flex-col min-h-0 h-full min-w-0">
      <div className="flex items-center gap-2 px-3 py-2 short:py-1.5 border-b border-slate-200 dark:border-slate-800 min-w-0">
        {onBack && (
          <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={onBack} aria-label="Quay lại danh sách hội thoại" title="Quay lại danh sách hội thoại" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold truncate text-slate-900 dark:text-slate-100">{conversationTitle(c)}</p>
          <p className="text-[11px] text-slate-500 truncate">
            {c.leadId ? (
              <Link to={`/crm/leads/${c.leadId}`} className="text-blue-700 dark:text-sky-300 hover:underline">
                <span className="tabular-nums">{c.leadCode}</span>
                {c.leadName ? ` · ${c.leadName}` : ''}
              </Link>
            ) : (
              <span className="text-amber-700 dark:text-amber-300">Chưa gán lead</span>
            )}
            {c.assignedToName && (
              <span className="hidden sm:inline">
                {' '}
                · <UserCheck className="w-3 h-3 inline -mt-0.5" /> {c.assignedToName}
              </span>
            )}
            <span className="hidden md:inline"> · Zalo OA {c.brandCode}</span>
          </p>
        </div>
        <WindowBadge windowOpen={c.windowOpen} lastInboundAtUtc={c.lastInboundAtUtc} />
        {!c.leadId && canManage && (
          <Button size="sm" icon={Link2} onClick={onAssign} aria-label="Gán vào lead" title="Gán hội thoại vào lead">
            <span className="hidden sm:inline">Gán vào lead</span>
          </Button>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto bg-slate-50/70 dark:bg-slate-950/40 px-3 py-3">
        {q.isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className={cn('h-12 rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse', i % 2 ? 'ml-auto w-2/3' : 'w-1/2')} />
            ))}
          </div>
        ) : q.isError ? (
          <QueryErrorState compact error={q.error} onRetry={() => void q.refetch()} title="Không tải được tin nhắn" />
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">Chưa có tin nhắn trong hội thoại.</p>
        ) : (
          <ol className="space-y-2" aria-label="Tin nhắn">
            {items.map((m) => (
              <Bubble key={m.id} m={m} onOpen={() => onOpenMessage(m.id)} />
            ))}
          </ol>
        )}
        <div ref={endRef} />
      </div>

      <div className="border-t border-slate-200 dark:border-slate-800 p-2.5 short:p-2 space-y-1.5">
        {reply.reason && <p className="text-[11px] text-slate-500">{reply.reason}</p>}
        <div className="flex items-end gap-2 min-w-0">
          <Textarea
            aria-label="Nội dung trả lời"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void submit();
              }
            }}
            rows={2}
            disabled={!reply.canReply || send.isPending}
            placeholder={reply.canReply ? 'Trả lời qua Zalo OA… (Ctrl+Enter để gửi)' : 'Không trả lời được'}
            className="resize-none min-h-[60px] short:min-h-[44px]"
          />
          <Button icon={SendHorizontal} loading={send.isPending} disabled={!reply.canReply || !text.trim()} onClick={() => void submit()} aria-label="Gửi trả lời" title="Gửi trả lời">
            <span className="hidden sm:inline">Gửi</span>
          </Button>
        </div>
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ trang

/**
 * SCR-CRM-15 — Hộp thư khách hàng (Zalo OA, FEAT-17): danh sách hội thoại (Của tôi / Chưa gán / Tất cả, chưa đọc, cửa sổ trả lời)
 * + luồng tin; trả lời tự do chỉ khi đã gán lead và cửa sổ đang mở; gán hội thoại chưa gán vào lead (comm.inbox.manage).
 * < md: một khung, có nút quay lại. Trạng thái xem / tìm / thương hiệu / hội thoại đang mở giữ trên URL.
 */
export const CommInboxPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const view = parseInboxView(params.get('view'));
  const searchTerm = params.get('q')?.trim() || undefined;
  const brandCode = params.get('brand')?.trim().toUpperCase() || undefined;
  const openId = params.get('c');
  const [pageSize, setPageSize] = useState(PAGE_STEP);
  const [searchText, setSearchText] = useState(searchTerm ?? '');
  const [assignFor, setAssignFor] = useState<CommConversationDto | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const wide = useMediaQuery('(min-width: 768px)');
  const canSend = useHasPermission(COMM_PERMISSIONS.messageSend);
  const canManage = useHasPermission(COMM_PERMISSIONS.inboxManage);

  useEffect(() => setSearchText(searchTerm ?? ''), [searchTerm]);
  useEffect(() => setPageSize(PAGE_STEP), [view, searchTerm, brandCode]);

  const query = useMemo(() => ({ view, searchTerm, brandCode, pageNumber: 1, pageSize }), [view, searchTerm, brandCode, pageSize]);
  const q = useConversations(query);
  const list = q.data?.items ?? [];
  const total = q.data?.totalItems ?? 0;
  const selected = openId ? list.find((c) => c.id === openId) ?? null : null;

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const showList = wide || !openId;
  const showThread = wide || Boolean(openId);

  return (
    <PageContainer
      compact
      title="Hộp thư khách hàng"
      subtitle="Hội thoại Zalo OA với khách: tin đến theo người phụ trách, hàng chờ tin chưa gán lead, trả lời tự do trong cửa sổ tương tác."
      breadcrumbs={[{ label: 'CRM' }, { label: 'Hộp thư khách hàng' }]}
      headerMeta={q.data ? <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">{total.toLocaleString('vi-VN')} hội thoại</span> : undefined}
    >
      <div className="flex h-[calc(100dvh-150px)] min-h-[360px] short:h-[calc(100dvh-100px)] short:min-h-[300px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden min-w-0">
        {showList && (
          <aside className={cn('flex flex-col min-h-0 min-w-0 border-slate-200 dark:border-slate-800', wide ? 'w-72 lg:w-80 xl:w-96 shrink-0 border-r' : 'w-full')} aria-label="Danh sách hội thoại">
            <div className="p-2 space-y-1.5 border-b border-slate-200 dark:border-slate-800">
              <div role="tablist" aria-label="Chế độ xem" className="flex h-[26px] rounded-md border border-slate-200 dark:border-slate-700 p-0.5">
                {INBOX_VIEWS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="tab"
                    aria-selected={view === v}
                    onClick={() => update({ view: v === 'Mine' ? null : v, c: null })}
                    className={cn(
                      'flex-1 px-2 rounded text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                      view === v ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    )}
                  >
                    {INBOX_VIEW_LABELS[v]}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5 min-w-0">
                <form
                  className="relative flex-1 min-w-0"
                  onSubmit={(e) => {
                    e.preventDefault();
                    update({ q: searchText.trim() || null });
                  }}
                >
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
                  <input
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    onBlur={() => searchText.trim() !== (searchTerm ?? '') && update({ q: searchText.trim() || null })}
                    placeholder="Tìm tên, lead…"
                    aria-label="Tìm hội thoại"
                    className={cn('w-full pl-8 pr-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none', CONTROL_HEIGHT.sm, CONTROL_FOCUS)}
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
                <BrandSelect ariaLabel="Lọc theo thương hiệu" value={brandCode ?? null} onChange={(v) => update({ brand: v || null, c: null })} isClearable placeholder="Mọi TH" size="sm" containerClassName="w-28 shrink-0" activeOnly={false} />
              </div>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto">
              {q.isLoading ? (
                <div className="p-2 space-y-2">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-14 rounded-md bg-slate-100 dark:bg-slate-800 animate-pulse" />
                  ))}
                </div>
              ) : q.isError ? (
                <QueryErrorState compact error={q.error} onRetry={() => void q.refetch()} title="Không tải được hội thoại" className="m-2" />
              ) : list.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <Inbox className="w-6 h-6 mx-auto text-slate-400" />
                  <p className="mt-2 text-[13px] font-medium text-slate-700 dark:text-slate-200">
                    {searchTerm || brandCode ? 'Không có hội thoại phù hợp' : view === 'Unassigned' ? 'Không có tin chưa gán' : view === 'Mine' ? 'Chưa có hội thoại của bạn' : 'Chưa có hội thoại'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {searchTerm || brandCode ? 'Thử bỏ bớt bộ lọc.' : 'Khi khách nhắn đến Zalo OA, hội thoại sẽ hiện ở đây.'}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {list.map((c) => (
                    <li key={c.id}>
                      <ConversationItem c={c} active={c.id === openId} onClick={() => update({ c: c.id })} />
                    </li>
                  ))}
                  {list.length < total && (
                    <li className="p-2">
                      <Button size="sm" variant="outline" className="w-full" loading={q.isFetching} onClick={() => setPageSize((s) => s + PAGE_STEP)}>
                        Tải thêm ({(total - list.length).toLocaleString('vi-VN')})
                      </Button>
                    </li>
                  )}
                </ul>
              )}
            </div>
          </aside>
        )}

        {showThread && (
          <section className="flex-1 min-w-0 min-h-0" aria-label="Hội thoại">
            {selected ? (
              <Thread
                conversation={selected}
                canSend={canSend}
                canManage={canManage}
                onBack={wide ? undefined : () => update({ c: null })}
                onAssign={() => setAssignFor(selected)}
                onOpenMessage={setDetailId}
              />
            ) : openId && q.isFetching ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 gap-1.5">
                <Loader2 className="w-4 h-4 animate-spin" /> Đang tải hội thoại…
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center px-6 text-center">
                <MessageCircle className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                <p className="mt-2 text-[13px] font-medium text-slate-700 dark:text-slate-200">{openId ? 'Không tìm thấy hội thoại trong danh sách' : 'Chọn một hội thoại'}</p>
                <p className="mt-1 text-xs text-slate-500 max-w-sm">
                  {openId ? 'Hội thoại có thể thuộc chế độ xem khác hoặc đã được gán.' : 'Tin chưa đọc in đậm; "Chưa gán lead" cần gán trước khi trả lời.'}
                </p>
                {openId && !wide && (
                  <Button size="sm" variant="outline" className="mt-3" icon={ArrowLeft} onClick={() => update({ c: null })}>
                    Về danh sách
                  </Button>
                )}
              </div>
            )}
          </section>
        )}
      </div>
      <AssignDialog conversation={assignFor} onClose={() => setAssignFor(null)} />
      <MessageDetailDrawer messageId={detailId} onClose={() => setDetailId(null)} onOpenMessage={setDetailId} />
    </PageContainer>
  );
};
