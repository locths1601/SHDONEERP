import React, { useState } from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { History, Pencil, X } from 'lucide-react';
import { Button, Skeleton } from '@/components/common';
import { enterToNext } from '@/lib/enterToNext';
import { formatDateTime, useFieldHistory, type FieldHistoryMarker } from '../api';

/**
 * Thẻ sửa tại chỗ (HRM-EMP-001 mục 9.2): mỗi thẻ có nút ✏ riêng, Lưu / Hủy ngay trên thẻ, Enter sang ô kế tiếp.
 */
interface ProfileCardProps {
  title: string;
  icon?: React.ReactNode;
  /** Bật nút ✏ (có quyền sửa). */
  canEdit?: boolean;
  editing?: boolean;
  onEdit?: () => void;
  onCancel?: () => void;
  onSave?: () => void;
  saving?: boolean;
  /** Lý do chưa lưu được (hiện cạnh nút Lưu, nút bị khóa). */
  saveBlockedReason?: string | null;
  /** Nút phụ trên đầu thẻ (vd. "+ Thêm người thân"). */
  headerAction?: React.ReactNode;
  /** Lịch sử cả thẻ (🕘 cạnh tiêu đề). */
  history?: { employeeId: string; fieldKey: string; markers: FieldHistoryMarker[] };
  editLabel?: string;
  children: React.ReactNode;
  editor?: React.ReactNode;
}

export const ProfileCard: React.FC<ProfileCardProps> = ({
  title, icon, canEdit, editing, onEdit, onCancel, onSave, saving, saveBlockedReason, headerAction, history, editLabel, children, editor,
}) => (
  <article className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition-colors hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700">
    <header className="mb-3 flex items-center gap-2">
      <h3 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
        {icon && (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50/80 dark:bg-slate-800">
            {icon}
          </span>
        )}
        <span className="truncate">{title}</span>
      </h3>
      {history && <FieldHistoryButton {...history} label={title} />}
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {!editing && headerAction}
        {canEdit && !editing && onEdit && (
          <Button variant="ghost" size="sm" onClick={onEdit} aria-label={editLabel ?? `Sửa ${title.toLowerCase()}`} className="gap-1">
            <Pencil className="h-4 w-4" />
            <span className="hidden sm:inline">Sửa</span>
          </Button>
        )}
      </div>
    </header>
    {editing && editor ? (
      <div onKeyDown={enterToNext}>
        {editor}
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          {saveBlockedReason && <span className="mr-auto text-sm text-amber-700 dark:text-amber-300">{saveBlockedReason}</span>}
          <Button variant="outline" size="md" onClick={onCancel} disabled={saving}>Hủy</Button>
          <Button size="md" onClick={onSave} isLoading={saving} disabled={Boolean(saveBlockedReason)}>Lưu</Button>
        </div>
      </div>
    ) : (
      children
    )}
  </article>
);

/** Một dòng "nhãn — giá trị" ở chế độ xem, có 🕘 nếu ô từng được sửa. */
export const InfoLine: React.FC<{
  label: string;
  value?: React.ReactNode;
  history?: { employeeId: string; fieldKey: string; markers: FieldHistoryMarker[] };
}> = ({ label, value, history }) => (
  <div className="flex items-start justify-between gap-3 py-2 text-sm">
    <span className="shrink-0 text-slate-500 dark:text-slate-400">{label}</span>
    <span className="flex min-w-0 items-center justify-end gap-1 text-right font-medium tabular-nums text-slate-800 dark:text-slate-100">
      {value === undefined || value === null || value === '' ? <span className="font-normal text-slate-400">—</span> : value}
      {history && <FieldHistoryButton {...history} label={label} />}
    </span>
  </div>
);

const hasHistory = (markers: FieldHistoryMarker[], fieldKey: string) =>
  markers.some((m) => m.fieldKey === fieldKey || m.fieldKey.startsWith(`${fieldKey}.`));

/** 🕘 — xem lịch sử một ô: giá trị cũ, ai sửa, ngày nào, lý do. Chỉ hiện khi ô đã từng được sửa. */
export const FieldHistoryButton: React.FC<{ employeeId: string; fieldKey: string; markers: FieldHistoryMarker[]; label: string }> = ({
  employeeId, fieldKey, markers, label,
}) => {
  const [open, setOpen] = useState(false);
  const { data = [], isLoading } = useFieldHistory(employeeId, fieldKey, open);
  if (!hasHistory(markers, fieldKey)) return null;
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button type="button" tabIndex={-1} aria-label={`Lịch sử ${label.toLowerCase()}`} title="Xem lịch sử sửa"
          className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800">
          <History className="h-3.5 w-3.5" />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content align="end" sideOffset={6} collisionPadding={12}
          className="z-50 w-[min(92vw,380px)] rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-semibold text-slate-800 dark:text-slate-100">Lịch sử: {label}</span>
            <PopoverPrimitive.Close className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200" aria-label="Đóng"><X className="h-4 w-4" /></PopoverPrimitive.Close>
          </div>
          {isLoading ? (
            <div className="space-y-2" role="status" aria-busy="true" aria-label="Đang tải lịch sử">
              <Skeleton className="h-11 w-full rounded-lg" />
              <Skeleton className="h-11 w-full rounded-lg" />
            </div>
          ) : data.length === 0 ? (
            <p className="text-slate-500">Chưa có lần sửa nào.</p>
          ) : (
            <ol className="max-h-72 space-y-2 overflow-y-auto">
              {data.map((h) => (
                <li key={h.id} className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                  <div className="text-xs text-slate-500">
                    {formatDateTime(h.changedAtUtc)} · {h.changedByName}
                    {fieldKey.includes('.') ? '' : ` · ${h.fieldLabel}`}
                  </div>
                  <div className="mt-0.5 break-words text-slate-800 dark:text-slate-100">
                    <span className="text-slate-500 line-through decoration-slate-400">{h.oldValue ?? '(trống)'}</span>
                    <span className="mx-1 text-slate-400">→</span>
                    <span className="font-medium">{h.newValue ?? '(trống)'}</span>
                  </div>
                  {h.reasonLabel && (
                    <div className="mt-0.5 text-xs text-amber-800 dark:text-amber-300">
                      Lý do: {h.reasonLabel}{h.reasonNote ? ` — ${h.reasonNote}` : ''}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
};
