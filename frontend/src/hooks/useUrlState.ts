import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * Trạng thái lọc / tìm kiếm / phân trang lưu trên URL (Rule 25 mục 2, Rule 50 DO 6):
 * vào hồ sơ rồi bấm Quay lại (hoặc F5, gửi link) vẫn giữ nguyên bộ lọc.
 * Ghi bằng `replace` nên không làm dày lịch sử trình duyệt; giá trị bằng mặc định thì không ghi lên URL.
 */

type Primitive = string | number | boolean | undefined;

/**
 * React Router tính `setSearchParams(prev => …)` từ URL của lần render hiện tại, nên hai lần ghi liên tiếp
 * trong cùng một thao tác (vd. `setChip(…)` rồi `setFilters(…)`) làm lần sau xoá mất lần trước.
 * Bộ đệm này nối các lần ghi trong cùng một tick; tự xoá sau khi tick kết thúc.
 */
// Chỉ nối khi lần ghi sau vẫn xuất phát từ cùng URL gốc (cùng lần render) — URL đã đổi thì bỏ bộ đệm.
let pending: { base: string; value: string } | null = null;
let pendingTimer: ReturnType<typeof setTimeout> | undefined;
function writeSearch(
  setParams: ReturnType<typeof useSearchParams>[1],
  current: URLSearchParams,
  mutate: (p: URLSearchParams) => void,
) {
  const base = current.toString();
  const p = new URLSearchParams(pending && pending.base === base ? pending.value : base);
  mutate(p);
  pending = { base, value: p.toString() };
  if (pendingTimer) clearTimeout(pendingTimer);
  pendingTimer = setTimeout(() => { pending = null; }, 0);
  setParams(p, { replace: true });
}
type Kind = 'string' | 'number' | 'boolean';

const parse = (raw: string, kind: Kind): Primitive => {
  if (kind === 'number') { const n = Number(raw); return Number.isFinite(n) ? n : undefined; }
  if (kind === 'boolean') return raw === 'true' ? true : raw === 'false' ? false : undefined;
  return raw;
};

/** Một giá trị chuỗi trên URL: `const [q, setQ] = useUrlState('q');` */
export function useUrlState(key: string, defaultValue = ''): [string, (value: string) => void] {
  const [params, setParams] = useSearchParams();
  const value = params.get(key) ?? defaultValue;
  const setValue = useCallback((next: string) => {
    writeSearch(setParams, params, (p) => {
      if (!next || next === defaultValue) p.delete(key); else p.set(key, next);
    });
  }, [key, defaultValue, params, setParams]);
  return [value, setValue];
}

/**
 * Cả một object truy vấn trên URL (vd. `{ page, pageSize, sortBy, status }`).
 * `kinds` chỉ định kiểu cho khoá số / boolean; khoá có giá trị mặc định là số / boolean tự suy kiểu.
 */
export function useUrlQueryState<T extends object>(
  defaults: T,
  kinds: Partial<Record<keyof T & string, Kind>> = {},
  keys?: Array<keyof T & string>,
): [T, (next: T | ((prev: T) => T)) => void] {
  const [params, setParams] = useSearchParams();
  const allKeys = useMemo(
    () => Array.from(new Set([...(keys ?? []), ...(Object.keys(defaults) as Array<keyof T & string>), ...(Object.keys(kinds) as Array<keyof T & string>)])),
    [defaults, kinds, keys],
  );
  const kindOf = useCallback((k: keyof T & string): Kind => {
    const d = (defaults as Record<string, Primitive>)[k];
    return kinds[k] ?? (typeof d === 'number' ? 'number' : typeof d === 'boolean' ? 'boolean' : 'string');
  }, [defaults, kinds]);

  const raw = params.toString();
  const state = useMemo(() => {
    const out: Record<string, Primitive> = { ...(defaults as Record<string, Primitive>) };
    const p = new URLSearchParams(raw);
    for (const k of allKeys) {
      const v = p.get(k);
      if (v != null && v !== '') { const parsed = parse(v, kindOf(k)); if (parsed !== undefined) out[k] = parsed; }
    }
    return out as T;
  }, [raw, defaults, allKeys, kindOf]);

  const setState = useCallback((next: T | ((prev: T) => T)) => {
    writeSearch(setParams, params, (p) => {
      const current: Record<string, Primitive> = { ...(defaults as Record<string, Primitive>) };
      for (const k of allKeys) {
        const v = p.get(k);
        if (v != null && v !== '') { const parsed = parse(v, kindOf(k)); if (parsed !== undefined) current[k] = parsed; }
      }
      const value = (typeof next === 'function' ? (next as (prev: T) => T)(current as T) : next) as Record<string, Primitive>;
      for (const k of new Set([...allKeys, ...Object.keys(value)])) {
        const v = value[k];
        const d = (defaults as Record<string, Primitive>)[k];
        if (v === undefined || v === null || v === '' || v === d) p.delete(k); else p.set(k, String(v));
      }
    });
  }, [defaults, allKeys, kindOf, params, setParams]);

  return [state, setState];
}
