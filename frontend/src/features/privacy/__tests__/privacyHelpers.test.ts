import { describe, expect, it } from 'vitest';
import {
  buildNoticeRequest,
  buildPurposeRequest,
  buildReconciliationView,
  buildSettingRows,
  detectContactType,
  EMPTY_NOTICE,
  EMPTY_PURPOSE,
  evidenceNote,
  fileNameFromDisposition,
  findCurrentPublished,
  findOpenDraft,
  getConsentStatusMeta,
  getNoticeStatusMeta,
  isConflict,
  nextDraftFromNotice,
  normalizeLookupValue,
  normalizePrivacyCode,
  percent,
  privacyErrorMessage,
  shortHash,
  sortNotices,
  subjectsFromEvents,
  validateMinorAge,
  validateNotice,
  validatePurpose,
} from '../helpers';
import type { ConsentEventDto, PrivacyNoticeDto } from '../types';

const notice = (p: Partial<PrivacyNoticeDto>): PrivacyNoticeDto => ({
  id: 'n1',
  code: 'PN',
  legalEntityId: 'le1',
  legalEntityName: 'SHD',
  versionNo: 1,
  language: 'vi',
  title: 'T',
  contentMarkdown: '# x',
  contentHash: 'abcdef0123456789',
  status: 'Draft',
  eventCount: 0,
  ...p,
});

const event = (p: Partial<ConsentEventDto>): ConsentEventDto => ({
  id: 'e',
  contactPointId: 'cp',
  contactPointType: 'Phone',
  contactValue: '+84912345678',
  subjectType: 'CrmLeadParticipant',
  subjectId: 's1',
  purposeCode: 'MKT',
  action: 'Grant',
  captureMethod: 'VerbalCall',
  evidenceStrength: 'Normal',
  occurredAtUtc: '2026-01-01T00:00:00Z',
  ...p,
});

describe('status meta', () => {
  it('Unknown is never consent (neutral "Chưa rõ")', () => {
    expect(getConsentStatusMeta('Unknown')).toEqual({ label: 'Chưa rõ', tone: 'neutral' });
    expect(getConsentStatusMeta('Granted').tone).toBe('success');
    expect(getConsentStatusMeta('Withdrawn').tone).toBe('danger');
    expect(getConsentStatusMeta('Denied').tone).toBe('danger');
  });
  it('notice statuses: Draft neutral, Published success, Retired danger', () => {
    expect(getNoticeStatusMeta('Draft').tone).toBe('neutral');
    expect(getNoticeStatusMeta('Published').tone).toBe('success');
    expect(getNoticeStatusMeta('Retired').tone).toBe('danger');
    expect(getNoticeStatusMeta('X').label).toBe('X');
  });
});

describe('purpose form', () => {
  it('normalizes code to upper snake without diacritics', () => {
    expect(normalizePrivacyCode('tư vấn đặc-biệt 1')).toBe('TU_VAN_DAC_BIET_1');
  });
  it('validates required fields and code format', () => {
    expect(Object.keys(validatePurpose(EMPTY_PURPOSE)).sort()).toEqual(['code', 'name']);
    expect(validatePurpose({ ...EMPTY_PURPOSE, code: '1ABC', name: 'x' }).code).toBeTruthy();
    expect(validatePurpose({ ...EMPTY_PURPOSE, code: 'MKT', name: 'x', displayOrder: -1 }).displayOrder).toBeTruthy();
    expect(validatePurpose({ ...EMPTY_PURPOSE, code: 'MKT', name: 'x' })).toEqual({});
  });
  it('builds request with null blanks; rowVersion only on update', () => {
    const f = { ...EMPTY_PURPOSE, code: 'MKT', name: ' Tiếp thị ', legalBasisNote: '  ' };
    const create = buildPurposeRequest(f);
    expect(create).not.toHaveProperty('rowVersion');
    expect(create.name).toBe('Tiếp thị');
    expect(create.legalBasisNote).toBeNull();
    expect(buildPurposeRequest(f, 'AAA=').rowVersion).toBe('AAA=');
  });
});

describe('notices', () => {
  it('validates notice form', () => {
    expect(Object.keys(validateNotice(EMPTY_NOTICE)).sort()).toEqual(['code', 'contentMarkdown', 'legalEntityId', 'title']);
  });
  it('builds request trimming brand and keeping effective date', () => {
    const r = buildNoticeRequest({ ...EMPTY_NOTICE, code: 'PN', legalEntityId: 'le', title: ' A ', contentMarkdown: 'x', brandCode: ' ', effectiveFrom: '2026-02-01' });
    expect(r.brandCode).toBeNull();
    expect(r.title).toBe('A');
    expect(r.effectiveFrom).toBe('2026-02-01');
  });
  it('next draft keeps code / LE / content but resets effective date', () => {
    const f = nextDraftFromNotice(notice({ status: 'Published', effectiveFrom: '2026-01-01T00:00:00' }));
    expect(f).toMatchObject({ code: 'PN', legalEntityId: 'le1', contentMarkdown: '# x', effectiveFrom: null });
  });
  it('sorts by code, legal entity then newest version', () => {
    const list = sortNotices([notice({ id: 'a', versionNo: 1 }), notice({ id: 'b', versionNo: 3 }), notice({ id: 'c', code: 'AA', versionNo: 1 })]);
    expect(list.map((n) => n.id)).toEqual(['c', 'b', 'a']);
  });
  it('finds the open draft and the published version to retire', () => {
    const list = [notice({ id: 'd', status: 'Draft', versionNo: 3 }), notice({ id: 'p', status: 'Published', versionNo: 2 }), notice({ id: 'x', status: 'Published', legalEntityId: 'le2' })];
    expect(findOpenDraft(list, 'PN', 'le1')?.id).toBe('d');
    expect(findOpenDraft(list, 'PN', 'le2')).toBeNull();
    expect(findCurrentPublished(list, list[0])?.id).toBe('p');
    expect(findCurrentPublished(list, list[1])).toBeNull();
  });
  it('shortens hashes', () => {
    expect(shortHash('abcdef0123456789', 6)).toBe('abcdef…');
    expect(shortHash('abc')).toBe('abc');
    expect(shortHash(null)).toBe('—');
  });
});

describe('lookup', () => {
  it('detects contact type', () => {
    expect(detectContactType('a@b.vn')).toBe('Email');
    expect(detectContactType('0912 345 678')).toBe('Phone');
    expect(detectContactType('+84912345678')).toBe('Phone');
    expect(detectContactType('abc')).toBeNull();
    expect(detectContactType('  ')).toBeNull();
  });
  it('normalizes lookup values', () => {
    expect(normalizeLookupValue('Phone', ' 0912.345-678 ')).toBe('0912345678');
    expect(normalizeLookupValue('Email', ' A@B.VN ')).toBe('a@b.vn');
  });
  it('groups subjects from events (newest first, counts, keeps name)', () => {
    const rows = subjectsFromEvents([
      event({ id: '1', subjectId: 's1', subjectName: null, occurredAtUtc: '2026-01-01T00:00:00Z' }),
      event({ id: '2', subjectId: 's1', subjectName: 'Lan', occurredAtUtc: '2026-03-01T00:00:00Z' }),
      event({ id: '3', subjectId: 's2', subjectType: 'Party', subjectName: 'Minh', occurredAtUtc: '2026-02-01T00:00:00Z' }),
    ]);
    expect(rows.map((r) => [r.subjectId, r.eventCount, r.subjectName])).toEqual([
      ['s1', 2, 'Lan'],
      ['s2', 1, 'Minh'],
    ]);
    expect(rows[0].lastEventAtUtc).toBe('2026-03-01T00:00:00Z');
  });
  it('reads evidence note safely', () => {
    expect(evidenceNote('{"note":"Gọi 10h","url":"https://x"}')).toBe('Gọi 10h · https://x');
    expect(evidenceNote('{"ip":"1.1.1.1"}')).toBeNull();
    expect(evidenceNote('not json')).toBeNull();
    expect(evidenceNote(null)).toBeNull();
  });
});

describe('reconciliation', () => {
  const rows = [
    { dimension: 'ConsentSummary', key: 'Unknown', leadCount: 30, grantedCount: 0, partialCount: 0, unknownCount: 30, withdrawnCount: 0 },
    { dimension: 'ConsentSummary', key: 'Granted', leadCount: 70, grantedCount: 70, partialCount: 0, unknownCount: 0, withdrawnCount: 0 },
    { dimension: 'Source', key: 'WEB', label: 'Form web', leadCount: 20, grantedCount: 10, partialCount: 5, unknownCount: 5, withdrawnCount: 0 },
    { dimension: 'Source', key: 'FB', leadCount: 80, grantedCount: 60, partialCount: 0, unknownCount: 20, withdrawnCount: 0 },
  ];
  it('computes shares and orders summary by status', () => {
    const v = buildReconciliationView(rows, 'ConsentSummary');
    expect(v.total).toBe(100);
    expect(v.rows.map((r) => r.key)).toEqual(['Granted', 'Unknown']);
    expect(v.rows[0].share).toBe(70);
    expect(v.rows[0].displayLabel).toBe('Đồng ý đủ');
  });
  it('orders sources by lead count with granted rate', () => {
    const v = buildReconciliationView(rows, 'Source');
    expect(v.rows.map((r) => r.displayLabel)).toEqual(['FB', 'Form web']);
    expect(v.rows[0].grantedRate).toBe(75);
    expect(v.rows[1].share).toBe(20);
  });
  it('percent handles zero total', () => {
    expect(percent(1, 0)).toBe(0);
    expect(percent(1, 3)).toBe(33.3);
  });
});

describe('settings', () => {
  it('validates minor age 0–25 integers', () => {
    expect(validateMinorAge(16)).toBeNull();
    expect(validateMinorAge(0)).toBeNull();
    expect(validateMinorAge(25)).toBeNull();
    expect(validateMinorAge(26)).toBeTruthy();
    expect(validateMinorAge(-1)).toBeTruthy();
    expect(validateMinorAge(15.5)).toBeTruthy();
    expect(validateMinorAge(null)).toBeTruthy();
  });
  it('puts group default first (virtual when missing) and sorts overrides by name', () => {
    const names: Record<string, string> = { a: 'Zeta', b: 'Alpha' };
    const rows = buildSettingRows(
      [
        { legalEntityId: 'a', minorAgeThreshold: 18 },
        { legalEntityId: 'b', minorAgeThreshold: 15 },
      ],
      (id) => names[id]
    );
    expect(rows.map((r) => r.name)).toEqual(['Mặc định tập đoàn', 'Alpha', 'Zeta']);
    expect(rows[0]).toMatchObject({ legalEntityId: null, minorAgeThreshold: 16, missing: true, isDefault: true });
    const withDefault = buildSettingRows([{ legalEntityId: null, minorAgeThreshold: 14 }], () => undefined);
    expect(withDefault).toHaveLength(1);
    expect(withDefault[0]).toMatchObject({ minorAgeThreshold: 14, missing: false });
  });
});

describe('errors & download', () => {
  it('maps privacy error codes', () => {
    expect(privacyErrorMessage({ code: 'PRIVACY_PURPOSE_DUPLICATE' })).toContain('đã tồn tại');
    expect(privacyErrorMessage({ status: 403 })).toContain('không có quyền');
    expect(privacyErrorMessage({ message: 'x' })).toBe('x');
  });
  it('treats only concurrency (not business 409) as conflict', () => {
    expect(isConflict({ code: 'CONCURRENCY_CONFLICT', status: 409 })).toBe(true);
    expect(isConflict({ code: 'PRIVACY_NOTICE_DRAFT_EXISTS', status: 409 })).toBe(false);
    expect(isConflict({ status: 422 })).toBe(false);
  });
  it('reads file name from content-disposition', () => {
    expect(fileNameFromDisposition('attachment; filename=consent-evidence-Party-abc.json')).toBe('consent-evidence-Party-abc.json');
    expect(fileNameFromDisposition("attachment; filename=\"a.json\"; filename*=UTF-8''b%20c.json")).toBe('b c.json');
    expect(fileNameFromDisposition(null)).toBeNull();
  });
});
