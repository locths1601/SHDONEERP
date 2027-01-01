import { useNavigate } from 'react-router-dom';
import { Inbox } from 'lucide-react';
import { BlockSkeleton, Card, QueryErrorState, StatusBadge } from '@/components/common';
import { URGENCY_LABEL, isUrgent } from '../../documents/documentUi';
import { useIncomingDocuments } from '../../documents/hooks/useIncomingDocuments';
import { EOFFICE_ROUTES } from '../../constants';

const QUERY = { mine: true, sortBy: 'Due', sortOrder: 'ASC', pageNumber: 1, pageSize: 5 } as const;

/** TQ-02: văn bản đến tôi đang xử lý, hạn gần nhất trước (quá hạn, hôm nay, sắp tới). Văn bản không có hạn không hiện ở đây. */
export function DueDocuments({ today }: { today: string }) {
  const navigate = useNavigate();
  const list = useIncomingDocuments(QUERY);
  const docs = (list.data?.items ?? []).filter((d) => d.dueDate);

  return (
    <Card compact title={<span className="inline-flex items-center gap-2"><Inbox className="h-4 w-4 text-amber-600" aria-hidden />Văn bản đến hạn</span>}>
      {list.isLoading ? (
        <BlockSkeleton />
      ) : list.isError ? (
        <QueryErrorState error={list.error} onRetry={() => void list.refetch()} title="Không tải được văn bản đến hạn" />
      ) : docs.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Bạn không có văn bản nào sắp đến hạn.</p>
      ) : (
        <ul className="divide-y divide-border">
          {docs.map((d) => {
            const day = d.dueDate!.slice(0, 10);
            const short = `${day.slice(8, 10)}/${day.slice(5, 7)}`;
            const label = d.isOverdue ? `Quá hạn ${short}` : day === today ? 'Hôm nay' : short;
            return (
              <li key={d.id}>
                <button type="button" onClick={() => navigate(`${EOFFICE_ROUTES.incoming}?mine=1&doc=${d.id}`)}
                  className="flex w-full min-w-0 items-center gap-2 rounded-md px-1 py-2 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="shrink-0 text-sm font-medium">{d.symbol}</span>
                  {isUrgent(d.urgency) && <StatusBadge status={d.urgency} label={URGENCY_LABEL[d.urgency]} tone="danger" size="sm" />}
                  <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground" title={d.summary}>{d.summary}</span>
                  <span className={`shrink-0 text-xs tabular-nums ${d.isOverdue ? 'font-semibold text-rose-600 dark:text-rose-400' : day === today ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-muted-foreground'}`}>{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
