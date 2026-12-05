import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Building2, CalendarRange, Check, GraduationCap, Plus, UserCheck } from 'lucide-react';
import type { StudentApplicationListItemDto, StudentDetailDto } from '../types';
import { useStudentApplications } from '../hooks/useStudents';
import { ApplicationCreateDrawer } from './ApplicationCreateDrawer';
import { Button, Can, EmptyState, Skeleton } from '@/components/common';
import { QueryErrorState } from '@/components/common/QueryState';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/lib/utils';
import {
  APPLICATION_STEPS,
  getApplicationStatusMeta,
  type ApplicationStatusGroup,
} from '../utils/dossierInsights';

interface StudentApplicationsTabProps {
  student: StudentDetailDto;
  onOpenApplication: (applicationId: string) => void;
  autoOpenCreate?: boolean;
  onAutoOpenHandled?: () => void;
}

type AppFilter = 'all' | ApplicationStatusGroup;

/** Mã quyền theo StudentApplicationsController (Rule 40) — FE chỉ ẩn/hiện, backend luôn kiểm lại. */
export const ADMISSION_APPLICATION_PERMS = {
  view: 'admission.application.view',
  create: 'admission.application.create',
} as const;

export const ApplicationStatusPill: React.FC<{ status: string; className?: string }> = ({ status, className }) => {
  const meta = getApplicationStatusMeta(status);
  return (
    <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold', meta.className, className)}>
      {meta.label}
    </span>
  );
};

/** Thanh bước tiến trình: Nháp → Đã nộp → Thẩm định → Kết quả */
export const ApplicationStepper: React.FC<{ status: string }> = ({ status }) => {
  const meta = getApplicationStatusMeta(status);
  if (meta.step < 0) return null;
  const isRejected = status === 'Rejected';
  return (
    <ol className="flex items-center gap-1" aria-label={`Tiến trình: ${meta.label}`}>
      {APPLICATION_STEPS.map((label, idx) => {
        const reached = idx <= meta.step;
        const isLast = idx === APPLICATION_STEPS.length - 1;
        return (
          <li key={label} className="flex min-w-0 flex-1 flex-col gap-1">
            <div
              className={cn(
                'h-1 rounded-full',
                reached
                  ? isLast && isRejected
                    ? 'bg-red-500'
                    : isLast
                      ? 'bg-emerald-500'
                      : 'bg-blue-500'
                  : 'bg-muted'
              )}
            />
            <span
              className={cn(
                'truncate text-[10px]',
                idx === meta.step ? 'font-semibold text-foreground' : 'text-muted-foreground'
              )}
            >
              {isLast && reached ? (isRejected ? 'Từ chối' : 'Đậu visa') : label}
            </span>
          </li>
        );
      })}
    </ol>
  );
};

const ApplicationCard: React.FC<{ app: StudentApplicationListItemDto; onOpen: () => void }> = ({ app, onOpen }) => {
  const percent = app.totalChecklistItems > 0 ? Math.round((app.verifiedChecklistItems / app.totalChecklistItems) * 100) : 0;
  const remaining = Math.max(0, app.totalChecklistItems - app.verifiedChecklistItems);
  const closed = getApplicationStatusMeta(app.status).group === 'closed';

  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'group flex w-full flex-col gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-2xs transition-all hover:border-blue-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:border-blue-800 cursor-pointer',
        closed && 'opacity-75'
      )}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <span className="rounded border border-blue-100 bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-700 dark:border-blue-900 dark:bg-blue-950/50 dark:text-sky-300">
          {app.applicationCode}
        </span>
        <ApplicationStatusPill status={app.status} />
      </div>

      <div className="min-w-0">
        <h4 className="line-clamp-1 text-sm font-bold text-foreground" title={app.programName}>
          {app.programName}
        </h4>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground/80">{app.targetMarket}</span>
          <span className="inline-flex items-center gap-1">
            <CalendarRange className="h-3 w-3" />
            {app.intakeTerm}
          </span>
        </div>
      </div>

      <ApplicationStepper status={app.status} />

      <div className="w-full space-y-1">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-muted-foreground">Giấy tờ đã thẩm định</span>
          <span
            className="font-semibold tabular-nums text-foreground"
            title={remaining > 0 ? `Còn ${remaining} giấy tờ chưa thẩm định` : undefined}
          >
            {app.verifiedChecklistItems}/{app.totalChecklistItems}
            {percent === 100 && app.totalChecklistItems > 0 && (
              <Check className="ml-1 inline h-3 w-3 text-emerald-600" />
            )}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={cn(
              'h-full rounded-full transition-all duration-500',
              percent === 100 ? 'bg-emerald-500' : percent > 50 ? 'bg-blue-500' : 'bg-amber-500'
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      <div className="flex w-full items-center justify-between gap-2 border-t border-border pt-2.5 text-[11px] text-muted-foreground">
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex min-w-0 items-center gap-1" title="Pháp nhân">
            <Building2 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{app.legalEntityName}</span>
          </span>
          {app.assignedUserName && (
            <span className="hidden min-w-0 items-center gap-1 sm:inline-flex" title="Cán bộ phụ trách">
              <UserCheck className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{app.assignedUserName}</span>
            </span>
          )}
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-blue-600 group-hover:gap-1.5 dark:text-sky-400">
          {closed ? 'Xem' : 'Thẩm định'}
          <ArrowRight className="h-3.5 w-3.5 transition-all" />
        </span>
      </div>
    </button>
  );
};

export const StudentApplicationsTab: React.FC<StudentApplicationsTabProps> = ({
  student,
  onOpenApplication,
  autoOpenCreate,
  onAutoOpenHandled,
}) => {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [filter, setFilter] = useState<AppFilter>('all');
  const canCreate = useAuthStore((s) => s.hasPermission(ADMISSION_APPLICATION_PERMS.create));
  const { data: applications = [], isLoading, isError, error, refetch } = useStudentApplications(student.id);

  useEffect(() => {
    if (autoOpenCreate) {
      if (canCreate) setIsCreateOpen(true);
      onAutoOpenHandled?.();
    }
  }, [autoOpenCreate, onAutoOpenHandled, canCreate]);

  const sorted = useMemo(() => {
    const rank: Record<ApplicationStatusGroup, number> = { active: 0, accepted: 1, closed: 2 };
    return [...applications].sort(
      (a, b) =>
        rank[getApplicationStatusMeta(a.status).group] - rank[getApplicationStatusMeta(b.status).group] ||
        new Date(b.createdAtUtc).getTime() - new Date(a.createdAtUtc).getTime()
    );
  }, [applications]);

  const counts = {
    all: applications.length,
    active: applications.filter((a) => getApplicationStatusMeta(a.status).group === 'active').length,
    accepted: applications.filter((a) => getApplicationStatusMeta(a.status).group === 'accepted').length,
    closed: applications.filter((a) => getApplicationStatusMeta(a.status).group === 'closed').length,
  };
  const visible = filter === 'all' ? sorted : sorted.filter((a) => getApplicationStatusMeta(a.status).group === filter);

  const filters: { id: AppFilter; label: string }[] = [
    { id: 'all', label: 'Tất cả' },
    { id: 'active', label: 'Đang xử lý' },
    { id: 'accepted', label: 'Đã đậu' },
    { id: 'closed', label: 'Từ chối / Rút' },
  ];

  return (
    <div className="space-y-3.5">
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              disabled={isLoading}
              className={cn(
                'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50',
                filter === f.id
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground'
              )}
            >
              {f.label}
              <span className="tabular-nums opacity-70">{counts[f.id]}</span>
            </button>
          ))}
        </div>
        <Can permission={ADMISSION_APPLICATION_PERMS.create}>
          <Button
            size="sm"
            className="shrink-0 gap-1.5"
            onClick={() => setIsCreateOpen(true)}
            aria-label="Mở hồ sơ du học mới"
            title="Mở hồ sơ du học mới"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Mở hồ sơ mới</span>
          </Button>
        </Can>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-52 w-full rounded-xl" />
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-xl border border-border bg-card">
          <QueryErrorState error={error} title="Không thể tải danh sách hồ sơ du học" onRetry={() => refetch()} />
        </div>
      ) : applications.length === 0 ? (
        <div className="rounded-xl border border-border bg-card">
          <EmptyState
            icon={<GraduationCap className="h-6 w-6" />}
            title="Chưa có hồ sơ du học"
            description={
              canCreate
                ? 'Mở hồ sơ theo kỳ tuyển sinh, thị trường và chương trình để bắt đầu thu thập giấy tờ.'
                : 'Học viên chưa có hồ sơ du học. Liên hệ cán bộ tuyển sinh có quyền mở hồ sơ mới.'
            }
            action={
              canCreate
                ? { label: 'Mở hồ sơ du học mới', onClick: () => setIsCreateOpen(true), icon: <Plus className="h-4 w-4" /> }
                : undefined
            }
          />
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card py-10 text-center text-xs text-muted-foreground">
          Không có hồ sơ nào ở trạng thái này.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {visible.map((app) => (
            <ApplicationCard key={app.id} app={app} onOpen={() => onOpenApplication(app.id)} />
          ))}
        </div>
      )}

      <ApplicationCreateDrawer
        isOpen={isCreateOpen && canCreate}
        onClose={() => setIsCreateOpen(false)}
        studentPartyId={student.id}
        studentName={student.fullName || student.code}
      />
    </div>
  );
};
