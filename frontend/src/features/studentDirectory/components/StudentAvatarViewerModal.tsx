import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { Button, IconButton, Modal, UserAvatar } from '@/components/common';

export interface StudentAvatarViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  studentName: string;
  studentCode?: string;
  avatarUrl?: string | null;
}

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.25;

/** Nút phóng to / thu nhỏ đặt trên nền tối của khung ảnh. */
const ZOOM_BUTTON_CLASS = 'text-white hover:bg-white/20 hover:text-white dark:hover:bg-white/20';

export const StudentAvatarViewerModal: React.FC<StudentAvatarViewerModalProps> = ({
  isOpen,
  onClose,
  studentName,
  studentCode,
  avatarUrl,
}) => {
  const [zoom, setZoom] = useState<number>(1);
  const [hasError, setHasError] = useState<boolean>(false);

  // Modal được mount sẵn: mỗi lần mở / đổi ảnh thì đặt lại tỉ lệ và trạng thái lỗi tải ảnh.
  useEffect(() => {
    if (isOpen) {
      setZoom(1);
      setHasError(false);
    }
  }, [isOpen, avatarUrl]);

  const hasImage = Boolean(avatarUrl) && !hasError;

  const handleZoomIn = () => setZoom((prev) => Math.min(prev + ZOOM_STEP, ZOOM_MAX));
  const handleZoomOut = () => setZoom((prev) => Math.max(prev - ZOOM_STEP, ZOOM_MIN));
  const handleResetZoom = () => setZoom(1);

  const handleDownload = () => {
    if (!avatarUrl) return;
    const a = document.createElement('a');
    a.href = avatarUrl;
    a.download = `${studentCode || 'student'}-avatar.png`;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleOpenNewTab = () => {
    if (!avatarUrl) return;
    window.open(avatarUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={studentName}
      description={studentCode ? `Mã HV: ${studentCode}` : undefined}
      size="md"
      contentClassName="p-0"
      footer={
        <>
          <p className="mr-auto hidden min-w-0 items-center gap-1.5 truncate text-xs text-slate-500 sm:flex dark:text-slate-400">
            <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-blue-500" aria-hidden="true" />
            <span className="truncate">Tỷ lệ đề xuất: 1:1 (Vuông)</span>
          </p>
          {hasImage ? (
            <>
              <Button variant="outline" onClick={handleOpenNewTab} icon={<ExternalLink className="h-4 w-4" />}>
                <span className="hidden sm:inline">Mở tab mới</span>
                <span className="sm:hidden">Mở</span>
              </Button>
              <Button variant="primary" onClick={handleDownload} icon={<Download className="h-4 w-4" />}>
                Tải về
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={onClose}>
              Đóng
            </Button>
          )}
        </>
      }
    >
      {/* Khung xem ảnh: vuông theo chiều rộng modal, giới hạn theo chiều cao viewport (dvh) để không tràn màn thấp. */}
      <div className="relative flex aspect-square max-h-[60dvh] w-full select-none items-center justify-center overflow-hidden bg-slate-100/80 p-4 short:max-h-[52dvh] dark:bg-slate-950">
        {hasImage && avatarUrl ? (
          <div
            className="flex h-full w-full items-center justify-center transition-transform duration-150 ease-out"
            style={{ transform: `scale(${zoom})` }}
          >
            <img
              src={avatarUrl}
              alt={`Ảnh đại diện của ${studentName}`}
              onError={() => setHasError(true)}
              className="pointer-events-none aspect-square max-h-[80%] max-w-[80%] rounded-xl border border-slate-200/60 object-cover shadow-lg dark:border-slate-700/60"
            />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center space-y-3 text-center">
            <UserAvatar name={studentName} size="lg" className="h-24 w-24 text-3xl shadow-md short:h-16 short:w-16 short:text-2xl" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                {hasError ? 'Không tải được ảnh đại diện' : 'Chưa có ảnh đại diện tải lên'}
              </p>
              <p className="max-w-xs text-xs text-slate-500 dark:text-slate-400">
                Ảnh đại diện được đề xuất tỷ lệ 1:1 (khuyến nghị 400×400 đến 800×800 px) định dạng PNG, JPG hoặc WEBP.
              </p>
            </div>
          </div>
        )}

        {hasImage && (
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-full bg-slate-900/80 px-1.5 py-0.5 text-white shadow-lg backdrop-blur-xs dark:bg-slate-800/90">
            <IconButton
              icon={<ZoomOut className="h-4 w-4" />}
              label="Thu nhỏ ảnh"
              size="sm"
              className={ZOOM_BUTTON_CLASS}
              onClick={handleZoomOut}
              disabled={zoom <= ZOOM_MIN}
            />
            <span className="min-w-[42px] px-1 text-center font-mono text-[11px] font-medium tabular-nums" aria-live="polite">
              {Math.round(zoom * 100)}%
            </span>
            <IconButton
              icon={<ZoomIn className="h-4 w-4" />}
              label="Phóng to ảnh"
              size="sm"
              className={ZOOM_BUTTON_CLASS}
              onClick={handleZoomIn}
              disabled={zoom >= ZOOM_MAX}
            />
            <span className="mx-0.5 h-3 w-px bg-white/20" aria-hidden="true" />
            <IconButton
              icon={<RotateCcw className="h-3.5 w-3.5" />}
              label="Đặt lại kích thước gốc"
              size="sm"
              className={ZOOM_BUTTON_CLASS}
              onClick={handleResetZoom}
            />
          </div>
        )}
      </div>
    </Modal>
  );
};
