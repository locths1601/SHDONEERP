import { defineApprovalInboxTab } from '@/features/approval-inbox/contract';
import { PendingTaRequestsPanel, usePendingTaRequestCount } from './components/PendingTaRequestsPanel';

/**
 * Tab TA trong hộp "Chờ tôi duyệt" (`/approvals?tab=ta`): mọi loại đơn chấm công chờ người đăng nhập duyệt.
 * Ẩn khi không có đơn nào (người không quản lý ai thấy trang y như trước).
 */
export default defineApprovalInboxTab({
  id: 'ta',
  label: 'Đơn chấm công',
  order: 10,
  useCount: usePendingTaRequestCount,
  Panel: PendingTaRequestsPanel,
});
