import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarClock, ChevronDown, EyeOff, History, Loader2, PhoneCall, RefreshCw, Send, StickyNote, X } from 'lucide-react';
import { Card } from '@/components/common/Card';
import { Button } from '@/components/common/Button';
import { QueryErrorState } from '@/components/common/QueryState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useHasPermission } from '@/hooks/usePermission';
import { CONTROL_HEIGHT, CONTROL_RADIUS, CONTROL_TEXT } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { formatDateTimeVi } from '../crmHelpers';
import {
  formatFollowUp,
  formatTimelineRelative,
  formatTimelineTime,
  formatTimelineTitle,
  getTimelineBadge,
  getTimelineChannelLabel,
  getTimelineTypeMeta,
  groupTimelineByDay,
  isLongDetail,
  mergeTimelinePages,
  parseTimelineUtc,
  TIMELINE_GROUPS,
  timelineGroupTypesParam,
  timelineItemKey,
  type QuickLogState,
  type TimelineColor,
  type TimelineGroupKey,
} from '../timelineHelpers';
import { TIMELINE_KEYS, useCrmTimeline } from '../timelineHooks';
import type { CrmTimelineItemDto } from '../timelineTypes';
import { ConsultationComposer } from './ConsultationComposer';
import { TimelineQuickNoteModal, type QuickNoteMode } from './TimelineQuickNoteModal';
import { COMM_PERMISSIONS } from '@/features/comm/types';
import { MessageDetailDrawer } from '@/features/comm/components/MessageDetailDrawer';
import { SendMessageDrawer } from '@/features/comm/components/SendMessageDrawer';

const COLOR_CLASSES: Record<TimelineColor, string> = {
  sky: 'bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-300',
  blue: 'bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300',
  indigo: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300',
  violet: 'bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-300',
  amber: 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300',
  emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300',
  rose: 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300',
  teal: 'bg-teal-50 text-teal-600 dark:bg-teal-950/50 dark:text-teal-300',
  slate: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

const CHIP = cn('shrink-0 whitespace-nowrap border px-2.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40', CONTROL_HEIGHT.xs, CONTROL_TEXT.xs, CONTROL_RADIUS);

interface Props {
  leadId: string;
  /** Trang cơ hội: dòng thời gian theo phạm vi cơ hội; Gửi tin dùng bối cảnh cơ hội. */
  opportunityId?: string | null;
  /** "LD-… · Tên" — phụ đề drawer gửi tin. */
  targetLabel?: string;
  /** Quyền / điều kiện ghi nhật ký + ghi chú (quickLogState). */
  logState: QuickLogState;
  /** Tên giai đoạn theo mã (trang cơ hội) để dịch tiêu đề "Cơ hội …: QUOTE → CONTRACT_SIGNED". */
  stageNames?: Record<string, string>;
  /** Drawer gửi tin do trang điều khiển (nút "Gửi tin" trên header dùng chung). */
  sendOpen: boolean;
  onSendOpenChange: (open: boolean) => void;
  /** Mốc tour hướng dẫn (data-tour) đặt trên hàng thao tác nhanh. */
  quickActionsTourId?: string;
  className?: string;
}

const TimelineSkeleton = () => (
  <div className="space-y-3" aria-busy aria-label="Đang tải dòng thời gian">
    {[0, 1, 2, 3].map((i) => (
      <div key={i} className="flex gap-3">
        <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 animate-pulse shrink-0" />
        <div className="flex-1 space-y-1.5">
          <div className="h-3.5 w-2/3 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
          <div className="h-3 w-1/2 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
        </div>
      </div>
    ))}
  </div>
);

const TimelineEntry: React.FC<{
  item: CrmTimelineItemDto;
  stageNames?: Record<string, string>;
  showOpportunityLink: boolean;
  onOpenMessage: (id: string) => void;
}> = ({ item, stageNames, showOpportunityLink, onOpenMessage }) => {
  const [expanded, setExpanded] = useState(false);
  const meta = getTimelineTypeMeta(item);
  const Icon = meta.icon;
  const badge = getTimelineBadge(item);
  const channel = getTimelineChannelLabel(item);
  const title = formatTimelineTitle(item, stageNames);
  const relative = formatTimelineRelative(item.occurredAtUtc);
  const long = isLongDetail(item.detail);
  const isMessage = item.refType === 'CommMessage' && Boolean(item.refId);
  const followUp = item.followUpAtUtc ? formatFollowUp(item.followUpAtUtc) : '';
  const followUpDate = parseTimelineUtc(item.followUpAtUtc);
  const followUpPast = followUpDate ? followUpDate.getTime() < Date.now() && !/T00:00:00/.test(item.followUpAtUtc ?? '') : false;

  return (
    <li className="relative pl-10 min-w-0">
      <span className={cn('absolute left-0 top-0 w-7 h-7 rounded-full flex items-center justify-center ring-4 ring-white dark:ring-slate-800', COLOR_CLASSES[meta.color])} title={meta.label}>
        <Icon className="w-3.5 h-3.5" aria-hidden />
        <span className="sr-only">{meta.label}</span>
      </span>
      <div className="flex items-start gap-2 min-w-0">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            {isMessage ? (
              <button
                type="button"
                onClick={() => onOpenMessage(item.refId as string)}
                className="text-[13px] font-medium text-blue-700 dark:text-sky-300 hover:underline text-left break-words min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded"
                title="Xem chi tiết tin"
              >
                {title}
              </button>
            ) : (
              <span className="text-[13px] font-medium text-slate-800 dark:text-slate-100 break-words min-w-0">{title}</span>
            )}
            {badge && (
              <span title={badge.title} className="inline-flex shrink-0">
                <StatusBadge status={item.status ?? item.subType ?? badge.label} label={badge.label} tone={badge.tone} size="sm" />
              </span>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-x-1.5 gap-y-0.5 flex-wrap text-[11px] text-slate-500 dark:text-slate-400 min-w-0">
            <span className="truncate max-w-full">{item.actorName ?? 'Hệ thống'}</span>
            {channel && (
              <>
                <span aria-hidden>·</span>
                <span className="truncate">{channel}</span>
              </>
            )}
            {item.opportunityCode && (
              <>
                <span aria-hidden>·</span>
                {showOpportunityLink && item.refType === 'CrmOpportunity' && item.refId ? (
                  <Link to={`/crm/opportunities/${item.refId}`} className="tabular-nums text-blue-700 dark:text-sky-300 hover:underline">
                    {item.opportunityCode}
                  </Link>
                ) : (
                  <span className="tabular-nums">{item.opportunityCode}</span>
                )}
              </>
            )}
            {item.address && (
              <>
                <span aria-hidden>·</span>
                <span className="tabular-nums truncate" title={item.isMasked ? 'Đã che theo quyền xem thông tin cá nhân' : undefined}>
                  {item.address}
                </span>
              </>
            )}
          </div>
        </div>
        {/* Giờ tương đối nói lại giờ đã hiện (ngày ở tiêu đề nhóm) — chỉ giữ trong title (Rule 25 mục 6). */}
        <time
          className="shrink-0 text-right text-[11px] text-slate-500 dark:text-slate-400 tabular-nums leading-tight"
          dateTime={item.occurredAtUtc}
          title={relative ? `${formatDateTimeVi(item.occurredAtUtc)} · ${relative}` : formatDateTimeVi(item.occurredAtUtc)}
        >
          {formatTimelineTime(item.occurredAtUtc)}
        </time>
      </div>
      {item.detail && (
        <div className="mt-1">
          <p className={cn('text-[13px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words', !expanded && long && 'line-clamp-3', item.isMasked && 'italic text-slate-500 dark:text-slate-400')}>
            {item.detail}
          </p>
          {long && (
            <button type="button" onClick={() => setExpanded((x) => !x)} className="mt-0.5 text-[11px] font-medium text-blue-700 dark:text-sky-300 hover:underline">
              {expanded ? 'Thu gọn' : 'Xem đầy đủ'}
            </button>
          )}
        </div>
      )}
      {followUp && (
        <div className={cn('mt-1 inline-flex items-center gap-1 text-[11px] font-medium', followUpPast ? 'text-slate-500' : 'text-amber-700 dark:text-amber-300')}>
          <CalendarClock className="w-3 h-3" aria-hidden /> Hẹn gọi lại {followUp}
        </div>
      )}
    </li>
  );
};

/**
 * SCR-CRM-09 (FEAT-27 — B6): Dòng thời gian hợp nhất của lead / cơ hội — nhật ký, ghi chú, tin nhắn, trạng thái, đồng ý, SLA,
 * điểm chạm, hợp nhất, gia đình; lọc theo nhóm, gom theo ngày, phân trang con trỏ. Thao tác nhanh ở đầu thẻ:
 * Ghi cuộc gọi (composer hiện có), Gửi tin (drawer B5), Hẹn gọi lại / Ghi chú (nhật ký kênh Note).
 */
export const CrmTimelineCard: React.FC<Props> = ({ leadId, opportunityId, targetLabel, logState, stageNames, sendOpen, onSendOpenChange, quickActionsTourId, className }) => {
  const qc = useQueryClient();
  const canSend = useHasPermission(COMM_PERMISSIONS.messageSend);
  const [group, setGroup] = useState<TimelineGroupKey>('all');
  const [composerOpen, setComposerOpen] = useState(false);
  const [noteMode, setNoteMode] = useState<QuickNoteMode | null>(null);
  const [openMessageId, setOpenMessageId] = useState<string | null>(null);

  const target = useMemo(() => ({ leadId, opportunityId: opportunityId ?? null }), [leadId, opportunityId]);
  const types = timelineGroupTypesParam(group);
  const q = useCrmTimeline(target, types);
  const items = useMemo(() => mergeTimelinePages(q.data?.pages), [q.data?.pages]);
  const days = useMemo(() => groupTimelineByDay(items), [items]);
  const piiMasked = q.data?.pages.some((p) => p.piiMasked) ?? false;
  const groupLabel = TIMELINE_GROUPS.find((g) => g.key === group)?.label ?? '';

  const refreshTimeline = () => void qc.invalidateQueries({ queryKey: TIMELINE_KEYS.all });

  const logDisabledTitle = logState.enabled ? undefined : logState.reason ?? undefined;

  return (
    <>
      <Card
        compact
        className={cn('min-w-0', className)}
        title={
          <span className="inline-flex items-center gap-1.5">
            <History className="w-4 h-4" /> Dòng thời gian
          </span>
        }
        actions={
          <Button
            size="sm"
            variant="ghost"
            icon={q.isFetching && !q.isFetchingNextPage ? Loader2 : RefreshCw}
            onClick={refreshTimeline}
            disabled={q.isFetching}
            aria-label="Làm mới dòng thời gian"
            title="Làm mới"
            className={q.isFetching && !q.isFetchingNextPage ? '[&_svg]:animate-spin' : undefined}
          />
        }
      >
        <div className="space-y-3 min-w-0">
          {/* Thao tác nhanh — một hàng, cuộn ngang khi hẹp */}
          {(logState.visible || canSend) && (
            <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 -mx-0.5 px-0.5 pb-0.5" role="toolbar" aria-label="Thao tác nhanh" data-tour={quickActionsTourId}>
              {logState.visible && (
                <Button
                  size="sm"
                  variant={composerOpen ? 'primary' : 'outline'}
                  icon={PhoneCall}
                  className="shrink-0"
                  disabled={!logState.enabled}
                  aria-expanded={composerOpen}
                  aria-label="Ghi cuộc gọi"
                  title={logDisabledTitle ?? 'Ghi nhận cuộc gọi / buổi gặp'}
                  onClick={() => setComposerOpen((x) => !x)}
                >
                  <span className="hidden sm:inline">Ghi cuộc gọi</span>
                </Button>
              )}
              {canSend && (
                <Button size="sm" variant="outline" icon={Send} className="shrink-0" aria-label="Gửi tin" title="Gửi tin Zalo / SMS / Email cho khách" onClick={() => onSendOpenChange(true)}>
                  <span className="hidden sm:inline">Gửi tin</span>
                </Button>
              )}
              {logState.visible && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    icon={CalendarClock}
                    className="shrink-0"
                    disabled={!logState.enabled}
                    aria-label="Hẹn gọi lại"
                    title={logDisabledTitle ?? 'Đặt lịch nhắc gọi lại'}
                    onClick={() => setNoteMode('followup')}
                  >
                    <span className="hidden sm:inline">Hẹn gọi lại</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    icon={StickyNote}
                    className="shrink-0"
                    disabled={!logState.enabled}
                    aria-label="Ghi chú"
                    title={logDisabledTitle ?? 'Ghi chú nội bộ (không tính là liên hệ khách)'}
                    onClick={() => setNoteMode('note')}
                  >
                    <span className="hidden sm:inline">Ghi chú</span>
                  </Button>
                </>
              )}
              {!logState.enabled && logState.reason && <span className="hidden md:inline text-[11px] text-slate-500 truncate min-w-0">{logState.reason}</span>}
            </div>
          )}

          {/* Khung ghi cuộc gọi: ẩn bằng CSS để giữ bản nháp khi thu gọn */}
          {logState.enabled && (
            <div className={cn('rounded-md border border-slate-200 dark:border-slate-700 p-3 min-w-0', !composerOpen && 'hidden')}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Ghi nhận tư vấn</span>
                <Button size="xs" variant="ghost" icon={X} aria-label="Thu gọn khung ghi" title="Thu gọn (giữ bản nháp)" onClick={() => setComposerOpen(false)} />
              </div>
              <ConsultationComposer leadId={leadId} onSaved={() => setComposerOpen(false)} />
            </div>
          )}

          {/* Chip lọc theo nhóm — một hàng, cuộn ngang */}
          <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 pb-0.5" role="radiogroup" aria-label="Lọc theo loại">
            {TIMELINE_GROUPS.map((g) => {
              const active = g.key === group;
              return (
                <button
                  key={g.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setGroup(g.key)}
                  className={cn(
                    CHIP,
                    active
                      ? 'border-blue-600 bg-blue-600 text-white dark:border-sky-500 dark:bg-sky-600'
                      : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:bg-blue-50/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  )}
                >
                  {g.label}
                </button>
              );
            })}
          </div>

          {piiMasked && (
            <p className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden /> Một số nội dung (SĐT, email, nội dung tin) đã được ẩn theo quyền xem thông tin cá nhân.
            </p>
          )}

          {q.isLoading ? (
            <TimelineSkeleton />
          ) : q.isError ? (
            <QueryErrorState compact error={q.error} onRetry={() => void q.refetch()} title="Không tải được dòng thời gian" />
          ) : items.length === 0 ? (
            <div className="py-6 text-center">
              <History className="mx-auto w-6 h-6 text-slate-300 dark:text-slate-600" aria-hidden />
              <p className="mt-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">{group === 'all' ? 'Chưa có hoạt động nào' : `Không có mục “${groupLabel}”`}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {group === 'all'
                  ? logState.enabled
                    ? 'Ghi cuộc gọi, gửi tin hoặc ghi chú — mọi hoạt động sẽ hiện ở đây.'
                    : 'Hoạt động với khách sẽ hiện ở đây.'
                  : 'Thử nhóm khác hoặc xem tất cả.'}
              </p>
              {group !== 'all' && (
                <Button size="sm" variant="outline" className="mt-2" onClick={() => setGroup('all')}>
                  Xem tất cả
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-4 min-w-0">
              {days.map((d) => (
                <section key={d.key} className="min-w-0" aria-label={d.label}>
                  <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{d.label}</h4>
                  <ol className="relative space-y-3 min-w-0 before:absolute before:left-[13px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200 dark:before:bg-slate-700">
                    {d.items.map((it) => (
                      <TimelineEntry key={timelineItemKey(it)} item={it} stageNames={stageNames} showOpportunityLink={!opportunityId} onOpenMessage={setOpenMessageId} />
                    ))}
                  </ol>
                </section>
              ))}
              {q.hasNextPage && (
                <div className="flex justify-center">
                  <Button size="sm" variant="outline" icon={q.isFetchingNextPage ? Loader2 : ChevronDown} disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
                    {q.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm'}
                  </Button>
                </div>
              )}
              {q.isFetchNextPageError && <p className="text-center text-xs text-rose-600">Không tải được trang kế — bấm “Xem thêm” để thử lại.</p>}
            </div>
          )}
        </div>
      </Card>

      {canSend && (
        <SendMessageDrawer
          isOpen={sendOpen}
          onClose={() => {
            onSendOpenChange(false);
            refreshTimeline();
          }}
          leadId={leadId}
          opportunityId={opportunityId}
          targetLabel={targetLabel}
          onOpenMessage={(id) => {
            onSendOpenChange(false);
            refreshTimeline();
            setOpenMessageId(id);
          }}
        />
      )}
      <MessageDetailDrawer messageId={sendOpen ? null : openMessageId} onClose={() => setOpenMessageId(null)} onOpenMessage={setOpenMessageId} />
      {logState.enabled && <TimelineQuickNoteModal mode={noteMode} leadId={leadId} onClose={() => setNoteMode(null)} />}
    </>
  );
};
