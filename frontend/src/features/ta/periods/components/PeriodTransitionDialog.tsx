import { useEffect, useState } from 'react';
import { ConfirmDialog, Textarea } from '@/components/common';
import { ConfirmConflictNote } from '../../shared';
import { PERIOD_REOPEN_REASON_MAX_LENGTH, PERIOD_STATUS_META } from '../constants';
import type { TaPeriod } from '../types';
import { formatPeriodRange, nextPeriodStep } from '../utils/periods';
import { PeriodStatusBadge } from './PeriodStatusBadge';

interface Props {
  period: TaPeriod | null;
  /** Dữ liệu của kỳ vừa được tải lại sau xung đột phiên bản (409). */
  conflict: boolean;
  busy: boolean;
  onClose: () => void;
  /** Xác nhận; `reason` chỉ có khi mở lại kỳ đã khóa. */
  onConfirm: (reason?: string) => void;
}

const REASON_ID = 'ta-period-reopen-reason';

/**
 * Hộp thoại xác nhận bước kế tiếp của kỳ công (mở xác nhận / quản lý duyệt / khóa / mở lại). Nêu rõ hệ quả của bước;
 * mở lại bắt buộc lý do (ghi vào nhật ký). Xung đột phiên bản: dữ liệu kỳ được tải lại và hộp thoại giữ mở.
 */
export function PeriodTransitionDialog({ period, conflict, busy, onClose, onConfirm }: Props) {
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string>();

  useEffect(() => {
    setReason('');
    setReasonError(undefined);
  }, [period?.id]);

  const step = period ? nextPeriodStep(period.status) : null;

  const confirm = () => {
    if (!step) return;
    if (step.needsReason) {
      const text = reason.trim();
      if (!text) {
        setReasonError('Phải nêu lý do mở lại kỳ.');
        document.getElementById(REASON_ID)?.focus();
        return;
      }
      onConfirm(text);
      return;
    }
    onConfirm();
  };

  return (
    <ConfirmDialog
      isOpen={Boolean(period)}
      onClose={onClose}
      isLoading={busy}
      title={step?.title ?? ''}
      variant={step?.destructive ? 'danger' : step?.needsReason ? 'warning' : 'primary'}
      confirmLabel={step?.label}
      onConfirm={confirm}
      description={
        period && step ? (
          <div className="space-y-2">
            {conflict && <ConfirmConflictNote />}
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Kỳ</dt>
              <dd className="min-w-0 truncate font-semibold text-foreground">
                <span className="font-mono">{period.code}</span> · {formatPeriodRange(period)}
              </dd>
              <dt className="text-muted-foreground">Pháp nhân</dt>
              <dd className="min-w-0 truncate text-foreground">{period.legalEntityName}</dd>
              <dt className="text-muted-foreground">Trạng thái</dt>
              <dd className="flex min-w-0 flex-wrap items-center gap-1.5">
                <PeriodStatusBadge status={period.status} />
                <span aria-hidden className="text-muted-foreground">
                  →
                </span>
                <PeriodStatusBadge status={step.toStatus} />
                <span className="sr-only">chuyển sang {PERIOD_STATUS_META[step.toStatus].label}</span>
              </dd>
            </dl>
            <p>{step.description}</p>
            {step.needsReason && (
              <Textarea
                id={REASON_ID}
                label="Lý do mở lại *"
                rows={2}
                maxLength={PERIOD_REOPEN_REASON_MAX_LENGTH}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reasonError) setReasonError(undefined);
                }}
                error={reasonError}
                placeholder="Ví dụ: sai công ngày 12, cần tính lại sau khi duyệt bổ sung đơn nghỉ…"
                aria-required="true"
              />
            )}
          </div>
        ) : null
      }
    />
  );
}
