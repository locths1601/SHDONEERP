import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Copy, GitMerge, Plus, Search, SlidersHorizontal, UserPlus, X } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { Can } from '@/components/common/Can';
import { FilterChip } from '@/components/common/InlineFilterChips';
import { CustomSelect } from '@/components/common/CustomSelect';
import { Input } from '@/components/common/Input';
import { Switch } from '@/components/ui/switch';
import { FIELD_LABEL } from '@/lib/controlSize';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { DataGridGroupOption } from '@/components/common/datagrid/types';
import { cn } from '@/lib/utils';
import { useHasAnyPermission, useHasPermission } from '@/hooks/usePermission';
import { useCrmLeads, useCrmPrograms } from '../hooks';
import { formatDateTimeVi, getLeadStatusMeta, getPriorityMeta, LEAD_STATUS_META, LEAD_STATUS_ORDER } from '../crmHelpers';
import { CRM_PERMISSIONS, type CrmLeadListItemDto } from '../types';
import { CRM_VIEW_PERMISSIONS, CRM_VIEW_WORKSPACES, type SavedViewDto } from '../viewTypes';
import {
  buildLeadListQuery,
  isMergeSelectionValid,
  isSameLeadConfig,
  LEAD_GROUP_BYS,
  leadConfigFromParams,
  leadConfigToParamPatch,
  parseLeadViewConfig,
  pickDefaultView,
  serializeViewConfig,
  sortSavedViews,
} from '../viewHelpers';
import { useSavedViews } from '../viewHooks';
import { BranchSelect, BusinessUnitSelect, LeadStatusBadge, PriorityBadge, ProgramSelect } from '../components/CrmUi';
import { LeadCreateDrawer } from '../components/LeadCreateDrawer';
import { LeadMergeDialog } from '../components/LeadMergeDialog';
import { CrmSavedViewsControl } from '../components/CrmSavedViewsControl';
import { LeadSlaChip, ReinteractedBadge } from '../components/SlaUi';
import { useNowTick } from '../slaHooks';
import { slaSortKey } from '../slaHelpers';
import { CRM_TOUR_KEYS, CrmTourButton, useCrmAutoTour } from '../onboarding';

const SCOPES = [
  { value: '', label: 'Tất cả' },
  { value: 'mine', label: 'Của tôi' },
  { value: 'team', label: 'Nhóm tôi' },
  { value: 'unassigned', label: 'Chưa giao' },
];

const STATUS_OPTIONS = LEAD_STATUS_ORDER.map((s) => ({ value: s, label: LEAD_STATUS_META[s].label }));
const PRIORITY_OPTIONS = [
  { value: 'Hot', label: 'Nóng' },
  { value: 'Warm', label: 'Ấm' },
  { value: 'Cold', label: 'Lạnh' },
];
const SLA_OPTIONS = [
  { value: 'Running', label: 'Đang chạy SLA' },
  { value: 'Breached', label: 'Quá hạn SLA' },
];
const SLA_LABELS: Record<string, string> = { Running: 'Đang chạy', Breached: 'Quá hạn' };
const WS = CRM_VIEW_WORKSPACES.leads;
const NO_VIEW = 'none';

/** Lọc phụ (bật/tắt) trong popover. */
const ToggleRow: React.FC<{ label: string; checked: boolean; onChange: (v: boolean) => void }> = ({ label, checked, onChange }) => (
  <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
    <span className="text-[13px] text-slate-800 dark:text-slate-100">{label}</span>
    <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
  </label>
);

const GROUP_OPTIONS: DataGridGroupOption[] = [
  { key: 'status', label: 'Trạng thái', getGroupKey: (r: CrmLeadListItemDto) => r.status, getGroupLabel: (r: CrmLeadListItemDto) => getLeadStatusMeta(r.status).label },
  { key: 'owner', label: 'Người phụ trách', getGroupKey: (r: CrmLeadListItemDto) => r.assignedToUserId ?? 'none', getGroupLabel: (r: CrmLeadListItemDto) => r.assignedToName ?? 'Chưa giao' },
  { key: 'program', label: 'Chương trình', getGroupKey: (r: CrmLeadListItemDto) => r.programId ?? 'none', getGroupLabel: (r: CrmLeadListItemDto) => r.programName ?? 'Chưa chọn chương trình' },
  { key: 'branch', label: 'Cơ sở', getGroupKey: (r: CrmLeadListItemDto) => r.scopeBranchId ?? 'none', getGroupLabel: (r: CrmLeadListItemDto) => r.scopeBranchName ?? 'Không gắn cơ sở' },
];

/** Danh sách lead — bộ lọc, sắp xếp, trang lưu trên URL để Chi tiết → Quay lại giữ nguyên (Rule 25 mục 2). */
export const LeadListPage: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const canSeeAll = useHasAnyPermission(CRM_PERMISSIONS.leadView);
  const searchRef = useRef<HTMLInputElement>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const canMerge = useHasPermission(CRM_VIEW_PERMISSIONS.leadMerge);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [mergeOpen, setMergeOpen] = useState(false);

  const filters = {
    q: params.get('q'),
    status: params.get('status'),
    programId: params.get('programId'),
    // Người chỉ có crm.lead.own mặc định xem "Của tôi".
    scope: params.get('scope') ?? (canSeeAll ? '' : 'mine'),
    businessUnitId: params.get('bu'),
    branchId: params.get('branch'),
    sortBy: params.get('sortBy'),
    sortOrder: params.get('sortOrder'),
    page: params.get('page'),
    size: params.get('size'),
    priority: params.get('priority'),
    created: params.get('created'),
    dup: params.get('dup'),
    open: params.get('open'),
    sla: params.get('sla'),
    reint: params.get('reint'),
  };
  const query = useMemo(() => buildLeadListQuery(filters), [params.toString(), canSeeAll]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, isLoading, isError, error, refetch, isFetching } = useCrmLeads(query);
  const { data: programs = [] } = useCrmPrograms();
  const [searchText, setSearchText] = useState(filters.q ?? '');
  // Đếm ngược SLA trên lưới (giờ đồng hồ) — vẽ lại mỗi 30 giây.
  const now = useNowTick(30_000);
  useCrmAutoTour(CRM_TOUR_KEYS.leadsList, { ready: !isLoading });

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  // ------------------------------------------------------------ saved views (CRM_LEADS)
  const viewsQ = useSavedViews(WS);
  const views = useMemo(() => sortSavedViews(viewsQ.data ?? []), [viewsQ.data]);
  const viewParam = params.get('view');
  const activeView = viewParam && viewParam !== NO_VIEW ? views.find((v) => v.id === viewParam) ?? null : null;
  const currentConfig = leadConfigFromParams(params, canSeeAll);
  // So sánh qua URL để áp cùng quy tắc mặc định phạm vi ("Của tôi" với người chỉ có crm.lead.own).
  const viewToConfig = (v: SavedViewDto) => {
    const sp = new URLSearchParams();
    Object.entries(leadConfigToParamPatch(parseLeadViewConfig(v.configJson))).forEach(([k, val]) => val && sp.set(k, val));
    return leadConfigFromParams(sp, canSeeAll);
  };
  const isViewDirty = activeView ? !isSameLeadConfig(currentConfig, viewToConfig(activeView)) : false;
  // Lần đầu vào (URL chưa có view / bộ lọc): mở view mặc định nếu người dùng đã đặt.
  const initRef = useRef(Array.from(params.keys()).length > 0);
  const applyView = (v: SavedViewDto | null) => {
    initRef.current = true;
    const patch = v
      ? leadConfigToParamPatch(parseLeadViewConfig(v.configJson))
      : { status: null, programId: null, scope: null, bu: null, branch: null, priority: null, created: null, dup: null, open: null, sla: null, reint: null, sortBy: null, sortOrder: null, group: null, page: null };
    setSearchText('');
    update({ ...patch, q: null, view: v?.id ?? NO_VIEW });
  };
  useEffect(() => {
    if (initRef.current || !viewsQ.isSuccess) return;
    initRef.current = true;
    const def = pickDefaultView(views);
    if (def) applyView(def);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewsQ.isSuccess, views]);

  // Bộ lọc / trang đổi → bỏ chọn dòng.
  useEffect(() => setSelected(new Set()), [params.toString()]); // eslint-disable-line react-hooks/exhaustive-deps

  // Phím tắt: / = tìm kiếm.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || createOpen) return;
      if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [createOpen]);

  const programName = (id: string | null) => programs.find((p) => p.id === id)?.name ?? 'Chương trình';
  const chips = [
    ...(filters.status ? [{ key: 'status', label: `Trạng thái: ${getLeadStatusMeta(filters.status).label}`, clear: () => update({ status: null }) }] : []),
    ...(filters.programId ? [{ key: 'program', label: programName(filters.programId), clear: () => update({ programId: null }) }] : []),
    ...(filters.businessUnitId ? [{ key: 'bu', label: 'Lọc theo đơn vị', clear: () => update({ bu: null, branch: null }) }] : []),
    ...(filters.branchId ? [{ key: 'branch', label: 'Lọc theo cơ sở', clear: () => update({ branch: null }) }] : []),
    ...(query.priorityTier ? [{ key: 'priority', label: `Ưu tiên: ${getPriorityMeta(query.priorityTier).label}`, clear: () => update({ priority: null }) }] : []),
    ...(query.createdWithinDays ? [{ key: 'created', label: `Tạo trong ${query.createdWithinDays} ngày`, clear: () => update({ created: null }) }] : []),
    ...(query.possibleDuplicateOnly ? [{ key: 'dup', label: 'Nghi trùng', clear: () => update({ dup: null }) }] : []),
    ...(query.openOnly ? [{ key: 'open', label: 'Đang mở', clear: () => update({ open: null }) }] : []),
    ...(query.slaState ? [{ key: 'sla', label: `SLA: ${SLA_LABELS[query.slaState]}`, clear: () => update({ sla: null }) }] : []),
    ...(query.reinteractedOnly ? [{ key: 'reint', label: 'Mới tương tác lại', clear: () => update({ reint: null }) }] : []),
  ];
  const [createdText, setCreatedText] = useState(filters.created ?? '');
  useEffect(() => setCreatedText(filters.created ?? ''), [filters.created]);
  const commitCreated = () => {
    const n = Number.parseInt(createdText, 10);
    const v = Number.isFinite(n) && n > 0 ? String(Math.min(n, 3650)) : null;
    if (v !== (filters.created ?? null)) update({ created: v });
  };
  const hasFilters = chips.length > 0 || Boolean(filters.q) || Boolean(filters.scope);
  const clearAll = () => {
    setSearchText('');
    update({ q: null, status: null, programId: null, bu: null, branch: null, priority: null, created: null, dup: null, open: null, sla: null, reint: null, scope: canSeeAll ? null : 'mine' });
  };

  const columns: Column<CrmLeadListItemDto>[] = [
    {
      key: 'LeadCode',
      header: 'Lead',
      stickyLeft: true,
      minWidth: '240px',
      sortable: true,
      accessorFn: (r) => `${r.leadCode} ${r.fullName}`,
      render: (r) => (
        <div className="min-w-0 leading-tight py-0.5">
          <div className="text-[13px] font-medium text-slate-800 dark:text-slate-100 truncate" title={r.fullName}>
            {r.fullName}
          </div>
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] text-slate-500 tabular-nums">{r.leadCode}</span>
            <ReinteractedBadge at={r.reinteractedAtUtc} />
          </div>
        </div>
      ),
    },
    {
      key: 'Phone',
      header: 'Điện thoại',
      width: '140px',
      sortable: false,
      accessorFn: (r) => r.phone ?? '',
      render: (r) => (
        <span className={cn('tabular-nums text-[13px]', r.isPhoneMasked && 'text-slate-500')} title={r.isPhoneMasked ? 'Số đã được che — chỉ người phụ trách hoặc người có quyền xem PII thấy đầy đủ' : undefined}>
          {r.phone || '—'}
        </span>
      ),
    },
    {
      key: 'Status',
      header: 'Trạng thái',
      width: '150px',
      sortable: false,
      accessorFn: (r) => getLeadStatusMeta(r.status).label,
      filterType: 'enum',
      filterOptions: STATUS_OPTIONS.map((o) => ({ value: o.label, label: o.label })),
      render: (r) => <LeadStatusBadge status={r.status} />,
    },
    {
      key: 'SlaDeadline',
      header: 'SLA',
      headerTourId: 'crm-leads-sla-col',
      width: '130px',
      sortable: true,
      // Giá trị sắp xếp / sao chép = hạn "yyyy-MM-dd HH:mm" (lưới sắp xếp lại trang hiện tại theo giá trị này, khớp thứ tự backend khi tăng dần).
      accessorFn: (r) => slaSortKey(r),
      render: (r) => <LeadSlaChip row={r} now={now} />,
    },
    {
      key: 'PriorityTier',
      header: 'Ưu tiên',
      width: '100px',
      sortable: false,
      accessorFn: (r) => getPriorityMeta(r.priorityTier).label,
      render: (r) => <PriorityBadge tier={r.priorityTier} />,
    },
    {
      key: 'PossibleDuplicateCount',
      header: 'Nghi trùng',
      width: '130px',
      sortable: false,
      filterType: 'number',
      accessorFn: (r) => r.possibleDuplicateCount ?? 0,
      render: (r) =>
        (r.possibleDuplicateCount ?? 0) > 0 ? (
          <span
            title="Số lead nghi trùng còn liên kết — mở lead để xử lý hoặc chọn 2–3 lead để hợp nhất"
            className="inline-flex items-center gap-1 h-5 px-1.5 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] font-semibold text-amber-800 dark:text-amber-200 whitespace-nowrap tabular-nums"
          >
            <Copy className="w-3 h-3" /> Nghi trùng ({r.possibleDuplicateCount})
          </span>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      key: 'Program',
      header: 'Chương trình',
      minWidth: '180px',
      sortable: false,
      accessorFn: (r) => r.programName ?? r.targetProgram ?? '',
      render: (r) =>
        r.programName ? (
          <div className="min-w-0 leading-tight">
            <div className="text-[13px] truncate" title={r.programName}>
              {r.programName}
            </div>
            <div className="text-[11px] text-slate-500">{r.programCode}</div>
          </div>
        ) : r.targetProgram ? (
          <span className="text-[13px] italic text-slate-500 truncate" title="Nhu cầu tự do — chưa chọn chương trình">
            {r.targetProgram}
          </span>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      key: 'AssignedToName',
      header: 'Người phụ trách',
      width: '170px',
      sortable: false,
      accessorFn: (r) => r.assignedToName ?? 'Chưa giao',
      render: (r) =>
        r.assignedToName ? (
          <span className="text-[13px] truncate" title={r.assignedToName}>
            {r.assignedToName}
          </span>
        ) : (
          <span className="text-[12px] text-amber-600 dark:text-amber-400 font-medium">Chưa giao</span>
        ),
    },
    {
      key: 'Scope',
      header: 'Đơn vị / cơ sở',
      minWidth: '170px',
      sortable: false,
      accessorFn: (r) => [r.scopeBusinessUnitName, r.scopeBranchName].filter(Boolean).join(' · '),
      render: (r) => (
        <div className="min-w-0 leading-tight">
          <div className="text-[13px] truncate">{r.scopeBusinessUnitName ?? '—'}</div>
          {r.scopeBranchName && <div className="text-[11px] text-slate-500 truncate">{r.scopeBranchName}</div>}
        </div>
      ),
    },
    {
      key: 'TouchpointCount',
      header: 'Điểm chạm',
      width: '96px',
      align: 'right',
      sortable: false,
      accessorFn: (r) => r.touchpointCount,
      render: (r) => <span className="tabular-nums">{r.touchpointCount}</span>,
    },
    {
      key: 'LastInteractedAt',
      header: 'Tương tác gần nhất',
      width: '150px',
      sortable: true,
      accessorFn: (r) => formatDateTimeVi(r.lastInteractedAtUtc, ''),
      render: (r) => <span className="tabular-nums text-[13px]">{formatDateTimeVi(r.lastInteractedAtUtc)}</span>,
    },
    {
      key: 'CreatedAt',
      header: 'Ngày tạo',
      width: '150px',
      sortable: true,
      accessorFn: (r) => formatDateTimeVi(r.createdAtUtc, ''),
      render: (r) => <span className="tabular-nums text-[13px]">{formatDateTimeVi(r.createdAtUtc)}</span>,
    },
  ];

  const sortBy = query.sortBy ?? 'CreatedAt';
  const sortOrder = query.sortOrder ?? 'desc';

  const toolbar = (
    <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
      <form
        data-tour="crm-leads-search-filter"
        className="relative w-44 sm:w-56 xl:w-64 shrink-0"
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
          onBlur={() => searchText.trim() !== (filters.q ?? '') && update({ q: searchText.trim() || null })}
          placeholder="Tìm mã, tên, SĐT, email…"
          aria-label="Tìm lead"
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
      <div data-tour="crm-leads-views" className="shrink-0">
        <CrmSavedViewsControl
          workspaceKey={WS}
          views={views}
          isLoading={viewsQ.isLoading}
          activeView={activeView}
          isDirty={isViewDirty}
          configJson={serializeViewConfig(currentConfig)}
          viewType="List"
          defaultLabel="Tất cả lead"
          onApply={applyView}
          onRevert={() => activeView && applyView(activeView)}
        />
      </div>
      <div role="radiogroup" aria-label="Phạm vi lead" className="inline-flex h-[26px] rounded-md border border-slate-200 dark:border-slate-700 p-0.5 shrink-0">
        {SCOPES.filter((s) => canSeeAll || s.value !== '').map((s) => {
          const active = (filters.scope ?? '') === s.value;
          return (
            <button
              key={s.value || 'all'}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => update({ scope: s.value || null })}
              className={cn(
                'px-2.5 rounded text-xs font-medium whitespace-nowrap transition-colors',
                active ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              )}
            >
              {s.label}
            </button>
          );
        })}
      </div>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Bộ lọc"
            title="Bộ lọc"
            className={cn(
              'shrink-0 inline-flex items-center gap-1.5 h-[25px] px-2.5 rounded-md border text-xs font-medium',
              chips.length
                ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400'
            )}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Bộ lọc</span>
            {chips.length > 0 && <span className="min-w-[16px] h-4 px-1 inline-flex items-center justify-center rounded-full bg-blue-600 text-white text-[10px]">{chips.length}</span>}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" sideOffset={6} className="w-[min(92vw,360px)] max-h-[min(var(--radix-popover-content-available-height,80dvh),640px)] overflow-y-auto p-4 space-y-3 short:space-y-2">
          <CustomSelect label="Trạng thái" options={STATUS_OPTIONS} value={filters.status} onChange={(v) => update({ status: v || null })} isClearable placeholder="Mọi trạng thái" modal={false} />
          <ProgramSelect activeOnly={false} value={filters.programId} onChange={(v) => update({ programId: v || null })} placeholder="Mọi chương trình" />
          <BusinessUnitSelect value={filters.businessUnitId} onChange={(v) => update({ bu: v || null, branch: null })} isClearable placeholder="Mọi đơn vị" />
          <BranchSelect businessUnitId={filters.businessUnitId} value={filters.branchId} onChange={(v) => update({ branch: v || null })} placeholder="Mọi cơ sở" />
          <CustomSelect label="Ưu tiên" options={PRIORITY_OPTIONS} value={query.priorityTier ?? null} onChange={(v) => update({ priority: v || null })} isClearable placeholder="Mọi mức" modal={false} />
          <div>
            <label className={FIELD_LABEL} htmlFor="lead-filter-created">
              Tạo trong N ngày
            </label>
            <Input
              id="lead-filter-created"
              controlSize="sm"
              type="number"
              inputMode="numeric"
              min={1}
              max={3650}
              suffix="ngày"
              placeholder="Vd. 7"
              value={createdText}
              onChange={(e) => setCreatedText(e.target.value)}
              onBlur={commitCreated}
              onWheel={(e) => (e.target as HTMLInputElement).blur()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitCreated();
                }
              }}
            />
          </div>
          <ToggleRow label="Chỉ lead đang mở" checked={Boolean(query.openOnly)} onChange={(v) => update({ open: v ? '1' : null })} />
          <ToggleRow label="Chỉ lead nghi trùng" checked={Boolean(query.possibleDuplicateOnly)} onChange={(v) => update({ dup: v ? '1' : null })} />
          <CustomSelect label="SLA phản hồi" options={SLA_OPTIONS} value={query.slaState ?? null} onChange={(v) => update({ sla: v || null })} isClearable placeholder="Mọi trạng thái SLA" modal={false} />
          <ToggleRow label="Chỉ lead mới tương tác lại" checked={Boolean(query.reinteractedOnly)} onChange={(v) => update({ reint: v ? '1' : null })} />
          {hasFilters && (
            <button type="button" onClick={clearAll} className="text-xs font-medium text-rose-600 hover:underline">
              Xoá tất cả bộ lọc
            </button>
          )}
        </PopoverContent>
      </Popover>
      {chips.length > 0 && (
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto [scrollbar-width:none]">
          <div className="relative flex items-center gap-1 w-max">
            {chips.map((c) => (
              <FilterChip key={c.key} label={c.label} onRemove={c.clear} />
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const mergeValid = isMergeSelectionValid(selected.size);
  const selectionTools =
    selected.size > 0 ? (
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">Đã chọn {selected.size}</span>
        {canMerge && (
          <button
            type="button"
            onClick={() => setMergeOpen(true)}
            disabled={!mergeValid}
            title={mergeValid ? 'Hợp nhất các lead đã chọn' : 'Chọn 2–3 lead để hợp nhất'}
            className="inline-flex items-center gap-1 h-[23px] px-2 rounded-md bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <GitMerge className="w-3.5 h-3.5" /> Hợp nhất
          </button>
        )}
        <button
          type="button"
          onClick={() => setSelected(new Set())}
          aria-label="Bỏ chọn"
          title="Bỏ chọn"
          className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    ) : undefined;

  return (
    <PageContainer
      compact
      title="Lead"
      breadcrumbs={[{ label: 'CRM' }, { label: 'Lead' }]}
      headerMeta={
        data ? (
          <span className="text-xs text-slate-500 tabular-nums" aria-live="polite">
            {data.totalItems.toLocaleString('vi-VN')} lead{isFetching && !isLoading ? ' · đang cập nhật…' : ''}
          </span>
        ) : undefined
      }
      actions={
        <div className="flex items-center gap-1.5">
          <CrmTourButton tourKey={CRM_TOUR_KEYS.leadsList} size="md" />
          <Can permission={CRM_PERMISSIONS.leadCreate}>
            <Button icon={Plus} data-tour="crm-leads-create" onClick={() => setCreateOpen(true)} title="Tạo lead">
              <span className="hidden sm:inline">Tạo lead</span>
            </Button>
          </Can>
        </div>
      }
    >
      <DataGrid<CrmLeadListItemDto>
        gridStorageKey="crm_leads_list"
        columns={columns}
        data={data?.items ?? []}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được danh sách lead"
        page={data?.page ?? query.pageNumber}
        pageSize={query.pageSize}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages ?? 0}
        onPageChange={(p) => update({ page: String(p) })}
        onPageSizeChange={(s) => update({ size: String(s) })}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSort={(k) => update({ sortBy: k, sortOrder: sortBy === k && sortOrder === 'desc' ? 'asc' : 'desc' })}
        onRowClick={(r) => navigate(`/crm/leads/${r.id}`, { state: { from: `/crm/leads?${params.toString()}` } })}
        groupOptions={GROUP_OPTIONS}
        groupBy={params.get('group') ?? 'none'}
        onGroupByChange={(g) => update({ group: (LEAD_GROUP_BYS as readonly string[]).includes(g) ? g : null, page: params.get('page') })}
        enableSelection
        selectedKeys={selected}
        onToggleSelect={(k) =>
          setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(k)) next.delete(k);
            else next.add(k);
            return next;
          })
        }
        onToggleSelectAllPage={(checked) => setSelected(checked ? new Set((data?.items ?? []).map((r) => r.id)) : new Set())}
        toolbarExtraRight={selectionTools}
        toolbarExtraLeft={toolbar}
        emptyIcon={<UserPlus className="w-6 h-6" />}
        emptyTitle={hasFilters ? 'Không có lead phù hợp bộ lọc' : 'Chưa có lead nào'}
        emptyDescription={
          hasFilters
            ? 'Thử bỏ bớt bộ lọc hoặc chọn phạm vi "Tất cả".'
            : 'Lead từ form website sẽ tự xuất hiện ở đây. Bạn cũng có thể tạo lead thủ công khi khách gọi điện hoặc đến văn phòng.'
        }
        emptyAction={
          hasFilters ? (
            <Button size="sm" variant="outline" onClick={clearAll}>
              Xoá bộ lọc
            </Button>
          ) : (
            <Can permission={CRM_PERMISSIONS.leadCreate}>
              <Button size="sm" icon={Plus} onClick={() => setCreateOpen(true)}>
                Tạo lead
              </Button>
            </Can>
          )
        }
      />
      {mergeOpen && isMergeSelectionValid(selected.size) && (
        <LeadMergeDialog
          isOpen
          leadIds={Array.from(selected)}
          onClose={() => setMergeOpen(false)}
          onMerged={() => {
            setMergeOpen(false);
            setSelected(new Set());
            void refetch();
          }}
        />
      )}
      <LeadCreateDrawer isOpen={createOpen} onClose={() => setCreateOpen(false)} onCreated={(id) => navigate(`/crm/leads/${id}`)} />
    </PageContainer>
  );
};
