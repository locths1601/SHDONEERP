import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import type { TaScheduleAssignment } from '../../types';

/** Đối tượng được gán lịch: nhân viên dùng `EmployeeNameTag` (Rule 20 mục 4), các tầng khác là mã + tên. */
export function AssignmentScopeTarget({ assignment }: { assignment: TaScheduleAssignment }) {
  const a = assignment;
  if (a.scopeType === 'Global') return <span className="truncate text-xs text-slate-500 dark:text-slate-400">Mọi nhân viên</span>;
  if (a.scopeType === 'Employee' && a.scopeId) {
    return <EmployeeNameTag employeeId={a.scopeId} name={a.scopeName ?? a.scopeCode ?? 'Nhân viên'} code={a.scopeCode} nameClassName="text-sm" />;
  }
  return (
    <span className="min-w-0 truncate text-sm text-slate-800 dark:text-slate-100" title={[a.scopeCode, a.scopeName].filter(Boolean).join(' — ') || undefined}>
      {a.scopeName ?? '—'}
      {a.scopeCode && <span className="ml-1.5 font-mono text-2xs text-slate-500 dark:text-slate-400">{a.scopeCode}</span>}
    </span>
  );
}
