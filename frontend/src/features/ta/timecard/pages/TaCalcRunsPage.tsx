import React, { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarCheck } from 'lucide-react';
import { Button, PageContainer } from '@/components/common';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { CalcRunsView } from '../components/CalcRunsView';

/**
 * Lần tính công (T17): HR tính lại nền theo pháp nhân / đơn vị / danh sách nhân viên và theo dõi các lần chạy (cả lần chạy đêm và
 * lần chạy do sự kiện). Hai hàng phía trên lưới (Rule 25): header gọn + thanh công cụ. Bộ lọc giữ trên URL.
 */
export const TaCalcRunsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const latestParams = useRef(searchParams);
  latestParams.current = searchParams;
  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(latestParams.current);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    latestParams.current = next;
    setSearchParams(next, { replace: true });
  };

  const { data: legalEntities = [] } = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
    staleTime: 5 * 60 * 1000,
  });

  return (
    <PageContainer
      compact
      title="Lần tính công"
      subtitle="Tính lại bảng công nền và theo dõi các lần chạy: đang chờ, đang chạy, thành công, thất bại — kèm số lượng và lỗi"
      breadcrumbs={[{ label: 'Chấm công (TA)' }, { label: 'Bảng công', href: '/ta/timecards' }, { label: 'Lần tính công' }]}
      actions={
        <Button asChild variant="outline" size="sm" title="Về bảng công" aria-label="Về bảng công">
          <Link to="/ta/timecards">
            <CalendarCheck className="h-3.5 w-3.5 sm:mr-1.5" />
            <span className="hidden sm:inline">Bảng công</span>
          </Link>
        </Button>
      }
    >
      <CalcRunsView params={searchParams} updateParams={updateParams} legalEntities={legalEntities} />
    </PageContainer>
  );
};

export default TaCalcRunsPage;
