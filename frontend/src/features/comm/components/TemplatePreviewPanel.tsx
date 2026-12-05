import React, { useEffect, useState } from 'react';
import { AlertTriangle, Eye, Loader2, XCircle } from 'lucide-react';
import { QueryErrorState } from '@/components/common/QueryState';
import { cn } from '@/lib/utils';
import { channelLabel } from '../helpers';
import { useTemplatePreview } from '../hooks';
import type { CommTemplatePreviewRequest } from '../types';
import { LeadPicker, type PickedLead } from './CommUi';

interface Props {
  templateId?: string | null;
  channel: string;
  messageClass: string;
  brandCode?: string | null;
  subject: string;
  body: string;
  className?: string;
}

/** Khung HTML cô lập (sandbox rỗng → không chạy script, không điều hướng) cho nội dung / footer email. */
export const HtmlSandbox: React.FC<{ html: string; title: string; minHeight?: number; className?: string }> = ({ html, title, minHeight = 160, className }) => (
  <iframe
    title={title}
    sandbox=""
    srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>body{font:13px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;margin:12px;color:#0f172a;background:#fff;word-wrap:break-word}img{max-width:100%}</style></head><body>${html}</body></html>`}
    className={cn('w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white', className)}
    style={{ minHeight }}
  />
);

const looksLikeHtml = (s: string) => /<\/?[a-z][\s\S]*>/i.test(s);

/** Xem trước (POST /comm/templates/preview, debounce 500 ms): dữ liệu mẫu hoặc một lead thật trong phạm vi xem. */
export const TemplatePreviewPanel: React.FC<Props> = ({ templateId, channel, messageClass, brandCode, subject, body, className }) => {
  const [source, setSource] = useState<'Sample' | 'Lead'>('Sample');
  const [lead, setLead] = useState<PickedLead | null>(null);
  const [req, setReq] = useState<CommTemplatePreviewRequest | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setReq({
        templateId: templateId || null,
        channel,
        messageClass,
        brandCode: brandCode || null,
        subject: channel === 'Email' ? subject : null,
        body,
        leadId: source === 'Lead' ? lead?.id ?? null : null,
      });
    }, 500);
    return () => window.clearTimeout(t);
  }, [templateId, channel, messageClass, brandCode, subject, body, source, lead?.id]);

  const q = useTemplatePreview(source === 'Lead' && !lead ? null : req);
  const p = q.data;
  const stale = q.isFetching;

  return (
    <section className={cn('rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 p-3 space-y-2 min-w-0', className)} aria-label="Xem trước">
      <div className="flex items-center gap-2 min-w-0">
        <Eye className="w-4 h-4 text-slate-500 shrink-0" />
        <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 truncate">Xem trước · {channelLabel(channel)}</h3>
        {stale && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400 shrink-0" aria-label="Đang cập nhật" />}
      </div>
      <div className="flex items-center gap-1.5 min-w-0">
        <div role="radiogroup" aria-label="Nguồn dữ liệu xem trước" className="inline-flex h-[26px] rounded-md border border-slate-200 dark:border-slate-700 p-0.5 shrink-0 bg-white dark:bg-slate-900">
          {(['Sample', 'Lead'] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={source === s}
              onClick={() => setSource(s)}
              className={cn(
                'px-2.5 rounded text-xs font-medium whitespace-nowrap transition-colors',
                source === s ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              )}
            >
              {s === 'Sample' ? 'Dữ liệu mẫu' : 'Lead thật'}
            </button>
          ))}
        </div>
        {source === 'Lead' && (
          <div className="flex-1 min-w-0">
            <LeadPicker value={lead} onChange={setLead} />
          </div>
        )}
      </div>

      {source === 'Lead' && !lead ? (
        <p className="rounded-md border border-dashed border-slate-300 dark:border-slate-700 px-3 py-6 text-center text-xs text-slate-500">Chọn một lead để xem nội dung đã trộn.</p>
      ) : !body.trim() ? (
        <p className="rounded-md border border-dashed border-slate-300 dark:border-slate-700 px-3 py-6 text-center text-xs text-slate-500">Nhập nội dung để xem trước.</p>
      ) : q.isError && !p ? (
        <QueryErrorState error={q.error} onRetry={() => void q.refetch()} title="Không xem trước được" />
      ) : !p ? (
        <div className="h-32 rounded-md bg-slate-100 dark:bg-slate-800 animate-pulse" />
      ) : (
        <div className={cn('space-y-2 transition-opacity', stale && 'opacity-70')}>
          {p.sourceLabel && <p className="text-[11px] text-slate-500 truncate">Nguồn: {p.sourceLabel}</p>}
          {p.errors.length > 0 && (
            <ul className="rounded-md border border-rose-200 dark:border-rose-900/70 bg-rose-50/80 dark:bg-rose-950/40 px-2.5 py-1.5 space-y-0.5">
              {p.errors.map((e) => (
                <li key={e} className="flex items-start gap-1.5 text-xs text-rose-800 dark:text-rose-200">
                  <XCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> <span className="min-w-0">{e}</span>
                </li>
              ))}
            </ul>
          )}
          {(p.warnings.length > 0 || p.missingFields.length > 0) && (
            <ul className="rounded-md border border-amber-200 dark:border-amber-900/70 bg-amber-50/80 dark:bg-amber-950/40 px-2.5 py-1.5 space-y-0.5">
              {p.warnings.map((w) => (
                <li key={w} className="flex items-start gap-1.5 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> <span className="min-w-0">{w}</span>
                </li>
              ))}
              {p.missingFields.length > 0 && (
                <li className="flex items-start gap-1.5 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  <span className="min-w-0">
                    Trường trống (không có mặc định): <span className="font-mono">{p.missingFields.join(', ')}</span>
                  </span>
                </li>
              )}
            </ul>
          )}
          {channel === 'Email' ? (
            <div className="space-y-1.5">
              <p className="text-[13px] min-w-0">
                <span className="text-slate-500">Tiêu đề: </span>
                <span className="font-semibold break-words">{p.subject || '—'}</span>
              </p>
              <HtmlSandbox
                title="Xem trước email"
                html={(looksLikeHtml(p.body) ? p.body : escapeToHtml(p.body)) + (p.emailFooterHtml ? `<hr style="border:none;border-top:1px solid #e2e8f0;margin:16px 0">${p.emailFooterHtml}` : '')}
                minHeight={220}
              />
            </div>
          ) : (
            <div className="rounded-2xl rounded-tl-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-[13px] whitespace-pre-wrap break-words max-w-full">
              {p.body}
            </div>
          )}
          {channel === 'Sms' && p.smsSegments != null && (
            <p className="text-[11px] text-slate-500 tabular-nums">
              {p.smsLength} ký tự {p.smsUnicode ? 'có dấu' : 'không dấu'} · {p.smsSegments} đoạn
            </p>
          )}
        </div>
      )}
    </section>
  );
};

const escapeToHtml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
