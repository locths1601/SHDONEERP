import React, { useState } from 'react';
import { ArrowRightLeft, Edit3, PackageCheck, QrCode, RotateCcw, Wrench } from 'lucide-react';
import { Button, ConfirmDialog, DrawerScaleToggle, InfoRow, SideDrawer, StatusBadge, Tabs } from '@/components/common';
import { Can } from '@/components/common/AuthGuards';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { formatUtcDateTime } from '@/lib/utils';
import { hrmDate, hrmMoney } from '@/lib/hrmFormat';
import { useHasPermission } from '@/hooks/usePermission';
import { ASSET_PERMISSIONS, useAssetDetail, useAssetMutations } from '../api';
import {
  ALLOCATION_TYPE_LABELS,
  ASSET_CONDITION_LABELS,
  ASSET_STATUS_LABELS,
  CONFIRMATION_STATUS_LABELS,
  TRACKING_MODE_LABELS,
  TRANSACTION_TYPE_LABELS,
  type AssetAllocationItem,
  type AssetDetail,
} from '../types';
import type { AssetOperationMode } from './AssetOperationModal';

interface AssetDetailDrawerProps {
  assetId: string | null;
  onClose: () => void;
  onEdit: (asset: AssetDetail) => void;
  onOperate: (mode: AssetOperationMode, asset: AssetDetail, allocation?: AssetAllocationItem) => void;
  onShowQr: (asset: AssetDetail) => void;
}

export const AssetDetailDrawer: React.FC<AssetDetailDrawerProps> = ({
  assetId,
  onClose,
  onEdit,
  onOperate,
  onShowQr,
}) => {
  const [tab, setTab] = useState<'overview' | 'allocations' | 'history'>('overview');
  const [confirmDisposeOpen, setConfirmDisposeOpen] = useState(false);
  const canViewFinancial = useHasPermission(ASSET_PERMISSIONS.financialView);
  const { data: asset, isLoading, isError, error, refetch } = useAssetDetail(assetId);
  const { changeStatus } = useAssetMutations();

  const handleMaintenanceToggle = async () => {
    if (!asset) return;
    await changeStatus.mutateAsync({
      id: asset.id,
      payload: {
        targetStatus: asset.status === 'InMaintenance' ? 'InStock' : 'InMaintenance',
        note: asset.status === 'InMaintenance' ? 'Hoàn tất bảo trì nhập lại kho' : 'Xuất kho đi bảo trì',
        rowVersionBase64: asset.rowVersionBase64,
      },
    });
  };

  const handleDispose = async () => {
    if (!asset) return;
    await changeStatus.mutateAsync({
      id: asset.id,
      payload: {
        targetStatus: 'Disposed',
        note: 'Thanh lý / ghi giảm tài sản',
        rowVersionBase64: asset.rowVersionBase64,
      },
    });
    setConfirmDisposeOpen(false);
  };

  return (
    <>
      <SideDrawer
        isOpen={Boolean(assetId)}
        onClose={onClose}
        customHeader={
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-blue-600 dark:text-sky-400">
                  {asset?.assetCode ?? '...'}
                </span>
                {asset && (
                  <StatusBadge status={asset.status} label={ASSET_STATUS_LABELS[asset.status] ?? asset.status} size="sm" />
                )}
              </div>
              <h2 className="truncate text-base font-bold text-foreground">{asset?.name ?? 'Hồ sơ tài sản 360'}</h2>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {asset && (
                <>
                  <Button type="button" size="sm" variant="outline" onClick={() => onShowQr(asset)} title="In tem QR">
                    <QrCode className="h-3.5 w-3.5" />
                  </Button>
                  <Can permission={ASSET_PERMISSIONS.itemEdit}>
                    <Button type="button" size="sm" variant="outline" onClick={() => onEdit(asset)}>
                      <Edit3 className="mr-1 h-3.5 w-3.5" />
                      Sửa
                    </Button>
                  </Can>
                  <Can permission={ASSET_PERMISSIONS.allocationExecute}>
                    {asset.availableQty > 0 && !['PendingDisposal', 'Disposed', 'Lost', 'WrittenOff'].includes(asset.status) && (
                      <Button type="button" size="sm" onClick={() => onOperate('allocate', asset)}>
                        <PackageCheck className="mr-1 h-3.5 w-3.5" />
                        Cấp phát
                      </Button>
                    )}
                  </Can>
                </>
              )}
              <DrawerScaleToggle />
            </div>
          </div>
        }
      >
        {isLoading && <BlockSkeleton blocks={3} />}
        {isError && <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được hồ sơ tài sản" />}
        {asset && (
          <div className="space-y-4">
            <Tabs
              size="sm"
              activeTab={tab}
              onChange={(v) => setTab(v as 'overview' | 'allocations' | 'history')}
              tabs={[
                { id: 'overview', label: 'Thông tin chung' },
                { id: 'allocations', label: 'Đang nắm giữ', count: asset.activeAllocations.length },
                { id: 'history', label: 'Lịch sử giao dịch', count: asset.transactions.length },
              ]}
            />

            {tab === 'overview' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-4">
                  <div>
                    <div className="text-xs text-muted-foreground">Tổng SL</div>
                    <div className="text-lg font-bold tabular-nums">{asset.totalQty}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Sẵn sàng kho</div>
                    <div className="text-lg font-bold tabular-nums text-sky-600 dark:text-sky-400">{asset.availableQty}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Đang cấp phát</div>
                    <div className="text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{asset.allocatedQty}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Bảo trì</div>
                    <div className="text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">{asset.maintenanceQty}</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-lg border border-border p-4 md:grid-cols-2">
                  <InfoRow label="Pháp nhân sở hữu">{asset.ownerLegalEntityName}</InfoRow>
                  <InfoRow label="Chi nhánh quản lý">{asset.managingBranchName || '—'}</InfoRow>
                  <InfoRow label="Nhóm danh mục">{asset.categoryName}</InfoRow>
                  <InfoRow label="Chế độ theo dõi">{TRACKING_MODE_LABELS[asset.trackingMode] ?? asset.trackingMode}</InfoRow>
                  <InfoRow label="Model / Cấu hình">{asset.modelName || '—'}</InfoRow>
                  <InfoRow label="Hãng sản xuất">{asset.manufacturer || '—'}</InfoRow>
                  <InfoRow label="Serial Number">
                    {asset.serialNumber ? <span className="font-mono">{asset.serialNumber}</span> : '—'}
                  </InfoRow>
                  <InfoRow label="Tình trạng">{ASSET_CONDITION_LABELS[asset.condition] ?? asset.condition}</InfoRow>
                  <InfoRow label="Vị trí hiện tại">{asset.currentLocationText || '—'}</InfoRow>
                  <InfoRow label="Ngày mua">{hrmDate(asset.purchaseDate)}</InfoRow>
                  <InfoRow label="Hết hạn bảo hành">{hrmDate(asset.warrantyEndDate)}</InfoRow>
                  <InfoRow label="Ghi chú">{asset.notes || '—'}</InfoRow>
                </div>

                {canViewFinancial && (
                  <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/20 p-4 md:grid-cols-3">
                    <InfoRow label="Nguyên giá">
                      <span className="tabular-nums font-semibold">{hrmMoney(asset.originalCost)}</span>
                    </InfoRow>
                    <InfoRow label="Giá trị còn lại">
                      <span className="tabular-nums font-semibold">{hrmMoney(asset.netBookValue)}</span>
                    </InfoRow>
                    <InfoRow label="Số hóa đơn">{asset.invoiceNumber || '—'}</InfoRow>
                  </div>
                )}

                <Can permission={ASSET_PERMISSIONS.itemEdit}>
                  <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                    {(asset.availableQty > 0 || asset.status === 'InMaintenance') &&
                      !['Disposed', 'WrittenOff', 'Lost'].includes(asset.status) && (
                        <Button type="button" size="sm" variant="outline" onClick={handleMaintenanceToggle} isLoading={changeStatus.isPending}>
                          <Wrench className="mr-1.5 h-3.5 w-3.5" />
                          {asset.status === 'InMaintenance' ? 'Hoàn tất bảo trì (nhập kho)' : 'Chuyển đi bảo trì'}
                        </Button>
                      )}
                    {asset.allocatedQty === 0 && !['Disposed', 'WrittenOff'].includes(asset.status) && (
                      <Button type="button" size="sm" variant="destructive" onClick={() => setConfirmDisposeOpen(true)}>
                        Thanh lý / Ghi giảm
                      </Button>
                    )}
                  </div>
                </Can>
              </div>
            )}

            {tab === 'allocations' && (
              <div className="space-y-2.5">
                {asset.activeAllocations.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                    Hiện chưa có ai nắm giữ tài sản này (toàn bộ đang ở trong kho).
                  </p>
                ) : (
                  asset.activeAllocations.map((al) => (
                    <div key={al.id} className="rounded-lg border border-border p-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          {al.custodianType === 'Employee' && al.custodianEmployeeId ? (
                            <EmployeeNameTag
                              employeeId={al.custodianEmployeeId}
                              name={al.custodianEmployeeName ?? ''}
                              code={al.custodianEmployeeCode ?? ''}
                            />
                          ) : (
                            <span className="text-sm font-semibold">
                              {al.custodianOrgUnitName || al.locationName || 'Đơn vị / Phòng'}
                            </span>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span>{ALLOCATION_TYPE_LABELS[al.allocationType] ?? al.allocationType}</span>
                            <span>·</span>
                            <span className="tabular-nums font-medium">SL: {al.quantity}</span>
                            <span>·</span>
                            <span className="tabular-nums">Giao lúc: {formatUtcDateTime(al.allocatedAtUtc)}</span>
                            {al.expectedReturnDate && (
                              <>
                                <span>·</span>
                                <span className="tabular-nums">Hẹn trả: {hrmDate(al.expectedReturnDate)}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge
                            status={al.confirmationStatus}
                            label={CONFIRMATION_STATUS_LABELS[al.confirmationStatus] ?? al.confirmationStatus}
                            size="sm"
                          />
                        </div>
                      </div>
                      {al.disputeReason && (
                        <p className="rounded bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                          Khiếu nại của nhân viên: {al.disputeReason}
                        </p>
                      )}
                      <Can permission={ASSET_PERMISSIONS.allocationExecute}>
                        <div className="flex justify-end gap-2 pt-1">
                          <Button type="button" size="xs" variant="outline" onClick={() => onOperate('transfer', asset, al)}>
                            <ArrowRightLeft className="mr-1 h-3 w-3" />
                            Điều chuyển
                          </Button>
                          <Button type="button" size="xs" variant="outline" onClick={() => onOperate('return', asset, al)}>
                            <RotateCcw className="mr-1 h-3 w-3" />
                            Thu hồi
                          </Button>
                        </div>
                      </Can>
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === 'history' && (
              <div className="space-y-2">
                {asset.transactions.map((tx) => (
                  <div key={tx.id} className="rounded-lg border border-border p-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-foreground">{tx.transactionNo}</span>
                        <StatusBadge
                          status={tx.transactionType}
                          label={TRANSACTION_TYPE_LABELS[tx.transactionType] ?? tx.transactionType}
                          size="sm"
                        />
                        <span className="tabular-nums text-muted-foreground">SL: {tx.quantity}</span>
                      </div>
                      <span className="tabular-nums text-muted-foreground">{formatUtcDateTime(tx.performedAtUtc)}</span>
                    </div>
                    <div className="text-muted-foreground">
                      {tx.fromEmployeeName || tx.fromOrgUnitName || 'Kho'} → {tx.toEmployeeName || tx.toOrgUnitName || 'Kho'}
                      {tx.performedByName ? ` · Thực hiện: ${tx.performedByName}` : ''}
                    </div>
                    {tx.note && <p className="text-foreground">{tx.note}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </SideDrawer>

      <ConfirmDialog
        isOpen={confirmDisposeOpen}
        onClose={() => setConfirmDisposeOpen(false)}
        onConfirm={handleDispose}
        destructive
        isLoading={changeStatus.isPending}
        title="Xác nhận thanh lý / ghi giảm tài sản?"
        description={`Tài sản ${asset?.assetCode} sẽ chuyển sang trạng thái Đã thanh lý và không thể cấp phát lại.`}
        confirmLabel="Xác nhận thanh lý"
      />
    </>
  );
};
