import { describe, it, expect } from 'vitest';
import { excludeAvatarDocuments, mergeBatchRowWithProfile } from '../components/studentProfileMapping';
import type { StudentBatchRowRequest, StudentDirectoryDetail } from '../types/studentDirectory';

const PROV = '11111111-1111-1111-1111-111111111111';
const WARD = '22222222-2222-2222-2222-222222222222';
const OTHER_PROV = '33333333-3333-3333-3333-333333333333';
const SALES = '44444444-4444-4444-4444-444444444444';
const LE_PROFILE = 'c0000000-0000-0000-0000-000000000002';
const LE_GRID = 'c0000000-0000-0000-0000-000000000001';

const detail = {
  partyId: 'p-1',
  code: 'STU-2026-0001',
  status: 'Active',
  legalEntityId: LE_PROFILE,
  createdAtUtc: '2026-11-01T00:00:00',
  rowVersion: 'RV-DB',
  firstName: 'An',
  lastName: 'Nguyễn Văn',
  dateOfBirth: '2004-05-12T00:00:00',
  gender: 'Male',
  nationality: 'Hàn Quốc',
  primaryPhone: '0909000001',
  primaryEmail: 'an@example.com',
  notes: 'Ghi chú cũ',
  studyAbroadAspiration: 'Du học Hàn Quốc',
  passportNumber: 'C1234567',
  passportExpiryDate: '2030-01-01T00:00:00',
  salesOwnerEmployeeId: SALES,
  internalNotes: 'Nội bộ',
  graduationYear: 2022,
  permanentAddress: { provinceUnitId: PROV, wardUnitId: WARD, detail: '1 Lê Lợi' },
  temporaryAddress: { provinceUnitId: PROV, wardUnitId: WARD, detail: '2 Hai Bà Trưng' },
  academicResults: [{ educationLevel: 'Đại học', academicYear: 1, gpa: 8, gradingScale: 10 }],
  familyMembers: [],
  familyIncomePeriods: [],
  customFields: { leadSource: 'Facebook', extra: 'x' },
} as unknown as StudentDirectoryDetail;

const gridRow = (over: Partial<StudentBatchRowRequest> = {}): StudentBatchRowRequest =>
  ({
    rowIndex: 0,
    partyId: 'p-1',
    rowVersion: 'RV-GRID',
    firstName: 'An',
    lastName: 'Nguyễn Văn',
    dateOfBirth: '2004-05-12',
    gender: 'Male',
    phoneNumber: '0909000001',
    email: 'an@example.com',
    notes: 'Ghi chú mới',
    customFields: { leadSource: 'Zalo' },
    academicResults: [],
    legalEntityId: LE_GRID,
    permanentAddress: null,
    temporaryAddress: null,
    ...over,
  }) as StudentBatchRowRequest;

describe('mergeBatchRowWithProfile — không xoá trường lưới Nhập nhanh không quản lý', () => {
  it('giữ mã HV, quốc tịch, nguyện vọng, hộ chiếu, phân công, ghi chú nội bộ, năm tốt nghiệp', () => {
    const r = mergeBatchRowWithProfile(detail, gridRow());
    expect(r.code).toBe('STU-2026-0001');
    expect(r.nationality).toBe('Hàn Quốc');
    expect(r.studyAbroadAspiration).toBe('Du học Hàn Quốc');
    expect(r.passportNumber).toBe('C1234567');
    expect(r.passportExpiryDate).toBe('2030-01-01');
    expect(r.salesOwnerEmployeeId).toBe(SALES);
    expect(r.internalNotes).toBe('Nội bộ');
    expect(r.graduationYear).toBe(2022);
  });

  it('lấy giá trị lưới cho các trường lưới quản lý', () => {
    const r = mergeBatchRowWithProfile(detail, gridRow());
    expect(r.notes).toBe('Ghi chú mới');
    expect(r.rowVersion).toBe('RV-GRID');
  });

  it('không chuyển pháp nhân theo bộ chọn của lưới', () => {
    expect(mergeBatchRowWithProfile(detail, gridRow()).legalEntityId).toBe(LE_PROFILE);
  });

  it('địa chỉ: lưới trống thì giữ nguyên; cùng tỉnh giữ phường/xã; đổi tỉnh thì bỏ phường/xã', () => {
    expect(mergeBatchRowWithProfile(detail, gridRow()).permanentAddress).toEqual({
      provinceUnitId: PROV,
      wardUnitId: WARD,
      detail: '1 Lê Lợi',
    });
    const same = mergeBatchRowWithProfile(
      detail,
      gridRow({ permanentAddress: { provinceUnitId: PROV, wardUnitId: null, detail: '9 Mới' } })
    );
    expect(same.permanentAddress).toEqual({ provinceUnitId: PROV, wardUnitId: WARD, detail: '9 Mới' });
    const moved = mergeBatchRowWithProfile(
      detail,
      gridRow({ permanentAddress: { provinceUnitId: OTHER_PROV, wardUnitId: null, detail: '9 Mới' } })
    );
    expect(moved.permanentAddress?.wardUnitId).toBeNull();
    expect(moved.temporaryAddress?.detail).toBe('2 Hai Bà Trưng');
  });

  it('kết quả học tập: lưới trống thì giữ; trường tuỳ biến được gộp', () => {
    const r = mergeBatchRowWithProfile(detail, gridRow());
    expect(r.academicResults).toHaveLength(1);
    expect(r.customFields).toEqual({ leadSource: 'Zalo', extra: 'x' });
  });

  it('dòng chưa có rowVersion thì dùng rowVersion của hồ sơ vừa nạp', () => {
    expect(mergeBatchRowWithProfile(detail, gridRow({ rowVersion: null })).rowVersion).toBe('RV-DB');
  });
});

describe('excludeAvatarDocuments (QA 22/11/2026 — BUG-DOC-01)', () => {
  it('bỏ ảnh đại diện khỏi danh sách tài liệu đính kèm, giữ nguyên thứ tự còn lại', () => {
    const docs = [
      { documentId: 'a', documentCategory: 'Avatar' },
      { documentId: 'b', documentCategory: 'StudentProfile' },
      { documentId: 'c', documentCategory: null },
    ];
    expect(excludeAvatarDocuments(docs).map((d) => d.documentId)).toEqual(['b', 'c']);
    expect(excludeAvatarDocuments(undefined)).toEqual([]);
  });
});
