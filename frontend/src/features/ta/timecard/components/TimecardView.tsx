import React, { useEffect, useMemo } from 'react';
import { Calculator, CalendarCheck, CalendarDays, RefreshCw, UserSearch } from 'lucide-react';
import { Button, Can, DatePicker } from '@/components/common';
import { DataGrid } from '@/components/common/DataGrid';
import { cn } from '@/lib/utils';
import { EmployeeSelect, addDays, formatDateVi, inclusiveDayCount, useEmployeeLookup } from '../../shared';
import { MAX_TIMECARD_RANGE_DAYS, TA_TIMECARD_MANAGE_PERMISSION } from '../constants';
import { useRecalculateTimecard, useTimecardDays } from '../hooks/useTaTimecard';
import type { TaTimecardDay } from '../types';
import { buildRecalculateRequest, defaultTimecardRange, validateTimecardRange } from '../utils/timecard';
import { RecalculateErrorBanner } from './RecalculateErrorBanner';
import { TIMECARD_COLUMNS } from './timecardColumns';

interface Props {
  params: URLSearchParams;
  updateParams: (patch: Record<string, string | null>) => void;
}

const EMPLOYEE_SELECT_ID = 'ta-timecard-employee';

/** Tô nhẹ dòng ngày lễ / nghỉ tuần để mắt lướt theo tuần; mỗi màu có cặp `dark:`. */
const rowTint = (d: TaTimecardDay) =>
  d.dayType === 'Holiday'
    ? { className: 'bg-rose-50/70 hover:bg-rose-50 dark:bg-rose-950/25 dark:hover:bg-rose-950/40' }
    : d.dayType === 'Weekend'
      ? { className: 'bg-slate-50 hover:bg-slate-100/80 dark:bg-slate-800/40 dark:hover:bg-slate-800/70' }
      : null;

/**
 * Bảng công của MỘT nhân viên trong một khoảng ngày (≤ 62 ngày): thanh công cụ một hàng (nhân viên, từ / đến ngày,
 * làm mới, "Tính lại") nằm ngay trong khung lưới, bên dưới là mỗi ngày một dòng. Nhân viên và khoảng ngày giữ trên URL
 * (`emp`, `from`, `to`); không có `from` / `to` thì dùng tháng hiện tại tới hôm nay.
 */
export const TimecardView: React.FC<Props> = ({ params, updateParams }) => {
  const employeeId = params.get('emp') || '';
  const defaults = useMemo(() => defaultTimecardRange(), []);
  const fromDate = params.get('from') || defaults.from;
  const toDate = params.get('to') || defaults.to;
  const rangeError = validateTimecardRange(fromDate, toDate);
  const dayCount = inclusiveDayCount(fromDate, toDate);
  const canQuery = Boolean(employeeId) && !rangeError;

  const employeeLookup = useEmployeeLookup();
  const { data: days = [], isLoading, isFetching, isError, error, refetch } = useTimecardDays(employeeId || undefined, fromDate, toDate);
  const recalc = useRecalculateTimecard();
  const { reset: resetRecalc } = recalc;

  // Lỗi của lần tính trước không còn đúng khi đổi nhân viên / khoảng ngày.
  useEffect(() => {
    resetRecalc();
  }, [employeeId, fromDate, toDate, resetRecalc]);

  const blockReason = !employeeId ? 'Chọn nhân viên trước khi tính lại.' : rangeError;
  const recalcTitle =
    blockReason ??
    (recalc.isPending ? 'Đang tính lại bảng công…' : `Tính lại bảng công từ ${formatDateVi(fromDate)} đến ${formatDateVi(toDate)} cho nhân viên đang chọn`);
  const runRecalc = () => {
    if (!canQuery || recalc.isPending) return;
    recalc.mutate(buildRecalculateRequest(employeeId, fromDate, toDate));
  };
  const openEmployeeSelect = () => {
    const el = document.getElementById(EMPLOYEE_SELECT_ID);
    el?.focus();
    el?.click();
  };

  // Chưa chọn nhân viên mà danh sách nhân viên không tải được (vd. thiếu quyền xem hồ sơ) → báo lỗi thay vì mời chọn.
  const lookupFailed = !employeeId && employeeLookup.isError;
  // `Button` tự thay icon bằng vòng xoay khi `loading`; `aria-busy` báo trạng thái bận cho trình đọc màn hình.
  const busy = recalc.isPending || undefined;

  const empty = !employeeId
    ? {
        icon: <UserSearch className="h-6 w-6" />,
        title: 'Chọn nhân viên để xem bảng công',
        description: 'Bảng công hiện từng ngày của một nhân viên: giờ vào / ra, giờ làm, trễ, sớm, OT và số công được hưởng.',
        action: (
          <Button size="sm" onClick={openEmployeeSelect}>
            <UserSearch className="mr-1.5 h-4 w-4" /> Mở danh sách nhân viên
          </Button>
        ),
      }
    : rangeError
      ? {
          icon: <CalendarDays className="h-6 w-6" />,
          title: 'Khoảng ngày chưa hợp lệ',
          description: 'Chỉnh lại ngày bắt đầu / kết thúc trên thanh công cụ để xem bảng công.',
          action: undefined,
        }
      : {
          icon: <CalendarCheck className="h-6 w-6" />,
          title: 'Chưa có dữ liệu công trong khoảng này',
          description: `Bảng công từ ${formatDateVi(fromDate)} đến ${formatDateVi(toDate)} chưa được tính, hoặc nhân viên nằm ngoài phạm vi bạn được xem.`,
          action: (
            <Can permission={TA_TIMECARD_MANAGE_PERMISSION}>
              <Button size="sm" onClick={runRecalc} loading={recalc.isPending} aria-busy={busy} leftIcon={<Calculator className="h-4 w-4" aria-hidden />}>
                Tính lại
              </Button>
            </Can>
          ),
        };

  return (
    <div className="flex min-w-0 flex-col gap-2 short:gap-1.5">
      <RecalculateErrorBanner error={recalc.error} onReload={() => refetch().then(() => resetRecalc())} isReloading={isFetching} onDismiss={resetRecalc} />

      <DataGrid
        columns={TIMECARD_COLUMNS}
        data={canQuery ? days : []}
        rowKey={(d) => d.id}
        isLoading={canQuery && isLoading}
        isError={lookupFailed || (canQuery && isError)}
        error={lookupFailed ? employeeLookup.error : error}
        onRetry={() => (lookupFailed ? employeeLookup.refetch() : refetch())}
        errorTitle={lookupFailed ? 'Không tải được danh sách nhân viên' : 'Không tải được bảng công'}
        density="compact"
        stickyHeader
        gridStorageKey="ta-timecard-days"
        // Tối đa 62 dòng (một dòng một ngày) → không phân trang, cuộn trong khung lưới.
        pageSize={100}
        rowHighlight={rowTint}
        // MỘT hàng (Rule 25): bộ chọn cuộn ngang trong vùng trái khi hẹp; "Làm mới" + "Tính lại" ghim bên phải.
        toolbarExtraLeft={
          <div role="group" aria-label="Nhân viên và khoảng ngày" className="flex shrink-0 items-center gap-1.5">
            <div className="w-52 shrink-0 sm:w-64 xl:w-72">
              <EmployeeSelect
                id={EMPLOYEE_SELECT_ID}
                value={employeeId}
                onChange={(emp) => updateParams({ emp: emp || null })}
                placeholder="Chọn nhân viên"
                ariaLabel="Nhân viên xem bảng công"
                title="Nhân viên xem bảng công"
                fallbackLabel="Nhân viên đã chọn (không có trong danh sách đang làm việc)"
                size="sm"
              />
            </div>
            <div className="w-32 shrink-0" title="Từ ngày">
              <DatePicker value={fromDate} onChange={(v) => v && updateParams({ from: v })} size="sm" isClearable={false} placeholder="Từ ngày" />
            </div>
            <span className="text-xs text-slate-400 dark:text-slate-500" aria-hidden>
              →
            </span>
            <div className="w-32 shrink-0" title="Đến ngày">
              <DatePicker
                value={toDate}
                onChange={(v) => v && updateParams({ to: v })}
                size="sm"
                isClearable={false}
                minDate={fromDate}
                maxDate={addDays(fromDate, MAX_TIMECARD_RANGE_DAYS - 1)}
                placeholder="Đến ngày"
              />
            </div>
            {rangeError ? (
              <span role="alert" className="shrink-0 whitespace-nowrap text-xs font-medium text-rose-600 dark:text-rose-400">
                {rangeError}
              </span>
            ) : (
              <span className="hidden whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400 xl:inline">{dayCount} ngày</span>
            )}
          </div>
        }
        toolbarExtraRight={
          <>
            <Button
              variant="outline"
              size="sm"
              className="w-8 shrink-0 px-0"
              title="Làm mới bảng công"
              aria-label="Làm mới bảng công"
              onClick={() => refetch()}
              disabled={!canQuery}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
            </Button>
            <Can permission={TA_TIMECARD_MANAGE_PERMISSION}>
              {/* Nút bị khoá không nhận sự kiện chuột → tooltip lý do đặt ở phần tử bọc ngoài. */}
              <span className="inline-flex shrink-0" title={recalcTitle}>
                <Button
                  size="sm"
                  className="shrink-0"
                  aria-label="Tính lại bảng công"
                  aria-busy={busy}
                  onClick={runRecalc}
                  disabled={!canQuery}
                  loading={recalc.isPending}
                >
                  {!recalc.isPending && <Calculator className="h-3.5 w-3.5 sm:mr-1" aria-hidden />}
                  <span className="hidden sm:inline">Tính lại</span>
                </Button>
              </span>
            </Can>
          </>
        }
        emptyIcon={empty.icon}
        emptyTitle={empty.title}
        emptyDescription={empty.description}
        emptyAction={empty.action}
      />
    </div>
  );
};
