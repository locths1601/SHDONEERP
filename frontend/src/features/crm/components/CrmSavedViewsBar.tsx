import React from 'react';
import { Bookmark, BookmarkPlus, Check, ChevronDown, Globe2, Lock, Pencil, RotateCcw, Save, Star, StarOff, Trash2, Users } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import type { SavedViewDto } from '../viewTypes';

const VisibilityIcon: React.FC<{ v: SavedViewDto }> = ({ v }) => {
  if (v.isSystem) return <Bookmark className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-label="View hệ thống" />;
  if (v.visibility === 'Private') return <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-label="Chỉ mình tôi" />;
  if (v.visibility === 'Global') return <Globe2 className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-label="Toàn hệ thống" />;
  return <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-label="Được chia sẻ" />;
};

interface Props {
  views: SavedViewDto[];
  isLoading?: boolean;
  activeView: SavedViewDto | null;
  /** Cấu hình hiện tại khác view đang áp dụng. */
  isDirty: boolean;
  /** Nhãn khi chưa chọn view nào (cấu hình mặc định). */
  defaultLabel: string;
  onSelect: (view: SavedViewDto | null) => void;
  onSaveCurrent: () => void;
  onSaveAsNew: () => void;
  onEdit: (view: SavedViewDto) => void;
  onToggleDefault: (view: SavedViewDto) => void;
  onDelete: (view: SavedViewDto) => void;
  onRevert: () => void;
  saving?: boolean;
  /** Số view ghim hiện thành nút nhanh cạnh menu. */
  maxQuick?: number;
}

const Section: React.FC<{ title: string; views: SavedViewDto[]; activeId: string | null; onSelect: (v: SavedViewDto) => void }> = ({ title, views, activeId, onSelect }) =>
  views.length ? (
    <>
      <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold">{title}</DropdownMenuLabel>
      {views.map((v) => (
        <DropdownMenuItem key={v.id} onSelect={() => onSelect(v)} className="gap-2">
          <VisibilityIcon v={v} />
          <span className="truncate flex-1">{v.name}</span>
          {v.isDefault && <Star className="w-3 h-3 text-amber-500 fill-amber-400 shrink-0" aria-label="Mặc định" />}
          {activeId === v.id && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
        </DropdownMenuItem>
      ))}
    </>
  ) : null;

/**
 * Thanh saved views (FEAT-26): menu chọn view (hệ thống / của tôi / được chia sẻ) + nút nhanh các view ghim,
 * dấu "Đã sửa" khi bộ lọc khác view, Lưu / Lưu thành view mới / Đổi tên / Đặt mặc định / Xoá (chỉ view của mình).
 */
export const CrmSavedViewsBar: React.FC<Props> = ({
  views,
  isLoading,
  activeView,
  isDirty,
  defaultLabel,
  onSelect,
  onSaveCurrent,
  onSaveAsNew,
  onEdit,
  onToggleDefault,
  onDelete,
  onRevert,
  saving,
  maxQuick = 4,
}) => {
  const system = views.filter((v) => v.isSystem);
  const mine = views.filter((v) => !v.isSystem && v.isOwner);
  const shared = views.filter((v) => !v.isSystem && !v.isOwner);
  const quick = views.filter((v) => v.isPinned).slice(0, maxQuick);
  const activeId = activeView?.id ?? null;
  const ownEditable = Boolean(activeView && activeView.canEdit && !activeView.isSystem);

  return (
    <div className="flex items-center gap-1 shrink-0">
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            title={activeView ? `View: ${activeView.name}${isDirty ? ' (đã sửa, chưa lưu)' : ''}` : 'Chọn view đã lưu'}
            className={cn(
              'shrink-0 inline-flex items-center gap-1.5 h-[26px] max-w-[220px] px-2.5 rounded-md border text-xs font-medium',
              activeView
                ? 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400'
            )}
          >
            <Bookmark className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{activeView?.name ?? defaultLabel}</span>
            {isDirty && (
              <span className="shrink-0 inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300" aria-label="Đã sửa, chưa lưu">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                <span className="hidden xl:inline">Đã sửa</span>
              </span>
            )}
            <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72 max-h-[70dvh] overflow-y-auto">
          <DropdownMenuItem onSelect={() => onSelect(null)} className="gap-2">
            <Bookmark className="w-3.5 h-3.5 text-slate-400" />
            <span className="flex-1">{defaultLabel}</span>
            {!activeId && <Check className="w-3.5 h-3.5 text-blue-600" />}
          </DropdownMenuItem>
          {isLoading && <DropdownMenuItem disabled>Đang tải view…</DropdownMenuItem>}
          <Section title="View hệ thống" views={system} activeId={activeId} onSelect={onSelect} />
          <Section title="Của tôi" views={mine} activeId={activeId} onSelect={onSelect} />
          <Section title="Được chia sẻ" views={shared} activeId={activeId} onSelect={onSelect} />
          <DropdownMenuSeparator />
          {ownEditable && isDirty && (
            <DropdownMenuItem onSelect={onSaveCurrent} disabled={saving} className="gap-2">
              <Save className="w-3.5 h-3.5" /> Lưu vào “{activeView?.name}”
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={onSaveAsNew} className="gap-2">
            <BookmarkPlus className="w-3.5 h-3.5" /> Lưu thành view mới…
          </DropdownMenuItem>
          {isDirty && (
            <DropdownMenuItem onSelect={onRevert} className="gap-2">
              <RotateCcw className="w-3.5 h-3.5" /> Hoàn tác thay đổi
            </DropdownMenuItem>
          )}
          {ownEditable && activeView && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onEdit(activeView)} className="gap-2">
                <Pencil className="w-3.5 h-3.5" /> Đổi tên / chia sẻ…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onToggleDefault(activeView)} className="gap-2">
                {activeView.isDefault ? <StarOff className="w-3.5 h-3.5" /> : <Star className="w-3.5 h-3.5" />}
                {activeView.isDefault ? 'Bỏ đặt mặc định' : 'Đặt làm mặc định'}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onDelete(activeView)} className="gap-2 text-rose-600 focus:text-rose-700">
                <Trash2 className="w-3.5 h-3.5" /> Xoá view
              </DropdownMenuItem>
            </>
          )}
          {activeView?.isSystem && <p className="px-2 py-1.5 text-[11px] text-slate-500">View hệ thống chỉ đọc — dùng “Lưu thành view mới” để giữ thay đổi.</p>}
        </DropdownMenuContent>
      </DropdownMenu>

      {ownEditable && isDirty && (
        <button
          type="button"
          onClick={onSaveCurrent}
          disabled={saving}
          title={`Lưu thay đổi vào “${activeView?.name}”`}
          aria-label="Lưu view"
          className="shrink-0 inline-flex items-center gap-1 h-[26px] px-2 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-100 disabled:opacity-60"
        >
          <Save className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">Lưu view</span>
        </button>
      )}

      {quick.length > 0 && (
        <div className="hidden 2xl:flex items-center gap-1" role="tablist" aria-label="View ghim">
          {quick.map((v) => {
            const active = v.id === activeId;
            return (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelect(v)}
                title={v.name}
                className={cn(
                  'shrink-0 h-[26px] max-w-[160px] px-2.5 rounded-md text-xs font-medium truncate transition-colors',
                  active ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                )}
              >
                {v.name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
