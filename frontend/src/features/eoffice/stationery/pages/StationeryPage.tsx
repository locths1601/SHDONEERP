import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Button, PageContainer, Tabs } from '@/components/common';
import { QueryErrorState } from '@/components/common/QueryState';
import { useAuthStore } from '@/stores/authStore';
import { RequestDetailDrawer } from '../components/RequestDetailDrawer';
import { RequestFormDrawer } from '../components/RequestFormDrawer';
import { RequestsPanel } from '../components/RequestsPanel';
import { StockPanel } from '../components/StockPanel';
import { ReportPanel } from '../components/ReportPanel';
import { useStationeryLegalEntities } from '../hooks/useStationery';
import { STATIONERY_PERMISSIONS } from '../stationeryUi';
import type { StationeryRequestStatus } from '../types';

type Tab = 'mine' | 'approve' | 'stock' | 'report';

/**
 * Hành chính — văn phòng phẩm (EO-13, EO-14). Ba tab theo quyền tại pháp nhân:
 * Đề nghị của tôi (mọi người), Duyệt cấp (eoffice.stationery_request.approve), Danh mục & tồn kho (eoffice.stationery.manage).
 * Tab, trạng thái lọc và đề nghị đang mở nằm trên URL (giữ khi điều hướng, mở thẳng từ thông báo).
 */
export function StationeryPage() {
  const [params, setParams] = useSearchParams();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const options = useStationeryLegalEntities('Any');
  const legalEntities = options.data ?? [];
  const canRequest = legalEntities.some((l) => l.canRequest) && hasPermission(STATIONERY_PERMISSIONS.create);
  const canApprove = legalEntities.some((l) => l.canApprove);
  const canManage = legalEntities.some((l) => l.canManage);
  const [formOpen, setFormOpen] = useState(false);

  const requested = (params.get('tab') ?? 'mine') as Tab;
  const reportEntities = legalEntities.filter((l) => l.canManage || l.canApprove);
  const tab: Tab =
    requested === 'approve' && canApprove ? 'approve'
      : requested === 'stock' && canManage ? 'stock'
        : requested === 'report' && reportEntities.length > 0 ? 'report'
          : 'mine';
  const status = (params.get('status') ?? '') as StationeryRequestStatus | '';
  const requestId = params.get('request');

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  return (
    <PageContainer
      compact
      title="Văn phòng phẩm"
      subtitle="Lập đề nghị cấp văn phòng phẩm; Hành chính duyệt, cấp phát và quản lý tồn kho theo từng đơn vị."
      breadcrumbs={[{ label: 'Văn phòng số' }, { label: 'Văn phòng phẩm' }]}
      actions={
        <div className="flex w-full min-w-0 items-center gap-2 lg:w-auto lg:flex-nowrap">
          <div className="min-w-0 flex-1 lg:flex-none">
            <Tabs
              size="sm"
              activeTab={tab}
              onChange={(id) => update({ tab: id === 'mine' ? null : id, status: null })}
              tabs={[
                { id: 'mine', label: 'Đề nghị của tôi', shortLabel: 'Của tôi' },
                ...(canApprove ? [{ id: 'approve', label: 'Duyệt cấp' }] : []),
                ...(canManage ? [{ id: 'stock', label: 'Danh mục & tồn kho', shortLabel: 'Tồn kho' }] : []),
                ...(reportEntities.length > 0 ? [{ id: 'report', label: 'Báo cáo' }] : []),
              ]}
            />
          </div>
          {canRequest && tab !== 'stock' && (
            <Button size="sm" className="shrink-0" onClick={() => setFormOpen(true)} aria-label="Lập đề nghị" title="Lập đề nghị">
              <Plus className="h-3.5 w-3.5 sm:mr-1" />
              <span className="hidden sm:inline">Lập đề nghị</span>
            </Button>
          )}
        </div>
      }
    >
      {options.isError ? (
        <QueryErrorState error={options.error} onRetry={() => void options.refetch()} title="Không tải được quyền văn phòng phẩm" />
      ) : tab === 'report' ? (
        <ReportPanel legalEntities={reportEntities} />
      ) : tab === 'stock' ? (
        <StockPanel legalEntities={legalEntities} initialLowStockOnly={params.get('low') === '1'} />
      ) : (
        <RequestsPanel
          key={tab}
          view={tab === 'approve' ? 'All' : 'Mine'}
          legalEntities={legalEntities.filter((l) => (tab === 'approve' ? l.canApprove : true))}
          status={status}
          onStatusChange={(s) => update({ status: s || null })}
          onOpen={(id) => update({ request: id })}
        />
      )}

      <RequestFormDrawer
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        legalEntities={legalEntities}
        onCreated={(id) => update({ tab: null, status: null, request: id })}
      />
      <RequestDetailDrawer requestId={requestId} onClose={() => update({ request: null })} />
    </PageContainer>
  );
}
