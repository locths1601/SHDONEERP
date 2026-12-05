import { Plus, Trash2, BookOpen } from 'lucide-react';
import { Button } from '../../../components/common/Button';
import { CustomSelect } from '../../../components/common/CustomSelect';

export interface SubGridColumn {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'date';
  width?: string;
  options?: { label: string; value: any }[];
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  required?: boolean;
}

interface RepeatableSubGridProps<T = any> {
  title?: string;
  description?: string;
  items: T[];
  onChange: (items: T[]) => void;
  columns: SubGridColumn[];
  onAddNewRow?: () => T;
  maxRows?: number;
  readOnly?: boolean;
  emptyMessage?: string;
  addButtonLabel?: string;
}

export function RepeatableSubGrid<T extends Record<string, any>>({
  title,
  description,
  items,
  onChange,
  columns,
  onAddNewRow,
  maxRows = 10,
  readOnly = false,
  emptyMessage = 'Chưa có bản ghi nào.',
  addButtonLabel = 'Thêm dòng mới',
}: RepeatableSubGridProps<T>) {
  const handleAdd = () => {
    if (readOnly || items.length >= maxRows) return;
    let newRow: any = {};
    if (onAddNewRow) {
      newRow = onAddNewRow();
    } else {
      columns.forEach((col) => {
        if (col.type === 'number') newRow[col.key] = 0;
        else if (col.type === 'date') newRow[col.key] = new Date().toISOString().substring(0, 10);
        else if (col.type === 'select' && col.options && col.options.length > 0)
          newRow[col.key] = col.options[0].value;
        else newRow[col.key] = '';
      });
    }
    onChange([...items, newRow]);
  };

  const handleRemove = (index: number) => {
    if (readOnly) return;
    const next = items.filter((_, idx) => idx !== index);
    onChange(next);
  };

  const handleCellChange = (index: number, key: string, value: any) => {
    if (readOnly) return;
    const next = items.map((row, idx) => {
      if (idx === index) {
        return { ...row, [key]: value };
      }
      return row;
    });
    onChange(next);
  };

  return (
    <div className="bg-white dark:bg-slate-850 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          {title && (
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              <BookOpen className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span title={description || undefined}>
                {title} ({items.length}
                {maxRows ? `/${maxRows}` : ''})
              </span>
            </div>
          )}
          {description && !title && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{description}</p>
          )}
        </div>

        {!readOnly && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAdd}
            disabled={items.length >= maxRows}
            className="text-xs h-7.5 gap-1.5 px-2.5 text-blue-600 border-blue-200 hover:bg-blue-50 dark:hover:bg-blue-900/20"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{addButtonLabel}</span>
          </Button>
        )}
      </div>

      {/* Sub-grid Table */}
      {items.length === 0 ? (
        // Trạng thái trống gọn một dòng: nút "Thêm" đã có ở góc phải tiêu đề
        <div className="flex items-center justify-center gap-2 py-2.5 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50/50 dark:bg-slate-900/30">
          <BookOpen className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
          <p className="text-xs text-slate-500 dark:text-slate-400">{emptyMessage}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
          <table className="w-full text-xs text-left text-slate-700 dark:text-slate-300">
            <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-2 px-3 w-10 text-center">#</th>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    style={{ width: col.width }}
                    className="py-2 px-3 text-slate-700 dark:text-slate-300"
                  >
                    {col.label}
                    {col.required && <span className="text-red-500 ml-0.5">*</span>}
                  </th>
                ))}
                {!readOnly && <th className="py-2 px-3 w-12 text-center">Xóa</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-850">
              {items.map((row, idx) => (
                <tr
                  key={row.id || idx}
                  className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <td className="py-1.5 px-3 text-center font-mono text-[11px] text-slate-400">
                    {idx + 1}
                  </td>
                  {columns.map((col) => {
                    const cellVal = row[col.key];

                    return (
                      <td key={col.key} className="py-1.5 px-2">
                        {col.type === 'select' ? (
                          <CustomSelect
                            size="sm"
                            ariaLabel={col.label}
                            value={cellVal ?? ''}
                            disabled={readOnly}
                            onChange={(v) => handleCellChange(idx, col.key, v)}
                            options={(col.options ?? []).map((opt) => ({ value: opt.value, label: opt.label }))}
                          />
                        ) : col.type === 'date' ? (
                          <input
                            type="date"
                            value={cellVal ? String(cellVal).substring(0, 10) : ''}
                            readOnly={readOnly}
                            onChange={(e) => handleCellChange(idx, col.key, e.target.value)}
                            className="w-full px-2 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        ) : col.type === 'number' ? (
                          <input
                            type="number"
                            min={col.min}
                            max={col.max}
                            step={col.step ?? 'any'}
                            value={cellVal ?? ''}
                            readOnly={readOnly}
                            placeholder={col.placeholder || '0'}
                            onChange={(e) => {
                              const val = e.target.value;
                              handleCellChange(idx, col.key, val === '' ? 0 : Number(val));
                            }}
                            className="w-full px-2 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        ) : (
                          <input
                            type="text"
                            value={cellVal ?? ''}
                            readOnly={readOnly}
                            placeholder={col.placeholder || ''}
                            onChange={(e) => handleCellChange(idx, col.key, e.target.value)}
                            className="w-full px-2 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        )}
                      </td>
                    );
                  })}

                  {!readOnly && (
                    <td className="py-1.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleRemove(idx)}
                        className="p-1 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded transition-colors"
                        title="Xóa dòng này"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
