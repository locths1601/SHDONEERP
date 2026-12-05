/**
 * Chuyển đổi dùng chung cho hồ sơ học viên: chi tiết (API) ⇄ giá trị form ⇄ payload cập nhật.
 * Form Sửa (StudentProfileDrawer) và chế độ Sửa trên lưới (StudentGridEditor) dùng CÙNG các hàm này
 * vì PUT /students/{id} ghi đè toàn bộ hồ sơ — thiếu một trường là trường đó bị xoá.
 */
import type { StudentProfileFormValues } from './StudentProfileForm';
import type {
  StudentAcademicResult,
  StudentDirectoryDetail,
  StudentFamilyIncomePeriod,
  StudentFamilyMember,
  StudentBatchRowRequest,
  StudentProfileRequest,
} from '../types/studentDirectory';

/**
 * Tài liệu đính kèm của hồ sơ = mọi tài liệu liên kết TRỪ ảnh đại diện (DocumentCategory "Avatar").
 * API tài liệu trả cả ảnh đại diện (backend dùng để lấy avatar hiện hành) — QA 22/11/2026 (BUG-DOC-01):
 * hiển thị avatar trong tab "Tài liệu đính kèm" (kèm nút Gỡ liên kết) và đếm sai số tài liệu.
 */
export const excludeAvatarDocuments = <T extends { documentCategory?: string | null }>(docs: T[] | undefined | null): T[] =>
  (docs ?? []).filter((d) => (d.documentCategory ?? '').toLowerCase() !== 'avatar');

export const toGuidOrNull = (val?: string | null): string | null => {
  if (!val) return null;
  const trimmed = val.trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
};

export const formatMonthYearToIso = (val?: string | null): string | null => {
  if (!val) return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}/.test(trimmed)) {
    return trimmed.length === 7 ? `${trimmed}-01` : trimmed;
  }
  const parts = trimmed.split('/');
  if (parts.length === 2) {
    const month = parts[0].padStart(2, '0');
    const year = parts[1];
    return `${year}-${month}-01`;
  }
  return null;
};

export const toPayload = (
  values: StudentProfileFormValues,
  rowVersion?: string | null
): StudentProfileRequest & { rowVersion?: string } => {
  const payload: StudentProfileRequest & { rowVersion?: string } = {
    code: values.code?.trim() || null,
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    dateOfBirth: values.dateOfBirth ? values.dateOfBirth : null,
    gender: values.gender || null,
    nationality: values.nationality?.trim() || null,
    phoneNumber: values.phoneNumber?.trim() || null,
    email: values.email?.trim() || null,
    identificationType: values.identificationType || null,
    identificationNumber: values.identificationNumber?.trim() || null,
    educationLevelItemId: toGuidOrNull(values.educationLevelItemId),
    degreeItemId: toGuidOrNull(values.degreeItemId),
    schoolItemId: toGuidOrNull(values.schoolItemId),
    additionalCertificates: values.additionalCertificates?.trim() || null,
    ethnicityItemId: toGuidOrNull(values.ethnicityItemId),
    maritalStatusItemId: toGuidOrNull(values.maritalStatusItemId),
    lastContactDate: values.lastContactDate ? values.lastContactDate : null,
    emergencyContact1Name: values.emergencyContact1Name?.trim() || null,
    emergencyContact1Phone: values.emergencyContact1Phone?.trim() || null,
    emergencyContact2Name: values.emergencyContact2Name?.trim() || null,
    emergencyContact2Phone: values.emergencyContact2Phone?.trim() || null,
    notes: values.notes?.trim() || null,
    legalEntityId: values.legalEntityId,
    businessUnitId: toGuidOrNull(values.businessUnitId),
    branchId: toGuidOrNull(values.branchId),
    studyAbroadAspiration: values.studyAbroadAspiration?.trim() || null,
    expectedDepartureMonth: formatMonthYearToIso(values.expectedDepartureMonth),
    enrollmentDate: values.enrollmentDate?.trim() || null,
    trainingStatusItemId: toGuidOrNull(values.trainingStatusItemId),
    replaceTrackingFields: true,
    highSchoolAbsentDays:
      values.highSchoolAbsentDays !== '' && values.highSchoolAbsentDays !== undefined && values.highSchoolAbsentDays !== null
        ? Number(values.highSchoolAbsentDays)
        : null,
    intakeTermItemId: toGuidOrNull(values.intakeTermItemId),
    targetSchoolItemId: toGuidOrNull(values.targetSchoolItemId),
    visaResult: values.visaResult || null,
    visaResultDate: values.visaResultDate?.trim() || null,
    departureDate: values.departureDate?.trim() || null,
    passportNumber: values.passportNumber?.trim() || null,
    passportExpiryDate: values.passportExpiryDate?.trim() || null,
    processingStaffEmployeeId: toGuidOrNull(values.processingStaffEmployeeId),
    processingStaffUserId: toGuidOrNull(values.processingStaffUserId),
    salesOwnerEmployeeId: toGuidOrNull(values.salesOwnerEmployeeId),
    salesOwnerUserId: toGuidOrNull(values.salesOwnerUserId),
    internalNotes: values.internalNotes?.trim() || null,
    graduationYear: values.graduationYear ? Number(values.graduationYear) : null,
    highSchoolGpaGrade10: values.highSchoolGpaGrade10 !== '' && values.highSchoolGpaGrade10 !== undefined && values.highSchoolGpaGrade10 !== null ? Number(values.highSchoolGpaGrade10) : null,
    highSchoolGpaGrade11: values.highSchoolGpaGrade11 !== '' && values.highSchoolGpaGrade11 !== undefined && values.highSchoolGpaGrade11 !== null ? Number(values.highSchoolGpaGrade11) : null,
    highSchoolGpaGrade12: values.highSchoolGpaGrade12 !== '' && values.highSchoolGpaGrade12 !== undefined && values.highSchoolGpaGrade12 !== null ? Number(values.highSchoolGpaGrade12) : null,
    academicResults: (values.academicResults || []).map((ar: StudentAcademicResult) => ({
      educationLevel: ar.educationLevel || 'Đại học',
      academicYear: Number(ar.academicYear) || 1,
      gpa: Number(ar.gpa) || 0,
      gradingScale: Number(ar.gradingScale || 10),
      schoolName: ar.schoolName?.trim() || null,
      majorName: ar.majorName?.trim() || null,
    })),
    familyMembers: (values.familyMembers || []).map((m: StudentFamilyMember) => ({
      fullName: m.fullName?.trim() || '',
      relationshipItemId: toGuidOrNull(m.relationshipItemId) || 'f5722b01-9612-4153-9915-8a61a0cb9397',
      dateOfBirth: m.dateOfBirth && m.dateOfBirth.length === 10 ? m.dateOfBirth : null,
      occupation: m.occupation?.trim() || null,
      phoneNumber: m.phoneNumber?.trim() || null,
      notes: m.notes?.trim() || null,
    })),
    familyIncomePeriods: (values.familyIncomePeriods || []).map((p: StudentFamilyIncomePeriod) => ({
      incomeYear: Number(p.incomeYear) || new Date().getFullYear(),
      totalIncome: Number(p.totalIncome) || 0,
      currencyCode: p.currencyCode?.trim() || 'VND',
      periodFromMonth: formatMonthYearToIso(p.periodFromMonth) || `${p.incomeYear || 2025}-01-01`,
      periodToMonth: formatMonthYearToIso(p.periodToMonth) || `${p.incomeYear || 2025}-12-01`,
    })),
    permanentAddress: values.permanentAddress
      ? {
          provinceUnitId: values.permanentAddress.provinceUnitId || null,
          wardUnitId: values.permanentAddress.wardUnitId || null,
          detail: values.permanentAddress.detail?.trim() || null,
        }
      : null,
    temporaryAddress: values.temporaryAddress
      ? {
          provinceUnitId: values.temporaryAddress.provinceUnitId || null,
          wardUnitId: values.temporaryAddress.wardUnitId || null,
          detail: values.temporaryAddress.detail?.trim() || null,
        }
      : null,
    customFields: values.customFields ?? null,
  };

  if (rowVersion) payload.rowVersion = rowVersion;

  return payload;
};

export const detailToFormValues = (detail: StudentDirectoryDetail): Partial<StudentProfileFormValues> => {
  return {
    code: detail.code ?? '',
    firstName: detail.firstName ?? '',
    lastName: detail.lastName ?? '',
    dateOfBirth: detail.dateOfBirth ?? '',
    gender: detail.gender ?? '',
    nationality: detail.nationality ?? 'Việt Nam',
    phoneNumber: detail.primaryPhone ?? '',
    email: detail.primaryEmail ?? '',
    identificationType: 'CitizenId',
    identificationNumber: '',
    educationLevelItemId: detail.educationLevelItemId ?? '',
    degreeItemId: detail.degreeItemId ?? '',
    schoolItemId: detail.schoolItemId ?? '',
    additionalCertificates: detail.additionalCertificates ?? '',
    ethnicityItemId: detail.ethnicityItemId ?? '',
    maritalStatusItemId: detail.maritalStatusItemId ?? '',
    lastContactDate: detail.lastContactDate ?? '',
    emergencyContact1Name: detail.emergencyContact1Name ?? '',
    emergencyContact1Phone: detail.emergencyContact1Phone ?? '',
    emergencyContact2Name: detail.emergencyContact2Name ?? '',
    emergencyContact2Phone: detail.emergencyContact2Phone ?? '',
    notes: detail.notes ?? '',
    legalEntityId: detail.legalEntityId,
    businessUnitId: detail.businessUnitId ?? '',
    branchId: detail.branchId ?? '',
    permanentAddress: {
      provinceUnitId: detail.permanentAddress?.provinceUnitId ?? '',
      wardUnitId: detail.permanentAddress?.wardUnitId ?? '',
      detail: detail.permanentAddress?.detail ?? '',
    },
    temporaryAddress: {
      provinceUnitId: detail.temporaryAddress?.provinceUnitId ?? '',
      wardUnitId: detail.temporaryAddress?.wardUnitId ?? '',
      detail: detail.temporaryAddress?.detail ?? '',
    },
    studyAbroadAspiration: detail.studyAbroadAspiration ?? '',
    expectedDepartureMonth: detail.expectedDepartureMonth ? (detail.expectedDepartureMonth.includes('-') ? `${detail.expectedDepartureMonth.slice(5, 7)}/${detail.expectedDepartureMonth.slice(0, 4)}` : detail.expectedDepartureMonth) : '',
    enrollmentDate: detail.enrollmentDate ? detail.enrollmentDate.slice(0, 10) : '',
    trainingStatusItemId: detail.trainingStatusItemId ?? '',
    highSchoolAbsentDays: detail.highSchoolAbsentDays ?? '',
    intakeTermItemId: detail.intakeTermItemId ?? '',
    targetSchoolItemId: detail.targetSchoolItemId ?? '',
    visaResult: detail.visaResult ?? '',
    visaResultDate: detail.visaResultDate ? detail.visaResultDate.slice(0, 10) : '',
    departureDate: detail.departureDate ? detail.departureDate.slice(0, 10) : '',
    passportNumber: detail.passportNumber && detail.passportNumber !== '***' ? detail.passportNumber : '',
    passportExpiryDate: detail.passportExpiryDate ? detail.passportExpiryDate.slice(0, 10) : '',
    processingStaffEmployeeId: detail.processingStaffEmployeeId ?? '',
    processingStaffUserId: detail.processingStaffUserId ?? '',
    salesOwnerEmployeeId: detail.salesOwnerEmployeeId ?? '',
    salesOwnerUserId: detail.salesOwnerUserId ?? '',
    internalNotes: detail.internalNotes ?? '',
    graduationYear: detail.graduationYear ?? '',
    highSchoolGpaGrade10: detail.highSchoolGpaGrade10 ?? '',
    highSchoolGpaGrade11: detail.highSchoolGpaGrade11 ?? '',
    highSchoolGpaGrade12: detail.highSchoolGpaGrade12 ?? '',
    academicResults: detail.academicResults ?? [],
    familyMembers: detail.familyMembers ?? [],
    customFields: detail.customFields ?? {},
    familyIncomePeriods: (detail.familyIncomePeriods ?? []).map((p: StudentFamilyIncomePeriod) => ({
      ...p,
      periodFromMonth: p.periodFromMonth && p.periodFromMonth.includes('-') ? `${p.periodFromMonth.slice(5, 7)}/${p.periodFromMonth.slice(0, 4)}` : p.periodFromMonth,
      periodToMonth: p.periodToMonth && p.periodToMonth.includes('-') ? `${p.periodToMonth.slice(5, 7)}/${p.periodToMonth.slice(0, 4)}` : p.periodToMonth,
    })),
  };
};

/**
 * Ghép một dòng của lưới Nhập nhanh vào hồ sơ đầy đủ trước khi gửi PUT /students/batch (ghi đè toàn bộ).
 * - Trường lưới có thì lấy theo lưới; trường lưới không có (mã HV, CCCD, nguyện vọng, hộ chiếu, phân công…) giữ theo hồ sơ.
 * - Pháp nhân luôn giữ theo hồ sơ (không chuyển pháp nhân theo bộ chọn của lưới).
 * - Địa chỉ: lưới không nhập => giữ nguyên; cùng tỉnh => giữ phường/xã đang có.
 * - Kết quả học tập: lưới trống => giữ nguyên; trường tuỳ biến: gộp.
 */
export const mergeBatchRowWithProfile = (
  detail: StudentDirectoryDetail,
  row: StudentBatchRowRequest
): StudentBatchRowRequest => {
  const full = toPayload(detailToFormValues(detail) as StudentProfileFormValues) as StudentBatchRowRequest;
  const mergeAddress = (
    gridAddr: StudentBatchRowRequest['permanentAddress'],
    fullAddr: StudentBatchRowRequest['permanentAddress']
  ) => {
    if (!gridAddr) return fullAddr ?? null;
    const sameProvince = Boolean(gridAddr.provinceUnitId) && gridAddr.provinceUnitId === fullAddr?.provinceUnitId;
    return { ...gridAddr, wardUnitId: sameProvince ? fullAddr?.wardUnitId ?? null : null };
  };
  return {
    ...full,
    ...row,
    legalEntityId: full.legalEntityId,
    rowVersion: row.rowVersion ?? detail.rowVersion ?? null,
    customFields: { ...(full.customFields ?? {}), ...(row.customFields ?? {}) },
    academicResults: row.academicResults?.length ? row.academicResults : full.academicResults,
    permanentAddress: mergeAddress(row.permanentAddress, full.permanentAddress),
    temporaryAddress: mergeAddress(row.temporaryAddress, full.temporaryAddress),
  };
};
