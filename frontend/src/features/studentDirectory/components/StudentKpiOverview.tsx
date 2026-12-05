import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Users,
  Calendar,
  Award,
  AlertCircle,
  RefreshCw,
  PlaneTakeoff,
  ShieldCheck,
  UsersRound,
  BarChart3,
  GitBranch,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, Skeleton } from '@/components/common';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatDateOnly } from '../../../lib/utils';
import { StudentDirectoryStats } from '../types/studentDirectory';
import type { DossierFunnelBucket, DossierFunnelSummary } from '../../studentChecklist/types';

type OverviewMode = 'kpi' | 'funnel';

interface PhaseMeta {
  id: 'unstarted' | 'prep' | 'school' | 'visa';
  label: string;
  shortLabel: string;
  barClass: string;
  popoverFillClass: string;
  dotClass: string;
  badgeClass: string;
  activeBorderClass: string;
  countPillClass: string;
  headerTextClass: string;
}

const PHASES: Record<PhaseMeta['id'], PhaseMeta> = {
  unstarted: {
    id: 'unstarted',
    label: 'Chưa vào quy trình',
    shortLabel: 'Chưa BĐ',
    barClass: 'bg-slate-400 dark:bg-slate-500',
    popoverFillClass: 'bg-slate-400/15 dark:bg-slate-500/25',
    dotClass: 'bg-slate-400 dark:bg-slate-500',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
    activeBorderClass: 'border-slate-500 bg-slate-100/90 text-slate-900 dark:border-slate-400 dark:bg-slate-800 dark:text-slate-100',
    countPillClass: 'bg-slate-200/80 text-slate-800 dark:bg-slate-700 dark:text-slate-100',
    headerTextClass: 'text-slate-600 dark:text-slate-300',
  },
  prep: {
    id: 'prep',
    label: 'GĐ 1 · Chuẩn bị & Dịch thuật (1–4)',
    shortLabel: 'Hồ sơ (1–4)',
    barClass: 'bg-sky-500',
    popoverFillClass: 'bg-sky-500/15 dark:bg-sky-400/20',
    dotClass: 'bg-sky-500',
    badgeClass: 'bg-sky-50/70 text-sky-900 border-sky-200/90 dark:bg-sky-950/30 dark:text-sky-100 dark:border-sky-800/80',
    activeBorderClass: 'border-sky-500 bg-sky-50 text-sky-950 ring-1 ring-inset ring-sky-400/60 dark:border-sky-400 dark:bg-sky-950/70 dark:text-sky-50',
    countPillClass: 'bg-sky-100 text-sky-800 dark:bg-sky-900/80 dark:text-sky-200',
    headerTextClass: 'text-sky-700 dark:text-sky-300',
  },
  school: {
    id: 'school',
    label: 'GĐ 2 · Trường & Tài chính (5–8)',
    shortLabel: 'Trường & HP (5–8)',
    barClass: 'bg-indigo-500',
    popoverFillClass: 'bg-indigo-500/15 dark:bg-indigo-400/20',
    dotClass: 'bg-indigo-500',
    badgeClass: 'bg-indigo-50/70 text-indigo-900 border-indigo-200/90 dark:bg-indigo-950/30 dark:text-indigo-100 dark:border-indigo-800/80',
    activeBorderClass: 'border-indigo-500 bg-indigo-50 text-indigo-950 ring-1 ring-inset ring-indigo-400/60 dark:border-indigo-400 dark:bg-indigo-950/70 dark:text-indigo-50',
    countPillClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/80 dark:text-indigo-200',
    headerTextClass: 'text-indigo-700 dark:text-indigo-300',
  },
  visa: {
    id: 'visa',
    label: 'GĐ 3 · Visa & Xuất cảnh (9–13)',
    shortLabel: 'Visa & Bay (9–13)',
    barClass: 'bg-emerald-500',
    popoverFillClass: 'bg-emerald-500/15 dark:bg-emerald-400/20',
    dotClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50/70 text-emerald-900 border-emerald-200/90 dark:bg-emerald-950/30 dark:text-emerald-100 dark:border-emerald-800/80',
    activeBorderClass: 'border-emerald-500 bg-emerald-50 text-emerald-950 ring-1 ring-inset ring-emerald-400/60 dark:border-emerald-400 dark:bg-emerald-950/70 dark:text-emerald-50',
    countPillClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/80 dark:text-emerald-200',
    headerTextClass: 'text-emerald-700 dark:text-emerald-300',
  },
};

function getPhaseMeta(order: number): PhaseMeta {
  if (order <= 0) return PHASES.unstarted;
  if (order <= 4) return PHASES.prep;
  if (order <= 8) return PHASES.school;
  return PHASES.visa;
}

interface StudentKpiOverviewProps {
  stats?: StudentDirectoryStats | null;
  dossierSummary?: DossierFunnelSummary | null;
  milestones?: DossierFunnelBucket[];
  isLoading?: boolean;
  isFunnelLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  activeGenderFilter?: string;
  activeSalesOwnerFilter?: string;
  activeVisaFilter?: string;
  activeDataQualityFilter?: string;
  activeMilestoneId?: string;
  onSelectGender?: (gender?: string) => void;
  onSelectSalesOwner?: (employeeId?: string) => void;
  onSelectVisa?: (visaResult?: string) => void;
  onSelectDataQuality?: (filter?: string) => void;
  onSelectMilestone?: (itemId?: string) => void;
  onResetKpiFilters?: () => void;
  onClose?: () => void;
}

const MODE_STORAGE_KEY = 'student-directory.overview-mode';
const readMode = (): OverviewMode => {
  try {
    return localStorage.getItem(MODE_STORAGE_KEY) === 'funnel' ? 'funnel' : 'kpi';
  } catch {
    return 'kpi';
  }
};

const pct = (part: number, total: number) => (total > 0 ? Math.round((part * 1000) / total) / 10 : 0);
const fmt = (n: number) => n.toLocaleString('vi-VN');
const fmtPct = (n: number) => `${String(n).replace('.', ',')}%`;

/** Viền focus bàn phím cho ô/nút tự dựng trong dải (inset để không bị cắt bởi vùng cuộn ngang). */
const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500/70 dark:focus-visible:ring-sky-400/70';

/** Khung chung cho mọi trạng thái của dải (đang tải / lỗi / trống / dữ liệu) — cùng chiều cao, không nhảy layout. */
const STRIP_FRAME = 'rounded-lg border shadow-2xs flex items-center min-w-0';

/** Ô KPI bấm được: nút thật, có focus ring, nền nhấn mạnh khi đang lọc (aria-pressed). */
const TILE_BASE = cn(
  'flex flex-1 items-center gap-2 px-2.5 py-1 text-left rounded-md transition-colors disabled:cursor-default',
  FOCUS_RING
);
const TILE_IDLE_HOVER = 'hover:bg-slate-50 dark:hover:bg-slate-800/60';

const KPI_LABEL =
  'text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-none truncate';

/**
 * Dải tổng quan điều hành siêu gọn (1 hàng duy nhất 48px, short:40px):
 * Chuyển đổi tức thì giữa [Chỉ số KPI] và [Phễu 13 mốc] trên cùng 1 dải
 * để tổng chiều cao header + KPI + toolbar luôn <= 25% khung hình.
 */
export const StudentKpiOverview: React.FC<StudentKpiOverviewProps> = ({
  stats,
  dossierSummary,
  milestones = [],
  isLoading,
  isFunnelLoading,
  isError,
  onRetry,
  activeGenderFilter,
  activeSalesOwnerFilter,
  activeVisaFilter,
  activeDataQualityFilter,
  activeMilestoneId,
  onSelectGender,
  onSelectSalesOwner,
  onSelectVisa,
  onSelectDataQuality,
  onSelectMilestone,
  onResetKpiFilters,
  onClose,
}) => {
  const [mode, setMode] = useState<OverviewMode>(readMode);
  const [funnelPopoverOpen, setFunnelPopoverOpen] = useState(false);
  const funnelScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const maxMilestoneCount = Math.max(1, ...milestones.map((m) => m.studentCount));
  const totalInMilestones = useMemo(
    () => milestones.reduce((sum, m) => sum + (m.studentCount || 0), 0),
    [milestones]
  );
  const phaseRollups = useMemo(() => {
    const counts: Record<PhaseMeta['id'], number> = { unstarted: 0, prep: 0, school: 0, visa: 0 };
    milestones.forEach((m) => {
      counts[getPhaseMeta(m.displayOrder).id] += m.studentCount || 0;
    });
    return (['unstarted', 'prep', 'school', 'visa'] as const).map((id) => ({
      meta: PHASES[id],
      count: counts[id],
      pct: pct(counts[id], totalInMilestones),
    }));
  }, [milestones, totalInMilestones]);

  const syncFunnelScroll = useCallback(() => {
    const el = funnelScrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    if (mode !== 'funnel') return;
    syncFunnelScroll();
    const el = funnelScrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncFunnelScroll);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode, isLoading, milestones, syncFunnelScroll]);

  const switchMode = (next: OverviewMode) => {
    setMode(next);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {
      /* bỏ qua */
    }
  };

  const closeButton = onClose ? (
    <Button
      type="button"
      variant="ghost"
      size="xs"
      onClick={onClose}
      title="Thu gọn dải Tổng quan"
      aria-label="Thu gọn dải Tổng quan"
      className="w-7 shrink-0 px-0 text-slate-500 dark:text-slate-400"
    >
      <X className="w-3.5 h-3.5" />
    </Button>
  ) : null;

  if (isLoading && mode === 'kpi') {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Đang tải chỉ số tổng quan"
        className={cn(
          STRIP_FRAME,
          'h-12 short:h-10 gap-2 px-2 border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900'
        )}
      >
        <Skeleton className="h-7 w-20 shrink-0 sm:w-28" />
        <div className="grid flex-1 grid-cols-3 gap-2 md:grid-cols-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className={cn('h-7', i > 3 && 'hidden md:block')} />
          ))}
        </div>
      </div>
    );
  }

  if (isError || (!stats && mode === 'kpi')) {
    return (
      <div
        role="alert"
        className={cn(
          STRIP_FRAME,
          'h-12 short:h-10 justify-between gap-3 px-3 border-rose-200 dark:border-rose-900/50 bg-rose-50/60 dark:bg-rose-950/20'
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
          <p
            className="text-xs text-rose-900 dark:text-rose-200 truncate"
            title="Không thể tải chỉ số tổng quan (KPI). Kiểm tra kết nối mạng hoặc quyền truy cập phạm vi dữ liệu."
          >
            <span className="sm:hidden">Không tải được KPI.</span>
            <span className="hidden sm:inline">
              Không thể tải chỉ số tổng quan (KPI). Kiểm tra kết nối mạng hoặc quyền truy cập phạm vi dữ liệu.
            </span>
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onRetry && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={onRetry}
              icon={<RefreshCw className="w-3.5 h-3.5" />}
              className="border-rose-300 text-rose-700 dark:border-rose-800 dark:text-rose-300"
            >
              Thử lại
            </Button>
          )}
          {closeButton}
        </div>
      </div>
    );
  }

  const total = stats?.totalStudents || 0;
  const male = stats?.maleCount || 0;
  const female = stats?.femaleCount || 0;
  const otherOrUnspecified = (stats?.otherGenderCount || 0) + (stats?.unspecifiedGenderCount || 0);
  const malePercent = Number(stats?.malePercentage || 0);
  const femalePercent = Number(stats?.femalePercentage || 0);

  const dq = stats?.dataQuality;
  const completePct = pct(dq?.completeCount ?? 0, total);
  const missingInfo = dq?.missingInfoCount ?? 0;
  const unassigned = dq?.unassignedSalesCount ?? 0;

  const visaGranted = dossierSummary?.visaGrantedCount ?? null;
  const departed = dossierSummary?.departedCount ?? 0;
  const visaBase = dossierSummary?.totalStudents || total;
  const [top1, ...others] = stats?.topSalesmen ?? [];

  const scrollFunnelBy = (delta: number) => {
    funnelScrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const jumpToPhase = (phaseId: PhaseMeta['id']) => {
    const container = funnelScrollRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`[data-phase="${phaseId}"]`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
    }
  };

  return (
    <section
      aria-label="Tổng quan điều hành tuyển sinh"
      className={cn(
        STRIP_FRAME,
        'gap-1.5 px-1.5 border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900',
        // Chế độ 13 mốc có 2 hàng (thanh tỷ trọng + dải mốc) nên giữ 48px cả khi màn thấp.
        mode === 'funnel' ? 'h-12' : 'h-12 short:h-10'
      )}
    >
      {/* Bộ chuyển chế độ KPI / Phễu 13 mốc */}
      <div
        role="tablist"
        aria-label="Chế độ xem tổng quan"
        className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-slate-100 dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700/80 shrink-0"
      >
        {(
          [
            { id: 'kpi', label: 'KPI', Icon: BarChart3, title: 'Chỉ số KPI tuyển sinh & chất lượng hồ sơ' },
            { id: 'funnel', label: '13 mốc', Icon: GitBranch, title: 'Phễu 13 mốc tiến độ hồ sơ du học' },
          ] as const
        ).map(({ id, label, Icon, title }) => {
          const selected = mode === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-label={label}
              tabIndex={selected ? 0 : -1}
              onClick={() => switchMode(id)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                  e.preventDefault();
                  const next: OverviewMode = id === 'kpi' ? 'funnel' : 'kpi';
                  switchMode(next);
                  const sibling = e.currentTarget.parentElement?.querySelector<HTMLButtonElement>(
                    `[data-mode="${next}"]`
                  );
                  sibling?.focus();
                }
              }}
              data-mode={id}
              title={title}
              className={cn(
                'inline-flex h-7 short:h-6 items-center gap-1 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                FOCUS_RING,
                selected
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              )}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{label}</span>
              {id === 'funnel' && activeMilestoneId && (
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>

      {/* Nội dung dải tổng quan */}
      {mode === 'kpi' && stats && total === 0 ? (
        <div className="flex flex-1 min-w-0 items-center justify-between gap-2 px-1.5">
          <p className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Users className="w-4 h-4 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="truncate">Chưa có học viên nào trong phạm vi lọc hiện tại.</span>
          </p>
          {onResetKpiFilters && (
            <Button type="button" variant="outline" size="xs" onClick={onResetKpiFilters} className="shrink-0">
              Đặt lại bộ lọc KPI
            </Button>
          )}
        </div>
      ) : mode === 'kpi' && stats ? (
        <div className="relative flex flex-1 min-w-0 items-center divide-x divide-slate-200/80 dark:divide-slate-800 overflow-x-auto scrollbar-none">
          {/* 1 — Tổng học viên */}
          <button
            type="button"
            onClick={onResetKpiFilters}
            disabled={!onResetKpiFilters}
            title="Tổng số học viên duy nhất trong phạm vi hiện tại. Nhấn để đặt lại bộ lọc KPI."
            className={cn(TILE_BASE, 'min-w-[125px]', onResetKpiFilters && cn('cursor-pointer', TILE_IDLE_HOVER))}
          >
            <Users className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className={KPI_LABEL}>
                Tổng HV
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100 leading-none">
                  {fmt(total)}
                </span>
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium leading-none tabular-nums">
                  {fmt(stats.activeCount)} HĐ
                  {stats.newLast30DaysCount > 0 && ` · +${fmt(stats.newLast30DaysCount)}`}
                </span>
              </div>
            </div>
          </button>

          {/* 2 — Nam / Nữ */}
          <div
            className="flex min-w-[140px] flex-1 items-center gap-2 px-2.5 py-1"
            title={`Nam: ${male} (${malePercent}%) · Nữ: ${female} (${femalePercent}%)${otherOrUnspecified ? ` · Khác/chưa rõ: ${otherOrUnspecified}` : ''}. Nhấn số để lọc.`}
          >
            <UsersRound className="w-4 h-4 text-rose-500 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className={KPI_LABEL}>
                Nam / Nữ
              </div>
              <div className="mt-0.5 flex items-center gap-1 whitespace-nowrap">
                <button
                  type="button"
                  aria-pressed={activeGenderFilter === 'Male'}
                  aria-label={`Lọc học viên Nam (${fmt(male)})`}
                  disabled={!onSelectGender}
                  onClick={() => onSelectGender?.(activeGenderFilter === 'Male' ? undefined : 'Male')}
                  className={cn(
                    'rounded-md px-1 text-sm font-bold leading-none tabular-nums text-blue-600 dark:text-blue-400 enabled:hover:underline enabled:cursor-pointer',
                    FOCUS_RING,
                    activeGenderFilter === 'Male' && 'ring-1 ring-blue-500 bg-blue-50 dark:bg-blue-950/60'
                  )}
                  title="Lọc học viên Nam"
                >
                  {fmt(male)}
                </button>
                <span className="text-slate-300 dark:text-slate-600 text-xs leading-none" aria-hidden="true">/</span>
                <button
                  type="button"
                  aria-pressed={activeGenderFilter === 'Female'}
                  aria-label={`Lọc học viên Nữ (${fmt(female)})`}
                  disabled={!onSelectGender}
                  onClick={() => onSelectGender?.(activeGenderFilter === 'Female' ? undefined : 'Female')}
                  className={cn(
                    'rounded-md px-1 text-sm font-bold leading-none tabular-nums text-rose-500 dark:text-rose-400 enabled:hover:underline enabled:cursor-pointer',
                    FOCUS_RING,
                    activeGenderFilter === 'Female' && 'ring-1 ring-rose-500 bg-rose-50 dark:bg-rose-950/60'
                  )}
                  title="Lọc học viên Nữ"
                >
                  {fmt(female)}
                </button>
                <div className="ml-1 h-1.5 flex-1 min-w-[24px] rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex" aria-hidden="true">
                  <div style={{ width: `${malePercent}%` }} className="h-full bg-blue-500" />
                  <div style={{ width: `${femalePercent}%` }} className="h-full bg-rose-400" />
                </div>
              </div>
            </div>
          </div>

          {/* 3 — Tuổi trung bình */}
          <div
            className="flex min-w-[115px] flex-1 items-center gap-2 px-2.5 py-1"
            title={`Tính theo ngày ${stats.referenceDate ? formatDateOnly(stats.referenceDate) : 'hiện tại'} (UTC+7). Loại trừ ${stats.missingOrInvalidDobCount} hồ sơ thiếu ngày sinh.`}
          >
            <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className={KPI_LABEL}>
                Tuổi TB
              </div>
              <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100 leading-none">
                  {stats.averageAge !== null && stats.averageAge !== undefined
                    ? Number(stats.averageAge).toFixed(1).replace('.', ',')
                    : '—'}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 leading-none truncate">
                  tuổi ({fmt(stats.validDobCount)})
                </span>
              </div>
            </div>
          </div>

          {/* 4 — Đã có visa */}
          <button
            type="button"
            aria-pressed={onSelectVisa ? activeVisaFilter === 'Granted' : undefined}
            disabled={!onSelectVisa}
            onClick={onSelectVisa ? () => onSelectVisa(activeVisaFilter === 'Granted' ? undefined : 'Granted') : undefined}
            title={
              visaGranted === null
                ? 'Chưa tải được số liệu visa.'
                : `${visaGranted}/${visaBase} học viên có visa (${pct(visaGranted, visaBase)}%), ${departed} đã xuất cảnh. Nhấn để lọc.`
            }
            className={cn(
              TILE_BASE,
              'min-w-[130px]',
              onSelectVisa && 'cursor-pointer',
              activeVisaFilter === 'Granted'
                ? 'bg-indigo-50/80 dark:bg-indigo-950/50 ring-1 ring-inset ring-indigo-400'
                : onSelectVisa && TILE_IDLE_HOVER
            )}
          >
            <PlaneTakeoff className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className={KPI_LABEL}>
                Đã có visa
              </div>
              <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100 leading-none">
                  {visaGranted === null ? '—' : fmt(visaGranted)}
                </span>
                {visaGranted !== null && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 leading-none tabular-nums">
                    {fmtPct(pct(visaGranted, visaBase))} · {fmt(departed)} bay
                  </span>
                )}
              </div>
            </div>
          </button>

          {/* 5 — Hồ sơ đủ dữ liệu */}
          <button
            type="button"
            aria-pressed={onSelectDataQuality ? activeDataQualityFilter === 'Incomplete' : undefined}
            disabled={!onSelectDataQuality}
            onClick={
              onSelectDataQuality
                ? () => onSelectDataQuality(activeDataQualityFilter === 'Incomplete' ? undefined : 'Incomplete')
                : undefined
            }
            title={`${dq?.completeCount ?? 0}/${total} hồ sơ đầy đủ; ${missingInfo} thiếu thông tin; ${unassigned} chưa phân công Sales. Nhấn để lọc hồ sơ thiếu TT.`}
            className={cn(
              TILE_BASE,
              'min-w-[135px]',
              onSelectDataQuality && 'cursor-pointer',
              activeDataQualityFilter === 'Incomplete'
                ? 'bg-amber-50/80 dark:bg-amber-950/40 ring-1 ring-inset ring-amber-400'
                : onSelectDataQuality && TILE_IDLE_HOVER
            )}
          >
            <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className={KPI_LABEL}>
                Đủ dữ liệu
              </div>
              <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100 leading-none">
                  {fmtPct(completePct)}
                </span>
                <span className={cn('text-[11px] leading-none truncate tabular-nums', missingInfo > 0 ? 'text-amber-600 dark:text-amber-400 font-medium' : 'text-slate-500 dark:text-slate-400')}>
                  {missingInfo > 0 ? `${fmt(missingInfo)} thiếu` : `${fmt(dq?.completeCount ?? 0)}/${fmt(total)}`}
                </span>
              </div>
            </div>
          </button>

          {/* 6 — Top Sales */}
          <button
            type="button"
            disabled={!top1 || !onSelectSalesOwner}
            aria-pressed={
              top1 && onSelectSalesOwner
                ? Boolean(activeSalesOwnerFilter) && activeSalesOwnerFilter === top1.employeeId
                : undefined
            }
            onClick={
              top1 && onSelectSalesOwner
                ? () => onSelectSalesOwner(activeSalesOwnerFilter === top1.employeeId ? undefined : top1.employeeId)
                : undefined
            }
            title={
              top1
                ? stats.topSalesmen
                    .map((s) => `#${s.rank} ${s.fullName} (${s.employeeCode}): ${s.studentCount} HV (${s.sharePercentage}%)`)
                    .join('\n') + '\nNhấn để lọc theo Sales hạng 1.'
                : 'Chưa có Sales được phân công.'
            }
            className={cn(
              TILE_BASE,
              'min-w-[140px]',
              top1 && onSelectSalesOwner && 'cursor-pointer',
              Boolean(top1 && activeSalesOwnerFilter) && activeSalesOwnerFilter === top1?.employeeId
                ? 'bg-sky-50/80 dark:bg-sky-950/50 ring-1 ring-inset ring-sky-400'
                : top1 && onSelectSalesOwner && TILE_IDLE_HOVER
            )}
          >
            <Award className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className={KPI_LABEL}>
                Top Sales
              </div>
              {top1 ? (
                <div className="mt-0.5 flex items-baseline gap-1 min-w-0">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate leading-none">
                    {top1.fullName}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0 leading-none tabular-nums">
                    {fmt(top1.studentCount)}{others.length > 0 ? ` · +${others.length}` : ''}
                  </span>
                </div>
              ) : (
                <div className="mt-0.5 text-[11px] italic text-slate-400 leading-none">Chưa phân công</div>
              )}
            </div>
          </button>
        </div>
      ) : (
        /* Chế độ Phễu 13 mốc hồ sơ: Row 1 thanh tỷ trọng 4 giai đoạn + Row 2 pill tên đầy đủ không bị cắt (...) + Popover phễu 3 cột */
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
          {/* Hàng 1: Thanh tiến trình tỷ trọng toàn tuyến + tóm tắt 4 giai đoạn */}
          <div className="flex items-center gap-2 min-w-0 h-3.5">
            <div
              className="flex flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden min-w-[80px]"
              role="img"
              aria-label={`Phân bổ học viên theo 4 giai đoạn hồ sơ: ${phaseRollups
                .map(({ meta, count }) => `${meta.shortLabel} ${fmt(count)}`)
                .join(', ')}`}
            >
              {phaseRollups.map(({ meta, count, pct: share }) =>
                count > 0 ? (
                  // Lối tắt chuột; bàn phím dùng các nút chú giải giai đoạn bên phải / dải 13 mốc.
                  <button
                    key={meta.id}
                    type="button"
                    tabIndex={-1}
                    aria-hidden="true"
                    onClick={() => jumpToPhase(meta.id)}
                    style={{ width: `${Math.max(2, share)}%` }}
                    title={`${meta.label}: ${fmt(count)} HV (${fmtPct(share)}) — nhấn để cuộn tới giai đoạn`}
                    className={cn(
                      'h-full transition-opacity hover:opacity-85 cursor-pointer border-r border-white/60 dark:border-slate-900/60 last:border-r-0',
                      meta.barClass
                    )}
                  />
                ) : null
              )}
            </div>

            <div className="hidden lg:flex items-center gap-1.5 shrink-0 text-[10.5px] leading-none">
              {phaseRollups.map(({ meta, count }) => (
                <button
                  key={meta.id}
                  type="button"
                  onClick={() => jumpToPhase(meta.id)}
                  title={`${meta.label}: ${fmt(count)} học viên — nhấn để cuộn tới`}
                  aria-label={`${meta.label}: ${fmt(count)} học viên — cuộn tới giai đoạn`}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md px-1 py-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer',
                    FOCUS_RING
                  )}
                >
                  <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', meta.dotClass)} aria-hidden="true" />
                  <span className="text-slate-500 dark:text-slate-400 font-medium">{meta.shortLabel}</span>
                  <span
                    className={cn(
                      'font-bold tabular-nums',
                      count > 0 ? meta.headerTextClass : 'text-slate-400 dark:text-slate-500'
                    )}
                  >
                    {fmt(count)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Hàng 2: Dải 13 mốc tên đầy đủ (không bị cắt chữ) + nút cuộn trái/phải */}
          <div className="flex items-center gap-0.5 min-w-0">
            {canScrollLeft && (
              <button
                type="button"
                onClick={() => scrollFunnelBy(-240)}
                aria-label="Cuộn trái danh sách 13 mốc"
                title="Cuộn trái"
                className={cn(
                  'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer',
                  FOCUS_RING
                )}
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            <div
              ref={funnelScrollRef}
              onScroll={syncFunnelScroll}
              onWheel={(e) => {
                if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && funnelScrollRef.current) {
                  funnelScrollRef.current.scrollLeft += e.deltaY;
                }
              }}
              className="relative flex min-w-0 flex-1 items-center gap-1 overflow-x-auto scrollbar-none [scrollbar-width:none] scroll-smooth py-0.5"
              role="group"
              aria-label="Số học viên theo 13 mốc tiến độ hồ sơ"
              aria-busy={isFunnelLoading || undefined}
            >
              {isFunnelLoading ? (
                Array.from({ length: 10 }).map((_, i) => (
                  <Skeleton key={i} className="h-6 w-24 shrink-0" />
                ))
              ) : milestones.length === 0 ? (
                <span className="px-2 text-xs text-slate-500 dark:text-slate-400 italic truncate">
                  Chưa có dữ liệu phễu 13 mốc trong phạm vi hiện tại.
                </span>
              ) : (
                milestones.map((m) => {
                  const active = Boolean(m.itemId && m.itemId === activeMilestoneId);
                  const hasStudents = m.studentCount > 0;
                  const phase = getPhaseMeta(m.displayOrder);
                  return (
                    <button
                      key={m.code}
                      type="button"
                      data-phase={phase.id}
                      disabled={!m.itemId}
                      aria-pressed={m.itemId ? active : undefined}
                      onClick={() => m.itemId && onSelectMilestone?.(active ? undefined : m.itemId)}
                      title={
                        m.itemId
                          ? `${m.displayOrder}. ${m.name}: ${fmt(m.studentCount)} học viên (${fmtPct(pct(m.studentCount, totalInMilestones))}) — Nhấn để ${active ? 'bỏ lọc' : 'lọc danh sách'}`
                          : `${m.name}: ${fmt(m.studentCount)} học viên (${fmtPct(pct(m.studentCount, totalInMilestones))})`
                      }
                      className={cn(
                        'relative inline-flex h-6 shrink-0 items-center gap-1.5 overflow-hidden rounded-md border px-2 text-left transition-colors whitespace-nowrap',
                        FOCUS_RING,
                        m.itemId ? 'cursor-pointer' : 'cursor-default',
                        active
                          ? phase.activeBorderClass
                          : hasStudents
                            ? phase.badgeClass
                            : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      )}
                    >
                      <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', phase.dotClass)} aria-hidden="true" />
                      <span className="text-[11px] font-medium leading-none">
                        {m.displayOrder > 0 ? `${m.displayOrder}. ` : ''}
                        {m.name}
                      </span>
                      <span
                        className={cn(
                          'inline-flex items-center justify-center rounded px-1 py-0.5 text-[10.5px] font-bold leading-none tabular-nums',
                          hasStudents || active
                            ? phase.countPillClass
                            : 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500'
                        )}
                      >
                        {fmt(m.studentCount)}
                      </span>
                      {hasStudents && (
                        <span
                          aria-hidden="true"
                          className={cn('absolute bottom-0 left-0 h-0.5', phase.barClass)}
                          style={{ width: `${(m.studentCount / maxMilestoneCount) * 100}%` }}
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {canScrollRight && (
              <button
                type="button"
                onClick={() => scrollFunnelBy(240)}
                aria-label="Cuộn phải danh sách 13 mốc"
                title="Cuộn phải"
                className={cn(
                  'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer',
                  FOCUS_RING
                )}
              >
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Nút Mở rộng Toàn cảnh 13 mốc (khi ở chế độ 13 mốc) */}
      {mode === 'funnel' && milestones.length > 0 && (
        <Popover open={funnelPopoverOpen} onOpenChange={setFunnelPopoverOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="xs"
              title="Xem bảng toàn cảnh 13 mốc theo 3 giai đoạn (không bị cắt chữ)"
              aria-label="Mở bảng toàn cảnh 13 mốc"
              className={cn(
                'shrink-0 gap-1 px-2 font-semibold max-lg:w-7 max-lg:px-0',
                (funnelPopoverOpen || activeMilestoneId) &&
                  'border-sky-300 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-950'
              )}
            >
              <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline">Toàn cảnh</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            sideOffset={6}
            className="w-[min(94vw,820px)] max-h-[min(80dvh,640px)] overflow-y-auto p-3.5 short:p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2 pb-2.5 mb-2.5 short:pb-2 short:mb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="min-w-0">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                  Phễu 13 mốc tiến độ hồ sơ du học
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  Tổng <strong className="text-slate-700 dark:text-slate-200">{fmt(totalInMilestones)}</strong> học viên ·{' '}
                  Đã vào quy trình{' '}
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    {fmt(totalInMilestones - (phaseRollups[0]?.count ?? 0))}
                  </strong>{' '}
                  ({fmtPct(pct(totalInMilestones - (phaseRollups[0]?.count ?? 0), totalInMilestones))})
                </p>
              </div>
              {activeMilestoneId && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    onSelectMilestone?.(undefined);
                    setFunnelPopoverOpen(false);
                  }}
                  className="shrink-0 text-sky-600 dark:text-sky-400"
                >
                  Bỏ lọc mốc
                </Button>
              )}
            </div>

            {/* Mốc 0: Chưa bắt đầu */}
            {milestones.filter((m) => m.displayOrder <= 0).map((m) => (
              <div
                key={m.code}
                className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-1.5"
              >
                <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                  <span className="w-2 h-2 rounded-full bg-slate-400" aria-hidden="true" />
                  <span>{m.name}</span>
                  <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                    (chưa gán mốc checklist)
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span className="font-bold text-slate-900 dark:text-slate-100">{fmt(m.studentCount)} HV</span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    ({fmtPct(pct(m.studentCount, totalInMilestones))})
                  </span>
                </div>
              </div>
            ))}

            {/* 3 Giai đoạn × 13 Mốc */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(['prep', 'school', 'visa'] as const).map((phaseId) => {
                const phase = PHASES[phaseId];
                const items = milestones.filter((m) => m.displayOrder > 0 && getPhaseMeta(m.displayOrder).id === phaseId);
                const phaseCount = items.reduce((s, m) => s + m.studentCount, 0);
                return (
                  <div
                    key={phaseId}
                    className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 p-2 flex flex-col gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-200/70 dark:border-slate-800">
                      <span className={cn('text-[11px] font-bold', phase.headerTextClass)}>{phase.label}</span>
                      <span className={cn('rounded px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums', phase.countPillClass)}>
                        {fmt(phaseCount)}
                      </span>
                    </div>
                    <div className="flex flex-col gap-1">
                      {items.map((m) => {
                        const active = Boolean(m.itemId && m.itemId === activeMilestoneId);
                        const ratio = (m.studentCount / maxMilestoneCount) * 100;
                        return (
                          <button
                            key={m.code}
                            type="button"
                            disabled={!m.itemId}
                            aria-pressed={m.itemId ? active : undefined}
                            onClick={() => {
                              if (!m.itemId) return;
                              onSelectMilestone?.(active ? undefined : m.itemId);
                              setFunnelPopoverOpen(false);
                            }}
                            className={cn(
                              'group relative flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 short:py-1 text-left transition-colors overflow-hidden',
                              FOCUS_RING,
                              m.itemId ? 'cursor-pointer' : 'cursor-default',
                              active
                                ? phase.activeBorderClass
                                : 'border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                            )}
                          >
                            <span
                              aria-hidden="true"
                              className={cn('absolute inset-y-0 left-0 pointer-events-none', phase.popoverFillClass)}
                              style={{ width: `${ratio}%` }}
                            />
                            <span className="relative text-xs font-medium text-slate-800 dark:text-slate-100">
                              <span className={cn('font-bold tabular-nums mr-1', phase.headerTextClass)}>
                                {m.displayOrder}.
                              </span>
                              {m.name}
                            </span>
                            <span className="relative flex items-center gap-1 shrink-0 tabular-nums">
                              <span
                                className={cn(
                                  'rounded px-1.5 py-0.5 text-[11px] font-bold leading-none',
                                  m.studentCount > 0 ? phase.countPillClass : 'text-slate-400 dark:text-slate-500'
                                )}
                              >
                                {fmt(m.studentCount)}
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
          </PopoverContent>
        </Popover>
      )}

      {/* Nút đóng dải tổng quan */}
      {closeButton}
    </section>
  );
};
