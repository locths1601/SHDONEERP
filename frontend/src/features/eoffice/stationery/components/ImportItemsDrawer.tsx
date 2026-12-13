import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileUp } from 'lucide-react';
import { Button, ChoiceButtons, EmptyState, SideDrawer, StatusBadge } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { hrmMoney } from '@/lib/hrmFormat';
import { useCommitStationeryImport, useDownloadStationeryImportTemplate, usePreviewStationeryImport } from '../hooks/useStationery';
import type { StationeryImportRow } from '../types';

type RowFilter = 'all' | 'errors';
type GridRow = StationeryImportRow & { id: string };

const Dash = () => <span className="text-xs text-slate-400 dark:text-slate-500">—</span>;

const columns: Column<GridRow>[] = [
  { key: 'rowNumber', header: 'Dòng', width: '64px', align: 'right', sortable: false, accessorFn: (r) => r.rowNumber,
    render: (r) => <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">{r.rowNumber}</span> },
  { key: 'result', header: 'Kết quả', width: '340px', sortable: false,
    accessorFn: (r) => (r.isValid ? (r.action === 'Update' ? 'Cập nhật' : 'Thêm mới') : `Lỗi ${r.errors.join(' ')}`),
    // Dòng lưới cao cố định: lỗi hiện một dòng (lỗi đầu + "+N"), đủ danh sách trong tooltip và cho trình đọc màn hình.
    render: (r) =>
      r.isValid ? (
        r.action === 'Update'
          ? <StatusBadge status="Update" label="Cập nhật" tone="warning" size="sm" />
          : <StatusBadge status="Create" label="Thêm mới" tone="success" size="sm" />
      ) : (
        <span className="flex min-w-0 items-center gap-1.5" title={r.errors.join('\n')}>
          <StatusBadge status="Error" label="Lỗi" tone="danger" size="sm" />
          <span className="min-w-0 truncate text-xs text-rose-700 dark:text-rose-300">{r.errors[0]}</span>
          {r.errors.length > 1 && <span className="shrink-0 text-xs font-semibold text-rose-700 dark:text-rose-300">+{r.errors.length - 1}</span>}
          <span className="sr-only">{r.errors.join('. ')}</span>
        </span>
      ) },
  { key: 'code', header: 'Mã hàng', width: '130px', sortable: false, accessorFn: (r) => r.code,
    render: (r) => (r.code ? <span className="font-mono text-xs font-semibold">{r.code}</span> : <Dash />) },
  { key: 'name', header: 'Tên hàng', minWidth: '180px', sortable: false, accessorFn: (r) => r.name,
    render: (r) => (r.name ? <span className="truncate text-sm" title={r.name}>{r.name}</span> : <Dash />) },
  { key: 'unit', header: 'ĐVT', width: '80px', sortable: false, accessorFn: (r) => r.unit, render: (r) => (r.unit ? <span className="text-xs">{r.unit}</span> : <Dash />) },
  { key: 'group', header: 'Nhóm', minWidth: '120px', sortable: false, accessorFn: (r) => r.groupName ?? '',
    render: (r) => (r.groupName ? <span className="truncate text-xs" title={r.groupName}>{r.groupName}</span> : <Dash />) },
  { key: 'price', header: 'Đơn giá', width: '110px', align: 'right', sortable: false, accessorFn: (r) => r.unitPrice ?? '',
    render: (r) => (r.unitPrice !== null ? <span className="text-xs tabular-nums">{hrmMoney(r.unitPrice)}</span> : <Dash />) },
  { key: 'min', header: 'Tối thiểu', width: '90px', align: 'right', sortable: false, accessorFn: (r) => r.minStock ?? '',
    render: (r) => (r.minStock !== null ? <span className="text-xs tabular-nums">{r.minStock}</span> : <Dash />) },
];

/**
 * HC-V01 — nhập danh mục văn phòng phẩm từ Excel vào kho của pháp nhân đang chọn: tải file mẫu → chọn tệp → xem trước
 * từng dòng (thêm mới / cập nhật / lỗi) → lưu. Lưu gửi lại chính tệp; còn một dòng lỗi thì không dòng nào được lưu.
 * Không nhập số tồn — tồn chỉ đổi qua phiếu nhập kho / kiểm kê.
 */
export function ImportItemsDrawer({ isOpen, onClose, legalEntityId, legalEntityName }: {
  isOpen: boolean;
  onClose: () => void;
  legalEntityId: string;
  legalEntityName: string;
}) {
  const preview = usePreviewStationeryImport();
  const commit = useCommitStationeryImport();
  const template = useDownloadStationeryImportTemplate();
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
  }, [isOpen, legalEntityId]); // eslint-disable-line react-hooks/exhaustive-deps

  const runPreview = (target: File) => {
    setPage(1);
    preview.mutate({ legalEntityId, file: target }, { onSuccess: (p) => setFilter(p.errorRows > 0 ? 'errors' : 'all') });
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
    commit.mutate({ legalEntityId, file }, {
      onSuccess: onClose,
      onError: (err) => {
        if ((err as { code?: string })?.code === 'IMPORT_HAS_ERRORS') runPreview(file);
      },
    });
  };

  const visibleRows = useMemo<GridRow[]>(
    () => (data ? data.rows.filter((r) => filter === 'all' || !r.isValid).map((r) => ({ ...r, id: String(r.rowNumber) })) : []),
    [data, filter],
  );
  const totalPages = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(() => visibleRows.slice((safePage - 1) * pageSize, safePage * pageSize), [visibleRows, safePage, pageSize]);
  const busy = preview.isPending || commit.isPending;
  const chooseFile = () => inputRef.current?.click();

  const templateButton = (
    <Button variant="outline" size="sm" className="shrink-0" onClick={() => template.mutate()} isLoading={template.isPending} title="Tải file mẫu" aria-label="Tải file mẫu">
      <Download className="h-3.5 w-3.5 sm:mr-1.5" />
      <span className="hidden sm:inline">Tải file mẫu</span>
    </Button>
  );

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={`Nhập danh mục VPP — ${legalEntityName}`}
      subtitle="Mã đã có trong danh mục sẽ được cập nhật tên, nhóm, đơn vị tính, đơn giá, tồn tối thiểu; mã mới được thêm. Không nhập số tồn."
      footer={
        <div className="flex w-full min-w-0 items-center justify-between gap-3">
          <span className="min-w-0 truncate text-xs tabular-nums text-slate-600 dark:text-slate-300" aria-live="polite">
            {data ? (
              <>
                <strong className="text-slate-900 dark:text-slate-100">{data.totalRows}</strong> dòng ·{' '}
                <span className="text-emerald-700 dark:text-emerald-400">{data.toCreate} thêm mới</span> ·{' '}
                <span className="text-amber-700 dark:text-amber-400">{data.toUpdate} cập nhật</span> ·{' '}
                <span className={data.errorRows > 0 ? 'font-semibold text-rose-700 dark:text-rose-400' : undefined}>{data.errorRows} lỗi</span>
              </>
            ) : 'Tối đa 2000 dòng mỗi tệp.'}
          </span>
          <div className="flex shrink-0 items-center gap-3">
            <Button variant="outline" onClick={onClose} disabled={commit.isPending}>Hủy</Button>
            <Button onClick={save} disabled={!data?.canCommit || busy} isLoading={commit.isPending}>
              {data?.canCommit ? `Lưu ${data.validRows} mặt hàng` : 'Lưu'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2 short:gap-1.5">
          <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-0.5 short:py-0">
            {templateButton}
            <Button size="sm" className="shrink-0" onClick={chooseFile} disabled={busy} title="Chọn tệp .xlsx hoặc .csv" aria-label="Chọn tệp">
              <FileUp className="h-3.5 w-3.5 sm:mr-1.5" />
              <span className="hidden sm:inline">{file ? 'Chọn tệp khác' : 'Chọn tệp'}</span>
            </Button>
            <input ref={inputRef} type="file" accept=".xlsx,.csv" aria-label="Tệp danh mục văn phòng phẩm" className="hidden"
              onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
            {file && (
              <span className="flex min-w-0 items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300" title={file.name}>
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                <span className="min-w-0 truncate">{file.name}</span>
              </span>
            )}
          </div>
          {data && (
            <ChoiceButtons<RowFilter> className="shrink-0" size="sm" ariaLabel="Lọc dòng của tệp" value={filter}
              onChange={(next) => { setFilter(next); setPage(1); }}
              options={[{ value: 'all', label: `Tất cả (${data.totalRows})` }, { value: 'errors', label: `Dòng lỗi (${data.errorRows})` }]} />
          )}
        </div>

        <MutationErrorBanner
          error={commit.error && (commit.error as { code?: string }).code !== 'IMPORT_HAS_ERRORS' ? commit.error : null}
          onReloadLatest={file ? () => { commit.reset(); runPreview(file); } : undefined}
          isReloading={preview.isPending}
        />

        {data && data.errorRows > 0 && (
          <p role="status" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 short:py-1.5 max-sm:line-clamp-2 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            Tệp còn <strong>{data.errorRows}</strong> dòng lỗi nên <strong>không dòng nào được lưu</strong>. Sửa các dòng lỗi trong tệp rồi chọn lại tệp.
          </p>
        )}

        {!file ? (
          <EmptyState
            icon={<FileSpreadsheet className="h-6 w-6" />}
            title="Chưa chọn tệp"
            description="Tải file mẫu, điền mỗi dòng một mặt hàng rồi chọn tệp để xem trước."
            action={<div className="flex items-center gap-2">{templateButton}<Button size="sm" onClick={chooseFile}><FileUp className="mr-1.5 h-3.5 w-3.5" /> Chọn tệp</Button></div>}
          />
        ) : (
          <DataGrid
            columns={columns}
            data={pageRows}
            rowKey={(r) => r.id}
            isLoading={preview.isPending}
            isError={Boolean(preview.error)}
            error={preview.error}
            onRetry={() => runPreview(file)}
            errorTitle="Không đọc được tệp"
            density="compact"
            stickyHeader
            enableToolbar={false}
            gridStorageKey="eoffice-stationery-import"
            rowHighlight={(r) => (r.isValid ? null : { className: 'bg-rose-50/60 dark:bg-rose-950/20' })}
            page={safePage}
            pageSize={pageSize}
            pageSizeOptions={[25, 50, 100]}
            totalItems={visibleRows.length}
            totalPages={totalPages}
            onPageChange={setPage}
            onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
            emptyIcon={<FileSpreadsheet className="h-6 w-6" />}
            emptyTitle={filter === 'errors' ? 'Không có dòng lỗi' : 'Tệp không có dòng nào'}
          />
        )}
      </div>
    </SideDrawer>
  );
}
