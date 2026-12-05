import React, { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Download, FileSpreadsheet, GitBranch, List, Upload, Users, X } from 'lucide-react';
import { Button, Can, OrgUnitTreeSelect, SearchInput, Tabs } from '@/components/common';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { cn } from '@/lib/utils';
import { hrActionBulkService, type BulkHrActionRowInput, type BulkMode, type OrgRestructureCandidate } from '../../api';
import { BulkCandidateGrid } from '../BulkActionGrids';
import { MAX_BULK_ROWS, type PersonSeed } from './bulkModel';

export type PeopleTab = 'list' | 'org' | 'excel';

export const seedFromCandidate = (c: OrgRestructureCandidate): PersonSeed => ({
  id: c.employeeId,
  code: c.employeeCode,
  name: c.employeeName,
  orgUnitId: c.orgUnitId,
  orgUnitName: c.orgUnitName,
  positionName: c.positionName,
  gradeName: c.gradeName,
  managerName: c.managerName,
  baseSalary: c.baseSalary,
});

/** Nhân sự đang hiệu lực theo phạm vi (pháp nhân / đơn vị gồm đơn vị con). Khoá trống = toàn bộ (dùng chung cache). */
export function useBulkCandidates(scope: { legalEntityId: string; orgUnitId: string }, enabled: boolean) {
  return useQuery<OrgRestructureCandidate[]>({
    queryKey: ['hrm', 'bulk-candidates', scope.legalEntityId, scope.orgUnitId],
    queryFn: () =>
      hrActionBulkService.orgCandidates({
        sourceOrgUnitIds: scope.orgUnitId ? [scope.orgUnitId] : [],
        legalEntityId: scope.legalEntityId || undefined,
      }),
    enabled,
    staleTime: 20_000,
  });
}

function normText(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export interface PeopleFilters {
  legalEntityId: string;
  orgUnitId: string;
  search: string;
  hidePending: boolean;
}
export const EMPTY_PEOPLE_FILTERS: PeopleFilters = { legalEntityId: '', orgUnitId: '', search: '', hidePending: false };

interface Props {
  isOpen: boolean;
  tab: PeopleTab;
  onTabChange: (t: PeopleTab) => void;
  filters: PeopleFilters;
  onFiltersChange: (f: PeopleFilters) => void;
  rows: BulkHrActionRowInput[];
  people: Record<string, PersonSeed>;
  /** Đổi danh sách người đã chọn (+ hồ sơ của người mới thêm, + nguồn). */
  onRowsChange: (rows: BulkHrActionRowInput[], seeds: PersonSeed[], source?: { mode: BulkMode; sourceOrgUnitId?: string }) => void;
  canViewSalary: boolean;
  rowsError?: string;
  excel: {
    canImport: boolean;
    importing: boolean;
    errors: string[];
    lastImportedCount: number | null;
    onDownloadTemplate: () => void;
    downloading: boolean;
    onImport: (file: File) => void;
  };
}

/** Bước 2 — Chọn đối tượng: Từ danh sách / Theo đơn vị (tái cơ cấu) / Nhập Excel; thanh "Đã chọn N người" luôn hiện. */
export const StepPeople: React.FC<Props> = ({
  isOpen,
  tab,
  onTabChange,
  filters,
  onFiltersChange,
  rows,
  people,
  onRowsChange,
  canViewSalary,
  rowsError,
  excel,
}) => {
  const [orgUnitId, setOrgUnitId] = useState('');
  const scope = tab === 'org' ? { legalEntityId: '', orgUnitId } : { legalEntityId: filters.legalEntityId, orgUnitId: filters.orgUnitId };
  const candQ = useBulkCandidates(scope, isOpen && tab !== 'excel' && (tab !== 'org' || Boolean(orgUnitId)));
  const all = useMemo(() => candQ.data ?? [], [candQ.data]);

  /** Người đã chọn khi vào bước (vd. tick từ trang danh sách) đưa lên đầu — cố định, không nhảy khi tick thêm. */
  const [pinned] = useState(() => new Set(rows.map((r) => r.employeeId)));
  const visible = useMemo(() => {
    if (tab === 'org') return orgUnitId ? all : [];
    const q = normText(filters.search);
    const list = all.filter((c) => {
      if (filters.hidePending && c.hasPendingAction) return false;
      if (q && !normText(`${c.employeeCode} ${c.employeeName} ${c.orgUnitName ?? ''} ${c.positionName ?? ''} ${c.gradeName ?? ''}`).includes(q))
        return false;
      return true;
    });
    return pinned.size ? [...list].sort((a, b) => Number(pinned.has(b.employeeId)) - Number(pinned.has(a.employeeId))) : list;
  }, [all, tab, orgUnitId, filters.search, filters.hidePending, pinned]);

  const selected = useMemo(() => new Set(rows.map((r) => r.employeeId)), [rows]);
  const activeCount = rows.filter((r) => !r.excluded).length;
  const selectedVisibleIds = useMemo(() => visible.filter((c) => selected.has(c.employeeId)).map((c) => c.employeeId), [visible, selected]);
  const byId = useMemo(() => new Map(all.map((c) => [c.employeeId, c])), [all]);
  const sourceFor = (): { mode: BulkMode; sourceOrgUnitId?: string } | undefined =>
    tab === 'org' ? { mode: 'OrgRestructuring', sourceOrgUnitId: orgUnitId } : { mode: 'BulkSelection' };

  /** Lưới chỉ biết các dòng đang hiện: giữ nguyên người đã chọn nằm ngoài bộ lọc. */
  const handleGridSelection = (nextVisibleIds: string[]) => {
    const vis = new Set(visible.map((c) => c.employeeId));
    const next = new Set(nextVisibleIds);
    const kept = rows.filter((r) => !vis.has(r.employeeId) || next.has(r.employeeId));
    const existing = new Set(kept.map((r) => r.employeeId));
    const addedIds = nextVisibleIds.filter((id) => !existing.has(id));
    onRowsChange(
      [...kept, ...addedIds.map((employeeId) => ({ employeeId }))],
      addedIds.map((id) => byId.get(id)).filter((c): c is OrgRestructureCandidate => Boolean(c)).map(seedFromCandidate),
      addedIds.length ? sourceFor() : undefined
    );
  };
  const toggle = (id: string) => {
    if (selected.has(id)) onRowsChange(rows.filter((r) => r.employeeId !== id), []);
    else {
      const c = byId.get(id);
      onRowsChange([...rows, { employeeId: id }], c ? [seedFromCandidate(c)] : [], sourceFor());
    }
  };
  const selectAllVisible = () => {
    const addedIds = visible.map((c) => c.employeeId).filter((id) => !selected.has(id));
    onRowsChange(
      [...rows, ...addedIds.map((employeeId) => ({ employeeId }))],
      addedIds.map((id) => seedFromCandidate(byId.get(id)!)),
      sourceFor()
    );
  };
  const allVisibleSelected = visible.length > 0 && visible.every((c) => selected.has(c.employeeId));

  const tabs = [
    { id: 'list', label: 'Từ danh sách', shortLabel: 'Danh sách', icon: <List className="h-3.5 w-3.5" /> },
    { id: 'org', label: 'Theo đơn vị', shortLabel: 'Đơn vị', icon: <GitBranch className="h-3.5 w-3.5" /> },
    { id: 'excel', label: 'Nhập Excel', shortLabel: 'Excel', icon: <FileSpreadsheet className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Hàng 1: nguồn chọn (Tabs) + thanh "Đã chọn N người" luôn hiện */}
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 bg-white pr-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0 flex-1">
          <Tabs size="sm" tabs={tabs} activeTab={tab} onChange={(id) => onTabChange(id as PeopleTab)} showDropdown={false} />
        </div>
        <SelectedPeopleBar rows={rows} people={people} activeCount={activeCount} error={rowsError} onRowsChange={onRowsChange} />
      </div>

      {tab !== 'excel' && (
        <div className="flex min-h-[320px] flex-1 flex-col bg-white dark:bg-slate-900">
          <BulkCandidateGrid
            candidates={visible}
            isLoading={candQ.isFetching}
            isError={candQ.isError}
            error={candQ.error}
            onRetry={() => candQ.refetch()}
            selectedIds={selectedVisibleIds}
            onSelectionChange={handleGridSelection}
            onRowToggle={toggle}
            canViewSalary={canViewSalary}
            emptyText={
              tab === 'org' && !orgUnitId
                ? 'Chọn đơn vị nguồn để xem nhân sự của đơn vị (gồm đơn vị con).'
                : 'Không có nhân sự đang hiệu lực khớp bộ lọc. Đổi pháp nhân / đơn vị hoặc xoá ô tìm kiếm.'
            }
            toolbarLeft={
              tab === 'org' ? (
                <div className="flex shrink-0 items-center gap-2">
                  <div className="w-56 shrink-0 sm:w-72">
                    <OrgUnitTreeSelect
                      size="sm"
                      value={orgUnitId}
                      onChange={(id) => setOrgUnitId(id || '')}
                      placeholder="Chọn đơn vị nguồn…"
                    />
                  </div>
                  <Button size="sm" disabled={!orgUnitId || visible.length === 0 || allVisibleSelected} onClick={selectAllVisible} className="shrink-0">
                    <Users className="mr-1 h-3.5 w-3.5" />
                    Chọn cả đơn vị{visible.length ? ` (${visible.length})` : ''}
                  </Button>
                </div>
              ) : (
                <div className="flex shrink-0 items-center gap-2">
                  <SearchInput
                    value={filters.search}
                    onChange={(v) => onFiltersChange({ ...filters, search: v })}
                    placeholder="Mã NV, họ tên, chức vụ…"
                    className="w-44 shrink-0 sm:w-56"
                  />
                  <div className="w-52 shrink-0">
                    <OrgUnitTreeSelect
                      size="sm"
                      value={filters.orgUnitId}
                      legalEntityId={filters.legalEntityId || undefined}
                      onChange={(id) => onFiltersChange({ ...filters, orgUnitId: id || '' })}
                      placeholder="Mọi đơn vị"
                    />
                  </div>
                  <label className="inline-flex shrink-0 cursor-pointer select-none items-center gap-1.5 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300" title="Ẩn người đang có quyết định chờ duyệt (sẽ bị chặn khi tạo đợt)">
                    <input
                      type="checkbox"
                      checked={filters.hidePending}
                      onChange={(e) => onFiltersChange({ ...filters, hidePending: e.target.checked })}
                      className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 text-blue-600"
                    />
                    <span className="hidden xl:inline">Ẩn người có QĐ chờ duyệt</span>
                    <span className="xl:hidden">Ẩn QĐ chờ</span>
                  </label>
                  <Button size="sm" variant="ghost" onClick={selectAllVisible} disabled={visible.length === 0 || allVisibleSelected} className="shrink-0">
                    Chọn hết ({visible.length})
                  </Button>
                </div>
              )
            }
          />
        </div>
      )}

      {tab === 'excel' && <ExcelPane {...excel} />}
    </div>
  );
};

// ===================================================================================== Thanh "Đã chọn N người"

const SelectedPeopleBar: React.FC<{
  rows: BulkHrActionRowInput[];
  people: Record<string, PersonSeed>;
  activeCount: number;
  error?: string;
  onRowsChange: Props['onRowsChange'];
}> = ({ rows, people, activeCount, error, onRowsChange }) => {
  const [q, setQ] = useState('');
  const over = activeCount > MAX_BULK_ROWS;
  const list = useMemo(() => {
    const nq = normText(q);
    return rows.filter((r) => {
      if (!nq) return true;
      const p = people[r.employeeId];
      return normText(`${p?.code ?? ''} ${p?.name ?? ''} ${p?.orgUnitName ?? ''}`).includes(nq);
    });
  }, [rows, people, q]);

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={rows.length === 0}
            aria-live="polite"
            className={cn(
              'inline-flex h-[26px] items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold tabular-nums transition-colors',
              over || error
                ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                : rows.length
                  ? 'cursor-pointer border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-sky-800 dark:bg-sky-500/10 dark:text-sky-300'
                  : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
            )}
            title={error || 'Xem / gỡ người đã chọn'}
          >
            <Users className="h-3.5 w-3.5" />
            <span>
              Đã chọn {activeCount}
              <span className="hidden sm:inline"> người</span>
              {over ? ` / tối đa ${MAX_BULK_ROWS}` : ''}
            </span>
            {rows.length > 0 && <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[min(92vw,380px)] p-0">
          <div className="flex items-center gap-2 border-b border-slate-100 p-2 dark:border-slate-800">
            <SearchInput value={q} onChange={setQ} placeholder="Tìm trong danh sách đã chọn…" className="min-w-0 flex-1" />
            <Button size="sm" variant="ghost" className="shrink-0 text-rose-600 hover:text-rose-700 dark:text-rose-400" onClick={() => onRowsChange([], [])}>
              Bỏ chọn hết
            </Button>
          </div>
          <ul className="max-h-[min(50dvh,320px)] overflow-y-auto py-1 text-sm">
            {list.map((r) => {
              const p = people[r.employeeId];
              return (
                <li key={r.employeeId} className="flex items-center gap-2 px-2 py-1 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <div className="min-w-0 flex-1">
                    <EmployeeNameTag employeeId={r.employeeId} name={p?.name || r.employeeId} code={p?.code} className="min-w-0" />
                    {p?.orgUnitName && <p className="truncate pl-0.5 text-[11px] text-slate-500 dark:text-slate-400">{p.orgUnitName}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => onRowsChange(rows.filter((x) => x.employeeId !== r.employeeId), [])}
                    title="Gỡ khỏi đợt"
                    aria-label={`Gỡ ${p?.name ?? ''} khỏi đợt`}
                    className="inline-flex h-[23px] w-[23px] shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
            {list.length === 0 && <li className="px-3 py-4 text-center text-xs text-slate-500">Không có ai khớp.</li>}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  );
};

// ===================================================================================== Nhập Excel

const ExcelPane: React.FC<Props['excel']> = ({ canImport, importing, errors, lastImportedCount, onDownloadTemplate, downloading, onImport }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const pick = (file?: File | null) => {
    if (file) onImport(file);
  };
  return (
    <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4 short:py-3 dark:bg-slate-950">
      <Can
        permission="hrm.action.import"
        fallback={
          <p className="rounded-md border border-slate-200 bg-white p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            Bạn chưa có quyền nhập Excel (hrm.action.import). Dùng tab <strong>Từ danh sách</strong> hoặc <strong>Theo đơn vị</strong>.
          </p>
        }
      >
        <ol className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <li className="rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">1. Tải mẫu theo kịch bản</p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Mẫu chỉ có cột của kịch bản đã chọn, kèm danh mục đơn vị / chức vụ / cấp bậc. Đã chọn người ở tab khác thì mẫu điền sẵn những người đó.
            </p>
            <Button variant="outline" size="sm" className="mt-2" isLoading={downloading} onClick={onDownloadTemplate}>
              <Download className="mr-1.5 h-3.5 w-3.5" /> Tải mẫu Excel (.xlsx)
            </Button>
          </li>
          <li>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.csv"
              className="hidden"
              onChange={(e) => {
                pick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={!canImport || importing}
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                if (canImport) pick(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                'flex h-full min-h-[104px] w-full flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed p-3 text-center text-xs transition-colors',
                drag ? 'border-blue-500 bg-blue-50 dark:border-sky-400 dark:bg-sky-500/10' : 'border-slate-300 bg-white hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900',
                (!canImport || importing) && 'cursor-not-allowed opacity-60'
              )}
            >
              <Upload className="h-5 w-5 text-blue-600 dark:text-sky-400" />
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                {importing ? 'Đang đọc tệp…' : '2. Kéo thả tệp vào đây hoặc bấm để chọn'}
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {canImport ? '.xlsx / .csv — danh sách đã chọn sẽ được thay bằng các dòng trong tệp.' : 'Chọn loại quyết định ở bước 1 trước.'}
              </span>
            </button>
          </li>
        </ol>
        {lastImportedCount != null && (
          <p className="text-xs text-emerald-700 dark:text-emerald-400">
            Đã đọc <strong className="tabular-nums">{lastImportedCount}</strong> dòng hợp lệ — xem và chỉnh ở bước <strong>Thiết lập thay đổi</strong>.
          </p>
        )}
        {errors.length > 0 && (
          <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
            <p className="font-semibold">{errors.length} dòng không đọc được — sửa trong tệp rồi tải lại:</p>
            <ul className="mt-1 max-h-48 list-disc space-y-0.5 overflow-y-auto pl-4">
              {errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </div>
        )}
      </Can>
    </div>
  );
};
