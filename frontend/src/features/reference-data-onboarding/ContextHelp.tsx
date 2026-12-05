import React, { useState, useId, useRef, useEffect } from 'react';
import {
  HelpCircle,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  Info,
  ShieldAlert,
  X,
  BookOpen,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { Button } from '../../components/common/Button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useOnboardingState } from './useOnboardingState';

export interface HelpTooltipProps {
  text: string;
  title?: string;
  label?: string;
  className?: string;
  children?: React.ReactNode;
}

export const HelpTooltip: React.FC<HelpTooltipProps> = ({
  text,
  title,
  label = 'Giải thích thêm',
  className = '',
  children,
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const tooltipId = useId();

  const updatePosition = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const tooltipWidth = 280;
    const tooltipHeight = title ? 96 : 76;
    const gap = 8;

    let left = rect.left + rect.width / 2 - tooltipWidth / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - tooltipWidth - 12));

    let top = rect.bottom + gap;
    if (top + tooltipHeight > window.innerHeight - 12) {
      top = Math.max(12, rect.top - tooltipHeight - gap);
    }

    setCoords({ top, left });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [open]);

  return (
    <span className={`inline-flex items-center ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="inline-flex items-center gap-1 text-slate-400 hover:text-blue-600 focus:text-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/40 rounded transition-colors cursor-help"
      >
        {children || <HelpCircle className="w-3.5 h-3.5" />}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id={tooltipId}
            role="tooltip"
            style={{ top: coords.top, left: coords.left, width: 280 }}
            className="fixed z-[140] pointer-events-none rounded-lg bg-slate-900 text-white px-3 py-2.5 text-xs shadow-xl border border-slate-700 leading-relaxed"
          >
            {title && <div className="font-bold text-sky-300 mb-0.5">{title}</div>}
            <div className="text-slate-100 font-normal">{text}</div>
          </div>,
          document.body
        )}
    </span>
  );
};

export const ProcessFlowStrip: React.FC<{
  activeStage?: 1 | 2 | 3 | 4 | 5;
}> = ({ activeStage = 1 }) => {
  const { startTour, setHelpCenterOpen } = useOnboardingState();

  const stages = [
    { step: 1, label: '1. Nhóm danh mục', tourStepIndex: 0 },
    { step: 2, label: '2. Giá trị', tourStepIndex: 2 },
    { step: 3, label: '3. Áp dụng biểu mẫu', tourStepIndex: 3 },
    { step: 4, label: '4. Xem trước / Xuất bản', tourStepIndex: 7 },
    { step: 5, label: '5. Kiểm tra kết quả', tourStepIndex: 9 },
  ];

  return (
    <div
      data-onboarding-id="process-flow-strip"
      className="bg-slate-50/90 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
    >
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <span className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5 mr-1">
          <BookOpen className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span>Quy trình chuẩn:</span>
        </span>
        {stages.map((item, idx) => {
          const isCurrent = item.step === activeStage;
          const isDone = item.step < activeStage;
          return (
            <React.Fragment key={item.step}>
              <button
                type="button"
                onClick={() => startTour('REF_DATA_WORKFLOW', item.tourStepIndex)}
                title={`Xem hướng dẫn: ${item.label}`}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                  isCurrent
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : isDone
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-blue-300 hover:text-blue-600'
                }`}
              >
                {isDone && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                <span>{item.label}</span>
              </button>
              {idx < stages.length - 1 && (
                <ArrowRight className="w-3 h-3 text-slate-400 hidden sm:inline shrink-0" />
              )}
            </React.Fragment>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => setHelpCenterOpen(true)}
        className="text-blue-600 hover:text-blue-800 dark:text-sky-400 font-semibold underline-offset-2 hover:underline text-[11px] shrink-0 cursor-pointer"
      >
        Checklist &amp; Trợ giúp
      </button>
    </div>
  );
};

/**
 * Nút "Quy trình" gọn cho header trang (QUY TẮC 2 HÀNG): thay cho ProcessFlowStrip
 * cố định giữa header và bảng — bấm để xem quy trình 5 bước trong popover.
 */
export const ProcessFlowHelpButton: React.FC<{
  activeStage?: 1 | 2 | 3 | 4 | 5;
}> = ({ activeStage = 1 }) => {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={`Quy trình chuẩn 5 bước — đang ở bước ${activeStage}`}
          aria-label="Xem quy trình chuẩn cấu hình dữ liệu nguồn"
          className="inline-flex items-center gap-1.5 h-[26px] px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-300 hover:text-blue-600 shrink-0 whitespace-nowrap cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span className="hidden 2xl:inline">Quy trình</span>
          <span className="px-1.5 rounded-full bg-blue-600 text-white text-[10px] font-bold leading-4">{activeStage}/5</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={6} className="w-[min(560px,calc(100vw-32px))] p-2 z-50">
        <ProcessFlowStrip activeStage={activeStage} />
      </PopoverContent>
    </Popover>
  );
};

export const FirstTimeOnboardingBanner: React.FC = () => {
  const {
    shouldShowFirstTimeBanner,
    startTour,
    postponeInviteSession,
    dismissInviteForever,
  } = useOnboardingState();

  if (!shouldShowFirstTimeBanner) return null;

  return (
    <div
      role="region"
      aria-label="Lời mời hướng dẫn cấu hình dữ liệu nguồn"
      data-onboarding-id="first-time-onboarding-banner"
      className="bg-gradient-to-r from-blue-50 via-indigo-50/60 to-sky-50 dark:from-slate-900 dark:to-indigo-950/40 border border-blue-200 dark:border-blue-800/70 rounded-xl px-4 py-3 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-3">
        <div className="p-2 rounded-lg bg-blue-600 text-white shrink-0 mt-0.5 shadow-2xs">
          <Sparkles className="w-4 h-4" />
        </div>
        <div>
          <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
            Bạn muốn được hướng dẫn cấu hình dữ liệu nguồn vào biểu mẫu?
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            Tìm hiểu nhanh cách tạo <strong>Nhóm danh mục</strong>, thêm <strong>Giá trị</strong>, gắn vào <strong>Hồ sơ học viên &amp; Lưới nhập nhanh Excel</strong> rồi xuất bản chỉ trong vài bước.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <Button
          variant="primary"
          size="sm"
          onClick={() => startTour('REF_DATA_OVERVIEW', 0)}
          className="bg-blue-600 hover:bg-blue-700 text-white text-xs"
          data-onboarding-id="invite-start-overview-btn"
        >
          Bắt đầu (Khám phá nhanh)
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => startTour('REF_DATA_WORKFLOW', 0)}
          className="border-blue-300 text-blue-700 hover:bg-blue-100/60 text-xs"
          data-onboarding-id="invite-start-workflow-btn"
        >
          Quy trình đầy đủ (10 bước)
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={postponeInviteSession}
          className="text-slate-600 hover:text-slate-900 text-xs"
          data-onboarding-id="invite-postpone-btn"
        >
          Để sau
        </Button>
        <button
          type="button"
          onClick={dismissInviteForever}
          className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
          data-onboarding-id="invite-dismiss-forever-btn"
        >
          <X className="w-3.5 h-3.5" />
          <span>Không hỏi lại</span>
        </button>
      </div>
    </div>
  );
};

export const OwnerModuleBindingNotice: React.FC<{
  compact?: boolean;
}> = ({ compact = false }) => {
  return (
    <div
      className={`rounded-lg border border-amber-200 bg-amber-50/80 dark:bg-amber-950/30 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 flex items-start gap-2 ${
        compact ? 'px-2.5 py-1.5 text-[11px]' : 'p-3 text-xs'
      }`}
    >
      <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
      <div>
        <strong>Lưu ý quan trọng:</strong> Phân hệ sở hữu danh mục không quyết định màn hình hiển thị. Sau khi lưu nhóm danh mục và thêm giá trị, bạn cần mở tab{' '}
        <strong>"Áp dụng vào biểu mẫu"</strong> để chọn màn hình, tab và vùng hiển thị.
      </div>
    </div>
  );
};

export const DataClassificationCallout: React.FC<{
  classification: string;
}> = ({ classification }) => {
  if (classification !== 'CONFIDENTIAL' && classification !== 'RESTRICTED') {
    return null;
  }
  return (
    <div className="rounded-lg border border-rose-200 bg-rose-50/80 dark:bg-rose-950/30 dark:border-rose-800/60 p-2.5 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2">
      <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
      <div>
        <strong>Cảnh báo bảo mật ({classification}):</strong> Trường dữ liệu nhạy cảm sẽ được kiểm soát quyền xem/sửa theo chính sách phân quyền và ghi nhận vào Nhật ký kiểm toán (Audit Log).
      </div>
    </div>
  );
};
