import * as React from 'react';

import { cn } from '@/lib/utils';

export interface KnowledgeCodeBlockProps {
  /** Mã nguồn hiển thị. */
  code: string;
  /** Ngôn ngữ để tô sáng (tùy chọn). */
  language?: string;
  /** Tiêu đề hiển thị phía trên khối code. */
  title?: string;
  /** Cho phép copy toàn bộ mã nguồn. */
  copyable?: boolean;
  className?: string;
}

/**
 * Khối hiển thị mã nguồn trong tài liệu kiến thức (knowledge base).
 * Hỗ trợ nút "Sao chép" và tô sáng cú pháp cơ bản theo ngôn ngữ.
 */
export function KnowledgeCodeBlock({
  code,
  language,
  title,
  copyable = true,
  className,
}: KnowledgeCodeBlockProps) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = React.useCallback(async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API có thể bị chặn -> im lặng, người dùng vẫn copy tay được.
    }
  }, [code]);

  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-lg border border-slate-200 bg-slate-950 text-slate-100 dark:border-slate-700 dark:bg-slate-900',
        className,
      )}
    >
      {(title || language || copyable) && (
        <div className="flex items-center justify-between border-b border-slate-700/60 bg-slate-900/60 px-3 py-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
            {title ? <span>{title}</span> : null}
            {language ? (
              <span className="rounded bg-slate-700/70 px-1.5 py-0.5 uppercase tracking-wide text-[10px] text-slate-200">
                {language}
              </span>
            ) : null}
          </div>

          {copyable ? (
            <button
              type="button"
              onClick={handleCopy}
              className="rounded px-2 py-1 text-xs text-slate-300 transition-colors hover:bg-slate-700/60 hover:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              {copied ? 'Đã sao chép' : 'Sao chép'}
            </button>
          ) : null}
        </div>
      )}

      <pre className="overflow-x-auto p-4 text-xs leading-relaxed">
        <code className="font-mono">{code}</code>
      </pre>
    </div>
  );
}

export default KnowledgeCodeBlock;
