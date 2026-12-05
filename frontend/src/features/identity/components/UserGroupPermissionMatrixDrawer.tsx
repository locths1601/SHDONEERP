import React, { useEffect, useState } from 'react';
import { Shield, CheckSquare, Square, Save, Filter } from 'lucide-react';
import { Button, SideDrawer, SearchInput, CustomSelect } from '@/components/common';
import { PermissionItem } from '../types/userGroup';
import {
  useAllPermissions,
  useUserGroupPermissions,
  useUpdateGroupPermissions,
} from '../hooks/useUserGroups';

interface UserGroupPermissionMatrixDrawerProps {
  groupId: string;
  groupName: string;
  onClose: () => void;
}

export const UserGroupPermissionMatrixDrawer: React.FC<UserGroupPermissionMatrixDrawerProps> = ({
  groupId,
  groupName,
  onClose,
}) => {
  const { data: allPermissions, isLoading: isLoadingAll } = useAllPermissions();
  const { data: grantedPermissions, isLoading: isLoadingGranted } = useUserGroupPermissions(groupId);
  const updateMutation = useUpdateGroupPermissions();

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedModule, setSelectedModule] = useState<string>('ALL');

  useEffect(() => {
    if (grantedPermissions) {
      setSelectedIds(new Set(grantedPermissions.map((p) => p.permissionId)));
    }
  }, [grantedPermissions]);

  const handleToggle = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleModule = (modulePermissions: PermissionItem[], selectAll: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      modulePermissions.forEach((p) => {
        if (selectAll) {
          next.add(p.id);
        } else {
          next.delete(p.id);
        }
      });
      return next;
    });
  };

  const handleSave = async () => {
    await updateMutation.mutateAsync({
      id: groupId,
      request: {
        permissionIds: Array.from(selectedIds),
      },
    });
    onClose();
  };

  // Lọc permissions
  const filteredPermissions = (allPermissions || []).filter((p) => {
    const matchSearch =
      searchTerm === '' ||
      p.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.description && p.description.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchModule = selectedModule === 'ALL' || p.module === selectedModule;
    return matchSearch && matchModule;
  });

  // Gom nhóm theo module
  const groupedByModule = filteredPermissions.reduce<Record<string, PermissionItem[]>>((acc, p) => {
    const mod = p.module || 'Other';
    if (!acc[mod]) acc[mod] = [];
    acc[mod].push(p);
    return acc;
  }, {});

  const rawModules = Array.from(new Set((allPermissions || []).map((p) => p.module)));
  const moduleOptions = [
    { value: 'ALL', label: `Tất cả Phân hệ (${rawModules.length})` },
    ...rawModules.map((m) => ({ value: m, label: m })),
  ];

  const isLoading = isLoadingAll || isLoadingGranted;

  return (
    <SideDrawer
      isOpen={true}
      onClose={onClose}
      title="Ma trận Cấp quyền trực tiếp"
      subtitle={`Cấp quyền cho nhóm: ${groupName} • Đã chọn: ${selectedIds.size} quyền hạn`}
      icon={<Shield className="w-4 h-4 text-emerald-600" />}
      footer={
        <div className="w-full flex items-center justify-between">
          <Button variant="ghost" onClick={onClose} disabled={updateMutation.isPending}>
            Hủy bỏ
          </Button>
          <Button
            variant="primary"
            onClick={handleSave}
            isLoading={updateMutation.isPending}
            className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700"
          >
            <Save className="h-4 w-4" />
            <span>Lưu ma trận quyền ({selectedIds.size})</span>
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Toolbar lọc */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/80">
          <SearchInput
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Tìm theo mã quyền, tên quyền..."
          />
          <CustomSelect
            value={selectedModule}
            onChange={(val) => setSelectedModule(val || 'ALL')}
            options={moduleOptions}
            size="sm"
            icon={<Filter className="h-3.5 w-3.5 text-slate-400" />}
          />
        </div>

        {/* Danh sách Ma trận theo Modules */}
        <div className="space-y-4">
          {isLoading ? (
            <div className="text-center py-12 text-xs text-slate-400">Đang tải danh mục quyền hạn...</div>
          ) : Object.keys(groupedByModule).length > 0 ? (
            Object.entries(groupedByModule).map(([moduleName, perms]) => {
              const allSelected = perms.every((p) => selectedIds.has(p.id));

              return (
                <div key={moduleName} className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 shadow-xs">
                  {/* Module header */}
                  <div className="bg-slate-50 dark:bg-slate-800/80 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                        {moduleName}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        ({perms.filter((p) => selectedIds.has(p.id)).length}/{perms.length})
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleModule(perms, !allSelected)}
                      className="text-xs text-indigo-600 dark:text-sky-400 hover:underline font-medium flex items-center gap-1 cursor-pointer"
                    >
                      {allSelected ? (
                        <>
                          <Square className="h-3.5 w-3.5" />
                          <span>Bỏ chọn module</span>
                        </>
                      ) : (
                        <>
                          <CheckSquare className="h-3.5 w-3.5" />
                          <span>Chọn tất cả module</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Quyền trong module */}
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {perms.map((p) => {
                      const isChecked = selectedIds.has(p.id);
                      return (
                        <label
                          key={p.id}
                          className={`p-3 flex items-start gap-3 cursor-pointer transition-colors ${
                            isChecked ? 'bg-emerald-50/50 dark:bg-emerald-950/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggle(p.id)}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                          />
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                                {p.code}
                              </span>
                              <span className="text-xs font-medium text-slate-800 dark:text-slate-200">{p.name}</span>
                            </div>
                            {p.description && (
                              <p className="text-[11px] text-slate-500 mt-0.5">{p.description}</p>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-center py-12 text-xs text-slate-400">Không tìm thấy quyền nào phù hợp.</div>
          )}
        </div>
      </div>
    </SideDrawer>
  );
};

export default UserGroupPermissionMatrixDrawer;
