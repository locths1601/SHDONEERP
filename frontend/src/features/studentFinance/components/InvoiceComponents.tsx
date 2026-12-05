import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CalendarDays, CircleDot, FileText, Pencil, Receipt, School, Trash2, Upload } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { IconButton } from '@/components/common/IconButton';
import { CustomSelect } from '@/components/common/CustomSelect';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import type { DataGridGroupOption } from '@/components/common/datagrid/index';
import { EmptyState } from '@/components/common/EmptyState';
import { DatePicker, Input, Textarea } from '@/components/common/Input';
import { MutationErrorBanner, QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { ServerPagination } from '@/components/common/ServerPagination';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { FIELD_LABEL } from '@/lib/controlSize';
import { formatDateOnly } from '@/lib/utils';
import { useItemLookup } from '../../system-reference-data/hooks/useItems';
import { studentDirectoryService } from '../../studentDirectory/services/studentDirectoryService';
import { useAttachInvoiceDocument, useChangeInvoiceStatus, useDeleteInvoice, useReloadFinance, useSaveInvoice } from '../hooks';
import {
  FINANCE_CATALOGS,
  INVOICE_STATUS_OPTIONS,
  InvoiceStatus,
  StudentSchoolInvoice,
  formatMoney,
  isPaymentStatus,
} from '../types';

const toDateInput = (v?: string | null) => (v ? v.slice(0, 10) : '');
/** Ngày hôm nay theo giờ máy (không dùng UTC để tránh lệch ngày ở GMT+7). */
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const STATUS_TONE_MAP: Record<InvoiceStatus, 'neutral' | 'info' | 'warning' | 'success'> = {
  NotReceived: 'neutral',
  Received: 'info',
  AwaitingPayment: 'warning',
  Paid: 'success',
  SchoolConfirmed: 'success',
};

export const invoiceStatusLabel = (status: InvoiceStatus) =>
  INVOICE_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status;

export const InvoiceStatusBadge: React.FC<{ status: InvoiceStatus }> = ({ status }) => (
  <StatusBadge status={status} tone={STATUS_TONE_MAP[status] ?? 'neutral'} label={invoiceStatusLabel(status)} size="sm" />
);

/** Mô tả hạn thanh toán: quá hạn / đến hạn hôm nay / còn N ngày (bỏ qua khi đã thanh toán). */
const dueHint = (invoice: StudentSchoolInvoice): string | null => {
  if (!invoice.dueDate || isPaymentStatus(invoice.status)) return null;
  const days = invoice.daysToDue ?? null;
  if (days === null) return null;
  if (invoice.isOverdue) return `Quá hạn ${Math.abs(days)} ngày`;
  return days === 0 ? 'Đến hạn hôm nay' : `Còn ${days} ngày`;
};

/** Ô hạn thanh toán (1 dòng): quá hạn (đỏ), ≤ 7 ngày (vàng). */
export const InvoiceDueCell: React.FC<{ invoice: StudentSchoolInvoice }> = ({ invoice }) => {
  if (!invoice.dueDate) return <span className="text-slate-400">—</span>;
  const hint = dueHint(invoice);
  const days = invoice.daysToDue ?? null;
  return (
    <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
      <span className={invoice.isOverdue ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-700 dark:text-slate-200'}>
        {formatDateOnly(invoice.dueDate)}
      </span>
      {hint && (
        <span
          className={`text-[11px] ${
            invoice.isOverdue ? 'text-rose-600 dark:text-rose-400' : days !== null && days <= 7 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'
          }`}
        >
          {hint}
        </span>
      )}
    </span>
  );
};

// ---------------------------------------------------------------------------
// Form ghi nhận / sửa invoice
// ---------------------------------------------------------------------------

interface EditorProps {
  isOpen: boolean;
  partyId: string;
  invoice?: StudentSchoolInvoice | null;
  onClose: () => void;
}

export const InvoiceEditorModal: React.FC<EditorProps> = ({ isOpen, partyId, invoice, onClose }) => {
  const schools = useItemLookup(FINANCE_CATALOGS.targetSchool);
  const intakes = useItemLookup(FINANCE_CATALOGS.intakeTerm);
  const save = useSaveInvoice();
  const reload = useReloadFinance();
  const [reloading, setReloading] = useState(false);
  const isEdit = Boolean(invoice);

  const [form, setForm] = useState({
    targetSchoolItemId: '',
    intakeTermItemId: '',
    invoiceNumber: '',
    receivedDate: '',
    dueDate: '',
    currency: 'KRW',
    amount: '',
    exchangeRate: '',
    exchangeRateDate: '',
    exchangeRateSource: '',
    note: '',
    status: 'Received' as InvoiceStatus,
  });

  useEffect(() => {
    if (!isOpen) return;
    save.reset();
    setForm({
      targetSchoolItemId: invoice?.targetSchoolItemId ?? '',
      intakeTermItemId: invoice?.intakeTermItemId ?? '',
      invoiceNumber: invoice?.invoiceNumber ?? '',
      receivedDate: toDateInput(invoice?.receivedDate) || (invoice ? '' : todayIso()),
      dueDate: toDateInput(invoice?.dueDate),
      currency: invoice?.currency ?? 'KRW',
      amount: invoice?.amount != null ? String(invoice.amount) : '',
      exchangeRate: invoice?.exchangeRate != null ? String(invoice.exchangeRate) : '',
      exchangeRateDate: toDateInput(invoice?.exchangeRateDate),
      exchangeRateSource: invoice?.exchangeRateSource ?? '',
      note: invoice?.note ?? '',
      status: invoice?.status ?? 'Received',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, invoice]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const setVal = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const amount = form.amount ? Number(form.amount) : null;
  const rate = form.exchangeRate ? Number(form.exchangeRate) : null;
  const vndPreview = useMemo(() => {
    if (amount === null || Number.isNaN(amount)) return null;
    if (form.currency === 'VND') return Math.round(amount);
    if (rate === null || Number.isNaN(rate)) return null;
    return Math.round(amount * rate);
  }, [amount, rate, form.currency]);

  const needsDetails = form.status !== 'NotReceived';
  const invalid =
    (amount !== null && (Number.isNaN(amount) || amount <= 0)) ||
    (rate !== null && (Number.isNaN(rate) || rate <= 0)) ||
    (needsDetails && (!form.invoiceNumber.trim() || amount === null || !form.dueDate)) ||
    (form.receivedDate && form.dueDate && form.dueDate < form.receivedDate);

  const submit = async () => {
    try {
      await save.mutateAsync({
        partyId,
        invoiceId: invoice?.id,
        payload: {
          targetSchoolItemId: form.targetSchoolItemId || null,
          intakeTermItemId: form.intakeTermItemId || null,
          invoiceNumber: form.invoiceNumber.trim() || null,
          receivedDate: form.receivedDate || null,
          dueDate: form.dueDate || null,
          currency: form.currency,
          amount,
          exchangeRate: form.currency === 'VND' ? null : rate,
          exchangeRateDate: form.exchangeRateDate || null,
          exchangeRateSource: form.exchangeRateSource.trim() || null,
          note: form.note.trim() || null,
          status: isEdit ? null : form.status,
          rowVersion: invoice?.rowVersion ?? null,
        },
      });
      onClose();
    } catch {
      /* toast trong hook; banner lỗi/409 hiển thị trong form */
    }
  };

  /** 409: tải lại dữ liệu mới nhất rồi đóng form để người dùng mở lại với phiên bản mới (giữ ngữ cảnh qua thông báo). */
  const reloadLatest = async () => {
    setReloading(true);
    try {
      await reload();
    } finally {
      setReloading(false);
      onClose();
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? 'Sửa invoice học phí' : 'Ghi nhận invoice học phí trường'}
      description="Số tiền gốc theo invoice được giữ nguyên; VNĐ = số tiền × tỷ giá, làm tròn đến đồng."
      size="lg"
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>Huỷ</Button>
          <Button variant="primary" onClick={submit} isLoading={save.isPending} disabled={Boolean(invalid)}>
            {isEdit ? 'Lưu thay đổi' : 'Ghi nhận'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <MutationErrorBanner error={save.error} onReloadLatest={isEdit ? reloadLatest : undefined} isReloading={reloading} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div>
            <label className={FIELD_LABEL} htmlFor="inv-school">Trường</label>
            <CustomSelect
              id="inv-school"
              size="md"
              value={form.targetSchoolItemId}
              onChange={setVal('targetSchoolItemId')}
              placeholder="— Theo hồ sơ học viên —"
              options={[
                { value: '', label: '— Theo hồ sơ học viên —' },
                ...(schools.data ?? []).map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
            {(schools.data ?? []).length === 0 && <p className="text-[11px] text-slate-400 mt-1">Danh mục trường Hàn Quốc chưa có dữ liệu.</p>}
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor="inv-intake">Kỳ nhập học</label>
            <CustomSelect
              id="inv-intake"
              size="md"
              value={form.intakeTermItemId}
              onChange={setVal('intakeTermItemId')}
              placeholder="— Theo hồ sơ học viên —"
              options={[
                { value: '', label: '— Theo hồ sơ học viên —' },
                ...(intakes.data ?? []).map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
          </div>
          {!isEdit && (
            <div>
              <label className={FIELD_LABEL} htmlFor="inv-status">Trạng thái</label>
              <CustomSelect
                id="inv-status"
                size="md"
                value={form.status}
                onChange={setVal('status')}
                options={INVOICE_STATUS_OPTIONS.filter((o) => !isPaymentStatus(o.value)).map((o) => ({ value: o.value, label: o.label }))}
              />
            </div>
          )}
          <Input
            id="inv-number"
            label="Số invoice"
            required={needsDetails}
            maxLength={100}
            value={form.invoiceNumber}
            onChange={set('invoiceNumber')}
          />
          <DatePicker
            id="inv-received"
            label="Ngày nhận invoice"
            maxDate={todayIso()}
            value={form.receivedDate}
            onChange={setVal('receivedDate')}
            size="md"
          />
          <DatePicker
            id="inv-due"
            label="Hạn thanh toán"
            required={needsDetails}
            minDate={form.receivedDate || undefined}
            value={form.dueDate}
            onChange={setVal('dueDate')}
            size="md"
          />
          <div className="grid grid-cols-[100px_1fr] gap-2">
            <div>
              <label className={FIELD_LABEL} htmlFor="inv-currency">Tiền tệ</label>
              <CustomSelect
                id="inv-currency"
                size="md"
                value={form.currency}
                onChange={setVal('currency')}
                options={[
                  { value: 'KRW', label: 'KRW' },
                  { value: 'USD', label: 'USD' },
                  { value: 'VND', label: 'VND' },
                ]}
              />
            </div>
            <Input
              id="inv-amount"
              label="Số tiền theo invoice"
              required={needsDetails}
              type="number"
              min={0}
              inputMode="decimal"
              value={form.amount}
              onChange={set('amount')}
              suffix={form.currency}
            />
          </div>
          {form.currency !== 'VND' && (
            <>
              <Input
                id="inv-rate"
                label={`Tỷ giá (${form.currency} → VNĐ)`}
                type="number"
                min={0}
                inputMode="decimal"
                value={form.exchangeRate}
                onChange={set('exchangeRate')}
              />
              <div className="grid grid-cols-2 gap-2">
                <DatePicker
                  id="inv-rate-date"
                  label="Ngày tỷ giá"
                  value={form.exchangeRateDate}
                  onChange={setVal('exchangeRateDate')}
                  size="md"
                />
                <Input
                  id="inv-rate-src"
                  label="Nguồn tỷ giá"
                  maxLength={200}
                  placeholder="VD: Vietcombank"
                  value={form.exchangeRateSource}
                  onChange={set('exchangeRateSource')}
                />
              </div>
            </>
          )}
          <div className="sm:col-span-2 rounded-md bg-slate-50 dark:bg-slate-800/60 px-3 py-2 flex items-center justify-between text-xs">
            <span className="text-slate-500">Thành tiền (VNĐ)</span>
            <strong className="tabular-nums text-sm text-slate-900 dark:text-slate-100">{vndPreview === null ? 'Chưa đủ dữ liệu quy đổi' : formatMoney(vndPreview)}</strong>
          </div>
          <div className="sm:col-span-2">
            <Textarea id="inv-note" label="Ghi chú" rows={2} maxLength={1000} value={form.note} onChange={set('note')} />
          </div>
        </div>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// Đổi trạng thái (xác nhận thanh toán do Kế toán)
// ---------------------------------------------------------------------------

interface StatusProps {
  invoice: StudentSchoolInvoice | null;
  canManage: boolean;
  canConfirmPayment: boolean;
  onClose: () => void;
}

export const InvoiceStatusModal: React.FC<StatusProps> = ({ invoice, canManage, canConfirmPayment, onClose }) => {
  const change = useChangeInvoiceStatus();
  const reload = useReloadFinance();
  const [reloading, setReloading] = useState(false);
  const [status, setStatus] = useState<InvoiceStatus>('Received');
  const [transferDate, setTransferDate] = useState('');

  useEffect(() => {
    if (!invoice) return;
    change.reset();
    setStatus(invoice.status);
    setTransferDate(toDateInput(invoice.transferDate) || todayIso());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoice]);

  if (!invoice) return null;
  const currentIsPaid = isPaymentStatus(invoice.status);
  const options = INVOICE_STATUS_OPTIONS.filter((o) => {
    if (isPaymentStatus(o.value) || currentIsPaid) return canConfirmPayment;
    return canManage;
  });
  const needsTransfer = isPaymentStatus(status);

  const submit = async () => {
    try {
      await change.mutateAsync({
        invoiceId: invoice.id,
        status,
        transferDate: needsTransfer ? transferDate : null,
        rowVersion: invoice.rowVersion ?? null,
      });
      onClose();
    } catch {
      /* toast trong hook; banner lỗi/409 hiển thị trong hộp thoại */
    }
  };

  /** 409: invoice đã bị người khác cập nhật → tải lại danh sách và đóng hộp thoại để mở lại với rowVersion mới. */
  const reloadLatest = async () => {
    setReloading(true);
    try {
      await reload();
    } finally {
      setReloading(false);
      onClose();
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Cập nhật trạng thái invoice"
      description={`Invoice ${invoice.invoiceNumber || '(chưa có số)'}${invoice.studentFullName ? ` · ${invoice.studentFullName}` : ''}`}
      size="sm"
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <Button variant="secondary" onClick={onClose} disabled={change.isPending}>Huỷ</Button>
          <Button variant="primary" onClick={submit} isLoading={change.isPending}
            disabled={options.length === 0 || (needsTransfer && !transferDate) || (status === invoice.status && status !== 'Paid')}>
            Cập nhật
          </Button>
        </div>
      }
    >
      <div className="space-y-3 text-xs">
        <MutationErrorBanner error={change.error} onReloadLatest={reloadLatest} isReloading={reloading} />
        {options.length === 0 ? (
          <p className="text-amber-700 dark:text-amber-300 flex gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
            Invoice đã thanh toán. Chỉ người có quyền xác nhận thanh toán (Kế toán) được thay đổi trạng thái.</p>
        ) : (
          <>
            <div>
              <label className={FIELD_LABEL} htmlFor="inv-st">Trạng thái</label>
              <CustomSelect
                id="inv-st"
                size="md"
                value={status}
                onChange={(v) => setStatus(v as InvoiceStatus)}
                options={options.map((o) => ({ value: o.value, label: o.label }))}
              />
            </div>
            {needsTransfer && (
              <DatePicker
                id="inv-transfer"
                label="Ngày chuyển tiền cho trường"
                required
                maxDate={todayIso()}
                value={transferDate}
                onChange={(v) => setTransferDate(v)}
                size="md"
              />
            )}
            {!canConfirmPayment && (
              <p className="text-[11px] text-slate-500">"Đã thanh toán" và "Trường đã xác nhận" do Kế toán xác nhận.</p>
            )}
          </>
        )}
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// Bảng invoice (dùng chung cho tab học viên & trang danh sách) — DataGrid chuẩn (BaseDataGrid)
// ---------------------------------------------------------------------------

const NO_SCHOOL = 'Chưa chốt trường';
const NO_INTAKE = 'Chưa có kỳ';

/** Gom nhóm: Trạng thái · Trường · Kỳ nhập học. */
export const INVOICE_GROUP_OPTIONS: DataGridGroupOption[] = [
  {
    key: 'status',
    label: 'Trạng thái',
    icon: CircleDot,
    getGroupKey: (row: StudentSchoolInvoice) => row.status,
    getGroupLabel: (row: StudentSchoolInvoice) => invoiceStatusLabel(row.status),
    groupOrder: INVOICE_STATUS_OPTIONS.map((o) => o.value),
  },
  {
    key: 'school',
    label: 'Trường',
    icon: School,
    getGroupKey: (row: StudentSchoolInvoice) => row.targetSchoolItemId || 'none',
    getGroupLabel: (row: StudentSchoolInvoice) => row.targetSchoolName || NO_SCHOOL,
  },
  {
    key: 'intake',
    label: 'Kỳ nhập học',
    icon: CalendarDays,
    getGroupKey: (row: StudentSchoolInvoice) => row.intakeTermItemId || 'none',
    getGroupLabel: (row: StudentSchoolInvoice) => row.intakeTermName || NO_INTAKE,
  },
];

export interface InvoiceTablePagination {
  page: number;
  pageSize: number;
  totalItems: number;
  pageSizeOptions?: number[];
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  isFetching?: boolean;
}

interface TableProps {
  items: StudentSchoolInvoice[];
  showStudent?: boolean;
  canManage: boolean;
  canConfirmPayment: boolean;
  onEdit: (invoice: StudentSchoolInvoice) => void;
  onChangeStatus: (invoice: StudentSchoolInvoice) => void;
  onOpenStudent?: (partyId: string) => void;
  /** Khoá lưu cấu hình lưới theo người dùng (độ rộng/ẩn/ghim cột, tô màu…). */
  gridStorageKey?: string;
  isLoading?: boolean;
  isError?: boolean;
  error?: unknown;
  onRetry?: () => void;
  errorTitle?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  /** Toolbar 1 hàng tích hợp vào lưới (tìm kiếm, chip lọc nhanh…). */
  toolbarExtraLeft?: React.ReactNode;
  toolbarExtraRight?: React.ReactNode;
  /** Phân trang phía máy chủ. */
  pagination?: InvoiceTablePagination;
}

const downloadDoc = (id: string, name: string) => {
  studentDirectoryService.downloadDocument(id, name).catch(() => undefined);
};

export const InvoiceTable: React.FC<TableProps> = ({
  items,
  showStudent,
  canManage,
  canConfirmPayment,
  onEdit,
  onChangeStatus,
  onOpenStudent,
  gridStorageKey = 'student_invoices_tab',
  isLoading,
  isError,
  error,
  onRetry,
  errorTitle = 'Không tải được danh sách invoice',
  emptyTitle = 'Chưa có invoice học phí trường',
  emptyDescription,
  emptyAction,
  toolbarExtraLeft,
  toolbarExtraRight,
  pagination,
}) => {
  const remove = useDeleteInvoice();
  const attach = useAttachInvoiceDocument();
  const fileRef = useRef<HTMLInputElement>(null);
  const isTableLayout = useMediaQuery('(min-width: 768px)');
  const [pending, setPending] = useState<{ invoiceId: string; kind: 'invoice' | 'payment-proof' } | null>(null);
  const [toDelete, setToDelete] = useState<StudentSchoolInvoice | null>(null);

  const pickFile = (invoiceId: string, kind: 'invoice' | 'payment-proof') => {
    setPending({ invoiceId, kind });
    fileRef.current?.click();
  };

  /** Các nút chứng từ (tải xuống / đính kèm) — dùng chung cho lưới và thẻ mobile. */
  const renderDocs = (inv: StudentSchoolInvoice) => {
    const locked = isPaymentStatus(inv.status);
    return (
      <span className="inline-flex items-center gap-1">
        {inv.invoiceDocumentId ? (
          <Button size="xs" variant="ghost" className="text-emerald-700 dark:text-emerald-400 px-1.5"
            icon={<Receipt className="w-3.5 h-3.5" aria-hidden />}
            title={`Tải invoice ${inv.invoiceDocumentFileName ?? ''}`}
            onClick={(e) => { e.stopPropagation(); downloadDoc(inv.invoiceDocumentId as string, inv.invoiceDocumentFileName || 'invoice.pdf'); }}>
            Invoice
          </Button>
        ) : canManage && !locked ? (
          <Button size="xs" variant="ghost" className="text-slate-500 px-1.5" disabled={attach.isPending}
            icon={<Upload className="w-3.5 h-3.5" aria-hidden />}
            onClick={(e) => { e.stopPropagation(); pickFile(inv.id, 'invoice'); }}>
            Invoice
          </Button>
        ) : null}
        {inv.paymentProofDocumentId ? (
          <Button size="xs" variant="ghost" className="text-emerald-700 dark:text-emerald-400 px-1.5"
            icon={<FileText className="w-3.5 h-3.5" aria-hidden />}
            title={`Tải chứng từ chuyển khoản ${inv.paymentProofFileName ?? ''}`}
            onClick={(e) => { e.stopPropagation(); downloadDoc(inv.paymentProofDocumentId as string, inv.paymentProofFileName || 'chung-tu.pdf'); }}>
            Chứng từ CK
          </Button>
        ) : canConfirmPayment ? (
          <Button size="xs" variant="ghost" className="text-slate-500 px-1.5" disabled={attach.isPending}
            icon={<Upload className="w-3.5 h-3.5" aria-hidden />}
            onClick={(e) => { e.stopPropagation(); pickFile(inv.id, 'payment-proof'); }}>
            Chứng từ CK
          </Button>
        ) : null}
      </span>
    );
  };

  const renderActions = (inv: StudentSchoolInvoice) => {
    const locked = isPaymentStatus(inv.status);
    return (
      <span className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
        {(canManage || canConfirmPayment) && (
          <Button size="xs" variant="secondary" onClick={(e) => { e.stopPropagation(); onChangeStatus(inv); }}>Trạng thái</Button>
        )}
        {canManage && !locked && (
          <>
            <IconButton size="xs" icon={Pencil} label={`Sửa invoice ${inv.invoiceNumber ?? ''}`.trim()}
              onClick={(e) => { e.stopPropagation(); onEdit(inv); }} />
            <IconButton size="xs" icon={Trash2} label={`Xoá invoice ${inv.invoiceNumber ?? ''}`.trim()}
              className="text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
              onClick={(e) => { e.stopPropagation(); setToDelete(inv); }} />
          </>
        )}
      </span>
    );
  };

  const columns = useMemo<Column<StudentSchoolInvoice>[]>(() => {
    const cols: Column<StudentSchoolInvoice>[] = [];
    if (showStudent) {
      cols.push({
        key: 'student',
        header: 'Học viên',
        minWidth: 200,
        width: 220,
        stickyLeft: true,
        accessorFn: (r) => [r.studentFullName, r.studentCode].filter(Boolean).join(' · '),
        filterType: 'text',
        render: (r) => (
          <div className="min-w-0 leading-tight">
            <Button
              variant="link"
              size="xs"
              className="h-auto p-0 font-medium text-sky-700 dark:text-sky-400 max-w-full truncate justify-start"
              title={`Mở hồ sơ ${r.studentFullName ?? ''}`}
              onClick={(e) => { e.stopPropagation(); onOpenStudent?.(r.partyId); }}
            >
              <span className="truncate">{r.studentFullName || '—'}</span>
            </Button>
            {r.studentCode && <div className="text-[11px] text-slate-400 font-mono truncate">{r.studentCode}</div>}
          </div>
        ),
      });
    }
    cols.push(
      {
        key: 'invoiceNumber',
        header: 'Số invoice',
        width: 140,
        accessorFn: (r) => r.invoiceNumber || '',
        filterType: 'text',
        render: (r) => <span className="font-mono text-slate-800 dark:text-slate-100">{r.invoiceNumber || '—'}</span>,
      },
      {
        key: 'targetSchoolName',
        header: 'Trường',
        minWidth: 160,
        width: 200,
        accessorFn: (r) => r.targetSchoolName || NO_SCHOOL,
        filterType: 'text',
        render: (r) =>
          r.targetSchoolName ? (
            <span className="block truncate text-slate-700 dark:text-slate-200" title={r.targetSchoolName}>{r.targetSchoolName}</span>
          ) : (
            <span className="italic text-slate-400">{NO_SCHOOL}</span>
          ),
      },
      {
        key: 'status',
        header: 'Trạng thái',
        width: 160,
        accessorFn: (r) => invoiceStatusLabel(r.status),
        filterType: 'enum',
        filterOptions: INVOICE_STATUS_OPTIONS.map((o) => ({ value: o.label, label: o.label })),
        render: (r) => (
          <span
            title={[
              r.transferDate ? `Chuyển tiền ${formatDateOnly(r.transferDate)}` : '',
              r.paymentConfirmedByName ? `Xác nhận: ${r.paymentConfirmedByName}` : '',
            ].filter(Boolean).join(' · ') || undefined}
          >
            <InvoiceStatusBadge status={r.status} />
          </span>
        ),
      },
      {
        key: 'amountVnd',
        header: 'Thành tiền (VNĐ)',
        width: 160,
        align: 'right',
        accessorFn: (r) => r.amountVnd ?? null,
        filterType: 'currency',
        render: (r) => (
          <span
            className="tabular-nums font-semibold text-slate-900 dark:text-slate-100"
            title={
              r.exchangeRate != null && r.currency !== 'VND'
                ? `Tỷ giá ${new Intl.NumberFormat('vi-VN').format(r.exchangeRate)}${r.exchangeRateDate ? ` ngày ${formatDateOnly(r.exchangeRateDate)}` : ''}${r.exchangeRateSource ? ` · ${r.exchangeRateSource}` : ''}`
                : undefined
            }
          >
            {formatMoney(r.amountVnd)}
          </span>
        ),
      },
      {
        key: 'dueDate',
        header: 'Hạn thanh toán',
        width: 190,
        accessorFn: (r) => r.dueDate || '',
        filterType: 'date',
        render: (r) => <InvoiceDueCell invoice={r} />,
      },
      {
        key: 'amount',
        header: 'Số tiền',
        width: 150,
        align: 'right',
        accessorFn: (r) => r.amount ?? null,
        filterType: 'number',
        render: (r) => <span className="tabular-nums">{formatMoney(r.amount, r.currency)}</span>,
      },
      {
        key: 'intakeTermName',
        header: 'Kỳ nhập học',
        // Tab Tài chính trong drawer: ẩn mặc định để Trạng thái / Thành tiền hiện ngay (bật lại ở chọn cột).
        hidden: !showStudent,
        width: 120,
        accessorFn: (r) => r.intakeTermName || '',
        filterType: 'text',
        render: (r) => <span className="text-slate-600 dark:text-slate-300">{r.intakeTermName || '—'}</span>,
      },
      {
        key: 'receivedDate',
        header: 'Ngày nhận',
        // Tab Tài chính trong drawer: ẩn mặc định để Trạng thái / Thành tiền hiện ngay (bật lại ở chọn cột).
        hidden: !showStudent,
        width: 110,
        accessorFn: (r) => r.receivedDate || '',
        filterType: 'date',
        render: (r) => <span className="tabular-nums text-slate-600 dark:text-slate-300">{r.receivedDate ? formatDateOnly(r.receivedDate) : '—'}</span>,
      },
      {
        key: 'transferDate',
        header: 'Ngày chuyển tiền',
        width: 120,
        hidden: true,
        accessorFn: (r) => r.transferDate || '',
        filterType: 'date',
        render: (r) => <span className="tabular-nums">{r.transferDate ? formatDateOnly(r.transferDate) : '—'}</span>,
      },
      {
        key: 'documents',
        header: 'Chứng từ',
        width: 200,
        sortable: false,
        accessorFn: (r) => [r.invoiceDocumentFileName, r.paymentProofFileName].filter(Boolean).join(' · '),
        render: (r) => renderDocs(r),
      },
      {
        key: 'actions',
        header: 'Thao tác',
        width: 160,
        align: 'right',
        stickyRight: true,
        render: (r) => renderActions(r),
      },
    );
    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showStudent, canManage, canConfirmPayment, attach.isPending, onOpenStudent, onEdit, onChangeStatus]);

  const fileInputEl = (
    <input ref={fileRef} type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png" aria-label="Chọn tệp đính kèm invoice"
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f && pending) attach.mutate({ ...pending, file: f });
        e.target.value = '';
        setPending(null);
      }} />
  );

  const confirmDialogEl = (
    <ConfirmDialog
      isOpen={Boolean(toDelete)}
      onClose={() => setToDelete(null)}
      title="Xoá invoice"
      description={`Xoá invoice ${toDelete?.invoiceNumber || '(chưa có số)'}${toDelete?.studentFullName ? ` của ${toDelete.studentFullName}` : ''}? Thao tác không hoàn tác; invoice đã thanh toán không xoá được.`}
      variant="danger"
      confirmLabel="Xoá"
      onConfirm={() => {
        if (toDelete) remove.mutate(toDelete.id);
        setToDelete(null);
      }}
    />
  );

  if (!isTableLayout) {
    const hasToolbar = Boolean(toolbarExtraLeft || toolbarExtraRight);
    return (
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs w-full min-w-0">
        {fileInputEl}
        {hasToolbar && (
          <div className="flex items-center gap-1.5 h-11 px-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1 overflow-x-auto scrollbar-none min-w-0 flex-1 py-0.5">{toolbarExtraLeft}</div>
            {toolbarExtraRight && <div className="flex items-center gap-1 shrink-0">{toolbarExtraRight}</div>}
          </div>
        )}
        {isLoading ? (
          <TableSkeleton rows={6} cols={3} />
        ) : isError ? (
          <QueryErrorState error={error} onRetry={onRetry} title={errorTitle} />
        ) : items.length === 0 ? (
          <EmptyState icon={<Receipt className="h-6 w-6" />} title={emptyTitle} description={emptyDescription} action={emptyAction} className="border-0 p-6" />
        ) : (
          <div className="space-y-2 p-2">
            {items.map((inv) => (
              <div
                key={inv.id}
                className={`rounded-xl border p-3 space-y-2 text-xs ${
                  inv.isOverdue
                    ? 'border-rose-200 bg-rose-50/40 dark:border-rose-900/50 dark:bg-rose-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    {showStudent && (
                      <Button
                        variant="link"
                        size="xs"
                        className="h-auto p-0 text-sm font-semibold text-sky-700 dark:text-sky-400 max-w-full justify-start"
                        onClick={() => onOpenStudent?.(inv.partyId)}
                      >
                        <span className="truncate">{inv.studentFullName || '—'}</span>
                      </Button>
                    )}
                    <div className="font-mono text-slate-700 dark:text-slate-200 font-semibold">
                      {inv.invoiceNumber || '(Chưa có số invoice)'}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {inv.targetSchoolName || NO_SCHOOL}
                      {inv.intakeTermName ? ` · Kỳ ${inv.intakeTermName}` : ''}
                    </div>
                  </div>
                  <InvoiceStatusBadge status={inv.status} />
                </div>

                <div className="grid grid-cols-2 gap-2 border-t border-slate-100 dark:border-slate-800 pt-2">
                  <div className="min-w-0">
                    <span className="block text-[11px] uppercase tracking-wider text-slate-400">Hạn thanh toán</span>
                    <InvoiceDueCell invoice={inv} />
                  </div>
                  <div className="text-right">
                    <span className="block text-[11px] uppercase tracking-wider text-slate-400">Thành tiền</span>
                    <div className="font-bold tabular-nums text-slate-900 dark:text-slate-100">{formatMoney(inv.amountVnd)}</div>
                    {inv.currency !== 'VND' && (
                      <div className="text-[11px] text-slate-400 tabular-nums">{formatMoney(inv.amount, inv.currency)}</div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2">
                  <div className="min-w-0 overflow-x-auto scrollbar-none">{renderDocs(inv)}</div>
                  <div className="shrink-0">{renderActions(inv)}</div>
                </div>
              </div>
            ))}
          </div>
        )}
        {pagination && !isLoading && !isError && items.length > 0 && (
          <ServerPagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            totalItems={pagination.totalItems}
            pageSizeOptions={pagination.pageSizeOptions}
            onPageChange={pagination.onPageChange}
            onPageSizeChange={pagination.onPageSizeChange}
            isFetching={pagination.isFetching}
            itemLabel="invoice"
          />
        )}
        {confirmDialogEl}
      </div>
    );
  }

  return (
    <>
      {fileInputEl}
      <DataGrid<StudentSchoolInvoice>
        columns={columns}
        data={items}
        rowKey={(r) => r.id}
        gridStorageKey={gridStorageKey}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={onRetry}
        errorTitle={errorTitle}
        emptyIcon={<Receipt className="h-6 w-6" />}
        emptyTitle={emptyTitle}
        emptyDescription={emptyDescription}
        emptyAction={emptyAction}
        groupOptions={INVOICE_GROUP_OPTIONS}
        rowHighlight={(r) => (r.isOverdue ? { className: 'bg-rose-50/40 dark:bg-rose-950/20', isWarning: true } : null)}
        toolbarExtraLeft={toolbarExtraLeft}
        toolbarExtraRight={toolbarExtraRight}
        page={pagination?.page ?? 1}
        pageSize={pagination?.pageSize ?? 50}
        pageSizeOptions={pagination?.pageSizeOptions ?? [25, 50, 100, 200]}
        totalItems={pagination?.totalItems}
        onPageChange={pagination?.onPageChange}
        onPageSizeChange={pagination?.onPageSizeChange}
      />
      {confirmDialogEl}
    </>
  );
};
