import React, { useCallback, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useViewportFitHeight } from '@/hooks/useViewportFitHeight';
import type { GridEntryScope } from '../utils/gridEntry';
import { OverrideGridEntry } from './OverrideGridEntry';

/** Cờ "còn ô chưa lưu" suy ra từ số ô (`onChangedCountChange`). */
const IGNORE_DIRTY = () => {};

interface Props {
  /** Bộ lọc + kỳ của Bảng phân ca đang xem (`gridEntryScopeFromParams`). */
  scope: GridEntryScope;
  /** Bộ lọc đang áp (tên pháp nhân / đơn vị / từ khoá) — chỉ đọc, ở tooltip trên thanh công cụ của lưới sửa. */
  scopeNote?: string;
  /** Còn ô đã sửa chưa lưu (và bao nhiêu ô) — trang hỏi lại trước khi Thoát / đổi kỳ / đổi tab. */
  onDirtyChange: (dirty: boolean, changedCount: number) => void;
  /** Nút Thoát: trang hỏi lại khi còn ô chưa lưu. */
  onExit: () => void;
  /** Lưu xong mọi ô: trang thoát chế độ sửa. Bảng phân ca, đơn và dòng tổng đã được làm mới khi lưu. */
  onSaved: () => void;
  /** Đang lưu: trang chặn đổi tab / rời trang cho tới khi lưu xong. */
  onSavingChange?: (saving: boolean) => void;
}

/**
 * Khung "Sửa trên lưới" của Bảng phân ca (chế độ Phân ca, quyền `ta.schedule.edit`): lưới nhân viên × ngày của đúng bộ
 * lọc + kỳ đang xem (tối đa `MAX_BULK_EMPLOYEES` nhân viên), sửa như Excel — gõ / chọn / dán / kéo điền / Ctrl+Z / Ctrl+Y /
 * "Hoàn tác tất cả" chỉ cho ô chưa lưu. Đi qua `daily-overrides/grid/*` (`OverrideGridEntry channel="edit"`).
 * Chân một hàng: N ô đã sửa · Hoàn tác tất cả · trạng thái kiểm tra … Thoát · Kiểm tra · Lưu. Chiều cao khung đo theo màn hình (Rule 25 §4).
 */
export const RosterInlineEdit: React.FC<Props> = ({ scope, scopeNote, onDirtyChange, onExit, onSaved, onSavingChange }) => {
  const viewportFit = useViewportFitHeight({ minHeight: 240, mode: 'height' });
  const [footerSlot, setFooterSlot] = useState<HTMLDivElement | null>(null);
  // Số ô đã sửa đủ nói cả "còn ô chưa lưu"; callback ổn định để hiệu ứng báo trạng thái của lưới không chạy lại mỗi lần vẽ.
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;
  const reportCount = useCallback((count: number) => onDirtyChangeRef.current(count > 0, count), []);
  const onSavingChangeRef = useRef(onSavingChange);
  onSavingChangeRef.current = onSavingChange;
  const reportSaving = useCallback((saving: boolean) => onSavingChangeRef.current?.(saving), []);

  return (
    <section
      ref={viewportFit.ref}
      style={viewportFit.style}
      data-testid="ta-roster-inline-edit"
      aria-label={`Sửa ca trên lưới ${scope.periodLabel}`}
      className="flex min-h-[240px] min-w-0 flex-col gap-2 overflow-hidden rounded-xl border border-slate-200/80 bg-white p-2 shadow-2xs short:gap-1.5 short:p-1.5 dark:border-slate-800 dark:bg-slate-900"
    >
      <OverrideGridEntry
        channel="edit"
        scope={scope}
        scopeNote={scopeNote}
        footerSlot={footerSlot}
        onDirtyChange={IGNORE_DIRTY}
        onChangedCountChange={reportCount}
        onSavingChange={reportSaving}
        onCancel={onExit}
        onSaved={(savedCount) => {
          toast.success(`Đã lưu ${savedCount} ô đổi ca`);
          onSaved();
        }}
      />
      {/* Thanh chân ở đáy khung (khung đo theo màn hình nên chân luôn thấy) — một hàng (Rule 25 §5). */}
      <div
        ref={setFooterSlot}
        className="flex min-w-0 shrink-0 items-center border-t border-slate-100 bg-white pt-2 short:pt-1.5 dark:border-slate-800 dark:bg-slate-900"
      />
    </section>
  );
};
