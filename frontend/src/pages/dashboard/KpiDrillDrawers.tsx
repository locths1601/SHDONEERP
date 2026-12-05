import React from 'react';
import { format, startOfDay, subDays } from 'date-fns';
import { GraduationCap, Plane, UserPlus, Users } from 'lucide-react';
import type { StudentDirectoryStats } from '@/features/studentDirectory/types/studentDirectory';
import type { DossierFunnelSummary } from '@/features/studentChecklist/types';
import type { EnterpriseLifecycleEventItem } from '@/types/employee';
import {
  HR_METRIC_CODES,
  HR_METRIC_META,
  HrDrillDrawer,
  StudentDrillDrawer,
  inRange,
  type DrillScreenLink,
  type HrDrillTab,
  type HrMetric,
} from './TrendDrillDownDrawers';

export type KpiDrillKey = 'students' | 'new' | 'outcome' | 'hr';

const listLink = (path: string): DrillScreenLink => ({
  label: 'Mở trong danh sách',
  path,
  permission: 'student.directory.view',
  featureName: 'danh sách học viên',
});

interface Props {
  open: KpiDrillKey | null;
  onClose: () => void;
  now: Date;
  stats?: StudentDirectoryStats;
  funnelSummary?: DossierFunnelSummary;
  recentUpdatedCount?: number;
  recentDays: number;
  hrEvents: EnterpriseLifecycleEventItem[];
  hrWindowDays: number;
}

/**
 * Drawer chi tiết cho 4 thẻ KPI trang chủ: mỗi thẻ mở danh sách dữ liệu tạo nên con số,
 * tách theo các chỉ số con (tab) đúng như cách tính trên thẻ.
 */
export const KpiDrillDrawers: React.FC<Props> = ({
  open,
  onClose,
  now,
  stats,
  funnelSummary,
  recentUpdatedCount,
  recentDays,
  hrEvents,
  hrWindowDays,
}) => {
  if (!open) return null;
  const today = format(now, 'yyyy-MM-dd');

  if (open === 'students') {
    return (
      <StudentDrillDrawer
        isOpen
        onClose={onClose}
        scopeKey="kpi-students"
        title="Tổng học viên"
        subtitle="Theo trạng thái hồ sơ, trong phạm vi dữ liệu bạn được cấp quyền"
        icon={<GraduationCap className="h-4 w-4" />}
        tabs={[
          {
            key: 'all',
            label: 'Tất cả học viên',
            color: '#3b82f6',
            count: stats?.totalStudents,
            filter: {},
            screenLink: listLink('/students'),
          },
          {
            key: 'active',
            label: 'Đang hoạt động',
            color: '#10b981',
            count: stats?.activeCount,
            filter: { status: 'Active' },
            screenLink: listLink('/students?status=Active'),
          },
          {
            key: 'inactive',
            label: 'Ngừng hoạt động',
            color: '#f43f5e',
            count: stats?.inactiveCount,
            filter: { status: 'Inactive' },
            screenLink: listLink('/students?status=Inactive'),
          },
        ]}
      />
    );
  }

  if (open === 'new') {
    const created30 = format(subDays(now, 30), 'yyyy-MM-dd');
    const updatedFrom = format(subDays(now, recentDays), 'yyyy-MM-dd');
    return (
      <StudentDrillDrawer
        isOpen
        onClose={onClose}
        scopeKey="kpi-new"
        title="Học viên mới & hồ sơ cập nhật"
        subtitle={`Tính đến ${format(now, 'dd/MM/yyyy')}`}
        icon={<UserPlus className="h-4 w-4" />}
        tabs={[
          {
            key: 'created',
            label: 'Học viên mới 30 ngày',
            color: '#10b981',
            count: stats?.newLast30DaysCount,
            description: `Hồ sơ tạo từ ${format(subDays(now, 30), 'dd/MM/yyyy')} đến nay, mới nhất trước.`,
            filter: { createdFrom: created30, createdTo: today },
            screenLink: listLink(`/students?createdFrom=${created30}&sortBy=CreatedAtUtc&sortOrder=DESC`),
          },
          {
            key: 'updated',
            label: `Hồ sơ cập nhật ${recentDays} ngày`,
            color: '#6366f1',
            count: recentUpdatedCount,
            description: `Hồ sơ có thay đổi từ ${format(subDays(now, recentDays), 'dd/MM/yyyy')} đến nay, gần nhất trước.`,
            filter: { updatedFrom, sortBy: 'UpdatedAtUtc', sortOrder: 'DESC' },
            extraColumn: 'updated',
            screenLink: listLink(`/students?sortBy=UpdatedAtUtc&sortOrder=DESC`),
          },
        ]}
      />
    );
  }

  if (open === 'outcome') {
    const todayEnd = startOfDay(now).getTime() + 86_400_000 - 1;
    return (
      <StudentDrillDrawer
        isOpen
        onClose={onClose}
        scopeKey="kpi-outcome"
        title="Kết quả đầu ra hồ sơ du học"
        subtitle="Học viên đã có visa và đã xuất cảnh"
        icon={<Plane className="h-4 w-4" />}
        tabs={[
          {
            key: 'visa',
            label: 'Có visa',
            color: '#8b5cf6',
            count: funnelSummary?.visaGrantedCount,
            description: 'Học viên có kết quả visa "Có visa".',
            filter: { visaResult: 'Granted', sortBy: 'DepartureDate', sortOrder: 'DESC' },
            extraColumn: 'outcome',
            screenLink: listLink('/students?visaResult=Granted'),
          },
          {
            key: 'departed',
            label: 'Đã bay',
            color: '#0ea5e9',
            count: funnelSummary?.departedCount,
            description: 'Học viên có ngày bay đến hết hôm nay, ngày bay gần nhất trước.',
            filter: { sortBy: 'DepartureDate', sortOrder: 'DESC' },
            clientPredicate: (r) => !!r.departureDate && new Date(r.departureDate).getTime() <= todayEnd,
            extraColumn: 'outcome',
          },
        ]}
      />
    );
  }

  // Biến động nhân sự trong N ngày (theo ngày hiệu lực) — khớp cách tính trên thẻ.
  const from = subDays(now, hrWindowDays);
  const to = new Date(8.64e15);
  const inWindow = (e: EnterpriseLifecycleEventItem) => inRange(e, from, to);
  const knownCodes = Object.values(HR_METRIC_CODES).flat();
  const metricTabs: HrDrillTab[] = (Object.keys(HR_METRIC_META) as HrMetric[]).map((m) => ({
    key: m,
    label: HR_METRIC_META[m].label,
    color: HR_METRIC_META[m].color,
    count: hrEvents.filter((e) => inWindow(e) && HR_METRIC_CODES[m].includes(e.eventCode)).length,
    match: (e) => inWindow(e) && HR_METRIC_CODES[m].includes(e.eventCode),
  }));
  const tabs: HrDrillTab[] = [
    {
      key: 'all',
      label: 'Tất cả biến động',
      color: '#f59e0b',
      count: hrEvents.filter(inWindow).length,
      match: inWindow,
    },
    ...metricTabs,
    {
      key: 'other',
      label: 'Khác (HĐ, lương…)',
      color: '#6366f1',
      count: hrEvents.filter((e) => inWindow(e) && !knownCodes.includes(e.eventCode)).length,
      match: (e) => inWindow(e) && !knownCodes.includes(e.eventCode),
    },
  ];
  return (
    <HrDrillDrawer
      isOpen
      onClose={onClose}
      scopeKey="kpi-hr"
      title={`Biến động nhân sự ${hrWindowDays} ngày`}
      subtitle={`Từ ${format(from, 'dd/MM/yyyy')} đến nay · theo ngày hiệu lực`}
      icon={<Users className="h-4 w-4" />}
      events={hrEvents}
      tabs={tabs}
    />
  );
};
