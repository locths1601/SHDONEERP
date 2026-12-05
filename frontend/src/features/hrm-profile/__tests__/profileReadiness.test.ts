import { describe, expect, it } from 'vitest';
import type { EmployeeMaster360 } from '@/types/employee';
import type { EmployeeLegal } from '@/features/hrm-legal/api';
import type { EmployeeProfile } from '../api';
import { calculateAge, computeProfileReadiness, getEmployeeInitials } from '../utils/profileReadiness';

const baseMaster: EmployeeMaster360 = {
  id: 'emp-1',
  employeeCode: 'SHD260052',
  partyId: 'party-1',
  partyCode: 'P-1',
  firstName: 'Nam',
  lastName: 'Thử Trần Thị',
  fullName: 'Thử Trần Thị Nam',
  legalEntityId: 'le-1',
  legalEntityName: 'Công ty Cổ phần Giáo dục & Du học Quốc tế SHD',
  departmentName: 'Đội Tư Vấn Hà Nội 1',
  positionTitle: 'Nhân viên Đội Tư Vấn Hà Nội 1',
  employmentType: 'FullTime',
  employmentStatus: 'Active',
  employeeStatus: 'Active',
  isSalesman: false,
  maxActiveLeads: 0,
  isAutoLeadAssigned: false,
  createdAtUtc: '2026-11-27T00:00:00Z',
};

describe('profileReadiness', () => {
  it('computes low readiness with actionable items when profile & contract are empty', () => {
    const profile: EmployeeProfile = {
      employeeId: 'emp-1',
      employeeCode: 'SHD260052',
      legalEntityId: 'le-1',
      partyId: 'party-1',
      rowVersionBase64: 'AA==',
      firstName: 'Nam',
      lastName: 'Thử Trần Thị',
      fullName: 'Thử Trần Thị Nam',
      nationality: 'Việt Nam',
      formerCitizenIds: [],
      addresses: [],
      dependents: [],
      educations: [],
      isSalesman: false,
      maxActiveLeads: 0,
      isAutoLeadAssigned: false,
      history: [],
      canEdit: true,
      canViewPii: true,
      canEditPii: true,
    };

    const legal: EmployeeLegal = {
      employeeId: 'emp-1',
      employeeCode: 'SHD260052',
      fullName: 'Thử Trần Thị Nam',
      legalEntityId: 'le-1',
      legalEntityName: baseMaster.legalEntityName,
      contractExpiryWarningDays: 30,
      probationEndWarningDays: 14,
      requireAmendmentOnCompensationChange: false,
      canManageContract: true,
      canViewCompensation: true,
      canCreateAction: true,
      canViewIdentifiers: true,
      canEditIdentifiers: true,
      upcomingContracts: [],
      unsignedContracts: [],
      previousContracts: [],
      packageHistory: [],
      alerts: [{ kind: 'NoContract', text: 'Chưa có hợp đồng', severity: 'danger' }],
    };

    const res = computeProfileReadiness({ master: baseMaster, profile, legal, account: null });
    expect(res.score).toBe(0);
    expect(res.tone).toBe('danger');
    expect(res.totalCount).toBe(8);
    expect(res.items.find((i) => i.id === 'contract')?.action).toBe('RENEW_CONTRACT');
  });

  it('respects canViewPii=false and canViewIdentifiers=false by omitting restricted checks', () => {
    const profile: EmployeeProfile = {
      employeeId: 'emp-1',
      employeeCode: 'SHD260052',
      legalEntityId: 'le-1',
      partyId: 'party-1',
      rowVersionBase64: 'AA==',
      firstName: 'Nam',
      lastName: 'Trần',
      fullName: 'Trần Nam',
      dateOfBirth: '1995-05-10',
      gender: 'Female',
      phoneNumber: '0901234567',
      email: 'nam@example.com',
      formerCitizenIds: [],
      addresses: [
        { id: 'a1', addressType: 'PermanentResidence', addressTypeLabel: 'Thường trú', addressLine: '123 Lê Lợi', isPrimary: true },
        { id: 'a2', addressType: 'EmergencyContact', addressTypeLabel: 'Khẩn cấp', addressLine: '—', contactPersonName: 'Mẹ', contactPhoneNumber: '0909999999', isPrimary: false },
      ],
      dependents: [],
      educations: [{ id: 'e1', level: 'BACHELOR', levelLabel: 'Đại học', isHighest: true }],
      isSalesman: false,
      maxActiveLeads: 0,
      isAutoLeadAssigned: false,
      history: [],
      canEdit: false,
      canViewPii: false,
      canEditPii: false,
    };

    const legal: EmployeeLegal = {
      employeeId: 'emp-1',
      employeeCode: 'SHD260052',
      fullName: 'Trần Nam',
      legalEntityId: 'le-1',
      legalEntityName: baseMaster.legalEntityName,
      contractExpiryWarningDays: 30,
      probationEndWarningDays: 14,
      requireAmendmentOnCompensationChange: false,
      canManageContract: false,
      canViewCompensation: false,
      canCreateAction: false,
      canViewIdentifiers: false,
      canEditIdentifiers: false,
      currentContract: {
        id: 'c1', employmentId: 'e1', contractNumber: 'HD-01', contractType: 'Indefinite', contractTypeName: 'Không xác định thời hạn',
        isProbation: false, signDate: '2026-01-01', effectiveFrom: '2026-01-01', status: 'Active', displayStatus: 'InEffect',
        isExpiringSoon: false, warnings: [], amendments: [], pay: [],
      },
      upcomingContracts: [],
      unsignedContracts: [],
      previousContracts: [],
      packageHistory: [],
      alerts: [],
    };

    const res = computeProfileReadiness({
      master: { ...baseMaster, username: 'nam.tran' },
      profile,
      legal,
      account: { username: 'nam.tran', workEmail: 'nam@shdcorp.vn' },
    });

    expect(res.items.some((i) => i.id === 'citizen-id')).toBe(false);
    expect(res.items.some((i) => i.id === 'legal-ids')).toBe(false);
    expect(res.score).toBe(100);
    expect(res.tone).toBe('success');
  });

  it('calculates age and initials accurately', () => {
    expect(calculateAge('1995-05-10', new Date('2026-11-28'))).toBe(31);
    expect(calculateAge('1995-12-10', new Date('2026-11-28'))).toBe(30);
    expect(calculateAge(null)).toBeUndefined();
    expect(getEmployeeInitials('Nam', 'Trần Thị', 'Trần Thị Nam')).toBe('TN');
  });
});
