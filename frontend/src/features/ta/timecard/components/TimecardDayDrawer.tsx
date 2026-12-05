import React, { useEffect, useState } from 'react';
import { Bug, Calculator, CalendarClock, CalendarX, Pencil, PencilLine, Undo2 } from 'lucide-react';
import { Button, EmptyState, IconButton, QueryErrorState, Select, SideDrawer, Skeleton, Tabs } from '@/components/common';
import { DataGrid } from '@/components/common/DataGrid';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { ExplainDayLink, TA_EXPLANATION_VIEW_PERMISSION } from '../../requests';
import { asTaApiError, formatDateVi, formatNumberVi, formatWeekdayDateVi, isoDayOfWeek, selectValue } from '../../shared';
import { CALC_RUN_STATUS_LABELS, CALC_TRIGGER_LABELS, TA_TIMECARD_EDIT_PERMISSION, TA_TIMECARD_MANAGE_PERMISSION } from '../constants';
import { useRecalculateTimecard, useTimecardDayDetail, useTimecardDays } from '../hooks/useTaTimecard';
import type { TaTimecardDayDetail, TaTimecardGridRow } from '../types';
import { buildRecalculateRequest, formatLogTime, formatMinutes } from '../utils/timecard';
import { TIMECARD_DETAIL_FIELDS, buildTimecardDetailRows, formatUtcDateTimeVi, parseLogPairs } from '../utils/timecardDetail';
import { isOverridableField } from '../utils/timecardOverride';
import { timecardDayFlags } from '../utils/timecardGrid';
import { RecalculateErrorBanner } from './RecalculateErrorBanner';
import { CalculationStatusBadge, TimecardDayTypeBadge } from './TimecardBadges';
import { TimecardOverrideEditDialog, TimecardOverrideRemoveDialog } from './TimecardOverrideDialogs';
import { TIMECARD_COLUMNS } from './timecardColumns';

type DrawerTab = 'day' | 'period' | 'debug';

interface Props {
  /** Dòng nhân viên của ô đang mở; null = đóng. */
  row: TaTimecardGridRow | null;
  /** Ngày của ô đang mở, "yyyy-MM-dd". */
  date: string | null;
  /** Ô đã có kết quả tính (lưới biết sẵn) — chưa có thì không gọi API chi tiết. */
  hasDay: boolean;
  /** Khoảng ngày lưới đang xem — tab "Cả kỳ" và lệnh tính lại cả kỳ dùng khoảng này. */
  range: { from: string; to: string };
  onClose: () => void;
}

const SECTION = 'rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900';
const SECTION_TITLE = 'mb-2 text-2xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400';
const TH = 'border-b border-slate-200 px-2 py-1.5 text-2xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400';
const TD = 'border-b border-slate-100 px-2 py-1.5 align-top dark:border-slate-800/80';

function Fact({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="text-2xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="mt-0.5 min-w-0 break-words text-sm text-slate-800 dark:text-slate-100">
        {children || <span className="text-slate-400 dark:text-slate-500">—</span>}
      </dd>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-3" data-testid="ta-timecard-day-skeleton" aria-busy>
      <div className={SECTION}>
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="mt-2 h-4 w-2/3" />
      </div>
      <div className={SECTION}>
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="mb-2 h-5 w-full last:mb-0" />
        ))}
      </div>
    </div>
  );
}

interface DayTabProps {
  detail: TaTimecardDayDetail;
  /** Người dùng có ta.timecard.edit (server kiểm lại tại pháp nhân của ngày). */
  canEdit: boolean;
  onEdit: (field: string) => void;
  onRemove: (field: string) => void;
  /** Liên kết "Giải trình" của ngày (chỉ khi người xem lập thay được); null = không hiện. */
  explainLink?: React.ReactNode;
}

/**
 * Tab "Ngày": trạng thái, giờ vào / ra, bảng giá trị hiệu lực cạnh giá trị bộ tính công (dòng sửa tay được tô nổi). Có quyền sửa
 * tay: mỗi chỉ số có nút "Sửa tay" (và "Gỡ sửa tay" khi đang sửa); chỉ số đang ẩn vì bằng 0 chọn qua ô "Sửa tay chỉ số khác".
 */
function DayTab({ detail, canEdit, onEdit, onRemove, explainLink }: DayTabProps) {
  const { day } = detail;
  const rows = buildTimecardDetailRows(detail);
  const shown = new Set(rows.map((r) => r.field));
  const hiddenEditable = TIMECARD_DETAIL_FIELDS.filter((f) => isOverridableField(f.field) && !shown.has(f.field));
  const pairs = parseLogPairs(day.logPairsJson, day.workDate);
  const flags = timecardDayFlags(day);
  return (
    <div className="space-y-3">
      <section className={SECTION} aria-label="Tổng quan ngày công">
        <div className="mb-2 flex min-w-0 flex-wrap items-center gap-1.5">
          <CalculationStatusBadge status={day.calculationStatus} />
          <TimecardDayTypeBadge dayType={day.dayType} />
          {flags.map((flag) => (
            <StatusBadge key={flag} status="Warning" label={flag} tone="warning" size="sm" />
          ))}
          {detail.overrides.length > 0 && <StatusBadge status="Override" label={`${detail.overrides.length} giá trị sửa tay`} tone="warning" size="sm" />}
          {explainLink}
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4">
          <Fact label="Ca làm việc">{day.shiftName}</Fact>
          <Fact label="Giờ vào">{formatLogTime(day.firstIn, day.workDate)}</Fact>
          <Fact label="Giờ ra">{formatLogTime(day.lastOut, day.workDate)}</Fact>
          <Fact label="Giờ yêu cầu">{formatMinutes(day.requiredMinutes)}</Fact>
          {day.holidayName && <Fact label="Ngày lễ">{day.holidayName}</Fact>}
          <Fact label="Pháp nhân">{day.legalEntityName}</Fact>
          <Fact label="Đơn vị">{day.orgUnitName}</Fact>
          {pairs.length > 0 && (
            <Fact label="Cặp vào / ra đã ghép" className="col-span-2">
              <span className="tabular-nums">{pairs.map((p) => `${p.in || '?'} → ${p.out || '?'}`).join(' · ')}</span>
            </Fact>
          )}
        </dl>
      </section>

      <section className={SECTION} aria-label="Kết quả tính công">
        <div className="mb-2 flex min-w-0 items-center justify-between gap-2">
          <h3 className={cn(SECTION_TITLE, 'mb-0 min-w-0 truncate')}>Kết quả tính công</h3>
          {canEdit && hiddenEditable.length > 0 && (
            <Select
              size="sm"
              className="w-44 shrink-0 sm:w-56"
              aria-label="Sửa tay chỉ số khác"
              placeholder="Sửa tay chỉ số khác…"
              value=""
              options={hiddenEditable.map((f) => ({
                value: f.field,
                label: f.label,
              }))}
              onChange={(v: unknown) => {
                const field = selectValue(v);
                if (field) onEdit(field);
              }}
            />
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] border-separate border-spacing-0 text-sm" data-testid="ta-timecard-day-values">
            <thead>
              <tr>
                <th scope="col" className={cn(TH, 'text-left')}>
                  Chỉ số
                </th>
                <th scope="col" className={cn(TH, 'text-right')} title="Giá trị dùng để chốt công: sửa tay đang hiệu lực, không có thì giá trị bộ tính công">
                  Hiệu lực
                </th>
                <th scope="col" className={cn(TH, 'text-right')} title="Giá trị bộ tính công tính ra — không đổi khi sửa tay">
                  Bộ tính công
                </th>
                <th scope="col" className={cn(TH, 'text-left')}>
                  Sửa tay
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.field} data-testid={`ta-timecard-value-${r.field}`} className={r.override ? 'bg-amber-50/70 dark:bg-amber-950/20' : undefined}>
                  <th scope="row" className={cn(TD, 'text-left font-normal text-slate-600 dark:text-slate-300')}>
                    {r.label}
                  </th>
                  <td className={cn(TD, 'text-right font-semibold tabular-nums text-slate-900 dark:text-white')}>{r.effective}</td>
                  <td
                    className={cn(
                      TD,
                      'text-right tabular-nums',
                      r.changed ? 'text-slate-500 line-through dark:text-slate-400' : 'text-slate-500 dark:text-slate-400'
                    )}
                  >
                    {r.engine || '—'}
                  </td>
                  <td className={cn(TD, 'text-left text-xs text-slate-600 dark:text-slate-300')}>
                    <div className="flex min-w-0 items-start gap-1.5">
                      {r.override && (
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="inline-flex min-w-0 items-center gap-1">
                            <PencilLine className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
                            <span className="min-w-0 break-words">{r.override.reason}</span>
                          </span>
                          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-2xs text-slate-500 dark:text-slate-400">
                            <EmployeeNameTag
                              userId={r.override.createdByUserId}
                              name={r.override.createdByName ?? 'Người dùng'}
                              nameClassName="text-2xs font-medium"
                            />
                            <span className="tabular-nums">{formatUtcDateTimeVi(r.override.createdAtUtc)}</span>
                          </span>
                        </div>
                      )}
                      {canEdit && isOverridableField(r.field) && (
                        <span className="ml-auto flex shrink-0 items-center gap-0.5">
                          <IconButton size="xs" icon={Pencil} label={`Sửa tay ${r.label}`} onClick={() => onEdit(r.field)} />
                          {r.override && (
                            <IconButton
                              size="xs"
                              icon={Undo2}
                              label={`Gỡ sửa tay ${r.label}`}
                              className="text-rose-600 hover:text-rose-700 dark:text-rose-400"
                              onClick={() => onRemove(r.field)}
                            />
                          )}
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/** Tab "Debug" (chỉ khi có quyền tính lại): ghi chú của bộ tính công, số liệu thô, lượt tính đã ghi dòng này. */
function DebugTab({ employeeId, date }: { employeeId: string; date: string }) {
  const { data, isLoading, isError, error, refetch } = useTimecardDayDetail(employeeId, date, { debug: true });
  if (isLoading) return <DetailSkeleton />;
  if (isError || !data) return <QueryErrorState compact error={error} onRetry={() => refetch()} title="Không tải được thông tin debug" />;
  const { day, debug } = data;
  const run = debug?.run ?? null;
  return (
    <div className="space-y-3" data-testid="ta-timecard-debug">
      <section className={SECTION} aria-label="Ghi chú của bộ tính công">
        <h3 className={SECTION_TITLE}>Ghi chú của bộ tính công</h3>
        <p className="whitespace-pre-wrap break-words font-mono text-xs text-slate-700 dark:text-slate-200">
          {debug?.debugNote || <span className="font-sans text-slate-400 dark:text-slate-500">Không có ghi chú.</span>}
        </p>
      </section>

      <section className={SECTION} aria-label="Số liệu thô">
        <h3 className={SECTION_TITLE}>Số liệu thô (trước khi áp quy tắc)</h3>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4">
          <Fact label="Giờ theo log">{formatMinutes(day.rawLogMinutes)}</Fact>
          <Fact label="Phút dùng tính công">{formatMinutes(day.totalMinutesForCardCount)}</Fact>
          <Fact label="Công chuẩn của ca">{formatNumberVi(day.shiftCardCount)}</Fact>
          <Fact label="Giờ làm trong ca">{formatMinutes(day.nonOtMinutes)}</Fact>
          <Fact label="Trễ thực tế">{formatMinutes(day.realLateMinutes)}</Fact>
          <Fact label="Sớm thực tế">{formatMinutes(day.realEarlyMinutes)}</Fact>
          <Fact label="OT thực tế">{formatMinutes(day.otRealMinutes)}</Fact>
          <Fact label="OT được duyệt">{formatMinutes(day.otApprovedMinutes)}</Fact>
          <Fact label="Cặp vào / ra (JSON)" className="col-span-2 md:col-span-4">
            {day.logPairsJson && <code className="break-all font-mono text-xs">{day.logPairsJson}</code>}
          </Fact>
        </dl>
      </section>

      <section className={SECTION} aria-label="Lượt tính công">
        <h3 className={SECTION_TITLE}>Lượt tính đã ghi dòng này</h3>
        {run ? (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4">
            <Fact label="Trạng thái">
              <StatusBadge status={run.status} label={CALC_RUN_STATUS_LABELS[run.status] ?? run.status} size="sm" />
            </Fact>
            <Fact label="Nguồn kích hoạt">{CALC_TRIGGER_LABELS[run.trigger] ?? run.trigger}</Fact>
            <Fact label="Bắt đầu">{formatUtcDateTimeVi(run.startedAtUtc)}</Fact>
            <Fact label="Thời gian chạy">{run.durationMs != null ? `${formatNumberVi(run.durationMs)} ms` : ''}</Fact>
            <Fact label="Khoảng ngày">{`${formatDateVi(run.fromDate)} – ${formatDateVi(run.toDate)}`}</Fact>
            <Fact label="Số nhân viên / số ngày">{`${formatNumberVi(run.employeeCount)} / ${formatNumberVi(run.dayRowCount)}`}</Fact>
            <Fact label="Người chạy" className="col-span-2">
              {run.requestedByUserId && <EmployeeNameTag userId={run.requestedByUserId} name={run.requestedByName ?? 'Người dùng'} nameClassName="text-sm" />}
            </Fact>
            <Fact label="Mã lượt tính" className="col-span-2 md:col-span-4">
              <code className="select-all break-all font-mono text-xs">{run.id}</code>
            </Fact>
          </dl>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">Dòng này không gắn với lượt tính nào.</p>
        )}
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-slate-100 pt-3 md:grid-cols-4 dark:border-slate-800">
          <Fact label="Tính lúc">{formatUtcDateTimeVi(day.calculatedAtUtc)}</Fact>
          <Fact label="Mã dòng ngày công" className="col-span-2 md:col-span-3">
            <code className="select-all break-all font-mono text-xs">{day.id}</code>
          </Fact>
        </dl>
      </section>
    </div>
  );
}

/** Tab "Cả kỳ": mọi ngày công của nhân viên trong khoảng lưới đang xem (giá trị bộ tính công, đủ cột). */
function PeriodTab({ employeeId, range }: { employeeId: string; range: { from: string; to: string } }) {
  const { data = [], isLoading, isError, error, refetch } = useTimecardDays(employeeId, range.from, range.to);
  return (
    <DataGrid
      columns={TIMECARD_COLUMNS}
      data={data}
      rowKey={(d) => d.id}
      isLoading={isLoading}
      isError={isError}
      error={error}
      onRetry={() => refetch()}
      errorTitle="Không tải được bảng công của nhân viên"
      density="compact"
      stickyHeader
      gridStorageKey="ta-timecard-days"
      // Tối đa 62 dòng (một dòng một ngày) → không phân trang, cuộn trong khung lưới.
      pageSize={100}
      emptyIcon={<CalendarX className="h-6 w-6" />}
      emptyTitle="Chưa có dữ liệu công trong kỳ này"
      emptyDescription={`Bảng công từ ${formatDateVi(range.from)} đến ${formatDateVi(range.to)} của nhân viên này chưa được tính.`}
    />
  );
}

/**
 * Ngăn chi tiết của một ô trên lưới bảng công: tab "Ngày" (giá trị hiệu lực + giá trị bộ tính công + sửa tay), "Cả kỳ"
 * (mọi ngày của nhân viên), và "Debug" — tab Debug chỉ hiện khi người dùng có quyền ta.timecard.manage (server kiểm lại và
 * từ chối lời gọi debug nếu thiếu quyền tại pháp nhân của ngày). Người có quyền đó cũng tính lại được ngày / cả kỳ tại đây.
 */
export function TimecardDayDrawer({ row, date, hasDay, range, onClose }: Props) {
  const isOpen = Boolean(row && date);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canManage = hasPermission(TA_TIMECARD_MANAGE_PERMISSION);
  const canEdit = hasPermission(TA_TIMECARD_EDIT_PERMISSION);
  // Liên kết "Giải trình" mở màn "Giải trình công" (cần ta.explanation.view); ExplainDayLink tự kiểm ta.explanation.create.
  const canOpenExplanations = hasPermission(TA_EXPLANATION_VIEW_PERMISSION);
  const [tab, setTab] = useState<DrawerTab>('day');
  /** Hộp thoại sửa tay / gỡ sửa tay đang mở cho trường nào. */
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const employeeId = row?.employeeId;
  const detail = useTimecardDayDetail(employeeId, date ?? undefined, {
    enabled: isOpen && hasDay,
  });
  const recalc = useRecalculateTimecard();
  const { reset: resetRecalc } = recalc;

  // Mở ô khác → về tab "Ngày" và bỏ lỗi tính lại của ô trước.
  useEffect(() => {
    setTab('day');
    setEditing(null);
    setRemoving(null);
    resetRecalc();
  }, [employeeId, date, resetRecalc]);

  const notFound = asTaApiError(detail.error).status === 404;
  const notCalculated = isOpen && (!hasDay || (detail.isError && notFound));
  const runRecalc = (from: string, to: string) => {
    if (!employeeId || recalc.isPending) return;
    recalc.mutate(buildRecalculateRequest(employeeId, from, to));
  };

  const tabs = [
    { id: 'day', label: 'Ngày' },
    { id: 'period', label: 'Cả kỳ' },
    ...(canManage
      ? [
          {
            id: 'debug',
            label: 'Debug',
            icon: <Bug className="h-3.5 w-3.5" aria-hidden />,
          },
        ]
      : []),
  ];
  const activeTab: DrawerTab = tab === 'debug' && !canManage ? 'day' : tab;
  const dayLabel = date ? formatWeekdayDateVi(date, isoDayOfWeek(date)) : '';
  const busy = recalc.isPending || undefined;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title="Chi tiết ngày công"
      subtitle={dayLabel}
      icon={<CalendarClock className="h-5 w-5" aria-hidden />}
      footer={
        canManage && row && date ? (
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => runRecalc(range.from, range.to)}
              disabled={recalc.isPending}
              title={`Tính lại từ ${formatDateVi(range.from)} đến ${formatDateVi(range.to)} cho nhân viên này`}
            >
              Tính lại cả kỳ
            </Button>
            <Button onClick={() => runRecalc(date, date)} loading={recalc.isPending} aria-busy={busy} leftIcon={<Calculator className="h-4 w-4" aria-hidden />}>
              Tính lại ngày này
            </Button>
          </div>
        ) : undefined
      }
    >
      {row && date && (
        <div className="flex min-w-0 flex-col gap-3" data-testid="ta-timecard-day-drawer">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <div className="min-w-0">
              <EmployeeNameTag employeeId={row.employeeId} name={row.employeeName ?? row.employeeCode} code={row.employeeCode} nameClassName="text-sm" />
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {[row.jobTitle, row.orgUnitName, row.legalEntityName].filter(Boolean).join(' · ') || '—'}
              </p>
            </div>
            <Tabs tabs={tabs} activeTab={activeTab} onChange={(id) => setTab(id as DrawerTab)} size="sm" showDropdown={false} />
          </div>

          <RecalculateErrorBanner
            error={recalc.error}
            onReload={() => detail.refetch().then(() => resetRecalc())}
            isReloading={detail.isFetching}
            onDismiss={resetRecalc}
          />

          {activeTab === 'period' ? (
            <PeriodTab employeeId={row.employeeId} range={range} />
          ) : activeTab === 'debug' && !notCalculated ? (
            <DebugTab employeeId={row.employeeId} date={date} />
          ) : notCalculated ? (
            <EmptyState
              icon={<CalendarX className="h-6 w-6" />}
              title="Ngày này chưa có kết quả tính công"
              description={
                canManage
                  ? `Bộ tính công chưa chạy cho ${dayLabel}, hoặc ngày này nằm ngoài phạm vi bạn được xem. Bấm "Tính công ngày này" để tính.`
                  : `Bộ tính công chưa chạy cho ${dayLabel}, hoặc ngày này nằm ngoài phạm vi bạn được xem. Liên hệ nhân sự phụ trách chấm công nếu cần tính lại.`
              }
              action={
                canManage ? (
                  <Button
                    size="sm"
                    onClick={() => runRecalc(date, date)}
                    loading={recalc.isPending}
                    aria-busy={busy}
                    leftIcon={<Calculator className="h-4 w-4" aria-hidden />}
                  >
                    Tính công ngày này
                  </Button>
                ) : undefined
              }
            />
          ) : detail.isLoading ? (
            <DetailSkeleton />
          ) : detail.isError || !detail.data ? (
            <QueryErrorState compact error={detail.error} onRetry={() => detail.refetch()} title="Không tải được chi tiết ngày công" />
          ) : (
            <DayTab
              detail={detail.data}
              canEdit={canEdit}
              onEdit={setEditing}
              onRemove={setRemoving}
              explainLink={
                canOpenExplanations ? (
                  <ExplainDayLink
                    scope="hr"
                    employeeId={row.employeeId}
                    workDate={detail.data.day.workDate}
                    calculationStatus={detail.data.day.calculationStatus}
                    className="ml-auto shrink-0"
                  />
                ) : null
              }
            />
          )}
        </div>
      )}
      {detail.data && (
        <>
          <TimecardOverrideEditDialog
            detail={detail.data}
            field={editing}
            onClose={() => setEditing(null)}
            onReload={() => detail.refetch()}
            isReloading={detail.isFetching}
          />
          <TimecardOverrideRemoveDialog detail={detail.data} field={removing} onClose={() => setRemoving(null)} />
        </>
      )}
    </SideDrawer>
  );
}
