import { defineApprovalInboxTab } from '@/features/approval-inbox/contract';
import { PendingUnitTimecardsPanel, usePendingUnitTimecardCount } from './components/PendingUnitTimecardsPanel';

/**
 * Tab "Bảng công đơn vị" trong hộp "Chờ tôi duyệt" (`/approvals?tab=ta-timecards`, T35): bảng công kỳ của các đơn vị đang chờ
 * người đăng nhập duyệt. Ẩn khi không có việc nào.
 */
export default defineApprovalInboxTab({
  id: 'ta-timecards',
  label: 'Bảng công đơn vị',
  order: 20,
  useCount: usePendingUnitTimecardCount,
  Panel: PendingUnitTimecardsPanel,
});
