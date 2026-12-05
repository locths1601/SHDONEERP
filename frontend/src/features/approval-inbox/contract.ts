import type { ComponentType } from 'react';

/**
 * Hợp đồng của một TAB MỞ RỘNG trong hộp "Chờ tôi duyệt" (`/approvals`). Một module thêm tab của mình bằng cách đặt file
 * `approvalInboxTab.ts(x)` ở bất kỳ đâu trong `features/` với `export default defineApprovalInboxTab({...})` —
 * `registry.ts` tự nạp, không sửa trang `/approvals` và không sửa file của module khác.
 *
 * File tab chỉ import từ file này (`@/features/approval-inbox/contract`), KHÔNG import `index.ts` / `registry.ts`
 * (registry nạp chính các file tab → import vòng).
 */
export interface ApprovalInboxTab {
  /** Giá trị `?tab=` trên URL; duy nhất trong toàn ứng dụng và khác các tab có sẵn (offboarding, hr-actions, hr-batches). */
  id: string;
  label: string;
  /** Thứ tự giữa các tab mở rộng, tăng dần (tab có sẵn của trang luôn đứng trước). */
  order: number;
  /**
   * Hook trả số việc đang chờ người đăng nhập. Tab ẨN khi bằng 0 (trừ khi đang được mở qua URL) để người không có
   * việc của module đó thấy trang y như cũ.
   */
  useCount: () => number;
  /** Nội dung tab — tự tải dữ liệu, tự có đủ trạng thái đang tải / trống / lỗi. */
  Panel: ComponentType;
}

export const defineApprovalInboxTab = (tab: ApprovalInboxTab): ApprovalInboxTab => tab;
