import { useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Globe2, Users } from 'lucide-react';
import { Button, InfoRow, SideDrawer, StatusBadge } from '@/components/common';
import { MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { formatUtcDate, parseUtcDate } from '@/lib/utils';
import { AttachmentGallery } from '../../files';
import { NEWSFEED_BASE } from '../newsfeedService';
import { AUDIENCE_LABEL, POST_STATUS, splitIds, toTone } from '../newsfeedUi';
import { useNewsfeedAudienceOptions, useNewsfeedPost, useReviewNewsfeedPost } from '../hooks/useNewsfeed';
import type { NewsfeedReviewDecision } from '../types';
import { ReasonDialog } from './ReasonDialog';

interface Props {
  postId: string | null;
  onClose: () => void;
}

/** Xem trước và duyệt một bài (EO-21, BT-A01..A03): duyệt, trả lại hoặc từ chối (bắt buộc lý do). */
export function ReviewDrawer({ postId, onClose }: Props) {
  const { data: post, isLoading, isError, error, refetch, isFetching } = useNewsfeedPost(postId);
  const audience = useNewsfeedAudienceOptions(!!postId);
  const review = useReviewNewsfeedPost();
  const [reasonFor, setReasonFor] = useState<Exclude<NewsfeedReviewDecision, 'Approve'> | null>(null);

  const names = useMemo(() => new Map((audience.data ?? []).map((o) => [o.id, o.name])), [audience.data]);
  const targets = splitIds(post?.audienceTargetIds).map((id) => names.get(id) ?? 'Đơn vị không còn hiệu lực');
  const canDecide = !!post && post.status === 'Pending' && post.canApprove;

  const decide = (decision: NewsfeedReviewDecision, note: string | null) =>
    post &&
    review.mutate(
      { id: post.id, decision, note, rowVersionBase64: post.rowVersionBase64 },
      {
        onSuccess: () => {
          setReasonFor(null);
          onClose();
        },
      },
    );

  const reload = () => {
    review.reset();
    void refetch();
  };

  return (
    <SideDrawer
      isOpen={!!postId}
      onClose={onClose}
      title="Duyệt bài"
      subtitle={post?.title}
      footer={
        canDecide ? (
          <div className="flex w-full items-center justify-end gap-3">
            <Button variant="outline" onClick={() => setReasonFor('Reject')} disabled={review.isPending} className="text-rose-600">Từ chối</Button>
            <Button variant="outline" onClick={() => setReasonFor('Return')} disabled={review.isPending}>Trả lại</Button>
            <Button onClick={() => decide('Approve', null)} isLoading={review.isPending && review.variables?.decision === 'Approve'}>
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              {(parseUtcDate(post?.publishAtUtc)?.getTime() ?? 0) > Date.now() ? 'Duyệt (đăng theo hẹn giờ)' : 'Duyệt và đăng'}
            </Button>
          </div>
        ) : undefined
      }
    >
      {isLoading ? (
        <div className="space-y-3" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />)}</div>
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được bài" compact />
      ) : post ? (
        <div className="space-y-3">
          {!reasonFor && <MutationErrorBanner error={review.error} isReloading={isFetching} onReloadLatest={reload} />}
          {post.status !== 'Pending' && (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200" role="status">
              Bài đang ở trạng thái <strong>{POST_STATUS[post.status].label}</strong>
              {post.reviewedByName ? ` — ${post.reviewedByName} xử lý lúc ${formatUtcDate(post.reviewedAtUtc)}` : ''}.
              {post.reviewNote ? ` Lý do: ${post.reviewNote}` : ''}
            </div>
          )}
          <div className="space-y-2.5 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
            <InfoRow label="Người đăng">{post.authorName}</InfoRow>
            <InfoRow label="Pháp nhân">{post.legalEntityName}</InfoRow>
            <InfoRow label="Danh mục">
              <StatusBadge status={post.categoryName} label={post.categoryName} tone={toTone(post.categoryColor)} size="sm" />
            </InfoRow>
            <InfoRow label="Gửi lúc">{formatUtcDate(post.submittedAtUtc)}</InfoRow>
            <InfoRow label="Người xem">
              <span className="inline-flex items-center gap-1">
                {post.audienceType === 'All' ? <Globe2 className="h-3.5 w-3.5 shrink-0" /> : <Users className="h-3.5 w-3.5 shrink-0" />}
                {post.audienceType === 'All' ? AUDIENCE_LABEL.All : targets.join(', ')}
              </span>
            </InfoRow>
            {post.publishAtUtc && (
              <InfoRow label="Hẹn đăng">
                <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" />{formatUtcDate(post.publishAtUtc)}</span>
              </InfoRow>
            )}
            {post.version > 1 && <InfoRow label="Phiên bản">{`Lần sửa thứ ${post.version - 1}`}</InfoRow>}
            {post.requireReadConfirm && <InfoRow label="Xác nhận đã đọc">Bắt buộc</InfoRow>}
          </div>
          <article className="space-y-2 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">{post.title}</h2>
            {/* Nội dung đã được máy chủ lọc theo danh sách thẻ cho phép trước khi lưu. */}
            <div className="newsfeed-content text-sm text-slate-700 dark:text-slate-200" dangerouslySetInnerHTML={{ __html: post.contentHtml }} />
            {post.attachments.length > 0 && <AttachmentGallery basePath={NEWSFEED_BASE} attachments={post.attachments} allowDownload />}
          </article>
        </div>
      ) : null}

      <ReasonDialog
        isOpen={!!reasonFor}
        onClose={() => setReasonFor(null)}
        title={reasonFor === 'Reject' ? 'Từ chối bài' : 'Trả lại bài để sửa'}
        description={reasonFor === 'Reject'
          ? 'Bài sẽ không được đăng. Người đăng nhận thông báo kèm lý do.'
          : 'Người đăng nhận thông báo kèm lý do, sửa rồi gửi lại.'}
        label="Lý do"
        confirmLabel={reasonFor === 'Reject' ? 'Từ chối' : 'Trả lại'}
        destructive={reasonFor === 'Reject'}
        isLoading={review.isPending}
        error={review.error}
        onReloadLatest={() => {
          setReasonFor(null);
          reload();
        }}
        onConfirm={(note) => reasonFor && decide(reasonFor, note)}
      />
    </SideDrawer>
  );
}
