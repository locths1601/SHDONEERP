import React from 'react';
import { ChoiceButtons, CustomSelect, DatePicker, Input, Textarea } from '@/components/common';
import { FIELD_ERROR } from '@/lib/controlSize';
import { answerText, type AnswerValue, type ExitQuestion } from '../exitInterviewApi';

/**
 * Nhãn câu hỏi phỏng vấn: cùng nhịp với FIELD_LABEL (block, cách ô 4px) nhưng giữ chữ thường cỡ 14px —
 * nội dung là câu hỏi dài cho nhân viên đọc, viết hoa toàn bộ (FIELD_LABEL) sẽ khó đọc.
 */
const QUESTION_LABEL = 'mb-1 block text-sm font-medium text-slate-800 dark:text-slate-100';

/**
 * Ô trả lời một câu hỏi phỏng vấn nghỉ việc — dựng từ ẢNH CHỤP câu hỏi trong phiếu (kiểu, bắt buộc, lựa chọn).
 * Giá trị: chọn một → mã lựa chọn; chọn nhiều → mảng mã; Có/Không → boolean; số → number; ngày → yyyy-MM-dd.
 */
export const ExitQuestionField: React.FC<{
  q: ExitQuestion;
  index: number;
  value: AnswerValue | undefined;
  onChange: (v: AnswerValue) => void;
  error?: string;
  disabled?: boolean;
}> = ({ q, index, value, onChange, error, disabled }) => {
  const label = `${index + 1}. ${q.label}`;
  const id = `exit-q-${q.fieldCode}`;
  const head = (
    <label htmlFor={id} className={QUESTION_LABEL}>
      {label}{q.required && <span className="ml-0.5 text-rose-600" aria-hidden>*</span>}
    </label>
  );
  const err = error ? <p className={FIELD_ERROR} role="alert">{error}</p> : null;

  switch (q.controlType) {
    case 'RADIO':
      return (
        <fieldset aria-describedby={error ? `${id}-err` : undefined}>
          <legend className={QUESTION_LABEL}>
            {label}{q.required && <span className="ml-0.5 text-rose-600" aria-hidden>*</span>}
          </legend>
          <div className={`flex flex-wrap gap-2 ${q.options.length > 5 ? 'flex-col sm:flex-row' : ''}`}>
            {q.options.map((o) => {
              const active = String(value ?? '').toLowerCase() === o.code.toLowerCase();
              return (
                <button key={o.code} type="button" disabled={disabled} aria-pressed={active} onClick={() => onChange(o.code)}
                  className={`rounded-lg border px-3 py-1.5 text-left text-sm transition-colors disabled:opacity-60 ${active
                    ? 'border-blue-600 bg-blue-50 font-medium text-blue-800 dark:bg-blue-950/40 dark:text-blue-200'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'}`}>
                  {o.label}
                </button>
              );
            })}
          </div>
          {error && <p id={`${id}-err`} className={FIELD_ERROR} role="alert">{error}</p>}
        </fieldset>
      );
    case 'SELECT':
      return (
        <div>
          {head}
          <CustomSelect value={String(value ?? '')} onChange={(v) => onChange(v || null)} ariaLabel={q.label} disabled={disabled} error={error}
            options={[{ value: '', label: '— Chọn —' }, ...q.options.map((o) => ({ value: o.code, label: o.label }))]} />
        </div>
      );
    case 'MULTISELECT': {
      const picked = Array.isArray(value) ? value : [];
      return (
        <fieldset>
          <legend className={QUESTION_LABEL}>
            {label}{q.required && <span className="ml-0.5 text-rose-600" aria-hidden>*</span>}
          </legend>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {q.options.map((o) => (
              <label key={o.code} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                <input type="checkbox" disabled={disabled} checked={picked.includes(o.code)}
                  onChange={(e) => onChange(e.target.checked ? [...picked, o.code] : picked.filter((p) => p !== o.code))} />
                {o.label}
              </label>
            ))}
          </div>
          {err}
        </fieldset>
      );
    }
    case 'BOOLEAN':
      return (
        <ChoiceButtons label={label} required={q.required} disabled={disabled} error={error}
          value={value === true ? 'yes' : value === false ? 'no' : ''} onChange={(v) => onChange(v === 'yes')}
          options={[{ value: 'yes', label: 'Có' }, { value: 'no', label: 'Không' }]} />
      );
    case 'NUMBER':
      return (
        <div>
          {head}
          <Input id={id} type="number" inputMode="decimal" disabled={disabled} error={error} value={value === null || value === undefined ? '' : String(value)}
            onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />
        </div>
      );
    case 'DATE':
      return (
        <div>
          {head}
          <DatePicker value={typeof value === 'string' ? value : ''} onChange={(v) => onChange(v || null)} disabled={disabled} error={error} />
        </div>
      );
    case 'TEXTAREA':
      return (
        <div>
          {head}
          <Textarea id={id} rows={3} maxLength={4000} disabled={disabled} error={error} value={typeof value === 'string' ? value : ''}
            onChange={(e) => onChange(e.target.value)} />
        </div>
      );
    default:
      return (
        <div>
          {head}
          <Input id={id} maxLength={4000} disabled={disabled} error={error} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)} />
        </div>
      );
  }
};

/** Xem câu trả lời (chỉ đọc) theo ảnh chụp câu hỏi. */
export const ExitAnswersView: React.FC<{ questions: ExitQuestion[]; answers: Record<string, AnswerValue> }> = ({ questions, answers }) => (
  <ol className="space-y-3">
    {questions.map((q, i) => (
      <li key={q.fieldCode} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
        <p className="text-xs font-medium text-slate-500">
          {i + 1}. {q.label}
          {q.metricCode && <span className="ml-1.5 rounded bg-slate-100 px-1 py-0.5 font-mono text-2xs text-slate-500 dark:bg-slate-800">{q.metricCode}</span>}
        </p>
        <p className="mt-1 whitespace-pre-wrap text-sm text-slate-900 dark:text-slate-100">{answerText(q, answers[q.fieldCode])}</p>
      </li>
    ))}
  </ol>
);
