import { useState } from 'react';
import { defineApprovalInboxTab } from '@/features/approval-inbox/contract';
import { useAuthStore } from '@/stores/authStore';
import { RequestDetailDrawer } from './components/RequestDetailDrawer';
import { RequestsPanel } from './components/RequestsPanel';
import { useStationeryLegalEntities, useStationeryRequests } from './hooks/useStationery';
import { STATIONERY_PERMISSIONS } from './stationeryUi';
import type { StationeryRequestStatus } from './types';

/** Số đề nghị VPP đang chờ người đăng nhập cấp (mọi pháp nhân người đó có quyền duyệt cấp). */
export function usePendingStationeryCount(): number {
  const canApprove = useAuthStore((s) => s.hasPermission(STATIONERY_PERMISSIONS.approve));
  const q = useStationeryRequests({ view: 'All', status: 'Submitted', pageNumber: 1, pageSize: 1 }, canApprove);
  return canApprove ? q.data?.totalItems ?? 0 : 0;
}

function PendingStationeryPanel() {
  const les = useStationeryLegalEntities('Approve');
  const [status, setStatus] = useState<StationeryRequestStatus | ''>('Submitted');
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <>
      <RequestsPanel
        view="All"
        legalEntities={(les.data ?? []).filter((l) => l.canApprove)}
        status={status}
        onStatusChange={setStatus}
        onOpen={setOpenId}
      />
      <RequestDetailDrawer requestId={openId} onClose={() => setOpenId(null)} />
    </>
  );
}

/**
 * Tab Văn phòng phẩm trong hộp "Chờ tôi duyệt" (`/approvals?tab=eoffice-stationery`): đề nghị chờ Hành chính cấp.
 * Một nơi "việc của tôi" (SPEC Tổng quan TQ-01): Hành chính không phải mở riêng màn Văn phòng phẩm để biết có việc.
 */
export default defineApprovalInboxTab({
  id: 'eoffice-stationery',
  label: 'Văn phòng phẩm',
  order: 30,
  useCount: usePendingStationeryCount,
  Panel: PendingStationeryPanel,
});
