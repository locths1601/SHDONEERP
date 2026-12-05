import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlarmClock, ShieldAlert, Users, type LucideIcon } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { useHasPermission } from '@/hooks/usePermission';
import { cn } from '@/lib/utils';
import { CRM_SLA_PERMISSIONS } from '../slaTypes';
import { SlaPoliciesTab } from '../components/SlaPoliciesTab';
import { SlaPoolsTab } from '../components/SlaPoolsTab';
import { SlaViolationsTab } from '../components/SlaViolationsTab';

type TabKey = 'policies' | 'pools' | 'violations';

const TABS: { key: TabKey; label: string; icon: LucideIcon }[] = [
  { key: 'policies', label: 'Chính sách SLA', icon: AlarmClock },
  { key: 'pools', label: 'Nhóm phân bổ', icon: Users },
  { key: 'violations', label: 'Báo cáo vi phạm', icon: ShieldAlert },
];

/** Tham số URL riêng của từng tab — xoá khi đổi tab để URL gọn. */
const TAB_PARAMS = ['pbu', 'pool', 'vbu', 'vf', 'vt'];

/**
 * SCR-CRM-13 — SLA & phân bổ lead (FEAT-15): chính sách theo khối × mức ưu tiên, nhóm phân bổ vòng tròn + WIP, báo cáo vi phạm theo người.
 * Xem: crm.sla.view (guard ở route); sửa chính sách / nhóm: crm.sla.manage (backend kiểm theo phạm vi khối).
 * Hàng 1: tiêu đề + tab (cụm actions); hàng 2: toolbar lưới của tab (Rule 25 — 2 hàng phía trên bảng).
 */
export const CrmSlaPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const canManage = useHasPermission(CRM_SLA_PERMISSIONS.manage);
  const requested = params.get('tab') as TabKey | null;
  const tab: TabKey = requested && TABS.some((t) => t.key === requested) ? requested : 'policies';
  const active = TABS.find((t) => t.key === tab)!;

  const setTab = (key: TabKey) => {
    const next = new URLSearchParams(params);
    TAB_PARAMS.forEach((k) => next.delete(k));
    if (key === 'policies') next.delete('tab');
    else next.set('tab', key);
    setParams(next, { replace: true });
  };

  const tabs = (
    <div role="tablist" aria-label="SLA & phân bổ lead" className="inline-flex h-[30px] short:h-[26px] max-w-full rounded-md border border-slate-200 dark:border-slate-700 p-0.5 overflow-x-auto [scrollbar-width:none]">
      {TABS.map((t) => {
        const selected = t.key === tab;
        const Icon = t.icon;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`crm-sla-tab-${t.key}`}
            aria-label={t.label}
            title={t.label}
            onClick={() => setTab(t.key)}
            className={cn(
              'px-2.5 rounded text-xs font-medium whitespace-nowrap transition-colors inline-flex items-center gap-1.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
              selected ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            )}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span className={selected ? 'hidden sm:inline' : 'hidden lg:inline'}>{t.label}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <PageContainer
      compact
      title="SLA & phân bổ lead"
      subtitle="Hạn phản hồi lần đầu theo khối × mức ưu tiên (tính bằng phút làm việc), cảnh báo, thu hồi khi quá hạn, nhóm phân bổ vòng tròn có giới hạn WIP và báo cáo vi phạm theo tư vấn viên."
      breadcrumbs={[{ label: 'CRM' }, { label: 'SLA & phân bổ lead' }]}
      actions={tabs}
    >
      <div id={`crm-sla-tab-${tab}`} role="tabpanel" aria-label={active.label} className="min-w-0">
        {tab === 'policies' && <SlaPoliciesTab canManage={canManage} />}
        {tab === 'pools' && <SlaPoolsTab canManage={canManage} />}
        {tab === 'violations' && <SlaViolationsTab />}
      </div>
    </PageContainer>
  );
};
