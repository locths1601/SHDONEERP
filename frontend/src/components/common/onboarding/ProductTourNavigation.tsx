import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/common/Button';

export interface ProductTourNavigationProps {
  currentStepIndex: number;
  totalSteps: number;
  onBack: () => void;
  onNext: () => void;
  onSkip?: () => void;
}

export function ProductTourNavigation({ currentStepIndex, totalSteps, onBack, onNext, onSkip }: ProductTourNavigationProps) {
  const isFirst = currentStepIndex === 0;
  const isLast = currentStepIndex === totalSteps - 1;

  return (
    <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 short:py-2 dark:border-slate-800 dark:bg-slate-950/40 shrink-0">
      <Button variant="ghost" size="sm" onClick={onBack} disabled={isFirst} leftIcon={<ChevronLeft className="h-4 w-4" />}>
        Quay lại
      </Button>
      <div className="flex items-center gap-1.5">
        {onSkip && !isLast && (
          <Button variant="ghost" size="sm" onClick={onSkip}>
            Bỏ qua
          </Button>
        )}
        <Button
          size="sm"
          data-tour-primary="true"
          onClick={onNext}
          rightIcon={isLast ? undefined : <ChevronRight className="h-4 w-4" />}
        >
          {isLast ? 'Hoàn tất' : 'Tiếp theo'}
        </Button>
      </div>
    </div>
  );
}
