import React from 'react';
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, MinusCircle, XCircle } from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import type { SelectOption } from '@/components/common/CustomSelect';
import { cn } from '@/lib/utils';
import { channelLabel } from '../helpers';
import {
  BLOCK_REASON_STEP,
  BLOCK_REASONS,
  DIRECTIONS,
  directionLabel,
  getBlockReasonMeta,
  getCheckResultMeta,
  getMessageStatusMeta,
  MESSAGE_STATUSES,
  windowIndicator,
} from '../hubHelpers';
import type { CommCheckStepDto } from '../types';
import { HtmlSandbox } from './TemplatePreviewPanel';

// ------------------------------------------------------------------ badges

export const MessageStatusBadge: React.FC<{ status: string; size?: 'sm' | 'md' }> = ({ status, size = 'sm' }) => {
  const m = getMessageStatusMeta(status);
  return <StatusBadge status={status} label={m.label} tone={m.tone} size={size} />;
};

export const BlockReasonBadge: React.FC<{ reason?: string | null; size?: 'sm' | 'md' }> = ({ reason, size = 'sm' }) => {
  if (!reason) return null;
  const m = getBlockReasonMeta(reason);
  return (
    <span title={m.description || reason}>
      <StatusBadge status={reason} label={m.label} tone={m.tone} size={size} />
    </span>
  );
};

/** Trạng thái + lý do chặn (nếu có) cạnh nhau. */
export const MessageStatusCell: React.FC<{ status: string; blockReason?: string | null }> = ({ status, blockReason }) => (
  <span className="inline-flex items-center gap-1 min-w-0">
    <MessageStatusBadge status={status} />
    {status === 'Blocked' && <BlockReasonBadge reason={blockReason} />}
  </span>
);

export const DirectionIcon: React.FC<{ direction: string; className?: string }> = ({ direction, className }) =>
  direction === 'In' ? (
    <ArrowDownLeft className={cn('w-3.5 h-3.5 text-violet-600 dark:text-violet-300 shrink-0', className)} aria-label={directionLabel('In')} />
  ) : (
    <ArrowUpRight className={cn('w-3.5 h-3.5 text-sky-600 dark:text-sky-300 shrink-0', className)} aria-label={directionLabel('Out')} />
  );

/** Chỉ báo cửa sổ trả lời Zalo OA. */
export const WindowBadge: React.FC<{ windowOpen: boolean; lastInboundAtUtc?: string | null; compact?: boolean }> = ({ windowOpen, lastInboundAtUtc, compact }) => {
  const w = windowIndicator(windowOpen, lastInboundAtUtc);
  return (
    <span title={w.title} className="inline-flex shrink-0">
      <StatusBadge status={w.open ? 'Open' : 'Closed'} label={compact ? (w.open ? w.label : 'Đóng') : `Cửa sổ: ${w.label}`} tone={w.tone} size="sm" />
    </span>
  );
};

// ------------------------------------------------------------------ tuỳ chọn bộ lọc

export const MESSAGE_STATUS_OPTIONS: SelectOption[] = MESSAGE_STATUSES.map((s) => ({ value: s, label: getMessageStatusMeta(s).label }));
export const BLOCK_REASON_OPTIONS: SelectOption[] = BLOCK_REASONS.map((r) => ({ value: r, label: getBlockReasonMeta(r).label, sublabel: r }));
export const DIRECTION_OPTIONS: SelectOption[] = DIRECTIONS.map((d) => ({ value: d, label: directionLabel(d) }));

// ------------------------------------------------------------------ các bước kiểm tra

const RESULT_ICON: Record<string, React.ReactNode> = {
  Pass: <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden />,
  Fail: <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" aria-hidden />,
  Skip: <MinusCircle className="w-4 h-4 text-slate-400" aria-hidden />,
};

/**
 * Danh sách bước kiểm tra trước khi gửi (§6.6): mỗi bước 1 dòng — biểu tượng Đạt / Không đạt / Bỏ qua, nhãn, chi tiết.
 * Bước gây chặn (Fail, hoặc khớp lý do chặn) được tô đỏ.
 */
export const CheckStepList: React.FC<{ steps: CommCheckStepDto[]; blockReason?: string | null; className?: string; emptyText?: string }> = ({ steps, blockReason, className, emptyText }) => {
  if (steps.length === 0) return <p className={cn('text-xs text-slate-500', className)}>{emptyText ?? 'Chưa có kết quả kiểm tra.'}</p>;
  const blockingCode = blockReason ? BLOCK_REASON_STEP[blockReason] : undefined;
  return (
    <ol className={cn('divide-y divide-slate-100 dark:divide-slate-800 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900', className)} aria-label="Kết quả kiểm tra trước khi gửi">
      {steps.map((s) => {
        const blocking = s.result === 'Fail' || (blockingCode && s.code === blockingCode && s.result !== 'Pass');
        const m = getCheckResultMeta(s.result);
        return (
          <li key={`${s.step}-${s.code}`} className={cn('flex items-start gap-2 px-2.5 py-1.5 min-w-0', blocking && 'bg-rose-50/80 dark:bg-rose-950/30')}>
            <span className="mt-0.5 shrink-0">{RESULT_ICON[s.result] ?? RESULT_ICON.Skip}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 min-w-0">
                <span className="text-[11px] tabular-nums text-slate-400 shrink-0">{s.step}.</span>
                <span className={cn('text-[13px] font-medium truncate', blocking ? 'text-rose-800 dark:text-rose-200' : 'text-slate-800 dark:text-slate-100')}>{s.label}</span>
                <span className="ml-auto shrink-0">
                  <StatusBadge status={s.result} label={m.label} tone={m.tone} size="sm" />
                </span>
              </span>
              {s.detail && <span className={cn('block text-xs break-words', blocking ? 'text-rose-700 dark:text-rose-300' : 'text-slate-500')}>{s.detail}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
};

/** Băng báo chặn (lý do + mô tả). */
export const BlockedBanner: React.FC<{ reason?: string | null; message?: string | null; className?: string }> = ({ reason, message, className }) => {
  const m = getBlockReasonMeta(reason);
  return (
    <div role="alert" className={cn('flex items-start gap-2 rounded-md border border-rose-200 dark:border-rose-900/70 bg-rose-50/80 dark:bg-rose-950/40 px-3 py-2', className)}>
      <XCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
      <div className="min-w-0 text-xs text-rose-800 dark:text-rose-200">
        <p className="font-semibold">
          Bị chặn: {m.label}
          {reason && <span className="ml-1 font-mono font-normal opacity-80">({reason})</span>}
        </p>
        {(message || m.description) && <p className="mt-0.5 break-words">{message || m.description}</p>}
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ nội dung tin

const looksLikeHtml = (s: string) => /<\/?[a-z][\s\S]*>/i.test(s);
const escapeToHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');

/** Nội dung đã render: Email trong khung HTML cô lập; kênh khác dạng bong bóng chat. */
export const RenderedContent: React.FC<{ channel: string; subject?: string | null; body: string; minHeight?: number }> = ({ channel, subject, body, minHeight = 200 }) =>
  channel === 'Email' ? (
    <div className="space-y-1.5 min-w-0">
      <p className="text-[13px] min-w-0">
        <span className="text-slate-500">Tiêu đề: </span>
        <span className="font-semibold break-words">{subject || '—'}</span>
      </p>
      <HtmlSandbox title="Nội dung email" html={looksLikeHtml(body) ? body : escapeToHtml(body)} minHeight={minHeight} />
    </div>
  ) : (
    <div className="rounded-2xl rounded-tl-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-[13px] whitespace-pre-wrap break-words max-w-full">
      {body || <span className="text-slate-400">(trống)</span>}
    </div>
  );

/** "Zalo OA · CustomerCare" ngắn gọn. */
export const ChannelText: React.FC<{ channel: string; className?: string }> = ({ channel, className }) => (
  <span className={cn('text-[13px] whitespace-nowrap', className)}>{channelLabel(channel)}</span>
);

