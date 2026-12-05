import React, { useState } from 'react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { toastCrmError } from '../hooks';
import { useQueryClient } from '@tanstack/react-query';
import { toSaveRequest, useDeleteSavedView, useSaveSavedView, VIEW_KEYS } from '../viewHooks';
import type { SavedViewDto, SavedViewType } from '../viewTypes';
import { CrmSavedViewsBar } from './CrmSavedViewsBar';
import { SaveViewDialog } from './SaveViewDialog';

interface Props {
  workspaceKey: string;
  views: SavedViewDto[];
  isLoading?: boolean;
  activeView: SavedViewDto | null;
  isDirty: boolean;
  /** ConfigJson + kiểu view của trạng thái hiện tại (để Lưu / Lưu thành view mới). */
  configJson: string;
  viewType: SavedViewType;
  context?: { id: string; label: string } | null;
  defaultLabel: string;
  onApply: (view: SavedViewDto | null) => void;
  onRevert: () => void;
}

/** Thanh saved views + hộp thoại lưu/sửa + xác nhận xoá — dùng chung cho Cơ hội và Lead. */
export const CrmSavedViewsControl: React.FC<Props> = ({ workspaceKey, views, isLoading, activeView, isDirty, configJson, viewType, context, defaultLabel, onApply, onRevert }) => {
  const qc = useQueryClient();
  const save = useSaveSavedView();
  const del = useDeleteSavedView();
  const [dialog, setDialog] = useState<{ mode: 'create' | 'edit'; view: SavedViewDto | null } | null>(null);
  const [deleting, setDeleting] = useState<SavedViewDto | null>(null);

  const quickSave = async (view: SavedViewDto, patch: Parameters<typeof toSaveRequest>[1]) => {
    try {
      const saved = await save.mutateAsync({ id: view.id, payload: toSaveRequest(view, patch) });
      return saved;
    } catch (err) {
      toastCrmError(err, 'Không lưu được view.', qc, VIEW_KEYS.savedViews);
      return null;
    }
  };

  return (
    <>
      <CrmSavedViewsBar
        views={views}
        isLoading={isLoading}
        activeView={activeView}
        isDirty={isDirty}
        defaultLabel={defaultLabel}
        saving={save.isPending}
        onSelect={onApply}
        onSaveCurrent={() => {
          if (!activeView) return;
          void quickSave(activeView, { configJson, viewType }).then((v) => v && onApply(v));
        }}
        onSaveAsNew={() => setDialog({ mode: 'create', view: activeView })}
        onEdit={(v) => setDialog({ mode: 'edit', view: v })}
        onToggleDefault={(v) => void quickSave(v, { isDefault: !v.isDefault })}
        onDelete={setDeleting}
        onRevert={onRevert}
      />
      <SaveViewDialog
        isOpen={Boolean(dialog)}
        onClose={() => setDialog(null)}
        workspaceKey={workspaceKey}
        mode={dialog?.mode ?? 'create'}
        view={dialog?.view ?? null}
        configJson={configJson}
        viewType={viewType}
        context={context}
        onSaved={(v) => {
          // Tạo mới → áp dụng view vừa lưu; sửa tên view đang dùng → giữ nguyên trạng thái lọc.
          if (dialog?.mode === 'create') onApply(v);
        }}
      />
      <ConfirmDialog
        isOpen={Boolean(deleting)}
        title={`Xoá view “${deleting?.name ?? ''}”?`}
        message={
          deleting && deleting.visibility !== 'Private'
            ? 'View đang được chia sẻ — những người khác cũng sẽ không còn thấy view này. Thao tác không hoàn tác được.'
            : 'Thao tác không hoàn tác được. Dữ liệu cơ hội/lead không bị ảnh hưởng.'
        }
        confirmLabel="Xoá view"
        variant="danger"
        loading={del.isPending}
        onClose={() => !del.isPending && setDeleting(null)}
        onConfirm={() => {
          const v = deleting;
          if (!v) return;
          del.mutate(v, {
            onSuccess: () => {
              setDeleting(null);
              if (activeView?.id === v.id) onApply(null);
            },
            onError: () => setDeleting(null),
          });
        }}
      />
    </>
  );
};
