import React from 'react';
import { format } from 'date-fns';
import { Handshake, Users } from 'lucide-react';
import { LineChart } from '@/components/common/LineChart';
import { Skeleton } from '@/components/common/Skeleton';
import { LEAD_STATUS_META } from '@/features/crm/crmHelpers';
import type { CrmOverview, HrHeadcountOverview } from '@/features/my-work/homeOverviewService';
import { formatMoneyVnd } from '@/lib/money';
import { Delta, DonutChart, HBarList, MiniStat, SERIES_HEX, StackedBar } from './homeCharts';
import { InlineError, Panel, PanelLink, numberVi } from './homeUi';

const monthLabels = (months: { monthStart: string }[]) =>
  months.map((m, i) => {
    const d = new Date(m.monthStart);
    const mm = d.getMonth() + 1;
    return mm === 1 || i === 0 ? `T${mm}/${format(d, 'yy')}` : `T${mm}`;
  });
const monthFullLabels = (months: { monthStart: string }[]) => months.map((m) => `Tháng ${format(new Date(m.monthStart), 'MM/yyyy')}`);

/** Tiền rút gọn kiểu "1,2 tỷ" / "350 tr" — số đầy đủ ở tooltip. */
const compactVnd = (v: number) => {
  if (Math.abs(v) >= 1e9) return `${(v / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tỷ`;
  if (Math.abs(v) >= 1e6) return `${(v / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 0 })} tr`;
  return numberVi(v);
};

const PanelSkeleton: React.FC = () => (
  <div className="grid gap-4 md:grid-cols-2">
    <div className="flex items-center gap-4">
      <Skeleton className="h-[132px] w-[132px] rounded-full" />
      <div className="flex-1 space-y-2">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-4 w-full" />)}
      </div>
    </div>
    <div className="space-y-2">
      {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-5 w-full" />)}
    </div>
  </div>
);

const SubHeading: React.FC<{ children: React.ReactNode; title?: string }> = ({ children, title }) => (
  <h3 className="mb-2 text-xs font-semibold text-foreground/80" title={title}>
    {children}
  </h3>
);

/* ================================================================== Nhân sự */

export const WorkforcePanel: React.FC<{ data?: HrHeadcountOverview; loading: boolean; error: boolean; onRetry: () => void }> = ({
  data,
  loading,
  error,
  onRetry,
}) => {
  const s = data?.summary;
  return (
    <Panel
      title="Cơ cấu nhân sự"
      subtitle="Nhân sự đang làm việc (không gồm đã nghỉ) trong phạm vi bạn được xem"
      icon={<Users className="h-3.5 w-3.5" />}
      action={<PanelLink to="/hrm/employees">Danh sách</PanelLink>}
    >
      {error ? (
        <InlineError message="Không tải được số liệu nhân sự." onRetry={onRetry} />
      ) : loading || !s ? (
        <PanelSkeleton />
      ) : s.total === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">Chưa có nhân sự đang làm việc trong phạm vi bạn được xem.</p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <MiniStat label="Tổng nhân sự" value={numberVi(s.total)} to="/hrm/employees" />
            <MiniStat label="Vào làm tháng này" value={numberVi(s.joinedThisMonthCount)} />
            <MiniStat label="Đang thử việc" value={numberVi(s.probationCount)} />
            <MiniStat
              label="Tuổi trung bình"
              value={s.averageAge != null ? s.averageAge.toLocaleString('vi-VN', { maximumFractionDigits: 1 }) : '—'}
              title="Tính trên nhân sự đã khai ngày sinh"
            />
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            <div className="min-w-0">
              <SubHeading>Giới tính</SubHeading>
              <DonutChart
                centerLabel="nhân sự"
                slices={[
                  { key: 'male', label: 'Nam', value: s.maleCount, color: 's1' },
                  { key: 'female', label: 'Nữ', value: s.femaleCount, color: 's2' },
                  ...(s.otherGenderCount > 0 ? [{ key: 'other', label: 'Khác', value: s.otherGenderCount, color: 's3' as const }] : []),
                  ...(s.unknownGenderCount > 0 ? [{ key: 'unknown', label: 'Chưa khai báo', value: s.unknownGenderCount, color: 'neutral' as const }] : []),
                ]}
              />
              <div className="mt-4">
                <SubHeading>Trạng thái làm việc</SubHeading>
                <StackedBar
                  parts={[
                    { key: 'active', label: 'Chính thức', value: s.activeCount, className: 'bg-primary' },
                    { key: 'probation', label: 'Thử việc', value: s.probationCount, className: 'bg-primary/50' },
                    { key: 'leave', label: 'Tạm nghỉ', value: s.onLeaveCount, className: 'bg-slate-400 dark:bg-slate-500' },
                  ]}
                />
              </div>
            </div>
            <div className="min-w-0">
              <SubHeading>Theo phòng ban</SubHeading>
              <HBarList items={(data.byDepartment ?? []).map((d) => ({ key: d.label, label: d.label, value: d.count }))} total={s.total} />
            </div>
            <div className="min-w-0 md:col-span-2 xl:col-span-1">
              <SubHeading title="Theo ngày sinh trong hồ sơ nhân sự">Độ tuổi</SubHeading>
              <HBarList
                items={(data.byAgeBand ?? [])
                  .filter((b) => b.label !== 'Chưa rõ' || b.count > 0)
                  .map((b) => ({ key: b.label, label: b.label === 'Chưa rõ' ? 'Chưa khai ngày sinh' : b.label, value: b.count, muted: b.label === 'Chưa rõ' }))}
                total={s.total}
              />
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
};

/* ================================================================== CRM */

const OPEN_LEAD_STATUSES = ['New', 'Assigned', 'Contacted', 'Qualified', 'Recycled'];

export const CrmPanel: React.FC<{ data?: CrmOverview; loading: boolean; error: boolean; onRetry: () => void; chartHeight: number }> = ({
  data,
  loading,
  error,
  onRetry,
  chartHeight,
}) => {
  const s = data?.summary;
  const trend = data?.trend ?? [];
  return (
    <Panel
      title="Kinh doanh (CRM)"
      subtitle="Lead và cơ hội trong phạm vi bạn được xem"
      icon={<Handshake className="h-3.5 w-3.5" />}
      action={<PanelLink to="/crm/leads">Lead</PanelLink>}
    >
      {error ? (
        <InlineError message="Không tải được số liệu CRM." onRetry={onRetry} />
      ) : loading || !s ? (
        <PanelSkeleton />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <MiniStat label="Lead đang mở" value={numberVi(s.openLeadCount)} to="/crm/leads" />
            <MiniStat
              label="Lead mới tháng này"
              value={numberVi(s.newLeadsThisMonth)}
              delta={<Delta value={s.newLeadsThisMonth - s.newLeadsPrevMonth} title={`Tháng trước: ${numberVi(s.newLeadsPrevMonth)}`} />}
            />
            <MiniStat
              label="Cơ hội đang mở"
              value={numberVi(s.openOpportunityCount)}
              title={`Giá trị ước tính: ${formatMoneyVnd(s.openPipelineValue)} ₫`}
              to="/crm/opportunities"
            />
            <MiniStat
              label="Tỉ lệ thắng 90 ngày"
              value={s.winRate90Days != null ? `${s.winRate90Days.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%` : '—'}
              title={`Tháng này: thắng ${s.wonThisMonth} · thua ${s.lostThisMonth}`}
            />
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-5">
            <div className="min-w-0 md:col-span-2">
              <SubHeading>Lead theo trạng thái</SubHeading>
              <HBarList
                items={(data.leadsByStatus ?? []).map((x) => ({
                  key: x.status,
                  label: LEAD_STATUS_META[x.status]?.label ?? x.status,
                  value: x.count,
                  muted: !OPEN_LEAD_STATUSES.includes(x.status),
                  to: `/crm/leads?status=${x.status}`,
                }))}
              />
              <p className="mt-2 flex items-baseline justify-between text-xs text-muted-foreground">
                <span>Giá trị cơ hội đang mở</span>
                <span className="font-semibold tabular-nums text-foreground" title={`${formatMoneyVnd(s.openPipelineValue)} ₫`}>
                  {compactVnd(s.openPipelineValue)}
                </span>
              </p>
            </div>
            <div className="min-w-0 md:col-span-3">
              <SubHeading>Lead mới · cơ hội thắng theo tháng</SubHeading>
              <LineChart
                height={chartHeight}
                labels={monthLabels(trend)}
                tooltipLabels={monthFullLabels(trend)}
                series={[
                  { key: 'leads', label: 'Lead mới', color: SERIES_HEX.s1, values: trend.map((t) => t.newLeadCount), area: true, showValues: true },
                  { key: 'won', label: 'Cơ hội thắng', color: SERIES_HEX.s2, values: trend.map((t) => t.wonCount) },
                ]}
                yDomain={{ left: 'zero' }}
              />
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
};
