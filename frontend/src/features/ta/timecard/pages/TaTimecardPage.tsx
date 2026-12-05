import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ListRestart } from 'lucide-react';
import { Button, Can, PageContainer } from '@/components/common';
import { TimecardGridView } from '../components/TimecardGridView';
import { TA_CALC_RUNS_PATH, TA_TIMECARD_MANAGE_PERMISSION } from '../constants';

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
      actions={
        // T17: tính lại nền theo pháp nhân / đơn vị và theo dõi các lần chạy — chỉ người được tính lại.
        <Can permission={TA_TIMECARD_MANAGE_PERMISSION}>
          <Button asChild variant="outline" size="sm" title="Tính lại nền và xem các lần tính công" aria-label="Lần tính công">
            <Link to={`/${TA_CALC_RUNS_PATH}`}>
              <ListRestart className="h-3.5 w-3.5 sm:mr-1.5" />
              <span className="hidden sm:inline">Lần tính công</span>
            </Link>
          </Button>
        </Can>
      }
    >
      <TimecardGridView params={searchParams} updateParams={updateParams} />
    </PageContainer>
  );
};

export default TaTimecardPage;
