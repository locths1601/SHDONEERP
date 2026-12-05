import React from 'react';
import { Link } from 'react-router-dom';
import { FileClock } from 'lucide-react';
import { Button } from '@/components/common';
import { useAuthStore } from '@/stores/authStore';
import { formatDateVi } from '../../shared';
import { TA_EXPLANATION_CREATE_PERMISSION } from '../constants';
import type { TaExplanationMissingType } from '../types';
import { hrExplanationHref, missingTypeForCalculationStatus, myExplanationHref } from '../utils/explanation';

type Props = {
  /** Ngày công ("yyyy-MM-dd…"). */
  workDate: string;
  /** Trạng thái tính công của ngày (MissingIn / MissingOut / NeedsExplanation); ngày không cần giải trình → không hiện gì. */
  calculationStatus?: string | null;
  /** Hoặc phía bị thiếu đã biết. */
  missingType?: TaExplanationMissingType | null;
  size?: 'xs' | 'sm';
  className?: string;
} & (
  | { /** Trang cá nhân: mở form giải trình của chính mình (tab "Đơn từ" của "Công của tôi"). */ scope: 'me' }
  | { /** HR: mở màn "Giải trình công" với form lập thay điền sẵn — chỉ hiện khi có quyền lập thay. */ scope: 'hr'; employeeId: string }
);

/**
 * Liên kết "Giải trình" cho một ngày thiếu chấm công: mở đơn giải trình điền sẵn ngày và phía bị thiếu. Đặt được trên trang
 * cá nhân (lịch công của tôi) và trong ngăn ngày công của HR; khu vực khác chỉ import từ `features/ta/requests`.
 */
export const ExplainDayLink: React.FC<Props> = (props) => {
  const { workDate, calculationStatus, size = 'xs', className } = props;
  const canCreate = useAuthStore((s) => s.hasPermission(TA_EXPLANATION_CREATE_PERMISSION));
  // Có trạng thái tính công mà ngày đó không cần giải trình → không hiện liên kết.
  const fromStatus = calculationStatus === undefined ? null : missingTypeForCalculationStatus(calculationStatus);
  if (calculationStatus !== undefined && !fromStatus && !props.missingType) return null;
  if (props.scope === 'hr' && !canCreate) return null;
  const missingType = props.missingType ?? fromStatus;

  const to = props.scope === 'hr' ? hrExplanationHref({ employeeId: props.employeeId, workDate, missingType }) : myExplanationHref({ workDate, missingType });
  const label = `Giải trình công ngày ${formatDateVi(workDate)}`;
  return (
    <Button asChild variant="outline" size={size} className={className} title={label} aria-label={label}>
      <Link to={to} onClick={(e) => e.stopPropagation()}>
        <FileClock className="mr-1 h-3.5 w-3.5" />
        Giải trình
      </Link>
    </Button>
  );
};
