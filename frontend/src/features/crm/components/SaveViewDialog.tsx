import React, { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { CustomSelect } from '@/components/common/CustomSelect';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { Switch } from '@/components/ui/switch';
import { FIELD_HELP } from '@/lib/controlSize';
import { useHasPermission } from '@/hooks/usePermission';
import { allowedVisibilities, VISIBILITY_LABELS } from '../viewHelpers';
import { toSaveRequest, useSaveSavedView, VIEW_KEYS } from '../viewHooks';
import { CRM_VIEW_PERMISSIONS, type SavedViewDto, type SavedViewType, type SavedViewVisibility } from '../viewTypes';
import { BranchSelect, BusinessUnitSelect } from './CrmUi';

const NAME_MAX = 100;

interface Props {
  isOpen: boolean;
  onClose: () => void;
  workspaceKey: string;
  /** Tạo mới (lưu cấu hình hiện tại) hoặc sửa tên / chia sẻ của view có sẵn (giữ cấu hình của view). */
  mode: 'create' | 'edit';
  view?: SavedViewDto | null;
  /** ConfigJson hiện tại — dùng khi tạo mới. */
  configJson: string;
  viewType: SavedViewType;
  /** Pipeline đang chọn: cho phép gắn view vào pipeline (ContextId). */
  context?: { id: string; label: string } | null;
  onSaved: (view: SavedViewDto) => void;
}

/** Hộp thoại ngắn (≤ 6 trường): tên, phạm vi chia sẻ (theo quyền), đặt mặc định, gắn pipeline. */
export const SaveViewDialog: React.FC<Props> = ({ isOpen, onClose, workspaceKey, mode, view, configJson, viewType, context, onSaved }) => {
  const qc = useQueryClient();
  const save = useSaveSavedView();
  const canShare = useHasPermission(CRM_VIEW_PERMISSIONS.share);
  const canShareGlobal = useHasPermission(CRM_VIEW_PERMISSIONS.shareGlobal);
  const visibilities = allowedVisibilities(canShare, canShareGlobal);

  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState<SavedViewVisibility>('Private');
  const [buId, setBuId] = useState<string | null>(null);
  const [branchId, setBranchId] = useState<string | null>(null);
  const [isDefault, setIsDefault] = useState(false);
  const [bindContext, setBindContext] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    save.reset();
    setTouched(false);
    if (mode === 'edit' && view) {
      setName(view.name);
      setVisibility((view.visibility as SavedViewVisibility) ?? 'Private');
      setBuId(view.visibilityBusinessUnitId ?? null);
      setBranchId(view.visibilityBranchId ?? null);
      setIsDefault(view.isDefault);
      setBindContext(Boolean(view.contextId));
    } else {
      setName(view && !view.isSystem ? `${view.name} (bản sao)` : '');
      setVisibility('Private');
      setBuId(null);
      setBranchId(null);
      setIsDefault(false);
      setBindContext(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, mode, view?.id]);

  // Phạm vi hiện có của view nhưng người dùng không còn quyền chọn → vẫn hiện để không mất dữ liệu.
  const options = useMemo(() => {
    const list = visibilities.includes(visibility) ? visibilities : [...visibilities, visibility];
    return list.map((v) => ({ value: v, label: VISIBILITY_LABELS[v] ?? v }));
  }, [visibilities, visibility]);

  const nameError = !name.trim() ? 'Nhập tên view' : name.trim().length > NAME_MAX ? `Tối đa ${NAME_MAX} ký tự` : undefined;
  const scopeError =
    visibility === 'BusinessUnit' && !buId ? 'Chọn đơn vị kinh doanh được xem' : visibility === 'Branch' && !branchId ? 'Chọn cơ sở được xem' : undefined;
  const dirty = mode === 'create' ? Boolean(name.trim()) : Boolean(view && (name !== view.name || visibility !== view.visibility || isDefault !== view.isDefault));

  const submit = async () => {
    setTouched(true);
    if (nameError || scopeError) return;
    const base = {
      name: name.trim(),
      visibility,
      visibilityBusinessUnitId: visibility === 'BusinessUnit' ? buId : null,
      visibilityBranchId: visibility === 'Branch' ? branchId : null,
      isDefault,
    };
    try {
      const saved =
        mode === 'edit' && view
          ? await save.mutateAsync({ id: view.id, payload: toSaveRequest(view, { ...base, contextId: bindContext ? view.contextId ?? context?.id ?? null : null }) })
          : await save.mutateAsync({
              payload: {
                workspaceKey,
                description: null,
                viewType,
                configJson,
                contextId: bindContext && context ? context.id : null,
                isPinned: true,
                displayOrder: 100,
                ...base,
              },
            });
      onSaved(saved);
      onClose();
    } catch {
      /* banner bên dưới */
    }
  };

  const contextLabel = mode === 'edit' && view?.contextId ? 'Chỉ dùng cho pipeline đã gắn' : context ? `Chỉ dùng cho pipeline “${context.label}”` : null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !save.isPending && onClose()}
      title={mode === 'edit' ? 'Đổi tên / chia sẻ view' : 'Lưu thành view mới'}
      description={mode === 'create' ? 'Lưu bộ lọc, cột, sắp xếp, nhóm và kiểu hiển thị hiện tại.' : undefined}
      size="md"
      isDirty={dirty && !save.isPending}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            Huỷ
          </Button>
          <Button onClick={() => void submit()} loading={save.isPending}>
            {mode === 'edit' ? 'Lưu thay đổi' : 'Lưu view'}
          </Button>
        </div>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <MutationErrorBanner
          error={save.error}
          onReloadLatest={() => {
            void qc.invalidateQueries({ queryKey: VIEW_KEYS.savedViews });
            onClose();
          }}
        />
        <Input
          label="Tên view"
          required
          autoFocus
          maxLength={NAME_MAX}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={touched ? nameError : undefined}
          placeholder="Vd. Hồ sơ sắp khai giảng của nhóm HCM"
        />
        <CustomSelect
          label="Ai được xem"
          options={options}
          value={visibility}
          onChange={(v) => setVisibility((v || 'Private') as SavedViewVisibility)}
          helperText={visibilities.length === 1 ? 'Bạn chưa có quyền chia sẻ view (crm.view.share).' : 'View chia sẻ không mở rộng quyền dữ liệu: mỗi người chỉ thấy bản ghi trong phạm vi của mình.'}
        />
        {visibility === 'BusinessUnit' && (
          <BusinessUnitSelect label="Đơn vị kinh doanh được xem" required value={buId} onChange={(v) => setBuId(v || null)} error={touched ? scopeError : undefined} />
        )}
        {visibility === 'Branch' && <BranchSelect label="Cơ sở được xem" required value={branchId} onChange={(v) => setBranchId(v || null)} error={touched ? scopeError : undefined} />}
        <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
          <span>
            <span className="block text-[13px]">Đặt làm view mặc định</span>
            <span className={FIELD_HELP + ' !mt-0'}>Tự mở view này khi vào màn hình.</span>
          </span>
          <Switch checked={isDefault} onCheckedChange={setIsDefault} aria-label="Đặt làm view mặc định" />
        </label>
        {contextLabel && (
          <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
            <span className="text-[13px]">{contextLabel}</span>
            <Switch checked={bindContext} onCheckedChange={setBindContext} aria-label={contextLabel} />
          </label>
        )}
      </form>
    </Modal>
  );
};
