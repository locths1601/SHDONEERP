import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Bold, Check, Heading3, Italic, Link2, List, ListOrdered, Quote, Underline, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface NewsfeedRichEditorHandle {
  /** Chèn chữ tại con trỏ (vd. "@Tên người "). */
  insertText: (text: string) => void;
  focus: () => void;
}

interface Props {
  id?: string;
  /** HTML ban đầu; chỉ nạp khi `resetKey` đổi để không làm nhảy con trỏ khi gõ. */
  initialHtml: string;
  resetKey: string | number;
  onChange: (html: string) => void;
  placeholder?: string;
  disabled?: boolean;
  error?: string;
  ariaLabel?: string;
}

type Command = { cmd: string; arg?: string; icon: React.ReactNode; label: string };

const COMMANDS: Command[] = [
  { cmd: 'bold', icon: <Bold className="h-3.5 w-3.5" />, label: 'Đậm (Ctrl+B)' },
  { cmd: 'italic', icon: <Italic className="h-3.5 w-3.5" />, label: 'Nghiêng (Ctrl+I)' },
  { cmd: 'underline', icon: <Underline className="h-3.5 w-3.5" />, label: 'Gạch chân (Ctrl+U)' },
  { cmd: 'formatBlock', arg: 'h3', icon: <Heading3 className="h-3.5 w-3.5" />, label: 'Tiêu đề nhỏ' },
  { cmd: 'insertUnorderedList', icon: <List className="h-3.5 w-3.5" />, label: 'Danh sách' },
  { cmd: 'insertOrderedList', icon: <ListOrdered className="h-3.5 w-3.5" />, label: 'Danh sách số' },
  { cmd: 'formatBlock', arg: 'blockquote', icon: <Quote className="h-3.5 w-3.5" />, label: 'Trích dẫn' },
];

/**
 * Ô soạn nội dung bài (BT-F01): định dạng cơ bản đậm/nghiêng/gạch chân, tiêu đề nhỏ, danh sách, trích dẫn, liên kết.
 * Máy chủ lọc lại toàn bộ HTML theo danh sách cho phép, nên ô này chỉ lo trải nghiệm soạn thảo.
 */
export const NewsfeedRichEditor = forwardRef<NewsfeedRichEditorHandle, Props>(function NewsfeedRichEditor(
  { id, initialHtml, resetKey, onChange, placeholder, disabled, error, ariaLabel },
  ref,
) {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRange = useRef<Range | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    if (editorRef.current) editorRef.current.innerHTML = initialHtml;
    // Chỉ nạp lại khi đổi bài / mở lại khung soạn.
  }, [resetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const emit = () => onChange(editorRef.current?.innerHTML ?? '');

  const run = (cmd: string, arg?: string) => {
    if (disabled) return;
    editorRef.current?.focus();
    document.execCommand(cmd, false, arg);
    emit();
  };

  const openLink = () => {
    const sel = window.getSelection();
    savedRange.current = sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
    setLinkUrl('https://');
    setLinkError(null);
    setLinkOpen(true);
  };

  const applyLink = () => {
    const url = linkUrl.trim();
    if (!/^(https?:\/\/[^\s]+|mailto:[^\s]+)$/i.test(url)) {
      setLinkError('Liên kết phải bắt đầu bằng https://, http:// hoặc mailto:');
      return;
    }
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (savedRange.current) {
      sel?.removeAllRanges();
      sel?.addRange(savedRange.current);
    }
    if (sel && !sel.isCollapsed) {
      document.execCommand('createLink', false, url);
    } else {
      // Chưa chọn chữ: chèn chính địa chỉ làm liên kết.
      const safe = url.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      document.execCommand('insertHTML', false, `<a href="${safe}">${safe}</a>&nbsp;`);
    }
    emit();
    setLinkOpen(false);
  };

  useImperativeHandle(ref, () => ({
    insertText: (text: string) => {
      const el = editorRef.current;
      if (!el) return;
      el.focus();
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
      document.execCommand('insertText', false, text);
      emit();
    },
    focus: () => editorRef.current?.focus(),
  }));

  return (
    <div
      className={cn(
        'rounded-md border bg-white dark:bg-slate-900',
        error ? 'border-rose-400 dark:border-rose-600' : 'border-slate-300 dark:border-slate-700',
        disabled && 'opacity-60',
      )}
    >
      <div className="flex flex-wrap items-center gap-0.5 border-b border-slate-200 px-1.5 py-1 dark:border-slate-800" role="toolbar" aria-label="Định dạng nội dung">
        {COMMANDS.map((c) => (
          <button
            key={`${c.cmd}-${c.arg ?? ''}`}
            type="button"
            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed dark:text-slate-300 dark:hover:bg-slate-800"
            title={c.label}
            aria-label={c.label}
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run(c.cmd, c.arg)}
          >
            {c.icon}
          </button>
        ))}
        <button
          type="button"
          className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed dark:text-slate-300 dark:hover:bg-slate-800"
          title="Chèn liên kết"
          aria-label="Chèn liên kết"
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={openLink}
        >
          <Link2 className="h-3.5 w-3.5" />
        </button>
      </div>
      {linkOpen && (
        <div className="border-b border-slate-200 px-2 py-1.5 dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            <input
              autoFocus
              type="url"
              value={linkUrl}
              onChange={(e) => {
                setLinkUrl(e.target.value);
                setLinkError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  applyLink();
                }
                if (e.key === 'Escape') setLinkOpen(false);
              }}
              aria-label="Địa chỉ liên kết"
              className="h-[26px] min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <button type="button" onClick={applyLink} title="Chèn liên kết" aria-label="Chèn liên kết"
              className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-md text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40">
              <Check className="h-3.5 w-3.5" />
            </button>
            <button type="button" onClick={() => setLinkOpen(false)} title="Huỷ" aria-label="Huỷ chèn liên kết"
              className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {linkError && <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{linkError}</p>}
        </div>
      )}
      <div
        id={id}
        ref={editorRef}
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel ?? 'Nội dung bài'}
        aria-invalid={!!error}
        contentEditable={!disabled}
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={emit}
        onBlur={emit}
        onPaste={(e) => {
          // Dán chữ thuần để không mang theo định dạng lạ từ Word / web.
          e.preventDefault();
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
        }}
        className="newsfeed-content min-h-[160px] max-h-[45vh] overflow-y-auto px-3 py-2 text-sm text-slate-800 outline-none empty:before:pointer-events-none empty:before:text-slate-400 empty:before:content-[attr(data-placeholder)] dark:text-slate-100"
      />
    </div>
  );
});

/** Nội dung có chữ thật (không chỉ thẻ rỗng / khoảng trắng). */
export const hasText = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length > 0;
