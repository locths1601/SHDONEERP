import React, { useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PipelineIssue } from '../pipelineHelpers';

interface Props {
  /** Kết quả "Kiểm tra" từ máy chủ (null = chưa kiểm tra). */
  serverIssues: PipelineIssue[] | null;
  serverCheckedAt?: Date | null;
  /** Đã sửa sau lần kiểm tra gần nhất. */
  stale?: boolean;
  /** Kiểm tra nhanh phía trình duyệt (chỉ khi đang sửa). */
  quickIssues: PipelineIssue[];
  stageName: (code: string) => string | null;
  onSelectStage: (code: string) => void;
}

const IssueItem: React.FC<{ issue: PipelineIssue; stageName: (code: string) => string | null; onSelectStage: (code: string) => void }> = ({ issue, stageName, onSelectStage }) => {
  const Icon = issue.severity === 'error' ? AlertCircle : AlertTriangle;
  const content = (
    <>
      <Icon className={cn('w-3.5 h-3.5 mt-0.5 shrink-0', issue.severity === 'error' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-500')} />
      <span className="min-w-0">
        {issue.stageCode && <span className="font-medium">{stageName(issue.stageCode) ?? issue.stageCode}: </span>}
        {issue.message}
      </span>
    </>
  );
  return (
    <li>
      {issue.stageCode ? (
        <button type="button" onClick={() => onSelectStage(issue.stageCode as string)} className="w-full text-left flex items-start gap-1.5 px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-xs">
          {content}
        </button>
      ) : (
        <div className="flex items-start gap-1.5 px-2 py-1 text-xs">{content}</div>
      )}
    </li>
  );
};

/** Danh sách lỗi / cảnh báo; bấm một dòng để chọn giai đoạn liên quan. */
export const PipelineValidationPanel: React.FC<Props> = ({ serverIssues, serverCheckedAt, stale, quickIssues, stageName, onSelectStage }) => {
  const [open, setOpen] = useState(true);
  const all = [...(serverIssues ?? []), ...quickIssues];
  const errors = all.filter((i) => i.severity === 'error').length;
  const warnings = all.length - errors;
  if (serverIssues === null && quickIssues.length === 0) return null;
  const ok = serverIssues !== null && serverIssues.length === 0 && quickIssues.length === 0;

  return (
    <section
      className={cn(
        'rounded-xl border',
        errors > 0 ? 'border-rose-200 bg-rose-50/40 dark:border-rose-900/70 dark:bg-rose-950/20' : ok ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/60 dark:bg-emerald-950/20' : 'border-amber-200 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/20'
      )}
    >
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center gap-2 px-3 py-1.5 short:py-1 text-left">
        {open ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
        {ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : errors > 0 ? <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />}
        <span className="text-xs font-semibold flex-1 min-w-0 truncate">
          {/* Chỉ hiện phần khác 0 (Rule 25 mục 6). */}
          {ok ? 'Cấu hình hợp lệ' : [errors > 0 && `${errors} lỗi`, warnings > 0 && `${warnings} cảnh báo`].filter(Boolean).join(' · ')}
          {serverCheckedAt && (
            <span className="font-normal text-slate-500">
              {' '}
              · kiểm tra lúc {serverCheckedAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
              {stale ? ' (đã sửa sau đó)' : ''}
            </span>
          )}
        </span>
      </button>
      {open && !ok && (
        <div className="px-1.5 pb-2 grid grid-cols-1 md:grid-cols-2 gap-x-3 max-h-48 short:max-h-28 overflow-y-auto">
          {serverIssues && serverIssues.length > 0 && (
            <div>
              <h3 className="px-2 pt-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Kiểm tra máy chủ</h3>
              <ul>
                {serverIssues.map((i, k) => (
                  <IssueItem key={k} issue={i} stageName={stageName} onSelectStage={onSelectStage} />
                ))}
              </ul>
            </div>
          )}
          {quickIssues.length > 0 && (
            <div>
              <h3 className="px-2 pt-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Kiểm tra nhanh khi đang sửa</h3>
              <ul>
                {quickIssues.map((i, k) => (
                  <IssueItem key={k} issue={i} stageName={stageName} onSelectStage={onSelectStage} />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
