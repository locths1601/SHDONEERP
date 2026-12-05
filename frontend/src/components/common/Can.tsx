import type { ReactNode } from 'react';
import { useAuthStore } from '@/stores/authStore';

type GateMode = 'all' | 'any';

interface CanProps {
  children: ReactNode;
  fallback?: ReactNode;
  permission?: string | string[];
  role?: string | string[];
  group?: string | string[];
  mode?: GateMode;
}

const normalize = (s: string) => s.replace(/\s+/g, '').toLowerCase();
const list = (v?: string | string[]) => (v == null ? [] : Array.isArray(v) ? v : [v]);

/**
 * Hiện nội dung theo quyền (Direct GBAC — Rule 40). Kiểm quyền qua `authStore.hasPermission`
 * (đã gồm quyền vượt của quản trị viên). Đây chỉ là ẩn/hiện trên giao diện; backend luôn kiểm lại.
 */
export function Can({ children, fallback = null, permission, role, group, mode = 'all' }: CanProps) {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  if (!isAuthenticated || !user) return <>{fallback}</>;

  const pass = (codes: string[], test: (c: string) => boolean) =>
    codes.length === 0 || (mode === 'all' ? codes.every(test) : codes.some(test));
  const roles = (user.roles ?? []).map(normalize);
  const groups = ((user as { groups?: string[] }).groups ?? []).map(normalize);

  const ok = pass(list(permission), (c) => hasPermission(c))
    && pass(list(role), (c) => user.isAdmin === true || roles.includes(normalize(c)))
    && pass(list(group), (c) => user.isAdmin === true || groups.includes(normalize(c)));
  return ok ? <>{children}</> : <>{fallback}</>;
}

export default Can;
