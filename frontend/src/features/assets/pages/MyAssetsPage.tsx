import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Laptop, PackageCheck, Plus, RefreshCw, Send } from 'lucide-react';
import { Button, Card, EmptyState, Modal, PageContainer, StatusBadge, Tabs, Textarea } from '@/components/common';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { hrmDate } from '@/lib/hrmFormat';
import { formatUtcDateTime } from '@/lib/utils';
import { useAssetMutations, useMyAssets } from '../api';
import { AssetRequestDetailDrawer } from '../components/AssetRequestDetailDrawer';
import { AssetRequestFormModal } from '../components/AssetRequestFormModal';
import {
  ALLOCATION_TYPE_LABELS,
  ASSET_CONDITION_LABELS,
  ASSET_REQUEST_STATUS_LABELS,
  ASSET_REQUEST_TYPE_LABELS,
  CONFIRMATION_STATUS_LABELS,
  TRANSACTION_TYPE_LABELS,
  type MyAssetAllocation,
} from '../types';

export const MyAssetsPage: React.FC = () => {
  const [tab, setTab] = useState<'holding' | 'pending' | 'requests' | 'history'>('holding');
  const [disputing, setDisputing] = useState<MyAssetAllocation | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [confirming, setConfirming] = useState<MyAssetAllocation | null>(null);
  const [confirmNote, setConfirmNote] = useState('');
  const [createReqOpen, setCreateReqOpen] = useState(false);
  const [detailReqId, setDetailReqId] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useMyAssets();
  const { confirmMyAllocation, disputeMyAllocation, submitRequest } = useAssetMutations();

  const allocations = data?.allocations ?? [];
  const pendingList = useMemo(
    () => allocations.filter((a) => a.confirmationStatus === 'Pending' || a.confirmationStatus === 'Disputed'),
    [allocations]
  );

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirming) return;
    await confirmMyAllocation.mutateAsync({
      allocationId: confirming.allocationId,
      note: confirmNote.trim() || undefined,
      rowVersionBase64: confirming.rowVersionBase64,
    });
    setConfirming(null);
    setConfirmNote('');
  };

  const handleDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputing || !disputeReason.trim()) return;
    await disputeMyAllocation.mutateAsync({
      allocationId: disputing.allocationId,
      reason: disputeReason.trim(),
      rowVersionBase64: disputing.rowVersionBase64,
    });
    setDisputing(null);
    setDisputeReason('');
  };

  const shownAllocations = tab === 'pending' ? pendingList : allocations;

  return (
    <PageContainer
      compact
      title="Tài sản của tôi"
      subtitle="Theo dõi thiết bị công ty đang giao cho bạn và ký xác nhận biên bản bàn giao."
      breadcrumbs={[{ label: 'Của tôi' }, { label: 'Tài sản của tôi' }]}
      actions={
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => refetch()}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            <span className="hidden sm:inline">Làm mới</span>
          </Button>
          {data?.hasEmployeeProfile && (
            <Button type="button" size="sm" onClick={() => setCreateReqOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Đề xuất cấp / mượn
            </Button>
          )}
        </div>
      }
    >
      {isLoading && <BlockSkeleton blocks={3} />}
      {isError && <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được danh sách tài sản của bạn" />}

      {!isLoading && !isError && data && !data.hasEmployeeProfile && (
        <EmptyState
          title="Tài khoản chưa gắn hồ sơ nhân sự"
          description="Liên hệ bộ phận Nhân sự (HR) để liên kết tài khoản đăng nhập với hồ sơ nhân viên trước khi xem tài sản được cấp."
        />
      )}

      {!isLoading && !isError && data?.hasEmployeeProfile && (
        <div className="space-y-3.5">
          {pendingList.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Bạn có <strong>{pendingList.length}</strong> phiếu bàn giao tài sản đang chờ xác nhận hoặc đang khiếu nại.</span>
              </div>
              <Button type="button" size="xs" variant="outline" onClick={() => setTab('pending')}>
                Xem ngay
              </Button>
            </div>
          )}

          <Tabs
            size="sm"
            activeTab={tab}
            onChange={(v) => setTab(v as 'holding' | 'pending' | 'requests' | 'history')}
            tabs={[
              { id: 'holding', label: 'Đang nắm giữ', count: allocations.length },
              { id: 'pending', label: 'Chờ ký nhận', count: pendingList.length },
              { id: 'requests', label: 'Đề xuất của tôi', count: data.myRequests.length },
              { id: 'history', label: 'Lịch sử giao dịch', count: data.recentTransactions.length },
            ]}
          />

          {(tab === 'holding' || tab === 'pending') && (
            shownAllocations.length === 0 ? (
              <EmptyState
                title={tab === 'pending' ? 'Không có phiếu bàn giao nào chờ ký nhận' : 'Bạn chưa được bàn giao tài sản nào'}
                description="Khi bộ phận Hành chính / IT xuất bàn giao thiết bị, biên bản sẽ xuất hiện tại đây để bạn xác nhận."
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {shownAllocations.map((item) => (
                  <Card key={item.allocationId} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-sky-400">
                          <Laptop className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-semibold text-blue-700 dark:text-sky-400">
                              {item.assetCode}
                            </span>
                            <span className="text-xs text-muted-foreground">· {item.categoryName}</span>
                          </div>
                          <h3 className="truncate text-sm font-semibold text-foreground">{item.assetName}</h3>
                          <p className="text-xs text-muted-foreground">
                            {[item.modelName, item.serialNumber ? `SN: ${item.serialNumber}` : null].filter(Boolean).join(' · ') || item.legalEntityName}
                          </p>
                        </div>
                      </div>
                      <StatusBadge
                        status={item.confirmationStatus}
                        label={CONFIRMATION_STATUS_LABELS[item.confirmationStatus] ?? item.confirmationStatus}
                        size="sm"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-md bg-muted/40 px-3 py-2 text-xs">
                      <div>
                        <span className="text-muted-foreground">Hình thức: </span>
                        <span className="font-medium">{ALLOCATION_TYPE_LABELS[item.allocationType] ?? item.allocationType}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Số lượng: </span>
                        <span className="font-medium tabular-nums">{item.quantity}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Ngày giao: </span>
                        <span className="tabular-nums">{formatUtcDateTime(item.allocatedAtUtc)}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Tình trạng: </span>
                        <span>{ASSET_CONDITION_LABELS[item.condition] ?? item.condition}</span>
                      </div>
                      {item.expectedReturnDate && (
                        <div className="col-span-2">
                          <span className="text-muted-foreground">Hạn trả dự kiến: </span>
                          <span className="font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                            {hrmDate(item.expectedReturnDate)}
                          </span>
                        </div>
                      )}
                    </div>

                    {item.handoverNote && (
                      <p className="text-xs text-muted-foreground">
                        Ghi chú bàn giao: <span className="text-foreground">{item.handoverNote}</span>
                      </p>
                    )}

                    {item.disputeReason && (
                      <p className="rounded bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                        Khiếu nại đã gửi: {item.disputeReason}
                      </p>
                    )}

                    {item.confirmationStatus === 'Pending' && (
                      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-2.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setDisputing(item);
                            setDisputeReason('');
                          }}
                        >
                          Khiếu nại sai lệch
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setConfirming(item);
                            setConfirmNote('');
                          }}
                        >
                          <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                          Xác nhận đã nhận
                        </Button>
                      </div>
                    )}
                  </Card>
                ))}
              </div>
            )
          )}

          {tab === 'requests' && (
            data.myRequests.length === 0 ? (
              <EmptyState
                title="Bạn chưa có phiếu đề xuất cấp phát nào"
                description="Gửi đề xuất cấp mới, mượn thiết bị hoặc đổi máy hỏng để quản lý và bộ phận Hành chính / IT phê duyệt."
                action={
                  <Button size="md" onClick={() => setCreateReqOpen(true)}>
                    <Plus className="mr-1.5 h-4 w-4" />
                    Tạo đề xuất mới
                  </Button>
                }
              />
            ) : (
              <div className="space-y-2.5">
                {data.myRequests.map((req) => (
                  <Card
                    key={req.id}
                    className="cursor-pointer p-3.5 transition-colors hover:border-blue-300 dark:hover:border-sky-700"
                    onClick={() => setDetailReqId(req.id)}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-blue-700 dark:text-sky-400">
                            {req.requestNo}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            · {ASSET_REQUEST_TYPE_LABELS[req.requestType] ?? req.requestType}
                          </span>
                          <StatusBadge
                            status={req.status}
                            label={ASSET_REQUEST_STATUS_LABELS[req.status] ?? req.status}
                            size="sm"
                          />
                        </div>
                        <div className="text-sm font-medium text-foreground">{req.categoriesSummary}</div>
                        <div className="text-xs text-muted-foreground">{req.reason}</div>
                        {req.rejectionReason && (
                          <div className="rounded bg-rose-50 px-2 py-1 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                            Lý do từ chối: {req.rejectionReason}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1.5 text-xs text-muted-foreground tabular-nums">
                        <span>
                          Đã cấp: <strong className="text-foreground">{req.totalFulfilledQty}/{req.totalRequestedQty}</strong>
                        </span>
                        <span>{formatUtcDateTime(req.createdAtUtc)}</span>
                        {req.status === 'Draft' && (
                          <Button
                            type="button"
                            size="xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              submitRequest.mutate({ id: req.id, rowVersionBase64: req.rowVersionBase64 });
                            }}
                          >
                            <Send className="mr-1 h-3 w-3" />
                            Gửi duyệt
                          </Button>
                        )}
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )
          )}

          {tab === 'history' && (
            data.recentTransactions.length === 0 ? (
              <EmptyState title="Chưa có lịch sử giao dịch tài sản" description="Các phiếu bàn giao, thu hồi hoặc điều chuyển của bạn sẽ hiển thị tại đây." />
            ) : (
              <div className="space-y-2">
                {data.recentTransactions.map((tx) => (
                  <Card key={tx.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <PackageCheck className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
                        <span className="font-mono font-semibold">{tx.transactionNo}</span>
                        <StatusBadge
                          status={tx.transactionType}
                          label={TRANSACTION_TYPE_LABELS[tx.transactionType] ?? tx.transactionType}
                          size="sm"
                        />
                      </div>
                      <div className="truncate font-medium">
                        {tx.assetCode} — {tx.assetName} (SL: {tx.quantity})
                      </div>
                      {tx.note && <div className="text-muted-foreground">{tx.note}</div>}
                    </div>
                    <div className="text-right text-muted-foreground tabular-nums">
                      <div>{formatUtcDateTime(tx.performedAtUtc)}</div>
                      <StatusBadge
                        status={tx.confirmationStatus}
                        label={CONFIRMATION_STATUS_LABELS[tx.confirmationStatus] ?? tx.confirmationStatus}
                        size="sm"
                      />
                    </div>
                  </Card>
                ))}
              </div>
            )
          )}
        </div>
      )}

      <Modal
        isOpen={Boolean(confirming)}
        onClose={() => setConfirming(null)}
        title={`Ký xác nhận nhận bàn giao — ${confirming?.assetCode ?? ''}`}
        description="Bằng việc xác nhận, bạn cam kết đã kiểm tra đúng chủng loại, tình trạng thực tế và chịu trách nhiệm bảo quản tài sản."
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="md" onClick={() => setConfirming(null)}>
              Hủy
            </Button>
            <Button type="submit" form="confirm-my-asset-form" size="md" isLoading={confirmMyAllocation.isPending}>
              Tôi xác nhận đã nhận đủ
            </Button>
          </div>
        }
      >
        <form id="confirm-my-asset-form" onSubmit={handleConfirm} className="space-y-3">
          <div className="rounded-md bg-muted/50 p-3 text-xs space-y-1">
            <div className="font-semibold text-foreground">{confirming?.assetName}</div>
            {confirming?.serialNumber && <div className="font-mono">Serial: {confirming.serialNumber}</div>}
            <div>Số lượng: {confirming?.quantity}</div>
          </div>
          <Textarea
            label="Ghi chú (nếu có)"
            rows={2}
            value={confirmNote}
            onChange={(e) => setConfirmNote(e.target.value)}
            placeholder="VD: Đã nhận đủ máy, sạc và túi..."
          />
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(disputing)}
        onClose={() => setDisputing(null)}
        title={`Khiếu nại sai lệch — ${disputing?.assetCode ?? ''}`}
        description="Ghi nhận sai lệch về tình trạng thiết bị, serial hoặc phụ kiện để bộ phận HC/IT kiểm tra lại."
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="md" onClick={() => setDisputing(null)}>
              Hủy
            </Button>
            <Button
              type="submit"
              form="dispute-my-asset-form"
              variant="destructive"
              size="md"
              disabled={!disputeReason.trim()}
              isLoading={disputeMyAllocation.isPending}
            >
              Gửi khiếu nại
            </Button>
          </div>
        }
      >
        <form id="dispute-my-asset-form" onSubmit={handleDispute} className="space-y-3">
          <Textarea
            label="Nội dung sai lệch *"
            required
            rows={3}
            value={disputeReason}
            onChange={(e) => setDisputeReason(e.target.value)}
            placeholder="Mô tả chi tiết tình trạng khác với biên bản (thiếu sạc, trầy màn hình, sai serial)..."
          />
        </form>
      </Modal>

      <AssetRequestFormModal
        isOpen={createReqOpen}
        onClose={() => setCreateReqOpen(false)}
        selfService
        defaultLegalEntityId={data?.defaultLegalEntityId}
        defaultEmployeeId={data?.employeeId}
      />

      <AssetRequestDetailDrawer requestId={detailReqId} onClose={() => setDetailReqId(null)} />
    </PageContainer>
  );
};
