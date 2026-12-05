import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Columns3, List as ListIcon, Route, Search, X } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { EmptyState } from '@/components/common/EmptyState';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { toastCrmError } from '../hooks';
import { formatMoneyVi } from '../opportunityHelpers';
import {
  appendColumnSlice,
  columnKey,
  customFieldCodesOf,
  emptyOpportunityConfig,
  formatCompactMoneyVi,
  isSameOpportunityConfig,
  opportunityFiltersToParams,
  opportunitySortParams,
  parseOpportunityViewConfig,
  pickBoardPipeline,
  pickDefaultView,
  resolveVisibleColumns,
  serializeViewConfig,
  sortSavedViews,
} from '../viewHelpers';
import {
  fetchBoardColumnSlice,
  useBoardPipelines,
  useOpportunityBoard,
  useOpportunityList,
  usePipelineListFields,
  useSavedViews,
  VIEW_KEYS,
} from '../viewHooks';
import { CRM_VIEW_WORKSPACES, type CrmBoardColumnDto, type CrmBoardDto, type CrmOpportunityRowDto, type CrmViewConfig, type OpportunityViewFilters, type SavedViewDto, type SavedViewType } from '../viewTypes';
import { CrmSavedViewsControl } from '../components/CrmSavedViewsControl';
import { OpportunityFilterPanel } from '../components/OpportunityFilterPanel';
import { OpportunityBoard } from '../components/OpportunityBoard';
import { OPPORTUNITY_PAGE_SIZE, OpportunityListView } from '../components/OpportunityListView';
import { useBoardStageMove } from '../components/useBoardStageMove';
import { CRM_TOUR_KEYS, CrmTourButton, useCrmAutoTour } from '../onboarding';

const WS = CRM_VIEW_WORKSPACES.opportunities;
const ALL = 'all';
const NO_VIEW = 'none';
const DEFAULT_LABEL = 'Tất cả cơ hội';

const rememberKey = (userId?: string | null) => `crm_opp_board_pipeline_${userId ?? 'anon'}`;
const readRemembered = (userId?: string | null): string | null => {
  try {
    return window.localStorage.getItem(rememberKey(userId));
  } catch {
    return null;
  }
};
const writeRemembered = (userId: string | null | undefined, pipelineId: string) => {
  try {
    window.localStorage.setItem(rememberKey(userId), pipelineId);
  } catch {
    /* bộ nhớ trình duyệt bị chặn — bỏ qua */
  }
};

const ViewTypeToggle: React.FC<{ value: SavedViewType; onChange: (v: SavedViewType) => void }> = ({ value, onChange }) => (
  <div role="radiogroup" aria-label="Kiểu hiển thị" className="inline-flex h-[26px] rounded-md border border-slate-200 dark:border-slate-700 p-0.5 shrink-0">
    {(
      [
        { v: 'Kanban' as const, label: 'Kanban', icon: Columns3 },
        { v: 'List' as const, label: 'Danh sách', icon: ListIcon },
      ] as const
    ).map(({ v, label, icon: Icon }) => (
      <button
        key={v}
        type="button"
        role="radio"
        aria-checked={value === v}
        title={label}
        onClick={() => onChange(v)}
        className={cn(
          'inline-flex items-center gap-1 px-2 rounded text-xs font-medium whitespace-nowrap transition-colors',
          value === v ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
        )}
      >
        <Icon className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">{label}</span>
      </button>
    ))}
  </div>
);

/** SCR-CRM-08 — Cơ hội: Kanban theo pipeline / List, saved views, bộ lọc (FEAT-26). Trạng thái lưu trên URL. */
export const OpportunityWorkspacePage: React.FC = () => {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const [params, setParams] = useSearchParams();
  const searchRef = useRef<HTMLInputElement>(null);

  const update = (patch: Record<string, string | null>, keepPage = false) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!keepPage && !('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  // ------------------------------------------------------------ pipeline
  const pipelinesQ = useBoardPipelines();
  const pipelines = useMemo(() => pipelinesQ.data ?? [], [pipelinesQ.data]);
  const pipelineParam = params.get('pipeline');
  const boardPipelineId = pickBoardPipeline(pipelines, pipelineParam && pipelineParam !== ALL ? pipelineParam : readRemembered(userId));
  const boardPipeline = pipelines.find((p) => p.id === boardPipelineId) ?? null;

  // ------------------------------------------------------------ saved views & cấu hình
  const viewParam = params.get('view');
  const cfgParam = params.get('cfg');
  const draftType = cfgParam ? parseOpportunityViewConfig(cfgParam).viewType : null;
  const preliminaryAll = pipelineParam === ALL && draftType !== 'Kanban';
  const contextId = preliminaryAll ? null : boardPipelineId;
  const viewsQ = useSavedViews(WS, contextId);
  const views = useMemo(() => sortSavedViews(viewsQ.data ?? []), [viewsQ.data]);
  const activeView = viewParam && viewParam !== NO_VIEW ? views.find((v) => v.id === viewParam) ?? null : null;
  // Mở link có ?view= khi danh sách view chưa về: chờ để không nháy sang cấu hình mặc định.
  const viewPending = Boolean(viewParam && viewParam !== NO_VIEW) && viewsQ.isLoading;
  const baseline = useMemo<CrmViewConfig<OpportunityViewFilters>>(
    () => (activeView ? parseOpportunityViewConfig(activeView.configJson, activeView.viewType) : emptyOpportunityConfig('Kanban')),
    [activeView]
  );
  const config = useMemo(() => (cfgParam ? parseOpportunityViewConfig(cfgParam, baseline.viewType) : baseline), [cfgParam, baseline]);
  const isDirty = Boolean(cfgParam) && !isSameOpportunityConfig(config, baseline);
  const mode = config.viewType;
  // List: "Tất cả pipeline" khi chọn rõ, hoặc khi người dùng không có pipeline board nào trong phạm vi.
  const listAll = mode === 'List' && (pipelineParam === ALL || (pipelinesQ.isSuccess && !boardPipelineId));

  // Lần đầu (không có view/cấu hình trên URL): mở view mặc định của người dùng nếu có.
  const initRef = useRef(Boolean(viewParam || cfgParam));
  useEffect(() => {
    if (initRef.current || !viewsQ.isSuccess) return;
    initRef.current = true;
    const def = pickDefaultView(views);
    if (def) update({ view: def.id, cfg: null, ...(def.contextId ? { pipeline: def.contextId } : {}) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewsQ.isSuccess, views]);

  const setConfig = (patch: Partial<CrmViewConfig<OpportunityViewFilters>>) => {
    const next = { ...config, ...patch };
    update({ cfg: isSameOpportunityConfig(next, baseline) ? null : serializeViewConfig(next) });
  };

  const applyView = (view: SavedViewDto | null) => {
    initRef.current = true;
    const patch: Record<string, string | null> = { view: view?.id ?? NO_VIEW, cfg: null };
    if (view?.contextId) patch.pipeline = view.contextId;
    update(patch);
  };

  const changePipeline = (id: string) => {
    if (!id) return;
    if (id !== ALL) writeRemembered(userId, id);
    update({ pipeline: id });
  };

  const changeMode = (v: SavedViewType) => {
    const patch: Record<string, string | null> = {};
    if (v === 'Kanban' && pipelineParam === ALL) patch.pipeline = boardPipelineId;
    const next = { ...config, viewType: v };
    patch.cfg = isSameOpportunityConfig(next, baseline) ? null : serializeViewConfig(next);
    update(patch);
  };

  // ------------------------------------------------------------ tìm kiếm
  const q = params.get('q') ?? '';
  const [searchText, setSearchText] = useState(q);
  useEffect(() => setSearchText(q), [q]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ------------------------------------------------------------ board
  const boardParams = useMemo(
    () => (mode === 'Kanban' && boardPipelineId ? opportunityFiltersToParams(config.filters, { mode: 'Kanban', pipelineId: boardPipelineId, searchTerm: q }) : null),
    [mode, boardPipelineId, config.filters, q]
  );
  const boardKey = VIEW_KEYS.board(boardParams ?? {});
  const boardQ = useOpportunityBoard(boardParams);
  const moveFlow = useBoardStageMove(boardKey);
  const [loadingMoreKey, setLoadingMoreKey] = useState<string | null>(null);
  const loadMore = async (col: CrmBoardColumnDto) => {
    if (!boardParams) return;
    setLoadingMoreKey(columnKey(col));
    try {
      const slice = await fetchBoardColumnSlice(boardParams, col.stageCode, col.cards.length);
      qc.setQueryData<CrmBoardDto>(boardKey, (b) => (b ? appendColumnSlice(b, col.stageCode, slice) : b));
    } catch (err) {
      toastCrmError(err, 'Không tải thêm được thẻ.');
    } finally {
      setLoadingMoreKey(null);
    }
  };

  // ------------------------------------------------------------ list
  const listPipelineId = listAll ? null : boardPipelineId;
  const visibleCols = resolveVisibleColumns(config.columns, listAll);
  const customCodes = listAll ? [] : customFieldCodesOf(visibleCols);
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const listParams = useMemo(
    () => ({
      ...opportunityFiltersToParams(config.filters, { mode: 'List', pipelineId: listPipelineId, searchTerm: q }),
      ...opportunitySortParams(config.sort),
      pageNumber: page,
      pageSize: OPPORTUNITY_PAGE_SIZE,
      ...(customCodes.length ? { customFieldCodes: customCodes.join(',') } : {}),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config.filters, config.sort, listPipelineId, q, page, customCodes.join(',')]
  );
  const listQ = useOpportunityList(listParams, mode === 'List' && (listAll || Boolean(listPipelineId)));
  const listFieldsQ = usePipelineListFields(mode === 'List' && !listAll ? listPipelineId : null);
  useCrmAutoTour(CRM_TOUR_KEYS.opportunitiesBoard, {
    ready: !viewPending && !pipelinesQ.isLoading && (mode === 'Kanban' ? !boardQ.isLoading : !listQ.isLoading),
  });

  const stageName = (code: string) => boardQ.data?.columns.find((c) => c.stageCode === code)?.stageName;
  const hasFilters = Object.keys(config.filters).length > 0 || Boolean(q);
  const clearFilters = () => {
    setSearchText('');
    const next = { ...config, filters: {} };
    update({ q: null, cfg: isSameOpportunityConfig(next, baseline) ? null : serializeViewConfig(next) });
  };
  const openCard = (r: CrmOpportunityRowDto) => navigate(`/crm/opportunities/${r.id}`, { state: { from: `/crm/opportunities?${params.toString()}` } });

  // ------------------------------------------------------------ hiển thị
  const pipelineOptions: SelectOption[] = [
    ...(mode === 'List' ? [{ value: ALL, label: 'Tất cả pipeline' }] : []),
    ...pipelines.map((p) => ({ value: p.id, label: p.name, sublabel: [p.code, p.scopeBusinessUnitName].filter(Boolean).join(' · ') })),
  ];
  const pipelineValue = listAll ? ALL : boardPipelineId;

  const toolbar = (
    <div data-tour="crm-opp-toolbar" className="flex items-center gap-1.5 flex-nowrap shrink-0">
      <form
        className="relative w-40 sm:w-52 xl:w-60 shrink-0"
        onSubmit={(e) => {
          e.preventDefault();
          update({ q: searchText.trim() || null });
        }}
      >
        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          ref={searchRef}
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          onBlur={() => searchText.trim() !== q && update({ q: searchText.trim() || null })}
          placeholder="Tìm mã, tên học sinh…"
          aria-label="Tìm cơ hội"
          className="w-full h-[26px] pl-8 pr-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:border-blue-600 dark:focus:border-sky-400 focus:ring-2 focus:ring-blue-500/20 outline-none"
        />
        {searchText && (
          <button
            type="button"
            aria-label="Xoá tìm kiếm"
            title="Xoá tìm kiếm"
            onClick={() => {
              setSearchText('');
              update({ q: null });
            }}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </form>
      <CrmSavedViewsControl
        workspaceKey={WS}
        views={views}
        isLoading={viewsQ.isLoading}
        activeView={activeView}
        isDirty={isDirty}
        configJson={serializeViewConfig(config)}
        viewType={mode}
        context={!listAll && boardPipeline ? { id: boardPipeline.id, label: boardPipeline.name } : null}
        defaultLabel={DEFAULT_LABEL}
        onApply={applyView}
        onRevert={() => update({ cfg: null })}
      />
      <OpportunityFilterPanel filters={config.filters} mode={mode} onChange={(filters) => setConfig({ filters })} stageName={stageName} />
    </div>
  );

  const board = boardQ.data;
  const headerMeta =
    mode === 'Kanban' && board ? (
      <span className="text-xs text-slate-500 tabular-nums truncate" aria-live="polite" title={`Tổng giá trị ${formatMoneyVi(board.totalValue)} · có trọng số ${formatMoneyVi(board.weightedValue)}`}>
        {board.totalCount.toLocaleString('vi-VN')} cơ hội · Σ {formatCompactMoneyVi(board.totalValue)} · ≈ {formatCompactMoneyVi(board.weightedValue)}
        {board.currentVersionNo ? ` · v${board.currentVersionNo}` : ''}
        {boardQ.isFetching && !boardQ.isLoading ? ' · đang cập nhật…' : ''}
      </span>
    ) : mode === 'List' && listQ.data ? (
      <span className="text-xs text-slate-500 tabular-nums" aria-live="polite">
        {listQ.data.totalItems.toLocaleString('vi-VN')} cơ hội{listQ.isFetching && !listQ.isLoading ? ' · đang cập nhật…' : ''}
      </span>
    ) : undefined;

  const actions = (
    <div className="flex items-center gap-1.5 min-w-0">
      <div data-tour="crm-opp-mode" className="flex items-center gap-1.5 min-w-0">
        {pipelines.length > 0 && (
          <CustomSelect
            ariaLabel="Chọn pipeline"
            size="sm"
            icon={<Route className="w-3.5 h-3.5" />}
            options={pipelineOptions}
            value={pipelineValue}
            onChange={changePipeline}
            searchable={pipelineOptions.length > 8}
            containerClassName="w-44 sm:w-60"
            title={mode === 'Kanban' ? 'Kanban hiển thị một pipeline (các pipeline có giai đoạn khác nhau)' : 'Pipeline'}
            align="right"
          />
        )}
        <ViewTypeToggle value={mode} onChange={changeMode} />
      </div>
      <CrmTourButton tourKey={CRM_TOUR_KEYS.opportunitiesBoard} size="sm" />
    </div>
  );

  const renderKanban = () => {
    if (pipelinesQ.isLoading) return <BlockSkeleton blocks={2} />;
    if (pipelinesQ.isError) return <QueryErrorState error={pipelinesQ.error} onRetry={() => pipelinesQ.refetch()} title="Không tải được danh sách pipeline" />;
    if (!boardPipelineId)
      return (
        <EmptyState
          icon={<Route className="w-6 h-6" />}
          title="Chưa có pipeline đang hoạt động"
          description="Không có pipeline đã xuất bản trong phạm vi của bạn. Bạn vẫn có thể xem danh sách cơ hội."
          action={{ label: 'Chuyển sang danh sách', onClick: () => changeMode('List') }}
        />
      );
    if (boardQ.isLoading) return <BlockSkeleton blocks={2} />;
    if (boardQ.isError || !board) return <QueryErrorState error={boardQ.error} onRetry={() => boardQ.refetch()} title="Không tải được Kanban" />;
    return (
      <>
        {board.totalCount === 0 && hasFilters && (
          <p className="text-xs text-slate-500">
            Không có cơ hội phù hợp bộ lọc.{' '}
            <button type="button" onClick={clearFilters} className="font-medium text-blue-700 dark:text-sky-300 hover:underline">
              Xoá bộ lọc
            </button>
          </p>
        )}
        <div data-tour="crm-opp-board">
          <OpportunityBoard board={board} pendingId={moveFlow.pendingId} loadingMoreKey={loadingMoreKey} onOpen={openCard} onMove={moveFlow.startMove} onLoadMore={(c) => void loadMore(c)} />
        </div>
        {moveFlow.dialogs}
      </>
    );
  };

  return (
    <PageContainer compact title="Cơ hội" breadcrumbs={[{ label: 'CRM' }, { label: 'Cơ hội' }]} headerMeta={headerMeta} actions={actions}>
      {viewPending ? (
        <BlockSkeleton blocks={2} />
      ) : mode === 'Kanban' ? (
        <>
          <div className="h-[30px] px-2 sm:px-3 flex items-center rounded-md border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 min-w-0 overflow-x-auto [scrollbar-width:none]">
            {toolbar}
          </div>
          {renderKanban()}
        </>
      ) : (
        <div data-tour="crm-opp-list">
          <OpportunityListView
            data={listQ.data}
            isLoading={listQ.isLoading || (!listAll && pipelinesQ.isLoading)}
            isFetching={listQ.isFetching}
            isError={listQ.isError}
            error={listQ.error}
            onRetry={() => listQ.refetch()}
            config={config}
            allPipelines={listAll}
            listFields={listFieldsQ.data ?? []}
            onConfigChange={setConfig}
            page={page}
            onPageChange={(p) => update({ page: String(p) }, true)}
            onOpen={openCard}
            toolbar={toolbar}
            hasFilters={hasFilters}
            onClearFilters={clearFilters}
          />
        </div>
      )}
    </PageContainer>
  );
};
