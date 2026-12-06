import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format } from 'date-fns';
import { Paperclip, X } from 'lucide-react';
import { Button, CustomSelect, DatePicker, Input, SideDrawer, Switch } from '@/components/common';
import { MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { FIELD_LABEL, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { parseUtcDate } from '@/lib/utils';
import { AttachmentIcon, AttachmentUploader, useAttachmentUpload } from '../../files';
import { NEWSFEED_BASE } from '../newsfeedService';
import { splitIds } from '../newsfeedUi';
import { useNewsfeedAudienceOptions, useNewsfeedCategories, useNewsfeedPost, useSaveNewsfeedPost } from '../hooks/useNewsfeed';
import type { NewsfeedAudienceType, NewsfeedMentionCandidate, NewsfeedPost } from '../types';
import { AudiencePicker } from './AudiencePicker';
import { MentionPicker } from './MentionPicker';
import { hasText, NewsfeedRichEditor, type NewsfeedRichEditorHandle } from './NewsfeedRichEditor';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** null = bài mới. */
  postId: string | null;
}

const MAX_ATTACHMENTS = 30;

const schema = z
  .object({
    legalEntityId: z.string().min(1, 'Chọn pháp nhân đăng bài.'),
    categoryId: z.string().min(1, 'Chọn danh mục.'),
    title: z.string().trim().min(1, 'Nhập tiêu đề.').max(200, 'Tiêu đề tối đa 200 ký tự.'),
    contentHtml: z.string(),
    audienceType: z.enum(['All', 'LegalEntity', 'OrgUnit']),
    audienceTargetIds: z.array(z.string()),
    scheduled: z.boolean(),
    publishAt: z.string(),
    requireReadConfirm: z.boolean(),
    allowComments: z.boolean(),
    allowDownload: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.audienceType !== 'All' && v.audienceTargetIds.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['audienceTargetIds'], message: 'Chọn ít nhất một đơn vị nhận bài.' });
    }
    if (v.scheduled) {
      const at = v.publishAt ? new Date(v.publishAt) : null;
      if (!at || Number.isNaN(at.getTime())) ctx.addIssue({ code: 'custom', path: ['publishAt'], message: 'Chọn thời điểm đăng.' });
      else if (at.getTime() <= Date.now()) ctx.addIssue({ code: 'custom', path: ['publishAt'], message: 'Thời điểm đăng phải ở tương lai.' });
    }
  });

type FormValues = z.infer<typeof schema>;

const EMPTY: FormValues = {
  legalEntityId: '',
  categoryId: '',
  title: '',
  contentHtml: '',
  audienceType: 'All',
  audienceTargetIds: [],
  scheduled: false,
  publishAt: '',
  requireReadConfirm: false,
  allowComments: true,
  allowDownload: true,
};

const fromPost = (p: NewsfeedPost): FormValues => {
  const at = parseUtcDate(p.publishAtUtc);
  const future = at && at.getTime() > Date.now();
  return {
    legalEntityId: p.legalEntityId,
    categoryId: p.categoryId,
    title: p.title,
    contentHtml: p.contentHtml,
    audienceType: p.audienceType,
    audienceTargetIds: splitIds(p.audienceTargetIds),
    scheduled: !!future,
    publishAt: future ? format(at!, "yyyy-MM-dd'T'HH:mm") : '',
    requireReadConfirm: p.requireReadConfirm,
    allowComments: p.allowComments,
    allowDownload: p.allowDownload,
  };
};

/** Soạn / sửa bài Bảng tin (EO-20, BT-F01..F05): lưu nháp hoặc gửi; bài đã đăng sửa xong sẽ gửi lại theo quy định duyệt. */
export function PostComposerDrawer({ isOpen, onClose, postId }: Props) {
  const postQuery = useNewsfeedPost(isOpen ? postId : null);
  const post = postId ? postQuery.data ?? null : null;
  const categories = useNewsfeedCategories(false);
  const audience = useNewsfeedAudienceOptions(isOpen);
  const save = useSaveNewsfeedPost();
  const editorRef = useRef<NewsfeedRichEditorHandle>(null);
  const rowVersionRef = useRef<string | null>(null);
  const [loadKey, setLoadKey] = useState(0);
  const [keptAttachmentIds, setKeptAttachmentIds] = useState<string[]>([]);
  const [mentions, setMentions] = useState<NewsfeedMentionCandidate[]>([]);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);

  const { control, register, handleSubmit, reset, watch, setValue, formState } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: EMPTY,
  });
  const legalEntityId = watch('legalEntityId');
  const uploads = useAttachmentUpload(NEWSFEED_BASE, legalEntityId || null);

  const postableLegalEntities = useMemo(
    () => (audience.data ?? []).filter((o) => o.kind === 'LegalEntity' && o.canPost),
    [audience.data],
  );

  const load = (p: NewsfeedPost | null) => {
    rowVersionRef.current = p?.rowVersionBase64 ?? null;
    reset(p ? fromPost(p) : { ...EMPTY, legalEntityId: postableLegalEntities.length === 1 ? postableLegalEntities[0].id : '' });
    setKeptAttachmentIds(p ? p.attachments.map((a) => a.id) : []);
    setMentions([]);
    setUploadErrors([]);
    uploads.reset();
    setLoadKey((k) => k + 1);
  };

  // Nạp form khi mở: bài mới ngay, bài cũ khi đã tải xong chi tiết.
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!isOpen) {
      loadedFor.current = null;
      return;
    }
    const key = postId ?? 'new';
    if (loadedFor.current === key) return;
    if (postId && !post) return;
    loadedFor.current = key;
    save.reset();
    load(post);
  }, [isOpen, postId, post]); // eslint-disable-line react-hooks/exhaustive-deps

  // Bài mới, người dùng chỉ đăng được ở một pháp nhân: chọn sẵn khi danh sách tải xong.
  useEffect(() => {
    if (isOpen && !postId && !legalEntityId && postableLegalEntities.length === 1) {
      setValue('legalEntityId', postableLegalEntities[0].id);
    }
  }, [isOpen, postId, legalEntityId, postableLegalEntities, setValue]);

  const existing = (post?.attachments ?? []).filter((a) => keptAttachmentIds.includes(a.id));
  const attachmentCount = existing.length + uploads.items.length;
  const hasFiles = attachmentCount > 0;
  const wasSubmitted = !!post && post.status !== 'Draft';
  const isLiveEdit = !!post && (post.status === 'Published' || post.status === 'Scheduled');

  const submit = (submitNow: boolean) =>
    handleSubmit(async (v) => {
      if (!hasText(v.contentHtml) && attachmentCount === 0) {
        setUploadErrors(['Bài cần có nội dung hoặc tệp đính kèm.']);
        return;
      }
      try {
        await save.mutateAsync({
          id: post?.id ?? null,
          payload: {
            legalEntityId: v.legalEntityId,
            categoryId: v.categoryId,
            title: v.title.trim(),
            contentHtml: v.contentHtml,
            audienceType: v.audienceType,
            audienceTargetIds: v.audienceType === 'All' ? [] : v.audienceTargetIds,
            publishAtUtc: v.scheduled && v.publishAt ? new Date(v.publishAt).toISOString() : null,
            requireReadConfirm: v.requireReadConfirm,
            allowComments: v.allowComments,
            allowDownload: v.allowDownload,
            attachmentIds: [...keptAttachmentIds, ...uploads.attachments.map((a) => a.id)],
            mentionUserIds: mentions.map((m) => m.userId),
            submit: submitNow,
            rowVersionBase64: rowVersionRef.current,
          },
        });
        onClose();
      } catch {
        // Lỗi hiển thị qua MutationErrorBanner (409 có nút "Tải lại mới nhất").
      }
    })();

  const busy = save.isPending;
  const blocked = busy || uploads.isUploading || uploads.hasPending;
  const isDirty = formState.isDirty || uploads.items.length > 0 || mentions.length > 0 || keptAttachmentIds.length !== (post?.attachments.length ?? 0);

  const title = !post ? 'Soạn bài mới' : 'Sửa bài';
  const primaryLabel = isLiveEdit ? 'Cập nhật bài' : 'Gửi đăng';

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={isDirty}
      title={title}
      subtitle="Bài cần duyệt sẽ vào hàng chờ của người duyệt; người có quyền duyệt có thể đăng thẳng theo cài đặt pháp nhân."
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          {!isLiveEdit && (
            <Button variant="outline" onClick={() => void submit(false)} disabled={blocked} isLoading={busy && !save.variables?.payload.submit}
              title={wasSubmitted ? 'Lưu thay đổi, chưa gửi lại' : 'Lưu nháp, chỉ mình bạn thấy'}>
              {wasSubmitted ? 'Lưu' : 'Lưu nháp'}
            </Button>
          )}
          <Button onClick={() => void submit(true)} disabled={blocked} isLoading={busy && !!save.variables?.payload.submit}
            title={isLiveEdit ? 'Bài đã đăng sau khi sửa sẽ được duyệt lại nếu pháp nhân bật duyệt bài' : undefined}>
            {primaryLabel}
          </Button>
        </div>
      }
    >
      {postId && postQuery.isError ? (
        <QueryErrorState error={postQuery.error} onRetry={() => postQuery.refetch()} title="Không tải được bài" compact />
      ) : postId && !post ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />)}
        </div>
      ) : (
        <form onSubmit={(e) => e.preventDefault()} className="space-y-3" noValidate>
          <MutationErrorBanner
            error={save.error}
            isReloading={postQuery.isFetching}
            onReloadLatest={async () => {
              save.reset();
              if (postId) {
                const fresh = await postQuery.refetch();
                if (fresh.data) load(fresh.data);
              }
            }}
          />
          {post?.status === 'Returned' && post.reviewNote && (
            <div className="rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200" role="note">
              <span className="font-semibold">Người duyệt trả lại: </span>{post.reviewNote}
            </div>
          )}

          <section className={FORM_SECTION} aria-label="Nội dung">
            <div className={`${FORM_GRID} sm:grid-cols-2`}>
              <Controller
                name="legalEntityId"
                control={control}
                render={({ field }) => (
                  <CustomSelect
                    id="nf-legal-entity"
                    label="Đăng tại pháp nhân"
                    required
                    searchable
                    value={field.value}
                    onChange={field.onChange}
                    disabled={hasFiles || !!post}
                    title={hasFiles && !post ? 'Gỡ tệp đính kèm trước khi đổi pháp nhân' : undefined}
                    options={postableLegalEntities.map((o) => ({ value: o.id, label: o.name }))}
                    placeholder={audience.isLoading ? 'Đang tải…' : postableLegalEntities.length ? 'Chọn pháp nhân' : 'Bạn chưa được đăng bài ở pháp nhân nào'}
                    error={formState.errors.legalEntityId?.message}
                  />
                )}
              />
              <Controller
                name="categoryId"
                control={control}
                render={({ field }) => (
                  <CustomSelect
                    id="nf-category"
                    label="Danh mục"
                    required
                    value={field.value}
                    onChange={field.onChange}
                    options={(categories.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
                    placeholder={categories.isLoading ? 'Đang tải…' : 'Chọn danh mục'}
                    error={formState.errors.categoryId?.message}
                  />
                )}
              />
            </div>
            <Input id="nf-title" label="Tiêu đề" required maxLength={200} autoComplete="off" error={formState.errors.title?.message} {...register('title')} />
            <div>
              <span className={FIELD_LABEL}>Nội dung</span>
              <Controller
                name="contentHtml"
                control={control}
                render={({ field }) => (
                  <NewsfeedRichEditor
                    ref={editorRef}
                    id="nf-content"
                    resetKey={loadKey}
                    initialHtml={field.value}
                    onChange={(html) => field.onChange(html)}
                    placeholder="Bạn muốn chia sẻ điều gì với đồng nghiệp?"
                  />
                )}
              />
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <MentionPicker
                  excludeIds={mentions.map((m) => m.userId)}
                  onPick={(p) => {
                    setMentions((prev) => [...prev, p]);
                    editorRef.current?.insertText(`@${p.fullName} `);
                  }}
                />
                {mentions.map((m) => (
                  <span key={m.userId} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    @{m.fullName}
                    <button type="button" aria-label={`Bỏ nhắc tên ${m.fullName}`} className="hover:text-rose-600"
                      onClick={() => setMentions((prev) => prev.filter((x) => x.userId !== m.userId))}>
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </section>

          <section className={FORM_SECTION} aria-label="Tệp đính kèm">
            <span className={FIELD_LABEL}>
              <Paperclip className="mr-1 inline h-3.5 w-3.5" />
              Tệp đính kèm ({attachmentCount}/{MAX_ATTACHMENTS})
            </span>
            {existing.length > 0 && (
              <ul className="space-y-1">
                {existing.map((a) => (
                  <li key={a.id} className="flex min-w-0 items-center gap-2 rounded-md border border-slate-200 px-2 py-1 text-xs dark:border-slate-800">
                    <AttachmentIcon kind={a.kind} extension={a.extension} className="h-4 w-4 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{a.fileName}</span>
                    <button type="button" className="shrink-0 text-slate-400 hover:text-rose-600" aria-label={`Gỡ ${a.fileName}`}
                      onClick={() => setKeptAttachmentIds((ids) => ids.filter((x) => x !== a.id))}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <AttachmentUploader
              items={uploads.items}
              addFiles={(files) => {
                const room = MAX_ATTACHMENTS - attachmentCount;
                const list = Array.from(files);
                const rejected = uploads.addFiles(list.slice(0, Math.max(0, room)));
                if (list.length > room) rejected.push(`Mỗi bài tối đa ${MAX_ATTACHMENTS} tệp.`);
                setUploadErrors(rejected);
                return rejected;
              }}
              retry={uploads.retry}
              remove={uploads.remove}
              disabled={!legalEntityId || attachmentCount >= MAX_ATTACHMENTS}
            />
            {!legalEntityId && <p className="text-xs text-slate-500">Chọn pháp nhân đăng bài trước khi tải tệp.</p>}
            {uploadErrors.map((e) => (
              <p key={e} className="text-xs font-medium text-rose-600 dark:text-rose-400">{e}</p>
            ))}
          </section>

          <section className={FORM_SECTION} aria-label="Đối tượng xem">
            <Controller
              name="audienceType"
              control={control}
              render={({ field }) => (
                <AudiencePicker
                  type={field.value as NewsfeedAudienceType}
                  targetIds={watch('audienceTargetIds')}
                  options={audience.data ?? []}
                  isLoading={audience.isLoading}
                  error={formState.errors.audienceTargetIds?.message}
                  onChange={(type, ids) => {
                    field.onChange(type);
                    setValue('audienceTargetIds', ids, { shouldDirty: true, shouldValidate: formState.isSubmitted });
                  }}
                />
              )}
            />
          </section>

          <section className={FORM_SECTION} aria-label="Tuỳ chọn đăng">
            <div className={`${FORM_GRID} sm:grid-cols-2`}>
              {([
                ['scheduled', 'Hẹn giờ đăng', 'Bài tự hiện trên Bảng tin vào thời điểm đã chọn (sau khi được duyệt nếu cần).'],
                ['requireReadConfirm', 'Bắt buộc xác nhận đã đọc', 'Người nhận phải bấm "Đã đọc"; bạn xem được ai đã đọc, ai chưa.'],
                ['allowComments', 'Cho phép bình luận', 'Bình luận còn phụ thuộc cài đặt Bảng tin của pháp nhân.'],
                ['allowDownload', 'Cho phép tải tệp về', 'Tắt thì ẩn nút tải; không chặn được hoàn toàn việc lưu tệp.'],
              ] as const).map(([name, label, hint]) => (
                <Controller
                  key={name}
                  name={name}
                  control={control}
                  render={({ field }) => (
                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-800" title={hint}>
                      <span className="text-[13px] text-slate-700 dark:text-slate-200">{label}</span>
                      <Switch checked={field.value} onCheckedChange={field.onChange} aria-label={label} />
                    </label>
                  )}
                />
              ))}
            </div>
            {watch('scheduled') && (
              <Controller
                name="publishAt"
                control={control}
                render={({ field }) => (
                  <DatePicker
                    id="nf-publish-at"
                    label="Thời điểm đăng"
                    required
                    showTime
                    minDate={new Date()}
                    value={field.value || null}
                    onChange={(v) => field.onChange(v)}
                    error={formState.errors.publishAt?.message}
                  />
                )}
              />
            )}
          </section>
        </form>
      )}
    </SideDrawer>
  );
}
