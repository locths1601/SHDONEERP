import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Inbox, Lock, Paperclip, Plus } from 'lucide-react';
import { Button, CustomSelect, PageContainer, SearchInput, ServerPagination, StatusBadge } from '@/components/common';
import { BaseDataGrid, type DataGridColumn } from '@/components/common/datagrid/index';
import { useAuthStore } from '@/stores/authStore';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { useDocumentBooks } from '../hooks/useDocumentSetup';
import { useIncomingDocument, useIncomingDocuments } from '../hooks/useIncomingDocuments';
import { IncomingDocumentDetailDrawer } from '../components/IncomingDocumentDetailDrawer';
import { IncomingDocumentFormDrawer } from '../components/IncomingDocumentFormDrawer';
import {
  CONFIDENTIALITY_LABEL,
  DOCUMENT_PERMISSIONS,
  formatDay,
  INCOMING_STATUS_FILTER_LABEL,
  INCOMING_STATUS_LABEL,
  INCOMING_STATUS_TONE,
  isConfidential,
  isUrgent,
  URGENCY_LABEL,
} from '../documentUi';
import type { IncomingDocument, IncomingDocumentListItem, IncomingDocumentStatusFilter } from '../types';

const STATUS_FILTERS = Object.keys(INCOMING_STATUS_FILTER_LABEL) as IncomingDocumentStatusFilter[];

/**
 * Văn thư — văn bản đến (EO-03). Danh sách văn bản người dùng được thấy (SQL lọc theo VT-S01), vào sổ, xem chi tiết, sửa sổ.
 * Bộ lọc, trang và văn bản đang mở nằm trên URL (giữ khi điều hướng, mở thẳng từ cảnh báo trùng / thông báo).
 */
export function IncomingDocumentsPage() {
  const [params, setParams] = useSearchParams();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canCreate = hasPermission(DOCUMENT_PERMISSIONS.incomingCreate);
  const books = useDocumentBooks(null, canCreate);
  const incomingBooks = useMemo(() => (books.data ?? []).filter((b) => b.kind === 'Incoming'), [books.data]);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  const status = (params.get('status') ?? '') as IncomingDocumentStatusFilter | '';
  const bookId = params.get('book') ?? '';
  const year = params.get('year') ?? '';
  const search = params.get('q') ?? '';
  const pageNumber = Number(params.get('page') ?? '1') || 1;
  const pageSize = Number(params.get('size') ?? '25') || 25;
  const openId = params.get('doc');
  const mine = params.get('mine') === '1';

  const [searchText, setSearchText] = useState(search);
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (searchText.trim() !== search) update({ q: searchText.trim() || null, page: null });
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchText]); // eslint-disable-line react-hooks/exhaustive-deps

  const query = {
    status: status || undefined,
    bookId: bookId || undefined,
    year: year ? Number(year) : undefined,
    searchTerm: search || undefined,
    mine: mine || undefined,
    pageNumber,
    pageSize,
  };
  const list = useIncomingDocuments(query);
  const rows = list.data?.items ?? [];

  const [form, setForm] = useState<{ open: boolean; existing: IncomingDocument | null }>({ open: false, existing: null });
  // Sửa từ ngăn kéo chi tiết: dùng bản chi tiết đang mở (đã có tệp + phiên bản).
  const opened = useIncomingDocument(openId);

  const thisYear = new Date().getFullYear();
  const years = [thisYear, thisYear - 1, thisYear - 2, thisYear - 3];
  const multiEntity = new Set(incomingBooks.map((b) => b.legalEntityId)).size > 1;

  const columns = useMemo<DataGridColumn<IncomingDocumentListItem>[]>(
    () => [
      {
        id: 'incomingNumber',
        header: 'Số đến',
        accessorKey: 'incomingNumber',
        width: 92,
        cell: ({ row }) => (
          <div className="tabular-nums">
            <div className="font-semibold">{row.incomingNumber}/{row.year}</div>
            <div className="text-[11px] text-muted-foreground">{formatDay(row.receivedDate)}</div>
          </div>
        ),
      },
      {
        id: 'summary',
        header: 'Số ký hiệu · Trích yếu',
        accessorFn: (r) => `${r.symbol} ${r.summary}`,
        minWidth: 280,
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="shrink-0 font-medium">{row.symbol}</span>
              {isUrgent(row.urgency) && <StatusBadge status={row.urgency} label={URGENCY_LABEL[row.urgency]} tone="danger" size="sm" />}
              {isConfidential(row.confidentiality) && (
                <span title={row.canViewContent ? CONFIDENTIALITY_LABEL[row.confidentiality] : `${CONFIDENTIALITY_LABEL[row.confidentiality]} — bạn không xem được tệp`}
                  className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-purple-700 dark:text-purple-300">
                  <Lock className="h-3 w-3" aria-hidden />
                  {CONFIDENTIALITY_LABEL[row.confidentiality]}
                </span>
              )}
            </div>
            <div className="truncate text-xs text-slate-600 dark:text-slate-300" title={row.summary}>{row.summary}</div>
          </div>
        ),
      },
      {
        id: 'issuingAuthority',
        header: 'Cơ quan ban hành',
        accessorKey: 'issuingAuthority',
        minWidth: 180,
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="truncate" title={row.issuingAuthority}>{row.issuingAuthority}</div>
            <div className="truncate text-[11px] text-muted-foreground">{row.documentTypeName}</div>
          </div>
        ),
      },
      {
        id: 'dueDate',
        header: 'Hạn xử lý',
        accessorKey: 'dueDate',
        width: 110,
        cell: ({ row }) =>
          row.dueDate ? (
            <span className={`text-xs tabular-nums ${row.isOverdue ? 'font-medium text-rose-600 dark:text-rose-400' : ''}`}>{formatDay(row.dueDate)}</span>
          ) : (
            <span className="text-xs text-slate-400">—</span>
          ),
      },
      {
        id: 'status',
        header: 'Trạng thái',
        accessorKey: 'status',
        width: 130,
        cell: ({ row }) =>
          row.isOverdue ? (
            <StatusBadge status="Overdue" label="Quá hạn" tone="danger" size="sm" />
          ) : (
            <StatusBadge status={row.status} label={INCOMING_STATUS_LABEL[row.status]} tone={INCOMING_STATUS_TONE[row.status]} size="sm" />
          ),
      },
      {
        id: 'lead',
        header: 'Chủ trì',
        accessorKey: 'leadName',
        minWidth: 150,
        cell: ({ row }) =>
          row.leadUserId ? (
            <EmployeeNameTag userId={row.leadUserId} name={row.leadName ?? '—'} />
          ) : (
            <span className="text-xs text-slate-400">—</span>
          ),
      },
      {
        id: 'files',
        header: 'Tệp',
        accessorKey: 'attachmentCount',
        width: 64,
        cell: ({ row }) =>
          row.attachmentCount > 0 ? (
            <span className="inline-flex items-center gap-0.5 text-xs tabular-nums text-muted-foreground">
              <Paperclip className="h-3 w-3" aria-hidden />
              {row.attachmentCount}
            </span>
          ) : null,
      },
      {
        id: 'book',
        header: 'Sổ',
        accessorFn: (r) => (multiEntity ? `${r.bookName} · ${r.legalEntityName}` : r.bookName),
        minWidth: 150,
        cell: ({ row }) => (
          <span className="truncate text-xs" title={row.legalEntityName}>{multiEntity ? `${row.bookName} · ${row.legalEntityName}` : row.bookName}</span>
        ),
      },
    ],
    [multiEntity],
  );

  const filtered = !!(status || bookId || year || search || mine);

  return (
    <PageContainer
      compact
      title="Văn bản đến"
      subtitle="Sổ văn bản đến: vào sổ, cảnh báo trùng, theo dõi hạn xử lý."
      breadcrumbs={[{ label: 'Văn phòng số' }, { label: 'Văn bản đến' }]}
      actions={
        canCreate ? (
          <Button size="sm" className="shrink-0" onClick={() => setForm({ open: true, existing: null })} aria-label="Vào sổ văn bản đến" title="Vào sổ văn bản đến">
            <Plus className="h-3.5 w-3.5 sm:mr-1" />
            <span className="hidden sm:inline">Vào sổ</span>
          </Button>
        ) : undefined
      }
    >
      <BaseDataGrid<IncomingDocumentListItem>
        data={rows}
        columns={columns}
        keyExtractor={(r) => r.id}
        gridStorageKey="eoffice_incoming_documents"
        defaultRowHeight="normal"
        enablePagination={false}
        hideToolbarSearch
        loading={list.isLoading}
        isError={list.isError}
        errorMessage={(list.error as { message?: string } | null)?.message ?? 'Không tải được danh sách văn bản đến.'}
        onRetry={() => void list.refetch()}
        emptyText={
          mine && !status && !bookId && !year && !search
            ? 'Không có văn bản nào đang chờ bạn xử lý.'
            : filtered
            ? 'Không có văn bản nào khớp bộ lọc.'
            : canCreate
              ? 'Chưa có văn bản đến nào. Bấm "Vào sổ" để vào sổ văn bản đầu tiên.'
              : 'Chưa có văn bản đến nào liên quan tới bạn.'
        }
        onRefresh={() => void list.refetch()}
        onRowClick={(row) => update({ doc: row.id })}
        fitViewport
        className="min-h-[360px] short:min-h-[240px]"
        toolbarExtraLeft={
          <div className="flex min-w-0 items-center gap-2">
            <Button
              size="sm"
              variant={mine ? 'default' : 'outline'}
              className="shrink-0"
              aria-pressed={mine}
              title="Văn bản tôi đang chủ trì hoặc phối hợp, chưa hoàn thành"
              aria-label="Cần tôi xử lý"
              onClick={() => update({ mine: mine ? null : '1', page: null })}
            >
              <Inbox className="h-3.5 w-3.5 sm:mr-1" />
              <span className="hidden sm:inline">Cần tôi xử lý</span>
            </Button>
            <SearchInput
              value={searchText}
              onChange={setSearchText}
              placeholder="Tìm số ký hiệu, trích yếu, cơ quan…"
              className="w-44 sm:w-64"
              aria-label="Tìm văn bản đến"
            />
            <CustomSelect
              size="sm"
              isClearable
              ariaLabel="Trạng thái"
              placeholder="Mọi trạng thái"
              containerClassName="w-32 sm:w-40 shrink-0"
              value={status}
              onChange={(v) => update({ status: v || null, page: null })}
              options={STATUS_FILTERS.map((s) => ({ value: s, label: INCOMING_STATUS_FILTER_LABEL[s] }))}
            />
            <CustomSelect
              size="sm"
              isClearable
              ariaLabel="Năm"
              placeholder="Mọi năm"
              containerClassName="hidden w-28 shrink-0 md:block"
              value={year}
              onChange={(v) => update({ year: v || null, page: null })}
              options={years.map((y) => ({ value: String(y), label: `Năm ${y}` }))}
            />
            {incomingBooks.length > 1 && (
              <CustomSelect
                size="sm"
                isClearable
                ariaLabel="Sổ"
                placeholder="Mọi sổ"
                containerClassName="hidden w-40 shrink-0 lg:block xl:w-52"
                value={bookId}
                onChange={(v) => update({ book: v || null, page: null })}
                options={incomingBooks.map((b) => ({ value: b.id, label: multiEntity ? `${b.name} · ${b.legalEntityName}` : b.name }))}
              />
            )}
          </div>
        }
        footerSummary={() => (
          <ServerPagination
            page={pageNumber}
            pageSize={pageSize}
            totalItems={list.data?.totalItems ?? 0}
            isFetching={list.isFetching}
            itemLabel="văn bản"
            onPageChange={(p) => update({ page: p === 1 ? null : String(p) })}
            onPageSizeChange={(s) => update({ size: s === 25 ? null : String(s), page: null })}
          />
        )}
      />

      <IncomingDocumentFormDrawer
        isOpen={form.open}
        existing={form.existing}
        onClose={() => setForm({ open: false, existing: null })}
        onSaved={(id) => update({ doc: id })}
      />
      <IncomingDocumentDetailDrawer
        documentId={form.open ? null : openId}
        onClose={() => update({ doc: null })}
        onEdit={(doc) => setForm({ open: true, existing: opened.data ?? doc })}
      />
    </PageContainer>
  );
}
