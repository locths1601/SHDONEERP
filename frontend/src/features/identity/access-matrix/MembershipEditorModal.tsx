import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, CustomSelect, Modal } from '@/components/common';
import { useAssignGroupMember, useRemoveGroupMember } from '@/features/identity/hooks/useUserGroups';
import { useLegalEntityLookup } from '@/features/organization/hooks/useLegalEntities';
import { useBusinessUnits } from '@/features/organization/hooks/useBusinessUnits';
import { useBranchLookup } from '@/features/organization/hooks/useBranches';
import { type MatrixGroup, type MatrixMembership, type MembershipRow } from './api';
import { SCOPE_LABEL } from './matrixModel';

export const scopeText = (m: MatrixMembership) =>
  m.scopeType === 'Global' ? SCOPE_LABEL.Global : m.scopeBranchName ?? m.scopeBusinessUnitName ?? m.scopeLegalEntityName ?? SCOPE_LABEL[m.scopeType] ?? m.scopeType;

interface Option { id: string | number; code?: string; name: string }
const toOptions = (items: Option[] | undefined) => (items ?? []).map((x) => ({ value: String(x.id), label: x.code ? `${x.code} — ${x.name}` : x.name }));

/** Thêm / gỡ membership của một người trong một nhóm, chọn phạm vi đúng loại phạm vi của nhóm. */
export const MembershipEditorModal: React.FC<{ user: MembershipRow | null; group: MatrixGroup | null; canEdit: boolean; onClose: () => void }> = ({ user, group, canEdit, onClose }) => {
  const qc = useQueryClient();
  const assign = useAssignGroupMember();
  const remove = useRemoveGroupMember();
  const [le, setLe] = useState('');
  const [bu, setBu] = useState('');
  const [br, setBr] = useState('');
  const { data: legalEntities } = useLegalEntityLookup();
  const { data: buData } = useBusinessUnits(le ? { legalEntityId: le, pageSize: 100 } : { pageSize: 100 });
  const { data: branches } = useBranchLookup(le || undefined, bu || undefined);
  const open = Boolean(user && group);
  const memberships = user && group ? user.memberships.filter((m) => m.userGroupId === group.id) : [];
  const scopeType = group?.scopeType ?? 'Global';
  const missing = scopeType === 'LegalEntity' ? !le : scopeType === 'BusinessUnit' ? !bu : scopeType === 'Branch' ? !br : false;
  // Chỉ làm mới tab phạm vi — không tải lại ma trận quyền (tránh đụng các ô tick chưa lưu)
  const refresh = () => qc.invalidateQueries({ queryKey: ['access-matrix', 'memberships'] });
  const close = () => { setLe(''); setBu(''); setBr(''); onClose(); };

  const add = async () => {
    if (!user || !group) return;
    try {
      await assign.mutateAsync({ id: group.id, request: { userId: user.userId, scopeLegalEntityId: le || null, scopeBusinessUnitId: bu || null, scopeBranchId: br || null } });
      setLe(''); setBu(''); setBr('');
      refresh();
    } catch { /* toast đã hiện */ }
  };

  return (
    <Modal isOpen={open} onClose={close} size="md" title={user && group ? `${user.fullName} · ${group.name}` : ''}
      description={group ? `Phạm vi của nhóm: ${SCOPE_LABEL[scopeType] ?? scopeType}` : undefined}>
      <div className="space-y-4">
        {memberships.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 p-3 text-center text-sm text-slate-500 dark:border-slate-700">Chưa thuộc nhóm này.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
            {memberships.map((m) => (
              <li key={m.membershipId} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 truncate">{scopeText(m)}</span>
                {canEdit && (
                  <Button variant="ghost" size="sm" aria-label={`Gỡ phạm vi ${scopeText(m)}`} isLoading={remove.isPending}
                    onClick={async () => { try { await remove.mutateAsync({ id: group!.id, membershipId: m.membershipId }); refresh(); } catch { /* toast */ } }}>
                    <Trash2 className="h-4 w-4 text-rose-600" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        {canEdit && (scopeType !== 'Global' || memberships.length === 0) && (
          <section className="space-y-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">Thêm vào nhóm</h4>
            {scopeType !== 'Global' && (
              <CustomSelect label="Pháp nhân" required value={le} onChange={(v) => { setLe(v || ''); setBu(''); setBr(''); }}
                options={toOptions(legalEntities as Option[] | undefined)} placeholder="Chọn pháp nhân" />
            )}
            {(scopeType === 'BusinessUnit' || scopeType === 'Branch') && (
              <CustomSelect label="Đơn vị" required={scopeType === 'BusinessUnit'} value={bu} onChange={(v) => { setBu(v || ''); setBr(''); }}
                options={toOptions((buData as { items?: Option[] } | undefined)?.items)} placeholder="Chọn đơn vị" />
            )}
            {scopeType === 'Branch' && (
              <CustomSelect label="Chi nhánh" required value={br} onChange={(v) => setBr(v || '')}
                options={toOptions(branches as Option[] | undefined)} placeholder="Chọn chi nhánh" />
            )}
            <div className="flex justify-end">
              <Button size="sm" className="gap-1" disabled={missing} isLoading={assign.isPending} onClick={add}><Plus className="h-4 w-4" /> Thêm</Button>
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
};
