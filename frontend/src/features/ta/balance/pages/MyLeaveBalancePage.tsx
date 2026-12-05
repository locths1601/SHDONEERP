import React from 'react';
import { PageContainer } from '@/components/common';
import { MyLeaveBalancePanel } from '../components/MyLeaveBalancePanel';

/**
 * "Quỹ phép của tôi" (tự phục vụ — không cần quyền `ta.*`). Khi màn "Công của tôi" (T07) có, `MyLeaveBalancePanel`
 * được đặt làm một tab của màn đó; trang này chỉ là khung chứa.
 */
export const MyLeaveBalancePage: React.FC = () => (
  <PageContainer
    compact
    title="Quỹ phép của tôi"
    subtitle="Quỹ phép còn lại của bạn theo từng loại nghỉ; đơn đang chờ duyệt đã được giữ chỗ"
    breadcrumbs={[{ label: 'Của tôi' }, { label: 'Quỹ phép của tôi' }]}
  >
    <MyLeaveBalancePanel />
  </PageContainer>
);

export default MyLeaveBalancePage;
