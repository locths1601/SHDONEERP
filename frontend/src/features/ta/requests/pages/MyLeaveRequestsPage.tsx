import React from 'react';
import { PageContainer } from '@/components/common';
import { MyLeaveRequestsPanel } from '../components/MyLeaveRequestsPanel';

/**
 * "Đơn nghỉ của tôi" (tự phục vụ — không cần quyền `ta.*`). Khi màn "Công của tôi" (T07) có, `MyLeaveRequestsPanel`
 * được đặt làm một tab của màn đó; trang này chỉ là khung chứa.
 */
export const MyLeaveRequestsPage: React.FC = () => (
  <PageContainer
    compact
    title="Đơn nghỉ của tôi"
    subtitle="Tạo đơn nghỉ, theo dõi duyệt và hủy đơn của chính bạn"
    breadcrumbs={[{ label: 'Của tôi' }, { label: 'Đơn nghỉ của tôi' }]}
  >
    <MyLeaveRequestsPanel />
  </PageContainer>
);
