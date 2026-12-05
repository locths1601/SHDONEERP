import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, XCircle, AlertTriangle } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { CustomSelect } from '@/components/common/CustomSelect';
import { ChoiceButtons } from '@/components/common/ChoiceButtons';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Textarea } from '@/components/common/Input';
import { BaseDataGrid, type DataGridColumn } from '@/components/common/datagrid/index';
import { FIELD_ERROR, FORM_GRID } from '@/lib/controlSize';
import {
  BulkOperationResult,
  BulkQualityCheckResult,
  BulkQualityCheckRow,
  StaffLookupItem,
} from '../types/studentDirectory';

// ==========================================
// 0. SHARED RESULT SUMMARY
// ==========================================

const BulkResultSummary: React.FC<{ result: BulkOperationResult; successHint: string }> = ({ result, successHint }) => {
  const failedRows = result.results.filter((r) => !r.success);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/40">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div className="min-w-0">
            <div className="font-semibold tabular-nums text-emerald-900 dark:text-emerald-200">
              {result.succeeded} thành công
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-400">{successHint}</div>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 dark:border-rose-800 dark:bg-rose-950/40">
          <XCircle className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
          <div className="min-w-0">
            <div className="font-semibold tabular-nums text-rose-900 dark:text-rose-200">{result.failed} thất bại</div>
            <div className="text-[11px] text-rose-700 dark:text-rose-400">Xung đột hoặc không có quyền</div>
          </div>
        </div>
      </div>

      {failedRows.length > 0 && (
        <ul
          aria-label="Bản ghi cập nhật thất bại"
          className="max-h-[35dvh] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 text-xs dark:divide-slate-800 dark:border-slate-800"
        >
          {failedRows.map((r) => (
            <li key={r.partyId} className="flex items-center gap-2 px-3 py-2">
              <StatusBadge status="Failed" label="Thất bại" tone="danger" size="sm" />
              <span className="shrink-0 font-mono font-medium text-slate-800 dark:text-slate-200">{r.code || r.partyId}</span>
              <span className="min-w-0 flex-1 truncate text-right text-slate-500 dark:text-slate-400" title={r.message ?? undefined}>
                {r.message || r.errorCode || '—'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

// ==========================================
// 1. BULK ASSIGN SALES MODAL
// ==========================================

type AssignRole = 'sales' | 'processing';

const ROLE_OPTIONS: { value: AssignRole; label: string }[] = [
  { value: 'sales', label: 'Sales / Tư vấn (NTV)' },
  { value: 'processing', label: 'Cán bộ xử lý hồ sơ' },
];

interface BulkAssignSalesModalProps {
  isOpen: boolean;
  targetCount: number;
  salesStaff: StaffLookupItem[];
  /** Danh sách nhân sự cho vai trò cán bộ xử lý (mặc định dùng salesStaff). */
  processingStaff?: StaffLookupItem[];
  isLoading: boolean;
  result?: BulkOperationResult | null;
  onClose: () => void;
  onSubmit: (employeeId: string, role: 'sales' | 'processing') => Promise<void>;
}

export const BulkAssignSalesModal: React.FC<BulkAssignSalesModalProps> = ({
  isOpen,
  targetCount,
  salesStaff,
  processingStaff,
  isLoading,
  result,
  onClose,
  onSubmit,
}) => {
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [role, setRole] = useState<AssignRole>('sales');
  const [error, setError] = useState<string | null>(null);
  const staffOptions = role === 'processing' ? (processingStaff ?? salesStaff) : salesStaff;

  useEffect(() => {
    if (isOpen) setError(null);
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmployeeId) {
      setError(role === 'processing' ? 'Vui lòng chọn cán bộ xử lý hồ sơ.' : 'Vui lòng chọn nhân viên Sales phụ trách.');
      return;
    }
    setError(null);
    await onSubmit(selectedEmployeeId, role);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={result ? 'Kết quả phân công hàng loạt' : 'Phân công nhân sự hàng loạt'}
      description={
        result
          ? `Chi tiết kết quả cập nhật cho ${result.total} học viên.`
          : `Gán Sales hoặc cán bộ xử lý cho ${targetCount} học viên đã chọn.`
      }
      size="md"
      isDirty={!result && !isLoading && Boolean(selectedEmployeeId)}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isLoading}>
            {result ? 'Đóng' : 'Hủy'}
          </Button>
          {!result && (
            <Button variant="primary" onClick={handleSubmit} isLoading={isLoading} disabled={!selectedEmployeeId}>
              Xác nhận phân công
            </Button>
          )}
        </>
      }
    >
      {result ? (
        <BulkResultSummary result={result} successHint="Đã cập nhật nhân sự phụ trách" />
      ) : (
        <form onSubmit={handleSubmit} className={FORM_GRID}>
          <ChoiceButtons<AssignRole>
            label="Vai trò phân công"
            required
            value={role}
            options={ROLE_OPTIONS}
            onChange={(v) => {
              setRole(v);
              setSelectedEmployeeId('');
            }}
          />

          <div>
            <CustomSelect
              label={role === 'processing' ? 'Chọn cán bộ xử lý' : 'Chọn nhân viên Sales'}
              required
              searchable
              value={selectedEmployeeId}
              onChange={(v) => {
                setSelectedEmployeeId(v);
                if (v) setError(null);
              }}
              placeholder="-- Chọn nhân viên từ danh sách --"
              options={staffOptions.map((s) => ({
                value: s.id,
                label: `${s.fullName} (${s.employeeCode}) ${s.branchName ? `— ${s.branchName}` : ''}`.trim(),
              }))}
            />
            {error && (
              <p role="alert" className={FIELD_ERROR}>
                {error}
              </p>
            )}
          </div>

          <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-400">
            <p>• Chỉ cập nhật vai trò đang chọn ({role === 'processing' ? 'cán bộ xử lý' : 'Sales phụ trách'}); vai trò còn lại giữ nguyên.</p>
            <p>• Kiểm tra quyền Direct GBAC trên từng bản ghi và ghi nhận nhật ký hệ thống.</p>
          </div>
        </form>
      )}
    </Modal>
  );
};

// ==========================================
// 2. BULK UPDATE STATUS MODAL
// ==========================================

const STATUS_OPTIONS = [
  { value: 'Active', label: 'Hoạt động' },
  { value: 'Inactive', label: 'Ngừng hoạt động' },
];

interface BulkUpdateStatusModalProps {
  isOpen: boolean;
  targetCount: number;
  isLoading: boolean;
  result?: BulkOperationResult | null;
  onClose: () => void;
  onSubmit: (newStatus: string, reason?: string) => Promise<void>;
}

export const BulkUpdateStatusModal: React.FC<BulkUpdateStatusModalProps> = ({
  isOpen,
  targetCount,
  isLoading,
  result,
  onClose,
  onSubmit,
}) => {
  const [newStatus, setNewStatus] = useState('Active');
  const [reason, setReason] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) setConfirmOpen(false);
  }, [isOpen]);

  const submit = async () => {
    await onSubmit(newStatus, reason.trim() || undefined);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Ngừng hoạt động hàng loạt là thao tác nguy hiểm → xác nhận rõ hậu quả trước khi gửi.
    if (newStatus === 'Inactive') {
      setConfirmOpen(true);
      return;
    }
    await submit();
  };

  const statusLabel = STATUS_OPTIONS.find((o) => o.value === newStatus)?.label ?? newStatus;

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={result ? 'Kết quả cập nhật trạng thái' : 'Cập nhật trạng thái hàng loạt'}
        description={
          result
            ? `Chi tiết kết quả cập nhật trạng thái cho ${result.total} học viên.`
            : `Thay đổi trạng thái cho ${targetCount} học viên đã chọn.`
        }
        size="md"
        isDirty={!result && !isLoading && reason.trim().length > 0}
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={isLoading}>
              {result ? 'Đóng' : 'Hủy'}
            </Button>
            {!result && (
              <Button variant={newStatus === 'Inactive' ? 'danger' : 'primary'} onClick={handleSubmit} isLoading={isLoading}>
                Xác nhận thay đổi
              </Button>
            )}
          </>
        }
      >
        {result ? (
          <BulkResultSummary result={result} successHint="Đã cập nhật trạng thái mới" />
        ) : (
          <form onSubmit={handleSubmit} className={FORM_GRID}>
            <CustomSelect
              label="Trạng thái mới"
              required
              value={newStatus}
              onChange={(v) => setNewStatus(v)}
              options={STATUS_OPTIONS}
            />
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Sẽ áp dụng:</span>
              <StatusBadge status={newStatus} label={statusLabel} size="sm" />
            </div>

            <Textarea
              label="Lý do thay đổi (Tùy chọn)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Nhập lý do lưu vào lịch sử hoạt động..."
              rows={3}
              maxLength={500}
              showCharCount
            />
          </form>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Ngừng hoạt động hàng loạt?"
        message={`${targetCount} học viên đã chọn sẽ chuyển sang "Ngừng hoạt động" và không còn xuất hiện trong các danh sách đang hoạt động. Thao tác được ghi vào nhật ký hệ thống.`}
        confirmLabel="Ngừng hoạt động"
        cancelLabel="Quay lại"
        variant="danger"
        isLoading={isLoading}
        onConfirm={async () => {
          await submit();
          setConfirmOpen(false);
        }}
      />
    </>
  );
};

// ==========================================
// 3. BULK QUALITY RESULT MODAL
// ==========================================

const scoreTone = (score: number) => (score >= 80 ? 'success' : score >= 50 ? 'info' : 'warning');

interface BulkQualityResultModalProps {
  isOpen: boolean;
  result?: BulkQualityCheckResult | null;
  onClose: () => void;
}

export const BulkQualityResultModal: React.FC<BulkQualityResultModalProps> = ({ isOpen, result, onClose }) => {
  const columns = useMemo<DataGridColumn<BulkQualityCheckRow>[]>(
    () => [
      {
        id: 'code',
        header: 'Mã HV',
        accessorKey: 'code',
        width: 120,
        cell: ({ row }) => <span className="font-mono font-medium text-sky-600 dark:text-sky-400">{row.code}</span>,
      },
      { id: 'fullName', header: 'Họ và tên', accessorKey: 'fullName', width: 200, minWidth: 160 },
      {
        id: 'completenessScore',
        header: 'Điểm',
        accessorKey: 'completenessScore',
        width: 90,
        align: 'center',
        cell: ({ row }) => (
          <StatusBadge
            status={row.completenessLevel || String(row.completenessScore)}
            label={`${row.completenessScore}đ`}
            tone={scoreTone(row.completenessScore)}
            size="sm"
          />
        ),
      },
      {
        id: 'missingFieldsCsv',
        header: 'Thông tin còn thiếu',
        accessorFn: (r) => r.missingFieldsCsv || 'Đầy đủ',
        width: 260,
        minWidth: 180,
      },
      {
        id: 'warnings',
        header: 'Cảnh báo',
        width: 170,
        accessorFn: (r) =>
          [r.duplicateSeverity ? 'Nghi vấn trùng' : '', r.hasDataAnomaly ? r.anomalySummary || 'Bất thường dữ liệu' : '']
            .filter(Boolean)
            .join(', '),
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            {row.duplicateSeverity && <StatusBadge status="Duplicate" label="Nghi vấn trùng" tone="danger" size="sm" />}
            {row.hasDataAnomaly && (
              <span className="text-amber-500" title={row.anomalySummary || 'Bất thường dữ liệu'}>
                <AlertTriangle className="h-3.5 w-3.5" aria-label={row.anomalySummary || 'Bất thường dữ liệu'} />
              </span>
            )}
          </div>
        ),
      },
    ],
    []
  );

  if (!result) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Báo cáo kiểm tra chất lượng dữ liệu hàng loạt"
      description={`Đã kiểm tra toàn diện chất lượng cho ${result.totalChecked} học viên được chọn.`}
      size="2xl"
      footer={
        <Button variant="primary" onClick={onClose}>
          Đóng
        </Button>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[
            { label: 'Đầy đủ (≥80đ)', value: result.completeCount, cls: 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100' },
            { label: 'Cần bổ sung (50-79đ)', value: result.needsAttentionCount, cls: 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-100' },
            { label: 'Thiếu thông tin (<50đ)', value: result.incompleteCount, cls: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100' },
            { label: 'Nghi vấn trùng', value: result.duplicateCount, cls: 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-100' },
          ].map((tile) => (
            <div key={tile.label} className={`rounded-lg border p-3 short:p-2 ${tile.cls}`}>
              <div className="text-[11px] font-medium opacity-80">{tile.label}</div>
              <div className="text-xl font-bold tabular-nums short:text-lg">{tile.value}</div>
            </div>
          ))}
        </div>

        <div className="flex h-[45dvh] min-h-[200px] flex-col overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
          <BaseDataGrid<BulkQualityCheckRow>
            compact
            data={result.items}
            columns={columns}
            keyExtractor={(r) => r.partyId}
            gridStorageKey="student_bulk_quality_result"
            showStt
            enableToolbar={false}
            enableExcelMode={false}
            enableConditionalFormatting={false}
            enableFooter={false}
            enablePagination={false}
            emptyText="Không có học viên nào trong kết quả kiểm tra."
          />
        </div>
      </div>
    </Modal>
  );
};
