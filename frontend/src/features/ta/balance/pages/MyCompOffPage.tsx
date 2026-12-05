import React from 'react';
import { PageContainer } from '@/components/common';
import { MyCompOffPanel } from '../components/MyCompOffPanel';

/** "Sổ nghỉ bù của tôi" (tự phục vụ — không cần quyền `ta.*`). Khung chứa của `MyCompOffPanel`. */
export const MyCompOffPage: React.FC = () => (
  <PageContainer
    compact
    title="Sổ nghỉ bù của tôi"
    subtitle="Phút OT bạn chọn nghỉ bù (đã nhân hệ số mức OT), phút đã dùng và phần còn xin được"
    breadcrumbs={[{ label: 'Của tôi' }, { label: 'Sổ nghỉ bù của tôi' }]}
  >
    <MyCompOffPanel />
  </PageContainer>
);

export default MyCompOffPage;
