import React from 'react';
import { StatusBadge, type StatusTone } from '@/components/common/StatusBadge';

type LabelMap = Record<string, { label: string; tone: StatusTone }>;

const VALID_TONES = new Set<StatusTone>(['success', 'info', 'warning', 'danger', 'neutral']);

const normalizeTone = (raw?: string | null): StatusTone | undefined => {
  if (!raw) return undefined;
  const lower = raw.toLowerCase() as StatusTone;
  return VALID_TONES.has(lower) ? lower : undefined;
};

/**
 * Nhãn trạng thái HRM (Rule 20 mục 1): luôn đi qua `StatusBadge` với tông lấy từ danh mục / bảng nhãn của nghiệp vụ.
 * Ưu tiên nhãn & tông động từ backend/setup (`label`, `tone`), sau đó mới tra bảng fallback.
 */
export const HrmStatusBadge: React.FC<{
  map: LabelMap;
  code?: string | null;
  label?: string | null;
  tone?: string | null;
  size?: 'sm' | 'md';
  className?: string;
}> = ({ map, code, label, tone, size = 'sm', className }) => {
  if (!code) return <span className="text-slate-400">—</span>;
  const fallback = map[code];
  const resolvedLabel = label?.trim() || fallback?.label || code;
  const resolvedTone = normalizeTone(tone) ?? fallback?.tone ?? 'neutral';
  return <StatusBadge status={code} label={resolvedLabel} tone={resolvedTone} size={size} className={className} />;
};
