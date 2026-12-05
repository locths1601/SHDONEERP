import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { CustomSelect } from '@/components/common/CustomSelect';
import { Input } from '@/components/common/Input';
import type { BulkOperationResult } from '../../studentDirectory/types/studentDirectory';
import { useItemLookup } from '../../system-reference-data/hooks/useItems';
import { useBulkChangeDossierMilestone } from '../hooks';
import { TRACKING_CATALOGS } from '../types';

interface Props {
  isOpen: boolean;
  partyIds: string[];
  onClose: () => void;
}

/** Chuyển mốc tiến độ hồ sơ cho nhiều học viên (mỗi người một bản ghi lịch sử). */
export const BulkMilestoneModal: React.FC<Props> = ({ isOpen, partyIds, onClose }) => {
  const milestones = useItemLookup(TRACKING_CATALOGS.dossierMilestone);
  const bulk = useBulkChangeDossierMilestone();
  const [milestoneId, setMilestoneId] = useState('');
  const [note, setNote] = useState('');
  const [result, setResult] = useState<BulkOperationResult | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMilestoneId('');
      setNote('');
      setResult(null);
    }
  }, [isOpen]);

  const list = useMemo(
    () => [...(milestones.data ?? [])].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)),
    [milestones.data]
  );

  const submit = async () => {
    try {
      setResult(await bulk.mutateAsync({ partyIds, milestoneItemId: milestoneId, note: note.trim() || undefined }));
    } catch {
      // toast trong hook
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={result ? 'Kết quả chuyển mốc tiến độ' : 'Chuyển mốc tiến độ hồ sơ hàng loạt'}
      description={result ? `Đã xử lý ${result.total} học viên.` : `Cập nhật mốc tiến độ cho ${partyIds.length} học viên đã chọn.`}
      size="md"
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <Button variant="secondary" size="md" onClick={onClose} disabled={bulk.isPending}>{result ? 'Đóng' : 'Huỷ'}</Button>
          {!result && (
            <Button variant="primary" size="md" onClick={submit} isLoading={bulk.isPending} disabled={!milestoneId || partyIds.length === 0}>
              Chuyển mốc
            </Button>
          )}
        </div>
      }
    >
      {result ? (
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <span className="font-semibold text-emerald-900 dark:text-emerald-200">{result.succeeded} thành công</span>
            </div>
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center gap-2">
              <XCircle className="w-5 h-5 text-rose-600" />
              <span className="font-semibold text-rose-900 dark:text-rose-200">{result.failed} không cập nhật được</span>
            </div>
          </div>
          {result.failed > 0 && (
            <ul className="max-h-48 overflow-y-auto space-y-1 border border-slate-200 dark:border-slate-800 rounded-lg p-2">
              {result.results.filter((r) => !r.success).map((r) => (
                <li key={r.partyId} className="p-1.5 rounded bg-rose-50/60 dark:bg-rose-950/20 text-rose-800 dark:text-rose-300">
                  <span className="font-mono">{r.code || r.partyId.slice(0, 8)}</span>: {r.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-x-4 gap-y-3 text-xs">
          <CustomSelect id="bulk-milestone" label="Mốc tiến độ mới" required value={milestoneId} onChange={(v) => setMilestoneId(v)}
            placeholder="-- Chọn mốc --"
            options={list.map((m, idx) => ({ value: m.id, label: `${idx + 1}. ${m.name}` }))} />
          <Input id="bulk-milestone-note" label="Ghi chú" value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="Bắt buộc nếu có học viên bị lùi mốc" />
          <p className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400">
            Học viên đang ở mốc sau mốc được chọn sẽ bị lùi mốc — khi đó phải có ghi chú, nếu không sẽ báo lỗi riêng cho học viên đó.
          </p>
        </div>
      )}
    </Modal>
  );
};
