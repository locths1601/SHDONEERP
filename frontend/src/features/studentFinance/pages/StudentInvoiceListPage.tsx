import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CalendarClock, CalendarDays, CircleDot, RefreshCw, School, Users, Wallet } from 'lucide-react';
import { QuickFilterPopover } from '@/components/common/datagrid/QuickFilterPopover';
import { Button } from '@/components/common/Button';
import { IconButton } from '@/components/common/IconButton';
import { SearchInput } from '@/components/common/Input';
import { PageContainer } from '@/components/common/PageContainer';
import { FilterChip, InlineFilterChips } from '@/components/common/InlineFilterChips';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { useAuthStore } from '../../../stores/authStore';
import { useItemLookup } from '../../system-reference-data/hooks/useItems';
import { useInvoiceList } from '../hooks';
import {
  FINANCE_CATALOGS,
  INVOICE_STATUS_OPTIONS,
  STUDENT_INVOICE_PERMISSIONS,
  StudentInvoiceQuery,
  StudentSchoolInvoice,
  formatMoney,
} from '../types';
import { InvoiceStatusModal, InvoiceTable, InvoiceEditorModal } from '../components/InvoiceComponents';

const DEFAULT_QUERY: StudentInvoiceQuery = { pageNumber: 1, pageSize: 50 };

const DUE_FILTER_LABELS: Record<string, string> = {
  Open: 'Chưa thanh toán',
  DueSoon: 'Đến hạn trong 7 ngày',
  Overdue: 'Quá hạn',
};

/**
 * Invoice & thanh toán học phí trường — thay sheet "Invoice & Thanh toán" của Excel SHD (G25).
 * Dữ liệu theo Data Scope học viên; quyền xem student.invoice.view.
 * QUY TẮC 2 HÀNG: PageContainer compact + 1 toolbar tích hợp trong DataGrid (tìm kiếm, KPI lọc nhanh, Bộ lọc, chip đang lọc).
 */
export const StudentInvoiceListPage: React.FC = () => {
  const navigate = useNavigate();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canManage = hasPermission(STUDENT_INVOICE_PERMISSIONS.manage);
  const canConfirmPayment = hasPermission(STUDENT_INVOICE_PERMISSIONS.confirmPayment);
  const schools = useItemLookup(FINANCE_CATALOGS.targetSchool);
  const intakes = useItemLookup(FINANCE_CATALOGS.intakeTerm);

  const [query, setQuery] = useUrlQueryState<StudentInvoiceQuery>(
    DEFAULT_QUERY,
    { pageNumber: 'number', pageSize: 'number' },
    ['searchTerm', 'status', 'dueFilter', 'intakeTermItemId', 'targetSchoolItemId', 'pageNumber', 'pageSize']
  );
  const [search, setSearch] = useState(query.searchTerm ?? '');
  const [editing, setEditing] = useState<StudentSchoolInvoice | null>(null);
  const [statusOf, setStatusOf] = useState<StudentSchoolInvoice | null>(null);

  useEffect(() => {
    const t = setTimeout(
      () =>
        setQuery((q) =>
          q.searchTerm === (search.trim() || undefined)
            ? q
            : { ...q, searchTerm: search.trim() || undefined, pageNumber: 1 }
        ),
      350
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const { data, isLoading, isFetching, isError, error, refetch } = useInvoiceList(query);
  const s = data?.summary;
  const patch = (p: Partial<StudentInvoiceQuery>) => setQuery((q) => ({ ...q, ...p, pageNumber: 1 }));
  const clearAll = () => {
    setSearch('');
    setQuery({ pageNumber: 1, pageSize: query.pageSize ?? 50 });
  };

  const kpis = useMemo(
    () => [
      { key: 'open', label: 'Chưa thanh toán', short: 'Chưa TT', value: s ? s.notReceivedCount + s.receivedCount + s.awaitingPaymentCount : undefined, sub: s ? formatMoney(s.outstandingVnd) : '', icon: <Wallet className="w-3.5 h-3.5" aria-hidden />, tone: 'text-amber-700 dark:text-amber-300', onClick: () => patch({ dueFilter: query.dueFilter === 'Open' ? '' : 'Open', status: '' }), active: query.dueFilter === 'Open' },
      { key: 'overdue', label: 'Quá hạn thanh toán', short: 'Quá hạn', value: s?.overdueCount, sub: '', icon: <AlertTriangle className="w-3.5 h-3.5" aria-hidden />, tone: 'text-rose-700 dark:text-rose-300', onClick: () => patch({ dueFilter: query.dueFilter === 'Overdue' ? '' : 'Overdue', status: '' }), active: query.dueFilter === 'Overdue' },
      { key: 'due', label: 'Đến hạn trong 7 ngày', short: 'Đến hạn 7 ngày', value: s?.dueSoonCount, sub: '', icon: <CalendarClock className="w-3.5 h-3.5" aria-hidden />, tone: 'text-orange-700 dark:text-orange-300', onClick: () => patch({ dueFilter: query.dueFilter === 'DueSoon' ? '' : 'DueSoon', status: '' }), active: query.dueFilter === 'DueSoon' },
      { key: 'paid', label: 'Đã thanh toán', short: 'Đã TT', value: s ? s.paidCount + s.schoolConfirmedCount : undefined, sub: s ? formatMoney(s.paidVnd) : '', icon: <Wallet className="w-3.5 h-3.5" aria-hidden />, tone: 'text-emerald-700 dark:text-emerald-300', onClick: () => patch({ dueFilter: '', status: query.status === 'Paid' ? '' : 'Paid' }), active: query.status === 'Paid' },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s, query.dueFilter, query.status]
  );

  const hasFilter = Boolean(query.searchTerm || query.status || query.dueFilter || query.intakeTermItemId || query.targetSchoolItemId);
  const schoolName = (schools.data ?? []).find((i) => i.id === query.targetSchoolItemId)?.name;
  const intakeName = (intakes.data ?? []).find((i) => i.id === query.intakeTermItemId)?.name;
  const statusName = INVOICE_STATUS_OPTIONS.find((o) => o.value === query.status)?.label;

  const toolbarLeft = (
    <>
      <div className="w-44 sm:w-56 shrink-0">
        <SearchInput
          size="sm"
          value={search}
          onChange={setSearch}
          placeholder="Mã / tên học viên, số invoice…"
          aria-label="Tìm theo mã, tên học viên hoặc số invoice"
        />
      </div>
      <div
        className="inline-flex items-center gap-0.5 h-[26px] rounded-md border border-slate-200/90 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 p-0.5 shrink-0"
        role="group"
        aria-label="Lọc nhanh theo tình trạng thanh toán"
      >
        {kpis.map((k) => (
          <button
            key={k.key}
            type="button"
            onClick={k.onClick}
            aria-pressed={k.active}
            title={k.sub ? `${k.label}: ${k.value ?? 0} invoice · ${k.sub}` : `${k.label}: ${k.value ?? 0} invoice`}
            className={`inline-flex items-center gap-1.5 h-[22px] px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              k.active
                ? 'bg-white dark:bg-slate-900 shadow-2xs text-slate-900 dark:text-white ring-1 ring-blue-500/40 font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span className={k.tone}>{k.icon}</span>
            <span className="hidden 2xl:inline">{k.label}</span>
            <span className={`hidden lg:inline 2xl:hidden ${k.tone}`}>{k.short}</span>
            <span className="tabular-nums font-bold text-slate-900 dark:text-slate-100">{isLoading ? '…' : k.value ?? 0}</span>
          </button>
        ))}
      </div>
      <QuickFilterPopover
        query={query}
        storageKey="shd_filters_student_invoices"
        matchCount={data?.totalCount}
        onChange={(p) => patch(p)}
        fields={[
          { id: 'status', label: 'Trạng thái', icon: CircleDot, options: INVOICE_STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label })) },
          {
            id: 'dueFilter',
            label: 'Hạn thanh toán',
            icon: CalendarClock,
            options: Object.entries(DUE_FILTER_LABELS).map(([value, label]) => ({ value, label })),
          },
          { id: 'intakeTermItemId', label: 'Kỳ nhập học', icon: CalendarDays, options: (intakes.data ?? []).map((i) => ({ value: i.id, label: i.name })) },
          { id: 'targetSchoolItemId', label: 'Trường', icon: School, options: (schools.data ?? []).map((i) => ({ value: i.id, label: i.name })) },
        ]}
        className="shrink-0"
      />
      {hasFilter && (
        <InlineFilterChips onClearAll={clearAll} className="min-w-[120px]">
          {query.searchTerm && <FilterChip label={`Tìm: ${query.searchTerm}`} onRemove={() => { setSearch(''); patch({ searchTerm: undefined }); }} />}
          {statusName && <FilterChip label={`Trạng thái: ${statusName}`} onRemove={() => patch({ status: '' })} />}
          {query.dueFilter && <FilterChip label={`Hạn: ${DUE_FILTER_LABELS[query.dueFilter] ?? query.dueFilter}`} onRemove={() => patch({ dueFilter: '' })} />}
          {query.targetSchoolItemId && <FilterChip label={`Trường: ${schoolName ?? '…'}`} onRemove={() => patch({ targetSchoolItemId: undefined })} />}
          {query.intakeTermItemId && <FilterChip label={`Kỳ: ${intakeName ?? '…'}`} onRemove={() => patch({ intakeTermItemId: undefined })} />}
        </InlineFilterChips>
      )}
    </>
  );

  const toolbarRight = (
    <IconButton
      size="sm"
      variant="outline"
      label="Làm mới"
      onClick={() => refetch()}
      icon={<RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />}
    />
  );

  return (
    <PageContainer
      compact
      title="Hoá đơn & học phí trường"
      subtitle="Theo dõi invoice trường, hạn thanh toán, số tiền quy đổi và xác nhận chuyển tiền của từng học viên."
      breadcrumbs={[{ label: 'Trang chủ', href: '/' }, { label: 'Tuyển sinh & Học viên', href: '/students' }, { label: 'Hoá đơn & học phí trường' }]}
    >
      <InvoiceTable
        items={data?.items ?? []}
        showStudent
        canManage={canManage}
        canConfirmPayment={canConfirmPayment}
        onEdit={(inv) => setEditing(inv)}
        onChangeStatus={(inv) => setStatusOf(inv)}
        // Mở thẳng Xem nhanh học viên (deep-link /students/:partyId) thay vì tìm theo mã.
        onOpenStudent={(partyId) => navigate(`/students/${partyId}`)}
        gridStorageKey="student_invoices"
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được danh sách invoice"
        emptyTitle={hasFilter ? 'Không có invoice phù hợp bộ lọc' : 'Chưa có invoice học phí'}
        emptyDescription={
          hasFilter
            ? 'Thử bỏ bớt điều kiện lọc.'
            : 'Invoice được ghi nhận trong tab "Tài chính & Invoice" khi xem nhanh học viên.'
        }
        emptyAction={
          hasFilter ? (
            <Button variant="outline" size="sm" onClick={clearAll}>Xoá bộ lọc</Button>
          ) : (
            <Button variant="primary" size="sm" icon={<Users className="w-3.5 h-3.5" aria-hidden />} onClick={() => navigate('/students')}>
              Mở danh bạ học viên
            </Button>
          )
        }
        toolbarExtraLeft={toolbarLeft}
        toolbarExtraRight={toolbarRight}
        pagination={{
          page: query.pageNumber ?? 1,
          pageSize: query.pageSize ?? 50,
          totalItems: data?.totalCount ?? 0,
          pageSizeOptions: [25, 50, 100, 200],
          onPageChange: (p) => setQuery((q) => ({ ...q, pageNumber: p })),
          onPageSizeChange: (size) => setQuery((q) => ({ ...q, pageSize: size, pageNumber: 1 })),
          isFetching,
        }}
      />

      {editing && (
        <InvoiceEditorModal isOpen partyId={editing.partyId} invoice={editing} onClose={() => setEditing(null)} />
      )}
      <InvoiceStatusModal invoice={statusOf} canManage={canManage} canConfirmPayment={canConfirmPayment} onClose={() => setStatusOf(null)} />
    </PageContainer>
  );
};

export default StudentInvoiceListPage;
