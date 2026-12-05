import React, { useState } from 'react';
import { toast } from 'sonner';
import { Link, useNavigate } from 'react-router-dom';
import { AlarmClock, CheckCircle2, ClipboardCheck, FileSignature, FileWarning, RefreshCw, UserCheck, Users } from 'lucide-react';
import { Button, Can, EmptyState, PageContainer, StatusBadge } from '@/components/common';
import { formatDate } from '@/features/hrm-actions/api';
import { employeeProfilePath } from '@/features/hrm-profile/api';
// Import trực tiếp file (không qua index) để tránh vòng lặp module
import { RecordChangeDrawer } from '@/features/hrm-actions/components/RecordChangeDrawer';
import { useHrmTodo, type TodoRow } from '../api';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
// Modal tạo hồ sơ nghỉ việc dùng chung với Hồ sơ 360 / Danh sách nhân sự (POST /hrm/offboarding)
import { TerminateEmploymentModal } from '@/features/hrm-profile/components/TerminateEmploymentModal';
import { useAuthStore } from '@/stores/authStore';

const PAGE_TITLE = 'Việc cần làm nhân sự';

const dueText = (days?: number | null) =>
  days == null ? '' : days < 0 ? `quá hạn ${-days} ngày` : days === 0 ? 'hôm nay' : `còn ${days} ngày`;

const dueTone = (days?: number | null): 'danger' | 'warning' | 'neutral' =>
  days == null ? 'neutral' : days <= 7 ? 'danger' : 'warning';

/**
 * Trang chủ HRM — "Việc cần làm nhân sự" (HRM-EMP-001 mục 9.3).
 * Mỗi dòng có nút thao tác ngay: "Ký tiếp", "Công nhận hết thử việc", "Duyệt"… không cần tìm hồ sơ;
 * bấm tên mở thẳng trang Hồ sơ nhân sự 4 tab `/hrm/employees/:id` (E4).
 */
export const HrmTodayPage: React.FC = () => {
  const navigate = useNavigate();
  const { data, isLoading, error, refetch, isFetching } = useHrmTodo();
  const [record, setRecord] = useState<TodoRow & { action: string } | null>(null);
  const [terminate, setTerminate] = useState<{ employeeId: string; employmentId: string; fullName: string } | null>(null);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canOffboard = hasPermission('hrm.offboarding.manage');
  const canViewLegal = hasPermission('hrm.contract.view');

  /** Thẻ "Nghỉ việc" trong Ghi nhận thay đổi → mở modal tạo hồ sơ nghỉ việc (cần hrm.offboarding.manage). */
  const openTerminate = () => {
    if (!record) return;
    if (!canOffboard) {
      toast.error('Bạn không có quyền ghi nhận nghỉ việc. Liên hệ quản trị để được cấp quyền quản lý nghỉ việc.');
      return;
    }
    setTerminate({ employeeId: record.employeeId, employmentId: record.employmentId, fullName: record.employeeName });
  };
  const [activeGroup, setActiveGroup] = useState<string>('all');

  const section = (
    key: string,
    title: string,
    icon: React.ReactNode,
    tone: 'danger' | 'warning' | 'info',
    rows: TodoRow[],
    action: (row: TodoRow) => React.ReactNode,
    detail: (row: TodoRow) => React.ReactNode,
  ) =>
    rows.length === 0 || (activeGroup !== 'all' && activeGroup !== key) ? null : (
      <section key={key} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-100">
          {icon}
          <span className="truncate">{title}</span>
          <StatusBadge status={key} label={String(rows.length)} tone={tone} size="sm" className="ml-auto tabular-nums" />
        </h2>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((row) => (
            <li key={`${row.kind}-${row.employmentId}-${row.contractId ?? ''}`} className="flex flex-wrap items-center gap-3 px-4 py-2.5 short:py-2 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
              <div className="min-w-0 flex-1">
                <EmployeeNameTag
                  employeeId={row.employeeId}
                  name={row.employeeName}
                  code={row.employeeCode}
                  to={employeeProfilePath(row.employeeId)}
                  className="text-sm"
                />
                <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                  {row.department ?? '—'} · {row.legalEntityName}
                </span>
              </div>
              <div className="text-right text-xs text-slate-600 dark:text-slate-300">{detail(row)}</div>
              <div className="shrink-0">{action(row)}</div>
            </li>
          ))}
        </ul>
      </section>
    );

  const empty = data && data.total === 0;
  // Số nhóm đang hiện: chỉ 1 nhóm thì trải hết chiều ngang, tránh để trống nửa phải màn hình ở xl.
  const visibleGroups = data
    ? ([
        ['approval', data.pendingMyApproval.length],
        ['expiring', data.contractExpiring.length],
        ['probation', data.probationEnding.length],
        ['unsigned', data.contractUnsigned.length],
        ['nocontract', data.noContract.length],
      ] as const).filter(([key, n]) => n > 0 && (activeGroup === 'all' || activeGroup === key)).length
    : 0;
  const chips = data
    ? [
        { id: 'all', label: 'Tất cả', count: data.total },
        { id: 'approval', label: 'Chờ tôi duyệt', count: data.pendingMyApproval.length },
        { id: 'expiring', label: 'HĐ sắp hết hạn', count: data.contractExpiring.length },
        { id: 'probation', label: 'Sắp hết thử việc', count: data.probationEnding.length },
        { id: 'unsigned', label: 'HĐ chưa ký', count: data.contractUnsigned.length },
        { id: 'nocontract', label: 'Chưa có HĐ', count: data.noContract.length },
      ].filter((c) => c.id === 'all' || c.count > 0)
    : [];

  return (
    <PageContainer
      compact
      title={PAGE_TITLE}
      subtitle="Hợp đồng sắp hết hạn, sắp hết thử việc, hợp đồng chưa ký và quyết định chờ bạn duyệt."
      breadcrumbs={[{ label: 'Trang chủ', href: '/' }, { label: 'Nhân sự (HRM)' }, { label: PAGE_TITLE }]}
      headerMeta={data ? <span className="whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400">{data.total.toLocaleString('vi-VN')} việc</span> : undefined}
      actions={
        <div className="flex items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link to="/hrm/employees" title="Danh sách nhân sự" aria-label="Danh sách nhân sự" className="gap-1.5">
              <Users className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Danh sách nhân sự</span>
            </Link>
          </Button>
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} title="Làm mới" aria-label="Làm mới">
            <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      }
    >
      {isLoading ? (
        <BlockSkeleton blocks={4} className="xl:grid xl:grid-cols-2 xl:gap-4 xl:space-y-0" />
      ) : error ? (
        <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được việc cần làm" />
      ) : empty ? (
        <EmptyState
          icon={<CheckCircle2 className="h-7 w-7 text-emerald-500" />}
          title="Không có việc nào cần làm"
          description="Mọi hợp đồng, thời gian thử việc và quyết định nhân sự đều đang ổn."
          action={
            <Button variant="outline" size="sm" onClick={() => navigate('/hrm/employees')}>
              Mở danh sách nhân sự
            </Button>
          }
        />
      ) : data ? (
        <div className="space-y-3">
          {chips.length > 2 && (
            <div role="radiogroup" aria-label="Nhóm việc cần làm" className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5">
              {chips.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={activeGroup === c.id}
                  onClick={() => setActiveGroup(c.id)}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition cursor-pointer ${
                    activeGroup === c.id
                      ? 'border-blue-600 bg-blue-600 text-white dark:border-sky-500 dark:bg-sky-600'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{c.label}</span>
                  <span className={`rounded px-1.5 py-0.5 text-[11px] tabular-nums ${activeGroup === c.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
                    {c.count}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className={`grid grid-cols-1 gap-3.5 ${visibleGroups > 1 ? 'xl:grid-cols-2' : ''}`}>
            {data.pendingMyApproval.length > 0 && (activeGroup === 'all' || activeGroup === 'approval') && (
              <section className="overflow-hidden rounded-xl border border-amber-200 bg-white shadow-2xs dark:border-amber-900/70 dark:bg-slate-900">
                <h2 className="flex items-center gap-2 border-b border-amber-100 bg-amber-50/50 px-4 py-2.5 text-sm font-semibold text-slate-900 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-slate-100">
                  <ClipboardCheck className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <span>Chờ tôi duyệt</span>
                  <StatusBadge status="Pending" label={String(data.pendingMyApproval.length)} tone="warning" size="sm" className="ml-auto tabular-nums" />
                </h2>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.pendingMyApproval.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 short:py-2 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <div className="min-w-0 flex-1">
                        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                          {p.title} ·
                          <EmployeeNameTag employeeId={p.employeeId} name={p.employeeName} code={p.employeeCode} to={employeeProfilePath(p.employeeId)} nameClassName="font-semibold" />
                        </span>
                        <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{p.summary}</span>
                      </div>
                      <Button size="sm" onClick={() => navigate('/approvals?tab=hr-actions')}>Xem & duyệt</Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {section('expiring', 'Hợp đồng sắp hết hạn', <AlarmClock className="h-4 w-4 text-rose-600 dark:text-rose-400" />, 'danger', data.contractExpiring,
              (row) => (
                <Can permission="hrm.action.create">
                  <Button size="sm" onClick={() => setRecord({ ...row, action: 'RENEW_CONTRACT' })}>Ký tiếp</Button>
                </Can>
              ),
              (row) => (
                <div className="space-y-0.5">
                  <span className="block font-mono text-xs text-slate-700 dark:text-slate-300">{row.contractNumber}</span>
                  <StatusBadge status="Due" label={`${formatDate(row.dueDate)} · ${dueText(row.daysLeft)}`} tone={dueTone(row.daysLeft)} size="sm" className="tabular-nums" />
                </div>
              ))}

            {section('probation', 'Sắp hết thử việc', <UserCheck className="h-4 w-4 text-amber-600 dark:text-amber-400" />, 'warning', data.probationEnding,
              (row) => (
                <Can permission="hrm.action.create">
                  <Button size="sm" onClick={() => setRecord({ ...row, action: 'CONFIRM_PROBATION' })}>Công nhận hết thử việc</Button>
                </Can>
              ),
              (row) => <StatusBadge status="ProbationDue" label={`${formatDate(row.dueDate)} · ${dueText(row.daysLeft)}`} tone={dueTone(row.daysLeft)} size="sm" className="tabular-nums" />)}

            {section('unsigned', 'Hợp đồng chưa ký', <FileSignature className="h-4 w-4 text-sky-600 dark:text-sky-400" />, 'info', data.contractUnsigned,
              (row) => canViewLegal ? <Button size="sm" variant="outline" onClick={() => navigate(`${employeeProfilePath(row.employeeId)}?tab=legal`)}>Mở tab Pháp lý</Button> : null,
              (row) => <span className="font-mono text-xs tabular-nums">{row.contractNumber} · từ {formatDate(row.dueDate)}</span>)}

            {section('nocontract', 'Đang làm việc nhưng chưa có hợp đồng', <FileWarning className="h-4 w-4 text-rose-600 dark:text-rose-400" />, 'danger', data.noContract,
              (row) => (
                <Can permission="hrm.action.create">
                  <Button size="sm" variant="outline" onClick={() => setRecord({ ...row, action: 'RENEW_CONTRACT' })}>Ký HĐ</Button>
                </Can>
              ),
              () => null)}
          </div>
        </div>
      ) : null}

      {record && (
        <RecordChangeDrawer isOpen employeeId={record.employeeId} initialSystemAction={record.action} onClose={() => setRecord(null)} onTerminate={openTerminate} />
      )}
      {terminate && (
        <TerminateEmploymentModal
          isOpen
          employeeId={terminate.employeeId}
          employmentId={terminate.employmentId}
          fullName={terminate.fullName}
          onClose={() => setTerminate(null)}
        />
      )}
    </PageContainer>
  );
};
