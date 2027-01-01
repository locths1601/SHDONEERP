import { useMemo, useRef, useState } from 'react';
import { EyeOff, Flag, ImagePlus, Loader2, MoreHorizontal, Pencil, SendHorizontal, Trash2, X } from 'lucide-react';
import { Button, ConfirmDialog, UserAvatar } from '@/components/common';
import { QueryErrorState, asApiError } from '@/components/common/QueryState';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { AttachmentGallery, useAttachmentUpload } from '../../files';
import { NEWSFEED_COMMENT_FILES_BASE } from '../newsfeedService';
import { relativeTime } from '../newsfeedUi';
import {
  useDeleteNewsfeedComment,
  useModerateNewsfeedComment,
  useNewsfeedComments,
  useReportNewsfeedContent,
  useSaveNewsfeedComment,
} from '../hooks/useNewsfeed';
import type { NewsfeedComment, NewsfeedMentionCandidate, NewsfeedPost } from '../types';
import { MentionPicker } from './MentionPicker';
import { ReasonDialog } from './ReasonDialog';

const MAX_IMAGES = 4;
const MAX_LENGTH = 2000;

interface ComposerProps {
  post: NewsfeedPost;
  parentCommentId?: string | null;
  editing?: NewsfeedComment | null;
  autoFocus?: boolean;
  onDone?: () => void;
  placeholder?: string;
}

/** Ô viết / sửa bình luận: chữ, @nhắc tên, tối đa 4 ảnh (BT-S03, S04). */
function CommentComposer({ post, parentCommentId = null, editing = null, autoFocus, onDone, placeholder }: ComposerProps) {
  const [text, setText] = useState(editing?.content ?? '');
  const [mentions, setMentions] = useState<NewsfeedMentionCandidate[]>([]);
  const [keptIds, setKeptIds] = useState<string[]>(editing?.attachments.map((a) => a.id) ?? []);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  // Ảnh bình luận tải theo pháp nhân của bài; máy chủ kiểm người bình luận xem được Bảng tin ở pháp nhân đó.
  const uploads = useAttachmentUpload(NEWSFEED_COMMENT_FILES_BASE, post.legalEntityId);
  const save = useSaveNewsfeedComment();
  const imageCount = keptIds.length + uploads.items.length;

  const send = async () => {
    setError(null);
    if (!text.trim() && imageCount === 0) return;
    try {
      await save.mutateAsync({
        postId: post.id,
        commentId: editing?.id,
        payload: {
          parentCommentId,
          content: text.trim(),
          attachmentIds: [...keptIds, ...uploads.attachments.map((a) => a.id)],
          attachmentLegalEntityId: post.legalEntityId,
          mentionUserIds: mentions.map((m) => m.userId),
          rowVersionBase64: editing?.rowVersionBase64 ?? null,
        },
      });
      setText('');
      setMentions([]);
      setKeptIds([]);
      uploads.reset();
      onDone?.();
    } catch (err) {
      setError(asApiError(err).message ?? 'Không gửi được bình luận.');
    }
  };

  const blocked = save.isPending || uploads.isUploading || uploads.hasPending;

  return (
    <div className="min-w-0 flex-1">
      <div className="rounded-md border border-slate-200 bg-white focus-within:border-sky-500 dark:border-slate-700 dark:bg-slate-900">
        <textarea
          ref={textRef}
          value={text}
          autoFocus={autoFocus}
          maxLength={MAX_LENGTH}
          rows={1}
          placeholder={placeholder ?? 'Viết bình luận…'}
          aria-label={editing ? 'Sửa bình luận' : 'Viết bình luận'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (!blocked) void send();
            }
            if (e.key === 'Escape' && onDone) onDone();
          }}
          className="block max-h-40 min-h-[30px] w-full resize-y bg-transparent px-2.5 py-1.5 text-[13px] text-slate-800 outline-none dark:text-slate-100"
        />
        {(keptIds.length > 0 || uploads.items.length > 0) && (
          <div className="flex flex-wrap gap-1.5 px-2 pb-1.5">
            {editing?.attachments.filter((a) => keptIds.includes(a.id)).map((a) => (
              <span key={a.id} className="inline-flex max-w-[10rem] items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-2xs dark:bg-slate-800">
                <span className="truncate">{a.fileName}</span>
                <button type="button" aria-label={`Gỡ ${a.fileName}`} onClick={() => setKeptIds((ids) => ids.filter((x) => x !== a.id))}><X className="h-3 w-3" /></button>
              </span>
            ))}
            {uploads.items.map((u) => (
              <span key={u.localId} className="inline-flex max-w-[10rem] items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-2xs dark:bg-slate-800">
                {u.status === 'uploading' && <Loader2 className="h-3 w-3 animate-spin" />}
                <span className={`truncate ${u.status === 'error' ? 'text-rose-600' : ''}`} title={u.error}>{u.fileName}</span>
                <button type="button" aria-label={`Gỡ ${u.fileName}`} onClick={() => uploads.remove(u.localId)}><X className="h-3 w-3" /></button>
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-0.5 border-t border-slate-100 px-1 py-0.5 dark:border-slate-800">
          <MentionPicker
            compact
            excludeIds={mentions.map((m) => m.userId)}
            onPick={(p) => {
              setMentions((prev) => [...prev, p]);
              setText((t) => `${t}${t && !t.endsWith(' ') ? ' ' : ''}@${p.fullName} `);
              textRef.current?.focus();
            }}
          />
          <button
            type="button"
            className="inline-flex h-[26px] items-center rounded-md px-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800"
            title={`Đính kèm ảnh (tối đa ${MAX_IMAGES})`}
            aria-label="Đính kèm ảnh"
            disabled={imageCount >= MAX_IMAGES}
            onClick={() => fileRef.current?.click()}
          >
            <ImagePlus className="h-3.5 w-3.5" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              const images = files.filter((f) => f.type.startsWith('image/'));
              const room = MAX_IMAGES - imageCount;
              const rejected = uploads.addFiles(images.slice(0, Math.max(0, room)));
              if (images.length < files.length) rejected.push('Bình luận chỉ đính kèm được ảnh.');
              if (images.length > room) rejected.push(`Mỗi bình luận tối đa ${MAX_IMAGES} ảnh.`);
              setError(rejected[0] ?? null);
            }}
          />
          <div className="ml-auto flex items-center gap-1">
            {onDone && (
              <Button variant="ghost" size="sm" onClick={onDone} disabled={save.isPending}>Huỷ</Button>
            )}
            <Button size="sm" className="w-[26px] px-0" onClick={() => void send()} disabled={blocked || (!text.trim() && imageCount === 0)}
              isLoading={save.isPending} title={editing ? 'Lưu bình luận' : 'Gửi bình luận (Enter)'} aria-label={editing ? 'Lưu bình luận' : 'Gửi bình luận'}>
              {!save.isPending && <SendHorizontal className="h-3.5 w-3.5" />}
            </Button>
          </div>
        </div>
      </div>
      {error && <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">{error}</p>}
    </div>
  );
}

interface ItemProps {
  post: NewsfeedPost;
  comment: NewsfeedComment;
  canModerate: boolean;
  canReply: boolean;
  onReply: (comment: NewsfeedComment) => void;
}

function CommentItem({ post, comment, canModerate, canReply, onReply }: ItemProps) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dialog, setDialog] = useState<'hide' | 'report' | null>(null);
  const remove = useDeleteNewsfeedComment();
  const moderate = useModerateNewsfeedComment();
  const report = useReportNewsfeedContent();

  if (editing) {
    return (
      <div className="flex gap-2">
        <UserAvatar name={comment.authorName} size="xs" />
        <CommentComposer post={post} editing={comment} autoFocus onDone={() => setEditing(false)} />
      </div>
    );
  }

  return (
    <div className="group flex gap-2">
      <UserAvatar name={comment.authorName} size="xs" />
      <div className="min-w-0 flex-1">
        <div className={`inline-block max-w-full rounded-xl px-3 py-1.5 ${comment.isHidden ? 'border border-dashed border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/30' : 'bg-slate-100 dark:bg-slate-800'}`}>
          <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{comment.authorName}</div>
          {comment.isHidden && (
            <div className="text-2xs font-medium text-amber-700 dark:text-amber-300" title={comment.hiddenReason ?? undefined}>
              <EyeOff className="mr-1 inline h-3 w-3" />Đã bị ẩn{comment.hiddenReason ? `: ${comment.hiddenReason}` : ''}
            </div>
          )}
          {comment.content && <p className="whitespace-pre-wrap break-words text-[13px] text-slate-700 dark:text-slate-200">{comment.content}</p>}
        </div>
        {comment.attachments.length > 0 && (
          <div className="mt-1 max-w-xs">
            <AttachmentGallery basePath={NEWSFEED_COMMENT_FILES_BASE} attachments={comment.attachments} allowDownload={post.allowDownload} />
          </div>
        )}
        <div className="mt-0.5 flex items-center gap-3 px-1 text-2xs text-slate-500">
          <span title={comment.createdAtUtc}>{relativeTime(comment.createdAtUtc)}{comment.isEdited ? ' · đã sửa' : ''}</span>
          {canReply && !comment.isHidden && (
            <button type="button" className="font-semibold hover:underline" onClick={() => onReply(comment)}>Trả lời</button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="rounded p-0.5 opacity-60 hover:bg-slate-100 hover:opacity-100 group-hover:opacity-100 dark:hover:bg-slate-800" aria-label="Thao tác bình luận">
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {comment.isMine && (
                <>
                  <DropdownMenuItem onSelect={() => setEditing(true)}><Pencil className="mr-2 h-3.5 w-3.5" />Sửa</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setConfirmDelete(true)} className="text-rose-600"><Trash2 className="mr-2 h-3.5 w-3.5" />Xoá</DropdownMenuItem>
                </>
              )}
              {canModerate && !comment.isMine && (
                comment.isHidden ? (
                  <DropdownMenuItem onSelect={() => moderate.mutate({ postId: post.id, commentId: comment.id, hide: false })}>
                    <EyeOff className="mr-2 h-3.5 w-3.5" />Hiện lại
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onSelect={() => setDialog('hide')}><EyeOff className="mr-2 h-3.5 w-3.5" />Ẩn bình luận</DropdownMenuItem>
                )
              )}
              {!comment.isMine && (
                <DropdownMenuItem onSelect={() => setDialog('report')}><Flag className="mr-2 h-3.5 w-3.5" />Báo cáo vi phạm</DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Xoá bình luận?"
        description="Bình luận và ảnh đính kèm sẽ không còn hiện với mọi người. Không hoàn tác được."
        variant="danger"
        confirmLabel="Xoá"
        isLoading={remove.isPending}
        onConfirm={() => remove.mutate({ postId: post.id, commentId: comment.id }, { onSettled: () => setConfirmDelete(false) })}
      />
      <ReasonDialog
        isOpen={dialog === 'hide'}
        onClose={() => setDialog(null)}
        title="Ẩn bình luận"
        description="Bình luận bị ẩn với mọi người, trừ người viết và quản trị Bảng tin. Có ghi lại ai ẩn, lúc nào, lý do."
        label="Lý do ẩn"
        confirmLabel="Ẩn bình luận"
        destructive
        isLoading={moderate.isPending}
        error={moderate.error}
        onConfirm={(reason) => moderate.mutate({ postId: post.id, commentId: comment.id, hide: true, reason }, { onSuccess: () => setDialog(null) })}
      />
      <ReasonDialog
        isOpen={dialog === 'report'}
        onClose={() => setDialog(null)}
        title="Báo cáo bình luận vi phạm"
        description="Quản trị Bảng tin sẽ xem xét. Người viết không biết ai đã báo cáo."
        label="Vi phạm gì?"
        confirmLabel="Gửi báo cáo"
        isLoading={report.isPending}
        error={report.error}
        onConfirm={(reason) => report.mutate({ postId: post.id, commentId: comment.id, reason }, { onSuccess: () => setDialog(null) })}
      />
    </div>
  );
}

/** Bình luận của một bài: trả lời 1 cấp, sửa / xoá của mình, ẩn (quản trị), báo cáo (BT-S03, S07). */
export function CommentSection({ post }: { post: NewsfeedPost }) {
  const { data, isLoading, isError, error, refetch } = useNewsfeedComments(post.id, true);
  const [replyTo, setReplyTo] = useState<NewsfeedComment | null>(null);

  const { roots, replies } = useMemo(() => {
    const items = data?.items ?? [];
    const byParent = new Map<string, NewsfeedComment[]>();
    items.filter((c) => c.parentCommentId).forEach((c) => {
      const list = byParent.get(c.parentCommentId!) ?? [];
      list.push(c);
      byParent.set(c.parentCommentId!, list);
    });
    return { roots: items.filter((c) => !c.parentCommentId), replies: byParent };
  }, [data]);

  const enabled = data?.commentsEnabled ?? post.commentsEnabled;
  const canWrite = enabled && post.isLive;

  if (isLoading) {
    return (
      <div className="space-y-2 pt-2" aria-busy="true">
        {[0, 1].map((i) => <div key={i} className="h-10 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />)}
      </div>
    );
  }
  if (isError) return <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được bình luận" compact />;

  return (
    <div className="space-y-2.5 pt-2">
      {roots.length === 0 && !canWrite && <p className="text-xs text-slate-500">Bài này đã tắt bình luận.</p>}
      {roots.map((c) => (
        <div key={c.id} className="space-y-2">
          <CommentItem post={post} comment={c} canModerate={!!data?.canModerate} canReply={canWrite} onReply={setReplyTo} />
          {((replies.get(c.id)?.length ?? 0) > 0 || replyTo?.id === c.id) && (
            <div className="ml-8 space-y-2 border-l border-slate-200 pl-3 dark:border-slate-800">
              {(replies.get(c.id) ?? []).map((r) => (
                <CommentItem key={r.id} post={post} comment={r} canModerate={!!data?.canModerate} canReply={canWrite} onReply={() => setReplyTo(c)} />
              ))}
              {replyTo?.id === c.id && canWrite && (
                <div className="flex gap-2">
                  <CommentComposer post={post} parentCommentId={c.id} autoFocus placeholder={`Trả lời ${c.authorName}…`} onDone={() => setReplyTo(null)} />
                </div>
              )}
            </div>
          )}
        </div>
      ))}
      {canWrite ? (
        <div className="flex gap-2">
          <CommentComposer post={post} />
        </div>
      ) : (
        roots.length > 0 && <p className="text-xs text-slate-500">Bình luận đã tắt cho bài này.</p>
      )}
    </div>
  );
}
