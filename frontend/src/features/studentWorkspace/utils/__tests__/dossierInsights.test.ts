import { describe, it, expect } from 'vitest';
import { buildDossierInsights, formatDateVi, formatUtcDateVi, getExpiryInfo, toAddIdentificationRequest, getInitials, getAge } from '../dossierInsights';
import type { StudentDetailDto, StudentIdentificationDto } from '../../types';

const NOW = new Date(2026, 10, 15); // 15/11/2026

const ident = (p: Partial<StudentIdentificationDto>): StudentIdentificationDto => ({
  id: p.id ?? 'i1',
  idType: p.idType ?? 'Passport',
  idNumber: p.idNumber ?? 'C1234567',
  isPrimary: p.isPrimary ?? false,
  expiryDate: p.expiryDate,
  issueDate: p.issueDate,
});

const baseStudent = (over: Partial<StudentDetailDto> = {}): StudentDetailDto => ({
  id: 's1',
  code: 'HV001',
  partyType: 'Person',
  status: 'Active',
  createdAtUtc: '2026-01-01T00:00:00Z',
  fullName: 'Nguyễn Văn An',
  roles: [],
  contactMethods: [],
  identifications: [],
  relationships: [],
  ...over,
});

describe('getExpiryInfo', () => {
  it('flags passport with < 6 months left as expiring', () => {
    expect(getExpiryInfo(ident({ expiryDate: '2027-03-01' }), NOW).state).toBe('expiring');
  });
  it('treats passport with > 6 months as valid', () => {
    expect(getExpiryInfo(ident({ expiryDate: '2028-01-01' }), NOW).state).toBe('valid');
  });
  it('detects expired documents', () => {
    expect(getExpiryInfo(ident({ expiryDate: '2026-01-01' }), NOW).state).toBe('expired');
  });
  it('uses 90-day threshold for non-passport IDs', () => {
    expect(getExpiryInfo(ident({ idType: 'CitizenId', expiryDate: '2027-03-01' }), NOW).state).toBe('valid');
  });
  it('handles no expiry', () => {
    expect(getExpiryInfo(ident({}), NOW).state).toBe('none');
  });
});

describe('helpers', () => {
  it('builds Vietnamese initials from family + given name', () => {
    expect(getInitials('Nguyễn Văn An')).toBe('NA');
    expect(getInitials('')).toBe('HV');
  });
  it('computes age before/after birthday', () => {
    expect(getAge('2008-11-16', NOW)).toBe(17);
    expect(getAge('2008-11-15', NOW)).toBe(18);
  });
});

describe('buildDossierInsights', () => {
  it('scores an empty dossier low and lists critical actions', () => {
    const r = buildDossierInsights(baseStudent(), [], NOW);
    expect(r.score).toBeLessThan(20);
    expect(r.checks.find((c) => c.id === 'passport')?.action?.type).toBe('addIdentification');
    expect(r.checks.find((c) => c.id === 'sponsor')?.action?.type).toBe('addRelationship');
    expect(r.checks.find((c) => c.id === 'application')?.action?.type).toBe('createApplication');
  });

  it('reaches 100% for a complete dossier', () => {
    const student = baseStudent({
      dateOfBirth: '2008-01-01',
      gender: 'Male',
      contactMethods: [{ id: 'c1', contactType: 'Phone', value: '0901234567', isPrimary: true }],
      identifications: [
        ident({ id: 'p', idType: 'Passport', expiryDate: '2030-01-01' }),
        ident({ id: 'c', idType: 'CitizenId', idNumber: '001099012345' }),
      ],
      relationships: [
        {
          id: 'r1',
          partyId: 's1',
          relationshipType: 'Father',
          relatedPersonName: 'Nguyễn Văn B',
          isEmergencyContact: true,
          isLegalGuardian: false,
          isFinancialSponsor: true,
          isActive: true,
        },
      ],
    });
    const apps = [
      {
        id: 'a1',
        applicationCode: 'APP1',
        studentPartyId: 's1',
        studentName: 'x',
        legalEntityId: 'le',
        legalEntityName: 'LE',
        targetMarket: 'Úc',
        intakeTerm: 'T2/2027',
        programName: 'Cử nhân',
        status: 'Submitted',
        totalChecklistItems: 4,
        verifiedChecklistItems: 4,
        createdAtUtc: '2026-05-01T00:00:00Z',
      },
    ];
    const r = buildDossierInsights(student, apps, NOW);
    expect(r.score).toBe(100);
    expect(r.alerts).toHaveLength(0);
    expect(r.primaryPhone).toBe('0901234567');
  });

  it('raises a danger alert for an expired passport', () => {
    const r = buildDossierInsights(
      baseStudent({ identifications: [ident({ expiryDate: '2026-01-01' })] }),
      [],
      NOW
    );
    expect(r.alerts[0]).toMatchObject({ id: 'passport-expired', tone: 'danger' });
  });
});

describe('formatDateVi (QA 19/11/2026 — UX-05)', () => {
  it('luôn trả dd/MM/yyyy có số 0 đầu', () => {
    expect(formatDateVi('2005-06-05T00:00:00')).toBe('05/06/2005');
    expect(formatDateVi(undefined)).toBe('—');
  });
});

describe('formatUtcDateVi (QA 22/11/2026 — BUG-TZ-02)', () => {
  it('hiểu mốc API không có hậu tố Z là UTC rồi đổi sang ngày địa phương', () => {
    const fmt = (d: Date) => d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
    // 18:03 UTC ngày 21/11 = 01:03 ngày 22/11 giờ VN
    expect(formatUtcDateVi('2026-11-21T18:03:14.9276988')).toBe(fmt(new Date('2026-11-21T18:03:14.927Z')));
    expect(formatUtcDateVi('2026-11-21T18:03:14Z')).toBe(fmt(new Date('2026-11-21T18:03:14Z')));
    expect(formatUtcDateVi(undefined)).toBe('—');
    expect(formatUtcDateVi('không phải ngày')).toBe('—');
  });
});

describe('toAddIdentificationRequest (QA 22/11/2026 — BUG-ID-03)', () => {
  it('đổi tên trường form sang đúng hợp đồng API AddPartyIdentificationRequest', () => {
    expect(toAddIdentificationRequest({
      idType: 'Passport', idNumber: ' C3766182 ', issueDate: '2025-12-10', expiryDate: '2035-12-09',
      issuePlace: ' Cục Quản lý xuất nhập cảnh ', isPrimary: true,
    })).toEqual({
      identificationType: 'Passport', identificationNumber: 'C3766182', issueDate: '2025-12-10',
      expiryDate: '2035-12-09', issuingAuthority: 'Cục Quản lý xuất nhập cảnh',
    });
    expect(toAddIdentificationRequest({ idType: 'CitizenId', idNumber: '042303634267' })).toEqual({
      identificationType: 'CitizenId', identificationNumber: '042303634267', issueDate: null, expiryDate: null, issuingAuthority: null,
    });
  });
});
