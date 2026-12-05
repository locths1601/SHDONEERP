import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, HelpCircle, Lock } from 'lucide-react';
import type { MatrixGroup, MatrixPermission } from './api';
import { ADMIN_GROUP, ALL_STAFF_GROUP, SCOPE_LABEL, blockState, cellKey, isChecked, lockReason, type ModuleBlock } from './matrixModel';

interface Props {
  blocks: ModuleBlock[];
  groups: MatrixGroup[];
  current: Set<string>;
  original: Set<string>;
  isAdmin: boolean;
  canAssign: boolean;
  onToggle: (groupId: string, permissionId: string, value: boolean) => void;
  onToggleMany: (groupId: string, permissionIds: string[], value: boolean) => void;
  onShowHolders: (perm: MatrixPermission) => void;
}

/** Checkbox ba trạng thái cho ô "cả phân hệ". */
const TriCheckbox: React.FC<{ state: 'all' | 'none' | 'some'; disabled?: boolean; onChange: (v: boolean) => void; label: string }> = ({ state, disabled, onChange, label }) => {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = state === 'some'; }, [state]);
  return <input ref={ref} type="checkbox" aria-label={label} checked={state === 'all'} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 cursor-pointer disabled:cursor-not-allowed" />;
};

/** Lưới nhóm × quyền: cột đầu (quyền) và hàng tiêu đề (nhóm) dính; ô đã đổi chưa lưu tô vàng. */
export const PermissionMatrixGrid: React.FC<Props> = ({ blocks, groups, current, original, isAdmin, canAssign, onToggle, onToggleMany, onShowHolders }) => {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggleModule = (m: string) => setCollapsed((s) => { const n = new Set(s); if (n.has(m)) n.delete(m); else n.add(m); return n; });

  if (blocks.length === 0)
    return <div className="py-16 text-center text-xs text-slate-400">Không có quyền nào phù hợp bộ lọc.</div>;

  return (
    <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
      <thead>
        <tr>
          <th className="sticky left-0 top-0 z-30 w-[16rem] border-b border-r border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-600 max-sm:w-[10.5rem] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            Quyền
          </th>
          {groups.map((g) => (
            <th key={g.id} scope="col" title={[g.name, g.description].filter(Boolean).join(' — ')}
              className="sticky top-0 z-20 w-28 min-w-[7rem] max-w-[7rem] border-b border-slate-200 bg-slate-50 px-2 py-2 text-center align-bottom text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <span className="line-clamp-2 break-words">{g.name}</span>
              <span className="mt-0.5 flex items-center justify-center gap-1 text-[10px] font-normal text-slate-500">
                {g.code === ADMIN_GROUP && <Lock className="h-3 w-3" />}
                {g.code === ALL_STAFF_GROUP && <AlertTriangle className="h-3 w-3 text-amber-600" aria-label="Áp dụng cho mọi nhân viên" />}
                {SCOPE_LABEL[g.scopeType] ?? g.scopeType}{!g.isActive && ' · ngừng'}
              </span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {blocks.map((block) => {
          const isCollapsed = collapsed.has(block.module);
          return (
            <React.Fragment key={block.module}>
              <tr className="bg-slate-100/80 dark:bg-slate-800/70">
                <th scope="rowgroup" className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-100 px-2 py-1.5 text-left dark:border-slate-700 dark:bg-slate-800">
                  <button type="button" onClick={() => toggleModule(block.module)} className="flex w-full items-center gap-1 text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200" aria-expanded={!isCollapsed}>
                    {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    <span className="max-w-[12rem] truncate max-sm:max-w-[7rem]">{block.module}</span>
                    <span className="ml-auto font-normal normal-case text-slate-500">{block.permissions.length}</span>
                  </button>
                </th>
                {groups.map((g) => {
                  const editable = block.permissions.filter((p) => !lockReason(p, g, { isAdmin, canAssign }));
                  return (
                    <td key={g.id} className="border-b border-slate-200 px-2 py-1.5 text-center dark:border-slate-700">
                      <TriCheckbox state={blockState(g, block.permissions, current)} disabled={editable.length === 0}
                        label={`Cả phân hệ ${block.module} cho nhóm ${g.name}`}
                        onChange={(v) => onToggleMany(g.id, editable.map((p) => p.permissionId), v)} />
                    </td>
                  );
                })}
              </tr>
              {!isCollapsed && block.features.map((feat) => (
                <React.Fragment key={feat.feature}>
                  {block.features.length > 1 && (
                    <tr>
                      <td className="sticky left-0 z-10 border-b border-r border-slate-100 bg-white px-3 pt-2 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900">{feat.feature}</td>
                      <td colSpan={groups.length} className="border-b border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-900" />
                    </tr>
                  )}
                  {feat.permissions.map((p) => (
                    <tr key={p.permissionId} className="group/row hover:bg-blue-50/40 dark:hover:bg-slate-800/40">
                      <th scope="row" className="sticky left-0 z-10 border-b border-r border-slate-100 bg-white px-3 py-1.5 text-left font-normal group-hover/row:bg-blue-50 dark:border-slate-800 dark:bg-slate-900 dark:group-hover/row:bg-slate-800">
                        <div className="flex w-[15rem] min-w-0 items-start gap-1.5 max-sm:w-[9.5rem]">
                          <div className="min-w-0 flex-1">
                            <span className="block truncate text-slate-800 dark:text-slate-100" title={p.description ?? p.name}>{p.name}</span>
                            <span className="block truncate font-mono text-[11px] text-slate-500">{p.code}</span>
                          </div>
                          <button type="button" onClick={() => onShowHolders(p)} className="mt-0.5 shrink-0 rounded p-0.5 text-slate-400 hover:text-blue-600"
                            aria-label={`Ai đang có quyền ${p.code}`} title="Ai đang có quyền này">
                            <HelpCircle className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </th>
                      {groups.map((g) => {
                        const key = cellKey(g.id, p.permissionId);
                        const checked = isChecked(g, p.permissionId, current);
                        const dirty = g.code !== ADMIN_GROUP && original.has(key) !== current.has(key);
                        const reason = lockReason(p, g, { isAdmin, canAssign });
                        return (
                          <td key={g.id} className={`border-b border-slate-100 px-2 py-1.5 text-center dark:border-slate-800 ${dirty ? 'bg-amber-100/70 dark:bg-amber-900/30' : ''}`}>
                            <input type="checkbox" className="h-4 w-4 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60" checked={checked} disabled={Boolean(reason)}
                              title={reason ?? undefined} aria-label={`${p.code} cho nhóm ${g.name}`}
                              onChange={(e) => onToggle(g.id, p.permissionId, e.target.checked)} />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </React.Fragment>
          );
        })}
      </tbody>
    </table>
  );
};
