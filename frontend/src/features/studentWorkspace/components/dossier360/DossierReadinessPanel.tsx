import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Circle,
  ListChecks,
  OctagonAlert,
} from 'lucide-react';
import { Can } from '@/components/common';
import { cn } from '@/lib/utils';
import type { DossierInsights, DossierQuickAction } from '../../utils/dossierInsights';
import { readinessTone } from './ReadinessRing';
import { ADMISSION_APPLICATION_PERMS } from '../StudentApplicationsTab';

/** Quyền cần có để hiện nút hành động nhanh (Rule 40). Hành động không liệt kê → không cần quyền bổ sung. */
const ACTION_PERMISSIONS: Partial<Record<DossierQuickAction, string[]>> = {
  createApplication: [ADMISSION_APPLICATION_PERMS.view, ADMISSION_APPLICATION_PERMS.create],
  openApplications: [ADMISSION_APPLICATION_PERMS.view],
};

interface DossierReadinessPanelProps {
  insights: DossierInsights;
  onAction: (action: DossierQuickAction) => void;
  isApplicationsLoading?: boolean;
}

/**
 * Thanh bên "Việc cần làm": cảnh báo giấy tờ + checklist mức sẵn sàng hồ sơ.
 * Mỗi mục chưa đạt có nút hành động mở thẳng biểu mẫu tương ứng (1 click).
 */
export const DossierReadinessPanel: React.FC<DossierReadinessPanelProps> = ({
  insights,
  onAction,
  isApplicationsLoading,
}) => {
  const [showDone, setShowDone] = useState(false);
  const tone = readinessTone(insights.score);
  const pending = insights.checks.filter((c) => !c.done);
  const done = insights.checks.filter((c) => c.done);
  // Ưu tiên mục quan trọng lên trước
  const order = { critical: 0, warning: 1, info: 2 } as const;
  pending.sort((a, b) => order[a.severity] - order[b.severity]);

  return (
    <div className="space-y-3">
      {/* Cảnh báo */}
      {insights.alerts.map((alert) => (
        <div
          key={alert.id}
          role="alert"
          className={cn(
            'flex gap-2.5 rounded-xl border p-3 text-xs',
            alert.tone === 'danger'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200'
              : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
          )}
        >
          {alert.tone === 'danger' ? (
            <OctagonAlert className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="font-semibold">{alert.title}</div>
            <p className="leading-relaxed opacity-90">{alert.description}</p>
            {alert.action && (
              <Can permission={ACTION_PERMISSIONS[alert.action.type]}>
              <button
                type="button"
                onClick={() => onAction(alert.action!.type)}
                className="font-semibold underline underline-offset-2 hover:no-underline cursor-pointer"
              >
                {alert.action.label} →
              </button>
              </Can>
            )}
          </div>
        </div>
      ))}

      {/* Checklist sẵn sàng */}
      <section className="rounded-xl border border-border bg-card shadow-xs" aria-labelledby="readiness-title">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3 short:py-2">
          <h3 id="readiness-title" className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <ListChecks className="h-4 w-4 text-blue-600 dark:text-sky-400" />
            Việc cần làm
          </h3>
          <span className={cn('text-xs font-semibold', tone.text)}>{tone.label}</span>
        </div>

        <div className="px-4 pt-3">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>
              Hoàn thành {insights.doneCount}/{insights.checks.length}
            </span>
            <span className={cn('font-bold tabular-nums', tone.text)}>{insights.score}%</span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn('h-full rounded-full transition-all duration-700', tone.bar)}
              style={{ width: `${insights.score}%` }}
            />
          </div>
        </div>

        <ul className="space-y-0.5 p-2">
          {pending.length === 0 && (
            <li className="flex items-center gap-2 rounded-lg px-2 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Hồ sơ đã đáp ứng đủ tiêu chí cơ bản. Sẵn sàng nộp!
            </li>
          )}
          {pending.map((check) => (
            <li
              key={check.id}
              className="group flex items-start gap-2.5 rounded-lg px-2 py-2 transition-colors hover:bg-muted/60"
            >
              <Circle
                className={cn(
                  'mt-0.5 h-4 w-4 shrink-0',
                  check.severity === 'critical'
                    ? 'text-red-500'
                    : check.severity === 'warning'
                      ? 'text-amber-500'
                      : 'text-muted-foreground'
                )}
                strokeWidth={2.5}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                  {check.label}
                  {check.severity === 'critical' && (
                    <span className="rounded bg-red-100 px-1 text-[9px] font-bold uppercase tracking-wide text-red-700 dark:bg-red-950 dark:text-red-300">
                      Bắt buộc
                    </span>
                  )}
                </div>
                <div className="text-[11px] leading-snug text-muted-foreground">
                  {isApplicationsLoading && (check.id === 'application' || check.id === 'checklist')
                    ? 'Đang tải…'
                    : check.hint}
                </div>
              </div>
              {check.action && (
                <Can permission={ACTION_PERMISSIONS[check.action.type]}>
                <button
                  type="button"
                  onClick={() => onAction(check.action!.type)}
                  className="shrink-0 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/50 dark:text-sky-300 dark:hover:bg-blue-900/60 cursor-pointer"
                >
                  {check.action.label}
                </button>
                </Can>
              )}
            </li>
          ))}
        </ul>

        {done.length > 0 && (
          <div className="border-t border-border px-2 py-1.5">
            <button
              type="button"
              onClick={() => setShowDone((v) => !v)}
              aria-expanded={showDone}
              className="flex w-full items-center justify-between rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground cursor-pointer"
            >
              <span>Đã đạt ({done.length})</span>
              <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', showDone && 'rotate-180')} />
            </button>
            {showDone && (
              <ul className="space-y-0.5 pb-1">
                {done.map((check) => (
                  <li key={check.id} className="flex items-start gap-2.5 px-2 py-1.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                    <div className="min-w-0">
                      <div className="text-xs text-foreground/80">{check.label}</div>
                      <div className="truncate text-[11px] text-muted-foreground" title={check.hint}>
                        {check.hint}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
