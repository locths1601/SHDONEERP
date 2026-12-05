/**
 * Token tiêu chí quy tắc trùng (CR-PARTY-01): "Tên" hoặc "Tên@Nd" (N = 1..3650 ngày — mốc tương tác của lead ứng viên).
 * Khớp DuplicateCriteria.Parse / Format ở backend (PartyDuplicateEntities.cs). Token lạ được giữ nguyên, không làm vỡ màn.
 */
import {
  CONTEXT_LABELS,
  CONTEXT_MODULE,
  CRITERION_LABELS,
  CRM_LEAD_GROUPS,
  MAX_WINDOW_DAYS,
  WINDOWABLE_CRITERIA,
} from './constants';
import type { DuplicateContext, DuplicateCriterion, DuplicateCriterionToken, DuplicatePersonGroup } from './types';

export interface CriterionEntry {
  /** Tên tiêu chí đã chuẩn hoá (đúng hoa/thường như danh mục) hoặc token gốc nếu không nhận ra. */
  name: string;
  windowDays: number | null;
  /** false = token lạ / sai cú pháp — giữ nguyên `raw` khi lưu lại. */
  known: boolean;
  raw: string;
}

const KNOWN = Object.keys(CRITERION_LABELS) as DuplicateCriterion[];

export const parseCriterionToken = (token: DuplicateCriterionToken | null | undefined): CriterionEntry | null => {
  if (token == null) return null;
  const raw = String(token).trim();
  if (!raw) return null;
  const unknown: CriterionEntry = { name: raw, windowDays: null, known: false, raw };
  let namePart = raw;
  let windowDays: number | null = null;
  const at = raw.indexOf('@');
  if (at >= 0) {
    const suffix = raw.slice(at + 1).trim();
    const m = /^(\d+)[dD]$/.exec(suffix);
    if (!m) return unknown;
    const days = Number(m[1]);
    if (!Number.isInteger(days) || days < 1 || days > MAX_WINDOW_DAYS) return unknown;
    windowDays = days;
    namePart = raw.slice(0, at).trim();
  }
  const name = KNOWN.find((k) => k.toLowerCase() === namePart.toLowerCase());
  return name ? { name, windowDays, known: true, raw } : unknown;
};

export const formatCriterionToken = (name: string, windowDays?: number | null): string =>
  windowDays != null && windowDays > 0 ? `${name}@${Math.trunc(windowDays)}d` : name;

export const parseCriteria = (tokens: readonly DuplicateCriterionToken[] | null | undefined): CriterionEntry[] =>
  (tokens ?? []).map(parseCriterionToken).filter((e): e is CriterionEntry => e !== null);

/** Ghi lại thành token. `allowWindows` = false → bỏ cửa sổ (quy tắc không tìm trong lead CRM). Token lạ giữ nguyên. */
export const serializeCriteria = (entries: readonly CriterionEntry[], allowWindows = true): string[] =>
  entries.map((e) => (e.known ? formatCriterionToken(e.name, allowWindows ? e.windowDays : null) : e.raw));

/** Nhãn hiển thị: "SĐT (60 ngày)"; token lạ hiện nguyên văn. */
export const criterionLabel = (token: DuplicateCriterionToken): string => {
  const e = parseCriterionToken(token);
  if (!e) return String(token ?? '');
  if (!e.known) return e.raw;
  const label = CRITERION_LABELS[e.name as DuplicateCriterion] ?? e.name;
  return e.windowDays ? `${label} (${e.windowDays} ngày)` : label;
};

export const supportsCriteriaWindow = (searchIn: readonly DuplicatePersonGroup[] | null | undefined): boolean =>
  (searchIn ?? []).some((g) => CRM_LEAD_GROUPS.includes(g));

export const isWindowableCriterion = (name: string): boolean => (WINDOWABLE_CRITERIA as readonly string[]).includes(name);

/** Bật/tắt một tiêu chí trong danh sách token (giữ cửa sổ của tiêu chí khác và token lạ). */
export const toggleCriterion = (tokens: readonly DuplicateCriterionToken[], name: DuplicateCriterion, on: boolean): string[] => {
  const entries = parseCriteria(tokens);
  const exists = entries.some((e) => e.known && e.name === name);
  if (on && !exists) return serializeCriteria([...entries, { name, windowDays: null, known: true, raw: name }]);
  if (!on) return serializeCriteria(entries.filter((e) => !(e.known && e.name === name)));
  return serializeCriteria(entries);
};

/** Đặt cửa sổ (ngày) cho một tiêu chí đang chọn; null = không giới hạn. */
export const setCriterionWindow = (tokens: readonly DuplicateCriterionToken[], name: DuplicateCriterion, windowDays: number | null): string[] =>
  serializeCriteria(parseCriteria(tokens).map((e) => (e.known && e.name === name ? { ...e, windowDays } : e)));

/** Lỗi cửa sổ (nếu có) để chặn lưu — backend chỉ nhận 1..3650. */
export const validateCriteriaWindows = (tokens: readonly DuplicateCriterionToken[]): string | null => {
  for (const t of tokens) {
    const raw = String(t);
    if (raw.includes('@') && !parseCriterionToken(raw)?.known) return `Cửa sổ thời gian không hợp lệ ở "${raw}" — nhập từ 1 đến ${MAX_WINDOW_DAYS} ngày.`;
  }
  return null;
};

export type RuleModule = 'HRM' | 'CRM' | 'OTHER';

/** Phân hệ của quy tắc theo ngữ cảnh áp dụng (một quy tắc có thể thuộc cả hai). */
export const ruleModules = (appliesTo: readonly string[] | null | undefined): RuleModule[] => {
  const set = new Set<RuleModule>();
  for (const c of appliesTo ?? []) set.add(CONTEXT_MODULE[c as DuplicateContext] ?? 'OTHER');
  return [...set];
};

export const contextLabel = (ctx: string): string => CONTEXT_LABELS[ctx as DuplicateContext] ?? ctx;
