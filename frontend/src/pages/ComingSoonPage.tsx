import React from 'react';
import { Hourglass } from 'lucide-react';
import { PageContainer } from '@/components/common';
import { EmptyState } from '@/components/common/EmptyState';

/**
 * Trang giữ chỗ cho chức năng đã có trong kế hoạch nhưng chưa xây (vd. "Lương & phúc lợi", "Lộ trình thăng tiến"
 * trong nhóm Của tôi). Không hiện dữ liệu giả: chỉ báo chức năng sắp có. Khi màn thật xong, thay tuyến trỏ tới trang
 * này bằng màn thật — mục menu giữ nguyên đường dẫn.
 */
export const ComingSoonPage: React.FC<{ title: string; section: string }> = ({ title, section }) => (
  <PageContainer compact title={title} breadcrumbs={[{ label: 'Của tôi' }, { label: section }]}>
    <EmptyState
      icon={<Hourglass className="h-5 w-5" />}
      title="Sắp ra mắt"
      description="Chức năng này đã có trong kế hoạch và sẽ được mở trong bản cập nhật tới."
    />
  </PageContainer>
);
