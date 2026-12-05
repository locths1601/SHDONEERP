/**
 * Hàm thuần cho FEAT-26 (saved views, board, list cơ hội; saved views lead). Có kiểm thử: __tests__/viewHelpers.test.ts.
 */
import { buildLeadQuery, type LeadListFilterState } from './crmHelpers';
import type { CrmLeadQuery, PriorityTier } from './types';
import type {
  CrmBoardColumnDto,
  CrmBoardDto,
  CrmBoardPipelineOptionDto,
  CrmOpportunityRowDto,
  CrmViewConfig,
  LeadViewFilters,
  OpportunityGroupBy,
  OpportunityQueryParams,
  OpportunityViewFilters,
  SavedViewDto,
  SavedViewType,
  SavedViewVisibility,
  SortOrderUpper,
} from './viewTypes';

// ------------------------------------------------------------------ chuẩn hoá giá trị

const PRIORITIES: readonly PriorityTier[] = ['Hot', 'Warm', 'Cold'];
export const LEAD_SLA_STATES = ['Running', 'Breached'] as const;
const OPP_STATUSES = ['Open', 'Won', 'Lost', 'All'] as const;
export const OPPORTUNITY_GROUP_BYS: readonly OpportunityGroupBy[] = ['stage', 'assignedTo', 'intake', 'branch', 'program'];
export const LEAD_GROUP_BYS = ['status', 'owner', 'program', 'branch'] as const;
const MAX_DAYS = 3650;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const str = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t ? t : undefined;
};

const bool = (v: unknown): true | undefined => (v === true || v === 'true' || v === '1' ? true : undefined);

/** Số nguyên dương (chấp nhận chuỗi số); ngoài khoảng → undefined. */
const posInt = (v: unknown, max = MAX_DAYS): number | undefined => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : Number.NaN;
  if (!Number.isFinite(n)) return undefined;
  const i = Math.floor(n);
  return i > 0 ? Math.min(i, max) : undefined;
};

const oneOf = <T extends string>(v: unknown, allowed: readonly T[]): T | undefined =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : undefined;

const stringList = (v: unknown): string[] | undefined => {
  const raw = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [];
  const list = Array.from(new Set(raw.map(str).filter((x): x is string => Boolean(x))));
  return list.length ? list : undefined;
};

/** Gán khoá theo thứ tự cố định, bỏ undefined → JSON ổn định để so sánh "đã sửa". */
const compact = <T extends object>(entries: Array<[keyof T, unknown]>): T => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of entries) if (v !== undefined) out[k as string] = v;
  return out as T;
};

export const sanitizeOpportunityFilters = (raw: unknown): OpportunityViewFilters => {
  const f = isObj(raw) ? raw : {};
  return compact<OpportunityViewFilters>([
    ['status', oneOf(f.status, OPP_STATUSES)],
    ['stageCodes', stringList(f.stageCodes)],
    ['mine', bool(f.mine)],
    ['myBranches', bool(f.myBranches)],
    ['assignedToUserId', str(f.assignedToUserId)],
    ['businessUnitId', str(f.businessUnitId)],
    ['branchId', str(f.branchId)],
    ['programId', str(f.programId)],
    ['intakeId', str(f.intakeId)],
    ['priorityTier', oneOf(f.priorityTier, PRIORITIES)],
    ['overriddenOnly', bool(f.overriddenOnly)],
    ['minDaysInStage', posInt(f.minDaysInStage)],
    ['createdWithinDays', posInt(f.createdWithinDays)],
    ['intakeStartWithinDays', posInt(f.intakeStartWithinDays)],
  ]);
};

export const sanitizeLeadFilters = (raw: unknown): LeadViewFilters => {
  const f = isObj(raw) ? raw : {};
  const mine = bool(f.mine);
  return compact<LeadViewFilters>([
    ['status', str(f.status)],
    ['programId', str(f.programId)],
    ['assignedToUserId', str(f.assignedToUserId)],
    ['mine', mine],
    // "Của tôi" và "Chưa giao" loại trừ nhau (giống buildLeadQuery).
    ['unassigned', mine ? undefined : bool(f.unassigned)],
    ['myBranches', bool(f.myBranches)],
    ['businessUnitId', str(f.businessUnitId)],
    ['branchId', str(f.branchId)],
    ['priorityTier', oneOf(f.priorityTier, PRIORITIES)],
    ['createdWithinDays', posInt(f.createdWithinDays)],
    ['possibleDuplicateOnly', bool(f.possibleDuplicateOnly)],
    ['openOnly', bool(f.openOnly)],
    ['slaState', oneOf(f.slaState, LEAD_SLA_STATES)],
    ['reinteractedOnly', bool(f.reinteractedOnly)],
  ]);
};

// ------------------------------------------------------------------ ConfigJson

export const DEFAULT_OPPORTUNITY_SORT = { by: 'CreatedAt', order: 'DESC' as SortOrderUpper };

const sanitizeSort = (raw: unknown): CrmViewConfig['sort'] => {
  if (!isObj(raw)) return null;
  const by = str(raw.by);
  if (!by || !/^[A-Za-z]+$/.test(by)) return null;
  const order: SortOrderUpper = String(raw.order ?? '').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
  return { by, order };
};

const sanitizeColumns = (raw: unknown): string[] =>
  Array.isArray(raw) ? Array.from(new Set(raw.map(str).filter((x): x is string => Boolean(x)))).slice(0, 60) : [];

/**
 * Đọc ConfigJson phòng thủ: JSON hỏng / không phải object → cấu hình rỗng; khoá lạ bị bỏ qua.
 * `fallbackViewType` dùng khi JSON không ghi viewType (thường là SavedViewDto.viewType).
 */
export const parseViewConfig = <F>(
  raw: string | null | undefined,
  sanitizeFilters: (f: unknown) => F,
  fallbackViewType: SavedViewType | string = 'List',
  allowedGroupBys?: readonly string[]
): CrmViewConfig<F> => {
  let obj: Record<string, unknown> = {};
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isObj(parsed)) obj = parsed;
    } catch {
      obj = {};
    }
  }
  const vt = oneOf(obj.viewType, ['List', 'Kanban'] as const) ?? oneOf(fallbackViewType, ['List', 'Kanban'] as const) ?? 'List';
  const groupBy = str(obj.groupBy);
  return {
    viewType: vt,
    filters: sanitizeFilters(obj.filters),
    columns: sanitizeColumns(obj.columns),
    sort: sanitizeSort(obj.sort),
    groupBy: groupBy && (!allowedGroupBys || allowedGroupBys.includes(groupBy)) ? groupBy : null,
  };
};

export const parseOpportunityViewConfig = (raw: string | null | undefined, fallbackViewType: SavedViewType | string = 'Kanban') =>
  parseViewConfig(raw, sanitizeOpportunityFilters, fallbackViewType, OPPORTUNITY_GROUP_BYS);

export const parseLeadViewConfig = (raw: string | null | undefined) => parseViewConfig(raw, sanitizeLeadFilters, 'List', LEAD_GROUP_BYS);

/** JSON ổn định (thứ tự khoá cố định) — vừa để lưu, vừa để so sánh. */
export const serializeViewConfig = <F extends object>(cfg: CrmViewConfig<F>): string =>
  JSON.stringify({
    viewType: cfg.viewType,
    filters: cfg.filters ?? {},
    columns: cfg.columns ?? [],
    sort: cfg.sort ?? null,
    groupBy: cfg.groupBy ?? null,
  });

/** So sánh hai cấu hình sau khi chuẩn hoá (dấu "đã sửa" trên thanh view). */
export const isSameOpportunityConfig = (a: CrmViewConfig<OpportunityViewFilters>, b: CrmViewConfig<OpportunityViewFilters>): boolean =>
  serializeViewConfig(normalizeOpportunityConfig(a)) === serializeViewConfig(normalizeOpportunityConfig(b));

export const normalizeOpportunityConfig = (c: CrmViewConfig<OpportunityViewFilters>): CrmViewConfig<OpportunityViewFilters> =>
  parseOpportunityViewConfig(serializeViewConfig(c), c.viewType);

export const normalizeLeadConfig = (c: CrmViewConfig<LeadViewFilters>): CrmViewConfig<LeadViewFilters> => parseLeadViewConfig(serializeViewConfig(c));

export const isSameLeadConfig = (a: CrmViewConfig<LeadViewFilters>, b: CrmViewConfig<LeadViewFilters>): boolean =>
  serializeViewConfig(normalizeLeadConfig(a)) === serializeViewConfig(normalizeLeadConfig(b));

export const emptyOpportunityConfig = (viewType: SavedViewType = 'Kanban'): CrmViewConfig<OpportunityViewFilters> => ({
  viewType,
  filters: {},
  columns: [],
  sort: null,
  groupBy: null,
});

// ------------------------------------------------------------------ bộ lọc ↔ query param

export interface OpportunityParamContext {
  mode: SavedViewType;
  pipelineId?: string | null;
  searchTerm?: string | null;
}

/**
 * Bộ lọc → query param backend. Board bỏ `status` (board luôn trả mọi nhóm stage).
 * Bỏ giá trị rỗng / false để URL gọn và khoá cache ổn định.
 */
export const opportunityFiltersToParams = (filters: OpportunityViewFilters, ctx: OpportunityParamContext): OpportunityQueryParams => {
  const f = sanitizeOpportunityFilters(filters);
  const p: OpportunityQueryParams = {};
  if (ctx.pipelineId) p.pipelineId = ctx.pipelineId;
  if (ctx.mode === 'List' && f.status) p.status = f.status;
  if (f.stageCodes?.length) p.stageCodes = f.stageCodes.join(',');
  if (f.mine) p.mine = true;
  if (f.myBranches) p.myBranches = true;
  if (f.assignedToUserId) p.assignedToUserId = f.assignedToUserId;
  if (f.businessUnitId) p.businessUnitId = f.businessUnitId;
  if (f.branchId) p.branchId = f.branchId;
  if (f.programId) p.programId = f.programId;
  if (f.intakeId) p.intakeId = f.intakeId;
  if (f.priorityTier) p.priorityTier = f.priorityTier;
  if (f.overriddenOnly) p.overriddenOnly = true;
  if (f.minDaysInStage) p.minDaysInStage = f.minDaysInStage;
  if (f.createdWithinDays) p.createdWithinDays = f.createdWithinDays;
  if (f.intakeStartWithinDays) p.intakeStartWithinDays = f.intakeStartWithinDays;
  const q = ctx.searchTerm?.trim();
  if (q) p.searchTerm = q;
  return p;
};

/** Ngược lại: query param (vd. đọc từ URL chia sẻ) → bộ lọc. */
export const paramsToOpportunityFilters = (params: Record<string, unknown>): OpportunityViewFilters => sanitizeOpportunityFilters(params);

const OPP_SORTABLE: readonly string[] = ['CreatedAt', 'StageEnteredAt', 'EstimatedValue', 'ExpectedClosingDate', 'StudentName', 'OpportunityCode', 'IntakeStart'];

/** Sắp xếp cấu hình → sortBy/sortOrder backend (ngoài danh sách cho phép → mặc định CreatedAt DESC). */
export const opportunitySortParams = (sort: CrmViewConfig['sort']): { sortBy: string; sortOrder: 'asc' | 'desc' } => {
  const s = sort && OPP_SORTABLE.includes(sort.by) ? sort : DEFAULT_OPPORTUNITY_SORT;
  return { sortBy: s.by, sortOrder: s.order === 'ASC' ? 'asc' : 'desc' };
};

/** Bấm tiêu đề cột: cùng cột → đảo chiều; cột khác → DESC. */
export const toggleSort = (current: CrmViewConfig['sort'], by: string): { by: string; order: SortOrderUpper } => {
  const cur = current ?? DEFAULT_OPPORTUNITY_SORT;
  return cur.by === by ? { by, order: cur.order === 'DESC' ? 'ASC' : 'DESC' } : { by, order: 'DESC' };
};

// ------------------------------------------------------------------ chip bộ lọc

export type OpportunityFilterKey = keyof OpportunityViewFilters;

export interface FilterChipItem<K extends string = string> {
  key: K;
  label: string;
}

export interface FilterLookups {
  assigneeName?: (id: string) => string | undefined;
  businessUnitName?: (id: string) => string | undefined;
  branchName?: (id: string) => string | undefined;
  programName?: (id: string) => string | undefined;
  intakeName?: (id: string) => string | undefined;
  stageName?: (code: string) => string | undefined;
}

const OPP_STATUS_LABELS: Record<string, string> = { Open: 'Đang mở', Won: 'Thành công', Lost: 'Thất bại', All: 'Tất cả' };
const PRIORITY_LABELS: Record<string, string> = { Hot: 'Nóng', Warm: 'Ấm', Cold: 'Lạnh' };

/** Chip tóm tắt bộ lọc đang áp dụng (thứ tự cố định). Board không hiện chip trạng thái. */
export const opportunityFilterChips = (
  filters: OpportunityViewFilters,
  lookups: FilterLookups = {},
  mode: SavedViewType = 'List'
): FilterChipItem<OpportunityFilterKey>[] => {
  const f = sanitizeOpportunityFilters(filters);
  const chips: FilterChipItem<OpportunityFilterKey>[] = [];
  const push = (key: OpportunityFilterKey, label: string) => chips.push({ key, label });
  if (f.status && mode === 'List') push('status', `Trạng thái: ${OPP_STATUS_LABELS[f.status] ?? f.status}`);
  if (f.stageCodes?.length) push('stageCodes', `Giai đoạn: ${f.stageCodes.map((c) => lookups.stageName?.(c) ?? c).join(', ')}`);
  if (f.mine) push('mine', 'Của tôi');
  if (f.myBranches) push('myBranches', 'Nhóm tôi');
  if (f.assignedToUserId) push('assignedToUserId', `Phụ trách: ${lookups.assigneeName?.(f.assignedToUserId) ?? 'người đã chọn'}`);
  if (f.businessUnitId) push('businessUnitId', `Đơn vị: ${lookups.businessUnitName?.(f.businessUnitId) ?? 'đã chọn'}`);
  if (f.branchId) push('branchId', `Cơ sở: ${lookups.branchName?.(f.branchId) ?? 'đã chọn'}`);
  if (f.programId) push('programId', `Chương trình: ${lookups.programName?.(f.programId) ?? 'đã chọn'}`);
  if (f.intakeId) push('intakeId', `Kỳ: ${lookups.intakeName?.(f.intakeId) ?? 'đã chọn'}`);
  if (f.priorityTier) push('priorityTier', `Ưu tiên: ${PRIORITY_LABELS[f.priorityTier] ?? f.priorityTier}`);
  if (f.overriddenOnly) push('overriddenOnly', 'Vượt điều kiện');
  if (f.minDaysInStage) push('minDaysInStage', `Ở giai đoạn ≥ ${f.minDaysInStage} ngày`);
  if (f.createdWithinDays) push('createdWithinDays', `Tạo trong ${f.createdWithinDays} ngày`);
  if (f.intakeStartWithinDays) push('intakeStartWithinDays', `Khai giảng trong ${f.intakeStartWithinDays} ngày`);
  return chips;
};

/** Bỏ một điều kiện; bỏ cha thì bỏ luôn con phụ thuộc (đơn vị → cơ sở, người phụ trách; chương trình → kỳ). */
export const removeOpportunityFilter = (filters: OpportunityViewFilters, key: OpportunityFilterKey): OpportunityViewFilters => {
  const next: OpportunityViewFilters = { ...filters };
  delete next[key];
  if (key === 'businessUnitId') {
    delete next.branchId;
    delete next.assignedToUserId;
  }
  if (key === 'programId') delete next.intakeId;
  return sanitizeOpportunityFilters(next);
};

// ------------------------------------------------------------------ board: lạc quan + tải thêm

const weightOf = (card: Pick<CrmOpportunityRowDto, 'estimatedValue' | 'probabilityPercent'>) =>
  ((card.estimatedValue ?? 0) * (card.probabilityPercent ?? 0)) / 100;

export const findBoardCard = (board: CrmBoardDto | null | undefined, cardId: string): CrmOpportunityRowDto | null => {
  for (const col of board?.columns ?? []) {
    const c = col.cards.find((x) => x.id === cardId);
    if (c) return c;
  }
  return null;
};

export type BoardMoveRejection = 'not-found' | 'same-stage' | 'legacy-target' | 'missing-target';

/** Kiểm tra trước khi kéo thả: chỉ thả vào cột khác, không phải cột "Phiên bản cũ". */
export const canDropOnColumn = (board: CrmBoardDto | null | undefined, cardId: string, toStageCode: string): BoardMoveRejection | null => {
  const card = findBoardCard(board, cardId);
  if (!card) return 'not-found';
  const target = board?.columns.find((c) => c.stageCode === toStageCode && !c.isLegacy) ?? board?.columns.find((c) => c.stageCode === toStageCode);
  if (!target) return 'missing-target';
  if (target.isLegacy) return 'legacy-target';
  const source = board?.columns.find((c) => c.cards.some((x) => x.id === cardId));
  if (source && source.stageCode === toStageCode && !source.isLegacy) return 'same-stage';
  return null;
};

/**
 * Di chuyển lạc quan một thẻ sang cột khác (bất biến — trả bản board mới, bản cũ dùng để hoàn tác).
 * Cập nhật số thẻ, Σ giá trị, Σ có trọng số ở cả hai cột; thẻ mới lên đầu cột đích, xác suất = mặc định của stage đích.
 * Trả null nếu không di chuyển được (xem canDropOnColumn).
 */
export const moveCardOnBoard = (board: CrmBoardDto, cardId: string, toStageCode: string): CrmBoardDto | null => {
  if (canDropOnColumn(board, cardId, toStageCode)) return null;
  const card = findBoardCard(board, cardId) as CrmOpportunityRowDto;
  const target = board.columns.find((c) => c.stageCode === toStageCode && !c.isLegacy) as CrmBoardColumnDto;
  const moved: CrmOpportunityRowDto = {
    ...card,
    stageCode: target.stageCode,
    stageName: target.stageName,
    stageCategory: target.category,
    probabilityPercent: target.defaultProbability,
    daysInStage: 0,
  };
  const columns = board.columns.map((col) => {
    if (col.cards.some((x) => x.id === cardId)) {
      return {
        ...col,
        cards: col.cards.filter((x) => x.id !== cardId),
        count: Math.max(0, col.count - 1),
        totalValue: col.totalValue - (card.estimatedValue ?? 0),
        weightedValue: col.weightedValue - weightOf(card),
      };
    }
    if (col === target) {
      return {
        ...col,
        cards: [moved, ...col.cards],
        count: col.count + 1,
        totalValue: col.totalValue + (moved.estimatedValue ?? 0),
        weightedValue: col.weightedValue + weightOf(moved),
      };
    }
    return col;
  });
  const weightedValue = columns.reduce((s, c) => s + c.weightedValue, 0);
  return { ...board, columns, weightedValue };
};

/** "Tải thêm" một cột: nối thẻ của lát mới (bỏ trùng id), cập nhật hasMore. */
export const appendColumnSlice = (board: CrmBoardDto, stageCode: string, slice: Pick<CrmBoardDto, 'columns'>): CrmBoardDto => {
  const incoming = slice.columns.find((c) => c.stageCode === stageCode);
  if (!incoming) return board;
  return {
    ...board,
    columns: board.columns.map((col) => {
      if (col.stageCode !== stageCode || col.isLegacy !== incoming.isLegacy) return col;
      const seen = new Set(col.cards.map((c) => c.id));
      return { ...col, cards: [...col.cards, ...incoming.cards.filter((c) => !seen.has(c.id))], hasMore: incoming.hasMore };
    }),
  };
};

/** Cột Won/Lost thu gọn mặc định. */
export const isCollapsedByDefault = (col: Pick<CrmBoardColumnDto, 'category'>) => col.category === 'Won' || col.category === 'Lost';

export const columnKey = (col: Pick<CrmBoardColumnDto, 'stageCode' | 'isLegacy'>) => `${col.isLegacy ? 'legacy:' : ''}${col.stageCode}`;

// ------------------------------------------------------------------ nhóm (list)

export interface RowGroup<T> {
  key: string;
  label: string;
  rows: T[];
  totalValue: number;
}

export const OPPORTUNITY_GROUP_LABELS: Record<OpportunityGroupBy, string> = {
  stage: 'Giai đoạn',
  assignedTo: 'Người phụ trách',
  intake: 'Kỳ nhập học',
  branch: 'Cơ sở',
  program: 'Chương trình',
};

/** Khoá + nhãn nhóm của một dòng. Giá trị trống gom vào nhóm "Chưa …". */
export const opportunityGroupOf = (row: CrmOpportunityRowDto, groupBy: OpportunityGroupBy): { key: string; label: string } => {
  switch (groupBy) {
    case 'stage':
      return { key: `${row.pipelineId}:${row.stageCode}`, label: row.stageName || row.stageCode };
    case 'assignedTo':
      return { key: row.assignedToUserId || 'none', label: row.assignedToName || 'Chưa giao' };
    case 'intake':
      return { key: row.intakeId || 'none', label: row.intakeName || 'Chưa chọn kỳ' };
    case 'branch':
      return { key: row.owningBranchId || 'none', label: row.owningBranchName || 'Không gắn cơ sở' };
    case 'program':
      return { key: row.programId || 'none', label: row.programName || 'Chưa chọn chương trình' };
    default:
      return { key: '__all__', label: 'Tất cả' };
  }
};

/** Gom nhóm phía client trên trang đã tải; giữ thứ tự xuất hiện; nhóm "trống" xếp cuối. */
export const groupOpportunityRows = (rows: CrmOpportunityRowDto[], groupBy: OpportunityGroupBy | null): RowGroup<CrmOpportunityRowDto>[] => {
  if (!groupBy) return [{ key: '__all__', label: 'Tất cả', rows, totalValue: rows.reduce((s, r) => s + (r.estimatedValue ?? 0), 0) }];
  const map = new Map<string, RowGroup<CrmOpportunityRowDto>>();
  for (const r of rows) {
    const g = opportunityGroupOf(r, groupBy);
    const existing = map.get(g.key);
    if (existing) {
      existing.rows.push(r);
      existing.totalValue += r.estimatedValue ?? 0;
    } else {
      map.set(g.key, { key: g.key, label: g.label, rows: [r], totalValue: r.estimatedValue ?? 0 });
    }
  }
  const groups = Array.from(map.values());
  return [...groups.filter((g) => g.key !== 'none'), ...groups.filter((g) => g.key === 'none')];
};

// ------------------------------------------------------------------ list: cột

export const CUSTOM_FIELD_PREFIX = 'cf:';
export const DEFAULT_OPPORTUNITY_COLUMNS = [
  'OpportunityCode',
  'StudentName',
  'Stage',
  'AssignedTo',
  'Intake',
  'EstimatedValue',
  'Probability',
  'StageEnteredAt',
  'Branch',
  'CreatedAt',
] as const;

/** Cột hiển thị: cấu hình rỗng → mặc định; "Tất cả pipeline" luôn có Pipeline; bỏ cột tuỳ biến khi không chọn một pipeline. */
export const resolveVisibleColumns = (configColumns: string[], allPipelines: boolean): string[] => {
  let cols = configColumns.length ? [...configColumns] : [...DEFAULT_OPPORTUNITY_COLUMNS];
  if (allPipelines) {
    cols = cols.filter((c) => !c.startsWith(CUSTOM_FIELD_PREFIX));
    if (!cols.includes('Pipeline')) cols.splice(Math.max(cols.indexOf('Stage'), 0), 0, 'Pipeline');
    if (!cols.includes('Stage')) cols.push('Stage');
  }
  if (!cols.includes('OpportunityCode')) cols.unshift('OpportunityCode');
  return cols;
};

export const customFieldCodesOf = (columns: string[]): string[] =>
  columns.filter((c) => c.startsWith(CUSTOM_FIELD_PREFIX)).map((c) => c.slice(CUSTOM_FIELD_PREFIX.length)).filter(Boolean);

// ------------------------------------------------------------------ pipeline & view

/** Pipeline mặc định của board: pipeline nhớ lần trước (nếu còn) → mặc định của phạm vi → đầu danh sách. */
export const pickBoardPipeline = (pipelines: CrmBoardPipelineOptionDto[], remembered?: string | null): string | null => {
  if (remembered && pipelines.some((p) => p.id === remembered)) return remembered;
  return pipelines.find((p) => p.isDefaultForScope)?.id ?? pipelines[0]?.id ?? null;
};

/** Phạm vi chia sẻ người dùng được chọn (backend vẫn kiểm). */
export const allowedVisibilities = (canShare: boolean, canShareGlobal: boolean): SavedViewVisibility[] => [
  'Private',
  ...(canShare ? (['Branch', 'BusinessUnit'] as const) : []),
  ...(canShareGlobal ? (['Global'] as const) : []),
];

export const VISIBILITY_LABELS: Record<SavedViewVisibility, string> = {
  Private: 'Chỉ mình tôi',
  Branch: 'Cơ sở / chi nhánh',
  BusinessUnit: 'Đơn vị kinh doanh',
  Global: 'Toàn hệ thống',
};

/** Thứ tự trên thanh view: view hệ thống → của tôi → được chia sẻ; trong nhóm theo displayOrder rồi tên. */
export const sortSavedViews = (views: SavedViewDto[]): SavedViewDto[] => {
  const rank = (v: SavedViewDto) => (v.isSystem ? 0 : v.isOwner ? 1 : 2);
  return [...views].sort((a, b) => rank(a) - rank(b) || a.displayOrder - b.displayOrder || a.name.localeCompare(b.name, 'vi'));
};

/** View mặc định để mở lần đầu: view mặc định của tôi → view mặc định được chia sẻ → không có. */
export const pickDefaultView = (views: SavedViewDto[]): SavedViewDto | null =>
  views.find((v) => v.isDefault && v.isOwner) ?? views.find((v) => v.isDefault) ?? null;

// ------------------------------------------------------------------ hiển thị thẻ

export const initialsOf = (name?: string | null): string => {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = parts.length > 1 ? parts[parts.length - 2][0] : '';
  return (first + parts[parts.length - 1][0]).toUpperCase();
};

/** Mức cảnh báo số ngày ở giai đoạn: ≥ 14 đỏ, ≥ 7 vàng. */
export const daysInStageTone = (days?: number | null): 'neutral' | 'warning' | 'danger' =>
  (days ?? 0) >= 14 ? 'danger' : (days ?? 0) >= 7 ? 'warning' : 'neutral';

/** Số tiền gọn cho header cột: 1,2 tỷ / 350 tr / 12.000 đ. */
export const formatCompactMoneyVi = (n?: number | null): string => {
  if (n == null || !Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const fmt = (v: number) => v.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
  if (abs >= 1e9) return `${fmt(n / 1e9)} tỷ`;
  if (abs >= 1e6) return `${fmt(n / 1e6)} tr`;
  return `${Math.round(n).toLocaleString('vi-VN')} đ`;
};

// ------------------------------------------------------------------ lead: URL ↔ cấu hình view

export const LEAD_SORTABLE = ['CreatedAt', 'LastInteractedAt', 'FullName', 'LeadCode', 'SlaDeadline'] as const;

type ParamGetter = { get: (k: string) => string | null };

/** Trạng thái lọc lead trên URL → cấu hình view (để so "đã sửa" và để lưu view). */
export const leadConfigFromParams = (params: ParamGetter, canSeeAll: boolean): CrmViewConfig<LeadViewFilters> => {
  const scope = params.get('scope') ?? (canSeeAll ? '' : 'mine');
  const sortBy = params.get('sortBy');
  return normalizeLeadConfig({
    viewType: 'List',
    filters: {
      status: params.get('status') ?? undefined,
      programId: params.get('programId') ?? undefined,
      mine: scope === 'mine' || undefined,
      unassigned: scope === 'unassigned' || undefined,
      myBranches: scope === 'team' || undefined,
      businessUnitId: params.get('bu') ?? undefined,
      branchId: params.get('branch') ?? undefined,
      priorityTier: (params.get('priority') as PriorityTier | null) ?? undefined,
      createdWithinDays: posInt(params.get('created')),
      possibleDuplicateOnly: params.get('dup') === '1' || undefined,
      openOnly: params.get('open') === '1' || undefined,
      slaState: oneOf(params.get('sla'), LEAD_SLA_STATES),
      reinteractedOnly: params.get('reint') === '1' || undefined,
    },
    columns: [],
    sort: sortBy ? { by: sortBy, order: String(params.get('sortOrder') ?? '').toLowerCase() === 'asc' ? 'ASC' : 'DESC' } : null,
    groupBy: params.get('group'),
  });
};

/** Cấu hình view lead → bản vá URL (giá trị null = xoá param; luôn về trang 1). */
export const leadConfigToParamPatch = (cfg: CrmViewConfig<LeadViewFilters>): Record<string, string | null> => {
  const c = normalizeLeadConfig(cfg);
  const f = c.filters;
  const scope = f.mine ? 'mine' : f.unassigned ? 'unassigned' : f.myBranches ? 'team' : null;
  const sortOk = c.sort && (LEAD_SORTABLE as readonly string[]).includes(c.sort.by);
  return {
    status: f.status ?? null,
    programId: f.programId ?? null,
    scope,
    bu: f.businessUnitId ?? null,
    branch: f.branchId ?? null,
    priority: f.priorityTier ?? null,
    created: f.createdWithinDays ? String(f.createdWithinDays) : null,
    dup: f.possibleDuplicateOnly ? '1' : null,
    open: f.openOnly ? '1' : null,
    sla: f.slaState ?? null,
    reint: f.reinteractedOnly ? '1' : null,
    sortBy: sortOk && c.sort ? c.sort.by : null,
    sortOrder: sortOk && c.sort ? c.sort.order.toLowerCase() : null,
    group: c.groupBy,
    page: null,
  };
};

/** Query danh sách lead gồm cả bộ lọc A4 (Nhóm tôi, ưu tiên, N ngày, nghi trùng, đang mở). */
export const buildLeadListQuery = (
  f: LeadListFilterState & { priority?: string | null; created?: string | null; dup?: string | null; open?: string | null; sla?: string | null; reint?: string | null }
): CrmLeadQuery => {
  const query = buildLeadQuery({ ...f, scope: f.scope === 'team' ? '' : f.scope });
  if (f.scope === 'team') query.myBranches = true;
  const priority = oneOf(f.priority, PRIORITIES);
  if (priority) query.priorityTier = priority;
  const created = posInt(f.created);
  if (created) query.createdWithinDays = created;
  if (f.dup === '1') query.possibleDuplicateOnly = true;
  if (f.open === '1') query.openOnly = true;
  const sla = oneOf(f.sla, LEAD_SLA_STATES);
  if (sla) query.slaState = sla;
  if (f.reint === '1') query.reinteractedOnly = true;
  return query;
};

/** Chọn dòng để hợp nhất: hợp lệ khi 2–3 lead. */
export const isMergeSelectionValid = (count: number) => count >= 2 && count <= 3;
