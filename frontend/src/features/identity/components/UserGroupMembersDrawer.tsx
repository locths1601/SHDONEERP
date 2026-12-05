import React, { useState } from 'react';
import { Users, UserPlus, Trash2, Building, Layers, MapPin, Globe } from 'lucide-react';
import { Button, SideDrawer, CustomSelect, ConfirmDialog } from '@/components/common';
import { UserPicker } from '../accounts/pickers';
import type { UserLookupItem } from '../accounts/api';
import { ScopeType } from '../types/userGroup';
import { useUserGroupMembers, useAssignGroupMember, useRemoveGroupMember } from '../hooks/useUserGroups';
import { useLegalEntityLookup } from '../../organization/hooks/useLegalEntities';
import { useBusinessUnits } from '../../organization/hooks/useBusinessUnits';
import { useBranchLookup } from '../../organization/hooks/useBranches';

interface UserGroupMembersDrawerProps {
  groupId: string;
  groupName: string;
  groupScopeType: ScopeType;
  onClose: () => void;
}

export const UserGroupMembersDrawer: React.FC<UserGroupMembersDrawerProps> = ({
  groupId,
  groupName,
  groupScopeType,
  onClose,
}) => {
  const { data: members, isLoading } = useUserGroupMembers(groupId);
  const assignMutation = useAssignGroupMember();
  const removeMutation = useRemoveGroupMember();

  // State thêm thành viên
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserLookupItem | null>(null);
  const [selectedLegalEntityId, setSelectedLegalEntityId] = useState('');
  const [selectedBusinessUnitId, setSelectedBusinessUnitId] = useState('');
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [formError, setFormError] = useState('');

  // Xóa thành viên
  const [deletingMembership, setDeletingMembership] = useState<{ id: string; fullName: string } | null>(null);

  // Dữ liệu lookup cho Scope Assignment
  const { data: legalEntities } = useLegalEntityLookup();
  const { data: buData } = useBusinessUnits(
    selectedLegalEntityId ? { legalEntityId: selectedLegalEntityId, pageSize: 100 } : { pageSize: 100 }
  );
  const { data: branches } = useBranchLookup(
    selectedLegalEntityId || undefined,
    selectedBusinessUnitId || undefined
  );

  const legalEntityOptions = (legalEntities || []).map((le: any) => ({
    value: String(le.id),
    label: `${le.code} — ${le.name}`,
  }));

  const buOptions = (buData?.items || []).map((bu: any) => ({
    value: String(bu.id),
    label: `${bu.code} — ${bu.name}`,
  }));

  const branchOptions = (branches || []).map((br: any) => ({
    value: String(br.id),
    label: `${br.code} — ${br.name}`,
  }));

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!selectedUser) {
      setFormError('Vui lòng chọn người dùng');
      return;
    }

    // Validate Scope tương ứng với nhóm
    if (groupScopeType === 'LegalEntity' && !selectedLegalEntityId) {
      setFormError('Nhóm yêu cầu phân bổ theo Pháp nhân. Vui lòng chọn Pháp nhân.');
      return;
    }
    if (groupScopeType === 'BusinessUnit' && !selectedBusinessUnitId) {
      setFormError('Nhóm yêu cầu phân bổ theo Khối Đào tạo (BU). Vui lòng chọn Khối BU.');
      return;
    }
    if (groupScopeType === 'Branch' && !selectedBranchId) {
      setFormError('Nhóm yêu cầu phân bổ theo Cơ sở / Campus. Vui lòng chọn Cơ sở.');
      return;
    }

    await assignMutation.mutateAsync({
      id: groupId,
      request: {
        userId: selectedUser.id,
        scopeLegalEntityId: selectedLegalEntityId || null,
        scopeBusinessUnitId: selectedBusinessUnitId || null,
        scopeBranchId: selectedBranchId || null,
      },
    });

    // Reset form
    setSelectedUser(null);
    setSelectedLegalEntityId('');
    setSelectedBusinessUnitId('');
    setSelectedBranchId('');
    setShowAddForm(false);
  };

  return (
    <SideDrawer
      isOpen={true}
      onClose={onClose}
      title="Quản lý Thành viên Nhóm"
      subtitle={`Nhóm: ${groupName} • Phạm vi: ${groupScopeType}`}
      icon={<Users className="w-4 h-4" />}
      footer={
        <div className="flex items-center justify-end">
          <Button variant="ghost" onClick={onClose}>
            Đóng
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Nút bật/tắt form thêm */}
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Danh sách thành viên ({members?.length || 0})
          </span>
          <Button
            size="sm"
            variant={showAddForm ? 'secondary' : 'primary'}
            onClick={() => setShowAddForm(!showAddForm)}
            className="flex items-center gap-1.5"
          >
            <UserPlus className="h-4 w-4" />
            <span>{showAddForm ? 'Đóng form thêm' : 'Thêm thành viên mới'}</span>
          </Button>
        </div>

        {/* Form thêm thành viên */}
        {showAddForm && (
          <form
            onSubmit={handleAssign}
            className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/80 space-y-3.5"
          >
            <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
              Thêm người dùng vào nhóm
            </h4>

            {formError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                {formError}
              </div>
            )}

            <UserPicker value={selectedUser} onChange={setSelectedUser} label="Người dùng" id="group-member-user" />

            {/* Scope selectors */}
            <div className="space-y-3 pt-1 border-t border-slate-200/80 dark:border-slate-700/80">
              {groupScopeType === 'Global' && (
                <div className="flex items-center gap-2 text-xs text-purple-700 bg-purple-50 p-2.5 rounded-lg border border-purple-200">
                  <Globe className="h-4 w-4 shrink-0" />
                  <span>Nhóm có phạm vi Toàn cầu: Thành viên sẽ có quyền hạn trên tất cả các pháp nhân và cơ sở.</span>
                </div>
              )}

              {(groupScopeType === 'LegalEntity' || groupScopeType === 'BusinessUnit' || groupScopeType === 'Branch') && (
                <CustomSelect
                  label="Pháp nhân (Legal Entity)"
                  required
                  value={selectedLegalEntityId}
                  onChange={(val) => {
                    setSelectedLegalEntityId(val || '');
                    setSelectedBusinessUnitId('');
                    setSelectedBranchId('');
                  }}
                  options={legalEntityOptions}
                  placeholder="-- Chọn Pháp nhân --"
                  icon={<Building className="h-3.5 w-3.5 text-blue-600" />}
                />
              )}

              {(groupScopeType === 'BusinessUnit' || groupScopeType === 'Branch') && (
                <CustomSelect
                  label="Khối Đào tạo / BU"
                  required
                  value={selectedBusinessUnitId}
                  onChange={(val) => {
                    setSelectedBusinessUnitId(val || '');
                    setSelectedBranchId('');
                  }}
                  disabled={!selectedLegalEntityId}
                  options={buOptions}
                  placeholder="-- Chọn Khối Đào tạo --"
                  icon={<Layers className="h-3.5 w-3.5 text-emerald-600" />}
                />
              )}

              {groupScopeType === 'Branch' && (
                <CustomSelect
                  label="Cơ sở / Campus trực thuộc"
                  required
                  value={selectedBranchId}
                  onChange={(val) => setSelectedBranchId(val || '')}
                  disabled={!selectedBusinessUnitId}
                  options={branchOptions}
                  placeholder="-- Chọn Cơ sở / Campus --"
                  icon={<MapPin className="h-3.5 w-3.5 text-amber-600" />}
                />
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button size="sm" variant="ghost" type="button" onClick={() => setShowAddForm(false)}>
                Hủy
              </Button>
              <Button size="sm" variant="primary" type="submit" isLoading={assignMutation.isPending}>
                Thêm vào nhóm
              </Button>
            </div>
          </form>
        )}

        {/* Bảng danh sách thành viên hiện có */}
        {isLoading ? (
          <div className="text-center py-8 text-xs text-slate-400">Đang tải danh sách thành viên...</div>
        ) : members && members.length > 0 ? (
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
            {members.map((m) => (
              <div key={m.membershipId} className="p-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                      title={[m.email, m.phoneNumber].filter(Boolean).join(' • ') || undefined}
                    >
                      {m.fullName}
                    </span>
                    <span className="text-xs font-mono text-slate-500">@{m.username}</span>
                    {!m.isUserActive && (
                      <span className="text-[10px] bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded">Tài khoản khóa</span>
                    )}
                  </div>

                  {/* Scope gán */}
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 pt-1">
                    <span className="font-medium text-slate-500">Scope:</span>
                    {m.branchName ? (
                      <span className="bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded font-medium">
                        Campus: {m.branchName} ({m.businessUnitName} - {m.legalEntityCode})
                      </span>
                    ) : m.businessUnitName ? (
                      <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.5 rounded font-medium">
                        Khối BU: {m.businessUnitName} ({m.legalEntityCode})
                      </span>
                    ) : m.legalEntityName ? (
                      <span className="bg-blue-50 text-blue-800 border border-blue-200 px-1.5 py-0.5 rounded font-medium">
                        Pháp nhân: {m.legalEntityName}
                      </span>
                    ) : (
                      <span className="bg-purple-50 text-purple-800 border border-purple-200 px-1.5 py-0.5 rounded font-medium">
                        Toàn cầu (Global)
                      </span>
                    )}
                  </div>
                </div>

                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDeletingMembership({ id: m.membershipId, fullName: m.fullName })}
                  className="text-rose-500 hover:text-rose-700 hover:bg-rose-50"
                  title="Loại thành viên khỏi nhóm"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-12 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-slate-400 text-xs">
            Chưa có thành viên nào trong nhóm này. Hãy bấm &quot;Thêm thành viên mới&quot; để gán quyền.
          </div>
        )}
      </div>

      {/* Xác nhận xóa thành viên */}
      <ConfirmDialog
        isOpen={Boolean(deletingMembership)}
        title="Loại thành viên khỏi nhóm"
        message={`Bạn có chắc chắn muốn loại "${deletingMembership?.fullName}" khỏi nhóm "${groupName}"? Quyền truy cập gắn với nhóm này sẽ bị thu hồi ngay lập tức.`}
        confirmLabel="Xác nhận loại"
        variant="danger"
        isLoading={removeMutation.isPending}
        onConfirm={async () => {
          if (deletingMembership) {
            await removeMutation.mutateAsync({ id: groupId, membershipId: deletingMembership.id });
            setDeletingMembership(null);
          }
        }}
        onClose={() => setDeletingMembership(null)}
      />
    </SideDrawer>
  );
};

export default UserGroupMembersDrawer;
