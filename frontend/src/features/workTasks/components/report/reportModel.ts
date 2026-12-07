import { formatDateOnly } from '@/lib/utils';
import type { PeriodTrendPoint, PeriodUserSummary } from '../../types';

export type PeriodType = 'Day' | 'Week' | 'Month';
export type ReportTab = 'overview' | 'people';
/** Lọc nhanh ở tab "Theo nhân sự". `active` (mặc định) ẩn người không có hoạt động. */
export type PeopleFocus = 'active' | 'attention' | 'improving' | 'idle' | 'all';

export const PERIOD_COPY: Record<PeriodType, { label: string; prev: string; cur: string }> = {
  Day: { label: 'Ngày', prev: 'Hôm trước', cur: 'Hôm nay' },
  Week: { label: 'Tuần', prev: 'Tuần trước', cur: 'Tuần này' },
  Month: { label: 'Tháng', prev: 'Tháng trước', cur: 'Tháng này' },
};

/** Tỷ lệ % làm tròn; null khi mẫu số bằng 0 (hiện "—", không phải 0%). */
export const rate = (num: number, den: number): number | null => (den > 0 ? Math.round((num * 100) / den) : null);

export const pct = (v?: number | null) => (v == null ? '—' : `${v}%`);

export const round1 = (v: number) => Math.round(v * 10) / 10;

export interface ReportTotals {
  people: number;
  prevDone: number; curDone: number;
  prevPlanned: number; curPlanned: number;
  prevPlanDone: number; curPlanDone: number;
  prevCompletionRate: number | null; curCompletionRate: number | null;
  prevOnTimeRate: number | null; curOnTimeRate: number | null;
  curDueDone: number;
  prevOverdue: number; curOverdue: number;
  prevNewOverdue: number; curNewOverdue: number;
  prevHours: number; curHours: number;
  prevDifficulties: number; curDifficulties: number;
  /** null khi kỳ đang xem không chứa hôm nay (số "đang vướng" không có nghĩa). */
  blockedNow: number | null;
  attention: number;
  improving: number;
  idle: number;
}

/** Tổng cả nhóm từ các dòng theo người. Tỷ lệ tính trên tổng tử/mẫu, không lấy trung bình tỷ lệ từng người. */
export const totalsOf = (users: PeriodUserSummary[]): ReportTotals => {
  const sum = (f: (x: PeriodUserSummary) => number) => users.reduce((s, x) => s + f(x), 0);
  const prevPlanned = sum((x) => x.prevPlanned);
  const curPlanned = sum((x) => x.curPlanned);
  const prevPlanDone = sum((x) => x.prevPlanDone);
  const curPlanDone = sum((x) => x.curPlanDone);
  const hasBlocked = users.some((x) => x.blockedNow != null);
  return {
    people: users.length,
    prevDone: sum((x) => x.prevDone), curDone: sum((x) => x.curDone),
    prevPlanned, curPlanned, prevPlanDone, curPlanDone,
    prevCompletionRate: rate(prevPlanDone, prevPlanned),
    curCompletionRate: rate(curPlanDone, curPlanned),
    prevOnTimeRate: rate(sum((x) => x.prevOnTime), sum((x) => x.prevDueDone)),
    curOnTimeRate: rate(sum((x) => x.curOnTime), sum((x) => x.curDueDone)),
    curDueDone: sum((x) => x.curDueDone),
    prevOverdue: sum((x) => x.prevOverdue), curOverdue: sum((x) => x.curOverdue),
    prevNewOverdue: sum((x) => x.prevNewOverdue), curNewOverdue: sum((x) => x.curNewOverdue),
    prevHours: round1(sum((x) => Number(x.prevHours))), curHours: round1(sum((x) => Number(x.curHours))),
    prevDifficulties: sum((x) => x.prevDifficulties), curDifficulties: sum((x) => x.curDifficulties),
    blockedNow: hasBlocked ? sum((x) => x.blockedNow ?? 0) : null,
    attention: users.filter((x) => x.trend === 'NeedsAttention').length,
    improving: users.filter((x) => x.trend === 'Improving').length,
    idle: users.filter((x) => x.trend === 'NoData').length,
  };
};

export interface OrgUnitSummary {
  /** '' = chưa gán đơn vị. */
  orgUnitId: string;
  name: string;
  people: number;
  done: number;
  planned: number;
  planDone: number;
  completionRate: number | null;
  overdue: number;
  attention: number;
}

/** Gom theo đơn vị — đơn vị nhiều quá hạn / cần chú ý lên đầu. */
export const byOrgUnit = (users: PeriodUserSummary[]): OrgUnitSummary[] => {
  const map = new Map<string, OrgUnitSummary>();
  users.forEach((u) => {
    const id = u.orgUnitId ?? '';
    const row = map.get(id) ?? {
      orgUnitId: id, name: u.orgUnitName || 'Chưa gán đơn vị', people: 0, done: 0, planned: 0, planDone: 0, completionRate: null, overdue: 0, attention: 0,
    };
    row.people += 1;
    row.done += u.curDone;
    row.planned += u.curPlanned;
    row.planDone += u.curPlanDone;
    row.overdue += u.curOverdue;
    row.attention += u.trend === 'NeedsAttention' ? 1 : 0;
    map.set(id, row);
  });
  return [...map.values()]
    .map((r) => ({ ...r, completionRate: rate(r.planDone, r.planned) }))
    .sort((a, b) => b.overdue - a.overdue || b.attention - a.attention || b.done - a.done || a.name.localeCompare(b.name, 'vi'));
};

const REASON_WEIGHT: Record<string, number> = { OverdueUp: 3, StalledOverdue: 2, OnTimeDrop: 1 };

/** Người cần chú ý, lý do nặng trước (quá hạn tăng > đứng yên có quá hạn > đúng hạn giảm), rồi nhiều quá hạn trước. */
export const attentionList = (users: PeriodUserSummary[]) =>
  users
    .filter((u) => u.trend === 'NeedsAttention')
    .sort((a, b) => (REASON_WEIGHT[b.trendReason] ?? 0) - (REASON_WEIGHT[a.trendReason] ?? 0) || b.curOverdue - a.curOverdue || a.fullName.localeCompare(b.fullName, 'vi'));

/** Người tiến bộ nhất: hoàn thành tăng nhiều nhất. */
export const improvingList = (users: PeriodUserSummary[]) =>
  users
    .filter((u) => u.trend === 'Improving')
    .sort((a, b) => b.curDone - b.prevDone - (a.curDone - a.prevDone) || a.fullName.localeCompare(b.fullName, 'vi'));

export const matchesFocus = (u: PeriodUserSummary, focus: PeopleFocus) =>
  focus === 'all'
    ? true
    : focus === 'attention'
      ? u.trend === 'NeedsAttention'
      : focus === 'improving'
        ? u.trend === 'Improving'
        : focus === 'idle'
          ? u.trend === 'NoData'
          : u.trend !== 'NoData';

/** Tìm theo tên hoặc mã NV, không phân biệt dấu / hoa thường. */
export const matchesSearch = (u: PeriodUserSummary, term: string) => {
  const norm = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  const t = norm(term.trim());
  if (!t) return true;
  return norm(u.fullName).includes(t) || norm(u.employeeCode ?? '').includes(t);
};

/** Nhãn trục của chuỗi xu hướng: ngày (Ngày), ngày đầu tuần (Tuần), tháng/năm (Tháng). */
export const trendLabel = (p: PeriodTrendPoint, type: PeriodType) => {
  const d = formatDateOnly(p.fromDate);
  return type === 'Month' ? `T${d.slice(3, 5)}/${d.slice(8, 10)}` : d.slice(0, 5);
};

/** Nhãn đầy đủ của một kỳ cho tooltip. */
export const trendTooltipLabel = (p: PeriodTrendPoint) => {
  const from = formatDateOnly(p.fromDate);
  const to = formatDateOnly(p.effectiveTo);
  return from === to ? from : `${from} – ${to}`;
};
