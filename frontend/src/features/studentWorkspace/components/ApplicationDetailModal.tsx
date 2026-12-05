import { formatUtcDateTime } from '@/lib/utils';
import React, { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  GraduationCap,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Clock,
  Upload,
  Download,
  FileText,
  Shield,
  Plus,
  RefreshCw,
  Send,
  Ban,
  RotateCcw,
  Undo2,
  ChevronDown,
} from 'lucide-react';
import {
  useApplicationDetail,
  useVerifyChecklistItem,
  useRejectChecklistItem,
  useResetChecklistItem,
  useUploadDocument,
  useAddChecklistItem,
} from '../hooks/useStudents';
import { studentWorkspaceService } from '../services/studentWorkspaceService';
import type { UpdateApplicationStatusPayload } from '../types';
import {
  Modal,
  Button,
  IconButton,
  Input,
  CustomSelect,
  Textarea,
  Switch,
  StatusBadge,
  EmptyState,
  ConfirmDialog,
  Can,
} from '@/components/common';
import {
  BlockSkeleton,
  MutationErrorBanner,
  QueryErrorState,
  asApiError,
} from '@/components/common/QueryState';
import type { StatusTone } from '@/components/common/StatusBadge';
import { FIELD_LABEL, FORM_GRID } from '@/lib/controlSize';
import { notifyMutationError } from '@/lib/mutationError';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/lib/utils';
import { StudentChecklistPanel } from '@/features/studentChecklist/components/StudentChecklistPanel';
import { VisaCasePanel } from '@/features/admissionVisa/components/VisaCasePanel';

interface ApplicationDetailModalProps {
  applicationId: string;
  onClose: () => void;
}

/** Mã quyền theo StudentApplicationsController / ChecklistsController (Rule 40). */
const PERM = {
  applicationEdit: 'admission.application.edit',
  dossierView: 'admission.dossier.view',
  dossierUpload: 'admission.dossier.upload',
  dossierVerify: 'admission.dossier.verify',
} as const;

/** Backend trả mã này (409/400) khi chuyển trạng thái không nằm trong ma trận cho phép. */
const INVALID_TRANSITION_CODE = 'ADMISSION_INVALID_STATUS_TRANSITION';

const APPLICATION_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  Draft: { label: 'Bản nháp (Draft)', tone: 'neutral' },
  Submitted: { label: 'Đã nộp hồ sơ', tone: 'info' },
  // PO-3: trạng thái hồ sơ du học là kết quả xét tuyển; kết quả visa nằm ở hồ sơ visa (VisaCasePanel).
  UnderReview: { label: 'Đang xét tuyển', tone: 'warning' },
  Accepted: { label: 'Trường chấp thuận', tone: 'success' },
  Rejected: { label: 'Bị từ chối', tone: 'danger' },
  Withdrawn: { label: 'Đã rút hồ sơ', tone: 'neutral' },
};

const ITEM_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  Verified: { label: 'Hợp lệ', tone: 'success' },
  Uploaded: { label: 'Chờ thẩm định', tone: 'info' },
  Rejected: { label: 'Bị từ chối', tone: 'danger' },
  Pending: { label: 'Chờ bổ sung', tone: 'warning' },
};

const CATEGORY_OPTIONS = [
  { value: 'Identity', label: 'Giấy tờ nhân thân & Căn cước' },
  { value: 'Academic', label: 'Học bạ, Bằng cấp & Bảng điểm' },
  { value: 'Financial', label: 'Chứng minh tài chính & Sổ tiết kiệm' },
  { value: 'Medical', label: 'Giấy khám sức khỏe & Y tế' },
  { value: 'Legal', label: 'Lý lịch tư pháp & Giấy tờ pháp lý' },
  { value: 'Other', label: 'Hồ sơ bổ trợ khác' },
];
const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(CATEGORY_OPTIONS.map((o) => [o.value, o.label]));

type TransitionTarget = 'Submitted' | 'UnderReview' | 'Accepted' | 'Rejected' | 'Withdrawn';

/** Nút chuyển trạng thái hiển thị theo trạng thái hiện tại (backend vẫn là nơi kiểm ma trận). */
const NEXT_TRANSITIONS: Record<string, TransitionTarget[]> = {
  Draft: ['Submitted', 'Withdrawn'],
  Submitted: ['UnderReview', 'Withdrawn'],
  UnderReview: ['Accepted', 'Rejected'],
};

const TRANSITION_META: Record<
  TransitionTarget,
  {
    label: string;
    icon: React.ReactNode;
    variant: 'primary' | 'outline' | 'danger';
    className?: string;
    confirm?: { title: string; message: string; confirmLabel: string; variant: 'danger' | 'warning' | 'default' };
  }
> = {
  Submitted: { label: 'Nộp hồ sơ', icon: <Send className="h-3.5 w-3.5" />, variant: 'primary' },
  UnderReview: {
    label: 'Bắt đầu xét tuyển',
    icon: <Clock className="h-3.5 w-3.5" />,
    variant: 'primary',
    className: 'bg-amber-600 text-white hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500',
  },
  Accepted: {
    label: 'Trường chấp thuận',
    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
    variant: 'primary',
    className: 'bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500',
    confirm: {
      title: 'Xác nhận trường chấp thuận hồ sơ?',
      message: 'Hồ sơ sẽ chuyển sang trạng thái kết thúc "Trường chấp thuận" và không thể chuyển tiếp trạng thái khác. Sau đó ghi các lần nộp visa ở mục Hồ sơ visa.',
      confirmLabel: 'Xác nhận chấp thuận',
      variant: 'default',
    },
  },
  Rejected: {
    label: 'Từ chối hồ sơ',
    icon: <Ban className="h-3.5 w-3.5" />,
    variant: 'danger',
    confirm: {
      title: 'Ghi nhận hồ sơ bị từ chối?',
      message: 'Hồ sơ sẽ chuyển sang trạng thái kết thúc "Bị từ chối". Thao tác được ghi nhật ký và không thể hoàn tác trên giao diện.',
      confirmLabel: 'Ghi bị từ chối',
      variant: 'danger',
    },
  },
  Withdrawn: {
    label: 'Rút hồ sơ',
    icon: <Undo2 className="h-3.5 w-3.5" />,
    variant: 'outline',
    confirm: {
      title: 'Rút hồ sơ du học này?',
      message: 'Hồ sơ sẽ chuyển sang "Đã rút hồ sơ" và dừng toàn bộ quy trình thẩm định. Checklist và tài liệu đã nộp vẫn được lưu trữ.',
      confirmLabel: 'Rút hồ sơ',
      variant: 'danger',
    },
  },
};

const EMPTY_NEW_ITEM = { itemCode: '', itemName: '', category: 'Other', isRequired: true, notes: '' };

export const ApplicationDetailModal: React.FC<ApplicationDetailModalProps> = ({ applicationId, onClose }) => {
  const queryClient = useQueryClient();
  const { data: application, isLoading, isError, error, refetch, isFetching } = useApplicationDetail(applicationId);

  const canViewDocs = useAuthStore((s) => s.hasPermission(PERM.dossierView));
  // PO-2 (06/12/2026): checklist cũ gắn từng hồ sơ du học chỉ còn để tra cứu — không tải lên / thẩm định / thêm mục.
  // Giấy tờ được theo dõi ở checklist theo mẫu của học viên (StudentChecklistPanel bên dưới).
  const canUpload = false;
  const canVerify = false;
  const canViewStudentChecklist = useAuthStore((s) => s.hasPermission('student.directory.view'));
  const canManageStudentChecklist = useAuthStore((s) => s.hasPermission('student.directory.manage'));

  const verifyItemMutation = useVerifyChecklistItem(applicationId);
  const rejectItemMutation = useRejectChecklistItem(applicationId);
  const resetItemMutation = useResetChecklistItem(applicationId);
  const uploadDocMutation = useUploadDocument(applicationId);
  const addChecklistItemMutation = useAddChecklistItem(applicationId);

  const invalidateApplication = () => {
    queryClient.invalidateQueries({ queryKey: ['application-detail', applicationId] });
    if (application?.studentPartyId) {
      queryClient.invalidateQueries({ queryKey: ['student-applications', application.studentPartyId] });
    }
  };

  // Chuyển trạng thái: tự xử lý lỗi để hiện đúng thông điệp máy chủ (ma trận chuyển trạng thái / 409) và tải lại.
  const updateStatusMutation = useMutation({
    mutationFn: (payload: UpdateApplicationStatusPayload) =>
      studentWorkspaceService.updateApplicationStatus(applicationId, payload),
    onSuccess: () => {
      invalidateApplication();
      toast.success('Cập nhật trạng thái hồ sơ thành công.');
    },
    onError: (err: unknown) => {
      const e = asApiError(err);
      if (e.code === INVALID_TRANSITION_CODE || e.status === 409 || e.code === 'CONCURRENCY_CONFLICT') {
        toast.error(e.message || 'Không thể chuyển trạng thái hồ sơ ở thời điểm này.', {
          description: `Đã tải lại trạng thái mới nhất của hồ sơ.${e.traceId ? ` Mã tra cứu: ${e.traceId}` : ''}`,
          duration: 8000,
        });
        invalidateApplication();
        return;
      }
      notifyMutationError(err, 'Không chuyển được trạng thái hồ sơ.');
    },
  });

  const [pendingTransition, setPendingTransition] = useState<TransitionTarget | null>(null);
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);

  // Rejection dialog state
  const [rejectingItemId, setRejectingItemId] = useState<string | null>(null);
  const [rejectingItemRowVersion, setRejectingItemRowVersion] = useState<string>('');
  const [rejectionReason, setRejectionReason] = useState('');

  // Add custom item dialog
  const [isAddItemOpen, setIsAddItemOpen] = useState(false);
  const [newItem, setNewItem] = useState(EMPTY_NEW_ITEM);

  // Hidden file inputs
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const hasNestedLayer = Boolean(rejectingItemId || isAddItemOpen || pendingTransition || resetTargetId);

  // Lỗi chuyển trạng thái đã báo bằng toast + tự tải lại → banner chỉ dành cho thao tác checklist.
  const activeMutationError =
    verifyItemMutation.error ||
    rejectItemMutation.error ||
    resetItemMutation.error ||
    uploadDocMutation.error ||
    addChecklistItemMutation.error;

  const resetMutations = () => {
    updateStatusMutation.reset();
    verifyItemMutation.reset();
    rejectItemMutation.reset();
    resetItemMutation.reset();
    uploadDocMutation.reset();
    addChecklistItemMutation.reset();
  };

  const reload = () => {
    resetMutations();
    refetch();
  };

  const runTransition = (target: TransitionTarget) => {
    if (!application) return;
    updateStatusMutation.mutate(
      { status: target, rowVersion: application.rowVersion },
      { onSettled: () => setPendingTransition(null) }
    );
  };

  const requestTransition = (target: TransitionTarget) => {
    if (TRANSITION_META[target].confirm) setPendingTransition(target);
    else runTransition(target);
  };

  const handleVerify = async (itemId: string, rowVersion: string) => {
    try {
      await verifyItemMutation.mutateAsync({
        itemId,
        data: { rowVersion, notes: 'Hồ sơ đã được chuyên viên thẩm định và xác nhận tính hợp lệ.' },
      });
    } catch {
      // Hook đã báo toast; banner hiển thị chi tiết.
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingItemId || !rejectionReason.trim()) return;
    try {
      await rejectItemMutation.mutateAsync({
        itemId: rejectingItemId,
        data: { rejectionReason: rejectionReason.trim(), rowVersion: rejectingItemRowVersion },
      });
      setRejectingItemId(null);
      setRejectionReason('');
    } catch {
      // Giữ hộp thoại mở để người dùng không mất lý do đã nhập.
    }
  };

  const handleConfirmReset = async () => {
    if (!resetTargetId) return;
    try {
      const target = application?.checklistItems.find((c) => c.id === resetTargetId);
      await resetItemMutation.mutateAsync({ itemId: resetTargetId, rowVersion: target?.rowVersion });
    } catch {
      // Hook đã báo toast.
    } finally {
      setResetTargetId(null);
    }
  };

  const handleFileChange = async (itemId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await uploadDocMutation.mutateAsync({ itemId, file });
    } catch {
      // Hook đã báo toast.
    } finally {
      const input = fileInputRefs.current[itemId];
      if (input) input.value = '';
    }
  };

  const handleAddItemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItem.itemCode.trim() || !newItem.itemName.trim()) return;
    try {
      await addChecklistItemMutation.mutateAsync({
        itemCode: newItem.itemCode.trim().toUpperCase(),
        itemName: newItem.itemName.trim(),
        category: newItem.category,
        isRequired: newItem.isRequired,
        notes: newItem.notes.trim() || undefined,
      });
      setIsAddItemOpen(false);
      setNewItem(EMPTY_NEW_ITEM);
    } catch {
      // Giữ biểu mẫu để sửa lại.
    }
  };

  const getStatusBadge = (status: string) => {
    const meta = APPLICATION_STATUS_META[status];
    return <StatusBadge status={status} label={meta?.label ?? status} tone={meta?.tone} size="sm" className="shrink-0" />;
  };

  const getItemStatusBadge = (status: string) => {
    const meta = ITEM_STATUS_META[status] ?? ITEM_STATUS_META.Pending;
    return <StatusBadge status={status} label={meta.label} tone={meta.tone} size="sm" />;
  };

  // Nested dialogs đóng bằng Esc trước; Modal cha bỏ qua yêu cầu đóng khi còn lớp con đang mở.
  const handleRequestClose = () => {
    if (hasNestedLayer) return;
    onClose();
  };

  const title = (
    <div className="flex min-w-0 items-center gap-3">
      <div className="shrink-0 rounded-lg bg-blue-50 p-2 text-blue-700 dark:bg-blue-950/60 dark:text-sky-400">
        <GraduationCap className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate font-mono text-base font-bold text-slate-900 dark:text-slate-50">
            {application?.applicationCode || 'Chi tiết hồ sơ tuyển sinh'}
          </h2>
          {application && getStatusBadge(application.status)}
        </div>
        {application && (
          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
            Học viên:{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">{application.studentName}</span> (
            {application.studentCode}) • Pháp nhân:{' '}
            <span className="font-medium text-slate-700 dark:text-slate-300">{application.legalEntityName}</span>
          </p>
        )}
      </div>
    </div>
  );

  const footer = (
    <div
      className="flex w-full min-w-0 items-center justify-between gap-3"
      title="Hồ sơ tuyển sinh được lưu trữ bảo mật và tuân thủ chính sách Data Scope đa công ty."
    >
      <Button variant="outline" size="md" onClick={onClose} className="ml-auto shrink-0">
        Đóng
      </Button>
    </div>
  );

  const renderBody = () => {
    if (isLoading) return <BlockSkeleton blocks={3} />;
    if (isError) {
      return <QueryErrorState error={error} title="Lỗi tải chi tiết hồ sơ" onRetry={reload} />;
    }
    if (!application) {
      return (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title="Không tìm thấy hồ sơ du học"
          description="Hồ sơ không tồn tại, đã bị xoá hoặc nằm ngoài phạm vi dữ liệu của bạn."
          action={{ label: 'Tải lại', onClick: reload, icon: <RefreshCw className="h-4 w-4" /> }}
        />
      );
    }

    const transitions = NEXT_TRANSITIONS[application.status] ?? [];

    return (
      <div className="space-y-4 short:space-y-3">
        {activeMutationError && (
          <MutationErrorBanner error={activeMutationError} isReloading={isFetching} onReloadLatest={reload} />
        )}

        {/* Tổng quan + thao tác chuyển trạng thái */}
        <section className="flex flex-col items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4 short:p-3 dark:border-slate-800 dark:bg-slate-800/50 lg:flex-row lg:items-center">
          <dl className={cn(FORM_GRID, 'w-full grid-cols-2 sm:grid-cols-3 lg:w-auto')}>
            <div className="min-w-0">
              <dt className={FIELD_LABEL}>Thị trường</dt>
              <dd className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">{application.targetMarket}</dd>
            </div>
            <div className="min-w-0">
              <dt className={FIELD_LABEL}>Kỳ tuyển sinh</dt>
              <dd className="truncate text-sm font-semibold text-slate-800 dark:text-slate-200">{application.intakeTerm}</dd>
            </div>
            <div className="min-w-0">
              <dt className={FIELD_LABEL}>Chương trình</dt>
              <dd className="truncate text-sm font-semibold text-slate-800 dark:text-slate-200" title={application.programName}>
                {application.programName}
              </dd>
            </div>
          </dl>

          {transitions.length > 0 && (
            <Can permission={PERM.applicationEdit}>
              <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto lg:flex-nowrap lg:justify-end">
                {transitions.map((target) => {
                  const meta = TRANSITION_META[target];
                  const busy = updateStatusMutation.isPending && updateStatusMutation.variables?.status === target;
                  return (
                    <Button
                      key={target}
                      size="sm"
                      variant={meta.variant}
                      className={meta.className}
                      disabled={updateStatusMutation.isPending}
                      loading={busy}
                      leftIcon={meta.icon}
                      onClick={() => requestTransition(target)}
                    >
                      {meta.label}
                    </Button>
                  );
                })}
              </div>
            </Can>
          )}
        </section>

        {/* PO-2: một checklist theo mẫu cho mỗi học viên — dùng chung cho mọi hồ sơ du học của học viên. */}
        <section className="space-y-3" aria-label="Checklist hồ sơ học viên">
          {canViewStudentChecklist ? (
            <StudentChecklistPanel partyId={application.studentPartyId} canManage={canManageStudentChecklist} />
          ) : (
            <p className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
              Bạn chưa có quyền xem checklist hồ sơ của học viên (student.directory.view).
            </p>
          )}
        </section>

        {/* PO-3: hồ sơ visa (các lần nộp, tiến trình, kết quả) tách khỏi trạng thái hồ sơ du học. */}
        <section aria-label="Hồ sơ visa">
          <VisaCasePanel applicationId={application.id} applicationStatus={application.status} />
        </section>

        {application.checklistItems.length > 0 && (
        <details className="group rounded-xl border border-slate-200 dark:border-slate-800">
          <summary
            className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300"
            title="Checklist 9 mục cố định tạo trước khi gộp về checklist theo mẫu. Chỉ còn để tra cứu và mở lại file đã nộp."
          >
            <FileText className="h-4 w-4 shrink-0 text-slate-400" />
            <span className="min-w-0 flex-1 truncate">
              Checklist cũ của hồ sơ này (chỉ xem) · {application.checklistItems.length} hạng mục
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
        <div className="space-y-3 border-t border-slate-200 p-4 dark:border-slate-800">
          {application.checklistItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
              <EmptyState
                icon={<FileText className="h-6 w-6" />}
                title="Chưa có hạng mục tài liệu"
                description="Hồ sơ chưa có checklist. Thêm hạng mục tài liệu đặc thù để bắt đầu thu thập giấy tờ."
                action={
                  canUpload
                    ? { label: 'Thêm hạng mục tài liệu', onClick: () => setIsAddItemOpen(true), icon: <Plus className="h-4 w-4" /> }
                    : undefined
                }
              />
            </div>
          ) : (
            CATEGORY_OPTIONS.map(({ value: category, label: categoryLabel }) => {
              const itemsInCategory = application.checklistItems.filter((c) =>
                category === 'Other' ? c.category === 'Other' || !CATEGORY_LABEL[c.category] : c.category === category
              );
              if (itemsInCategory.length === 0) return null;

              return (
                <div key={category} className="space-y-2">
                  <div className="px-1 pt-1 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {categoryLabel}
                  </div>

                  <div className="space-y-2.5">
                    {itemsInCategory.map((item) => (
                      <div
                        key={item.id}
                        className={cn(
                          'rounded-xl border p-4 transition short:p-3',
                          item.status === 'Verified'
                            ? 'border-emerald-200 bg-emerald-50/30 dark:border-emerald-900/60 dark:bg-emerald-950/20'
                            : item.status === 'Rejected'
                              ? 'border-rose-200 bg-rose-50/30 dark:border-rose-900/60 dark:bg-rose-950/20'
                              : item.status === 'Uploaded'
                                ? 'border-blue-200 bg-blue-50/30 dark:border-blue-900/60 dark:bg-blue-950/20'
                                : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                        )}
                      >
                        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                          <div className="min-w-0">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="min-w-0 truncate text-sm font-semibold text-slate-900 dark:text-slate-100" title={item.itemName}>
                                {item.itemName}
                              </span>
                              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                {item.itemCode}
                              </span>
                              {item.isRequired ? (
                                <StatusBadge status="Required" label="Bắt buộc" tone="danger" size="sm" className="shrink-0" />
                              ) : (
                                <StatusBadge status="Optional" label="Tùy chọn" tone="neutral" size="sm" className="shrink-0" />
                              )}
                            </div>

                            {item.notes && <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{item.notes}</div>}

                            {item.status === 'Rejected' && item.rejectionReason && (
                              <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 p-2 text-xs text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300">
                                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                <div>
                                  <strong>Lý do từ chối / yêu cầu sửa đổi:</strong> {item.rejectionReason}
                                </div>
                              </div>
                            )}

                            {item.status === 'Verified' && item.verifiedByName && (
                              <div className="mt-1 flex items-center gap-1 text-[11px] font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                                <Shield className="h-3.5 w-3.5 shrink-0" />
                                Đã thẩm định bởi {item.verifiedByName} lúc{' '}
                                {item.verifiedAtUtc ? formatUtcDateTime(item.verifiedAtUtc) : ''}
                              </div>
                            )}
                          </div>

                          {/* Trạng thái + thao tác hạng mục */}
                          <div className="flex shrink-0 items-center gap-1.5">
                            {getItemStatusBadge(item.status)}

                            {canUpload && (
                              <>
                                <input
                                  type="file"
                                  ref={(el) => {
                                    fileInputRefs.current[item.id] = el;
                                  }}
                                  onChange={(e) => handleFileChange(item.id, e)}
                                  className="hidden"
                                  accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                                />
                                <Button
                                  size="xs"
                                  variant="outline"
                                  disabled={uploadDocMutation.isPending}
                                  loading={uploadDocMutation.isPending && uploadDocMutation.variables?.itemId === item.id}
                                  leftIcon={<Upload className="h-3.5 w-3.5" />}
                                  onClick={() => fileInputRefs.current[item.id]?.click()}
                                  className="border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-800/70 dark:text-sky-300 dark:hover:bg-blue-950/50"
                                  aria-label={`Tải file lên cho ${item.itemName}`}
                                  title="Tải file lên"
                                >
                                  <span className="hidden md:inline">Tải file lên</span>
                                </Button>
                              </>
                            )}

                            {canVerify && ['Uploaded', 'Rejected', 'Pending'].includes(item.status) && (
                              <Button
                                size="xs"
                                variant="outline"
                                disabled={verifyItemMutation.isPending}
                                loading={verifyItemMutation.isPending && verifyItemMutation.variables?.itemId === item.id}
                                leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                                onClick={() => handleVerify(item.id, item.rowVersion)}
                                className="border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800/70 dark:text-emerald-300 dark:hover:bg-emerald-950/50"
                                aria-label={`Thẩm định ${item.itemName}`}
                                title="Thẩm định"
                              >
                                <span className="hidden md:inline">Thẩm định</span>
                              </Button>
                            )}

                            {canVerify && item.status !== 'Rejected' && (
                              <Button
                                size="xs"
                                variant="outline"
                                leftIcon={<XCircle className="h-3.5 w-3.5" />}
                                onClick={() => {
                                  setRejectingItemId(item.id);
                                  setRejectingItemRowVersion(item.rowVersion);
                                  setRejectionReason('');
                                }}
                                className="border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-800/70 dark:text-rose-300 dark:hover:bg-rose-950/50"
                                aria-label={`Từ chối ${item.itemName}`}
                                title="Từ chối"
                              >
                                <span className="hidden md:inline">Từ chối</span>
                              </Button>
                            )}

                            {canUpload && item.status !== 'Pending' && (
                              <IconButton
                                size="xs"
                                variant="ghost"
                                icon={<RotateCcw className="h-3.5 w-3.5" />}
                                label="Đặt lại về Chờ bổ sung"
                                disabled={resetItemMutation.isPending}
                                onClick={() => setResetTargetId(item.id)}
                              />
                            )}
                          </div>
                        </div>

                        {item.documentLinks && item.documentLinks.length > 0 && (
                          <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                              Tệp tin số hóa ({item.documentLinks.length}):
                            </span>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {item.documentLinks.map((doc) => {
                                const fileName = doc.originalFileName || doc.documentTitle;
                                return (
                                  <div
                                    key={doc.id}
                                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-800/60"
                                  >
                                    <div className="flex min-w-0 items-center gap-2 pr-2">
                                      <FileText className="h-4 w-4 shrink-0 text-blue-600 dark:text-sky-400" />
                                      <div className="min-w-0">
                                        <div className="truncate font-semibold text-slate-900 dark:text-slate-100" title={fileName}>
                                          {fileName}
                                        </div>
                                        <div className="flex items-center gap-1.5 font-mono text-[10px] tabular-nums text-slate-400">
                                          <span>{(doc.fileSizeBytes / 1024).toFixed(1)} KB</span>
                                          <span>•</span>
                                          <span title={`SHA256: ${doc.sha256Checksum}`}>
                                            SHA: {doc.sha256Checksum?.substring(0, 8)}...
                                          </span>
                                        </div>
                                      </div>
                                    </div>

                                    {canViewDocs && (
                                      <Button asChild variant="ghost" size="xs" className="shrink-0 text-blue-600 dark:text-sky-400">
                                        <a
                                          href={studentWorkspaceService.getDocumentDownloadUrl(doc.documentId)}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          title="Tải xuống tệp tin scan"
                                          aria-label={`Tải xuống ${fileName}`}
                                        >
                                          <Download className="h-4 w-4" />
                                        </a>
                                      </Button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
        </details>
        )}
      </div>
    );
  };

  const pendingMeta = pendingTransition ? TRANSITION_META[pendingTransition].confirm : undefined;

  return (
    <Modal
      isOpen
      onClose={handleRequestClose}
      title={title}
      size="full"
      contentClassName="p-4 sm:p-5 short:p-3"
      headerActions={
        <IconButton
          size="sm"
          variant="outline"
          icon={<RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin text-blue-600 dark:text-sky-400')} />}
          label="Làm mới dữ liệu"
          disabled={isFetching}
          onClick={reload}
        />
      }
      footer={footer}
    >
      {renderBody()}

      {/* Hộp thoại con đặt trong children của Modal cha để Esc đóng lớp con trước (thứ tự đăng ký listener). */}
      <Modal
        isOpen={!!rejectingItemId}
        onClose={() => setRejectingItemId(null)}
        isDirty={Boolean(rejectionReason.trim())}
        title="Từ chối tài liệu hồ sơ"
        description="Vui lòng cung cấp lý do từ chối để học viên hoặc cán bộ hồ sơ bổ sung lại"
        size="md"
        zIndex="z-[60]"
        portal
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setRejectingItemId(null)}
              disabled={rejectItemMutation.isPending}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant="danger"
              size="md"
              form="reject-item-form"
              isLoading={rejectItemMutation.isPending}
              disabled={!rejectionReason.trim()}
            >
              Xác nhận từ chối
            </Button>
          </>
        }
      >
        <form id="reject-item-form" onSubmit={handleRejectSubmit} className={FORM_GRID}>
          <Textarea
            label="Lý do từ chối / Yêu cầu sửa đổi *"
            required
            rows={3}
            placeholder="VD: Bản scan mờ không rõ số CCCD, hoặc sổ tiết kiệm thiếu xác nhận số dư..."
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
          />
        </form>
      </Modal>

      <Modal
        isOpen={isAddItemOpen}
        onClose={() => setIsAddItemOpen(false)}
        isDirty={Boolean(newItem.itemCode.trim() || newItem.itemName.trim() || newItem.notes.trim())}
        title="Bổ sung hạng mục tài liệu visa"
        description="Thêm yêu cầu tài liệu đặc thù cho kỳ tuyển sinh hoặc thị trường du học này"
        size="lg"
        zIndex="z-[60]"
        portal
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setIsAddItemOpen(false)}
              disabled={addChecklistItemMutation.isPending}
            >
              Hủy
            </Button>
            <Button type="submit" size="md" form="add-item-form" isLoading={addChecklistItemMutation.isPending}>
              Lưu hạng mục
            </Button>
          </>
        }
      >
        <form id="add-item-form" onSubmit={handleAddItemSubmit} className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-2')}>
          <Input
            label="Mã hạng mục *"
            required
            placeholder="VD: JLPT_CERT, MOTIVATION_LETTER"
            value={newItem.itemCode}
            onChange={(e) => setNewItem({ ...newItem, itemCode: e.target.value })}
          />

          <CustomSelect
            label="Phân loại"
            value={newItem.category}
            onChange={(val) => setNewItem({ ...newItem, category: val })}
            options={CATEGORY_OPTIONS}
          />

          <div className="sm:col-span-2">
            <Input
              label="Tên hạng mục tài liệu *"
              required
              placeholder="VD: Chứng chỉ tiếng Hàn TOPIK 2, Thư nguyện vọng..."
              value={newItem.itemName}
              onChange={(e) => setNewItem({ ...newItem, itemName: e.target.value })}
            />
          </div>

          <div className="sm:col-span-2">
            <Input
              label="Ghi chú hướng dẫn"
              placeholder="Yêu cầu công chứng hoặc bản dịch..."
              value={newItem.notes}
              onChange={(e) => setNewItem({ ...newItem, notes: e.target.value })}
            />
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800 sm:col-span-2">
            <label htmlFor="add-item-required" className={cn(FIELD_LABEL, 'mb-0')}>
              Hạng mục bắt buộc phải nộp
            </label>
            <Switch
              id="add-item-required"
              checked={newItem.isRequired}
              onCheckedChange={(checked) => setNewItem({ ...newItem, isRequired: checked })}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={!!pendingTransition}
        title={pendingMeta?.title ?? ''}
        message={pendingMeta?.message}
        confirmLabel={pendingMeta?.confirmLabel}
        cancelLabel="Quay lại"
        variant={pendingMeta?.variant ?? 'default'}
        isLoading={updateStatusMutation.isPending}
        onConfirm={() => pendingTransition && runTransition(pendingTransition)}
        onClose={() => setPendingTransition(null)}
      />

      <ConfirmDialog
        isOpen={!!resetTargetId}
        title="Đặt lại hạng mục về Chờ bổ sung?"
        message="Kết quả thẩm định / từ chối hiện tại của hạng mục sẽ bị xoá và hạng mục quay về trạng thái Chờ bổ sung. Tệp đã tải lên vẫn được giữ lại."
        confirmLabel="Đặt lại"
        cancelLabel="Quay lại"
        variant="warning"
        isLoading={resetItemMutation.isPending}
        onConfirm={handleConfirmReset}
        onClose={() => setResetTargetId(null)}
      />
    </Modal>
  );
};
