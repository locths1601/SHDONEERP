import React from 'react';
import { AlertTriangle, Loader2, OctagonX, RotateCcw, ShieldCheck } from 'lucide-react';
import { Badge, Button, Textarea } from '@/components/common';
import { GROUP_LABELS } from '../constants';
import type { DuplicateMatch } from '../types';

export interface DuplicateResolutionState {
  /** Người đã bấm "Không phải người này" (cảnh báo) hoặc "Vẫn tạo mới" (chặn). */
  ignoredPartyIds: string[];
  reason: string;
}

export interface DuplicateGate {
  /** true = chưa được đi tiếp / lưu. */
  blocked: boolean;
  /** Câu giải thích bằng lời thường khi bị chặn. */
  message?: string;
  /** Có cần ô lý do không (vượt chặn, hoặc quy tắc yêu cầu lý do). */
  needsReason: boolean;
}

/** Tính trạng thái chặn / cho đi tiếp từ kết quả trùng và lựa chọn của người dùng. */
export const evaluateDuplicateGate = (matches: DuplicateMatch[], state: DuplicateResolutionState): DuplicateGate => {
  const ignored = new Set(state.ignoredPartyIds);
  const needsReason = matches.some((m) => ignored.has(m.partyId) && m.requireReasonToIgnore);

  const hardBlock = matches.find((m) => m.action === 'Block' && !ignored.has(m.partyId));
  if (hardBlock) {
    return {
      blocked: true,
      needsReason,
      message: hardBlock.canOverride
        ? `Trùng ${hardBlock.matchedFields.join(', ')} với ${hardBlock.fullName}. Dùng hồ sơ có sẵn hoặc bấm "Vẫn tạo mới" và ghi lý do.`
        : `Không thể tạo mới vì trùng ${hardBlock.matchedFields.join(', ')} với ${hardBlock.fullName}. Hãy dùng hồ sơ có sẵn hoặc liên hệ quản trị dữ liệu.`,
    };
  }
  const unconfirmed = matches.find((m) => m.action === 'Warn' && !ignored.has(m.partyId));
  if (unconfirmed) {
    return {
      blocked: true,
      needsReason,
      message: `Có thể đã có người này (${unconfirmed.fullName}). Hãy chọn một cách xử lý ở trên, hoặc "Không phải người này".`,
    };
  }
  if (needsReason && !state.reason.trim()) {
    return { blocked: true, needsReason, message: 'Hãy ghi lý do trước khi đi tiếp.' };
  }
  return { blocked: false, needsReason };
};

const formatDate = (value?: string | null) => (value ? new Date(value).toLocaleDateString('vi-VN') : null);

interface DuplicateMatchesPanelProps {
  matches: DuplicateMatch[];
  isChecking: boolean;
  state: DuplicateResolutionState;
  onChange: (next: DuplicateResolutionState) => void;
  /** Học viên / người thân / người khác: dùng lại hồ sơ người này. */
  onUseExisting?: (match: DuplicateMatch) => void;
  /** Nhân sự đã nghỉ: tái tuyển dụng, giữ mã cũ. */
  onRehire?: (match: DuplicateMatch) => void;
  /** Nhân sự đang làm: mở hồ sơ thay vì tạo mới. */
  onOpenEmployee?: (match: DuplicateMatch) => void;
}

/**
 * Danh sách người có thể trùng, hiển thị ngay dưới form (HRM-EMP-001 mục 3.2).
 * Mỗi kết quả có nút xử lý theo loại người trùng; mức Chặn / Cảnh báo theo cấu hình quy tắc.
 */
export const DuplicateMatchesPanel: React.FC<DuplicateMatchesPanelProps> = ({
  matches,
  isChecking,
  state,
  onChange,
  onUseExisting,
  onRehire,
  onOpenEmployee,
}) => {
  const ignored = new Set(state.ignoredPartyIds);
  const gate = evaluateDuplicateGate(matches, state);

  if (matches.length === 0) {
    return isChecking ? (
      <div className="flex items-center gap-2 text-xs text-slate-500" role="status">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang kiểm tra người này đã có trong hệ thống chưa…
      </div>
    ) : null;
  }

  const toggleIgnore = (partyId: string, ignore: boolean) =>
    onChange({
      ...state,
      ignoredPartyIds: ignore ? [...state.ignoredPartyIds, partyId] : state.ignoredPartyIds.filter((id) => id !== partyId),
    });

  const hasBlock = matches.some((m) => m.action === 'Block' && !ignored.has(m.partyId));

  return (
    <section
      aria-live="polite"
      className={`rounded-xl border p-3 space-y-2.5 ${
        hasBlock
          ? 'border-rose-300 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/30'
          : 'border-amber-300 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30'
      }`}
    >
      <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
        {hasBlock ? <OctagonX className="h-4 w-4 text-rose-600" /> : <AlertTriangle className="h-4 w-4 text-amber-600" />}
        Tìm thấy {matches.length} người có thể trùng
        {isChecking && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" aria-label="Đang kiểm tra lại" />}
      </div>

      <ul className="space-y-2">
        {matches.map((m) => {
          const isIgnored = ignored.has(m.partyId);
          const facts = [formatDate(m.dateOfBirth), m.phone, m.idNumber ? `CCCD ${m.idNumber}` : null].filter(Boolean).join(' · ');
          return (
            <li
              key={m.partyId}
              className={`rounded-lg border bg-white p-3 dark:bg-slate-900 ${
                isIgnored ? 'border-slate-200 opacity-70 dark:border-slate-800' : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={m.action === 'Block' ? 'danger' : 'warning'} size="sm" className="whitespace-nowrap">
                  {m.action === 'Block' ? 'Chặn' : 'Cảnh báo'}
                </Badge>
                <span className="font-semibold uppercase text-slate-900 dark:text-slate-100">{m.fullName}</span>
                {facts && <span className="text-xs text-slate-500">{facts}</span>}
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {GROUP_LABELS[m.group]}
                {m.employeeCode ? ` (${m.employeeCode})` : ''} · Trùng: <strong>{m.matchedFields.join(', ')}</strong>
              </p>

              {isIgnored ? (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  {m.action === 'Block' ? 'Đã chọn vẫn tạo mới' : 'Đã xác nhận không phải người này'}
                  <Button variant="ghost" size="sm" onClick={() => toggleIgnore(m.partyId, false)}>
                    <RotateCcw className="mr-1 h-3.5 w-3.5" /> Hoàn tác
                  </Button>
                </div>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {m.group === 'EmployeeActive' && onOpenEmployee && m.employeeId && (
                    <Button size="sm" onClick={() => onOpenEmployee(m)}>Mở hồ sơ</Button>
                  )}
                  {m.group === 'EmployeeFormer' && onRehire && (
                    <Button size="sm" onClick={() => onRehire(m)}>Tái tuyển dụng</Button>
                  )}
                  {(m.group === 'Student' || m.group === 'Parent' || m.group === 'Other') && onUseExisting && (
                    <Button size="sm" onClick={() => onUseExisting(m)}>Dùng thông tin người này</Button>
                  )}
                  {m.action === 'Warn' && (
                    <Button size="sm" variant="outline" onClick={() => toggleIgnore(m.partyId, true)}>
                      Không phải người này
                    </Button>
                  )}
                  {m.action === 'Block' &&
                    (m.canOverride ? (
                      <Button size="sm" variant="outline" onClick={() => toggleIgnore(m.partyId, true)}>
                        Vẫn tạo mới…
                      </Button>
                    ) : (
                      <span className="self-center text-xs text-rose-700 dark:text-rose-300">
                        Cần quản trị dữ liệu xác nhận nếu đây không phải cùng một người.
                      </span>
                    ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {gate.needsReason && (
        <Textarea
          label="Lý do (bắt buộc)"
          rows={2}
          placeholder="VD: Đã đối chiếu bản gốc CCCD, hồ sơ cũ nhập sai số"
          value={state.reason}
          onChange={(e) => onChange({ ...state, reason: e.target.value })}
        />
      )}
      {gate.blocked && gate.message && <p className="text-xs font-medium text-slate-700 dark:text-slate-200">{gate.message}</p>}
    </section>
  );
};
