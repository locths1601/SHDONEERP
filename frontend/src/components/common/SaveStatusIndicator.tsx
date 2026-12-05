import { useEffect, useRef, useState } from 'react';
import { useIsMutating } from '@tanstack/react-query';
import { Check, Loader2 } from 'lucide-react';
import { registerSavedSurface } from '@/lib/notify';
import { cn } from '@/lib/utils';

const SHOW_MS = 2500;

/**
 * Inline save status for an editing surface (task drawer header…):
 * "Đang lưu…" while a mutation is in flight, then "✓ <message>" briefly.
 * While mounted it receives every `toast.saved(...)`, so quick edits give
 * feedback right where the user is working instead of a corner toast.
 */
export function SaveStatusIndicator({ className }: { className?: string }) {
  const pending = useIsMutating() > 0;
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const unregister = registerSavedSurface((msg) => {
      clearTimeout(timer.current);
      setMessage(msg);
      timer.current = setTimeout(() => setMessage(null), SHOW_MS);
    });
    return () => {
      unregister();
      clearTimeout(timer.current);
    };
  }, []);

  const state = pending ? 'pending' : message ? 'saved' : 'idle';

  return (
    <span
      role="status"
      aria-live="polite"
      data-state={state}
      className={cn(
        'inline-flex items-center gap-1 max-w-[16rem] text-[11px] font-medium transition-opacity duration-300',
        state === 'idle' ? 'opacity-0 pointer-events-none' : 'opacity-100',
        state === 'saved' ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground',
        className,
      )}
    >
      {state === 'pending' && (
        <>
          <Loader2 className="h-3 w-3 animate-spin shrink-0" />
          <span>Đang lưu…</span>
        </>
      )}
      {state === 'saved' && (
        <>
          <Check className="h-3 w-3 shrink-0" />
          <span className="truncate" title={message ?? undefined}>{message}</span>
        </>
      )}
    </span>
  );
}
