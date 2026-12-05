import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileSignature,
  Layers,
  Pencil,
  RotateCcw,
  Undo2,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Button,
  Can,
  Modal,
  SideDrawer,
  StatusBadge,
  Textarea,
} from '@/components/common';
import { QueryErrorState } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { employeeProfilePath } from '@/features/hrm-profile/api';
import { formatUtcDateTime } from '@/lib/utils';
import {
  formatDate,
  formatMoney,
  STATUS_LABELS,
  SYSTEM_ACTION_LABELS,
  useEmployeeTimeline,
  useHrActionDecision,
  type HrActionChanges,
  type TimelineItem,
  type WorkHistoryItem,
  type WorkSnapshot,
} from '../api';

interface Props {
  item: WorkHistoryItem | null;
  onClose: () => void;
  onRecordNew?: (employeeId: string) => void;
  onCorrectAction?: (employeeId: string, timelineItem: TimelineItem) => void;
  onOpenBatch?: (batchId: string) => void;
}

const VALIDITY_BADGE: Record<WorkHistoryItem['validityStatus'], { label: string; tone: 'success' | 'info' | 'neutral' }> = {
  Active: { label: 'Đang hiệu lực', tone: 'success' },
  Upcoming: { label: 'Sắp áp dụng', tone: 'info' },
  Ended: { label: 'Đã kết thúc', tone: 'neutral' },
};

const parseJson = <T,>(json?: string | null): T | null => {
  if (!json) return null;
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
};

const InfoCell: React.FC<{ label: string; value?: React.ReactNode; mono?: boolean }> = ({ label, value, mono }) => (
  <div className="min-w-0">
    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</p>
    <div className={`mt-0.5 text-sm text-slate-900 dark:text-slate-100 ${mono ? 'font-mono tabular-nums' : ''}`}>
      {value || <span className="text-slate-400">—</span>}
    </div>
  </div>
);

/**
 * Ngăn kéo xem chi tiết một dòng Quá trình công tác (WorkAssignment + HrAction liên kết):
 * - Chi tiết phân công (Đơn vị, Khối, Cơ sở, Chức vụ, Chức danh, Cấp bậc, Quản lý, Hiệu lực, Thời gian giữ)
 * - Chi tiết Quyết định nhân sự, đối chiếu Trước → Sau (nếu có HrAction) & link tới Đợt hàng loạt
 * - Thao tác trực tiếp: Duyệt / Trả lại / Rút lại / Hủy / Đính chính / Ghi nhận mới / Mở Hồ sơ 360°
 */
export const WorkHistoryDetailDrawer: React.FC<Props> = ({
  item,
  onClose,
  onRecordNew,
  onCorrectAction,
  onOpenBatch,
}) => {
  const navigate = useNavigate();
  const {
    data: timeline = [],
    isError: timelineIsError,
    error: timelineError,
    refetch: refetchTimeline,
  } = useEmployeeTimeline(item?.employeeId, Boolean(item));
  const decide = useHrActionDecision(item?.employeeId);

  const [decisionDialog, setDecisionDialog] = useState<'approve' | 'reject' | 'cancel' | null>(null);
  const [comment, setComment] = useState('');

  const linkedAction = useMemo<TimelineItem | undefined>(() => {
    if (!item?.hrActionId) return undefined;
    return timeline.find((t) => t.kind === 'Action' && t.id === item.hrActionId);
  }, [timeline, item]);

  const beforeSnap = useMemo(() => parseJson<WorkSnapshot>(linkedAction?.beforeJson), [linkedAction]);
  const payloadChanges = useMemo(() => parseJson<HrActionChanges>(linkedAction?.payloadJson), [linkedAction]);

  const validity = item ? VALIDITY_BADGE[item.validityStatus] : undefined;
  const actionStatus = linkedAction ? STATUS_LABELS[linkedAction.status] : undefined;

  const durationText = useMemo(() => {
    if (!item) return '—';
    const d = item.durationDays;
    if (d <= 1) return '1 ngày';
    const years = Math.floor(d / 365);
    const months = Math.floor((d % 365) / 30);
    const days = (d % 365) % 30;
    if (years === 0 && months === 0) return `${d.toLocaleString('vi-VN')} ngày`;
    const parts: string[] = [];
    if (years > 0) parts.push(`${years} năm`);
    if (months > 0) parts.push(`${months} tháng`);
    if (days > 0) parts.push(`${days} ngày`);
    return `${parts.join(' ')} (${d.toLocaleString('vi-VN')} ngày)`;
  }, [item]);

  return (
    <>
      <SideDrawer
        isOpen={Boolean(item)}
        onClose={onClose}
        title={item ? `Chi tiết quá trình công tác — ${item.employeeName}` : 'Chi tiết quá trình công tác'}
        subtitle={
          item
            ? `${item.employeeCode} · ${item.isPrimary ? 'Vị trí chính' : 'Kiêm nhiệm'} · Hiệu lực từ ${formatDate(item.effectiveFrom)}`
            : undefined
        }
        footer={
          item && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {linkedAction?.canApprove && (
                  <Can permission="hrm.action.approve">
                    <>
                      <Button
                        size="md"
                        onClick={() => {
                          setComment('');
                          setDecisionDialog('approve');
                        }}
                      >
                        <CheckCircle2 className="mr-1.5 h-4 w-4" /> Duyệt
                      </Button>
                      <Button
                        size="md"
                        variant="outline"
                        onClick={() => {
                          setComment('');
                          setDecisionDialog('reject');
                        }}
                      >
                        <XCircle className="mr-1.5 h-4 w-4" /> Trả lại
                      </Button>
                    </>
                  </Can>
                )}
                {linkedAction?.canCancel && (
                  <Button
                    size="md"
                    variant="outline"
                    onClick={() => {
                      setComment('');
                      setDecisionDialog('cancel');
                    }}
                  >
                    {linkedAction.status === 'Submitted' ? (
                      <>
                        <Undo2 className="mr-1.5 h-4 w-4" /> Rút lại
                      </>
                    ) : (
                      <>
                        <RotateCcw className="mr-1.5 h-4 w-4" /> Hủy thay đổi
                      </>
                    )}
                  </Button>
                )}
                {linkedAction?.canCorrect && onCorrectAction && (
                  <Can permission="hrm.action.correct">
                    <Button
                      size="md"
                      variant="outline"
                      onClick={() => {
                        onClose();
                        onCorrectAction(item.employeeId, linkedAction);
                      }}
                    >
                      <Pencil className="mr-1.5 h-4 w-4" /> Đính chính
                    </Button>
                  </Can>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onRecordNew && item.employeeStatus !== 'Resigned' && (
                  <Can permission="hrm.action.create">
                    <Button
                      size="md"
                      variant="outline"
                      onClick={() => {
                        onClose();
                        onRecordNew(item.employeeId);
                      }}
                    >
                      Ghi nhận biến động mới
                    </Button>
                  </Can>
                )}
                <Button
                  size="md"
                  variant="secondary"
                  onClick={() => navigate(`${employeeProfilePath(item.employeeId)}?tab=work`)}
                >
                  <ExternalLink className="mr-1.5 h-4 w-4" /> Mở Hồ sơ 360°
                </Button>
                <Button size="md" variant="outline" onClick={onClose}>
                  Đóng
                </Button>
              </div>
            </div>
          )
        }
      >
        {item && (
          <div className="space-y-4">
            {/* 1. Banner nhân sự & trạng thái hiệu lực */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
              <div className="min-w-0 space-y-1">
                <EmployeeNameTag
                  employeeId={item.employeeId}
                  name={item.employeeName}
                  code={item.employeeCode}
                  to={`${employeeProfilePath(item.employeeId)}?tab=work`}
                  nameClassName="text-base font-semibold"
                />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {item.legalEntityName} ({item.legalEntityCode})
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  status={item.isPrimary ? 'Primary' : 'Concurrent'}
                  label={item.isPrimary ? 'Vị trí chính' : 'Kiêm nhiệm'}
                  tone={item.isPrimary ? 'info' : 'purple'}
                  size="sm"
                />
                {validity && <StatusBadge status={item.validityStatus} label={validity.label} tone={validity.tone} />}
                {item.hasPendingAction && (
                  <StatusBadge status="Pending" label="Đang có QĐ chờ duyệt" tone="warning" size="sm" />
                )}
              </div>
            </div>

            {/* 2. Thông tin phân công công tác */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                <Briefcase className="h-4 w-4 text-blue-600 dark:text-sky-400" />
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                  Thông tin vị trí & đơn vị công tác
                </h4>
              </div>

              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                <InfoCell label="Đơn vị / Phòng ban" value={item.orgUnitName} />
                <InfoCell label="Khối kinh doanh (BU)" value={item.businessUnitName} />
                <InfoCell label="Nơi làm việc / Cơ sở" value={item.branchName} />
                <InfoCell label="Chức vụ" value={item.positionTitle} />
                <InfoCell label="Chức danh (Job)" value={item.jobName} />
                <InfoCell label="Ngạch / Cấp bậc" value={item.gradeName} />
                <InfoCell
                  label="Quản lý trực tiếp"
                  value={
                    item.reportingManagerEmployeeId && item.reportingManagerName ? (
                      <EmployeeNameTag
                        employeeId={item.reportingManagerEmployeeId}
                        name={item.reportingManagerName}
                        code={item.reportingManagerCode ?? ''}
                        to={`${employeeProfilePath(item.reportingManagerEmployeeId)}?tab=work`}
                      />
                    ) : null
                  }
                />
                <InfoCell
                  label="Khoảng thời gian hiệu lực"
                  mono
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      {formatDate(item.effectiveFrom)} → {item.effectiveTo ? formatDate(item.effectiveTo) : 'Hiện tại'}
                    </span>
                  }
                />
                <InfoCell label="Thời gian giữ vị trí" mono value={durationText} />
              </div>

              {item.changeReason && (
                <div className="mt-3 border-t border-slate-100 pt-2.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  <strong>Lý do phân công:</strong> {item.changeReason}
                </div>
              )}
            </div>

            {/* 3. Quyết định nhân sự & Đợt hàng loạt */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <FileSignature className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                    Quyết định nhân sự & Truy vết biến động
                  </h4>
                </div>
                {actionStatus && (
                  <StatusBadge status={linkedAction!.status} label={actionStatus.label} tone={actionStatus.variant} size="sm" />
                )}
              </div>

              {timelineIsError && item.hrActionId && (
                <QueryErrorState
                  compact
                  error={timelineError}
                  onRetry={() => refetchTimeline()}
                  title="Không tải được trạng thái quyết định"
                  className="mb-3 rounded-lg border border-slate-200 dark:border-slate-800"
                />
              )}
              {item.hrActionId || item.decisionTypeName || item.hrActionSummary ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                    <InfoCell
                      label="Loại quyết định"
                      value={item.decisionTypeName || (item.systemAction ? SYSTEM_ACTION_LABELS[item.systemAction] : null)}
                    />
                    <InfoCell
                      label="Số quyết định"
                      mono
                      value={
                        item.decisionNumber ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span>{item.decisionNumber}</span>
                            {item.isCollectiveNumber && (
                              <Badge variant="info" size="sm">
                                Tập thể
                              </Badge>
                            )}
                          </span>
                        ) : null
                      }
                    />
                    <InfoCell
                      label="Đợt biến động hàng loạt"
                      value={
                        item.batchId && item.batchCode ? (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenBatch?.(item.batchId!);
                            }}
                            className="inline-flex items-center gap-1 font-medium text-violet-700 hover:underline dark:text-violet-400 cursor-pointer"
                          >
                            <Layers className="h-3.5 w-3.5" />
                            <span>
                              {item.batchCode}
                              {item.batchTitle ? ` · ${item.batchTitle}` : ''}
                            </span>
                          </button>
                        ) : null
                      }
                    />
                  </div>

                  {(linkedAction?.summary || item.hrActionSummary) && (
                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
                      {linkedAction?.summary || item.hrActionSummary}
                    </div>
                  )}

                  {/* So sánh Trước -> Sau từ BeforeJson & PayloadJson */}
                  {(beforeSnap || payloadChanges) && (
                    <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="grid grid-cols-3 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                        <span>Hạng mục</span>
                        <span>Trước thay đổi</span>
                        <span>Sau thay đổi</span>
                      </div>
                      <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                        <div className="grid grid-cols-3 items-center px-3 py-2">
                          <span className="font-medium text-slate-600 dark:text-slate-300">Đơn vị</span>
                          <span className="text-slate-500">{beforeSnap?.orgUnitName || '—'}</span>
                          <span className="inline-flex items-center gap-1 font-medium text-slate-900 dark:text-slate-100">
                            <ArrowRight className="h-3 w-3 text-blue-500" />
                            {item.orgUnitName || '—'}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 items-center px-3 py-2">
                          <span className="font-medium text-slate-600 dark:text-slate-300">Chức vụ</span>
                          <span className="text-slate-500">{beforeSnap?.positionName || '—'}</span>
                          <span className="inline-flex items-center gap-1 font-medium text-slate-900 dark:text-slate-100">
                            <ArrowRight className="h-3 w-3 text-blue-500" />
                            {item.positionTitle || '—'}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 items-center px-3 py-2">
                          <span className="font-medium text-slate-600 dark:text-slate-300">Ngạch / Bậc</span>
                          <span className="text-slate-500">{beforeSnap?.gradeName || '—'}</span>
                          <span className="inline-flex items-center gap-1 font-medium text-slate-900 dark:text-slate-100">
                            <ArrowRight className="h-3 w-3 text-blue-500" />
                            {item.gradeName || '—'}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 items-center px-3 py-2">
                          <span className="font-medium text-slate-600 dark:text-slate-300">Quản lý trực tiếp</span>
                          <span className="text-slate-500">{beforeSnap?.managerName || '—'}</span>
                          <span className="inline-flex items-center gap-1 font-medium text-slate-900 dark:text-slate-100">
                            <ArrowRight className="h-3 w-3 text-blue-500" />
                            {item.reportingManagerName || '—'}
                          </span>
                        </div>
                        {(beforeSnap?.baseSalary != null || payloadChanges?.compensation) && (
                          <div className="grid grid-cols-3 items-center px-3 py-2">
                            <span className="font-medium text-slate-600 dark:text-slate-300">Lương cơ bản</span>
                            <span className="font-mono tabular-nums text-slate-500">
                              {beforeSnap?.baseSalary != null ? `${formatMoney(beforeSnap.baseSalary)} ₫` : '—'}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono font-medium tabular-nums text-blue-700 dark:text-sky-400">
                              <ArrowRight className="h-3 w-3 text-blue-500" />
                              {payloadChanges?.compensation?.baseSalary != null
                                ? `${formatMoney(payloadChanges.compensation.baseSalary)} ₫`
                                : beforeSnap?.baseSalary != null
                                ? `${formatMoney(beforeSnap.baseSalary)} ₫ (Giữ nguyên)`
                                : '—'}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {linkedAction && (
                    <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <p>
                        Lập bởi <strong className="text-slate-700 dark:text-slate-200">{linkedAction.createdByName || 'Hệ thống'}</strong> ·{' '}
                        <span className="tabular-nums">{formatUtcDateTime(linkedAction.createdAtUtc)}</span>
                        {linkedAction.decidedByName && (
                          <>
                            {' '}
                            · {linkedAction.status === 'Rejected' ? 'Trả lại' : 'Duyệt'} bởi{' '}
                            <strong className="text-slate-700 dark:text-slate-200">{linkedAction.decidedByName}</strong>
                            {linkedAction.decidedAtUtc ? ` (${formatUtcDateTime(linkedAction.decidedAtUtc)})` : ''}
                          </>
                        )}
                      </p>
                      {linkedAction.decisionComment && <p>Ý kiến duyệt: "{linkedAction.decisionComment}"</p>}
                      {linkedAction.notes && <p>Ghi chú: {linkedAction.notes}</p>}
                      {linkedAction.cancelReason && <p className="text-rose-600 dark:text-rose-400">Lý do hủy: {linkedAction.cancelReason}</p>}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-start gap-2.5 rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <span>
                    Phân công này được tạo lúc tiếp nhận hồ sơ ban đầu hoặc từ dữ liệu trước khi áp dụng quy trình Quyết định nhân sự.
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </SideDrawer>

      {/* Modal xử lý Quyết định ngay trong Drawer chi tiết */}
      <Modal
        isOpen={Boolean(decisionDialog)}
        onClose={() => setDecisionDialog(null)}
        isDirty={Boolean(comment.trim())}
        title={
          decisionDialog === 'approve'
            ? 'Duyệt và áp dụng quyết định'
            : decisionDialog === 'reject'
            ? 'Trả lại quyết định'
            : linkedAction?.status === 'Submitted'
            ? 'Rút lại quyết định'
            : 'Hủy thay đổi đã áp dụng'
        }
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="md" onClick={() => setDecisionDialog(null)}>
              Đóng
            </Button>
            <Button
              size="md"
              variant={decisionDialog === 'approve' ? 'primary' : 'danger'}
              isLoading={decide.isPending}
              disabled={decisionDialog === 'reject' && !comment.trim()}
              onClick={async () => {
                if (!decisionDialog || !linkedAction) return;
                await decide.mutateAsync({
                  kind: decisionDialog,
                  id: linkedAction.id,
                  comment: comment.trim() || undefined,
                  rowVersionBase64: linkedAction.rowVersionBase64,
                });
                setDecisionDialog(null);
              }}
            >
              Xác nhận
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {linkedAction?.summary && (
            <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
              {linkedAction.summary}
            </p>
          )}
          <Textarea
            id="wh-detail-decision-comment"
            label={decisionDialog === 'reject' ? 'Lý do trả lại *' : 'Ý kiến / Lý do'}
            rows={3}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        </div>
      </Modal>
    </>
  );
};
