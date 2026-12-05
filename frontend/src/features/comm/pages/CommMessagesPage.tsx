import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { Gauge, ScrollText, type LucideIcon } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { useHasPermission } from '@/hooks/usePermission';
import { cn } from '@/lib/utils';
import { COMM_PERMISSIONS } from '../types';
import { MESSAGE_URL_KEYS, resolveMessagesTab, type MessagesTabKey } from '../hubHelpers';
import { MessageLogTab } from '../components/MessageLogTab';
import { QuotasTab } from '../components/QuotasTab';

const TABS: { key: MessagesTabKey; label: string; icon: LucideIcon }[] = [
  { key: 'log', label: 'Nhật ký gửi', icon: ScrollText },
  { key: 'quotas', label: 'Hạn mức', icon: Gauge },
];

/**
 * SCR-CRM-16 — Nhật ký gửi tin (FEAT-17): mọi tin gửi đi / tin đến với trạng thái, lý do chặn, chi tiết kiểm tra + sự kiện;
 * tab "Hạn mức" khối × kênh × ngày. Guard route: comm.log.view. Hàng 1: tiêu đề + tab; hàng 2: toolbar lưới (Rule 25).
 */
export const CommMessagesPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const canManageQuota = useHasPermission(COMM_PERMISSIONS.quotaManage);
  const tab = resolveMessagesTab(params.get('tab'));
  const active = TABS.find((t) => t.key === tab)!;

  const setTab = (key: MessagesTabKey) => {
    const next = new URLSearchParams(params);
    (MESSAGE_URL_KEYS as readonly string[]).forEach((k) => next.delete(k));
    if (key === 'log') next.delete('tab');
    else next.set('tab', key);
    setParams(next, { replace: true });
  };

  const tabs = (
    <div role="tablist" aria-label="Nhật ký gửi tin" className="inline-flex h-[30px] short:h-[26px] max-w-full rounded-md border border-slate-200 dark:border-slate-700 p-0.5 overflow-x-auto [scrollbar-width:none]">
      {TABS.map((t) => {
        const selected = t.key === tab;
        const Icon = t.icon;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`comm-msg-tab-${t.key}`}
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
      title="Nhật ký gửi tin"
      subtitle="Tin Email / Zalo ZNS / Zalo OA / SMS gửi khách và tin khách nhắn đến: trạng thái giao nhận, lý do bị chặn, kết quả kiểm tra đồng ý, sự kiện gửi, SMS dự phòng; hạn mức gửi theo khối × kênh × ngày."
      breadcrumbs={[{ label: 'CRM' }, { label: 'Nhật ký gửi tin' }]}
      actions={tabs}
    >
      <div id={`comm-msg-tab-${tab}`} role="tabpanel" aria-label={active.label} className="min-w-0">
        {tab === 'log' ? <MessageLogTab /> : <QuotasTab canManage={canManageQuota} />}
      </div>
    </PageContainer>
  );
};
