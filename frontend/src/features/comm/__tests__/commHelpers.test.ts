import { describe, expect, it } from 'vitest';
import {
  bodyCounter,
  buildBrandRequest,
  buildMergeToken,
  buildTemplateRequest,
  canUseSmsFallback,
  checkTemplateContent,
  commErrorDetails,
  commErrorMessage,
  countTemplateFilters,
  currentVersionLabel,
  describeSubmitOutcome,
  draftMode,
  EMPTY_IDENTITY,
  EMPTY_TEMPLATE_META,
  getMessageClassMeta,
  getVersionStatusMeta,
  insertMergeToken,
  measureSms,
  mergeFieldErrors,
  normalizeBrandCode,
  normalizeTemplateCode,
  parseTemplateQuery,
  pendingVersion,
  providersForChannel,
  renderWithSamples,
  resolveCommTab,
  subjectCounter,
  usedMergeFields,
  validateBrand,
  validateConfigJson,
  validateIdentity,
  validateTemplateMeta,
  EMPTY_BRAND,
} from '../helpers';
import type { CommTemplateVersionDto } from '../types';

const ALLOWED = ['lead.fullName', 'owner.phone', 'unsubscribe.url', 'brand.name'];
const v = (versionNo: number, status: string): CommTemplateVersionDto => ({ id: `v${versionNo}`, versionNo, body: 'x', status, createdAtUtc: '2026-12-01T00:00:00' });

describe('merge token insertion', () => {
  it('builds plain and default tokens (strips quotes from default)', () => {
    expect(buildMergeToken('lead.fullName')).toBe('{{lead.fullName}}');
    expect(buildMergeToken('owner.phone', ' 1900 "6868" ')).toBe('{{owner.phone | default: "1900 6868"}}');
  });

  it('inserts at cursor and returns cursor after token', () => {
    const r = insertMergeToken('Chào , hẹn gặp', 5, 5, '{{lead.fullName}}');
    expect(r.text).toBe('Chào {{lead.fullName}}, hẹn gặp');
    expect(r.cursor).toBe(5 + '{{lead.fullName}}'.length);
  });

  it('replaces the selected range', () => {
    expect(insertMergeToken('Chào BẠN!', 5, 8, '{{lead.fullName}}').text).toBe('Chào {{lead.fullName}}!');
  });

  it('appends when selection unknown and clamps out-of-range positions', () => {
    expect(insertMergeToken('abc', null, null, 'X')).toEqual({ text: 'abcX', cursor: 4 });
    expect(insertMergeToken('abc', 99, 120, 'X')).toEqual({ text: 'abcX', cursor: 4 });
    expect(insertMergeToken('abc', 2, 1, 'X').text).toBe('abXc');
  });

  it('lists used fields and validates syntax / allowlist like backend', () => {
    const text = 'Hi {{ lead.fullName }} {{owner.phone | default: "1900"}} {{lead.fullName}}';
    expect(usedMergeFields(text)).toEqual(['lead.fullName', 'owner.phone']);
    expect(mergeFieldErrors('Nội dung', text, ALLOWED)).toEqual([]);
    expect(mergeFieldErrors('Nội dung', '{{lead.secret}}', ALLOWED)[0]).toContain('không thuộc danh sách');
    expect(mergeFieldErrors('Nội dung', '{{lead}} {{ bad syntax }}', ALLOWED)).toHaveLength(2);
    // allowlist chưa tải → chỉ kiểm cú pháp
    expect(mergeFieldErrors('Nội dung', '{{lead.secret}}', null)).toEqual([]);
  });

  it('renders samples / defaults', () => {
    expect(renderWithSamples('A {{lead.fullName}} {{owner.phone | default: "1900"}}', { 'lead.fullName': 'An' })).toBe('A An 1900');
  });
});

describe('counters & SMS segments (mirror CommMergeFields.SmsMeasure)', () => {
  it('GSM: 160 single, 153 per segment', () => {
    expect(measureSms('')).toMatchObject({ segments: 0, unicode: false });
    expect(measureSms('a'.repeat(160))).toMatchObject({ segments: 1, unicode: false, perSegment: 160 });
    expect(measureSms('a'.repeat(161))).toMatchObject({ segments: 2, perSegment: 153 });
    expect(measureSms('a'.repeat(307)).segments).toBe(3);
  });

  it('Unicode (Vietnamese diacritics): 70 single, 67 per segment', () => {
    expect(measureSms('ạ'.repeat(70))).toMatchObject({ segments: 1, unicode: true });
    expect(measureSms('ạ'.repeat(71))).toMatchObject({ segments: 2, perSegment: 67 });
  });

  it('subject / ZNS / SMS counters set tone', () => {
    expect(subjectCounter('x'.repeat(201)).tone).toBe('error');
    expect(subjectCounter('x'.repeat(10))).toEqual({ text: '10/200', tone: 'ok' });
    expect(bodyCounter('Zns', 'x'.repeat(401)).tone).toBe('error');
    expect(bodyCounter('Zns', 'x'.repeat(380)).tone).toBe('warn');
    expect(bodyCounter('Sms', 'Xin chao {{lead.fullName}}', { 'lead.fullName': 'An' }).text).toBe('1 đoạn · 11 ký tự không dấu');
    expect(bodyCounter('Sms', 'Xin chào bạn').tone).toBe('warn');
  });

  it('checkTemplateContent enforces BR-CRM-039 / limits', () => {
    expect(checkTemplateContent('Email', 'Marketing', 'Hi', 'Body', ALLOWED).errors.join(' ')).toContain('unsubscribe.url');
    expect(checkTemplateContent('Email', 'Marketing', 'Hi', 'Body {{unsubscribe.url}}', ALLOWED).errors).toEqual([]);
    expect(checkTemplateContent('Email', 'Transactional', '', 'Body', ALLOWED).errors).toContain('Email cần tiêu đề.');
    expect(checkTemplateContent('Zns', 'Transactional', null, 'x'.repeat(401), ALLOWED).errors[0]).toContain('ZNS tối đa 400');
    const sms = checkTemplateContent('Sms', 'CustomerCare', 'Subj', 'ạ'.repeat(80), ALLOWED);
    expect(sms.errors).toEqual([]);
    expect(sms.warnings).toHaveLength(3);
  });

  it('SMS fallback only for non-Marketing ZNS', () => {
    expect(canUseSmsFallback('Zns', 'Transactional')).toBe(true);
    expect(canUseSmsFallback('Zns', 'Marketing')).toBe(false);
    expect(canUseSmsFallback('Email', 'Transactional')).toBe(false);
  });
});

describe('status labels & versions', () => {
  it('maps version / class meta with fallback', () => {
    expect(getVersionStatusMeta('PendingApproval')).toEqual({ label: 'Chờ duyệt', tone: 'warning' });
    expect(getVersionStatusMeta('Approved').tone).toBe('success');
    expect(getVersionStatusMeta('Rejected').tone).toBe('danger');
    expect(getVersionStatusMeta('Weird')).toEqual({ label: 'Weird', tone: 'neutral' });
    expect(getMessageClassMeta('Marketing').label).toBe('Marketing');
    expect(currentVersionLabel(3)).toBe('Đang dùng v3');
    expect(currentVersionLabel(null)).toBe('Chưa có bản duyệt');
  });

  it('draftMode follows latest version', () => {
    expect(draftMode({ status: 'Active', versions: [v(2, 'Draft'), v(1, 'Approved')] })).toBe('edit');
    expect(draftMode({ status: 'Active', versions: [v(2, 'Rejected')] })).toBe('edit');
    expect(draftMode({ status: 'Active', versions: [v(2, 'Approved'), v(1, 'Superseded')] })).toBe('newVersion');
    expect(draftMode({ status: 'Active', versions: [v(2, 'PendingApproval')] })).toBe('locked');
    expect(draftMode({ status: 'Archived', versions: [v(1, 'Draft')] })).toBe('archived');
    expect(pendingVersion({ versions: [v(3, 'Draft'), v(2, 'PendingApproval')] })?.versionNo).toBe(2);
  });

  it('describes submit outcome', () => {
    expect(describeSubmitOutcome(2, 'Approved')).toContain('tự duyệt');
    expect(describeSubmitOutcome(2, 'PendingApproval')).toBe('Đã gửi duyệt v2.');
  });
});

describe('query params parsing', () => {
  it('parses known values, defaults and ignores junk', () => {
    const q = parseTemplateQuery(new URLSearchParams('q= chao &ch=Zns&brand=shd_korea&cls=Marketing&st=All&pending=1&page=3&size=50'));
    expect(q).toEqual({ searchTerm: 'chao', channel: 'Zns', brandCode: 'SHD_KOREA', messageClass: 'Marketing', status: 'All', pendingApprovalOnly: true, pageNumber: 3, pageSize: 50 });
    const d = parseTemplateQuery(new URLSearchParams('ch=Fax&cls=Spam&st=Deleted&page=-1&size=7'));
    expect(d).toEqual({ searchTerm: undefined, channel: undefined, brandCode: undefined, messageClass: undefined, status: 'Active', pendingApprovalOnly: undefined, pageNumber: 1, pageSize: 20 });
    expect(countTemplateFilters(q)).toBe(5);
    expect(countTemplateFilters(d)).toBe(0);
  });

  it('resolves tab by permission', () => {
    expect(resolveCommTab(null, true, true)).toBe('templates');
    expect(resolveCommTab('brands', true, true)).toBe('brands');
    expect(resolveCommTab('brands', true, false)).toBe('templates');
    expect(resolveCommTab(null, false, true)).toBe('brands');
    expect(resolveCommTab('identities', false, true)).toBe('identities');
  });
});

describe('brand / identity / template meta forms', () => {
  it('normalizes codes', () => {
    expect(normalizeBrandCode('shd korea-1')).toBe('SHDKOREA1');
    expect(normalizeTemplateCode('kr welcome-email_1')).toBe('KRWELCOME-EMAIL_1');
  });

  it('validates brand and builds payload', () => {
    const e = validateBrand({ ...EMPTY_BRAND, code: 'A', smsSignature: 'x'.repeat(31) });
    expect(Object.keys(e).sort()).toEqual(['code', 'legalEntityId', 'name', 'smsSignature']);
    const p = buildBrandRequest({ ...EMPTY_BRAND, code: 'SHD_KOREA', name: ' SHD Korea ', legalEntityId: 'le1', emailFooterHtml: '  ' }, null, null);
    expect(p).toMatchObject({ code: 'SHD_KOREA', name: 'SHD Korea', emailFooterHtml: null, smsSignature: null });
  });

  it('validates config JSON like backend (secretRef only)', () => {
    expect(validateConfigJson('')).toBeNull();
    expect(validateConfigJson('{"secretRef":"Comm:Zalo","oaId":"1"}')).toBeNull();
    expect(validateConfigJson('[1]')).toContain('object JSON');
    expect(validateConfigJson('{oops')).toContain('JSON hợp lệ');
    expect(validateConfigJson('{"apiKey":"x"}')).toContain('Không lưu bí mật');
    expect(validateConfigJson('{"access-token":"x"}')).toContain('access-token');
  });

  it('validates identity provider per channel and email address', () => {
    expect(providersForChannel('Email')).toEqual(['Sandbox', 'SmtpQueue']);
    expect(providersForChannel('Sms')).toEqual(['Sandbox']);
    const e = validateIdentity({ ...EMPTY_IDENTITY, brandCode: 'B', channel: 'Sms', providerCode: 'SmtpQueue', senderAddress: 'SHD', displayName: 'SHD' });
    expect(e.providerCode).toContain('SmtpQueue');
    expect(validateIdentity({ ...EMPTY_IDENTITY, brandCode: 'B', senderAddress: 'not-mail', displayName: 'x' }).senderAddress).toContain('email');
    expect(validateIdentity({ ...EMPTY_IDENTITY, brandCode: 'B', senderAddress: 'a@shd.vn', displayName: 'x' })).toEqual({});
  });

  it('validates template meta and drops fallback when not allowed', () => {
    const base = { ...EMPTY_TEMPLATE_META, code: 'KR_WELCOME', name: 'Welcome' };
    expect(validateTemplateMeta(base)).toEqual({});
    expect(validateTemplateMeta({ ...base, channel: 'Zns', messageClass: 'Marketing', allowSmsFallback: true }).allowSmsFallback).toBeDefined();
    expect(validateTemplateMeta({ ...base, channel: 'Zns', allowSmsFallback: true }).fallbackTemplateId).toBeDefined();
    const req = buildTemplateRequest({ ...base, channel: 'Email', allowSmsFallback: true, fallbackTemplateId: 'x' }, { subject: 'S', body: 'B' });
    expect(req).toMatchObject({ allowSmsFallback: false, fallbackTemplateId: null, brandCode: null, subject: 'S', body: 'B' });
  });
});

describe('error messages', () => {
  it('prefers message, then details; maps known codes', () => {
    expect(commErrorMessage({ code: 'COMM_SELF_APPROVAL' })).toContain('BR-CRM-039');
    expect(commErrorMessage({ code: 'CONCURRENCY_CONFLICT', message: 'x' })).toContain('người khác cập nhật');
    expect(commErrorMessage({ code: 'VALIDATION_ERROR', details: [{ message: 'a' }] })).toBe('a');
    expect(commErrorMessage(null, 'fb')).toBe('fb');
    expect(commErrorDetails({ details: [{ message: 'a' }, { message: 'a' }, {}] })).toEqual(['a']);
  });
});
