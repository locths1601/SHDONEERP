import React, { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  X,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  Info,
  Compass,
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { useOnboardingState } from './useOnboardingState';
import { ONBOARDING_TOURS } from './tourDefinition';
import { StepPlacement } from './types';

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function computePopoverPosition(
  rect: TargetRect | null,
  placement: StepPlacement = 'bottom',
  cardHeight = 380
): React.CSSProperties {
  const cardWidth = Math.min(380, window.innerWidth - 24);
  const estimatedHeight = Math.max(cardHeight, 370);
  const margin = 12;

  if (!rect) {
    return {
      position: 'fixed',
      bottom: 20,
      right: 20,
      width: cardWidth,
      maxWidth: 'calc(100vw - 24px)',
      maxHeight: 'calc(100vh - 24px)',
    };
  }

  let top = rect.top + rect.height + margin;
  let left = rect.left;

  if (placement === 'top') {
    top = rect.top - estimatedHeight - margin;
    if (top < 12) {
      top = rect.top + rect.height + margin;
    }
  } else if (placement === 'left') {
    left = rect.left - cardWidth - margin;
    top = rect.top;
    if (left < 12) {
      left = Math.min(rect.left, window.innerWidth - cardWidth - 12);
      top = rect.top + rect.height + margin;
    }
  } else if (placement === 'right') {
    left = rect.left + rect.width + margin;
    top = rect.top;
    if (left + cardWidth > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - cardWidth - 12);
      top = rect.top + rect.height + margin;
    }
  } else {
    // bottom default
    if (top + estimatedHeight > window.innerHeight - 12) {
      const aboveTop = rect.top - estimatedHeight - margin;
      top = aboveTop >= 12 ? aboveTop : Math.max(12, window.innerHeight - estimatedHeight - 16);
    }
  }

  left = Math.max(12, Math.min(left, window.innerWidth - cardWidth - 12));
  top = Math.max(12, Math.min(top, window.innerHeight - estimatedHeight - 16));

  return {
    position: 'fixed',
    top,
    left,
    width: cardWidth,
    maxWidth: 'calc(100vw - 24px)',
    maxHeight: 'calc(100vh - 24px)',
  };
}

export const OnboardingTour: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    activeTourId,
    currentStepIndex,
    canManageRefData,
    canViewStudents,
    nextStep,
    prevStep,
    skipTour,
    completeActiveTour,
    startTour,
    triggerContextAction,
  } = useOnboardingState();

  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const activeTour = activeTourId ? ONBOARDING_TOURS[activeTourId] : null;
  const currentStep = activeTour ? activeTour.steps[currentStepIndex] : null;

  // Save & restore focus on open/close
  useEffect(() => {
    if (activeTourId && !previousFocusRef.current) {
      if (document.activeElement instanceof HTMLElement) {
        previousFocusRef.current = document.activeElement;
      }
    } else if (!activeTourId && previousFocusRef.current) {
      try {
        previousFocusRef.current.focus({ preventScroll: true });
      } catch {
        // ignore if element unmounted
      }
      previousFocusRef.current = null;
    }
  }, [activeTourId]);

  // Clean up tour if route changes away from supported onboarding routes (/admin/reference-data or /students)
  useEffect(() => {
    if (!activeTourId) return;
    const isSupportedRoute =
      location.pathname.startsWith('/admin/reference-data') ||
      location.pathname.startsWith('/students');
    if (!isSupportedRoute) {
      skipTour();
    }
  }, [location.pathname, activeTourId, skipTour]);

  // Detect prefers-reduced-motion
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Resolve target element & track DOM/scroll/resize
  const updateTargetPosition = useCallback(() => {
    if (!currentStep?.targetSelector) {
      setTargetRect(null);
      return;
    }
    const el = document.querySelector<HTMLElement>(currentStep.targetSelector);
    if (!el) {
      setTargetRect(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setTargetRect(null);
      return;
    }
    setTargetRect({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    });
  }, [currentStep?.targetSelector]);

  useEffect(() => {
    if (!activeTour || !currentStep) return;

    // Scroll target into view gently when step changes
    if (currentStep.targetSelector) {
      const el = document.querySelector<HTMLElement>(currentStep.targetSelector);
      if (el) {
        try {
          el.scrollIntoView({
            block: 'nearest',
            inline: 'nearest',
            behavior: reducedMotion ? 'auto' : 'smooth',
          });
        } catch {
          // ignore
        }
      }
    }

    updateTargetPosition();

    const observer = new MutationObserver(() => {
      updateTargetPosition();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
    });

    window.addEventListener('resize', updateTargetPosition);
    window.addEventListener('scroll', updateTargetPosition, true);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateTargetPosition);
      window.removeEventListener('scroll', updateTargetPosition, true);
    };
  }, [activeTour, currentStep, currentStepIndex, reducedMotion, updateTargetPosition]);

  // Keyboard navigation (Tab, Enter, ArrowLeft, ArrowRight, Escape)
  useEffect(() => {
    if (!activeTour || !currentStep) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Do not hijack typing inside inputs/textareas/selects if user is interacting with the form
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isTypingInForm =
        (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') &&
        !cardRef.current?.contains(document.activeElement);

      if (e.key === 'Escape') {
        e.preventDefault();
        skipTour();
        return;
      }

      if (isTypingInForm) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        nextStep();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prevStep();
      } else if (e.key === 'Tab' && cardRef.current) {
        const focusables = Array.from(
          cardRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTour, currentStep, nextStep, prevStep, skipTour]);

  // Focus primary Next button when step changes
  useEffect(() => {
    if (!activeTour) return;
    const timer = setTimeout(() => {
      const nextBtn = cardRef.current?.querySelector<HTMLElement>(
        '[data-onboarding-id="tour-next-btn"]'
      );
      nextBtn?.focus({ preventScroll: true });
    }, 50);
    return () => clearTimeout(timer);
  }, [activeTour, currentStepIndex]);

  if (!activeTour || !currentStep || typeof document === 'undefined') {
    return null;
  }

  const totalSteps = activeTour.steps.length;
  const isFirstStep = currentStepIndex === 0;
  const isLastStep = currentStepIndex === totalSteps - 1;

  const isReadOnlyBlocked =
    Boolean(currentStep.requiresManagePermission) && !canManageRefData;

  const canShowContextAction =
    Boolean(currentStep.contextAction && currentStep.contextActionLabel) &&
    !isReadOnlyBlocked &&
    (currentStep.contextAction !== 'NAVIGATE_STUDENT_DRAWER' &&
    currentStep.contextAction !== 'NAVIGATE_STUDENT_QUICK_ENTRY'
      ? true
      : canViewStudents);

  const handleContextActionClick = () => {
    if (!currentStep.contextAction) return;
    if (currentStep.contextAction === 'NAVIGATE_STUDENT_DRAWER') {
      navigate('/students?onboardingVerify=drawer');
      return;
    }
    if (currentStep.contextAction === 'NAVIGATE_STUDENT_QUICK_ENTRY') {
      navigate('/students?view=quick-entry&onboardingVerify=grid');
      return;
    }
    triggerContextAction(currentStep.contextAction);
  };

  const measuredHeight = cardRef.current?.offsetHeight || 380;
  const popoverStyle = computePopoverPosition(targetRect, currentStep.placement, measuredHeight);

  return createPortal(
    <div
      className="fixed inset-0 z-[130] pointer-events-none"
      data-testid="refdata-onboarding-tour-layer"
      aria-live="polite"
    >
      {/* Subtle non-blocking dim around spotlight target */}
      {targetRect && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            top: Math.max(0, targetRect.top - 6),
            left: Math.max(0, targetRect.left - 6),
            width: targetRect.width + 12,
            height: targetRect.height + 12,
            boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.35)',
          }}
          className={`pointer-events-none rounded-xl ring-4 ring-blue-500 ring-offset-2 ring-offset-transparent ${
            reducedMotion ? '' : 'transition-all duration-200 ease-out'
          }`}
        />
      )}

      {/* Interactive Tour Callout Card */}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby={`onboarding-step-title-${currentStep.id}`}
        style={popoverStyle}
        data-onboarding-id="onboarding-tour-card"
        className={`pointer-events-auto flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden ${
          reducedMotion ? '' : 'transition-all duration-200'
        }`}
      >
        {/* Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-sky-200 shrink-0" />
            <span className="text-xs font-bold tracking-wide uppercase">
              {activeTour.title} • Bước {currentStepIndex + 1}/{totalSteps}
            </span>
          </div>
          <button
            type="button"
            onClick={skipTour}
            aria-label="Bỏ qua và đóng hướng dẫn"
            data-onboarding-id="tour-close-btn"
            className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Progress Bar */}
        <div className="w-full h-1 bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full bg-amber-400 transition-all duration-200"
            style={{ width: `${((currentStepIndex + 1) / totalSteps) * 100}%` }}
          />
        </div>

        {/* Body */}
        <div className="p-4 space-y-3 text-xs overflow-y-auto flex-1">
          <h3
            id={`onboarding-step-title-${currentStep.id}`}
            className="text-sm font-bold text-slate-900 dark:text-white leading-snug"
          >
            {currentStep.title}
          </h3>

          <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
            {currentStep.description}
          </p>

          {/* Why it matters & Next action */}
          <div className="p-2.5 rounded-lg bg-blue-50/70 dark:bg-slate-800/80 border border-blue-100 dark:border-slate-700 space-y-1.5">
            <div className="text-slate-700 dark:text-slate-300">
              <strong className="text-blue-900 dark:text-sky-300">Tại sao quan trọng: </strong>
              {currentStep.whyItMatters}
            </div>
            <div className="text-slate-700 dark:text-slate-300">
              <strong className="text-indigo-900 dark:text-indigo-300">Tiếp theo làm gì: </strong>
              {currentStep.nextAction}
            </div>
          </div>

          {/* Read-only notice if user does not have manage permission */}
          {isReadOnlyBlocked && currentStep.readOnlyFallbackText && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{currentStep.readOnlyFallbackText}</span>
            </div>
          )}

          {/* Notice if target is currently not open on screen */}
          {!targetRect && currentStep.targetSelector && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 italic flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                Mục tiêu của bước này đang ở hộp thoại/màn hình kế tiếp. Bạn có thể nhấn nút thao tác bên dưới hoặc bấm "Tiếp".
              </span>
            </div>
          )}

          {/* Optional user-initiated helper button (never auto-saves or auto-publishes) */}
          {canShowContextAction && (
            <div className="pt-1">
              <button
                type="button"
                onClick={handleContextActionClick}
                data-onboarding-id="tour-context-action-btn"
                className="w-full py-2 px-3 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{currentStep.contextActionLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Switch from Tour A final step to Tour B */}
          {activeTour.id === 'REF_DATA_OVERVIEW' && isLastStep && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => startTour('REF_DATA_WORKFLOW', 0)}
                data-onboarding-id="tour-switch-to-workflow-btn"
                className="w-full py-2 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                <span>Bắt đầu Hướng dẫn quy trình đầy đủ (10 bước)</span>
              </button>
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={skipTour}
            data-onboarding-id="tour-skip-btn"
            className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 px-2 py-1 rounded cursor-pointer"
          >
            Bỏ qua
          </button>

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={prevStep}
              disabled={isFirstStep}
              data-onboarding-id="tour-back-btn"
              className="text-xs px-2.5 py-1 h-auto flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Quay lại</span>
            </Button>

            <Button
              variant="primary"
              size="sm"
              onClick={isLastStep ? completeActiveTour : nextStep}
              data-onboarding-id="tour-next-btn"
              className="bg-blue-600 hover:bg-blue-700 text-white text-xs px-3 py-1 h-auto flex items-center gap-1"
            >
              {isLastStep ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Hoàn tất</span>
                </>
              ) : (
                <>
                  <span>
                    Tiếp ({currentStepIndex + 1}/{totalSteps})
                  </span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
