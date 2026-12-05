import React, { useEffect, useRef, useState } from 'react';
import { Save } from 'lucide-react';
import { Button, Input } from '@/components/common';
import { TaMutationBanner, fieldId } from '../../shared';
import { ENTITLEMENT_NOTE_MAX_LENGTH } from '../constants';
import { useUpdateTaLeaveEntitlement } from '../hooks/useTaBalance';
import type { TaLeaveEntitlement } from '../types';
import { entitlementPeriodLabel, formatDays, parseDaysInput } from '../utils/balance';

interface Props {
  /** Bản mới nhất của dòng (danh sách tải lại sau mỗi lần lưu, kể cả khi lưu lỗi). */
  row: TaLeaveEntitlement;
  canEdit: boolean;
  /** Danh sách dòng còn đang tải lại → khoá "Tải lại mới nhất" để không nạp nhầm bản cũ. */
  isReloading: boolean;
}

const SCOPE = 'entitlement';

/**
 * Một dòng khai báo quỹ: sửa số ngày + ghi chú và lưu RIÊNG dòng đó kèm phiên bản dòng. Form giữ phiên bản lúc nạp;
 * khi người khác vừa sửa (409) thì báo tại dòng và chỉ nạp bản mới khi người dùng bấm "Tải lại mới nhất".
 */
export const EntitlementRowEditor: React.FC<Props> = ({ row, canEdit, isReloading }) => {
  const mutation = useUpdateTaLeaveEntitlement();
  const [loaded, setLoaded] = useState(row);
  const [days, setDays] = useState(formatDays(row.days));
  const [note, setNote] = useState(row.note ?? '');
  const [daysError, setDaysError] = useState<string | undefined>();
  // Vừa lưu xong: bản tải lại kế tiếp là bản của chính lần lưu này → nạp luôn.
  const awaitingSaved = useRef(false);

  const load = (next: TaLeaveEntitlement) => {
    mutation.reset();
    setLoaded(next);
    setDays(formatDays(next.days));
    setNote(next.note ?? '');
    setDaysError(undefined);
  };

  const isDirty = days.trim() !== formatDays(loaded.days) || note.trim() !== (loaded.note ?? '');

  useEffect(() => {
    if (row.rowVersionBase64 === loaded.rowVersionBase64) return;
    // Không ghi đè nội dung người dùng đang gõ dở bằng bản người khác vừa lưu.
    if (awaitingSaved.current || !isDirty) {
      awaitingSaved.current = false;
      load(row);
    }
  }, [row.rowVersionBase64]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    const parsed = parseDaysInput(days);
    if (parsed.error !== undefined) {
      setDaysError(parsed.error);
      return;
    }
    setDaysError(undefined);
    try {
      await mutation.mutateAsync({ id: loaded.id, payload: { days: parsed.value, note: note.trim() || null, rowVersionBase64: loaded.rowVersionBase64 } });
      awaitingSaved.current = true;
    } catch {
      // Lỗi hiển thị bằng banner của dòng (403 / 409 / khác).
    }
  };

  const period = entitlementPeriodLabel(loaded.month);
  const daysId = fieldId(SCOPE, `days-${loaded.id}`);
  const noteId = fieldId(SCOPE, `note-${loaded.id}`);

  return (
    <li data-testid={`ta-entitlement-row-${loaded.month ?? 'year'}`} className="space-y-2 rounded-md border border-slate-200 p-3 dark:border-slate-700">
      <TaMutationBanner error={mutation.error} onReloadLatest={() => load(row)} isReloading={isReloading} />
      <div className="grid grid-cols-1 items-start gap-x-4 gap-y-3 sm:grid-cols-[7rem_8rem_minmax(0,1fr)_auto]">
        <div className="min-w-0 sm:pt-6">
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{period}</span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">
            {loaded.month ? `Dùng được từ tháng ${loaded.month}` : 'Dùng được cả năm'}
          </span>
        </div>
        <Input
          id={daysId}
          label="Số ngày"
          inputMode="decimal"
          autoComplete="off"
          value={days}
          disabled={!canEdit || mutation.isPending}
          error={daysError}
          aria-label={`Số ngày — ${period}`}
          onChange={(e) => setDays(e.target.value)}
          suffix="ngày"
        />
        <Input
          id={noteId}
          label="Ghi chú"
          autoComplete="off"
          maxLength={ENTITLEMENT_NOTE_MAX_LENGTH}
          value={note}
          disabled={!canEdit || mutation.isPending}
          aria-label={`Ghi chú — ${period}`}
          onChange={(e) => setNote(e.target.value)}
        />
        {canEdit && (
          <div className="sm:pt-5">
            <Button onClick={save} disabled={!isDirty} isLoading={mutation.isPending} title={`Lưu dòng ${period}`} aria-label={`Lưu dòng ${period}`}>
              <Save className="mr-1.5 h-4 w-4" /> Lưu
            </Button>
          </div>
        )}
      </div>
    </li>
  );
};
