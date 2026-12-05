import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileUp, RefreshCw } from 'lucide-react';
import { Button, ChoiceButtons, EmptyState, SideDrawer, StatusBadge } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { TaMutationBanner, asTaApiError, isTaConcurrencyConflict, isTaForbidden } from '../../shared';
import { ENTITLEMENT_IMPORT_ACCEPT, ENTITLEMENT_IMPORT_MAX_ROWS } from '../constants';
import { useCommitTaEntitlementImport, useDownloadTaEntitlementImportTemplate, usePreviewTaEntitlementImport } from '../hooks/useTaBalance';
import type { TaEntitlementImportRow } from '../types';
import { entitlementPeriodLabel, formatDays } from '../utils/balance';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

type RowFilter = 'all' | 'errors';

/** Dòng của lưới xem trước: `DataGrid` cần khoá `id` — số dòng trong tệp là duy nhất. */
type GridRow = TaEntitlementImportRow & { id: string };

const PAGE_SIZE_OPTIONS = [25, 50, 100];
const Dash = () => <span className="text-xs text-slate-400 dark:text-slate-500">—</span>;
/** Nội dung ô đúng như trong tệp, khi không đọc được thành giá trị. */
const RawCell = ({ text }: { text: string }) => (
  <span className="font-mono text-xs text-rose-700 dark:text-rose-300" title="Nội dung ô trong tệp">
    {text}
  </span>
);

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
    key: 'leaveType',
    header: 'Loại nghỉ',
    minWidth: '160px',
    sortable: false,
    accessorFn: (r) => `${r.leaveTypeCode} ${r.leaveTypeName ?? ''}`.trim(),
    render: (r) =>
      r.leaveTypeCode ? (
        <span className="truncate text-xs text-slate-700 dark:text-slate-200" title={r.leaveTypeName ?? undefined}>
          <span className="font-mono font-semibold">{r.leaveTypeCode}</span>
          {r.leaveTypeName ? ` — ${r.leaveTypeName}` : ''}
        </span>
      ) : (
        <Dash />
      ),
  },
  {
    key: 'period',
    header: 'Kỳ',
    width: '150px',
    sortable: false,
    accessorFn: (r) => `${r.yearText} ${r.monthText}`.trim(),
    render: (r) => {
      if (r.year === null) return r.yearText ? <RawCell text={r.yearText} /> : <Dash />;
      if (r.monthText && r.month === null) return <RawCell text={`${r.year} · tháng ${r.monthText}`} />;
      return (
        <span className="whitespace-nowrap text-xs tabular-nums text-slate-700 dark:text-slate-200">
          {r.year} · {entitlementPeriodLabel(r.month)}
        </span>
      );
    },
  },
  {
    key: 'days',
    header: 'Số ngày',
    width: '96px',
    align: 'right',
    sortable: false,
    accessorFn: (r) => r.days ?? r.daysText,
    render: (r) =>
      r.days !== null ? (
        <span className="font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-100">{formatDays(r.days)}</span>
      ) : r.daysText ? (
        <RawCell text={r.daysText} />
      ) : (
        <Dash />
      ),
  },
  {
    key: 'current',
    header: 'Đang có',
    width: '96px',
    align: 'right',
    sortable: false,
    accessorFn: (r) => r.currentDays ?? '',
    render: (r) =>
      r.action === 'Update' && r.currentDays !== null ? (
        <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300" title="Số ngày đang khai báo — sẽ bị ghi đè">
          {formatDays(r.currentDays)}
        </span>
      ) : (
        <Dash />
      ),
  },
  {
    key: 'note',
    header: 'Ghi chú',
    minWidth: '140px',
    sortable: false,
    accessorFn: (r) => r.note ?? '',
    render: (r) =>
      r.note ? (
        <span className="line-clamp-1 text-xs text-slate-600 dark:text-slate-300" title={r.note}>
          {r.note}
        </span>
      ) : (
        <Dash />
      ),
  },
];

/**
 * Nhập quỹ phép từ Excel / CSV: tải file mẫu → chọn tệp → xem trước từng dòng (thêm mới / ghi đè / lỗi) → lưu.
 * Lưu là gửi lại CHÍNH tệp đã xem trước; máy chủ kiểm tra lại và chỉ ghi khi cả tệp hợp lệ (còn một dòng lỗi thì
 * không dòng nào được lưu). Cần quyền `ta.leave_balance.import` — độc lập với quyền khai báo.
 */
export const EntitlementImportDrawer: React.FC<Props> = ({ isOpen, onClose }) => {
  const preview = usePreviewTaEntitlementImport();
  const commit = useCommitTaEntitlementImport();
  const template = useDownloadTaEntitlementImportTemplate();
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

  const data = preview.data;

  const save = () => {
    if (!file || !data?.canCommit) return;
    commit.mutate(file, {
      onSuccess: onClose,
      onError: (err) => {
        // Dữ liệu đổi giữa lúc xem trước và lúc lưu (loại nghỉ vừa ngừng…): xem trước lại để chỉ ra đúng dòng lỗi.
        if (asTaApiError(err).code === 'IMPORT_HAS_ERRORS') runPreview(file);
      },
    });
  };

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
      title="Nhập quỹ phép từ Excel"
      subtitle="Mỗi dòng: mã nhân viên × mã loại nghỉ × năm × tháng (trống = cả năm) → số ngày. Dòng đã có khai báo sẽ bị ghi đè."
      footer={
        <div className="flex w-full min-w-0 items-center justify-between gap-3">
          <span
            data-testid="ta-entitlement-import-summary"
            className="min-w-0 truncate text-xs tabular-nums text-slate-600 dark:text-slate-300"
            aria-live="polite"
            title={data ? `${data.employeeCount} nhân viên` : undefined}
          >
            {data ? (
              <>
                <strong className="text-slate-900 dark:text-slate-100">{data.totalRows}</strong> dòng ·{' '}
                <span className="text-emerald-700 dark:text-emerald-400">{data.toCreate} thêm mới</span> ·{' '}
                <span className="text-amber-700 dark:text-amber-400">{data.toUpdate} ghi đè</span> ·{' '}
                <span className={data.errorRows > 0 ? 'font-semibold text-rose-700 dark:text-rose-400' : undefined}>{data.errorRows} lỗi</span>
              </>
            ) : (
              `Tối đa ${ENTITLEMENT_IMPORT_MAX_ROWS} dòng mỗi tệp.`
            )}
          </span>
          <div className="flex shrink-0 items-center gap-3">
            <Button variant="outline" onClick={onClose} disabled={commit.isPending}>
              Hủy
            </Button>
            <Button onClick={save} disabled={!data?.canCommit || busy} isLoading={commit.isPending}>
              {data?.canCommit ? `Lưu ${data.validRows} dòng quỹ phép` : 'Lưu'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        {/* Một hàng: file mẫu + chọn tệp + tên tệp (cuộn ngang khi hẹp); bộ lọc dòng ghim bên phải. */}
        <div className="flex items-center gap-2 short:gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-0.5 scrollbar-none short:py-0">
            {templateButton}
            <Button size="sm" className="shrink-0" onClick={chooseFile} disabled={busy} title="Chọn tệp .xlsx hoặc .csv" aria-label="Chọn tệp">
              <FileUp className="h-3.5 w-3.5 sm:mr-1.5" />
              <span className="hidden sm:inline">{file ? 'Chọn tệp khác' : 'Chọn tệp'}</span>
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept={ENTITLEMENT_IMPORT_ACCEPT}
              aria-label="Tệp nhập quỹ phép"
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
          onReloadLatest={
            file && isTaConcurrencyConflict(commit.error)
              ? () => {
                  commit.reset();
                  runPreview(file);
                }
              : undefined
          }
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
            description={`Tải file mẫu, điền mỗi dòng một nhân viên × loại nghỉ × năm (sheet "Loại nghỉ" có sẵn danh mục; để trống cột Tháng nếu cấp cho cả năm), rồi chọn tệp để xem trước. Mỗi tệp tối đa ${ENTITLEMENT_IMPORT_MAX_ROWS} dòng.`}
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
            gridStorageKey="ta-balance-entitlement-import"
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
