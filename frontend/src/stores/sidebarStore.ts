import { create } from 'zustand';

interface SidebarState {
  isCollapsed: boolean;
  toggleSidebar: () => void;
  setCollapsed: (collapsed: boolean) => void;
  /** Màn hình hẹp (< 1024px): menu là ngăn trượt, mặc định đóng. */
  isMobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
}

const STORAGE_KEY = 'shd_sidebar_collapsed';

/** Chưa từng chọn: tự thu gọn menu trên laptop nhỏ (< 1440px) để nhường chỗ cho bảng dữ liệu. */
const initialCollapsed = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved !== null) return saved === 'true';
  } catch {
    /* bỏ qua */
  }
  return window.innerWidth < 1440;
};

export const useSidebarStore = create<SidebarState>((set) => ({
  isCollapsed: initialCollapsed(),
  isMobileOpen: false,
  setMobileOpen: (open) => set({ isMobileOpen: open }),
  toggleSidebar: () =>
    set((state) => {
      const next = !state.isCollapsed;
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, String(next));
      }
      return { isCollapsed: next };
    }),
  setCollapsed: (collapsed) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, String(collapsed));
    }
    set({ isCollapsed: collapsed });
  },
}));
