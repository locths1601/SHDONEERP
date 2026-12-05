import { describe, expect, it } from 'vitest';
import {
  buildConsentEvents,
  buildConsentMatrix,
  buildInitialConsents,
  buildParticipantRequest,
  buildRealizeRequest,
  canEditParticipant,
  canRemoveParticipant,
  dialablePhone,
  emptyConsentForm,
  formatDobWithAge,
  getConsentStatusMeta,
  getConsentSummaryMeta,
  getRealizeStatusMeta,
  getRelationLabel,
  guardianRequired,
  householdErrorMessage,
  parseEvidenceJson,
  participantRoleChips,
  participantToForm,
  realizeNeedsReason,
  realizeOverrideForbidden,
  sortPurposes,
  summarizeRealize,
  undecidedRows,
  validateConsentForm,
  validateEvidenceFile,
  validateParticipantForm,
  type RealizeChoices,
} from '../householdHelpers';
import type { ConsentPurposeDto, CrmParticipantDto, CrmRealizeCandidateDto, CrmRealizeParticipantDto, CrmRealizePreviewDto } from '../householdTypes';

const purpose = (p: Partial<ConsentPurposeDto>): ConsentPurposeDto => ({
  id: p.code ?? 'P',
  code: 'MARKETING',
  name: 'Tiếp thị',
  requiresExplicitConsent: false,
  requiresBrand: false,
  isActive: true,
  displayOrder: 1,
  ...p,
});

const participant = (p: Partial<CrmParticipantDto>): CrmParticipantDto => ({
  id: 'PT1',
  leadId: 'L1',
  fullName: 'Nguyễn Văn A',
  relationToStudent: 'Father',
  isStudent: false,
  isPrimaryContact: false,
  isDecisionMaker: false,
  isPayer: false,
  isLegalGuardian: false,
  displayOrder: 1,
  isPhoneMasked: false,
  isMinor: false,
  ...p,
});

describe('household — labels & roles', () => {
  it('maps relations to Vietnamese and falls back to raw code', () => {
    expect(getRelationLabel('Mother')).toBe('Mẹ');
    expect(getRelationLabel('Sibling')).toBe('Anh/chị/em');
    expect(getRelationLabel('Uncle')).toBe('Uncle');
    expect(getRelationLabel(null)).toBe('—');
  });

  it('orders role chips: student, primary, decision maker, payer, guardian', () => {
    const chips = participantRoleChips({ isStudent: true, isPrimaryContact: true, isDecisionMaker: true, isPayer: true, isLegalGuardian: true });
    expect(chips.map((c) => c.label)).toEqual(['Học sinh', 'Liên hệ chính', 'Người quyết định', 'Người chi trả', 'Giám hộ hợp pháp']);
    expect(participantRoleChips({ isStudent: false, isPrimaryContact: false, isDecisionMaker: false, isPayer: true, isLegalGuardian: false })).toHaveLength(1);
  });

  it('student and primary contact cannot be removed; masked rows cannot be edited', () => {
    expect(canRemoveParticipant({ isStudent: true, isPrimaryContact: false })).toBe(false);
    expect(canRemoveParticipant({ isStudent: false, isPrimaryContact: true })).toBe(false);
    expect(canRemoveParticipant({ isStudent: false, isPrimaryContact: false })).toBe(true);
    expect(canEditParticipant({ isPhoneMasked: true })).toBe(false);
  });

  it('only dials unmasked phones', () => {
    expect(dialablePhone({ phoneNumber: '0912 345 678', phoneE164: '+84912345678', isPhoneMasked: false })).toBe('+84912345678');
    expect(dialablePhone({ phoneNumber: '091****678', phoneE164: null, isPhoneMasked: true })).toBeNull();
    expect(dialablePhone({ phoneNumber: null, phoneE164: null, isPhoneMasked: false })).toBeNull();
  });

  it('formats DOB with age', () => {
    expect(formatDobWithAge('2010-05-03T00:00:00', 15)).toBe('03/05/2010 (15 tuổi)');
    expect(formatDobWithAge(null, 15)).toBeNull();
  });
});

describe('household — participant form', () => {
  it('primary contact requires a phone', () => {
    const v = { ...participantToForm(null), fullName: 'Trần B', isPrimaryContact: true };
    expect(validateParticipantForm(v, { isStudent: false }).phoneNumber).toBeTruthy();
    expect(validateParticipantForm({ ...v, phoneNumber: '0912345678' }, { isStudent: false }).phoneNumber).toBeUndefined();
  });

  it('student request always sends relation Self and never legal guardian', () => {
    const v = { ...participantToForm(participant({ isStudent: true, relationToStudent: 'Self' })), isLegalGuardian: true, dateOfBirth: '2012-01-02' };
    const req = buildParticipantRequest(v, { isStudent: true, rowVersion: 'AAA=' });
    expect(req.relationToStudent).toBe('Self');
    expect(req.isLegalGuardian).toBe(false);
    expect(req.dateOfBirth).toBe('2012-01-02');
    expect(req.rowVersion).toBe('AAA=');
  });

  it('does not prefill a masked phone', () => {
    expect(participantToForm(participant({ phoneNumber: '091****678', isPhoneMasked: true })).phoneNumber).toBe('');
  });
});

describe('consent — status meta & matrix', () => {
  it('Unknown is never consent; unknown codes fall back to Chưa rõ', () => {
    expect(getConsentStatusMeta('Granted')).toEqual({ label: 'Đồng ý', tone: 'success' });
    expect(getConsentStatusMeta('Withdrawn').tone).toBe('danger');
    expect(getConsentStatusMeta('Denied').label).toBe('Từ chối');
    expect(getConsentStatusMeta('Weird')).toEqual({ label: 'Chưa rõ', tone: 'neutral' });
    expect(getConsentSummaryMeta('Partial').tone).toBe('warning');
  });

  it('sorts purposes by displayOrder then name, optionally active only', () => {
    const list = [purpose({ code: 'B', name: 'B', displayOrder: 2 }), purpose({ code: 'A', name: 'A', displayOrder: 2 }), purpose({ code: 'Z', displayOrder: 1, isActive: false })];
    expect(sortPurposes(list).map((p) => p.code)).toEqual(['Z', 'A', 'B']);
    expect(sortPurposes(list, true).map((p) => p.code)).toEqual(['A', 'B']);
  });

  it('builds the matrix with an "all channels" cell defaulting to Unknown and channel chips', () => {
    const rows = buildConsentMatrix({
      purposes: [purpose({ code: 'MKT' }), purpose({ code: 'OLD', isActive: false, displayOrder: 5 })],
      contacts: [
        {
          contactPointType: 'Phone',
          contactValue: '091****678',
          isMasked: true,
          participantIds: ['PT1'],
          cells: [
            { purposeCode: 'MKT', channel: 'Zalo', status: 'Withdrawn' },
            { purposeCode: 'MKT', channel: 'Phone', status: 'Granted' },
          ],
        },
      ],
    });
    // Mục đích ngừng hoạt động mà toàn Chưa rõ thì ẩn.
    expect(rows.map((r) => r.purpose.code)).toEqual(['MKT']);
    expect(rows[0].cells[0].all.status).toBe('Unknown');
    expect(rows[0].cells[0].channels.map((c) => c.channel)).toEqual(['Phone', 'Zalo']);
  });

  it('parses evidence JSON defensively', () => {
    expect(parseEvidenceJson('{"note":"Mẹ đồng ý qua ĐT","consultationLogId":"C1"}')).toEqual({ note: 'Mẹ đồng ý qua ĐT', consultationLogId: 'C1' });
    expect(parseEvidenceJson('not json')).toEqual({});
    expect(parseEvidenceJson(null)).toEqual({});
  });
});

describe('consent — form', () => {
  const purposes = [purpose({ code: 'MKT' }), purpose({ code: 'EDU', requiresExplicitConsent: true, displayOrder: 2 }), purpose({ code: 'BRAND', requiresBrand: true, displayOrder: 3 })];
  const minorStudent = { isStudent: true, isMinor: true };

  it('requires purpose, note for VerbalCall and evidence for PaperForm', () => {
    const f = emptyConsentForm('PT1');
    const e = validateConsentForm(f, { mode: 'Grant', purposes, subject: null });
    expect(e.purposes).toBeTruthy();
    expect(e.note).toBeTruthy();
    const paper = { ...f, purposeCodes: ['MKT'], captureMethod: 'PaperForm' as const };
    expect(validateConsentForm(paper, { mode: 'Grant', purposes, subject: null })).toEqual({ evidence: expect.any(String) });
    expect(validateConsentForm({ ...paper, evidenceDocumentId: 'D1' }, { mode: 'Grant', purposes, subject: null })).toEqual({});
  });

  it('requires a guardian only for a minor student granting an explicit-consent purpose', () => {
    expect(guardianRequired(minorStudent, [purposes[1]], 'Grant')).toBe(true);
    expect(guardianRequired(minorStudent, [purposes[0]], 'Grant')).toBe(false);
    expect(guardianRequired(minorStudent, [purposes[1]], 'Withdraw')).toBe(false);
    expect(guardianRequired({ isStudent: true, isMinor: false }, [purposes[1]], 'Grant')).toBe(false);
    const f = { ...emptyConsentForm('S1'), purposeCodes: ['EDU'], note: 'ok' };
    expect(validateConsentForm(f, { mode: 'Grant', purposes, subject: minorStudent }).guardian).toBeTruthy();
  });

  it('requires a brand for brand purposes unless withdrawing all', () => {
    const f = { ...emptyConsentForm('PT1'), purposeCodes: ['BRAND'], note: 'ok' };
    expect(validateConsentForm(f, { mode: 'Grant', purposes, subject: null }).brand).toBeTruthy();
    expect(validateConsentForm({ ...f, allPurposes: true }, { mode: 'Withdraw', purposes, subject: null }).brand).toBeUndefined();
  });

  it('builds one event per purpose; brand only on brand purposes; channel null = all', () => {
    const f = { ...emptyConsentForm('PT1', 'SHD'), purposeCodes: ['BRAND', 'MKT'], channel: 'Zalo' as const, note: ' đồng ý ' };
    const events = buildConsentEvents(f, purposes, 'Grant');
    expect(events.map((e) => [e.purposeCode, e.brandCode, e.channel, e.action])).toEqual([
      ['MKT', null, 'Zalo', 'Grant'],
      ['BRAND', 'SHD', 'Zalo', 'Grant'],
    ]);
    expect(events[0].note).toBe('đồng ý');
    expect(events[0].evidenceDocumentId).toBeNull();
  });

  it('withdraw all sends every active purpose with channel and brand null', () => {
    const f = { ...emptyConsentForm('PT1', 'SHD'), allPurposes: true, channel: 'Phone' as const, note: 'Khách yêu cầu' };
    const events = buildConsentEvents(f, [...purposes, purpose({ code: 'OFF', isActive: false })], 'Withdraw');
    expect(events.map((e) => e.purposeCode)).toEqual(['MKT', 'EDU', 'BRAND']);
    expect(events.every((e) => e.action === 'Withdraw' && e.channel === null && e.brandCode === null)).toBe(true);
  });

  it('initial consents on lead create: none ticked → empty array', () => {
    expect(buildInitialConsents([], purposes, { captureMethod: 'VerbalCall' })).toEqual([]);
    const c = buildInitialConsents(['BRAND'], purposes, { captureMethod: 'InPerson', note: 'gặp tại VP', brandCode: 'SHD' });
    expect(c).toEqual([{ purposeCode: 'BRAND', action: 'Grant', channel: null, brandCode: 'SHD', captureMethod: 'InPerson', note: 'gặp tại VP' }]);
  });

  it('validates evidence files', () => {
    expect(validateEvidenceFile({ name: 'phieu.PDF', size: 1000, type: 'application/pdf' })).toBeNull();
    expect(validateEvidenceFile({ name: 'phieu.docx', size: 1000, type: '' })).toBeTruthy();
    expect(validateEvidenceFile({ name: 'a.png', size: 11 * 1024 * 1024, type: 'image/png' })).toBeTruthy();
  });
});

describe('errors', () => {
  it('prefers server message for household / privacy codes', () => {
    expect(householdErrorMessage({ code: 'CRM_HOUSEHOLD_INVALID', message: 'Đã có Bố' })).toBe('Đã có Bố');
    expect(householdErrorMessage({ code: 'PRIVACY_GUARDIAN_REQUIRED' })).toMatch(/giám hộ/);
    expect(householdErrorMessage({ status: 403 })).toMatch(/quyền/);
  });
});

describe('realize parties', () => {
  const cand = (c: Partial<CrmRealizeCandidateDto>): CrmRealizeCandidateDto => ({
    partyId: 'PA1',
    fullName: 'Nguyễn Văn A',
    group: 'Parent',
    action: 'Warn',
    rules: [],
    matchedFields: ['Phone'],
    canOverride: true,
    requireReasonToIgnore: false,
    ...c,
  });
  const row = (r: Partial<CrmRealizeParticipantDto>): CrmRealizeParticipantDto => ({
    participantId: 'PT1',
    relationToStudent: 'Father',
    isStudent: false,
    isLegalGuardian: true,
    isPayer: false,
    isRequired: true,
    status: 'WillCreate',
    issues: [],
    candidates: [],
    ...r,
  });
  const preview: CrmRealizePreviewDto = {
    opportunityId: 'O1',
    isBlocked: true,
    participants: [
      row({ participantId: 'S', isStudent: true, relationToStudent: 'Self', status: 'Linked', partyId: 'PS', partyCode: 'P-001' }),
      row({ participantId: 'F', status: 'NeedsDecision', candidates: [cand({ action: 'Block', canOverride: false })] }),
      row({ participantId: 'M', status: 'NeedsDecision', candidates: [cand({ partyId: 'PM' })] }),
      row({ participantId: 'X', status: 'WillCreate' }),
      row({ participantId: 'Y', status: 'Invalid', issues: ['Thiếu họ tên'] }),
    ],
  };

  it('status meta', () => {
    expect(getRealizeStatusMeta('NeedsDecision')).toEqual({ label: 'Có thể trùng', tone: 'warning' });
    expect(getRealizeStatusMeta('Linked').label).toBe('Đã có hồ sơ');
  });

  it('tracks undecided rows, reason and override needs', () => {
    const none: RealizeChoices = {};
    expect(undecidedRows(preview, none).map((r) => r.participantId)).toEqual(['F', 'M']);
    const choices: RealizeChoices = { F: { decision: 'CreateNew' }, M: { decision: 'UseExisting', partyId: 'PM' } };
    expect(undecidedRows(preview, choices)).toHaveLength(0);
    expect(realizeNeedsReason(preview, choices)).toBe(true);
    expect(realizeOverrideForbidden(preview, choices)).toBe(true);
    expect(realizeNeedsReason(preview, { F: { decision: 'UseExisting', partyId: 'PA1' }, M: { decision: 'CreateNew' } })).toBe(false);
  });

  it('summarizes and builds the request with decisions only for NeedsDecision rows', () => {
    const choices: RealizeChoices = { F: { decision: 'UseExisting', partyId: 'PA1' }, M: { decision: 'CreateNew' } };
    expect(summarizeRealize(preview, choices)).toEqual({ linked: 1, create: 2, useExisting: 1, invalid: 1, skipped: 0, undecided: 0 });
    expect(buildRealizeRequest(preview, choices, { reason: '  ', rowVersion: 'RV' })).toEqual({
      decisions: [
        { participantId: 'F', decision: 'UseExisting', partyId: 'PA1' },
        { participantId: 'M', decision: 'CreateNew', partyId: null },
      ],
      reason: null,
      rowVersion: 'RV',
    });
  });
});
