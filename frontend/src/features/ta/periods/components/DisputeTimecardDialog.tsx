import { useEffect, useState } from 'react';
import { Button, Modal, Textarea } from '@/components/common';
import { FIELD_ERROR, FIELD_LABEL } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { ISO_WEEKDAYS, isoDayOfWeek } from '../../shared';
import { CONFIRMATION_COMMENT_MAX_LENGTH } from '../constants';
import type { DisputeTimecardPayload, TaMyConfirmation } from '../types';
import { disputeErrors, periodDays, type DisputeErrors } from '../utils/confirmations';
import { formatPeriodRange } from '../utils/periods';

interface Props {
  confirmation: TaMyConfirmation | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: DisputeTimecardPayload) => void;
}

const COMMENT_ID = 'ta-dispute-comment';

/**
 * Nhân viên khiếu nại bảng công của một kỳ: chọn các ngày không đồng ý và ghi lý do (cả hai bắt buộc). Phòng Nhân sự xử lý
 * khiếu nại trước khi kỳ chuyển sang quản lý duyệt. Lưới ngày tự xuống dòng để dùng được ở màn 375px.
 */
export function DisputeTimecardDialog({ confirmation, busy, onClose, onSubmit }: Props) {
  const [dates, setDates] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [errors, setErrors] = useState<DisputeErrors>({});

  useEffect(() => {
    setDates([]);
    setComment('');
    setErrors({});
  }, [confirmation?.id]);

  const days = confirmation ? periodDays(confirmation.fromDate, confirmation.toDate) : [];

  const toggle = (day: string) => {
    setDates((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()));
    if (errors.dates) setErrors((e) => ({ ...e, dates: undefined }));
  };

  const submit = () => {
    const found = disputeErrors(dates, comment);
    setErrors(found);
    if (found.dates || found.comment) {
      if (!found.dates && found.comment) document.getElementById(COMMENT_ID)?.focus();
      return;
    }
    onSubmit({ dates, comment: comment.trim() });
  };

  return (
    <Modal
      isOpen={Boolean(confirmation)}
      onClose={onClose}
      title={confirmation ? `Khiếu nại bảng công kỳ ${confirmation.periodCode}` : ''}
      description={confirmation ? `${confirmation.legalEntityName} · ${formatPeriodRange(confirmation)}` : undefined}
      size="lg"
      isDirty={dates.length > 0 || comment.trim().length > 0}
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Huỷ
          </Button>
          <Button onClick={submit} disabled={busy}>
            Gửi khiếu nại
          </Button>
        </div>
      }
    >
      {confirmation && (
        <div className="space-y-3">
          <fieldset>
            <legend className={FIELD_LABEL}>Ngày bạn không đồng ý *</legend>
            <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-7" role="group" aria-describedby={errors.dates ? 'ta-dispute-dates-error' : undefined}>
              {days.map((day) => {
                const selected = dates.includes(day);
                const weekday = ISO_WEEKDAYS[isoDayOfWeek(day) - 1]?.short ?? '';
                const label = `${day.slice(8, 10)}/${day.slice(5, 7)}`;
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`${weekday} ${label}`}
                    onClick={() => toggle(day)}
                    className={cn(
                      'flex h-[30px] items-center justify-center gap-1 rounded-md border text-[13px] tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
                      selected
                        ? 'border-rose-500 bg-rose-50 font-semibold text-rose-700 dark:border-rose-400 dark:bg-rose-950/40 dark:text-rose-300'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800',
                    )}
                  >
                    <span className="text-2xs text-slate-500 dark:text-slate-400">{weekday}</span>
                    {label}
                  </button>
                );
              })}
            </div>
            {errors.dates ? (
              <p id="ta-dispute-dates-error" className={FIELD_ERROR} role="alert">
                {errors.dates}
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{dates.length > 0 ? `Đã chọn ${dates.length} ngày.` : 'Bấm vào các ngày công bạn thấy sai.'}</p>
            )}
          </fieldset>
          <Textarea
            id={COMMENT_ID}
            label="Lý do *"
            rows={3}
            maxLength={CONFIRMATION_COMMENT_MAX_LENGTH}
            value={comment}
            onChange={(e) => {
              setComment(e.target.value);
              if (errors.comment) setErrors((x) => ({ ...x, comment: undefined }));
            }}
            error={errors.comment}
            placeholder="Ví dụ: ngày 05 tôi đi công tác, có quyết định; máy chấm công không nhận vân tay ngày 09…"
            aria-required="true"
          />
        </div>
      )}
    </Modal>
  );
}
