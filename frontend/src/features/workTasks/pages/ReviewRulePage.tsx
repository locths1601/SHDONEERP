import React, { useEffect, useState } from 'react';
import { Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { CustomSelect } from '@/components/common/CustomSelect';
import { Input, Textarea } from '@/components/common/Input';
import { useDeleteReviewRule, useReviewRules, useSaveReviewRule } from '../hooks';
import {
  PRIORITY_LABELS,
  REVIEW_MODE_LABELS,
  TARGET_TYPE_LABELS,
  type ReviewRule,
  type SaveReviewRuleRequest,
  type TaskPriority,
} from '../types';
import { EntityPicker, UserPicker, type EntityPickerValue } from '../components/EntityPicker';
import { StatusBadge } from '@/components/common/StatusBadge';

const MODE_OPTIONS = Object.entries(REVIEW_MODE_LABELS).map(([value, label]) => ({ value, label }));
const TARGET_OPTIONS = Object.entries(TARGET_TYPE_LABELS).map(([value, label]) => ({ value, label }));

const RuleFormModal: React.FC<{ rule: ReviewRule | null; isOpen: boolean; onClose: () => void }> = ({ rule, isOpen, onClose }) => {
  const save = useSaveReviewRule();
  const [name, setName] = useState('');
  const [targetType, setTargetType] = useState<ReviewRule['targetType']>('Default');
  const [targetUser, setTargetUser] = useState<EntityPickerValue | null>(null);
  const [targetOrg, setTargetOrg] = useState<EntityPickerValue | null>(null);
  const [legalEntity, setLegalEntity] = useState<EntityPickerValue | null>(null);
  const [reviewMode, setReviewMode] = useState<ReviewRule['reviewMode']>('None');
  const [reviewer, setReviewer] = useState<EntityPickerValue | null>(null);
  const [approvalMode, setApprovalMode] = useState<ReviewRule['approvalMode']>('None');
  const [approver, setApprover] = useState<EntityPickerValue | null>(null);
  const [minPriority, setMinPriority] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setName(rule?.name ?? '');
    setTargetType(rule?.targetType ?? 'Default');
    setTargetUser(rule?.targetUserId ? { id: rule.targetUserId, name: rule.targetUserName ?? '' } : null);
    setTargetOrg(rule?.targetOrgUnitId ? { id: rule.targetOrgUnitId, name: rule.targetOrgUnitName ?? '' } : null);
    setLegalEntity(rule?.legalEntityId ? { id: rule.legalEntityId, name: rule.legalEntityName ?? '' } : null);
    setReviewMode(rule?.reviewMode ?? 'None');
    setReviewer(rule?.reviewerUserId ? { id: rule.reviewerUserId, name: rule.reviewerName ?? '' } : null);
    setApprovalMode(rule?.approvalMode ?? 'None');
    setApprover(rule?.approverUserId ? { id: rule.approverUserId, name: rule.approverName ?? '' } : null);
    setMinPriority(rule?.minPriority ?? '');
    setIsActive(rule?.isActive ?? true);
    setNote(rule?.note ?? '');
  }, [isOpen, rule]);

  const valid =
    name.trim() &&
    (targetType !== 'User' || targetUser) &&
    (targetType !== 'OrgUnit' || targetOrg) &&
    (reviewMode !== 'SpecificUser' || reviewer) &&
    (approvalMode !== 'SpecificUser' || approver);

  const submit = async () => {
    const payload: SaveReviewRuleRequest = {
      name: name.trim(),
      targetType,
      targetUserId: targetType === 'User' ? targetUser?.id ?? null : null,
      targetOrgUnitId: targetType === 'OrgUnit' ? targetOrg?.id ?? null : null,
      legalEntityId: legalEntity?.id ?? null,
      reviewMode,
      reviewerUserId: reviewMode === 'SpecificUser' ? reviewer?.id ?? null : null,
      approvalMode,
      approverUserId: approvalMode === 'SpecificUser' ? approver?.id ?? null : null,
      minPriority: (minPriority || null) as TaskPriority | null,
      isActive,
      note: note.trim() || null,
      rowVersion: rule?.rowVersion ?? null,
    };
    try {
      await save.mutateAsync({ id: rule?.id, payload });
      onClose();
    } catch {
      // toast trong hook
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={rule ? 'Sửa quy tắc rà soát / phê duyệt' : 'Thêm quy tắc rà soát / phê duyệt'}
      description="Áp dụng khi tạo công việc mới. Thứ tự ưu tiên: Nhân viên → Phòng ban → Mặc định."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button loading={save.isPending} disabled={!valid} onClick={submit}>Lưu</Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Input label="Tên quy tắc *" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="Ví dụ: Phòng Hồ sơ — trưởng phòng rà soát" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <CustomSelect label="Áp dụng cho" options={TARGET_OPTIONS} value={targetType} onChange={(v) => setTargetType(v as ReviewRule['targetType'])} />
          {targetType === 'User' && <UserPicker label="Nhân viên *" value={targetUser} onChange={setTargetUser} />}
          {targetType === 'OrgUnit' && <EntityPicker entityType="ORG_UNIT" label="Phòng ban *" value={targetOrg} onChange={setTargetOrg} placeholder="Tìm phòng ban…" />}
          {targetType === 'Default' && <EntityPicker entityType="LEGAL_ENTITY" label="Pháp nhân (để trống = toàn hệ thống)" value={legalEntity} onChange={setLegalEntity} placeholder="Tìm pháp nhân…" />}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-2">
            <CustomSelect label="Người rà soát" options={MODE_OPTIONS} value={reviewMode} onChange={(v) => setReviewMode(v as ReviewRule['reviewMode'])} />
            {reviewMode === 'SpecificUser' && <UserPicker value={reviewer} onChange={setReviewer} />}
          </div>
          <div className="space-y-2">
            <CustomSelect label="Người phê duyệt kết quả" options={MODE_OPTIONS} value={approvalMode} onChange={(v) => setApprovalMode(v as ReviewRule['approvalMode'])} />
            {approvalMode === 'SpecificUser' && <UserPicker value={approver} onChange={setApprover} />}
          </div>
          <CustomSelect
            label="Chỉ áp cho công việc ưu tiên từ"
            placeholder="Mọi mức ưu tiên"
            options={[{ value: '', label: 'Mọi mức ưu tiên' }, ...(Object.keys(PRIORITY_LABELS) as TaskPriority[]).map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))]}
            value={minPriority}
            onChange={setMinPriority}
          />
          <label className="inline-flex items-center gap-2 text-sm self-end pb-2">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Đang hiệu lực
          </label>
        </div>
        <Textarea label="Ghi chú" rows={2} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
        <p className="text-xs text-slate-500">
          "Quản lý trực tiếp" lấy từ hồ sơ nhân sự (HRM). Người được giải ra trùng người thực hiện sẽ tự động bỏ qua bước đó.
        </p>
      </div>
    </Modal>
  );
};

/** Cấu hình người rà soát & người phê duyệt kết quả công việc. */
export const ReviewRulePage: React.FC = () => {
  const [search, setSearch] = useState('');
  const { data = [], isLoading, isError, error, refetch } = useReviewRules(search.trim() || undefined);
  const remove = useDeleteReviewRule();
  const [editing, setEditing] = useState<ReviewRule | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [toDelete, setToDelete] = useState<ReviewRule | null>(null);

  const who = (mode: string, name?: string | null) => (mode === 'SpecificUser' ? name : REVIEW_MODE_LABELS[mode]);

  const columns: Column<ReviewRule>[] = [
    { key: 'name', header: 'Quy tắc', minWidth: '220px', stickyLeft: true, render: (r) => <span className="font-medium truncate block">{r.name}</span> },
    {
      key: 'target',
      header: 'Áp dụng cho',
      width: '240px',
      render: (r) => (
        <div className="min-w-0">
          <Badge size="sm" variant={r.targetType === 'User' ? 'info' : r.targetType === 'OrgUnit' ? 'warning' : 'secondary'}>{TARGET_TYPE_LABELS[r.targetType]}</Badge>
          <div className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
            {r.targetType === 'User' ? r.targetUserName : r.targetType === 'OrgUnit' ? r.targetOrgUnitName : r.legalEntityName ?? 'Toàn hệ thống'}
          </div>
        </div>
      ),
    },
    { key: 'review', header: 'Rà soát', width: '180px', render: (r) => <span className="truncate block">{who(r.reviewMode, r.reviewerName)}</span> },
    { key: 'approve', header: 'Phê duyệt', width: '180px', render: (r) => <span className="truncate block">{who(r.approvalMode, r.approverName)}</span> },
    { key: 'priority', header: 'Ưu tiên từ', width: '120px', render: (r) => (r.minPriority ? PRIORITY_LABELS[r.minPriority] : 'Mọi mức') },
    { key: 'active', header: 'Trạng thái', width: '110px', render: (r) => <StatusBadge status={r.isActive ? 'Active' : 'Inactive'} label={r.isActive ? 'Hiệu lực' : 'Tắt'} size="sm" /> },
    {
      key: 'actions',
      header: '',
      width: '90px',
      stickyRight: true,
      render: (r) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button size="xs" variant="ghost" icon={Pencil} aria-label="Sửa" title="Sửa" onClick={() => { setEditing(r); setFormOpen(true); }} />
          <Button size="xs" variant="ghost" icon={Trash2} aria-label="Xoá" title="Xoá" onClick={() => setToDelete(r)} />
        </div>
      ),
    },
  ];

  return (
    <PageContainer
      compact
      title="Cấu hình rà soát & phê duyệt"
      subtitle="Ai rà soát, ai phê duyệt kết quả công việc — theo nhân viên, phòng ban hoặc mặc định"
      breadcrumbs={[{ label: 'Công việc' }, { label: 'Cấu hình rà soát' }]}
      actions={
        <Button icon={Plus} onClick={() => { setEditing(null); setFormOpen(true); }}>
          <span className="hidden sm:inline">Thêm quy tắc</span>
        </Button>
      }
    >
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Tìm quy tắc, nhân viên, phòng ban…"
        aria-label="Tìm quy tắc"
        className="w-56 sm:w-72 h-[30px] short:h-[26px] px-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px]"
      />
      {isError ? (
        <div className="rounded-lg border border-red-200 dark:border-red-900 p-6 text-center space-y-2">
          <p className="text-sm text-red-600">{(error as any)?.status === 403 ? 'Bạn không có quyền cấu hình module công việc.' : (error as any)?.message || 'Không tải được cấu hình.'}</p>
          <Button size="sm" variant="outline" onClick={() => refetch()}>Thử lại</Button>
        </div>
      ) : (
        <DataGrid<ReviewRule>
          density="compact"
          columns={columns}
          data={data}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          onRowClick={(r) => { setEditing(r); setFormOpen(true); }}
          emptyIcon={<ShieldCheck className="w-5 h-5" />}
          emptyTitle="Chưa có quy tắc rà soát / phê duyệt"
          emptyDescription="Khi chưa có quy tắc, công việc hoàn thành ngay khi nộp kết quả. Thêm quy tắc mặc định để yêu cầu quản lý trực tiếp phê duyệt."
          emptyAction={<Button size="sm" icon={ShieldCheck} onClick={() => { setEditing(null); setFormOpen(true); }}>Thêm quy tắc</Button>}
        />
      )}
      <RuleFormModal rule={editing} isOpen={formOpen} onClose={() => setFormOpen(false)} />
      <ConfirmDialog
        isOpen={Boolean(toDelete)}
        onClose={() => setToDelete(null)}
        title="Xoá quy tắc?"
        description={`"${toDelete?.name ?? ''}" sẽ không áp cho công việc tạo mới. Công việc đã tạo giữ nguyên người rà soát / phê duyệt.`}
        variant="danger"
        confirmLabel="Xoá quy tắc"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!toDelete) return;
          try {
            await remove.mutateAsync({ id: toDelete.id, rowVersion: toDelete.rowVersion });
            setToDelete(null);
          } catch {
            // toast trong hook
          }
        }}
      />
    </PageContainer>
  );
};
