import React, { useState, useEffect } from 'react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { Checkbox } from '@/components/ui/checkbox';
import { FORM_GRID } from '@/lib/controlSize';
import {
  SaveUserWorkspaceViewRequest,
  UserWorkspaceView,
} from '../types/studentDirectory';

interface SaveViewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (payload: SaveUserWorkspaceViewRequest) => Promise<void>;
  initialView?: UserWorkspaceView | null;
  currentConfigJson: string;
}

export const SaveViewModal: React.FC<SaveViewModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialView,
  currentConfigJson,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [isPinned, setIsPinned] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<unknown>(null);

  useEffect(() => {
    if (initialView) {
      setName(initialView.name);
      setDescription(initialView.description || '');
      setIsDefault(initialView.isDefault);
      setIsPinned(initialView.isPinned);
    } else {
      setName('');
      setDescription('');
      setIsDefault(false);
      setIsPinned(true);
    }
    setNameError(null);
    setSaveError(null);
  }, [initialView, isOpen]);

  const isDirty = initialView
    ? name !== initialView.name ||
      description !== (initialView.description || '') ||
      isDefault !== initialView.isDefault ||
      isPinned !== initialView.isPinned
    : name.trim().length > 0 || description.trim().length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setNameError('Vui lòng nhập tên chế độ xem.');
      return;
    }

    try {
      setIsSubmitting(true);
      setNameError(null);
      setSaveError(null);
      await onSave({
        workspaceKey: 'STUDENT_DIRECTORY',
        name: name.trim(),
        description: description.trim() || null,
        isDefault,
        isPinned,
        configJson: initialView ? initialView.configJson : currentConfigJson,
        displayOrder: initialView?.displayOrder ?? 0,
        rowVersion: initialView?.rowVersion ?? null,
      });
      onClose();
    } catch (err: unknown) {
      // 403 / 409 / lỗi khác: MutationErrorBanner hiển thị thông điệp + mã tra cứu; giữ nguyên dữ liệu đang nhập.
      setSaveError(err ?? new Error('Không thể lưu chế độ xem.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={initialView ? 'Chỉnh sửa chế độ xem' : 'Lưu chế độ xem mới'}
      description="Lưu bộ lọc hiện tại, cấu hình cột và mật độ bảng vào tài khoản cá nhân để sử dụng lại bất kỳ lúc nào."
      size="md"
      isDirty={isDirty && !isSubmitting}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Hủy
          </Button>
          <Button variant="primary" onClick={handleSubmit} isLoading={isSubmitting}>
            {initialView ? 'Lưu thay đổi' : 'Lưu chế độ xem'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className={FORM_GRID}>
        <MutationErrorBanner error={saveError} />

        <Input
          label="Tên chế độ xem"
          required
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (e.target.value.trim()) setNameError(null);
          }}
          error={nameError ?? undefined}
          maxLength={150}
          placeholder="Ví dụ: Học viên Hà Nội chưa có Sales, Đang hoạt động..."
          autoFocus
        />

        <Input
          label="Mô tả ngắn"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={500}
          placeholder="Mô tả mục đích sử dụng chế độ xem này..."
        />

        <div className="space-y-2.5 border-t border-slate-200 pt-3 dark:border-slate-800">
          <label className="flex cursor-pointer items-center gap-2">
            <Checkbox checked={isDefault} onCheckedChange={(v) => setIsDefault(v === true)} />
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Đặt làm chế độ xem mặc định khi mở Quản lý học viên
            </span>
          </label>

          <label className="flex cursor-pointer items-center gap-2">
            <Checkbox checked={isPinned} onCheckedChange={(v) => setIsPinned(v === true)} />
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Ghim lên thanh chế độ xem nhanh
            </span>
          </label>
        </div>
      </form>
    </Modal>
  );
};
