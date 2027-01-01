import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Edit2, Megaphone, PenSquare, RefreshCw, Trash2 } from 'lucide-react';
import { Button, Can, CustomSelect, EmptyState, PageContainer, SearchInput, StatusBadge, Tabs } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { QueryErrorState } from '@/components/common/QueryState';
import { formatUtcDate } from '@/lib/utils';
import { NEWSFEED_PERMISSIONS, POST_STATUS, toTone } from '../newsfeedUi';
import {
  useMyNewsfeedPosts,
  useNewsfeedCategories,
  useNewsfeedFeed,
  useNewsfeedSummary,
  useRemoveNewsfeedPost,
} from '../hooks/useNewsfeed';
import type { NewsfeedPostListItem, NewsfeedPostStatus } from '../types';
import { PostCard } from '../components/PostCard';
import { PostComposerDrawer } from '../components/PostComposerDrawer';
import { ReasonDialog } from '../components/ReasonDialog';

type View = 'feed' | 'mine';

/** Danh sách bài của tôi: nháp, chờ duyệt, bị trả lại… để sửa và gửi lại. */
function MyPostsGrid({ onEdit }: { onEdit: (id: string) => void }) {
  const [status, setStatus] = useState<string>('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [removing, setRemoving] = useState<NewsfeedPostListItem | null>(null);
  const { data, isLoading, isError, error, refetch } = useMyNewsfeedPosts(status || undefined, page, pageSize);
  const remove = useRemoveNewsfeedPost();

  const columns: Column<NewsfeedPostListItem>[] = [
    {
      key: 'title',
      header: 'Bài viết',
      minWidth: '240px',
      accessorFn: (r) => r.title,
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-slate-800 dark:text-slate-100" title={r.title}>{r.title}</div>
          {r.status === 'Returned' && r.reviewNote && (
            <div className="truncate text-2xs text-violet-700 dark:text-violet-300" title={r.reviewNote}>Trả lại: {r.reviewNote}</div>
          )}
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Danh mục',
      width: '140px',
      accessorFn: (r) => r.categoryName,
      render: (r) => <StatusBadge status={r.categoryName} label={r.categoryName} tone={toTone(r.categoryColor)} size="sm" />,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '130px',
      accessorFn: (r) => POST_STATUS[r.status].label,
      render: (r) => <StatusBadge status={r.status} label={POST_STATUS[r.status].label} tone={POST_STATUS[r.status].tone} size="sm" />,
    },
    {
      key: 'legalEntity',
      header: 'Pháp nhân',
      width: '180px',
      accessorFn: (r) => r.legalEntityName,
      render: (r) => <span className="block truncate text-xs" title={r.legalEntityName}>{r.legalEntityName}</span>,
    },
    {
      key: 'time',
      header: 'Cập nhật',
      width: '140px',
      accessorFn: (r) => r.updatedAtUtc ?? r.createdAtUtc,
      render: (r) => <span className="font-mono text-xs tabular-nums">{formatUtcDate(r.publishedAtUtc ?? r.updatedAtUtc ?? r.createdAtUtc)}</span>,
    },
    {
      key: 'actions',
      header: '',
      width: '72px',
      align: 'right',
      stickyRight: true,
      render: (r) => (
        <div className="flex justify-end gap-0.5">
          {r.status !== 'Removed' && r.status !== 'Rejected' && (
            <Button variant="ghost" size="xs" className="w-7 px-0" title={`Sửa ${r.title}`} aria-label={`Sửa ${r.title}`} onClick={() => onEdit(r.id)}>
              <Edit2 className="h-3.5 w-3.5" />
            </Button>
          )}
          {r.status !== 'Removed' && (
            <Button variant="ghost" size="xs" className="w-7 px-0 text-rose-600" title={r.status === 'Draft' ? 'Xoá nháp' : 'Gỡ bài'} aria-label={`Gỡ ${r.title}`} onClick={() => setRemoving(r)}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <DataGrid
        columns={columns}
        data={data?.items ?? []}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được bài của bạn"
        emptyTitle={status ? 'Không có bài ở trạng thái này' : 'Bạn chưa viết bài nào'}
        density="compact"
        stickyHeader
        gridStorageKey="eoffice-newsfeed-mine"
        onRowClick={(r) => r.status !== 'Removed' && r.status !== 'Rejected' && onEdit(r.id)}
        toolbarExtraLeft={
          <CustomSelect
            size="sm"
            isClearable
            ariaLabel="Trạng thái"
            placeholder="Mọi trạng thái"
            containerClassName="w-36 sm:w-44"
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            options={(Object.keys(POST_STATUS) as NewsfeedPostStatus[]).map((s) => ({ value: s, label: POST_STATUS[s].label }))}
          />
        }
        page={page}
        pageSize={pageSize}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages ?? 0}
        onPageChange={setPage}
        onPageSizeChange={(s) => {
          setPageSize(s);
          setPage(1);
        }}
      />
      <ReasonDialog
        isOpen={!!removing}
        onClose={() => setRemoving(null)}
        title={removing?.status === 'Draft' ? 'Xoá bản nháp?' : 'Gỡ bài khỏi Bảng tin?'}
        description={removing?.status === 'Draft' ? 'Bản nháp và tệp đính kèm sẽ bị xoá.' : 'Bài không còn hiện với ai. Không hoàn tác được.'}
        label="Lý do"
        required={false}
        confirmLabel={removing?.status === 'Draft' ? 'Xoá nháp' : 'Gỡ bài'}
        destructive
        isLoading={remove.isPending}
        error={remove.error}
        onConfirm={(reason) =>
          removing && remove.mutate({ id: removing.id, reason: reason || null, rowVersionBase64: removing.rowVersionBase64 }, { onSuccess: () => setRemoving(null) })
        }
      />
    </>
  );
}

/** Bảng tin (EO-22..25): feed bài mới nhất, ghim trên cùng, lọc danh mục, tìm kiếm, cuộn vô hạn; tab "Bài của tôi". */
export const NewsfeedPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'mine' ? 'mine' : 'feed';
  const categoryId = params.get('category') ?? '';
  const onlyUnconfirmed = params.get('unconfirmed') === '1';
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [debounced, setDebounced] = useState(search.trim());
  const [composer, setComposer] = useState<{ open: boolean; postId: string | null }>({ open: false, postId: null });

  // Giữ bộ lọc trên URL để quay lại vẫn đúng chỗ (Rule 25 mục 2).
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search.trim());
      setParam('q', search.trim() || null);
    }, 300);
    return () => clearTimeout(t);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  const query = useMemo(
    () => ({ categoryId: categoryId || undefined, searchTerm: debounced || undefined, onlyUnconfirmed }),
    [categoryId, debounced, onlyUnconfirmed],
  );
  const feed = useNewsfeedFeed(query);
  const categories = useNewsfeedCategories(false);
  const summary = useNewsfeedSummary();
  const posts = useMemo(() => feed.data?.pages.flatMap((p) => p.items) ?? [], [feed.data]);
  const total = feed.data?.pages[0]?.totalItems ?? 0;

  // Cuộn vô hạn: tải trang tiếp khi chạm cuối danh sách.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
    }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [feed.hasNextPage, feed.isFetchingNextPage, feed.fetchNextPage, posts.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const openComposer = (postId: string | null) => setComposer({ open: true, postId });
  const unconfirmed = summary.data?.unconfirmedCount ?? 0;
  const filtered = !!(categoryId || debounced || onlyUnconfirmed);

  return (
    <PageContainer
      compact
      title="Bảng tin"
      subtitle="Tin nội bộ SHD: thông báo, tin tức, sự kiện, vinh danh"
      breadcrumbs={[{ label: 'Văn phòng số' }, { label: 'Bảng tin' }]}
      actions={
        <>
          <Tabs
            size="sm"
            activeTab={view}
            onChange={(id) => setParam('view', id === 'mine' ? 'mine' : null)}
            tabs={[
              { id: 'feed', label: 'Bảng tin' },
              { id: 'mine', label: 'Bài của tôi' },
            ]}
          />
          <Can permission={NEWSFEED_PERMISSIONS.create}>
            <Button onClick={() => openComposer(null)}>
              <PenSquare className="h-4 w-4 sm:mr-1.5" />
              <span className="hidden sm:inline">Viết bài</span>
            </Button>
          </Can>
        </>
      }
    >
      {view === 'mine' ? (
        <MyPostsGrid onEdit={openComposer} />
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2 short:gap-1.5" role="toolbar" aria-label="Lọc Bảng tin">
            <div className="w-40 shrink-0 sm:w-56">
              <SearchInput value={search} onChange={setSearch} onClear={() => setSearch('')} placeholder="Tìm bài viết…" aria-label="Tìm bài viết" />
            </div>
            <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto" role="tablist" aria-label="Danh mục">
              {[{ id: '', name: 'Tất cả' }, ...(categories.data ?? [])].map((c) => (
                <button
                  key={c.id || 'all'}
                  type="button"
                  role="tab"
                  aria-selected={categoryId === c.id}
                  onClick={() => setParam('category', c.id || null)}
                  className={`h-[26px] shrink-0 rounded-md px-2.5 text-xs ${categoryId === c.id ? 'bg-sky-100 font-semibold text-sky-800 dark:bg-sky-950/50 dark:text-sky-200' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}
                >
                  {c.name}
                </button>
              ))}
            </div>
            {(unconfirmed > 0 || onlyUnconfirmed) && (
              <Button size="sm" variant={onlyUnconfirmed ? 'default' : 'outline'} className="shrink-0" onClick={() => setParam('unconfirmed', onlyUnconfirmed ? null : '1')}
                title="Thông báo bạn cần bấm xác nhận đã đọc">
                <span className="hidden md:inline">Chưa xác nhận&nbsp;</span>
                <span className="md:hidden">Cần đọc&nbsp;</span>
                <span className="tabular-nums">{unconfirmed}</span>
              </Button>
            )}
            <Button variant="outline" size="sm" className="w-[26px] shrink-0 px-0" title="Làm mới Bảng tin" aria-label="Làm mới Bảng tin"
              onClick={() => { void feed.refetch(); void summary.refetch(); }}>
              <RefreshCw className={`h-3.5 w-3.5 ${feed.isRefetching ? 'animate-spin' : ''}`} />
            </Button>
          </div>

          {/* Cột đọc: giới hạn độ dài dòng cho bài viết dài, ảnh và video không bị kéo giãn trên màn rộng. */}
          <div className="mx-auto w-full max-w-[46rem] space-y-3">
            {feed.isLoading ? (
              <div className="space-y-3" aria-busy="true" aria-label="Đang tải Bảng tin">
                {[0, 1, 2].map((i) => <div key={i} className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />)}
              </div>
            ) : feed.isError ? (
              <QueryErrorState error={feed.error} onRetry={() => feed.refetch()} title="Không tải được Bảng tin" />
            ) : posts.length === 0 ? (
              <EmptyState
                icon={<Megaphone className="h-8 w-8" />}
                title={filtered ? 'Không có bài phù hợp' : 'Bảng tin chưa có bài nào'}
                description={filtered ? 'Thử bỏ bớt bộ lọc hoặc đổi từ khoá.' : 'Bài được duyệt sẽ hiện ở đây.'}
                action={filtered ? (
                  <Button variant="outline" onClick={() => { setSearch(''); setParams(new URLSearchParams(), { replace: true }); }}>Xoá bộ lọc</Button>
                ) : (
                  <Can permission={NEWSFEED_PERMISSIONS.create}><Button onClick={() => openComposer(null)}>Viết bài đầu tiên</Button></Can>
                )}
              />
            ) : (
              <>
                <p className="sr-only" aria-live="polite">{`${total} bài`}</p>
                {posts.map((p) => <PostCard key={p.id} post={p} onEdit={openComposer} />)}
                <div ref={sentinel} />
                {feed.isFetchingNextPage && <div className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" aria-label="Đang tải thêm" />}
                {feed.hasNextPage && !feed.isFetchingNextPage && (
                  <div className="text-center"><Button variant="outline" onClick={() => void feed.fetchNextPage()}>Xem thêm bài</Button></div>
                )}
                {!feed.hasNextPage && posts.length > 3 && <p className="py-2 text-center text-xs text-slate-400">Bạn đã xem hết bài.</p>}
              </>
            )}
          </div>
        </div>
      )}

      <PostComposerDrawer isOpen={composer.open} postId={composer.postId} onClose={() => setComposer({ open: false, postId: null })} />
    </PageContainer>
  );
};
