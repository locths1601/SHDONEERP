/**
 * Điểm mở rộng của hộp "Chờ tôi duyệt" (`/approvals`): module nào cần tab riêng thì đặt một file
 * `approvalInboxTab.ts(x)` trong thư mục feature của mình (xem `contract.ts`). Trang chỉ đọc danh sách ở đây.
 */
export { defineApprovalInboxTab } from './contract';
export type { ApprovalInboxTab } from './contract';
export { APPROVAL_INBOX_TABS, sortApprovalInboxTabs, useApprovalInboxTabs, visibleApprovalInboxTabs } from './registry';
export type { ApprovalInboxTabState } from './registry';
