import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  ExternalLink,
  Printer,
  Undo2,
  XCircle,
} from 'lucide-react';
import {
  BaseDataGrid,
  Button,
  Can,
  Modal,
  SideDrawer,
  StatusBadge,
  Textarea,
  type DataGridColumn,
} from '@/components/common';
import { FIELD_LABEL } from '@/lib/controlSize';
import { QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { employeeProfilePath } from '@/features/hrm-profile/api';
import {
  BATCH_MODE_LABELS,
  BATCH_STATUS_LABELS,
  formatDate,
  formatMoney,
  STATUS_LABELS,
  useBatchDecision,
  useHrActionBatchDetail,
  useHrActionDecision,
  type HrActionBatchItem,
} from '../api';
import { CollectiveDecisionPrintModal } from './CollectiveDecisionPrintModal';

interface Props {
  batchId: string | null;
  onClose: () => void;
}

/**
 * Ngăn kéo chi tiết Đợt biến động hàng loạt & Phụ lục danh sách nhân sự (Phương án 3).
 * Tuân thủ SideDrawer 70%/100% scale + Modal xác nhận lý do phê duyệt/trả lại.
 */
export const BatchDetailDrawer: React.FC<Props> = ({ batchId, onClose }) => {
  const navigate = useNavigate();
  const { data: detail, isLoading, isError, error, refetch } = useHrActionBatchDetail(batchId, Boolean(batchId));
  const batchDecision = useBatchDecision();
  const itemDecision = useHrActionDecision();

  const [printOpen, setPrintOpen] = useState(false);
  const [batchModal, setBatchModal] = useState<'approve' | 'reject' | 'cancel' | null>(null);
  const [itemModal, setItemModal] = useState<{ kind: 'approve' | 'reject' | 'cancel'; item: HrActionBatchItem } | null>(null);
  const [comment, setComment] = useState('');

  const header = detail?.header;
  const batchStatusInfo = header ? BATCH_STATUS_LABELS[header.status] : undefined;

  const openItemModal = (kind: 'approve' | 'reject' | 'cancel', item: HrActionBatchItem) => {
    setComment('');
    setItemModal({ kind, item });
  };

  const itemColumns: DataGridColumn<HrActionBatchItem>[] = [
    {
      id: 'employee',
      header: 'Nhân sự',
      width: 230,
      minWidth: 170,
      pinned: 'left',
      hideable: false,
      accessorFn: (it) => `${it.employeeName} ${it.employeeCode}`,
      cell: ({ row }) => (
        <EmployeeNameTag
          employeeId={row.employeeId}
          name={row.employeeName}
          code={row.employeeCode}
          to={`${employeeProfilePath(row.employeeId)}?tab=work`}
          className="min-w-0 whitespace-nowrap"
        />
      ),
    },
    {
      id: 'decisionNumber',
      header: 'Số QĐ',
      width: 170,
      accessorFn: (it) => it.decisionNumber ?? '',
      cell: ({ row }) => (
        <span className="inline-flex min-w-0 items-center gap-1 whitespace-nowrap font-mono">
          <span className="truncate">{row.decisionNumber || '—'}</span>
          {row.isCollectiveNumber && <StatusBadge status="Collective" label="Tập thể" tone="info" size="sm" className="font-sans" />}
        </span>
      ),
    },
    {
      id: 'summary',
      header: 'Tóm tắt biến động',
      width: 320,
      minWidth: 200,
      accessorFn: (it) => it.summary,
      cell: ({ row }) => <span className="truncate" title={row.summary}>{row.summary}</span>,
    },
    {
      id: 'comment',
      header: 'Ý kiến duyệt',
      width: 180,
      accessorFn: (it) => it.decisionComment ?? '',
      cell: ({ row }) =>
        row.decisionComment ? <span className="truncate" title={row.decisionComment}>{row.decisionComment}</span> : <span className="text-slate-400">—</span>,
    },
    {
      id: 'legalEntity',
      header: 'Pháp nhân',
      width: 160,
      groupable: true,
      accessorFn: (it) => it.legalEntityName,
      cell: ({ row }) => <span className="truncate">{row.legalEntityName}</span>,
    },
    {
      id: 'status',
      header: 'Trạng thái',
      width: 130,
      groupable: true,
      accessorFn: (it) => STATUS_LABELS[it.status]?.label ?? it.status,
      cell: ({ row }) => {
        const st = STATUS_LABELS[row.status];
        return <StatusBadge status={row.status} label={st?.label ?? row.status} tone={st?.variant} size="sm" />;
      },
    },
    {
      id: 'actions',
      header: 'Thao tác',
      width: 190,
      minWidth: 110,
      align: 'right',
      pinned: 'right',
      sortable: false,
      filterable: false,
      hideable: false,
      accessorFn: () => '',
      cell: ({ row }) => (
        <div className="flex w-full items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {row.canApprove && (
            <Can permission="hrm.action.approve">
              <>
                <Button size="xs" onClick={() => openItemModal('approve', row)}>
                  Duyệt
                </Button>
                <Button size="xs" variant="outline" onClick={() => openItemModal('reject', row)}>
                  Trả lại
                </Button>
              </>
            </Can>
          )}
          {row.canCancel && (
            <Button size="xs" variant="ghost" onClick={() => openItemModal('cancel', row)}>
              Rút lại
            </Button>
          )}
          <Button
            size="xs"
            variant="ghost"
            onClick={() => navigate(`${employeeProfilePath(row.employeeId)}?tab=work`)}
            title="Mở hồ sơ 360°"
            aria-label={`Mở hồ sơ 360° của ${row.employeeName}`}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <SideDrawer
        isOpen={Boolean(batchId)}
        onClose={onClose}
        title={header ? `${header.batchCode} — ${header.title}` : 'Chi tiết đợt biến động'}
        subtitle={
          header
            ? `${BATCH_MODE_LABELS[header.mode]} · ${header.legalEntityName} · Hiệu lực ${formatDate(header.effectiveDate)}`
            : undefined
        }
        footer={
          detail && (
            <div className="flex w-full items-center justify-between gap-2">
              <Button variant="outline" size="md" onClick={() => setPrintOpen(true)} title="In QĐ tập thể & Phụ lục" aria-label="In QĐ tập thể & Phụ lục" className="shrink-0">
                <Printer className="h-4 w-4 lg:mr-1.5" /> <span className="hidden lg:inline">In QĐ tập thể & Phụ lục</span>
              </Button>
              <div className="flex shrink-0 items-center gap-2">
                {detail.canCancelAny && (
                  <Can permission="hrm.action.create">
                    <Button
                      variant="outline"
                      size="md"
                      title="Rút lại các quyết định chờ duyệt"
                      aria-label="Rút lại các quyết định chờ duyệt"
                      onClick={() => {
                        setComment('');
                        setBatchModal('cancel');
                      }}
                    >
                      <Undo2 className="h-4 w-4 sm:mr-1.5" /> <span className="hidden sm:inline">Rút lại</span>&nbsp;({header?.pendingCount ?? 0})
                    </Button>
                  </Can>
                )}
                {detail.canApproveAny && (
                  <Can permission="hrm.action.approve">
                    <>
                      <Button
                        variant="danger"
                        size="md"
                        title="Trả lại cả lô"
                        aria-label="Trả lại cả lô"
                        onClick={() => {
                          setComment('');
                          setBatchModal('reject');
                        }}
                      >
                        <XCircle className="h-4 w-4 sm:mr-1.5" /> <span className="hidden sm:inline">Trả lại cả lô</span>
                      </Button>
                      <Button
                        size="md"
                        onClick={() => {
                          setComment('');
                          setBatchModal('approve');
                        }}
                      >
                        <CheckCircle2 className="mr-1.5 h-4 w-4" /> Duyệt<span className="hidden sm:inline">&nbsp;cả lô</span>&nbsp;({header?.pendingCount ?? 0})
                      </Button>
                    </>
                  </Can>
                )}
                <Button variant="outline" size="md" onClick={onClose}>
                  Đóng
                </Button>
              </div>
            </div>
          )
        }
      >
        {isLoading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : isError || !detail ? (
          <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được chi tiết đợt biến động" />
        ) : (
          <div className="space-y-4">
            {/* Tổng quan lô */}
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900/50">
              <div>
                <p className={FIELD_LABEL}>Trạng thái đợt</p>
                <div className="mt-1">
                  {batchStatusInfo && <StatusBadge status={header!.status} label={batchStatusInfo.label} tone={batchStatusInfo.tone} />}
                </div>
              </div>
              <div>
                <p className={FIELD_LABEL}>Số QĐ tập thể</p>
                <p className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {header!.collectiveDecisionNumber || (header!.numberingMode === 'Collective' ? 'Chờ cấp số' : 'Đánh số riêng từng QĐ')}
                </p>
              </div>
              <div>
                <p className={FIELD_LABEL}>Tiến độ áp dụng</p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {header!.appliedCount}/{header!.createdActionCount} đã áp dụng
                  {header!.pendingCount > 0 ? ` · ${header!.pendingCount} chờ duyệt` : ''}
                </p>
              </div>
              <div>
                <p className={FIELD_LABEL}>Biến động quỹ lương</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-blue-700 dark:text-sky-400">
                  {header!.estimatedPayrollDelta != null
                    ? `${header!.estimatedPayrollDelta >= 0 ? '+' : ''}${formatMoney(header!.estimatedPayrollDelta)} ₫/tháng`
                    : '—'}
                </p>
              </div>
            </div>

            {header!.notes && (
              <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <strong>Ghi chú đợt:</strong> {header!.notes}
              </p>
            )}

            {/* Phụ lục danh sách nhân sự */}
            <section aria-label="Phụ lục danh sách quyết định con" className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="flex h-[min(560px,calc(100dvh-300px))] min-h-[280px] flex-col short:h-[calc(100dvh-160px)] short:min-h-[240px]">
                <BaseDataGrid<HrActionBatchItem>
                  compact
                  data={detail.items}
                  columns={itemColumns}
                  keyExtractor={(it) => it.id}
                  gridStorageKey="hrm_action_batch_items"
                  showStt
                  enableToolbar
                  hideToolbarSearch
                  enableFormulaBarToggle={false}
                  toolbarExtraLeft={
                    <h4 className="truncate whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                      Quyết định con ({detail.items.length})
                    </h4>
                  }
                  enableFooter
                  enablePagination={detail.items.length > 25}
                  emptyText="Đợt chưa có quyết định con."
                />
              </div>
            </section>
          </div>
        )}
      </SideDrawer>

      {/* Modal xử lý cả lô */}
      <Modal
        isOpen={Boolean(batchModal)}
        onClose={() => setBatchModal(null)}
        isDirty={Boolean(comment.trim())}
        title={
          batchModal === 'approve'
            ? 'Duyệt & áp dụng cả lô quyết định'
            : batchModal === 'reject'
            ? 'Trả lại cả lô quyết định'
            : 'Rút lại các quyết định đang chờ duyệt'
        }
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="md" onClick={() => setBatchModal(null)}>
              Đóng
            </Button>
            <Button
              size="md"
              variant={batchModal === 'approve' ? 'primary' : 'danger'}
              isLoading={batchDecision.isPending}
              disabled={batchModal === 'reject' && !comment.trim()}
              onClick={async () => {
                if (!batchModal || !batchId) return;
                await batchDecision.mutateAsync({
                  kind: batchModal,
                  batchId,
                  comment: comment.trim() || undefined,
                });
                setBatchModal(null);
                refetch();
              }}
            >
              Xác nhận
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Thao tác sẽ áp dụng cho toàn bộ các quyết định đang ở trạng thái <strong>Chờ duyệt</strong> trong đợt{' '}
            <strong>{header?.batchCode}</strong> mà bạn có thẩm quyền xử lý (hệ thống tự bỏ qua bản ghi do chính bạn lập khi duyệt).
          </p>
          <Textarea
            id="batch-decide-comment"
            label={batchModal === 'reject' ? 'Lý do trả lại *' : 'Ý kiến / Ghi chú'}
            rows={3}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        </div>
      </Modal>

      {/* Modal xử lý lẻ 1 nhân sự trong lô */}
      <Modal
        isOpen={Boolean(itemModal)}
        onClose={() => setItemModal(null)}
        isDirty={Boolean(comment.trim())}
        title={
          itemModal?.kind === 'approve'
            ? 'Duyệt quyết định nhân sự'
            : itemModal?.kind === 'reject'
            ? 'Trả lại quyết định'
            : 'Rút lại quyết định'
        }
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="md" onClick={() => setItemModal(null)}>
              Đóng
            </Button>
            <Button
              size="md"
              variant={itemModal?.kind === 'approve' ? 'primary' : 'danger'}
              isLoading={itemDecision.isPending}
              disabled={itemModal?.kind === 'reject' && !comment.trim()}
              onClick={async () => {
                if (!itemModal) return;
                await itemDecision.mutateAsync({
                  kind: itemModal.kind,
                  id: itemModal.item.id,
                  comment: comment.trim() || undefined,
                  rowVersionBase64: itemModal.item.rowVersionBase64,
                });
                setItemModal(null);
                refetch();
              }}
            >
              Xác nhận
            </Button>
          </div>
        }
      >
        {itemModal && (
          <div className="space-y-3">
            <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
              {itemModal.item.summary}
            </p>
            <Textarea
              id="batch-item-comment"
              label={itemModal.kind === 'reject' ? 'Lý do trả lại *' : 'Ý kiến'}
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>
        )}
      </Modal>

      {detail && printOpen && (
        <CollectiveDecisionPrintModal isOpen={printOpen} onClose={() => setPrintOpen(false)} detail={detail} />
      )}
    </>
  );
};
