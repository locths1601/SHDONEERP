import React, { useEffect, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { Button, Can, DatePicker, Input, SideDrawer, Textarea } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { FIELD_LABEL } from '@/lib/controlSize';
import { FormSection, TaMutationBanner, asTaApiError, fieldId, formGrid, isTaForbidden } from '../../shared';
import { COMP_OFF_NOTE_MAX_LENGTH, TA_LEAVE_BALANCE_EDIT_PERMISSION } from '../constants';
import { useAdjustTaCompOff, useTaCompOffLedger } from '../hooks/useTaCompOff';
import type { TaCompOffBalanceRow } from '../types';
import { formatCompOffMinutes, parseAdjustMinutes } from '../utils/compOff';
import { CompOffEntriesGrid, CompOffSummary } from './CompOffParts';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Dòng nhân viên đang mở trên lưới số dư. */
  target: TaCompOffBalanceRow | null;
}

const SCOPE = 'comp-off';

/**
 * Sổ nghỉ bù của MỘT nhân viên: tổng, các dòng (mới nhất trước) và — với quyền `ta.leave_balance.edit` — form điều chỉnh
 * (+ / −, ghi chú bắt buộc). Dòng OT / dùng nghỉ bù do tính công ghi nên không sửa ở đây.
 */
export const CompOffLedgerDrawer: React.FC<Props> = ({ isOpen, onClose, target }) => {
  const ledger = useTaCompOffLedger(isOpen ? target?.employeeId : undefined);
  const adjust = useAdjustTaCompOff();
  const [minutes, setMinutes] = useState('');
  const [entryDate, setEntryDate] = useState('');
  const [note, setNote] = useState('');
  const [minutesError, setMinutesError] = useState<string | undefined>();
  const [noteError, setNoteError] = useState<string | undefined>();

  useEffect(() => {
    if (!isOpen) return;
    adjust.reset();
    setMinutes('');
    setEntryDate('');
    setNote('');
    setMinutesError(undefined);
    setNoteError(undefined);
  }, [isOpen, target?.employeeId]); // eslint-disable-line react-hooks/exhaustive-deps

  const parsed = minutes.trim() ? parseAdjustMinutes(minutes) : null;
  const serverCode = asTaApiError(adjust.error).code;

  const submit = async () => {
    if (!target) return;
    const m = parseAdjustMinutes(minutes);
    const trimmedNote = note.trim();
    setMinutesError(m.error);
    setNoteError(trimmedNote ? undefined : 'Ghi chú lý do điều chỉnh là bắt buộc.');
    if (m.error !== undefined || !trimmedNote) return;
    try {
      await adjust.mutateAsync({ employeeId: target.employeeId, minutes: m.value, entryDate: entryDate || null, note: trimmedNote });
      setMinutes('');
      setNote('');
      setEntryDate('');
    } catch {
      // Lỗi hiển thị bằng banner / dưới ô của form điều chỉnh.
    }
  };

  const data = ledger.data;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={Boolean(minutes.trim() || note.trim())}
      title="Sổ nghỉ bù"
      subtitle="Phút OT bù đã nhân hệ số mức OT; đơn nghỉ bù trừ sổ khi được tính công. Phút quá hạn chỉ được cảnh báo."
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose}>
            Đóng
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {target && (
          <FormSection title="Nhân viên">
            <dl className={formGrid(2)}>
              <div className="min-w-0">
                <dt className={FIELD_LABEL}>Nhân viên</dt>
                <dd className="flex min-w-0 flex-wrap items-center gap-2">
                  <EmployeeNameTag employeeId={target.employeeId} name={target.employeeName ?? target.employeeCode} code={target.employeeCode} nameClassName="text-sm" />
                </dd>
              </div>
              <div className="min-w-0">
                <dt className={FIELD_LABEL}>Đơn vị · Pháp nhân</dt>
                <dd className="truncate text-sm text-slate-900 dark:text-slate-100" title={[target.orgUnitName, target.legalEntityName].filter(Boolean).join(' · ')}>
                  {[target.orgUnitName, target.legalEntityName].filter(Boolean).join(' · ') || '—'}
                </dd>
              </div>
            </dl>
          </FormSection>
        )}

        {ledger.isLoading ? (
          <div role="status" aria-label="Đang tải sổ nghỉ bù" className="space-y-2">
            <div className="h-16 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" />
            <div className="h-40 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" />
          </div>
        ) : ledger.isError ? (
          <div className="space-y-2">
            <TaMutationBanner error={ledger.error} />
            {!isTaForbidden(ledger.error) && (
              <Button size="sm" variant="outline" onClick={() => ledger.refetch()}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Thử lại
              </Button>
            )}
          </div>
        ) : data ? (
          <>
            <FormSection title="Tổng">
              <CompOffSummary summary={data.summary} />
            </FormSection>
            <FormSection title="Các dòng sổ" hint="Mới nhất trước; phần còn lại tính theo thứ tự hết hạn trước dùng trước">
              <CompOffEntriesGrid
                entries={data.entries}
                showAuthor
                gridStorageKey="ta-comp-off-entries"
                emptyDescription="Nhân viên này chưa có OT bù, đơn nghỉ bù hay điều chỉnh nào."
              />
            </FormSection>
          </>
        ) : null}

        {target && !ledger.isLoading && !ledger.isError && (
          <Can permission={TA_LEAVE_BALANCE_EDIT_PERMISSION}>
            <FormSection title="Điều chỉnh" hint="Số dương cộng thêm, số âm trừ bớt; dòng cộng nhận hạn dùng theo cấu hình của pháp nhân">
              <TaMutationBanner error={serverCode === 'INVALID_MINUTES' || serverCode === 'NOTE_REQUIRED' ? null : adjust.error} />
              <div className="grid grid-cols-1 items-start gap-x-4 gap-y-3 sm:grid-cols-[10rem_10rem_minmax(0,1fr)]">
                <Input
                  id={fieldId(SCOPE, 'minutes')}
                  label="Số phút"
                  required
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="VD: 120 hoặc -90"
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                  error={minutesError ?? (serverCode === 'INVALID_MINUTES' ? asTaApiError(adjust.error).message : undefined)}
                  helperText={parsed?.value !== undefined ? `= ${parsed.value < 0 ? 'trừ' : 'cộng'} ${formatCompOffMinutes(Math.abs(parsed.value))}` : undefined}
                  suffix="phút"
                />
                <DatePicker
                  id={fieldId(SCOPE, 'date')}
                  label="Ngày ghi sổ"
                  value={entryDate || null}
                  onChange={(v) => setEntryDate(v)}
                  placeholder="Hôm nay"
                  isClearable
                />
                <Textarea
                  id={fieldId(SCOPE, 'note')}
                  label="Ghi chú (bắt buộc)"
                  rows={2}
                  maxLength={COMP_OFF_NOTE_MAX_LENGTH}
                  showCharCount
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  error={noteError ?? (serverCode === 'NOTE_REQUIRED' ? asTaApiError(adjust.error).message : undefined)}
                />
              </div>
              <div className="mt-3 flex justify-end">
                <Button onClick={submit} isLoading={adjust.isPending}>
                  <Plus className="mr-1.5 h-4 w-4" /> Ghi điều chỉnh
                </Button>
              </div>
            </FormSection>
          </Can>
        )}
      </div>
    </SideDrawer>
  );
};
