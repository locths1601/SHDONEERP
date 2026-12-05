import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface CopyButtonProps {
  value: string;
  label?: string;
  className?: string;
}

/** Nút sao chép nhỏ gọn, có phản hồi trực quan + toast. */
export const CopyButton: React.FC<CopyButtonProps> = ({ value, label = 'giá trị', className }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(`Đã sao chép ${label}`);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Trình duyệt không cho phép sao chép');
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Sao chép ${label}`}
      aria-label={`Sao chép ${label}`}
      className={cn(
        'inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer shrink-0',
        className
      )}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
};
