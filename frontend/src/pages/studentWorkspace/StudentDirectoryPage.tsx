import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, RefreshCw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, PageContainer } from '../../components/common';
import { StudentList } from '../../features/studentWorkspace/components/StudentList';
import { StudentProfileDrawer } from '../../features/studentDirectory/components/StudentProfileDrawer';

export const StudentDirectoryPage: React.FC = () => {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  return (
    <PageContainer
      compact
      title="Học viên & Hồ sơ 360°"
      subtitle="Không gian hợp nhất quản lý thông tin nhân thân Party 360, định danh công dân và tiến trình thụ lý hồ sơ du học"
      breadcrumbs={[
        { label: 'Trang chủ', href: '/' },
        { label: 'Tuyển sinh & Học viên', href: '/students' },
        { label: 'Hồ sơ du học 360°' },
      ]}
      actions={
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => queryClient.invalidateQueries({ queryKey: ['students-paged'] })}
            className="w-8 px-0"
            title="Tải lại dữ liệu"
            aria-label="Tải lại dữ liệu"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsCreateOpen(true)}
            icon={<Plus className="w-3.5 h-3.5" />}
            title="Tiếp nhận học viên mới"
            aria-label="Tiếp nhận học viên mới"
          >
            <span className="hidden sm:inline">Tiếp nhận<span className="hidden xl:inline"> học viên mới</span></span>
            <span className="sm:hidden">Tiếp nhận</span>
          </Button>
        </div>
      }
    >
      <StudentList onCreateClick={() => setIsCreateOpen(true)} />

      <StudentProfileDrawer
        isOpen={isCreateOpen}
        partyId={null}
        defaultLegalEntityId={searchParams.get('legalEntityId') ?? undefined}
        onClose={() => setIsCreateOpen(false)}
        onSaved={() => {
          queryClient.invalidateQueries({ queryKey: ['students-paged'] });
        }}
      />
    </PageContainer>
  );
};
