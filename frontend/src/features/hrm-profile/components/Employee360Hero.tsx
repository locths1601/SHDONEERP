import React, { useState } from 'react';
import {
  AlarmClock,
  Briefcase,
  Building2,
  CalendarDays,
  Check,
  Copy,
  FileText,
  Link2,
  Mail,
  MapPin,
  MoreHorizontal,
  Phone,
  Plus,
  ShieldCheck,
  UserCheck,
  UserX,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/common';
import { Can } from '@/components/common/AuthGuards';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { EmployeeMaster360 } from '@/types/employee';
import type { EmployeeLegal, LegalAlert } from '@/features/hrm-legal/api';
import { LegalAlertChips } from '@/features/hrm-legal/components/LegalTab';
import { ProfileOffboardingBadge } from '@/features/hrm-offboarding/list/ProfileOffboardingBadge';
import { ContactQuickButton, EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { HrmStatusBadge } from '@/features/hrm-shared/HrmStatusBadge';
import { formatPhone } from '@/features/hrm-shared/contactCard';
import { EMPLOYEE_STATUS_LABELS } from '@/lib/hrmLabels';
import { formatDate } from '../api';
import {
  getEmployeeInitials,
  type EmployeeAccountSnapshot,
  type ProfileReadinessResult,
  type ProfileTabId,
} from '../utils/profileReadiness';

interface Employee360HeroProps {
  master: EmployeeMaster360;
  tenure?: string | null;
  legal?: EmployeeLegal | null;
  account?: EmployeeAccountSnapshot | null;
  readiness: ProfileReadinessResult;
  pendingActionCount: number;
  resigned: boolean;
  onRecordChange: (systemAction?: string) => void;
  onSelectTab: (tab: ProfileTabId) => void;
  onAlertClick: (alert: LegalAlert) => void;
  onTerminate: () => void;
  onFocusReadiness?: () => void;
}

const ACCENT_BAR: Record<string, string> = {
  Active: 'from-blue-600 via-indigo-500 to-sky-400',
  Probation: 'from-amber-500 via-orange-500 to-amber-400',
  OnLeave: 'from-sky-500 via-cyan-500 to-blue-400',
  Resigned: 'from-slate-500 via-slate-400 to-slate-300',
};

const STATUS_DOT: Record<string, string> = {
  Active: 'bg-emerald-500',
  Probation: 'bg-amber-500',
  OnLeave: 'bg-sky-500',
  Resigned: 'bg-slate-400',
};

const RING_STROKE: Record<ProfileReadinessResult['tone'], { track: string; arc: string; text: string }> = {
  success: {
    track: 'stroke-emerald-100 dark:stroke-emerald-950/70',
    arc: 'stroke-emerald-500 dark:stroke-emerald-400',
    text: 'text-emerald-700 dark:text-emerald-300',
  },
  warning: {
    track: 'stroke-amber-100 dark:stroke-amber-950/70',
    arc: 'stroke-amber-500 dark:stroke-amber-400',
    text: 'text-amber-700 dark:text-amber-300',
  },
  danger: {
    track: 'stroke-rose-100 dark:stroke-rose-950/70',
    arc: 'stroke-rose-500 dark:stroke-rose-400',
    text: 'text-rose-700 dark:text-rose-300',
  },
};

const MiniCopyButton: React.FC<{ value: string; label: string }> = ({ value, label }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(`Đã sao chép ${label}`);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error('Trình duyệt không cho phép sao chép');
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Sao chép ${label}`}
      title={`Sao chép ${label}`}
      className="inline-flex h-4 w-4 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
    >
      {copied ? <Check className="h-2.5 w-2.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="h-2.5 w-2.5" />}
    </button>
  );
};

const ReadinessMiniRing: React.FC<{ readiness: ProfileReadinessResult; onClick?: () => void }> = ({ readiness, onClick }) => {
  const radius = 14;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (readiness.score / 100) * circumference;
  const palette = RING_STROKE[readiness.tone];

  return (
    <button
      type="button"
      onClick={onClick}
      title={`Hoàn thiện hồ sơ ${readiness.completedCount}/${readiness.totalCount} hạng mục — bấm để xem chi tiết`}
      className="group inline-flex h-[26px] items-center gap-2 rounded-md border border-slate-200/90 bg-slate-50/80 px-2.5 text-left transition-all hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-800 dark:bg-slate-800/50 dark:hover:border-blue-800 dark:hover:bg-blue-950/30"
    >
      <div className="relative flex h-6 w-6 shrink-0 items-center justify-center">
        <svg className="h-full w-full -rotate-90" viewBox="0 0 34 34" aria-hidden="true">
          <circle cx="17" cy="17" r={radius} fill="none" strokeWidth="3.5" className={palette.track} />
          <circle
            cx="17"
            cy="17"
            r={radius}
            fill="none"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className={`${palette.arc} transition-[stroke-dashoffset] duration-500 ease-out`}
          />
        </svg>
      </div>
      <div className="flex items-baseline gap-1.5 whitespace-nowrap">
        <span className={`text-xs font-bold tabular-nums ${palette.text}`}>{readiness.score}%</span>
        <span className="text-2xs font-medium text-slate-600 group-hover:text-blue-600 dark:text-slate-300 dark:group-hover:text-sky-400">
          {readiness.completedCount}/{readiness.totalCount} mục
        </span>
      </div>
    </button>
  );
};

/**
 * Hero Banner Hồ sơ Nhân sự 360° (phiên bản nén gọn chuẩn Enterprise High-Density):
 * Gộp định danh + trạng thái + cảnh báo lên dòng 1, toàn bộ ngữ cảnh tổ chức & liên hệ 1 chạm trên dòng 2.
 */
export const Employee360Hero: React.FC<Employee360HeroProps> = ({
  master,
  tenure,
  legal,
  account,
  readiness,
  pendingActionCount,
  resigned,
  onRecordChange,
  onSelectTab,
  onAlertClick,
  onTerminate,
  onFocusReadiness,
}) => {
  const initials = getEmployeeInitials(master.firstName, master.lastName, master.fullName);
  const accent = ACCENT_BAR[master.employeeStatus] ?? ACCENT_BAR.Active;
  const statusDot = STATUS_DOT[master.employeeStatus] ?? STATUS_DOT.Active;
  const workEmail = account?.workEmail || master.email;
  const workPhone = account?.workPhone || master.phoneNumber;
  const username = account?.username ?? master.username;

  const copyProfileLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href.split('?')[0]);
      toast.success('Đã sao chép liên kết hồ sơ 360°');
    } catch {
      toast.error('Trình duyệt không cho phép sao chép');
    }
  };

  return (
    <section
      aria-label="Tổng quan định danh nhân sự"
      className="relative overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Dải màu nhận diện trạng thái */}
      <div className={`h-0.5 w-full bg-gradient-to-r ${accent}`} />

      <div className="px-3.5 py-2.5 short:py-2">
        <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between">
          {/* Cột trái: Avatar 40px + 2 dòng thông tin nén gọn */}
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="relative shrink-0">
              <div
                aria-hidden="true"
                className="flex h-10 w-10 short:h-9 short:w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-700 via-indigo-600 to-sky-600 text-sm font-bold text-white shadow-2xs ring-1 ring-blue-100 dark:ring-blue-950"
              >
                {initials}
              </div>
              <span
                title={master.employeeStatusName ?? EMPLOYEE_STATUS_LABELS[master.employeeStatus]?.label ?? master.employeeStatus}
                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-slate-900 ${statusDot}`}
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              {/* Dòng 1: Tên + Mã NV + Trạng thái + Cảnh báo inline + Liên hệ nhanh */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2 className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  {master.fullName}
                </h2>
                <span className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-slate-100/80 pl-1.5 pr-0.5 py-0.2 font-mono text-2xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {master.employeeCode}
                  <MiniCopyButton value={master.employeeCode} label="mã nhân sự" />
                </span>
                <HrmStatusBadge
                  map={EMPLOYEE_STATUS_LABELS}
                  code={master.employeeStatus}
                  label={master.employeeStatusName}
                  tone={master.employeeStatusTone}
                  size="sm"
                />
                <ProfileOffboardingBadge employeeId={master.id} />
                {legal && legal.alerts.length > 0 && <LegalAlertChips alerts={legal.alerts} onClick={onAlertClick} />}
                {pendingActionCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onSelectTab('work')}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-2xs font-medium text-amber-800 ring-1 ring-amber-200 transition hover:brightness-95 dark:bg-amber-950/50 dark:text-amber-200 dark:ring-amber-900"
                  >
                    <AlarmClock className="h-3 w-3" />
                    {pendingActionCount} chờ duyệt
                  </button>
                )}
                <ContactQuickButton contactRef={{ employeeId: master.id }} name={master.fullName} className="h-5 w-5" />
              </div>

              {/* Dòng 2: Chức danh · Đơn vị · Pháp nhân · Ngày vào làm · QLTT · Email/SĐT · Tài khoản (gộp 1 dòng) */}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                {master.positionTitle && (
                  <span className="inline-flex min-w-0 items-center gap-1 font-medium text-slate-800 dark:text-slate-100">
                    <Briefcase className="h-3 w-3 shrink-0 text-blue-600 dark:text-sky-400" />
                    <span className="truncate">{master.positionTitle}</span>
                    {master.jobGrade && (
                      <span className="rounded bg-blue-50 px-1 py-0.2 text-2xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-sky-300">
                        {master.jobGrade}
                      </span>
                    )}
                  </span>
                )}
                {master.departmentName && (
                  <span className="inline-flex min-w-0 items-center gap-1">
                    <Building2 className="h-3 w-3 shrink-0 text-slate-400" />
                    <span className="truncate">{master.departmentName}</span>
                  </span>
                )}
                {master.legalEntityName && (
                  <span className="hidden min-w-0 items-center gap-1 text-slate-500 2xl:inline-flex dark:text-slate-400">
                    <span aria-hidden="true">·</span>
                    <span className="truncate max-w-52">{master.legalEntityName}</span>
                  </span>
                )}
                {master.branchName && (
                  <span className="inline-flex min-w-0 items-center gap-1 text-slate-500 dark:text-slate-400">
                    <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                    <span className="truncate">{master.branchName}</span>
                  </span>
                )}
                {master.hireDate && (
                  <span
                    className="inline-flex items-center gap-1 tabular-nums text-slate-500 dark:text-slate-400"
                    title={tenure ? `Ngày vào làm · thâm niên ${tenure}` : 'Ngày vào làm'}
                  >
                    <CalendarDays className="h-3 w-3 shrink-0 text-slate-400" />
                    {/* Thâm niên đã là giá trị chính của thẻ "Thâm niên & Vị trí" ngay dưới → chỉ để ở tooltip */}
                    <span>{formatDate(master.hireDate)}</span>
                  </span>
                )}
                {master.directManagerFullName && (
                  <span className="inline-flex min-w-0 items-center gap-1">
                    <UserCheck className="h-3 w-3 shrink-0 text-slate-400" />
                    <span className="text-slate-400">QL:</span>
                    {master.reportingManagerEmployeeId ? (
                      <EmployeeNameTag
                        employeeId={master.reportingManagerEmployeeId}
                        name={master.directManagerFullName}
                        to={`/hrm/employees/${master.reportingManagerEmployeeId}`}
                        nameClassName="font-medium text-blue-700 hover:underline dark:text-sky-400"
                      />
                    ) : (
                      <span className="font-medium text-slate-700 dark:text-slate-200">{master.directManagerFullName}</span>
                    )}
                  </span>
                )}
                {workEmail && (
                  <span className="inline-flex min-w-0 items-center gap-1 text-slate-500 dark:text-slate-400">
                    <Mail className="h-3 w-3 shrink-0 text-slate-400" />
                    <a href={`mailto:${workEmail}`} className="truncate hover:text-blue-600 hover:underline dark:hover:text-sky-400">
                      {workEmail}
                    </a>
                    <MiniCopyButton value={workEmail} label="email" />
                  </span>
                )}
                {workPhone && (
                  <span className="inline-flex items-center gap-1 tabular-nums text-slate-500 dark:text-slate-400">
                    <Phone className="h-3 w-3 shrink-0 text-slate-400" />
                    <a href={`tel:${workPhone}`} className="hover:text-blue-600 hover:underline dark:hover:text-sky-400">
                      {formatPhone(workPhone)}
                    </a>
                    <MiniCopyButton value={workPhone} label="số điện thoại" />
                  </span>
                )}
                {username && (
                  <span className="inline-flex items-center gap-1 font-mono text-2xs text-slate-500 dark:text-slate-400">
                    <ShieldCheck className={`h-3 w-3 shrink-0 ${account?.isUserActive === false ? 'text-rose-500' : 'text-emerald-500'}`} />
                    {username}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Cột phải: Pill Hoàn thiện h-8 + Cụm thao tác h-8 trên cùng 1 hàng */}
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <ReadinessMiniRing readiness={readiness} onClick={onFocusReadiness} />

            {!resigned ? (
              <>
                <Can permission="hrm.action.create">
                  <Button size="sm" className="gap-1" onClick={() => onRecordChange()}>
                    <Plus className="h-3.5 w-3.5" />
                    <span>Ghi nhận thay đổi</span>
                  </Button>
                </Can>
                <Can permission="hrm.contract.view">
                  <Button size="sm" variant="outline" className="gap-1" onClick={() => onSelectTab('legal')}>
                    <FileText className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Ký HĐ / phụ lục</span>
                  </Button>
                </Can>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={copyProfileLink}
                  aria-label="Sao chép liên kết hồ sơ"
                  title="Sao chép liên kết hồ sơ"
                >
                  <Link2 className="h-3.5 w-3.5" />
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" variant="outline" aria-label="Thao tác khác" title="Thao tác khác">
                      <MoreHorizontal className="h-3.5 w-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuItem onSelect={() => onRecordChange('RENEW_CONTRACT')}>Ký tiếp hợp đồng</DropdownMenuItem>
                    {master.employeeStatus === 'Probation' && (
                      <DropdownMenuItem onSelect={() => onRecordChange('CONFIRM_PROBATION')}>Công nhận hết thử việc</DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => onRecordChange('CHANGE_COMPENSATION')}>Điều chỉnh lương / phụ cấp</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onSelectTab('work')}>Xem quá trình công tác</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <Can permission="hrm.offboarding.manage">
                      <DropdownMenuItem
                        className="text-rose-600 focus:text-rose-700 dark:text-rose-400"
                        onSelect={onTerminate}
                      >
                        <UserX className="mr-2 h-4 w-4" /> Nghỉ việc
                      </DropdownMenuItem>
                    </Can>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : (
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-2xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                Đã nghỉ việc — dùng <strong>Tiếp nhận nhân sự</strong> để nhận lại
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
