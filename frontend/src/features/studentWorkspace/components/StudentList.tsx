import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  GraduationCap,
  FileText,
  Eye,
  Phone,
  Mail,
  CircleDot,
  Building2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { QuickFilterPopover } from '../../../components/common/datagrid/QuickFilterPopover';
import type { DataGridGroupOption } from '@/components/common/datagrid/index';
import { FilterChip, InlineFilterChips } from '../../../components/common/InlineFilterChips';
import { useMediaQuery } from '../../../hooks/useMediaQuery';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { formatDateOnly } from '@/lib/utils';
import { useStudentsPaged } from '../hooks/useStudents';
import { useLegalEntitiesPaged } from '../../organization/hooks/useLegalEntities';
import {
  Button,
  StatusBadge,
  SearchInput,
  EmptyState,
  Skeleton,
  DataGrid,
  type Column,
} from '@/components/common';
import { ServerPagination } from '@/components/common/ServerPagination';
import { asApiError, isForbiddenError } from '@/components/common/QueryState';
import type { StudentListItemDto } from '../types';

const GENDER_LABELS: Record<string, string> = {
  Male: 'Nam',
  Female: 'Nữ',
  Other: 'Khác',
  Unspecified: 'Chưa xác định',
};

/** Bỏ tiền tố loại hình công ty để tên pháp nhân không chiếm hết cột (tên đầy đủ vẫn có ở tooltip). */
const shortOrgName = (name?: string | null) =>
  (name ?? '')
    .replace(/^(Công ty|Cty)\s+(Cổ phần|CP|TNHH( MTV)?|Trách nhiệm hữu hạn)\s+/i, '')
    .replace(/^Công ty\s+/i, '')
    .trim();

const STATUS_LABELS: Record<string, string> = {
  Active: 'Hoạt động',
  Pending: 'Chờ duyệt',
  Inactive: 'Tạm ngưng',
};

/** Bộ lọc danh sách lưu trên URL (Rule 25 mục 2) → vào hồ sơ 360° rồi Quay lại vẫn giữ nguyên. */
interface StudentListQuery {
  q: string;
  status: string;
  legalEntityId: string;
  page: number;
  pageSize: number;
}

const LIST_DEFAULTS: StudentListQuery = { q: '', status: '', legalEntityId: '', page: 1, pageSize: 20 };
const LIST_KINDS = { page: 'number', pageSize: 'number' } as const;

const StudentStatusBadge: React.FC<{ status: string }> = ({ status }) => (
  <StatusBadge status={status} label={STATUS_LABELS[status] ?? status} size="sm" />
);

/** Mô tả lỗi tải danh sách: thông điệp máy chủ + mã tra cứu (Rule 25 mục 1.3). */
const describeLoadError = (error: unknown) => {
  const e = asApiError(error);
  return [e.message || 'Không thể lấy dữ liệu từ máy chủ.', e.traceId ? `Mã tra cứu: ${e.traceId}` : '']
    .filter(Boolean)
    .join(' · ');
};

interface StudentListProps {
  onCreateClick: () => void;
}

export const StudentList: React.FC<StudentListProps> = ({ onCreateClick }) => {
  const navigate = useNavigate();
  const isTableLayout = useMediaQuery('(min-width: 768px)');
  const [query, setQuery] = useUrlQueryState<StudentListQuery>(LIST_DEFAULTS, LIST_KINDS);
  const { q: searchTerm, status: statusFilter, legalEntityId: legalEntityFilter, page, pageSize } = query;
  // Ô tìm kiếm gõ cục bộ, ghi lên URL sau 300ms để không gọi API theo từng phím.
  const [searchText, setSearchText] = useState(query.q);

  useEffect(() => {
    const t = window.setTimeout(() => {
      const next = searchText.trim();
      if (next !== query.q) setQuery((prev) => ({ ...prev, q: next, page: 1 }));
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchText, query.q, setQuery]);

  /** Đổi bộ lọc → về trang 1. */
  const patchFilters = (patch: Partial<StudentListQuery>) => setQuery((prev) => ({ ...prev, ...patch, page: 1 }));
  const setPage = (p: number) => setQuery((prev) => ({ ...prev, page: p }));
  const setStatusFilter = (status: string) => patchFilters({ status });
  const setLegalEntityFilter = (legalEntityId: string) => patchFilters({ legalEntityId });
  const clearSearch = () => {
    setSearchText('');
    patchFilters({ q: '' });
  };

  const { data, isLoading, isError, error, refetch } = useStudentsPaged({
    pageNumber: page,
    pageSize,
    searchTerm: searchTerm.trim() || undefined,
    status: statusFilter || undefined,
    legalEntityId: legalEntityFilter || undefined,
  });

  const { data: legalEntitiesData } = useLegalEntitiesPaged({ page: 1, pageSize: 50 });

  const statusOptions = [
    { value: '', label: 'Tất cả' },
    { value: 'Active', label: 'Hoạt động' },
    { value: 'Pending', label: 'Chờ duyệt' },
    { value: 'Inactive', label: 'Tạm ngưng' },
  ];

  const legalEntityOptions = [
    { value: '', label: 'Tất cả pháp nhân' },
    ...(legalEntitiesData?.items || []).map((le) => ({ value: le.id, label: le.name })),
  ];

  const openDossier = (student: StudentListItemDto) => navigate(`/student-dossier/${student.id}`);

  const clearAllFilters = () => {
    setSearchText('');
    patchFilters({ q: '', status: '', legalEntityId: '' });
  };

  const hasFilters = Boolean(searchTerm.trim() || statusFilter || legalEntityFilter);

  const columns: Column<StudentListItemDto>[] = useMemo(
    () => [
      {
        key: 'code',
        header: 'Mã học viên',
        width: '150px',
        stickyLeft: true,
        stickyLeftOffsetPx: 0,
        accessorKey: 'code',
        filterType: 'text',
        render: (r) => (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <GraduationCap className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-sky-400" />
            <span className="font-mono text-xs font-semibold text-sky-700 dark:text-sky-400">{r.code}</span>
          </span>
        ),
      },
      {
        key: 'fullName',
        header: 'Họ và tên',
        minWidth: '200px',
        accessorFn: (r) => `${r.fullName} · ${r.nationality || 'Việt Nam'}`,
        filterType: 'text',
        render: (r) => (
          <div className="min-w-0">
            <p
              className="truncate font-semibold text-slate-900 dark:text-slate-100"
              title={`${r.fullName} · ${r.nationality || 'Việt Nam'}`}
            >
              {r.fullName}
            </p>
            {/* Rule 25 §6: quốc tịch mặc định (Việt Nam) không lặp ở mọi dòng — chỉ hiện khi khác mặc định. */}
            {r.nationality && r.nationality !== 'Việt Nam' && (
              <p className="truncate text-[11px] text-slate-400">{r.nationality}</p>
            )}
          </div>
        ),
      },
      {
        key: 'dob',
        header: 'Ngày sinh · Giới tính',
        width: '145px',
        accessorFn: (r) =>
          [formatDateOnly(r.dateOfBirth), GENDER_LABELS[r.gender ?? ''] ?? (r.gender || '')].filter(Boolean).join(' · '),
        filterType: 'text',
        render: (r) => (
          <div className="whitespace-nowrap text-xs">
            <p className="tabular-nums text-slate-700 dark:text-slate-200">{formatDateOnly(r.dateOfBirth)}</p>
            <p className="text-[11px] text-slate-400">{GENDER_LABELS[r.gender ?? ''] ?? (r.gender || '—')}</p>
          </div>
        ),
      },
      {
        key: 'contact',
        header: 'Liên hệ',
        width: '230px',
        accessorFn: (r) => [r.primaryPhone, r.primaryEmail].filter(Boolean).join(' · '),
        filterType: 'text',
        render: (r) =>
          !r.primaryPhone && !r.primaryEmail ? (
            <span className="text-slate-300 dark:text-slate-600">—</span>
          ) : (
            <div className="min-w-0 text-xs">
              {r.primaryPhone && (
                <p className="flex items-center gap-1 text-slate-700 dark:text-slate-200">
                  <Phone className="h-3 w-3 shrink-0 text-slate-400" />
                  <span className="truncate font-mono tabular-nums">{r.primaryPhone}</span>
                </p>
              )}
              {r.primaryEmail && (
                <p className="flex min-w-0 items-center gap-1 text-[11px] text-slate-500" title={r.primaryEmail}>
                  <Mail className="h-3 w-3 shrink-0 text-slate-400" />
                  <span className="truncate">{r.primaryEmail}</span>
                </p>
              )}
            </div>
          ),
      },
      {
        key: 'legalEntity',
        header: 'Pháp nhân quản lý',
        width: '220px',
        accessorFn: (r) => shortOrgName(r.legalEntityName) || 'Chưa phân bổ',
        filterType: 'text',
        render: (r) => (
          <span
            className="block truncate text-xs font-medium text-slate-700 dark:text-slate-200"
            title={r.legalEntityName || undefined}
          >
            {shortOrgName(r.legalEntityName) || '—'}
          </span>
        ),
      },
      {
        key: 'applications',
        header: 'Hồ sơ du học',
        width: '120px',
        align: 'center',
        accessorKey: 'applicationCount',
        filterType: 'number',
        render: (r) => (
          <span
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
              r.applicationCount > 0
                ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300'
                : 'border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500'
            }`}
          >
            <FileText className="h-3 w-3" />
            {r.applicationCount} hồ sơ
          </span>
        ),
      },
      {
        key: 'status',
        header: 'Trạng thái',
        width: '125px',
        accessorFn: (r) => STATUS_LABELS[r.status] ?? r.status,
        filterType: 'enum',
        filterOptions: statusOptions.filter((o) => o.value).map((o) => ({ value: o.label, label: o.label })),
        render: (r) => <StudentStatusBadge status={r.status} />,
      },
      {
        key: 'actions',
        header: '',
        width: '56px',
        align: 'center',
        stickyRight: true,
        render: (r) => (
          <Button
            variant="ghost"
            size="xs"
            onClick={(e) => {
              e.stopPropagation();
              openDossier(r);
            }}
            className="w-7 p-0 text-slate-500 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-sky-950/50 dark:hover:text-sky-300"
            title="Mở hồ sơ 360°"
            aria-label={`Mở hồ sơ 360° của ${r.fullName}`}
          >
            <Eye className="h-4 w-4" />
          </Button>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const groupOptions: DataGridGroupOption[] = useMemo(
    () => [
      {
        key: 'legalEntity',
        label: 'Pháp nhân quản lý',
        getGroupKey: (r: StudentListItemDto) => shortOrgName(r.legalEntityName) || 'Chưa phân bổ',
      },
      {
        key: 'status',
        label: 'Trạng thái',
        getGroupKey: (r: StudentListItemDto) =>
          statusOptions.find((o) => o.value === r.status)?.label ?? r.status,
      },
      {
        key: 'nationality',
        label: 'Quốc tịch',
        getGroupKey: (r: StudentListItemDto) => r.nationality || 'Việt Nam',
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const selectedLegalEntityName = legalEntityOptions.find((o) => o.value === legalEntityFilter)?.label;

  const toolbarExtraLeft = (
    <div className="flex items-center gap-1.5 min-w-0 flex-1">
      <SearchInput
        size="sm"
        value={searchText}
        onChange={setSearchText}
        onClear={clearSearch}
        placeholder="Tìm mã HV, họ tên…"
        aria-label="Tìm học viên theo mã hoặc họ tên"
        className="min-w-0 w-44 sm:w-52 shrink-0"
      />

      {/* Quick status segmented tabs */}
      <div
        role="tablist"
        aria-label="Lọc nhanh trạng thái hồ sơ"
        className="hidden md:inline-flex h-[26px] items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/80 shrink-0"
      >
        {statusOptions.map((opt) => {
          const active = statusFilter === opt.value;
          return (
            <button
              key={opt.value || 'all'}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStatusFilter(opt.value)}
              className={`inline-flex h-full items-center px-2.5 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 font-semibold shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      <QuickFilterPopover
        query={{ status: statusFilter, legalEntityId: legalEntityFilter }}
        storageKey="shd_filters_workspace_students"
        matchCount={data?.totalItems}
        className="rounded-md shrink-0"
        onChange={(patch) => {
          const next: Partial<StudentListQuery> = {};
          if ('status' in patch) next.status = patch.status ?? '';
          if ('legalEntityId' in patch) next.legalEntityId = patch.legalEntityId ?? '';
          patchFilters(next);
        }}
        fields={[
          { id: 'status', label: 'Trạng thái', icon: CircleDot, options: statusOptions.filter((o) => o.value) },
          { id: 'legalEntityId', label: 'Pháp nhân', icon: Building2, options: legalEntityOptions.filter((o) => o.value) },
        ]}
      />

      {hasFilters && (
        <InlineFilterChips onClearAll={clearAllFilters} label="" className="min-w-[80px] max-w-[30%]">
          {searchTerm.trim() && (
            <FilterChip label={`"${searchTerm.trim()}"`} onRemove={clearSearch} />
          )}
          {statusFilter && (
            <FilterChip
              label={`Trạng thái: ${statusOptions.find((o) => o.value === statusFilter)?.label ?? statusFilter}`}
              onRemove={() => setStatusFilter('')}
            />
          )}
          {legalEntityFilter && (
            <FilterChip
              label={`Pháp nhân: ${shortOrgName(selectedLegalEntityName) || '...'}`}
              onRemove={() => setLegalEntityFilter('')}
            />
          )}
        </InlineFilterChips>
      )}
    </div>
  );

  if (!isTableLayout) {
    return (
      <div className="space-y-2.5">
        <div className="flex items-center gap-1.5 min-w-0 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-2">
          {toolbarExtraLeft}
        </div>
        {isLoading ? (
          <div className="space-y-2" aria-busy="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-24 w-full rounded-xl" />
            ))}
          </div>
        ) : isError ? (
          <EmptyState
            icon={<GraduationCap className="w-6 h-6 text-rose-500" />}
            title={isForbiddenError(error) ? 'Không có quyền truy cập (403)' : 'Lỗi tải danh sách học viên'}
            description={describeLoadError(error)}
            action={{ label: 'Thử lại', onClick: () => refetch() }}
          />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={<GraduationCap className="w-6 h-6" />}
            title="Chưa có học viên nào"
            description={
              hasFilters
                ? 'Không tìm thấy học viên nào phù hợp với bộ lọc hiện tại.'
                : 'Bắt đầu tiếp nhận và quản lý hồ sơ học viên đầu tiên vào hệ thống.'
            }
            action={
              hasFilters
                ? { label: 'Xoá bộ lọc', onClick: clearAllFilters }
                : { label: 'Tạo hồ sơ học viên', onClick: onCreateClick, icon: <Plus className="w-4 h-4" /> }
            }
          />
        ) : (
          <>
            <ul className="space-y-2" aria-label="Danh sách hồ sơ du học 360°">
              {data.items.map((r) => (
                <li
                  key={r.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button type="button" onClick={() => openDossier(r)} className="min-w-0 text-left">
                      <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {r.fullName}
                      </span>
                      <span className="block font-mono text-[11px] text-sky-700 dark:text-sky-400">{r.code}</span>
                    </button>
                    <StudentStatusBadge status={r.status} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {r.primaryPhone && (
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Phone className="w-3 h-3 text-slate-400" /> {r.primaryPhone}
                      </span>
                    )}
                    {r.dateOfBirth && (
                      <span className="tabular-nums text-slate-500">
                        {formatDateOnly(r.dateOfBirth)} · {GENDER_LABELS[r.gender ?? ''] ?? '—'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2 text-xs">
                    <span className="truncate text-slate-500 dark:text-slate-400">
                      {shortOrgName(r.legalEntityName) || '—'} · <strong>{r.applicationCount}</strong> hồ sơ
                    </span>
                    <Button variant="outline" size="xs" onClick={() => openDossier(r)} icon={<Eye className="w-3.5 h-3.5" />}>
                      Mở 360°
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <ServerPagination
              page={page}
              pageSize={pageSize}
              totalItems={data.totalItems}
              onPageChange={setPage}
              onPageSizeChange={(sz) => patchFilters({ pageSize: sz })}
              itemLabel="học viên"
            />
          </>
        )}
      </div>
    );
  }

  return (
    <DataGrid
      data={data?.items ?? []}
      columns={columns}
      rowKey={(r) => r.id}
      gridStorageKey="student_dossier_360"
      groupOptions={groupOptions}
      rowHighlight={(r) => (r.status === 'Pending' ? { className: 'bg-amber-50/55 dark:bg-amber-950/25' } : null)}
      toolbarExtraLeft={toolbarExtraLeft}
      hideToolbarSearch={true}
      isLoading={isLoading}
      isError={isError}
      error={error}
      onRetry={() => refetch()}
      errorTitle={isForbiddenError(error) ? 'Không có quyền truy cập (403 Forbidden)' : 'Lỗi tải danh sách học viên'}
      page={page}
      pageSize={pageSize}
      totalItems={data?.totalItems ?? 0}
      onPageChange={setPage}
      onPageSizeChange={(size) => patchFilters({ pageSize: size })}
      onRowClick={openDossier}
      emptyIcon={<GraduationCap className="w-6 h-6" />}
      emptyTitle="Chưa có học viên nào"
      emptyDescription={
        hasFilters
          ? 'Không tìm thấy học viên nào phù hợp với bộ lọc hiện tại.'
          : 'Bắt đầu tiếp nhận và quản lý hồ sơ học viên đầu tiên vào hệ thống.'
      }
      emptyAction={
        hasFilters ? (
          <Button variant="secondary" size="sm" onClick={clearAllFilters}>
            Xoá bộ lọc
          </Button>
        ) : (
          <Button variant="primary" size="sm" onClick={onCreateClick} icon={<Plus className="w-4 h-4" />}>
            Tạo hồ sơ học viên
          </Button>
        )
      }
    />
  );
};
