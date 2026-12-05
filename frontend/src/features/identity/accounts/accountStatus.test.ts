import { describe, expect, it } from 'vitest';
import { ACCOUNT_STATUS, deriveAccountStatus, lockSourceLabel, loginMethodLabel } from './accountStatus';

describe('deriveAccountStatus', () => {
  it('tài khoản bị khóa → Locked, kể cả khi đang chờ đổi mật khẩu', () => {
    expect(deriveAccountStatus({ isActive: false, mustChangePassword: true })).toBe('Locked');
  });

  it('đang hoạt động, phải đổi mật khẩu → MustChangePassword', () => {
    expect(deriveAccountStatus({ isActive: true, mustChangePassword: true })).toBe('MustChangePassword');
  });

  it('đang hoạt động bình thường → Active', () => {
    expect(deriveAccountStatus({ isActive: true, mustChangePassword: false })).toBe('Active');
  });

  it('mỗi trạng thái có nhãn tiếng Việt và tông màu ngữ nghĩa', () => {
    expect(ACCOUNT_STATUS.Locked).toEqual({ label: 'Đã khóa', tone: 'danger' });
    expect(ACCOUNT_STATUS.MustChangePassword.tone).toBe('warning');
    expect(ACCOUNT_STATUS.Active.tone).toBe('success');
  });
});

describe('nhãn phụ', () => {
  it('nguồn khóa', () => {
    expect(lockSourceLabel('Hrm')).toBe('Khóa do nghỉ việc (Nhân sự)');
    expect(lockSourceLabel(null)).toBeNull();
  });

  it('phương thức đăng nhập', () => {
    expect(loginMethodLabel(true)).toBe('Mật khẩu');
    expect(loginMethodLabel(false)).toContain('SSO');
    expect(loginMethodLabel(true, true)).toBe('Mật khẩu + SSO');
    expect(loginMethodLabel(false, true)).toBe('SSO (Microsoft / Google)');
  });
});
