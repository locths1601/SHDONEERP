import * as React from 'react';

import { cn } from '@/lib/utils';
import { FONT_FAMILIES, FONT_SIZES, DEFAULT_FONT_SIZE } from '@/components/rich-editor/ribbon/HomeTab';

export interface RichDocumentEditorProps {
  /** Nội dung HTML hiện tại. */
  value: string;
  /** Callback khi nội dung thay đổi (HTML string). */
  onChange: (html: string) => void;
  /** Placeholder khi chưa có nội dung. */
  placeholder?: string;
  /** Chỉ đọc (viewer mode). */
  readOnly?: boolean;
  /** Chiều cao tối thiểu của vùng soạn thảo (px). */
  minHeight?: number;
  className?: string;
}

interface ToolbarAction {
  label: string;
  title: string;
  command: string;
  value?: string;
  className?: string;
}

const TEXT_ACTIONS: ToolbarAction[] = [
  { label: 'B', title: 'In đậm', command: 'bold', className: 'font-bold' },
  { label: 'I', title: 'In nghiêng', command: 'italic', className: 'italic' },
  { label: 'U', title: 'Gạch chân', command: 'underline', className: 'underline' },
  { label: 'S', title: 'Gạch ngang', command: 'strikeThrough', className: 'line-through' },
];

const BLOCK_ACTIONS: ToolbarAction[] = [
  { label: '¶', title: 'Đoạn văn', command: 'formatBlock', value: 'p' },
  { label: 'H1', title: 'Tiêu đề 1', command: 'formatBlock', value: 'h1' },
  { label: 'H2', title: 'Tiêu đề 2', command: 'formatBlock', value: 'h2' },
  { label: 'H3', title: 'Tiêu đề 3', command: 'formatBlock', value: 'h3' },
  { label: '•', title: 'Danh sách gạch đầu dòng', command: 'insertUnorderedList' },
  { label: '1.', title: 'Danh sách đánh số', command: 'insertOrderedList' },
];

const ALIGN_ACTIONS: ToolbarAction[] = [
  { label: '⇤', title: 'Căn trái', command: 'justifyLeft' },
  { label: '⇔', title: 'Căn giữa', command: 'justifyCenter' },
  { label: '⇥', title: 'Căn phải', command: 'justifyRight' },
];

/**
 * Trình soạn thảo rich text dựa trên `contenteditable`.
 *
 * - Toolbar: in đậm/nghiêng/gạch chân, khối văn bản, căn lề, font, cỡ chữ, màu chữ.
 * - `readOnly` chuyển thành trình hiển thị chỉ đọc.
 * - Light/dark mode: dùng token màu của Tailwind nên tự động đổi theo lớp `dark`.
 */
export function RichDocumentEditor({
  value,
  onChange,
  placeholder = 'Nhập nội dung...',
  readOnly = false,
  minHeight = 320,
  className,
}: RichDocumentEditorProps) {
  const editorRef = React.useRef<HTMLDivElement | null>(null);
  const [fontFamily, setFontFamily] = React.useState<string>('Inter');
  const [fontSize, setFontSize] = React.useState<number>(DEFAULT_FONT_SIZE);

  // Nội dung được điều khiển từ bên ngoài -> cập nhật DOM khi khác với giá trị hiện tại.
  React.useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (editor.innerHTML !== value) {
      editor.innerHTML = value ?? '';
    }
  }, [value]);

  const emitChange = React.useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    onChange(editor.innerHTML);
  }, [onChange]);

  const runCommand = React.useCallback(
    (command: string, commandValue?: string) => {
      const editor = editorRef.current;
      if (!editor || readOnly) return;
      editor.focus();
      document.execCommand(command, false, commandValue);
      emitChange();
    },
    [emitChange, readOnly],
  );

  const handleFontFamily = React.useCallback(
    (family: string) => {
      setFontFamily(family);
      runCommand('fontName', family);
    },
    [runCommand],
  );

  const handleFontSize = React.useCallback(
    (size: number) => {
      setFontSize(size);
      // `execCommand('fontSize')` chỉ nhận 1-7; dùng `<span style="font-size">` cho kích thước thật.
      runCommand('fontSize', '7');
      const editor = editorRef.current;
      if (!editor) return;
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return;

      const range = selection.getRangeAt(0);
      const span = document.createElement('span');
      span.style.fontSize = `${size}px`;
      span.style.fontFamily = fontFamily;
      try {
        range.surroundContents(span);
        selection.removeAllRanges();
        const newRange = document.createRange();
        newRange.selectNodeContents(span);
        selection.addRange(newRange);
        emitChange();
      } catch {
        // Không bọc được (vùng chọn phức tạp) -> bỏ qua, không làm hỏng nội dung.
      }
    },
    [emitChange, fontFamily, runCommand],
  );

  const handleInput = React.useCallback(
    (_event: React.FormEvent<HTMLDivElement>) => {
      emitChange();
    },
    [emitChange],
  );

  const handlePaste = React.useCallback(
    (event: React.ClipboardEvent<HTMLDivElement>) => {
      if (readOnly) return;
      event.preventDefault();
      const text = event.clipboardData.getData('text/plain');
      document.execCommand('insertText', false, text);
      emitChange();
    },
    [emitChange, readOnly],
  );

  if (readOnly) {
    return (
      <div
        className={cn('prose prose-sm max-w-none dark:prose-invert', className)}
        dangerouslySetInnerHTML={{ __html: value ?? '' }}
      />
    );
  }

  return (
    <div
      className={cn(
        'overflow-hidden rounded-md border border-input bg-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-1 border-b border-input bg-muted/40 px-2 py-1.5">
        {TEXT_ACTIONS.map((action) => (
          <ToolbarButton
            key={action.command}
            action={action}
            onClick={() => runCommand(action.command, action.value)}
          />
        ))}

        <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />

        {BLOCK_ACTIONS.map((action) => (
          <ToolbarButton
            key={`${action.command}-${action.value ?? ''}`}
            action={action}
            onClick={() => runCommand(action.command, action.value)}
          />
        ))}

        <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />

        {ALIGN_ACTIONS.map((action) => (
          <ToolbarButton
            key={action.command}
            action={action}
            onClick={() => runCommand(action.command, action.value)}
          />
        ))}

        <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />

        <label className="sr-only" htmlFor="rich-editor-font-family">
          Font chữ
        </label>
        <select
          id="rich-editor-font-family"
          value={fontFamily}
          onChange={(event) => handleFontFamily(event.target.value)}
          className="h-[23px] rounded border border-input bg-background px-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          {FONT_FAMILIES.map((family) => (
            <option key={family} value={family}>
              {family}
            </option>
          ))}
        </select>

        <label className="sr-only" htmlFor="rich-editor-font-size">
          Cỡ chữ
        </label>
        <select
          id="rich-editor-font-size"
          value={fontSize}
          onChange={(event) => handleFontSize(Number(event.target.value))}
          className="h-[23px] rounded border border-input bg-background px-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          {FONT_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}px
            </option>
          ))}
        </select>
      </div>

      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={placeholder}
        data-placeholder={placeholder}
        onInput={handleInput}
        onPaste={handlePaste}
        onBlur={emitChange}
        className={cn(
          'rich-editor-content px-3 py-2 text-sm text-foreground outline-none',
          '[&:empty]:before:content-[attr(data-placeholder)] [&:empty]:before:text-muted-foreground',
        )}
        style={{ minHeight }}
      />
    </div>
  );
}

function ToolbarButton({
  action,
  onClick,
}: {
  action: ToolbarAction;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={action.title}
      aria-label={action.title}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        'min-w-7 rounded px-1.5 py-1 text-xs text-foreground transition-colors hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring',
        action.className,
      )}
    >
      {action.label}
    </button>
  );
}

export default RichDocumentEditor;
