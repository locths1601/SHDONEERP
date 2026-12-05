import { describe, expect, it } from 'vitest';
import {
  addKeyField,
  applyCategory,
  buildSaveRequest,
  changeStageCategory,
  createStage,
  estimateCompiledTransitions,
  getMatrixRows,
  groupDiffLines,
  isDraftDirty,
  issuesFromApiError,
  normalizeCode,
  pipelineTargetVersionId,
  quickCheckPipeline,
  removeStage,
  renameStageCode,
  reorderStages,
  requirementParamError,
  sanitizeRequirement,
  seedLinearTransitions,
  setInitialStage,
  setRowTransitions,
  toggleTransition,
  upsertRequirement,
  emptyRequirement,
  type PipelineDraft,
} from '../pipelineHelpers';
import type { CrmPipelineStageDto, CrmStageCategory } from '../types';

const st = (code: string, category: CrmStageCategory, displayOrder: number, extra: Partial<CrmPipelineStageDto> = {}): CrmPipelineStageDto => ({
  stageCode: code,
  name: code,
  nameEn: null,
  displayOrder,
  category,
  defaultProbability: category === 'Won' ? 100 : category === 'Lost' ? 0 : 10,
  colorToken: null,
  guidanceMarkdown: null,
  keyFieldCodes: [],
  rottingDays: null,
  isInitial: false,
  ...extra,
});

const baseStages = () => [st('SURVEY', 'Open', 1, { isInitial: true }), st('QUOTE', 'Open', 2), st('WON', 'Won', 3), st('LOST', 'Lost', 4)];

const draft = (over: Partial<PipelineDraft> = {}): PipelineDraft => ({
  transitionMode: 'Free',
  stages: baseStages(),
  requirements: [],
  transitions: [],
  ...over,
});

describe('stage ordering', () => {
  it('reorders by drag and renumbers displayOrder 1..n', () => {
    const r = reorderStages(baseStages(), 'QUOTE', 'SURVEY');
    expect(r.map((s) => s.stageCode)).toEqual(['QUOTE', 'SURVEY', 'WON', 'LOST']);
    expect(r.map((s) => s.displayOrder)).toEqual([1, 2, 3, 4]);
  });

  it('keeps Won then Lost at the bottom even when dragged upwards', () => {
    const r = reorderStages(baseStages(), 'LOST', 'SURVEY');
    expect(r.map((s) => s.stageCode)).toEqual(['SURVEY', 'QUOTE', 'WON', 'LOST']);
  });

  it('inserts new stages above the terminal group with a unique code', () => {
    const r = createStage(baseStages());
    expect(r.map((s) => s.stageCode)).toEqual(['SURVEY', 'QUOTE', 'STAGE_1', 'WON', 'LOST']);
    expect(createStage(r).find((s) => s.stageCode === 'STAGE_2')).toBeDefined();
    expect(r.find((s) => s.stageCode === 'STAGE_1')?.isInitial).toBe(false);
  });
});

describe('category defaults', () => {
  it('locks probability to 100 / 0 for Won / Lost and clears initial', () => {
    const s = st('X', 'Open', 1, { defaultProbability: 40, isInitial: true });
    expect(applyCategory(s, 'Won')).toMatchObject({ defaultProbability: 100, isInitial: false });
    expect(applyCategory(s, 'Lost')).toMatchObject({ defaultProbability: 0, isInitial: false });
  });

  it('keeps probability between open categories and resets when leaving terminal', () => {
    expect(applyCategory(st('X', 'Open', 1, { defaultProbability: 40 }), 'OnHold').defaultProbability).toBe(40);
    expect(applyCategory(st('X', 'Won', 1), 'Open').defaultProbability).toBe(10);
  });

  it('moves a stage turned Won to the terminal group, drops its outgoing transitions and re-assigns initial', () => {
    const d = draft({ transitionMode: 'Strict', transitions: toggleTransition([], baseStages(), 'SURVEY', 'QUOTE') });
    const r = changeStageCategory(d, 'SURVEY', 'Won');
    expect(r.stages.map((s) => s.stageCode)).toEqual(['QUOTE', 'SURVEY', 'WON', 'LOST']);
    expect(r.transitions).toEqual([]);
    expect(r.stages.find((s) => s.isInitial)?.stageCode).toBe('QUOTE');
  });

  it('allows only one non-terminal initial stage', () => {
    const r = setInitialStage(baseStages(), 'QUOTE');
    expect(r.filter((s) => s.isInitial).map((s) => s.stageCode)).toEqual(['QUOTE']);
    expect(setInitialStage(baseStages(), 'WON')).toEqual(baseStages());
  });
});

describe('strict matrix', () => {
  it('rows are non-terminal stages only', () => {
    expect(getMatrixRows(baseStages()).map((s) => s.stageCode)).toEqual(['SURVEY', 'QUOTE']);
  });

  it('toggles a transition on and off; ignores self, terminal-from and implicit → Lost', () => {
    const stages = baseStages();
    const on = toggleTransition([], stages, 'SURVEY', 'QUOTE');
    expect(on).toHaveLength(1);
    expect(toggleTransition(on, stages, 'SURVEY', 'QUOTE')).toHaveLength(0);
    expect(toggleTransition([], stages, 'SURVEY', 'SURVEY')).toHaveLength(0);
    expect(toggleTransition([], stages, 'WON', 'SURVEY')).toHaveLength(0);
    expect(toggleTransition([], stages, 'SURVEY', 'LOST')).toHaveLength(0);
  });

  it('sets a whole row excluding self and Lost targets', () => {
    const r = setRowTransitions([], baseStages(), 'SURVEY', true);
    expect(r.map((t) => t.toStageCode).sort()).toEqual(['QUOTE', 'WON']);
    expect(setRowTransitions(r, baseStages(), 'SURVEY', false)).toHaveLength(0);
  });

  it('seeds a linear chain ending in Won when switching to Strict', () => {
    const seeded = seedLinearTransitions(baseStages());
    expect(seeded.map((t) => `${t.fromStageCode}>${t.toStageCode}`)).toEqual(['SURVEY>QUOTE', 'QUOTE>WON']);
    expect(quickCheckPipeline(draft({ transitionMode: 'Strict', transitions: seeded })).filter((i) => i.code === 'UNREACHABLE_STAGE')).toEqual([]);
  });

  it('estimates compiled transitions per §6.2', () => {
    // Free: 2 open → 2×1 + 2×1 won + 2×1 lost = 6
    expect(estimateCompiledTransitions(draft())).toBe(6);
    const strict = draft({ transitionMode: 'Strict', transitions: toggleTransition([], baseStages(), 'SURVEY', 'QUOTE') });
    // 1 explicit + 2 implicit LOSE_*
    expect(estimateCompiledTransitions(strict)).toBe(3);
  });
});

describe('rename / remove stage', () => {
  it('cascades a code rename into requirements and transitions and rejects collisions', () => {
    const d = draft({
      requirements: [emptyRequirement('QUOTE', 'IntakeOpen')],
      transitions: toggleTransition([], baseStages(), 'SURVEY', 'QUOTE'),
    });
    const r = renameStageCode(d, 'QUOTE', 'PRICING');
    expect(r?.requirements[0].stageCode).toBe('PRICING');
    expect(r?.transitions[0].toStageCode).toBe('PRICING');
    expect(renameStageCode(d, 'QUOTE', 'SURVEY')).toBeNull();
  });

  it('removes related rows and moves the initial flag', () => {
    const d = draft({ requirements: [emptyRequirement('SURVEY', 'IntakeOpen')], transitions: toggleTransition([], baseStages(), 'SURVEY', 'QUOTE') });
    const r = removeStage(d, 'SURVEY');
    expect(r.stages.map((s) => s.stageCode)).toEqual(['QUOTE', 'WON', 'LOST']);
    expect(r.stages[0].isInitial).toBe(true);
    expect(r.requirements).toHaveLength(0);
    expect(r.transitions).toHaveLength(0);
  });
});

describe('requirements', () => {
  it('validates type-specific params', () => {
    expect(requirementParamError(emptyRequirement('S', 'RequiredField'))).toMatch(/trường/);
    expect(requirementParamError({ ...emptyRequirement('S', 'Checklist'), checklistTemplateId: 'abc' })).toMatch(/GUID/);
    expect(requirementParamError({ ...emptyRequirement('S', 'Checklist'), checklistTemplateId: '3f2504e0-4f89-11d3-9a0c-0305e82c3301' })).toBeNull();
    expect(requirementParamError(emptyRequirement('S', 'RequiredActivity'))).toBeNull();
    expect(requirementParamError({ ...emptyRequirement('S', 'RequiredActivity'), minCount: 0 })).toMatch(/1 đến 99/);
    expect(requirementParamError(emptyRequirement('S', 'IntakeOpen'))).toBeNull();
  });

  it('drops params that do not belong to the type and renumbers per stage/kind', () => {
    const dirty = { ...emptyRequirement('S', 'IntakeOpen'), fieldCode: 'Email', participantRole: 'Payer' };
    expect(sanitizeRequirement(dirty)).toMatchObject({ fieldCode: null, participantRole: null });
    let list = upsertRequirement([], { ...emptyRequirement('S', 'RequiredField'), fieldCode: ' Email ' });
    list = upsertRequirement(list, emptyRequirement('S', 'IntakeOpen'));
    list = upsertRequirement(list, emptyRequirement('S', 'IntakeOpen', 'Exit'));
    expect(list.map((r) => r.displayOrder)).toEqual([1, 2, 1]);
    expect(list[0].fieldCode).toBe('Email');
  });

  it('caps key fields at 5 and ignores duplicates', () => {
    let k: string[] = [];
    ['EstimatedValue', 'estimatedvalue', 'IntakeId', 'ProgramId', 'Email', 'FullName', 'BrandCode'].forEach((f) => (k = addKeyField(k, f)));
    expect(k).toEqual(['EstimatedValue', 'IntakeId', 'ProgramId', 'Email', 'FullName']);
  });
});

describe('quickCheckPipeline', () => {
  it('passes a minimal valid pipeline', () => {
    expect(quickCheckPipeline(draft()).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('flags missing Lost / initial / bad codes per stage', () => {
    const issues = quickCheckPipeline(draft({ stages: [st('a b', 'Open', 1), st('WON', 'Won', 2)] }));
    const codes = issues.map((i) => i.code);
    expect(codes).toContain('NO_LOST_STAGE');
    expect(codes).toContain('NO_INITIAL_STAGE');
    expect(issues.find((i) => i.code === 'INVALID_STAGE_CODE')?.stageCode).toBe('a b');
  });

  it('warns on unreachable stages in Strict mode', () => {
    const issues = quickCheckPipeline(draft({ transitionMode: 'Strict', transitions: [] }));
    expect(issues.some((i) => i.code === 'UNREACHABLE_STAGE' && i.stageCode === 'QUOTE')).toBe(true);
    expect(issues.some((i) => i.code === 'NO_OUTGOING' && i.severity === 'warning')).toBe(true);
  });
});

describe('payload & dirty', () => {
  it('omits the matrix in Free mode and prunes invalid pairs in Strict', () => {
    const tx = [{ fromStageCode: 'WON', toStageCode: 'SURVEY', actionCode: null, requiresComment: false, requiresLostReason: false, popupFieldCodes: [] }];
    expect(buildSaveRequest(draft({ transitions: tx })).transitions).toEqual([]);
    expect(buildSaveRequest(draft({ transitionMode: 'Strict', transitions: tx })).transitions).toEqual([]);
  });

  it('detects dirty state independent of rowVersion', () => {
    const a = draft();
    expect(isDraftDirty(a, draft())).toBe(false);
    expect(isDraftDirty({ ...a, stages: reorderStages(a.stages, 'QUOTE', 'SURVEY') }, a)).toBe(true);
  });
});

describe('misc', () => {
  it('normalises codes to A-Z0-9_', () => {
    expect(normalizeCode('Du học Hàn-Quốc')).toBe('DU_HOC_HAN_QUOC');
  });

  it('maps CRM_PIPELINE_INVALID details to stage issues', () => {
    const issues = issuesFromApiError({ code: 'CRM_PIPELINE_INVALID', details: [{ field: 'QUOTE', message: 'x' }, { field: '', message: 'y' }] });
    expect(issues.map((i) => i.stageCode)).toEqual(['QUOTE', null]);
    expect(issuesFromApiError({ code: 'FORBIDDEN' })).toEqual([]);
  });

  it('opens the open draft first, then published, then latest version', () => {
    expect(pipelineTargetVersionId({ openDraftVersionId: 'd', currentPublishedVersionId: 'p', versions: [] })).toBe('d');
    expect(pipelineTargetVersionId({ openDraftVersionId: null, currentPublishedVersionId: 'p', versions: [] })).toBe('p');
    expect(
      pipelineTargetVersionId({
        openDraftVersionId: null,
        currentPublishedVersionId: null,
        versions: [
          { id: 'v1', versionNo: 1, status: 'Superseded', transitionMode: 'Free', stageCount: 3, createdAtUtc: '' },
          { id: 'v2', versionNo: 2, status: 'Draft', transitionMode: 'Free', stageCount: 3, createdAtUtc: '' },
        ],
      })
    ).toBe('v2');
  });

  it('groups diff lines in a fixed area order', () => {
    const g = groupDiffLines([
      { change: 'Added', area: 'Transition', description: 't' },
      { change: 'Changed', area: 'Setting', description: 's' },
      { change: 'Removed', area: 'Stage', description: 'x' },
    ]);
    expect(g.map((x) => x.area)).toEqual(['Setting', 'Stage', 'Transition']);
  });
});
