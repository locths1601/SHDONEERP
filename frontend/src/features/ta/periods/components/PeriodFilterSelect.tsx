import { useMemo } from 'react';
import { CustomSelect } from '@/components/common';
import { ALL_SCOPES } from '../../shared';
import { useTaPeriods } from '../hooks/useTaPeriods';
import type { TaPeriod } from '../types';
import { periodOptionLabel } from '../utils/periods';

interface Props {
  /** Pháp nhân đang lọc; bỏ trống = kỳ của mọi pháp nhân được xem (nhãn kèm tên pháp nhân). */
  legalEntityId?: string;
  value: string | null;
  /** null = bỏ lọc theo kỳ. */
  onChange: (period: TaPeriod | null) => void;
  /** Nhãn của lựa chọn "không lọc theo kỳ". */
  noneLabel?: string;
  className?: string;
}

/**
 * Ô chọn kỳ công (cỡ `sm`, dùng trên thanh công cụ của lưới) — kỳ mới nhất trước, tối đa 100 kỳ.
 * Dùng ở màn bảng công để xem đúng khoảng ngày của một kỳ.
 */
export function PeriodFilterSelect({ legalEntityId, value, onChange, noneLabel = 'Theo tháng', className }: Props) {
  const { data } = useTaPeriods({ legalEntityId, pageNumber: 1, pageSize: 100 });
  const periods = useMemo(() => data?.items ?? [], [data]);
  const options = useMemo(
    () => [{ value: ALL_SCOPES, label: noneLabel }, ...periods.map((p) => ({ value: p.id, label: periodOptionLabel(p, !legalEntityId) }))],
    [periods, legalEntityId, noneLabel]
  );

  return (
    <div className={className}>
      <CustomSelect
        options={options}
        value={value ?? ALL_SCOPES}
        onChange={(next) => onChange(next && next !== ALL_SCOPES ? periods.find((p) => p.id === next) ?? null : null)}
        isClearable={false}
        searchable={periods.length > 8}
        size="sm"
        ariaLabel="Lọc theo kỳ công"
        title="Xem đúng khoảng ngày của một kỳ công"
      />
    </div>
  );
}
