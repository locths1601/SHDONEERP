import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ClipboardCheck, Filter, Loader2, RotateCcw, UserMinus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button, ConfirmDialog, EmptyState, QueryErrorState, StatusBadge, TableSkeleton } from '@/components/common';
import { BaseDataGrid, type CellChange, type DataGridColumn } from '@/components/common/datagrid/index';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { cn } from '@/lib/utils';
import { TaMutationBanner, asTaApiError, isTaConcurrencyConflict, toIsoDate } from '../../shared';
import { MAX_BULK_EMPLOYEES } from '../constants';
import {
  useCommitTaOverrideImportRows,
  useLoadTaGridEntryRoster,
  usePreviewTaOverrideImportRows,
  useTaOverrideGridPatterns,
  useTaOverrideGridRoster,
  useTaOverrideImportPatterns,
} from '../hooks/useTaSchedule';
import type { TaOverrideImportPreview, TaRosterRow } from '../types';
import { hasUnsavedOverrideDays } from '../utils/overrideWrite';
import {
  applyGridChanges,
  buildGridRows,
  cellKey,
  changedCells,
  dayColumnWidth,
  describeGridAddResult,
  dropEdits,
  editsSignature,
  gridBaseValues,
  gridDateColumns,
  gridRangeError,
  gridRangeLabel,
  mergeGridBase,
  mergeGridMembers,
  normalizePatternCode,
  patternOptionsFor,
  previewErrorsByCell,
  pruneEdits,
  sameGridRange,
  toGridMember,
  toImportRows,
  type GridCellError,
  type GridEdits,
  type GridEntryChannel,
  type GridEntryMember,
  type GridEntryRange,
  type GridEntryRow,
  type GridEntryScope,
  type GridPatternOption,
  type GridSentCell,
} from '../utils/gridEntry';
import { GridEntryAddEmployees, type GridEntryAddRequest } from './GridEntryAddEmployees';
import { GridEntryRangeControl } from './GridEntryRangeControl';

interface Props {
  /**
   * `import` (mặc định): ngăn "Nhập từ Excel" — `daily-overrides/import/*`, quyền `ta.schedule.import`.
   * `edit`: sửa ca trực tiếp trên Bảng phân ca — `daily-overrides/grid/*`, quyền `ta.schedule.edit`; nút đóng là "Thoát".
   */
  channel?: GridEntryChannel;
  scope: GridEntryScope;
  /** Chân do nơi nhúng cấp (ngăn kéo / thanh dính dưới lưới); tổng kết + Hủy (Thoát) / Kiểm tra / Lưu được vẽ vào đây. */
  footerSlot: HTMLElement | null;
  /** Báo cho nơi nhúng còn ô đã sửa chưa lưu (đóng / đổi tab thì hỏi lại). */
  onDirtyChange: (dirty: boolean) => void;
  /** Số ô đã sửa chưa lưu (để hộp xác nhận bỏ thay đổi nêu đúng số ô). */
  onChangedCountChange?: (count: number) => void;
  /** Nút Hủy / Thoát — nơi nhúng hỏi lại khi còn ô đã sửa. */
  onCancel: () => void;
  /** Lưu xong mọi ô (`savedCount` = số ô đã lưu): ngăn kéo đóng, Bảng phân ca thoát chế độ sửa. */
  onSaved: (savedCount: number) => void;
  /** Đang lưu (`commit` chưa xong): nơi nhúng không được bỏ / nạp lại lưới (đổi kỳ, đổi tab, rời trang) cho tới khi xong. */
  onSavingChange?: (saving: boolean) => void;
  /** Kênh `edit`: bộ lọc của Bảng phân ca đang áp cho lưới (chỉ đọc, hiện ở tooltip) — vd "Pháp nhân: SHD · Từ khoá: an". */
  scopeNote?: string;
}

/** Bản kiểm tra gần nhất: đúng các ô đã gửi (thứ tự = `rowNumber`) và chữ ký của tập ô lúc gửi. */
interface CheckedEdits {
  signature: string;
  sent: GridSentCell[];
  result: TaOverrideImportPreview;
}

/** Khoảng ngày, nhân viên trên lưới (thứ tự dòng) và mã mẫu ngày đang có của từng ô đã nạp. */
interface GridWorkspace {
  range: GridEntryRange;
  members: GridEntryMember[];
  base: Map<string, string>;
}

/** Thay đổi sẽ bỏ ô đã sửa: chờ người dùng xác nhận. */
type PendingChange =
  | { kind: 'range'; range: GridEntryRange; dropped: number }
  | { kind: 'remove'; employeeIds: string[]; dropped: number };

const NO_ROWS: TaRosterRow[] = [];
const CLEAR_HINT = 'Xoá ô = giữ nguyên mẫu ngày đang có (không xoá đổi ca). Muốn xoá đổi ca, dùng tab "Đổi ca theo ngày".';

/**
 * Tab "Nhập trên lưới" (T39): ma trận nhân viên × ngày của đúng bộ lọc đang xem ở Bảng phân ca, mỗi ô là mã mẫu ngày
 * đang có. Người dùng sửa như Excel (gõ / chọn / dán từ Excel / kéo điền / hoàn tác); chỉ các ô đã đổi được gửi đi.
 * "Kiểm tra" gọi `rows/preview` (lỗi hiện ngay trên ô), "Lưu" gọi `rows/commit` và chỉ bật sau một lần kiểm tra sạch
 * của đúng các ô đang sửa. Quyền `ta.schedule.import` (máy chủ kiểm lại theo pháp nhân của từng nhân viên).
 *
 * T40: ngay trong lưới, đổi khoảng ngày (≤ 31 ngày) và thêm / bớt nhân viên (tối đa `MAX_BULK_EMPLOYEES`). Ô đã sửa còn
 * thấy được giữ nguyên; thay đổi làm mất ô đã sửa thì hỏi trước; mọi thay đổi ngày / nhân viên buộc "Kiểm tra" lại.
 * Dòng mới và ngày mới được nạp sẵn bằng một lần đọc bảng phân ca theo danh sách nhân viên (`employeeIds`).
 */
export const OverrideGridEntry: React.FC<Props> = ({
  channel = 'import',
  scope,
  footerSlot,
  onDirtyChange,
  onChangedCountChange,
  onCancel,
  onSaved,
  onSavingChange,
  scopeNote,
}) => {
  const { filter } = scope;
  const roster = useTaOverrideGridRoster(filter, MAX_BULK_EMPLOYEES);
  // Hai danh sách mẫu ngày theo hai quyền độc lập: chỉ gọi đúng một (kênh sửa không bao giờ gọi `import/*` và ngược lại).
  const importPatterns = useTaOverrideImportPatterns(channel === 'import');
  const gridPatterns = useTaOverrideGridPatterns(channel === 'edit');
  const patterns = channel === 'edit' ? gridPatterns : importPatterns;
  const preview = usePreviewTaOverrideImportRows(channel);
  const commit = useCommitTaOverrideImportRows(channel);
  const loader = useLoadTaGridEntryRoster();
  const gridHostRef = useRef<HTMLDivElement>(null);
  const today = toIsoDate(new Date());

  const [edits, setEdits] = useState<GridEdits>({});
  const [checked, setChecked] = useState<CheckedEdits | null>(null);
  /** Khoảng ngày / nhân viên / lịch đã nạp sau lần đổi đầu tiên; trước đó lấy thẳng từ bảng phân ca lúc mở (T39). */
  const [changed, setChanged] = useState<GridWorkspace | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pendingChange, setPendingChange] = useState<PendingChange | null>(null);

  const initialRows = roster.data?.rows ?? NO_ROWS;
  const opened = useMemo<GridWorkspace>(
    () => ({ range: { from: filter.from, to: filter.to }, members: initialRows.map(toGridMember), base: gridBaseValues(initialRows) }),
    [filter.from, filter.to, initialRows]
  );
  const workspace = changed ?? opened;
  const { range, members, base } = workspace;
  const periodLabel = gridRangeLabel(range);

  const dateColumns = useMemo(() => gridDateColumns(range), [range]);
  const dates = useMemo(() => dateColumns.map((c) => c.date), [dateColumns]);
  const rows = useMemo(() => buildGridRows(members, dates, base, edits), [members, dates, base, edits]);
  const sent = useMemo(() => changedCells(rows, dates, edits), [rows, dates, edits]);
  const signature = useMemo(() => editsSignature(sent), [sent]);
  const changedCount = sent.length;
  const dirty = changedCount > 0;

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useEffect(() => onChangedCountChange?.(changedCount), [changedCount, onChangedCountChange]);
  useEffect(() => onSavingChange?.(commit.isPending), [commit.isPending, onSavingChange]);

  // Bản kiểm tra chỉ còn hiệu lực khi các ô đã sửa y như lúc gửi; sửa thêm thì phải kiểm tra lại.
  const current = checked && checked.signature === signature ? checked : null;
  // Lỗi vẫn hiện trên những ô CHƯA sửa lại kể từ lần kiểm tra (người dùng sửa dần từng ô lỗi).
  const cellErrors = useMemo<GridCellError[]>(() => {
    if (!checked) return [];
    return previewErrorsByCell(checked.result, checked.sent).filter((e) => {
      const cell = checked.sent.find((s) => s.key === e.key);
      return cell != null && edits[e.key] === cell.patternCode;
    });
  }, [checked, edits]);
  const errorByKey = useMemo(() => new Map(cellErrors.map((e) => [e.key, e])), [cellErrors]);

  const busy = preview.isPending || commit.isPending || loader.isPending;
  const canSave = Boolean(current?.result.canCommit) && dirty && !busy;

  // ---------------------------------------------------------------- Danh sách chọn theo pháp nhân của nhân viên
  const optionsByLegalEntity = useMemo(() => {
    const cache = new Map<string, GridPatternOption[]>();
    for (const r of members)
      if (!cache.has(r.legalEntityId)) cache.set(r.legalEntityId, patternOptionsFor(patterns.data ?? [], r.legalEntityId));
    return cache;
  }, [members, patterns.data]);

  // ---------------------------------------------------------------- Đổi khoảng ngày / thêm / bớt nhân viên (T40)
  /** Mọi thay đổi ngày hay nhân viên làm bản kiểm tra cũ hết hiệu lực: phải "Kiểm tra" lại trước khi "Lưu". */
  const invalidateCheck = () => {
    setChecked(null);
    preview.reset();
    commit.reset();
  };

  const applyRange = (next: GridEntryRange) => {
    const keep = (_: string, date: string) => date >= next.from && date <= next.to;
    const ids = members.map((m) => m.employeeId);
    const finish = (rows: readonly TaRosterRow[]) => {
      const nextBase = mergeGridBase(base, rows);
      setChanged({ range: next, members, base: nextBase });
      setEdits((prev) => pruneEdits(dropEdits(prev, keep).edits, nextBase));
      invalidateCheck();
    };
    if (!ids.length) return finish([]);
    loader.mutate({ employeeIds: ids, range: next }, { onSuccess: (result) => finish(result.rows) });
  };

  const requestRange = (next: GridEntryRange) => {
    if (sameGridRange(next, range) || gridRangeError(next)) return;
    const { dropped } = dropEdits(edits, (_, date) => date >= next.from && date <= next.to);
    if (dropped > 0) setPendingChange({ kind: 'range', range: next, dropped });
    else applyRange(next);
  };

  const applyRemove = (employeeIds: readonly string[]) => {
    const gone = new Set(employeeIds);
    setChanged({ range, members: members.filter((m) => !gone.has(m.employeeId)), base });
    setEdits((prev) => dropEdits(prev, (employeeId) => !gone.has(employeeId)).edits);
    setSelectedIds([]);
    invalidateCheck();
  };

  const requestRemove = (employeeIds: readonly string[]) => {
    if (!employeeIds.length) return;
    const gone = new Set(employeeIds);
    const { dropped } = dropEdits(edits, (employeeId) => !gone.has(employeeId));
    if (dropped > 0) setPendingChange({ kind: 'remove', employeeIds: [...employeeIds], dropped });
    else applyRemove(employeeIds);
  };

  const addEmployees = (request: GridEntryAddRequest, done: () => void) => {
    const load =
      'orgUnitId' in request
        ? { orgUnitId: request.orgUnitId, legalEntityId: filter.legalEntityId, range, maxEmployees: MAX_BULK_EMPLOYEES }
        : { employeeIds: request.employeeIds, range };
    loader.mutate(load, {
      onSuccess: (result) => {
        const merge = mergeGridMembers(members, result.rows.map(toGridMember), MAX_BULK_EMPLOYEES);
        const outcome = {
          added: merge.added.length,
          duplicates: merge.duplicates,
          missing: 'employeeIds' in request ? Math.max(0, request.employeeIds.length - result.rows.length) : 0,
          // Cả đơn vị: nhân viên của đơn vị vượt quá số đã đọc cũng là phần không thêm được vì trần.
          overCap: merge.overCap + Math.max(0, result.totalItems - result.rows.length),
        };
        if (merge.added.length) {
          setChanged({ range, members: merge.members, base: mergeGridBase(base, result.rows) });
          invalidateCheck();
        }
        const message = describeGridAddResult(outcome, MAX_BULK_EMPLOYEES);
        if (merge.added.length && !outcome.duplicates && !outcome.missing && !outcome.overCap) toast.success(message);
        else toast.warning(message);
        done();
      },
    });
  };

  const confirmPending = () => {
    const change = pendingChange;
    setPendingChange(null);
    if (change?.kind === 'range') applyRange(change.range);
    else if (change?.kind === 'remove') applyRemove(change.employeeIds);
  };

  /** Nạp lại lịch đang có của mọi ô trên lưới (xung đột khi lưu, hoặc còn lô chưa lưu). */
  const reloadBase = () => {
    const ids = members.map((m) => m.employeeId);
    if (!changed) return void roster.refetch();
    if (!ids.length) return;
    loader.mutate(
      { employeeIds: ids, range },
      {
        onSuccess: (result) => {
          const nextBase = mergeGridBase(base, result.rows);
          setChanged({ range, members, base: nextBase });
          setEdits((prev) => pruneEdits(prev, nextBase));
        },
      }
    );
  };

  const memberIds = useMemo(() => new Set(members.map((m) => m.employeeId)), [members]);
  const memberIdList = useMemo(() => [...memberIds], [memberIds]);
  const selectedOnGrid = useMemo(() => selectedIds.filter((id) => memberIds.has(id)), [selectedIds, memberIds]);

  // ---------------------------------------------------------------- Sửa ô
  const handleCellsChange = useCallback(
    (changes: CellChange<GridEntryRow>[]) => {
      setEdits((prev) => applyGridChanges(prev, base, changes.map((c) => ({ rowKey: c.rowKey, field: c.field, newValue: c.newValue }))));
    },
    [base]
  );

  const undoAll = () => {
    setEdits({});
    setChecked(null);
    preview.reset();
    commit.reset();
  };

  const runCheck = () => {
    if (!dirty) return;
    const snapshot = { signature, sent };
    commit.reset();
    preview.mutate({ rows: toImportRows(sent) }, { onSuccess: (result) => setChecked({ ...snapshot, result }) });
  };

  const save = () => {
    if (!current || !canSave) return;
    commit.mutate(
      { rows: toImportRows(current.sent) },
      {
        onSuccess: (result) => {
          if (!hasUnsavedOverrideDays(result)) {
            setEdits({});
            onDirtyChange(false);
            onChangedCountChange?.(0);
            onSaved(current.sent.length);
            return;
          }
          // Còn lô bị người khác tranh chấp: ở lại, nạp lại lịch đang có — kiểm tra rồi lưu lần nữa.
          // (Chưa đổi ngày / nhân viên thì bảng phân ca lúc mở đã tự làm mới khi lưu xong.)
          setChecked(null);
          if (changed) reloadBase();
        },
        onError: (err) => {
          // Dữ liệu đổi giữa lúc kiểm tra và lúc lưu (mẫu ngày vừa ngừng, kỳ vừa khóa…): kiểm tra lại để chỉ ra đúng ô lỗi.
          if (asTaApiError(err).code === 'IMPORT_HAS_ERRORS') runCheck();
        },
      }
    );
  };

  /** Đưa ô lỗi vào tầm nhìn và chọn nó như khi bấm chuột (lưới dùng chung không có API chọn ô). */
  const focusCell = (key: string) => {
    const marker = gridHostRef.current?.querySelector<HTMLElement>(`[data-grid-entry-cell="${key}"]`);
    if (!marker) return;
    marker.scrollIntoView?.({ block: 'nearest', inline: 'center' });
    marker.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    marker.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    gridHostRef.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
  };

  // ---------------------------------------------------------------- Cột
  // Cột ngày rộng theo mã dài nhất có thể hiện (danh sách chọn + ô đang có) — không cắt mã như "D_EDU_OFFICE".
  const dayWidth = useMemo(
    () => dayColumnWidth([...[...optionsByLegalEntity.values()].flat().map((o) => o.value), ...base.values()]),
    [optionsByLegalEntity, base],
  );

  const columns = useMemo<DataGridColumn<GridEntryRow>[]>(() => {
    const employeeColumns: DataGridColumn<GridEntryRow>[] = [
      {
        id: 'employeeCode',
        header: 'Mã NV',
        accessorKey: 'employeeCode',
        width: 96,
        pinned: 'left',
        readOnly: true,
        editable: false,
        hideable: false,
        cell: ({ value }) => <span className="truncate font-mono text-xs text-slate-700 dark:text-slate-200">{value}</span>,
      },
      {
        id: 'employeeName',
        header: 'Nhân viên',
        accessorKey: 'employeeName',
        width: 200,
        pinned: 'left',
        readOnly: true,
        editable: false,
        hideable: false,
        cell: ({ row }) => <EmployeeNameTag employeeId={row.employeeId} name={row.employeeName} nameClassName="text-xs" />,
      },
    ];
    const dayColumns = dateColumns.map<DataGridColumn<GridEntryRow>>((col) => ({
      id: col.field,
      header: (
        <span className={cn('tabular-nums', col.isWeekend && 'text-rose-600 dark:text-rose-400')} title={col.title}>
          {col.label}
        </span>
      ),
      accessorKey: col.field,
      width: dayWidth,
      sortable: false,
      filterable: false,
      groupable: false,
      hideable: false,
      editable: true,
      editorType: 'select',
      editorOptions: (row) => optionsByLegalEntity.get(row.legalEntityId) ?? [],
      // Dán / gõ mã không có trong danh sách: giữ nguyên chữ (viết hoa) để bước kiểm tra báo lỗi, không lặng lẽ bỏ.
      parseValue: (raw) => normalizePatternCode(raw),
      cellTooltip: (row, value) => {
        const key = cellKey(row.employeeId, col.date);
        const loaded = base.get(key) ?? '';
        const changed = key in edits;
        return [
          `${row.employeeName} (${row.employeeCode}) · ${col.title}`,
          changed ? `Đã sửa: ${value} (đang có: ${loaded || 'chưa có mẫu ngày'})` : `Mẫu ngày đang có: ${loaded || 'chưa có'}`,
          ...(errorByKey.get(key)?.messages ?? []).map((m) => `Lỗi: ${m}`),
          'Nhấp đúp, F2 hoặc gõ để chọn mã; dán được từ Excel.',
          CLEAR_HINT,
        ].join('\n');
      },
      cell: ({ row, value }) => {
        const key = cellKey(row.employeeId, col.date);
        const changed = key in edits;
        const error = errorByKey.has(key);
        return (
          <span
            data-grid-entry-cell={key}
            data-changed={changed || undefined}
            data-error={error || undefined}
            className="flex min-w-0 items-center"
          >
            {changed && <span aria-hidden className="pointer-events-none absolute inset-0 bg-amber-100/80 dark:bg-amber-500/20" />}
            {error && <span aria-hidden className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-rose-500 dark:ring-rose-400" />}
            <span
              className={cn(
                'relative truncate font-mono text-xs',
                changed
                  ? 'font-semibold text-amber-900 dark:text-amber-100'
                  : value
                    ? 'text-slate-700 dark:text-slate-200'
                    : 'text-slate-300 dark:text-slate-600'
              )}
            >
              {value || '—'}
            </span>
          </span>
        );
      },
    }));
    return [...employeeColumns, ...dayColumns];
  }, [dateColumns, dayWidth, optionsByLegalEntity, base, edits, errorByKey]);

  // ---------------------------------------------------------------- Chân ngăn kéo
  const isEdit = channel === 'edit';
  const GRID_HINT = 'Sửa ô trên lưới (gõ, chọn, dán từ Excel, kéo điền; Ctrl+Z / Ctrl+Y hoàn tác / làm lại) rồi bấm Kiểm tra.';
  const changedCounter = (
    <span
      data-testid="ta-override-grid-changed"
      title={GRID_HINT}
      className={cn('shrink-0 text-xs tabular-nums', dirty ? 'font-semibold text-amber-700 dark:text-amber-400' : 'text-slate-400 dark:text-slate-500')}
    >
      {changedCount} ô đã sửa
    </span>
  );
  const undoAllButton = (
    <Button variant="outline" size="sm" className="shrink-0" onClick={undoAll} disabled={!dirty || busy} title="Hoàn tác tất cả — về mẫu ngày đã nạp" aria-label="Hoàn tác tất cả">
      <RotateCcw className="h-3.5 w-3.5 lg:mr-1.5" />
      <span className="hidden lg:inline">Hoàn tác tất cả</span>
    </Button>
  );

  const summary = current ? (
    <span data-testid="ta-override-grid-summary" className="flex min-w-0 items-center gap-1.5 overflow-x-auto scrollbar-none" aria-live="polite">
      <StatusBadge status="Create" label={`Thêm mới ${current.result.toCreate}`} tone="success" size="sm" />
      <StatusBadge status="Update" label={`Ghi đè ${current.result.toUpdate}`} tone="warning" size="sm" />
      <StatusBadge status="Error" label={`Lỗi ${current.result.errorRows}`} tone={current.result.errorRows > 0 ? 'danger' : 'neutral'} size="sm" />
    </span>
  ) : (
    <span data-testid="ta-override-grid-summary" className="min-w-0 truncate text-xs text-slate-600 dark:text-slate-300" aria-live="polite">
      {checked && dirty
        ? 'Đã sửa thêm sau lần kiểm tra — bấm Kiểm tra lại trước khi lưu.'
        : dirty
          ? 'Bấm Kiểm tra để xem trước các ô đã sửa.'
          : GRID_HINT}
    </span>
  );
  // Kênh sửa (chân một hàng dưới Bảng phân ca): số ô · Hoàn tác tất cả, rồi trạng thái kiểm tra; hướng dẫn tĩnh ở tooltip
  // (Rule 25 §6). Chưa sửa ô nào thì không có dòng chữ nào ngoài bộ đếm.
  const editSummary = (
    <div className="flex min-w-0 items-center gap-2">
      {changedCounter}
      {undoAllButton}
      {(current || dirty) && summary}
    </div>
  );

  const footer = (
    <div className="flex w-full min-w-0 items-center justify-between gap-3">
      {isEdit ? editSummary : summary}
      <div className="flex shrink-0 items-center gap-3">
        <Button variant="outline" onClick={onCancel} disabled={commit.isPending}>
          {channel === 'edit' ? 'Thoát' : 'Hủy'}
        </Button>
        <Button variant="outline" onClick={runCheck} disabled={!dirty || busy} isLoading={preview.isPending} title="Kiểm tra các ô đã sửa (không lưu)">
          <ClipboardCheck className="h-4 w-4 sm:mr-1.5" />
          <span className="hidden sm:inline">Kiểm tra</span>
        </Button>
        <Button onClick={save} disabled={!canSave} isLoading={commit.isPending}>
          {canSave ? `Lưu ${changedCount} ô` : 'Lưu'}
        </Button>
      </div>
    </div>
  );

  // ---------------------------------------------------------------- Thân
  const loadError = roster.error ?? patterns.error;
  const loading = roster.isLoading || patterns.isLoading;
  const capped = !changed && (roster.data?.capped ?? false);
  const full = members.length >= MAX_BULK_EMPLOYEES;

  const addControl = (
    <GridEntryAddEmployees
      legalEntityId={filter.legalEntityId}
      remaining={MAX_BULK_EMPLOYEES - members.length}
      max={MAX_BULK_EMPLOYEES}
      memberIds={memberIdList}
      disabled={busy}
      isPending={loader.isPending}
      onAdd={addEmployees}
    />
  );

  const toolbarLeft = (
    <div className="flex min-w-0 items-center gap-2 overflow-x-auto scrollbar-none text-xs short:gap-1.5">
      <GridEntryRangeControl range={range} today={today} disabled={busy} onChange={requestRange} />
      <span
        data-testid="ta-override-grid-members"
        className={cn('inline-flex shrink-0 items-center gap-1', full ? 'font-semibold text-amber-700 dark:text-amber-400' : 'text-slate-600 dark:text-slate-300')}
        title={full ? `Lưới đã đủ ${MAX_BULK_EMPLOYEES} nhân viên (trần một lần ${isEdit ? 'sửa' : 'nhập'})` : `Số nhân viên trên lưới (tối đa ${MAX_BULK_EMPLOYEES})`}
      >
        <Users className="h-3.5 w-3.5" aria-hidden />
        <span className="tabular-nums">{full ? `${members.length}/${MAX_BULK_EMPLOYEES}` : members.length}</span>
      </span>
      {capped && (
        <span
          className="inline-flex shrink-0 items-center gap-1 font-medium text-amber-700 dark:text-amber-400"
          title={
            isEdit
              ? `Bộ lọc có ${roster.data?.totalItems} nhân viên; mỗi lần sửa tối đa ${MAX_BULK_EMPLOYEES} — thoát rồi thu hẹp bộ lọc của Bảng phân ca để sửa phần còn lại.`
              : `Bộ lọc có ${roster.data?.totalItems} nhân viên; mỗi lần nhập tối đa ${MAX_BULK_EMPLOYEES} — thu hẹp bộ lọc ở tab Bảng phân ca để nhập phần còn lại.`
          }
        >
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
          Chỉ nạp {MAX_BULK_EMPLOYEES}/{roster.data?.totalItems} nhân viên
        </span>
      )}
      {loader.isPending && (
        <span role="status" className="inline-flex shrink-0 items-center gap-1 text-slate-500 dark:text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          Đang nạp lịch…
        </span>
      )}
      {scopeNote && (
        <span className="inline-flex shrink-0 items-center gap-1 text-slate-500 dark:text-slate-400" title={`Bộ lọc của Bảng phân ca: ${scopeNote}`} aria-label={`Bộ lọc: ${scopeNote}`}>
          <Filter className="h-3.5 w-3.5" aria-hidden />
          <span className="hidden max-w-[16rem] truncate xl:inline">{scopeNote}</span>
        </span>
      )}
      {!isEdit && changedCounter}
    </div>
  );

  const toolbarRight = (
    <div className="flex shrink-0 items-center gap-2 short:gap-1.5">
      {selectedOnGrid.length > 0 && (
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={() => requestRemove(selectedOnGrid)}
          disabled={busy}
          aria-label={`Bỏ ${selectedOnGrid.length} nhân viên khỏi lưới`}
          title={`Bỏ ${selectedOnGrid.length} nhân viên đã chọn khỏi lưới (chỉ bỏ khỏi lưới, không xoá gì trên hệ thống)`}
        >
          <UserMinus className="h-3.5 w-3.5 lg:mr-1.5" />
          <span className="hidden lg:inline">Bỏ {selectedOnGrid.length} nhân viên khỏi lưới</span>
        </Button>
      )}
      {addControl}
      {!isEdit && undoAllButton}
    </div>
  );

  return (
    <>
      {footerSlot && createPortal(footer, footerSlot)}

      {/* 403 / 409 / kỳ đã khóa / lỗi khác khi kiểm tra hoặc lưu. Xung đột: tải lại lịch đang có rồi kiểm tra lại. */}
      <TaMutationBanner
        className="shrink-0"
        error={commit.error && asTaApiError(commit.error).code !== 'IMPORT_HAS_ERRORS' ? commit.error : preview.error}
        onReloadLatest={
          isTaConcurrencyConflict(commit.error)
            ? () => {
                commit.reset();
                setChecked(null);
                reloadBase();
              }
            : undefined
        }
        isReloading={roster.isFetching || loader.isPending}
      />
      {/* Đọc thêm bảng phân ca (đổi ngày / thêm nhân viên) không được: lưới giữ nguyên như trước. */}
      <TaMutationBanner className="shrink-0" error={loader.error} />

      {cellErrors.length > 0 && (
        <div
          role="list"
          aria-label="Ô lỗi"
          className="max-h-24 shrink-0 overflow-y-auto rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-xs short:max-h-16 dark:border-rose-900 dark:bg-rose-950/40"
        >
          {cellErrors.map((e) => (
            <div role="listitem" key={e.key}>
              <button
                type="button"
                onClick={() => focusCell(e.key)}
                className="flex w-full min-w-0 items-baseline gap-1.5 rounded px-1 py-0.5 text-left text-rose-800 hover:bg-rose-100 dark:text-rose-200 dark:hover:bg-rose-900/40"
                title="Bấm để tới ô này trên lưới"
              >
                <span className="shrink-0 font-mono font-semibold">
                  {e.employeeCode} · {dateColumns.find((c) => c.date === e.date)?.label ?? e.date}
                </span>
                <span className="min-w-0 truncate">{e.messages.join(' ')}</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={8} cols={Math.min(dates.length + 2, 10)} className="shrink-0" />
      ) : loadError ? (
        <QueryErrorState
          compact
          error={loadError}
          title={isEdit ? 'Không tải được bảng phân ca để sửa' : 'Không tải được bảng phân ca để nhập'}
          onRetry={() => {
            if (roster.error) void roster.refetch();
            if (patterns.error) void patterns.refetch();
          }}
        />
      ) : members.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title={isEdit ? 'Không có nhân viên nào để sửa' : 'Không có nhân viên nào để nhập'}
          description={
            isEdit
              ? `Lưới chưa có nhân viên nào (${periodLabel}). Thêm nhân viên ngay tại đây, hoặc thoát rồi đổi pháp nhân, đơn vị, từ khoá của Bảng phân ca.`
              : `Lưới chưa có nhân viên nào (${periodLabel}). Thêm nhân viên ngay tại đây, hoặc đổi pháp nhân, đơn vị, từ khoá ở tab Bảng phân ca rồi mở lại ngăn này.`
          }
          action={addControl}
        />
      ) : (
        <div ref={gridHostRef} className="flex min-h-[240px] flex-1 flex-col overflow-hidden rounded-md border border-slate-200 short:min-h-[200px] dark:border-slate-800">
          <BaseDataGrid<GridEntryRow>
            data={rows}
            columns={columns}
            keyExtractor={(r) => r.key}
            editable={!commit.isPending && !loader.isPending}
            enableExcelMode
            allowClipboard
            allowDragToFill
            allowHistory
            onCellsChange={handleCellsChange}
            selectable
            selectedIds={selectedOnGrid}
            onSelectionChange={setSelectedIds}
            compact
            defaultRowHeight="compact"
            hideToolbarSearch
            enableConditionalFormatting={false}
            enableFormulaBarToggle={false}
            enableColumnReordering={false}
            enablePagination={false}
            emptyText="Không có nhân viên nào."
            toolbarExtraLeft={toolbarLeft}
            toolbarExtraRight={toolbarRight}
          />
        </div>
      )}

      <ConfirmDialog
        isOpen={pendingChange !== null}
        onClose={() => setPendingChange(null)}
        title={`Bỏ ${pendingChange?.dropped ?? 0} ô đã sửa?`}
        message={
          pendingChange?.kind === 'range'
            ? `Khoảng ngày mới ${gridRangeLabel(pendingChange.range)} không còn chứa ${pendingChange.dropped} ô đã sửa. Đổi khoảng ngày sẽ bỏ các ô này (chưa lưu).`
            : `${pendingChange?.dropped ?? 0} ô đã sửa thuộc nhân viên sắp bỏ khỏi lưới. Bỏ nhân viên sẽ bỏ các ô này (chưa lưu); không xoá gì trên hệ thống.`
        }
        confirmLabel="Bỏ các ô này"
        cancelLabel="Giữ nguyên"
        variant="danger"
        onConfirm={confirmPending}
      />
    </>
  );
};
