/**
 * Lưu trạng thái Ẩn/Hiện & Ghim cột của BaseDataGrid (localStorage, theo gridStorageKey).
 *
 * Nguyên tắc: CHỈ lưu lựa chọn tường minh của người dùng, không lưu "danh sách cột được phép hiện".
 * - Ẩn/Hiện (v2): `{ v: 2, hidden: string[], shown: string[] }`
 *   · `hidden`: cột mặc định hiện mà người dùng đã ẩn.
 *   · `shown`:  cột mặc định ẩn (`hidden: true`) mà người dùng đã bật.
 *   · Cột không có trong 2 tập → theo mặc định của định nghĩa cột ⇒ cột mới (phát hành sau,
 *     hoặc cột động theo loại quyết định…) tự hiện.
 * - Ghim (v2): `{ v: 2, left: string[], right: string[], known: string[] }`
 *   · `known`: các cột đã tồn tại khi lưu; cột chưa biết → dùng `pinned` mặc định của định nghĩa.
 * - Id của cột đã bị xoá khỏi định nghĩa được bỏ qua khi hiển thị (vẫn giữ trong bộ nhớ để
 *   cột động xuất hiện lại thì lựa chọn cũ còn hiệu lực).
 * - Dạng cũ (v1): mảng id cột hiện / `{ left, right }` → chuyển đổi một lần, an toàn, không ném lỗi.
 */

export interface ColumnDef {
  id: string;
  hidden?: boolean;
  hideable?: boolean;
  pinned?: 'left' | 'right' | false;
}

export interface VisibilityPrefs {
  v: 2;
  hidden: string[];
  shown: string[];
}

export interface PinnedPrefs {
  v: 2;
  left: string[];
  right: string[];
  known: string[];
}

export interface PinnedIds {
  left: string[];
  right: string[];
}

const EMPTY_VISIBILITY: VisibilityPrefs = { v: 2, hidden: [], shown: [] };

const toIdList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string' && x.length > 0) : [];

const uniq = (ids: string[]) => Array.from(new Set(ids));

const safeParse = (raw: string | null): unknown => {
  if (raw === null || raw === undefined || raw === '') return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
};

// ─── Visibility ──────────────────────────────────────────────────────────────

/**
 * Đọc trạng thái Ẩn/Hiện đã lưu.
 * `migrated = true` khi dữ liệu dạng cũ (mảng id cột hiện) vừa được chuyển sang v2 —
 * nơi gọi nên ghi lại để lần sau cột mới không bị ẩn.
 * Dạng cũ chỉ được chuyển khi đã có định nghĩa cột (để không làm mất cột người dùng đã ẩn);
 * khi chưa có cột, trả `pendingLegacy` để chuyển sau.
 */
export function parseVisibilityPrefs(
  raw: string | null,
  columns: ColumnDef[]
): { prefs: VisibilityPrefs; migrated: boolean; pendingLegacy?: string[] } {
  const parsed = safeParse(raw);
  if (Array.isArray(parsed)) {
    const legacyVisible = toIdList(parsed);
    if (legacyVisible.length === 0) return { prefs: EMPTY_VISIBILITY, migrated: false };
    if (columns.length === 0) return { prefs: EMPTY_VISIBILITY, migrated: false, pendingLegacy: legacyVisible };
    return { prefs: migrateLegacyVisibility(legacyVisible, columns), migrated: true };
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    return { prefs: { v: 2, hidden: uniq(toIdList(obj.hidden)), shown: uniq(toIdList(obj.shown)) }, migrated: false };
  }
  return { prefs: EMPTY_VISIBILITY, migrated: false };
}

/**
 * Dạng cũ là danh sách cột ĐƯỢC hiện nên không phân biệt được "người dùng ẩn" với "cột chưa có lúc lưu".
 * Chuyển đổi bảo toàn: các cột hiện có (đã biết lúc này) mà không nằm trong danh sách được coi là
 * người dùng đã ẩn; mọi cột xuất hiện SAU thời điểm chuyển đổi đều hiện theo mặc định.
 */
export function migrateLegacyVisibility(legacyVisible: string[], columns: ColumnDef[]): VisibilityPrefs {
  const visible = new Set(legacyVisible);
  const hidden: string[] = [];
  const shown: string[] = [];
  columns.forEach((c) => {
    if (c.hideable === false) return;
    if (visible.has(c.id)) {
      if (c.hidden) shown.push(c.id);
    } else if (!c.hidden) {
      hidden.push(c.id);
    }
  });
  return { v: 2, hidden, shown };
}

/** Danh sách id cột đang hiện (theo thứ tự định nghĩa), bỏ qua id của cột không còn tồn tại. */
export function resolveVisibleColumnIds(columns: ColumnDef[], prefs: VisibilityPrefs): string[] {
  const hidden = new Set(prefs.hidden);
  const shown = new Set(prefs.shown);
  return columns
    .filter((c) => {
      if (c.hideable === false) return true;
      if (hidden.has(c.id)) return false;
      if (shown.has(c.id)) return true;
      return !c.hidden;
    })
    .map((c) => c.id);
}

/**
 * Chuyển "danh sách cột hiện mới" (từ toolbar / menu cột) thành lựa chọn tường minh.
 * Lựa chọn cho cột hiện không có trong `columns` (cột động đang vắng mặt) được giữ nguyên.
 */
export function applyVisibleColumnIds(
  prev: VisibilityPrefs,
  columns: ColumnDef[],
  nextVisibleIds: string[]
): VisibilityPrefs {
  const currentIds = new Set(columns.map((c) => c.id));
  const nextVisible = new Set(nextVisibleIds);
  const hidden = prev.hidden.filter((id) => !currentIds.has(id));
  const shown = prev.shown.filter((id) => !currentIds.has(id));
  columns.forEach((c) => {
    if (c.hideable === false) return;
    const isVisible = nextVisible.has(c.id);
    if (!isVisible && !c.hidden) hidden.push(c.id);
    if (isVisible && c.hidden) shown.push(c.id);
  });
  return { v: 2, hidden: uniq(hidden), shown: uniq(shown) };
}

// ─── Pinning ─────────────────────────────────────────────────────────────────

const defaultPinnedFor = (columns: ColumnDef[], side: 'left' | 'right') =>
  columns.filter((c) => c.pinned === side).map((c) => c.id);

/** Đọc trạng thái Ghim đã lưu (null = chưa lưu / dữ liệu hỏng → dùng mặc định). */
export function parsePinnedPrefs(
  raw: string | null,
  columns: ColumnDef[]
): { prefs: PinnedPrefs | null; migrated: boolean } {
  const parsed = safeParse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { prefs: null, migrated: false };
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.left) && !Array.isArray(obj.right)) return { prefs: null, migrated: false };
  const left = uniq(toIdList(obj.left));
  const right = uniq(toIdList(obj.right));
  if (Array.isArray(obj.known)) {
    return { prefs: { v: 2, left, right, known: uniq(toIdList(obj.known)) }, migrated: false };
  }
  // Dạng cũ { left, right }: coi các cột hiện có là "đã biết" (giữ nguyên lựa chọn bỏ ghim của người dùng).
  if (columns.length === 0) return { prefs: { v: 2, left, right, known: uniq([...left, ...right]) }, migrated: false };
  return { prefs: { v: 2, left, right, known: uniq([...columns.map((c) => c.id), ...left, ...right]) }, migrated: true };
}

/** Cột ghim hiệu lực: chỉ gồm cột còn tồn tại; cột chưa biết dùng `pinned` mặc định. */
export function resolvePinnedColumnIds(columns: ColumnDef[], prefs: PinnedPrefs | null): PinnedIds {
  if (!prefs) return { left: defaultPinnedFor(columns, 'left'), right: defaultPinnedFor(columns, 'right') };
  const known = new Set(prefs.known);
  const ids = new Set(columns.map((c) => c.id));
  const pick = (side: 'left' | 'right') =>
    uniq([
      ...prefs[side].filter((id) => ids.has(id)),
      ...columns.filter((c) => !known.has(c.id) && c.pinned === side).map((c) => c.id),
    ]);
  const left = pick('left');
  const leftSet = new Set(left);
  return { left, right: pick('right').filter((id) => !leftSet.has(id)) };
}

/** Lưu cột ghim mới; giữ lựa chọn của cột động đang vắng mặt. */
export function applyPinnedColumnIds(prev: PinnedPrefs | null, columns: ColumnDef[], next: PinnedIds): PinnedPrefs {
  const currentIds = new Set(columns.map((c) => c.id));
  const keepAbsent = (ids: string[] | undefined) => (ids ?? []).filter((id) => !currentIds.has(id));
  return {
    v: 2,
    left: uniq([...toIdList(next.left), ...keepAbsent(prev?.left)]),
    right: uniq([...toIdList(next.right), ...keepAbsent(prev?.right)]),
    known: uniq([...(prev?.known ?? []), ...columns.map((c) => c.id)]),
  };
}
