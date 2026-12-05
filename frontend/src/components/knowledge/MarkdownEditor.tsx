import * as React from 'react';

import { cn } from '@/lib/utils';

export interface MarkdownEditorProps {
  /** Nội dung markdown hiện tại. */
  content: string;
  /** Callback khi nội dung thay đổi. */
  onChange: (content: string) => void;
  /** Nhãn placeholder của ô nhập. */
  placeholder?: string;
  /** Vô hiệu hoá chỉnh sửa. */
  readOnly?: boolean;
  /** Chiều cao tối thiểu (px) của vùng nhập. */
  minHeight?: number;
  /** Hiển thị thanh công cụ Markdown. */
  showToolbar?: boolean;
  className?: string;
}

/** Các phím tắt thanh công cụ Markdown. */
const TOOLBAR_ACTIONS: ReadonlyArray<{ label: string; title: string; prefix: string; suffix: string }> = [
  { label: 'B', title: 'In đậm', prefix: '**', suffix: '**' },
  { label: 'I', title: 'In nghiêng', prefix: '*', suffix: '*' },
  { label: 'S', title: 'Gạch ngang', prefix: '~~', suffix: '~~' },
  { label: '</>', title: 'Mã nguồn', prefix: '`', suffix: '`' },
];

/**
 * Trình soạn thảo Markdown dạng textarea kèm thanh công cụ cơ bản.
 * Dùng cho mô tả tài liệu, ghi chú, nội dung kiến thức.
 */
export function MarkdownEditor({
  content,
  onChange,
  placeholder = 'Nhập nội dung Markdown...',
  readOnly = false,
  minHeight = 240,
  showToolbar = true,
  className,
}: MarkdownEditorProps) {
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);

  /** Bọc đoạn đang chọn bằng tiền tố/hậu tố (in đậm, in nghiêng, ...). */
  const applyFormat = React.useCallback(
    (prefix: string, suffix: string) => {
      const textarea = textareaRef.current;
      if (!textarea || readOnly) return;

      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const selected = content.slice(start, end);
      const next = `${content.slice(0, start)}${prefix}${selected}${suffix}${content.slice(end)}`;

      onChange(next);

      requestAnimationFrame(() => {
        textarea.focus();
        const cursor = selected.length > 0 ? start + prefix.length + selected.length + suffix.length : start + prefix.length;
        textarea.setSelectionRange(cursor, cursor);
      });
    },
    [content, onChange, readOnly],
  );

  return (
    <div
      className={cn(
        'overflow-hidden rounded-md border border-input bg-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2',
        className,
      )}
    >
      {showToolbar && !readOnly ? (
        <div className="flex items-center gap-1 border-b border-input bg-muted/40 px-2 py-1.5">
          {TOOLBAR_ACTIONS.map((action) => (
            <button
              key={action.title}
              type="button"
              title={action.title}
              aria-label={action.title}
              onClick={() => applyFormat(action.prefix, action.suffix)}
              className="min-w-7 rounded px-1.5 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring"
            >
              {action.label}
            </button>
          ))}
        </div>
      ) : null}

      <textarea
        ref={textareaRef}
        value={content}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        readOnly={readOnly}
        className="w-full resize-y bg-transparent px-3 py-2 font-mono text-sm text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
        style={{ minHeight }}
      />
    </div>
  );
}

export default MarkdownEditor;
