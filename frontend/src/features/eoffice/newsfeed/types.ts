/** Bảng tin (EO-19..25) — khớp DTO của `EOfficeNewsfeedController`. */
import type { EOfficeAttachment } from '../files';

export type NewsfeedPostStatus = 'Draft' | 'Pending' | 'Returned' | 'Rejected' | 'Scheduled' | 'Published' | 'Removed';
export type NewsfeedAudienceType = 'All' | 'LegalEntity' | 'OrgUnit';
export type NewsfeedReactionType = 'Like' | 'Love' | 'Haha' | 'Wow' | 'Sad' | 'Congrats';
export type NewsfeedReviewDecision = 'Approve' | 'Return' | 'Reject';
export type NewsfeedReportStatus = 'Open' | 'ContentRemoved' | 'Dismissed';

export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface NewsfeedCategory {
  id: string;
  code: string;
  name: string;
  color: string;
  sortOrder: number;
  isActive: boolean;
  postCount: number;
  rowVersionBase64: string | null;
}

export interface SaveNewsfeedCategoryRequest {
  code: string;
  name: string;
  color: string;
  sortOrder: number;
  isActive: boolean;
  rowVersionBase64: string | null;
}

export interface NewsfeedAudienceOption {
  kind: 'LegalEntity' | 'OrgUnit';
  id: string;
  name: string;
  legalEntityId: string | null;
  parentId: string | null;
  /** Chỉ với pháp nhân: người dùng được đăng bài tại đây. */
  canPost: boolean;
}

export interface NewsfeedMentionCandidate {
  userId: string;
  fullName: string;
  employeeCode: string | null;
  orgUnitName: string | null;
}

export interface NewsfeedPost {
  id: string;
  legalEntityId: string;
  legalEntityName: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  title: string;
  /** Đã được máy chủ lọc an toàn (allowlist), hiển thị trực tiếp. */
  contentHtml: string;
  status: NewsfeedPostStatus;
  audienceType: NewsfeedAudienceType;
  /** Danh sách id cách nhau bởi dấu phẩy. */
  audienceTargetIds: string | null;
  authorUserId: string;
  authorName: string;
  submittedAtUtc: string | null;
  reviewedByUserId: string | null;
  reviewedByName: string | null;
  reviewedAtUtc: string | null;
  reviewNote: string | null;
  publishAtUtc: string | null;
  publishedAtUtc: string | null;
  isPinned: boolean;
  requireReadConfirm: boolean;
  allowComments: boolean;
  allowDownload: boolean;
  version: number;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  removedAtUtc: string | null;
  removedReason: string | null;
  reactionCount: number;
  /** Tối đa 3 loại cảm xúc nhiều nhất, cách nhau bởi dấu phẩy. */
  topReactions: string | null;
  myReaction: NewsfeedReactionType | null;
  commentCount: number;
  viewCount: number;
  isReadConfirmed: boolean;
  isAuthor: boolean;
  isLive: boolean;
  canApprove: boolean;
  canManage: boolean;
  commentsEnabled: boolean;
  rowVersionBase64: string | null;
  attachments: EOfficeAttachment[];
}

export interface NewsfeedPostListItem {
  id: string;
  legalEntityId: string;
  legalEntityName: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  title: string;
  status: NewsfeedPostStatus;
  audienceType: NewsfeedAudienceType;
  authorUserId: string;
  authorName: string;
  submittedAtUtc: string | null;
  reviewedByName: string | null;
  reviewedAtUtc: string | null;
  reviewNote: string | null;
  publishAtUtc: string | null;
  publishedAtUtc: string | null;
  isPinned: boolean;
  requireReadConfirm: boolean;
  version: number;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  removedAtUtc: string | null;
  removedReason: string | null;
  attachmentCount: number;
  rowVersionBase64: string | null;
}

export interface NewsfeedFeedQuery {
  categoryId?: string;
  searchTerm?: string;
  onlyUnconfirmed?: boolean;
  pageSize?: number;
}

export interface SaveNewsfeedPostRequest {
  legalEntityId: string;
  categoryId: string;
  title: string;
  contentHtml: string;
  audienceType: NewsfeedAudienceType;
  audienceTargetIds: string[];
  publishAtUtc: string | null;
  requireReadConfirm: boolean;
  allowComments: boolean;
  allowDownload: boolean;
  attachmentIds: string[];
  mentionUserIds: string[];
  submit: boolean;
  rowVersionBase64: string | null;
}

export interface NewsfeedSaveResult {
  id: string;
  status: NewsfeedPostStatus;
}

export interface NewsfeedReactionUser {
  userId: string;
  userName: string;
  reactionType: NewsfeedReactionType;
  reactedAtUtc: string;
}

export interface NewsfeedComment {
  id: string;
  postId: string;
  parentCommentId: string | null;
  authorUserId: string;
  authorName: string;
  content: string;
  isEdited: boolean;
  isHidden: boolean;
  hiddenReason: string | null;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  rowVersionBase64: string | null;
  isMine: boolean;
  attachments: EOfficeAttachment[];
}

export interface NewsfeedCommentList {
  canModerate: boolean;
  commentsEnabled: boolean;
  items: NewsfeedComment[];
}

export interface SaveNewsfeedCommentRequest {
  parentCommentId?: string | null;
  content: string;
  attachmentIds: string[];
  attachmentLegalEntityId?: string | null;
  mentionUserIds: string[];
  rowVersionBase64?: string | null;
}

export interface NewsfeedReadConfirmation {
  userId: string;
  userName: string;
  employeeCode: string | null;
  orgUnitName: string | null;
  confirmedAtUtc: string | null;
  hasViewed: boolean;
}

export interface NewsfeedReadStats {
  audienceCount: number;
  confirmedCount: number;
  viewedCount: number;
  items: NewsfeedReadConfirmation[];
}

export interface NewsfeedSummary {
  unconfirmedCount: number;
  pendingReviewCount: number;
  openReportCount: number;
}

export interface NewsfeedReport {
  id: string;
  postId: string;
  postTitle: string;
  postStatus: NewsfeedPostStatus;
  commentId: string | null;
  commentContent: string | null;
  commentIsHidden: boolean | null;
  commentIsDeleted: boolean | null;
  commentAuthorName: string | null;
  postAuthorUserId: string;
  postAuthorName: string;
  reporterUserId: string;
  reporterName: string;
  reason: string;
  status: NewsfeedReportStatus;
  resolvedByName: string | null;
  resolvedAtUtc: string | null;
  resolution: string | null;
  createdAtUtc: string;
  rowVersionBase64: string | null;
}
