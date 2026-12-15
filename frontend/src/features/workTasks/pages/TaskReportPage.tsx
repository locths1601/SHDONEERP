import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, LayoutDashboard, Users } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { Button } from '@/components/common/Button';
import { Skeleton } from '@/components/common/Skeleton';
import { FilterChip } from '@/components/common/InlineFilterChips';
import { formatDateOnly } from '@/lib/utils';
import { usePeriodReport, usePeriodTrend } from '../hooks';
import { addDays, todayIso, type PeriodUserSummary } from '../types';
import { SegmentedControl } from '../components/TaskUi';
import { TaskDetailDrawer } from '../components/TaskDetailDrawer';
import { TaskFormDrawer } from '../components/TaskFormDrawer';
import { ReportOverview } from '../components/report/ReportOverview';
import { ReportPeople } from '../components/report/ReportPeople';
import { PersonReportDrawer } from '../components/report/PersonReportDrawer';
import { PERIOD_COPY, type PeopleFocus, type PeriodType, type ReportTab } from '../components/report/reportModel';

const TREND_PERIODS = 8;

const shiftAnchor = (iso: string, type: PeriodType, dir: 1 | -1) => {
  if (type === 'Day') return addDays(iso, dir);
  if (type === 'Week') return addDays(iso, 7 * dir);
  const [y, m] = iso.split('-').map(Number);
  const d = new Date(y, m - 1 + dir, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

const short = (iso: string) => formatDateOnly(iso).slice(0, 5);
const rangeLabel = (from: string, to: string) => (from.slice(0, 10) === to.slice(0, 10) ? formatDateOnly(from) : `${short(from)} – ${formatDateOnly(to)}`);
const errorStatus = (e: unknown) => (e as { status?: number } | null)?.status;
const errorMessage = (e: unknown) => (e instanceof Error ? e.message : undefined);

/**
 * Báo cáo công việc theo ngày / tuần / tháng.
 * Tab "Tổng quan": chỉ số cả nhóm + xu hướng N kỳ + theo đơn vị + người cần chú ý / tiến bộ.
 * Tab "Theo nhân sự": lưới so sánh kỳ trước – kỳ này; bấm dòng mở chi tiết người.
 * Mọi trạng thái lọc nằm trên URL (giữ khi quay lại từ danh sách việc).
 */
export const TaskReportPage: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab: ReportTab = params.get('tab') === 'people' ? 'people' : 'overview';
  const periodType = (['Day', 'Week', 'Month'].includes(params.get('periodType') ?? '') ? params.get('periodType') : 'Week') as PeriodType;
  const anchorDate = params.get('anchorDate') || todayIso();
  const orgUnitId = params.get('org') || undefined;
  const orgName = params.get('orgName') || '';
  // `userId` là tham số cũ (liên kết từ Workload) — nay mở chi tiết người đó thay vì lọc cả báo cáo.
  const personId = params.get('person') || params.get('userId');
  const focus = (params.get('focus') as PeopleFocus) || 'active';
  const search = params.get('q') ?? '';
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const copy = PERIOD_COPY[periodType];

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const report = usePeriodReport({ periodType, anchorDate, orgUnitId });
  const trend = usePeriodTrend({ periodType, anchorDate, orgUnitId, periods: TREND_PERIODS });
  const data = report.data;
  const users = useMemo(() => data?.users ?? [], [data]);
  const person = useMemo(() => users.find((u) => u.userId === personId) ?? null, [users, personId]);

  const today = todayIso();
  const includesToday = Boolean(data && data.period.currentFrom.slice(0, 10) <= today && today <= data.period.currentTo.slice(0, 10));

  const openPerson = (u: PeriodUserSummary) => set({ person: u.userId, userId: null });
  const personHref = (u: PeriodUserSummary) => {
    const next = new URLSearchParams(params);
    next.set('person', u.userId);
    next.delete('userId');
    return `?${next.toString()}`;
  };
  const openTaskList = (extra: Record<string, string>) => {
    const q = new URLSearchParams({ view: 'all', ...extra });
    if (orgUnitId) {
      q.set('org', orgUnitId);
      if (orgName) q.set('orgName', orgName);
    }
    navigate(`/tasks?${q.toString()}`);
  };

  const comparison = data
    ? data.period.isInProgress
      ? `Tính đến ${short(data.period.currentEffectiveTo)}, so với cùng kỳ ${copy.prev.toLowerCase()} (${rangeLabel(data.period.previousFrom, data.period.previousEffectiveTo)})`
      : `So với ${copy.prev.toLowerCase()} (${rangeLabel(data.period.previousFrom, data.period.previousTo)})`
    : '';

  return (
    <PageContainer
      compact
      title="Báo cáo công việc"
      subtitle="Ngày / tuần / tháng: mỗi người làm gì, tiến bộ hay gặp khó khăn — so với kỳ trước"
      breadcrumbs={[{ label: 'Công việc' }, { label: 'Báo cáo' }]}
      headerMeta={
        data ? (
          <span className="text-[11px] text-slate-500 whitespace-nowrap truncate" title={comparison}>
            {comparison}
            {report.isFetching && ' · đang cập nhật…'}
          </span>
        ) : undefined
      }
      actions={
        <div className="flex items-center gap-2 min-w-0 max-lg:w-full max-lg:overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <SegmentedControl<ReportTab>
            ariaLabel="Chế độ xem"
            value={tab}
            onChange={(v) => set({ tab: v === 'overview' ? null : v })}
            iconOnlyBelow="sm"
            options={[
              { value: 'overview', label: 'Tổng quan', icon: <LayoutDashboard className="w-4 h-4" />, title: 'Tổng quan cả nhóm' },
              { value: 'people', label: 'Theo nhân sự', icon: <Users className="w-4 h-4" />, title: 'So sánh từng người' },
            ]}
          />
          <SegmentedControl<PeriodType>
            ariaLabel="Loại kỳ"
            value={periodType}
            onChange={(p) => set({ periodType: p === 'Week' ? null : p })}
            options={(Object.keys(PERIOD_COPY) as PeriodType[]).map((p) => ({ value: p, label: PERIOD_COPY[p].label }))}
          />
          <div className="flex shrink-0 items-center h-[30px] short:h-6 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <button type="button" className="shrink-0 px-1.5 h-full" aria-label="Kỳ trước" onClick={() => set({ anchorDate: shiftAnchor(anchorDate, periodType, -1) })}>
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              className="px-1 text-xs font-medium whitespace-nowrap tabular-nums"
              title={includesToday ? 'Kỳ hiện tại' : 'Về kỳ hiện tại'}
              onClick={() => set({ anchorDate: null })}
            >
              {data ? rangeLabel(data.period.currentFrom, data.period.currentTo) : '…'}
            </button>
            <button type="button" className="shrink-0 px-1.5 h-full" aria-label="Kỳ sau" onClick={() => set({ anchorDate: shiftAnchor(anchorDate, periodType, 1) })}>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          {orgUnitId && (
            <FilterChip label={`Đơn vị: ${orgName || 'đã chọn'}`} onRemove={() => set({ org: null, orgName: null })} className="h-7 text-[11px] shrink-0" />
          )}
        </div>
      }
    >
      {report.isError ? (
        <div className="rounded-lg border border-red-200 dark:border-red-900 p-6 text-center space-y-2">
          <p className="text-sm text-red-600">
            {errorStatus(report.error) === 403 ? 'Bạn không có quyền xem báo cáo.' : errorMessage(report.error) || 'Không tải được báo cáo.'}
          </p>
          <Button size="sm" variant="outline" onClick={() => report.refetch()}>Thử lại</Button>
        </div>
      ) : report.isLoading || !data ? (
        <div className="space-y-3" aria-busy="true">
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
            {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[74px] w-full" />)}
          </div>
          <Skeleton className="h-[260px] w-full" />
        </div>
      ) : tab === 'overview' ? (
        <ReportOverview
          report={data}
          trend={trend.data}
          trendLoading={trend.isLoading}
          periodType={periodType}
          includesToday={includesToday}
          onOpenPerson={openPerson}
          onFilterOrgUnit={(row) => set({ org: row.orgUnitId, orgName: row.name })}
          onShowPeople={(f) => set({ tab: 'people', focus: f === 'active' ? null : f })}
          onOpenTasks={(status) => openTaskList({ status })}
          onSelectPeriod={(from) => set({ anchorDate: from.slice(0, 10) })}
        />
      ) : (
        <ReportPeople
          users={users}
          isLoading={false}
          focus={focus}
          onFocusChange={(f) => set({ focus: f === 'active' ? null : f })}
          search={search}
          onSearchChange={(v) => set({ q: v || null })}
          onOpenPerson={openPerson}
          personHref={personHref}
          activeUserId={personId}
        />
      )}

      <PersonReportDrawer
        user={person}
        periodType={periodType}
        anchorDate={anchorDate}
        copy={copy}
        onClose={() => set({ person: null, userId: null })}
        onOpenTask={setDetailId}
        onOpenTaskList={(u) => openTaskList({ status: 'Open', assignee: u.userId, assigneeName: u.fullName })}
      />
      <TaskDetailDrawer taskId={detailId} onClose={() => setDetailId(null)} onEdit={(id) => setEditId(id)} />
      <TaskFormDrawer isOpen={Boolean(editId)} taskId={editId} onClose={() => setEditId(null)} />
    </PageContainer>
  );
};
