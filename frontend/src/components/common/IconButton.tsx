import React from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: React.ReactNode | React.ComponentType<{ className?: string }>;
  label: string;
  variant?: 'default' | 'secondary' | 'ghost' | 'destructive' | 'outline';
  size?: 'xs' | 'sm' | 'default' | 'lg';
  loading?: boolean;
}

export function IconButton({
  icon,
  label,
  variant = 'ghost',
  size = 'default',
  loading = false,
  disabled,
  className,
  ...props
}: IconButtonProps) {
  const sizeClasses = {
    xs: 'h-[23px] w-[23px] text-xs',
    sm: 'h-[26px] w-[26px] text-xs',
    default: 'h-[30px] w-[30px] text-[13px]',
    lg: 'h-[33px] w-[33px] text-sm',
  };

  const iconSizeClass = size === 'xs' ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0';

  const renderIcon = (iconInput: React.ReactNode | React.ComponentType<{ className?: string }>) => {
    if (!iconInput) return null;
    if (React.isValidElement(iconInput)) return iconInput;
    if (
      typeof iconInput === 'function' ||
      (typeof iconInput === 'object' && iconInput !== null && '$$typeof' in (iconInput as any))
    ) {
      const IconComponent = iconInput as React.ComponentType<{ className?: string }>;
      return <IconComponent className={iconSizeClass} />;
    }
    return iconInput as React.ReactNode;
  };

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={variant}
          size="icon"
          disabled={disabled || loading}
          className={cn(
            'group inline-flex items-center justify-center rounded-md',
            sizeClasses[size],
            className
          )}
          aria-label={label}
          title={props.title ?? label}
          {...props}
        >
          {loading ? <Loader2 className={cn(iconSizeClass, 'animate-spin')} /> : renderIcon(icon)}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="text-xs">{label}</TooltipContent>
    </Tooltip>
  );
}
