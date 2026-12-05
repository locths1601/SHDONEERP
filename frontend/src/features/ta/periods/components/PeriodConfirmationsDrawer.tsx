import { useEffect, useRef, useState } from 'react';
import { ClipboardCheck, MessageSquareWarning, RefreshCw } from 'lucide-react';
import {
  BlockSkeleton,
  Button,
  Can,
  CustomSelect,
  EmptyState,
  QueryErrorState,
  SearchInput,
  ServerPagination,
  SideDrawer,
} from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { formatDateVi, isTaForbidden, useRowConfirm } from '../../shared';
import { CONFIRMATION_STATUSES, CONFIRMATION_STATUS_META, TA_PERIOD_MANAGE_PERMISSION } from '../constants';
import { useResolveConfirmation, useTaPeriodConfirmationSummary, useTaPeriodConfirmations } from '../hooks/useTaPeriodConfirmations';
import type { TaConfirmationStatus, TaPeriod, TaPeriodConfirmation, TaPeriodConfirmationQuery } from '../types';
import { confirmationProgress, formatDisputedDates } from '../utils/confirmations';
import { formatPeriodRange } from '../utils/periods';
import { ConfirmationStatusBadge } from './ConfirmationStatusBadge';
import { PeriodStatusBadge } from './PeriodStatusBadge';
import { ResolveDisputeDialog } from './ResolveDisputeDialog';

interface Props {
  period: TaPeriod | null;
  onClose: () => void;
}

const ALL = '__all';
const STATUS_OPTIONS = [{ value: ALL, label: 'Mọi trạng thái' }, ...CONFIRMATION_STATUSES.map((s) => ({ value: s, label: CONFIRMATION_STATUS_META[s].label }))];
const FIRST_PAGE: TaPeriodConfirmationQuery = { pageNumber: 1, pageSize: 50 };

/**
 * Xác nhận công của một kỳ (HR, T34): tiến độ trả lời của nhân viên, các khiếu nại và kết quả xử lý. Kỳ chỉ chuyển sang "Quản
 * lý duyệt" khi mọi khiếu nại đã xử lý; nhân viên chưa trả lời được tự xác nhận khi hết hạn. Xử lý khiếu nại cần
 * `ta.period.manage` (máy chủ kiểm lại theo pháp nhân của kỳ).
 */
export function PeriodConfirmationsDrawer({ period, onClose }: Props) {
  const [query, setQuery] = useState<TaPeriodConfirmationQuery>(FIRST_PAGE);
  const [searchDraft, setSearchDraft] = useState('');
  const periodId = period?.id;

  useEffect(() => {
    setQuery(FIRST_PAGE);
    setSearchDraft('');
  }, [periodId]);

  useEffect(() => {
    const term = searchDraft.trim() || undefined;
    if (term === query.searchTerm) return undefined;
    const t = window.setTimeout(() => setQuery((q) => ({ ...q, searchTerm: term, pageNumber: 1 })), 300);
    return () => window.clearTimeout(t);
  }, [searchDraft, query.searchTerm]);

  const summary = useTaPeriodConfirmationSummary(periodId);
  const list = useTaPeriodConfirmations(periodId, query);
  const rows = list.data?.items ?? [];

  const resolve = useResolveConfirmation();
  const noteRef = useRef('');
  const confirmResolve = useRowConfirm<TaPeriodConfirmation>({
    run: (row) => resolve.mutateAsync({ row, note: noteRef.current }),
    reload: async () => (await list.refetch()).data?.items ?? [],
    stillApplies: (fresh) => fresh.status === 'Disputed',
  });

  const confirming = period?.status === 'EmployeeConfirming';
  const s = summary.data;
  const filtered = Boolean(query.status || query.searchTerm);
  const refresh = () => {
    void summary.refetch();
    void list.refetch();
  };

  const body = () => {
    if (list.isLoading) return <BlockSkeleton />;
    if (list.isError)
      return isTaForbidden(list.error) ? (
        <EmptyState
          icon={<ClipboardCheck className="h-6 w-6" />}
          title="Bạn không có quyền xem xác nhận công của kỳ này"
          description="Cần quyền quản lý kỳ công tại pháp nhân của kỳ."
        />
      ) : (
        <QueryErrorState error={list.error} onRetry={() => list.refetch()} title="Không tải được xác nhận công" />
      );
    if (rows.length === 0)
      return filtered ? (
        <EmptyState
          icon={<ClipboardCheck className="h-6 w-6" />}
          title="Không có nhân viên khớp bộ lọc"
          description="Đổi trạng thái hoặc từ khóa tìm kiếm."
          action={
            <Button
              variant="outline"
              onClick={() => {
                setSearchDraft('');
                setQuery(FIRST_PAGE);
              }}
            >
              Xoá bộ lọc
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={<ClipboardCheck className="h-6 w-6" />}
          title={period?.status === 'Open' ? 'Kỳ chưa mở cho nhân viên xác nhận' : 'Kỳ không có dòng xác nhận nào'}
          description={
            period?.status === 'Open'
              ? 'Chuyển kỳ sang "Nhân viên xác nhận": mỗi nhân viên có ngày công trong kỳ nhận một bảng công chờ xác nhận, kèm hạn trả lời.'
              : 'Kỳ không có ngày công nào khi mở xác nhận.'
          }
        />
      );
    return (
      <ul className="space-y-2">
        {rows.map((r) => (
          <li
            key={r.id}
            className="flex flex-col gap-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 md:flex-row md:items-start md:gap-4"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <EmployeeNameTag name={r.employeeName} code={r.employeeCode} employeeId={r.employeeId} className="min-w-0" />
                <ConfirmationStatusBadge status={r.status} />
                {!r.employeeUserId && (
                  <span className="text-2xs text-slate-500 dark:text-slate-400" title="Không có tài khoản đăng nhập — tự xác nhận khi đến hạn">
                    Không có tài khoản
                  </span>
                )}
              </div>
              {r.disputedDates.length > 0 && (
                <p className="break-words text-xs text-slate-700 dark:text-slate-200">
                  <span className="text-slate-500 dark:text-slate-400">Ngày khiếu nại: </span>
                  {formatDisputedDates(r.disputedDates)}
                </p>
              )}
              {r.comment && (
                <p className="line-clamp-3 whitespace-pre-line break-words text-xs text-slate-600 dark:text-slate-300" title={r.comment}>
                  <span className="text-slate-500 dark:text-slate-400">Lý do: </span>
                  {r.comment}
                </p>
              )}
              {r.resolutionNote && (
                <p className="line-clamp-3 whitespace-pre-line break-words text-xs text-slate-600 dark:text-slate-300" title={r.resolutionNote}>
                  <span className="text-slate-500 dark:text-slate-400">
                    Xử lý{r.resolvedByName ? ` bởi ${r.resolvedByName}` : ''}
                    {r.resolvedAtUtc ? ` ngày ${formatDateVi(r.resolvedAtUtc)}` : ''}:{' '}
                  </span>
                  {r.resolutionNote}
                </p>
              )}
            </div>
            {r.status === 'Disputed' && (
              <div className="flex shrink-0 items-center gap-2">
                <Can permission={TA_PERIOD_MANAGE_PERMISSION}>
                  <Button size="sm" variant="outline" onClick={() => confirmResolve.open(r)} title="Ghi kết quả xử lý khiếu nại">
                    <MessageSquareWarning className="mr-1 h-4 w-4" /> Xử lý
                  </Button>
                </Can>
              </div>
            )}
          </li>
        ))}
      </ul>
    );
  };

  const due = formatDateVi(s?.confirmationDueDate ?? period?.confirmationDueDate);
  const footerText = [
    confirmationProgress(s),
    due ? `Hạn trả lời: ${due}` : null,
    s && s.employeesWithoutConfirmationCount > 0 ? `${s.employeesWithoutConfirmationCount} nhân viên có công sau khi mở xác nhận` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <SideDrawer
        isOpen={Boolean(period)}
        onClose={onClose}
        icon={<ClipboardCheck className="h-5 w-5" />}
        title={period ? `Xác nhận công — kỳ ${period.code}` : ''}
        subtitle={period ? `${period.legalEntityName} · ${formatPeriodRange(period)}` : undefined}
        headerActions={period ? <PeriodStatusBadge status={period.status} /> : undefined}
        footer={
          <div className="flex w-full min-w-0 items-center gap-2">
            <span
              className="min-w-0 flex-1 truncate text-xs text-slate-600 dark:text-slate-300"
              title={`${footerText}${confirming ? '. Quá hạn, nhân viên chưa trả lời được tự xác nhận.' : ''}`}
            >
              {footerText}
            </span>
            <Button variant="outline" className="w-[30px] shrink-0 px-0" title="Làm mới" aria-label="Làm mới xác nhận công" onClick={refresh}>
              <RefreshCw className={`h-3.5 w-3.5 ${list.isFetching || summary.isFetching ? 'animate-spin' : ''}`} />
            </Button>
            <Button variant="outline" className="shrink-0" onClick={onClose}>
              Đóng
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="flex min-w-0 items-center gap-2">
            <div className="min-w-0 flex-1">
              <SearchInput
                value={searchDraft}
                onChange={setSearchDraft}
                onClear={() => setSearchDraft('')}
                placeholder="Tìm mã / tên nhân viên…"
                aria-label="Tìm nhân viên"
              />
            </div>
            <div className="w-36 shrink-0 sm:w-44">
              <CustomSelect
                options={STATUS_OPTIONS}
                value={query.status ?? ALL}
                onChange={(next) => setQuery((q) => ({ ...q, status: next && next !== ALL ? (next as TaConfirmationStatus) : undefined, pageNumber: 1 }))}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo trạng thái xác nhận"
                title="Lọc theo trạng thái xác nhận"
              />
            </div>
          </div>
          {body()}
          {(list.data?.totalItems ?? 0) > 0 && (
            <ServerPagination
              page={query.pageNumber}
              pageSize={query.pageSize}
              totalItems={list.data?.totalItems ?? 0}
              isFetching={list.isFetching}
              itemLabel="nhân viên"
              onPageChange={(page) => setQuery((q) => ({ ...q, pageNumber: page }))}
              onPageSizeChange={(pageSize) => setQuery((q) => ({ ...q, pageSize, pageNumber: 1 }))}
            />
          )}
        </div>
      </SideDrawer>

      <ResolveDisputeDialog
        row={confirmResolve.target}
        conflict={confirmResolve.conflict}
        busy={confirmResolve.busy}
        onClose={confirmResolve.close}
        onConfirm={(note) => {
          noteRef.current = note;
          void confirmResolve.confirm();
        }}
      />
    </>
  );
}
