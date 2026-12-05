import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { MessagesSquare, Send } from 'lucide-react';
import { Card } from '@/components/common/Card';
import { Button } from '@/components/common/Button';
import { QueryErrorState } from '@/components/common/QueryState';
import { useHasPermission } from '@/hooks/usePermission';
import { formatDateTimeVi } from '@/features/crm/crmHelpers';
import { channelLabel } from '../helpers';
import { useLeadMessages } from '../hooks';
import { COMM_PERMISSIONS } from '../types';
import { DirectionIcon, MessageStatusCell } from './HubUi';
import { MessageDetailDrawer } from './MessageDetailDrawer';
import { SendMessageDrawer } from './SendMessageDrawer';

const PAGE_SIZE = 20;

interface Props {
  leadId: string;
  leadCode?: string;
  /** Gửi từ cơ hội (trang cơ hội) — drawer gửi dùng bối cảnh cơ hội. */
  opportunityId?: string | null;
  targetLabel?: string;
  /** Drawer gửi tin do trang điều khiển (nút "Gửi tin" trên header). */
  sendOpen: boolean;
  onSendOpenChange: (open: boolean) => void;
  className?: string;
}

/**
 * Thẻ "Tin nhắn" trên trang lead / cơ hội (FEAT-17): 20 tin gần nhất của lead (gửi đi + tin đến), trạng thái + lý do chặn,
 * bấm để xem chi tiết; kèm drawer "Gửi tin". Không có quyền xem → thẻ báo gọn, không chặn trang.
 */
export const LeadMessagesCard: React.FC<Props> = ({ leadId, leadCode, opportunityId, targetLabel, sendOpen, onSendOpenChange, className }) => {
  const canSend = useHasPermission(COMM_PERMISSIONS.messageSend);
  const canLog = useHasPermission(COMM_PERMISSIONS.logView);
  const q = useLeadMessages(leadId, PAGE_SIZE);
  const [openId, setOpenId] = useState<string | null>(null);
  const items = q.data?.items ?? [];
  const total = q.data?.totalItems ?? items.length;

  return (
    <>
      <Card
        compact
        className={className}
        title={
          <span className="inline-flex items-center gap-1.5">
            <MessagesSquare className="w-4 h-4" /> Tin nhắn{q.data ? ` (${total})` : ''}
          </span>
        }
        actions={
          <div className="flex items-center gap-1.5">
            {canLog && total > items.length && leadCode && (
              <Link to={`/comm/messages?q=${encodeURIComponent(leadCode)}`} className="text-xs text-blue-700 dark:text-sky-300 hover:underline whitespace-nowrap">
                Xem tất cả
              </Link>
            )}
            {canSend && (
              <Button size="sm" variant="outline" icon={Send} onClick={() => onSendOpenChange(true)} aria-label="Gửi tin" title="Gửi tin cho khách">
                <span className="hidden sm:inline">Gửi tin</span>
              </Button>
            )}
          </div>
        }
      >
        {q.isLoading ? (
          <div className="space-y-2" aria-busy>
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-10 rounded-md bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : q.isError ? (
          <QueryErrorState compact error={q.error} onRetry={() => void q.refetch()} title="Không tải được tin nhắn" />
        ) : items.length === 0 ? (
          <p className="py-3 text-center text-xs text-slate-500">
            Chưa có tin nhắn với khách.{canSend ? ' Bấm "Gửi tin" để gửi Zalo / SMS / Email theo mẫu đã duyệt.' : ''}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 -my-1">
            {items.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(m.id)}
                  className="w-full text-left py-1.5 px-1 -mx-1 rounded hover:bg-slate-50 dark:hover:bg-slate-800/60 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                  title="Xem chi tiết tin"
                >
                  <span className="flex items-center gap-1.5 min-w-0 text-xs">
                    <DirectionIcon direction={m.direction} />
                    <span className="font-medium text-slate-700 dark:text-slate-200 shrink-0">{channelLabel(m.channel)}</span>
                    <span className="text-slate-500 truncate min-w-0">{m.direction === 'In' ? m.toName || 'Khách' : m.toName || m.toAddress}</span>
                    <span className="ml-auto shrink-0">
                      <MessageStatusCell status={m.status} blockReason={m.blockReason} />
                    </span>
                  </span>
                  <span className="flex items-center gap-2 min-w-0 mt-0.5">
                    <span className="text-[13px] text-slate-700 dark:text-slate-200 truncate min-w-0 flex-1">{m.renderedSubject || m.renderedBody}</span>
                    <span className="text-[11px] text-slate-500 tabular-nums shrink-0">{formatDateTimeVi(m.createdAtUtc)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {canSend && (
        <SendMessageDrawer
          isOpen={sendOpen}
          onClose={() => onSendOpenChange(false)}
          leadId={leadId}
          opportunityId={opportunityId}
          targetLabel={targetLabel}
          onOpenMessage={(id) => {
            onSendOpenChange(false);
            setOpenId(id);
          }}
        />
      )}
      <MessageDetailDrawer messageId={sendOpen ? null : openId} onClose={() => setOpenId(null)} onOpenMessage={setOpenId} />
    </>
  );
};
