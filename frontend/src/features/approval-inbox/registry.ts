import type { ComponentType } from 'react';
import type { ApprovalInboxTab } from './contract';

/** Tab mở rộng kèm số việc đang chờ — thứ trang `/approvals` cần để dựng dải tab và nội dung. */
export interface ApprovalInboxTabState {
  id: string;
  label: string;
  count: number;
  Panel: ComponentType;
}

export const sortApprovalInboxTabs = (tabs: readonly ApprovalInboxTab[]): ApprovalInboxTab[] =>
  [...tabs].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

/** Tab mở rộng được hiện: có việc đang chờ, hoặc đang được mở (liên kết `?tab=`) dù không còn việc nào. */
export const visibleApprovalInboxTabs = <T extends { id: string; count: number }>(tabs: readonly T[], activeId: string | null): T[] =>
  tabs.filter((t) => t.count > 0 || t.id === activeId);

const tabModules = import.meta.glob<{ default: ApprovalInboxTab }>('../**/approvalInboxTab.{ts,tsx}', { eager: true });

// Mọi tab mở rộng (file approvalInboxTab.ts(x) nằm trong features/) — danh sách cố định từ lúc nạp ứng dụng.
export const APPROVAL_INBOX_TABS: readonly ApprovalInboxTab[] = sortApprovalInboxTabs(Object.values(tabModules).map((m) => m.default));

/**
 * Số việc của từng tab mở rộng. Gọi hook `useCount` của từng tab theo danh sách CỐ ĐỊNH (`tabs` không đổi giữa các lần
 * render) nên thứ tự hook luôn giống nhau.
 */
export function useApprovalInboxTabs(tabs: readonly ApprovalInboxTab[] = APPROVAL_INBOX_TABS): ApprovalInboxTabState[] {
  // eslint-disable-next-line react-hooks/rules-of-hooks -- danh sách tab là hằng số của module
  return tabs.map((t) => ({ id: t.id, label: t.label, Panel: t.Panel, count: t.useCount() }));
}
