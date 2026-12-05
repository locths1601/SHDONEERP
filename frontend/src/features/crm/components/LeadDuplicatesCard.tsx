import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, GitMerge, Link2 } from 'lucide-react';
import { Card } from '@/components/common/Card';
import { Button } from '@/components/common/Button';
import { StatusBadge } from '@/components/common/StatusBadge';
import { describeMaskedLead, formatMatchedFields, getDuplicateKindLabel, splitLeadDuplicateHints } from '../duplicateHelpers';
import { useLeadDuplicates } from '../duplicateHooks';
import { LeadStatusBadge } from './CrmUi';
import { LeadMergeDialog } from './LeadMergeDialog';

interface Props {
  leadId: string;
  /** Sau hợp nhất: survivor khác lead đang xem → trang gọi điều hướng sang survivor. */
  onMerged?: (survivorId: string) => void;
}

/**
 * "Trùng lặp & liên kết" trên trang lead (FEAT-34): lead nghi trùng cùng khối (xem được, hợp nhất nếu có quyền)
 * và lead cùng người ở khối khác (AS-A-11 — chỉ hiện khối + người phụ trách). Ẩn khi không có gợi ý.
 */
export const LeadDuplicatesCard: React.FC<Props> = ({ leadId, onMerged }) => {
  const { data } = useLeadDuplicates(leadId);
  const [mergeWith, setMergeWith] = useState<string | null>(null);
  const { visible, masked } = splitLeadDuplicateHints(data);
  if (visible.length + masked.length === 0) return null;

  return (
    <>
      <Card
        compact
        title={
          <span className="inline-flex items-center gap-1.5">
            <Copy className="w-4 h-4" /> Trùng lặp & liên kết ({visible.length + masked.length})
          </span>
        }
      >
        <ul className="space-y-2">
          {visible.map((h) => {
            const fields = formatMatchedFields(h.matchedFields);
            return (
              <li key={h.leadId} className="rounded-md border border-slate-200 dark:border-slate-800 p-2 text-xs space-y-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Link
                    to={`/crm/leads/${h.leadId}`}
                    className="font-medium text-sky-700 dark:text-sky-300 hover:underline tabular-nums truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded-sm"
                    title={[h.leadCode, h.fullName].filter(Boolean).join(' · ')}
                  >
                    {h.leadCode}
                    {h.fullName ? ` · ${h.fullName}` : ''}
                  </Link>
                  {h.status && <LeadStatusBadge status={h.status} />}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap text-slate-500 dark:text-slate-400">
                  <StatusBadge status={h.kind} label={getDuplicateKindLabel(h.kind)} tone={h.kind === 'PossibleDuplicate' ? 'warning' : 'neutral'} size="sm" />
                  <span>Phụ trách: {h.assignedToName || 'chưa giao'}</span>
                  {fields && <span>· trùng {fields}</span>}
                </div>
                {h.canMerge && (
                  <div className="flex justify-end">
                    <Button size="xs" variant="outline" icon={GitMerge} onClick={() => setMergeWith(h.leadId ?? null)}>
                      Hợp nhất
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
          {masked.map((h, i) => {
            const fields = formatMatchedFields(h.matchedFields);
            return (
              <li
                key={`masked-${i}`}
                className="relative flex gap-1.5 rounded-md border border-dashed border-slate-200 dark:border-slate-800 p-2 text-xs text-slate-600 dark:text-slate-300"
                title="Chỉ liên kết, không xem được chi tiết."
              >
                <Link2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                <span className="min-w-0">
                  {describeMaskedLead(h)}
                  {fields && <span className="text-slate-500"> · trùng {fields}</span>}
                  <span className="block text-[11px] text-slate-500">
                    {getDuplicateKindLabel(h.kind)}
                    <span className="sr-only"> — chỉ liên kết, không xem được chi tiết.</span>
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </Card>
      <LeadMergeDialog
        isOpen={Boolean(mergeWith)}
        leadIds={mergeWith ? [leadId, mergeWith] : []}
        onClose={() => setMergeWith(null)}
        onMerged={(survivorId) => {
          setMergeWith(null);
          onMerged?.(survivorId);
        }}
      />
    </>
  );
};
