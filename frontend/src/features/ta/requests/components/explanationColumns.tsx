import type { Column } from '@/components/common';
import { StatusBadge } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { formatDateVi } from '../../shared';
import { EXPLANATION_MISSING_TYPE_LABELS } from '../constants';
import type { TaExplanationListItem, TaExplanationMissingType } from '../types';
import { formatExplanationTimes } from '../utils/explanation';
import { cell, dash, handlerColumn, statusColumn, submittedColumn, textColumn } from './missionColumns';

/** Nhãn phía bị thiếu chấm công (thiếu giờ vào / giờ ra / cả hai). */
export const MissingTypeBadge = ({ value }: { value: TaExplanationMissingType | string }) => (
  <StatusBadge
    status={`Missing${value}`}
    label={EXPLANATION_MISSING_TYPE_LABELS[value as TaExplanationMissingType] ?? value}
    tone={value === 'Both' ? 'danger' : 'warning'}
    size="sm"
  />
);

/** Cột của lưới đơn giải trình công cho HR (sp_Ta_Explanation_GetPaged, migration 0153). */
export function explanationColumns(): Column<TaExplanationListItem>[] {
  return [
    {
      key: 'employee',
      header: 'Nhân viên',
      minWidth: '220px',
      accessorFn: (r) => `${r.employeeName ?? ''} ${r.employeeCode}`.trim(),
      render: (r) => <EmployeeNameTag employeeId={r.employeeId} name={r.employeeName ?? r.employeeCode} code={r.employeeCode} nameClassName="text-sm" />,
    },
    {
      key: 'workDate',
      header: 'Ngày giải trình',
      width: '130px',
      accessorFn: (r) => formatDateVi(r.workDate),
      render: (r) => <span className={cell}>{formatDateVi(r.workDate)}</span>,
    },
    {
      key: 'missingType',
      header: 'Thiếu chấm công',
      width: '190px',
      accessorFn: (r) => EXPLANATION_MISSING_TYPE_LABELS[r.missingType] ?? r.missingType,
      render: (r) => <MissingTypeBadge value={r.missingType} />,
    },
    {
      key: 'proposed',
      header: 'Giờ đề xuất',
      width: '190px',
      sortable: false,
      accessorFn: (r) => formatExplanationTimes(r),
      render: (r) => {
        const text = formatExplanationTimes(r);
        return text ? <span className={cell}>{text}</span> : dash;
      },
    },
    statusColumn<TaExplanationListItem>(),
    handlerColumn<TaExplanationListItem>(),
    textColumn<TaExplanationListItem>('reason', 'Lý do', (r) => r.reason),
    submittedColumn<TaExplanationListItem>(),
  ];
}
