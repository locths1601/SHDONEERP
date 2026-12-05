import { create } from 'zustand';

/**
 * Tỷ lệ chiều rộng của mọi SideDrawer:
 * - `70`  : 70% chiều rộng màn hình (mặc định)
 * - `100` : toàn màn hình
 * Lựa chọn của người dùng áp dụng chung cho tất cả drawer và được nhớ trong localStorage.
 */
export type DrawerScale = '70' | '100';

export const DEFAULT_DRAWER_SCALE: DrawerScale = '70';

const STORAGE_KEY = 'shd_drawer_scale';

const readInitialScale = (): DrawerScale => {
  if (typeof window === 'undefined') return DEFAULT_DRAWER_SCALE;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === '70' || saved === '100') return saved;
  } catch {
    /* bỏ qua: chế độ riêng tư / storage bị chặn */
  }
  return DEFAULT_DRAWER_SCALE;
};

interface DrawerScaleState {
  scale: DrawerScale;
  setScale: (scale: DrawerScale) => void;
}

export const useDrawerScaleStore = create<DrawerScaleState>((set) => ({
  scale: readInitialScale(),
  setScale: (scale) => {
    try {
      localStorage.setItem(STORAGE_KEY, scale);
    } catch {
      /* bỏ qua */
    }
    set({ scale });
  },
}));
