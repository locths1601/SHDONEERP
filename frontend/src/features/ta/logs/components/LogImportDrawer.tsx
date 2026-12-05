import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileUp, RefreshCw } from 'lucide-react';
import { Button, ChoiceButtons, CustomSelect, EmptyState, SideDrawer } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { TaMutationBanner, asTaApiError, formatDateVi, isTaConcurrencyConflict, isTaForbidden } from '../../shared';
import { LOG_IMPORT_ACCEPT, LOG_IMPORT_MAX_ROWS } from '../constants';
import { useCommitTaLogImport, useDownloadTaLogImportTemplate, usePreviewTaLogImport } from '../hooks/useTaLogs';
import type { TaLogImportRow } from '../types';
import { formatLogTimeVi } from '../utils/logTime';
import { LogImportResultBadge } from './LogBadges';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  legalEntities: LegalEntityLookupDto[];
  /** Pháp nhân đang lọc ở màn gọi — chọn sẵn khi mở. */
  defaultLegalEntityId?: string;
}

type RowFilter = 'all' | 'skipped';

/** Dòng của lưới xem trước: `DataGrid` cần khoá `id` — số dòng trong tệp là duy nhất. */
type GridRow = TaLogImportRow & { id: string };

const PAGE_SIZE_OPTIONS = [25, 50, 100];
const MAX_ROWS_TEXT = LOG_IMPORT_MAX_ROWS.toLocaleString('vi-VN');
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
    minWidth: '260px',
    sortable: false,
    accessorFn: (r) => `${r.result} ${r.message ?? ''}`,
    render: (r) => (
      <div className="flex min-w-0 items-start gap-1.5 py-0.5" data-testid={`ta-log-import-result-${r.rowNumber}`}>
        <LogImportResultBadge result={r.result} />
        {r.message && <span className="min-w-0 whitespace-normal break-words text-xs text-slate-600 dark:text-slate-300">{r.message}</span>}
      </div>
    ),
  },
  {
    key: 'code',
    header: 'Mã chấm công',
    width: '130px',
    sortable: false,
    accessorFn: (r) => r.attendanceCode,
    render: (r) =>
      r.attendanceCode ? <span className="font-mono text-xs text-slate-700 dark:text-slate-200">{r.attendanceCode}</span> : <Dash />,
  },
  {
    key: 'employee',
    header: 'Nhân viên',
    minWidth: '200px',
    sortable: false,
    accessorFn: (r) => `${r.employeeName ?? ''} ${r.employeeCode ?? ''}`.trim(),
    render: (r) =>
      r.employeeId && r.employeeCode ? (
        <EmployeeNameTag employeeId={r.employeeId} name={r.employeeName ?? r.employeeCode} code={r.employeeCode} nameClassName="text-sm" />
      ) : (
        <Dash />
      ),
  },
  {
    key: 'time',
    header: 'Giờ chấm công',
    width: '160px',
    sortable: false,
    accessorFn: (r) => (r.logTime ? formatLogTimeVi(r.logTime) : r.timeText),
    render: (r) =>
      r.logTime ? (
        <span className="whitespace-nowrap font-mono text-xs tabular-nums text-slate-700 dark:text-slate-200">{formatLogTimeVi(r.logTime)}</span>
      ) : r.timeText ? (
        <span className="font-mono text-xs text-rose-700 dark:text-rose-300" title="Nội dung ô thời gian trong tệp">
          {r.timeText}
        </span>
      ) : (
        <Dash />
      ),
  },
];

/**
 * Nhập log chấm công từ Excel / CSV (T06): chọn pháp nhân → tải file mẫu → chọn tệp → xem trước từng dòng (nhận / trùng /
 * mã lạ / ngoài thời gian làm việc / sai dữ liệu) → lưu. Lưu là gửi lại CHÍNH tệp đã xem trước; máy chủ xét lại, ghi các dòng
 * nhận được và bỏ qua các dòng còn lại. Cần quyền `ta.log.import` tại pháp nhân đã chọn.
 */
export const LogImportDrawer: React.FC<Props> = ({ isOpen, onClose, legalEntities, defaultLegalEntityId }) => {
  const preview = usePreviewTaLogImport();
  const commit = useCommitTaLogImport();
  const template = useDownloadTaLogImportTemplate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [legalEntityId, setLegalEntityId] = useState('');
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
    setLegalEntityId(defaultLegalEntityId ?? (legalEntities.length === 1 ? legalEntities[0].id : ''));
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const runPreview = (target: File, le: string) => {
    setPage(1);
    // Có dòng bị bỏ qua thì mở sẵn bộ lọc "Bị bỏ qua" — đó là phần người nhập cần xem trước khi lưu.
    preview.mutate({ file: target, legalEntityId: le }, { onSuccess: (p) => setFilter(p.rejectedRows > 0 ? 'skipped' : 'all') });
  };

  const pick = (picked?: File | null) => {
    if (!picked) return;
    setFile(picked);
    commit.reset();
    if (legalEntityId) runPreview(picked, legalEntityId);
  };

  const changeLegalEntity = (next: string | null) => {
    const le = next ?? '';
    setLegalEntityId(le);
    commit.reset();
    // Mã chấm công chỉ có nghĩa trong một pháp nhân: đổi pháp nhân thì phải xét lại cả tệp.
    if (file && le) runPreview(file, le);
    else preview.reset();
  };

  const data = preview.data;

  const save = () => {
    if (!file || !legalEntityId || !data?.canCommit) return;
    commit.mutate(
      { file, legalEntityId },
      {
        onSuccess: () => onClose(),
        onError: (err) => {
          // Dữ liệu đổi giữa lúc xem trước và lúc lưu (log vừa được ghi từ nguồn khác…): xem trước lại để chỉ ra đúng dòng.
          if (asTaApiError(err).code === 'NOTHING_TO_IMPORT') runPreview(file, legalEntityId);
        },
      }
    );
  };

  const visibleRows = useMemo<GridRow[]>(
    () => (data ? data.rows.filter((r) => filter === 'all' || r.result !== 'Accepted').map((r) => ({ ...r, id: String(r.rowNumber) })) : []),
    [data, filter]
  );
  const totalPages = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(() => visibleRows.slice((safePage - 1) * pageSize, safePage * pageSize), [visibleRows, safePage, pageSize]);

  const busy = preview.isPending || commit.isPending;
  const previewFailed = Boolean(preview.error);
  const previewForbidden = previewFailed && isTaForbidden(preview.error);
  const chooseFile = () => inputRef.current?.click();
  const legalEntityOptions = useMemo(() => legalEntities.map((le) => ({ value: le.id, label: le.name })), [legalEntities]);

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
      title="Nhập log chấm công từ tệp"
      subtitle="Mỗi dòng: mã chấm công × thời gian. Dòng không nhận được bị bỏ qua, các dòng khác vẫn được nhập."
      footer={
        <div className="flex w-full min-w-0 items-center justify-between gap-3">
          <span
            data-testid="ta-log-import-summary"
            className="min-w-0 truncate text-xs tabular-nums text-slate-600 dark:text-slate-300"
            aria-live="polite"
            title={
              data
                ? `${data.duplicateRows} trùng log · ${data.unknownCodeRows} mã lạ · ${data.outsideEmploymentRows} ngoài thời gian làm việc · ${data.invalidRows} sai dữ liệu` +
                  (data.periodLockedRows > 0 ? ` · ${data.periodLockedRows} thuộc kỳ công đã khóa` : '') +
                  (data.fromDate ? ` — log từ ${formatDateVi(data.fromDate)} đến ${formatDateVi(data.toDate)} của ${data.employeeCount} nhân viên` : '')
                : undefined
            }
          >
            {data ? (
              <>
                <strong className="text-slate-900 dark:text-slate-100">{data.totalRows}</strong> dòng ·{' '}
                <span className="text-emerald-700 dark:text-emerald-400">{data.acceptedRows} nhận</span> ·{' '}
                <span className={data.rejectedRows > 0 ? 'font-semibold text-amber-700 dark:text-amber-400' : undefined}>{data.rejectedRows} bỏ qua</span>
              </>
            ) : (
              `Tối đa ${MAX_ROWS_TEXT} dòng, 5 MB mỗi tệp.`
            )}
          </span>
          <div className="flex shrink-0 items-center gap-3">
            <Button variant="outline" onClick={onClose} disabled={commit.isPending}>
              Hủy
            </Button>
            <Button onClick={save} disabled={!data?.canCommit || busy} isLoading={commit.isPending}>
              {data?.canCommit ? `Nhập ${data.acceptedRows} log` : 'Nhập'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        {/* Một hàng: pháp nhân + file mẫu + chọn tệp + tên tệp (cuộn ngang khi hẹp); bộ lọc dòng ghim bên phải. */}
        <div className="flex items-center gap-2 short:gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none py-0.5 short:py-0">
            <div className="w-44 shrink-0 sm:w-56">
              <CustomSelect
                options={legalEntityOptions}
                value={legalEntityId}
                onChange={changeLegalEntity}
                isClearable={false}
                searchable={legalEntities.length > 8}
                size="sm"
                placeholder="Chọn pháp nhân *"
                ariaLabel="Pháp nhân của tệp log"
                title="Mã chấm công được tìm trong hồ sơ chấm công của pháp nhân này"
                disabled={busy}
              />
            </div>
            {templateButton}
            <Button size="sm" className="shrink-0" onClick={chooseFile} disabled={busy} title="Chọn tệp .xlsx hoặc .csv" aria-label="Chọn tệp">
              <FileUp className="h-3.5 w-3.5 sm:mr-1.5" />
              <span className="hidden sm:inline">{file ? 'Chọn tệp khác' : 'Chọn tệp'}</span>
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept={LOG_IMPORT_ACCEPT}
              aria-label="Tệp log chấm công"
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
                { value: 'skipped', label: `Bị bỏ qua (${data.rejectedRows})` },
              ]}
            />
          )}
        </div>

        {/* 403 / 409 / lỗi lưu khác. "Không còn gì để nhập" được xem trước lại ngay nên chỉ cần báo một dòng. */}
        <TaMutationBanner
          error={commit.error}
          onReloadLatest={file && legalEntityId && isTaConcurrencyConflict(commit.error) ? () => { commit.reset(); runPreview(file, legalEntityId); } : undefined}
          isReloading={preview.isPending}
        />
        {previewForbidden && <TaMutationBanner error={preview.error} />}

        {data && data.rejectedRows > 0 && !commit.error && (
          <p
            role="status"
            className={`rounded-md border px-3 py-2 text-xs short:py-1.5 max-sm:line-clamp-2 ${
              data.canCommit
                ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
                : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
            }`}
          >
            {data.canCommit ? (
              <>
                <strong>{data.rejectedRows}</strong> dòng sẽ bị <strong>bỏ qua</strong> (lý do ở từng dòng); <strong>{data.acceptedRows}</strong> dòng còn lại vẫn được nhập.
              </>
            ) : data.duplicateRows === data.totalRows ? (
              <>Mọi dòng của tệp đã có log đúng phút đó — tệp này đã được nhập. Không có log mới nào để nhập.</>
            ) : (
              <>
                <strong>Không có dòng nào nhập được.</strong> Xem lý do ở từng dòng, sửa tệp hoặc khai báo mã chấm công rồi chọn lại tệp.
              </>
            )}
          </p>
        )}

        {!file ? (
          <EmptyState
            icon={<FileSpreadsheet className="h-6 w-6" />}
            title="Chưa chọn tệp"
            description={`Chọn pháp nhân, tải file mẫu, điền mỗi dòng một lần chấm công (mã chấm công, thời gian dd/MM/yyyy HH:mm) rồi chọn tệp để xem trước. Mỗi tệp tối đa ${MAX_ROWS_TEXT} dòng.`}
            action={
              <div className="flex items-center gap-2">
                {templateButton}
                <Button size="sm" onClick={chooseFile}>
                  <FileUp className="mr-1.5 h-3.5 w-3.5" /> Chọn tệp
                </Button>
              </div>
            }
          />
        ) : !legalEntityId ? (
          <EmptyState
            icon={<FileSpreadsheet className="h-6 w-6" />}
            title="Chưa chọn pháp nhân"
            description="Mã chấm công chỉ duy nhất trong một pháp nhân. Chọn pháp nhân của tệp ở ô phía trên để xem trước."
          />
        ) : previewForbidden ? null : (
          <DataGrid
            columns={columns}
            data={pageRows}
            rowKey={(r) => r.id}
            isLoading={preview.isPending}
            isError={previewFailed}
            error={preview.error}
            onRetry={() => runPreview(file, legalEntityId)}
            errorTitle="Không đọc được tệp"
            density="compact"
            stickyHeader
            enableToolbar={false}
            gridStorageKey="ta-log-import"
            rowHighlight={(r) => (r.result === 'Accepted' ? null : { className: 'bg-amber-50/60 dark:bg-amber-950/20' })}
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
            emptyTitle={filter === 'skipped' ? 'Không có dòng nào bị bỏ qua' : 'Tệp không có dòng nào'}
            emptyDescription={filter === 'skipped' ? 'Mọi dòng của tệp đều được nhận.' : undefined}
            emptyAction={
              filter === 'skipped' ? (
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
