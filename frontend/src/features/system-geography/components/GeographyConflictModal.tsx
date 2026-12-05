import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Modal } from '../../../components/common/Modal';
import { Button } from '../../../components/common/Button';

interface GeographyConflictModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Thông điệp backend (nếu có). */
  message?: string;
  /** Mã lỗi backend (CONCURRENCY_CONFLICT / DUPLICATE_CODE / ...). */
  code?: string;
  onReload: () => void;
  isReloading?: boolean;
}

/**
 * Xử lý xung đột phiên bản (HTTP 409) theo Rule 25:
 * thông báo rõ hệ quả + hành động tải lại dữ liệu, không dùng window.alert/confirm.
 */
export const GeographyConflictModal: React.FC<GeographyConflictModalProps> = ({
  isOpen,
  onClose,
  message,
  code,
  onReload,
  isReloading = false,
}) => {
  const isDuplicate = code === 'DUPLICATE_CODE';
  const title = isDuplicate ? 'Mã đã tồn tại' : 'Xung đột dữ liệu (409)';
  const defaultMessage = isDuplicate
    ? 'Mã đã tồn tại trong phạm vi hiện tại. Vui lòng chọn mã khác rồi thử lại.'
    : 'Bản ghi này đã bị thay đổi bởi người khác trong khi bạn đang chỉnh sửa. Phiên bản hiện tại đã không còn khớp với dữ liệu trên máy chủ.';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      description={code ? `Mã lỗi: ${code}` : undefined}
      maxWidth="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={isReloading}>
            Đóng
          </Button>
          <Button
            variant="primary"
            onClick={onReload}
            isLoading={isReloading}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Tải lại dữ liệu
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-full bg-amber-100 flex items-center justify-center shrink-0">
          <AlertTriangle className="w-5 h-5 text-amber-600" />
        </div>
        <div className="text-sm text-slate-600">
          <p>{message || defaultMessage}</p>
          <p className="mt-2 text-xs text-slate-500">
            Hãy tải lại dữ liệu để nhận phiên bản mới nhất, sau đó áp dụng lại thay đổi của bạn.
          </p>
        </div>
      </div>
    </Modal>
  );
};
