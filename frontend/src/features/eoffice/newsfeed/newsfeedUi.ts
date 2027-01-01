import type { StatusTone } from '@/components/common/StatusBadge';
import { formatUtcDate, parseUtcDate } from '@/lib/utils';
import type { NewsfeedAudienceType, NewsfeedPostStatus, NewsfeedReactionType, NewsfeedReportStatus } from './types';

export const NEWSFEED_PERMISSIONS = {
  view: 'eoffice.newsfeed_post.view',
  create: 'eoffice.newsfeed_post.create',
  approve: 'eoffice.newsfeed_post.approve',
  manage: 'eoffice.newsfeed_post.manage',
} as const;

export const NEWSFEED_ROUTES = {
  feed: '/eoffice/newsfeed',
  review: '/eoffice/newsfeed/review',
} as const;

export const REACTIONS: { type: NewsfeedReactionType; emoji: string; label: string }[] = [
  { type: 'Like', emoji: '👍', label: 'Thích' },
  { type: 'Love', emoji: '❤️', label: 'Yêu thích' },
  { type: 'Haha', emoji: '😆', label: 'Haha' },
  { type: 'Wow', emoji: '😮', label: 'Wow' },
  { type: 'Sad', emoji: '😢', label: 'Buồn' },
  { type: 'Congrats', emoji: '🎉', label: 'Chúc mừng' },
];

export const reactionOf = (type: string | null | undefined) => REACTIONS.find((r) => r.type === type);

export const POST_STATUS: Record<NewsfeedPostStatus, { label: string; tone: StatusTone }> = {
  Draft: { label: 'Nháp', tone: 'neutral' },
  Pending: { label: 'Chờ duyệt', tone: 'warning' },
  Returned: { label: 'Bị trả lại', tone: 'purple' },
  Rejected: { label: 'Bị từ chối', tone: 'danger' },
  Scheduled: { label: 'Hẹn giờ', tone: 'info' },
  Published: { label: 'Đã đăng', tone: 'success' },
  Removed: { label: 'Đã gỡ', tone: 'neutral' },
};

export const REPORT_STATUS: Record<NewsfeedReportStatus, { label: string; tone: StatusTone }> = {
  Open: { label: 'Chờ xử lý', tone: 'warning' },
  ContentRemoved: { label: 'Đã gỡ nội dung', tone: 'danger' },
  Dismissed: { label: 'Đã bỏ qua', tone: 'neutral' },
};

export const AUDIENCE_LABEL: Record<NewsfeedAudienceType, string> = {
  All: 'Toàn SHD',
  LegalEntity: 'Theo pháp nhân',
  OrgUnit: 'Theo phòng ban',
};

/** Màu danh mục lưu dạng tên tông (`info`, `success`…). */
export const CATEGORY_COLORS: { value: StatusTone; label: string }[] = [
  { value: 'info', label: 'Xanh dương' },
  { value: 'success', label: 'Xanh lá' },
  { value: 'warning', label: 'Vàng' },
  { value: 'danger', label: 'Đỏ' },
  { value: 'purple', label: 'Tím' },
  { value: 'neutral', label: 'Xám' },
];

export const toTone = (color: string | null | undefined): StatusTone =>
  (CATEGORY_COLORS.find((c) => c.value === color)?.value ?? 'info');

/** "Vừa xong", "5 phút trước", "3 giờ trước", "Hôm qua 08:30", sau đó ngày giờ đầy đủ. */
export function relativeTime(utc: string | null | undefined, now: Date = new Date()): string {
  const d = parseUtcDate(utc);
  if (!d) return '';
  const diff = Math.round((now.getTime() - d.getTime()) / 1000);
  if (diff < 0) return formatUtcDate(utc);
  if (diff < 60) return 'Vừa xong';
  if (diff < 3600) return `${Math.floor(diff / 60)} phút trước`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} giờ trước`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) {
    return `Hôm qua ${d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`;
  }
  return formatUtcDate(utc);
}

export const splitIds = (csv: string | null | undefined): string[] =>
  (csv ?? '').split(',').map((s) => s.trim()).filter(Boolean);
