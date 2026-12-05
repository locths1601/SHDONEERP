import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageContainer } from '@/components/common';
import { TimecardGridView } from '../components/TimecardGridView';

/**
 * Bảng công (T16): lưới tháng nhân viên × ngày với tổng theo nhân viên; bấm một ô mở ngăn chi tiết ngày (người có quyền
 * tính lại thấy thêm tab Debug và tính lại được tại đó).
 * Hai hàng phía trên dữ liệu (Rule 25): header gọn một dòng + thanh công cụ của lưới. Bộ lọc và ô đang mở giữ trên URL.
 */
export const TaTimecardPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setSearchParams(next, { replace: true });
  };

  return (
    <PageContainer
      compact
      title="Bảng công"
      subtitle="Bảng công tháng theo nhân viên × ngày: công được hưởng, công lễ, nghỉ phép, vắng, trễ / sớm, OT — bấm một ô để xem chi tiết ngày"
      breadcrumbs={[{ label: 'Chấm công (TA)' }, { label: 'Bảng công' }]}
    >
      <TimecardGridView params={searchParams} updateParams={updateParams} />
    </PageContainer>
  );
};

export default TaTimecardPage;
