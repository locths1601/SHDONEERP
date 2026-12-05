import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileUp, RefreshCw } from 'lucide-react';
import { Button, ChoiceButtons, EmptyState, SideDrawer, StatusBadge } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { OffDayBadge, TaMutationBanner, asTaApiError, formatDateVi, isTaConcurrencyConflict, isTaForbidden } from '../../shared';
import { MAX_BULK_EMPLOYEES, MAX_RANGE_DAYS, OVERRIDE_IMPORT_ACCEPT } from '../constants';
import { useCommitTaOverrideImport, useDownloadTaOverrideImportTemplate, usePreviewTaOverrideImport } from '../hooks/useTaSchedule';
import { hasUnsavedOverrideDays } from '../utils/overrideWrite';
import type { TaOverrideImportRow } from '../types';
import { OverrideSourceBadge } from './ScheduleBadges';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

type RowFilter = 'all' | 'errors';

/** Dòng của lưới xem trước: `DataGrid` cần khoá `id` — số dòng trong tệp là duy nhất. */
type GridRow = TaOverrideImportRow & { id: string };

const PAGE_SIZE_OPTIONS = [25, 50, 100];
const Dash = () => <span className="text-xs text-slate-400 dark:text-slate-500">—</span>;

const columns: Column<GridRow>[] = [
  {
    key: 'rowNumber',
    header: 'Dòng',
    width: '64px',
    align: 'right',
    sortable: false,
    accessorFn: (r) => r.rowNumber,
    render: (r) => <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">{r.rowNumber}</span>,
  },
  {
    key: 'result',
    header: 'Kết quả',
    minWidth: '240px',
    sortable: false,
    accessorFn: (r) => (r.isValid ? (r.action === 'Update' ? 'Ghi đè' : 'Thêm mới') : `Lỗi ${r.errors.join(' ')}`),
    render: (r) =>
      r.isValid ? (
        r.action === 'Update' ? (
          <StatusBadge status="Update" label="Ghi đè" tone="warning" size="sm" />
        ) : (
          <StatusBadge status="Create" label="Thêm mới" tone="success" size="sm" />
        )
      ) : (
        <div className="flex min-w-0 items-start gap-1.5 py-0.5">
          <StatusBadge status="Error" label="Lỗi" tone="danger" size="sm" />
          <ul className="min-w-0 space-y-0.5 text-xs text-rose-700 dark:text-rose-300">
            {r.errors.map((e) => (
              <li key={e} className="whitespace-normal break-words">
                {e}
              </li>
            ))}
          </ul>
        </div>
      ),
  },
  {
    key: 'employee',
    header: 'Nhân viên',
    minWidth: '200px',
    sortable: false,
    accessorFn: (r) => `${r.employeeName ?? ''} ${r.employeeCode}`.trim(),
    render: (r) =>
      r.employeeId ? (
        <EmployeeNameTag employeeId={r.employeeId} name={r.employeeName ?? r.employeeCode} code={r.employeeCode} nameClassName="text-sm" />
      ) : r.employeeCode ? (
        // Chưa khớp được hồ sơ nào: chỉ có mã gõ trong tệp, không có tên để hiện.
        <span className="font-mono text-xs text-slate-700 dark:text-slate-200">{r.employeeCode}</span>
      ) : (
        <Dash />
      ),
  },
  {
    key: 'workDate',
    header: 'Ngày',
    width: '112px',
    sortable: false,
    accessorFn: (r) => (r.workDate ? formatDateVi(r.workDate) : r.dateText),
    render: (r) =>
      r.workDate ? (
        <span className="whitespace-nowrap font-mono text-xs tabular-nums text-slate-700 dark:text-slate-200">{formatDateVi(r.workDate)}</span>
      ) : r.dateText ? (
        <span className="font-mono text-xs text-rose-700 dark:text-rose-300" title="Nội dung ô ngày trong tệp">
          {r.dateText}
        </span>
      ) : (
        <Dash />
      ),
  },
  {
    key: 'pattern',
    header: 'Mẫu ngày',
    minWidth: '170px',
    sortable: false,
    accessorFn: (r) => `${r.patternCode} ${r.dailyPatternName ?? ''}`.trim(),
    render: (r) =>
      r.patternCode ? (
        <span className="truncate text-xs text-slate-700 dark:text-slate-200" title={r.dailyPatternName ?? undefined}>
          <span className="font-mono font-semibold">{r.patternCode}</span>
          {r.dailyPatternName ? ` — ${r.dailyPatternName}` : ''}
        </span>
      ) : (
        <Dash />
      ),
  },
  {
    key: 'shift',
    header: 'Ca',
    width: '110px',
    sortable: false,
    accessorFn: (r) => (r.dailyPatternId ? r.shiftCode ?? 'Nghỉ' : ''),
    render: (r) =>
      !r.dailyPatternId ? <Dash /> : r.shiftCode ? <span className="font-mono text-xs text-slate-700 dark:text-slate-200">{r.shiftCode}</span> : <OffDayBadge />,
  },
  {
    key: 'current',
    header: 'Đang có',
    width: '190px',
    sortable: false,
    accessorFn: (r) => r.currentPatternCode ?? '',
    render: (r) =>
      r.action === 'Update' ? (
        <span className="flex min-w-0 items-center gap-1.5" title="Đổi ca đang có của ngày này — sẽ bị ghi đè">
          <span className="truncate font-mono text-xs text-slate-700 dark:text-slate-200">{r.currentPatternCode ?? '?'}</span>
          {r.currentSource && <OverrideSourceBadge source={r.currentSource} />}
        </span>
      ) : (
        <Dash />
      ),
  },
  {
    key: 'reason',
    header: 'Lý do',
    minWidth: '140px',
    sortable: false,
    accessorFn: (r) => r.reason ?? '',
    render: (r) =>
      r.reason ? (
        <span className="line-clamp-1 text-xs text-slate-600 dark:text-slate-300" title={r.reason}>
          {r.reason}
        </span>
      ) : (
        <Dash />
      ),
  },
];

/**
 * Nhập đổi ca theo ngày từ Excel / CSV (T10): tải file mẫu → chọn tệp → xem trước từng dòng (thêm mới / ghi đè / lỗi)
 * → lưu. Lưu là gửi lại CHÍNH tệp đã xem trước; máy chủ kiểm tra lại và chỉ ghi khi cả tệp hợp lệ
 * (còn một dòng lỗi thì không dòng nào được lưu). Cần quyền `ta.schedule.import`.
 */
export const OverrideImportDrawer: React.FC<Props> = ({ isOpen, onClose }) => {
  const preview = usePreviewTaOverrideImport();
  const commit = useCommitTaOverrideImport();
  const template = useDownloadTaOverrideImportTemplate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [filter, setFilter] = useState<RowFilter>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  useEffect(() => {
    if (!isOpen) return;
    preview.reset();
    commit.reset();
    setFile(null);
    setFilter('all');
    setPage(1);
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const runPreview = (target: File) => {
    setPage(1);
    // Có dòng lỗi thì mở sẵn bộ lọc "Dòng lỗi" — đó là việc người nhập phải xử lý trước.
    preview.mutate(target, { onSuccess: (p) => setFilter(p.errorRows > 0 ? 'errors' : 'all') });
  };

  const pick = (picked?: File | null) => {
    if (!picked) return;
    setFile(picked);
    commit.reset();
    runPreview(picked);
  };

  const save = () => {
    if (!file || !data?.canCommit) return;
    commit.mutate(file, {
      // Còn ngày chưa lưu (lô bị người khác tranh chấp): giữ ngăn kéo để lưu lại chính tệp này.
      onSuccess: (result) => {
        if (!hasUnsavedOverrideDays(result)) onClose();
      },
      onError: (err) => {
        // Dữ liệu đổi giữa lúc xem trước và lúc lưu (mẫu ngày vừa ngừng…): xem trước lại để chỉ ra đúng dòng lỗi.
        if (asTaApiError(err).code === 'IMPORT_HAS_ERRORS') runPreview(file);
      },
    });
  };

  const data = preview.data;
  const visibleRows = useMemo<GridRow[]>(
    () => (data ? data.rows.filter((r) => filter === 'all' || !r.isValid).map((r) => ({ ...r, id: String(r.rowNumber) })) : []),
    [data, filter]
  );
  const totalPages = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(() => visibleRows.slice((safePage - 1) * pageSize, safePage * pageSize), [visibleRows, safePage, pageSize]);

  const busy = preview.isPending || commit.isPending;
  const previewFailed = Boolean(preview.error);
  const chooseFile = () => inputRef.current?.click();

  const templateButton = (
    <Button
      variant="outline"
      size="sm"
      className="shrink-0"
      onClick={() => template.mutate()}
      isLoading={template.isPending}
      title="Tải file mẫu"
      aria-label="Tải file mẫu"
    >
      <Download className="h-3.5 w-3.5 sm:mr-1.5" />
      <span className="hidden sm:inline">Tải file mẫu</span>
    </Button>
  );

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title="Nhập đổi ca từ Excel"
      subtitle="Mỗi dòng: mã nhân viên × ngày × mã mẫu ngày. Ngày đã có đổi ca sẽ bị ghi đè."
      footer={
        <div className="flex w-full min-w-0 items-center justify-between gap-3">
          <span
            data-testid="ta-override-import-summary"
            className="min-w-0 truncate text-xs tabular-nums text-slate-600 dark:text-slate-300"
            aria-live="polite"
            title={data ? `${data.employeeCount} nhân viên, từ ${formatDateVi(data.fromDate)} đến ${formatDateVi(data.toDate)}` : undefined}
          >
            {data ? (
              <>
                <strong className="text-slate-900 dark:text-slate-100">{data.totalRows}</strong> dòng ·{' '}
                <span className="text-emerald-700 dark:text-emerald-400">{data.toCreate} thêm mới</span> ·{' '}
                <span className="text-amber-700 dark:text-amber-400">{data.toUpdate} ghi đè</span> ·{' '}
                <span className={data.errorRows > 0 ? 'font-semibold text-rose-700 dark:text-rose-400' : undefined}>{data.errorRows} lỗi</span>
              </>
            ) : (
              `Tối đa ${MAX_BULK_EMPLOYEES} nhân viên, các ngày trong ${MAX_RANGE_DAYS} ngày liên tiếp.`
            )}
          </span>
          <div className="flex shrink-0 items-center gap-3">
            <Button variant="outline" onClick={onClose} disabled={commit.isPending}>
              Hủy
            </Button>
            <Button onClick={save} disabled={!data?.canCommit || busy} isLoading={commit.isPending}>
              {data?.canCommit ? `Lưu ${data.validRows} ngày đổi ca` : 'Lưu'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        {/* Một hàng: file mẫu + chọn tệp + tên tệp (cuộn ngang khi hẹp); bộ lọc dòng ghim bên phải. */}
        <div className="flex items-center gap-2 short:gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none py-0.5 short:py-0">
            {templateButton}
            <Button size="sm" className="shrink-0" onClick={chooseFile} disabled={busy} title="Chọn tệp .xlsx hoặc .csv" aria-label="Chọn tệp">
              <FileUp className="h-3.5 w-3.5 sm:mr-1.5" />
              <span className="hidden sm:inline">{file ? 'Chọn tệp khác' : 'Chọn tệp'}</span>
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept={OVERRIDE_IMPORT_ACCEPT}
              aria-label="Tệp nhập đổi ca"
              className="hidden"
              onChange={(e) => {
                pick(e.target.files?.[0]);
                e.target.value = ''; // chọn lại đúng tệp vừa sửa vẫn phải đọc lại
              }}
            />
            {file && (
              <span className="flex min-w-0 items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300" title={file.name}>
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                <span className="min-w-0 truncate">{file.name}</span>
              </span>
            )}
          </div>
          {data && (
            <ChoiceButtons<RowFilter>
              className="shrink-0"
              size="sm"
              ariaLabel="Lọc dòng của tệp"
              value={filter}
              onChange={(next) => {
                setFilter(next);
                setPage(1);
              }}
              options={[
                { value: 'all', label: `Tất cả (${data.totalRows})` },
                { value: 'errors', label: `Dòng lỗi (${data.errorRows})` },
              ]}
            />
          )}
        </div>

        {/* 403 / 409 / lỗi lưu khác. Xung đột: xem trước lại chính tệp này để lấy trạng thái mới nhất. */}
        <TaMutationBanner
          error={commit.error && asTaApiError(commit.error).code !== 'IMPORT_HAS_ERRORS' ? commit.error : null}
          onReloadLatest={file && isTaConcurrencyConflict(commit.error) ? () => { commit.reset(); runPreview(file); } : undefined}
          isReloading={preview.isPending}
        />
        {previewFailed && isTaForbidden(preview.error) && <TaMutationBanner error={preview.error} />}

        {data && data.errorRows > 0 && (
          <p
            role="status"
            className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 short:py-1.5 max-sm:line-clamp-2 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
          >
            Tệp còn <strong>{data.errorRows}</strong> dòng lỗi nên <strong>không dòng nào được lưu</strong>. Sửa các dòng lỗi trong tệp rồi chọn lại tệp.
          </p>
        )}

        {!file ? (
          <EmptyState
            icon={<FileSpreadsheet className="h-6 w-6" />}
            title="Chưa chọn tệp"
            description={`Tải file mẫu, điền mỗi dòng một nhân viên × một ngày × mã mẫu ngày (sheet "Mẫu ngày" có sẵn danh mục), rồi chọn tệp để xem trước. Mỗi tệp tối đa ${MAX_BULK_EMPLOYEES} nhân viên, các ngày nằm trong ${MAX_RANGE_DAYS} ngày liên tiếp.`}
            action={
              <div className="flex items-center gap-2">
                {templateButton}
                <Button size="sm" onClick={chooseFile}>
                  <FileUp className="mr-1.5 h-3.5 w-3.5" /> Chọn tệp
                </Button>
              </div>
            }
          />
        ) : previewFailed && isTaForbidden(preview.error) ? null : (
          <DataGrid
            columns={columns}
            data={pageRows}
            rowKey={(r) => r.id}
            isLoading={preview.isPending}
            isError={previewFailed}
            error={preview.error}
            onRetry={() => runPreview(file)}
            errorTitle="Không đọc được tệp"
            density="compact"
            stickyHeader
            enableToolbar={false}
            gridStorageKey="ta-schedule-override-import"
            rowHighlight={(r) => (r.isValid ? null : { className: 'bg-rose-50/60 dark:bg-rose-950/20' })}
            page={safePage}
            pageSize={pageSize}
            pageSizeOptions={PAGE_SIZE_OPTIONS}
            totalItems={visibleRows.length}
            totalPages={totalPages}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            emptyIcon={<FileSpreadsheet className="h-6 w-6" />}
            emptyTitle={filter === 'errors' ? 'Không có dòng lỗi' : 'Tệp không có dòng nào'}
            emptyDescription={filter === 'errors' ? 'Mọi dòng của tệp đều hợp lệ.' : undefined}
            emptyAction={
              filter === 'errors' ? (
                <Button size="sm" variant="outline" onClick={() => setFilter('all')}>
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Xem tất cả dòng
                </Button>
              ) : undefined
            }
          />
        )}
      </div>
    </SideDrawer>
  );
};
