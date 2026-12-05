import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw, Wallet } from 'lucide-react';
import { Button, CustomSelect } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { useMyLeaveBalance } from '../hooks/useTaBalance';
import type { TaLeaveBalanceRow } from '../types';
import { balanceYearOptions, readBalanceYear } from '../utils/balance';
import { BALANCE_COLUMN_HINTS, DaysCell, RemainingCell } from './BalanceCells';

type MyBalanceGridRow = TaLeaveBalanceRow & { id: string };

const COLUMNS: Column<MyBalanceGridRow>[] = [
  {
    key: 'leaveType',
    header: 'Loại nghỉ',
    minWidth: '180px',
    sortable: false,
    accessorFn: (r) => `${r.leaveTypeCode} ${r.leaveTypeName}`,
    render: (r) => (
      <span className="block truncate text-sm text-slate-800 dark:text-slate-100" title={`${r.leaveTypeCode} — ${r.leaveTypeName}`}>
        {r.leaveTypeName}
      </span>
    ),
  },
  {
    key: 'entitled',
    header: 'Quỹ năm',
    width: '100px',
    align: 'right',
    sortable: false,
    accessorFn: (r) => r.entitledDays,
    render: (r) => <DaysCell value={r.entitledDays} title={BALANCE_COLUMN_HINTS.entitled} />,
  },
  {
    key: 'available',
    header: 'Dùng được',
    width: '108px',
    align: 'right',
    sortable: false,
    accessorFn: (r) => r.availableDays,
    render: (r) => <DaysCell value={r.availableDays} title={BALANCE_COLUMN_HINTS.available} />,
  },
  {
    key: 'used',
    header: 'Đã nghỉ',
    width: '96px',
    align: 'right',
    sortable: false,
    accessorFn: (r) => r.usedDays,
    render: (r) => <DaysCell value={r.usedDays} title={BALANCE_COLUMN_HINTS.used} />,
  },
  {
    key: 'pending',
    header: 'Chờ duyệt',
    width: '104px',
    align: 'right',
    sortable: false,
    accessorFn: (r) => r.pendingDays,
    render: (r) => <DaysCell value={r.pendingDays} className={r.pendingDays > 0 ? 'text-amber-700 dark:text-amber-400' : undefined} title={BALANCE_COLUMN_HINTS.pending} />,
  },
  {
    key: 'remaining',
    header: 'Còn lại',
    width: '150px',
    align: 'right',
    sortable: false,
    accessorFn: (r) => r.remainingDays,
    render: (r) => (
      <span title={BALANCE_COLUMN_HINTS.remaining}>
        <RemainingCell value={r.remainingDays} testId={`ta-my-balance-remaining-${r.leaveTypeCode}`} />
      </span>
    ),
  },
];

/**
 * "Quỹ phép của tôi": quỹ của chính người đăng nhập theo từng loại nghỉ có trừ quỹ. Tự chứa (lưới + chọn năm) để đặt
 * được làm một tab của màn "Công của tôi" (T07) — năm đang xem nằm trên URL với tiền tố `lb`. Chỉ đọc: quỹ do HR khai báo.
 */
export const MyLeaveBalancePanel: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const currentYear = new Date().getFullYear();
  const year = readBalanceYear(params.get('lbYear'), currentYear);
  const setYear = (next: number) => {
    const copy = new URLSearchParams(params);
    if (next === currentYear) copy.delete('lbYear');
    else copy.set('lbYear', String(next));
    setParams(copy, { replace: true });
  };

  const { data, isLoading, isFetching, isError, error, refetch } = useMyLeaveBalance(year);
  const items = useMemo<MyBalanceGridRow[]>(() => (data ?? []).map((r) => ({ ...r, id: r.leaveTypeId })), [data]);
  const yearOptions = useMemo(() => balanceYearOptions(currentYear, year).map((y) => ({ value: String(y), label: `Năm ${y}` })), [currentYear, year]);

  return (
    <DataGrid
      columns={COLUMNS}
      data={items}
      rowKey={(r) => r.id}
      isLoading={isLoading}
      isError={isError}
      error={error}
      onRetry={() => refetch()}
      errorTitle="Không tải được quỹ phép của bạn"
      density="compact"
      stickyHeader
      gridStorageKey="ta-my-leave-balance"
      hideToolbarSearch
      toolbarExtraLeft={
        <div className="w-28 shrink-0">
          <CustomSelect
            options={yearOptions}
            value={String(year)}
            onChange={(next) => setYear(Number(next) || currentYear)}
            isClearable={false}
            size="sm"
            ariaLabel="Năm của quỹ phép"
            title="Năm của quỹ phép"
          />
        </div>
      }
      toolbarExtraRight={
        <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới quỹ phép" aria-label="Làm mới quỹ phép" onClick={() => refetch()}>
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
        </Button>
      }
      emptyIcon={<Wallet className="h-6 w-6" />}
      emptyTitle={`Bạn chưa có quỹ phép cho năm ${year}`}
      emptyDescription="Quỹ phép do Phòng Nhân sự khai báo đầu năm hoặc khi bạn mới vào. Loại nghỉ không trừ quỹ (ví dụ nghỉ không lương) không hiện ở đây. Hãy liên hệ Phòng Nhân sự nếu bạn cho rằng mình phải có quỹ."
      emptyAction={
        year !== currentYear ? (
          <Button size="sm" variant="outline" onClick={() => setYear(currentYear)}>
            Xem năm {currentYear}
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => refetch()}>
            <RefreshCw className="mr-1.5 h-4 w-4" /> Làm mới
          </Button>
        )
      }
    />
  );
};
