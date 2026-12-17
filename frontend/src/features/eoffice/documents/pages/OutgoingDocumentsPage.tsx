import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Inbox, Lock, Paperclip, Plus } from 'lucide-react';
import { Button, CustomSelect, PageContainer, SearchInput, ServerPagination, StatusBadge } from '@/components/common';
import { BaseDataGrid, type DataGridColumn } from '@/components/common/datagrid/index';
import { useAuthStore } from '@/stores/authStore';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { formatUtcDate } from '@/lib/utils';
import { useDocumentBooks } from '../hooks/useDocumentSetup';
import { useOutgoingDocument, useOutgoingDocuments, useOutgoingStatusCounts } from '../hooks/useOutgoingDocuments';
import { outgoingDocumentService } from '../outgoingDocumentService';
import { DocumentListFilters, EXTRA_FILTER_PARAM, hasExtraFilters, readExtraFilters } from '../components/DocumentListFilters';
import { ExportRegisterDialog } from '../components/ExportRegisterDialog';
import { OutgoingDocumentDetailDrawer } from '../components/OutgoingDocumentDetailDrawer';
import { OutgoingDocumentFormDrawer } from '../components/OutgoingDocumentFormDrawer';
import {
  BOOK_KIND_LABEL,
  CONFIDENTIALITY_LABEL,
  DOCUMENT_PERMISSIONS,
  isConfidential,
  isUrgent,
  OUTGOING_STATUS_LABEL,
  OUTGOING_STATUS_TONE,
  URGENCY_LABEL,
} from '../documentUi';
import type { OutgoingDocument, OutgoingDocumentListItem, OutgoingDocumentStatus } from '../types';

const STATUSES = Object.keys(OUTGOING_STATUS_LABEL) as OutgoingDocumentStatus[];

/**
 * Văn thư — văn bản đi / nội bộ (EO-05). Dự thảo, duyệt tuần tự, chờ phát hành. Danh sách chỉ gồm văn bản người dùng được thấy
 * (SQL lọc theo VT-S01). Bộ lọc, trang và văn bản đang mở nằm trên URL (mở thẳng từ thông báo).
 */
export function OutgoingDocumentsPage() {
  const [params, setParams] = useSearchParams();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canCreate = hasPermission(DOCUMENT_PERMISSIONS.outgoingCreate);
  const canExport = hasPermission(DOCUMENT_PERMISSIONS.outgoingExport);
  const [exportOpen, setExportOpen] = useState(false);
  const books = useDocumentBooks(null, true);
  const draftBooks = useMemo(() => (books.data ?? []).filter((b) => b.kind !== 'Incoming'), [books.data]);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  const status = (params.get('status') ?? '') as OutgoingDocumentStatus | '';
  const bookId = params.get('book') ?? '';
  const search = params.get('q') ?? '';
  const pageNumber = Number(params.get('page') ?? '1') || 1;
  const pageSize = Number(params.get('size') ?? '25') || 25;
  const openId = params.get('doc');
  const mine = params.get('mine') === '1';
  const extra = readExtraFilters(params);

  const [searchText, setSearchText] = useState(search);
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (searchText.trim() !== search) update({ q: searchText.trim() || null, page: null });
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchText]); // eslint-disable-line react-hooks/exhaustive-deps

  const base = { bookId: bookId || undefined, ...extra, searchTerm: search || undefined, mine: mine || undefined };
  const list = useOutgoingDocuments({ ...base, status: status || undefined, pageNumber, pageSize });
  // Ô đếm theo trạng thái (EO-07): số hiện ngay trong ô chọn trạng thái.
  const counts = useOutgoingStatusCounts(base);
  const countOf = (s: string) => counts.data?.find((c) => c.status === s)?.count ?? 0;
  const countTotal = (counts.data ?? []).reduce((n, c) => n + c.count, 0);
  const rows = list.data?.items ?? [];

  const [form, setForm] = useState<{ open: boolean; existing: OutgoingDocument | null }>({ open: false, existing: null });
  const opened = useOutgoingDocument(openId);
  const multiEntity = new Set(draftBooks.map((b) => b.legalEntityId)).size > 1;

  const columns = useMemo<DataGridColumn<OutgoingDocumentListItem>[]>(
    () => [
      {
        id: 'summary',
        header: 'Trích yếu',
        accessorFn: (r) => `${r.symbol ?? ''} ${r.summary}`,
        minWidth: 300,
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1.5">
              {row.symbol && <span className="shrink-0 font-medium">{row.symbol}</span>}
              <span className="truncate" title={row.summary}>{row.summary}</span>
            </div>
            <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
              <span className="truncate">{row.documentTypeName}</span>
              {isUrgent(row.urgency) && <StatusBadge status={row.urgency} label={URGENCY_LABEL[row.urgency]} tone="danger" size="sm" />}
              {isConfidential(row.confidentiality) && (
                <span className="inline-flex shrink-0 items-center gap-0.5 font-medium text-purple-700 dark:text-purple-300"
                  title={row.canViewContent ? undefined : 'Bạn không xem được nội dung'}>
                  <Lock className="h-3 w-3" aria-hidden />
                  {CONFIDENTIALITY_LABEL[row.confidentiality]}
                </span>
              )}
            </div>
          </div>
        ),
      },
      {
        id: 'status',
        header: 'Trạng thái',
        accessorKey: 'status',
        width: 130,
        cell: ({ row }) => (
          <StatusBadge status={row.status} label={OUTGOING_STATUS_LABEL[row.status]} tone={OUTGOING_STATUS_TONE[row.status]} size="sm" />
        ),
      },
      {
        id: 'pending',
        header: 'Đang chờ',
        accessorKey: 'pendingApproverName',
        minWidth: 150,
        cell: ({ row }) =>
          row.pendingApproverUserId ? (
            <EmployeeNameTag userId={row.pendingApproverUserId} name={row.pendingApproverName ?? '—'} />
          ) : (
            <span className="text-xs text-slate-400">—</span>
          ),
      },
      {
        id: 'drafter',
        header: 'Người soạn',
        accessorKey: 'createdByName',
        minWidth: 150,
        cell: ({ row }) => <EmployeeNameTag userId={row.createdByUserId} name={row.createdByName ?? '—'} />,
      },
      {
        id: 'updated',
        header: 'Cập nhật',
        accessorFn: (r) => r.updatedAtUtc ?? r.createdAtUtc,
        width: 130,
        cell: ({ row }) => <span className="text-xs tabular-nums">{formatUtcDate(row.updatedAtUtc ?? row.createdAtUtc)}</span>,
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
        accessorFn: (r) => r.bookName,
        minWidth: 150,
        cell: ({ row }) => (
          <span className="truncate text-xs" title={`${BOOK_KIND_LABEL[row.bookKind]} · ${row.legalEntityName}`}>
            {multiEntity ? `${row.bookName} · ${row.legalEntityName}` : row.bookName}
          </span>
        ),
      },
    ],
    [multiEntity],
  );

  const filtered = !!(status || bookId || search || mine || hasExtraFilters(extra));

  return (
    <PageContainer
      compact
      title="Văn bản đi"
      subtitle="Dự thảo văn bản đi và nội bộ, duyệt lần lượt, chuyển văn thư phát hành."
      breadcrumbs={[{ label: 'Văn phòng số' }, { label: 'Văn bản đi' }]}
      actions={
        canCreate || canExport ? (
          <div className="flex shrink-0 items-center gap-2">
            {canExport && (
              <Button size="sm" variant="outline" onClick={() => setExportOpen(true)} aria-label="Xuất sổ văn bản đi" title="Xuất sổ văn bản đi / nội bộ ra Excel">
                <Download className="h-3.5 w-3.5 sm:mr-1" />
                <span className="hidden sm:inline">Xuất sổ</span>
              </Button>
            )}
            {canCreate && (
              <Button size="sm" onClick={() => setForm({ open: true, existing: null })} aria-label="Soạn văn bản" title="Soạn văn bản">
                <Plus className="h-3.5 w-3.5 sm:mr-1" />
                <span className="hidden sm:inline">Soạn văn bản</span>
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      <BaseDataGrid<OutgoingDocumentListItem>
        data={rows}
        columns={columns}
        keyExtractor={(r) => r.id}
        gridStorageKey="eoffice_outgoing_documents"
        defaultRowHeight="normal"
        enablePagination={false}
        hideToolbarSearch
        loading={list.isLoading}
        isError={list.isError}
        errorMessage={(list.error as { message?: string } | null)?.message ?? 'Không tải được danh sách văn bản đi.'}
        onRetry={() => void list.refetch()}
        emptyText={
          mine && !status && !bookId && !search && !hasExtraFilters(extra)
            ? 'Không có văn bản nào đang chờ bạn.'
            : filtered
              ? 'Không có văn bản nào khớp bộ lọc.'
              : canCreate
                ? 'Chưa có văn bản nào. Bấm "Soạn văn bản" để bắt đầu.'
                : 'Chưa có văn bản đi nào liên quan tới bạn.'
        }
        onRefresh={() => void list.refetch()}
        onRowClick={(row) => update({ doc: row.id })}
        fitViewport
        className="min-h-[360px] short:min-h-[240px]"
        toolbarExtraLeft={
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Button
              size="sm"
              variant={mine ? 'default' : 'outline'}
              className="shrink-0"
              aria-pressed={mine}
              title="Dự thảo đến lượt tôi duyệt, hoặc dự thảo của tôi chưa gửi / bị trả lại"
              aria-label="Việc chờ tôi"
              onClick={() => update({ mine: mine ? null : '1', page: null })}
            >
              <Inbox className="h-3.5 w-3.5 sm:mr-1" />
              <span className="hidden sm:inline">Việc chờ tôi</span>
            </Button>
            <SearchInput
              value={searchText}
              onChange={setSearchText}
              placeholder="Tìm trích yếu, số ký hiệu, nơi nhận…"
              className="w-44 min-w-[10rem] sm:w-64"
              aria-label="Tìm văn bản đi"
            />
            <CustomSelect
              size="sm"
              isClearable
              ariaLabel="Trạng thái"
              placeholder={counts.data ? `Mọi trạng thái (${countTotal})` : 'Mọi trạng thái'}
              containerClassName="w-36 sm:w-44 shrink-0"
              value={status}
              onChange={(v) => update({ status: v || null, page: null })}
              options={STATUSES.map((s) => ({
                value: s,
                label: counts.data ? `${OUTGOING_STATUS_LABEL[s]} (${countOf(s)})` : OUTGOING_STATUS_LABEL[s],
              }))}
            />
            {draftBooks.length > 1 && (
              <CustomSelect
                size="sm"
                isClearable
                ariaLabel="Sổ"
                placeholder="Mọi sổ"
                containerClassName="hidden w-36 shrink-0 xl:block 2xl:w-44"
                value={bookId}
                onChange={(v) => update({ book: v || null, page: null })}
                options={draftBooks.map((b) => ({ value: b.id, label: multiEntity ? `${b.name} · ${b.legalEntityName}` : b.name }))}
              />
            )}
            <DocumentListFilters
              direction="outgoing"
              dateLabel="Ngày ban hành / tạo"
              value={extra}
              onChange={(patch) =>
                update({
                  ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [EXTRA_FILTER_PARAM[k as keyof typeof EXTRA_FILTER_PARAM], v])),
                  page: null,
                })
              }
            />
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

      {exportOpen && (
        <ExportRegisterDialog
          isOpen
          onClose={() => setExportOpen(false)}
          books={draftBooks}
          title="Xuất sổ văn bản đi"
          dateLabel="Ngày ban hành"
          onExport={outgoingDocumentService.exportRegister}
        />
      )}
      <OutgoingDocumentFormDrawer
        isOpen={form.open}
        existing={form.existing}
        onClose={() => setForm({ open: false, existing: null })}
        onSaved={(id) => update({ doc: id })}
      />
      <OutgoingDocumentDetailDrawer
        documentId={form.open ? null : openId}
        onClose={() => update({ doc: null })}
        onEdit={(doc) => setForm({ open: true, existing: opened.data ?? doc })}
      />
    </PageContainer>
  );
}
