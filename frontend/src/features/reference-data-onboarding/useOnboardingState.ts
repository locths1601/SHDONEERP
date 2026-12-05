import { useEffect, useCallback } from 'react';
import { create } from 'zustand';
import { useAuthStore } from '../../stores/authStore';
import {
  ManualChecklistState,
  OnboardingTourId,
  WorkflowContextAction,
} from './types';
import { ONBOARDING_TOURS, ONBOARDING_TOUR_VERSION } from './tourDefinition';

interface PersistedUserOnboardingData {
  version: string;
  dismissedInvite: boolean;
  completedTours: Record<string, string>;
  manualChecklist: ManualChecklistState;
}

const DEFAULT_PERSISTED_DATA: PersistedUserOnboardingData = {
  version: ONBOARDING_TOUR_VERSION,
  dismissedInvite: false,
  completedTours: {},
  manualChecklist: {
    verifiedDrawer: false,
    verifiedGrid: false,
  },
};

function getStorageKey(userId: string | undefined): string {
  const safeUserKey = userId ? userId.replace(/[^a-zA-Z0-9_-]/g, '') : 'anonymous';
  return `shd_refdata_onboarding_${safeUserKey}_v${ONBOARDING_TOUR_VERSION}`;
}

function loadPersistedData(userId: string | undefined): PersistedUserOnboardingData {
  if (typeof window === 'undefined') return DEFAULT_PERSISTED_DATA;
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return DEFAULT_PERSISTED_DATA;
    const parsed = JSON.parse(raw) as Partial<PersistedUserOnboardingData>;
    if (parsed.version !== ONBOARDING_TOUR_VERSION) {
      return DEFAULT_PERSISTED_DATA;
    }
    return {
      version: ONBOARDING_TOUR_VERSION,
      dismissedInvite: Boolean(parsed.dismissedInvite),
      completedTours: parsed.completedTours || {},
      manualChecklist: {
        verifiedDrawer: Boolean(parsed.manualChecklist?.verifiedDrawer),
        verifiedGrid: Boolean(parsed.manualChecklist?.verifiedGrid),
      },
    };
  } catch {
    return DEFAULT_PERSISTED_DATA;
  }
}

function savePersistedData(
  userId: string | undefined,
  data: PersistedUserOnboardingData
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(data));
  } catch {
    // Safe fallback if storage quota or privacy mode blocks localStorage
  }
}

type ContextActionHandler = (action: WorkflowContextAction) => void;

interface OnboardingTransientStore {
  loadedUserId: string | undefined;
  activeTourId: OnboardingTourId | null;
  currentStepIndex: number;
  helpCenterOpen: boolean;
  postponedInSession: boolean;
  persisted: PersistedUserOnboardingData;
  contextActionHandlers: Set<ContextActionHandler>;

  syncUser: (userId: string | undefined) => void;
  startTour: (tourId: OnboardingTourId, initialStepIndex?: number) => void;
  nextStep: () => void;
  prevStep: () => void;
  goToStep: (stepIndex: number) => void;
  skipTour: () => void;
  completeActiveTour: () => void;
  dismissInviteForever: () => void;
  postponeInviteSession: () => void;
  resetDismissedInvite: () => void;
  setHelpCenterOpen: (open: boolean) => void;
  toggleManualChecklist: (key: keyof ManualChecklistState) => void;
  registerContextActionHandler: (handler: ContextActionHandler) => () => void;
  triggerContextAction: (action: WorkflowContextAction) => void;
  clearTransientUI: () => void;
}

export const useRefDataOnboardingStore = create<OnboardingTransientStore>((set, get) => ({
  loadedUserId: undefined,
  activeTourId: null,
  currentStepIndex: 0,
  helpCenterOpen: false,
  postponedInSession: false,
  persisted: DEFAULT_PERSISTED_DATA,
  contextActionHandlers: new Set<ContextActionHandler>(),

  syncUser: (userId) => {
    const currentLoaded = get().loadedUserId;
    if (currentLoaded !== userId) {
      const persisted = loadPersistedData(userId);
      set({
        loadedUserId: userId,
        activeTourId: null,
        currentStepIndex: 0,
        helpCenterOpen: false,
        postponedInSession: false,
        persisted,
      });
    }
  },

  startTour: (tourId, initialStepIndex = 0) => {
    const tour = ONBOARDING_TOURS[tourId];
    const safeIndex = Math.max(0, Math.min(initialStepIndex, tour.steps.length - 1));
    set({
      activeTourId: tourId,
      currentStepIndex: safeIndex,
      helpCenterOpen: false,
    });
  },

  nextStep: () => {
    const { activeTourId, currentStepIndex } = get();
    if (!activeTourId) return;
    const tour = ONBOARDING_TOURS[activeTourId];
    if (currentStepIndex >= tour.steps.length - 1) {
      get().completeActiveTour();
    } else {
      set({ currentStepIndex: currentStepIndex + 1 });
    }
  },

  prevStep: () => {
    const { currentStepIndex } = get();
    set({ currentStepIndex: Math.max(0, currentStepIndex - 1) });
  },

  goToStep: (stepIndex) => {
    const { activeTourId } = get();
    if (!activeTourId) return;
    const tour = ONBOARDING_TOURS[activeTourId];
    const safeIndex = Math.max(0, Math.min(stepIndex, tour.steps.length - 1));
    set({ currentStepIndex: safeIndex });
  },

  skipTour: () => {
    set({ activeTourId: null, currentStepIndex: 0 });
  },

  completeActiveTour: () => {
    const { activeTourId, loadedUserId, persisted } = get();
    if (!activeTourId) return;
    const updated: PersistedUserOnboardingData = {
      ...persisted,
      completedTours: {
        ...persisted.completedTours,
        [activeTourId]: new Date().toISOString(),
      },
    };
    savePersistedData(loadedUserId, updated);
    set({
      activeTourId: null,
      currentStepIndex: 0,
      persisted: updated,
    });
  },

  dismissInviteForever: () => {
    const { loadedUserId, persisted } = get();
    const updated: PersistedUserOnboardingData = {
      ...persisted,
      dismissedInvite: true,
    };
    savePersistedData(loadedUserId, updated);
    set({ persisted: updated, postponedInSession: true });
  },

  postponeInviteSession: () => {
    set({ postponedInSession: true });
  },

  resetDismissedInvite: () => {
    const { loadedUserId, persisted } = get();
    const updated: PersistedUserOnboardingData = {
      ...persisted,
      dismissedInvite: false,
    };
    savePersistedData(loadedUserId, updated);
    set({ persisted: updated, postponedInSession: false });
  },

  setHelpCenterOpen: (open) => {
    set({ helpCenterOpen: open });
  },

  toggleManualChecklist: (key) => {
    const { loadedUserId, persisted } = get();
    const updated: PersistedUserOnboardingData = {
      ...persisted,
      manualChecklist: {
        ...persisted.manualChecklist,
        [key]: !persisted.manualChecklist[key],
      },
    };
    savePersistedData(loadedUserId, updated);
    set({ persisted: updated });
  },

  registerContextActionHandler: (handler) => {
    const handlers = get().contextActionHandlers;
    handlers.add(handler);
    return () => {
      handlers.delete(handler);
    };
  },

  triggerContextAction: (action) => {
    const handlers = Array.from(get().contextActionHandlers);
    handlers.forEach((fn) => fn(action));
  },

  clearTransientUI: () => {
    set({ activeTourId: null, currentStepIndex: 0, helpCenterOpen: false });
  },
}));

export function useOnboardingState() {
  const user = useAuthStore((state) => state.user);
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const userId = user?.id;

  const store = useRefDataOnboardingStore();

  useEffect(() => {
    store.syncUser(userId);
  }, [userId]);

  const canViewRefData = hasPermission('system.reference_data.view');
  const canManageRefData = hasPermission('system.reference_data.manage');
  const canViewStudents = hasPermission('student.directory.view');
  const canManageStudents = hasPermission('student.directory.manage');

  const hasCompletedOverview = Boolean(store.persisted.completedTours['REF_DATA_OVERVIEW']);
  const hasCompletedWorkflow = Boolean(store.persisted.completedTours['REF_DATA_WORKFLOW']);

  const shouldShowFirstTimeBanner =
    canViewRefData &&
    !store.persisted.dismissedInvite &&
    !store.postponedInSession &&
    !hasCompletedOverview &&
    !hasCompletedWorkflow &&
    !store.activeTourId;

  const registerActionHandler = useCallback(
    (handler: ContextActionHandler) => store.registerContextActionHandler(handler),
    []
  );

  return {
    userId,
    canViewRefData,
    canManageRefData,
    canViewStudents,
    canManageStudents,
    activeTourId: store.activeTourId,
    currentStepIndex: store.currentStepIndex,
    helpCenterOpen: store.helpCenterOpen,
    dismissedInvite: store.persisted.dismissedInvite,
    completedTours: store.persisted.completedTours,
    manualChecklist: store.persisted.manualChecklist,
    hasCompletedOverview,
    hasCompletedWorkflow,
    shouldShowFirstTimeBanner,
    startTour: store.startTour,
    nextStep: store.nextStep,
    prevStep: store.prevStep,
    goToStep: store.goToStep,
    skipTour: store.skipTour,
    completeActiveTour: store.completeActiveTour,
    dismissInviteForever: store.dismissInviteForever,
    postponeInviteSession: store.postponeInviteSession,
    resetDismissedInvite: store.resetDismissedInvite,
    setHelpCenterOpen: store.setHelpCenterOpen,
    toggleManualChecklist: store.toggleManualChecklist,
    registerActionHandler,
    triggerContextAction: store.triggerContextAction,
    clearTransientUI: store.clearTransientUI,
  };
}
