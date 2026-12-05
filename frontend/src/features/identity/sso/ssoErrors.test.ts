import { describe, expect, it } from 'vitest';
import { parseSsoFragment, ssoErrorMessage } from './ssoErrors';

describe('ssoErrorMessage', () => {
  it('dịch mã lỗi đã biết sang tiếng Việt', () => {
    expect(ssoErrorMessage('SSO_NO_MATCH')).toContain('hồ sơ nhân sự');
    expect(ssoErrorMessage('SSO_ADMIN_MUST_LINK')).toContain('mật khẩu');
    expect(ssoErrorMessage('USER_INACTIVE')).toContain('khóa');
    expect(ssoErrorMessage('SSO_CANCELLED')).toContain('hủy');
  });

  it('mã lạ hoặc rỗng → thông điệp chung, không lộ mã thô', () => {
    expect(ssoErrorMessage('WHATEVER<script>')).toBe('Đăng nhập không thành công. Vui lòng thử lại.');
    expect(ssoErrorMessage(undefined)).toBe('Đăng nhập không thành công. Vui lòng thử lại.');
  });
});

describe('parseSsoFragment', () => {
  it('đọc mã đăng nhập', () => {
    expect(parseSsoFragment('#code=abc-123')).toEqual({ kind: 'code', code: 'abc-123', linkMode: false });
  });

  it('đọc mã liên kết và lỗi kèm chế độ liên kết', () => {
    expect(parseSsoFragment('#linkCode=lk-1&mode=link')).toEqual({ kind: 'linkCode', code: 'lk-1', linkMode: true });
    expect(parseSsoFragment('#error=SSO_LINKED_TO_OTHER&mode=link')).toEqual({ kind: 'error', code: 'SSO_LINKED_TO_OTHER', linkMode: true });
    expect(parseSsoFragment('#error=SSO_NO_MATCH')).toEqual({ kind: 'error', code: 'SSO_NO_MATCH', linkMode: false });
  });

  it('không còn nhận #linked= (tránh thông báo giả) → lỗi chung', () => {
    expect(parseSsoFragment('#linked=B%E1%BA%A1n%20b%E1%BB%8B%20hack')).toEqual({ kind: 'error', code: 'SSO_STATE_INVALID', linkMode: false });
  });

  it('rỗng / sai dạng → lỗi chung', () => {
    expect(parseSsoFragment('')).toEqual({ kind: 'error', code: 'SSO_STATE_INVALID', linkMode: false });
    expect(parseSsoFragment('#foo=bar')).toEqual({ kind: 'error', code: 'SSO_STATE_INVALID', linkMode: false });
  });
});
