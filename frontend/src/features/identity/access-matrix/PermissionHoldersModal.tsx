import React from 'react';
import { Modal, StatusBadge } from '@/components/common';
import type { MatrixPermission } from './api';
import { usePermissionHolders } from './api';
import { SCOPE_LABEL } from './matrixModel';

/** Ai đang có một mã quyền (qua nhóm nào, phạm vi nào) — kể cả Quản trị viên. */
export const PermissionHoldersModal: React.FC<{ permission: MatrixPermission | null; onClose: () => void }> = ({ permission, onClose }) => {
  const { data, isLoading, isError, error } = usePermissionHolders(permission?.permissionId ?? null);
  return (
    <Modal isOpen={Boolean(permission)} onClose={onClose} size="lg" title={permission ? `Ai đang có: ${permission.name}` : ''}
      description={permission?.code}>
      {isLoading ? (
        <p className="py-6 text-center text-sm text-slate-500">Đang tải…</p>
      ) : isError ? (
        <p className="py-6 text-center text-sm text-rose-600">{(error as Error | null)?.message || 'Không tải được danh sách.'}</p>
      ) : !data || data.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">Chưa ai có quyền này.</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.map((h, i) => (
            <li key={`${h.userId}-${i}`} className="flex min-w-0 items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <span className="block truncate font-medium text-slate-800 dark:text-slate-100">{h.fullName}</span>
                <span className="block truncate text-xs text-slate-500">
                  {h.username} · {h.groupName}{h.scopeType ? ` · ${SCOPE_LABEL[h.scopeType] ?? h.scopeType}` : ''}{h.scopeName ? `: ${h.scopeName}` : ''}
                </span>
              </div>
              {!h.isActive && <StatusBadge status="Locked" label="Đã khóa" tone="danger" size="sm" />}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
};
