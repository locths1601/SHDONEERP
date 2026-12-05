import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useRelationTargets } from '../hooks';
import type { RelationTarget } from '../types';

export interface EntityPickerValue {
  id: string;
  name: string;
  code?: string | null;
}

interface EntityPickerProps {
  /** Mã loại thực thể (USER, STUDENT, ORG_UNIT, PARTNER…) — tra cứu qua sp_Task_RelationTarget_Search. */
  entityType: string;
  value?: EntityPickerValue | null;
  onChange: (value: EntityPickerValue | null, raw?: RelationTarget) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  className?: string;
}

/** Ô chọn thực thể có tìm kiếm phía máy chủ (debounce 300ms). */
export const EntityPicker: React.FC<EntityPickerProps> = ({
  entityType,
  value,
  onChange,
  label,
  placeholder = 'Gõ để tìm…',
  disabled,
  required,
  error,
  className,
}) => {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const { data = [], isFetching, isError } = useRelationTargets(entityType, q, open);

  return (
    <div ref={boxRef} className={cn('relative min-w-0', className)}>
      {label && (
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
          {label}
          {required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}
      {value && !open ? (
        <div
          className={cn(
            'flex items-center gap-2 h-[30px] px-3 rounded-md border bg-white dark:bg-slate-900 text-[13px]',
            error ? 'border-red-400' : 'border-slate-300 dark:border-slate-700',
            disabled && 'opacity-60'
          )}
        >
          <button
            type="button"
            className="flex-1 min-w-0 text-left truncate"
            disabled={disabled}
            onClick={() => setOpen(true)}
            title={value.name}
          >
            {value.name}
            {value.code && <span className="ml-1.5 text-xs text-slate-400">{value.code}</span>}
          </button>
          {!disabled && (
            <button type="button" aria-label="Bỏ chọn" className="text-slate-400 hover:text-slate-600" onClick={() => onChange(null)}>
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      ) : (
        <div className="relative">
          <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            type="text"
            value={text}
            disabled={disabled}
            autoFocus={open && Boolean(value)}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setText(e.target.value);
              setOpen(true);
            }}
            placeholder={placeholder}
            aria-label={label || placeholder}
            className={cn(
              'w-full h-[30px] pl-8 pr-8 rounded-md border bg-white dark:bg-slate-900 text-[13px] outline-none focus:ring-2 focus:ring-sky-500/40',
              error ? 'border-red-400' : 'border-slate-300 dark:border-slate-700'
            )}
          />
          {isFetching && <Loader2 className="w-4 h-4 absolute right-2.5 top-1/2 -translate-y-1/2 animate-spin text-slate-400" />}
        </div>
      )}
      {open && (
        <div className="absolute z-50 mt-1 w-full max-h-64 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg">
          {isError && <div className="px-3 py-2 text-sm text-red-600">Không tải được danh sách.</div>}
          {!isError && !isFetching && data.length === 0 && (
            <div className="px-3 py-2 text-sm text-slate-500">Không có kết quả phù hợp.</div>
          )}
          {data.map((item) => (
            <button
              key={item.entityId}
              type="button"
              className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 min-w-0"
              onClick={() => {
                onChange({ id: item.entityId, name: item.name, code: item.code }, item);
                setText('');
                setOpen(false);
              }}
            >
              <div className="text-sm truncate">
                {item.name}
                {item.code && <span className="ml-1.5 text-xs text-slate-400">{item.code}</span>}
              </div>
              {item.subTitle && <div className="text-xs text-slate-500 truncate">{item.subTitle}</div>}
            </button>
          ))}
        </div>
      )}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
};

/** Chọn người dùng / nhân viên. */
export const UserPicker: React.FC<Omit<EntityPickerProps, 'entityType'>> = (props) => (
  <EntityPicker entityType="USER" placeholder="Tìm theo tên, mã NV, email…" {...props} />
);
