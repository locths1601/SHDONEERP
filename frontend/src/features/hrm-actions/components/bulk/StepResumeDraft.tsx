import React from 'react';
import { FilePlus2, FileClock, Trash2, Users } from 'lucide-react';
import { Button } from '@/components/common';
import { formatUtcDateTime } from '@/lib/utils';
import type { BulkDraftSummary } from './bulkService';
import { BULK_STEPS } from './BulkWizardStepper';

interface Props {
  drafts: BulkDraftSummary[];
  scenarioLabel: (systemAction?: string | null) => string;
  loadingId: string | null;
  onResume: (id: string) => void;
  onStartNew: () => void;
  onDelete: (draft: BulkDraftSummary) => void;
}

/** Bước 0 — mở drawer khi đã có nháp: tiếp tục nháp gần nhất hoặc bắt đầu đợt mới. */
export const StepResumeDraft: React.FC<Props> = ({ drafts, scenarioLabel, loadingId, onResume, onStartNew, onDelete }) => (
  <div className="mx-auto w-full max-w-3xl space-y-3 p-4 short:py-3">
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Tiếp tục bản nháp?</h3>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Bạn có {drafts.length} đợt đang soạn dở. Chọn một bản để làm tiếp, hoặc bắt đầu đợt mới.
        </p>
      </div>
      <Button onClick={onStartNew} className="shrink-0" autoFocus>
        <FilePlus2 className="mr-1.5 h-4 w-4" /> Bắt đầu đợt mới
      </Button>
    </div>
    <ul className="space-y-2">
      {drafts.map((d) => {
        const step = BULK_STEPS.find((s) => s.id === d.step);
        return (
          <li
            key={d.id}
            className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
              <FileClock className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100" title={d.title}>
                {d.title || 'Đợt chưa đặt tên'}
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{d.decisionTypeName || scenarioLabel(d.systemAction)}</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Users className="h-3 w-3" /> {d.rowCount} người
                </span>
                <span>Bước {d.step}{step ? ` · ${step.short}` : ''}</span>
                <span className="tabular-nums">Lưu lúc {formatUtcDateTime(d.updatedAtUtc)}</span>
              </p>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onDelete(d)}
              title="Xoá bản nháp"
              aria-label={`Xoá bản nháp ${d.title}`}
              className="w-8 shrink-0 px-0 text-slate-400 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
            <Button size="sm" variant="outline" isLoading={loadingId === d.id} onClick={() => onResume(d.id)} className="shrink-0">
              Tiếp tục
            </Button>
          </li>
        );
      })}
    </ul>
  </div>
);
