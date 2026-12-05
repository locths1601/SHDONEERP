import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, UserCheck } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { Textarea } from '@/components/common/Input';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { useAssignableUsers, useAssignLead, useLeadAction, useLostReasons } from '../hooks';
import { LEAD_ACTION_META, getLeadStatusMeta } from '../crmHelpers';
import type { CrmLeadAvailableActionDto, CrmLeadDetailDto, CrmLeadUserAction } from '../types';

const isConcurrency = (err: unknown) => (err as { code?: string } | null)?.code === 'CONCURRENCY_CONFLICT';

// ------------------------------------------------------------------ giao lead

interface AssignProps {
  isOpen: boolean;
  onClose: () => void;
  lead: CrmLeadDetailDto;
  onReload: () => Promise<unknown>;
}

export const AssignLeadDialog: React.FC<AssignProps> = ({ isOpen, onClose, lead, onReload }) => {
  const assign = useAssignLead();
  const [userId, setUserId] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);
  const { data: users = [], isLoading, isError } = useAssignableUsers(lead.scopeBusinessUnitId, lead.scopeBranchId, isOpen);

  useEffect(() => {
    if (isOpen) {
      setUserId('');
      setReason('');
      setError(null);
      setConflict(null);
    }
  }, [isOpen]);

  const options: SelectOption[] = useMemo(
    () =>
      users.map((u) => ({
        value: u.userId,
        label: u.fullName,
        sublabel: u.userId === lead.assignedToUserId ? 'Đang phụ trách' : u.email ?? undefined,
        disabled: u.userId === lead.assignedToUserId,
      })),
    [users, lead.assignedToUserId]
  );

  const reassign = Boolean(lead.assignedToUserId);

  const submit = async () => {
    if (!userId) {
      setError('Chọn tư vấn viên nhận lead');
      return;
    }
    if (reassign && reason.trim().length === 0) {
      setError('Nhập lý do chuyển giao lead');
      return;
    }
    setConflict(null);
    try {
      await assign.mutateAsync({ id: lead.id, payload: { assignToUserId: userId, reason: reason.trim() || null, rowVersion: lead.rowVersion ?? null } });
      onClose();
    } catch (err) {
      if (isConcurrency(err)) setConflict(err);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      title={reassign ? 'Chuyển giao lead' : 'Giao lead'}
      description={`${lead.leadCode} · ${lead.fullName}`}
      isDirty={Boolean(userId || reason) && !assign.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Huỷ
          </Button>
          <Button icon={UserCheck} loading={assign.isPending} onClick={submit}>
            {reassign ? 'Chuyển giao' : 'Giao lead'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <MutationErrorBanner
          error={conflict}
          isReloading={reloading}
          onReloadLatest={async () => {
            setReloading(true);
            try {
              await onReload();
              setConflict(null);
            } finally {
              setReloading(false);
            }
          }}
        />
        {reassign && (
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Đang phụ trách: <span className="font-medium text-slate-800 dark:text-slate-200">{lead.assignedToName ?? '—'}</span>
          </p>
        )}
        <CustomSelect
          label="Tư vấn viên nhận lead"
          required
          options={options}
          value={userId || null}
          onChange={(v) => {
            setUserId(v);
            setError(null);
          }}
          searchable
          disabled={isLoading}
          placeholder={isLoading ? 'Đang tải danh sách…' : 'Chọn tư vấn viên'}
          error={error && !userId ? error : undefined}
          helperText={
            isError
              ? 'Không tải được danh sách tư vấn viên.'
              : !isLoading && options.length === 0
                ? 'Không có tư vấn viên nào trong phạm vi đơn vị / cơ sở của lead.'
                : 'Chỉ hiện người có quyền nhận lead trong phạm vi đơn vị / cơ sở của lead.'
          }
        />
        <Textarea
          label={reassign ? 'Lý do chuyển giao *' : 'Ghi chú (tuỳ chọn)'}
          rows={3}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setError(null);
          }}
          placeholder={reassign ? 'Ví dụ: tư vấn viên nghỉ phép, chuyển đúng chuyên môn thị trường…' : ''}
          error={error && userId ? error : undefined}
        />
      </div>
    </Modal>
  );
};

// ------------------------------------------------------------------ hành động vòng đời

interface ActionProps {
  lead: CrmLeadDetailDto;
  action: CrmLeadAvailableActionDto | null;
  onClose: () => void;
  onReload: () => Promise<unknown>;
}

/**
 * Xác nhận hành động vòng đời (QUALIFY/DISQUALIFY/MARK_LOST/RECYCLE). Ghi chú / lý do mất bắt buộc theo
 * cờ requiresComment / requiresLostReason của backend; hành động tiêu cực dùng nút đỏ.
 */
export const LeadActionDialog: React.FC<ActionProps> = ({ lead, action, onClose, onReload }) => {
  const run = useLeadAction();
  const code = (action?.action?.toUpperCase() ?? 'QUALIFY') as CrmLeadUserAction;
  const meta = LEAD_ACTION_META[code];
  const needsReason = Boolean(action?.requiresLostReason);
  const needsComment = Boolean(action?.requiresComment);
  const { data: reasons = [], isLoading: reasonsLoading } = useLostReasons(Boolean(action) && needsReason);
  const [comment, setComment] = useState('');
  const [lostReasonId, setLostReasonId] = useState('');
  const [errors, setErrors] = useState<{ comment?: string; reason?: string }>({});
  const [conflict, setConflict] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    setComment('');
    setLostReasonId('');
    setErrors({});
    setConflict(null);
  }, [action]);

  const reasonOptions: SelectOption[] = useMemo(
    () => reasons.map((r) => ({ value: r.id, label: r.reasonText, sublabel: r.category || r.code, group: r.category || undefined })),
    [reasons]
  );

  if (!action) return null;
  const destructive = code === 'MARK_LOST' || code === 'DISQUALIFY';
  const toLabel = getLeadStatusMeta(action.toState).label;

  const submit = async () => {
    const next: typeof errors = {};
    if (needsComment && comment.trim().length === 0) next.comment = 'Nhập ghi chú cho thao tác này';
    if (needsReason && !lostReasonId) next.reason = 'Chọn lý do';
    setErrors(next);
    if (next.comment || next.reason) return;
    setConflict(null);
    try {
      await run.mutateAsync({
        id: lead.id,
        payload: { action: code, comment: comment.trim() || null, lostReasonId: lostReasonId || null, rowVersion: lead.rowVersion ?? null },
      });
      onClose();
    } catch (err) {
      if (isConcurrency(err)) setConflict(err);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="md"
      title={meta?.label ?? action.action}
      description={`${lead.leadCode} · ${lead.fullName}`}
      isDirty={Boolean(comment || lostReasonId) && !run.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Huỷ
          </Button>
          <Button variant={destructive ? 'danger' : 'primary'} loading={run.isPending} onClick={submit}>
            {meta?.label ?? 'Xác nhận'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <MutationErrorBanner
          error={conflict}
          isReloading={reloading}
          onReloadLatest={async () => {
            setReloading(true);
            try {
              await onReload();
              setConflict(null);
            } finally {
              setReloading(false);
            }
          }}
        />
        <div
          className={
            'flex gap-2 rounded-md border p-3 text-xs ' +
            (destructive
              ? 'border-rose-200 bg-rose-50/80 text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200'
              : 'border-sky-200 bg-sky-50/80 text-sky-800 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-200')
          }
        >
          {destructive && <AlertTriangle className="w-4 h-4 shrink-0" />}
          <p>
            {meta?.confirm} Trạng thái lead sẽ chuyển sang <strong>{toLabel}</strong>.
          </p>
        </div>
        {needsReason && (
          <CustomSelect
            label="Lý do"
            required
            options={reasonOptions}
            value={lostReasonId || null}
            onChange={(v) => {
              setLostReasonId(v);
              setErrors((e) => ({ ...e, reason: undefined }));
            }}
            searchable
            disabled={reasonsLoading}
            placeholder={reasonsLoading ? 'Đang tải…' : 'Chọn lý do'}
            error={errors.reason}
            helperText={!reasonsLoading && reasonOptions.length === 0 ? 'Chưa cấu hình danh mục lý do mất lead.' : undefined}
          />
        )}
        <Textarea
          label={needsComment ? 'Ghi chú *' : 'Ghi chú (tuỳ chọn)'}
          rows={3}
          value={comment}
          onChange={(e) => {
            setComment(e.target.value);
            setErrors((x) => ({ ...x, comment: undefined }));
          }}
          placeholder="Mô tả ngắn căn cứ quyết định — hiển thị trong lịch sử lead"
          error={errors.comment}
        />
      </div>
    </Modal>
  );
};
