import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, Megaphone, Pin } from 'lucide-react';
import { BlockSkeleton, Card, PageContainer, QueryErrorState, StatCard } from '@/components/common';
import { useCalendarRange } from '../../calendar/hooks/useCalendar';
import { addDays, chipClass, fullDate, hhmm, vnParts, vnToUtc, weekdayLabel } from '../../calendar/calendarUi';
import { useNewsfeedFeed } from '../../newsfeed/hooks/useNewsfeed';
import { EOFFICE_ROUTES } from '../../constants';
import { DueDocuments } from '../components/DueDocuments';
import { useEOfficeOverviewCounts } from '../useOverview';
import type { EOfficeOverviewCounts } from '../types';

interface Tile {
  key: string;
  label: string;
  value: number;
  href: string;
  title: string;
  warning?: boolean;
}

/** Ô nào hiện tuỳ quyền (cờ can* từ máy chủ). Mỗi ô dẫn tới đúng danh sách nó đếm. */
export function overviewTiles(c: EOfficeOverviewCounts): Tile[] {
  const tiles: Tile[] = [];
  if (c.canMeeting) {
    tiles.push({ key: 'meetings', label: 'Lịch hôm nay', value: c.meetingsToday, href: `${EOFFICE_ROUTES.calendar}?mode=day&date=${c.today}`, title: 'Lịch họp và công tác của bạn trong hôm nay' });
    tiles.push({ key: 'invitations', label: 'Lời mời chưa trả lời', value: c.pendingInvitations, href: EOFFICE_ROUTES.calendar, title: 'Lời mời họp sắp tới bạn chưa trả lời', warning: c.pendingInvitations > 0 });
  }
  if (c.canNewsfeed)
    tiles.push({ key: 'unconfirmed', label: 'Bài cần xác nhận đọc', value: c.unconfirmedPosts, href: `${EOFFICE_ROUTES.newsfeed}?unconfirmed=1`, title: 'Bài Bảng tin yêu cầu xác nhận đã đọc mà bạn chưa xác nhận', warning: c.unconfirmedPosts > 0 });
  if (c.canReviewNewsfeed)
    tiles.push({ key: 'review', label: 'Bài chờ duyệt', value: c.newsfeedReviewPending, href: EOFFICE_ROUTES.newsfeedReview, title: 'Bài Bảng tin đang chờ duyệt ở đơn vị bạn duyệt' });
  if (c.canIncoming) {
    tiles.push({ key: 'incoming-mine', label: 'Văn bản đến cần xử lý', value: c.incomingMine, href: `${EOFFICE_ROUTES.incoming}?mine=1`, title: 'Văn bản đến bạn đang chủ trì hoặc phối hợp xử lý' });
    if (c.incomingMineOverdue > 0)
      tiles.push({ key: 'incoming-overdue', label: 'Văn bản đến quá hạn', value: c.incomingMineOverdue, href: `${EOFFICE_ROUTES.incoming}?mine=1&status=Overdue`, title: 'Văn bản đến bạn đang xử lý đã quá hạn', warning: true });
  }
  if (c.canAssignIncoming)
    tiles.push({ key: 'incoming-assign', label: 'Văn bản đến chờ phân công', value: c.incomingToAssign, href: `${EOFFICE_ROUTES.incoming}?status=AwaitingAssignment`, title: 'Văn bản đến chờ bạn phân công xử lý', warning: c.incomingToAssign > 0 });
  if (c.canOutgoing)
    tiles.push({ key: 'outgoing-mine', label: 'Văn bản đi cần xử lý', value: c.outgoingMine, href: `${EOFFICE_ROUTES.outgoing}?mine=1`, title: 'Dự thảo của bạn, văn bản chờ bạn duyệt hoặc phát hành' });
  if (c.canStationery)
    tiles.push({ key: 'vpp-mine', label: 'VPP tôi xin, chờ cấp', value: c.stationeryMyPending, href: `${EOFFICE_ROUTES.stationery}?status=Submitted`, title: 'Đề nghị văn phòng phẩm bạn đã gửi, chưa được cấp' });
  if (c.canIssueStationery)
    tiles.push({ key: 'vpp-issue', label: 'VPP chờ tôi cấp', value: c.stationeryToIssue, href: '/approvals?tab=eoffice-stationery', title: 'Đề nghị văn phòng phẩm chờ bạn duyệt và cấp phát' });
  if (c.canManageStationery)
    tiles.push({ key: 'vpp-low', label: 'VPP dưới tồn tối thiểu', value: c.stationeryLowStock, href: `${EOFFICE_ROUTES.stationery}?tab=stock&low=1`, title: 'Mặt hàng đang dùng có tồn kho dưới mức tối thiểu', warning: c.stationeryLowStock > 0 });
  return tiles;
}

/** Giờ trong ngày đang xem; sự kiện bắt đầu hôm trước / kết thúc hôm sau thì hiện "…" ở đầu tương ứng. */
export function timeLabel(startUtc: string, endUtc: string, isAllDay: boolean, today: string): string {
  if (isAllDay) return 'Cả ngày';
  const s = vnParts(startUtc);
  const e = vnParts(endUtc);
  const from = s.day < today ? '…' : hhmm(s.minutes);
  const to = e.day > today ? '…' : hhmm(e.minutes);
  return `${from}–${to}`;
}

function TodaySchedule({ today }: { today: string }) {
  const navigate = useNavigate();
  const query = useMemo(() => ({ fromUtc: vnToUtc(today, 0), toUtc: vnToUtc(addDays(today, 1), 0), view: 'Mine' as const }), [today]);
  const range = useCalendarRange(query);
  const events = (range.data ?? []).filter((e) => e.myResponse !== 'Declined');
  const open = (id: string) => navigate(`${EOFFICE_ROUTES.calendar}?mode=day&date=${today}&event=${id}`);

  return (
    <Card compact title={<span className="inline-flex items-center gap-2"><CalendarDays className="h-4 w-4 text-sky-600" aria-hidden />Lịch hôm nay</span>}>
      {range.isLoading ? (
        <BlockSkeleton />
      ) : range.isError ? (
        <QueryErrorState error={range.error} onRetry={() => void range.refetch()} title="Không tải được lịch hôm nay" />
      ) : events.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Hôm nay bạn không có lịch.</p>
      ) : (
        <ul>
          {events.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => open(e.id)}
                className={`my-1 flex w-full min-w-0 items-center gap-3 rounded-md border-l-4 px-2 py-1.5 text-left hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${chipClass(e.eventTypeColor)}`}>
                <span className="w-24 shrink-0 text-xs tabular-nums opacity-80">{timeLabel(e.startUtc, e.endUtc, e.isAllDay, today)}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium" title={e.title}>{e.title}</span>
                {e.roomName && <span className="hidden max-w-[40%] shrink truncate text-xs text-muted-foreground sm:inline" title={e.roomName}>{e.roomName}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function LatestPosts() {
  const navigate = useNavigate();
  const feed = useNewsfeedFeed({ pageSize: 5 });
  const posts = (feed.data?.pages[0]?.items ?? []).slice(0, 5);

  return (
    <Card compact title={<span className="inline-flex items-center gap-2"><Megaphone className="h-4 w-4 text-violet-600" aria-hidden />Bảng tin</span>}>
      {feed.isLoading ? (
        <BlockSkeleton />
      ) : feed.isError ? (
        <QueryErrorState error={feed.error} onRetry={() => void feed.refetch()} title="Không tải được Bảng tin" />
      ) : posts.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Chưa có bài nào.</p>
      ) : (
        <ul className="divide-y divide-border">
          {posts.map((p) => {
            const at = p.publishedAtUtc ? vnParts(p.publishedAtUtc).day : null;
            return (
              <li key={p.id}>
                <button type="button" onClick={() => navigate(EOFFICE_ROUTES.newsfeed)}
                  className="flex w-full min-w-0 items-center gap-2 rounded-md px-1 py-2 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {p.isPinned && <Pin className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-label="Bài ghim" />}
                  <span className="min-w-0 flex-1 truncate text-sm font-medium" title={p.title}>{p.title}</span>
                  {p.requireReadConfirm && !p.isReadConfirmed && (
                    <span className="shrink-0 rounded bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">Cần xác nhận</span>
                  )}
                  {at && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{at.slice(8, 10)}/{at.slice(5, 7)}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** EO-15 Tổng quan Văn phòng số: việc của tôi hôm nay. Đặt xe thêm ô khi phân hệ đó có màn hình (EO-12 đang tạm dừng). */
export function EOfficeOverviewPage() {
  const navigate = useNavigate();
  const counts = useEOfficeOverviewCounts();
  const tiles = counts.data ? overviewTiles(counts.data) : [];
  const today = counts.data?.today;

  return (
    <PageContainer
      compact
      title="Tổng quan"
      subtitle="Việc của bạn trong Văn phòng số hôm nay: lịch, văn bản, bài cần xác nhận đọc, đề nghị chờ xử lý."
      breadcrumbs={[{ label: 'Văn phòng số' }, { label: 'Tổng quan' }]}
      headerMeta={today ? <span className="text-sm text-muted-foreground">{weekdayLabel(today)}, {fullDate(today)}</span> : undefined}
    >
      {counts.isLoading ? (
        <BlockSkeleton />
      ) : counts.isError ? (
        <QueryErrorState error={counts.error} onRetry={() => void counts.refetch()} title="Không tải được Tổng quan" />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-7">
            {tiles.map((t) => (
              <button key={t.key} type="button" onClick={() => navigate(t.href)} aria-label={`${t.label}: ${t.value}`}
                className="min-w-0 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <StatCard label={t.label} value={t.value} title={t.title} isZeroMuted={t.value === 0} color={t.warning ? 'orange' : 'blue'} className="h-full cursor-pointer" />
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {counts.data?.canMeeting && today && <TodaySchedule today={today} />}
            {counts.data?.canIncoming && today && <DueDocuments today={today} />}
            {counts.data?.canNewsfeed && <LatestPosts />}
          </div>
        </div>
      )}
    </PageContainer>
  );
}
