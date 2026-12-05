import React from 'react';
import { PageContainer } from '@/components/common/PageContainer';
import { UserGroupList } from '../../features/identity/components/UserGroupList';

export const UserGroupsPage: React.FC = () => {
  return (
    <PageContainer
      compact
      title="Quản lý Nhóm người dùng (Direct GBAC)"
      subtitle="Phân quyền trực tiếp theo mô hình: Người dùng → Thành viên nhóm → Quyền nghiệp vụ + Phạm vi dữ liệu (Scope)"
      breadcrumbs={[
        { label: 'Trang chủ', href: '/' },
        { label: 'Quản trị hệ thống' },
        { label: 'Nhóm người dùng' },
      ]}
    >
      <UserGroupList />
    </PageContainer>
  );
};

export default UserGroupsPage;
