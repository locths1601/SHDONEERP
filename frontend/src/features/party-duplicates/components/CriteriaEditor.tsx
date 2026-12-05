import React from 'react';
import { CRITERION_LABELS, MAX_WINDOW_DAYS } from '../constants';
import { isWindowableCriterion, parseCriteria, setCriterionWindow, toggleCriterion } from '../criteria';
import type { DuplicateCriterion, DuplicateCriterionToken } from '../types';

interface Props {
  value: DuplicateCriterionToken[];
  onChange: (next: string[]) => void;
  /** Quy tắc tìm trong lead CRM → cho nhập "trong N ngày" cạnh SĐT / Email. */
  allowWindows: boolean;
}

const clampDays = (raw: string): number | null => {
  if (raw.trim() === '') return null;
  const n = Math.trunc(Number(raw));
  if (!Number.isFinite(n)) return null;
  return Math.min(Math.max(n, 1), MAX_WINDOW_DAYS);
};

/** Chọn tiêu chí "phải cùng khớp"; SĐT / Email kèm cửa sổ thời gian tuỳ chọn khi tìm trong lead CRM (CR-PARTY-01). */
export const CriteriaEditor: React.FC<Props> = ({ value, onChange, allowWindows }) => {
  const entries = parseCriteria(value);
  const unknown = entries.filter((e) => !e.known);

  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">Tiêu chí — phải cùng khớp</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {(Object.keys(CRITERION_LABELS) as DuplicateCriterion[]).map((name) => {
          const entry = entries.find((e) => e.known && e.name === name);
          const checked = Boolean(entry);
          const showWindow = allowWindows && checked && isWindowableCriterion(name);
          return (
            <div key={name} className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300"
                  checked={checked}
                  onChange={(e) => onChange(toggleCriterion(value, name, e.target.checked))}
                />
                {CRITERION_LABELS[name]}
              </label>
              {showWindow && (
                <label className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  trong
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={MAX_WINDOW_DAYS}
                    placeholder="∞"
                    aria-label={`Cửa sổ thời gian cho ${CRITERION_LABELS[name]} (ngày)`}
                    className="h-[23px] w-16 rounded-md border border-slate-300 bg-white px-1.5 text-right text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    value={entry?.windowDays ?? ''}
                    onWheel={(e) => (e.target as HTMLInputElement).blur()}
                    onChange={(e) => onChange(setCriterionWindow(value, name, clampDays(e.target.value)))}
                  />
                  ngày
                </label>
              )}
            </div>
          );
        })}
      </div>
      {allowWindows ? (
        <p className="mt-1.5 text-xs text-slate-500">
          "Trong N ngày": chỉ tính lead có tương tác gần nhất trong N ngày (để trống = không giới hạn). Chỉ áp dụng cho nhóm lead CRM.
        </p>
      ) : (
        entries.some((e) => e.windowDays) && (
          <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">Cửa sổ thời gian chỉ dùng khi tìm trong lead CRM — sẽ được bỏ khi lưu.</p>
        )
      )}
      {unknown.length > 0 && (
        <p className="mt-1.5 text-xs text-slate-500">
          Giữ nguyên tiêu chí không nhận dạng được: <span className="font-mono">{unknown.map((e) => e.raw).join(', ')}</span>
        </p>
      )}
    </fieldset>
  );
};
