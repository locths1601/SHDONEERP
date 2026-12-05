import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Ban, Info, Loader2 } from 'lucide-react';
import { Textarea } from '@/components/common/Input';
import { cn } from '@/lib/utils';
import { describeMaskedLead, describeVisibleLead, formatLastInteraction, formatMatchedFields, type DuplicatePanelState } from '../duplicateHelpers';
import type { CrmDuplicateMatchDto } from '../duplicateTypes';
import { LeadStatusBadge } from './CrmUi';

const TONES = {
  block: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200',
  warn: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
  info: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200',
} as const;

const MatchLine: React.FC<{ m: CrmDuplicateMatchDto }> = ({ m }) => {
  const fields = formatMatchedFields(m.matchedFields);
  if (!m.canView || !m.leadId) {
    return (
      <li className="min-w-0">
        <span>{describeMaskedLead(m)}</span>
        {fields && <span className="opacity-80"> · trùng {fields}</span>}
      </li>
    );
  }
  return (
    <li className="flex items-center gap-1.5 flex-wrap min-w-0">
      <Link
        to={`/crm/leads/${m.leadId}`}
        target="_blank"
        rel="noopener"
        className="font-medium underline underline-offset-2 hover:no-underline tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded-sm"
        title="Mở lead đã có (tab mới)"
      >
        {describeVisibleLead(m)}
      </Link>
      {m.status && <LeadStatusBadge status={m.status} />}
      <span className="opacity-90">· phụ trách {m.assignedToName || 'chưa giao'}</span>
      {fields && <span className="opacity-80">· trùng {fields}</span>}
      {m.lastInteractedAtUtc && <span className="opacity-70 tabular-nums">· tương tác {formatLastInteraction(m.lastInteractedAtUtc)}</span>}
    </li>
  );
};

interface Props {
  state: DuplicatePanelState;
  isChecking?: boolean;
  checkFailed?: boolean;
  overrideReason: string;
  onOverrideReasonChange: (v: string) => void;
  reasonError?: string;
}

/**
 * Kết quả kiểm tra trùng trong form Tạo lead (FEAT-34): Chặn (đỏ — vượt bằng lý do nếu có quyền),
 * Cảnh báo (vàng — vẫn tạo được), Khối khác (xanh — AS-A-11, chỉ hiện khối + người phụ trách).
 */
export const LeadDuplicateCheckPanel: React.FC<Props> = ({ state, isChecking, checkFailed, overrideReason, onOverrideReasonChange, reasonError }) => {
  const { level, blockMatches, warnMatches, otherBuMatches, requiresOverrideReason, submitBlocked, submitError } = state;

  if (level === 'none') {
    if (isChecking)
      return (
        <p className="flex items-center gap-1.5 text-xs text-slate-500" role="status">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang kiểm tra trùng lead…
        </p>
      );
    if (checkFailed)
      return <p className="text-xs text-slate-500">Chưa kiểm tra trùng được — hệ thống vẫn kiểm tra lại khi bấm Tạo lead.</p>;
    return null;
  }

  return (
    <div className="space-y-2" aria-live="polite">
      {(blockMatches.length > 0 || submitError) && (
        <div role="alert" className={cn('flex gap-2.5 rounded-md border p-3 text-sm', TONES.block)}>
          <Ban className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="font-medium">Lead đã tồn tại trong khối</p>
            {submitError && <p className="text-xs">{submitError.message}</p>}
            {blockMatches.length > 0 && <ul className="text-xs space-y-1">{blockMatches.map((m, i) => <MatchLine key={m.leadId ?? i} m={m} />)}</ul>}
            {submitBlocked ? (
              <p className="text-xs opacity-90">
                Không tạo được lead mới. Mở lead đã có để tiếp tục chăm sóc, hoặc nhờ trưởng nhóm CRM (có quyền vượt trùng) tạo nếu đây là người khác.
              </p>
            ) : (
              requiresOverrideReason && (
                <div className="pt-1">
                  <Textarea
                    label="Lý do vẫn tạo *"
                    rows={2}
                    value={overrideReason}
                    onChange={(e) => onOverrideReasonChange(e.target.value)}
                    placeholder="Ví dụ: cùng số máy của phụ huynh nhưng là học sinh khác"
                    error={reasonError}
                    maxLength={500}
                  />
                  <p className="mt-1 text-[11px] opacity-80">Lead mới được đánh dấu "nghi trùng" với lead đã có để trưởng nhóm rà soát / hợp nhất sau.</p>
                </div>
              )
            )}
          </div>
        </div>
      )}

      {warnMatches.length > 0 && (
        <div className={cn('flex gap-2.5 rounded-md border p-3 text-sm', TONES.warn)}>
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-medium">Có thể trùng lead đã có</p>
            <ul className="text-xs space-y-1">{warnMatches.map((m, i) => <MatchLine key={m.leadId ?? i} m={m} />)}</ul>
            <p className="text-[11px] opacity-80">Vẫn tạo được — kiểm tra lại để tránh hai người cùng chăm sóc một khách.</p>
          </div>
        </div>
      )}

      {otherBuMatches.length > 0 && (
        <div className={cn('flex gap-2.5 rounded-md border p-3 text-sm', TONES.info)}>
          <Info className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-medium">Khách đã có ở khối kinh doanh khác</p>
            <ul className="text-xs space-y-1">{otherBuMatches.map((m, i) => <MatchLine key={m.leadId ?? `o-${i}`} m={m} />)}</ul>
            <p className="text-[11px] opacity-80">Không chặn: lead mới thuộc khối của bạn và được liên kết "cùng người" với lead khối kia.</p>
          </div>
        </div>
      )}

      {isChecking && (
        <p className="flex items-center gap-1.5 text-[11px] text-slate-500" role="status">
          <Loader2 className="w-3 h-3 animate-spin" /> Đang kiểm tra lại…
        </p>
      )}
    </div>
  );
};
