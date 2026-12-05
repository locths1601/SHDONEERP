import { Users } from 'lucide-react';
import { BlockSkeleton, EmptyState, QueryErrorState } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { formatNumberVi } from '../../shared';
import { useTimecardApprovalEmployees } from '../hooks/useTaPeriodApprovals';
import type { TaPeriodApprovalEmployee } from '../types';

/** "1g 30p" từ số phút; 0 → "—". */
export function formatApprovalMinutes(minutes: number): string {
  if (!minutes) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}g${m ? ` ${m}p` : ''}` : `${m}p`;
}

const NUMBER_COLUMNS: { key: keyof TaPeriodApprovalEmployee; header: string; title: string; minutes?: boolean }[] = [
  { key: 'dayCount', header: 'Ngày', title: 'Số ngày công trong kỳ' },
  { key: 'recognizedCardCount', header: 'Công', title: 'Công được ghi nhận' },
  { key: 'workingCardCount', header: 'Đi làm', title: 'Công đi làm' },
  { key: 'leavePaidCardCount', header: 'Nghỉ CL', title: 'Nghỉ có lương' },
  { key: 'leaveUnpaidCardCount', header: 'Nghỉ KL', title: 'Nghỉ không lương' },
  { key: 'absentCardCount', header: 'Vắng', title: 'Vắng không phép' },
  { key: 'holidayCardCount', header: 'Lễ', title: 'Nghỉ lễ' },
  { key: 'lateMinutes', header: 'Muộn', title: 'Tổng phút đi muộn', minutes: true },
  { key: 'earlyMinutes', header: 'Sớm', title: 'Tổng phút về sớm', minutes: true },
  { key: 'otApprovedMinutes', header: 'OT', title: 'Giờ làm thêm đã duyệt', minutes: true },
];

/** Tổng công trong kỳ của từng nhân viên thuộc một đơn vị duyệt — để người duyệt đối chiếu trước khi quyết định. */
export function UnitApprovalEmployeesTable({ approvalId }: { approvalId: string }) {
  const { data: rows = [], isLoading, isError, error, refetch } = useTimecardApprovalEmployees(approvalId);

  if (isLoading) return <BlockSkeleton blocks={4} />;
  if (isError) return <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được bảng công của đơn vị" />;
  if (rows.length === 0)
    return (
      <EmptyState
        icon={<Users className="h-6 w-6" />}
        title="Đơn vị chưa có nhân viên nào trong kỳ"
        description="Nhân viên có ngày công trong kỳ được HR đưa vào đơn vị duyệt của họ."
      />
    );

  return (
    <div className="relative overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800">
      <table className="w-full min-w-[760px] text-xs">
        <thead className="bg-slate-50 text-slate-600 dark:bg-slate-900 dark:text-slate-300">
          <tr>
            <th className="px-2 py-1.5 text-left font-semibold">Nhân viên</th>
            {NUMBER_COLUMNS.map((c) => (
              <th key={c.key} className="px-2 py-1.5 text-right font-semibold" title={c.title}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((r) => (
            <tr key={r.employeeId} className="bg-white dark:bg-slate-950">
              <td className="max-w-[240px] px-2 py-1.5">
                <EmployeeNameTag employeeId={r.employeeId} name={r.employeeName} code={r.employeeCode} nameClassName="text-xs" />
              </td>
              {NUMBER_COLUMNS.map((c) => {
                const value = r[c.key] as number;
                return (
                  <td key={c.key} className="px-2 py-1.5 text-right tabular-nums text-slate-700 dark:text-slate-200">
                    {c.minutes ? formatApprovalMinutes(value) : value ? formatNumberVi(value) : '—'}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
