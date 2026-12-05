import React from 'react';
import { PageContainer } from '@/components/common/PageContainer';
import { AuditLogList } from '../../features/audit/components/AuditLogList';

export const AuditLogsPage: React.FC = () => {
  return (
    <PageContainer
      compact
      title="Nhật ký Kiểm toán (Audit Trails)"
      subtitle="Theo dõi và kiểm soát toàn bộ các thay đổi dữ liệu, thao tác nghiệp vụ, Trace ID và phiên truy cập trên hệ thống"
      breadcrumbs={[
        { label: 'Trang chủ', href: '/' },
        { label: 'Quản trị hệ thống' },
        { label: 'Nhật ký kiểm toán' },
      ]}
    >
      <AuditLogList />
    </PageContainer>
  );
};

export default AuditLogsPage;
