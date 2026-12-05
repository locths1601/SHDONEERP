import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  FileClock,
  FileSpreadsheet,
  FileX,
  FolderOpen,
  GitBranch,
  PlaneTakeoff,
  RefreshCw,
  ShieldCheck,
  Table2,
  UserCheck,
  UserX,
  Users,
  UsersRound,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, EmptyState, Skeleton, StatCard } from '@/components/common';
import { CONTROL_FOCUS, CONTROL_HEIGHT, CONTROL_RADIUS, CONTROL_TEXT } from '@/lib/controlSize';
import { formatDateOnly } from '../../../lib/utils';
import type {
  StudentDirectoryFilterQuery,
  StudentDirectoryStats,
  StudentOrgFilters,
} from '../types/studentDirectory';
import type { DossierFunnelBucket, DossierFunnelSummary } from '../../studentChecklist/types';
import type { BuiltInViewType } from './StudentSavedViewsBar';

export interface OverviewDrillDownOptions {
  filters?: Partial<StudentDirectoryFilterQuery>;
  builtInView?: BuiltInViewType;
}

interface StudentOverviewDashboardProps {
  stats?: StudentDirectoryStats | null;
  dossierSummary?: DossierFunnelSummary | null;
  milestones?: DossierFunnelBucket[];
  trainingStatuses?: DossierFunnelBucket[];
  orgFilters?: StudentOrgFilters;
  selectedLegalEntityId?: string;
  onSelectLegalEntity?: (legalEntityId?: string) => void;
  isLoading?: boolean;
  isFunnelLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  canManage?: boolean;
  onOpenList: (options?: OverviewDrillDownOptions) => void;
  onOpenQuickEntry?: () => void;
  onOpenDuplicates?: () => void;
}

interface PhaseMeta {
  id: 'unstarted' | 'prep' | 'school' | 'visa';
  title: string;
  shortLabel: string;
  barClass: string;
  fillClass: string;
  pillClass: string;
  titleClass: string;
}

const PHASES: Record<PhaseMeta['id'], PhaseMeta> = {
  unstarted: {
    id: 'unstarted',
    title: 'Chưa vào quy trình',
    shortLabel: 'Chưa bắt đầu',
    barClass: 'bg-slate-400 dark:bg-slate-500',
    fillClass: 'bg-slate-400/15 dark:bg-slate-500/20',
    pillClass: 'bg-slate-200/80 text-slate-800 dark:bg-slate-700 dark:text-slate-100',
    titleClass: 'text-slate-700 dark:text-slate-300',
  },
  prep: {
    id: 'prep',
    title: 'GĐ 1 · Chuẩn bị & Dịch thuật (1–4)',
    shortLabel: 'GĐ 1: Hồ sơ (1–4)',
    barClass: 'bg-sky-500',
    fillClass: 'bg-sky-500/15 dark:bg-sky-400/20',
    pillClass: 'bg-sky-100 text-sky-800 dark:bg-sky-900/70 dark:text-sky-200',
    titleClass: 'text-sky-700 dark:text-sky-300',
  },
  school: {
    id: 'school',
    title: 'GĐ 2 · Trường & Tài chính (5–8)',
    shortLabel: 'GĐ 2: Trường & HP (5–8)',
    barClass: 'bg-indigo-500',
    fillClass: 'bg-indigo-500/15 dark:bg-indigo-400/20',
    pillClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/70 dark:text-indigo-200',
    titleClass: 'text-indigo-700 dark:text-indigo-300',
  },
  visa: {
    id: 'visa',
    title: 'GĐ 3 · Visa & Xuất cảnh (9–13)',
    shortLabel: 'GĐ 3: Visa & Bay (9–13)',
    barClass: 'bg-emerald-500',
    fillClass: 'bg-emerald-500/15 dark:bg-emerald-400/20',
    pillClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-200',
    titleClass: 'text-emerald-700 dark:text-emerald-300',
  },
};

function phaseOfOrder(order: number): PhaseMeta {
  if (order <= 0) return PHASES.unstarted;
  if (order <= 4) return PHASES.prep;
  if (order <= 8) return PHASES.school;
  return PHASES.visa;
}

const fmt = (n: number) => n.toLocaleString('vi-VN');
const pct = (part: number, total: number) => (total > 0 ? Math.round((part * 1000) / total) / 10 : 0);
const fmtPct = (n: number) => `${String(n).replace('.', ',')}%`;

/** Viền focus bàn phím cho ô / thẻ bấm được tự dựng trên Dashboard. */
const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70 focus-visible:ring-offset-1 focus-visible:ring-offset-white dark:focus-visible:ring-sky-400/70 dark:focus-visible:ring-offset-slate-950';

/** Khung thẻ / khu vực chung của Dashboard (nén đệm ở màn thấp — Rule 25 §5). */
const PANEL =
  'rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/95 p-3.5 short:p-3 shadow-2xs';

/**
 * Thẻ KPI bấm được: StatCard (giao diện chuẩn) bọc trong <button> thật để dùng được bằng bàn phím.
 * StatCard dùng chung chỉ nhận onClick trên <div> nên không truyền onClick vào nó.
 */
const KpiTileButton: React.FC<{
  onClick: () => void;
  ariaLabel: string;
  children: React.ReactNode;
}> = ({ onClick, ariaLabel, children }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={ariaLabel}
    title={ariaLabel}
    className={cn('block h-full w-full min-w-0 rounded-xl text-left cursor-pointer', FOCUS_RING)}
  >
    {children}
  </button>
);

export const StudentOverviewDashboard: React.FC<StudentOverviewDashboardProps> = ({
  stats,
  dossierSummary,
  milestones = [],
  trainingStatuses = [],
  orgFilters,
  selectedLegalEntityId,
  onSelectLegalEntity,
  isLoading,
  isFunnelLoading,
  isError,
  onRetry,
  canManage,
  onOpenList,
  onOpenQuickEntry,
  onOpenDuplicates,
}) => {
  const total = stats?.totalStudents ?? dossierSummary?.totalStudents ?? 0;
  const male = stats?.maleCount ?? 0;
  const female = stats?.femaleCount ?? 0;
  const malePct = Number(stats?.malePercentage ?? 0);
  const femalePct = Number(stats?.femalePercentage ?? 0);

  const dq = stats?.dataQuality;
  const completeCount = dq?.completeCount ?? 0;
  const missingInfoCount = dq?.missingInfoCount ?? 0;
  const unassignedSalesCount = dq?.unassignedSalesCount ?? 0;
  const suspectedDuplicateCount = dq?.suspectedDuplicateCount ?? 0;
  const completePct = pct(completeCount, total);

  const overdueCount = dossierSummary?.overdueCount ?? 0;
  const dueSoonCount = dossierSummary?.dueSoonCount ?? 0;
  const expiredDocsCount = dossierSummary?.expiredDocsCount ?? 0;
  const expiringSoonCount = dossierSummary?.expiringSoonCount ?? 0;
  const noChecklistCount = dossierSummary?.noChecklistCount ?? 0;
  const noProcessingStaffCount = dossierSummary?.noProcessingStaffCount ?? 0;
  const visaGrantedCount = dossierSummary?.visaGrantedCount ?? 0;
  const departedCount = dossierSummary?.departedCount ?? 0;

  const totalAlerts = overdueCount + expiringSoonCount + expiredDocsCount;
  const totalInMilestones = useMemo(
    () => milestones.reduce((sum, m) => sum + (m.studentCount || 0), 0),
    [milestones]
  );
  const funnelBase = totalInMilestones > 0 ? totalInMilestones : total;

  const phaseRollups = useMemo(() => {
    const counts: Record<PhaseMeta['id'], number> = { unstarted: 0, prep: 0, school: 0, visa: 0 };
    milestones.forEach((m) => {
      counts[phaseOfOrder(m.displayOrder).id] += m.studentCount || 0;
    });
    return (['unstarted', 'prep', 'school', 'visa'] as const).map((id) => ({
      meta: PHASES[id],
      count: counts[id],
      share: pct(counts[id], funnelBase),
    }));
  }, [milestones, funnelBase]);

  const unstartedBucket = milestones.find((m) => m.displayOrder <= 0);
  const inProcessCount = Math.max(0, funnelBase - (unstartedBucket?.studentCount ?? 0));
  const maxMilestoneCount = Math.max(1, ...milestones.map((m) => m.studentCount));
  const topSalesmen = (stats?.topSalesmen ?? []).slice(0, 5);
  const maxSalesCount = Math.max(1, ...topSalesmen.map((s) => s.studentCount));

  if (isError && !stats) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/20 p-4 short:p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
      >
        <div className="flex items-start gap-3 min-w-0">
          <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-rose-900 dark:text-rose-100">
              Không thể tải dữ liệu tổng quan tuyển sinh
            </h3>
            <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">
              Vui lòng kiểm tra kết nối máy chủ hoặc phạm vi quyền dữ liệu, hoặc chuyển thẳng sang bảng danh sách.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onRetry && (
            <Button variant="outline" size="sm" icon={<RefreshCw className="w-3.5 h-3.5" />} onClick={onRetry}>
              Thử lại
            </Button>
          )}
          <Button variant="primary" size="sm" icon={<Table2 className="w-3.5 h-3.5" />} onClick={() => onOpenList()}>
            Mở bảng danh sách
          </Button>
        </div>
      </div>
    );
  }

  const isEmpty = !isLoading && Boolean(stats) && total === 0;

  return (
    <div className="space-y-3 short:space-y-2.5 w-full pb-4">
      {/* 1. Thanh điều hướng & lọc nhanh Dashboard — 1 hàng từ lg, xếp dọc gọn trên màn hẹp (không flex-wrap) */}
      <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/95 px-3 py-2 short:py-1.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-2 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0 sm:flex-1 lg:flex-initial">
            <span
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 border border-sky-200/70 dark:border-sky-800/70"
              aria-hidden="true"
            >
              <GitBranch className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">
                Tổng quan Tuyển sinh & Tiến độ 13 mốc
              </h2>
              <p
                className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight truncate short:hidden"
                title="Nhấn từng chỉ số hoặc mốc hồ sơ để mở danh sách lọc"
              >
                Nhấn từng chỉ số hoặc mốc hồ sơ để mở danh sách lọc
                {stats?.referenceDate ? ` · ${formatDateOnly(stats.referenceDate)}` : ''}
              </p>
            </div>
          </div>

          {orgFilters && orgFilters.legalEntities.length > 0 && onSelectLegalEntity && (
            <div className="flex items-center gap-1.5 lg:pl-2.5 lg:border-l border-slate-200 dark:border-slate-800 min-w-0 sm:shrink-0">
              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <select
                aria-label="Lọc tổng quan theo pháp nhân"
                value={selectedLegalEntityId ?? ''}
                onChange={(e) => onSelectLegalEntity(e.target.value || undefined)}
                className={cn(
                  CONTROL_HEIGHT.sm,
                  CONTROL_TEXT.sm,
                  CONTROL_RADIUS,
                  CONTROL_FOCUS,
                  'w-full min-w-0 sm:w-60 truncate border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium text-slate-700 dark:text-slate-200 outline-none'
                )}
              >
                <option value="">Toàn bộ pháp nhân ({orgFilters.legalEntities.length})</option>
                {orgFilters.legalEntities.map((le) => (
                  <option key={le.id} value={le.id}>
                    {le.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 min-w-0 lg:shrink-0">
          <Button
            variant="primary"
            size="sm"
            onClick={() => onOpenList({ builtInView: 'all' })}
            className="min-w-0 flex-1 sm:flex-initial gap-1.5 font-semibold justify-center"
          >
            <Table2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Mở bảng danh sách ({fmt(total)})</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Trạng thái trống: phạm vi đang chọn chưa có học viên nào */}
      {isEmpty && (
        <EmptyState
          icon={<Users className="w-6 h-6" />}
          title="Chưa có học viên trong phạm vi đang chọn"
          description={
            selectedLegalEntityId
              ? 'Pháp nhân đang lọc chưa có hồ sơ học viên. Chọn "Toàn bộ pháp nhân" hoặc thêm học viên mới.'
              : 'Hệ thống chưa ghi nhận hồ sơ học viên nào. Thêm học viên mới hoặc nhập nhanh từ Excel.'
          }
          className="p-5 sm:p-6"
          action={
            selectedLegalEntityId && onSelectLegalEntity
              ? { label: 'Xem toàn bộ pháp nhân', onClick: () => onSelectLegalEntity(undefined) }
              : canManage && onOpenQuickEntry
                ? { label: 'Nhập nhanh Excel', onClick: onOpenQuickEntry, icon: <FileSpreadsheet className="w-3.5 h-3.5" /> }
                : { label: 'Mở bảng danh sách', onClick: () => onOpenList({ builtInView: 'all' }) }
          }
        />
      )}

      {/* 2. Dải 6 KPI tổng quan — bấm trực tiếp để drill-down vào bảng danh sách */}
      {isLoading && !stats ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="Đang tải chỉ số tổng quan"
          className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 short:gap-2"
        >
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 short:gap-2">
          <KpiTileButton
            onClick={() => onOpenList({ builtInView: 'all' })}
            ariaLabel={`Tổng học viên: ${fmt(total)} — mở toàn bộ danh sách`}
          >
            <StatCard
              label="Tổng học viên"
              value={fmt(total)}
              icon={<Users className="w-4 h-4" />}
              color="blue"
              title="Nhấn để mở toàn bộ danh sách học viên"
              className="h-full"
            />
          </KpiTileButton>

          {/* Thẻ Nam / Nữ tương tác lọc theo giới tính (2 nút lọc riêng nên không dùng StatCard) */}
          <div
            className="min-w-0 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/90 py-1.5 px-2.5 sm:py-2 sm:px-3 shadow-2xs flex flex-col justify-between"
            title={`Nam ${fmt(male)} (${fmtPct(malePct)}) · Nữ ${fmt(female)} (${fmtPct(femalePct)})`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] sm:text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                Nam / Nữ
              </p>
              <span
                className="p-1 rounded-md shrink-0 bg-rose-50/80 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400"
                aria-hidden="true"
              >
                <UsersRound className="w-4 h-4" />
              </span>
            </div>
            <div className="flex items-baseline gap-1 mt-0.5 tabular-nums min-w-0">
              <button
                type="button"
                onClick={() => onOpenList({ filters: { gender: 'Male' } })}
                title={`Lọc ${fmt(male)} học viên Nam (${fmtPct(malePct)})`}
                aria-label={`Lọc ${fmt(male)} học viên Nam`}
                className={cn(
                  'rounded-md px-0.5 text-base sm:text-lg font-black text-blue-600 dark:text-blue-400 hover:underline cursor-pointer',
                  FOCUS_RING
                )}
              >
                {fmt(male)}
              </button>
              <span className="text-slate-300 dark:text-slate-600 text-xs" aria-hidden="true">/</span>
              <button
                type="button"
                onClick={() => onOpenList({ filters: { gender: 'Female' } })}
                title={`Lọc ${fmt(female)} học viên Nữ (${fmtPct(femalePct)})`}
                aria-label={`Lọc ${fmt(female)} học viên Nữ`}
                className={cn(
                  'rounded-md px-0.5 text-base sm:text-lg font-black text-rose-500 dark:text-rose-400 hover:underline cursor-pointer',
                  FOCUS_RING
                )}
              >
                {fmt(female)}
              </button>
              <span className="ml-auto truncate text-[11px] text-slate-500 dark:text-slate-400">
                {Math.round(malePct)}% / {Math.round(femalePct)}%
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex" aria-hidden="true">
              <div style={{ width: `${malePct}%` }} className="h-full bg-blue-500" />
              <div style={{ width: `${femalePct}%` }} className="h-full bg-rose-400" />
            </div>
          </div>

          <StatCard
            label="Tuổi trung bình"
            value={
              stats?.averageAge !== null && stats?.averageAge !== undefined
                ? `${Number(stats.averageAge).toFixed(1).replace('.', ',')}`
                : '—'
            }
            icon={<Calendar className="w-4 h-4" />}
            color="green"
            title={`Tính trên ${fmt(stats?.validDobCount ?? 0)} hồ sơ có ngày sinh hợp lệ`}
            badgeText={stats?.validDobCount ? `${fmt(stats.validDobCount)} HV` : undefined}
            className="h-full min-w-0"
          />

          <KpiTileButton
            onClick={() => onOpenList({ filters: { visaResult: 'Granted' } })}
            ariaLabel={`Đã có Visa: ${fmt(visaGrantedCount)}, ${fmt(departedCount)} đã xuất cảnh — lọc danh sách có Visa`}
          >
            <StatCard
              label="Đã có Visa · Bay"
              value={fmt(visaGrantedCount)}
              icon={<PlaneTakeoff className="w-4 h-4" />}
              color="purple"
              badgeText={total > 0 ? `${fmtPct(pct(visaGrantedCount, total))}` : undefined}
              title={`${fmt(visaGrantedCount)} có visa · ${fmt(departedCount)} đã xuất cảnh. Nhấn để lọc danh sách có Visa.`}
              className="h-full"
            />
          </KpiTileButton>

          {missingInfoCount > 0 ? (
            <KpiTileButton
              onClick={() => onOpenList({ filters: { dataQualityFilter: 'Incomplete' } })}
              ariaLabel={`Đủ dữ liệu hồ sơ: ${fmtPct(completePct)}, ${fmt(missingInfoCount)} thiếu thông tin — lọc hồ sơ thiếu thông tin`}
            >
              <StatCard
                label="Đủ dữ liệu hồ sơ"
                value={fmtPct(completePct)}
                icon={<ShieldCheck className="w-4 h-4" />}
                color="orange"
                badgeText={`${fmt(missingInfoCount)} thiếu`}
                title={`${fmt(completeCount)}/${fmt(total)} hồ sơ đủ dữ liệu. Nhấn để lọc hồ sơ thiếu thông tin.`}
                className="h-full"
              />
            </KpiTileButton>
          ) : (
            <StatCard
              label="Đủ dữ liệu hồ sơ"
              value={fmtPct(completePct)}
              icon={<ShieldCheck className="w-4 h-4" />}
              color="green"
              badgeText="Đạt chuẩn"
              title={`${fmt(completeCount)}/${fmt(total)} hồ sơ đủ dữ liệu.`}
              className="h-full min-w-0"
            />
          )}

          <KpiTileButton
            onClick={() =>
              onOpenList({
                builtInView: overdueCount > 0 ? 'dossier_overdue' : 'expiring_soon',
                filters: { dataQualityFilter: overdueCount > 0 ? 'DossierOverdue' : 'DossierExpiringSoon' },
              })
            }
            ariaLabel={`Cảnh báo hồ sơ: ${fmt(totalAlerts)} (${fmt(overdueCount)} quá hạn) — mở danh sách cảnh báo`}
          >
            <StatCard
              label="Cảnh báo hồ sơ"
              value={fmt(totalAlerts)}
              icon={<AlertTriangle className="w-4 h-4" />}
              color={overdueCount > 0 ? 'red' : totalAlerts > 0 ? 'orange' : 'gray'}
              isWarning={overdueCount > 0}
              isZeroMuted={totalAlerts === 0}
              badgeText={overdueCount > 0 ? `${fmt(overdueCount)} quá hạn` : undefined}
              title={`${fmt(overdueCount)} quá hạn · ${fmt(expiringSoonCount)} GT sắp hết hạn · ${fmt(expiredDocsCount)} GT hết hiệu lực`}
              className="h-full"
            />
          </KpiTileButton>
        </div>
      )}

      {/* 3. Trọng tâm: Phễu 13 mốc tiến độ hồ sơ du học (Hiển thị đầy đủ 100%, 3 giai đoạn) */}
      <section
        aria-label="Phễu 13 mốc tiến độ hồ sơ du học"
        className={cn(PANEL, 'space-y-3 short:space-y-2.5')}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <div className="flex flex-col items-start gap-1 md:flex-row md:items-center md:gap-2 min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate max-w-full">
                Phễu 13 mốc tiến độ hồ sơ du học
              </h2>
              <span className="shrink-0 rounded-full bg-sky-50 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300 tabular-nums">
                Đã vào quy trình: {fmt(inProcessCount)} HV ({fmtPct(pct(inProcessCount, funnelBase))})
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 short:hidden max-sm:line-clamp-2">
              Theo dõi phân bổ học viên qua toàn bộ 13 bước xử lý hồ sơ — bấm từng mốc để mở bảng lọc chi tiết
            </p>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => onOpenList({ builtInView: 'all' })}
            className="self-start sm:self-auto shrink-0 font-semibold text-sky-600 dark:text-sky-400"
            rightIcon={<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
          >
            Xem toàn bộ trong bảng
          </Button>
        </div>

        {/* Thanh tiến trình tỷ trọng toàn tuyến + tóm tắt 4 nhóm */}
        <div className="space-y-1.5">
          <div
            className="flex h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
            role="img"
            aria-label="Tỷ trọng phân bổ học viên theo 4 giai đoạn"
          >
            {phaseRollups.map(({ meta, count, share }) =>
              count > 0 ? (
                <div
                  key={meta.id}
                  style={{ width: `${Math.max(2, share)}%` }}
                  title={`${meta.title}: ${fmt(count)} HV (${fmtPct(share)})`}
                  className={cn(
                    'h-full border-r border-white/70 dark:border-slate-900/70 last:border-r-0 transition-all',
                    meta.barClass
                  )}
                />
              ) : null
            )}
          </div>
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 xl:grid-cols-4 gap-x-4 gap-y-1 text-xs">
            {phaseRollups.map(({ meta, count, share }) => (
              <div key={meta.id} className="flex items-center gap-1.5 tabular-nums min-w-0">
                <span className={cn('w-2.5 h-2.5 rounded-sm shrink-0', meta.barClass)} aria-hidden="true" />
                <span className="text-slate-600 dark:text-slate-300 font-medium truncate">{meta.shortLabel}:</span>
                <span className="font-bold text-slate-900 dark:text-slate-100 shrink-0">{fmt(count)}</span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">({fmtPct(share)})</span>
              </div>
            ))}
          </div>
        </div>

        {isFunnelLoading && milestones.length === 0 ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Đang tải phễu 13 mốc"
            className="grid grid-cols-1 lg:grid-cols-3 gap-3"
          >
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-44 rounded-lg" />
            ))}
          </div>
        ) : milestones.length === 0 ? (
          <EmptyState
            icon={<GitBranch className="w-7 h-7 text-slate-400" />}
            title="Chưa có dữ liệu phễu 13 mốc"
            description="Hệ thống chưa ghi nhận dữ liệu mốc hồ sơ trong phạm vi đã chọn."
          />
        ) : (
          <>
            {/* Hàng mốc 0: Chưa bắt đầu */}
            {unstartedBucket && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2 short:py-1.5 min-w-0">
                <div className="flex items-center gap-2 text-xs min-w-0">
                  <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" aria-hidden="true" />
                  <span className="font-semibold text-slate-800 dark:text-slate-100 shrink-0">{unstartedBucket.name}</span>
                  <span
                    className="hidden sm:inline truncate text-slate-500 dark:text-slate-400"
                    title="Hồ sơ mới tiếp nhận hoặc chưa cập nhật mốc xử lý"
                  >
                    (hồ sơ mới tiếp nhận hoặc chưa cập nhật mốc xử lý)
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs tabular-nums shrink-0">
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {fmt(unstartedBucket.studentCount)} HV
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    ({fmtPct(pct(unstartedBucket.studentCount, funnelBase))})
                  </span>
                </div>
              </div>
            )}

            {/* Ma trận 3 giai đoạn × 13 mốc — tên đầy đủ không cắt */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              {(['prep', 'school', 'visa'] as const).map((phaseId) => {
                const phase = PHASES[phaseId];
                const items = milestones.filter(
                  (m) => m.displayOrder > 0 && phaseOfOrder(m.displayOrder).id === phaseId
                );
                const phaseTotal = items.reduce((s, m) => s + m.studentCount, 0);

                return (
                  <div
                    key={phaseId}
                    className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 p-2.5 flex flex-col gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200/80 dark:border-slate-800">
                      <span className={cn('text-xs font-bold', phase.titleClass)}>{phase.title}</span>
                      <span className={cn('rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums', phase.pillClass)}>
                        {fmt(phaseTotal)} HV
                      </span>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      {items.map((m) => {
                        const barRatio = (m.studentCount / maxMilestoneCount) * 100;
                        const totalShare = pct(m.studentCount, funnelBase);
                        return (
                          <button
                            key={m.code}
                            type="button"
                            disabled={!m.itemId}
                            onClick={() =>
                              m.itemId &&
                              onOpenList({
                                builtInView: 'custom',
                                filters: { dossierMilestoneItemId: m.itemId },
                              })
                            }
                            title={
                              m.itemId
                                ? `${m.displayOrder}. ${m.name}: ${fmt(m.studentCount)} HV (${fmtPct(totalShare)}) — Bấm để xem danh sách`
                                : m.name
                            }
                            className={cn(
                              'group relative flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 short:py-1.5 text-left transition-all overflow-hidden',
                              FOCUS_RING,
                              'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900',
                              m.itemId
                                ? 'hover:border-sky-300 dark:hover:border-sky-700 hover:shadow-2xs cursor-pointer'
                                : 'cursor-default'
                            )}
                          >
                            {m.studentCount > 0 && (
                              <span
                                aria-hidden="true"
                                className={cn('absolute inset-y-0 left-0 pointer-events-none transition-all', phase.fillClass)}
                                style={{ width: `${Math.max(4, barRatio)}%` }}
                              />
                            )}
                            <span className="relative flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100">
                              <span
                                className={cn(
                                  'inline-flex h-5 min-w-[22px] items-center justify-center rounded px-1 text-[11px] font-bold tabular-nums',
                                  m.studentCount > 0
                                    ? phase.pillClass
                                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                )}
                              >
                                {m.displayOrder}
                              </span>
                              <span>{m.name}</span>
                            </span>

                            <span className="relative flex items-center gap-1.5 shrink-0 tabular-nums">
                              <span
                                className={cn(
                                  'text-xs font-bold',
                                  m.studentCount > 0
                                    ? 'text-slate-900 dark:text-slate-100'
                                    : 'text-slate-400 dark:text-slate-500'
                                )}
                              >
                                {fmt(m.studentCount)}
                              </span>
                              <span className="text-[11px] text-slate-400 dark:text-slate-500 w-10 text-right">
                                {fmtPct(totalShare)}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* 4. Chi tiết tình trạng hồ sơ & Thống kê chất lượng dữ liệu + Sales */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Cột trái: Hàng đợi tình trạng hồ sơ cần xử lý */}
        <section
          aria-label="Hàng đợi tình trạng hồ sơ"
          className={cn(PANEL, 'lg:col-span-7 min-w-0 space-y-2.5')}
        >
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Tình trạng hồ sơ & Hàng đợi xử lý
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate short:hidden">
              Các nhóm hồ sơ cần ưu tiên theo dõi hoặc phân công cán bộ
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              {
                key: 'overdue',
                label: 'Hồ sơ quá hạn',
                count: overdueCount,
                icon: AlertTriangle,
                tone: overdueCount > 0 ? 'rose' : 'muted',
                onClick: () =>
                  onOpenList({ builtInView: 'dossier_overdue', filters: { dataQualityFilter: 'DossierOverdue' } }),
              },
              {
                key: 'due_soon',
                label: 'Đến hạn 7 ngày',
                count: dueSoonCount,
                icon: Clock,
                tone: dueSoonCount > 0 ? 'amber' : 'muted',
                onClick: () => onOpenList({ filters: { dataQualityFilter: 'DossierDueSoon' } }),
              },
              {
                key: 'expiring',
                label: 'GT sắp hết hạn',
                count: expiringSoonCount,
                icon: FileClock,
                tone: expiringSoonCount > 0 ? 'amber' : 'muted',
                onClick: () =>
                  onOpenList({ builtInView: 'expiring_soon', filters: { dataQualityFilter: 'DossierExpiringSoon' } }),
              },
              {
                key: 'expired',
                label: 'GT hết hiệu lực',
                count: expiredDocsCount,
                icon: FileX,
                tone: expiredDocsCount > 0 ? 'rose' : 'muted',
                onClick: () => onOpenList({ filters: { dataQualityFilter: 'DossierDocsExpired' } }),
              },
              {
                key: 'no_checklist',
                label: 'Chưa áp checklist',
                count: noChecklistCount,
                icon: FolderOpen,
                tone: noChecklistCount > 0 ? 'slate' : 'muted',
                onClick: () =>
                  onOpenList({ builtInView: 'no_checklist', filters: { dataQualityFilter: 'NoChecklist' } }),
              },
              {
                key: 'no_staff',
                label: 'Chưa có cán bộ XL',
                count: noProcessingStaffCount,
                icon: UserX,
                tone: noProcessingStaffCount > 0 ? 'amber' : 'muted',
                onClick: () => onOpenList({ builtInView: 'no_processing_staff', filters: { hasProcessingStaff: false } }),
              },
              {
                key: 'no_sales',
                label: 'Chưa giao Sales',
                count: unassignedSalesCount,
                icon: UserCheck,
                tone: unassignedSalesCount > 0 ? 'amber' : 'muted',
                onClick: () => onOpenList({ builtInView: 'unassigned_sales', filters: { hasSalesOwner: false } }),
              },
              {
                key: 'duplicates',
                label: 'Nghi vấn trùng lặp',
                count: suspectedDuplicateCount,
                icon: Copy,
                tone: suspectedDuplicateCount > 0 ? 'rose' : 'muted',
                onClick: () => (onOpenDuplicates ? onOpenDuplicates() : onOpenList()),
              },
            ].map((item) => {
              const Icon = item.icon;
              const toneCls =
                item.tone === 'rose'
                  ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20 text-rose-700 dark:text-rose-300 hover:border-rose-300'
                  : item.tone === 'amber'
                    ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300 hover:border-amber-300'
                    : item.tone === 'slate'
                      ? 'border-sky-200/80 dark:border-sky-900/60 bg-sky-50/40 dark:bg-sky-950/20 text-sky-700 dark:text-sky-300 hover:border-sky-300'
                      : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:border-slate-300';
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={item.onClick}
                  aria-label={`${item.label}: ${fmt(item.count)} — mở danh sách`}
                  title={`${item.label}: ${fmt(item.count)} — nhấn để mở danh sách`}
                  className={cn(
                    'flex min-w-0 flex-col justify-between rounded-lg border p-2.5 short:p-2 text-left transition-all cursor-pointer',
                    FOCUS_RING,
                    toneCls
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="text-lg font-black tabular-nums leading-none">{fmt(item.count)}</span>
                  </div>
                  <span className="mt-2 short:mt-1.5 truncate text-[11px] font-semibold leading-tight text-slate-700 dark:text-slate-200">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Trạng thái đào tạo học viên (nếu danh mục có dữ liệu) */}
          {trainingStatuses.some((t) => t.studentCount > 0) && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <BookOpen className="w-3.5 h-3.5 text-sky-500" />
                <span>Phân bổ trạng thái học viên</span>
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-1.5">
                {trainingStatuses
                  .filter((t) => t.studentCount > 0)
                  .map((t) => (
                    <button
                      key={t.code}
                      type="button"
                      disabled={!t.itemId}
                      onClick={() =>
                        t.itemId &&
                        onOpenList({ filters: { trainingStatusItemId: t.itemId } })
                      }
                      title={`${t.name}: ${fmt(t.studentCount)} học viên`}
                      className={cn(
                        'inline-flex h-7 min-w-0 items-center justify-between gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2 text-xs enabled:hover:border-sky-300 dark:enabled:hover:border-sky-600 enabled:cursor-pointer disabled:cursor-default',
                        FOCUS_RING
                      )}
                    >
                      <span className="truncate text-slate-700 dark:text-slate-200 font-medium">{t.name}</span>
                      <span className="shrink-0 rounded bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[11px] font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                        {fmt(t.studentCount)}
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </section>

        {/* Cột phải: Chất lượng dữ liệu & Phân công Sales */}
        <section
          aria-label="Thống kê chất lượng dữ liệu và Sales"
          className={cn(PANEL, 'lg:col-span-5 min-w-0 space-y-3 short:space-y-2.5')}
        >
          {/* Chất lượng dữ liệu */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Thống kê chất lượng dữ liệu
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                <CheckCircle2 className="w-3 h-3" />
                {fmtPct(completePct)} đạt chuẩn
              </span>
            </div>

            <div
              className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex"
              role="img"
              aria-label={`Đầy đủ ${fmtPct(completePct)}, thiếu thông tin ${fmt(missingInfoCount)} học viên`}
            >
              <div style={{ width: `${completePct}%` }} className="h-full bg-emerald-500" />
              {missingInfoCount > 0 && (
                <div style={{ width: `${pct(missingInfoCount, total)}%` }} className="h-full bg-amber-400" />
              )}
            </div>

            <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <span>
                Đầy đủ: <strong className="text-emerald-600 dark:text-emerald-400">{fmt(completeCount)}</strong> HV
              </span>
              <span>
                Thiếu thông tin: <strong className="text-amber-600 dark:text-amber-400">{fmt(missingInfoCount)}</strong> HV
              </span>
              {stats?.missingOrInvalidDobCount ? (
                <span>Thiếu ngày sinh: <strong>{fmt(stats.missingOrInvalidDobCount)}</strong></span>
              ) : null}
            </div>
          </div>

          {/* Top Sales phụ trách */}
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-amber-500" />
                <span>Sales phụ trách nổi bật</span>
              </h3>
              <span className="text-[11px] text-slate-400">Nhấn để lọc học viên</span>
            </div>

            {topSalesmen.length === 0 ? (
              <p className="text-xs text-slate-400 italic py-2">
                Chưa có Sales được phân công phụ trách học viên.
              </p>
            ) : (
              <div className="space-y-1.5">
                {topSalesmen.map((s) => (
                  <button
                    key={s.employeeId}
                    type="button"
                    onClick={() => onOpenList({ filters: { salesOwnerEmployeeId: s.employeeId } })}
                    aria-label={`Lọc học viên của ${s.fullName}${s.employeeCode ? ` (${s.employeeCode})` : ''}: ${fmt(s.studentCount)} HV`}
                    className={cn(
                      'w-full group rounded-lg border border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 px-2.5 py-1.5 short:py-1 text-left hover:border-sky-300 dark:hover:border-sky-700 transition-colors cursor-pointer',
                      FOCUS_RING
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-1.5 min-w-0 font-semibold text-slate-800 dark:text-slate-100">
                        <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/60 text-[10px] font-bold text-amber-700 dark:text-amber-300 shrink-0 tabular-nums">
                          {s.rank}
                        </span>
                        <span className="truncate">{s.fullName}</span>
                        {s.employeeCode && (
                          <span className="font-mono text-[10.5px] font-normal text-slate-500 dark:text-slate-400 shrink-0">
                            {s.employeeCode}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {fmt(s.studentCount)} HV{' '}
                        <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                          ({fmtPct(s.sharePercentage)})
                        </span>
                      </span>
                    </div>
                    <div className="mt-1 h-1 w-full rounded-full bg-slate-200/70 dark:bg-slate-700/70 overflow-hidden">
                      <div
                        style={{ width: `${(s.studentCount / maxSalesCount) * 100}%` }}
                        className="h-full bg-sky-500 rounded-full"
                      />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
