import React, { useState } from 'react';
import { CheckCircle2, PackageCheck, Send, XCircle } from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  CustomSelect,
  DrawerScaleToggle,
  InfoRow,
  Input,
  Modal,
  SideDrawer,
  StatusBadge,
  Textarea,
} from '@/components/common';
import { Can } from '@/components/common/AuthGuards';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { hrmDate } from '@/lib/hrmFormat';
import { formatUtcDateTime } from '@/lib/utils';
import {
  ASSET_PERMISSIONS,
  useAssetList,
  useAssetMutations,
  useAssetRequestDetail,
} from '../api';
import {
  ASSET_CONDITION_LABELS,
  ASSET_REQUEST_STATUS_LABELS,
  ASSET_REQUEST_TYPE_LABELS,
  CONFIRMATION_STATUS_LABELS,
  type AssetRequestItem,
} from '../types';

interface AssetRequestDetailDrawerProps {
  requestId: string | null;
  onClose: () => void;
}

export const AssetRequestDetailDrawer: React.FC<AssetRequestDetailDrawerProps> = ({
  requestId,
  onClose,
}) => {
  const { data: req, isLoading, isError, error, refetch } = useAssetRequestDetail(requestId);
  const { submitRequest, approveRequest, rejectRequest, cancelRequest, fulfillRequestItem } = useAssetMutations();

  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);

  const [fulfillingItem, setFulfillingItem] = useState<AssetRequestItem | null>(null);
  const [selectedAssetId, setSelectedAssetId] = useState('');
  const [fulfillQty, setFulfillQty] = useState('1');
  const [fulfillNote, setFulfillNote] = useState('');

  const { data: stockCandidates } = useAssetList({
    legalEntityId: req?.legalEntityId,
    categoryId: fulfillingItem?.categoryId,
    status: 'InStock',
    pageNumber: 1,
    pageSize: 100,
  });

  const availableAssets = (stockCandidates?.items ?? []).filter((a) => a.availableQty > 0);
  const selectedAsset = availableAssets.find((a) => a.id === selectedAssetId);

  const handleFulfillSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!req || !fulfillingItem || !selectedAsset) return;
    await fulfillRequestItem.mutateAsync({
      requestId: req.id,
      payload: {
        requestItemId: fulfillingItem.id,
        assetId: selectedAsset.id,
        quantity: Number(fulfillQty),
        note: fulfillNote.trim() || null,
        assetRowVersionBase64: selectedAsset.rowVersionBase64,
        requestRowVersionBase64: req.rowVersionBase64,
      },
    });
    setFulfillingItem(null);
    setSelectedAssetId('');
    setFulfillNote('');
  };

  return (
    <>
      <SideDrawer
        isOpen={Boolean(requestId)}
        onClose={onClose}
        customHeader={
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-blue-600 dark:text-sky-400">
                  {req?.requestNo ?? '...'}
                </span>
                {req && (
                  <StatusBadge
                    status={req.status}
                    label={ASSET_REQUEST_STATUS_LABELS[req.status] ?? req.status}
                    size="sm"
                  />
                )}
              </div>
              <h2 className="truncate text-base font-bold text-foreground">
                {req ? `Đề xuất cấp phát — ${req.targetEmployeeName}` : 'Chi tiết phiếu đề xuất'}
              </h2>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {req?.status === 'Draft' && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => submitRequest.mutate({ id: req.id, rowVersionBase64: req.rowVersionBase64 })}
                  isLoading={submitRequest.isPending}
                >
                  <Send className="mr-1 h-3.5 w-3.5" />
                  Gửi duyệt
                </Button>
              )}
              {req?.status === 'Submitted' && (
                <Can permission={ASSET_PERMISSIONS.requestApprove}>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setRejectReason('');
                      setRejectOpen(true);
                    }}
                  >
                    <XCircle className="mr-1 h-3.5 w-3.5 text-rose-500" />
                    Từ chối
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => approveRequest.mutate({ id: req.id, rowVersionBase64: req.rowVersionBase64 })}
                    isLoading={approveRequest.isPending}
                  >
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                    Phê duyệt
                  </Button>
                </Can>
              )}
              {req && ['Draft', 'Submitted', 'Approved'].includes(req.status) && req.totalFulfilledQty === 0 && (
                <Button type="button" size="sm" variant="outline" onClick={() => setCancelConfirmOpen(true)}>
                  Hủy phiếu
                </Button>
              )}
              <DrawerScaleToggle />
            </div>
          </div>
        }
      >
        {isLoading && <BlockSkeleton blocks={3} />}
        {isError && <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được chi tiết phiếu đề xuất" />}
        {req && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 rounded-lg border border-border p-4 md:grid-cols-2">
              <InfoRow label="Pháp nhân">{req.legalEntityName}</InfoRow>
              <InfoRow label="Loại đề xuất">{ASSET_REQUEST_TYPE_LABELS[req.requestType] ?? req.requestType}</InfoRow>
              <InfoRow label="Nhân sự nhận">
                <EmployeeNameTag employeeId={req.targetEmployeeId} name={req.targetEmployeeName} code={req.targetEmployeeCode} />
              </InfoRow>
              <InfoRow label="Người đề xuất">
                <EmployeeNameTag employeeId={req.requesterEmployeeId} name={req.requesterEmployeeName} code={req.requesterEmployeeCode} />
              </InfoRow>
              <InfoRow label="Ngày cần">{hrmDate(req.neededByDate)}</InfoRow>
              <InfoRow label="Hạn trả (nếu mượn)">{hrmDate(req.returnByDate)}</InfoRow>
              <InfoRow label="Lý do đề xuất">{req.reason}</InfoRow>
              <InfoRow label="Tiến độ xuất kho">
                <span className="font-mono text-sm font-semibold tabular-nums">
                  {req.totalFulfilledQty} / {req.totalRequestedQty}
                </span>
              </InfoRow>
              {req.approvedByName && (
                <InfoRow label="Người phê duyệt">
                  {req.approvedByName} · {formatUtcDateTime(req.approvedAtUtc)}
                </InfoRow>
              )}
              {req.rejectionReason && (
                <InfoRow label="Lý do từ chối">
                  <span className="text-rose-600 dark:text-rose-400">{req.rejectionReason}</span>
                </InfoRow>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Hạng mục tài sản đề xuất
              </h3>
              {req.items.map((item) => {
                const remaining = item.requestedQty - item.fulfilledQty;
                const canFulfill =
                  ['Approved', 'PartiallyFulfilled'].includes(req.status) && remaining > 0;
                return (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-medium text-foreground">{item.categoryName}</div>
                      <div className="text-xs text-muted-foreground">
                        {item.preferredModelName ? `Model mong muốn: ${item.preferredModelName} · ` : ''}
                        Đã cấp: <strong className="tabular-nums text-foreground">{item.fulfilledQty}/{item.requestedQty}</strong> ·
                        Tồn kho khả dụng: <strong className="tabular-nums text-sky-600 dark:text-sky-400">{item.availableInStockQty}</strong>
                      </div>
                    </div>
                    {canFulfill && (
                      <Can permission={ASSET_PERMISSIONS.allocationExecute}>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setFulfillingItem(item);
                            setSelectedAssetId('');
                            setFulfillQty(item.trackingMode === 'Serialized' ? '1' : String(Math.min(remaining, Math.max(1, item.availableInStockQty))));
                            setFulfillNote('');
                          }}
                        >
                          <PackageCheck className="mr-1.5 h-3.5 w-3.5" />
                          Xuất kho cấp phát
                        </Button>
                      </Can>
                    )}
                  </div>
                );
              })}
            </div>

            {req.allocations.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Tài sản đã xuất bàn giao theo phiếu
                </h3>
                {req.allocations.map((al) => (
                  <div key={al.allocationId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-xs">
                    <div>
                      <span className="font-mono font-semibold text-blue-700 dark:text-sky-400">{al.assetCode}</span>
                      <span className="ml-2 font-medium">{al.assetName}</span>
                      {al.serialNumber && <span className="ml-2 text-muted-foreground">SN: {al.serialNumber}</span>}
                      <div className="text-muted-foreground">
                        Phiếu giao: {al.transactionNo ?? '—'} · SL: {al.quantity} · {formatUtcDateTime(al.allocatedAtUtc)}
                      </div>
                    </div>
                    <StatusBadge
                      status={al.confirmationStatus}
                      label={CONFIRMATION_STATUS_LABELS[al.confirmationStatus] ?? al.confirmationStatus}
                      size="sm"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </SideDrawer>

      <Modal
        isOpen={Boolean(fulfillingItem)}
        onClose={() => setFulfillingItem(null)}
        title={`Xuất kho cấp phát — ${fulfillingItem?.categoryName ?? ''}`}
        description={req ? `Cấp cho ${req.targetEmployeeName} (${req.targetEmployeeCode}) theo phiếu ${req.requestNo}` : ''}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="md" onClick={() => setFulfillingItem(null)}>
              Hủy
            </Button>
            <Button
              type="submit"
              form="fulfill-request-form"
              size="md"
              disabled={!selectedAsset}
              isLoading={fulfillRequestItem.isPending}
            >
              Xác nhận xuất bàn giao
            </Button>
          </div>
        }
      >
        <form id="fulfill-request-form" onSubmit={handleFulfillSubmit} className="space-y-3">
          <CustomSelect
            label="Chọn tài sản sẵn sàng trong kho *"
            searchable
            value={selectedAssetId}
            onChange={setSelectedAssetId}
            placeholder={availableAssets.length === 0 ? 'Kho hiện hết tài sản nhóm này' : 'Tìm mã tài sản hoặc serial...'}
            options={availableAssets.map((a) => ({
              value: a.id,
              label: `${a.assetCode} — ${a.name}`,
              sublabel: [
                a.serialNumber ? `SN: ${a.serialNumber}` : null,
                `Còn: ${a.availableQty}`,
                ASSET_CONDITION_LABELS[a.condition] ?? a.condition,
              ]
                .filter(Boolean)
                .join(' · '),
            }))}
          />
          <Input
            label="Số lượng xuất"
            type="number"
            min={1}
            max={
              fulfillingItem && selectedAsset
                ? Math.min(fulfillingItem.requestedQty - fulfillingItem.fulfilledQty, selectedAsset.availableQty)
                : 1
            }
            disabled={fulfillingItem?.trackingMode === 'Serialized'}
            value={fulfillingItem?.trackingMode === 'Serialized' ? '1' : fulfillQty}
            onChange={(e) => setFulfillQty(e.target.value)}
          />
          <Textarea
            label="Ghi chú bàn giao"
            rows={2}
            value={fulfillNote}
            onChange={(e) => setFulfillNote(e.target.value)}
            placeholder="Phụ kiện kèm theo hoặc ghi chú..."
          />
        </form>
      </Modal>

      <Modal
        isOpen={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title={`Từ chối đề xuất ${req?.requestNo ?? ''}`}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="md" onClick={() => setRejectOpen(false)}>
              Đóng
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="md"
              disabled={!rejectReason.trim()}
              isLoading={rejectRequest.isPending}
              onClick={async () => {
                if (!req || !rejectReason.trim()) return;
                await rejectRequest.mutateAsync({
                  id: req.id,
                  note: rejectReason.trim(),
                  rowVersionBase64: req.rowVersionBase64,
                });
                setRejectOpen(false);
              }}
            >
              Xác nhận từ chối
            </Button>
          </div>
        }
      >
        <Textarea
          label="Lý do từ chối *"
          rows={3}
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          placeholder="Nhập lý do từ chối để nhân sự biết và điều chỉnh..."
        />
      </Modal>

      <ConfirmDialog
        isOpen={cancelConfirmOpen}
        onClose={() => setCancelConfirmOpen(false)}
        destructive
        isLoading={cancelRequest.isPending}
        title="Hủy phiếu đề xuất cấp phát?"
        description={`Phiếu ${req?.requestNo} sẽ chuyển sang trạng thái Đã hủy.`}
        confirmLabel="Xác nhận hủy phiếu"
        onConfirm={async () => {
          if (!req) return;
          await cancelRequest.mutateAsync({ id: req.id, rowVersionBase64: req.rowVersionBase64 });
          setCancelConfirmOpen(false);
        }}
      />
    </>
  );
};
