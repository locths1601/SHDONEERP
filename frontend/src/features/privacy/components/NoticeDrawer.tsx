import React, { useEffect, useState } from 'react';
import { CopyPlus, Eye, FileText, PenLine, Save, Upload } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input, Textarea } from '@/components/common/Input';
import { CustomSelect } from '@/components/common/CustomSelect';
import { DatePicker } from '@/components/common/DatePicker';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { MarkdownViewer } from '@/components/common/MarkdownViewer';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { FIELD_ERROR, FIELD_HELP, FIELD_LABEL, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { formatDateTimeVi, formatDateVi } from '@/features/crm/crmHelpers';
import { LegalEntitySelect } from '@/features/crm/components/CrmUi';
import {
  buildNoticeRequest,
  EMPTY_NOTICE,
  findCurrentPublished,
  isConflict,
  nextDraftFromNotice,
  normalizePrivacyCode,
  NOTICE_LANGUAGES,
  noticeToForm,
  validateNotice,
  type NoticeFormValue,
} from '../helpers';
import { toastPrivacyError, usePublishPrivacyNotice, useSavePrivacyNotice } from '../hooks';
import type { PrivacyNoticeDto } from '../types';
import { NoticeStatusBadge } from './PrivacyUi';

export type NoticeDrawerTarget = { kind: 'new'; seed?: PrivacyNoticeDto | null } | { kind: 'notice'; notice: PrivacyNoticeDto };

interface Props {
  isOpen: boolean;
  onClose: () => void;
  target: NoticeDrawerTarget;
  /** Danh sách đang tải — để biết bản đang hiệu lực sẽ bị thay thế khi xuất bản. */
  allNotices: PrivacyNoticeDto[];
  canEdit: boolean;
  onOpenNotice: (n: PrivacyNoticeDto) => void;
  onOpenDraftFrom: (n: PrivacyNoticeDto) => void;
  onReload: () => Promise<PrivacyNoticeDto | undefined>;
}

const Meta: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-[11px] uppercase tracking-wide text-slate-500">{label}</dt>
    <dd className="text-[13px] text-slate-800 dark:text-slate-100 truncate">{children}</dd>
  </div>
);

/**
 * Thông báo bảo mật có phiên bản. Chỉ bản Nháp sửa được; xuất bản → bất biến (băm nội dung), bản đang hiệu lực
 * cùng mã + pháp nhân chuyển sang Đã thay thế. Bản đã xuất bản / đã thay thế mở chỉ xem.
 */
export const NoticeDrawer: React.FC<Props> = ({ isOpen, onClose, target, allNotices, canEdit, onOpenNotice, onOpenDraftFrom, onReload }) => {
  const save = useSavePrivacyNotice();
  const publish = usePublishPrivacyNotice();
  const notice = target.kind === 'notice' ? target.notice : null;
  const seed = target.kind === 'new' ? target.seed ?? null : null;

  const [form, setForm] = useState<NoticeFormValue>(EMPTY_NOTICE);
  const [baseline, setBaseline] = useState('');
  const [rowVersion, setRowVersion] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [conflict, setConflict] = useState<unknown>(null);
  const [draftExists, setDraftExists] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');

  const load = (n: PrivacyNoticeDto | null, s: PrivacyNoticeDto | null) => {
    const f = n ? noticeToForm(n) : s ? nextDraftFromNotice(s) : EMPTY_NOTICE;
    setForm(f);
    setBaseline(JSON.stringify(f));
    setRowVersion(n?.rowVersion ?? null);
    setTouched(false);
    setConflict(null);
    setDraftExists(null);
  };

  useEffect(() => {
    if (!isOpen) return;
    load(notice, seed);
    setMode(notice && notice.status !== 'Draft' ? 'preview' : 'edit');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, notice?.id, notice?.rowVersion, seed?.id, target.kind]);

  const isNew = !notice;
  const status = notice?.status ?? 'Draft';
  const editable = canEdit && status === 'Draft';
  const dirty = editable && JSON.stringify(form) !== baseline;
  const errors = validateNotice(form);
  const hasErrors = Object.keys(errors).length > 0;
  const err = (k: string) => (touched ? errors[k] : undefined);
  const patch = (p: Partial<NoticeFormValue>) => setForm((f) => ({ ...f, ...p }));
  const replaced = notice ? findCurrentPublished(allNotices, notice) : null;
  const busy = save.isPending || publish.isPending;

  const submit = async (): Promise<PrivacyNoticeDto | null> => {
    setTouched(true);
    if (hasErrors) return null;
    setConflict(null);
    setDraftExists(null);
    try {
      const res = await save.mutateAsync({ id: notice?.id ?? null, payload: buildNoticeRequest(form, isNew ? undefined : rowVersion) });
      load(res, null);
      onOpenNotice(res);
      return res;
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === 'PRIVACY_NOTICE_DRAFT_EXISTS') setDraftExists((e as { message?: string }).message || 'Đã có bản nháp cho mã này ở pháp nhân này.');
      else if (isConflict(e)) setConflict(e);
      else toastPrivacyError(e, 'Không lưu được thông báo.');
      return null;
    }
  };

  const doPublish = async () => {
    let rv = rowVersion;
    let id = notice?.id ?? null;
    if (dirty || isNew) {
      const saved = await submit();
      if (!saved) return setConfirmPublish(false);
      rv = saved.rowVersion ?? null;
      id = saved.id;
    }
    if (!id) return setConfirmPublish(false);
    try {
      const res = await publish.mutateAsync({ id, rowVersion: rv });
      setConfirmPublish(false);
      load(res, null);
      setMode('preview');
      onOpenNotice(res);
    } catch (e) {
      setConfirmPublish(false);
      if (isConflict(e)) setConflict(e);
      else toastPrivacyError(e, 'Không xuất bản được thông báo.');
    }
  };

  const existingDraft =
    draftExists && form.code && form.legalEntityId ? allNotices.find((n) => n.status === 'Draft' && n.code === form.code && n.legalEntityId === form.legalEntityId) ?? null : null;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty && !busy}
      icon={<FileText className="w-5 h-5" />}
      title={isNew ? (seed ? `Bản nháp mới · ${seed.code}` : 'Tạo bản nháp thông báo bảo mật') : `${notice.code} · v${notice.versionNo}`}
      subtitle={isNew ? 'Hệ thống tự đánh số phiên bản kế tiếp theo mã + pháp nhân' : notice.title}
      headerActions={!isNew ? <NoticeStatusBadge status={status} /> : undefined}
      footer={
        <div className="flex items-center gap-2 w-full">
          {dirty && <span className="text-[11px] text-amber-700 dark:text-amber-300 mr-auto hidden sm:inline">Có thay đổi chưa lưu</span>}
          <div className="flex items-center gap-2 ml-auto">
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Đóng
            </Button>
            {editable && (
              <Button variant="outline" icon={Save} loading={save.isPending} disabled={(busy && !save.isPending) || (!isNew && !dirty)} onClick={() => void submit()}>
                {isNew ? 'Tạo bản nháp' : 'Lưu nháp'}
              </Button>
            )}
            {editable && (
              <Button icon={Upload} disabled={busy} onClick={() => (setTouched(true), hasErrors ? undefined : setConfirmPublish(true))} title={hasErrors ? 'Điền đủ thông tin trước khi xuất bản' : undefined}>
                Xuất bản
              </Button>
            )}
            {canEdit && notice && status !== 'Draft' && (
              <Button icon={CopyPlus} onClick={() => onOpenDraftFrom(notice)} title="Tạo bản nháp phiên bản kế tiếp từ nội dung này">
                <span className="hidden sm:inline">Tạo bản nháp mới</span>
                <span className="sm:hidden">Nháp mới</span>
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        <MutationErrorBanner
          error={conflict}
          isReloading={reloading}
          onReloadLatest={async () => {
            setReloading(true);
            try {
              const fresh = await onReload();
              load(fresh ?? notice, null);
            } finally {
              setReloading(false);
            }
          }}
        />
        {draftExists && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50/90 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <span className="flex-1 min-w-0">{draftExists}</span>
            {existingDraft && (
              <Button size="sm" variant="outline" onClick={() => onOpenNotice(existingDraft)} className="shrink-0">
                Mở bản nháp v{existingDraft.versionNo}
              </Button>
            )}
          </div>
        )}
        {notice && status !== 'Draft' && (
          <p className="rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
            {status === 'Published'
              ? 'Bản đang hiệu lực — bất biến, chỉ xem. Muốn thay đổi: tạo bản nháp mới rồi xuất bản (bản này sẽ chuyển sang Đã thay thế).'
              : 'Bản đã được thay thế — chỉ xem. Các sự kiện đồng ý cũ vẫn tham chiếu phiên bản này.'}
          </p>
        )}
        {notice && status === 'Draft' && !canEdit && (
          <p className="rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
            Bạn chỉ có quyền xem (cần privacy.consent.admin để sửa).
          </p>
        )}

        {notice && status !== 'Draft' && (
          <dl className={cn(FORM_SECTION, 'grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-2 space-y-0')}>
            <Meta label="Pháp nhân">{notice.legalEntityName ?? '—'}</Meta>
            <Meta label="Hiệu lực từ">{formatDateVi(notice.effectiveFrom)}</Meta>
            <Meta label="Xuất bản">
              <span className="tabular-nums">{formatDateTimeVi(notice.publishedAtUtc)}</span>
              {notice.publishedByName ? ` · ${notice.publishedByName}` : ''}
            </Meta>
            <Meta label="Sự kiện tham chiếu">
              <span className="tabular-nums">{notice.eventCount.toLocaleString('vi-VN')}</span>
            </Meta>
            <div className="col-span-2 md:col-span-4 min-w-0">
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Mã băm nội dung</dt>
              <dd className="text-xs font-mono text-slate-600 dark:text-slate-300 break-all select-all">{notice.contentHash || '—'}</dd>
            </div>
          </dl>
        )}

        <section className={FORM_SECTION}>
          <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-2 xl:grid-cols-4`}>
            <Input
              label="Mã thông báo"
              required
              value={form.code}
              disabled={!editable || !isNew || Boolean(seed)}
              onChange={(e) => patch({ code: normalizePrivacyCode(e.target.value) })}
              className="font-mono uppercase"
              placeholder="PRIVACY_NOTICE_VN"
              error={err('code')}
            />
            <LegalEntitySelect value={form.legalEntityId} onChange={(v) => patch({ legalEntityId: v || '' })} required disabled={!editable || !isNew || Boolean(seed)} error={err('legalEntityId')} />
            <Input label="Thương hiệu" value={form.brandCode} disabled={!editable} maxLength={50} onChange={(e) => patch({ brandCode: e.target.value.toUpperCase() })} placeholder="Để trống = mọi thương hiệu" className="font-mono uppercase" />
            <CustomSelect label="Ngôn ngữ" required options={NOTICE_LANGUAGES} value={form.language} onChange={(v) => patch({ language: v || 'vi' })} disabled={!editable} error={err('language')} />
          </div>
          <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-[minmax(0,1fr)_200px]`}>
            <Input label="Tiêu đề" required value={form.title} disabled={!editable} maxLength={300} onChange={(e) => patch({ title: e.target.value })} placeholder="Thông báo xử lý dữ liệu cá nhân" error={err('title')} />
            <DatePicker label="Hiệu lực từ" value={form.effectiveFrom} onChange={(v) => patch({ effectiveFrom: v || null })} disabled={!editable} isClearable helperText="Trống = khi xuất bản" />
          </div>
        </section>

        <section className={FORM_SECTION}>
          <div className="flex items-center gap-2 min-w-0">
            <span className={FIELD_LABEL + ' !mb-0'}>
              Nội dung (Markdown){editable && <span className="text-rose-600"> *</span>}
            </span>
            <div role="radiogroup" aria-label="Chế độ xem nội dung" className="ml-auto inline-flex h-[26px] rounded-md border border-slate-200 dark:border-slate-700 p-0.5 shrink-0">
              {(
                [
                  { v: 'edit', label: 'Soạn', icon: PenLine },
                  { v: 'preview', label: 'Xem trước', icon: Eye },
                ] as const
              ).map(({ v, label, icon: Icon }) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={mode === v}
                  disabled={v === 'edit' && !editable}
                  onClick={() => setMode(v)}
                  className={cn(
                    'px-2.5 rounded text-xs font-medium inline-flex items-center gap-1 transition-colors disabled:opacity-40',
                    mode === v ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                >
                  <Icon className="w-3.5 h-3.5" /> {label}
                </button>
              ))}
            </div>
          </div>
          {mode === 'edit' && editable ? (
            <>
              <Textarea
                aria-label="Nội dung thông báo (Markdown)"
                value={form.contentMarkdown}
                onChange={(e) => patch({ contentMarkdown: e.target.value })}
                rows={16}
                className="font-mono text-xs min-h-[240px] short:min-h-[160px]"
                placeholder={'# Thông báo xử lý dữ liệu cá nhân\n\n## 1. Bên kiểm soát dữ liệu\n…'}
              />
              {err('contentMarkdown') ? <p className={FIELD_ERROR}>{err('contentMarkdown')}</p> : <p className={FIELD_HELP}>Hỗ trợ tiêu đề (#), danh sách (-), **đậm**, *nghiêng*. Nội dung bị khoá khi xuất bản.</p>}
            </>
          ) : (
            <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/30 px-4 py-3 max-h-[60dvh] overflow-y-auto">
              <MarkdownViewer content={form.contentMarkdown} emptyText="Chưa có nội dung." />
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={confirmPublish}
        onOpenChange={(o) => !o && !busy && setConfirmPublish(false)}
        title={`Xuất bản ${form.code || 'thông báo'}${notice ? ` v${notice.versionNo}` : ''}?`}
        variant="warning"
        confirmLabel="Xuất bản"
        isLoading={busy}
        onConfirm={() => void doPublish()}
        description={
          <div className="space-y-2 text-left">
            <p>
              Sau khi xuất bản, thông báo trở thành <b>bất biến</b>: không sửa được nội dung, hệ thống lưu mã băm nội dung và mọi sự kiện đồng ý mới sẽ tham chiếu phiên bản này.
            </p>
            <p>
              {replaced
                ? `Bản đang hiệu lực v${replaced.versionNo} của cùng mã và pháp nhân sẽ chuyển sang "Đã thay thế".`
                : 'Nếu đã có bản đang hiệu lực cho cùng mã và pháp nhân, bản đó sẽ chuyển sang "Đã thay thế".'}
            </p>
            {dirty && <p className="text-amber-700 dark:text-amber-300">Thay đổi chưa lưu sẽ được lưu trước khi xuất bản.</p>}
          </div>
        }
      />
    </SideDrawer>
  );
};
