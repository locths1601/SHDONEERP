import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { BarChart3, FileText, Search, Settings2, Target, type LucideIcon } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { useHasPermission } from '@/hooks/usePermission';
import { cn } from '@/lib/utils';
import { PRIVACY_PERMISSIONS } from '../types';
import { TabForbidden } from '../components/PrivacyUi';
import { PurposesTab } from '../components/PurposesTab';
import { NoticesTab } from '../components/NoticesTab';
import { LookupTab } from '../components/LookupTab';
import { ReconciliationTab } from '../components/ReconciliationTab';
import { SettingsTab } from '../components/SettingsTab';

type TabKey = 'purposes' | 'notices' | 'lookup' | 'reconciliation' | 'settings';

const TABS: { key: TabKey; label: string; icon: LucideIcon; permission: string }[] = [
  { key: 'purposes', label: 'Mục đích', icon: Target, permission: PRIVACY_PERMISSIONS.admin },
  { key: 'notices', label: 'Thông báo bảo mật', icon: FileText, permission: PRIVACY_PERMISSIONS.admin },
  { key: 'lookup', label: 'Tra cứu', icon: Search, permission: PRIVACY_PERMISSIONS.admin },
  { key: 'reconciliation', label: 'Đối soát', icon: BarChart3, permission: PRIVACY_PERMISSIONS.crmView },
  { key: 'settings', label: 'Thiết lập', icon: Settings2, permission: PRIVACY_PERMISSIONS.admin },
];

/** Tham số URL riêng của từng tab — xoá khi đổi tab để URL gọn. */
const TAB_PARAMS = ['ns', 'nle', 'lt', 'lv', 'rle', 'rbu', 'rf', 'rt'];

/**
 * SCR-CRM-11 — Đồng ý & quyền riêng tư: mục đích, thông báo bảo mật có phiên bản, tra cứu sổ đồng ý, đối soát, tuổi giám hộ.
 * Hàng 1: tiêu đề + tab (cụm actions); hàng 2: toolbar của tab (Rule 25 — 2 hàng phía trên bảng).
 */
export const PrivacyConsentAdminPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const isAdmin = useHasPermission(PRIVACY_PERMISSIONS.admin);
  const canView = useHasPermission(PRIVACY_PERMISSIONS.crmView);
  const allowed = (p: string) => (p === PRIVACY_PERMISSIONS.admin ? isAdmin : canView);

  const requested = params.get('tab') as TabKey | null;
  const fallback: TabKey = isAdmin ? 'purposes' : 'reconciliation';
  const tab: TabKey = requested && TABS.some((t) => t.key === requested) ? requested : fallback;
  const active = TABS.find((t) => t.key === tab)!;

  const setTab = (key: TabKey) => {
    const next = new URLSearchParams(params);
    TAB_PARAMS.forEach((k) => next.delete(k));
    if (key === fallback) next.delete('tab');
    else next.set('tab', key);
    setParams(next, { replace: true });
  };

  const tabs = (
    <div role="tablist" aria-label="Chức năng quyền riêng tư" className="inline-flex h-[30px] short:h-[26px] max-w-full rounded-md border border-slate-200 dark:border-slate-700 p-0.5 overflow-x-auto [scrollbar-width:none]">
      {TABS.map((t) => {
        const selected = t.key === tab;
        const Icon = t.icon;
        const locked = !allowed(t.permission);
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`privacy-tab-${t.key}`}
            aria-label={t.label}
            title={locked ? `${t.label} — cần quyền ${t.permission}` : t.label}
            onClick={() => setTab(t.key)}
            className={cn(
              'px-2.5 rounded text-xs font-medium whitespace-nowrap transition-colors inline-flex items-center gap-1.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
              selected ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800',
              locked && !selected && 'opacity-50'
            )}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span className={selected ? 'hidden sm:inline' : 'hidden lg:inline'}>{t.label}</span>
          </button>
        );
      })}
    </div>
  );

  let content: React.ReactNode;
  if (!allowed(active.permission)) content = <TabForbidden permission={active.permission} />;
  else if (tab === 'purposes') content = <PurposesTab />;
  else if (tab === 'notices') content = <NoticesTab />;
  else if (tab === 'lookup') content = <LookupTab />;
  else if (tab === 'reconciliation') content = <ReconciliationTab />;
  else content = <SettingsTab />;

  return (
    <PageContainer
      compact
      title="Đồng ý & quyền riêng tư"
      subtitle="Quản trị mục đích xử lý dữ liệu, thông báo bảo mật có phiên bản, tra cứu sổ đồng ý (chỉ ghi thêm), đối soát và tuổi cần người giám hộ đồng ý."
      breadcrumbs={[{ label: 'CRM' }, { label: 'Đồng ý & quyền riêng tư' }]}
      actions={tabs}
    >
      <div id={`privacy-tab-${tab}`} role="tabpanel" aria-label={active.label} className="min-w-0">
        {content}
      </div>
    </PageContainer>
  );
};
