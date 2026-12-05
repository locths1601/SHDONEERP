import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Layers,
  Boxes,
  FolderTree,
  Key
} from 'lucide-react';
import { PageContainer } from '@/components/common';
import { ModuleList } from '../../features/moduleRegistry/components/ModuleList';
import { FeatureList } from '../../features/moduleRegistry/components/FeatureList';
import { FeatureHierarchyTree } from '../../features/moduleRegistry/components/FeatureHierarchyTree';
import { ActionPermissionMappingViewer } from '../../features/moduleRegistry/components/ActionPermissionMappingViewer';

export type RegistryTab = 'modules' | 'features' | 'hierarchy' | 'mappings';

interface ModuleRegistryPageProps {
  initialTab?: RegistryTab;
}

export const ModuleRegistryPage: React.FC<ModuleRegistryPageProps> = ({
  initialTab = 'modules'
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as RegistryTab | null;
  const [activeTab, setActiveTab] = useState<RegistryTab>(tabParam || initialTab);

  useEffect(() => {
    if (tabParam && ['modules', 'features', 'hierarchy', 'mappings'].includes(tabParam)) {
      setActiveTab(tabParam);
    }
  }, [tabParam]);

  const handleTabChange = (tabId: string) => {
    const tab = tabId as RegistryTab;
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const tabs: Array<{ id: RegistryTab; label: string; title: string; icon: React.ReactNode }> = [
    { id: 'modules', label: 'Phân hệ', title: 'Phân hệ Nghiệp vụ (Modules)', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'features', label: 'Tính năng', title: 'Tính năng (Features)', icon: <Boxes className="w-3.5 h-3.5" /> },
    { id: 'hierarchy', label: 'Cây phân cấp', title: 'Cây Phân cấp Hệ thống', icon: <FolderTree className="w-3.5 h-3.5" /> },
    { id: 'mappings', label: 'Ánh xạ quyền', title: 'Ánh xạ Mã quyền (GBAC Map)', icon: <Key className="w-3.5 h-3.5" /> },
  ];

  return (
    <PageContainer
      compact
      title="Module & Feature Registry (FND-04)"
      subtitle="Danh mục metadata nghiệp vụ tập trung: Quản lý Modules, Features, Actions và Ánh xạ Quyền hạn (GBAC) của toàn bộ SHD OneERP"
      breadcrumbs={[
        { label: 'Trang chủ', href: '/' },
        { label: 'Quản trị hệ thống' },
        { label: 'Đăng ký Phân hệ & Tính năng' },
      ]}
      actions={
        // Tabs gộp vào header dạng segmented gọn (QUY TẮC 2 HÀNG)
        <nav
          className="inline-flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 min-w-0 overflow-x-auto scrollbar-none"
          aria-label="Tabs đăng ký phân hệ & tính năng"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={tab.title}
                title={tab.title}
                className={`inline-flex items-center gap-1.5 h-[23px] px-2.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  isActive
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-sky-400 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.icon}
                <span className={isActive ? '' : 'hidden xl:inline'}>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      }
    >
      <div className="w-full">
        {activeTab === 'modules' && <ModuleList />}
        {activeTab === 'features' && <FeatureList />}
        {activeTab === 'hierarchy' && <FeatureHierarchyTree />}
        {activeTab === 'mappings' && <ActionPermissionMappingViewer />}
      </div>
    </PageContainer>
  );
};

export default ModuleRegistryPage;
