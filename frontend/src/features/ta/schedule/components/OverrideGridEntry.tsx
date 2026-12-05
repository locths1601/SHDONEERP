import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CalendarRange, ClipboardCheck, RotateCcw, Users } from 'lucide-react';
import { Button, EmptyState, QueryErrorState, StatusBadge, TableSkeleton } from '@/components/common';
import { BaseDataGrid, type CellChange, type DataGridColumn } from '@/components/common/datagrid/index';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { cn } from '@/lib/utils';
import { TaMutationBanner, asTaApiError, isTaConcurrencyConflict } from '../../shared';
import { MAX_BULK_EMPLOYEES } from '../constants';
import {
  useCommitTaOverrideImportRows,
  usePreviewTaOverrideImportRows,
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
  editsSignature,
  gridBaseValues,
  gridDateColumns,
  normalizePatternCode,
  patternOptionsFor,
  previewErrorsByCell,
  toImportRows,
  type GridCellError,
  type GridEdits,
  type GridEntryRow,
  type GridEntryScope,
  type GridPatternOption,
  type GridSentCell,
} from '../utils/gridEntry';

interface Props {
  scope: GridEntryScope;
  /** Chân ngăn kéo do `OverrideImportDrawer` cấp; tổng kết + Hủy / Kiểm tra / Lưu của tab được vẽ vào đây. */
  footerSlot: HTMLElement | null;
  /** Báo cho ngăn kéo còn ô đã sửa chưa lưu (đóng / đổi tab thì hỏi lại). */
  onDirtyChange: (dirty: boolean) => void;
  /** Nút Hủy — ngăn kéo hỏi lại khi còn ô đã sửa. */
  onCancel: () => void;
  /** Lưu xong mọi ô: đóng ngăn kéo. */
  onSaved: () => void;
}

/** Bản kiểm tra gần nhất: đúng các ô đã gửi (thứ tự = `rowNumber`) và chữ ký của tập ô lúc gửi. */
interface CheckedEdits {
  signature: string;
  sent: GridSentCell[];
  result: TaOverrideImportPreview;
}

const NO_ROWS: TaRosterRow[] = [];
const CLEAR_HINT = 'Xoá ô = giữ nguyên mẫu ngày đang có (không xoá đổi ca). Muốn xoá đổi ca, dùng tab "Đổi ca theo ngày".';

/**
 * Tab "Nhập trên lưới" (T39): ma trận nhân viên × ngày của đúng bộ lọc đang xem ở Bảng phân ca, mỗi ô là mã mẫu ngày
 * đang có. Người dùng sửa như Excel (gõ / chọn / dán từ Excel / kéo điền / hoàn tác); chỉ các ô đã đổi được gửi đi.
 * "Kiểm tra" gọi `rows/preview` (lỗi hiện ngay trên ô), "Lưu" gọi `rows/commit` và chỉ bật sau một lần kiểm tra sạch
 * của đúng các ô đang sửa. Quyền `ta.schedule.import` (máy chủ kiểm lại theo pháp nhân của từng nhân viên).
 */
export const OverrideGridEntry: React.FC<Props> = ({ scope, footerSlot, onDirtyChange, onCancel, onSaved }) => {
  const { filter, periodLabel } = scope;
  const roster = useTaOverrideGridRoster(filter, MAX_BULK_EMPLOYEES);
  const patterns = useTaOverrideImportPatterns();
  const preview = usePreviewTaOverrideImportRows();
  const commit = useCommitTaOverrideImportRows();
  const gridHostRef = useRef<HTMLDivElement>(null);

  const [edits, setEdits] = useState<GridEdits>({});
  const [checked, setChecked] = useState<CheckedEdits | null>(null);

  const rosterRows = roster.data?.rows ?? NO_ROWS;
  const dateColumns = useMemo(() => gridDateColumns(filter), [filter]);
  const dates = useMemo(() => dateColumns.map((c) => c.date), [dateColumns]);
  const base = useMemo(() => gridBaseValues(rosterRows), [rosterRows]);
  const rows = useMemo(() => buildGridRows(rosterRows, dates, base, edits), [rosterRows, dates, base, edits]);
  const sent = useMemo(() => changedCells(rows, dates, edits), [rows, dates, edits]);
  const signature = useMemo(() => editsSignature(sent), [sent]);
  const changedCount = sent.length;
  const dirty = changedCount > 0;

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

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

  const busy = preview.isPending || commit.isPending;
  const canSave = Boolean(current?.result.canCommit) && dirty && !busy;

  // ---------------------------------------------------------------- Danh sách chọn theo pháp nhân của nhân viên
  const optionsByLegalEntity = useMemo(() => {
    const cache = new Map<string, GridPatternOption[]>();
    for (const r of rosterRows)
      if (!cache.has(r.legalEntityId)) cache.set(r.legalEntityId, patternOptionsFor(patterns.data ?? [], r.legalEntityId));
    return cache;
  }, [rosterRows, patterns.data]);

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
            onSaved();
            return;
          }
          // Còn lô bị người khác tranh chấp: ở lại, bảng phân ca đã được làm mới — kiểm tra rồi lưu lần nữa.
          setChecked(null);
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
          : 'Sửa ô trên lưới (gõ, chọn, dán từ Excel, kéo điền) rồi bấm Kiểm tra.'}
    </span>
  );

  const footer = (
    <div className="flex w-full min-w-0 items-center justify-between gap-3">
      {summary}
      <div className="flex shrink-0 items-center gap-3">
        <Button variant="outline" onClick={onCancel} disabled={commit.isPending}>
          Hủy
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
  const capped = roster.data?.capped ?? false;

  const toolbarLeft = (
    <div className="flex min-w-0 items-center gap-2 overflow-x-auto scrollbar-none text-xs short:gap-1.5">
      <span className="inline-flex shrink-0 items-center gap-1 text-slate-600 dark:text-slate-300" title="Kỳ và bộ lọc lấy từ tab Bảng phân ca">
        <CalendarRange className="h-3.5 w-3.5" aria-hidden />
        <span className="font-medium tabular-nums">{periodLabel}</span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1 text-slate-600 dark:text-slate-300" title="Số nhân viên trên lưới">
        <Users className="h-3.5 w-3.5" aria-hidden />
        <span className="tabular-nums">{rosterRows.length}</span>
      </span>
      {capped && (
        <span
          className="inline-flex shrink-0 items-center gap-1 font-medium text-amber-700 dark:text-amber-400"
          title={`Bộ lọc có ${roster.data?.totalItems} nhân viên; mỗi lần nhập tối đa ${MAX_BULK_EMPLOYEES} — thu hẹp bộ lọc ở tab Bảng phân ca để nhập phần còn lại.`}
        >
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
          Chỉ nạp {MAX_BULK_EMPLOYEES}/{roster.data?.totalItems} nhân viên
        </span>
      )}
      <span
        data-testid="ta-override-grid-changed"
        className={cn('shrink-0 tabular-nums', dirty ? 'font-semibold text-amber-700 dark:text-amber-400' : 'text-slate-400 dark:text-slate-500')}
      >
        {changedCount} ô đã sửa
      </span>
    </div>
  );

  const toolbarRight = (
    <Button variant="outline" size="sm" className="shrink-0" onClick={undoAll} disabled={!dirty || busy} title="Hoàn tác tất cả — về mẫu ngày đã nạp" aria-label="Hoàn tác tất cả">
      <RotateCcw className="h-3.5 w-3.5 lg:mr-1.5" />
      <span className="hidden lg:inline">Hoàn tác tất cả</span>
    </Button>
  );

  return (
    <>
      {footerSlot && createPortal(footer, footerSlot)}

      {/* 403 / 409 / kỳ đã khóa / lỗi khác khi kiểm tra hoặc lưu. Xung đột: tải lại bảng phân ca rồi kiểm tra lại. */}
      <TaMutationBanner
        className="shrink-0"
        error={commit.error && asTaApiError(commit.error).code !== 'IMPORT_HAS_ERRORS' ? commit.error : preview.error}
        onReloadLatest={
          isTaConcurrencyConflict(commit.error)
            ? () => {
                commit.reset();
                setChecked(null);
                void roster.refetch();
              }
            : undefined
        }
        isReloading={roster.isFetching}
      />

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
          title="Không tải được bảng phân ca để nhập"
          onRetry={() => {
            if (roster.error) void roster.refetch();
            if (patterns.error) void patterns.refetch();
          }}
        />
      ) : rosterRows.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="Không có nhân viên nào để nhập"
          description={`Bảng phân ca không có nhân viên nào theo bộ lọc đang chọn (${periodLabel}). Đổi pháp nhân, đơn vị hoặc từ khoá ở tab Bảng phân ca rồi mở lại ngăn này.`}
        />
      ) : (
        <div ref={gridHostRef} className="flex min-h-[240px] flex-1 flex-col overflow-hidden rounded-md border border-slate-200 dark:border-slate-800">
          <BaseDataGrid<GridEntryRow>
            data={rows}
            columns={columns}
            keyExtractor={(r) => r.key}
            editable={!commit.isPending}
            enableExcelMode
            allowClipboard
            allowDragToFill
            allowHistory
            onCellsChange={handleCellsChange}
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
    </>
  );
};
