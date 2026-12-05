import React from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const isActionObject = (a: unknown): a is { label: string; onClick: () => void; icon?: React.ReactNode } =>
  typeof a === 'object' && a !== null && !React.isValidElement(a) && 'onClick' in a && 'label' in a;

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  action?: { label: string; onClick: () => void; icon?: React.ReactNode } | React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('border-dashed border-border/70 p-8 sm:p-10 short:p-6 text-center bg-transparent shadow-none', className)}>
      {icon && (
        <div className="mx-auto mb-3 short:mb-2 flex h-11 w-11 short:h-9 short:w-9 items-center justify-center rounded-xl bg-muted/70 text-muted-foreground">
          {icon}
        </div>
      )}
      <h3 className="text-sm sm:text-base font-semibold text-foreground">{title}</h3>
      {description && <p className="mt-1 text-xs sm:text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">{description}</p>}
      {action != null && action !== false && (
        isActionObject(action) ? (
          <Button type="button" onClick={action.onClick} className="mt-4 short:mt-3" size="sm">
            {action.icon && <span className="mr-1.5">{action.icon}</span>}
            {action.label}
          </Button>
        ) : (
          <div className="mt-4 short:mt-3 flex justify-center">{action as React.ReactNode}</div>
        )
      )}
    </Card>
  );
}
