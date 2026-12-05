import { useState, useEffect } from 'react';
import { X, Check } from 'lucide-react';
import { Button } from '../../../components/common/Button';
import { RepeatableSubGrid, SubGridColumn } from './RepeatableSubGrid';

interface QuickEntryCollectionEditorModalProps<T = any> {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  columns: SubGridColumn[];
  items: T[];
  onSave: (items: T[]) => void;
  maxRows?: number;
  readOnly?: boolean;
}

export function QuickEntryCollectionEditorModal<T extends Record<string, any>>({
  isOpen,
  onClose,
  title,
  subtitle,
  columns,
  items,
  onSave,
  maxRows = 10,
  readOnly = false,
}: QuickEntryCollectionEditorModalProps<T>) {
  const [localItems, setLocalItems] = useState<T[]>([]);

  useEffect(() => {
    if (isOpen) {
      setLocalItems(JSON.parse(JSON.stringify(items || [])));
    }
  }, [isOpen, items]);

  if (!isOpen) return null;

  const handleConfirm = () => {
    onSave(localItems);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 max-h-[70vh] overflow-y-auto">
          <RepeatableSubGrid<T>
            items={localItems}
            onChange={setLocalItems}
            columns={columns}
            maxRows={maxRows}
            readOnly={readOnly}
          />
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 bg-slate-50 dark:bg-slate-850/50 border-t border-slate-100 dark:border-slate-800">
          <Button variant="outline" size="sm" onClick={onClose}>
            Hủy
          </Button>
          {!readOnly && (
            <Button size="sm" onClick={handleConfirm} className="gap-1.5">
              <Check className="w-4 h-4" />
              <span>Xác nhận & Cập nhật</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
