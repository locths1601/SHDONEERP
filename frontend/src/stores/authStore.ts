import { create } from 'zustand';
import { authService } from '../features/identity/services/authService';

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  fullName: string;
  mustChangePassword: boolean;
  isAdmin: boolean;
  permissions: string[];
  /**
   * Nhóm người dùng (mã nhóm). Backend hiện chưa trả về danh sách nhóm trong
   * `UserDto`, nên trường này có thể rỗng — admin vẫn được nhận diện qua
   * cờ `isAdmin` do backend tính từ nhóm `ADMINISTRATORS`.
   */
  groups?: string[];
  /** Vai trò (role) nếu backend mở rộng `UserDto` sau này. */
  roles?: string[];
}

/** Alias khớp với `UserDto` của backend (`GET /api/v1/auth/me`). */
export type UserInfo = AuthUser;

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  /** Alias của `token`, dùng cho các call site đọc trực tiếp access token. */
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setAuth: (user: AuthUser, token: string, refreshToken?: string) => void;
  /** Cập nhật thông tin người dùng (ví dụ sau khi đồng bộ `/auth/me`). */
  setUser: (user: AuthUser) => void;
  logout: () => void;
  hasPermission: (permissionCode: string) => boolean;
  /**
   * Xác định quyền quản trị hệ thống.
   * Nguồn chuẩn: cờ `isAdmin` do backend tính từ membership nhóm `ADMINISTRATORS`
   * (Rule 40 — không hardcode Id nhóm).
   */
  isSystemAdmin: () => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: (() => {
    const saved = localStorage.getItem('shd_user');
    return saved ? JSON.parse(saved) : null;
  })(),
  token: localStorage.getItem('shd_access_token'),
  accessToken: localStorage.getItem('shd_access_token'),
  isAuthenticated: !!localStorage.getItem('shd_access_token'),
  isLoading: false,

  setAuth: (user, token, refreshToken) => {
    localStorage.setItem('shd_access_token', token);
    localStorage.setItem('shd_user', JSON.stringify(user));
    if (refreshToken) {
      localStorage.setItem('shd_refresh_token', refreshToken);
    }
    set({ user, token, accessToken: token, isAuthenticated: true });
  },

  setUser: (user) => {
    localStorage.setItem('shd_user', JSON.stringify(user));
    set({ user });
  },

  logout: () => {
    const refreshToken = localStorage.getItem('shd_refresh_token');
    if (refreshToken) {
      authService.logout(refreshToken).catch(() => {});
    }
    localStorage.removeItem('shd_access_token');
    localStorage.removeItem('shd_refresh_token');
    localStorage.removeItem('shd_user');
    set({ user: null, token: null, accessToken: null, isAuthenticated: false });
  },

  hasPermission: (permissionCode: string) => {
    const { user } = get();
    if (!user) return false;
    if (user.isAdmin) return true; // Administrators bypass application permissions
    return user.permissions.includes(permissionCode.toLowerCase());
  },

  isSystemAdmin: () => {
    const { user } = get();
    if (!user) return false;
    if (user.isAdmin) return true;
    return (user.groups ?? []).includes('Administrators');
  },
}));
