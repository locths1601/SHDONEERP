import { describe, it, expect } from 'vitest';
import {
  normalizeDateInput,
  normalizePhone,
  normalizeGenderInput,
  validateClientRow,
} from '../components/StudentQuickEntryGrid';
import {
  studentProfileSchema,
  countTabErrors,
  calculateAge,
} from '../components/StudentProfileForm';
import { formatDateOnly } from '../../../lib/utils';

describe('Student Directory — Quick Entry Normalization', () => {
  it('normalizes ISO date format yyyy-MM-dd correctly', () => {
    expect(normalizeDateInput('2004-08-15')).toBe('2004-08-15');
  });

  it('normalizes Vietnamese dd/MM/yyyy date format to yyyy-MM-dd', () => {
    expect(normalizeDateInput('15/08/2004')).toBe('2004-08-15');
    expect(normalizeDateInput('05-03-2005')).toBe('2005-03-05');
    expect(normalizeDateInput('1.1.2000')).toBe('2000-01-01');
  });

  it('normalizes Excel numeric serial dates to yyyy-MM-dd', () => {
    // 38214 is 2004-08-15 in Excel 1900 date system
    const normalized = normalizeDateInput('38214');
    expect(normalized).toBe('2004-08-15');
  });

  it('returns null for empty or whitespace values', () => {
    expect(normalizeDateInput('')).toBeNull();
    expect(normalizeDateInput('   ')).toBeNull();
  });

  it('normalizes phone numbers by stripping whitespace and Excel apostrophe', () => {
    expect(normalizePhone('0912 345 678')).toBe('0912345678');
    expect(normalizePhone("'0987654321")).toBe('0987654321');
    expect(normalizePhone('+84 901 234 567')).toBe('+84901234567');
    expect(normalizePhone('')).toBe('');
  });

  it('normalizes Vietnamese gender labels to canonical codes', () => {
    expect(normalizeGenderInput('Nam')).toBe('Male');
    expect(normalizeGenderInput('Nữ')).toBe('Female');
    expect(normalizeGenderInput('nu')).toBe('Female');
    expect(normalizeGenderInput('Khác')).toBe('Other');
    expect(normalizeGenderInput('Male')).toBe('Male');
    expect(normalizeGenderInput('')).toBe('');
  });

  it('validates client rows for required fields, BR06, email, and phone', () => {
    const baseRow: any = {
      rowKey: 'r1',
      firstName: 'An',
      lastName: 'Nguyễn',
      dateOfBirth: '2000-01-15',
      gender: 'Male',
      phoneNumber: '0912345678',
      email: 'an@shd.vn',
      emergencyContact1Name: '',
      emergencyContact1Phone: '',
      emergencyContact2Name: '',
      emergencyContact2Phone: '',
      notes: '',
    };

    expect(validateClientRow(baseRow)).toBeNull();
    expect(validateClientRow({ ...baseRow, firstName: '' })).toContain('Họ đệm và Tên');
    expect(
      validateClientRow({ ...baseRow, emergencyContact1Name: 'Bố', emergencyContact1Phone: '' })
    ).toContain('Người liên hệ khẩn cấp 1');
    expect(validateClientRow({ ...baseRow, email: 'bad-email' })).toContain('Email');
    expect(validateClientRow({ ...baseRow, phoneNumber: '12345' })).toContain('ít nhất 9 chữ số');
  });
});

describe('Student Directory — Profile Schema & Business Rules Validation', () => {
  const baseValidData = {
    firstName: 'An',
    lastName: 'Nguyễn Văn',
    legalEntityId: 'le-001',
    dateOfBirth: '2004-08-15',
    gender: 'Male',
    phoneNumber: '0912345678',
    email: 'an.nguyen@example.com',
  };

  it('passes validation for complete valid student data', () => {
    const result = studentProfileSchema.safeParse(baseValidData);
    expect(result.success).toBe(true);
  });

  it('fails validation when firstName is missing', () => {
    const invalid = { ...baseValidData, firstName: '' };
    const result = studentProfileSchema.safeParse(invalid);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.includes('firstName'))).toBe(true);
    }
  });

  it('fails validation when lastName is missing', () => {
    const invalid = { ...baseValidData, lastName: '' };
    const result = studentProfileSchema.safeParse(invalid);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.includes('lastName'))).toBe(true);
    }
  });

  it('fails validation when legalEntityId is missing', () => {
    const invalid = { ...baseValidData, legalEntityId: '' };
    const result = studentProfileSchema.safeParse(invalid);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.includes('legalEntityId'))).toBe(true);
    }
  });

  it('enforces BR06: fails when Emergency Contact 1 has name but no phone', () => {
    const invalid = {
      ...baseValidData,
      emergencyContact1Name: 'Nguyễn Văn Ba',
      emergencyContact1Phone: '',
    };
    const result = studentProfileSchema.safeParse(invalid);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.message.includes('Người liên hệ 1'))).toBe(true);
    }
  });

  it('enforces BR06: fails when Emergency Contact 1 has phone but no name', () => {
    const invalid = {
      ...baseValidData,
      emergencyContact1Name: '',
      emergencyContact1Phone: '0987654321',
    };
    const result = studentProfileSchema.safeParse(invalid);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.message.includes('Người liên hệ 1'))).toBe(true);
    }
  });

  it('enforces BR06: passes when Emergency Contact 1 has both name and phone', () => {
    const valid = {
      ...baseValidData,
      emergencyContact1Name: 'Nguyễn Văn Ba',
      emergencyContact1Phone: '0987654321',
    };
    const result = studentProfileSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it('enforces BR06: fails when Emergency Contact 2 has name but no phone', () => {
    const invalid = {
      ...baseValidData,
      emergencyContact2Name: 'Trần Thị Mẹ',
      emergencyContact2Phone: '',
    };
    const result = studentProfileSchema.safeParse(invalid);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.message.includes('Người liên hệ 2'))).toBe(true);
    }
  });

  it('enforces BR06: fails when Emergency Contact 2 has phone but no name', () => {
    const invalid = {
      ...baseValidData,
      emergencyContact2Name: '',
      emergencyContact2Phone: '0912888999',
    };
    const result = studentProfileSchema.safeParse(invalid);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.message.includes('Người liên hệ 2'))).toBe(true);
    }
  });

  it('enforces BR06: passes when both Emergency Contacts are completely empty', () => {
    const valid = {
      ...baseValidData,
      emergencyContact1Name: '',
      emergencyContact1Phone: '',
      emergencyContact2Name: '',
      emergencyContact2Phone: '',
    };
    const result = studentProfileSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it('fails validation on invalid email format', () => {
    const invalid = { ...baseValidData, email: 'not-an-email' };
    const result = studentProfileSchema.safeParse(invalid);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.includes('email'))).toBe(true);
    }
  });
});

describe('Student Directory — Tab Error Counting', () => {
  it('correctly maps errors to corresponding tabs', () => {
    const mockErrors: any = {
      firstName: { message: 'Tên không được để trống' },
      lastName: { message: 'Họ đệm không được để trống' },
      educationLevelItemId: { message: 'Trình độ không hợp lệ' },
      emergencyContact1Phone: { message: 'Thiếu số điện thoại' },
    };

    expect(countTabErrors('general', mockErrors)).toBe(2);
    expect(countTabErrors('education', mockErrors)).toBe(1);
    expect(countTabErrors('address_contact', mockErrors)).toBe(1);
    expect(countTabErrors('documents', mockErrors)).toBe(0);
  });
});

describe('Student Directory — Age Calculation & Date Formatting', () => {
  it('returns null for empty date of birth', () => {
    expect(calculateAge(undefined)).toBeNull();
    expect(calculateAge('')).toBeNull();
  });

  it('calculates correct age and formatted date without 00:00 time prefix', () => {
    const res = calculateAge('2000-01-15');
    expect(res).not.toBeNull();
    expect(res?.age).toBeGreaterThan(20);
    expect(res?.formatted).toBe('15/01/2000');
    expect(formatDateOnly('1998-01-15')).toBe('15/01/1998');
  });
});
