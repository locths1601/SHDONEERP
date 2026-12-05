import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, CalendarRange, ChevronLeft, ChevronRight, FileDown, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  Can,
  CustomSelect,
  EmptyState,
  FilterChip,
  InlineFilterChips,
  OrgUnitTreeSelect,
  QueryErrorState,
  SearchInput,
  ServerPagination,
  Skeleton,
} from '@/components/common';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { cn } from '@/lib/utils';
import { orgUnitService } from '@/services/orgUnitService';
import type { OrgUnitTreeItem } from '@/types/organization';
import { ALL_SCOPES, currentMonth, formatMonthVi, monthRange, readServerSort, serverSortPatch, shiftMonth, toIsoDate, type ServerSortMap } from '../../shared';
import { TA_TIMECARD_EXPORT_PERMISSION, TIMECARD_GRID_DEFAULT_PAGE_SIZE, TIMECARD_GRID_PAGE_SIZES } from '../constants';
import { PeriodFilterSelect, periodDateRange, periodOptionLabel, useTaPeriod, type TaPeriod } from '../../periods';
import { useExportTimecardSummary, useTimecardGrid } from '../hooks/useTaTimecard';
import type { TaTimecardGridQuery, TaTimecardGridSortBy } from '../types';
import { buildTimecardColumns, normalizeTimecardMonth } from '../utils/timecardGrid';
import { TimecardDayDrawer } from './TimecardDayDrawer';
import { TimecardGrid, type TimecardActiveCell, type TimecardSortKey } from './TimecardGrid';
import { useViewportFitHeight } from '@/hooks/useViewportFitHeight';

/** Nút sắp xếp ở cột nhân viên → cột sắp xếp phía server (GET /ta/timecards; server kiểm lại theo whitelist). */
const TIMECARD_SORT: Readonly<Record<TimecardSortKey, TaTimecardGridSortBy>> & ServerSortMap = {
  employee: 'EmployeeName',
  code: 'EmployeeCode',
  orgUnit: 'OrgUnitName',
};

const SEARCH_DEBOUNCE_MS = 300;
const ORG_UNIT_SELECT_ID = 'ta-timecard-org-unit';

/**
 * Khung thẻ chứa lưới: cao theo viewport để hàng phân trang luôn trong tầm nhìn; màn thấp (≤ 800px) thì lấp gần trọn màn
 * hình khi cuộn tới (header dính 48px) và không co dưới 240px — Rule 25 mục 5. Không dùng chiều cao cứng.
 */
const GRID_CARD =
  'flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-2xs min-h-[240px] dark:border-slate-800 dark:bg-slate-900';
const STATE_CARD = 'overflow-hidden rounded-xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900';

/** Chú giải ký hiệu trong ô — một dòng, tràn thì cuộn ngang; màn thấp chỉ còn ký hiệu, toàn văn ở tooltip. */
const LEGEND: { code: string; label: string; swatch: string }[] = [
  { code: '1', label: 'Công được hưởng', swatch: 'border-transparent text-slate-800 dark:text-slate-100' },
  { code: '1', label: 'Miễn chấm công', swatch: 'border-transparent text-sky-700 dark:text-sky-300' },
  { code: 'L', label: 'Lễ', swatch: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200' },
  { code: 'P', label: 'Phép', swatch: 'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200' },
  { code: 'KL', label: 'Không lương', swatch: 'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200' },
  { code: 'BH', label: 'BHXH', swatch: 'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200' },
  { code: 'CT', label: 'Công tác', swatch: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200' },
  { code: 'V', label: 'Vắng', swatch: 'border-rose-300 bg-rose-100 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200' },
  { code: 'TV', label: 'Thiếu giờ vào', swatch: 'border-rose-400 bg-rose-50 text-rose-800 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-200' },
  { code: 'TR', label: 'Thiếu giờ ra', swatch: 'border-rose-400 bg-rose-50 text-rose-800 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-200' },
  { code: 'GT', label: 'Cần giải trình', swatch: 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200' },
  { code: '?', label: 'Chưa có lịch', swatch: 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200' },
  { code: '·', label: 'Chưa tính', swatch: 'border-dashed border-slate-300 text-slate-400 dark:border-slate-600 dark:text-slate-500' },
];

function TimecardLegend() {
  const title = `${LEGEND.map((l) => `${l.code} = ${l.label}`).join('; ')}. Góc hổ phách = có sửa tay; chấm hổ phách = trễ / sớm; chấm xanh = có OT. Bấm một ô để xem chi tiết.`;
  return (
    <div
      className="flex min-w-0 shrink-0 items-center gap-x-3 overflow-x-auto whitespace-nowrap border-b border-slate-100 px-2.5 py-1 text-2xs text-slate-500 scrollbar-none short:py-0.5 dark:border-slate-800 dark:text-slate-400"
      title={title}
      aria-label="Chú giải bảng công"
      data-testid="ta-timecard-legend"
    >
      {LEGEND.map((l) => (
        <span key={l.label} className="inline-flex shrink-0 items-center gap-1">
          <span aria-hidden className={cn('inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border px-0.5 font-semibold tabular-nums', l.swatch)}>
            {l.code}
          </span>
          <span className="short:hidden">{l.label}</span>
        </span>
      ))}
      <span className="h-3 w-px shrink-0 bg-slate-200 dark:bg-slate-700" aria-hidden />
      <span className="inline-flex shrink-0 items-center gap-1">
        <span aria-hidden className="relative inline-block h-3 w-4 rounded-sm border border-slate-200 dark:border-slate-700">
          <span className="absolute right-0 top-0 h-0 w-0 border-l-[6px] border-t-[6px] border-l-transparent border-t-amber-500 dark:border-t-amber-400" />
        </span>
        <span className="short:hidden">Sửa tay</span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber-500 dark:bg-amber-400" />
        <span className="short:hidden">Trễ / sớm</span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-sky-500 dark:bg-sky-400" />
        <span className="short:hidden">OT</span>
      </span>
      <span className="shrink-0 text-slate-400 short:hidden dark:text-slate-500">· Bấm một ô để xem chi tiết</span>
    </div>
  );
}

const findOrgUnit = (nodes: readonly OrgUnitTreeItem[], id: string): OrgUnitTreeItem | null => {
  const key = id.toLowerCase();
  for (const node of nodes) {
    if (node.id.toLowerCase() === key) return node;
    const hit = node.children?.length ? findOrgUnit(node.children, id) : null;
    if (hit) return hit;
  }
  return null;
};

interface Props {
  params: URLSearchParams;
  updateParams: (patch: Record<string, string | null>) => void;
}

/**
 * Bảng công tháng: ma trận nhân viên × ngày (giá trị hiệu lực), cuối dòng là các cột tổng; bấm một ô mở ngăn chi tiết ngày.
 * Trạng thái nằm trên URL: `month` ("yyyy-MM"; bỏ trống = tháng này), `le`, `ou`, `q`, `page`, `size`, `sort`, `dir`,
 * và ô đang mở (`emp`, `day`) — tải lại trang / chia sẻ liên kết vẫn mở đúng ô.
 * `period` (T30) = xem đúng khoảng ngày của một kỳ công thay cho tháng; kỳ không xem được thì quay về tháng.
 */
export const TimecardGridView: React.FC<Props> = ({ params, updateParams }) => {
  // Rule 25 mục 4: chiều cao khung bảng đo theo chỗ còn lại của màn hình, không đoán hằng số.
  const viewportFit = useViewportFitHeight({ minHeight: 240 });
  const today = toIsoDate(new Date());
  const thisMonth = currentMonth();
  const month = normalizeTimecardMonth(params.get('month'));
  const periodId = params.get('period') || undefined;
  const periodQuery = useTaPeriod(periodId);
  const period = periodId ? periodQuery.data ?? null : null;
  const waitingForPeriod = Boolean(periodId) && periodQuery.isPending;
  const range = useMemo(() => (period ? periodDateRange(period) : monthRange(month)!), [period, month]);
  const legalEntityId = params.get('le') || undefined;
  const orgUnitId = params.get('ou') || undefined;
  const searchTerm = params.get('q') ?? '';
  const pageNumber = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const rawSize = Number(params.get('size'));
  const pageSize = (TIMECARD_GRID_PAGE_SIZES as readonly number[]).includes(rawSize) ? rawSize : TIMECARD_GRID_DEFAULT_PAGE_SIZE;
  const sort = readServerSort(params, TIMECARD_SORT);

  const query = useMemo<TaTimecardGridQuery>(
    () => ({
      legalEntityId,
      orgUnitId,
      searchTerm: searchTerm.trim() || undefined,
      // Đang chờ kỳ: khoảng rỗng = chưa gọi lưới (không tải nhầm tháng rồi mới đổi sang kỳ).
      fromDate: waitingForPeriod ? '' : range.from,
      toDate: waitingForPeriod ? '' : range.to,
      sortBy: sort.sortBy as TaTimecardGridSortBy | undefined,
      sortOrder: sort.sortOrder,
      pageNumber,
      pageSize,
    }),
    [legalEntityId, orgUnitId, searchTerm, waitingForPeriod, range.from, range.to, sort.sortBy, sort.sortOrder, pageNumber, pageSize]
  );
  const grid = useTimecardGrid(query);
  const { data, isFetching, isError, error, refetch, isPlaceholderData } = grid;
  const isLoading = grid.isLoading || waitingForPeriod;
  const rows = useMemo(() => data?.items ?? [], [data]);
  // Trong lúc tải tháng mới lưới còn hiện dữ liệu tháng cũ → giữ luôn cột ngày của tháng cũ.
  const settledRange = useRef(range);
  if (!isPlaceholderData) settledRange.current = range;
  const gridRange = isPlaceholderData ? settledRange.current : range;
  const columns = useMemo(() => buildTimecardColumns(gridRange, rows, today), [gridRange, rows, today]);

  const { data: legalEntities = [] } = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
    staleTime: 5 * 60 * 1000,
  });

  // ---------------------------------------------------------------- Tìm kiếm: gõ tại chỗ, đẩy lên URL sau một nhịp
  const [searchDraft, setSearchDraft] = useState(searchTerm);
  const pushedSearch = useRef(searchTerm);
  const updateParamsRef = useRef(updateParams);
  updateParamsRef.current = updateParams;
  useEffect(() => {
    // URL đổi từ bên ngoài (gỡ chip, xoá bộ lọc, Back) → đồng bộ lại ô tìm.
    if (searchTerm !== pushedSearch.current) {
      pushedSearch.current = searchTerm;
      setSearchDraft(searchTerm);
    }
  }, [searchTerm]);
  useEffect(() => {
    if (searchDraft === pushedSearch.current) return;
    const timer = window.setTimeout(() => {
      pushedSearch.current = searchDraft;
      updateParamsRef.current({ q: searchDraft.trim() ? searchDraft : null, page: null });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchDraft]);
  const clearSearch = () => {
    pushedSearch.current = '';
    setSearchDraft('');
    updateParams({ q: null, page: null });
  };

  // ---------------------------------------------------------------- Tên đơn vị đang lọc (chung cache với OrgUnitTreeSelect)
  const { data: orgTree } = useQuery<OrgUnitTreeItem[]>({
    queryKey: ['org-units-tree', legalEntityId || 'all'],
    queryFn: async () => (await orgUnitService.getTree(legalEntityId || undefined, false)) || [],
    enabled: Boolean(orgUnitId),
    staleTime: 2 * 60 * 1000,
  });
  const orgUnitName = useMemo(() => (orgUnitId && orgTree ? findOrgUnit(orgTree, orgUnitId)?.name ?? null : null), [orgTree, orgUnitId]);
  const legalEntityName = legalEntityId ? legalEntities.find((le) => le.id === legalEntityId)?.name ?? 'đã chọn' : null;
  const activeSearch = searchTerm.trim();
  const hasFilter = Boolean(legalEntityId || orgUnitId || activeSearch || periodId);
  const clearFilters = () => {
    pushedSearch.current = '';
    setSearchDraft('');
    updateParams({ le: null, ou: null, q: null, period: null, page: null });
  };

  // ---------------------------------------------------------------- Tháng (hoặc kỳ công) đang xem
  const isThisMonth = month === thisMonth && !periodId;
  const monthLabel = period ? `Kỳ ${period.code}` : formatMonthVi(month);
  const monthPhrase = period ? `kỳ công ${period.code}` : monthLabel.toLowerCase();
  /** Tháng hiện tại thì bỏ `month` khỏi URL (liên kết luôn mở đúng tháng này). Đổi tháng bỏ lọc theo kỳ và đóng ô đang mở. */
  const goMonth = (next: string) => updateParams({ month: next === thisMonth ? null : next, period: null, page: null, emp: null, day: null });
  const choosePeriod = (next: TaPeriod | null) =>
    updateParams({ period: next?.id ?? null, le: next ? next.legalEntityId : legalEntityId ?? null, ou: next ? null : orgUnitId ?? null, page: null, emp: null, day: null });

  // Trang vượt quá tổng số trang (vd. đổi bộ lọc làm số nhân viên giảm) → về trang 1 thay vì hiện lưới trống.
  useEffect(() => {
    if (data && !isPlaceholderData && data.items.length === 0 && data.totalItems > 0 && pageNumber > 1) {
      updateParamsRef.current({ page: null });
    }
  }, [data, isPlaceholderData, pageNumber]);

  // ---------------------------------------------------------------- Ô đang mở ngăn chi tiết (giữ trên URL)
  const activeEmp = params.get('emp');
  const activeDay = params.get('day');
  const active = useMemo<TimecardActiveCell | null>(
    () => (activeEmp && activeDay && activeDay >= range.from && activeDay <= range.to ? { employeeId: activeEmp, date: activeDay } : null),
    [activeEmp, activeDay, range.from, range.to]
  );
  const handleCellClick = useCallback((employeeId: string, date: string) => updateParamsRef.current({ emp: employeeId, day: date }), []);
  const closeDrawer = useCallback(() => updateParamsRef.current({ emp: null, day: null }), []);
  const activeRow = useMemo(
    () => (active ? rows.find((r) => r.employeeId.toLowerCase() === active.employeeId.toLowerCase()) ?? null : null),
    [active, rows]
  );
  const activeHasDay = Boolean(active && activeRow?.days.some((d) => d.workDate.slice(0, 10) === active.date));

  const legalEntityOptions = useMemo(
    () => [{ value: ALL_SCOPES, label: 'Mọi pháp nhân' }, ...legalEntities.map((le) => ({ value: le.id, label: le.name }))],
    [legalEntities]
  );
  // Xuất Excel tổng hợp công (T36): theo KỲ đang xem — tệp là tổng hợp một kỳ, chưa chọn kỳ thì nhắc chọn, không gọi máy chủ.
  const exportMutation = useExportTimecardSummary();
  const exportTitle = period
    ? `Xuất tổng hợp công theo nhân viên của kỳ ${period.code} ra Excel${period.status === 'Locked' ? '' : ' — kỳ chưa khóa, số liệu tạm'}`
    : 'Chọn một kỳ công để xuất tổng hợp công ra Excel';
  const startExport = () => {
    if (!period) {
      toast.warning('Chọn một kỳ công trước khi xuất — tệp Excel là tổng hợp công theo nhân viên của một kỳ.');
      return;
    }
    exportMutation.mutate({ periodId: period.id, periodCode: period.code });
  };

  const gridLabel = `Bảng công ${monthPhrase}`;
  const sortChange = (next: { field: string; direction: 'asc' | 'desc' }) => updateParams(serverSortPatch(next, TIMECARD_SORT));

  return (
    <div className="flex min-w-0 flex-col gap-2 short:gap-1.5">
      {/* Thanh công cụ — ĐÚNG MỘT hàng (Rule 25 mục 5): nhóm trái cuộn ngang khi hẹp, "Làm mới" ghim bên phải */}
      <div
        role="toolbar"
        aria-label="Điều khiển bảng công"
        className="flex h-11 min-w-0 items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-2.5 shadow-2xs short:h-10 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-0.5 scrollbar-none">
          <div className="flex shrink-0 items-center gap-1">
            <Button variant="outline" size="sm" className="w-8 px-0" aria-label="Tháng trước" title="Tháng trước" onClick={() => goMonth(shiftMonth(month, -1))}>
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span
              className="min-w-[7rem] whitespace-nowrap text-center text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-100"
              aria-live="polite"
              data-testid="ta-timecard-period"
              title={period ? periodOptionLabel(period, true) : undefined}
            >
              {monthLabel}
            </span>
            <Button variant="outline" size="sm" className="w-8 px-0" aria-label="Tháng sau" title="Tháng sau" onClick={() => goMonth(shiftMonth(month, 1))}>
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="px-2"
              aria-label="Tháng này"
              title={isThisMonth ? 'Đang xem tháng này' : 'Về tháng này'}
              disabled={isThisMonth}
              onClick={() => goMonth(thisMonth)}
            >
              <CalendarCheck className="h-3.5 w-3.5 lg:mr-1" />
              <span className="hidden lg:inline">Tháng này</span>
            </Button>
          </div>
          <div className="w-36 shrink-0 xl:w-44">
            <CustomSelect
              options={legalEntityOptions}
              value={legalEntityId ?? ALL_SCOPES}
              onChange={(next) => updateParams({ le: next && next !== ALL_SCOPES ? next : null, ou: null, period: null, page: null })}
              isClearable={false}
              searchable={legalEntities.length > 8}
              size="sm"
              ariaLabel="Lọc theo pháp nhân"
              title="Lọc theo pháp nhân"
            />
          </div>
          <PeriodFilterSelect className="w-36 shrink-0 xl:w-48" legalEntityId={legalEntityId} value={periodId ?? null} onChange={choosePeriod} />
          {/* `relative`: nhãn sr-only (absolute) phải neo trong vùng cuộn ngang này, không kéo giãn trang */}
          <div className="relative w-40 shrink-0 xl:w-52" title="Lọc theo đơn vị (gồm cả đơn vị con)">
            <label htmlFor={ORG_UNIT_SELECT_ID} className="sr-only">
              Lọc theo đơn vị
            </label>
            <OrgUnitTreeSelect
              id={ORG_UNIT_SELECT_ID}
              value={orgUnitId ?? null}
              onChange={(nextId) => updateParams({ ou: nextId || null, page: null })}
              legalEntityId={legalEntityId}
              placeholder="Mọi đơn vị"
              size="sm"
              isClearable
            />
          </div>
          <div className="w-40 shrink-0 sm:w-44 xl:w-56">
            <SearchInput
              size="sm"
              value={searchDraft}
              onChange={setSearchDraft}
              onClear={clearSearch}
              placeholder="Tìm mã / tên nhân viên…"
              aria-label="Tìm theo mã hoặc tên nhân viên"
            />
          </div>
          {hasFilter && (
            <InlineFilterChips onClearAll={clearFilters} className="min-w-[96px]">
              {periodId && (
                <FilterChip
                  label={`Kỳ: ${period ? period.code : waitingForPeriod ? '…' : 'không xem được'}`}
                  onRemove={() => updateParams({ period: null, page: null, emp: null, day: null })}
                />
              )}
              {legalEntityName && <FilterChip label={`Pháp nhân: ${legalEntityName}`} onRemove={() => updateParams({ le: null, ou: null, period: null, page: null })} />}
              {orgUnitId && <FilterChip label={`Đơn vị: ${orgUnitName ?? 'đã chọn'}`} onRemove={() => updateParams({ ou: null, page: null })} />}
              {activeSearch && <FilterChip label={`Từ khoá: ${activeSearch}`} onRemove={clearSearch} />}
            </InlineFilterChips>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5 border-l border-slate-100 pl-2 dark:border-slate-800">
          <Can permission={TA_TIMECARD_EXPORT_PERMISSION}>
            <Button
              variant="outline"
              size="sm"
              className="shrink-0 px-2"
              title={exportTitle}
              aria-label="Xuất Excel tổng hợp công"
              aria-busy={exportMutation.isPending}
              disabled={exportMutation.isPending || waitingForPeriod}
              onClick={startExport}
            >
              <FileDown className={cn('h-3.5 w-3.5 xl:mr-1.5', exportMutation.isPending && 'animate-pulse')} />
              <span className="hidden xl:inline">Xuất Excel</span>
            </Button>
          </Can>
          <Button variant="outline" size="sm" className="w-8 px-0" title="Làm mới bảng công" aria-label="Làm mới bảng công" onClick={() => refetch()}>
            <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
          </Button>
        </div>
      </div>

      {isError ? (
        // 403 → "Bạn không có quyền xem nội dung này" (không có nút thử lại); lỗi khác → thông điệp + mã tra cứu + "Thử lại".
        <div className={STATE_CARD} data-testid="ta-timecard-error">
          <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được bảng công" />
        </div>
      ) : !isLoading && rows.length === 0 ? (
        <EmptyState
          icon={<CalendarRange className="h-6 w-6" />}
          title={hasFilter ? 'Không có nhân viên khớp bộ lọc' : 'Không có nhân viên nào trong tháng này'}
          description={
            hasFilter
              ? `Không tìm thấy nhân viên nào khớp bộ lọc trong ${monthPhrase}. Thử từ khoá khác hoặc bỏ bớt bộ lọc.`
              : `Chưa có nhân viên nào có quá trình công tác trong ${monthPhrase}, hoặc bạn chưa được cấp quyền xem bảng công của pháp nhân nào.`
          }
          action={
            hasFilter ? (
              <Button size="sm" variant="outline" onClick={clearFilters}>
                Xoá bộ lọc
              </Button>
            ) : !isThisMonth ? (
              <Button size="sm" variant="outline" onClick={() => goMonth(thisMonth)}>
                <CalendarCheck className="mr-1 h-3.5 w-3.5" /> Về tháng này
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => refetch()}>
                <RefreshCw className="mr-1 h-3.5 w-3.5" /> Tải lại
              </Button>
            )
          }
        />
      ) : (
        <section ref={viewportFit.ref} style={viewportFit.style} className={GRID_CARD} aria-label={gridLabel}>
          {/* Vạch báo đang tải lại (đổi trang / tháng / bộ lọc) — luôn chiếm 2px nên không đẩy lưới */}
          <div className={cn('h-0.5 shrink-0', isFetching && !isLoading ? 'animate-pulse bg-primary/70' : 'bg-transparent')} aria-hidden />
          {isLoading ? (
            <div className="flex shrink-0 items-center gap-3 border-b border-slate-100 px-2.5 py-1 short:py-0.5 dark:border-slate-800">
              <Skeleton className="h-[18px] w-40" />
              <Skeleton className="h-[18px] w-56 max-w-[40%]" />
            </div>
          ) : (
            <TimecardLegend />
          )}
          <TimecardGrid
            columns={columns}
            rows={rows}
            loading={isLoading}
            stale={isPlaceholderData}
            active={active}
            onCellClick={handleCellClick}
            sort={sort}
            onSortChange={sortChange}
            ariaLabel={gridLabel}
          />
          <div className="shrink-0">
            <ServerPagination
              page={pageNumber}
              pageSize={pageSize}
              totalItems={data?.totalItems ?? 0}
              pageSizeOptions={TIMECARD_GRID_PAGE_SIZES}
              onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : null })}
              onPageSizeChange={(s) => updateParams({ size: s === TIMECARD_GRID_DEFAULT_PAGE_SIZE ? null : String(s), page: null })}
              isFetching={isFetching}
              itemLabel="nhân viên"
            />
          </div>
        </section>
      )}

      <TimecardDayDrawer row={activeRow} date={activeRow ? active?.date ?? null : null} hasDay={activeHasDay} range={range} onClose={closeDrawer} />
    </div>
  );
};
