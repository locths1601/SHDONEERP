import React from 'react';
import { ShieldCheck, Users, Shield, Edit2 } from 'lucide-react';
import { Button, SideDrawer, Badge, StatusBadge } from '@/components/common';
import { Can } from '../../../components/common/AuthGuards';
import { useUserGroupDetail, useUserGroupMembers, useUserGroupPermissions } from '../hooks/useUserGroups';

interface UserGroupDetailDrawerProps {
  groupId: string;
  onClose: () => void;
  onEdit?: () => void;
}

export const UserGroupDetailDrawer: React.FC<UserGroupDetailDrawerProps> = ({
  groupId,
  onClose,
  onEdit,
}) => {
  const { data: group, isLoading } = useUserGroupDetail(groupId);
  const { data: members } = useUserGroupMembers(groupId);
  const { data: permissions } = useUserGroupPermissions(groupId);

  return (
    <SideDrawer
      isOpen={true}
      onClose={onClose}
      title={group ? group.name : 'Chi tiết nhóm người dùng'}
      subtitle={group ? `Mã định danh: ${group.code}` : undefined}
      icon={<ShieldCheck className="w-4 h-4 text-indigo-600" />}
      headerActions={
        onEdit && (
          <Can permission="identity.group.update">
            <Button
              size="sm"
              variant="outline"
              onClick={onEdit}
              className="flex items-center gap-1.5"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>Chỉnh sửa</span>
            </Button>
          </Can>
        )
      }
      footer={
        <div className="flex items-center justify-end">
          <Button variant="ghost" onClick={onClose}>
            Đóng
          </Button>
        </div>
      }
    >
      {isLoading ? (
        <div className="py-12 text-center text-xs text-slate-400">Đang tải thông tin nhóm...</div>
      ) : !group ? (
        <div className="py-12 text-center text-xs text-slate-400">Không tìm thấy thông tin nhóm.</div>
      ) : (
        <div className="space-y-6">
          {/* Thông tin cơ bản */}
          <div className="grid grid-cols-2 gap-4 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700/80">
            <div>
              <span className="text-xs text-slate-500 block mb-0.5">Phạm vi gán dữ liệu</span>
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">{group.scopeType}</span>
            </div>
            <div>
              <span className="text-xs text-slate-500 block mb-0.5">Trạng thái</span>
              <StatusBadge status={group.isActive ? 'Active' : 'Inactive'} />
            </div>
            <div className="col-span-2">
              <span className="text-xs text-slate-500 block mb-0.5">Mô tả chức năng</span>
              <p className="text-xs text-slate-700 dark:text-slate-300">{group.description || 'Chưa có mô tả'}</p>
            </div>
          </div>

          {/* Thành viên hiện tại */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 font-semibold text-sm text-slate-900 dark:text-slate-100">
                <Users className="h-4 w-4 text-slate-600 dark:text-slate-400" />
                <span>Thành viên trong nhóm ({members?.length || 0})</span>
              </div>
            </div>
            <div className="max-h-56 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
              {members && members.length > 0 ? (
                members.map((m) => (
                  <div key={m.membershipId} className="p-3 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{m.fullName}</p>
                      <p className="text-[11px] text-slate-500">@{m.username} • {m.email}</p>
                    </div>
                    <span className="text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2 py-0.5 rounded">
                      {m.branchName || m.businessUnitName || m.legalEntityName || 'Toàn cầu'}
                    </span>
                  </div>
                ))
              ) : (
                <div className="p-4 text-center text-xs text-slate-400">Chưa có thành viên nào trong nhóm.</div>
              )}
            </div>
          </div>

          {/* Quyền trực tiếp được cấp */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 font-semibold text-sm text-slate-900 dark:text-slate-100">
                <Shield className="h-4 w-4 text-emerald-600" />
                <span>Quyền trực tiếp được cấp ({permissions?.length || 0})</span>
              </div>
            </div>
            <div className="max-h-56 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
              {permissions && permissions.length > 0 ? (
                permissions.map((p) => (
                  <div key={p.permissionId} className="p-3 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                          {p.permissionCode}
                        </span>
                        <span className="text-xs font-medium text-slate-800 dark:text-slate-200">{p.permissionName}</span>
                      </div>
                    </div>
                    <Badge variant="neutral" size="sm">
                      {p.module}
                    </Badge>
                  </div>
                ))
              ) : (
                <div className="p-4 text-center text-xs text-slate-400">Chưa được cấp quyền hạn nào.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </SideDrawer>
  );
};

export default UserGroupDetailDrawer;
