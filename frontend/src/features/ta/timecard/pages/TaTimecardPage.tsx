import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageContainer } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { useEmployeeById } from '../../shared';
import { TimecardView } from '../components/TimecardView';

/**
 * Bảng công (T11): HR chọn một nhân viên + khoảng ngày, bấm "Tính lại" và xem từng ngày công của nhân viên đó.
 * Hai hàng phía trên dữ liệu (Rule 25): header gọn một dòng + thanh công cụ của lưới. Bộ lọc giữ trên URL.
 */
export const TaTimecardPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setSearchParams(next, { replace: true });
  };
  const employee = useEmployeeById(searchParams.get('emp') || undefined);

  return (
    <PageContainer
      compact
      title="Bảng công"
      subtitle="Kết quả tính công từng ngày của một nhân viên: giờ vào / ra, giờ làm, trễ, sớm, OT và số công"
      breadcrumbs={[{ label: 'Chấm công (TA)' }, { label: 'Bảng công' }]}
      headerMeta={
        employee ? (
          <span className="flex min-w-0 max-w-full items-center" data-testid="ta-timecard-employee">
            <EmployeeNameTag employeeId={employee.id} name={employee.fullName} code={employee.employeeCode} nameClassName="text-sm" />
          </span>
        ) : undefined
      }
    >
      <TimecardView params={searchParams} updateParams={updateParams} />
    </PageContainer>
  );
};

export default TaTimecardPage;
