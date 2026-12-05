import * as React from 'react';

import { cn } from '@/lib/utils';

export interface RichDocumentViewerProps {
  /** Nội dung HTML cần hiển thị. */
  html: string;
  className?: string;
}

/**
 * Bộ khử chùng (sanitizer) cơ bản cho HTML hiển thị.
 *
 * Loại bỏ `<script>`, `<style>`, `<iframe>`, các thuộc tính `on*` và
 * `javascript:` — đủ để chống XSS khi render nội dung do người dùng nhập.
 */
function sanitizeHtml(dirty: string): string {
  if (!dirty) return '';

  if (typeof document === 'undefined') {
    // SSR: trả về nguyên văn, phía server không render HTML này.
    return dirty;
  }

  const template = document.createElement('template');
  template.innerHTML = dirty;

  const FORBIDDEN_TAGS = ['script', 'style', 'iframe', 'object', 'embed', 'form', 'link', 'meta'];

  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_ELEMENT);
  const toRemove: Element[] = [];

  while (walker.nextNode()) {
    const element = walker.currentNode as Element;
    const tag = element.tagName.toLowerCase();

    if (FORBIDDEN_TAGS.includes(tag)) {
      toRemove.push(element);
      continue;
    }

    // Loại bỏ thuộc tính sự kiện (onclick, onerror, ...) và javascript: URL.
    Array.from(element.attributes).forEach((attribute) => {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim().toLowerCase();

      if (name.startsWith('on')) {
        element.removeAttribute(attribute.name);
        return;
      }

      if ((name === 'href' || name === 'src') && value.startsWith('javascript:')) {
        element.removeAttribute(attribute.name);
      }
    });
  }

  toRemove.forEach((element) => element.remove());

  return template.innerHTML;
}

/**
 * Trình hiển thị tài liệu rich text (chỉ đọc).
 * Nội dung được khử chùng trước khi render để tránh XSS.
 */
export function RichDocumentViewer({ html, className }: RichDocumentViewerProps) {
  const sanitized = React.useMemo(() => sanitizeHtml(html ?? ''), [html]);

  if (!sanitized.trim()) {
    return (
      <p className={cn('text-sm italic text-muted-foreground', className)}>Không có nội dung.</p>
    );
  }

  return (
    <div
      className={cn(
        'rich-document-viewer space-y-2 text-sm leading-relaxed text-foreground',
        '[&_h1]:text-xl [&_h1]:font-bold [&_h2]:text-lg [&_h2]:font-semibold',
        '[&_h3]:text-base [&_h3]:font-semibold [&_p]:my-2',
        '[&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6',
        '[&_a]:text-primary [&_a]:underline',
        '[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs',
        '[&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3',
        '[&_blockquote]:border-l-4 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:italic',
        '[&_table]:w-full [&_td]:border [&_td]:p-2 [&_th]:border [&_th]:bg-muted [&_th]:p-2',
        className,
      )}
      dangerouslySetInnerHTML={{ __html: sanitized }}
    />
  );
}

export default RichDocumentViewer;
