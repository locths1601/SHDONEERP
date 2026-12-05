import React, { useMemo, useRef, useState } from 'react';
import { Braces, Search } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Input, Textarea } from '@/components/common/Input';
import { Button } from '@/components/common/Button';
import { CONTROL_FOCUS, CONTROL_HEIGHT, FIELD_ERROR, FIELD_LABEL } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { bodyCounter, buildMergeToken, channelUsesSubject, EMAIL_SUBJECT_MAX, insertMergeToken, subjectCounter, ZNS_BODY_MAX } from '../helpers';
import type { CommMergeFieldDto } from '../types';
import { CounterText } from './CommUi';

export interface ContentValue {
  subject: string;
  body: string;
}

interface Props {
  channel: string;
  value: ContentValue;
  onChange: (v: ContentValue) => void;
  mergeFields: CommMergeFieldDto[];
  mergeFieldsLoading?: boolean;
  readOnly?: boolean;
  /** Lỗi tổng hợp phía client / server hiển thị dưới ô nội dung. */
  errors?: string[];
  bodyRows?: number;
}

type Target = 'subject' | 'body';

/** Bảng chọn trường trộn: tìm theo khoá / nhãn, tuỳ chọn giá trị mặc định → chèn {{key}} hoặc {{key | default: "…"}}. */
const MergeFieldPicker: React.FC<{ fields: CommMergeFieldDto[]; loading?: boolean; disabled?: boolean; onPick: (token: string) => void }> = ({ fields, loading, disabled, onPick }) => {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [def, setDef] = useState('');
  const list = useMemo(() => {
    const t = term.trim().toLowerCase();
    return t ? fields.filter((f) => f.key.toLowerCase().includes(t) || f.label.toLowerCase().includes(t)) : fields;
  }, [fields, term]);

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          setTerm('');
          setDef('');
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" size="sm" variant="outline" icon={Braces} disabled={disabled || loading} title="Chèn trường trộn tại vị trí con trỏ" aria-label="Chèn trường trộn">
          <span className="hidden sm:inline">Chèn trường trộn</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={4} className="w-[min(92vw,360px)] p-2 space-y-2" onOpenAutoFocus={(e) => e.preventDefault()}>
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Tìm trường…"
            aria-label="Tìm trường trộn"
            className={cn('w-full pl-8 pr-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none', CONTROL_HEIGHT.sm, CONTROL_FOCUS)}
          />
        </div>
        <div>
          <label className={FIELD_LABEL} htmlFor="merge-default">
            Giá trị mặc định (tuỳ chọn)
          </label>
          <input
            id="merge-default"
            value={def}
            onChange={(e) => setDef(e.target.value.replace(/"/g, ''))}
            placeholder='Khi trống, vd "1900 6868"'
            className={cn('w-full px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none', CONTROL_HEIGHT.sm, CONTROL_FOCUS)}
          />
        </div>
        <div className="max-h-60 overflow-y-auto -mx-1" role="listbox" aria-label="Trường trộn cho phép">
          {list.length === 0 ? (
            <p className="px-2 py-3 text-xs text-slate-500">{loading ? 'Đang tải…' : 'Không có trường phù hợp.'}</p>
          ) : (
            list.map((f) => (
              <button
                key={f.key}
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => {
                  onPick(buildMergeToken(f.key, def));
                  setOpen(false);
                  setTerm('');
                  setDef('');
                }}
                className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 min-w-0"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="text-[13px] truncate flex-1">{f.label}</span>
                  <code className="text-[11px] font-mono text-blue-700 dark:text-sky-300 shrink-0">{f.key}</code>
                </span>
                <span className="block text-[11px] text-slate-500 truncate">Mẫu: {f.sample}</span>
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};

/** Ô Tiêu đề (chỉ Email) + Nội dung, nút chèn trường trộn tại con trỏ, bộ đếm theo kênh. */
export const TemplateContentEditor: React.FC<Props> = ({ channel, value, onChange, mergeFields, mergeFieldsLoading, readOnly, errors, bodyRows = 10 }) => {
  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const lastTarget = useRef<Target>('body');
  const usesSubject = channelUsesSubject(channel);
  const samples = useMemo(() => Object.fromEntries(mergeFields.map((f) => [f.key, f.sample])), [mergeFields]);

  const insert = (token: string) => {
    const target: Target = usesSubject && lastTarget.current === 'subject' ? 'subject' : 'body';
    const el = target === 'subject' ? subjectRef.current : bodyRef.current;
    const current = value[target];
    const r = insertMergeToken(current, el?.selectionStart, el?.selectionEnd, token);
    onChange({ ...value, [target]: r.text });
    // Đặt lại con trỏ sau token khi React đã ghi giá trị mới.
    window.requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(r.cursor, r.cursor);
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[11px] text-slate-500 min-w-0 truncate">
          Cú pháp <code className="font-mono">{'{{lead.fullName}}'}</code> hoặc <code className="font-mono">{'{{owner.phone | default: "…"}}'}</code>
        </span>
        {!readOnly && <span className="ml-auto shrink-0"><MergeFieldPicker fields={mergeFields} loading={mergeFieldsLoading} onPick={insert} /></span>}
      </div>
      {usesSubject && (
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label htmlFor="comm-subject" className={FIELD_LABEL + ' !mb-0'}>
              Tiêu đề <span className="text-rose-500">*</span>
            </label>
            <CounterText counter={subjectCounter(value.subject)} />
          </div>
          <Input
            id="comm-subject"
            ref={subjectRef}
            value={value.subject}
            readOnly={readOnly}
            maxLength={EMAIL_SUBJECT_MAX + 50}
            onFocus={() => (lastTarget.current = 'subject')}
            onChange={(e) => onChange({ ...value, subject: e.target.value })}
            placeholder="Vd. {{brand.name}} — Lịch tư vấn của {{lead.fullName}}"
          />
        </div>
      )}
      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <label htmlFor="comm-body" className={FIELD_LABEL + ' !mb-0'}>
            Nội dung {channel === 'Email' ? '(HTML / văn bản)' : ''} <span className="text-rose-500">*</span>
          </label>
          <CounterText counter={bodyCounter(channel, value.body, samples)} />
        </div>
        <Textarea
          id="comm-body"
          ref={bodyRef}
          value={value.body}
          readOnly={readOnly}
          rows={bodyRows}
          maxLength={channel === 'Zns' ? ZNS_BODY_MAX + 200 : undefined}
          onFocus={() => (lastTarget.current = 'body')}
          onChange={(e) => onChange({ ...value, body: e.target.value })}
          className="font-mono text-[13px] leading-relaxed"
          placeholder={channel === 'Sms' ? 'Nên viết không dấu để 1 đoạn = 160 ký tự.' : 'Chào {{lead.fullName}}, …'}
        />
      </div>
      {errors && errors.length > 0 && (
        <ul className="space-y-0.5" aria-live="polite">
          {errors.map((e) => (
            <li key={e} className={FIELD_ERROR + ' !mt-0'}>
              {e}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
