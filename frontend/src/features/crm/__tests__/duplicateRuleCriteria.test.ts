import { describe, expect, it } from 'vitest';
import {
  criterionLabel,
  formatCriterionToken,
  parseCriteria,
  parseCriterionToken,
  ruleModules,
  serializeCriteria,
  setCriterionWindow,
  supportsCriteriaWindow,
  toggleCriterion,
  validateCriteriaWindows,
} from '@/features/party-duplicates/criteria';
import { CONTEXT_LABELS, GROUP_LABELS, OVERRIDE_PERMISSION_OPTIONS } from '@/features/party-duplicates/constants';

describe('duplicate rule criteria tokens (CR-PARTY-01)', () => {
  it('parses plain and windowed tokens, case-insensitively', () => {
    expect(parseCriterionToken('Phone')).toEqual({ name: 'Phone', windowDays: null, known: true, raw: 'Phone' });
    expect(parseCriterionToken('phone@60d')).toMatchObject({ name: 'Phone', windowDays: 60, known: true });
    expect(parseCriterionToken(' Email@7D ')).toMatchObject({ name: 'Email', windowDays: 7 });
  });

  it('keeps unknown / malformed tokens as raw without crashing', () => {
    expect(parseCriterionToken('Passport')).toMatchObject({ known: false, raw: 'Passport' });
    expect(parseCriterionToken('Phone@0d')).toMatchObject({ known: false });
    expect(parseCriterionToken('Phone@3651d')).toMatchObject({ known: false });
    expect(parseCriterionToken('Phone@abc')).toMatchObject({ known: false });
    expect(parseCriterionToken('')).toBeNull();
    expect(parseCriterionToken(null)).toBeNull();
  });

  it('round-trips through serialize, optionally dropping windows', () => {
    const tokens = ['Phone@60d', 'Email', 'Legacy'];
    expect(serializeCriteria(parseCriteria(tokens))).toEqual(tokens);
    expect(serializeCriteria(parseCriteria(tokens), false)).toEqual(['Phone', 'Email', 'Legacy']);
    expect(formatCriterionToken('Phone', 60)).toBe('Phone@60d');
    expect(formatCriterionToken('Phone', null)).toBe('Phone');
  });

  it('labels tokens for the rules table', () => {
    expect(criterionLabel('Phone@60d')).toBe('SĐT (60 ngày)');
    expect(criterionLabel('IdNumber')).toBe('CCCD / Hộ chiếu');
    expect(criterionLabel('Weird@x')).toBe('Weird@x');
  });

  it('toggles criteria and windows while preserving others', () => {
    expect(toggleCriterion(['Phone@60d'], 'Email', true)).toEqual(['Phone@60d', 'Email']);
    expect(toggleCriterion(['Phone@60d', 'Email', 'Legacy'], 'Phone', false)).toEqual(['Email', 'Legacy']);
    expect(toggleCriterion(['Phone'], 'Phone', true)).toEqual(['Phone']);
    expect(setCriterionWindow(['Phone', 'Email'], 'Phone', 30)).toEqual(['Phone@30d', 'Email']);
    expect(setCriterionWindow(['Phone@30d'], 'Phone', null)).toEqual(['Phone']);
  });

  it('only offers windows when the rule searches CRM leads', () => {
    expect(supportsCriteriaWindow(['CrmLead'])).toBe(true);
    expect(supportsCriteriaWindow(['Student', 'CrmLeadOtherBU'])).toBe(true);
    expect(supportsCriteriaWindow(['Student'])).toBe(false);
    expect(supportsCriteriaWindow(undefined)).toBe(false);
  });

  it('validates windows', () => {
    expect(validateCriteriaWindows(['Phone@60d', 'Email'])).toBeNull();
    expect(validateCriteriaWindows(['Phone@0d'])).toMatch(/1 đến 3650/);
  });

  it('classifies rules by module', () => {
    expect(ruleModules(['HRM_ONBOARD', 'HRM_EDIT'])).toEqual(['HRM']);
    expect(ruleModules(['CRM_LEAD_CREATE', 'CRM_LEAD_INGEST'])).toEqual(['CRM']);
    expect(ruleModules(['HRM_EDIT', 'CRM_CONVERT', 'NEW_CTX'])).toEqual(['HRM', 'CRM', 'OTHER']);
    expect(ruleModules(null)).toEqual([]);
  });

  it('has Vietnamese labels for the CRM contexts, groups and override permission', () => {
    expect(CONTEXT_LABELS.CRM_LEAD_CREATE).toBe('Tạo lead thủ công');
    expect(CONTEXT_LABELS.CRM_CONVERT).toBe('Tạo hồ sơ người khi chốt cơ hội');
    expect(GROUP_LABELS.CrmLead).toBe('Lead cùng khối (đang mở)');
    expect(GROUP_LABELS.CrmLeadOtherBU).toBe('Lead khối khác');
    expect(OVERRIDE_PERMISSION_OPTIONS.some((o) => o.value === 'crm.duplicate.override')).toBe(true);
  });
});
