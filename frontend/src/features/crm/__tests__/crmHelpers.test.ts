import { describe, expect, it } from 'vitest';
import {
  buildLeadQuery,
  crmErrorMessage,
  formatDateVi,
  formatDuration,
  getIntakeStatusMeta,
  getIntakeTransitions,
  getLeadStatusMeta,
  isPlausiblePhone,
  LEAD_STATUS_META,
  normalizeProgramCode,
  pickUserActions,
  toQueryString,
} from '../crmHelpers';
import { canSeeNavItem } from '@/components/layout/navigation';

describe('lead status meta', () => {
  it('maps every backend status to a Vietnamese label and tone', () => {
    for (const s of ['New', 'Assigned', 'Contacted', 'Qualified', 'Disqualified', 'Lost', 'Recycled', 'Converted']) {
      expect(LEAD_STATUS_META[s]).toBeDefined();
    }
    expect(getLeadStatusMeta('Qualified')).toEqual({ label: 'Đủ điều kiện', tone: 'success' });
    expect(getLeadStatusMeta('Lost').tone).toBe('danger');
  });

  it('falls back to the raw code with a neutral tone for unknown statuses', () => {
    expect(getLeadStatusMeta('Nurturing')).toEqual({ label: 'Nurturing', tone: 'neutral' });
    expect(getLeadStatusMeta(null).label).toBe('—');
  });
});

describe('intake status', () => {
  it('labels and offers forward-only transitions', () => {
    expect(getIntakeStatusMeta('Open')).toEqual({ label: 'Đang mở', tone: 'success' });
    expect(getIntakeTransitions('Planned').map((t) => t.to)).toEqual(['Open', 'Archived']);
    expect(getIntakeTransitions('Open').map((t) => t.to)).toEqual(['Closed']);
    expect(getIntakeTransitions('Archived')).toEqual([]);
    expect(getIntakeTransitions('Weird')).toEqual([]);
  });
});

describe('buildLeadQuery', () => {
  it('applies defaults and drops empty values', () => {
    expect(buildLeadQuery({ q: '  ', status: '', page: null })).toEqual({ pageNumber: 1, pageSize: 20, sortBy: 'CreatedAt', sortOrder: 'desc' });
  });

  it('maps scope to mine / unassigned exclusively', () => {
    expect(buildLeadQuery({ scope: 'mine' })).toMatchObject({ mine: true });
    expect(buildLeadQuery({ scope: 'mine' }).unassigned).toBeUndefined();
    expect(buildLeadQuery({ scope: 'unassigned' })).toMatchObject({ unassigned: true });
    expect(buildLeadQuery({ scope: 'unassigned' }).mine).toBeUndefined();
  });

  it('whitelists sort fields, normalises order and caps page size', () => {
    const q = buildLeadQuery({ q: ' 0912 ', sortBy: 'DROP TABLE', sortOrder: 'ASC', page: '3', size: '500', businessUnitId: 'bu', branchId: 'br', programId: 'p' });
    expect(q).toEqual({
      searchTerm: '0912',
      sortBy: 'CreatedAt',
      sortOrder: 'asc',
      pageNumber: 3,
      pageSize: 100,
      businessUnitId: 'bu',
      branchId: 'br',
      programId: 'p',
    });
    expect(buildLeadQuery({ sortBy: 'LastInteractedAt', page: '-2' })).toMatchObject({ sortBy: 'LastInteractedAt', pageNumber: 1 });
  });

  it('serialises to a query string without false/empty flags', () => {
    expect(toQueryString(buildLeadQuery({ scope: 'mine', status: 'New' }))).toBe('pageNumber=1&pageSize=20&sortBy=CreatedAt&sortOrder=desc&status=New&mine=true');
    expect(toQueryString({ a: false, b: '', c: null, d: 0 })).toBe('d=0');
  });
});

describe('formatting', () => {
  it('formats dates as dd/MM/yyyy without timezone drift for date-only values', () => {
    expect(formatDateVi('2027-03-01')).toBe('01/03/2027');
    expect(formatDateVi('2027-03-01T00:00:00')).toBe('01/03/2027');
    expect(formatDateVi(null)).toBe('—');
    expect(formatDateVi('not a date', '')).toBe('');
  });

  it('formats durations in Vietnamese', () => {
    expect(formatDuration(125)).toBe('2 phút 5 giây');
    expect(formatDuration(600)).toBe('10 phút');
    expect(formatDuration(40)).toBe('40 giây');
    expect(formatDuration(null)).toBe('');
  });
});

describe('input helpers', () => {
  it('normalises program codes to A-Z0-9_', () => {
    expect(normalizeProgramCode('kr d4-1')).toBe('KR_D4_1');
    expect(normalizeProgramCode('Đức nghề!')).toBe('DUC_NGHE');
  });

  it('accepts plausible phone numbers only', () => {
    expect(isPlausiblePhone('0912 345 678')).toBe(true);
    expect(isPlausiblePhone('+84 912.345.678')).toBe(true);
    expect(isPlausiblePhone('12345')).toBe(false);
    expect(isPlausiblePhone('09x2345678')).toBe(false);
  });
});

describe('pickUserActions', () => {
  it('keeps only user-invocable actions in a stable order', () => {
    const picked = pickUserActions([
      { action: 'MARK_LOST', toState: 'Lost', requiresComment: false, requiresLostReason: true },
      { action: 'ASSIGN', toState: 'Assigned', requiresComment: false, requiresLostReason: false },
      { action: 'QUALIFY', toState: 'Qualified', requiresComment: false, requiresLostReason: false },
    ]);
    expect(picked.map((a) => a.action)).toEqual(['QUALIFY', 'MARK_LOST']);
    expect(pickUserActions(undefined)).toEqual([]);
  });
});

describe('crmErrorMessage', () => {
  it('surfaces server message for duplicate leads', () => {
    expect(crmErrorMessage({ status: 409, code: 'DUPLICATE_LEAD', message: 'Đã có lead LD-0001 (Nguyễn A).' })).toBe('Đã có lead LD-0001 (Nguyễn A).');
  });
  it('uses a reload hint for concurrency conflicts', () => {
    expect(crmErrorMessage({ status: 409, code: 'CONCURRENCY_CONFLICT', message: 'x' })).toMatch(/tải lại/);
  });
  it('appends the first validation detail', () => {
    expect(crmErrorMessage({ code: 'VALIDATION_ERROR', message: 'Dữ liệu không hợp lệ', details: [{ field: 'phone', message: 'Sai số' }] })).toBe('Dữ liệu không hợp lệ: Sai số');
  });
  it('handles forbidden and unknown errors', () => {
    expect(crmErrorMessage({ status: 403 })).toMatch(/không có quyền/);
    expect(crmErrorMessage(undefined, 'Lỗi chung')).toBe('Lỗi chung');
  });
});

describe('canSeeNavItem', () => {
  const has = (granted: string[]) => (p: string) => granted.includes(p);
  it('shows the Lead item for view OR own permission', () => {
    const item = { permission: null, anyPermissions: ['crm.lead.view', 'crm.lead.own'] };
    expect(canSeeNavItem(item, false, has(['crm.lead.own']))).toBe(true);
    expect(canSeeNavItem(item, false, has(['crm.lead.view']))).toBe(true);
    expect(canSeeNavItem(item, false, has([]))).toBe(false);
    expect(canSeeNavItem(item, true, has([]))).toBe(true);
  });
  it('keeps public items visible', () => {
    expect(canSeeNavItem({ permission: null }, false, has([]))).toBe(true);
  });
});
