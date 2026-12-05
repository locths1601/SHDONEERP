import type { MatrixChange, MatrixGrant, MatrixGroup, MatrixPermission, PermissionCategory } from './api';

export const ADMIN_GROUP = 'ADMINISTRATORS';
export const ALL_STAFF_GROUP = 'ALL_STAFF';

export const cellKey = (groupId: string, permissionId: string) => `${groupId}|${permissionId}`;

export const toGrantSet = (grants: MatrixGrant[]) => new Set(grants.map((g) => cellKey(g.userGroupId, g.permissionId)));

/** Ô đang tick: nhóm ADMINISTRATORS luôn có mọi quyền. */
export const isChecked = (group: MatrixGroup, permissionId: string, current: Set<string>) =>
  group.code === ADMIN_GROUP || current.has(cellKey(group.id, permissionId));

/** Lý do ô không sửa được (null = sửa được). */
export function lockReason(perm: MatrixPermission, group: MatrixGroup, opts: { isAdmin: boolean; canAssign: boolean }): string | null {
  if (group.code === ADMIN_GROUP) return 'Nhóm Quản trị hệ thống tự có mọi quyền.';
  if (!opts.canAssign) return 'Bạn không có quyền phân bổ quyền (identity.permission.assign).';
  if (perm.isIdentity && !opts.isAdmin) return 'Chỉ Quản trị viên hệ thống được cấp / thu hồi quyền quản trị tài khoản (identity.*).';
  return null;
}

/** Bỏ dấu tiếng Việt để tìm kiếm không phân biệt dấu. */
export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

export interface FeatureBlock { feature: string; permissions: MatrixPermission[] }
export interface ModuleBlock { module: string; features: FeatureBlock[]; permissions: MatrixPermission[] }

export interface RowFilter {
  category: PermissionCategory;
  search?: string;
  module?: string;
  /** Chỉ hàng mà các nhóm đang hiện (trừ ADMINISTRATORS) không giống nhau. */
  diffOnly?: boolean;
  groups: MatrixGroup[];
  current: Set<string>;
}

/** Lọc và gom quyền theo Phân hệ → Tính năng, giữ thứ tự server trả về. */
export function groupRows(perms: MatrixPermission[], f: RowFilter): ModuleBlock[] {
  const term = f.search ? fold(f.search.trim()) : '';
  const comparable = f.groups.filter((g) => g.code !== ADMIN_GROUP);
  const rows = perms.filter((p) => {
    if (p.category !== f.category) return false;
    if (f.module && p.moduleName !== f.module) return false;
    if (term && !fold(`${p.code} ${p.name} ${p.featureName}`).includes(term)) return false;
    if (f.diffOnly) {
      const values = new Set(comparable.map((g) => f.current.has(cellKey(g.id, p.permissionId))));
      if (values.size < 2) return false;
    }
    return true;
  });

  const modules: ModuleBlock[] = [];
  for (const p of rows) {
    let m = modules.find((x) => x.module === p.moduleName);
    if (!m) { m = { module: p.moduleName, features: [], permissions: [] }; modules.push(m); }
    let feat = m.features.find((x) => x.feature === p.featureName);
    if (!feat) { feat = { feature: p.featureName, permissions: [] }; m.features.push(feat); }
    feat.permissions.push(p);
    m.permissions.push(p);
  }
  return modules;
}

/** Danh sách thay đổi so với bản gốc (tick rồi bỏ tick cùng ô → không gửi). */
export function computeChanges(original: Set<string>, current: Set<string>): MatrixChange[] {
  const changes: MatrixChange[] = [];
  for (const key of current) if (!original.has(key)) changes.push(split(key, true));
  for (const key of original) if (!current.has(key)) changes.push(split(key, false));
  return changes;
}

/**
 * Dữ liệu ma trận vừa tải lại (làm mới, lưu xong, sửa thành viên…): áp lại các thay đổi người dùng chưa lưu
 * lên bản mới thay vì xóa mất (review đợt 2 I1).
 */
export function reconcileCurrent(prevOriginal: Set<string>, prevCurrent: Set<string>, nextOriginal: Set<string>): Set<string> {
  const result = new Set(nextOriginal);
  for (const c of computeChanges(prevOriginal, prevCurrent)) {
    const key = cellKey(c.userGroupId, c.permissionId);
    if (c.granted) result.add(key); else result.delete(key);
  }
  return result;
}

function split(key: string, granted: boolean): MatrixChange {
  const [userGroupId, permissionId] = key.split('|');
  return { userGroupId, permissionId, granted };
}

/** Trạng thái ô "cả cụm" của một nhóm trong một phân hệ: all / none / some. */
export function blockState(group: MatrixGroup, perms: MatrixPermission[], current: Set<string>): 'all' | 'none' | 'some' {
  const n = perms.filter((p) => isChecked(group, p.permissionId, current)).length;
  return n === 0 ? 'none' : n === perms.length ? 'all' : 'some';
}

export const SCOPE_LABEL: Record<string, string> = {
  Global: 'Toàn hệ thống',
  LegalEntity: 'Pháp nhân',
  BusinessUnit: 'Đơn vị',
  Branch: 'Chi nhánh',
};
