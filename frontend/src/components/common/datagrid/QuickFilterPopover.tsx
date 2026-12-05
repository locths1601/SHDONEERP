import { useCallback, useMemo } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  JiraFilterPopover,
  type JiraFilterCustomField,
  type JiraSavedFilterPreset,
} from './JiraFilterPopover';

export interface QuickFilterOption {
  value: string | number;
  label: string;
  sublabel?: string;
}

export interface QuickFilterField {
  /** Khoá trong object query của màn hình (vd: 'status'). */
  id: string;
  label: string;
  icon?: LucideIcon;
  /** Danh sách giá trị; KHÔNG cần mục "Tất cả" — bỏ chọn = tất cả. */
  options?: QuickFilterOption[];
  /** Trình chỉnh sửa tuỳ biến (khoảng ngày, nhập text...). */
  renderEditor?: JiraFilterCustomField['renderEditor'];
  /** Ghi đè cách xác định trường đang lọc. */
  isActive?: (value: unknown) => boolean;
  /** Các khoá khác trong query thuộc về trường này (xoá cùng khi bỏ lọc, vd: dateFrom/dateTo). */
  relatedKeys?: string[];
}

export interface QuickFilterPopoverProps<TQuery extends object> {
  query: TQuery;
  fields: QuickFilterField[];
  /** Nhận patch chỉ chứa các khoá lọc; màn hình tự gộp và đưa về trang 1. */
  onChange: (patch: Partial<TQuery>) => void;
  /** Mặc định: đặt tất cả khoá lọc về undefined. */
  onReset?: () => void;
  /** Khoá localStorage cho "Bộ lọc đã lưu" của màn hình. */
  storageKey: string;
  presets?: JiraSavedFilterPreset[];
  matchCount?: number;
  triggerLabel?: string;
  defaultPinnedFieldIds?: string[];
  className?: string;
}

const defaultIsActive = (v: unknown) =>
  v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0);

/**
 * Bộ lọc chuẩn cho các màn hình danh sách, dựa trên JiraFilterPopover:
 * cột trái là danh sách trường, cột phải là giá trị; hỗ trợ lưu bộ lọc và Shift + F.
 * Ô tìm kiếm vẫn nằm trên thanh công cụ, không đưa vào đây.
 */
export function QuickFilterPopover<TQuery extends object>({
  query,
  fields,
  onChange,
  onReset,
  storageKey,
  presets,
  matchCount,
  triggerLabel,
  defaultPinnedFieldIds,
  className,
}: QuickFilterPopoverProps<TQuery>) {
  const q = query as Record<string, unknown>;

  const allKeys = useMemo(
    () => fields.flatMap((f) => [f.id, ...(f.relatedKeys ?? [])]),
    [fields]
  );

  // Chỉ đưa các khoá lọc vào state, để "Lưu bộ lọc" không lưu kèm trang/sắp xếp/tìm kiếm.
  const state = useMemo(() => {
    const s: Record<string, unknown> = {};
    for (const k of allKeys) s[k] = q[k];
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allKeys, ...allKeys.map((k) => q[k])]);

  const emitChange = useCallback(
    (patch: Record<string, unknown>) => {
      const clean: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(patch)) {
        if (allKeys.includes(k)) clean[k] = v;
      }
      onChange(clean as Partial<TQuery>);
    },
    [allKeys, onChange]
  );

  const customFields = useMemo<JiraFilterCustomField[]>(
    () =>
      fields.map((f) => {
        const value = q[f.id];
        const active = (f.isActive ?? defaultIsActive)(value);
        const relatedActive = (f.relatedKeys ?? []).some((k) => defaultIsActive(q[k]));
        return {
          id: f.id,
          label: f.label,
          icon: f.icon,
          options: f.options,
          hasActive: active || relatedActive,
          badgeText: active || relatedActive ? '1' : undefined,
          renderEditor: f.renderEditor,
          onClear: () => {
            const patch: Record<string, unknown> = { [f.id]: undefined };
            for (const k of f.relatedKeys ?? []) patch[k] = undefined;
            emitChange(patch);
          },
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fields, emitChange, state]
  );

  const activeCount = customFields.filter((f) => f.hasActive).length;

  const handleReset = () => {
    if (onReset) return onReset();
    const patch: Record<string, unknown> = {};
    for (const k of allKeys) patch[k] = undefined;
    emitChange(patch);
  };

  return (
    <JiraFilterPopover
      customFields={customFields}
      state={state}
      onChange={emitChange}
      onReset={handleReset}
      activeCount={activeCount}
      storageKey={storageKey}
      presets={presets}
      matchCount={matchCount}
      triggerLabel={triggerLabel}
      defaultPinnedFieldIds={defaultPinnedFieldIds ?? fields.map((f) => f.id)}
      className={className}
    />
  );
}
