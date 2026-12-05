import React, { useMemo, useState } from 'react';
import { ChevronDown, RefreshCw, Scale, XCircle } from 'lucide-react';
import { Badge, BlockSkeleton, Button, StatusBadge } from '@/components/common';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { cn } from '@/lib/utils';
import type { BulkHrActionPreviewItem, BulkHrActionPreviewResponse } from '../../api';
import { BulkReviewGrid } from '../BulkActionGrids';
import { groupPreviewIssues, type IssueGroup, type StepId, type SummarySegment } from './bulkModel';

export type ReviewFilter =
  | { kind: 'all' }
  | { kind: 'severity'; severity: 'Ready' | 'Warning' | 'Blocked' | 'Excluded' }
  | { kind: 'group'; key: string; label: string; employeeIds: string[] };

interface Props {
  preview: BulkHrActionPreviewResponse | null;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  summary: SummarySegment[];
  skipBlocked: boolean;
  onSkipBlockedChange: (v: boolean) => void;
  /** Bản xem trước đã cũ (dữ liệu đổi sau lần kiểm tra cuối). */
  stale: boolean;
  /** Điều hướng nhanh về bước 1/2/3 khi cần xử lý lỗi. */
  onGoToStep?: (step: StepId) => void;
  /** Khởi tạo lại wizard với kịch bản mới & danh sách nhân sự cụ thể (vd. Ký tiếp HĐ). */
  onRestartWith?: (systemAction: string, employeeIds: string[]) => void;
  /** Chuỗi đích từ cài đặt chung ở bước 3, dùng fallback cho cột Thay đổi khi dòng Blocked chưa có after/summary. */
  fallbackChange?: string;
}

const TILES: { severity: 'Ready' | 'Warning' | 'Blocked' | 'Excluded'; label: string; cls: string; active: string }[] = [
  {
    severity: 'Ready',
    label: 'Sẵn sàng',
    cls: 'border-emerald-200 bg-emerald-50/60 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/20 dark:text-emerald-300',
    active: 'ring-2 ring-emerald-500',
  },
  {
    severity: 'Warning',
    label: 'Cảnh báo',
    cls: 'border-amber-200 bg-amber-50/60 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-300',
    active: 'ring-2 ring-amber-500',
  },
  {
    severity: 'Blocked',
    label: 'Bị chặn',
    cls: 'border-rose-200 bg-rose-50/60 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/20 dark:text-rose-300',
    active: 'ring-2 ring-rose-500',
  },
  {
    severity: 'Excluded',
    label: 'Loại trừ',
    cls: 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300',
    active: 'ring-2 ring-slate-500',
  },
];

export const SummarySentence: React.FC<{ segments: SummarySegment[]; className?: string }> = ({ segments, className }) => (
  <p className={cn('text-sm leading-relaxed text-slate-700 dark:text-slate-200', className)}>
    {segments.map((s, i) =>
      s.strong ? (
        <strong
          key={i}
          className={cn(
            'font-bold tabular-nums text-slate-900 dark:text-slate-50',
            s.tone === 'up' && 'text-emerald-700 dark:text-emerald-400',
            s.tone === 'down' && 'text-rose-600 dark:text-rose-400',
            s.tone === 'danger' && 'text-rose-600 dark:text-rose-400'
          )}
        >
          {s.text}
        </strong>
      ) : (
        <React.Fragment key={i}>{s.text}</React.Fragment>
      )
    )}
  </p>
);

/** Bước 4 — Kiểm tra & trình duyệt: câu tóm tắt, 4 ô số liệu bấm lọc, cảnh báo gom theo mã, danh sách từng người. */
export const StepReview: React.FC<Props> = ({
  preview,
  isLoading,
  error,
  onRetry,
  summary,
  skipBlocked,
  onSkipBlockedChange,
  stale,
  onGoToStep,
  onRestartWith,
  fallbackChange,
}) => {
  const [filter, setFilter] = useState<ReviewFilter>({ kind: 'all' });
  const [showImpact, setShowImpact] = useState(false);
  const groups = useMemo(() => (preview ? groupPreviewIssues(preview.items) : []), [preview]);

  const items = useMemo<BulkHrActionPreviewItem[]>(() => {
    if (!preview) return [];
    if (filter.kind === 'severity') return preview.items.filter((i) => i.severity === filter.severity);
    if (filter.kind === 'group') {
      const set = new Set(filter.employeeIds);
      return preview.items.filter((i) => set.has(i.employeeId));
    }
    return preview.items;
  }, [preview, filter]);

  if (isLoading && !preview) {
    return (
      <div className="space-y-3 p-4" aria-busy="true" aria-label="Đang kiểm tra dữ liệu">
        <BlockSkeleton blocks={3} />
      </div>
    );
  }
  if (error && !preview) {
    return (
      <div className="space-y-3 p-4">
        <MutationErrorBanner error={error} />
        <Button variant="outline" onClick={onRetry}>
          <RefreshCw className="mr-1.5 h-4 w-4" /> Kiểm tra lại
        </Button>
      </div>
    );
  }
  if (!preview) return null;

  const validCount = preview.readyCount + preview.warningCount;
  const allBlocked = validCount === 0 && preview.blockedCount > 0;

  const count = (s: (typeof TILES)[number]['severity']) =>
    s === 'Ready' ? preview.readyCount : s === 'Warning' ? preview.warningCount : s === 'Blocked' ? preview.blockedCount : preview.excludedCount;
  const filterLabel =
    filter.kind === 'severity' ? TILES.find((t) => t.severity === filter.severity)?.label : filter.kind === 'group' ? filter.label : null;

  const renderGroupAction = (g: IssueGroup) => {
    if (!g.action) return null;
    if (g.action === 'renewContract' && onRestartWith) {
      return (
        <Button size="xs" variant="outline" className="shrink-0" onClick={() => onRestartWith('RENEW_CONTRACT', g.employeeIds)}>
          Tạo đợt Ký tiếp HĐ cho {g.employeeIds.length} người
        </Button>
      );
    }
    if (g.action === 'goSettings' && onGoToStep) {
      return (
        <Button size="xs" variant="outline" className="shrink-0" onClick={() => onGoToStep(3)}>
          Sửa cài đặt
        </Button>
      );
    }
    if (g.action === 'goPeople' && onGoToStep) {
      return (
        <Button size="xs" variant="outline" className="shrink-0" onClick={() => onGoToStep(2)}>
          Chọn lại người
        </Button>
      );
    }
    if (g.action === 'changeEffectiveDate' && onGoToStep) {
      return (
        <Button size="xs" variant="outline" className="shrink-0" onClick={() => onGoToStep(1)}>
          Đổi ngày hiệu lực
        </Button>
      );
    }
    return null;
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto">
      <div className="shrink-0 space-y-3 p-4 pb-3 short:space-y-2 short:py-2">
        {/* Câu tóm tắt */}
        <div
          className={cn(
            'rounded-md border px-3 py-2',
            allBlocked
              ? 'border-rose-200 bg-rose-50/70 dark:border-rose-900/70 dark:bg-rose-950/20'
              : 'border-blue-200 bg-blue-50/60 dark:border-sky-900 dark:bg-sky-500/5'
          )}
        >
          <SummarySentence segments={summary} />
          {(stale || isLoading) && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <RefreshCw className={cn('h-3 w-3', isLoading && 'animate-spin')} />
              {isLoading ? 'Đang kiểm tra lại…' : 'Dữ liệu đã đổi sau lần kiểm tra — bấm Kiểm tra lại.'}
              {!isLoading && (
                <button type="button" onClick={onRetry} className="font-semibold text-blue-700 hover:underline dark:text-sky-400">
                  Kiểm tra lại
                </button>
              )}
            </p>
          )}
        </div>

        {/* 4 ô số liệu bấm lọc */}
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {TILES.map((t) => {
            const n = count(t.severity);
            const on = filter.kind === 'severity' && filter.severity === t.severity;
            return (
              <button
                key={t.severity}
                type="button"
                aria-pressed={on}
                disabled={n === 0 && !on}
                onClick={() => setFilter(on ? { kind: 'all' } : { kind: 'severity', severity: t.severity })}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-left transition-shadow',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                  t.cls,
                  on && t.active,
                  n === 0 ? 'cursor-default opacity-60' : 'cursor-pointer hover:shadow-sm'
                )}
                title={n ? `Lọc danh sách: ${t.label}` : undefined}
              >
                <span className="text-xs font-semibold uppercase tracking-wide">{t.label}</span>
                <span className="text-xl font-bold tabular-nums short:text-lg">{n}</span>
              </button>
            );
          })}
        </div>

        {preview.collectiveDecisionError && (
          <div role="alert" className="flex items-center gap-2 rounded-md border border-rose-300 bg-rose-50 p-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
            <XCircle className="h-4 w-4 shrink-0" />
            <span>{preview.collectiveDecisionError} — quay lại bước 1 để sửa số QĐ tập thể.</span>
          </div>
        )}

        {/* Cảnh báo / lỗi gom theo mã */}
        {groups.length > 0 && (
          <section aria-label="Lỗi và cảnh báo theo loại" className="rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {groups.map((g) => {
                const on = filter.kind === 'group' && filter.key === g.key;
                const actionBtn = renderGroupAction(g);
                return (
                  <li key={g.key} className={cn('space-y-1 px-3 py-2', on && 'bg-blue-50/70 dark:bg-sky-500/10')}>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                      <div className="flex min-w-[200px] flex-1 items-center gap-2">
                        <StatusBadge
                          status={g.severity}
                          label={g.severity === 'Blocked' ? 'Bị chặn' : 'Cảnh báo'}
                          tone={g.severity === 'Blocked' ? 'danger' : 'warning'}
                          size="sm"
                          className="shrink-0"
                        />
                        <span className="min-w-0 flex-1 text-xs font-medium text-slate-800 max-sm:line-clamp-2 sm:truncate dark:text-slate-100" title={g.sampleMessage ?? g.label}>
                          {g.label}
                        </span>
                        {g.legal && (
                          <Badge variant="neutral" size="sm" className="hidden shrink-0 whitespace-nowrap sm:inline-flex">
                            <Scale className="mr-1 h-3 w-3" /> Chờ pháp chế xác nhận
                          </Badge>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">{g.employeeIds.length} người</span>
                        {actionBtn}
                        <Button
                          size="xs"
                          variant={on ? 'secondary' : 'ghost'}
                          className="shrink-0"
                          onClick={() => setFilter(on ? { kind: 'all' } : { kind: 'group', key: g.key, label: g.label, employeeIds: g.employeeIds })}
                        >
                          {on ? 'Bỏ lọc' : 'Xem ai'}
                        </Button>
                      </div>
                    </div>
                    {g.hint && <p className="text-xs leading-snug text-slate-500 dark:text-slate-400">{g.hint}</p>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {preview.blockedCount > 0 && validCount > 0 && (
          <label className="flex cursor-pointer select-none items-start gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
            <input
              type="checkbox"
              checked={skipBlocked}
              onChange={(e) => onSkipBlockedChange(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 text-blue-600"
            />
            <span>
              Bỏ qua <strong className="tabular-nums">{preview.blockedCount}</strong> dòng bị chặn, tạo đợt với{' '}
              <strong className="tabular-nums">{validCount}</strong> dòng hợp lệ
              {!skipBlocked && <span className="block text-xs text-rose-600 dark:text-rose-400">Chưa tick: phải sửa hết dòng bị chặn mới tạo được đợt.</span>}
            </span>
          </label>
        )}

        {validCount === 0 && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-200 bg-rose-50/80 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/30 dark:text-rose-200"
          >
            <span className="min-w-0 font-medium">Không có dòng hợp lệ — xử lý các lỗi bên dưới hoặc quay lại bước 2/3.</span>
            {onGoToStep && (
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <Button size="xs" variant="outline" onClick={() => onGoToStep(2)}>
                  Quay lại chọn người
                </Button>
                <Button size="xs" variant="outline" onClick={() => onGoToStep(3)}>
                  Sửa cài đặt
                </Button>
              </div>
            )}
          </div>
        )}

        {(preview.quotaImpacts.length > 0 || preview.orgUnitDeltas.length > 0) && (
          <div className="rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              aria-expanded={showImpact}
              onClick={() => setShowImpact((v) => !v)}
              className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60"
            >
              <span>
                Tác động định biên & quân số
                {preview.quotaImpacts.some((q) => q.exceedsQuota) && (
                  <span className="ml-1.5 text-rose-600 dark:text-rose-400">· {preview.quotaImpacts.filter((q) => q.exceedsQuota).length} vị trí vượt</span>
                )}
              </span>
              <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', showImpact && 'rotate-180')} />
            </button>
            {showImpact && (
              <div className="grid grid-cols-1 gap-3 border-t border-slate-100 p-3 lg:grid-cols-2 dark:border-slate-800">
                {preview.quotaImpacts.length > 0 && (
                  <ul className="space-y-1 text-xs">
                    {preview.quotaImpacts.map((q) => (
                      <li key={q.positionId} className="flex items-center justify-between gap-2">
                        <span className="truncate text-slate-700 dark:text-slate-200">
                          {q.orgUnitName} · <strong>{q.positionName}</strong>
                        </span>
                        <span className={cn('shrink-0 font-mono font-semibold tabular-nums', q.exceedsQuota ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400')}>
                          {q.currentHolders} + {q.incomingCount} = {q.projectedHolders} / {q.headcountQuota ?? '∞'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {preview.orgUnitDeltas.length > 0 && (
                  <ul className="space-y-1 text-xs">
                    {preview.orgUnitDeltas.map((d) => (
                      <li key={d.orgUnitId} className="flex items-center justify-between gap-2">
                        <span className="truncate text-slate-700 dark:text-slate-200">{d.orgUnitName}</span>
                        <span className="shrink-0 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {d.currentActiveCount} → <strong>{d.projectedCount}</strong>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {filterLabel && (
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            Đang lọc: <strong className="truncate">{filterLabel}</strong> ({items.length})
            <Button size="xs" variant="ghost" onClick={() => setFilter({ kind: 'all' })}>
              Xem tất cả
            </Button>
          </div>
        )}
      </div>

      <div className="flex min-h-[300px] flex-1 flex-col border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <BulkReviewGrid items={items} showSalary={preview.canViewCompensation} fallbackChange={fallbackChange} />
      </div>
    </div>
  );
};
