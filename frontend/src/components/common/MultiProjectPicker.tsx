import React, { useState, useMemo, useRef, useEffect } from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { FolderKanban, Search, X, Check, Plus, ChevronDown, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ProjectOption {
  id: number;
  name: string;
  code?: string;
  department?: string;
  status?: string;
}

export interface MultiProjectPickerProps {
  projects: ProjectOption[];
  selectedProjectIds: number[];
  onChange: (projectIds: number[]) => void;
  /** Primary / Origin project ID to exclude from selectable list */
  originProjectId?: number | null;
  disabled?: boolean;
  label?: string;
  description?: string;
  placeholder?: string;
  className?: string;
  maxBadgeDisplay?: number;
}

function normalizeSearchText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

export function MultiProjectPicker({
  projects = [],
  selectedProjectIds = [],
  onChange,
  originProjectId,
  disabled = false,
  label = 'Phạm vi dự án (Multi-project)',
  description = 'Dự án thực thi ở trên là mặc định (Origin). Thêm dự án bị ảnh hưởng để báo cáo chéo dự án và truy vết Ticket → Task.',
  placeholder = 'Tìm & chọn dự án bị ảnh hưởng...',
  className = '',
}: MultiProjectPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Focus search input when popover opens
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    } else {
      setSearchQuery('');
    }
  }, [isOpen]);

  // Exclude primary execution project from selectable list
  const selectableProjects = useMemo(() => {
    return projects.filter((p) => originProjectId === undefined || originProjectId === null || p.id !== originProjectId);
  }, [projects, originProjectId]);

  // Map of selected project objects for quick lookup
  const selectedProjects = useMemo(() => {
    const idSet = new Set(selectedProjectIds);
    return selectableProjects.filter((p) => idSet.has(p.id));
  }, [selectableProjects, selectedProjectIds]);

  // Filter projects by search query
  const filteredProjects = useMemo(() => {
    const query = normalizeSearchText(searchQuery);
    if (!query) return selectableProjects;

    return selectableProjects.filter((p) => {
      const matchName = normalizeSearchText(p.name).includes(query);
      const matchCode = p.code ? normalizeSearchText(p.code).includes(query) : false;
      const matchDept = p.department ? normalizeSearchText(p.department).includes(query) : false;
      return matchName || matchCode || matchDept;
    });
  }, [selectableProjects, searchQuery]);

  const toggleProject = (projectId: number) => {
    if (disabled) return;
    if (selectedProjectIds.includes(projectId)) {
      onChange(selectedProjectIds.filter((id) => id !== projectId));
    } else {
      onChange([...selectedProjectIds, projectId]);
    }
  };

  const removeProject = (projectId: number, e?: React.MouseEvent) => {
    if (disabled) return;
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    onChange(selectedProjectIds.filter((id) => id !== projectId));
  };

  const handleClearAll = (e?: React.MouseEvent) => {
    if (disabled) return;
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    onChange([]);
  };

  const handleSelectAllFiltered = () => {
    if (disabled || filteredProjects.length === 0) return;
    const newIds = new Set(selectedProjectIds);
    filteredProjects.forEach((p) => newIds.add(p.id));
    onChange(Array.from(newIds));
  };

  const handleDeselectAllFiltered = () => {
    if (disabled || filteredProjects.length === 0) return;
    const removeSet = new Set(filteredProjects.map((p) => p.id));
    onChange(selectedProjectIds.filter((id) => !removeSet.has(id)));
  };

  return (
    <div className={cn('space-y-2', className)}>
      {/* Section Header */}
      {(label || description) && (
        <div className="space-y-1">
          {label && (
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-foreground flex items-center gap-2">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-300">
                  <FolderKanban className="h-3 w-3" />
                </span>
                <span>{label}</span>
              </h4>
              {selectedProjects.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                    {selectedProjects.length} dự án ảnh hưởng
                  </span>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="text-[10px] text-muted-foreground hover:text-destructive transition-colors p-0.5 rounded hover:bg-destructive/10"
                      title="Xóa tất cả dự án đã chọn"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          {description && (
            <p className="text-[10px] text-muted-foreground leading-snug">
              {description}
            </p>
          )}
        </div>
      )}

      {/* Selected Projects Badges / Chips Display */}
      {selectedProjects.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5 pb-1">
          {selectedProjects.map((project) => (
            <span
              key={project.id}
              className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-lg bg-blue-50/80 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-900/60 text-xs text-foreground group transition-colors shadow-2xs hover:border-blue-400/60"
            >
              <span className="font-mono font-bold text-[10px] px-1 py-0.2 rounded bg-blue-200/60 text-blue-800 dark:bg-blue-900 dark:text-blue-300 shrink-0">
                {project.code || 'PRJ'}
              </span>
              <span className="truncate max-w-[150px] text-[11px] font-medium" title={project.name}>
                {project.name}
              </span>
              {!disabled && (
                <button
                  type="button"
                  onClick={(e) => removeProject(project.id, e)}
                  className="p-0.5 rounded-full hover:bg-destructive/15 hover:text-destructive text-muted-foreground transition-colors shrink-0 ml-0.5"
                  title={`Gỡ bỏ ${project.name}`}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {/* Popover Combobox Trigger (Compact & Space-saving) */}
      <PopoverPrimitive.Root open={isOpen} onOpenChange={setIsOpen}>
        <PopoverPrimitive.Trigger asChild>
          <button
            type="button"
            disabled={disabled || selectableProjects.length === 0}
            className={cn(
              'w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border text-xs text-left transition-all shadow-2xs select-none',
              isOpen
                ? 'border-primary ring-2 ring-primary/10 bg-background'
                : 'border-border/70 hover:border-primary/50 bg-background/90 hover:bg-background',
              disabled && 'opacity-50 cursor-not-allowed',
              selectedProjects.length > 0 ? 'h-[26px] text-[11px]' : 'h-[30px] text-xs'
            )}
          >
            <div className="flex items-center gap-2 min-w-0 text-muted-foreground">
              {selectedProjects.length > 0 ? (
                <>
                  <Plus className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span className="text-foreground font-medium truncate">
                    Thêm dự án bị ảnh hưởng...
                  </span>
                </>
              ) : (
                <>
                  <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
                  <span className="truncate">
                    {selectableProjects.length === 0 ? 'Không có dự án nào khác' : placeholder}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0 text-muted-foreground">
              <ChevronDown
                className={cn('h-3.5 w-3.5 transition-transform duration-200', isOpen && 'rotate-180 text-primary')}
              />
            </div>
          </button>
        </PopoverPrimitive.Trigger>

        {/* Dropdown Content with Instant Search */}
        <PopoverPrimitive.Portal>
          <PopoverPrimitive.Content
            align="start"
            sideOffset={4}
            className="w-[calc(100vw-2rem)] sm:w-84 max-w-[380px] p-0 bg-popover/98 backdrop-blur-md border border-border/80 rounded-xl shadow-2xl z-[150] text-xs outline-none animate-in fade-in-50 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0"
          >
            {/* Search Input Bar */}
            <div className="p-2 border-b border-border/50 flex items-center gap-2 bg-muted/30 rounded-t-xl">
              <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0 ml-1" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Gõ mã hoặc tên dự án..."
                className="flex-1 bg-transparent border-0 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="p-1 text-muted-foreground hover:text-foreground rounded transition-colors"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* Quick Actions (Select all / Deselect all in search results) */}
            {filteredProjects.length > 1 && (
              <div className="px-3 py-1.5 bg-muted/20 border-b border-border/40 flex items-center justify-between text-[10px] text-muted-foreground select-none">
                <span>Tìm thấy {filteredProjects.length} dự án</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSelectAllFiltered}
                    className="hover:text-primary transition-colors hover:underline font-medium"
                  >
                    Chọn tất cả
                  </button>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={handleDeselectAllFiltered}
                    className="hover:text-destructive transition-colors hover:underline font-medium"
                  >
                    Bỏ chọn
                  </button>
                </div>
              </div>
            )}

            {/* Scrollable Results List */}
            <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
              {selectableProjects.length === 0 ? (
                <div className="p-4 text-center text-xs text-muted-foreground">
                  Không có dự án nào khác ngoài dự án thực thi hiện tại.
                </div>
              ) : filteredProjects.length === 0 ? (
                <div className="p-4 text-center text-xs text-muted-foreground">
                  Không tìm thấy dự án nào khớp với "{searchQuery}"
                </div>
              ) : (
                filteredProjects.map((project) => {
                  const isSelected = selectedProjectIds.includes(project.id);
                  return (
                    <div
                      key={project.id}
                      onClick={() => toggleProject(project.id)}
                      className={cn(
                        'flex items-center justify-between p-2 rounded-lg cursor-pointer text-xs transition-colors select-none group',
                        isSelected
                          ? 'bg-blue-50/90 dark:bg-blue-950/40 text-foreground font-medium'
                          : 'hover:bg-muted/70 text-foreground'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 pr-2">
                        {/* Custom Checkbox */}
                        <div
                          className={cn(
                            'w-4 h-4 rounded border flex items-center justify-center transition-colors shrink-0',
                            isSelected
                              ? 'bg-primary border-primary text-primary-foreground shadow-2xs'
                              : 'border-border/80 group-hover:border-primary/60 bg-background'
                          )}
                        >
                          {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </div>

                        {/* Project Code & Name */}
                        <div className="min-w-0 flex items-center gap-1.5">
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-muted/80 text-muted-foreground group-hover:text-foreground shrink-0 border border-border/40">
                            {project.code || 'PRJ'}
                          </span>
                          <span className="truncate text-xs text-foreground" title={project.name}>
                            {project.name}
                          </span>
                        </div>
                      </div>

                      {isSelected && (
                        <span className="text-[10px] font-semibold text-primary px-1.5 py-0.5 rounded bg-primary/10 shrink-0">
                          Đã chọn
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer with Done button */}
            <div className="p-2 border-t border-border/50 bg-muted/30 rounded-b-xl flex items-center justify-between">
              <span className="text-[11px] text-muted-foreground pl-1">
                Đã chọn <strong className="text-foreground">{selectedProjects.length}</strong> dự án
              </span>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-3 py-1 text-xs font-semibold rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground transition-colors shadow-2xs"
              >
                Xong
              </button>
            </div>
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>
    </div>
  );
}

export default MultiProjectPicker;
