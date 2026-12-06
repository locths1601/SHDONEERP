import { apiClient } from '@/lib/apiClient';
import type {
  NewsfeedAudienceOption,
  NewsfeedCategory,
  NewsfeedCommentList,
  NewsfeedFeedQuery,
  NewsfeedMentionCandidate,
  NewsfeedPost,
  NewsfeedPostListItem,
  NewsfeedReactionType,
  NewsfeedReactionUser,
  NewsfeedReadStats,
  NewsfeedReport,
  NewsfeedReportStatus,
  NewsfeedReviewDecision,
  NewsfeedSaveResult,
  NewsfeedSummary,
  PagedResult,
  SaveNewsfeedCategoryRequest,
  SaveNewsfeedCommentRequest,
  SaveNewsfeedPostRequest,
} from './types';

/** Gốc API Bảng tin; cũng là `basePath` của tệp bài (`/uploads`, `/attachments/...`). */
export const NEWSFEED_BASE = '/eoffice/newsfeed';
/** Gốc tệp ảnh của bình luận. */
export const NEWSFEED_COMMENT_FILES_BASE = `${NEWSFEED_BASE}/comment-files`;

const clean = (params: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));

export const newsfeedService = {
  // EO-19 — danh mục
  getCategories: () => apiClient.get<NewsfeedCategory[]>(`${NEWSFEED_BASE}/categories`),
  getAllCategories: () => apiClient.get<NewsfeedCategory[]>(`${NEWSFEED_BASE}/settings/categories`),
  createCategory: (payload: SaveNewsfeedCategoryRequest) => apiClient.post<{ id: string }>(`${NEWSFEED_BASE}/settings/categories`, payload),
  updateCategory: (id: string, payload: SaveNewsfeedCategoryRequest) => apiClient.put<void>(`${NEWSFEED_BASE}/settings/categories/${id}`, payload),

  getAudienceOptions: () => apiClient.get<NewsfeedAudienceOption[]>(`${NEWSFEED_BASE}/audience-options`),
  searchMentionCandidates: (search: string) =>
    apiClient.get<NewsfeedMentionCandidate[]>(`${NEWSFEED_BASE}/mention-candidates`, clean({ search })),

  // EO-20 — soạn bài
  createPost: (payload: SaveNewsfeedPostRequest) => apiClient.post<NewsfeedSaveResult>(`${NEWSFEED_BASE}/posts`, payload),
  updatePost: (id: string, payload: SaveNewsfeedPostRequest) => apiClient.put<NewsfeedSaveResult>(`${NEWSFEED_BASE}/posts/${id}`, payload),
  removePost: (id: string, reason: string | null, rowVersionBase64: string | null) =>
    apiClient.post<void>(`${NEWSFEED_BASE}/posts/${id}/remove`, { reason, rowVersionBase64 }),
  getMine: (status: string | undefined, pageNumber: number, pageSize: number) =>
    apiClient.get<PagedResult<NewsfeedPostListItem>>(`${NEWSFEED_BASE}/posts/mine`, clean({ status, pageNumber, pageSize })),

  // EO-21 — duyệt
  getReviewQueue: (status: string, searchTerm: string | undefined, pageNumber: number, pageSize: number) =>
    apiClient.get<PagedResult<NewsfeedPostListItem>>(`${NEWSFEED_BASE}/review`, clean({ status, searchTerm, pageNumber, pageSize })),
  reviewPost: (id: string, decision: NewsfeedReviewDecision, note: string | null, rowVersionBase64: string | null) =>
    apiClient.post<void>(`${NEWSFEED_BASE}/posts/${id}/review`, { decision, note, rowVersionBase64 }),
  pinPost: (id: string, pinned: boolean, rowVersionBase64: string | null) =>
    apiClient.post<void>(`${NEWSFEED_BASE}/posts/${id}/pin`, { pinned, rowVersionBase64 }),

  // EO-22 — feed
  getFeed: (query: NewsfeedFeedQuery, pageNumber: number) =>
    apiClient.get<PagedResult<NewsfeedPost>>(`${NEWSFEED_BASE}/posts`, clean({ ...query, onlyUnconfirmed: query.onlyUnconfirmed || undefined, pageNumber })),
  getPost: (id: string) => apiClient.get<NewsfeedPost>(`${NEWSFEED_BASE}/posts/${id}`),
  recordView: (id: string) => apiClient.post<void>(`${NEWSFEED_BASE}/posts/${id}/view`),
  getSummary: () => apiClient.get<NewsfeedSummary>(`${NEWSFEED_BASE}/summary`),

  // EO-23 — cảm xúc, bình luận
  react: (id: string, reactionType: NewsfeedReactionType | null) =>
    apiClient.put<void>(`${NEWSFEED_BASE}/posts/${id}/reaction`, { reactionType }),
  getReactions: (id: string) => apiClient.get<NewsfeedReactionUser[]>(`${NEWSFEED_BASE}/posts/${id}/reactions`),
  getComments: (id: string) => apiClient.get<NewsfeedCommentList>(`${NEWSFEED_BASE}/posts/${id}/comments`),
  addComment: (id: string, payload: SaveNewsfeedCommentRequest) => apiClient.post<{ id: string }>(`${NEWSFEED_BASE}/posts/${id}/comments`, payload),
  updateComment: (id: string, commentId: string, payload: SaveNewsfeedCommentRequest) =>
    apiClient.put<void>(`${NEWSFEED_BASE}/posts/${id}/comments/${commentId}`, payload),
  deleteComment: (id: string, commentId: string) => apiClient.delete<void>(`${NEWSFEED_BASE}/posts/${id}/comments/${commentId}`),

  // EO-24 — xác nhận đã đọc
  confirmRead: (id: string) => apiClient.post<void>(`${NEWSFEED_BASE}/posts/${id}/read-confirmation`),
  getReadStats: (id: string) => apiClient.get<NewsfeedReadStats>(`${NEWSFEED_BASE}/posts/${id}/read-confirmations`),

  // EO-25 — báo cáo, kiểm duyệt
  report: (id: string, reason: string, commentId?: string | null) =>
    apiClient.post<void>(`${NEWSFEED_BASE}/posts/${id}/reports`, { reason, commentId: commentId ?? null }),
  getReports: (status: NewsfeedReportStatus, pageNumber: number, pageSize: number) =>
    apiClient.get<PagedResult<NewsfeedReport>>(`${NEWSFEED_BASE}/reports`, { status, pageNumber, pageSize }),
  resolveReport: (reportId: string, action: 'RemoveContent' | 'Dismiss', resolution: string | null, rowVersionBase64: string | null) =>
    apiClient.post<void>(`${NEWSFEED_BASE}/reports/${reportId}/resolve`, { action, resolution, rowVersionBase64 }),
  hideComment: (id: string, commentId: string, reason: string) =>
    apiClient.post<void>(`${NEWSFEED_BASE}/posts/${id}/comments/${commentId}/hide`, { reason }),
  unhideComment: (id: string, commentId: string) => apiClient.post<void>(`${NEWSFEED_BASE}/posts/${id}/comments/${commentId}/unhide`),
};
