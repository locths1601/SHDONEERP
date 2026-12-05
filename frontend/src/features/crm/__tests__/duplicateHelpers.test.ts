import { describe, expect, it } from 'vitest';
import {
  buildDuplicateCheckRequest,
  buildMergeRequest,
  deriveDuplicatePanelState,
  describeMaskedLead,
  DUPLICATE_OVERRIDE_HINT,
  formatMergeSummary,
  getMergeFieldValue,
  isLikelyEmail,
  mergeErrorMessage,
  mergeFieldDiffers,
  parseDuplicateLeadError,
  resolveMergeChoices,
  splitLeadDuplicateHints,
  summarizeMergeMoves,
  validateMergeReason,
} from '../duplicateHelpers';
import type { CrmDuplicateCheckResultDto, CrmDuplicateMatchDto, CrmLeadMergeCandidateDto } from '../duplicateTypes';

const match = (p: Partial<CrmDuplicateMatchDto>): CrmDuplicateMatchDto => ({
  leadId: 'L1',
  leadCode: 'LD-1',
  fullName: 'Nguyễn A',
  status: 'Contacted',
  businessUnitId: 'BU1',
  businessUnitName: 'Du học Hàn',
  assignedToName: 'Trần B',
  group: 'CrmLead',
  action: 'Block',
  ruleCodes: ['CRM_LEAD_PHONE_SAME_BU'],
  matchedFields: ['SĐT'],
  canView: true,
  ...p,
});

const result = (p: Partial<CrmDuplicateCheckResultDto>): CrmDuplicateCheckResultDto => ({
  sameBusinessUnitAction: 'Off',
  hasOtherBusinessUnitMatch: false,
  canOverrideBlock: false,
  matches: [],
  ...p,
});

describe('buildDuplicateCheckRequest', () => {
  it('returns null until a business unit and a plausible phone or valid email exist', () => {
    expect(buildDuplicateCheckRequest({ businessUnitId: '', phone: '0912345678' })).toBeNull();
    expect(buildDuplicateCheckRequest({ businessUnitId: 'BU1', phone: '0912', email: 'abc@' })).toBeNull();
  });

  it('sends only the parts that are valid, email lower-cased', () => {
    expect(buildDuplicateCheckRequest({ businessUnitId: 'BU1', phone: '0912 345 678', email: 'x' })).toEqual({
      context: 'CRM_LEAD_CREATE',
      businessUnitId: 'BU1',
      phoneNumber: '0912 345 678',
      email: null,
      excludeLeadId: null,
    });
    expect(buildDuplicateCheckRequest({ businessUnitId: 'BU1', phone: '09', email: ' A@Vidu.com ' })?.email).toBe('a@vidu.com');
  });

  it('recognises email shape', () => {
    expect(isLikelyEmail('a@b.vn')).toBe(true);
    expect(isLikelyEmail('a@b')).toBe(false);
    expect(isLikelyEmail(null)).toBe(false);
  });
});

describe('parseDuplicateLeadError', () => {
  it('ignores other errors', () => {
    expect(parseDuplicateLeadError({ code: 'VALIDATION_ERROR' })).toBeNull();
    expect(parseDuplicateLeadError(null)).toBeNull();
  });

  it('detects whether the server allows override from the message tail', () => {
    expect(parseDuplicateLeadError({ code: 'DUPLICATE_LEAD', message: `Đã có LD-1 (Trần B). ${DUPLICATE_OVERRIDE_HINT}` })?.canOverride).toBe(true);
    expect(parseDuplicateLeadError({ code: 'DUPLICATE_LEAD', message: 'Đã có LD-1 (Trần B).' })).toEqual({ message: 'Đã có LD-1 (Trần B).', canOverride: false });
  });
});

describe('deriveDuplicatePanelState', () => {
  it('is empty when there is no result', () => {
    const s = deriveDuplicatePanelState(undefined);
    expect(s.level).toBe('none');
    expect(s.submitBlocked).toBe(false);
    expect(s.requiresOverrideReason).toBe(false);
  });

  it('blocks submit when Block matches and the user may not override', () => {
    const s = deriveDuplicatePanelState(result({ sameBusinessUnitAction: 'Block', matches: [match({})] }));
    expect(s.level).toBe('block');
    expect(s.submitBlocked).toBe(true);
    expect(s.requiresOverrideReason).toBe(false);
  });

  it('requires a reason when Block matches and the user may override', () => {
    const s = deriveDuplicatePanelState(result({ sameBusinessUnitAction: 'Block', canOverrideBlock: true, matches: [match({})] }));
    expect(s.submitBlocked).toBe(false);
    expect(s.requiresOverrideReason).toBe(true);
  });

  it('separates warn and other-BU matches; neither blocks', () => {
    const s = deriveDuplicatePanelState(
      result({
        sameBusinessUnitAction: 'Warn',
        hasOtherBusinessUnitMatch: true,
        matches: [match({ action: 'Warn', matchedFields: ['Email'] }), match({ group: 'CrmLeadOtherBU', action: 'Warn', leadId: null, canView: false })],
      })
    );
    expect(s.level).toBe('warn');
    expect(s.warnMatches).toHaveLength(1);
    expect(s.otherBuMatches).toHaveLength(1);
    expect(s.submitBlocked).toBe(false);
    expect(deriveDuplicatePanelState(result({ matches: [match({ group: 'CrmLeadOtherBU', action: 'Warn' })] })).level).toBe('info');
  });

  it('uses a 409 on submit: override hint → reason required, otherwise blocked', () => {
    expect(deriveDuplicatePanelState(null, { message: 'x', canOverride: true })).toMatchObject({ level: 'block', requiresOverrideReason: true, submitBlocked: false });
    expect(deriveDuplicatePanelState(null, { message: 'x', canOverride: false })).toMatchObject({ level: 'block', requiresOverrideReason: false, submitBlocked: true });
  });

  it('masks leads the user may not see (AS-A-11)', () => {
    expect(describeMaskedLead({ businessUnitName: 'Du học Đức', assignedToName: 'Nguyễn C' })).toBe('Đã có ở khối Du học Đức – phụ trách Nguyễn C');
    expect(describeMaskedLead({})).toBe('Đã có ở khối khác – phụ trách chưa giao');
  });

  it('splits hints into visible and masked', () => {
    const { visible, masked } = splitLeadDuplicateHints([
      { leadId: 'A', canView: true, canMerge: true, kind: 'PossibleDuplicate', matchedFields: [] },
      { leadId: null, canView: false, canMerge: false, kind: 'SamePersonOtherBU', matchedFields: [] },
    ]);
    expect(visible.map((h) => h.leadId)).toEqual(['A']);
    expect(masked).toHaveLength(1);
  });
});

const lead = (p: Partial<CrmLeadMergeCandidateDto>): CrmLeadMergeCandidateDto => ({
  id: 'A',
  leadCode: 'LD-A',
  fullName: 'Nguyễn A',
  phone: '0912***678',
  isPhoneMasked: true,
  email: null,
  programId: null,
  programName: null,
  targetProgram: null,
  priorityTier: 'Warm',
  submitterRelation: 'Self',
  status: 'Contacted',
  assignedToName: 'Trần B',
  touchpointCount: 1,
  consultationLogCount: 2,
  opportunityCount: 0,
  openOpportunityCount: 0,
  createdAtUtc: '2026-11-01T00:00:00Z',
  lastInteractedAtUtc: null,
  ...p,
});

describe('merge helpers', () => {
  const a = lead({ id: 'A', leadCode: 'LD-A' });
  const b = lead({ id: 'B', leadCode: 'LD-B', email: 'b@vidu.com', programName: 'Du học Hàn', touchpointCount: 3, consultationLogCount: 1, opportunityCount: 1, priorityTier: 'Hot' });
  const c = lead({ id: 'C', leadCode: 'LD-C', targetProgram: 'Hàn hệ tiếng', touchpointCount: 2, consultationLogCount: 0 });

  it('formats field values with Vietnamese labels and empty as null', () => {
    expect(getMergeFieldValue(a, 'Email')).toBeNull();
    expect(getMergeFieldValue(b, 'PriorityTier')).toBe('Nóng');
    expect(getMergeFieldValue(a, 'SubmitterRelation')).toBe('Học sinh');
    expect(getMergeFieldValue(c, 'Program')).toBe('Hàn hệ tiếng (tự do)');
    expect(getMergeFieldValue(lead({ priorityTier: 'Unknown' }), 'PriorityTier')).toBe('Unknown');
  });

  it('detects differing rows', () => {
    expect(mergeFieldDiffers([a, b], 'FullName')).toBe(false);
    expect(mergeFieldDiffers([a, b], 'Email')).toBe(true);
  });

  it('resolves choices: user → server default (case-insensitive keys) → survivor, skipping empty cells', () => {
    const r = resolveMergeChoices([a, b], 'A', { fullName: 'B', Email: 'A' }, {});
    expect(r.FullName).toBe('B');
    // default points to an empty email → falls back to the lead that has one
    expect(r.Email).toBe('B');
    expect(r.Phone).toBe('A');
    expect(resolveMergeChoices([a, b], 'A', {}, { FullName: 'B' }).FullName).toBe('B');
    // a choice pointing to a lead no longer in the comparison is ignored
    expect(resolveMergeChoices([a, b], 'A', { FullName: 'Z' }, { Program: 'Z' }).Program).toBe('B');
  });

  it('keeps survivor when every cell is empty', () => {
    expect(resolveMergeChoices([a, c], 'C', {}, {}).Email).toBe('C');
  });

  it('builds the request with merged ids excluding the survivor', () => {
    const choices = resolveMergeChoices([a, b, c], 'B', {}, {});
    const req = buildMergeRequest(['A', 'B', 'C'], 'B', choices, '  trùng form web  ');
    expect(req.survivorId).toBe('B');
    expect(req.mergedIds).toEqual(['A', 'C']);
    expect(req.reason).toBe('trùng form web');
    expect(Object.keys(req.fieldChoices).sort()).toEqual(['Email', 'FullName', 'Phone', 'PriorityTier', 'Program', 'SubmitterRelation']);
  });

  it('summarises what moves to the survivor', () => {
    const s = summarizeMergeMoves([a, b, c], 'B');
    expect(s).toMatchObject({ touchpoints: 3, consultationLogs: 2, opportunities: 0, survivorCode: 'LD-B', mergedCodes: ['LD-A', 'LD-C'] });
    expect(formatMergeSummary(s)).toBe('Sẽ chuyển 3 touchpoint, 2 nhật ký tư vấn, 0 cơ hội sang LD-B. Các lead còn lại bị ẩn khỏi danh sách.');
  });

  it('validates the reason (≥ 5 chars)', () => {
    expect(validateMergeReason(' abc ')).not.toBeNull();
    expect(validateMergeReason('trùng')).toBeNull();
  });

  it('maps merge errors', () => {
    expect(mergeErrorMessage({ status: 403 })).toMatch(/không có quyền/);
    expect(mergeErrorMessage({ code: 'CONCURRENCY_CONFLICT', status: 409, message: 'x' })).toMatch(/Tải lại/);
    expect(mergeErrorMessage({ code: 'CRM_MERGE_DIFFERENT_BU' })).toMatch(/khối kinh doanh khác/);
    expect(mergeErrorMessage({ code: 'CRM_MERGE_CONVERTED_NOT_SURVIVOR', message: 'Server msg' })).toBe('Server msg');
    expect(mergeErrorMessage({})).toBe('Không hợp nhất được lead.');
  });
});
