import { describe, expect, it } from 'vitest';
import type { TaCalcRunListItem } from '../types';
import {
  buildStartRunRequest,
  calcRunPollInterval,
  describeRunError,
  describeRunScope,
  formatRunDuration,
  validateStartRunForm,
  type StartRunForm,
} from '../utils/calcRuns';

const run = (patch: Partial<TaCalcRunListItem> = {}): TaCalcRunListItem => ({
  id: 'r1',
  trigger: 'Manual',
  status: 'Succeeded',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Corp',
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
  scopeKind: 'LegalEntity',
  scopeEmployeeCount: null,
  scopeOrgUnitId: null,
  scopeOrgUnitName: null,
  employeeCount: 500,
  dayRowCount: 15500,
  createdAtUtc: '2026-12-05T01:00:00Z',
  startedAtUtc: '2026-12-05T01:00:05Z',
  finishedAtUtc: '2026-12-05T01:00:27Z',
  durationMs: 22029,
  requestedByUserId: 'u1',
  requestedByName: 'HR',
  errorCode: null,
  errorMessage: null,
  failedBatch: null,
  batchCount: null,
  ...patch,
});

const form = (patch: Partial<StartRunForm> = {}): StartRunForm => ({
  legalEntityId: 'le1',
  scope: 'LegalEntity',
  orgUnitId: '',
  employeeIds: [],
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
  ...patch,
});

describe('calcRunPollInterval', () => {
  it('polls while a run is queued or running and stops once every run has finished', () => {
    expect(calcRunPollInterval([run({ status: 'Queued' })])).toBe(3000);
    expect(calcRunPollInterval([run(), run({ status: 'Running' })])).toBe(3000);
    expect(calcRunPollInterval([run(), run({ status: 'Failed' }), run({ status: 'Skipped' })])).toBe(false);
    expect(calcRunPollInterval(undefined)).toBe(false);
  });
});

describe('describeRunScope', () => {
  it('names the scope the way HR chose it', () => {
    expect(describeRunScope(run())).toBe('Cả pháp nhân');
    expect(describeRunScope(run({ scopeKind: 'OrgUnit', scopeOrgUnitName: 'Phòng Kế toán' }))).toBe('Phòng Kế toán (kèm đơn vị con)');
    expect(describeRunScope(run({ scopeKind: 'OrgUnit', scopeOrgUnitName: null }))).toBe('Một đơn vị (kèm đơn vị con)');
    expect(describeRunScope(run({ scopeKind: 'Employees', scopeEmployeeCount: 3 }))).toBe('3 nhân viên');
  });
});

describe('formatRunDuration', () => {
  it('reads as milliseconds, seconds or minutes', () => {
    expect(formatRunDuration(850)).toBe('850 ms');
    expect(formatRunDuration(22029)).toBe('22 giây');
    expect(formatRunDuration(125000)).toBe('2 phút 05 giây');
    expect(formatRunDuration(null)).toBe('');
  });
});

describe('describeRunError', () => {
  it('shows the message for HR and which batch failed', () => {
    expect(describeRunError(run())).toBeNull();
    expect(describeRunError(run({ status: 'Failed', errorMessage: 'Tính công lỗi ở lô 2/3.', failedBatch: 2, batchCount: 3 }))).toEqual({
      message: 'Tính công lỗi ở lô 2/3.',
      batch: 'Lô lỗi 2/3 — các lô trước đã được lưu',
    });
    expect(describeRunError(run({ status: 'Failed' }))).toEqual({ message: 'Lần tính không thành công.', batch: null });
  });
});

describe('validateStartRunForm', () => {
  it('accepts a whole legal entity over a month', () => {
    expect(validateStartRunForm(form())).toEqual({});
  });

  it('requires a legal entity, a valid range of at most 62 days and the chosen scope', () => {
    expect(validateStartRunForm(form({ legalEntityId: '' })).legalEntityId).toBeTruthy();
    expect(validateStartRunForm(form({ toDate: '2026-11-30' })).toDate).toBeTruthy();
    expect(validateStartRunForm(form({ fromDate: '2026-12-01', toDate: '2027-02-01' })).toDate).toMatch(/62/);
    expect(validateStartRunForm(form({ fromDate: '2026-12-01', toDate: '2027-01-31' })).toDate).toBeUndefined();
    expect(validateStartRunForm(form({ scope: 'OrgUnit' })).orgUnitId).toBeTruthy();
    expect(validateStartRunForm(form({ scope: 'Employees' })).employeeIds).toBeTruthy();
  });
});

describe('buildStartRunRequest', () => {
  it('sends only the field of the chosen scope', () => {
    const both = { orgUnitId: 'ou1', employeeIds: ['e1'] };
    expect(buildStartRunRequest(form({ ...both }))).toEqual({
      legalEntityId: 'le1', employeeIds: null, orgUnitId: null, fromDate: '2026-12-01', toDate: '2026-12-31',
    });
    expect(buildStartRunRequest(form({ ...both, scope: 'OrgUnit' }))).toMatchObject({ orgUnitId: 'ou1', employeeIds: null });
    expect(buildStartRunRequest(form({ ...both, scope: 'Employees' }))).toMatchObject({ orgUnitId: null, employeeIds: ['e1'] });
  });
});
