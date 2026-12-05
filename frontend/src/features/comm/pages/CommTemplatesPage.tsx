import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { BadgeCheck, FileText, Send, type LucideIcon } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { useHasPermission } from '@/hooks/usePermission';
import { cn } from '@/lib/utils';
import { COMM_PERMISSIONS } from '../types';
import { resolveCommTab, type CommTabKey } from '../helpers';
import { TemplatesTab } from '../components/TemplatesTab';
import { BrandsTab } from '../components/BrandsTab';
import { SenderIdentitiesTab } from '../components/SenderIdentitiesTab';

const TABS: { key: CommTabKey; label: string; icon: LucideIcon; needsBrand: boolean }[] = [
  { key: 'templates', label: 'Mẫu tin', icon: FileText, needsBrand: false },
  { key: 'brands', label: 'Thương hiệu', icon: BadgeCheck, needsBrand: true },
  { key: 'identities', label: 'Danh tính gửi', icon: Send, needsBrand: true },
];

/** Tham số URL riêng của từng tab — xoá khi đổi tab để URL gọn. */
const TAB_PARAMS = ['q', 'ch', 'brand', 'cls', 'st', 'pending', 'page', 'size', 'tpl', 'brandId', 'ibrand', 'ich', 'identity'];

/**
 * SCR-CRM-14 — Mẫu tin & thương hiệu (FEAT-18): mẫu tin có phiên bản + duyệt, danh mục thương hiệu, danh tính gửi theo kênh.
 * Guard route: comm.template.manage HOẶC comm.brand.manage. Hàng 1: tiêu đề + tab; hàng 2: toolbar lưới của tab (Rule 25).
 */
export const CommTemplatesPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const canTemplates = useHasPermission(COMM_PERMISSIONS.templateManage);
  const canBrands = useHasPermission(COMM_PERMISSIONS.brandManage);
  const tab = resolveCommTab(params.get('tab'), canTemplates, canBrands);
  const visible = TABS.filter((t) => (t.needsBrand ? canBrands : canTemplates));
  const active = TABS.find((t) => t.key === tab)!;

  const setTab = (key: CommTabKey) => {
    const next = new URLSearchParams(params);
    TAB_PARAMS.forEach((k) => next.delete(k));
    if (key === visible[0]?.key) next.delete('tab');
    else next.set('tab', key);
    setParams(next, { replace: true });
  };

  const tabs =
    visible.length > 1 ? (
      <div role="tablist" aria-label="Mẫu tin & thương hiệu" className="inline-flex h-[30px] short:h-[26px] max-w-full rounded-md border border-slate-200 dark:border-slate-700 p-0.5 overflow-x-auto [scrollbar-width:none]">
        {visible.map((t) => {
          const selected = t.key === tab;
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`comm-tab-${t.key}`}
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
    ) : undefined;

  return (
    <PageContainer
      compact
      title="Mẫu tin & thương hiệu"
      subtitle="Mẫu Email / Zalo ZNS / Zalo OA / SMS có phiên bản và duyệt (Marketing phải do người khác duyệt — BR-CRM-039), trường trộn, xem trước với lead thật; danh mục thương hiệu và danh tính gửi theo kênh."
      breadcrumbs={[{ label: 'CRM' }, { label: 'Mẫu tin & thương hiệu' }]}
      actions={tabs}
    >
      <div id={`comm-tab-${tab}`} role="tabpanel" aria-label={active.label} className="min-w-0">
        {tab === 'templates' && <TemplatesTab canManage={canTemplates} />}
        {tab === 'brands' && <BrandsTab canManage={canBrands} />}
        {tab === 'identities' && <SenderIdentitiesTab canManage={canBrands} />}
      </div>
    </PageContainer>
  );
};
