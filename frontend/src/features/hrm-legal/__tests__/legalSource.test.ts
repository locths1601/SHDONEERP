import { describe, expect, it } from 'vitest';
import type { EmployeeLegal, LegalContract, LegalPackage } from '../api';
import { currentSourceKey, overlaps, sourceOptions, suggestSource } from '../legalSource';

const contract = (id: string, from: string, to: string | null, extra: Partial<LegalContract> = {}): LegalContract => ({
  id, employmentId: 'emp', contractNumber: `HD-${id}`, contractType: 'FIXED_TERM', contractTypeName: 'HĐLĐ xác định thời hạn', isProbation: false,
  signDate: from, effectiveFrom: from, effectiveTo: to, status: 'Signed', displayStatus: 'InEffect', isExpiringSoon: false,
  warnings: [], amendments: [], pay: [], ...extra,
});

const pkg = (from: string, to: string | null, extra: Partial<LegalPackage> = {}): LegalPackage => ({
  id: 'p', packageName: 'Gói', currency: 'VND', effectiveFrom: `${from}T00:00:00`, effectiveTo: to ? `${to}T00:00:00` : null, status: 'Approved',
  baseSalary: 10_000_000, monthlyAllowance: 0, insuranceSalaryOverridden: false, employmentId: 'emp', canLinkSource: true, components: [], ...extra,
});

const legal = (contracts: { current?: LegalContract; previous?: LegalContract[]; upcoming?: LegalContract[] }): EmployeeLegal => ({
  employeeId: 'e', employeeCode: 'NV1', fullName: 'A', legalEntityId: 'le', legalEntityName: 'SHD', contractExpiryWarningDays: 30, probationEndWarningDays: 7,
  requireAmendmentOnCompensationChange: true, canManageContract: true, canViewCompensation: true, canCreateAction: true, canViewIdentifiers: true,
  canEditIdentifiers: true, currentContract: contracts.current ?? null, upcomingContracts: contracts.upcoming ?? [], unsignedContracts: [],
  previousContracts: contracts.previous ?? [], packageHistory: [], alerts: [],
});

describe('overlaps', () => {
  it('tính cả ngày đầu / cuối; null là không thời hạn', () => {
    expect(overlaps('2026-01-01', '2026-06-30', '2026-06-30', null)).toBe(true);
    expect(overlaps('2026-01-01', '2026-06-30', '2026-07-01', null)).toBe(false);
    expect(overlaps('2027-01-01', null, '2026-01-01', '2026-12-31')).toBe(false);
  });
});

describe('sourceOptions', () => {
  const current = contract('2', '2026-07-01', '2027-06-30', {
    amendments: [
      { id: 'a1', contractId: '2', amendmentNumber: 'PL01', signDate: '2026-11-01', effectiveFrom: '2026-11-01', contentSummary: 'Tăng lương', status: 'Signed' },
      { id: 'a2', contractId: '2', amendmentNumber: 'PL02', signDate: '2026-12-01', effectiveFrom: '2026-12-01', contentSummary: 'Hủy', status: 'Cancelled' },
    ],
  });
  const old = contract('1', '2025-07-01', '2026-06-30', { displayStatus: 'Ended' });
  const otherEmployment = contract('9', '2026-01-01', null, { employmentId: 'emp-cu' });
  const l = legal({ current, previous: [old, otherEmployment] });

  it('chỉ HĐ cùng quan hệ lao động, phụ lục chưa hủy; khóa văn bản không có hiệu lực trong thời gian áp dụng lương', () => {
    const options = sourceOptions(l, pkg('2026-11-01', null));
    expect(options.map((o) => o.key)).toEqual(['2', '2:a1', '1']);
    expect(options.find((o) => o.key === '1')!.disabled).toBe(true);
    expect(options.find((o) => o.key === '2:a1')!.disabled).toBe(false);
  });

  it('gợi ý phụ lục hiệu lực đúng ngày bắt đầu lương, nếu không thì HĐ đang hiệu lực ngày đó', () => {
    expect(suggestSource(sourceOptions(l, pkg('2026-11-01', null)), pkg('2026-11-01', null))).toBe('2:a1');
    expect(suggestSource(sourceOptions(l, pkg('2026-08-01', '2026-10-31')), pkg('2026-08-01', '2026-10-31'))).toBe('2');
    expect(suggestSource(sourceOptions(l, pkg('2025-08-01', '2026-06-30')), pkg('2025-08-01', '2026-06-30'))).toBe('1');
  });

  it('khóa của căn cứ đang gắn khớp với lựa chọn', () => {
    expect(currentSourceKey(pkg('2026-11-01', null, { sourceContractId: '2', sourceAmendmentId: 'a1' }))).toBe('2:a1');
    expect(currentSourceKey(pkg('2026-11-01', null, { sourceContractId: '2' }))).toBe('2');
    expect(currentSourceKey(pkg('2026-11-01', null))).toBeNull();
  });
});
