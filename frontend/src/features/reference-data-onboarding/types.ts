export type OnboardingTourId = 'REF_DATA_OVERVIEW' | 'REF_DATA_WORKFLOW';

export type StepPlacement = 'top' | 'bottom' | 'left' | 'right' | 'center';

export type WorkflowContextAction =
  | 'OPEN_CREATE_CATALOG'
  | 'OPEN_FIRST_CATALOG_ITEMS'
  | 'SWITCH_TO_FORM_APP_TAB'
  | 'OPEN_FORM_WIZARD_STEP_1'
  | 'WIZARD_GO_STEP_2'
  | 'WIZARD_GO_STEP_3'
  | 'WIZARD_GO_STEP_4'
  | 'NAVIGATE_STUDENT_DRAWER'
  | 'NAVIGATE_STUDENT_QUICK_ENTRY';

export interface OnboardingTourStep {
  id: string;
  stepNumber: number;
  title: string;
  description: string;
  whyItMatters: string;
  nextAction: string;
  targetSelector?: string;
  placement?: StepPlacement;
  requiresManagePermission?: boolean;
  readOnlyFallbackText?: string;
  contextAction?: WorkflowContextAction;
  contextActionLabel?: string;
}

export interface OnboardingTourConfig {
  id: OnboardingTourId;
  version: string;
  title: string;
  subtitle: string;
  estimatedTime: string;
  steps: OnboardingTourStep[];
}

export interface ManualChecklistState {
  verifiedDrawer: boolean;
  verifiedGrid: boolean;
}
