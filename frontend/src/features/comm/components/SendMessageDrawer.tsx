import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Eye, ListChecks, Loader2, MessageSquarePlus, RotateCcw, Send, ShieldCheck } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { Input, Textarea } from '@/components/common/Input';
import { MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { FIELD_HELP, FIELD_LABEL, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { channelLabel, COMM_CHANNELS, EMAIL_SUBJECT_MAX, getMessageClassMeta } from '../helpers';
import {
  allowsFreeText,
  buildSendRequest,
  defaultRecipientKey,
  normalizeCheckSteps,
  recipientAddress,
  recipientKey,
  validateSendForm,
  type ComposeMode,
  type SendForm,
} from '../hubHelpers';
import { useSendMessage, useSendOptions, useSendPreview } from '../hooks';
import type { CommSendRequest, CommSendResultDto } from '../types';
import { MessageClassBadge } from './CommUi';
import { BlockedBanner, CheckStepList, MessageStatusBadge, RenderedContent, WindowBadge } from './HubUi';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  leadId: string;
  /** Gửi từ cơ hội: backend lấy lead + bối cảnh trộn từ cơ hội. */
  opportunityId?: string | null;
  /** "LD-0001 · Nguyễn Văn A" — hiện ở phụ đề drawer. */
  targetLabel?: string;
  /** Mở chi tiết tin vừa gửi (nhật ký). */
  onOpenMessage?: (messageId: string) => void;
}

const EMPTY: SendForm = { channel: 'Zns', mode: 'template', templateId: '', participantId: '', subject: '', body: '' };
const PREVIEW_DEBOUNCE_MS = 500;

/** Nút chọn kênh dạng segmented (radiogroup). */
const ChannelSegment: React.FC<{ value: string; onChange: (c: string) => void; disabled?: boolean }> = ({ value, onChange, disabled }) => (
  <div role="radiogroup" aria-label="Kênh gửi" className="inline-flex h-[30px] max-w-full rounded-md border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900 overflow-x-auto [scrollbar-width:none]">
    {COMM_CHANNELS.map((c) => (
      <button
        key={c}
        type="button"
        role="radio"
        aria-checked={value === c}
        disabled={disabled}
        onClick={() => onChange(c)}
        className={cn(
          'px-3 rounded text-xs font-medium whitespace-nowrap transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:opacity-60',
          value === c ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
        )}
      >
        {channelLabel(c)}
      </button>
    ))}
  </div>
);

/**
 * "Gửi tin" 1-1 từ lead / cơ hội (FEAT-17 §6.6): kênh → người nhận trong gia đình → mẫu đã duyệt (hoặc soạn tự do cho Zalo OA / Email)
 * → xem trước nội dung đã trộn + kết quả kiểm tra từng bước (debounce 500 ms) → Gửi. Nút Gửi chỉ bật khi xem trước báo gửi được;
 * server vẫn kiểm lại — tin bị chặn vẫn được ghi và hiển thị kèm lý do (không phải lỗi).
 */
export const SendMessageDrawer: React.FC<Props> = ({ isOpen, onClose, leadId, opportunityId, targetLabel, onOpenMessage }) => {
  const [form, setForm] = useState<SendForm>(EMPTY);
  const [result, setResult] = useState<CommSendResultDto | null>(null);
  const [debounced, setDebounced] = useState<CommSendRequest | null>(null);
  const send = useSendMessage();

  useEffect(() => {
    if (!isOpen) return;
    setForm(EMPTY);
    setResult(null);
    setDebounced(null);
    send.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const target = useMemo(() => ({ leadId, opportunityId: opportunityId ?? null }), [leadId, opportunityId]);
  const optionsQ = useSendOptions(target, form.channel, isOpen);
  const opts = optionsQ.data;
  const recipients = useMemo(() => opts?.recipients ?? [], [opts]);
  const templates = useMemo(() => (opts?.templates ?? []).filter((t) => t.channel === form.channel), [opts, form.channel]);
  const freeAllowed = allowsFreeText(form.channel);
  const mode: ComposeMode = freeAllowed ? form.mode : 'template';

  // Người nhận mặc định theo kênh; mẫu hết hợp lệ khi đổi kênh → bỏ chọn.
  useEffect(() => {
    if (!opts || optionsQ.isPlaceholderData) return;
    setForm((f) => {
      const keys = recipients.map(recipientKey);
      const participantId = f.participantId && keys.includes(f.participantId) ? f.participantId : defaultRecipientKey(recipients, f.channel);
      const templateId = f.templateId && templates.some((t) => t.id === f.templateId) ? f.templateId : templates.length === 1 ? templates[0].id : '';
      return participantId === f.participantId && templateId === f.templateId ? f : { ...f, participantId, templateId };
    });
  }, [opts, optionsQ.isPlaceholderData, recipients, templates]);

  const patch = (p: Partial<SendForm>) => {
    setResult(null);
    setForm((f) => ({ ...f, ...p }));
  };

  const errors = validateSendForm({ ...form, mode });
  // Lead chưa có người nhận nào → participantId null (backend dùng thông tin trên lead, chặn NO_ADDRESS nếu thiếu).
  const recipientReady = form.participantId !== '' || (Boolean(opts) && !optionsQ.isPlaceholderData && recipients.length === 0);
  const request = useMemo(
    () => (errors.length === 0 && recipientReady ? buildSendRequest({ ...form, mode }, target) : null),
    [errors.length, recipientReady, form, mode, target]
  );
  const requestKey = JSON.stringify(request);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(request), PREVIEW_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  const previewQ = useSendPreview(isOpen && !result ? debounced : null);
  const preview = previewQ.data;
  const previewCurrent = Boolean(request) && JSON.stringify(debounced) === requestKey && !previewQ.isPlaceholderData && !previewQ.isFetching;
  const steps = useMemo(() => normalizeCheckSteps(preview?.checks), [preview]);
  const canSend = Boolean(preview?.canSend) && previewCurrent && !send.isPending;

  const recipientOptions: SelectOption[] = recipients.map((r) => {
    const addr = recipientAddress(r, form.channel);
    const role = [r.relation, r.isStudent ? 'Học sinh' : null, r.isPrimaryContact ? 'Liên hệ chính' : null].filter(Boolean).join(' · ');
    return { value: recipientKey(r), label: r.fullName, sublabel: `${role ? role + ' — ' : ''}${addr ?? `Không có địa chỉ ${channelLabel(form.channel)}`}` };
  });
  const templateOptions: SelectOption[] = templates.map((t) => ({
    value: t.id,
    label: t.name,
    sublabel: `${t.code} · ${getMessageClassMeta(t.messageClass).label}${t.currentVersionNo ? ` · v${t.currentVersionNo}` : ''}`,
  }));

  const doSend = async () => {
    if (!request || !canSend) return;
    try {
      const r = await send.mutateAsync(request);
      setResult(r);
      if (r.status === 'Blocked') toast.warning('Tin bị chặn khi kiểm tra lại ở máy chủ', { description: 'Tin vẫn được ghi vào nhật ký kèm lý do chặn.' });
      else toast.success('Đã xếp tin vào hàng gửi', { description: [r.preview?.toName, r.preview?.toAddress].filter(Boolean).join(' · ') || undefined });
    } catch {
      /* lỗi hiển thị bằng MutationErrorBanner */
    }
  };

  const restart = () => {
    setResult(null);
    send.reset();
    setForm((f) => ({ ...f, subject: '', body: '' }));
  };

  const dirty = !result && (form.body.trim() !== '' || form.subject.trim() !== '');
  const resultSteps = result ? normalizeCheckSteps(result.preview?.checks) : [];

  const footer = result ? (
    <div className="flex items-center gap-2 w-full">
      {onOpenMessage && (
        <Button variant="outline" icon={Eye} onClick={() => onOpenMessage(result.messageId)} className="mr-auto">
          <span className="hidden sm:inline">Xem trong nhật ký</span>
          <span className="sm:hidden">Chi tiết</span>
        </Button>
      )}
      <div className="flex items-center gap-2 ml-auto">
        <Button variant="ghost" onClick={onClose}>
          Đóng
        </Button>
        <Button icon={RotateCcw} onClick={restart}>
          Gửi tin khác
        </Button>
      </div>
    </div>
  ) : (
    <div className="flex items-center gap-2 w-full min-w-0">
      <span className="text-[11px] text-slate-500 mr-auto min-w-0 truncate" aria-live="polite">
        {errors.length > 0
          ? errors[0]
          : !previewCurrent
            ? 'Đang kiểm tra…'
            : preview && !preview.canSend
              ? 'Không gửi được — xem bước kiểm tra không đạt.'
              : preview
                ? 'Đã qua kiểm tra — sẵn sàng gửi.'
                : ''}
      </span>
      <Button variant="ghost" onClick={onClose} disabled={send.isPending}>
        Hủy
      </Button>
      <Button icon={Send} loading={send.isPending} disabled={!canSend} onClick={() => void doSend()} title={canSend ? 'Gửi tin' : 'Chỉ gửi được khi kết quả kiểm tra đạt'}>
        Gửi tin
      </Button>
    </div>
  );

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty && !send.isPending}
      icon={<MessageSquarePlus className="w-5 h-5" />}
      title="Gửi tin cho khách"
      subtitle={targetLabel ? `${targetLabel}${opts?.brandName ? ` · ${opts.brandName}` : ''}` : opts?.brandName ?? undefined}
      footer={footer}
    >
      {result ? (
        <div className="space-y-3 max-w-3xl">
          {result.status === 'Blocked' ? (
            <BlockedBanner reason={result.blockReason ?? result.preview?.blockReason} message={result.preview?.blockMessage} />
          ) : (
            <div role="status" className="flex items-start gap-2 rounded-md border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/80 dark:bg-emerald-950/40 px-3 py-2">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="min-w-0 text-xs text-emerald-900 dark:text-emerald-100">
                <p className="font-semibold">Đã xếp tin vào hàng gửi.</p>
                <p className="mt-0.5">Trạng thái giao nhận (Đã gửi / Đã tới khách / Đã xem / Thất bại) cập nhật trong nhật ký gửi.</p>
              </div>
            </div>
          )}
          <section className={FORM_SECTION} aria-label="Tin đã ghi">
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <MessageStatusBadge status={result.status} size="md" />
              <span className="text-slate-600 dark:text-slate-300">{channelLabel(result.preview?.channel)}</span>
              {result.preview?.messageClass && <MessageClassBadge messageClass={result.preview.messageClass} />}
              <span className="text-slate-500 min-w-0 truncate">
                Đến: {result.preview?.toName ?? '—'}
                {result.preview?.toAddress ? ` · ${result.preview.toAddress}` : ''}
              </span>
            </div>
            <CheckStepList steps={resultSteps} blockReason={result.blockReason} />
            {result.preview && <RenderedContent channel={result.preview.channel} subject={result.preview.subject} body={result.preview.body} minHeight={160} />}
          </section>
        </div>
      ) : optionsQ.isError && !opts ? (
        <QueryErrorState error={optionsQ.error} onRetry={() => void optionsQ.refetch()} title="Không tải được thông tin gửi tin" />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start min-w-0">
          <div className="space-y-3 min-w-0">
            <MutationErrorBanner error={send.error} />
            <section className={FORM_SECTION} aria-label="Kênh và người nhận">
              <div className="space-y-1">
                <span className={FIELD_LABEL}>Kênh</span>
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <ChannelSegment value={form.channel} onChange={(channel) => patch({ channel, templateId: '' })} disabled={send.isPending} />
                  {form.channel === 'ZaloOa' && opts && <WindowBadge windowOpen={opts.oaWindowOpen} lastInboundAtUtc={opts.lastInboundAtUtc} />}
                </div>
              </div>
              <CustomSelect
                label="Người nhận"
                options={recipientOptions}
                value={form.participantId || null}
                onChange={(v) => patch({ participantId: v })}
                placeholder={optionsQ.isLoading ? 'Đang tải…' : recipients.length ? 'Chọn người nhận' : 'Lead chưa có người nhận'}
                disabled={optionsQ.isLoading || recipients.length === 0}
                helperText="Người trong gia đình của lead (số điện thoại / email đã che)."
                modal={false}
              />
            </section>

            <section className={FORM_SECTION} aria-label="Nội dung">
              {freeAllowed && (
                <div role="radiogroup" aria-label="Cách soạn" className="inline-flex h-[30px] rounded-md border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900">
                  {(['template', 'free'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={mode === m}
                      onClick={() => patch({ mode: m })}
                      className={cn(
                        'px-3 rounded text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                        mode === m ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      )}
                    >
                      {m === 'template' ? 'Theo mẫu' : 'Soạn tự do'}
                    </button>
                  ))}
                </div>
              )}
              {mode === 'template' ? (
                <CustomSelect
                  label="Mẫu tin đã duyệt"
                  options={templateOptions}
                  value={form.templateId || null}
                  onChange={(v) => patch({ templateId: v })}
                  placeholder={optionsQ.isFetching && !templates.length ? 'Đang tải…' : templates.length ? 'Chọn mẫu tin' : `Chưa có mẫu ${channelLabel(form.channel)} đã duyệt`}
                  disabled={templates.length === 0}
                  searchable
                  helperText={opts?.brandName ? `Chỉ mẫu đã duyệt của thương hiệu ${opts.brandName} (và mẫu dùng chung).` : 'Chỉ mẫu đã duyệt.'}
                  modal={false}
                />
              ) : (
                <>
                  {form.channel === 'Email' && (
                    <Input label="Tiêu đề" value={form.subject} onChange={(e) => patch({ subject: e.target.value })} maxLength={EMAIL_SUBJECT_MAX} required placeholder="Tiêu đề email" />
                  )}
                  <Textarea
                    label="Nội dung"
                    value={form.body}
                    onChange={(e) => patch({ body: e.target.value })}
                    rows={6}
                    required
                    placeholder={form.channel === 'ZaloOa' ? 'Trả lời tư vấn qua Zalo OA…' : 'Nội dung email chăm sóc khách…'}
                  />
                  <p className={FIELD_HELP}>
                    {form.channel === 'ZaloOa'
                      ? 'Tin Zalo OA tự do chỉ gửi được trong cửa sổ sau tin cuối của khách.'
                      : 'Email soạn tự do được gửi như tin Chăm sóc khách hàng (cần đồng ý tư vấn hoặc khách đã nhắn đến gần đây).'}
                  </p>
                </>
              )}
            </section>
          </div>

          <section className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 p-3 space-y-2 min-w-0" aria-label="Xem trước và kiểm tra">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0" />
              <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 truncate">Xem trước & kiểm tra</h3>
              {(previewQ.isFetching || (request && JSON.stringify(debounced) !== requestKey)) && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400 shrink-0" aria-label="Đang kiểm tra" />}
            </div>
            {!request ? (
              <p className="rounded-md border border-dashed border-slate-300 dark:border-slate-700 px-3 py-6 text-center text-xs text-slate-500">
                {errors[0] ?? 'Chọn người nhận để xem trước.'}
              </p>
            ) : previewQ.isError && !preview ? (
              <QueryErrorState compact error={previewQ.error} onRetry={() => void previewQ.refetch()} title="Không xem trước được" />
            ) : !preview ? (
              <div className="space-y-2">
                <div className="h-24 rounded-md bg-slate-100 dark:bg-slate-800 animate-pulse" />
                <div className="h-32 rounded-md bg-slate-100 dark:bg-slate-800 animate-pulse" />
              </div>
            ) : (
              <div className={cn('space-y-2 transition-opacity', !previewCurrent && 'opacity-60')}>
                {previewQ.isError && <QueryErrorState compact error={previewQ.error} onRetry={() => void previewQ.refetch()} title="Không cập nhật được xem trước" />}
                <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5 min-w-0">
                  <p className="truncate">
                    <span className="text-slate-500">Đến: </span>
                    {preview.toName ?? '—'}
                    {preview.toAddress ? <span className="tabular-nums"> · {preview.toAddress}</span> : null}
                  </p>
                  <p className="truncate">
                    <span className="text-slate-500">Từ: </span>
                    {preview.senderDisplay ?? '—'}
                    {preview.messageClass && (
                      <span className="ml-1.5 align-middle">
                        <MessageClassBadge messageClass={preview.messageClass} />
                      </span>
                    )}
                  </p>
                </div>
                {preview.canSend ? (
                  <div role="status" className="flex items-center gap-1.5 rounded-md border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/80 dark:bg-emerald-950/40 px-2.5 py-1.5 text-xs text-emerald-800 dark:text-emerald-200">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Gửi được — mọi bước kiểm tra đạt.
                  </div>
                ) : (
                  <BlockedBanner reason={preview.blockReason} message={preview.blockMessage} />
                )}
                <div className="space-y-1">
                  <p className={cn(FIELD_LABEL, 'inline-flex items-center gap-1')}>
                    <ListChecks className="w-3.5 h-3.5" /> Kiểm tra trước khi gửi
                  </p>
                  <CheckStepList steps={steps} blockReason={preview.blockReason} />
                </div>
                {preview.missingFields.length > 0 && (
                  <p className="flex items-start gap-1.5 rounded-md border border-amber-200 dark:border-amber-900/70 bg-amber-50/80 dark:bg-amber-950/40 px-2.5 py-1.5 text-xs text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                    <span className="min-w-0">
                      Trường trống (không có mặc định): <span className="font-mono break-all">{preview.missingFields.join(', ')}</span>
                    </span>
                  </p>
                )}
                <RenderedContent channel={preview.channel || form.channel} subject={preview.subject} body={preview.body} />
                {preview.smsSegments != null && <p className="text-[11px] text-slate-500 tabular-nums">SMS {preview.smsSegments} đoạn</p>}
              </div>
            )}
          </section>
        </div>
      )}
    </SideDrawer>
  );
};
