/**
 * Phần công khai của khu vực Kỳ công. Khu vực khác chỉ import từ đây:
 *  - `PeriodFilterSelect` + `useTaPeriod` + `periodDateRange`: màn bảng công lọc theo đúng khoảng ngày của một kỳ.
 *  - `PeriodStatusBadge`, `PERIOD_STATUS_META`: hiện trạng thái kỳ ở nơi khác (xác nhận công, duyệt đơn vị — T34 / T35).
 *  - `UnitApprovalStatusBadge`, `TA_PERIOD_APPROVALS_QUERY_KEY`: bảng công đơn vị (T35) — khu vực làm đổi ngày công có thể
 *    invalidate khóa này để trạng thái "quay về chờ duyệt" hiện ngay.
 *  - `MyConfirmationPanel`, `ConfirmationStatusBadge`: xác nhận công của nhân viên (T34) — tab "Xác nhận công" của "Công của tôi".
 *  - `TA_PERIODS_QUERY_KEY`: khu vực làm thay đổi ngày công của kỳ (tính lại) invalidate khóa này để cột "Ngày công" cập nhật.
 */
export { ConfirmationStatusBadge } from './components/ConfirmationStatusBadge';
export { MyConfirmationPanel } from './components/MyConfirmationPanel';
export { PeriodFilterSelect } from './components/PeriodFilterSelect';
export { PeriodStatusBadge } from './components/PeriodStatusBadge';
export { UnitApprovalStatusBadge } from './components/UnitApprovalStatusBadge';
export { useTaPeriod, useTaPeriods } from './hooks/useTaPeriods';
export { taPeriodConfirmationService } from './services/taPeriodConfirmationService';
export { taPeriodService } from './services/taPeriodService';
export { formatPeriodRange, periodDateRange, periodOptionLabel, timecardLinkFor } from './utils/periods';
export { TaPeriodsPage } from './pages/TaPeriodsPage';
export * from './constants';
export type * from './types';
