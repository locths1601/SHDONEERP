import { describe, expect, it } from 'vitest';
import {
  buildOnboardRequest, contractEndDate, firstErrorPart, initialForm, parseDraft, serializeDraft,
  syncStatusWithContract, validatePersonal, validateScreen2, type OnboardingForm, type ValidationContext,
} from '../onboardingForm';

const TODAY = '2026-11-17';
const ctx: ValidationContext = { codeRequired: false, duplicateBlockedMessage: null, positionIsFull: false, payComponents: [], today: TODAY };
const buildCtx = { selectedPerson: null, dupState: { ignoredPartyIds: [], reason: '' }, codeIsGenerated: true, positionIsFull: false, payComponents: [] };

const filled = (): OnboardingForm => {
  const f = initialForm(TODAY);
  f.personal = { ...f.personal, lastName: 'Nguyễn Văn', firstName: 'An', phoneNumber: '0912345678' };
  f.work = { ...f.work, legalEntityId: 'le', orgUnitId: 'ou', department: 'Phòng Tư vấn', orgUnitPositionId: 'pos', jobTitle: 'Tư vấn viên' };
  f.pay.draft = { ...f.pay.draft, baseSalary: 10_000_000 };
  return f;
};

describe('contractEndDate', () => {
  it('thử việc: cộng số ngày tối đa, tính cả ngày đầu', () => {
    expect(contractEndDate({ code: 'TV', name: '', isProbation: true, maxProbationDays: 60 }, '2026-11-17')).toBe('2027-01-15');
  });
  it('xác định thời hạn: cộng số tháng tối thiểu trừ một ngày', () => {
    expect(contractEndDate({ code: 'XD', name: '', minMonths: 12 }, '2026-11-17')).toBe('2027-11-16');
  });
  it('không thời hạn: để trống', () => {
    expect(contractEndDate({ code: 'KXD', name: '', hasFixedTerm: false }, '2026-11-17')).toBe('');
  });
});

describe('syncStatusWithContract', () => {
  it('HĐ thử việc → trạng thái Thử việc và giữ nguyên hình thức làm việc; HĐ chính thức → Chính thức', () => {
    const w = initialForm(TODAY).work;
    const official = syncStatusWithContract(w, { code: 'XD', name: '', isProbation: false });
    expect(official.status).toBe('Active');
    expect(official.employmentType).toBe('PERMANENT');
    const back = syncStatusWithContract({ ...official, employmentType: 'PART_TIME' }, { code: 'TV', name: '', isProbation: true });
    expect(back.status).toBe('Probation');
    expect(back.employmentType).toBe('PART_TIME');
  });
});

describe('validatePersonal', () => {
  it('bắt buộc họ đệm, tên, SĐT; kiểm tra định dạng', () => {
    const p = { ...initialForm(TODAY).personal, phoneNumber: 'abc', email: 'x@' };
    const e = validatePersonal(p, ctx);
    expect(Object.keys(e).sort()).toEqual(['personal.email', 'personal.firstName', 'personal.lastName', 'personal.phoneNumber']);
  });
  it('liên hệ khẩn cấp nhập một nửa thì báo ô còn thiếu', () => {
    const p = { ...filled().personal, emergencyContactName: 'Nguyễn Thị B' };
    expect(validatePersonal(p, ctx)['personal.emergencyContactPhone']).toBeTruthy();
  });
  it('ngày cấp CCCD phải sau ngày sinh và không sau hôm nay', () => {
    const p = { ...filled().personal, citizenId: '001095012345', dateOfBirth: '1995-05-15', citizenIdIssueDate: '1990-01-01' };
    expect(validatePersonal(p, ctx)['personal.citizenIdIssueDate']).toMatch(/sau ngày sinh/);
    expect(validatePersonal({ ...p, citizenIdIssueDate: '2027-01-01' }, ctx)['personal.citizenIdIssueDate']).toMatch(/hôm nay/);
  });
  it('CCCD phải 12 số (hoặc CMND 9 số) — cùng quy tắc thẻ Lý lịch', () => {
    const p = filled().personal;
    for (const bad of ['12345', '0790950012345', '07909500123A']) {
      expect(validatePersonal({ ...p, citizenId: bad }, ctx)['personal.citizenId']).toMatch(/12 chữ số/);
    }
    for (const good of ['079095001234', '123456789', '']) {
      expect(validatePersonal({ ...p, citizenId: good }, ctx)['personal.citizenId']).toBeUndefined();
    }
  });
  it('chưa có công thức mã thì bắt buộc mã; kết quả trùng chưa xử lý thì chặn', () => {
    const e = validatePersonal(filled().personal, { ...ctx, codeRequired: true, duplicateBlockedMessage: 'Có người trùng CCCD.' });
    expect(e['personal.employeeCode']).toBeTruthy();
    expect(e['personal.duplicates']).toBe('Có người trùng CCCD.');
  });
});

describe('validateScreen2', () => {
  it('form đủ thì không lỗi', () => {
    expect(validateScreen2(filled(), ctx)).toEqual({});
  });
  it('thiếu đơn vị, lương chưa nhập, HĐ hết hạn trước hiệu lực → lỗi đúng phần, cuộn tới "work" trước', () => {
    const f = filled();
    f.work.orgUnitId = '';
    f.pay.draft.baseSalary = null;
    f.contract.effectiveTo = '2026-01-01';
    const e = validateScreen2(f, ctx);
    expect(e['work.orgUnitId']).toBeTruthy();
    expect(e['work.orgUnitPositionId']).toBeUndefined();
    expect(e['contract.effectiveTo']).toBeTruthy();
    expect(e['pay.draft']).toBeTruthy();
    expect(firstErrorPart(e)).toBe('work');
  });
  it('tắt hợp đồng / lương thì không kiểm tra hai phần đó', () => {
    const f = filled();
    f.contract = { ...f.contract, include: false, effectiveFrom: '' };
    f.pay = { ...f.pay, include: false, packageName: '', draft: { ...f.pay.draft, baseSalary: null } };
    expect(validateScreen2(f, ctx)).toEqual({});
  });
  it('chức vụ đủ định biên thì bắt buộc lý do', () => {
    expect(validateScreen2(filled(), { ...ctx, positionIsFull: true })['work.overQuotaReason']).toBeTruthy();
  });
});

describe('buildOnboardRequest', () => {
  it('mã tự cấp → không gửi mã; số HĐ trống → gửi trống để backend tự cấp; nơi cấp không tự điền', () => {
    const f = filled();
    f.personal.citizenId = '001095012345';
    const r = buildOnboardRequest(f, buildCtx);
    expect(r.employee.employeeCode).toBe('');
    expect(r.employee.citizenIdIssuingAuthority).toBeUndefined();
    expect(r.contract?.contractNumber).toBe('');
    expect(r.contract?.status).toBe('Signed');
    expect(r.compensation?.components[0]).toMatchObject({ componentType: 'BaseSalary', amount: 10_000_000 });
    expect(r.addresses).toEqual([]);
  });
  it('không có CCCD thì bỏ ngày cấp / nơi cấp; liên hệ khẩn cấp đủ tên + SĐT mới gửi', () => {
    const f = filled();
    f.personal = { ...f.personal, citizenIdIssueDate: '2020-01-01', citizenIdIssuingAuthority: 'Cục CS', emergencyContactName: 'B', emergencyContactPhone: '0987654321', permanentAddress: 'Hà Nội' };
    const r = buildOnboardRequest(f, buildCtx);
    expect(r.employee.citizenIdIssueDate).toBeUndefined();
    expect(r.employee.citizenIdIssuingAuthority).toBeUndefined();
    expect(r.addresses.map((a) => a.addressType)).toEqual(['PermanentResidence', 'EmergencyContact']);
  });
  it('không nhận lead thì gửi hạn mức 0; tắt HĐ / lương thì không gửi', () => {
    const f = filled();
    f.sales.isSalesman = false;
    f.contract.include = false;
    f.pay.include = false;
    const r = buildOnboardRequest(f, buildCtx);
    expect(r.employee.maxActiveLeads).toBe(0);
    expect(r.employee.isAutoLeadAssigned).toBe(false);
    expect(r.contract).toBeUndefined();
    expect(r.compensation).toBeUndefined();
  });
  it('tái tuyển dụng gửi rehireEmployeeId và không gửi mã', () => {
    const f = filled();
    f.personal.employeeCode = 'abc';
    const r = buildOnboardRequest(f, {
      ...buildCtx, codeIsGenerated: false,
      selectedPerson: { mode: 'rehire', partyId: 'p1', fullName: 'X', groupLabel: '', employeeId: 'e1', employeeCode: 'SHD1' },
    });
    expect(r.employee.employeeCode).toBe('');
    expect(r.rehireEmployeeId).toBe('e1');
    expect(r.existingPartyId).toBeUndefined();
  });
  it('đóng gói đầy đủ địa chỉ Geography, liên hệ công việc, pháp lý/ngân hàng, người phụ thuộc và trình độ', () => {
    const f = filled();
    f.personal.permanentProvinceUnitId = 'prov-1';
    f.personal.permanentWardUnitId = 'ward-1';
    f.personal.permanentAddress = '12 Lê Lợi';
    f.personal.religionItemId = 'rel-1';
    f.personal.maritalStatusItemId = 'ms-1';
    f.personal.includeSecondaryAddress = true;
    f.personal.secondaryAddressType = 'TemporaryResidence';
    f.personal.secondaryProvinceUnitId = 'prov-2';
    f.personal.secondaryAddress = '45 Nguyễn Huệ';
    f.personal.dependents = [
      { fullName: 'Nguyễn Bé B', relationship: 'CHILD', dateOfBirth: '2020-01-01', citizenId: '', phoneNumber: '', isTaxDependent: true, taxDependentFrom: '2026-01-01', taxDependentTo: '', notes: '' },
    ];
    f.personal.educations = [
      { level: 'BACHELOR', title: 'Cử nhân QTKD', major: 'QTKD', school: 'ĐH Kinh tế', graduationYear: '2020', classification: 'Giỏi', isHighest: true, notes: '' },
    ];
    f.work.workEmail = 'an.nv@shdcorp.vn';
    f.work.workPhone = '0909123456';
    f.work.taxCode = '8123456789';
    f.work.bankName = 'Vietcombank';
    f.work.bankAccountNumber = '0071001234567';

    const r = buildOnboardRequest(f, { ...buildCtx, canEditPii: true });
    expect(r.addresses).toHaveLength(2);
    expect(r.employee.religionItemId).toBe('rel-1');
    expect(r.employee.maritalStatusItemId).toBe('ms-1');
    expect(r.addresses[0]).toMatchObject({ addressType: 'PermanentResidence', provinceUnitId: 'prov-1', wardUnitId: 'ward-1' });
    expect(r.addresses[1]).toMatchObject({ addressType: 'TemporaryResidence', provinceUnitId: 'prov-2' });
    expect(r.workEmail).toBe('an.nv@shdcorp.vn');
    expect(r.workPhone).toBe('0909123456');
    expect(r.legalIdentifiers).toMatchObject({ taxCode: '8123456789', bankName: 'Vietcombank', bankAccountNumber: '0071001234567' });
    expect(r.dependents).toHaveLength(1);
    expect(r.educations?.[0]).toMatchObject({ level: 'BACHELOR', graduationYear: 2020, isHighest: true });

    const restricted = buildOnboardRequest(f, { ...buildCtx, canEditPii: false });
    expect(restricted.legalIdentifiers).toBeUndefined();
  });
});

describe('parseDraft', () => {
  it('đọc lại đúng bản nháp vừa lưu', () => {
    const f = filled();
    const json = serializeDraft({ screen: 2, form: f, selectedPerson: null, dupState: { ignoredPartyIds: ['x'], reason: 'khác người' } });
    const d = parseDraft(json, initialForm(TODAY));
    expect(d.screen).toBe(2);
    expect(d.form).toEqual(f);
    expect(d.dupState.ignoredPartyIds).toEqual(['x']);
  });
  it('đọc được bản nháp do màn cũ lưu (v1)', () => {
    const json = JSON.stringify({
      v: 1, currentStep: 2,
      personalData: { lastName: 'Trần', firstName: 'Bình', phoneNumber: '0900000000', currentAddress: 'bỏ qua' },
      assignmentData: { legalEntityId: 'le' },
      contractData: { includeContract: false, contractType: 'XD' },
      compensationData: { includeCompensation: true, packageName: 'Gói A' },
      compDraft: { baseSalary: 9_000_000, allowances: [], insuranceOverride: null, insuranceReason: '' },
      salesData: { isSalesman: false },
      checklist: { ndaSigned: true },
    });
    const d = parseDraft(json, initialForm(TODAY));
    expect(d.screen).toBe(2);
    expect(d.form.personal.firstName).toBe('Bình');
    expect(d.form.work.legalEntityId).toBe('le');
    expect(d.form.contract.include).toBe(false);
    expect(d.form.contract.contractType).toBe('XD');
    expect(d.form.pay.packageName).toBe('Gói A');
    expect(d.form.pay.draft.baseSalary).toBe(9_000_000);
    expect(d.form.sales.isSalesman).toBe(false);
  });
});
