import React from 'react';
import { CircleHelp } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { useProductTour } from '@/components/common/onboarding';
import { CRM_TOUR_KEYS, type CrmTourKey } from './crmTours';
import { clearLastAutoStartedTourMeta } from './useCrmAutoTour';

export interface CrmTourButtonProps {
  /** Khóa tour cần mở lại (mặc định là tour tổng quan CRM). */
  tourKey?: CrmTourKey;
  /** Khớp cỡ nút đứng cạnh trong header trang (`sm` hoặc `md`). */
  size?: 'sm' | 'md';
  label?: string;
  title?: string;
}

/** Nút "Hướng dẫn" đặt ở header trang CRM để người dùng xem lại tour của màn hiện tại bất cứ lúc nào. */
export const CrmTourButton: React.FC<CrmTourButtonProps> = ({
  tourKey = CRM_TOUR_KEYS.overview,
  size = 'sm',
  label = 'Hướng dẫn',
  title = 'Xem lại hướng dẫn màn hình này',
}) => {
  const { restartTour } = useProductTour();

  return (
    <Button
      type="button"
      variant="outline"
      size={size}
      icon={CircleHelp}
      data-tour="crm-tour-button"
      aria-label={label}
      title={title}
      onClick={() => {
        clearLastAutoStartedTourMeta();
        restartTour(tourKey);
      }}
    >
      <span className="hidden md:inline">{label}</span>
    </Button>
  );
};
