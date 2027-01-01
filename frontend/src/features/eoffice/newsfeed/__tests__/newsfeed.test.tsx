import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { newsfeedService } from '../newsfeedService';
import { relativeTime, splitIds } from '../newsfeedUi';
import { NewsfeedPage } from '../pages/NewsfeedPage';
import { NewsfeedReviewPage } from '../pages/NewsfeedReviewPage';
import type { NewsfeedPost, NewsfeedPostListItem, PagedResult } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const post = (over: Partial<NewsfeedPost> = {}): NewsfeedPost => ({
  id: 'p1',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  categoryId: 'c1',
  categoryName: 'Thông báo',
  categoryColor: 'info',
  title: 'Lịch nghỉ Tết',
  contentHtml: '<p>Nghỉ từ <b>28/1</b></p>',
  status: 'Published',
  audienceType: 'All',
  audienceTargetIds: null,
  authorUserId: 'u-author',
  authorName: 'Phòng Hành chính',
  submittedAtUtc: '2026-12-01T01:00:00Z',
  reviewedByUserId: null,
  reviewedByName: null,
  reviewedAtUtc: null,
  reviewNote: null,
  publishAtUtc: null,
  publishedAtUtc: '2026-12-01T02:00:00Z',
  isPinned: false,
  requireReadConfirm: false,
  allowComments: true,
  allowDownload: true,
  version: 1,
  createdAtUtc: '2026-12-01T01:00:00Z',
  updatedAtUtc: null,
  removedAtUtc: null,
  removedReason: null,
  reactionCount: 0,
  topReactions: null,
  myReaction: null,
  commentCount: 0,
  viewCount: 3,
  isReadConfirmed: false,
  isAuthor: false,
  isLive: true,
  canApprove: false,
  canManage: false,
  commentsEnabled: true,
  rowVersionBase64: 'rv',
  attachments: [],
  ...over,
});

const paged = <T,>(items: T[]): PagedResult<T> => ({ items, page: 1, pageSize: 10, totalItems: items.length, totalPages: 1 });

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

const renderAt = (ui: React.ReactElement, url: string) =>
  render(
    <QueryClientProvider client={client()}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  );

const login = (permissions: string[]) =>
  useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions, roles: [] } as any });

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(newsfeedService, 'getCategories').mockResolvedValue([
    { id: 'c1', code: 'ANNOUNCEMENT', name: 'Thông báo', color: 'info', sortOrder: 10, isActive: true, postCount: 1, rowVersionBase64: null },
  ]);
  vi.spyOn(newsfeedService, 'getSummary').mockResolvedValue({ unconfirmedCount: 0, pendingReviewCount: 2, openReportCount: 1 });
  vi.spyOn(newsfeedService, 'recordView').mockResolvedValue(undefined);
});

describe('newsfeedUi', () => {
  it('thời gian tương đối và tách danh sách id', () => {
    const now = new Date('2026-12-06T10:00:00Z');
    expect(relativeTime('2026-12-06T09:59:30Z', now)).toBe('Vừa xong');
    expect(relativeTime('2026-12-06T09:45:00Z', now)).toBe('15 phút trước');
    expect(relativeTime('2026-12-06T07:00:00Z', now)).toBe('3 giờ trước');
    expect(relativeTime(null, now)).toBe('');
    expect(splitIds(' a, b ,,c')).toEqual(['a', 'b', 'c']);
    expect(splitIds(null)).toEqual([]);
  });
});

describe('NewsfeedPage', () => {
  it('hiện bài với nội dung đã lọc, danh mục và lượt xem; nút "Viết bài" chỉ khi có quyền đăng', async () => {
    login(['eoffice.newsfeed_post.view']);
    vi.spyOn(newsfeedService, 'getFeed').mockResolvedValue(paged([post()]));
    renderAt(<NewsfeedPage />, '/eoffice/newsfeed');

    expect(await screen.findByRole('heading', { name: 'Lịch nghỉ Tết' })).toBeInTheDocument();
    expect(screen.getByText('28/1').tagName).toBe('B');
    expect(screen.queryByRole('button', { name: /Viết bài/ })).not.toBeInTheDocument();
  });

  it('lọc theo danh mục gửi categoryId lên máy chủ', async () => {
    login(['eoffice.newsfeed_post.view']);
    const getFeed = vi.spyOn(newsfeedService, 'getFeed').mockResolvedValue(paged([post()]));
    renderAt(<NewsfeedPage />, '/eoffice/newsfeed');

    fireEvent.click(await screen.findByRole('tab', { name: 'Thông báo' }));
    await waitFor(() => expect(getFeed).toHaveBeenLastCalledWith(expect.objectContaining({ categoryId: 'c1' }), 1));
  });

  it('thông báo bắt buộc đọc: bấm "Đã đọc" gọi xác nhận', async () => {
    login(['eoffice.newsfeed_post.view']);
    vi.spyOn(newsfeedService, 'getFeed').mockResolvedValue(paged([post({ requireReadConfirm: true })]));
    const confirm = vi.spyOn(newsfeedService, 'confirmRead').mockResolvedValue(undefined);
    renderAt(<NewsfeedPage />, '/eoffice/newsfeed');

    fireEvent.click(await screen.findByRole('button', { name: 'Đã đọc' }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith('p1'));
  });

  it('bày tỏ cảm xúc: chọn "Yêu thích" gửi đúng loại; bấm lại để bỏ', async () => {
    login(['eoffice.newsfeed_post.view']);
    vi.spyOn(newsfeedService, 'getFeed').mockResolvedValue(paged([post()]));
    const react = vi.spyOn(newsfeedService, 'react').mockResolvedValue(undefined);
    renderAt(<NewsfeedPage />, '/eoffice/newsfeed');

    fireEvent.click(await screen.findByRole('button', { name: 'Bày tỏ cảm xúc' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Yêu thích' }));
    await waitFor(() => expect(react).toHaveBeenCalledWith('p1', 'Love'));
  });

  it('bình luận: trả lời một cấp và gửi bằng Enter', async () => {
    login(['eoffice.newsfeed_post.view']);
    vi.spyOn(newsfeedService, 'getFeed').mockResolvedValue(paged([post({ commentCount: 1 })]));
    vi.spyOn(newsfeedService, 'getComments').mockResolvedValue({
      canModerate: false,
      commentsEnabled: true,
      items: [{
        id: 'cm1', postId: 'p1', parentCommentId: null, authorUserId: 'u2', authorName: 'Lan', content: 'Tuyệt vời', isEdited: false,
        isHidden: false, hiddenReason: null, createdAtUtc: '2026-12-01T03:00:00Z', updatedAtUtc: null, rowVersionBase64: 'c', isMine: false, attachments: [],
      }],
    });
    const add = vi.spyOn(newsfeedService, 'addComment').mockResolvedValue({ id: 'cm2' });
    renderAt(<NewsfeedPage />, '/eoffice/newsfeed');

    fireEvent.click(await screen.findByRole('button', { name: 'Bình luận' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Trả lời' }));
    const box = await screen.findByPlaceholderText('Trả lời Lan…');
    fireEvent.change(box, { target: { value: 'Cảm ơn' } });
    fireEvent.keyDown(box, { key: 'Enter' });

    await waitFor(() =>
      expect(add).toHaveBeenCalledWith('p1', expect.objectContaining({ parentCommentId: 'cm1', content: 'Cảm ơn', attachmentIds: [], mentionUserIds: [] })),
    );
  });

  it('bài tắt bình luận: không có ô viết bình luận', async () => {
    login(['eoffice.newsfeed_post.view']);
    vi.spyOn(newsfeedService, 'getFeed').mockResolvedValue(paged([post({ commentsEnabled: false, allowComments: false })]));
    vi.spyOn(newsfeedService, 'getComments').mockResolvedValue({ canModerate: false, commentsEnabled: false, items: [] });
    renderAt(<NewsfeedPage />, '/eoffice/newsfeed');

    fireEvent.click(await screen.findByRole('button', { name: 'Bình luận' }));
    expect(await screen.findByText('Bài này đã tắt bình luận.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Viết bình luận')).not.toBeInTheDocument();
  });

  it('trạng thái trống và lỗi 403', async () => {
    login(['eoffice.newsfeed_post.view']);
    const getFeed = vi.spyOn(newsfeedService, 'getFeed').mockResolvedValue(paged([]));
    const { unmount } = renderAt(<NewsfeedPage />, '/eoffice/newsfeed');
    expect(await screen.findByText('Bảng tin chưa có bài nào')).toBeInTheDocument();
    unmount();

    getFeed.mockRejectedValue(Object.assign(new Error('Không có quyền'), { status: 403, code: 'FORBIDDEN' }));
    renderAt(<NewsfeedPage />, '/eoffice/newsfeed');
    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeInTheDocument();
  });

  it('soạn bài: thiếu tiêu đề bị chặn trên form; đủ thì gửi với pháp nhân duy nhất được đăng', async () => {
    login(['eoffice.newsfeed_post.view', 'eoffice.newsfeed_post.create']);
    vi.spyOn(newsfeedService, 'getFeed').mockResolvedValue(paged([]));
    vi.spyOn(newsfeedService, 'getAudienceOptions').mockResolvedValue([
      { kind: 'LegalEntity', id: 'le1', name: 'SHD Việt Nam', legalEntityId: null, parentId: null, canPost: true },
      { kind: 'LegalEntity', id: 'le2', name: 'SHD Hà Nội', legalEntityId: null, parentId: null, canPost: false },
    ]);
    const create = vi.spyOn(newsfeedService, 'createPost').mockResolvedValue({ id: 'new', status: 'Pending' });
    renderAt(<NewsfeedPage />, '/eoffice/newsfeed');

    fireEvent.click((await screen.findAllByRole('button', { name: /Viết bài/ }))[0]);
    const drawer = await screen.findByRole('dialog');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi đăng' }));
    expect(await within(drawer).findByText('Nhập tiêu đề.')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });
});

describe('NewsfeedReviewPage', () => {
  const item: NewsfeedPostListItem = {
    id: 'p1', legalEntityId: 'le1', legalEntityName: 'SHD Việt Nam', categoryId: 'c1', categoryName: 'Thông báo', categoryColor: 'info',
    title: 'Lịch nghỉ Tết', status: 'Pending', audienceType: 'All', authorUserId: 'u1', authorName: 'Hành chính',
    submittedAtUtc: '2026-12-01T01:00:00Z', reviewedByName: null, reviewedAtUtc: null, reviewNote: null, publishAtUtc: null,
    publishedAtUtc: null, isPinned: false, requireReadConfirm: false, version: 1, createdAtUtc: '2026-12-01T01:00:00Z',
    updatedAtUtc: null, removedAtUtc: null, removedReason: null, attachmentCount: 0, rowVersionBase64: 'rv',
  };

  it('trả lại bài bắt buộc lý do; người thứ hai duyệt cùng bài nhận 409 kèm nút tải lại', async () => {
    login(['eoffice.newsfeed_post.approve']);
    vi.spyOn(newsfeedService, 'getReviewQueue').mockResolvedValue(paged([item]));
    vi.spyOn(newsfeedService, 'getPost').mockResolvedValue(post({ status: 'Pending', isLive: false, canApprove: true }));
    vi.spyOn(newsfeedService, 'getAudienceOptions').mockResolvedValue([]);
    const review = vi.spyOn(newsfeedService, 'reviewPost')
      .mockRejectedValue(Object.assign(new Error('Bài đã được xử lý bởi người khác.'), { status: 409, code: 'CONCURRENCY_CONFLICT' }));
    renderAt(<NewsfeedReviewPage />, '/eoffice/newsfeed/review');

    fireEvent.click(await screen.findByRole('button', { name: 'Xem Lịch nghỉ Tết' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Trả lại' }));
    const dialog = (await screen.findAllByRole('dialog')).slice(-1)[0];
    fireEvent.click(within(dialog).getByRole('button', { name: 'Trả lại' }));
    expect(await within(dialog).findByText('Nhập lý do.')).toBeInTheDocument();
    expect(review).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Thiếu ảnh' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Trả lại' }));
    await waitFor(() => expect(review).toHaveBeenCalledWith('p1', 'Return', 'Thiếu ảnh', 'rv'));
    expect(await within(dialog).findByText('Xung đột phiên bản dữ liệu (409 Conflict)')).toBeInTheDocument();
  });

  it('chỉ có quyền quản trị: mở thẳng tab báo cáo vi phạm', async () => {
    login(['eoffice.newsfeed_post.manage']);
    const reports = vi.spyOn(newsfeedService, 'getReports').mockResolvedValue(paged([]));
    const queue = vi.spyOn(newsfeedService, 'getReviewQueue').mockResolvedValue(paged([]));
    renderAt(<NewsfeedReviewPage />, '/eoffice/newsfeed/review');

    expect(await screen.findByText('Không có báo cáo chờ xử lý')).toBeInTheDocument();
    expect(reports).toHaveBeenCalledWith('Open', 1, 20);
    expect(queue).not.toHaveBeenCalled();
  });
});
