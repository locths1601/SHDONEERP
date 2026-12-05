import React from 'react';
import { PageContainer } from '../../components/common/PageContainer';
import { PartyList } from '../../features/party360/components/PartyList';

export const PartiesPage: React.FC = () => {
  return (
    <PageContainer
      compact
      title="Party 360 — Khách hàng & Đối tác"
      subtitle="Quản lý tập trung định danh học viên, phụ huynh, ứng viên và tổ chức đối tác đa vai trò trên toàn hệ sinh thái SHD Corp"
      breadcrumbs={[
        { label: 'Tổng quan', href: '/' },
        { label: 'Party 360' },
      ]}
    >
      <PartyList />
    </PageContainer>
  );
};
export default PartiesPage;
