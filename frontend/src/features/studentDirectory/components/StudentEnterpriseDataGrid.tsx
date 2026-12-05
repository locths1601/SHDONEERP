import React, { useMemo, useState } from 'react';
import {
  Pencil,
  Eye,
  Phone,
  Mail,
  MapPin,
  AlertTriangle,
  Copy,
  UserX,
  FileClock,
  FileX,
  BookUser,
} from 'lucide-react';
import {
  DataGrid,
  type Column,
  EmptyState,
  StatusBadge,
  UserAvatar,
  Button,
} from '@/components/common';
import type { DataGridGroupOption } from '@/components/common/datagrid/index';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { formatDateOnly, formatUtcDateOnly } from '../../../lib/utils';
import { studentDirectoryService } from '../services/studentDirectoryService';
import { StudentAvatarViewerModal } from './StudentAvatarViewerModal';
import { StudentDirectoryListItem } from '../types/studentDirectory';
import { DossierProgressCell } from '../../studentChecklist/components/DossierProgressCell';
import { useMediaQuery } from '../../../hooks/useMediaQuery';
import { StudentMobileCardList, studentStatusBadge } from './StudentMobileCardList';

/** Ô trống: một gạch nhạt, có chú thích khi rê chuột — thay cho chữ nghiêng lặp lại trên mọi dòng. */
const EmptyCell: React.FC<{ hint: string }> = ({ hint }) => (
  <span className="text-slate-300 dark:text-slate-600 select-none" title={hint} aria-label={hint}>—</span>
);

/** Chưa phân công: viền nét đứt, màu trung tính (đã có tab lọc riêng "Chưa phân công" ở trên). */
const UnassignedPill: React.FC<{ hint: string }> = ({ hint }) => (
  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500 whitespace-nowrap" title={hint}>
    <UserX className="w-3 h-3" /> Chưa giao
  </span>
);

/** Bỏ tiền tố loại hình công ty để tên pháp nhân không bị cắt mất phần quan trọng. */
const shortOrgName = (name?: string | null) =>
  (name ?? '')
    .replace(/^(Công ty|Cty)\s+(Cổ phần|CP|TNHH( MTV)?|Trách nhiệm hữu hạn)\s+/i, '')
    .replace(/^Công ty\s+/i, '')
    .trim();

const genderInfo = (g?: string | null) => {
  const v = String(g ?? '').toUpperCase();
  if (v === 'MALE') return { label: 'Nam', cls: 'text-blue-600 dark:text-blue-400' };
  if (v === 'FEMALE') return { label: 'Nữ', cls: 'text-rose-500 dark:text-rose-400' };
  if (v) return { label: 'Khác', cls: 'text-slate-500' };
  return null;
};

interface StudentEnterpriseDataGridProps {
  data: StudentDirectoryListItem[];
  totalItems: number;
  currentPage: number;
  pageSize: number;
  isLoading: boolean;
  isError: boolean;
  selectedKeys: Set<string>;
  visibleColumnsMap: Record<string, boolean>;
  density: 'compact' | 'comfortable';
  columnWidths?: Record<string, number>;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  canManage?: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onSortChange: (sortBy: string, sortOrder: 'ASC' | 'DESC') => void;
  onColumnResize?: (columnKey: string, newWidthPx: number) => void;
  onToggleSelect: (key: string) => void;
  onToggleSelectAllPage: () => void;
  onOpenQuickView: (partyId: string) => void;
  onEdit: (student: StudentDirectoryListItem) => void;
  onClearFilters: () => void;
  /** Ghi đè nội dung trạng thái rỗng (vd. bộ lọc tiến độ hồ sơ cần giải thích lý do không có kết quả). */
  emptyState?: { title: string; description: string; action?: React.ReactNode };
  /** Toolbar 1 hàng tích hợp trực tiếp vào DataGridToolbar (desktop). */
  toolbarExtraLeft?: React.ReactNode;
  toolbarExtraRight?: React.ReactNode;
  /** Thanh tìm/lọc hiển thị phía trên danh sách thẻ trên màn hình hẹp (< 768px). */
  mobileToolbar?: React.ReactNode;
  onRetry?: () => void;
}

export const StudentEnterpriseDataGrid: React.FC<StudentEnterpriseDataGridProps> = ({
  data,
  totalItems,
  currentPage,
  pageSize,
  isLoading,
  isError,
  selectedKeys,
  visibleColumnsMap,
  density,
  columnWidths,
  sortBy,
  sortOrder,
  canManage,
  onPageChange,
  onPageSizeChange,
  onSortChange,
  onColumnResize,
  onToggleSelect,
  onToggleSelectAllPage,
  onOpenQuickView,
  onEdit,
  onClearFilters,
  emptyState,
  toolbarExtraLeft,
  toolbarExtraRight,
  mobileToolbar,
  onRetry,
}) => {
  const [avatarPreviewParty, setAvatarPreviewParty] = useState<StudentDirectoryListItem | null>(null);
  // Dưới 768px bảng nhiều cột không đọc được (cột Thao tác cố định che cột tên) → hiển thị dạng thẻ.
  const isTableLayout = useMediaQuery('(min-width: 768px)');

  // Compute completeness score color class
  const getCompletenessBadge = (score?: number) => {
    const val = score ?? 0;
    if (val >= 80) {
      return 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    }
    if (val >= 65) {
      return 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800';
    }
    if (val >= 50) {
      return 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    }
    return 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800';
  };

  const columns: Column<StudentDirectoryListItem>[] = useMemo(() => {
    const cols: Column<StudentDirectoryListItem>[] = [
      // 1. Mã học viên (stickyLeft)
      {
        key: 'code',
        header: 'Mã HV',
        sortable: true,
        stickyLeft: true,
        stickyLeftOffsetPx: 44, // 44px after selection checkbox column
        width: columnWidths?.code ? `${columnWidths.code}px` : '136px',
        accessorKey: 'code',
        filterType: 'text',
        render: (row) => (
          <button
            type="button"
            onClick={() => onOpenQuickView(row.partyId)}
            className="font-mono font-semibold text-xs whitespace-nowrap text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 hover:underline text-left cursor-pointer"
            title="Nhấn để xem nhanh hồ sơ 360°"
          >
            {row.code}
          </button>
        ),
      },

      // 2. Họ và tên & Thông tin liên hệ
      {
        key: 'fullName',
        header: 'Học viên & Liên hệ',
        sortable: true,
        width: columnWidths?.fullName ? `${columnWidths.fullName}px` : '270px',
        accessorFn: (r) => [r.fullName, r.primaryPhone, r.primaryEmail].filter(Boolean).join(' · '),
        filterType: 'text',
        render: (row) => {
          // API trả avatarUrl tương đối, không kèm token -> luôn dựng URL có token qua service.
          const avatarUrl =
            row.avatarUrl || row.avatarDocumentId
              ? studentDirectoryService.getAvatarUrl(row.partyId)
              : undefined;
          return (
            <div className="flex items-center gap-2.5 min-w-0 py-0.5">
              <button
                type="button"
                onClick={() => setAvatarPreviewParty(row)}
                className="shrink-0 rounded-full focus:outline-hidden focus:ring-2 focus:ring-sky-500/40"
                title="Nhấn để xem/sửa ảnh đại diện"
              >
                <UserAvatar
                  name={row.fullName}
                  src={avatarUrl}
                  size="sm"
                  className="w-7 h-7"
                />
              </button>

              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => onOpenQuickView(row.partyId)}
                  className="font-semibold text-xs text-slate-900 dark:text-slate-100 hover:text-sky-600 dark:hover:text-sky-400 hover:underline truncate block text-left"
                  title={row.primaryEmail ? `${row.fullName} · ${row.primaryEmail} — Xem nhanh hồ sơ 360°` : 'Xem nhanh hồ sơ 360°'}
                >
                  {row.fullName}
                </button>

                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap overflow-hidden">
                  {(() => {
                    const g = genderInfo(row.gender);
                    const parts: React.ReactNode[] = [];
                    if (g) parts.push(<span key="g" className={`font-medium ${g.cls}`}>{g.label}</span>);
                    if (row.age !== undefined && row.age !== null)
                      parts.push(
                        <span key="a" title={row.dateOfBirth ? `Ngày sinh ${formatDateOnly(row.dateOfBirth)}` : undefined}>
                          {row.age} tuổi
                        </span>
                      );
                    if (row.primaryPhone)
                      parts.push(
                        <span key="p" className="inline-flex items-center gap-0.5 font-mono text-slate-600 dark:text-slate-300">
                          <Phone className="w-2.5 h-2.5 text-slate-400" />
                          {row.primaryPhone}
                        </span>
                      );
                    if (row.primaryEmail)
                      parts.push(
                        <span key="e" className="hidden 2xl:inline-flex items-center gap-0.5 truncate min-w-0" title={row.primaryEmail}>
                          <Mail className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                          {row.primaryEmail}
                        </span>
                      );
                    if (parts.length === 0) return <span className="text-slate-400">Chưa có thông tin liên hệ</span>;
                    return parts.map((node, i) => (
                      <React.Fragment key={i}>
                        {i > 0 && <span className="text-slate-300 dark:text-slate-600">·</span>}
                        {node}
                      </React.Fragment>
                    ));
                  })()}
                </div>
              </div>
            </div>
          );
        },
      },
    ];

    // Optional: Tiến độ hồ sơ theo checklist
    cols.push({
      key: 'DossierProgress',
      header: 'Tiến độ hồ sơ',
      sortable: true,
      hidden: visibleColumnsMap.quality === false,
      width: columnWidths?.quality ? `${columnWidths.quality}px` : '230px',
      accessorFn: (r) => {
        if (!r.dossierProgressLevel || r.dossierProgressLevel === 'NoChecklist') return 'Chưa áp checklist';
        const lbl =
          r.dossierProgressLevel === 'Overdue'
            ? 'Quá hạn'
            : r.dossierProgressLevel === 'NeedsSupplement'
              ? 'Cần bổ sung'
              : r.dossierProgressLevel === 'Completed'
                ? 'Hoàn tất'
                : 'Đúng tiến độ';
        return `${lbl} (${r.dossierProgressPercent ?? 0}%)`;
      },
      filterType: 'text',
      render: (row) => {
        const score = row.completenessScore ?? 0;
        const badgeClass = getCompletenessBadge(score);

        const chip = 'inline-flex items-center gap-0.5 rounded px-1 text-[11px] font-semibold leading-4 tabular-nums';
        const passportSoon =
          row.passportExpiry && new Date(row.passportExpiry).getTime() - Date.now() < 180 * 86400000;
        // Chỉ hiện các cảnh báo ngoại lệ — điểm dữ liệu chỉ hiện khi dưới 80đ.
        const extras = (
          <>
            {(row.dossierExpiringItems ?? 0) > 0 && (
              <span className={`${chip} bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-300`}
                title={`${row.dossierExpiringItems} giấy tờ sắp hết hạn${row.dossierNextExpiryDate ? ` — gần nhất ${formatDateOnly(row.dossierNextExpiryDate)}` : ''}`}>
                <FileClock className="w-2.5 h-2.5" />{row.dossierExpiringItems}
              </span>
            )}
            {(row.dossierExpiredItems ?? 0) > 0 && (
              <span className={`${chip} bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300`}
                title={`${row.dossierExpiredItems} giấy tờ đã duyệt nhưng hết hiệu lực — cần xin cấp lại`}>
                <FileX className="w-2.5 h-2.5" />{row.dossierExpiredItems}
              </span>
            )}
            {passportSoon && (
              <span className={`${chip} bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300`}
                title={`Hộ chiếu hết hạn ${formatDateOnly(row.passportExpiry!)}`}>
                <BookUser className="w-2.5 h-2.5" />HC
              </span>
            )}
            {(row.duplicateCount ?? 0) > 0 && (
              <span className={`${chip} bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300`}
                title={`Phát hiện ${row.duplicateCount} bản ghi nghi vấn trùng lặp`}>
                <Copy className="w-2.5 h-2.5" />{row.duplicateCount}
              </span>
            )}
            {row.hasDataAnomaly && (
              <span className="inline-flex text-amber-600 dark:text-amber-400" title={`Dữ liệu bất thường: ${row.anomalySummary || 'Cần kiểm tra'}`}>
                <AlertTriangle className="w-3 h-3" />
              </span>
            )}
            {score < 80 && (
              <span className={`${chip} border ${badgeClass}`} title={`Đầy đủ dữ liệu: ${score}/100đ. Thiếu: ${row.missingFieldsCsv || 'Không có'}`}>
                {score}đ
              </span>
            )}
          </>
        );
        return (
          <DossierProgressCell
            extras={extras}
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
        );
      },
    });

    // Optional: Giới tính
    cols.push({
      key: 'gender',
      header: 'Giới tính',
      sortable: true,
      hidden: visibleColumnsMap.gender === false,
      width: columnWidths?.gender ? `${columnWidths.gender}px` : '90px',
      render: (row) => {
        const val = row.gender;
        if (!val) return <EmptyCell hint="Chưa có giới tính" />;
        const isMale = String(val).toUpperCase() === 'MALE';
        return (
          <span
            className={
              isMale
                ? 'text-blue-600 dark:text-blue-400 font-medium text-xs'
                : 'text-rose-500 dark:text-rose-400 font-medium text-xs'
            }
          >
            {isMale ? 'Nam' : 'Nữ'}
          </span>
        );
      },
    });

    // Optional: Pháp nhân / BU / Cơ sở
    cols.push({
      key: 'legalEntityName',
      header: 'Pháp nhân / Cơ sở',
      sortable: false,
      hidden: visibleColumnsMap.orgScope === false,
      width: columnWidths?.orgScope ? `${columnWidths.orgScope}px` : '180px',
      render: (row) => {
        const sub = [row.businessUnitName, row.branchName].filter(Boolean).join(' · ');
        return (
          <div className="text-xs min-w-0" title={[row.legalEntityName, row.businessUnitName, row.branchName].filter(Boolean).join(' › ') || undefined}>
            <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
              {row.legalEntityName ? shortOrgName(row.legalEntityName) : <EmptyCell hint="Chưa phân bổ pháp nhân" />}
            </div>
            {sub && (
              <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {row.branchName && <MapPin className="w-2.5 h-2.5 text-slate-400 shrink-0" />}
                <span className="truncate">{sub}</span>
              </div>
            )}
          </div>
        );
      },
    });

    // Optional: Sales phụ trách (Rule 20 §4: luôn kèm mã NV + thẻ liên hệ nhanh)
    cols.push({
      key: 'salesOwnerFullName',
      header: 'Sales phụ trách',
      sortable: true,
      hidden: visibleColumnsMap.salesOwner === false,
      width: columnWidths?.salesOwner ? `${columnWidths.salesOwner}px` : '175px',
      accessorFn: (r) => (r.salesOwnerFullName ? `${r.salesOwnerFullName}${r.salesOwnerEmployeeCode ? ` (${r.salesOwnerEmployeeCode})` : ''}` : 'Chưa giao'),
      filterType: 'text',
      render: (row) => {
        if (!row.salesOwnerFullName) return <UnassignedPill hint="Chưa phân công Sales phụ trách" />;
        return (
          <EmployeeNameTag
            name={row.salesOwnerFullName}
            code={row.salesOwnerEmployeeCode}
            employeeId={row.salesOwnerEmployeeId}
            userId={row.salesOwnerUserId}
            layout="stacked"
            nameClassName="text-xs font-medium"
          />
        );
      },
    });

    // Optional: Cán bộ xử lý hồ sơ
    cols.push({
      key: 'ProcessingStaffFullName',
      header: 'Cán bộ xử lý',
      sortable: true,
      hidden: visibleColumnsMap.processingStaff === false,
      width: columnWidths?.processingStaff ? `${columnWidths.processingStaff}px` : '175px',
      accessorFn: (r) => (r.processingStaffFullName ? `${r.processingStaffFullName}${r.processingStaffCode ? ` (${r.processingStaffCode})` : ''}` : 'Chưa giao'),
      filterType: 'text',
      render: (row) =>
        row.processingStaffFullName ? (
          <EmployeeNameTag
            name={row.processingStaffFullName}
            code={row.processingStaffCode}
            employeeId={row.processingStaffEmployeeId}
            userId={row.processingStaffUserId}
            layout="stacked"
            nameClassName="text-xs font-medium"
          />
        ) : (
          <UnassignedPill hint="Chưa phân công cán bộ xử lý hồ sơ" />
        ),
    });

    // Optional: Trạng thái học viên & mốc tiến độ hồ sơ (Excel SHD › "Trạng thái" / 13 mốc)
    cols.push({
      key: 'DossierMilestone',
      header: 'Trạng thái & Mốc hồ sơ',
      sortable: true,
      hidden: visibleColumnsMap.tracking === false,
      width: columnWidths?.tracking ? `${columnWidths.tracking}px` : '190px',
      render: (row) => {
        const milestone = row.dossierMilestoneName
          ? `${row.dossierMilestoneOrder ? `${row.dossierMilestoneOrder}. ` : ''}${row.dossierMilestoneName}`
          : null;
        const sub = [row.trainingStatusName, row.enrollmentDate ? `NH ${formatDateOnly(row.enrollmentDate)}` : null]
          .filter(Boolean)
          .join(' · ');
        if (!milestone && !sub) return <EmptyCell hint="Chưa bắt đầu · chưa cập nhật trạng thái học viên" />;
        return (
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate" title={milestone ?? undefined}>
              {milestone ?? <span className="text-slate-400 font-normal">Chưa bắt đầu</span>}
            </div>
            {sub && <div className="text-[11px] leading-4 text-slate-500 dark:text-slate-400 truncate" title={sub}>{sub}</div>}
          </div>
        );
      },
    });

    // Optional: Trường · Kỳ nhập học · Visa · Bay (Excel SHD › Trường, Kỳ bay, Visa, Bay)
    const VISA: Record<string, { label: string; cls: string }> = {
      Pending: { label: 'Chờ visa', cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800' },
      Granted: { label: 'Có visa', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800' },
      Refused: { label: 'Trượt visa', cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800' },
      Supplement: { label: 'Bổ sung', cls: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800' },
    };
    cols.push({
      key: 'DepartureDate',
      header: 'Trường · Kỳ · Visa',
      sortable: true,
      hidden: visibleColumnsMap.planning === false,
      width: columnWidths?.planning ? `${columnWidths.planning}px` : '185px',
      accessorFn: (r) => [r.targetSchoolName, r.intakeTermName, r.visaResult ? VISA[r.visaResult]?.label : null].filter(Boolean).join(' · '),
      filterType: 'text',
      render: (row) => {
        const visa = row.visaResult ? VISA[row.visaResult] : null;
        if (!row.targetSchoolName && !row.intakeTermName && !visa && !row.departureDate)
          return <EmptyCell hint="Chưa chốt trường, kỳ nhập học" />;
        return (
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate" title={row.targetSchoolName ?? undefined}>
              {row.targetSchoolName || <span className="text-slate-400 font-normal">Chưa chốt trường</span>}
            </div>
            <div className="flex items-center gap-1 whitespace-nowrap overflow-hidden text-[11px] leading-4 text-slate-500">
              {row.intakeTermName && <span>Kỳ {row.intakeTermName}</span>}
              {visa && <span className={`px-1 rounded border font-semibold ${visa.cls}`}>{visa.label}</span>}
              {row.departureDate && <span>Bay {formatDateOnly(row.departureDate)}</span>}
            </div>
          </div>
        );
      },
    });

    // Các trường hồ sơ dạng cột riêng — bật/tắt trực tiếp trong menu "Cột hiển thị" của DataGrid.
    const VISA_LABEL: Record<string, string> = { Pending: 'Chờ visa', Granted: 'Có visa', Refused: 'Trượt visa', Supplement: 'Bổ sung' };
    const textCell = (v: React.ReactNode, hint: string, extra = '') =>
      v === null || v === undefined || v === '' ? (
        <EmptyCell hint={hint} />
      ) : (
        <span className={`block truncate text-xs text-slate-700 dark:text-slate-300 ${extra}`} title={typeof v === 'string' ? v : undefined}>
          {v}
        </span>
      );
    const dateCell = (v: string | null | undefined, hint: string) => textCell(v ? formatDateOnly(v) : null, hint, 'tabular-nums');
    const monthCell = (v: string | null | undefined) => {
      if (!v) return <EmptyCell hint="Chưa có tháng bay dự kiến" />;
      const m = /^(\d{4})-(\d{2})/.exec(v);
      return textCell(m ? `${m[2]}/${m[1]}` : v, '', 'tabular-nums');
    };
    const fieldColumns: Array<{
      key: string;
      sortKey?: string;
      header: string;
      width: number;
      render: (row: StudentDirectoryListItem) => React.ReactNode;
    }> = [
      { key: 'dob', sortKey: 'DateOfBirth', header: 'Ngày sinh', width: 100, render: (r) => dateCell(r.dateOfBirth, 'Chưa có ngày sinh') },
      { key: 'email', header: 'Email', width: 190, render: (r) => textCell(r.primaryEmail, 'Chưa có email') },
      { key: 'educationLevel', header: 'Trình độ', width: 120, render: (r) => textCell(r.educationLevelName, 'Chưa có trình độ') },
      { key: 'degree', header: 'Bằng cấp', width: 120, render: (r) => textCell(r.degreeName, 'Chưa có bằng cấp') },
      { key: 'province', header: 'Tỉnh/TP thường trú', width: 140, render: (r) => textCell(r.permanentProvinceName, 'Chưa có địa chỉ thường trú') },
      { key: 'lastContact', sortKey: 'LastContactDate', header: 'Liên hệ gần nhất', width: 120, render: (r) => dateCell(r.lastContactDate, 'Chưa ghi nhận liên hệ') },
      { key: 'enrollment', sortKey: 'EnrollmentDate', header: 'Ngày nhập học', width: 115, render: (r) => dateCell(r.enrollmentDate, 'Chưa có ngày nhập học') },
      { key: 'intake', header: 'Kỳ nhập học', width: 110, render: (r) => textCell(r.intakeTermName, 'Chưa chốt kỳ nhập học') },
      { key: 'targetSchool', header: 'Trường du học', width: 170, render: (r) => textCell(r.targetSchoolName, 'Chưa chốt trường') },
      { key: 'expectedDeparture', header: 'Tháng bay dự kiến', width: 120, render: (r) => monthCell(r.expectedDepartureMonth) },
      { key: 'visa', header: 'Kết quả visa', width: 105, render: (r) => textCell(r.visaResult ? VISA_LABEL[r.visaResult] ?? r.visaResult : null, 'Chưa có kết quả visa') },
      { key: 'departure', header: 'Ngày bay', width: 100, render: (r) => dateCell(r.departureDate, 'Chưa có ngày bay') },
      { key: 'passportExpiry', header: 'Hộ chiếu hết hạn', width: 120, render: (r) => dateCell(r.passportExpiry, 'Chưa có hộ chiếu') },
      { key: 'absentDays', header: 'Số buổi nghỉ C3', width: 110, render: (r) => textCell(r.highSchoolAbsentDays ?? null, 'Chưa nhập', 'tabular-nums') },
      { key: 'completeness', sortKey: 'CompletenessScore', header: 'Điểm dữ liệu', width: 100, render: (r) => textCell(r.completenessScore !== undefined && r.completenessScore !== null ? `${r.completenessScore}/100` : null, '', 'tabular-nums') },
      { key: 'createdAt', sortKey: 'CreatedAtUtc', header: 'Ngày tạo', width: 100, render: (r) => dateCell(r.createdAtUtc, '') },
    ];
    fieldColumns.forEach((fc) => {
      cols.push({
        key: fc.sortKey ?? fc.key,
        header: fc.header,
        sortable: Boolean(fc.sortKey),
        hidden: visibleColumnsMap[fc.key] !== true,
        width: columnWidths?.[fc.key] ? `${columnWidths[fc.key]}px` : `${fc.width}px`,
        render: fc.render,
      });
    });

    // Optional: Trạng thái
    cols.push({
      key: 'status',
      header: 'Trạng thái',
      sortable: true,
      hidden: visibleColumnsMap.status === false,
      width: columnWidths?.status ? `${columnWidths.status}px` : '120px',
      render: (row) => {
        const { variant, label } = studentStatusBadge(row.status);
        return <StatusBadge status={variant} label={label} size="sm" />;
      },
    });

    // Optional: Cập nhật gần nhất
    cols.push({
      key: 'updatedAtUtc',
      header: 'Cập nhật',
      sortable: true,
      hidden: visibleColumnsMap.updatedAt === false,
      width: columnWidths?.updatedAt ? `${columnWidths.updatedAt}px` : '130px',
      render: (row) => (
        <div className="min-w-0 text-xs text-slate-600 dark:text-slate-300">
          <div className="tabular-nums">{row.updatedAtUtc ? formatUtcDateOnly(row.updatedAtUtc) : '—'}</div>
          {row.updatedByName && (
            <div className="text-[11px] leading-4 text-slate-400 truncate" title={row.updatedByName}>
              {row.updatedByName}
            </div>
          )}
        </div>
      ),
    });

    // Sticky Right Actions Column
    cols.push({
      key: 'actions',
      header: '',
      sortable: false,
      stickyRight: true,
      align: 'center',
      width: '72px',
      render: (row) => (
        <div className="flex items-center justify-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenQuickView(row.partyId)}
            icon={<Eye className="w-3.5 h-3.5" />}
            title="Xem nhanh hồ sơ 360°"
            className="h-[23px] w-[23px] p-0 text-slate-500 hover:text-sky-600 dark:hover:text-sky-400"
          />

          {canManage && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onEdit(row)}
              icon={<Pencil className="w-3.5 h-3.5" />}
              title="Chỉnh sửa hồ sơ"
              className="h-[23px] w-[23px] p-0 text-slate-500 hover:text-amber-600 dark:hover:text-amber-400"
            />
          )}
        </div>
      ),
    });

    return cols;
  }, [
    columnWidths,
    visibleColumnsMap,
    canManage,
    onOpenQuickView,
    onEdit,
  ]);

  // Không còn dải "Đã chọn N…" trên lưới: thanh thao tác hàng loạt ở đáy màn hình đã hiển thị
  // số đã chọn, "Chọn cả N" và "Bỏ chọn" — tránh lặp thông tin ở hai nơi.
  const selectionBanner = null;

  const handleSort = (key: string) => {
    const nextOrder: 'ASC' | 'DESC' = sortBy === key && sortOrder === 'ASC' ? 'DESC' : 'ASC';
    onSortChange(key, nextOrder);
  };

  const groupOptions: DataGridGroupOption[] = useMemo(
    () => [
      {
        key: 'salesOwnerFullName',
        label: 'Sales phụ trách',
        getGroupKey: (r: StudentDirectoryListItem) => r.salesOwnerFullName || 'Chưa phân công Sales',
      },
      {
        key: 'ProcessingStaffFullName',
        label: 'Cán bộ xử lý',
        getGroupKey: (r: StudentDirectoryListItem) => r.processingStaffFullName || 'Chưa có cán bộ xử lý',
      },
      {
        key: 'DossierProgress',
        label: 'Tiến độ hồ sơ',
        getGroupKey: (r: StudentDirectoryListItem) => {
          if (!r.dossierProgressLevel || r.dossierProgressLevel === 'NoChecklist') return 'Chưa áp checklist';
          if (r.dossierProgressLevel === 'Overdue') return 'Quá hạn';
          if (r.dossierProgressLevel === 'NeedsSupplement') return 'Cần bổ sung';
          if (r.dossierProgressLevel === 'Completed') return 'Đã hoàn tất';
          return 'Đúng tiến độ';
        },
      },
      {
        key: 'DossierMilestone',
        label: 'Mốc tiến độ hồ sơ',
        getGroupKey: (r: StudentDirectoryListItem) => r.dossierMilestoneName || 'Chưa bắt đầu',
      },
      {
        key: 'status',
        label: 'Trạng thái',
        getGroupKey: (r: StudentDirectoryListItem) => studentStatusBadge(r.status).label,
      },
    ],
    []
  );

  if (isError && !isTableLayout) {
    return (
      <>
        {mobileToolbar}
        <EmptyState
          icon={<AlertTriangle className="w-6 h-6 text-rose-500" />}
          title="Không tải được danh sách học viên"
          description="Có lỗi xảy ra khi tải dữ liệu từ máy chủ. Vui lòng thử lại."
        />
      </>
    );
  }

  const emptyTitle = emptyState?.title ?? 'Không tìm thấy học viên nào';
  const emptyDescription =
    emptyState?.description ??
    'Không có học viên nào phù hợp với bộ lọc hiện tại hoặc bạn chưa được phân quyền truy cập phạm vi này.';
  const emptyAction =
    emptyState?.action ?? (
      <Button variant="secondary" size="sm" onClick={onClearFilters}>
        Xóa bộ lọc
      </Button>
    );

  return (
    <>
      {isTableLayout ? (
      <DataGrid
        data={data}
        columns={columns}
        rowKey={(row) => row.partyId}
        gridStorageKey="student_directory"
        groupOptions={groupOptions}
        rowHighlight={(row) =>
          row.dossierProgressLevel === 'Overdue'
            ? { className: 'bg-rose-50/55 dark:bg-rose-950/25' }
            : null
        }
        toolbarExtraLeft={toolbarExtraLeft}
        toolbarExtraRight={toolbarExtraRight}
        hideToolbarSearch={true}
        isLoading={isLoading}
        isError={isError}
        onRetry={onRetry}
        page={currentPage}
        pageSize={pageSize}
        totalItems={totalItems}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSort={handleSort}
        density={density}
        // Mặc định độ cao hàng "Rộng (48px)"; lựa chọn người dùng đã lưu (row_height) vẫn được ưu tiên.
        defaultRowHeight={density === 'compact' ? 'compact' : 'tall'}
        columnWidths={columnWidths}
        onColumnResize={onColumnResize}
        enableSelection={true}
        selectedKeys={selectedKeys}
        onToggleSelect={(key) => onToggleSelect(key)}
        onToggleSelectAllPage={() => onToggleSelectAllPage()}
        selectionBanner={selectionBanner}
        emptyTitle={emptyTitle}
        emptyDescription={emptyDescription}
        emptyAction={emptyAction}
      />
      ) : (
        <div className="space-y-2">
          {mobileToolbar}
          <StudentMobileCardList
            data={data}
            totalItems={totalItems}
            currentPage={currentPage}
            pageSize={pageSize}
            isLoading={isLoading}
            selectedKeys={selectedKeys}
            canManage={canManage}
            selectionBanner={selectionBanner}
            emptyTitle={emptyTitle}
            emptyDescription={emptyDescription}
            emptyAction={emptyAction}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
            onToggleSelect={onToggleSelect}
            onOpenQuickView={onOpenQuickView}
            onEdit={onEdit}
            onOpenAvatar={setAvatarPreviewParty}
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
    </>
  );
};
