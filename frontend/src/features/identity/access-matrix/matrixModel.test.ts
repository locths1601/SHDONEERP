import { describe, expect, it } from 'vitest';
import type { MatrixGroup, MatrixPermission } from './api';
import { blockState, cellKey, computeChanges, fold, groupRows, isChecked, lockReason, reconcileCurrent, toGrantSet } from './matrixModel';

const perm = (id: string, code: string, category: 'Functional' | 'Business', moduleName = 'Nhân sự', featureName = 'Hồ sơ', isIdentity = false): MatrixPermission => ({
  permissionId: id, code, name: code, module: 'HRM', moduleName, moduleOrder: 1, featureName, actionCode: code.split('.').pop()!, category, isIdentity,
});
const group = (id: string, code: string): MatrixGroup => ({ id, code, name: code, scopeType: 'Global', isSystem: false, isActive: true, memberCount: 0 });

const admin = group('g0', 'ADMINISTRATORS');
const sales = group('g1', 'SALES');
const hr = group('g2', 'HR');
const perms = [
  perm('p1', 'hrm.employee.view', 'Functional'),
  perm('p2', 'hrm.offboarding.approve', 'Business', 'Nhân sự', 'Nghỉ việc'),
  perm('p3', 'identity.user.view', 'Functional', 'Định danh', 'Tài khoản', true),
  perm('p4', 'hrm.employee.export', 'Business'),
];

describe('groupRows', () => {
  it('lọc theo loại quyền và gom Phân hệ → Tính năng', () => {
    const blocks = groupRows(perms, { category: 'Functional', groups: [sales, hr], current: new Set() });
    expect(blocks.map((b) => b.module)).toEqual(['Nhân sự', 'Định danh']);
    expect(blocks[0].features[0]).toMatchObject({ feature: 'Hồ sơ' });
    expect(blocks.flatMap((b) => b.permissions).map((p) => p.permissionId)).toEqual(['p1', 'p3']);
  });

  it('tìm kiếm không phân biệt dấu', () => {
    expect(fold('Nghỉ việc')).toBe('nghi viec');
    const blocks = groupRows(perms, { category: 'Business', search: 'nghi viec', groups: [sales], current: new Set() });
    expect(blocks.flatMap((b) => b.permissions).map((p) => p.permissionId)).toEqual(['p2']);
  });

  it('"chỉ hàng khác nhau" bỏ qua cột ADMINISTRATORS', () => {
    const current = toGrantSet([{ userGroupId: 'g1', permissionId: 'p2' }]);
    const blocks = groupRows(perms, { category: 'Business', diffOnly: true, groups: [admin, sales, hr], current });
    expect(blocks.flatMap((b) => b.permissions).map((p) => p.permissionId)).toEqual(['p2']);
  });
});

describe('computeChanges', () => {
  it('tick rồi bỏ tick cùng ô thì không gửi', () => {
    const original = toGrantSet([{ userGroupId: 'g1', permissionId: 'p1' }]);
    const current = new Set(original);
    current.add(cellKey('g2', 'p2'));
    current.delete(cellKey('g2', 'p2'));
    expect(computeChanges(original, current)).toEqual([]);
  });

  it('ghi nhận cấp và thu hồi', () => {
    const original = toGrantSet([{ userGroupId: 'g1', permissionId: 'p1' }]);
    const current = new Set([cellKey('g2', 'p2')]);
    expect(computeChanges(original, current)).toEqual([
      { userGroupId: 'g2', permissionId: 'p2', granted: true },
      { userGroupId: 'g1', permissionId: 'p1', granted: false },
    ]);
  });
});

describe('khóa ô', () => {
  it('ADMINISTRATORS luôn tick và không sửa được', () => {
    expect(isChecked(admin, 'p4', new Set())).toBe(true);
    expect(lockReason(perms[0], admin, { isAdmin: true, canAssign: true })).toContain('mọi quyền');
  });

  it('quyền identity.* chỉ admin sửa', () => {
    expect(lockReason(perms[2], sales, { isAdmin: false, canAssign: true })).toContain('identity');
    expect(lockReason(perms[2], sales, { isAdmin: true, canAssign: true })).toBeNull();
  });

  it('không có quyền phân bổ thì chỉ xem', () => {
    expect(lockReason(perms[0], sales, { isAdmin: false, canAssign: false })).not.toBeNull();
  });

  it('trạng thái cả cụm', () => {
    const current = toGrantSet([{ userGroupId: 'g1', permissionId: 'p1' }]);
    expect(blockState(sales, [perms[0], perms[3]], current)).toBe('some');
    expect(blockState(hr, [perms[0]], current)).toBe('none');
    expect(blockState(admin, [perms[0]], current)).toBe('all');
  });
});

describe('reconcileCurrent (review đợt 2 I1)', () => {
  it('không có thay đổi chưa lưu → lấy bản mới từ server', () => {
    const prevOriginal = toGrantSet([{ userGroupId: 'g1', permissionId: 'p1' }]);
    const next = toGrantSet([{ userGroupId: 'g2', permissionId: 'p2' }]);
    expect([...reconcileCurrent(prevOriginal, new Set(prevOriginal), next)]).toEqual([...next]);
  });

  it('đang có thay đổi chưa lưu → giữ nguyên các ô người dùng đã tick khi dữ liệu tải lại', () => {
    const prevOriginal = toGrantSet([{ userGroupId: 'g1', permissionId: 'p1' }]);
    const edited = new Set(prevOriginal); edited.add(cellKey('g2', 'p2'));
    const refetched = new Set(prevOriginal); // tải lại (vd thêm thành viên) — grant không đổi
    const result = reconcileCurrent(prevOriginal, edited, refetched);
    expect(result.has(cellKey('g2', 'p2'))).toBe(true);
    expect(computeChanges(refetched, result)).toEqual([{ userGroupId: 'g2', permissionId: 'p2', granted: true }]);
  });
});
