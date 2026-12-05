import type { RosterView } from '../utils/roster';

/**
 * Lớp bố cục dùng chung của lưới phân ca (`RosterGrid`) và dòng tổng (`RosterSummaryRow`) — hai nơi phải khớp cột từng px.
 * Chuỗi lớp viết nguyên văn để Tailwind quét được.
 */
export const ROSTER_EMPLOYEE_COL = 'w-[148px] md:w-[240px]';
/** Cột số dòng kiểu Excel (#) — chỉ hiện từ md; cột nhân viên dính ngay sau nó. */
export const ROSTER_ROW_NO_COL = 'hidden w-9 md:table-cell';
export const ROSTER_EMPLOYEE_STICKY_LEFT = 'left-0 md:left-9';
export const ROSTER_TOTAL_COL: Record<RosterView, string> = { week: 'w-[148px]', '2weeks': 'w-[72px]', month: 'w-[72px]' };
export const ROSTER_GRID_LINE = 'border-slate-200/80 dark:border-slate-800';
