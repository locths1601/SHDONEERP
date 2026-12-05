import { describe, expect, it } from 'vitest';
import {
  buildChecklistTemplateRequest,
  buildFieldValues,
  buildOpportunityUpdate,
  buildTransitionRequest,
  checklistKey,
  coerceFieldValue,
  computePopupReadiness,
  decideStageClick,
  emptyTemplateItem,
  gateFailuresFromError,
  groupRequirementResults,
  inferFieldInputType,
  isChecklistSatisfied,
  moveItem,
  orderPathStages,
  parseSampleValues,
  resolveRequirements,
  validateChecklistTemplate,
  type PopupInputState,
} from '../opportunityHelpers';
import type { CrmGateRequirementResultDto, CrmOpportunityChecklistItemDto, CrmOpportunityDto, CrmStageGatePreviewDto } from '../opportunityTypes';

const T1 = '11111111-1111-1111-1111-111111111111';

const req = (p: Partial<CrmGateRequirementResultDto>): CrmGateRequirementResultDto => ({
  stageCode: 'QUOTE',
  kind: 'Entry',
  requirementType: 'RequiredField',
  status: 'Fail',
  isBlocking: true,
  message: '',
  ...p,
});

const item = (p: Partial<CrmOpportunityChecklistItemDto>): CrmOpportunityChecklistItemDto => ({
  templateId: T1,
  templateCode: 'DOCS',
  templateName: 'Hồ sơ',
  itemCode: 'A',
  label: 'A',
  evidenceType: 'Manual',
  isMandatory: true,
  allowWaive: false,
  status: 'Pending',
  ...p,
});

const preview = (p: Partial<CrmStageGatePreviewDto> = {}): CrmStageGatePreviewDto => ({
  fromStageCode: 'ELIGIBILITY',
  toStageCode: 'QUOTE',
  toStageName: 'Báo giá',
  toCategory: 'Open',
  isTransitionAllowed: true,
  requiresComment: false,
  requiresLostReason: false,
  popupFieldCodes: [],
  requirements: [],
  canMove: true,
  canOverride: false,
  ...p,
});

const state = (p: Partial<PopupInputState> = {}): PopupInputState => ({
  checklistDrafts: {},
  lostReasonId: '',
  comment: '',
  overrideEnabled: false,
  overrideReason: '',
  ...p,
});

describe('orderPathStages', () => {
  it('puts open stages by order, then Won, then Lost', () => {
    const out = orderPathStages([
      { stageCode: 'LOST', category: 'Lost', displayOrder: 2 },
      { stageCode: 'WON', category: 'Won', displayOrder: 1 },
      { stageCode: 'B', category: 'Open', displayOrder: 5 },
      { stageCode: 'A', category: 'OnHold', displayOrder: 3 },
    ]);
    expect(out.map((s) => s.stageCode)).toEqual(['A', 'B', 'WON', 'LOST']);
  });
});

describe('inferFieldInputType', () => {
  it('prefers server hint, then static map, then Text', () => {
    expect(inferFieldInputType('GPA_THPT', 'Number')).toBe('Number');
    expect(inferFieldInputType('IntakeId', null)).toBe('Intake');
    expect(inferFieldInputType('ExpectedClosingDate')).toBe('Date');
    expect(inferFieldInputType('X', 'Weird')).toBe('Text');
  });
});

describe('checklist resolution', () => {
  const checklist = [item({ itemCode: 'A' }), item({ itemCode: 'B', allowWaive: true }), item({ itemCode: 'C', isMandatory: false })];

  it('is satisfied only when every mandatory item is Done or validly Waived', () => {
    expect(isChecklistSatisfied(checklist, T1)).toBe(false);
    const drafts = { [checklistKey(T1, 'A')]: { status: 'Done' as const }, [checklistKey(T1, 'B')]: { status: 'Waived' as const, waiveReason: '' } };
    expect(isChecklistSatisfied(checklist, T1, drafts)).toBe(false); // waive without reason does not count
    drafts[checklistKey(T1, 'B')].waiveReason = 'Đã nộp bản gốc';
    expect(isChecklistSatisfied(checklist, T1, drafts)).toBe(true);
  });

  it('does not count waive on items that disallow it and matches template id case-insensitively', () => {
    const drafts = { [checklistKey(T1, 'A')]: { status: 'Waived' as const, waiveReason: 'x' }, [checklistKey(T1, 'B')]: { status: 'Done' as const } };
    expect(isChecklistSatisfied(checklist, T1.toUpperCase(), drafts)).toBe(false);
  });

  it('returns false for unknown template (cannot conclude locally)', () => {
    expect(isChecklistSatisfied(checklist, 'other')).toBe(false);
  });

  it('resolveRequirements flips a failing Checklist requirement when drafts satisfy it', () => {
    const drafts = { [checklistKey(T1, 'A')]: { status: 'Done' as const }, [checklistKey(T1, 'B')]: { status: 'Done' as const } };
    const [r] = resolveRequirements([req({ requirementType: 'Checklist', checklistTemplateId: T1 })], checklist, drafts);
    expect(r.effectiveStatus).toBe('Pass');
    expect(r.resolvedLocally).toBe(true);
  });
});

describe('groupRequirementResults', () => {
  it('groups blocking → warning → pass → skipped, sorted by type and Exit first', () => {
    const effective = resolveRequirements([
      req({ requirementType: 'IntakeOpen', status: 'Pass' }),
      req({ requirementType: 'RequiredActivity', isBlocking: false }),
      req({ requirementType: 'Checklist', kind: 'Entry', checklistTemplateId: T1 }),
      req({ requirementType: 'RequiredField', kind: 'Entry', fieldCode: 'GPA' }),
      req({ requirementType: 'RequiredField', kind: 'Exit', fieldCode: 'YEAR' }),
      req({ requirementType: 'ConsentGranted', status: 'Skipped' }),
    ]);
    const groups = groupRequirementResults(effective);
    expect(groups.map((g) => g.key)).toEqual(['blocking', 'warning', 'pass', 'skipped']);
    expect(groups[0].items.map((r) => r.fieldCode ?? r.requirementType)).toEqual(['YEAR', 'GPA', 'Checklist']);
  });

  it('drops empty groups', () => {
    expect(groupRequirementResults(resolveRequirements([req({ status: 'Pass' })])).map((g) => g.key)).toEqual(['pass']);
  });
});

describe('decideStageClick', () => {
  it('direct when nothing blocks and no input is needed', () => {
    expect(decideStageClick(preview({ requirements: [req({ status: 'Fail', isBlocking: false })] }))).toBe('direct');
  });
  it('popup for blocking failure, comment, lost reason, Lost target or popup fields', () => {
    expect(decideStageClick(preview({ requirements: [req({})] }))).toBe('popup');
    expect(decideStageClick(preview({ requiresComment: true }))).toBe('popup');
    expect(decideStageClick(preview({ toCategory: 'Lost' }))).toBe('popup');
    expect(decideStageClick(preview({ popupFieldCodes: ['GPA'] }))).toBe('popup');
  });
  it('not-allowed / forbidden take precedence', () => {
    expect(decideStageClick(preview({ isTransitionAllowed: false, requirements: [req({})] }))).toBe('not-allowed');
    expect(decideStageClick(preview({ canMove: false }))).toBe('forbidden');
  });
});

describe('computePopupReadiness', () => {
  it('blocks while a blocking requirement fails and override is not chosen', () => {
    const r = computePopupReadiness(preview({ requirements: [req({ fieldCode: 'GPA' })] }), [], state());
    expect(r.canSubmit).toBe(false);
    expect(r.remainingBlocking).toHaveLength(1);
    expect(r.useOverride).toBe(false);
  });

  it('allows override only with permission and a reason of at least 20 chars', () => {
    const p = preview({ requirements: [req({})], canOverride: true });
    expect(computePopupReadiness(p, [], state({ overrideEnabled: true, overrideReason: 'quá ngắn' })).canSubmit).toBe(false);
    const ok = computePopupReadiness(p, [], state({ overrideEnabled: true, overrideReason: 'Phụ huynh cam kết bổ sung tuần sau' }));
    expect(ok.canSubmit).toBe(true);
    expect(ok.useOverride).toBe(true);
    // không có quyền → bật override không có tác dụng
    const noPerm = computePopupReadiness({ ...p, canOverride: false }, [], state({ overrideEnabled: true, overrideReason: 'x'.repeat(30) }));
    expect(noPerm.canSubmit).toBe(false);
    expect(noPerm.useOverride).toBe(false);
  });

  it('does not use override when nothing blocks', () => {
    const r = computePopupReadiness(preview({ canOverride: true }), [], state({ overrideEnabled: true, overrideReason: '' }));
    expect(r.useOverride).toBe(false);
    expect(r.canSubmit).toBe(true);
  });

  it('PartyRealization is blocking and never overridable', () => {
    const p = preview({ canOverride: true, requirements: [req({ requirementType: 'PartyRealization' })] });
    const r = computePopupReadiness(p, [], state({ overrideEnabled: true, overrideReason: 'x'.repeat(30) }));
    expect(r.overrideAllowed).toBe(false);
    expect(r.useOverride).toBe(false);
    expect(r.canSubmit).toBe(false);
    expect(r.partyRealizationBlocking).toHaveLength(1);
    expect(r.blockedReason).toMatch(/Tạo hồ sơ khách hàng/);
    // Lẫn với điều kiện vượt được → vẫn không vượt được vì PartyRealization còn chặn.
    const mixed = computePopupReadiness(
      { ...p, requirements: [req({ requirementType: 'PartyRealization' }), req({ fieldCode: 'GPA' })] },
      [],
      state({ overrideEnabled: true, overrideReason: 'x'.repeat(30) })
    );
    expect(mixed.overrideAllowed).toBe(false);
    expect(mixed.canSubmit).toBe(false);
    // Không còn PartyRealization → vượt như bình thường.
    expect(computePopupReadiness({ ...p, requirements: [req({ fieldCode: 'GPA' })] }, [], state()).overrideAllowed).toBe(true);
  });

  it('Lost target requires lost reason and comment', () => {
    const p = preview({ toCategory: 'Lost' });
    const r = computePopupReadiness(p, [], state());
    expect(r.needsLostReason && r.needsComment).toBe(true);
    expect(r.errors.lostReason).toBeTruthy();
    expect(r.errors.comment).toBeTruthy();
    expect(r.canSubmit).toBe(false);
    expect(computePopupReadiness(p, [], state({ lostReasonId: 'lr', comment: 'Chọn trung tâm khác' })).canSubmit).toBe(true);
  });

  it('checklist drafts clear a blocking Checklist requirement; waive without reason blocks', () => {
    const p = preview({ requirements: [req({ requirementType: 'Checklist', checklistTemplateId: T1 })] });
    const checklist = [item({ itemCode: 'A', allowWaive: true })];
    expect(computePopupReadiness(p, checklist, state({ checklistDrafts: { [checklistKey(T1, 'A')]: { status: 'Done' } } })).canSubmit).toBe(true);
    const waived = computePopupReadiness(p, checklist, state({ checklistDrafts: { [checklistKey(T1, 'A')]: { status: 'Waived', waiveReason: ' ' } } }));
    expect(waived.canSubmit).toBe(false);
    expect(waived.errors.waive).toEqual([checklistKey(T1, 'A')]);
  });

  it('reports not-allowed and forbidden', () => {
    expect(computePopupReadiness(preview({ isTransitionAllowed: false }), [], state()).blockedReason).toMatch(/không cho phép/);
    expect(computePopupReadiness(preview({ canMove: false }), [], state()).canSubmit).toBe(false);
  });
});

describe('field values & transition payload', () => {
  it('coerces by input type and omits blanks', () => {
    expect(coerceFieldValue('7,8', 'Number')).toBe(7.8);
    expect(coerceFieldValue('15000000', 'Number')).toBe(15000000);
    expect(coerceFieldValue('2027-03-01T00:00:00', 'Date')).toBe('2027-03-01');
    expect(coerceFieldValue('  ', 'Text')).toBeUndefined();
    expect(buildFieldValues({ GPA_THPT: '7.8', NOTE: '', IntakeId: 'abc' }, { GPA_THPT: 'Number' })).toEqual({ GPA_THPT: 7.8, IntakeId: 'abc' });
  });

  it('builds transition request with checklist updates, lost reason and override', () => {
    const body = buildTransitionRequest({
      toStageCode: 'LOST',
      rowVersion: 'rv1',
      fieldValues: { GPA: 7 },
      checklistDrafts: { [checklistKey(T1, 'A')]: { status: 'Done', waiveReason: 'ignored' }, [checklistKey(T1, 'B')]: { status: 'Waived', waiveReason: ' Bản gốc ' } },
      needsLostReason: true,
      lostReasonId: 'lr1',
      comment: '  Chọn trung tâm khác ',
      overrideReason: null,
    });
    expect(body).toEqual({
      toStageCode: 'LOST',
      rowVersion: 'rv1',
      fieldValues: { GPA: 7 },
      checklistUpdates: [
        { templateId: T1, itemCode: 'A', status: 'Done', waiveReason: null },
        { templateId: T1, itemCode: 'B', status: 'Waived', waiveReason: 'Bản gốc' },
      ],
      lostReasonId: 'lr1',
      comment: 'Chọn trung tâm khác',
      gateOverride: null,
    });
  });

  it('drops lost reason when not needed and sends override reason trimmed', () => {
    const body = buildTransitionRequest({
      toStageCode: 'QUOTE',
      fieldValues: {},
      checklistDrafts: {},
      needsLostReason: false,
      lostReasonId: 'stale',
      overrideReason: '  Trưởng nhóm duyệt ngoại lệ hồ sơ  ',
    });
    expect(body.lostReasonId).toBeNull();
    expect(body.rowVersion).toBeNull();
    expect(body.gateOverride).toEqual({ reason: 'Trưởng nhóm duyệt ngoại lệ hồ sơ' });
  });
});

describe('gateFailuresFromError', () => {
  it('maps CRM_STAGE_GATE_FAILED details only', () => {
    expect(gateFailuresFromError({ code: 'CRM_STAGE_GATE_FAILED', details: [{ field: 'GPA_THPT', message: 'Thiếu GPA' }, { field: 'x' }] })).toEqual([
      { field: 'GPA_THPT', message: 'Thiếu GPA' },
    ]);
    expect(gateFailuresFromError({ code: 'VALIDATION_ERROR', details: [{ field: 'a', message: 'b' }] })).toEqual([]);
  });
});

describe('buildOpportunityUpdate', () => {
  const opp = {
    estimatedValue: 100,
    expectedClosingDate: '2027-01-15T00:00:00',
    intakeId: 'i1',
    owningBranchId: null,
    brandCode: 'SHD',
    probabilityPercent: 40,
    stageCode: 'QUOTE',
    rowVersion: 'rv',
    stages: [{ stageCode: 'QUOTE', name: 'Q', category: 'Open', defaultProbability: 40, displayOrder: 1, keyFieldCodes: [], isCurrent: true }],
  } as unknown as CrmOpportunityDto;

  it('changes one static field and keeps others; no probability override when equal to default', () => {
    expect(buildOpportunityUpdate(opp, 'EstimatedValue', '250')).toEqual({
      intakeId: 'i1',
      estimatedValue: 250,
      expectedClosingDate: '2027-01-15',
      owningBranchId: null,
      brandCode: 'SHD',
      probabilityOverride: null,
      customFields: {},
      rowVersion: 'rv',
    });
  });

  it('keeps manual probability and routes custom fields', () => {
    const r = buildOpportunityUpdate({ ...opp, probabilityPercent: 55 }, 'GPA_THPT', ' 8.1 ');
    expect(r.probabilityOverride).toBe(55);
    expect(r.customFields).toEqual({ GPA_THPT: '8.1' });
    expect(buildOpportunityUpdate(opp, 'IntakeId', '').intakeId).toBeNull();
  });
});

describe('checklist template editor', () => {
  it('creates unique item codes and reorders with renumbering', () => {
    const a = emptyTemplateItem([]);
    const b = emptyTemplateItem([a]);
    expect([a.itemCode, b.itemCode]).toEqual(['ITEM_1', 'ITEM_2']);
    const moved = moveItem([{ ...a, label: 'a' }, { ...b, label: 'b' }], 1, 0);
    expect(moved.map((i) => [i.label, i.displayOrder])).toEqual([
      ['b', 1],
      ['a', 2],
    ]);
  });

  it('validates code, name, items, duplicates and evidence params', () => {
    const errors = validateChecklistTemplate({
      code: 'x',
      name: ' ',
      items: [
        { ...emptyTemplateItem([]), itemCode: 'CCCD', label: 'CCCD', evidenceType: 'Document' },
        { ...emptyTemplateItem([]), itemCode: 'CCCD', label: '', evidenceType: 'Field' },
      ],
    });
    expect(Object.keys(errors).sort()).toEqual(['code', 'items.0.documentCode', 'items.1.fieldCode', 'items.1.itemCode', 'items.1.label', 'name']);
    expect(validateChecklistTemplate({ code: 'DOCS_KR', name: 'Hồ sơ', items: [] }).items).toBeTruthy();
  });

  it('builds save request clearing irrelevant params', () => {
    const r = buildChecklistTemplateRequest(
      { code: ' DOCS ', name: ' Hồ sơ ', programId: '', items: [{ ...emptyTemplateItem([]), label: ' Học bạ ', evidenceType: 'Manual', documentCode: 'HB', fieldCode: 'X', displayOrder: 9 }] },
      'rv'
    );
    expect(r).toEqual({
      code: 'DOCS',
      name: 'Hồ sơ',
      programId: null,
      rowVersion: 'rv',
      items: [{ itemCode: 'ITEM_1', label: 'Học bạ', evidenceType: 'Manual', documentCode: null, fieldCode: null, isMandatory: true, allowWaive: false, displayOrder: 1 }],
    });
  });
});

describe('parseSampleValues', () => {
  it('parses typed values, skips blank keys, later rows win', () => {
    expect(
      parseSampleValues([
        { key: 'GPA', value: '7.5' },
        { key: ' ', value: 'x' },
        { key: 'OK', value: 'TRUE' },
        { key: 'NOTE', value: 'abc' },
        { key: 'NOTE', value: '' },
      ])
    ).toEqual({ GPA: 7.5, OK: true, NOTE: null });
  });
});
