import { create } from 'zustand';
import { authService } from '../features/identity/services/authService';
import { onAuthSessionChange } from '../lib/apiClient';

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

const readStoredUser = (): AuthUser | null => {
  const saved = localStorage.getItem('shd_user');
  return saved ? JSON.parse(saved) : null;
};

export const useAuthStore = create<AuthState>((set, get) => ({
  user: readStoredUser(),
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

const SIGNED_OUT = { user: null, token: null, accessToken: null, isAuthenticated: false } as const;

// `apiClient` tự làm mới access token khi hết hạn và tự kết thúc phiên khi không làm mới được;
// store đi theo để mọi nơi đọc `accessToken` / `user` / `isAuthenticated` thấy đúng phiên hiện tại.
onAuthSessionChange((event) => {
  if (event.type === 'expired') {
    localStorage.removeItem('shd_user');
    useAuthStore.setState(SIGNED_OUT);
    return;
  }
  const user = event.user ?? useAuthStore.getState().user;
  if (user) {
    useAuthStore.getState().setAuth(user, event.accessToken, event.refreshToken);
  } else {
    useAuthStore.setState({ token: event.accessToken, accessToken: event.accessToken, isAuthenticated: true });
  }
});

// localStorage dùng chung giữa các tab cùng origin: khi tab khác làm mới token hoặc đăng xuất,
// trình duyệt báo bằng sự kiện `storage` (không bắn ở chính tab vừa ghi) — tab này đi theo.
window.addEventListener('storage', (event) => {
  if (event.storageArea !== localStorage) return;
  if (event.key !== null && event.key !== 'shd_access_token' && event.key !== 'shd_user') return;
  const token = localStorage.getItem('shd_access_token');
  useAuthStore.setState(
    token ? { user: readStoredUser(), token, accessToken: token, isAuthenticated: true } : SIGNED_OUT,
  );
});
