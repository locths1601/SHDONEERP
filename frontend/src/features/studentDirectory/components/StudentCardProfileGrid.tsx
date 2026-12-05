import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Briefcase,
  Building2,
  ClipboardList,
  Eye,
  GitBranch,
  GraduationCap,
  Mail,
  MapPin,
  Pencil,
  Phone,
  PlaneTakeoff,
  RefreshCw,
  UserCheck,
  UserX,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { CONTROL_FOCUS, CONTROL_HEIGHT, CONTROL_RADIUS, CONTROL_TEXT } from '@/lib/controlSize';
import { Button, EmptyState, IconButton, Skeleton, StatusBadge, UserAvatar } from '@/components/common';
import type { StatusTone } from '@/components/common';
import { ServerPagination } from '@/components/common/ServerPagination';
import { formatDateOnly } from '../../../lib/utils';
import { studentDirectoryService } from '../services/studentDirectoryService';
import type { StudentDirectoryListItem } from '../types/studentDirectory';
import { DossierProgressBadge } from '../../studentChecklist/components/DossierProgressCell';
import type { DossierProgressLevel } from '../../studentChecklist/types';
import { StudentAvatarViewerModal } from './StudentAvatarViewerModal';
import { studentStatusBadge } from './StudentMobileCardList';

const shortOrgName = (name?: string | null) =>
  (name ?? '')
    .replace(/^(Công ty|Cty)\s+(Cổ phần|CP|TNHH( MTV)?|Trách nhiệm hữu hạn)\s+/i, '')
    .replace(/^Công ty\s+/i, '')
    .trim();

/** Kết quả visa → nhãn tiếng Việt + tông StatusBadge (Rule 20 §1: không tự tô màu nhãn trạng thái). */
const VISA_META: Record<string, { label: string; tone: StatusTone }> = {
  Pending: { label: 'Chờ visa', tone: 'warning' },
  Granted: { label: 'Có visa', tone: 'success' },
  Refused: { label: 'Trượt visa', tone: 'danger' },
  Supplement: { label: 'Bổ sung', tone: 'warning' },
};

const PROGRESS_BAR_COLOR: Record<DossierProgressLevel, string> = {
  NoChecklist: 'bg-slate-300 dark:bg-slate-600',
  OnTrack: 'bg-sky-500',
  NeedsSupplement: 'bg-amber-500',
  Overdue: 'bg-rose-500',
  Completed: 'bg-emerald-500',
};

const SORT_FIELDS = [
  { value: 'FullName', label: 'Họ và tên' },
  { value: 'Code', label: 'Mã học viên' },
  { value: 'DossierProgress', label: 'Tiến độ hồ sơ' },
  { value: 'DossierMilestone', label: 'Mốc hồ sơ' },
  { value: 'DepartureDate', label: 'Ngày bay' },
  { value: 'EnrollmentDate', label: 'Ngày nhập học' },
  { value: 'UpdatedAtUtc', label: 'Cập nhật gần nhất' },
  { value: 'CreatedAtUtc', label: 'Ngày tạo' },
];

interface StudentCardProfileGridProps {
  data: StudentDirectoryListItem[];
  totalItems: number;
  currentPage: number;
  pageSize: number;
  isLoading: boolean;
  isError: boolean;
  selectedKeys: Set<string>;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  canManage?: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onSortChange: (sortBy: string, sortOrder: 'ASC' | 'DESC') => void;
  onToggleSelect: (key: string) => void;
  onToggleSelectAllPage: () => void;
  onOpenQuickView: (partyId: string) => void;
  onEdit: (student: StudentDirectoryListItem) => void;
  onClearFilters: () => void;
  onRetry?: () => void;
  emptyState?: { title: string; description: string; action?: React.ReactNode };
  toolbarExtraLeft?: React.ReactNode;
  toolbarExtraRight?: React.ReactNode;
  mobileToolbar?: React.ReactNode;
}

export const StudentCardProfileGrid: React.FC<StudentCardProfileGridProps> = ({
  data,
  totalItems,
  currentPage,
  pageSize,
  isLoading,
  isError,
  selectedKeys,
  sortBy = 'FullName',
  sortOrder = 'ASC',
  canManage,
  onPageChange,
  onPageSizeChange,
  onSortChange,
  onToggleSelect,
  onToggleSelectAllPage,
  onOpenQuickView,
  onEdit,
  onClearFilters,
  onRetry,
  emptyState,
  toolbarExtraLeft,
  toolbarExtraRight,
  mobileToolbar,
}) => {
  const [avatarPreviewParty, setAvatarPreviewParty] = useState<StudentDirectoryListItem | null>(null);

  const pageAllSelected = data.length > 0 && data.every((row) => selectedKeys.has(row.partyId));
  const pageSomeSelected = !pageAllSelected && data.some((row) => selectedKeys.has(row.partyId));

  const activeSortField = SORT_FIELDS.some((s) => s.value === sortBy) ? sortBy : 'FullName';
  const activeSortOrder: 'ASC' | 'DESC' = sortOrder === 'DESC' ? 'DESC' : 'ASC';

  const emptyTitle = emptyState?.title ?? 'Không tìm thấy học viên nào';
  const emptyDescription =
    emptyState?.description ??
    'Không có hồ sơ học viên nào phù hợp với bộ lọc hiện tại hoặc phạm vi quyền của bạn.';
  const emptyAction =
    emptyState?.action ?? (
      <Button variant="secondary" size="sm" onClick={onClearFilters}>
        Xóa bộ lọc
      </Button>
    );

  return (
    <div className="space-y-2.5 w-full">
      {/* Thanh công cụ thống nhất đồng bộ với Bảng — Rule 25 §4 "2 hàng": chỉ 1 hàng toolbar, gộp Chọn trang + Sắp xếp
          vào cụm bên phải (shrink-0), vùng chế độ xem / bộ lọc bên trái cuộn ngang (flex-1 min-w-0 overflow-x-auto). */}
      <div className="flex items-center gap-1.5 sm:gap-2 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs px-2 sm:px-3 py-1 text-xs">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none min-w-0 flex-1">
          {toolbarExtraLeft && <div className="hidden md:flex items-center gap-1.5 min-w-0">{toolbarExtraLeft}</div>}
          {mobileToolbar && <div className="md:hidden flex items-center min-w-0">{mobileToolbar}</div>}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {data.length > 0 && (
            <label
              className={cn(
                'inline-flex items-center gap-1.5 cursor-pointer select-none rounded-md px-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800',
                CONTROL_HEIGHT.sm
              )}
              title={`Chọn tất cả ${data.length} hồ sơ trên trang này (tổng ${totalItems.toLocaleString('vi-VN')} hồ sơ)`}
            >
              <input
                type="checkbox"
                checked={pageAllSelected}
                ref={(el) => {
                  if (el) el.indeterminate = pageSomeSelected;
                }}
                onChange={() => onToggleSelectAllPage()}
                aria-label="Chọn tất cả học viên trên trang này"
                className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
              />
              <span className="hidden xl:inline whitespace-nowrap tabular-nums">Chọn trang ({data.length})</span>
            </label>
          )}

          <select
            aria-label="Sắp xếp thẻ học viên theo"
            title="Sắp xếp thẻ học viên theo"
            value={activeSortField}
            onChange={(e) => onSortChange(e.target.value, activeSortOrder)}
            className={cn(
              'w-28 sm:w-36 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 outline-none cursor-pointer',
              CONTROL_HEIGHT.sm,
              CONTROL_TEXT.sm,
              CONTROL_RADIUS,
              CONTROL_FOCUS
            )}
          >
            {SORT_FIELDS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <IconButton
            variant="outline"
            size="sm"
            onClick={() => onSortChange(activeSortField, activeSortOrder === 'ASC' ? 'DESC' : 'ASC')}
            icon={activeSortOrder === 'ASC' ? ArrowUp : ArrowDown}
            label={activeSortOrder === 'ASC' ? 'Đang tăng dần — nhấn để đảo chiều sắp xếp' : 'Đang giảm dần — nhấn để đảo chiều sắp xếp'}
            aria-label="Đảo chiều sắp xếp"
            className="text-slate-600 dark:text-slate-300"
          />

          {toolbarExtraRight && <div className="hidden md:flex items-center gap-1.5">{toolbarExtraRight}</div>}
        </div>
      </div>

      {/* Trạng thái Lỗi / Đang tải / Trống / Lưới Thẻ Card Profile */}
      {isError ? (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-white dark:bg-slate-900 p-6">
          <EmptyState
            icon={<AlertTriangle className="w-7 h-7 text-rose-500" />}
            title="Không tải được danh sách thẻ hồ sơ"
            description="Có lỗi xảy ra khi tải dữ liệu từ máy chủ. Vui lòng thử lại."
            action={
              onRetry ? (
                <Button variant="outline" size="sm" icon={<RefreshCw className="w-3.5 h-3.5" />} onClick={onRetry}>
                  Thử lại
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : isLoading && data.length === 0 ? (
        <div
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5"
          aria-busy="true"
          aria-label="Đang tải thẻ hồ sơ học viên"
        >
          {/* Khung xương theo đúng bố cục thẻ (không dùng chiều cao px cứng) để tránh nhảy layout khi dữ liệu về. */}
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="flex flex-col gap-2.5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/95 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 w-16" />
              </div>
              <div className="flex items-center gap-3">
                <Skeleton className="h-12 w-12 shrink-0 rounded-2xl" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-14 w-full rounded-xl" />
              <div className="flex items-center justify-between gap-2 pt-2">
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-7 w-16" />
              </div>
            </div>
          ))}
        </div>
      ) : data.length === 0 ? (
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
        </div>
      ) : (
        <ul
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5"
          aria-label="Danh sách thẻ hồ sơ học viên"
        >
          {data.map((row) => {
            const isSelected = selectedKeys.has(row.partyId);
            const status = studentStatusBadge(row.status);
            const visa = row.visaResult ? VISA_META[row.visaResult] : null;
            const lv = (row.dossierProgressLevel ?? 'NoChecklist') as DossierProgressLevel;
            const pct = Math.min(100, Math.max(0, row.dossierProgressPercent ?? 0));
            const avatarUrl =
              row.avatarUrl || row.avatarDocumentId
                ? studentDirectoryService.getAvatarUrl(row.partyId)
                : undefined;

            const isOverdue = lv === 'Overdue';
            const isCompleted = lv === 'Completed' || row.visaResult === 'Granted';
            const isWarning = lv === 'NeedsSupplement';
            const topStripeCls = isOverdue
              ? 'bg-gradient-to-r from-rose-500 via-rose-400 to-orange-400'
              : isCompleted
                ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                : isWarning
                  ? 'bg-gradient-to-r from-amber-500 to-orange-400'
                  : lv === 'OnTrack'
                    ? 'bg-gradient-to-r from-sky-500 to-indigo-500'
                    : 'bg-slate-200 dark:bg-slate-700/80';

            const genderText =
              String(row.gender ?? '').toUpperCase() === 'MALE'
                ? 'Nam'
                : String(row.gender ?? '').toUpperCase() === 'FEMALE'
                  ? 'Nữ'
                  : null;
            const demoParts = [
              genderText,
              row.age !== undefined && row.age !== null ? `${row.age} tuổi` : null,
              row.permanentProvinceName,
            ].filter(Boolean);

            const passportSoon =
              row.passportExpiry && new Date(row.passportExpiry).getTime() - Date.now() < 180 * 86400000;
            const score = row.completenessScore ?? 0;

            return (
              <li
                key={row.partyId}
                className={cn(
                  'group relative flex flex-col rounded-2xl border bg-white dark:bg-slate-900/95 shadow-2xs transition-all duration-200 overflow-hidden',
                  isSelected
                    ? 'border-sky-500 ring-2 ring-sky-500/20 dark:border-sky-400'
                    : isOverdue
                      ? 'border-rose-200/90 dark:border-rose-900/70 hover:border-rose-300 dark:hover:border-rose-700 hover:shadow-md'
                      : 'border-slate-200/90 dark:border-slate-800 hover:border-sky-300 dark:hover:border-sky-700 hover:shadow-md'
                )}
              >
                {/* Thanh nhấn trạng thái phía trên thẻ */}
                <div className={cn('h-1 w-full shrink-0', topStripeCls)} aria-hidden="true" />

                <div className="flex flex-1 flex-col p-3.5 gap-2.5">
                  {/* Hàng 1: Checkbox + Mã HV + Nhãn trạng thái & Visa */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(row.partyId)}
                        aria-label={`Chọn ${row.fullName}`}
                        className="h-3.5 w-3.5 shrink-0 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                      />
                      {/* Mã HV là liên kết mở QuickView (không phải nhãn trạng thái) → kiểu link, không tự tô nền badge. */}
                      <button
                        type="button"
                        onClick={() => onOpenQuickView(row.partyId)}
                        className="font-mono text-[11px] font-bold text-sky-700 dark:text-sky-300 hover:underline underline-offset-2 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 cursor-pointer truncate"
                        title="Xem nhanh hồ sơ 360°"
                      >
                        {row.code}
                      </button>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {visa && <StatusBadge status={row.visaResult ?? ''} label={visa.label} tone={visa.tone} size="sm" />}
                      <StatusBadge status={status.variant} label={status.label} size="sm" />
                    </div>
                  </div>

                  {/* Hàng 2: Profile Hero (Avatar lớn + Họ tên + Nhân khẩu học) */}
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => setAvatarPreviewParty(row)}
                      className="shrink-0 rounded-2xl focus:outline-hidden focus:ring-2 focus:ring-sky-500/40 cursor-pointer"
                      title="Nhấn để xem/tải ảnh đại diện"
                    >
                      <UserAvatar
                        name={row.fullName}
                        src={avatarUrl}
                        size="md"
                        className="w-12 h-12 rounded-2xl ring-2 ring-slate-100 dark:ring-slate-800 shadow-xs"
                      />
                    </button>

                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onOpenQuickView(row.partyId)}
                        className="text-left block w-full font-bold text-sm text-slate-900 dark:text-slate-100 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors truncate cursor-pointer"
                        title={`${row.fullName} — Nhấn để xem nhanh 360°`}
                      >
                        {row.fullName}
                      </button>

                      {/* Rule 25 §6: một dòng phụ duy nhất; học vấn chuyển vào tooltip, bỏ câu "Chưa cập nhật" khi trống. */}
                      {(demoParts.length > 0 || row.educationLevelName || row.degreeName) && (
                        <div
                          className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate"
                          title={[demoParts.join(' · '), [row.educationLevelName, row.degreeName].filter(Boolean).join(' · ')]
                            .filter(Boolean)
                            .join(' — ')}
                        >
                          {demoParts.length > 0
                            ? demoParts.join(' · ')
                            : [row.educationLevelName, row.degreeName].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Hàng 3: Thông tin liên hệ & Kế hoạch du học */}
                  <div className="rounded-xl bg-slate-50/90 dark:bg-slate-800/45 border border-slate-100 dark:border-slate-800/80 p-2.5 space-y-1.5 text-xs">
                    {/* Liên hệ */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px]">
                      {row.primaryPhone ? (
                        <a
                          href={`tel:${row.primaryPhone.replace(/\s+/g, '')}`}
                          className="inline-flex items-center gap-1 font-mono font-medium text-slate-700 dark:text-slate-200 hover:text-sky-600 dark:hover:text-sky-400"
                        >
                          <Phone className="w-3 h-3 text-sky-500 shrink-0" />
                          <span>{row.primaryPhone}</span>
                        </a>
                      ) : (
                        <span className="text-slate-400 italic">Chưa có SĐT</span>
                      )}
                      {row.primaryEmail && (
                        <span
                          className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 truncate min-w-0 max-w-full"
                          title={row.primaryEmail}
                        >
                          <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{row.primaryEmail}</span>
                        </span>
                      )}
                    </div>

                    {/* Trường mục tiêu / Kỳ / Ngày bay */}
                    <div className="flex items-center justify-between gap-2 text-[11.5px] text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1.5 min-w-0 truncate" title={row.targetSchoolName ?? undefined}>
                        <GraduationCap className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <span className={cn('truncate', !row.targetSchoolName && 'text-slate-400 italic')}>
                          {row.targetSchoolName || 'Chưa chốt trường'}
                        </span>
                      </span>
                      {(row.intakeTermName || row.departureDate) && (
                        <span className="inline-flex items-center gap-1 shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                          {row.intakeTermName && <span>Kỳ {row.intakeTermName}</span>}
                          {row.departureDate && (
                            <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                              <PlaneTakeoff className="w-3 h-3" />
                              {formatDateOnly(row.departureDate)}
                            </span>
                          )}
                        </span>
                      )}
                    </div>

                    {/* Pháp nhân & Cơ sở */}
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="truncate">
                        {row.legalEntityName ? shortOrgName(row.legalEntityName) : 'Chưa phân bổ pháp nhân'}
                      </span>
                      {row.branchName && (
                        <>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="inline-flex items-center gap-0.5 truncate">
                            <MapPin className="w-2.5 h-2.5 shrink-0" />
                            {row.branchName}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Hàng 4: Mốc 13 bước & Tiến độ checklist */}
                  <div
                    className={cn(
                      'rounded-xl border p-2.5 space-y-1.5',
                      isOverdue
                        ? 'border-rose-200/80 bg-rose-50/40 dark:border-rose-900/50 dark:bg-rose-950/20'
                        : 'border-slate-100 dark:border-slate-800/80 bg-white dark:bg-slate-900/60'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-800 dark:text-slate-100 min-w-0 truncate">
                        <GitBranch className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                        <span className="truncate">
                          {row.dossierMilestoneName
                            ? `${row.dossierMilestoneOrder ? `Mốc ${row.dossierMilestoneOrder} · ` : ''}${row.dossierMilestoneName}`
                            : 'Chưa bắt đầu quy trình'}
                        </span>
                      </span>
                      <DossierProgressBadge level={lv} />
                    </div>

                    {lv !== 'NoChecklist' ? (
                      <>
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={cn('h-full transition-all', PROGRESS_BAR_COLOR[lv])}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                            {pct}% ({row.dossierPassedItems ?? 0}/{row.dossierTotalItems ?? 0})
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                          <span className="truncate">
                            {row.dossierOverdueItems ? (
                              <strong className="text-rose-600 dark:text-rose-400">
                                {row.dossierOverdueItems} mục quá hạn
                              </strong>
                            ) : (
                              row.dossierCurrentStage ?? null
                            )}
                          </span>
                          {/* Cảnh báo ngoại lệ */}
                          <div className="flex items-center gap-1 shrink-0 tabular-nums">
                            {(row.dossierExpiringItems ?? 0) > 0 && (
                              <span title={`${row.dossierExpiringItems} giấy tờ sắp hết hạn`}>
                                <StatusBadge status="ExpiringSoon" label={`${row.dossierExpiringItems} sắp hết hạn`} tone="warning" size="sm" />
                              </span>
                            )}
                            {(row.dossierExpiredItems ?? 0) > 0 && (
                              <span title={`${row.dossierExpiredItems} giấy tờ hết hiệu lực`}>
                                <StatusBadge status="Expired" label={`${row.dossierExpiredItems} hết hiệu lực`} tone="danger" size="sm" />
                              </span>
                            )}
                            {passportSoon && (
                              <span title={`Hộ chiếu hết hạn ${formatDateOnly(row.passportExpiry!)}`}>
                                <StatusBadge status="PassportExpiring" label="HC sắp hết hạn" tone="danger" size="sm" />
                              </span>
                            )}
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <ClipboardList className="w-3 h-3" />
                          {row.trainingStatusName || 'Chưa áp bộ checklist hồ sơ'}
                        </span>
                        {score < 80 && (
                          <span title="Điểm đầy đủ thông tin hồ sơ">
                            <StatusBadge status="Incomplete" label={`${score}/100đ`} tone="warning" size="sm" className="tabular-nums" />
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Hàng 5: Footer — Phụ trách & Nút hành động */}
                  <div className="mt-auto pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-0.5 text-[11px]">
                      <div className="flex items-center gap-1 text-slate-600 dark:text-slate-300 truncate">
                        {row.salesOwnerFullName ? (
                          <>
                            <UserCheck className="w-3 h-3 text-sky-500 shrink-0" />
                            <span className="truncate font-medium" title={`Sales: ${row.salesOwnerFullName}`}>
                              {row.salesOwnerFullName}
                            </span>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-400 italic">
                            <UserX className="w-3 h-3 shrink-0" /> Chưa giao Sales
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 truncate">
                        <Briefcase className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate" title={row.processingStaffFullName || undefined}>
                          {row.processingStaffFullName || 'Chưa giao CB xử lý'}
                        </span>
                        {(row.duplicateCount ?? 0) > 0 && (
                          <span className="ml-1 shrink-0" title={`${row.duplicateCount} bản ghi nghi trùng`}>
                            <StatusBadge status="SuspectedDuplicate" label={`${row.duplicateCount} nghi trùng`} tone="danger" size="sm" />
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => onOpenQuickView(row.partyId)}
                        icon={<Eye className="w-3.5 h-3.5" />}
                        className="px-2"
                        title="Xem nhanh hồ sơ 360°"
                      >
                        Xem
                      </Button>
                      {canManage && (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => onEdit(row)}
                          icon={<Pencil className="w-3.5 h-3.5" />}
                          className="w-7 px-0 text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400"
                          title="Chỉnh sửa hồ sơ"
                          aria-label={`Chỉnh sửa ${row.fullName}`}
                        />
                      )}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Phân trang */}
      {totalItems > 0 && (
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5">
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
      )}

      {avatarPreviewParty && (
        <StudentAvatarViewerModal
          isOpen={Boolean(avatarPreviewParty)}
          onClose={() => setAvatarPreviewParty(null)}
          studentName={avatarPreviewParty.fullName}
          studentCode={avatarPreviewParty.code}
          avatarUrl={
            avatarPreviewParty.avatarUrl || avatarPreviewParty.avatarDocumentId
              ? studentDirectoryService.getAvatarUrl(avatarPreviewParty.partyId)
              : null
          }
        />
      )}
    </div>
  );
};
