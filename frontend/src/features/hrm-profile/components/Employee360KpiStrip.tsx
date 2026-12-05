import React from 'react';
import {
  AlarmClock,
  ArrowUpRight,
  Briefcase,
  FileCheck2,
  FileWarning,
  History,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { StatusBadge } from '@/components/common';
import type { EmployeeMaster360 } from '@/types/employee';
import type { EmployeeLegal } from '@/features/hrm-legal/api';
import { CONTRACT_STATUS_LABELS } from '@/features/hrm-legal/api';
import type { TimelineItem } from '@/features/hrm-actions/api';
import { formatMoneyVnd } from '@/lib/money';
import { hrmEventTitle } from '@/lib/hrmLabels';
import { formatDate } from '../api';
import type { EmployeeAccountSnapshot, ProfileTabId } from '../utils/profileReadiness';

interface Employee360KpiStripProps {
  master: EmployeeMaster360;
  tenure?: string | null;
  legal?: EmployeeLegal | null;
  account?: EmployeeAccountSnapshot | null;
  timeline?: TimelineItem[];
  resigned: boolean;
  onSelectTab: (tab: ProfileTabId) => void;
  onRecordChange: (systemAction?: string) => void;
}

const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  PERMANENT: 'Chính thức toàn thời gian',
  PART_TIME: 'Bán thời gian',
  SEASONAL: 'Thời vụ',
  SHORT_TERM: 'Ngắn hạn / theo dự án',
  COLLABORATOR: 'Cộng tác viên',
  INTERN: 'Thực tập sinh',
  FullTime: 'Toàn thời gian',
  PartTime: 'Bán thời gian',
  Probation: 'Thử việc',
  Contractor: 'Cộng tác viên',
};

/**
 * 4 thẻ chỉ số 360° dạng ngang nén gọn (Compact Horizontal Stat Tiles — giảm ~40% chiều cao dọc):
 * 1. Thâm niên & Vị trí · 2. Hợp đồng hiệu lực · 3. Thu nhập áp dụng (hoặc Tài khoản) · 4. Biến động công tác.
 */
export const Employee360KpiStrip: React.FC<Employee360KpiStripProps> = ({
  master,
  tenure,
  legal,
  account,
  timeline = [],
  resigned,
  onSelectTab,
  onRecordChange,
}) => {
  const currentContract = legal?.currentContract;
  const unsignedCount = legal?.unsignedContracts?.length ?? 0;
  const upcomingCount = legal?.upcomingContracts?.length ?? 0;
  const pkg = legal?.currentPackage;
  const totalGross = pkg ? pkg.baseSalary + pkg.monthlyAllowance : null;
  const pendingItems = timeline.filter((i) => i.status === 'Submitted');
  const latestEvent = timeline[0];
  const username = account?.username ?? master.username;
  const tenureMeta = [
    master.hireDate ? `Từ ${formatDate(master.hireDate)}` : '',
    master.employmentTypeName ?? EMPLOYMENT_TYPE_LABELS[master.employmentType] ?? master.employmentType,
  ].filter(Boolean).join(' · ');

  return (
    <section
      aria-label="Chỉ số tổng quan 360 độ"
      className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* 1. Thâm niên & Công việc */}
      <article className="group flex items-center gap-2.5 rounded-xl border border-slate-200/90 bg-white px-3 py-2 short:py-1.5 shadow-2xs transition-all hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-800">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-sky-400">
          <Briefcase className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <span className="min-w-0 truncate text-2xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Thâm niên & Vị trí
            </span>
            <button
              type="button"
              onClick={() => onSelectTab('work')}
              aria-label="Xem công việc và quá trình công tác"
              className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-slate-400 hover:text-blue-600 dark:hover:text-sky-400"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            {/* Rule 25 §6: ngày vào làm + loại hình là thông tin tĩnh → chuyển vào tooltip của giá trị chính */}
            <span
              className="shrink-0 whitespace-nowrap text-sm font-bold tabular-nums text-slate-900 dark:text-slate-50"
              title={tenureMeta || undefined}
            >
              {tenure || (master.hireDate ? formatDate(master.hireDate) : 'Chưa ghi nhận')}
            </span>
          </div>
        </div>
      </article>

      {/* 2. Hợp đồng lao động */}
      <article className={`group flex items-center gap-2.5 rounded-xl border px-3 py-2 short:py-1.5 shadow-2xs transition-all ${
        !currentContract && legal
          ? 'border-rose-200 bg-rose-50/40 hover:border-rose-300 dark:border-rose-900/70 dark:bg-rose-950/20'
          : currentContract?.isExpiringSoon
            ? 'border-amber-200 bg-amber-50/40 hover:border-amber-300 dark:border-amber-900/70 dark:bg-amber-950/20'
            : 'border-slate-200/90 bg-white hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-800'
      }`}>
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
          !currentContract && legal
            ? 'bg-rose-100 text-rose-600 dark:bg-rose-950/80 dark:text-rose-400'
            : currentContract?.isExpiringSoon
              ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300'
              : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
        }`}>
          {currentContract ? <FileCheck2 className="h-4 w-4" /> : <FileWarning className="h-4 w-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <span className="min-w-0 truncate text-2xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Hợp đồng hiệu lực
            </span>
            {currentContract ? (
              <StatusBadge
                status={CONTRACT_STATUS_LABELS[currentContract.displayStatus].label}
                label={CONTRACT_STATUS_LABELS[currentContract.displayStatus].label}
                tone={CONTRACT_STATUS_LABELS[currentContract.displayStatus].variant}
                size="sm"
              />
            ) : !resigned && legal?.canCreateAction ? (
              <button
                type="button"
                onClick={() => onRecordChange('RENEW_CONTRACT')}
                className="shrink-0 text-2xs font-semibold text-blue-600 hover:underline dark:text-sky-400"
              >
                + Ký ngay
              </button>
            ) : null}
          </div>
          {currentContract ? (
            <div className="flex items-baseline justify-between gap-2">
              <button
                type="button"
                onClick={() => onSelectTab('legal')}
                className="max-w-[75%] shrink-0 truncate text-left text-sm font-bold text-slate-900 hover:text-blue-600 dark:text-slate-50 dark:hover:text-sky-400"
                title={`${currentContract.contractTypeName} (${currentContract.contractNumber})`}
              >
                {currentContract.contractTypeName}
              </button>
              <span className="shrink-0 font-mono text-2xs tabular-nums text-slate-500 dark:text-slate-400">
                {currentContract.daysRemaining != null ? (
                  <span className={currentContract.isExpiringSoon ? 'font-semibold text-rose-600 dark:text-rose-400' : ''}>
                    còn {currentContract.daysRemaining}ng
                  </span>
                ) : (
                  currentContract.contractNumber
                )}
              </span>
            </div>
          ) : (
            <div className="flex items-baseline justify-between gap-2">
              <span
                className="max-w-[75%] shrink-0 truncate text-sm font-bold text-rose-700 dark:text-rose-300"
                title={unsignedCount === 0 && upcomingCount === 0 ? 'Cần lập hợp đồng' : undefined}
              >
                Chưa có hợp đồng
              </span>
              {(unsignedCount > 0 || upcomingCount > 0) && (
                <span className="min-w-0 truncate text-2xs text-slate-500 dark:text-slate-400">
                  {unsignedCount > 0 ? `${unsignedCount} chờ ký` : `${upcomingCount} sắp HL`}
                </span>
              )}
            </div>
          )}
        </div>
      </article>

      {/* 3. Thu nhập & Đãi ngộ (nếu có quyền) HOẶC Tài khoản hệ thống */}
      {legal?.canViewCompensation ? (
        <article className="group flex items-center gap-2.5 rounded-xl border border-slate-200/90 bg-white px-3 py-2 short:py-1.5 shadow-2xs transition-all hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-800">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
            <Wallet className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className="min-w-0 truncate text-2xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Thu nhập áp dụng
              </span>
              {!pkg && !resigned && legal.canCreateAction ? (
                <button
                  type="button"
                  onClick={() => onRecordChange('CHANGE_COMPENSATION')}
                  className="shrink-0 text-2xs font-semibold text-blue-600 hover:underline dark:text-sky-400"
                >
                  + Thiết lập
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelectTab('legal')}
                  aria-label="Xem chi tiết lương và phụ cấp"
                  className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-slate-400 hover:text-blue-600 dark:hover:text-sky-400"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {pkg && totalGross != null ? (
              <div className="flex items-baseline justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectTab('legal')}
                  className="max-w-[75%] shrink-0 truncate text-left text-sm font-bold tabular-nums text-slate-900 hover:text-blue-600 dark:text-slate-50 dark:hover:text-sky-400"
                >
                  {formatMoneyVnd(totalGross)} ₫
                </button>
                <span className="min-w-0 truncate text-2xs tabular-nums text-slate-500 dark:text-slate-400">
                  CB {formatMoneyVnd(pkg.baseSalary)}
                </span>
              </div>
            ) : (
              <div className="flex items-baseline justify-between gap-2">
                <span className="max-w-[75%] shrink-0 truncate text-sm font-bold text-slate-400 dark:text-slate-500" title="Chưa có gói lương">Chưa thiết lập</span>
              </div>
            )}
          </div>
        </article>
      ) : (
        <article className="group flex items-center gap-2.5 rounded-xl border border-slate-200/90 bg-white px-3 py-2 short:py-1.5 shadow-2xs transition-all hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-800">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className="min-w-0 truncate text-2xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Tài khoản hệ thống
              </span>
              {username && (
                <StatusBadge
                  status={account?.isUserActive === false ? 'Locked' : 'Active'}
                  label={account?.isUserActive === false ? 'Đã khóa' : 'Đang bật'}
                  tone={account?.isUserActive === false ? 'danger' : 'success'}
                  size="sm"
                />
              )}
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span
                className="max-w-[75%] shrink-0 truncate font-mono text-sm font-bold text-slate-900 dark:text-slate-50"
                title={account?.workEmail ? undefined : 'Chưa gắn SSO'}
              >
                {username || 'Chưa cấp TK'}
              </span>
              {account?.workEmail && (
                <span className="min-w-0 truncate text-2xs text-slate-500 dark:text-slate-400" title={account.workEmail}>
                  {account.workEmail}
                </span>
              )}
            </div>
          </div>
        </article>
      )}

      {/* 4. Biến động & Quyết định chờ duyệt */}
      <article className={`group flex items-center gap-2.5 rounded-xl border px-3 py-2 short:py-1.5 shadow-2xs transition-all ${
        pendingItems.length > 0
          ? 'border-amber-200 bg-amber-50/40 hover:border-amber-300 dark:border-amber-900/70 dark:bg-amber-950/20'
          : 'border-slate-200/90 bg-white hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-800'
      }`}>
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
          pendingItems.length > 0
            ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300'
            : 'bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400'
        }`}>
          <History className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <span className="min-w-0 truncate text-2xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Biến động công tác
            </span>
            {pendingItems.length > 0 ? (
              <span className="inline-flex items-center gap-0.5 text-2xs font-semibold text-amber-700 dark:text-amber-300">
                <AlarmClock className="h-3 w-3" /> {pendingItems.length} chờ duyệt
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onSelectTab('work')}
                aria-label="Xem toàn bộ quá trình công tác"
                className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-slate-400 hover:text-blue-600 dark:hover:text-sky-400"
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <button
              type="button"
              onClick={() => onSelectTab('work')}
              className="max-w-[75%] shrink-0 truncate text-left text-sm font-bold tabular-nums text-slate-900 hover:text-blue-600 dark:text-slate-50 dark:hover:text-sky-400"
              title={latestEvent ? `Gần nhất: ${hrmEventTitle(latestEvent.title)} (${formatDate(latestEvent.effectiveDate)})` : 'Chưa có biến động'}
            >
              {timeline.length} sự kiện
            </button>
          </div>
        </div>
      </article>
    </section>
  );
};
