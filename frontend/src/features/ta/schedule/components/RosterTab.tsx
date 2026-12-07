import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, CalendarRange, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import {
  Button,
  ChoiceButtons,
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
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { cn } from '@/lib/utils';
import { orgUnitService } from '@/services/orgUnitService';
import { useAuthStore } from '@/stores/authStore';
import { LeaveRequestFormDrawer, TA_LEAVE_REQUEST_CREATE_PERMISSION } from '../../requests';
import type { OrgUnitTreeItem } from '@/types/organization';
import { ALL_SCOPES, dateOnly, toIsoDate, isTaForbidden, readServerSort, serverSortPatch, type ServerSortMap } from '../../shared';
import { invalidateRosterOverlay } from '../hooks/useRosterDecide';
import { useTaRoster, useTaRosterRequests, useTaRosterSummary } from '../hooks/useTaSchedule';
import type { TaRosterDay, TaRosterQuery, TaRosterRequest, TaRosterRequestsQuery, TaRosterRow, TaRosterSummaryQuery } from '../types';
import {
  ROSTER_MODE_OPTIONS,
  groupRosterRequests,
  resolveRosterMode,
  rosterRequestKey,
  type RosterMode,
} from '../utils/rosterOverlay';
import { readRosterSummaryCollapsed, readStoredRosterMode, storeRosterMode, storeRosterSummaryCollapsed } from '../utils/rosterStorage';
import {
  ROSTER_VIEW_OPTIONS,
  buildRosterColumns,
  collectRosterShifts,
  normalizeRosterAnchor,
  parseRosterView,
  rosterPeriodLabel,
  rosterPeriodPhrase,
  rosterRange,
  rosterRangeContains,
  shiftRosterAnchor,
  type RosterView,
} from '../utils/roster';
import { BulkOverrideDrawer, type BulkOverrideInitial } from './BulkOverrideDrawer';
import { RosterGrid, type RosterActiveCell, type RosterSortKey } from './RosterGrid';
import { RosterForbidden, RosterLegend } from './RosterParts';
import { RosterDayDrawer, type RosterDayRequestsState } from './RosterDayDrawer';
import { RosterInlineEdit } from './RosterInlineEdit';
import { gridEntryScopeFromParams } from '../utils/gridEntry';
import { useViewportFitHeight } from '@/hooks/useViewportFitHeight';

/** Nút sắp xếp ở cột nhân viên → cột sắp xếp phía server (GET /ta/schedule/roster). */
const ROSTER_SORT: Readonly<Record<RosterSortKey, NonNullable<TaRosterQuery['sortBy']>>> & ServerSortMap = {
  employee: 'EmployeeName',
  code: 'EmployeeCode',
  orgUnit: 'OrgUnitName',
};

const PAGE_SIZES = [25, 50, 100] as const;
const DEFAULT_PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 300;
const ORG_UNIT_SELECT_ID = 'ta-roster-org-unit';

const PERIOD_NOUN: Record<RosterView, string> = { week: 'Tuần', '2weeks': 'Kỳ 2 tuần', month: 'Tháng' };

/** Chế độ xem: nút chọn khi đủ chỗ, ô chọn hẹp khi thiếu chỗ — cùng nhãn ngắn (nhãn đầy đủ ở tooltip). */
const MODE_CHOICES = ROSTER_MODE_OPTIONS.map(({ value, shortLabel }) => ({ value, label: shortLabel }));
const MODE_LABEL = 'Chế độ bảng phân ca';
const NO_REQUESTS_BY_KEY = new Map<string, TaRosterRequest[]>();
const NO_REQUESTS: readonly TaRosterRequest[] = [];

/**
 * Khung thẻ chứa lưới: cao theo viewport để hàng phân trang luôn trong tầm nhìn (phần phía trên thẻ ≈ 168px từ lg,
 * ≈ 210px dưới lg vì header trang xuống 2 hàng); màn thấp (≤ 800px) thì lấp gần trọn màn hình khi cuộn tới
 * (header dính 48px) và không co dưới 240px — Rule 25 mục 5. Không dùng chiều cao cứng.
 */
const GRID_CARD =
  'flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-2xs min-h-[240px] dark:border-slate-800 dark:bg-slate-900';
const STATE_CARD = 'overflow-hidden rounded-xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900';

/**
 * Vùng cuộn ngang của toolbar còn nội dung khuất bên phải? (để vẽ dải mờ ở mép). Đo lại khi vùng / phần tử con đổi cỡ,
 * khi thêm bớt phần tử con (chip lọc) và khi cuộn (`update` gắn vào `onScroll`).
 */
function useHorizontalOverflow() {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [overflowRight, setOverflowRight] = useState(false);
  const update = useCallback(() => {
    if (el) setOverflowRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, [el]);
  useEffect(() => {
    if (!el) return;
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const resize = new ResizeObserver(update);
    const observeAll = () => {
      resize.disconnect();
      resize.observe(el);
      Array.from(el.children).forEach((child) => resize.observe(child));
    };
    observeAll();
    const mutation = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => {
      observeAll();
      update();
    });
    mutation?.observe(el, { childList: true });
    return () => {
      resize.disconnect();
      mutation?.disconnect();
    };
  }, [el, update]);
  return { ref: setEl, update, overflowRight };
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
  /** `onApplied` chạy sau khi URL thật sự đổi — trang có thể hỏi trước (đang sửa trên lưới còn ô chưa lưu). */
  updateParams: (patch: Record<string, string | null>, onApplied?: () => void) => void;
  legalEntities: LegalEntityLookupDto[];
  /** "Đổi ca hàng loạt" ở header trang (không điền sẵn). */
  bulkOpen: boolean;
  onBulkClose: () => void;
  /**
   * Đang "Sửa trên lưới" (chế độ Phân ca): thanh công cụ của Bảng phân ca ẩn đi, lưới sửa (thanh công cụ riêng: khoảng
   * ngày, nhân viên, bộ lọc chỉ đọc) là hàng 2 duy nhất — quy tắc 2 hàng (Rule 25 §4).
   */
  editing: boolean;
  /** `false` = Thoát (trang hỏi lại khi còn ô chưa lưu) hoặc lưu xong. */
  onEditingChange: (editing: boolean) => void;
  /** Còn ô đã sửa chưa lưu và bao nhiêu ô (câu hỏi xác nhận nêu đúng số ô). */
  onEditDirtyChange: (dirty: boolean, changedCount: number) => void;
  /** Lưới sửa đang lưu: trang không cho đổi tab / rời trang cho tới khi xong. */
  onEditSavingChange?: (saving: boolean) => void;
  /** Lưu xong mọi ô: thoát chế độ sửa ngay (không qua bước hỏi / chờ lưu của Thoát). Không truyền = như Thoát. */
  onEditSaved?: () => void;
}

/**
 * Tab "Bảng phân ca": ma trận nhân viên × ngày với ca đã tính của từng ngày (cùng logic với bộ tính công).
 * Trạng thái nằm trên URL: `mode` (chế độ xem, nhớ thêm ở localStorage), `view` (week | 2weeks | month), `from` (ngày mốc), `le`, `ou`, `q`,
 * `page`, `size`, `sort`, `dir`.
 */
export const RosterTab: React.FC<Props> = ({
  params,
  updateParams,
  legalEntities,
  bulkOpen,
  onBulkClose,
  editing,
  onEditingChange,
  onEditDirtyChange,
  onEditSavingChange,
  onEditSaved,
}) => {
  // Rule 25 mục 4: chiều cao khung bảng đo theo chỗ còn lại của màn hình, không đoán hằng số.
  const viewportFit = useViewportFitHeight({ minHeight: 240 });
  const today = toIsoDate(new Date());
  const view = parseRosterView(params.get('view'));
  const anchor = normalizeRosterAnchor(params.get('from'), today);
  const range = useMemo(() => rosterRange(view, anchor), [view, anchor]);
  const legalEntityId = params.get('le') || undefined;
  const orgUnitId = params.get('ou') || undefined;
  const searchTerm = params.get('q') ?? '';
  const pageNumber = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const rawSize = Number(params.get('size'));
  const pageSize = (PAGE_SIZES as readonly number[]).includes(rawSize) ? rawSize : DEFAULT_PAGE_SIZE;
  const sort = readServerSort(params, ROSTER_SORT);
  // Chế độ: URL `mode=` → lựa chọn đã nhớ (đọc một lần, giữ trong state để đổi ngay cả khi URL không đổi) → Lịch tổng hợp.
  const [storedMode, setStoredMode] = useState<string | null>(() => resolveRosterMode(null, readStoredRosterMode));
  const mode = resolveRosterMode(params.get('mode'), () => storedMode);
  // Nhớ lựa chọn chỉ khi URL thật sự đổi (đang sửa trên lưới mà người dùng chọn "Tiếp tục sửa" thì giữ nguyên).
  const changeMode = (next: RosterMode) =>
    updateParams({ mode: next === 'overview' ? null : next }, () => {
      storeRosterMode(next);
      setStoredMode(next);
    });

  const query = useMemo<TaRosterQuery>(
    () => ({
      legalEntityId,
      orgUnitId,
      searchTerm: searchTerm.trim() || undefined,
      fromDate: range.from,
      toDate: range.to,
      sortBy: sort.sortBy as TaRosterQuery['sortBy'],
      sortOrder: sort.sortOrder,
      pageNumber,
      pageSize,
    }),
    [legalEntityId, orgUnitId, searchTerm, range.from, range.to, sort.sortBy, sort.sortOrder, pageNumber, pageSize]
  );
  const { data, isLoading, isFetching, isError, error, refetch, isPlaceholderData } = useTaRoster(query);

  // ---------------------------------------------------------------- Dòng tổng: cùng bộ lọc, KHÔNG phân trang / sắp xếp (đổi trang không gọi lại)
  const summaryQuery = useMemo<TaRosterSummaryQuery>(
    () => ({ legalEntityId, orgUnitId, searchTerm: searchTerm.trim() || undefined, fromDate: range.from, toDate: range.to }),
    [legalEntityId, orgUnitId, searchTerm, range.from, range.to]
  );
  const {
    data: summary,
    isError: summaryFailed,
    isFetching: summaryFetching,
    error: summaryError,
    isPlaceholderData: summaryPlaceholder,
    refetch: refetchSummary,
  } = useTaRosterSummary(summaryQuery);
  const summaryState = summaryFailed ? (isTaForbidden(summaryError) ? 'forbidden' : 'error') : summary === undefined ? 'loading' : 'ready';
  const [summaryCollapsed, setSummaryCollapsed] = useState(readRosterSummaryCollapsed);
  const toggleSummary = () => {
    storeRosterSummaryCollapsed(!summaryCollapsed);
    setSummaryCollapsed(!summaryCollapsed);
  };
  const rows = useMemo(() => data?.items ?? [], [data]);
  const columns = useMemo(() => buildRosterColumns(range, rows, today), [range, rows, today]);
  const legendShifts = useMemo(() => collectRosterShifts(rows), [rows]);
  // Trong lúc tải kỳ mới lưới còn hiện dữ liệu kỳ cũ → giữ luôn bố cục của kiểu xem cũ (không vẽ 7 ngày bằng cột kiểu tháng).
  const settledView = useRef(view);
  if (!isPlaceholderData) settledView.current = view;
  const gridView = isPlaceholderData ? settledView.current : view;

  // ---------------------------------------------------------------- Đơn của các nhân viên trên trang (roster tổng hợp)
  // Chỉ gọi khi trang đã ổn định (không gửi id trang cũ với kỳ mới). Gọi ở MỌI chế độ: ô của "Bảng phân ca" không vẽ đơn,
  // nhưng ngăn chi tiết ngày vẫn liệt kê đơn của ngày và cho Duyệt / Từ chối.
  const requestsQuery = useMemo<TaRosterRequestsQuery>(
    () => ({ employeeIds: rows.map((r) => r.employeeId), fromDate: range.from, toDate: range.to }),
    [rows, range.from, range.to]
  );
  const gridUsesRequests = mode !== 'shifts';
  const {
    data: requestList,
    isError: requestsFailed,
    isFetching: requestsFetching,
    isPlaceholderData: requestsPlaceholder,
    refetch: refetchRequests,
  } = useTaRosterRequests(requestsQuery, !isPlaceholderData);
  /** Đơn của trang chưa về (lần đầu) hoặc còn là danh sách của kỳ / trang trước. Làm mới nền cùng khoá thì dữ liệu vẫn đúng. */
  const requestsPending = rows.length > 0 && !requestsFailed && (requestsPlaceholder || requestList === undefined);
  /**
   * Ô vẽ đơn (mọi chế độ trừ "Bảng phân ca") đang tính trên đơn chưa về / cũ (nhất là "Giờ làm việc") → lưới mờ + vạch tải
   * + aria-busy như khi bảng đang tải. "Bảng phân ca" không bao giờ chờ đơn.
   */
  const requestsStale = gridUsesRequests && requestsPending;
  const gridStale = isPlaceholderData || requestsStale;
  const requestsByKey = useMemo(() => (requestList ? groupRosterRequests(requestList) : NO_REQUESTS_BY_KEY), [requestList]);
  const gridRequestsByKey = gridUsesRequests ? requestsByKey : NO_REQUESTS_BY_KEY;
  const requestsNotice =
    requestsFailed && mode !== 'shifts' ? (
      <span role="alert" className="inline-flex shrink-0 items-center gap-1 font-medium text-amber-700 dark:text-amber-300">
        Không tải được đơn nghỉ / OT của trang
        <Button variant="link" size="xs" className="px-1" onClick={() => refetchRequests()}>
          Thử lại
        </Button>
      </span>
    ) : null;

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
  const hasFilter = Boolean(legalEntityId || orgUnitId || activeSearch);
  const clearFilters = () => {
    pushedSearch.current = '';
    setSearchDraft('');
    updateParams({ le: null, ou: null, q: null, page: null });
  };

  // ---------------------------------------------------------------- Kỳ xem
  const containsToday = rosterRangeContains(range, today);
  const periodLabel = rosterPeriodLabel(view, range);
  const periodPhrase = rosterPeriodPhrase(view, range);
  /** Kỳ chứa hôm nay thì bỏ `from` khỏi URL (liên kết luôn mở đúng kỳ hiện tại). */
  const anchorParam = (nextView: RosterView, nextAnchor: string) =>
    rosterRangeContains(rosterRange(nextView, nextAnchor), today) ? null : nextAnchor;
  const goPeriod = (delta: number) => updateParams({ from: anchorParam(view, shiftRosterAnchor(view, anchor, delta)) });
  const changeView = (next: RosterView) =>
    updateParams({ view: next === 'week' ? null : next, from: containsToday ? null : anchorParam(next, range.from) });

  // Trang vượt quá tổng số trang (vd. đổi kỳ làm số nhân viên giảm) → về trang 1 thay vì hiện lưới trống.
  useEffect(() => {
    if (data && !isPlaceholderData && data.items.length === 0 && data.totalItems > 0 && pageNumber > 1) {
      updateParamsRef.current({ page: null });
    }
  }, [data, isPlaceholderData, pageNumber]);

  // ---------------------------------------------------------------- Ô đang mở ngăn chi tiết ngày & ngăn kéo đổi ca
  const [active, setActive] = useState<RosterActiveCell | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  useEffect(() => setActive(null), [query]);
  const handleCellClick = useCallback((employeeId: string, date: string) => {
    const current = activeRef.current;
    if (current && current.employeeId === employeeId && current.date === date) {
      setActive(null);
      return;
    }
    setActive({ employeeId, date });
  }, []);
  const closeDayDrawer = useCallback(() => setActive(null), []);

  // ---------------------------------------------------------------- Gán phép nhanh (spec §9: chế độ Nghỉ phép + quyền tạo đơn nghỉ)
  const canCreateLeave = useAuthStore((st) => st.hasPermission(TA_LEAVE_REQUEST_CREATE_PERMISSION));
  const assignEnabled = mode === 'leave' && canCreateLeave;
  const [assign, setAssign] = useState<{ row: TaRosterRow; fromDate: string; toDate: string } | null>(null);
  // Giữ ô vừa gán để nội dung ngăn không đổi (nhân viên khoá) trong lúc hiệu ứng đóng.
  const shownAssign = useRef(assign);
  if (assign) shownAssign.current = assign;
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const openAssign = useCallback((employeeId: string, fromDate: string, toDate: string) => {
    const target = rowsRef.current.find((r) => r.employeeId === employeeId);
    if (!target) return;
    setActive(null);
    setAssign({ row: target, fromDate, toDate });
  }, []);
  const assignFromDay = useCallback((row: TaRosterRow, day: TaRosterDay) => {
    const date = dateOnly(day.workDate);
    setActive(null);
    setAssign({ row, fromDate: date, toDate: date });
  }, []);
  const activeRow = useMemo(() => (active ? rows.find((r) => r.employeeId === active.employeeId) ?? null : null), [active, rows]);
  const activeDay = useMemo(
    () => (active && activeRow ? activeRow.days.find((d) => dateOnly(d.workDate) === active.date) ?? null : null),
    [active, activeRow]
  );
  // Đơn của ô đang mở: cùng bảng gom đơn mà lưới vẽ (duyệt xong tải lại → ngăn đọc dữ liệu mới).
  const activeRequests = useMemo(
    () => (active ? requestsByKey.get(rosterRequestKey(active.employeeId, active.date)) ?? NO_REQUESTS : NO_REQUESTS),
    [active, requestsByKey]
  );
  const activeRequestsState: RosterDayRequestsState = requestsFailed ? 'error' : requestsPending ? 'loading' : 'ready';

  const [cellInitial, setCellInitial] = useState<BulkOverrideInitial | null>(null);
  const openChangeShift = useCallback((row: TaRosterRow, day: TaRosterDay) => {
    const date = dateOnly(day.workDate);
    setActive(null);
    setCellInitial({ employeeIds: [row.employeeId], fromDate: date, toDate: date, legalEntityId: row.legalEntityId });
  }, []);
  const closeDrawer = () => {
    setCellInitial(null);
    onBulkClose();
  };

  const legalEntityOptions = useMemo(
    () => [{ value: ALL_SCOPES, label: 'Mọi pháp nhân' }, ...legalEntities.map((le) => ({ value: le.id, label: le.name }))],
    [legalEntities]
  );
  // "Làm mới": bảng, đơn của trang và dòng tổng cùng lúc (ứng dụng tắt tải lại khi quay lại cửa sổ).
  const queryClient = useQueryClient();
  const refreshAll = () => void invalidateRosterOverlay(queryClient);
  const refreshing = isFetching || requestsFetching || summaryFetching;
  const toolbarScroll = useHorizontalOverflow();

  const gridLabel = `Bảng phân ca ${periodPhrase}`;
  // Lưới sửa: đúng bộ lọc + kỳ đang xem (tối đa MAX_BULK_EMPLOYEES nhân viên). Đổi kỳ / bộ lọc (đã qua xác nhận) → nạp lại từ đầu.
  const editScope = useMemo(() => gridEntryScopeFromParams(params, today), [params, today]);
  const editScopeKey = JSON.stringify(editScope.filter);
  const editScopeNote =
    [legalEntityName && `Pháp nhân: ${legalEntityName}`, orgUnitId && `Đơn vị: ${orgUnitName ?? 'đã chọn'}`, activeSearch && `Từ khoá: ${activeSearch}`]
      .filter(Boolean)
      .join(' · ') || undefined;
  const sortChange = (next: { field: string; direction: 'asc' | 'desc' }) => updateParams(serverSortPatch(next, ROSTER_SORT));

  return (
    <div className="flex min-w-0 flex-col gap-2 short:gap-1.5">
      {/* Thanh công cụ — ĐÚNG MỘT hàng (Rule 25 mục 5): nhóm trái cuộn ngang khi hẹp, "Làm mới" ghim bên phải.
          Đang sửa trên lưới: ẩn — thanh công cụ của lưới sửa thay chỗ (không xếp 3 hàng trên lưới). */}
      {!editing && (
        <div
          role="toolbar"
          aria-label="Điều khiển bảng phân ca"
          className="flex h-11 min-w-0 items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-2.5 shadow-2xs short:h-10 dark:border-slate-800 dark:bg-slate-900"
        >
          {/* `relative`: dải mờ báo "còn nội dung" neo ở mép phải vùng cuộn */}
          <div className="relative flex min-w-0 flex-1">
            <div
              ref={toolbarScroll.ref}
              onScroll={toolbarScroll.update}
              className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-0.5 scrollbar-none"
              data-testid="ta-roster-toolbar-scroll"
            >
              {/* Chế độ xem đứng đầu: nút chọn từ 2xl, ô chọn (nhãn ngắn) dưới 2xl (một hàng toolbar — Rule 25 §5) */}
              <div className="shrink-0" title={`Chế độ xem: ${ROSTER_MODE_OPTIONS.find((o) => o.value === mode)?.label ?? ''}`}>
                <ChoiceButtons<RosterMode> ariaLabel={MODE_LABEL} size="sm" className="hidden 2xl:block" options={MODE_CHOICES} value={mode} onChange={changeMode} />
                <div className="w-28 2xl:hidden">
                  <CustomSelect
                    options={MODE_CHOICES}
                    value={mode}
                    onChange={(next) => changeMode(resolveRosterMode(next, () => null))}
                    isClearable={false}
                    size="sm"
                    ariaLabel={MODE_LABEL}
                  />
                </div>
              </div>
              <ChoiceButtons<RosterView> ariaLabel="Kiểu xem bảng phân ca" size="sm" className="shrink-0" options={ROSTER_VIEW_OPTIONS} value={view} onChange={changeView} />
              <div className="flex shrink-0 items-center gap-1">
                <Button variant="outline" size="sm" className="w-8 px-0" aria-label={`${PERIOD_NOUN[view]} trước`} title={`${PERIOD_NOUN[view]} trước`} onClick={() => goPeriod(-1)}>
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <span
                  className="min-w-[8.5rem] whitespace-nowrap text-center text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-100"
                  aria-live="polite"
                  data-testid="ta-roster-period"
                >
                  {periodLabel}
                </span>
                <Button variant="outline" size="sm" className="w-8 px-0" aria-label={`${PERIOD_NOUN[view]} sau`} title={`${PERIOD_NOUN[view]} sau`} onClick={() => goPeriod(1)}>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="px-2"
                  aria-label="Hôm nay"
                  title={containsToday ? 'Đang xem kỳ chứa hôm nay' : 'Về kỳ chứa hôm nay'}
                  disabled={containsToday}
                  onClick={() => updateParams({ from: null })}
                >
                  <CalendarCheck className="h-3.5 w-3.5 lg:mr-1" />
                  <span className="hidden lg:inline">Hôm nay</span>
                </Button>
              </div>
              {/* Tìm kiếm ngay sau kỳ xem: khi hẹp, phần bị cuộn khuất là pháp nhân / đơn vị (giá trị đang lọc vẫn hiện ở chip) */}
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
              <div className="w-36 shrink-0 xl:w-44">
                <CustomSelect
                  options={legalEntityOptions}
                  value={legalEntityId ?? ALL_SCOPES}
                  onChange={(next) => updateParams({ le: next && next !== ALL_SCOPES ? next : null, ou: null, page: null })}
                  isClearable={false}
                  searchable={legalEntities.length > 8}
                  size="sm"
                  ariaLabel="Lọc theo pháp nhân"
                  title="Lọc theo pháp nhân"
                />
              </div>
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
              {hasFilter && (
                <InlineFilterChips onClearAll={clearFilters} className="min-w-[96px]">
                  {legalEntityName && (
                    <FilterChip label={`Pháp nhân: ${legalEntityName}`} onRemove={() => updateParams({ le: null, ou: null, page: null })} />
                  )}
                  {orgUnitId && <FilterChip label={`Đơn vị: ${orgUnitName ?? 'đã chọn'}`} onRemove={() => updateParams({ ou: null, page: null })} />}
                  {activeSearch && <FilterChip label={`Từ khoá: ${activeSearch}`} onRemove={clearSearch} />}
                </InlineFilterChips>
              )}
            </div>
            {toolbarScroll.overflowRight && (
              <div
                aria-hidden
                data-testid="ta-roster-toolbar-fade"
                className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white to-transparent dark:from-slate-900"
              />
            )}
          </div>
          <div className="flex shrink-0 items-center border-l border-slate-100 pl-2 dark:border-slate-800">
            <Button
              variant="outline"
              size="sm"
              className="w-8 px-0"
              title="Làm mới bảng phân ca"
              aria-label="Làm mới bảng phân ca"
              onClick={refreshAll}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} data-testid="ta-roster-refresh-icon" />
            </Button>
          </div>
        </div>
      )}

      {editing ? (
        <RosterInlineEdit
          key={editScopeKey}
          scope={editScope}
          scopeNote={editScopeNote}
          onDirtyChange={onEditDirtyChange}
          onSavingChange={onEditSavingChange}
          onExit={() => onEditingChange(false)}
          onSaved={onEditSaved ?? (() => onEditingChange(false))}
        />
      ) : isError ? (
        <div className={STATE_CARD}>
          {isTaForbidden(error) ? <RosterForbidden error={error} /> : <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được bảng phân ca" />}
        </div>
      ) : !isLoading && rows.length === 0 ? (
        <EmptyState
          icon={<CalendarRange className="h-6 w-6" />}
          title={hasFilter ? 'Không có nhân viên khớp bộ lọc' : 'Không có nhân viên nào trong kỳ này'}
          description={
            hasFilter
              ? `Không tìm thấy nhân viên nào khớp bộ lọc trong ${periodPhrase}. Thử từ khoá khác hoặc bỏ bớt bộ lọc.`
              : `Chưa có nhân viên nào có quá trình công tác trong ${periodPhrase}.`
          }
          action={
            hasFilter ? (
              <Button size="sm" variant="outline" onClick={clearFilters}>
                Xoá bộ lọc
              </Button>
            ) : !containsToday ? (
              <Button size="sm" variant="outline" onClick={() => updateParams({ from: null })}>
                <CalendarCheck className="mr-1 h-3.5 w-3.5" /> Về kỳ hiện tại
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
          {/* Vạch báo đang tải lại (đổi trang / kỳ / bộ lọc) — luôn chiếm 2px nên không đẩy lưới */}
          <div className={cn('h-0.5 shrink-0', (isFetching && !isLoading) || requestsStale ? 'animate-pulse bg-primary/70' : 'bg-transparent')} aria-hidden />
          {isLoading ? (
            <div className="flex shrink-0 items-center gap-3 border-b border-slate-100 px-2.5 py-1 short:py-0.5 dark:border-slate-800">
              <Skeleton className="h-[18px] w-40" />
              <Skeleton className="h-[18px] w-56 max-w-[40%]" />
            </div>
          ) : (
            <RosterLegend
              shifts={legendShifts}
              mode={mode}
              compactLabels={view === 'month'}
              notice={requestsNotice}
              hint={assignEnabled ? 'Bấm ô trống hoặc kéo qua nhiều ngày để gán phép' : undefined}
            />
          )}
          <RosterGrid
            view={gridView}
            mode={mode}
            requestsByKey={gridRequestsByKey}
            columns={columns}
            rows={rows}
            today={today}
            loading={isLoading}
            stale={gridStale}
            active={active}
            onCellClick={handleCellClick}
            assignEnabled={assignEnabled}
            onAssign={openAssign}
            sort={sort}
            onSortChange={sortChange}
            ariaLabel={gridLabel}
            summary={summary}
            summaryState={summaryState}
            summaryStale={summaryPlaceholder}
            onSummaryRetry={() => refetchSummary()}
            summaryCollapsed={summaryCollapsed}
            onSummaryToggle={toggleSummary}
          />
          <div className="shrink-0">
            <ServerPagination
              page={pageNumber}
              pageSize={pageSize}
              totalItems={data?.totalItems ?? 0}
              pageSizeOptions={PAGE_SIZES}
              onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : null })}
              onPageSizeChange={(s) => updateParams({ size: s === DEFAULT_PAGE_SIZE ? null : String(s), page: null })}
              isFetching={isFetching}
              itemLabel="nhân viên"
            />
          </div>
        </section>
      )}

      <RosterDayDrawer
        row={activeRow}
        day={activeDay}
        requests={activeRequests}
        requestsState={activeRequestsState}
        onRequestsRetry={() => refetchRequests()}
        today={today}
        onClose={closeDayDrawer}
        onChangeShift={openChangeShift}
        onAssignLeave={assignEnabled ? assignFromDay : undefined}
      />
      <LeaveRequestFormDrawer
        scope="hr"
        quickAssign
        isOpen={Boolean(assign)}
        onClose={() => setAssign(null)}
        lockedEmployee={
          shownAssign.current
            ? { employeeId: shownAssign.current.row.employeeId, name: shownAssign.current.row.employeeName, code: shownAssign.current.row.employeeCode }
            : null
        }
        initialRange={shownAssign.current ? { fromDate: shownAssign.current.fromDate, toDate: shownAssign.current.toDate } : null}
        // Ô hiện phép ngay: tải lại bảng, đơn của trang và dòng tổng (khu vực đơn từ do hook lập đơn tự làm mới).
        onSaved={() => void invalidateRosterOverlay(queryClient)}
      />
      <BulkOverrideDrawer
        isOpen={bulkOpen || Boolean(cellInitial)}
        onClose={closeDrawer}
        legalEntities={legalEntities}
        defaultLegalEntityId={legalEntityId}
        initial={cellInitial}
      />
    </div>
  );
};
