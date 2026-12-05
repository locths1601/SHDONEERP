import { describe, expect, it } from 'vitest';
import {
  addMember,
  breachRate,
  breachRateTone,
  buildPolicyMatrix,
  buildPolicyRequest,
  buildPoolRequest,
  buildViolationRows,
  defaultViolationRange,
  effectivePolicy,
  formatDurationShort,
  formatMinutesVi,
  formatWarnPercents,
  getLeadSlaStateMeta,
  moveMember,
  normalizePoolCode,
  parseUtcMs,
  parseWarnPercents,
  policyToTierForm,
  poolToForm,
  shouldShowSlaStrip,
  slaChipView,
  slaElapsedPercent,
  slaErrorMessage,
  slaProgressTone,
  slaSortKey,
  tierFormKey,
  validatePool,
  validateTierForm,
  violationTotals,
  EMPTY_POOL,
} from '../slaHelpers';
import { buildLeadListQuery, leadConfigFromParams, leadConfigToParamPatch, parseLeadViewConfig, sanitizeLeadFilters } from '../viewHelpers';
import { buildLeadQuery } from '../crmHelpers';
import type { CrmSlaPolicyDto } from '../slaTypes';

const NOW = Date.parse('2026-12-01T10:00:00Z');
const min = (n: number) => n * 60_000;
const iso = (ms: number) => new Date(ms).toISOString();

describe('time formatting', () => {
  it('parses backend UTC strings with or without zone suffix', () => {
    expect(parseUtcMs('2026-12-01T10:00:00')).toBe(NOW);
    expect(parseUtcMs('2026-12-01T10:00:00Z')).toBe(NOW);
    expect(parseUtcMs('2026-12-01T17:00:00+07:00')).toBe(NOW);
    expect(parseUtcMs(null)).toBeNull();
    expect(parseUtcMs('garbage')).toBeNull();
  });

  it('formats working minutes as giờ / phút', () => {
    expect(formatMinutesVi(15)).toBe('15 phút');
    expect(formatMinutesVi(120)).toBe('2 giờ');
    expect(formatMinutesVi(135)).toBe('2 giờ 15 phút');
    expect(formatMinutesVi(1440)).toBe('24 giờ');
    expect(formatMinutesVi(0)).toBe('0 phút');
    expect(formatMinutesVi(null)).toBe('—');
    expect(formatMinutesVi(-5)).toBe('—');
  });

  it('formats wall-clock countdowns compactly', () => {
    expect(formatDurationShort(min(45))).toBe('45m');
    expect(formatDurationShort(min(125))).toBe('2h 05m');
    expect(formatDurationShort(min(60 * 26))).toBe('1 ngày 2h');
    expect(formatDurationShort(min(60 * 48))).toBe('2 ngày');
    expect(formatDurationShort(-1000)).toBe('0m');
  });
});

describe('slaChipView (lead list countdown)', () => {
  it('shows a green countdown while plenty of time remains', () => {
    const v = slaChipView({ slaState: 'Running', assignedAtUtc: iso(NOW - min(60)), slaDeadlineUtc: iso(NOW + min(120)) }, NOW);
    expect(v).toMatchObject({ kind: 'running', tone: 'success', label: 'Còn 2h 00m' });
  });

  it('turns amber under 20% of the window left', () => {
    // 100-minute window, 15 minutes left = 15% (also under 30 min)
    const v = slaChipView({ slaState: 'Running', assignedAtUtc: iso(NOW - min(85)), slaDeadlineUtc: iso(NOW + min(15)) }, NOW);
    expect(v.kind).toBe('warning');
    expect(v.tone).toBe('warning');
    // 10-hour window, 1.5h left = 15% but more than 30 min → still amber by fraction
    expect(slaChipView({ slaState: 'Running', assignedAtUtc: iso(NOW - min(510)), slaDeadlineUtc: iso(NOW + min(90)) }, NOW).kind).toBe('warning');
  });

  it('turns amber under 30 minutes even without assignedAt', () => {
    expect(slaChipView({ slaState: 'Running', slaDeadlineUtc: iso(NOW + min(29)) }, NOW).kind).toBe('warning');
    expect(slaChipView({ slaState: 'Running', slaDeadlineUtc: iso(NOW + min(31)) }, NOW).kind).toBe('running');
  });

  it('is red "Quá hạn" when breached or when the deadline already passed', () => {
    expect(slaChipView({ slaState: 'Breached', slaDeadlineUtc: iso(NOW - min(5)) }, NOW)).toMatchObject({ kind: 'breached', tone: 'danger', label: 'Quá hạn' });
    expect(slaChipView({ slaState: 'Running', slaDeadlineUtc: iso(NOW - min(1)) }, NOW).kind).toBe('breached');
  });

  it('builds a sortable SLA key (deadline first, no-SLA last when ascending)', () => {
    const local = new Date(2026, 11, 1, 9, 5);
    expect(slaSortKey({ slaState: 'Running', slaDeadlineUtc: local.toISOString() })).toBe('2026-12-01 09:05');
    expect(slaSortKey({ slaState: null, slaDeadlineUtc: local.toISOString() })).toBe('Không áp dụng');
    const keys = ['Không áp dụng', '2026-12-02 08:00', '2026-12-01 17:30'].sort((a, b) => a.localeCompare(b, 'vi'));
    expect(keys).toEqual(['2026-12-01 17:30', '2026-12-02 08:00', 'Không áp dụng']);
  });

  it('renders a dash when the lead has no running SLA', () => {
    expect(slaChipView({ slaState: null, slaDeadlineUtc: iso(NOW + min(10)) }, NOW)).toMatchObject({ kind: 'none', label: '—', remainingMs: null });
    expect(slaChipView({ slaState: 'Running', slaDeadlineUtc: null }, NOW).kind).toBe('none');
  });
});

describe('lead SLA strip', () => {
  it('maps states to labels and tones', () => {
    expect(getLeadSlaStateMeta('Running').tone).toBe('info');
    expect(getLeadSlaStateMeta('Met').tone).toBe('success');
    expect(getLeadSlaStateMeta('Breached').tone).toBe('danger');
    expect(getLeadSlaStateMeta(undefined).label).toBe('Không áp dụng');
  });

  it('hides when state is None or there is no deadline', () => {
    expect(shouldShowSlaStrip({ state: 'None', slaDeadlineUtc: iso(NOW) })).toBe(false);
    expect(shouldShowSlaStrip({ state: 'Running', slaDeadlineUtc: null })).toBe(false);
    expect(shouldShowSlaStrip({ state: 'Met', slaDeadlineUtc: iso(NOW) })).toBe(true);
    expect(shouldShowSlaStrip(null)).toBe(false);
  });

  it('computes elapsed % of working time and the bar tone', () => {
    expect(slaElapsedPercent({ state: 'Running', remainingWorkingMinutes: 30, totalWorkingMinutes: 120 })).toBe(75);
    expect(slaElapsedPercent({ state: 'Running', remainingWorkingMinutes: -5, totalWorkingMinutes: 120 })).toBe(100);
    expect(slaElapsedPercent({ state: 'Breached', remainingWorkingMinutes: null, totalWorkingMinutes: 120 })).toBe(100);
    expect(slaElapsedPercent({ state: 'Met', remainingWorkingMinutes: null, totalWorkingMinutes: 120 })).toBeNull();
    expect(slaElapsedPercent({ state: 'Running', remainingWorkingMinutes: 10, totalWorkingMinutes: 0 })).toBeNull();
    expect(slaProgressTone('Running', 50)).toBe('info');
    expect(slaProgressTone('Running', 85)).toBe('warning');
    expect(slaProgressTone('Breached', 100)).toBe('danger');
  });
});

const pol = (p: Partial<CrmSlaPolicyDto> & Pick<CrmSlaPolicyDto, 'priorityTier'>): CrmSlaPolicyDto => ({
  id: 'x',
  businessUnitId: null,
  firstResponseMinutes: 15,
  warnAtPercents: '50,80',
  reclaimAfterMinutes: 120,
  isActive: true,
  rowVersion: 'AAA=',
  ...p,
});

describe('SLA policies', () => {
  it('validates warn percent lists', () => {
    expect(parseWarnPercents('50, 80')).toEqual([50, 80]);
    expect(parseWarnPercents('')).toEqual([]);
    expect(parseWarnPercents('80,50')).toBeNull();
    expect(parseWarnPercents('0,50')).toBeNull();
    expect(parseWarnPercents('50,abc')).toBeNull();
    expect(parseWarnPercents('100')).toBeNull();
    expect(formatWarnPercents('50,80')).toBe('50% · 80%');
    expect(formatWarnPercents('')).toBe('Không cảnh báo');
  });

  it('pivots policies by business unit with the system default first', () => {
    const m = buildPolicyMatrix([
      pol({ priorityTier: 'Hot', businessUnitId: 'bu-b', businessUnitName: 'Khối B', firstResponseMinutes: 10 }),
      pol({ priorityTier: 'Hot' }),
      pol({ priorityTier: 'Warm', firstResponseMinutes: 120 }),
      pol({ priorityTier: 'Cold', businessUnitId: 'bu-a', businessUnitName: 'Khối A', isActive: false, firstResponseMinutes: 999 }),
    ]);
    expect(m.map((r) => r.key)).toEqual(['default', 'bu-a', 'bu-b']);
    expect(m[0].isSystem).toBe(true);
    expect(m[2].tiers.Hot?.firstResponseMinutes).toBe(10);
    // ghi đè đang tắt → dùng mặc định; mức thiếu → mặc định trong code
    expect(effectivePolicy(m, 'bu-a', 'Cold').firstResponseMinutes).toBe(1440);
    expect(effectivePolicy(m, 'bu-b', 'Hot').firstResponseMinutes).toBe(10);
    expect(effectivePolicy(m, 'bu-b', 'Warm').firstResponseMinutes).toBe(120);
  });

  it('builds tier forms, detects changes and maps to the PUT body', () => {
    const def = pol({ priorityTier: 'Hot' });
    const f = policyToTierForm('Hot', undefined, def);
    expect(f).toMatchObject({ exists: false, id: null, rowVersion: null, firstResponseMinutes: '15', reclaimEnabled: true });
    const baseKey = tierFormKey(f);
    expect(tierFormKey({ ...f, warnAtPercents: '50, 80' })).toBe(baseKey);
    const changed = { ...f, firstResponseMinutes: '30', reclaimEnabled: false };
    expect(tierFormKey(changed)).not.toBe(baseKey);
    expect(validateTierForm(changed)).toEqual({});
    expect(validateTierForm({ ...f, firstResponseMinutes: '0', warnAtPercents: '90,10' })).toHaveProperty('firstResponseMinutes');
    expect(buildPolicyRequest('bu-1', changed)).toEqual({
      id: null,
      businessUnitId: 'bu-1',
      priorityTier: 'Hot',
      firstResponseMinutes: 30,
      warnAtPercents: '50,80',
      reclaimAfterMinutes: null,
      isActive: true,
      rowVersion: null,
    });
    const own = policyToTierForm('Hot', pol({ priorityTier: 'Hot', id: 'p1', businessUnitId: 'bu-1' }), def);
    expect(own).toMatchObject({ exists: true, id: 'p1', rowVersion: 'AAA=' });
  });
});

describe('assignment pools', () => {
  it('reorders and adds members without duplicates', () => {
    expect(moveMember(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveMember(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    const same = ['a', 'b'];
    expect(moveMember(same, 0, -1)).toBe(same);
    const list = addMember([], { userId: 'u1', fullName: 'An' });
    expect(list).toEqual([{ userId: 'u1', fullName: 'An', isActive: true, openLeadCount: 0 }]);
    expect(addMember(list, { userId: 'u1', fullName: 'An' })).toBe(list);
  });

  it('validates the pool form and builds the request in round-robin order', () => {
    expect(Object.keys(validatePool(EMPTY_POOL)).sort()).toEqual(['businessUnitId', 'code', 'members', 'name']);
    const f = {
      ...EMPTY_POOL,
      code: 'hcm-01',
      name: ' Nhóm HCM ',
      businessUnitId: 'bu',
      wipLimit: '1001',
      members: [
        { userId: 'u2', fullName: 'B', isActive: true },
        { userId: 'u1', fullName: 'A', isActive: false },
      ],
    };
    expect(validatePool(f)).toHaveProperty('wipLimit');
    expect(validatePool({ ...f, wipLimit: '50' })).toEqual({});
    expect(validatePool({ ...f, wipLimit: '50', isActive: false, members: [] })).toEqual({});
    expect(buildPoolRequest({ ...f, wipLimit: '50' }, 'p1', 'RV')).toEqual({
      id: 'p1',
      code: 'HCM-01',
      name: 'Nhóm HCM',
      businessUnitId: 'bu',
      branchId: null,
      programId: null,
      wipLimit: 50,
      isActive: true,
      members: [
        { userId: 'u2', isActive: true },
        { userId: 'u1', isActive: false },
      ],
      rowVersion: 'RV',
    });
    expect(normalizePoolCode('hcm du/hoc_1')).toBe('HCMDUHOC_1');
    expect(poolToForm({ code: 'X', name: 'Y', businessUnitId: 'bu', wipLimit: 5, isActive: true, members: [{ userId: 'u', isActive: true }] }).members[0]).toEqual({
      userId: 'u',
      fullName: undefined,
      isActive: true,
      openLeadCount: 0,
    });
  });
});

describe('violation report', () => {
  it('computes breach rate, tone and sorts worst first', () => {
    expect(breachRate({ assignedCount: 0, breachedCount: 0 })).toBeNull();
    expect(breachRate({ assignedCount: 3, breachedCount: 1 })).toBe(33.3);
    expect(breachRateTone(null)).toBe('neutral');
    expect(breachRateTone(2)).toBe('success');
    expect(breachRateTone(5)).toBe('warning');
    expect(breachRateTone(25)).toBe('danger');
    const rows = buildViolationRows([
      { userId: 'a', fullName: 'An', assignedCount: 10, breachedCount: 1, reclaimedCount: 0 },
      { userId: 'b', fullName: 'Bình', assignedCount: 4, breachedCount: 2, reclaimedCount: 1 },
      { userId: 'c', fullName: 'Chi', assignedCount: 0, breachedCount: 0, reclaimedCount: 0 },
    ]);
    expect(rows.map((r) => r.userId)).toEqual(['b', 'a', 'c']);
    expect(rows[0]).toMatchObject({ id: 'b', breachRate: 50 });
    expect(violationTotals(rows)).toEqual({ assigned: 14, breached: 3, reclaimed: 1, rate: 21.4 });
  });

  it('defaults to the last 7 days', () => {
    expect(defaultViolationRange(new Date(2026, 11, 1, 9))).toEqual({ fromDate: '2026-11-25', toDate: '2026-12-01' });
    expect(defaultViolationRange(new Date(2026, 0, 3))).toEqual({ fromDate: '2025-12-28', toDate: '2026-01-03' });
  });

  it('maps API error codes to Vietnamese messages', () => {
    expect(slaErrorMessage({ code: 'DUPLICATE_CODE', message: 'Mã nhóm X đã tồn tại.' })).toBe('Mã nhóm X đã tồn tại.');
    expect(slaErrorMessage({ code: 'CONCURRENCY_CONFLICT' })).toMatch(/người khác/);
    expect(slaErrorMessage({ code: 'VALIDATION_ERROR', message: 'Sai', details: [{ message: 'WIP 1..1000' }] })).toBe('WIP 1..1000');
    expect(slaErrorMessage(null, 'fallback')).toBe('fallback');
  });
});

describe('lead list SLA filters (URL ↔ query ↔ saved view)', () => {
  it('maps sla / reint URL params to the lead query', () => {
    expect(buildLeadListQuery({ sla: 'Breached', reint: '1' })).toMatchObject({ slaState: 'Breached', reinteractedOnly: true });
    const q = buildLeadListQuery({ sla: 'Bogus', reint: '0' });
    expect(q).not.toHaveProperty('slaState');
    expect(q).not.toHaveProperty('reinteractedOnly');
  });

  it('accepts SlaDeadline as a sort key', () => {
    expect(buildLeadQuery({ sortBy: 'SlaDeadline', sortOrder: 'asc' })).toMatchObject({ sortBy: 'SlaDeadline', sortOrder: 'asc' });
  });

  it('round-trips SLA filters and sort through saved view config', () => {
    const cfg = leadConfigFromParams(new URLSearchParams('sla=Running&reint=1&sortBy=SlaDeadline&sortOrder=asc'), true);
    expect(cfg.filters).toEqual({ slaState: 'Running', reinteractedOnly: true });
    expect(cfg.sort).toEqual({ by: 'SlaDeadline', order: 'ASC' });
    const patch = leadConfigToParamPatch(cfg);
    expect(patch).toMatchObject({ sla: 'Running', reint: '1', sortBy: 'SlaDeadline', sortOrder: 'asc' });
    const back = new URLSearchParams(Object.entries(patch).filter(([, v]) => v) as [string, string][]);
    expect(leadConfigFromParams(back, true)).toEqual(cfg);
    const stored = parseLeadViewConfig(JSON.stringify({ filters: { slaState: 'Breached', reinteractedOnly: 'true' } }));
    expect(stored.filters).toEqual({ slaState: 'Breached', reinteractedOnly: true });
    expect(sanitizeLeadFilters({ slaState: 'Met' })).toEqual({});
    expect(leadConfigToParamPatch(parseLeadViewConfig('{}'))).toMatchObject({ sla: null, reint: null });
  });
});
