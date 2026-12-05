import { describe, expect, it } from 'vitest';
import {
  buildMigrationRequest,
  canExecuteMigration,
  effectiveTarget,
  getMappingSourceMeta,
  migrationCandidates,
  migrationErrorMessage,
  overridesKey,
  setStageOverride,
  shouldOfferMigration,
  totalOpenInOldVersions,
  unmappedRows,
  type CrmMigrationSourcesDto,
  type CrmMigrationStageRowDto,
  type CrmPipelineMigrationResultDto,
} from '../migrationTypes';

const sources = (p: Partial<CrmMigrationSourcesDto> = {}): CrmMigrationSourcesDto => ({
  pipelineId: 'p',
  currentVersionId: 'v3',
  currentVersionNo: 3,
  canMigrate: true,
  sources: [
    { versionId: 'v1', versionNo: 1, status: 'Superseded', openOpportunityCount: 2 },
    { versionId: 'v2', versionNo: 2, status: 'Superseded', openOpportunityCount: 5 },
    { versionId: 'v0', versionNo: 0, status: 'Superseded', openOpportunityCount: 0 },
  ],
  ...p,
});

const row = (p: Partial<CrmMigrationStageRowDto>): CrmMigrationStageRowDto => ({
  fromStageCode: 'A',
  toStageCode: 'A',
  mappingSource: 'Auto',
  opportunityCount: 1,
  gateWarningCount: 0,
  ...p,
});

const result = (p: Partial<CrmPipelineMigrationResultDto> = {}): CrmPipelineMigrationResultDto => ({
  dryRun: true,
  fromVersionId: 'v2',
  fromVersionNo: 2,
  toVersionId: 'v3',
  toVersionNo: 3,
  totalOpen: 5,
  migrated: 0,
  failed: 0,
  stages: [],
  targetStages: [],
  missingMappings: [],
  errors: [],
  ...p,
});

describe('migration sources', () => {
  it('keeps only versions with open opportunities, newest first', () => {
    expect(migrationCandidates(sources()).map((s) => s.versionNo)).toEqual([2, 1]);
    expect(totalOpenInOldVersions(sources())).toBe(7);
    expect(migrationCandidates(undefined)).toEqual([]);
  });
  it('offers migration only when allowed and something is left to move', () => {
    expect(shouldOfferMigration(sources())).toBe(true);
    expect(shouldOfferMigration(sources({ canMigrate: false }))).toBe(false);
    expect(shouldOfferMigration(sources({ currentVersionId: null }))).toBe(false);
    expect(shouldOfferMigration(sources({ sources: [{ versionId: 'v1', versionNo: 1, status: 'Superseded', openOpportunityCount: 0 }] }))).toBe(false);
    expect(shouldOfferMigration(null)).toBe(false);
  });
});

describe('stage map', () => {
  it('sets / clears overrides; choosing the auto target removes the override', () => {
    const auto = row({ fromStageCode: 'A', toStageCode: 'A', mappingSource: 'Auto' });
    let o = setStageOverride({}, auto, 'B');
    expect(o).toEqual({ A: 'B' });
    o = setStageOverride(o, auto, 'A');
    expect(o).toEqual({});
    const missing = row({ fromStageCode: 'X', toStageCode: null, mappingSource: 'Missing' });
    o = setStageOverride({}, missing, 'B');
    expect(o).toEqual({ X: 'B' });
    expect(setStageOverride(o, missing, null)).toEqual({});
  });
  it('computes effective target and unmapped rows (ignores rows without opportunities)', () => {
    const rows = [row({ fromStageCode: 'A' }), row({ fromStageCode: 'X', toStageCode: null, mappingSource: 'Missing' }), row({ fromStageCode: 'Y', toStageCode: null, mappingSource: 'Missing', opportunityCount: 0 })];
    expect(effectiveTarget(rows[1], { X: 'B' })).toBe('B');
    expect(unmappedRows(rows, {}).map((r) => r.fromStageCode)).toEqual(['X']);
    expect(unmappedRows(rows, { X: 'B' })).toEqual([]);
  });
  it('builds request with only overrides and trimmed comment', () => {
    expect(buildMigrationRequest('v2', { X: 'B', Y: '' }, true, '  ')).toEqual({ fromVersionId: 'v2', stageMap: { X: 'B' }, dryRun: true, comment: null });
    expect(buildMigrationRequest('v2', {}, false, ' ok ').comment).toBe('ok');
  });
  it('overridesKey is order independent', () => {
    expect(overridesKey('v2', { A: '1', B: '2' })).toBe(overridesKey('v2', { B: '2', A: '1' }));
    expect(overridesKey('v2', { A: '1' })).not.toBe(overridesKey('v1', { A: '1' }));
  });
});

describe('execute gate', () => {
  it('requires a fresh dry run with no missing mappings and something to move', () => {
    expect(canExecuteMigration(result(), false)).toBe(true);
    expect(canExecuteMigration(result(), true)).toBe(false);
    expect(canExecuteMigration(result({ missingMappings: ['X (X) — 2 cơ hội'] }), false)).toBe(false);
    expect(canExecuteMigration(result({ totalOpen: 0 }), false)).toBe(false);
    expect(canExecuteMigration(result({ dryRun: false }), false)).toBe(false);
    expect(canExecuteMigration(null, false)).toBe(false);
  });
  it('labels mapping sources and errors', () => {
    expect(getMappingSourceMeta('Missing')).toEqual({ label: 'Chưa ánh xạ', tone: 'danger' });
    expect(getMappingSourceMeta('Auto').label).toBe('Tự động');
    expect(migrationErrorMessage({ code: 'CRM_MIGRATION_MAP_INCOMPLETE' })).toContain('chưa ánh xạ');
    expect(migrationErrorMessage({ code: 'CRM_MIGRATION_MAP_INCOMPLETE', message: 'Còn stage chưa ánh xạ: X' })).toBe('Còn stage chưa ánh xạ: X');
    expect(migrationErrorMessage({ status: 403 })).toContain('crm.pipeline.configure');
  });
});
