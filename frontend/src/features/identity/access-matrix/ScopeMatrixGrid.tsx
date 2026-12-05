import React from 'react';
import type { MatrixGroup, MembershipRow } from './api';
import { scopeText } from './MembershipEditorModal';
import { SCOPE_LABEL } from './matrixModel';

/** Người dùng × nhóm: ô là các chip phạm vi; bấm ô để thêm / gỡ membership. */
export const ScopeMatrixGrid: React.FC<{ rows: MembershipRow[]; groups: MatrixGroup[]; onOpen: (user: MembershipRow, group: MatrixGroup) => void }> = ({ rows, groups, onOpen }) => (
  <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
    <thead>
      <tr>
        <th className="sticky left-0 top-0 z-30 min-w-[14rem] border-b border-r border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-600 max-sm:min-w-[10rem] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">Người dùng</th>
        {groups.map((g) => (
          <th key={g.id} scope="col" title={g.name} className="sticky top-0 z-20 w-36 min-w-[9rem] max-w-[9rem] border-b border-slate-200 bg-slate-50 px-2 py-2 text-center align-bottom text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <span className="line-clamp-2 break-words">{g.name}</span>
            <span className="block text-[10px] font-normal text-slate-500">{SCOPE_LABEL[g.scopeType] ?? g.scopeType}</span>
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map((u) => (
        <tr key={u.userId} className="group/row hover:bg-blue-50/40 dark:hover:bg-slate-800/40">
          <th scope="row" className="sticky left-0 z-10 border-b border-r border-slate-100 bg-white px-3 py-1.5 text-left font-normal group-hover/row:bg-blue-50 dark:border-slate-800 dark:bg-slate-900 dark:group-hover/row:bg-slate-800">
            <span className={`block w-[13rem] truncate max-sm:w-[9rem] ${u.isActive ? 'text-slate-800 dark:text-slate-100' : 'text-slate-400 line-through'}`}>{u.fullName}</span>
            <span className="block w-[13rem] truncate font-mono text-[11px] text-slate-500 max-sm:w-[9rem]">{u.username}{u.employeeCode && u.employeeCode.toLowerCase() !== u.username ? ` · ${u.employeeCode}` : ''}</span>
          </th>
          {groups.map((g) => {
            const ms = u.memberships.filter((m) => m.userGroupId === g.id);
            return (
              <td key={g.id} className="border-b border-slate-100 p-1 text-center align-middle dark:border-slate-800">
                <button type="button" onClick={() => onOpen(u, g)} aria-label={`Phạm vi của ${u.fullName} trong nhóm ${g.name}`}
                  className="flex min-h-[26px] w-full flex-wrap items-center justify-center gap-1 rounded-md px-1 py-1 hover:bg-slate-100 dark:hover:bg-slate-800">
                  {ms.length === 0 ? <span className="text-slate-300">—</span> : ms.map((m) => (
                    <span key={m.membershipId} title={scopeText(m)}
                      className={`max-w-full truncate rounded-full px-2 py-0.5 text-[11px] font-medium ${m.scopeType === 'Global' ? 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200' : 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200'}`}>
                      {scopeText(m)}
                    </span>
                  ))}
                </button>
              </td>
            );
          })}
        </tr>
      ))}
    </tbody>
  </table>
);
