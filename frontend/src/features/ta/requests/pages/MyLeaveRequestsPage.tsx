import React from 'react';
import { PageContainer } from '@/components/common';
import { MyRequestsPanel } from '../components/MyRequestsPanel';

/**
 * "Đơn của tôi" (tự phục vụ — không cần quyền `ta.*`): đơn nghỉ và đơn công tác của chính người đăng nhập. Khi màn
 * "Công của tôi" (T07) có, `MyRequestsPanel` được đặt làm một tab của màn đó; trang này chỉ là khung chứa.
 * Đường dẫn giữ là `me/leave-requests` (đặt ở T19) để liên kết đã lưu không gãy.
 */
export const MyLeaveRequestsPage: React.FC = () => (
  <PageContainer
    compact
    title="Đơn công, phép & OT"
    subtitle="Tạo đơn nghỉ, đơn công tác; theo dõi duyệt và hủy đơn của chính bạn"
    breadcrumbs={[{ label: 'Của tôi' }, { label: 'Đơn công, phép & OT' }]}
  >
    <MyRequestsPanel />
  </PageContainer>
);
