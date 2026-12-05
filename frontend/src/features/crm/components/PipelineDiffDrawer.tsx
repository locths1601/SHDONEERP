import React, { useEffect, useMemo, useState } from 'react';
import { GitCompare } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { CustomSelect } from '@/components/common/CustomSelect';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState } from '@/components/common/EmptyState';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { useCrmPipelineDiff } from '../pipelineHooks';
import { DIFF_CHANGE_META, getPipelineVersionStatusMeta, groupDiffLines } from '../pipelineHelpers';
import type { CrmPipelineVersionSummaryDto } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  versionId: string;
  versionNo: number;
  versions: CrmPipelineVersionSummaryDto[];
  /** Có thay đổi chưa lưu — diff chỉ tính bản đã lưu. */
  hasUnsavedChanges?: boolean;
}

/** So sánh phiên bản: dòng thay đổi nhóm theo khu vực (Cài đặt / Giai đoạn / Điều kiện / Chuyển). */
export const PipelineDiffDrawer: React.FC<Props> = ({ isOpen, onClose, versionId, versionNo, versions, hasUnsavedChanges }) => {
  const [against, setAgainst] = useState<string>('');
  useEffect(() => {
    if (isOpen) setAgainst('');
  }, [isOpen, versionId]);
  const q = useCrmPipelineDiff(versionId, against || null, isOpen);
  const options = useMemo(
    () => [
      { value: '', label: 'Phiên bản đang chạy' },
      ...versions
        .filter((v) => v.id !== versionId)
        .sort((a, b) => b.versionNo - a.versionNo)
        .map((v) => ({ value: v.id, label: `v${v.versionNo}`, sublabel: getPipelineVersionStatusMeta(v.status).label })),
    ],
    [versions, versionId]
  );
  const groups = groupDiffLines(q.data?.lines ?? []);

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      icon={<GitCompare className="w-5 h-5" />}
      title={`So sánh v${versionNo}`}
      subtitle={q.data?.againstVersionNo ? `với v${q.data.againstVersionNo}` : 'với phiên bản đang chạy'}
    >
      <div className="space-y-3">
        <CustomSelect label="So với" options={options} value={against} onChange={(v) => setAgainst(v || '')} />
        {hasUnsavedChanges && (
          <p className="rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 px-3 py-2 text-xs">Có thay đổi chưa lưu — so sánh chỉ tính bản nháp đã lưu.</p>
        )}
        {q.isLoading ? (
          <BlockSkeleton blocks={3} />
        ) : q.isError ? (
          <QueryErrorState compact error={q.error} onRetry={() => q.refetch()} title="Không tải được so sánh" />
        ) : groups.length === 0 ? (
          <EmptyState icon={<GitCompare className="w-6 h-6" />} title="Không có khác biệt" description={q.data?.againstVersionId ? 'Hai phiên bản giống nhau.' : 'Chưa có phiên bản đang chạy hoặc không có thay đổi.'} />
        ) : (
          groups.map((g) => (
            <section key={g.area} className="rounded-lg border border-slate-200 dark:border-slate-700">
              <h3 className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700">
                {g.label} <span className="font-normal tabular-nums text-slate-400">({g.lines.length})</span>
              </h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {g.lines.map((l, i) => {
                  const m = DIFF_CHANGE_META[l.change] ?? { label: l.change, tone: 'neutral' as const };
                  return (
                    <li key={i} className="flex items-start gap-2 px-3 py-1.5 text-[13px]">
                      <StatusBadge status={l.change} label={m.label} tone={m.tone} size="sm" className="shrink-0 mt-0.5" />
                      {l.stageCode && <span className="font-mono text-xs text-slate-500 shrink-0 mt-0.5">{l.stageCode}</span>}
                      <span className="min-w-0 break-words">{l.description}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </SideDrawer>
  );
};
