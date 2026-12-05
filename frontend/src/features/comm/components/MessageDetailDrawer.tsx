import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CornerDownRight, History, ListChecks, Mail, ShieldCheck } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { InfoRow } from '@/components/common/InfoRow';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { formatDateTimeVi } from '@/features/crm/crmHelpers';
import { channelLabel } from '../helpers';
import { directionLabel, getEventTypeMeta, getMessageStatusMeta, parseConsentCheck, summarizeEventPayload } from '../hubHelpers';
import { useCommMessage } from '../hooks';
import type { CommMessageListItemDto } from '../types';
import { MessageClassBadge } from './CommUi';
import { BlockedBanner, CheckStepList, DirectionIcon, MessageStatusCell, RenderedContent } from './HubUi';

interface Props {
  messageId: string | null;
  onClose: () => void;
  /** Mở tin khác (tin cha / tin SMS dự phòng). */
  onOpenMessage?: (id: string) => void;
}

const Dash = () => <span className="text-slate-400">—</span>;

const SectionTitle: React.FC<{ icon: React.ReactNode; children: React.ReactNode }> = ({ icon, children }) => (
  <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-800 dark:text-slate-100">
    {icon}
    {children}
  </h3>
);

const RelatedRow: React.FC<{ m: CommMessageListItemDto; onOpen?: (id: string) => void }> = ({ m, onOpen }) => (
  <button
    type="button"
    onClick={() => onOpen?.(m.id)}
    disabled={!onOpen}
    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
  >
    <CornerDownRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
    <span className="text-[13px] shrink-0">{channelLabel(m.channel)}</span>
    <span className="text-xs text-slate-500 truncate min-w-0 flex-1 tabular-nums">{m.toAddress}</span>
    <MessageStatusCell status={m.status} blockReason={m.blockReason} />
  </button>
);

/** Chi tiết tin (SCR-CRM-16): nội dung đã render nguyên văn, kết quả kiểm tra lưu trong ConsentCheckJson, dòng sự kiện, tin SMS dự phòng. */
export const MessageDetailDrawer: React.FC<Props> = ({ messageId, onClose, onOpenMessage }) => {
  const q = useCommMessage(messageId);
  const m = q.data;
  const check = useMemo(() => parseConsentCheck(m?.consentCheckJson), [m?.consentCheckJson]);
  const events = useMemo(() => [...(m?.events ?? [])].sort((a, b) => a.occurredAtUtc.localeCompare(b.occurredAtUtc)), [m?.events]);
  const status = m ? getMessageStatusMeta(m.status) : null;

  return (
    <SideDrawer
      isOpen={Boolean(messageId)}
      onClose={onClose}
      icon={<Mail className="w-5 h-5" />}
      title={m ? `Tin ${channelLabel(m.channel)} · ${status?.label}` : 'Chi tiết tin'}
      subtitle={m ? [m.toName, m.toAddress].filter(Boolean).join(' · ') || undefined : undefined}
    >
      {q.isLoading ? (
        <BlockSkeleton blocks={3} />
      ) : q.isError || !m ? (
        <QueryErrorState error={q.error} onRetry={() => void q.refetch()} title="Không tải được chi tiết tin" />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-3 items-start min-w-0">
          <div className="xl:col-span-3 space-y-3 min-w-0">
            {m.status === 'Blocked' && <BlockedBanner reason={m.blockReason} />}
            {m.status === 'Failed' && (
              <div role="alert" className="flex items-start gap-2 rounded-md border border-rose-200 dark:border-rose-900/70 bg-rose-50/80 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                <span className="min-w-0 break-words">
                  <span className="font-semibold">Gửi thất bại{m.errorCode ? ` (${m.errorCode})` : ''}.</span> {m.errorMessage}
                  {m.attempts > 1 && <span className="block mt-0.5">Đã thử {m.attempts} lần.</span>}
                </span>
              </div>
            )}
            <section className={FORM_SECTION} aria-label="Nội dung">
              <SectionTitle icon={<Mail className="w-4 h-4 text-slate-500" />}>Nội dung đã gửi</SectionTitle>
              <RenderedContent channel={m.channel} subject={m.renderedSubject} body={m.renderedBody} />
            </section>
            <section className={FORM_SECTION} aria-label="Kết quả kiểm tra">
              <div className="flex items-center gap-2 flex-wrap">
                <SectionTitle icon={<ListChecks className="w-4 h-4 text-slate-500" />}>Kiểm tra trước khi gửi</SectionTitle>
                {check?.result && (
                  <StatusBadge status={check.result} label={check.result === 'Blocked' ? 'Bị chặn' : 'Đạt'} tone={check.result === 'Blocked' ? 'danger' : 'success'} size="sm" />
                )}
                {check?.checkedAtUtc && <span className="text-[11px] text-slate-500 tabular-nums ml-auto">Kiểm lúc {formatDateTimeVi(check.checkedAtUtc)}</span>}
              </div>
              {m.direction === 'In' ? (
                <p className="text-xs text-slate-500">Tin khách gửi đến — không qua kiểm tra gửi.</p>
              ) : !check ? (
                <p className="text-xs text-slate-500">Không có bản ghi kết quả kiểm tra.</p>
              ) : (
                <>
                  <CheckStepList steps={check.steps} blockReason={check.blockReason ?? m.blockReason} />
                  {check.consent.length > 0 && (
                    <div className="rounded-md border border-slate-200 dark:border-slate-800 px-2.5 py-1.5">
                      <p className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                        <ShieldCheck className="w-3.5 h-3.5" /> Bằng chứng sổ đồng ý
                      </p>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
                        {check.consent.map((c) => (
                          <React.Fragment key={c.key}>
                            <dt className="text-slate-500 whitespace-nowrap">{c.label}</dt>
                            <dd className={cn('min-w-0 break-all', c.key === 'eventId' && 'font-mono text-[11px]')}>{c.key.endsWith('AtUtc') ? formatDateTimeVi(c.value) : c.value}</dd>
                          </React.Fragment>
                        ))}
                      </dl>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>

          <div className="xl:col-span-2 space-y-3 min-w-0">
            <section className={FORM_SECTION} aria-label="Thông tin tin">
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]">
                <InfoRow label="Trạng thái">
                  <MessageStatusCell status={m.status} blockReason={m.blockReason} />
                </InfoRow>
                <InfoRow label="Kênh / hướng">
                  <span className="inline-flex items-center gap-1">
                    <DirectionIcon direction={m.direction} /> {channelLabel(m.channel)} · {directionLabel(m.direction)}
                  </span>
                </InfoRow>
                <InfoRow label="Loại tin">{m.messageClass ? <MessageClassBadge messageClass={m.messageClass} /> : <Dash />}</InfoRow>
                <InfoRow label="Thương hiệu">{m.brandCode || <Dash />}</InfoRow>
                <InfoRow label="Mẫu">{m.templateCode ? <span className="font-mono text-xs">{m.templateCode}</span> : <span className="text-slate-500">Soạn tự do</span>}</InfoRow>
                <InfoRow label="Lead">
                  {m.leadId ? (
                    <Link to={`/crm/leads/${m.leadId}`} className="text-blue-700 dark:text-sky-300 hover:underline">
                      <span className="tabular-nums">{m.leadCode}</span>
                      {m.leadName ? ` · ${m.leadName}` : ''}
                    </Link>
                  ) : (
                    <Dash />
                  )}
                </InfoRow>
                <InfoRow label="Người gửi">{m.senderName || (m.direction === 'In' ? 'Khách hàng' : <Dash />)}</InfoRow>
                <InfoRow label="Số lần thử">
                  <span className="tabular-nums">{m.attempts}</span>
                </InfoRow>
                {m.providerMessageId && (
                  <InfoRow label="Mã nhà cung cấp">
                    <span className="font-mono text-[11px] break-all">{m.providerMessageId}</span>
                  </InfoRow>
                )}
                <InfoRow label="Xếp hàng">
                  <span className="tabular-nums">{formatDateTimeVi(m.queuedAtUtc)}</span>
                </InfoRow>
                {m.sentAtUtc && (
                  <InfoRow label="Đã gửi">
                    <span className="tabular-nums">{formatDateTimeVi(m.sentAtUtc)}</span>
                  </InfoRow>
                )}
                {m.deliveredAtUtc && (
                  <InfoRow label="Đã tới khách">
                    <span className="tabular-nums">{formatDateTimeVi(m.deliveredAtUtc)}</span>
                  </InfoRow>
                )}
                {m.readAtUtc && (
                  <InfoRow label="Đã xem">
                    <span className="tabular-nums">{formatDateTimeVi(m.readAtUtc)}</span>
                  </InfoRow>
                )}
              </div>
            </section>

            {(m.parentMessageId || m.children.length > 0) && (
              <section className={FORM_SECTION} aria-label="Tin liên quan">
                <SectionTitle icon={<CornerDownRight className="w-4 h-4 text-slate-500" />}>Dự phòng ZNS → SMS</SectionTitle>
                {m.parentMessageId && (
                  <button type="button" onClick={() => onOpenMessage?.(m.parentMessageId as string)} disabled={!onOpenMessage} className="text-xs text-blue-700 dark:text-sky-300 hover:underline disabled:no-underline disabled:text-slate-500">
                    Tin này là SMS dự phòng — mở tin ZNS gốc
                  </button>
                )}
                {m.children.length > 0 && (
                  <div className="space-y-1.5">
                    {m.children.map((c) => (
                      <RelatedRow key={c.id} m={c} onOpen={onOpenMessage} />
                    ))}
                  </div>
                )}
              </section>
            )}

            <section className={FORM_SECTION} aria-label="Sự kiện gửi">
              <SectionTitle icon={<History className="w-4 h-4 text-slate-500" />}>Sự kiện ({events.length})</SectionTitle>
              {events.length === 0 ? (
                <p className="text-xs text-slate-500">Chưa có sự kiện.</p>
              ) : (
                <ol className="relative space-y-2.5 before:absolute before:left-[5px] before:top-1.5 before:bottom-1.5 before:w-px before:bg-slate-200 dark:before:bg-slate-800">
                  {events.map((e) => {
                    const em = getEventTypeMeta(e.eventType);
                    const summary = summarizeEventPayload(e.payloadJson);
                    return (
                      <li key={e.id} className="relative pl-5 min-w-0">
                        <span
                          className={cn(
                            'absolute left-0 top-1.5 w-[11px] h-[11px] rounded-full ring-2 ring-white dark:ring-slate-900',
                            em.tone === 'danger' ? 'bg-rose-500' : em.tone === 'success' ? 'bg-emerald-500' : em.tone === 'warning' ? 'bg-amber-500' : em.tone === 'purple' ? 'bg-violet-500' : em.tone === 'info' ? 'bg-sky-500' : 'bg-slate-400'
                          )}
                        />
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[13px] font-medium truncate">{em.label}</span>
                          <span className="ml-auto text-[11px] text-slate-500 tabular-nums shrink-0">{formatDateTimeVi(e.occurredAtUtc)}</span>
                        </div>
                        {summary && (
                          <p className="text-xs text-slate-500 break-words" title={e.payloadJson ?? undefined}>
                            {summary}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          </div>
        </div>
      )}
    </SideDrawer>
  );
};
