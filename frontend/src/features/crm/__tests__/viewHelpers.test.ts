import { describe, expect, it } from 'vitest';
import {
  allowedVisibilities,
  appendColumnSlice,
  buildLeadListQuery,
  canDropOnColumn,
  customFieldCodesOf,
  groupOpportunityRows,
  initialsOf,
  isMergeSelectionValid,
  isSameOpportunityConfig,
  leadConfigFromParams,
  leadConfigToParamPatch,
  moveCardOnBoard,
  opportunityFilterChips,
  opportunityFiltersToParams,
  opportunityGroupOf,
  opportunitySortParams,
  paramsToOpportunityFilters,
  parseLeadViewConfig,
  parseOpportunityViewConfig,
  pickBoardPipeline,
  pickDefaultView,
  removeOpportunityFilter,
  resolveVisibleColumns,
  serializeViewConfig,
  toggleSort,
} from '../viewHelpers';
import type { CrmBoardColumnDto, CrmBoardDto, CrmOpportunityRowDto, SavedViewDto } from '../viewTypes';

const row = (over: Partial<CrmOpportunityRowDto> = {}): CrmOpportunityRowDto => ({
  id: 'o1',
  opportunityCode: 'OPP-1',
  leadId: 'l1',
  studentName: 'Nguyễn Văn An',
  assignedToUserId: 'u1',
  assignedToName: 'Trần Thị Bình',
  pipelineId: 'p1',
  pipelineVersionId: 'v1',
  pipelineVersionNo: 1,
  stageCode: 'NEW',
  stageName: 'Mới',
  stageCategory: 'Open',
  daysInStage: 3,
  estimatedValue: 100_000_000,
  probabilityPercent: 10,
  owningBusinessUnitId: 'bu1',
  gateOverridden: false,
  createdAtUtc: '2026-11-01T00:00:00',
  customFields: [],
  ...over,
});

const col = (over: Partial<CrmBoardColumnDto> = {}): CrmBoardColumnDto => ({
  stageCode: 'NEW',
  stageName: 'Mới',
  category: 'Open',
  displayOrder: 1,
  defaultProbability: 10,
  isLegacy: false,
  count: 0,
  totalValue: 0,
  weightedValue: 0,
  cards: [],
  hasMore: false,
  ...over,
});

const board = (): CrmBoardDto => {
  const a = row({ id: 'a' });
  const b = row({ id: 'b', estimatedValue: 50_000_000 });
  return {
    pipelineId: 'p1',
    pipelineCode: 'KR',
    pipelineName: 'Hàn Quốc',
    columns: [
      col({ stageCode: 'NEW', cards: [a, b], count: 2, totalValue: 150_000_000, weightedValue: 15_000_000 }),
      col({ stageCode: 'DOCS', stageName: 'Hồ sơ', displayOrder: 2, defaultProbability: 50 }),
      col({ stageCode: 'WON', stageName: 'Đã ký', category: 'Won', displayOrder: 3, defaultProbability: 100 }),
      col({ stageCode: 'NEGOTIATION', stageName: 'Đàm phán', isLegacy: true, displayOrder: 99 }),
    ],
    cardFields: [],
    totalCount: 2,
    totalValue: 150_000_000,
    weightedValue: 15_000_000,
  };
};

describe('configJson parse / serialize', () => {
  it('round-trips a full opportunity config', () => {
    const cfg = parseOpportunityViewConfig(
      '{"viewType":"List","filters":{"mine":true,"status":"Open","intakeStartWithinDays":60,"stageCodes":["A","B"]},"columns":["OpportunityCode","cf:GPA"],"sort":{"by":"IntakeStart","order":"ASC"},"groupBy":"intake"}'
    );
    expect(cfg).toEqual({
      viewType: 'List',
      filters: { status: 'Open', stageCodes: ['A', 'B'], mine: true, intakeStartWithinDays: 60 },
      columns: ['OpportunityCode', 'cf:GPA'],
      sort: { by: 'IntakeStart', order: 'ASC' },
      groupBy: 'intake',
    });
    expect(parseOpportunityViewConfig(serializeViewConfig(cfg))).toEqual(cfg);
  });

  it('returns an empty config for bad JSON and ignores unknown keys / bad values', () => {
    expect(parseOpportunityViewConfig('{oops', 'Kanban')).toEqual({ viewType: 'Kanban', filters: {}, columns: [], sort: null, groupBy: null });
    const cfg = parseOpportunityViewConfig('{"filters":{"foo":1,"mine":false,"status":"Weird","minDaysInStage":"7","createdWithinDays":-3,"priorityTier":"Hot"},"groupBy":"nonsense","sort":{"by":"x; drop"}}', 'List');
    expect(cfg.filters).toEqual({ priorityTier: 'Hot', minDaysInStage: 7 });
    expect(cfg.groupBy).toBeNull();
    expect(cfg.sort).toBeNull();
    expect(parseOpportunityViewConfig('[1,2]').filters).toEqual({});
  });

  it('treats configs with different key order as equal', () => {
    const a = parseOpportunityViewConfig('{"viewType":"List","filters":{"status":"Open","mine":true}}');
    const b = parseOpportunityViewConfig('{"filters":{"mine":true,"status":"Open"},"viewType":"List"}');
    expect(isSameOpportunityConfig(a, b)).toBe(true);
    expect(isSameOpportunityConfig(a, { ...b, filters: { ...b.filters, overriddenOnly: true } })).toBe(false);
  });

  it('parses seeded lead views', () => {
    const cfg = parseLeadViewConfig('{"viewType":"List","filters":{"mine":true,"openOnly":true},"columns":[],"sort":{"by":"LastInteractedAt","order":"DESC"},"groupBy":null}');
    expect(cfg.filters).toEqual({ mine: true, openOnly: true });
    expect(cfg.sort).toEqual({ by: 'LastInteractedAt', order: 'DESC' });
  });
});

describe('filters ↔ query params', () => {
  it('flattens filters and drops status on the board', () => {
    const f = { status: 'Open' as const, mine: true, stageCodes: ['A', 'B'], minDaysInStage: 5, myBranches: undefined };
    expect(opportunityFiltersToParams(f, { mode: 'List', pipelineId: 'p1', searchTerm: '  an ' })).toEqual({
      pipelineId: 'p1',
      status: 'Open',
      stageCodes: 'A,B',
      mine: true,
      minDaysInStage: 5,
      searchTerm: 'an',
    });
    expect(opportunityFiltersToParams(f, { mode: 'Kanban', pipelineId: 'p1' })).not.toHaveProperty('status');
  });

  it('reads query params back into filters', () => {
    expect(paramsToOpportunityFilters({ mine: 'true', stageCodes: 'A,B', intakeStartWithinDays: '60', junk: 'x' })).toEqual({
      stageCodes: ['A', 'B'],
      mine: true,
      intakeStartWithinDays: 60,
    });
  });

  it('maps sort with fallback and toggles direction', () => {
    expect(opportunitySortParams(null)).toEqual({ sortBy: 'CreatedAt', sortOrder: 'desc' });
    expect(opportunitySortParams({ by: 'Hack', order: 'ASC' })).toEqual({ sortBy: 'CreatedAt', sortOrder: 'desc' });
    expect(opportunitySortParams({ by: 'EstimatedValue', order: 'ASC' })).toEqual({ sortBy: 'EstimatedValue', sortOrder: 'asc' });
    expect(toggleSort({ by: 'EstimatedValue', order: 'DESC' }, 'EstimatedValue')).toEqual({ by: 'EstimatedValue', order: 'ASC' });
    expect(toggleSort({ by: 'EstimatedValue', order: 'ASC' }, 'StudentName')).toEqual({ by: 'StudentName', order: 'DESC' });
  });

  it('round-trips lead filters through the URL', () => {
    const params = new URLSearchParams('scope=team&priority=Hot&created=7&dup=1&open=1&sortBy=FullName&sortOrder=asc&group=owner');
    const cfg = leadConfigFromParams(params, true);
    expect(cfg.filters).toEqual({ myBranches: true, priorityTier: 'Hot', createdWithinDays: 7, possibleDuplicateOnly: true, openOnly: true });
    const patch = leadConfigToParamPatch(cfg);
    expect(patch).toMatchObject({ scope: 'team', priority: 'Hot', created: '7', dup: '1', open: '1', sortBy: 'FullName', sortOrder: 'asc', group: 'owner', page: null });
    const back = new URLSearchParams(Object.entries(patch).filter(([, v]) => v) as [string, string][]);
    expect(leadConfigFromParams(back, true)).toEqual(cfg);
  });

  it('defaults own-only users to "mine" and builds the A4 lead query', () => {
    expect(leadConfigFromParams(new URLSearchParams(''), false).filters).toEqual({ mine: true });
    const q = buildLeadListQuery({ scope: 'team', priority: 'Warm', created: '30', dup: '1', open: '1' });
    expect(q).toMatchObject({ myBranches: true, priorityTier: 'Warm', createdWithinDays: 30, possibleDuplicateOnly: true, openOnly: true });
    expect(q.mine).toBeUndefined();
    expect(buildLeadListQuery({ priority: 'Bogus', created: 'abc' })).not.toHaveProperty('priorityTier');
  });
});

describe('filter chips', () => {
  it('lists active filters in a fixed order with lookups', () => {
    const chips = opportunityFilterChips(
      { status: 'Open', mine: true, programId: 'pr1', intakeId: 'in1', overriddenOnly: true, minDaysInStage: 7 },
      { programName: () => 'Du học Hàn D4-1', intakeName: () => 'Kỳ 03/2027' },
      'List'
    );
    expect(chips.map((c) => c.label)).toEqual([
      'Trạng thái: Đang mở',
      'Của tôi',
      'Chương trình: Du học Hàn D4-1',
      'Kỳ: Kỳ 03/2027',
      'Vượt điều kiện',
      'Ở giai đoạn ≥ 7 ngày',
    ]);
    expect(opportunityFilterChips({ status: 'Open' }, {}, 'Kanban')).toEqual([]);
  });

  it('removing a parent filter removes dependent filters', () => {
    expect(removeOpportunityFilter({ programId: 'p', intakeId: 'i', mine: true }, 'programId')).toEqual({ mine: true });
    expect(removeOpportunityFilter({ businessUnitId: 'b', branchId: 'c', assignedToUserId: 'u' }, 'businessUnitId')).toEqual({});
  });
});

describe('board optimistic move / rollback', () => {
  it('moves a card, updates aggregates and leaves the snapshot untouched', () => {
    const before = board();
    const snapshot = JSON.stringify(before);
    const after = moveCardOnBoard(before, 'a', 'DOCS');
    expect(after).not.toBeNull();
    const [neu, docs] = after!.columns;
    expect(neu.cards.map((c) => c.id)).toEqual(['b']);
    expect(neu.count).toBe(1);
    expect(neu.totalValue).toBe(50_000_000);
    expect(neu.weightedValue).toBe(5_000_000);
    expect(docs.cards[0]).toMatchObject({ id: 'a', stageCode: 'DOCS', probabilityPercent: 50, daysInStage: 0 });
    expect(docs.count).toBe(1);
    expect(docs.weightedValue).toBe(50_000_000);
    expect(after!.weightedValue).toBe(55_000_000);
    // Hoàn tác = dùng lại bản trước: không bị sửa tại chỗ.
    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it('rejects same stage, legacy columns and unknown cards', () => {
    const b = board();
    expect(canDropOnColumn(b, 'a', 'NEW')).toBe('same-stage');
    expect(canDropOnColumn(b, 'a', 'NEGOTIATION')).toBe('legacy-target');
    expect(canDropOnColumn(b, 'zzz', 'DOCS')).toBe('not-found');
    expect(canDropOnColumn(b, 'a', 'NOPE')).toBe('missing-target');
    expect(moveCardOnBoard(b, 'a', 'NEGOTIATION')).toBeNull();
    expect(canDropOnColumn(b, 'a', 'WON')).toBeNull();
  });

  it('appends a "load more" slice without duplicates', () => {
    const b = { ...board(), columns: board().columns.map((c) => (c.stageCode === 'NEW' ? { ...c, hasMore: true } : c)) };
    const next = appendColumnSlice(b, 'NEW', { columns: [col({ stageCode: 'NEW', cards: [row({ id: 'b' }), row({ id: 'c' })], hasMore: false })] });
    expect(next.columns[0].cards.map((c) => c.id)).toEqual(['a', 'b', 'c']);
    expect(next.columns[0].hasMore).toBe(false);
  });
});

describe('group by', () => {
  it('derives group key/label with fallbacks', () => {
    expect(opportunityGroupOf(row(), 'assignedTo')).toEqual({ key: 'u1', label: 'Trần Thị Bình' });
    expect(opportunityGroupOf(row({ intakeId: null }), 'intake')).toEqual({ key: 'none', label: 'Chưa chọn kỳ' });
    expect(opportunityGroupOf(row(), 'stage')).toEqual({ key: 'p1:NEW', label: 'Mới' });
  });

  it('groups rows in order of appearance with empty group last and sums values', () => {
    const rows = [
      row({ id: '1', owningBranchId: null }),
      row({ id: '2', owningBranchId: 'hn', owningBranchName: 'Hà Nội' }),
      row({ id: '3', owningBranchId: 'hn', owningBranchName: 'Hà Nội', estimatedValue: 5 }),
    ];
    const groups = groupOpportunityRows(rows, 'branch');
    expect(groups.map((g) => [g.label, g.rows.length])).toEqual([
      ['Hà Nội', 2],
      ['Không gắn cơ sở', 1],
    ]);
    expect(groups[0].totalValue).toBe(100_000_005);
    expect(groupOpportunityRows(rows, null)).toHaveLength(1);
  });
});

describe('misc helpers', () => {
  it('resolves visible list columns', () => {
    expect(resolveVisibleColumns([], false)[0]).toBe('OpportunityCode');
    const all = resolveVisibleColumns(['StudentName', 'Stage', 'cf:GPA'], true);
    expect(all).toEqual(['OpportunityCode', 'StudentName', 'Pipeline', 'Stage']);
    expect(customFieldCodesOf(['A', 'cf:GPA', 'cf:TOPIK'])).toEqual(['GPA', 'TOPIK']);
  });

  it('picks pipeline, default view, visibilities, initials, merge selection', () => {
    const ps = [
      { id: 'a', code: 'A', name: 'A', scopeBusinessUnitId: 'x', isDefaultForScope: false },
      { id: 'b', code: 'B', name: 'B', scopeBusinessUnitId: 'x', isDefaultForScope: true },
    ];
    expect(pickBoardPipeline(ps, 'a')).toBe('a');
    expect(pickBoardPipeline(ps, 'gone')).toBe('b');
    expect(pickBoardPipeline([], null)).toBeNull();
    const v = (o: Partial<SavedViewDto>): SavedViewDto =>
      ({ id: 'x', workspaceKey: 'W', name: 'n', viewType: 'List', ownerUserId: 'u', visibility: 'Private', configJson: '{}', isDefault: false, isPinned: true, displayOrder: 0, isSystem: false, isOwner: false, canEdit: false, ...o }) as SavedViewDto;
    expect(pickDefaultView([v({ id: '1', isDefault: true }), v({ id: '2', isDefault: true, isOwner: true })])?.id).toBe('2');
    expect(allowedVisibilities(false, false)).toEqual(['Private']);
    expect(allowedVisibilities(true, true)).toEqual(['Private', 'Branch', 'BusinessUnit', 'Global']);
    expect(initialsOf('Trần Thị Bình')).toBe('TB');
    expect(initialsOf('')).toBe('?');
    expect([1, 2, 3, 4].map(isMergeSelectionValid)).toEqual([false, true, true, false]);
  });
});
