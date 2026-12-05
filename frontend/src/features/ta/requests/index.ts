/**
 * Phần công khai của khu vực đơn từ TA. Khu vực khác (vd. "Công của tôi" — T07) chỉ import từ đây:
 *  - `MyRequestsPanel` (tên cũ `MyLeaveRequestsPanel`): danh sách + tạo + chi tiết đơn nghỉ, đơn công tác và đơn làm thêm
 *    giờ của người đăng nhập, lọc theo loại đơn, đặt được làm một tab.
 *  - `OtRequestFormDrawer` / `OtRequestDetailDrawer` / `OtMonthToDate`: lập và xem đơn làm thêm giờ (kèm lũy kế tháng).
 *  - `RequestAttachmentList`: tệp đính kèm của một đơn (liệt kê + tải về), dùng lại cho loại đơn có tệp đính kèm.
 *  - `PendingTaRequestsPanel` / `usePendingTaRequestCount`: đơn TA chờ người đăng nhập duyệt.
 *  - `RequestStatusBadge`, `RequestActionDialog`: dùng lại cho loại đơn khác (công tác, OT, trễ/sớm, giải trình).
 *  - `ExplainDayLink`: nút "Giải trình" cho một ngày thiếu chấm công — mở đơn giải trình điền sẵn ngày và phía bị thiếu
 *    (trang cá nhân: `scope="me"`; ngăn ngày công của HR: `scope="hr"` + `employeeId`). Dạng URL: `myExplanationHref` /
 *    `hrExplanationHref`; trạng thái tính công → phía bị thiếu: `missingTypeForCalculationStatus`.
 *  - `ExplanationFormDrawer` / `ExplanationDetailDrawer`: lập và xem đơn giải trình (kèm log chấm công đơn đã tạo).
 *  - `LateEarlyRequestFormDrawer` / `LateEarlyRequestDetailDrawer`: lập và xem đơn vào trễ / ra sớm (T27).
 */
export { MyLeaveRequestsPanel } from './components/MyLeaveRequestsPanel';
export { MyRequestsPanel } from './components/MyRequestsPanel';
export { MissionRequestDetailDrawer } from './components/MissionRequestDetailDrawer';
export { MissionRequestFormDrawer } from './components/MissionRequestFormDrawer';
export { OtRequestDetailDrawer, OtMonthToDate } from './components/OtRequestDetailDrawer';
export { OtRequestFormDrawer } from './components/OtRequestFormDrawer';
export { RequestAttachmentList } from './components/RequestAttachmentList';
export { PendingTaRequestsPanel, usePendingTaRequestCount } from './components/PendingTaRequestsPanel';
export { LeaveRequestDetailDrawer } from './components/LeaveRequestDetailDrawer';
export { LeaveRequestFormDrawer } from './components/LeaveRequestFormDrawer';
export { RequestStatusBadge } from './components/RequestStatusBadge';
export { RequestActionDialog } from './components/RequestActionDialog';
export type { RequestActionKind } from './components/RequestActionDialog';
export { ExplainDayLink } from './components/ExplainDayLink';
export { ExplanationDetailDrawer } from './components/ExplanationDetailDrawer';
export { ExplanationFormDrawer } from './components/ExplanationFormDrawer';
export { LateEarlyRequestDetailDrawer } from './components/LateEarlyRequestDetailDrawer';
export { LateEarlyRequestFormDrawer } from './components/LateEarlyRequestFormDrawer';
export { hrExplanationHref, missingTypeForCalculationStatus, myExplanationHref } from './utils/explanation';
export {
  TA_REQUESTS_QUERY_KEY,
  useDecideLateEarly,
  useDecideLeaveRequest,
  useDecideMissionRequest,
  useDecideOtRequest,
  usePendingTaRequests,
} from './hooks/useTaRequests';
export {
  myTaRequestService,
  taExplanationService,
  taLateEarlyRequestService,
  taLeaveRequestService,
  taMissionRequestService,
  taOtRequestService,
  taRequestAttachmentService,
} from './services/taRequestsService';
export * from './constants';
export type * from './types';
