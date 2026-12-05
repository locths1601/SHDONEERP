import React, { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Info } from 'lucide-react';
import { PageContainer, Tabs } from '@/components/common';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { useAuthStore } from '@/stores/authStore';
import { TA_LOG_IMPORT_PERMISSION } from '../constants';
import { DevicesTab } from '../components/DevicesTab';
import { ImportBatchesTab } from '../components/ImportBatchesTab';
import { LogsTab } from '../components/LogsTab';
import { ProfilesTab } from '../components/ProfilesTab';

type LogTab = 'profiles' | 'logs' | 'imports' | 'devices';

/** Tab mở mặc định của /ta/logs. */
const DEFAULT_TAB: LogTab = 'profiles';

const TAB_ITEMS: { id: LogTab; label: string; shortLabel: string; description: string; permission?: string }[] = [
  {
    id: 'profiles',
    label: 'Hồ sơ chấm công',
    shortLabel: 'Hồ sơ',
    description: 'Mã trên máy chấm công, quyền check-in web / điện thoại và miễn chấm công của từng nhân viên.',
  },
  {
    id: 'logs',
    label: 'Log chấm công',
    shortLabel: 'Log',
    description: 'Mọi lần chấm công từ máy, web, điện thoại, tệp nhập và HR nhập tay. Log không sửa, không xóa — bỏ một log là hủy kèm lý do.',
  },
  {
    id: 'imports',
    label: 'Lịch sử nhập',
    shortLabel: 'Nhập tệp',
    description: 'Các đợt nhập log từ tệp Excel / CSV của máy chấm công: số dòng đã thành log, số dòng bị bỏ qua và lý do.',
    // Rule 40: lịch sử nhập thuộc quyền nhập, không thuộc quyền xem log — không có quyền thì không có tab.
    permission: TA_LOG_IMPORT_PERMISSION,
  },
  {
    id: 'devices',
    label: 'Thiết bị',
    shortLabel: 'Thiết bị',
    description: 'Máy chấm công / middleware tự đẩy log vào hệ thống bằng khóa API riêng của từng máy. Khóa chỉ hiện một lần khi tạo.',
  },
];

/**
 * Log chấm công (TA-2). Tab đầu tiên: hồ sơ chấm công của nhân viên; tab thứ hai: log chấm công; tab thứ ba (chỉ khi có quyền
 * `ta.log.import`): lịch sử nhập log từ tệp; tab cuối: thiết bị chấm công đẩy log (T08). Tab và bộ lọc được giữ trên URL; đổi tab thì xoá bộ lọc của tab cũ.
 */
export const TaLogPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const tabs = TAB_ITEMS.filter((t) => !t.permission || hasPermission(t.permission));
  const activeTab = (tabs.some((t) => t.id === rawTab) ? rawTab : DEFAULT_TAB) as LogTab;
  const tabDef = tabs.find((t) => t.id === activeTab)!;

  // Lưới gọi liền hai bản vá trong cùng một nhịp (đổi cỡ trang rồi về trang 1): bản vá sau phải chồng lên bản vá trước
  // chứ không ghi đè nó, nên luôn vá trên tham số mới nhất thay vì trên `searchParams` của lần render này.
  const latestParams = useRef(searchParams);
  latestParams.current = searchParams;
  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(latestParams.current);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    latestParams.current = next;
    setSearchParams(next, { replace: true });
  };
  const changeTab = (tab: string) => setSearchParams(new URLSearchParams(tab === DEFAULT_TAB ? {} : { tab }), { replace: true });

  const { data: legalEntities = [] } = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
    staleTime: 5 * 60 * 1000,
  });

  return (
    <PageContainer
      compact
      title="Log chấm công"
      subtitle="Hồ sơ chấm công của nhân viên và log chấm công"
      breadcrumbs={[{ label: 'Chấm công (TA)' }, { label: 'Log chấm công' }]}
      headerMeta={
        <span className="inline-flex max-w-full items-center gap-1 text-xs text-slate-500 dark:text-slate-400" title={tabDef.description}>
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="hidden truncate 2xl:inline">{tabDef.description}</span>
          <span className="sr-only 2xl:hidden">{tabDef.description}</span>
        </span>
      }
      actions={
        // QUY TẮC 2 HÀNG: tab nằm ở header, toolbar của lưới là hàng 2.
        <div className="w-full min-w-0 lg:w-[36rem]">
          <Tabs
            tabs={tabs.map(({ id, label, shortLabel }) => ({ id, label, shortLabel }))}
            activeTab={activeTab}
            onChange={changeTab}
            showDropdown
            size="sm"
            className="!border-b-0 !bg-transparent"
          />
        </div>
      }
    >
      {activeTab === 'profiles' && <ProfilesTab params={searchParams} updateParams={updateParams} legalEntities={legalEntities} />}
      {activeTab === 'logs' && <LogsTab params={searchParams} updateParams={updateParams} legalEntities={legalEntities} />}
      {activeTab === 'imports' && <ImportBatchesTab params={searchParams} updateParams={updateParams} legalEntities={legalEntities} />}
      {activeTab === 'devices' && <DevicesTab params={searchParams} updateParams={updateParams} legalEntities={legalEntities} />}
    </PageContainer>
  );
};

export default TaLogPage;
