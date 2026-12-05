import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore';

export interface CanProps {
  permission: string;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export const Can: React.FC<CanProps> = ({ permission, children, fallback = null }) => {
  const hasPermission = useAuthStore((state) => state.hasPermission);

  if (hasPermission(permission)) {
    return <>{children}</>;
  }

  return <>{fallback}</>;
};

export interface RequireAuthProps {
  permission?: string;
  children: React.ReactNode;
}

export const RequireAuth: React.FC<RequireAuthProps> = ({ permission, children }) => {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const mustChangePassword = useAuthStore((state) => state.user?.mustChangePassword === true);

  if (!isAuthenticated) {
    window.location.href = '/login';
    return null;
  }

  // Mật khẩu tạm: backend chặn mọi API khác (PASSWORD_CHANGE_REQUIRED) — đưa về trang đổi mật khẩu
  if (mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  if (permission && !hasPermission(permission)) {
    window.location.href = '/403';
    return null;
  }

  return <>{children}</>;
};
