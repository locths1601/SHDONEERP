import React from 'react';
import { Clock, RefreshCw } from 'lucide-react';
import { Button, EmptyState, QueryErrorState } from '@/components/common';
import { useMyCompOffLedger } from '../hooks/useTaCompOff';
import { CompOffEntriesGrid, CompOffSummary } from './CompOffParts';

/**
 * "Sổ nghỉ bù của tôi": tổng + các dòng sổ của chính người đăng nhập (chỉ đọc). Tự chứa để đặt được làm một tab của màn
 * "Công của tôi" (T07). Tài khoản không gắn nhân viên → trạng thái trống.
 */
export const MyCompOffPanel: React.FC = () => {
  const { data, isLoading, isFetching, isError, error, refetch } = useMyCompOffLedger();

  if (isLoading)
    return (
      <div role="status" aria-label="Đang tải sổ nghỉ bù của bạn" className="space-y-3">
        <div className="h-16 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" />
        <div className="h-48 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" />
      </div>
    );
  if (isError) return <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được sổ nghỉ bù của bạn" />;
  if (!data)
    return (
      <EmptyState
        icon={<Clock className="h-6 w-6" />}
        title="Tài khoản chưa gắn với hồ sơ nhân viên"
        description="Sổ nghỉ bù chỉ có khi tài khoản của bạn được gắn với một nhân viên. Hãy liên hệ Phòng Nhân sự."
      />
    );

  return (
    <div className="space-y-3">
      <div className="flex min-w-0 items-start gap-3">
        <div className="min-w-0 flex-1">
          <CompOffSummary summary={data.summary} />
        </div>
        <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới sổ nghỉ bù" aria-label="Làm mới sổ nghỉ bù" onClick={() => refetch()}>
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
        </Button>
      </div>
      <CompOffEntriesGrid
        entries={data.entries}
        gridStorageKey="ta-my-comp-off"
        emptyDescription="Khi bạn làm OT và chọn nghỉ bù, số phút (đã nhân hệ số mức OT) được ghi vào đây sau khi công được tính."
      />
    </div>
  );
};
