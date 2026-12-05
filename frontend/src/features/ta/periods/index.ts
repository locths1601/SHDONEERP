/**
 * Phần công khai của khu vực Kỳ công. Khu vực khác chỉ import từ đây:
 *  - `PeriodFilterSelect` + `useTaPeriod` + `periodDateRange`: màn bảng công lọc theo đúng khoảng ngày của một kỳ.
 *  - `PeriodStatusBadge`, `PERIOD_STATUS_META`: hiện trạng thái kỳ ở nơi khác (xác nhận công, duyệt đơn vị — T34 / T35).
 *  - `UnitApprovalStatusBadge`, `TA_PERIOD_APPROVALS_QUERY_KEY`: bảng công đơn vị (T35) — khu vực làm đổi ngày công có thể
 *    invalidate khóa này để trạng thái "quay về chờ duyệt" hiện ngay.
 *  - `TA_PERIODS_QUERY_KEY`: khu vực làm thay đổi ngày công của kỳ (tính lại) invalidate khóa này để cột "Ngày công" cập nhật.
 */
export { PeriodFilterSelect } from './components/PeriodFilterSelect';
export { PeriodStatusBadge } from './components/PeriodStatusBadge';
export { UnitApprovalStatusBadge } from './components/UnitApprovalStatusBadge';
export { useTaPeriod, useTaPeriods } from './hooks/useTaPeriods';
export { taPeriodService } from './services/taPeriodService';
export { formatPeriodRange, periodDateRange, periodOptionLabel, timecardLinkFor } from './utils/periods';
export { TaPeriodsPage } from './pages/TaPeriodsPage';
export * from './constants';
export type * from './types';
