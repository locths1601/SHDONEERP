import React, { useState } from 'react';
import { Eye, User, HardDrive, Calendar, ScrollText } from 'lucide-react';
import { Button, ListToolbar, CustomSelect, Input, StatusBadge } from '@/components/common';
import { DataGrid, Column } from '../../../components/common/DataGrid';
import type { FilterChipItem } from '../../../components/common/ListToolbar';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { AuditLogItem, AuditLogFilter } from '../types/auditLog';
import { useAuditLogs } from '../hooks/useAuditLogs';
import { AuditLogDetailDrawer } from './AuditLogDetailDrawer';
import { formatUtcDateTime } from '../../../lib/utils';

const DEFAULT_QUERY: AuditLogFilter = {
  page: 1,
  pageSize: 20,
  searchTerm: '',
  action: '',
  entityName: '',
  correlationId: '',
};

const ACTION_TONES: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = {
  Insert: 'success',
  Update: 'warning',
  SoftDelete: 'warning',
  HardDelete: 'danger',
};

export const AuditLogList: React.FC = () => {
  const [query, setQuery] = useUrlQueryState<AuditLogFilter>(DEFAULT_QUERY, {
    page: 'number',
    pageSize: 'number',
  });

  const [detailId, setDetailId] = useState<string | null>(null);
  const { data, isLoading, isError, error, refetch, isFetching } = useAuditLogs(query);

  const hasFilters = Boolean(query.searchTerm || query.action || query.entityName || query.correlationId);

  const columns: Column<AuditLogItem>[] = [
    {
      key: 'createdAtUtc',
      header: 'Thời gian',
      width: '165px',
      stickyLeft: true,
      render: (row) => (
        <div className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
          <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span>{formatUtcDateTime(row.createdAtUtc)}</span>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Thao tác',
      width: '120px',
      render: (row) => (
        <StatusBadge
          status={row.action}
          label={row.action}
          tone={ACTION_TONES[row.action] ?? 'neutral'}
          size="sm"
        />
      ),
    },
    {
      key: 'entity',
      header: 'Thực thể & Bản ghi',
      minWidth: '210px',
      render: (row) => (
        <div className="min-w-0">
          <span className="font-semibold text-slate-900 dark:text-slate-100 text-xs block">{row.entityName}</span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 block truncate max-w-xs" title={row.entityId}>
            {row.entityId}
          </span>
        </div>
      ),
    },
    {
      key: 'affectedColumns',
      header: 'Trường thay đổi',
      render: (row) => (
        <span className="text-xs text-slate-600 dark:text-slate-300 font-mono truncate max-w-xs block" title={row.affectedColumns || ''}>
          {row.affectedColumns || '—'}
        </span>
      ),
    },
    {
      key: 'userName',
      header: 'Người thực hiện',
      width: '140px',
      render: (row) => (
        <div className="flex items-center gap-1.5 text-xs text-slate-800 dark:text-slate-200">
          <User className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span className="font-medium truncate">@{row.userName || 'System'}</span>
        </div>
      ),
    },
    {
      key: 'legalEntity',
      header: 'Pháp nhân',
      width: '130px',
      render: (row) => (
        <div className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
          <HardDrive className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span className="truncate">{row.legalEntityCode || row.legalEntityName || 'Toàn cầu'}</span>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Xem diff',
      width: '84px',
      align: 'right',
      stickyRight: true,
      render: (row) => (
        <div onClick={(e) => e.stopPropagation()} className="flex justify-end">
          <button
            type="button"
            onClick={() => setDetailId(row.id)}
            title="Xem so sánh trước/sau (Before/After Diff)"
            aria-label={`Xem chi tiết thay đổi ${row.entityName}`}
            className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const ACTION_OPTIONS = [
    { value: '', label: 'Tất cả thao tác' },
    { value: 'Insert', label: 'Insert (Tạo mới)' },
    { value: 'Update', label: 'Update (Cập nhật)' },
    { value: 'SoftDelete', label: 'SoftDelete (Xóa mềm)' },
    { value: 'HardDelete', label: 'HardDelete (Xóa cứng)' },
  ];

  const resetAdvancedFilters = () =>
    setQuery((prev) => ({ ...prev, action: '', entityName: '', correlationId: '', page: 1 }));

  const filterChips: FilterChipItem[] = [];
  if (query.action) {
    filterChips.push({
      key: 'action',
      label: `Thao tác: ${query.action}`,
      onRemove: () => setQuery((prev) => ({ ...prev, action: '', page: 1 })),
    });
  }
  if (query.entityName) {
    filterChips.push({
      key: 'entityName',
      label: `Thực thể: ${query.entityName}`,
      onRemove: () => setQuery((prev) => ({ ...prev, entityName: '', page: 1 })),
    });
  }
  if (query.correlationId) {
    filterChips.push({
      key: 'correlationId',
      label: `Trace ID: ${query.correlationId}`,
      onRemove: () => setQuery((prev) => ({ ...prev, correlationId: '', page: 1 })),
    });
  }

  return (
    <div className="space-y-2.5 w-full min-w-0">
      <ListToolbar
        searchTerm={query.searchTerm || ''}
        onSearchChange={(val) => setQuery((prev) => ({ ...prev, searchTerm: val, page: 1 }))}
        searchPlaceholder="Tìm theo tên thực thể, ID bản ghi, người dùng..."
        onRefresh={() => refetch()}
        isRefreshing={isFetching}
        popoverTitle="Bộ lọc nâng cao"
        activeFilterCount={filterChips.length}
        onResetFilters={resetAdvancedFilters}
        filterChips={filterChips}
        secondaryFilters={
          <>
            <CustomSelect
              label="Loại thao tác (Action)"
              size="sm"
              value={query.action || ''}
              onChange={(val: string) => setQuery((prev) => ({ ...prev, action: val || '', page: 1 }))}
              options={ACTION_OPTIONS}
            />

            <Input
              controlSize="sm"
              label="Tên bảng / Thực thể (Entity)"
              value={query.entityName || ''}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setQuery((prev) => ({ ...prev, entityName: e.target.value || '', page: 1 }))
              }
              placeholder="VD: User, LegalEntity, Branch..."
            />

            <Input
              controlSize="sm"
              label="Correlation ID / Trace ID"
              value={query.correlationId || ''}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setQuery((prev) => ({ ...prev, correlationId: e.target.value || '', page: 1 }))
              }
              placeholder="Mã luồng trace..."
            />
          </>
        }
      />

      <DataGrid<AuditLogItem>
        columns={columns}
        data={data?.items || []}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được nhật ký kiểm toán"
        emptyIcon={<ScrollText className="w-6 h-6" />}
        emptyTitle={hasFilters ? 'Không có nhật ký khớp bộ lọc' : 'Chưa có bản ghi nhật ký kiểm toán nào'}
        emptyDescription={
          hasFilters
            ? 'Thử xóa bớt điều kiện lọc hoặc đổi từ khóa tìm kiếm.'
            : 'Mọi thao tác tạo, sửa, xóa dữ liệu trên hệ thống sẽ được tự động ghi nhận tại đây.'
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" onClick={() => setQuery(DEFAULT_QUERY)}>
              Xóa bộ lọc
            </Button>
          ) : undefined
        }
        page={query.page || 1}
        pageSize={query.pageSize || 20}
        totalItems={data?.totalItems || 0}
        onPageChange={(p) => setQuery((prev) => ({ ...prev, page: p }))}
        onPageSizeChange={(pageSize) => setQuery((prev) => ({ ...prev, pageSize, page: 1 }))}
        onRowClick={(row) => setDetailId(row.id)}
      />

      {detailId && <AuditLogDetailDrawer logId={detailId} onClose={() => setDetailId(null)} />}
    </div>
  );
};
