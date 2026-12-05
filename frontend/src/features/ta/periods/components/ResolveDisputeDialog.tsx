import { useEffect, useState } from 'react';
import { ConfirmDialog, Textarea } from '@/components/common';
import { ConfirmConflictNote } from '../../shared';
import { CONFIRMATION_COMMENT_MAX_LENGTH } from '../constants';
import type { TaPeriodConfirmation } from '../types';
import { formatDisputedDates, resolutionError } from '../utils/confirmations';

interface Props {
  row: TaPeriodConfirmation | null;
  /** Dòng vừa được tải lại sau xung đột phiên bản (409). */
  conflict: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (note: string) => void;
}

const NOTE_ID = 'ta-confirmation-resolution-note';

/**
 * HR xử lý khiếu nại bảng công của một nhân viên: nêu ngày và lý do khiếu nại, bắt buộc ghi cách đã xử lý (nhân viên thấy ghi
 * chú này ở "Công của tôi"). Xung đột phiên bản: dòng được tải lại, hộp thoại giữ mở để xem lại.
 */
export function ResolveDisputeDialog({ row, conflict, busy, onClose, onConfirm }: Props) {
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string>();

  useEffect(() => {
    setNote('');
    setNoteError(undefined);
  }, [row?.id]);

  const confirm = () => {
    const error = resolutionError(note);
    if (error) {
      setNoteError(error);
      document.getElementById(NOTE_ID)?.focus();
      return;
    }
    onConfirm(note.trim());
  };

  return (
    <ConfirmDialog
      isOpen={Boolean(row)}
      onClose={onClose}
      isLoading={busy}
      title="Xử lý khiếu nại bảng công"
      variant="primary"
      confirmLabel="Ghi kết quả xử lý"
      onConfirm={confirm}
      description={
        row ? (
          <div className="space-y-2">
            {conflict && <ConfirmConflictNote />}
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Nhân viên</dt>
              <dd className="min-w-0 truncate font-semibold text-foreground">
                {row.employeeName} <span className="font-mono font-normal text-muted-foreground">{row.employeeCode}</span>
              </dd>
              <dt className="text-muted-foreground">Ngày khiếu nại</dt>
              <dd className="min-w-0 break-words text-foreground">{formatDisputedDates(row.disputedDates)}</dd>
              <dt className="text-muted-foreground">Lý do</dt>
              <dd className="min-w-0 whitespace-pre-line break-words text-foreground">{row.comment}</dd>
            </dl>
            <p>Sửa công của các ngày trên trước (tính lại, sửa tay hoặc đơn) rồi ghi lại cách đã xử lý. Kỳ chỉ chuyển sang quản lý duyệt khi mọi khiếu nại đã xử lý.</p>
            <Textarea
              id={NOTE_ID}
              label="Cách đã xử lý *"
              rows={2}
              maxLength={CONFIRMATION_COMMENT_MAX_LENGTH}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                if (noteError) setNoteError(undefined);
              }}
              error={noteError}
              placeholder="Ví dụ: đã bổ sung giờ vào ngày 05 theo log máy chấm công…"
              aria-required="true"
            />
          </div>
        ) : null
      }
    />
  );
}
