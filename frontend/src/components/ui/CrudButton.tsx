import * as React from 'react';
import {
  Filter,
  ListFilter,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  type LucideIcon,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

/**
 * Các hành động CRUD chuẩn mà CrudButton hỗ trợ.
 * Mỗi hành động có icon + nhãn tiếng Việt đi kèm để dùng được cả khi
 * không bọc trong Tooltip (ví dụ khi hiển thị trong menu).
 */
export type CrudButtonAction =
  | 'create'
  | 'edit'
  | 'delete'
  | 'filter'
  | 'refresh'
  | 'reset'
  | 'view';

interface CrudActionMeta {
  icon: LucideIcon;
  label: string;
}

const CRUD_ACTION_META: Record<CrudButtonAction, CrudActionMeta> = {
  create: { icon: Plus, label: 'Thêm mới' },
  edit: { icon: Pencil, label: 'Sửa' },
  delete: { icon: Trash2, label: 'Xóa' },
  filter: { icon: ListFilter, label: 'Bộ lọc' },
  refresh: { icon: RefreshCw, label: 'Làm mới' },
  reset: { icon: RotateCcw, label: 'Đặt lại' },
  view: { icon: Filter, label: 'Xem' },
};

export interface CrudButtonProps extends Omit<ButtonProps, 'children'> {
  /** Loại hành động CRUD -> quyết định icon mặc định. */
  action: CrudButtonAction;
  /** Nội dung tooltip. Nếu không truyền sẽ dùng nhãn mặc định của action. */
  tooltip?: string;
  /** Ghi đè icon mặc định của action. */
  icon?: LucideIcon;
}

/**
 * Nút hành động CRUD dùng chung: icon theo `action`, tooltip tiếng Việt,
 * hỗ trợ light/dark mode và truy cập bằng bàn phím.
 */
const CrudButton = React.forwardRef<HTMLButtonElement, CrudButtonProps>(
  ({ action, tooltip, icon, className, variant = 'ghost', size = 'sm', ...props }, ref) => {
    const meta = CRUD_ACTION_META[action];
    const Icon = icon ?? meta.icon;
    const label = tooltip ?? meta.label;

    return (
      // TooltipProvider nội bộ để CrudButton dùng được độc lập (không bắt buộc
      // component cha phải bọc provider). Radix cho phép provider lồng nhau.
      <TooltipProvider delayDuration={150}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              ref={ref}
              variant={variant}
              size={size}
              aria-label={label}
              className={cn(className)}
              {...props}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  },
);
CrudButton.displayName = 'CrudButton';

export { CrudButton };
export { CRUD_ACTION_META };
