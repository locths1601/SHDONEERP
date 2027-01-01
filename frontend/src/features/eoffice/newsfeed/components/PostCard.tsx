import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Eye,
  Flag,
  Globe2,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Trash2,
  Users,
} from 'lucide-react';
import { Button, Modal, StatusBadge, UserAvatar } from '@/components/common';
import { QueryErrorState } from '@/components/common/QueryState';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatUtcDate } from '@/lib/utils';
import { AttachmentGallery } from '../../files';
import { NEWSFEED_BASE } from '../newsfeedService';
import { AUDIENCE_LABEL, POST_STATUS, REACTIONS, reactionOf, relativeTime, toTone } from '../newsfeedUi';
import {
  useConfirmNewsfeedRead,
  useNewsfeedReactions,
  usePinNewsfeedPost,
  useReactNewsfeedPost,
  useRecordNewsfeedView,
  useRemoveNewsfeedPost,
  useReportNewsfeedContent,
} from '../hooks/useNewsfeed';
import type { NewsfeedPost, NewsfeedReactionType } from '../types';
import { CommentSection } from './CommentSection';
import { ReadStatsDrawer } from './ReadStatsDrawer';
import { ReasonDialog } from './ReasonDialog';

interface Props {
  post: NewsfeedPost;
  onEdit: (postId: string) => void;
}

/** Ai đã bày tỏ cảm xúc (BT-S02). */
function ReactionsModal({ postId, isOpen, onClose }: { postId: string; isOpen: boolean; onClose: () => void }) {
  const { data = [], isLoading, isError, error, refetch } = useNewsfeedReactions(postId, isOpen);
  const [filter, setFilter] = useState<NewsfeedReactionType | 'all'>('all');
  const counts = REACTIONS.map((r) => ({ ...r, count: data.filter((x) => x.reactionType === r.type).length })).filter((r) => r.count > 0);
  const list = filter === 'all' ? data : data.filter((x) => x.reactionType === filter);
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Cảm xúc về bài viết" size="sm">
      {isLoading ? (
        <div className="space-y-2" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-8 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />)}</div>
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} compact />
      ) : (
        <div className="space-y-2">
          <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Lọc theo cảm xúc">
            {[{ type: 'all' as const, emoji: '', label: 'Tất cả', count: data.length }, ...counts].map((r) => (
              <button key={r.type} type="button" role="tab" aria-selected={filter === r.type} onClick={() => setFilter(r.type)}
                className={`shrink-0 rounded-md px-2 py-1 text-xs ${filter === r.type ? 'bg-sky-100 font-semibold text-sky-800 dark:bg-sky-950/50 dark:text-sky-200' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
                {r.emoji} {r.label} {r.count}
              </button>
            ))}
          </div>
          <ul className="max-h-80 space-y-1 overflow-y-auto">
            {list.map((x) => (
              <li key={x.userId} className="flex items-center gap-2 py-1">
                <UserAvatar name={x.userName} size="xs" />
                <span className="min-w-0 flex-1 truncate text-sm text-slate-800 dark:text-slate-100">{x.userName}</span>
                <span aria-label={reactionOf(x.reactionType)?.label}>{reactionOf(x.reactionType)?.emoji}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}

/** Một bài trên Bảng tin: nội dung, tệp xem trực tiếp, cảm xúc, bình luận, xác nhận đã đọc, thao tác theo quyền. */
export function PostCard({ post, onEdit }: Props) {
  const [showComments, setShowComments] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reactorsOpen, setReactorsOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [dialog, setDialog] = useState<'remove' | 'report' | null>(null);
  const react = useReactNewsfeedPost();
  const pin = usePinNewsfeedPost();
  const confirmRead = useConfirmNewsfeedRead();
  const remove = useRemoveNewsfeedPost();
  const report = useReportNewsfeedContent();
  const recordView = useRecordNewsfeedView();

  // Lượt xem (BT-S05): ghi một lần khi bài hiện ít nhất một nửa trên màn hình; máy chủ chỉ đếm mỗi người một lần.
  const cardRef = useRef<HTMLElement>(null);
  const viewed = useRef(false);
  useEffect(() => {
    const el = cardRef.current;
    if (!el || !post.isLive || viewed.current || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !viewed.current) {
        viewed.current = true;
        recordView.mutate(post.id);
        io.disconnect();
      }
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [post.id, post.isLive]); // eslint-disable-line react-hooks/exhaustive-deps

  const mine = reactionOf(post.myReaction);
  const top = (post.topReactions ?? '').split(',').map(reactionOf).filter(Boolean);
  const canInteract = post.isLive;
  const status = POST_STATUS[post.status];
  const shownAt = post.publishedAtUtc ?? post.publishAtUtc ?? post.createdAtUtc;
  const canEdit = post.isAuthor && post.status !== 'Removed' && post.status !== 'Rejected';
  const canRemove = (post.isAuthor || post.canManage) && post.status !== 'Removed';
  const managerRemove = post.canManage && !post.isAuthor;

  const setReaction = (type: NewsfeedReactionType | null) => {
    setPickerOpen(false);
    react.mutate({ id: post.id, reactionType: type });
  };

  return (
    <article ref={cardRef} className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" aria-labelledby={`nf-title-${post.id}`}>
      <header className="flex items-start gap-3 px-4 pt-3">
        <UserAvatar name={post.authorName} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{post.authorName}</span>
            {post.isPinned && <Pin className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-label="Bài được ghim" />}
          </div>
          <div className="flex min-w-0 items-center gap-1.5 text-2xs text-slate-500" title={`${post.legalEntityName} · ${formatUtcDate(shownAt)}`}>
            <span className="shrink-0">{relativeTime(shownAt)}</span>
            <span aria-hidden>·</span>
            {post.audienceType === 'All' ? <Globe2 className="h-3 w-3 shrink-0" aria-label={AUDIENCE_LABEL.All} /> : <Users className="h-3 w-3 shrink-0" aria-label={AUDIENCE_LABEL[post.audienceType]} />}
            <span className="truncate">{post.legalEntityName}</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <StatusBadge status={post.categoryName} label={post.categoryName} tone={toTone(post.categoryColor)} size="sm" />
          {post.status !== 'Published' && <StatusBadge status={post.status} label={status.label} tone={status.tone} size="sm" />}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Thao tác bài viết">
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canEdit && <DropdownMenuItem onSelect={() => onEdit(post.id)}><Pencil className="mr-2 h-3.5 w-3.5" />Sửa bài</DropdownMenuItem>}
              {post.canApprove && post.isLive && (
                <DropdownMenuItem onSelect={() => pin.mutate(post)}>
                  {post.isPinned ? <PinOff className="mr-2 h-3.5 w-3.5" /> : <Pin className="mr-2 h-3.5 w-3.5" />}
                  {post.isPinned ? 'Bỏ ghim' : 'Ghim lên đầu'}
                </DropdownMenuItem>
              )}
              {post.requireReadConfirm && (post.isAuthor || post.canManage) && (
                <DropdownMenuItem onSelect={() => setStatsOpen(true)}><BarChart3 className="mr-2 h-3.5 w-3.5" />Ai đã đọc</DropdownMenuItem>
              )}
              {!post.isAuthor && post.isLive && (
                <DropdownMenuItem onSelect={() => setDialog('report')}><Flag className="mr-2 h-3.5 w-3.5" />Báo cáo vi phạm</DropdownMenuItem>
              )}
              {canRemove && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setDialog('remove')} className="text-rose-600"><Trash2 className="mr-2 h-3.5 w-3.5" />Gỡ bài</DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <div className="space-y-2 px-4 py-3">
        <h2 id={`nf-title-${post.id}`} className="text-base font-semibold text-slate-900 dark:text-slate-50">{post.title}</h2>
        {post.status === 'Scheduled' && post.publishAtUtc && (
          <p className="text-xs text-sky-700 dark:text-sky-300"><CalendarClock className="mr-1 inline h-3.5 w-3.5" />Hẹn đăng {formatUtcDate(post.publishAtUtc)}</p>
        )}
        {post.contentHtml && (
          // Nội dung đã được máy chủ lọc theo danh sách thẻ cho phép (NewsfeedHtmlSanitizer) trước khi lưu.
          <div className="newsfeed-content text-sm text-slate-700 dark:text-slate-200" dangerouslySetInnerHTML={{ __html: post.contentHtml }} />
        )}
        {post.attachments.length > 0 && (
          <AttachmentGallery basePath={NEWSFEED_BASE} attachments={post.attachments} allowDownload={post.allowDownload} />
        )}
      </div>

      {post.requireReadConfirm && post.isLive && !post.isAuthor && (
        <div className={`mx-4 mb-2 flex items-center justify-between gap-3 rounded-md px-3 py-2 text-xs ${post.isReadConfirmed ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200' : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200'}`}>
          {post.isReadConfirmed ? (
            <span><CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />Bạn đã xác nhận đã đọc thông báo này.</span>
          ) : (
            <>
              <span className="min-w-0">Thông báo này yêu cầu bạn xác nhận đã đọc.</span>
              <Button size="sm" className="shrink-0" onClick={() => confirmRead.mutate(post.id)} isLoading={confirmRead.isPending}>Đã đọc</Button>
            </>
          )}
        </div>
      )}

      {canInteract && (
        <>
          <div className="flex items-center justify-between gap-3 px-4 pb-1.5 text-xs text-slate-500">
            {post.reactionCount > 0 ? (
              <button type="button" className="inline-flex items-center gap-1 hover:underline" onClick={() => setReactorsOpen(true)} title="Xem ai đã bày tỏ cảm xúc">
                <span aria-hidden>{top.map((r) => r!.emoji).join('')}</span>
                <span>{post.reactionCount}</span>
              </button>
            ) : <span />}
            <div className="flex items-center gap-3">
              {post.commentCount > 0 && (
                <button type="button" className="hover:underline" onClick={() => setShowComments(true)}>{post.commentCount} bình luận</button>
              )}
              <span className="inline-flex items-center gap-1" title="Lượt xem"><Eye className="h-3.5 w-3.5" />{post.viewCount}</span>
            </div>
          </div>
          <div className="mx-4 flex items-center gap-1 border-t border-slate-100 py-1 dark:border-slate-800">
            <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={`inline-flex h-[30px] flex-1 items-center justify-center gap-1.5 rounded-md text-[13px] hover:bg-slate-100 dark:hover:bg-slate-800 ${mine ? 'font-semibold text-sky-700 dark:text-sky-300' : 'text-slate-600 dark:text-slate-300'}`}
                  aria-label={mine ? `Đã bày tỏ: ${mine.label}. Đổi cảm xúc` : 'Bày tỏ cảm xúc'}
                >
                  <span aria-hidden>{mine?.emoji ?? '👍'}</span>
                  {mine?.label ?? 'Thích'}
                </button>
              </PopoverTrigger>
              <PopoverContent side="top" align="start" className="flex w-auto gap-0.5 p-1">
                {REACTIONS.map((r) => (
                  <button key={r.type} type="button" title={r.label} aria-label={r.label} aria-pressed={post.myReaction === r.type}
                    onClick={() => setReaction(post.myReaction === r.type ? null : r.type)}
                    className={`rounded-full p-1.5 text-xl transition-transform hover:scale-125 ${post.myReaction === r.type ? 'bg-sky-100 dark:bg-sky-950/50' : ''}`}>
                    {r.emoji}
                  </button>
                ))}
                {mine && (
                  <button type="button" className="ml-1 rounded-md px-2 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => setReaction(null)}>Bỏ</button>
                )}
              </PopoverContent>
            </Popover>
            <button
              type="button"
              className="inline-flex h-[30px] flex-1 items-center justify-center gap-1.5 rounded-md text-[13px] text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-expanded={showComments}
              onClick={() => setShowComments((v) => !v)}
            >
              <MessageCircle className="h-4 w-4" />Bình luận
            </button>
          </div>
          {showComments && (
            <div className="px-4 pb-3">
              <CommentSection post={post} />
            </div>
          )}
        </>
      )}

      {!canInteract && post.reviewNote && (post.status === 'Returned' || post.status === 'Rejected') && (
        <p className="mx-4 mb-3 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          <span className="font-semibold">{post.reviewedByName ?? 'Người duyệt'}: </span>{post.reviewNote}
        </p>
      )}

      <ReactionsModal postId={post.id} isOpen={reactorsOpen} onClose={() => setReactorsOpen(false)} />
      <ReadStatsDrawer postId={statsOpen ? post.id : null} title={post.title} onClose={() => setStatsOpen(false)} />
      <ReasonDialog
        isOpen={dialog === 'remove'}
        onClose={() => setDialog(null)}
        title={post.status === 'Draft' ? 'Xoá bản nháp?' : 'Gỡ bài khỏi Bảng tin?'}
        description={post.status === 'Draft'
          ? 'Bản nháp và tệp đính kèm sẽ bị xoá.'
          : managerRemove
            ? 'Bài không còn hiện với ai. Người đăng nhận thông báo kèm lý do; có ghi lại ai gỡ, lúc nào.'
            : 'Bài không còn hiện với ai. Không hoàn tác được.'}
        label="Lý do"
        required={managerRemove}
        confirmLabel={post.status === 'Draft' ? 'Xoá nháp' : 'Gỡ bài'}
        destructive
        isLoading={remove.isPending}
        error={remove.error}
        onConfirm={(reason) => remove.mutate({ id: post.id, reason: reason || null, rowVersionBase64: post.rowVersionBase64 }, { onSuccess: () => setDialog(null) })}
      />
      <ReasonDialog
        isOpen={dialog === 'report'}
        onClose={() => setDialog(null)}
        title="Báo cáo bài vi phạm"
        description="Quản trị Bảng tin sẽ xem xét. Người đăng không biết ai đã báo cáo."
        label="Vi phạm gì?"
        confirmLabel="Gửi báo cáo"
        isLoading={report.isPending}
        error={report.error}
        onConfirm={(reason) => report.mutate({ postId: post.id, reason }, { onSuccess: () => setDialog(null) })}
      />
    </article>
  );
}
