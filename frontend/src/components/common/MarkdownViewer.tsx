import React, { useMemo } from 'react';
import { cn } from '@/lib/utils';

interface MarkdownViewerProps {
  content?: string | null;
  className?: string;
  emptyText?: string;
}

/**
 * Enterprise MarkdownViewer:
 * Safely parses and renders standard Markdown (Headings, Lists, Code, Blockquotes, Bold, Italic)
 * Prevents raw '###' and Markdown tokens from leaking into user UI.
 */
export const MarkdownViewer: React.FC<MarkdownViewerProps> = ({
  content,
  className,
  emptyText = 'Không có nội dung.',
}) => {
  const elements = useMemo(() => {
    if (!content || !content.trim()) return null;

    const rawLines = content.replace(/\r\n/g, '\n').split('\n');
    const nodes: React.ReactNode[] = [];
    let inCodeBlock = false;
    let codeBlockLang = '';
    let codeBlockLines: string[] = [];
    let currentList: { type: 'ul' | 'ol'; items: string[] } | null = null;

    const flushList = (key: string) => {
      if (!currentList) return;
      if (currentList.type === 'ul') {
        nodes.push(
          <ul key={key} className="list-disc list-inside space-y-1 my-2 text-slate-800 dark:text-slate-200">
            {currentList.items.map((it, i) => (
              <li key={i} className="leading-relaxed">
                {renderInline(it)}
              </li>
            ))}
          </ul>
        );
      } else {
        nodes.push(
          <ol key={key} className="list-decimal list-inside space-y-1 my-2 text-slate-800 dark:text-slate-200">
            {currentList.items.map((it, i) => (
              <li key={i} className="leading-relaxed">
                {renderInline(it)}
              </li>
            ))}
          </ol>
        );
      }
      currentList = null;
    };

    const flushCodeBlock = (key: string) => {
      nodes.push(
        <div key={key} className="my-2.5 rounded-lg overflow-hidden border border-slate-700/80 bg-slate-900 text-slate-100">
          {codeBlockLang && (
            <div className="px-3 py-1 bg-slate-800 text-[10px] uppercase font-mono font-bold text-slate-400 border-b border-slate-700">
              {codeBlockLang}
            </div>
          )}
          <pre className="p-3 font-mono text-xs overflow-x-auto leading-relaxed">
            <code>{codeBlockLines.join('\n')}</code>
          </pre>
        </div>
      );
      codeBlockLines = [];
      codeBlockLang = '';
      inCodeBlock = false;
    };

    rawLines.forEach((line, index) => {
      const trimmed = line.trim();

      // Check code block fences
      if (trimmed.startsWith('```')) {
        if (inCodeBlock) {
          flushCodeBlock(`code-${index}`);
        } else {
          if (currentList) flushList(`list-before-code-${index}`);
          inCodeBlock = true;
          codeBlockLang = trimmed.slice(3).trim();
          codeBlockLines = [];
        }
        return;
      }

      if (inCodeBlock) {
        codeBlockLines.push(line);
        return;
      }

      // Check lists
      const ulMatch = line.match(/^(\s*)[-*+]\s+(.*)$/);
      if (ulMatch) {
        if (currentList && currentList.type !== 'ul') {
          flushList(`list-switch-${index}`);
        }
        if (!currentList) {
          currentList = { type: 'ul', items: [] };
        }
        currentList.items.push(ulMatch[2]);
        return;
      }

      const olMatch = line.match(/^(\s*)\d+\.\s+(.*)$/);
      if (olMatch) {
        if (currentList && currentList.type !== 'ol') {
          flushList(`list-switch-${index}`);
        }
        if (!currentList) {
          currentList = { type: 'ol', items: [] };
        }
        currentList.items.push(olMatch[2]);
        return;
      }

      // If line is not list item, flush active list
      if (currentList) {
        flushList(`list-end-${index}`);
      }

      // Empty lines
      if (!trimmed) {
        nodes.push(<div key={`empty-${index}`} className="h-2" />);
        return;
      }

      // Headings
      if (trimmed.startsWith('#### ')) {
        nodes.push(
          <h5 key={`h4-${index}`} className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-2.5 mb-1 uppercase tracking-wide">
            {renderInline(trimmed.slice(5))}
          </h5>
        );
        return;
      }
      if (trimmed.startsWith('### ')) {
        nodes.push(
          <h4 key={`h3-${index}`} className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-3 mb-1.5 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-sky-400 inline-block" />
            <span>{renderInline(trimmed.slice(4))}</span>
          </h4>
        );
        return;
      }
      if (trimmed.startsWith('## ')) {
        nodes.push(
          <h3 key={`h2-${index}`} className="text-base font-extrabold text-slate-900 dark:text-slate-100 mt-3.5 mb-1.5 pb-1 border-b border-slate-200/70 dark:border-slate-800">
            {renderInline(trimmed.slice(3))}
          </h3>
        );
        return;
      }
      if (trimmed.startsWith('# ')) {
        nodes.push(
          <h2 key={`h1-${index}`} className="text-lg font-black text-slate-900 dark:text-slate-100 mt-4 mb-2 pb-1.5 border-b border-slate-300 dark:border-slate-700">
            {renderInline(trimmed.slice(2))}
          </h2>
        );
        return;
      }

      // Blockquotes
      if (trimmed.startsWith('> ')) {
        nodes.push(
          <blockquote key={`bq-${index}`} className="pl-3 py-1 my-1.5 border-l-3 border-blue-500 bg-blue-50/40 dark:bg-blue-950/20 text-slate-700 dark:text-slate-300 italic text-xs rounded-r">
            {renderInline(trimmed.slice(2))}
          </blockquote>
        );
        return;
      }

      // Normal paragraph
      nodes.push(
        <p key={`p-${index}`} className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed my-1">
          {renderInline(line)}
        </p>
      );
    });

    if (inCodeBlock) {
      flushCodeBlock('code-end');
    }
    if (currentList) {
      flushList('list-end-final');
    }

    return nodes;
  }, [content]);

  if (!content || !content.trim()) {
    return <span className="italic text-slate-400 text-xs">{emptyText}</span>;
  }

  return (
    <div className={cn('markdown-body space-y-1 text-xs leading-relaxed', className)}>
      {elements}
    </div>
  );
};

/**
 * Inline markdown parser: handles **bold**, *italic*, and `code`
 */
function renderInline(text: string): React.ReactNode {
  // Split tokens by code, bold, italic
  const parts: React.ReactNode[] = [];
  // Regex matches `inline code`, **bold**, *italic*
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code key={match.index} className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-rose-600 dark:text-rose-400 font-mono text-[11px] font-semibold border border-slate-200 dark:border-slate-700">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={match.index} className="font-bold text-slate-900 dark:text-slate-100">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={match.index} className="italic text-slate-800 dark:text-slate-200">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : text;
}

export default MarkdownViewer;

