import React from 'react';
import { Eye, Pencil, Phone, UserX } from 'lucide-react';
import { Button, EmptyState, Skeleton, StatusBadge, UserAvatar } from '@/components/common';
import { ServerPagination } from '@/components/common/ServerPagination';
import { studentDirectoryService } from '../services/studentDirectoryService';
import { StudentDirectoryListItem } from '../types/studentDirectory';
import { DossierProgressCell } from '../../studentChecklist/components/DossierProgressCell';

export const studentStatusBadge = (status?: string | null) => {
  const s = String(status || '').toUpperCase();
  if (s === 'ACTIVE') return { variant: 'success' as const, label: 'Hoạt động' };
  if (s === 'INACTIVE') return { variant: 'danger' as const, label: 'Ngừng hoạt động' };
  if (s === 'DRAFT') return { variant: 'warning' as const, label: 'Bản nháp' };
  return { variant: s || 'default', label: s || '—' };
};

const genderLabel = (g?: string | null) => {
  const v = String(g ?? '').toUpperCase();
  if (v === 'MALE') return 'Nam';
  if (v === 'FEMALE') return 'Nữ';
  return v ? 'Khác' : null;
};

interface StudentMobileCardListProps {
  data: StudentDirectoryListItem[];
  totalItems: number;
  currentPage: number;
  pageSize: number;
  isLoading: boolean;
  selectedKeys: Set<string>;
  canManage?: boolean;
  selectionBanner?: React.ReactNode;
  emptyTitle: string;
  emptyDescription: string;
  emptyAction?: React.ReactNode;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onToggleSelect: (key: string) => void;
  onOpenQuickView: (partyId: string) => void;
  onEdit: (student: StudentDirectoryListItem) => void;
  onOpenAvatar: (student: StudentDirectoryListItem) => void;
}

/**
 * Danh sách học viên dạng thẻ cho màn hình hẹp (< 768px).
 * Bảng nhiều cột với cột Thao tác cố định không đọc được trên điện thoại (QA BUG-03),
 * nên mỗi học viên hiển thị thành một thẻ: tên + mã + trạng thái, liên hệ, tiến độ hồ sơ, phụ trách.
 */
export const StudentMobileCardList: React.FC<StudentMobileCardListProps> = ({
  data,
  totalItems,
  currentPage,
  pageSize,
  isLoading,
  selectedKeys,
  canManage,
  selectionBanner,
  emptyTitle,
  emptyDescription,
  emptyAction,
  onPageChange,
  onPageSizeChange,
  onToggleSelect,
  onOpenQuickView,
  onEdit,
  onOpenAvatar,
}) => {
  if (isLoading && data.length === 0) {
    return (
      <div className="space-y-2" aria-busy="true">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  if (data.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />;
  }

  return (
    <div className="space-y-2">
      {selectionBanner}

      <ul className="space-y-2" aria-label="Danh sách học viên">
        {data.map((row) => {
          const selected = selectedKeys.has(row.partyId);
          const status = studentStatusBadge(row.status);
          const gender = genderLabel(row.gender);
          const avatarUrl =
            row.avatarUrl || row.avatarDocumentId
              ? studentDirectoryService.getAvatarUrl(row.partyId)
              : undefined;
          const meta = [gender, row.age !== undefined && row.age !== null ? `${row.age} tuổi` : null].filter(Boolean);

          return (
            <li
              key={row.partyId}
              className={`rounded-lg border bg-white dark:bg-slate-850 p-3 shadow-xs transition-colors ${
                selected
                  ? 'border-sky-400 ring-1 ring-sky-300 dark:border-sky-600'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={() => onToggleSelect(row.partyId)}
                  aria-label={`Chọn ${row.fullName}`}
                  className="mt-2.5 h-4 w-4 shrink-0 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <button
                  type="button"
                  onClick={() => onOpenAvatar(row)}
                  className="shrink-0 rounded-full focus:outline-hidden focus:ring-2 focus:ring-sky-500/40"
                  title="Xem/sửa ảnh đại diện"
                >
                  <UserAvatar name={row.fullName} src={avatarUrl} size="sm" className="w-9 h-9" />
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenQuickView(row.partyId)}
                      className="min-w-0 text-left"
                    >
                      <span className="block text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100 break-words">
                        {row.fullName}
                      </span>
                      <span className="block font-mono text-[11px] text-sky-700 dark:text-sky-400">{row.code}</span>
                    </button>
                    <StatusBadge status={status.variant} label={status.label} size="sm" />
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                    {meta.length > 0 && <span>{meta.join(' · ')}</span>}
                    {row.primaryPhone && (
                      <a
                        href={`tel:${row.primaryPhone.replace(/\s+/g, '')}`}
                        className="inline-flex items-center gap-1 font-mono text-sky-700 dark:text-sky-400"
                      >
                        <Phone className="w-3 h-3" />
                        {row.primaryPhone}
                      </a>
                    )}
                    {meta.length === 0 && !row.primaryPhone && (
                      <span className="text-slate-500">Chưa có thông tin liên hệ</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-2 border-t border-slate-100 dark:border-slate-800 pt-2 [&>div]:!space-y-0">
                <DossierProgressCell
                  level={row.dossierProgressLevel}
                  percent={row.dossierProgressPercent}
                  passed={row.dossierPassedItems}
                  total={row.dossierTotalItems}
                  overdue={row.dossierOverdueItems}
                  currentStage={row.dossierCurrentStage}
                  nextDueDate={row.dossierNextDueDate}
                  overdueItemsCsv={row.dossierOverdueItemsCsv}
                  templateName={row.dossierTemplateName}
                />
              </div>

              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-xs text-slate-600 dark:text-slate-300">
                  {row.salesOwnerFullName ? (
                    <>Sales: <span className="font-medium">{row.salesOwnerFullName}</span></>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <UserX className="w-3 h-3" /> Chưa giao Sales
                    </span>
                  )}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onOpenQuickView(row.partyId)}
                    icon={<Eye className="w-4 h-4" />}
                    className="h-9 px-2.5 text-xs"
                  >
                    Xem
                  </Button>
                  {canManage && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onEdit(row)}
                      icon={<Pencil className="w-4 h-4" />}
                      className="h-9 px-2.5 text-xs"
                    >
                      Sửa
                    </Button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <ServerPagination
        page={currentPage}
        pageSize={pageSize}
        totalItems={totalItems}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        pageSizeOptions={[10, 20, 50, 100]}
        isFetching={isLoading}
        itemLabel="học viên"
      />
    </div>
  );
};
