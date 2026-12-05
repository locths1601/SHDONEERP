import { useEffect, useState } from 'react';
import { ConfirmDialog, Input, Textarea } from '@/components/common';
import { TaMutationBanner, isTaConcurrencyConflict } from '../../shared';
import { useRemoveTimecardOverride, useSetTimecardOverride } from '../hooks/useTaTimecard';
import type { TaTimecardDayDetail } from '../types';
import { buildTimecardDetailRows } from '../utils/timecardDetail';
import {
  OVERRIDE_REASON_MAX_LENGTH,
  buildOverrideRequest,
  formatOverrideInput,
  overrideKindOf,
  parseOverrideInput,
  validateOverrideReason,
} from '../utils/timecardOverride';

const VALUE_ID = 'ta-timecard-override-value';
const REASON_ID = 'ta-timecard-override-reason';

/** Dòng của bảng chi tiết cho một trường — luôn đọc từ chi tiết MỚI NHẤT (sau khi tải lại vì 409 thì phiên bản cũng mới). */
function detailRow(detail: TaTimecardDayDetail, field: string | null) {
  if (!field) return null;
  return buildTimecardDetailRows(detail, { includeAll: true }).find((r) => r.field === field) ?? null;
}

const rawEffective = (detail: TaTimecardDayDetail, field: string): number => {
  const key = field.charAt(0).toLowerCase() + field.slice(1);
  return (detail.effective as unknown as Record<string, number | undefined>)[key] ?? 0;
};

interface EditProps {
  /** Chi tiết ngày đang mở (được làm mới sau mỗi lần lưu / tải lại). */
  detail: TaTimecardDayDetail;
  /** Trường đang sửa (tên cột PascalCase); null = đóng. */
  field: string | null;
  onClose: () => void;
  /** Tải lại chi tiết ngày (nút "Tải lại mới nhất" khi xung đột phiên bản). */
  onReload: () => Promise<unknown>;
  isReloading?: boolean;
}

/**
 * Hộp thoại sửa tay một chỉ số của ngày công (T32): hiện giá trị bộ tính công và giá trị hiệu lực hiện tại, nhận giá trị mới + lý do
 * bắt buộc. Lưu xong đóng hộp thoại; lỗi hiện ngay trong hộp thoại (403 không có quyền, 409 kèm "Tải lại mới nhất", kỳ đã khóa…).
 */
export function TimecardOverrideEditDialog({ detail, field, onClose, onReload, isReloading }: EditProps) {
  const row = detailRow(detail, field);
  const save = useSetTimecardOverride();
  const { reset } = save;
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [valueError, setValueError] = useState<string>();
  const [reasonError, setReasonError] = useState<string>();

  useEffect(() => {
    if (!field) return;
    setValue(formatOverrideInput(field, rawEffective(detail, field)));
    setReason('');
    setValueError(undefined);
    setReasonError(undefined);
    reset();
    // Chỉ điền sẵn khi mở cho một trường; tải lại chi tiết (409) không xoá những gì người dùng đang gõ.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field, reset]);

  const kind = field ? overrideKindOf(field) : null;

  const confirm = () => {
    if (!field || save.isPending) return;
    const parsed = parseOverrideInput(field, value);
    const reasonProblem = validateOverrideReason(reason);
    setValueError('error' in parsed ? parsed.error : undefined);
    setReasonError(reasonProblem ?? undefined);
    if ('error' in parsed) {
      document.getElementById(VALUE_ID)?.focus();
      return;
    }
    if (reasonProblem) {
      document.getElementById(REASON_ID)?.focus();
      return;
    }
    save.mutate(
      {
        dayId: detail.day.id,
        payload: buildOverrideRequest(field, parsed.value, reason, detail.day.rowVersionBase64),
      },
      { onSuccess: onClose }
    );
  };

  return (
    <ConfirmDialog
      isOpen={Boolean(field && row)}
      onClose={onClose}
      isLoading={save.isPending}
      title={row ? `Sửa tay: ${row.label}` : ''}
      variant="primary"
      confirmLabel="Lưu sửa tay"
      onConfirm={confirm}
      description={
        row ? (
          <div className="space-y-3" data-testid="ta-timecard-override-form">
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Bộ tính công</dt>
              <dd className="min-w-0 font-semibold tabular-nums text-foreground">{row.engine || '—'}</dd>
              <dt className="text-muted-foreground">Hiệu lực hiện tại</dt>
              <dd className="min-w-0 font-semibold tabular-nums text-foreground">{row.effective}</dd>
              {row.override && (
                <>
                  <dt className="text-muted-foreground">Sửa tay hiện có</dt>
                  <dd className="min-w-0 break-words text-foreground">{row.override.reason}</dd>
                </>
              )}
            </dl>
            <p className="text-xs">Giá trị sửa tay được giữ khi tính lại công. Bộ tính công vẫn lưu giá trị của nó; gỡ sửa tay thì quay về giá trị đó.</p>
            <TaMutationBanner
              error={save.error}
              onReloadLatest={isTaConcurrencyConflict(save.error) ? () => void onReload().then(() => reset()) : undefined}
              isReloading={isReloading}
            />
            <Input
              id={VALUE_ID}
              label={kind === 'minutes' ? 'Giá trị mới (giờ:phút) *' : 'Giá trị mới (công) *'}
              value={value}
              inputMode={kind === 'minutes' ? 'text' : 'decimal'}
              autoComplete="off"
              onChange={(e) => {
                setValue(e.target.value);
                if (valueError) setValueError(undefined);
              }}
              error={valueError}
              helperText={kind === 'minutes' ? 'Ví dụ 7:45 hoặc 465 (phút), tối đa 24:00.' : 'Ví dụ 1 hoặc 0,5 — từ 0 đến 10.'}
              aria-required="true"
            />
            <Textarea
              id={REASON_ID}
              label="Lý do *"
              rows={2}
              maxLength={OVERRIDE_REASON_MAX_LENGTH}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (reasonError) setReasonError(undefined);
              }}
              error={reasonError}
              placeholder="Ví dụ: kẹt xe có xác nhận của trưởng phòng; máy chấm công hỏng sáng 02/12…"
              aria-required="true"
            />
          </div>
        ) : null
      }
    />
  );
}

interface RemoveProps {
  detail: TaTimecardDayDetail;
  /** Trường cần gỡ sửa tay; null = đóng. */
  field: string | null;
  onClose: () => void;
}

/** Xác nhận gỡ sửa tay (nút đỏ): giá trị hiệu lực quay về giá trị bộ tính công, dòng sửa tay được giữ trong lịch sử. */
export function TimecardOverrideRemoveDialog({ detail, field, onClose }: RemoveProps) {
  const row = detailRow(detail, field);
  const remove = useRemoveTimecardOverride();

  return (
    <ConfirmDialog
      isOpen={Boolean(field && row)}
      onClose={onClose}
      isLoading={remove.isPending}
      title="Gỡ sửa tay?"
      variant="danger"
      confirmLabel="Gỡ sửa tay"
      onConfirm={() => {
        if (!field || remove.isPending) return;
        remove.mutate(
          {
            dayId: detail.day.id,
            fieldName: field,
            rowVersionBase64: detail.day.rowVersionBase64,
          },
          { onSettled: onClose }
        );
      }}
      description={
        row
          ? `"${row.label}" sẽ quay về giá trị bộ tính công (${row.engine || '—'}) thay cho giá trị sửa tay ${row.effective}. ` +
            'Dòng sửa tay không bị xoá mà được giữ trong lịch sử.'
          : undefined
      }
    />
  );
}
