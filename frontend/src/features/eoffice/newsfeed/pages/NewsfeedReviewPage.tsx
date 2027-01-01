import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Ban, Eye, RefreshCw, ShieldAlert } from 'lucide-react';
import { Button, CustomSelect, PageContainer, SearchInput, StatusBadge, Tabs } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { useAuthStore } from '@/stores/authStore';
import { formatUtcDate } from '@/lib/utils';
import { NEWSFEED_PERMISSIONS, POST_STATUS, REPORT_STATUS, relativeTime, toTone } from '../newsfeedUi';
import { useNewsfeedReports, useNewsfeedReviewQueue, useNewsfeedSummary, useResolveNewsfeedReport } from '../hooks/useNewsfeed';
import type { NewsfeedPostListItem, NewsfeedPostStatus, NewsfeedReport, NewsfeedReportStatus } from '../types';
import { ReasonDialog } from '../components/ReasonDialog';
import { ReviewDrawer } from '../components/ReviewDrawer';

const QUEUE_STATUSES: NewsfeedPostStatus[] = ['Pending', 'Returned', 'Rejected', 'Scheduled', 'Published', 'Removed'];

function ReviewQueue({ onOpen }: { onOpen: (id: string) => void }) {
  const [params, setParams] = useSearchParams();
  const status = (QUEUE_STATUSES as string[]).includes(params.get('status') ?? '') ? params.get('status')! : 'Pending';
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);
  const { data, isLoading, isError, error, refetch, isFetching } = useNewsfeedReviewQueue(status, debounced, page, pageSize);

  const columns: Column<NewsfeedPostListItem>[] = [
    {
      key: 'title',
      header: 'Bài viết',
      minWidth: '260px',
      accessorFn: (r) => r.title,
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-slate-800 dark:text-slate-100" title={r.title}>{r.title}</div>
          {r.version > 1 && r.status === 'Pending' && <div className="text-2xs text-amber-700 dark:text-amber-300">Bài đã đăng được sửa, cần duyệt lại</div>}
        </div>
      ),
    },
    { key: 'author', header: 'Người đăng', width: '170px', accessorFn: (r) => r.authorName, render: (r) => <span className="block truncate text-xs">{r.authorName}</span> },
    {
      key: 'category',
      header: 'Danh mục',
      width: '130px',
      accessorFn: (r) => r.categoryName,
      render: (r) => <StatusBadge status={r.categoryName} label={r.categoryName} tone={toTone(r.categoryColor)} size="sm" />,
    },
    { key: 'legalEntity', header: 'Pháp nhân', width: '170px', accessorFn: (r) => r.legalEntityName, render: (r) => <span className="block truncate text-xs" title={r.legalEntityName}>{r.legalEntityName}</span> },
    {
      key: 'submitted',
      header: status === 'Pending' ? 'Gửi lúc' : 'Xử lý lúc',
      width: '140px',
      accessorFn: (r) => (status === 'Pending' ? r.submittedAtUtc : r.reviewedAtUtc ?? r.updatedAtUtc) ?? '',
      render: (r) => {
        const at = status === 'Pending' ? r.submittedAtUtc : r.reviewedAtUtc ?? r.removedAtUtc ?? r.updatedAtUtc;
        return <span className="font-mono text-xs tabular-nums" title={relativeTime(at)}>{formatUtcDate(at)}</span>;
      },
    },
    {
      key: 'schedule',
      header: 'Hẹn đăng',
      width: '140px',
      accessorFn: (r) => r.publishAtUtc ?? '',
      render: (r) => (r.publishAtUtc ? <span className="font-mono text-xs tabular-nums">{formatUtcDate(r.publishAtUtc)}</span> : <span className="text-slate-400">—</span>),
    },
    {
      key: 'actions',
      header: '',
      width: '56px',
      align: 'right',
      stickyRight: true,
      render: (r) => (
        <Button variant="ghost" size="xs" className="w-7 px-0" title={`Xem ${r.title}`} aria-label={`Xem ${r.title}`} onClick={() => onOpen(r.id)}>
          <Eye className="h-3.5 w-3.5" />
        </Button>
      ),
    },
  ];

  return (
    <DataGrid
      columns={columns}
      data={data?.items ?? []}
      rowKey={(r) => r.id}
      isLoading={isLoading}
      isError={isError}
      error={error}
      onRetry={() => refetch()}
      errorTitle="Không tải được hàng chờ duyệt"
      emptyTitle={status === 'Pending' ? 'Không có bài chờ duyệt' : 'Không có bài ở trạng thái này'}
      density="compact"
      stickyHeader
      gridStorageKey="eoffice-newsfeed-review"
      onRowClick={(r) => onOpen(r.id)}
      toolbarExtraLeft={
        <div className="flex items-center gap-2">
          <div className="w-40 shrink-0 sm:w-56">
            <SearchInput value={search} onChange={setSearch} onClear={() => setSearch('')} placeholder="Tìm tiêu đề…" aria-label="Tìm tiêu đề" />
          </div>
          <CustomSelect
            size="sm"
            ariaLabel="Trạng thái"
            containerClassName="w-32 sm:w-40"
            value={status}
            onChange={(v) => {
              const next = new URLSearchParams(params);
              if (v && v !== 'Pending') next.set('status', v);
              else next.delete('status');
              setParams(next, { replace: true });
              setPage(1);
            }}
            options={QUEUE_STATUSES.map((s) => ({ value: s, label: POST_STATUS[s].label }))}
          />
        </div>
      }
      toolbarExtraRight={
        <Button variant="outline" size="sm" className="w-[26px] shrink-0 px-0" title="Làm mới" aria-label="Làm mới" onClick={() => refetch()}>
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
        </Button>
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
  );
}

/** Báo cáo vi phạm (EO-25, BT-S07): gỡ nội dung bị báo cáo hoặc bỏ qua; có ghi ai xử lý, lúc nào, lý do. */
function ReportQueue({ onOpenPost }: { onOpenPost: (id: string) => void }) {
  const [status, setStatus] = useState<NewsfeedReportStatus>('Open');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [acting, setActing] = useState<{ report: NewsfeedReport; action: 'RemoveContent' | 'Dismiss' } | null>(null);
  const { data, isLoading, isError, error, refetch, isFetching } = useNewsfeedReports(status, page, pageSize);
  const resolve = useResolveNewsfeedReport();

  const columns: Column<NewsfeedReport>[] = [
    {
      key: 'target',
      header: 'Nội dung bị báo cáo',
      minWidth: '260px',
      accessorFn: (r) => r.commentContent ?? r.postTitle,
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-slate-800 dark:text-slate-100" title={r.commentId ? r.commentContent ?? '' : r.postTitle}>
            {r.commentId ? `Bình luận: ${r.commentContent || '(chỉ có ảnh)'}` : r.postTitle}
          </div>
          <div className="truncate text-2xs text-slate-500" title={r.postTitle}>
            {r.commentId ? `${r.commentAuthorName ?? ''} · trong bài "${r.postTitle}"` : r.postAuthorName}
          </div>
        </div>
      ),
    },
    { key: 'reason', header: 'Lý do', minWidth: '200px', accessorFn: (r) => r.reason, render: (r) => <span className="block truncate text-xs" title={r.reason}>{r.reason}</span> },
    { key: 'reporter', header: 'Người báo cáo', width: '160px', accessorFn: (r) => r.reporterName, render: (r) => <span className="block truncate text-xs">{r.reporterName}</span> },
    { key: 'created', header: 'Lúc', width: '140px', accessorFn: (r) => r.createdAtUtc, render: (r) => <span className="font-mono text-xs tabular-nums">{formatUtcDate(r.createdAtUtc)}</span> },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '140px',
      accessorFn: (r) => REPORT_STATUS[r.status].label,
      render: (r) => (
        <span title={r.resolvedByName ? `${r.resolvedByName} · ${formatUtcDate(r.resolvedAtUtc)}${r.resolution ? ` · ${r.resolution}` : ''}` : undefined}>
          <StatusBadge status={r.status} label={REPORT_STATUS[r.status].label} tone={REPORT_STATUS[r.status].tone} size="sm" />
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      width: '96px',
      align: 'right',
      stickyRight: true,
      render: (r) => (
        <div className="flex justify-end gap-0.5">
          <Button variant="ghost" size="xs" className="w-7 px-0" title="Xem bài" aria-label={`Xem bài ${r.postTitle}`} onClick={() => onOpenPost(r.postId)}>
            <Eye className="h-3.5 w-3.5" />
          </Button>
          {r.status === 'Open' && (
            <>
              <Button variant="ghost" size="xs" className="w-7 px-0 text-rose-600" title={r.commentId ? 'Ẩn bình luận' : 'Gỡ bài'} aria-label={r.commentId ? 'Ẩn bình luận' : 'Gỡ bài'}
                onClick={() => setActing({ report: r, action: 'RemoveContent' })}>
                <ShieldAlert className="h-3.5 w-3.5" />
              </Button>
              <Button variant="ghost" size="xs" className="w-7 px-0" title="Bỏ qua báo cáo" aria-label="Bỏ qua báo cáo" onClick={() => setActing({ report: r, action: 'Dismiss' })}>
                <Ban className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  const removing = acting?.action === 'RemoveContent';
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
        errorTitle="Không tải được báo cáo vi phạm"
        emptyTitle={status === 'Open' ? 'Không có báo cáo chờ xử lý' : 'Không có báo cáo'}
        density="compact"
        stickyHeader
        gridStorageKey="eoffice-newsfeed-reports"
        toolbarExtraLeft={
          <CustomSelect
            size="sm"
            ariaLabel="Trạng thái báo cáo"
            containerClassName="w-36 sm:w-44"
            value={status}
            onChange={(v) => {
              setStatus((v || 'Open') as NewsfeedReportStatus);
              setPage(1);
            }}
            options={(Object.keys(REPORT_STATUS) as NewsfeedReportStatus[]).map((s) => ({ value: s, label: REPORT_STATUS[s].label }))}
          />
        }
        toolbarExtraRight={
          <Button variant="outline" size="sm" className="w-[26px] shrink-0 px-0" title="Làm mới" aria-label="Làm mới" onClick={() => refetch()}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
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
        isOpen={!!acting}
        onClose={() => setActing(null)}
        title={removing ? (acting?.report.commentId ? 'Ẩn bình luận bị báo cáo' : 'Gỡ bài bị báo cáo') : 'Bỏ qua báo cáo'}
        description={removing
          ? 'Nội dung không còn hiện với mọi người; mọi báo cáo khác về cùng nội dung cũng được đóng. Người đăng nhận thông báo kèm lý do.'
          : 'Báo cáo được đóng, nội dung giữ nguyên.'}
        label={removing ? 'Lý do gỡ' : 'Ghi chú (không bắt buộc)'}
        required={removing}
        destructive={removing}
        confirmLabel={removing ? (acting?.report.commentId ? 'Ẩn bình luận' : 'Gỡ bài') : 'Bỏ qua'}
        isLoading={resolve.isPending}
        error={resolve.error}
        onReloadLatest={() => {
          resolve.reset();
          setActing(null);
          void refetch();
        }}
        onConfirm={(reason) =>
          acting &&
          resolve.mutate(
            { reportId: acting.report.id, action: acting.action, resolution: reason || null, rowVersionBase64: acting.report.rowVersionBase64 },
            { onSuccess: () => setActing(null) },
          )
        }
      />
    </>
  );
}

/** Duyệt bài Bảng tin (EO-21) và xử lý báo cáo vi phạm (EO-25). */
export const NewsfeedReviewPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canApprove = hasPermission(NEWSFEED_PERMISSIONS.approve);
  const canManage = hasPermission(NEWSFEED_PERMISSIONS.manage);
  const tab = params.get('tab') === 'reports' && canManage ? 'reports' : canApprove ? 'queue' : 'reports';
  const [openId, setOpenId] = useState<string | null>(null);
  const summary = useNewsfeedSummary();

  const tabs = [
    ...(canApprove ? [{ id: 'queue', label: 'Bài chờ duyệt', count: summary.data?.pendingReviewCount }] : []),
    ...(canManage ? [{ id: 'reports', label: 'Báo cáo vi phạm', count: summary.data?.openReportCount }] : []),
  ];

  return (
    <PageContainer
      compact
      title="Duyệt Bảng tin"
      subtitle="Duyệt, trả lại hoặc từ chối bài; xử lý báo cáo vi phạm"
      breadcrumbs={[{ label: 'Văn phòng số' }, { label: 'Bảng tin' }, { label: 'Duyệt bài' }]}
      actions={
        tabs.length > 1 ? (
          <Tabs
            size="sm"
            activeTab={tab}
            onChange={(id) => {
              const next = new URLSearchParams();
              if (id === 'reports') next.set('tab', 'reports');
              setParams(next, { replace: true });
            }}
            tabs={tabs}
          />
        ) : undefined
      }
    >
      {tab === 'queue' ? <ReviewQueue onOpen={setOpenId} /> : <ReportQueue onOpenPost={setOpenId} />}
      <ReviewDrawer postId={openId} onClose={() => setOpenId(null)} />
    </PageContainer>
  );
};
