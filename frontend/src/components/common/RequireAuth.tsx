import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';

interface Props {
  children: ReactNode;
  /** Mã quyền đơn (giống `AuthGuards.RequireAuth`). */
  permission?: string;
  requireAnyPermission?: string[];
  requireAnyRole?: string[];
}

/** Chặn route theo đăng nhập / quyền — cùng quy tắc với `AuthGuards.RequireAuth` (đổi mật khẩu tạm, 403). */
export function RequireAuth({ children, permission, requireAnyPermission, requireAnyRole }: Props) {
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: `${location.pathname}${location.search}` }} replace />;
  }
  if (user.mustChangePassword === true) return <Navigate to="/change-password" replace />;

  const perms = [...(permission ? [permission] : []), ...(requireAnyPermission ?? [])];
  if (perms.length > 0 && !perms.some((p) => hasPermission(p))) return <Navigate to="/403" replace />;

  if (requireAnyRole && requireAnyRole.length > 0 && user.isAdmin !== true) {
    const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();
    const roles = (user.roles ?? []).map(norm);
    if (!requireAnyRole.some((r) => roles.includes(norm(r)))) return <Navigate to="/403" replace />;
  }
  return <>{children}</>;
}

export default RequireAuth;
