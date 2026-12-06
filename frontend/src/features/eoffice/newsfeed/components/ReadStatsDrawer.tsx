import { useMemo, useState } from 'react';
import { SearchInput, SideDrawer, StatCard, StatusBadge } from '@/components/common';
import { QueryErrorState } from '@/components/common/QueryState';
import { formatUtcDate } from '@/lib/utils';
import { useNewsfeedReadStats } from '../hooks/useNewsfeed';

interface Props {
  postId: string | null;
  title: string;
  onClose: () => void;
}

type Filter = 'all' | 'confirmed' | 'pending';

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').toLowerCase();

/** Thống kê xác nhận đã đọc (BT-S06): người đăng / quản trị xem ai đã đọc, ai chưa. */
export function ReadStatsDrawer({ postId, title, onClose }: Props) {
  const { data, isLoading, isError, error, refetch } = useNewsfeedReadStats(postId);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    const q = fold(search.trim());
    return (data?.items ?? [])
      .filter((r) => filter === 'all' || (filter === 'confirmed' ? !!r.confirmedAtUtc : !r.confirmedAtUtc))
      .filter((r) => !q || fold(`${r.userName} ${r.employeeCode ?? ''} ${r.orgUnitName ?? ''}`).includes(q));
  }, [data, filter, search]);

  const pending = data ? data.audienceCount - data.confirmedCount : 0;

  return (
    <SideDrawer isOpen={!!postId} onClose={onClose} title="Ai đã đọc" subtitle={title}>
      {isLoading ? (
        <div className="space-y-2" aria-busy="true">{[0, 1, 2, 3].map((i) => <div key={i} className="h-10 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />)}</div>
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được thống kê" compact />
      ) : data ? (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <StatCard label="Người nhận" value={data.audienceCount} />
            <StatCard label="Đã xác nhận" value={data.confirmedCount} />
            <StatCard label="Chưa xác nhận" value={pending} />
          </div>
          <div className="flex items-center gap-2">
            <div className="flex shrink-0 gap-1" role="tablist" aria-label="Lọc">
              {([['all', 'Tất cả'], ['pending', 'Chưa đọc'], ['confirmed', 'Đã đọc']] as const).map(([v, label]) => (
                <button key={v} type="button" role="tab" aria-selected={filter === v} onClick={() => setFilter(v)}
                  className={`rounded-md px-2 py-1 text-xs ${filter === v ? 'bg-sky-100 font-semibold text-sky-800 dark:bg-sky-950/50 dark:text-sky-200' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <SearchInput value={search} onChange={setSearch} onClear={() => setSearch('')} placeholder="Tìm người, phòng ban…" aria-label="Tìm người nhận" />
            </div>
          </div>
          <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-left text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2 font-semibold">Người nhận</th>
                  <th className="px-3 py-2 font-semibold">Phòng ban</th>
                  <th className="px-3 py-2 font-semibold">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr><td colSpan={3} className="px-3 py-6 text-center text-slate-500">Không có người phù hợp.</td></tr>
                )}
                {rows.map((r) => (
                  <tr key={r.userId} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-3 py-1.5">
                      <div className="truncate font-medium text-slate-800 dark:text-slate-100">{r.userName}</div>
                      {r.employeeCode && <div className="font-mono text-2xs text-slate-500">{r.employeeCode}</div>}
                    </td>
                    <td className="max-w-[12rem] truncate px-3 py-1.5 text-slate-600 dark:text-slate-300">{r.orgUnitName ?? '—'}</td>
                    <td className="px-3 py-1.5">
                      {r.confirmedAtUtc ? (
                        <span title={formatUtcDate(r.confirmedAtUtc)}><StatusBadge status="Confirmed" label="Đã đọc" tone="success" size="sm" /></span>
                      ) : r.hasViewed ? (
                        <StatusBadge status="Viewed" label="Đã xem, chưa xác nhận" tone="warning" size="sm" />
                      ) : (
                        <StatusBadge status="NotViewed" label="Chưa xem" tone="neutral" size="sm" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </SideDrawer>
  );
}
