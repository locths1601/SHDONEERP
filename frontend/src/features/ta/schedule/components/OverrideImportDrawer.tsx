import React, { useCallback, useEffect, useState } from 'react';
import { ChoiceButtons, ConfirmDialog, SideDrawer } from '@/components/common';
import type { GridEntryScope } from '../utils/gridEntry';
import { OverrideFileImport } from './OverrideFileImport';
import { OverrideGridEntry } from './OverrideGridEntry';

export type OverrideImportTab = 'grid' | 'file';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Bộ lọc + kỳ của Bảng phân ca đang xem — dữ liệu ban đầu của lưới nhập. */
  scope: GridEntryScope;
}

const TAB_OPTIONS: { value: OverrideImportTab; label: string }[] = [
  { value: 'grid', label: 'Nhập trên lưới' },
  { value: 'file', label: 'Tải tệp Excel' },
];

/**
 * Ngăn kéo "Nhập đổi ca" (T10 + T39), quyền `ta.schedule.import`. Hai tab, chọn ở header:
 *  - "Nhập trên lưới" (mặc định): sửa trực tiếp ma trận nhân viên × ngày nạp sẵn từ Bảng phân ca (`OverrideGridEntry`);
 *  - "Tải tệp Excel": tải file mẫu → chọn tệp → xem trước → lưu, như trước (`OverrideFileImport`).
 * Mỗi tab tự vẽ nút ở chân ngăn kéo qua `footerSlot`. Còn ô đã sửa trên lưới thì đóng ngăn kéo / đổi tab phải xác nhận.
 */
export const OverrideImportDrawer: React.FC<Props> = ({ isOpen, onClose, scope }) => {
  const [tab, setTab] = useState<OverrideImportTab>('grid');
  const [gridDirty, setGridDirty] = useState(false);
  /** Việc đang chờ xác nhận bỏ các ô đã sửa: đổi sang tab khác, hoặc đóng bằng nút Hủy. */
  const [pending, setPending] = useState<{ tab: OverrideImportTab } | { close: true } | null>(null);
  const [footerSlot, setFooterSlot] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTab('grid');
    setGridDirty(false);
    setPending(null);
  }, [isOpen]);

  const changeTab = (next: OverrideImportTab) => {
    if (next === tab) return;
    if (tab === 'grid' && gridDirty) setPending({ tab: next });
    else setTab(next);
  };

  const close = useCallback(() => {
    setGridDirty(false);
    onClose();
  }, [onClose]);

  /** Nút Hủy ở chân ngăn kéo: như nút đóng, còn ô đã sửa thì hỏi lại. */
  const requestClose = () => {
    if (tab === 'grid' && gridDirty) setPending({ close: true });
    else close();
  };

  return (
    <>
      <SideDrawer
        isOpen={isOpen}
        onClose={close}
        title="Nhập đổi ca"
        subtitle="Đổi ca theo ngày cho nhiều nhân viên: sửa trực tiếp trên lưới hoặc tải tệp Excel. Ngày đã có đổi ca sẽ bị ghi đè."
        headerActions={
          <ChoiceButtons<OverrideImportTab> size="sm" ariaLabel="Cách nhập đổi ca" value={tab} onChange={changeTab} options={TAB_OPTIONS} />
        }
        isDirty={tab === 'grid' && gridDirty}
        dirtyConfirmMessage="Còn ô đã sửa trên lưới nhưng chưa lưu. Đóng ngăn kéo sẽ bỏ các thay đổi này."
        bodyClassName={
          tab === 'grid'
            ? 'flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-3 sm:p-4 short:gap-1.5 short:p-2'
            : undefined
        }
        footer={<div ref={setFooterSlot} className="flex w-full min-w-0 items-center" />}
      >
        {tab === 'grid' ? (
          <OverrideGridEntry scope={scope} footerSlot={footerSlot} onDirtyChange={setGridDirty} onCancel={requestClose} onSaved={close} />
        ) : (
          <OverrideFileImport footerSlot={footerSlot} onClose={close} />
        )}
      </SideDrawer>

      <ConfirmDialog
        isOpen={pending !== null}
        onClose={() => setPending(null)}
        title="Bỏ các ô đã sửa trên lưới?"
        message={
          pending && 'close' in pending
            ? 'Còn ô đã sửa trên lưới nhưng chưa lưu. Đóng ngăn kéo sẽ bỏ các thay đổi này.'
            : 'Chuyển sang tải tệp Excel sẽ bỏ các ô đã sửa nhưng chưa lưu trên lưới.'
        }
        confirmLabel="Bỏ thay đổi"
        cancelLabel="Tiếp tục sửa"
        variant="danger"
        onConfirm={() => {
          const action = pending;
          setPending(null);
          setGridDirty(false);
          if (action && 'tab' in action) setTab(action.tab);
          else if (action) close();
        }}
      />
    </>
  );
};
