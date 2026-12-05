import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Flag, GraduationCap, History } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { CustomSelect } from '@/components/common/CustomSelect';
import { Input } from '@/components/common/Input';
import { asApiError } from '@/components/common/QueryState';
import { Skeleton } from '@/components/common/Skeleton';
import { FIELD_ERROR, FIELD_LABEL, FORM_GRID } from '@/lib/controlSize';
import { formatUtcDate } from '@/lib/utils';
import { useItemLookup } from '../../system-reference-data/hooks/useItems';
import { useChangeDossierMilestone, useChangeTrainingStatus, useDossierTracking } from '../hooks';
import { TRACKING_CATALOGS } from '../types';

interface Props {
  partyId: string;
  canManage?: boolean;
}

/**
 * Trạng thái học viên + mốc tiến độ hồ sơ (13 mốc, Excel SHD) + lịch sử chuyển mốc.
 * Lùi mốc bắt buộc ghi lý do (giả định PO-016).
 */
export const DossierTrackingCard: React.FC<Props> = ({ partyId, canManage }) => {
  const { data, isLoading } = useDossierTracking(partyId);
  const statuses = useItemLookup(TRACKING_CATALOGS.trainingStatus);
  const milestones = useItemLookup(TRACKING_CATALOGS.dossierMilestone);
  const changeStatus = useChangeTrainingStatus();
  const changeMilestone = useChangeDossierMilestone();

  const [milestoneId, setMilestoneId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMilestoneId(data?.dossierMilestoneItemId ?? '');
    setNote('');
    setError(null);
  }, [data?.dossierMilestoneItemId]);

  const milestoneList = useMemo(
    () => [...(milestones.data ?? [])].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)),
    [milestones.data]
  );
  const currentIndex = milestoneList.findIndex((m) => m.id === data?.dossierMilestoneItemId);
  const targetIndex = milestoneList.findIndex((m) => m.id === milestoneId);
  const isBackward = currentIndex >= 0 && targetIndex >= 0 && targetIndex < currentIndex;
  const isChanged = Boolean(milestoneId) && milestoneId !== (data?.dossierMilestoneItemId ?? '');

  const submitMilestone = async () => {
    if (isBackward && !note.trim()) {
      setError('Lùi mốc tiến độ phải ghi rõ lý do.');
      return;
    }
    setError(null);
    try {
      await changeMilestone.mutateAsync({ partyId, milestoneItemId: milestoneId, note: note.trim() || undefined });
    } catch (err: unknown) {
      setError(asApiError(err).message || 'Không thể chuyển mốc.');
    }
  };

  if (isLoading) return <Skeleton className="h-28 w-full rounded-xl" />;
  if (!data) return null;

  return (
    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3 text-xs">
      <div className={`${FORM_GRID} grid-cols-1 md:grid-cols-3`}>
        <div>
          <label className={`${FIELD_LABEL} flex items-center gap-1`} htmlFor="training-status">
            <GraduationCap className="w-3.5 h-3.5 text-indigo-500" /> Trạng thái học viên
          </label>
          <CustomSelect id="training-status" size="sm" disabled={!canManage || changeStatus.isPending}
            placeholder="— Chưa cập nhật —"
            value={data.trainingStatusItemId ?? ''}
            onChange={(v) => v && changeStatus.mutate({ partyId, trainingStatusItemId: v })}
            options={(statuses.data ?? []).map((s) => ({ value: s.id, label: s.name }))} />
        </div>

        <div className="md:col-span-2">
          <label className={`${FIELD_LABEL} flex items-center gap-1`} htmlFor="dossier-milestone">
            <Flag className="w-3.5 h-3.5 text-sky-600" /> Mốc tiến độ hồ sơ
            {data.dossierMilestoneChangedAtUtc && (
              <span className="font-normal normal-case tracking-normal text-slate-400 ml-1 truncate">· cập nhật {formatUtcDate(data.dossierMilestoneChangedAtUtc)}</span>
            )}
          </label>
          <div className="flex items-center gap-2">
            <CustomSelect id="dossier-milestone" size="sm" containerClassName="flex-1 min-w-0" disabled={!canManage} value={milestoneId}
              placeholder="— Chưa bắt đầu —"
              onChange={(v) => setMilestoneId(v)}
              options={milestoneList.map((m, idx) => ({ value: m.id, label: `${idx + 1}. ${m.name}` }))} />
            {canManage && isChanged && (
              <Button size="sm" variant="primary" className="shrink-0" isLoading={changeMilestone.isPending} onClick={submitMilestone}>
                Chuyển mốc
              </Button>
            )}
          </div>
          {canManage && isChanged && (
            <div className="mt-1.5">
              <Input controlSize="sm" value={note} onChange={(e) => setNote(e.target.value)}
                aria-label="Ghi chú chuyển mốc" required={isBackward}
                placeholder={isBackward ? 'Bắt buộc: lý do lùi mốc…' : 'Ghi chú (không bắt buộc)'} />
            </div>
          )}
          {error && <p role="alert" className={FIELD_ERROR}>{error}</p>}
        </div>
      </div>

      {/* Thanh mốc */}
      {milestoneList.length > 0 && (
        <div className="flex gap-0.5" aria-label="Tiến trình 13 mốc">
          {milestoneList.map((m, idx) => (
            <div key={m.id} title={`${idx + 1}. ${m.name}`}
              className={`h-1.5 flex-1 rounded-full ${currentIndex >= 0 && idx <= currentIndex ? 'bg-sky-500' : 'bg-slate-200 dark:bg-slate-700'}`} />
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
        <span>Cán bộ xử lý: <strong className="text-slate-700 dark:text-slate-200">{data.processingStaffFullName || 'Chưa phân công'}</strong></span>
        <span>NTV/Sales: <strong className="text-slate-700 dark:text-slate-200">{data.salesOwnerFullName || 'Chưa phân công'}</strong></span>
      </div>

      {data.history.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer select-none text-[11px] text-sky-600 inline-flex items-center gap-1">
            <History className="w-3 h-3" /> Lịch sử chuyển mốc ({data.history.length})
          </summary>
          <ul className="mt-2 space-y-1.5 border-l-2 border-slate-200 dark:border-slate-700 pl-3">
            {data.history.map((h) => (
              <li key={h.id} className="text-[11px]">
                <span className={`inline-flex items-center gap-0.5 font-medium ${h.isBackward ? 'text-amber-700' : 'text-slate-800 dark:text-slate-200'}`}>
                  {h.isBackward ? <ArrowDownLeft className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
                  {h.fromName ? `${h.fromName} → ` : ''}{h.toName}
                </span>
                <span className="text-slate-400"> · {formatUtcDate(h.changedAtUtc)} · {h.changedByName || 'Hệ thống'}</span>
                {h.note && <div className="text-slate-500">{h.note}</div>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};
