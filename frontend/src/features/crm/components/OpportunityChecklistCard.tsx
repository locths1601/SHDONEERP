import React, { useState } from 'react';
import { Ban, Check, ClipboardList, RotateCcw } from 'lucide-react';
import { Card } from '@/components/common/Card';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { Textarea } from '@/components/common/Input';
import { EmptyState } from '@/components/common/EmptyState';
import { formatDateTimeVi } from '../crmHelpers';
import { checklistProgress, EVIDENCE_TYPE_LABELS, groupChecklistByTemplate } from '../opportunityHelpers';
import { toastOpportunityError, useUpdateChecklistItem } from '../opportunityHooks';
import type { CrmChecklistItemStatus, CrmOpportunityChecklistItemDto, CrmOpportunityDto } from '../opportunityTypes';
import { ChecklistStatusBadge } from './OpportunityUi';

const ActionBtn: React.FC<{ label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }> = ({ label, onClick, disabled, children }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={onClick}
    disabled={disabled}
    className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-blue-500/40"
  >
    {children}
  </button>
);

/** Checklist của cơ hội: tick Xong / Miễn (có lý do) / về Chưa xong; nhóm theo mẫu. */
export const OpportunityChecklistCard: React.FC<{ opportunity: CrmOpportunityDto; canEdit: boolean; onReload: () => Promise<unknown> }> = ({ opportunity: opp, canEdit, onReload }) => {
  const update = useUpdateChecklistItem();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [waiveFor, setWaiveFor] = useState<CrmOpportunityChecklistItemDto | null>(null);
  const [waiveReason, setWaiveReason] = useState('');
  const [waiveTouched, setWaiveTouched] = useState(false);
  const groups = groupChecklistByTemplate(opp.checklist);
  const progress = checklistProgress(opp.checklist);

  const setStatus = async (it: CrmOpportunityChecklistItemDto, status: CrmChecklistItemStatus, reason?: string) => {
    const key = `${it.templateId}::${it.itemCode}`;
    setBusyKey(key);
    try {
      await update.mutateAsync({ id: opp.id, payload: { templateId: it.templateId, itemCode: it.itemCode, status, waiveReason: status === 'Waived' ? reason?.trim() || null : null, rowVersion: opp.rowVersion ?? null } });
      return true;
    } catch (err) {
      toastOpportunityError(err, 'Không cập nhật được checklist.');
      if ((err as { code?: string })?.code === 'CONCURRENCY_CONFLICT') void onReload();
      return false;
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <Card
      compact
      title={
        <span className="inline-flex items-center gap-1.5">
          <ClipboardList className="w-4 h-4" /> Checklist
          {progress.total > 0 && (
            <span className="text-xs font-normal text-slate-500 tabular-nums">
              ({progress.done + progress.waived}/{progress.total}
              {progress.mandatoryPending > 0 ? ` · còn ${progress.mandatoryPending} bắt buộc` : ''})
            </span>
          )}
        </span>
      }
    >
      {groups.length === 0 ? (
        <EmptyState icon={<ClipboardList className="w-6 h-6" />} title="Chưa có checklist" description="Checklist xuất hiện khi giai đoạn của pipeline có điều kiện Checklist." className="border-0 p-4" />
      ) : (
        <div className="space-y-3">
          {groups.map((g) => (
            <section key={g.templateId}>
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1 truncate" title={g.templateCode}>
                {g.templateName} <span className="font-mono font-normal text-slate-400">{g.templateCode}</span>
              </h4>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {g.items.map((it) => {
                  const key = `${it.templateId}::${it.itemCode}`;
                  const busy = busyKey === key;
                  return (
                    <li key={key} className="py-1.5 flex items-start gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] text-slate-800 dark:text-slate-100 break-words">
                          {it.label}
                          {it.isMandatory && <span className="text-rose-600 ml-0.5" title="Bắt buộc">*</span>}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                          <ChecklistStatusBadge status={it.status} />
                          <span>{EVIDENCE_TYPE_LABELS[it.evidenceType] ?? it.evidenceType}</span>
                          {it.documentCode && <span className="font-mono">{it.documentCode}</span>}
                          {it.status !== 'Pending' && it.completedByName && (
                            <span className="tabular-nums">
                              · {it.completedByName} {formatDateTimeVi(it.completedAtUtc, '')}
                            </span>
                          )}
                        </div>
                        {it.status === 'Waived' && it.waiveReason && <p className="text-[11px] text-slate-600 dark:text-slate-300 break-words">Lý do miễn: {it.waiveReason}</p>}
                      </div>
                      {canEdit && (
                        <div className="flex items-center shrink-0">
                          {it.status !== 'Done' && (
                            <ActionBtn label={`Đánh dấu xong: ${it.label}`} disabled={busy || update.isPending} onClick={() => void setStatus(it, 'Done')}>
                              <Check className="w-3.5 h-3.5" />
                            </ActionBtn>
                          )}
                          {it.status !== 'Waived' && it.allowWaive && (
                            <ActionBtn
                              label={`Miễn: ${it.label}`}
                              disabled={busy || update.isPending}
                              onClick={() => {
                                setWaiveFor(it);
                                setWaiveReason('');
                                setWaiveTouched(false);
                              }}
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </ActionBtn>
                          )}
                          {it.status !== 'Pending' && (
                            <ActionBtn label={`Về chưa xong: ${it.label}`} disabled={busy || update.isPending} onClick={() => void setStatus(it, 'Pending')}>
                              <RotateCcw className="w-3.5 h-3.5" />
                            </ActionBtn>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {waiveFor && (
        <Modal
          isOpen
          onClose={() => !update.isPending && setWaiveFor(null)}
          size="md"
          title="Miễn mục checklist"
          description={waiveFor.label}
          isDirty={Boolean(waiveReason) && !update.isPending}
          footer={
            <>
              <Button variant="ghost" onClick={() => setWaiveFor(null)} disabled={update.isPending}>
                Huỷ
              </Button>
              <Button
                loading={update.isPending}
                onClick={async () => {
                  setWaiveTouched(true);
                  if (!waiveReason.trim()) return;
                  if (await setStatus(waiveFor, 'Waived', waiveReason)) setWaiveFor(null);
                }}
              >
                Miễn mục này
              </Button>
            </>
          }
        >
          <Textarea
            label="Lý do miễn *"
            rows={3}
            maxLength={300}
            showCharCount
            value={waiveReason}
            onChange={(e) => setWaiveReason(e.target.value)}
            placeholder="Vd. Đã nộp bản gốc tại văn phòng, không cần bản scan"
            error={waiveTouched && !waiveReason.trim() ? 'Nhập lý do miễn' : undefined}
          />
        </Modal>
      )}
    </Card>
  );
};
