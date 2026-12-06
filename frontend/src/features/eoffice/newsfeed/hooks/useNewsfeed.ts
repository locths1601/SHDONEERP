import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { newsfeedService } from '../newsfeedService';
import type {
  NewsfeedFeedQuery,
  NewsfeedPost,
  NewsfeedReactionType,
  NewsfeedReportStatus,
  NewsfeedReviewDecision,
  SaveNewsfeedCategoryRequest,
  SaveNewsfeedCommentRequest,
  SaveNewsfeedPostRequest,
} from '../types';

export const NEWSFEED_KEYS = {
  all: ['eoffice-newsfeed'] as const,
  categories: (includeInactive: boolean) => ['eoffice-newsfeed', 'categories', includeInactive] as const,
  audienceOptions: ['eoffice-newsfeed', 'audience-options'] as const,
  mentions: (search: string) => ['eoffice-newsfeed', 'mentions', search] as const,
  feed: (query: NewsfeedFeedQuery) => ['eoffice-newsfeed', 'feed', query] as const,
  feedRoot: ['eoffice-newsfeed', 'feed'] as const,
  post: (id: string) => ['eoffice-newsfeed', 'post', id] as const,
  mine: (status: string | undefined, page: number, pageSize: number) => ['eoffice-newsfeed', 'mine', status ?? '', page, pageSize] as const,
  review: (status: string, search: string, page: number, pageSize: number) => ['eoffice-newsfeed', 'review', status, search, page, pageSize] as const,
  summary: ['eoffice-newsfeed', 'summary'] as const,
  reactions: (id: string) => ['eoffice-newsfeed', 'reactions', id] as const,
  comments: (id: string) => ['eoffice-newsfeed', 'comments', id] as const,
  readStats: (id: string) => ['eoffice-newsfeed', 'read-stats', id] as const,
  reports: (status: string, page: number, pageSize: number) => ['eoffice-newsfeed', 'reports', status, page, pageSize] as const,
};

const noRetryOn4xx = (count: number, err: unknown) => {
  const s = (err as { status?: number })?.status;
  return !(s !== undefined && s >= 400 && s < 500) && count < 1;
};

const FEED_PAGE_SIZE = 10;

// ------------------------------------------------------------------ đọc

export const useNewsfeedCategories = (includeInactive = false) =>
  useQuery({
    queryKey: NEWSFEED_KEYS.categories(includeInactive),
    queryFn: () => (includeInactive ? newsfeedService.getAllCategories() : newsfeedService.getCategories()),
    staleTime: 5 * 60_000,
    retry: noRetryOn4xx,
  });

export const useNewsfeedAudienceOptions = (enabled = true) =>
  useQuery({
    queryKey: NEWSFEED_KEYS.audienceOptions,
    queryFn: () => newsfeedService.getAudienceOptions(),
    staleTime: 5 * 60_000,
    enabled,
    retry: noRetryOn4xx,
  });

export const useNewsfeedMentionCandidates = (search: string, enabled: boolean) =>
  useQuery({
    queryKey: NEWSFEED_KEYS.mentions(search),
    queryFn: () => newsfeedService.searchMentionCandidates(search),
    enabled,
    staleTime: 60_000,
    retry: noRetryOn4xx,
  });

/** Feed cuộn vô hạn (BT-S01): mỗi lần 10 bài, bài ghim trên cùng (máy chủ sắp xếp). */
export const useNewsfeedFeed = (query: NewsfeedFeedQuery) =>
  useInfiniteQuery({
    queryKey: NEWSFEED_KEYS.feed(query),
    queryFn: ({ pageParam }) => newsfeedService.getFeed({ ...query, pageSize: FEED_PAGE_SIZE }, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    retry: noRetryOn4xx,
  });

export const useNewsfeedPost = (id: string | null) =>
  useQuery({
    queryKey: NEWSFEED_KEYS.post(id ?? ''),
    queryFn: () => newsfeedService.getPost(id!),
    enabled: !!id,
    retry: noRetryOn4xx,
  });

export const useMyNewsfeedPosts = (status: string | undefined, page: number, pageSize: number, enabled = true) =>
  useQuery({
    queryKey: NEWSFEED_KEYS.mine(status, page, pageSize),
    queryFn: () => newsfeedService.getMine(status, page, pageSize),
    placeholderData: (prev) => prev,
    enabled,
    retry: noRetryOn4xx,
  });

export const useNewsfeedReviewQueue = (status: string, search: string, page: number, pageSize: number) =>
  useQuery({
    queryKey: NEWSFEED_KEYS.review(status, search, page, pageSize),
    queryFn: () => newsfeedService.getReviewQueue(status, search || undefined, page, pageSize),
    placeholderData: (prev) => prev,
    retry: noRetryOn4xx,
  });

export const useNewsfeedSummary = () =>
  useQuery({ queryKey: NEWSFEED_KEYS.summary, queryFn: () => newsfeedService.getSummary(), staleTime: 30_000, retry: noRetryOn4xx });

export const useNewsfeedReactions = (id: string, enabled: boolean) =>
  useQuery({ queryKey: NEWSFEED_KEYS.reactions(id), queryFn: () => newsfeedService.getReactions(id), enabled, retry: noRetryOn4xx });

export const useNewsfeedComments = (id: string, enabled: boolean) =>
  useQuery({ queryKey: NEWSFEED_KEYS.comments(id), queryFn: () => newsfeedService.getComments(id), enabled, retry: noRetryOn4xx });

export const useNewsfeedReadStats = (id: string | null) =>
  useQuery({ queryKey: NEWSFEED_KEYS.readStats(id ?? ''), queryFn: () => newsfeedService.getReadStats(id!), enabled: !!id, retry: noRetryOn4xx });

export const useNewsfeedReports = (status: NewsfeedReportStatus, page: number, pageSize: number, enabled = true) =>
  useQuery({
    queryKey: NEWSFEED_KEYS.reports(status, page, pageSize),
    queryFn: () => newsfeedService.getReports(status, page, pageSize),
    placeholderData: (prev) => prev,
    enabled,
    retry: noRetryOn4xx,
  });

// ------------------------------------------------------------------ ghi

const useInvalidateAll = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: NEWSFEED_KEYS.all });
};

/** Lưu bài; lỗi (403, 409, dữ liệu) hiển thị trong khung soạn qua `MutationErrorBanner`. */
export const useSaveNewsfeedPost = () => {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: SaveNewsfeedPostRequest }) =>
      id ? newsfeedService.updatePost(id, payload) : newsfeedService.createPost(payload),
    onSuccess: (result) => {
      const messages: Record<string, string> = {
        Draft: 'Đã lưu nháp.',
        Pending: 'Đã gửi bài chờ duyệt.',
        Scheduled: 'Đã hẹn giờ đăng bài.',
        Published: 'Đã đăng bài lên Bảng tin.',
      };
      toast.success(messages[result.status] ?? 'Đã lưu bài.');
    },
    onSettled: invalidate,
  });
};

export const useReviewNewsfeedPost = () => {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (v: { id: string; decision: NewsfeedReviewDecision; note: string | null; rowVersionBase64: string | null }) =>
      newsfeedService.reviewPost(v.id, v.decision, v.note, v.rowVersionBase64),
    onSuccess: (_, v) => {
      toast.success(v.decision === 'Approve' ? 'Đã duyệt bài.' : v.decision === 'Return' ? 'Đã trả lại bài cho người đăng.' : 'Đã từ chối bài.');
    },
    onSettled: invalidate,
  });
};

export const useRemoveNewsfeedPost = () => {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (v: { id: string; reason: string | null; rowVersionBase64: string | null }) =>
      newsfeedService.removePost(v.id, v.reason, v.rowVersionBase64),
    onSuccess: () => toast.success('Đã gỡ bài.'),
    onSettled: invalidate,
  });
};

export const usePinNewsfeedPost = () => {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (post: Pick<NewsfeedPost, 'id' | 'isPinned' | 'rowVersionBase64'>) =>
      newsfeedService.pinPost(post.id, !post.isPinned, post.rowVersionBase64),
    onSuccess: (_, post) => toast.success(post.isPinned ? 'Đã bỏ ghim bài.' : 'Đã ghim bài lên đầu Bảng tin.'),
    onError: (err: Error) => toast.error(err.message || 'Không ghim được bài.'),
    onSettled: invalidate,
  });
};

/** Đổi cảm xúc ngay trên giao diện, đồng bộ lại khi máy chủ trả lời. */
export const useReactNewsfeedPost = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; reactionType: NewsfeedReactionType | null }) => newsfeedService.react(v.id, v.reactionType),
    onError: (err: Error) => toast.error(err.message || 'Không bày tỏ cảm xúc được.'),
    onSettled: (_, __, v) => {
      void qc.invalidateQueries({ queryKey: NEWSFEED_KEYS.feedRoot });
      void qc.invalidateQueries({ queryKey: NEWSFEED_KEYS.post(v.id) });
      void qc.invalidateQueries({ queryKey: NEWSFEED_KEYS.reactions(v.id) });
    },
  });
};

export const useRecordNewsfeedView = () =>
  useMutation({ mutationFn: (id: string) => newsfeedService.recordView(id) });

const useCommentInvalidate = () => {
  const qc = useQueryClient();
  return (postId: string) => {
    void qc.invalidateQueries({ queryKey: NEWSFEED_KEYS.comments(postId) });
    void qc.invalidateQueries({ queryKey: NEWSFEED_KEYS.feedRoot });
  };
};

export const useSaveNewsfeedComment = () => {
  const invalidate = useCommentInvalidate();
  return useMutation({
    mutationFn: (v: { postId: string; commentId?: string; payload: SaveNewsfeedCommentRequest }) =>
      v.commentId
        ? newsfeedService.updateComment(v.postId, v.commentId, v.payload).then(() => undefined)
        : newsfeedService.addComment(v.postId, v.payload).then(() => undefined),
    onSettled: (_, __, v) => invalidate(v.postId),
  });
};

export const useDeleteNewsfeedComment = () => {
  const invalidate = useCommentInvalidate();
  return useMutation({
    mutationFn: (v: { postId: string; commentId: string }) => newsfeedService.deleteComment(v.postId, v.commentId),
    onSuccess: () => toast.success('Đã xoá bình luận.'),
    onError: (err: Error) => toast.error(err.message || 'Không xoá được bình luận.'),
    onSettled: (_, __, v) => invalidate(v.postId),
  });
};

export const useModerateNewsfeedComment = () => {
  const invalidate = useCommentInvalidate();
  return useMutation({
    mutationFn: (v: { postId: string; commentId: string; hide: boolean; reason?: string }) =>
      v.hide ? newsfeedService.hideComment(v.postId, v.commentId, v.reason ?? '') : newsfeedService.unhideComment(v.postId, v.commentId),
    onSuccess: (_, v) => toast.success(v.hide ? 'Đã ẩn bình luận.' : 'Đã hiện lại bình luận.'),
    onSettled: (_, __, v) => invalidate(v.postId),
  });
};

export const useConfirmNewsfeedRead = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => newsfeedService.confirmRead(id),
    onSuccess: () => toast.success('Đã xác nhận đã đọc.'),
    onError: (err: Error) => toast.error(err.message || 'Không xác nhận được.'),
    onSettled: (_, __, id) => {
      void qc.invalidateQueries({ queryKey: NEWSFEED_KEYS.feedRoot });
      void qc.invalidateQueries({ queryKey: NEWSFEED_KEYS.post(id) });
      void qc.invalidateQueries({ queryKey: NEWSFEED_KEYS.summary });
    },
  });
};

export const useReportNewsfeedContent = () =>
  useMutation({
    mutationFn: (v: { postId: string; reason: string; commentId?: string | null }) => newsfeedService.report(v.postId, v.reason, v.commentId),
    onSuccess: () => toast.success('Đã gửi báo cáo tới quản trị Bảng tin.'),
  });

export const useResolveNewsfeedReport = () => {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (v: { reportId: string; action: 'RemoveContent' | 'Dismiss'; resolution: string | null; rowVersionBase64: string | null }) =>
      newsfeedService.resolveReport(v.reportId, v.action, v.resolution, v.rowVersionBase64),
    onSuccess: (_, v) => toast.success(v.action === 'RemoveContent' ? 'Đã gỡ nội dung bị báo cáo.' : 'Đã bỏ qua báo cáo.'),
    onSettled: invalidate,
  });
};

export const useSaveNewsfeedCategory = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string | null; payload: SaveNewsfeedCategoryRequest }) =>
      v.id ? newsfeedService.updateCategory(v.id, v.payload) : newsfeedService.createCategory(v.payload).then(() => undefined),
    onSuccess: () => toast.success('Đã lưu danh mục Bảng tin.'),
    onSettled: () => qc.invalidateQueries({ queryKey: ['eoffice-newsfeed', 'categories'] }),
  });
};
