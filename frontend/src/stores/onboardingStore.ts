import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface OnboardingStoreState {
  /** Id của tour đang mở, null nếu không có tour nào mở. */
  activeTourId: string | null;
  /** Bước hiện tại (1-based) của tour đang mở. */
  currentStep: number;
  /** Danh sách tour đã hoàn thành, dùng để không hiện lại tour cũ. */
  completedTours: Record<string, boolean>;
  /** Có tự động mở tour đầu tiên lần đầu người dùng vào hệ thống không. */
  autoStartFirstTime: boolean;

  startTour: (tourId: string) => void;
  closeTour: () => void;
  nextStep: () => void;
  prevStep: () => void;
  goToStep: (step: number) => void;
  completeTour: (tourId: string) => void;
  setAutoStartFirstTime: (value: boolean) => void;
  /** Bỏ cờ "đã xem" của một tour cụ thể (dùng cho chức năng xem lại). */
  resetTour: (tourId: string) => void;
  /** Kiểm tra tour đã được xem hay chưa. */
  hasCompletedTour: (tourId: string) => boolean;
  /** Điều kiện hiển thị FAB: tour chưa xem và không đang mở. */
  shouldShowFab: (tourId: string) => boolean;
  reset: () => void;
}

/**
 * Store của Onboarding Tour (FAB + modal hướng dẫn người dùng mới).
 *
 * `completedTours` được persist xuống localStorage để tour đã hoàn thành
 * không bị hiện lại ở lần truy cập sau.
 */
export const useOnboardingStore = create<OnboardingStoreState>()(
  persist(
    (set, get) => ({
      activeTourId: null,
      currentStep: 1,
      completedTours: {},
      autoStartFirstTime: true,

      startTour: (tourId) => set({ activeTourId: tourId, currentStep: 1 }),
      closeTour: () => set({ activeTourId: null, currentStep: 1 }),
      nextStep: () => set((state) => ({ currentStep: state.currentStep + 1 })),
      prevStep: () => set((state) => ({ currentStep: Math.max(1, state.currentStep - 1) })),
      goToStep: (step) => set({ currentStep: Math.max(1, step) }),
      completeTour: (tourId) =>
        set((state) => ({
          completedTours: { ...state.completedTours, [tourId]: true },
          activeTourId: null,
          currentStep: 1,
        })),
      setAutoStartFirstTime: (value) => set({ autoStartFirstTime: value }),
      resetTour: (tourId) =>
        set((state) => {
          const completedTours = { ...state.completedTours };
          delete completedTours[tourId];
          return { completedTours };
        }),
      hasCompletedTour: (tourId) => !!get().completedTours[tourId],
      shouldShowFab: (tourId) =>
        !get().completedTours[tourId] && get().activeTourId !== tourId,
      reset: () => set({ activeTourId: null, currentStep: 1, completedTours: {} }),
    }),
    {
      name: 'shd-oneerp-onboarding',
      // Chỉ persist phần cần giữ giữa các phiên; trạng thái mở tour luôn reset.
      partialize: (state) => ({
        completedTours: state.completedTours,
        autoStartFirstTime: state.autoStartFirstTime,
      }),
    },
  ),
);
