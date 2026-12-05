import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Briefcase,
  Building2,
  Calendar,
  Eye,
  FileText,
  Mail,
  MapPin,
  MoreHorizontal,
  Phone,
  Shield,
  UserCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, Can, CustomSelect, Skeleton, type SelectOption } from '@/components/common';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { employeeProfilePath } from '@/features/hrm-profile/api';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { HrmStatusBadge } from '@/features/hrm-shared/HrmStatusBadge';
import { EMPLOYEE_STATUS_LABELS } from '@/lib/hrmLabels';
import type { EmployeeItem } from '@/types/employee';
import {
  EMPLOYMENT_TYPE_LABELS,
  ROLE_LABELS,
  RowAlerts,
  daysUntil,
  formatDay,
  seniority,
  type RowAlertKind,
} from './employeeListColumns';

const CARD_SORT_FIELDS: SelectOption[] = [
  { value: 'CreatedAtUtc', label: 'Mới tiếp nhận' },
  { value: 'FullName', label: 'Họ và tên' },
  { value: 'EmployeeCode', label: 'Mã nhân viên' },
  { value: 'Department', label: 'Đơn vị / Phòng ban' },
  { value: 'JobTitle', label: 'Chức vụ' },
  { value: 'JoinedDate', label: 'Ngày vào làm' },
  { value: 'Status', label: 'Trạng thái' },
];

const selectableOf = (items: EmployeeItem[]) => items.filter((e) => e.status !== 'Resigned');

export interface EmployeeCardToolbarControlsProps {
  items: EmployeeItem[];
  selectable: boolean;
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  onSortChange: (sortBy: string, sortOrder: 'ASC' | 'DESC') => void;
}

/**
 * Điều khiển riêng của chế độ Thẻ (chọn cả trang + sắp xếp) — đặt NGAY trong thanh công cụ của trang
 * để giữ quy tắc 2 hàng (Rule 25 mục 4), không tạo hàng thứ 3 phía trên lưới thẻ.
 */
export const EmployeeCardToolbarControls: React.FC<EmployeeCardToolbarControlsProps> = ({
  items,
  selectable,
  selectedIds,
  onSelectionChange,
  sortBy = 'CreatedAtUtc',
  sortOrder = 'DESC',
  onSortChange,
}) => {
  const selectableItems = selectableOf(items);
  const selectedSet = new Set(selectedIds);
  const pageAllSelected = selectableItems.length > 0 && selectableItems.every((e) => selectedSet.has(e.id));
  const pageSomeSelected = !pageAllSelected && selectableItems.some((e) => selectedSet.has(e.id));

  const toggleSelectAllPage = () => {
    const pageIds = new Set(selectableItems.map((e) => e.id));
    if (pageAllSelected) {
      onSelectionChange(selectedIds.filter((id) => !pageIds.has(id)));
    } else {
      const merged = new Set(selectedIds);
      selectableItems.forEach((e) => merged.add(e.id));
      onSelectionChange(Array.from(merged));
    }
  };

  const activeSortField = CARD_SORT_FIELDS.some((s) => s.value === sortBy) ? sortBy : 'CreatedAtUtc';
  const activeSortOrder: 'ASC' | 'DESC' = sortOrder === 'ASC' ? 'ASC' : 'DESC';

  return (
    <>
      {selectable && selectableItems.length > 0 && (
        <label
          className="inline-flex h-8 shrink-0 cursor-pointer select-none items-center gap-1.5 rounded-md px-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          title={`Chọn tất cả ${selectableItems.length} nhân sự trên trang này`}
        >
          <Checkbox
            checked={pageAllSelected ? true : pageSomeSelected ? 'indeterminate' : false}
            onCheckedChange={toggleSelectAllPage}
            aria-label="Chọn tất cả nhân sự trên trang này"
          />
          <span className="hidden 2xl:inline">Chọn trang</span>
        </label>
      )}
      <CustomSelect
        size="sm"
        ariaLabel="Sắp xếp thẻ nhân sự theo"
        title="Sắp xếp thẻ nhân sự theo"
        options={CARD_SORT_FIELDS}
        value={activeSortField}
        onChange={(v) => onSortChange(v, activeSortOrder)}
        containerClassName="w-32 shrink-0 xl:w-40"
        align="right"
      />
      <Button
        variant="outline"
        size="sm"
        className="w-8 shrink-0 px-0"
        onClick={() => onSortChange(activeSortField, activeSortOrder === 'ASC' ? 'DESC' : 'ASC')}
        title={activeSortOrder === 'ASC' ? 'Đang tăng dần — bấm để đổi chiều' : 'Đang giảm dần — bấm để đổi chiều'}
        aria-label="Đảo chiều sắp xếp"
      >
        {activeSortOrder === 'ASC' ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
      </Button>
    </>
  );
};

export interface EmployeeCardProfileGridProps {
  items: EmployeeItem[];
  today: string;
  isLoading: boolean;
  selectable: boolean;
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  onAlertClick: (kind: RowAlertKind, employee: EmployeeItem) => void;
  onRecordChange: (employeeId: string, action?: string) => void;
  onTerminate: (employee: EmployeeItem) => void;
  onDelete: (employee: EmployeeItem) => void;
}

/**
 * Chế độ xem Danh sách nhân sự dạng Thẻ Card Profile — tập trung các thông tin cốt lõi của HR:
 * Avatar + Họ tên + Mã NV + Trạng thái, Chức vụ/Bậc, Đơn vị/Chi nhánh, Quản lý trực tiếp,
 * Ngày vào làm/Thâm niên, Hợp đồng, Liên hệ nhanh và Nhắc việc tác nghiệp.
 * Chọn cả trang / sắp xếp nằm trên thanh công cụ của trang (`EmployeeCardToolbarControls`).
 */
export const EmployeeCardProfileGrid: React.FC<EmployeeCardProfileGridProps> = ({
  items,
  today,
  isLoading,
  selectable,
  selectedIds,
  onSelectionChange,
  onAlertClick,
  onRecordChange,
  onTerminate,
  onDelete,
}) => {
  const navigate = useNavigate();
  const selectedSet = new Set(selectedIds);

  const toggleOne = (id: string) => {
    if (selectedSet.has(id)) onSelectionChange(selectedIds.filter((x) => x !== id));
    else onSelectionChange([...selectedIds, id]);
  };

  return (
    <div className="flex flex-col">
      {/* Vùng cuộn lưới thẻ — khớp chiều cao với bảng để giữ phân trang cố định */}
      <div
        className={cn(
          'overflow-y-auto bg-slate-50/40 p-3.5 dark:bg-slate-950/40',
          selectedIds.length > 0
            ? 'min-h-[195px] max-h-[calc(100dvh-363px)] sm:max-h-[calc(100dvh-333px)] lg:max-h-[calc(100dvh-313px)] short:min-h-[175px] short:max-h-[calc(100dvh-313px)] short:lg:max-h-[calc(100dvh-278px)]'
            : 'min-h-[210px] max-h-[calc(100dvh-328px)] sm:max-h-[calc(100dvh-298px)] lg:max-h-[calc(100dvh-278px)] short:min-h-[190px] short:max-h-[calc(100dvh-273px)] short:lg:max-h-[calc(100dvh-236px)]'
        )}
      >
        {isLoading && items.length === 0 ? (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" aria-busy="true">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-[256px] w-full rounded-2xl" />
            ))}
          </div>
        ) : (
          <ul
            className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
            aria-label="Danh sách thẻ hồ sơ nhân sự"
          >
            {items.map((e) => {
              const resigned = e.status === 'Resigned';
              const isSelected = selectedSet.has(e.id);
              const initials = `${e.lastName?.[0] ?? ''}${e.firstName?.[0] ?? ''}`.toUpperCase() || 'NV';
              const alertList = (e.alertKinds ?? '').split(',').filter(Boolean);
              const hasUrgentAlert =
                alertList.includes('NoContract') ||
                alertList.includes('ContractUnsigned') ||
                Boolean(e.scheduledLastDay);
              const hasWarningAlert =
                alertList.includes('ContractExpiring') ||
                alertList.includes('ProbationEnding') ||
                (e.pendingActionCount ?? 0) > 0;
              const hasAnyAlert =
                alertList.length > 0 || (e.pendingActionCount ?? 0) > 0 || Boolean(e.scheduledLastDay);

              const topStripeCls = resigned
                ? 'bg-slate-300 dark:bg-slate-700'
                : hasUrgentAlert
                  ? 'bg-gradient-to-r from-rose-500 via-rose-400 to-orange-400'
                  : hasWarningAlert
                    ? 'bg-gradient-to-r from-amber-500 to-orange-400'
                    : e.status === 'Probation'
                      ? 'bg-gradient-to-r from-sky-500 to-indigo-500'
                      : 'bg-gradient-to-r from-blue-600 via-indigo-500 to-emerald-500';

              const avatarBgCls = resigned
                ? 'bg-slate-400 dark:bg-slate-700'
                : e.status === 'Probation'
                  ? 'bg-gradient-to-br from-sky-600 to-indigo-600'
                  : 'bg-gradient-to-br from-blue-700 via-indigo-600 to-slate-800';

              const positionText = e.positionName || e.jobTitle;
              const roleLabel = ROLE_LABELS[e.employeeRoleType] ?? e.employeeRoleType;
              const seniorityText = seniority(e.joinedDate, today);
              const contractDaysLeft = e.currentContractTo ? daysUntil(e.currentContractTo, today) : null;
              const empTypeLabel = e.employmentTypeName || EMPLOYMENT_TYPE_LABELS[e.employmentType] || e.employmentType;
              const openProfile = () => navigate(employeeProfilePath(e.id));

              return (
                <li
                  key={e.id}
                  onClick={openProfile}
                  className={cn(
                    'group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white shadow-2xs transition-all duration-200 dark:bg-slate-900/95',
                    isSelected
                      ? 'border-blue-500 ring-2 ring-blue-500/20 dark:border-sky-400'
                      : hasUrgentAlert && !resigned
                        ? 'border-rose-200/90 hover:border-rose-300 hover:shadow-md dark:border-rose-900/70 dark:hover:border-rose-700'
                        : 'border-slate-200/90 hover:border-blue-300 hover:shadow-md dark:border-slate-800 dark:hover:border-sky-700'
                  )}
                >
                  {/* Thanh nhấn trạng thái */}
                  <div className={cn('h-1 w-full shrink-0', topStripeCls)} aria-hidden="true" />

                  <div className="flex flex-1 flex-col gap-2.5 p-3.5">
                    {/* Hàng 1: Checkbox + Mã NV + Vai trò + Trạng thái */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5" onClick={(ev) => ev.stopPropagation()}>
                        {selectable && !resigned && (
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={() => toggleOne(e.id)}
                            aria-label={`Chọn ${e.fullName}`}
                          />
                        )}
                        {e.userId && (
                          <span
                            title="Đã cấp tài khoản đăng nhập hệ thống"
                            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-slate-100 text-blue-600 dark:bg-slate-800 dark:text-sky-400"
                          >
                            <Shield className="h-3 w-3" />
                          </span>
                        )}
                      </div>

                      <div className="shrink-0">
                        <HrmStatusBadge map={EMPLOYEE_STATUS_LABELS} code={e.status} label={e.statusName} tone={e.statusTone} />
                      </div>
                    </div>

                    {/* Hàng 2: Profile Hero (Avatar lớn + Họ tên + Chức vụ + Đơn vị) */}
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={cn(
                          'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-bold text-white shadow-xs ring-2 ring-slate-100 dark:ring-slate-800',
                          avatarBgCls
                        )}
                        aria-hidden="true"
                      >
                        {initials}
                      </div>

                      <div className="min-w-0 flex-1">
                        <EmployeeNameTag
                          name={e.fullName}
                          code={e.employeeCode}
                          employeeId={e.id}
                          to={employeeProfilePath(e.id)}
                          layout="stacked"
                          nameClassName="text-sm font-bold group-hover:text-blue-700 dark:group-hover:text-sky-400"
                        />

                        <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs font-medium text-slate-700 dark:text-slate-200">
                          <Briefcase className="h-3 w-3 shrink-0 text-indigo-500 dark:text-sky-400" />
                          <span className="truncate" title={positionText || undefined}>
                            {positionText || 'Chưa gán chức vụ'}
                          </span>
                          {e.jobGrade && (
                            <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {e.jobGrade}
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-slate-500 dark:text-slate-400">
                          <Building2 className="h-3 w-3 shrink-0 text-slate-400" />
                          <span className="truncate" title={e.department}>
                            {e.department || 'Chưa phân đơn vị'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Hàng 3: Khối thông tin trọng tâm (Quản lý, Thâm niên, Hợp đồng, Liên hệ) */}
                    <div className="space-y-1.5 rounded-xl border border-slate-100 bg-slate-50/90 p-2.5 text-[11.5px] dark:border-slate-800/80 dark:bg-slate-800/45">
                      {/* Nơi làm việc & Vai trò */}
                      <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                        <span className="inline-flex min-w-0 items-center gap-1.5 truncate" title={e.branchName || 'Trụ sở chính'}>
                          <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                          <span className="truncate">{e.branchName || 'Trụ sở chính'}</span>
                        </span>
                        <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                          {roleLabel}
                        </span>
                      </div>

                      {/* Quản lý trực tiếp (chỉ hiện khi có — không thêm dòng "Chưa có") */}
                      {e.directManagerFullName && (
                        <div className="flex items-center gap-1.5 truncate text-slate-600 dark:text-slate-300" onClick={(ev) => ev.stopPropagation()}>
                          <UserCheck className="h-3 w-3 shrink-0 text-slate-400" />
                          <span className="shrink-0 text-slate-400">QLTT:</span>
                          {e.directManagerEmployeeId ? (
                            <EmployeeNameTag
                              employeeId={e.directManagerEmployeeId}
                              name={e.directManagerFullName}
                              nameClassName="text-[11.5px] font-medium"
                            />
                          ) : (
                            <span className="truncate text-slate-400 italic">{e.directManagerFullName}</span>
                          )}
                        </div>
                      )}

                      {/* Ngày vào làm & Thâm niên */}
                      {e.joinedDate && (
                        <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                          <span className="inline-flex items-center gap-1.5 tabular-nums">
                            <Calendar className="h-3 w-3 shrink-0 text-slate-400" />
                            <span>Vào làm: {formatDay(e.joinedDate)}</span>
                          </span>
                          {seniorityText && (
                            <span className="shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {seniorityText}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Hợp đồng / Loại hình lao động */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                          <FileText className="h-3 w-3 shrink-0 text-slate-400" />
                          {e.currentContractNumber ? (
                            <span className="truncate text-slate-700 dark:text-slate-200" title={e.currentContractTypeName ?? undefined}>
                              {e.currentContractTypeName || empTypeLabel}
                            </span>
                          ) : (
                            <span className="truncate font-medium text-rose-600 dark:text-rose-400">
                              Chưa có HĐ · {empTypeLabel}
                            </span>
                          )}
                        </span>
                        {e.currentContractNumber && (
                          <span
                            className={cn(
                              'shrink-0 text-[10.5px] tabular-nums',
                              contractDaysLeft != null && contractDaysLeft <= 30
                                ? 'font-semibold text-amber-700 dark:text-amber-400'
                                : 'text-slate-400'
                            )}
                          >
                            {e.currentContractTo ? `HH ${formatDay(e.currentContractTo)}` : 'Vô thời hạn'}
                          </span>
                        )}
                      </div>

                      {/* Liên hệ nhanh: SĐT & Email */}
                      {(e.phoneNumber || e.email) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-200/70 pt-1.5 dark:border-slate-700/60" onClick={(ev) => ev.stopPropagation()}>
                        {e.phoneNumber && (
                          <a
                            href={`tel:${e.phoneNumber.replace(/\s+/g, '')}`}
                            className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-slate-700 hover:text-blue-600 dark:text-slate-200 dark:hover:text-sky-400"
                          >
                            <Phone className="h-3 w-3 shrink-0 text-blue-500 dark:text-sky-400" />
                            <span>{e.phoneNumber}</span>
                          </a>
                        )}
                        {e.email && (
                          <span
                            className="inline-flex min-w-0 max-w-full items-center gap-1 truncate text-[11px] text-slate-500 dark:text-slate-400"
                            title={e.email}
                          >
                            <Mail className="h-3 w-3 shrink-0 text-slate-400" />
                            <span className="truncate">{e.email}</span>
                          </span>
                        )}
                      </div>
                      )}
                    </div>

                    {/* Hàng 4: Nhắc việc HR (nếu có) */}
                    {hasAnyAlert && (
                      <div className="pt-0.5" onClick={(ev) => ev.stopPropagation()}>
                        <RowAlerts e={e} onAlertClick={onAlertClick} />
                      </div>
                    )}

                    {/* Hàng 5: Thanh thao tác cuối thẻ */}
                    <div
                      className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800/80"
                      onClick={(ev) => ev.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={openProfile}
                        className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-blue-700 transition-colors hover:text-blue-800 dark:text-sky-400 dark:hover:text-sky-300"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Hồ sơ 360°</span>
                      </button>

                      <div className="flex items-center gap-1">
                        {!resigned && (
                          <Can permission="hrm.action.create">
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() => onRecordChange(e.id)}
                            >
                              Thay đổi
                            </Button>
                          </Can>
                        )}

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="xs" aria-label={`Thao tác khác với ${e.fullName}`}>
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuItem onSelect={openProfile}>Mở hồ sơ</DropdownMenuItem>
                            {!resigned && (
                              <Can permission="hrm.action.create">
                                <DropdownMenuItem onSelect={() => onRecordChange(e.id)}>Ghi nhận thay đổi</DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => onRecordChange(e.id, 'RENEW_CONTRACT')}>
                                  Ký tiếp hợp đồng
                                </DropdownMenuItem>
                                {e.status === 'Probation' && (
                                  <DropdownMenuItem onSelect={() => onRecordChange(e.id, 'CONFIRM_PROBATION')}>
                                    Công nhận hết thử việc
                                  </DropdownMenuItem>
                                )}
                              </Can>
                            )}
                            {!resigned && (
                              <Can permission="hrm.offboarding.manage">
                                <DropdownMenuSeparator />
                                <DropdownMenuItem className="text-rose-600 focus:text-rose-700" onSelect={() => onTerminate(e)}>
                                  Nghỉ việc
                                </DropdownMenuItem>
                              </Can>
                            )}
                            <Can permission="hrm.employee.delete">
                              <DropdownMenuItem className="text-slate-500" onSelect={() => onDelete(e)}>
                                Ngưng sử dụng hồ sơ (nhập nhầm)
                              </DropdownMenuItem>
                            </Can>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
