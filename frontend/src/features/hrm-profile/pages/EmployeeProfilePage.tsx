import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Award, Briefcase, FileText, History, LayoutGrid, User } from 'lucide-react';
import { toast } from 'sonner';
import { Button, EmptyState, PageContainer, Skeleton, Tabs, type TabItem } from '@/components/common';
import { Can } from '@/components/common/AuthGuards';
import { employeeService } from '@/services/employeeService';
import type { EmployeeDetail360Response, EmployeeMaster360 } from '@/types/employee';
// Import trực tiếp file (không qua index) để tránh vòng lặp module
import { RecordChangeDrawer } from '@/features/hrm-actions/components/RecordChangeDrawer';
import { EmployeeTimeline } from '@/features/hrm-actions/components/EmployeeTimeline';
import { useEmployeeTimeline, type TimelineItem } from '@/features/hrm-actions/api';
import { LegalTab } from '@/features/hrm-legal/components/LegalTab';
import { useEmployeeLegal, type LegalAlert } from '@/features/hrm-legal/api';
import { useEmployeeAccount } from '@/features/identity/accounts/api';
import { BackgroundTab } from '../components/BackgroundTab';
import { Employee360Hero } from '../components/Employee360Hero';
import { Employee360KpiStrip } from '../components/Employee360KpiStrip';
import { EmployeeOverview360 } from '../components/EmployeeOverview360';
import { TerminateEmploymentModal } from '../components/TerminateEmploymentModal';
import { InfoLine } from '../components/ProfileCard';
import { EmployeeAccountInfo } from '../components/EmployeeAccountInfo';
import { formatDate, useEmployeeProfile } from '../api';
import { computeProfileReadiness, type ProfileTabId } from '../utils/profileReadiness';
import { seniority } from '@/pages/hrm/components/employeeListColumns';
import { todayIso } from '@/lib/hrmFormat';
import { QueryErrorState } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { useAuthStore } from '@/stores/authStore';

/** Mã quyền khớp policy backend: GET /hrm/employees/{id}/legal cần hrm.contract.view; POST /hrm/offboarding cần hrm.offboarding.manage. */
const CONTRACT_VIEW = 'hrm.contract.view';
const OFFBOARDING_MANAGE = 'hrm.offboarding.manage';

const VALID_TABS: readonly ProfileTabId[] = ['overview', 'background', 'legal', 'work', 'rewards'];

/** Nhãn nhắc việc → thao tác: HĐ sắp hết hạn → "Ký tiếp HĐ", hết thử việc → "Công nhận hết thử việc". */
const ALERT_ACTION: Partial<Record<LegalAlert['kind'], string>> = {
  ContractExpiring: 'RENEW_CONTRACT',
  ContractExpired: 'RENEW_CONTRACT',
  ProbationEnding: 'CONFIRM_PROBATION',
  NoContract: 'RENEW_CONTRACT',
};

const ProfileSkeleton360: React.FC = () => (
  <div className="space-y-2.5" role="status" aria-busy="true" aria-label="Đang tải hồ sơ nhân sự 360 độ">
    <Skeleton className="h-20 w-full rounded-xl" />
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}
    </div>
    <Skeleton className="h-9 w-full rounded-xl" />
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      <div className="space-y-4 xl:col-span-8">
        <Skeleton className="h-64 w-full rounded-2xl" />
        <Skeleton className="h-52 w-full rounded-2xl" />
      </div>
      <div className="space-y-4 xl:col-span-4">
        <Skeleton className="h-72 w-full rounded-2xl" />
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
    </div>
  </div>
);

/**
 * Trang hồ sơ nhân sự 360° `/hrm/employees/:id` (HRM-EMP-001).
 * Mặc định mở "Tổng quan 360°" giúp xem toàn cảnh nhân sự trong 1 màn hình; 4 tab chuyên sâu
 * (Lý lịch · Pháp lý · Quá trình công tác · Khen thưởng & Kỷ luật) hỗ trợ sửa chi tiết & deep link ?tab=…
 */
export const EmployeeProfilePage: React.FC = () => {
  const { employeeId = '' } = useParams<{ employeeId: string }>();
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const readinessRef = useRef<HTMLElement>(null);

  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canViewLegal = hasPermission(CONTRACT_VIEW);
  const canOffboard = hasPermission(OFFBOARDING_MANAGE);

  const rawTab = search.get('tab') as ProfileTabId | null;
  const tab: ProfileTabId = rawTab && VALID_TABS.includes(rawTab) && (rawTab !== 'legal' || canViewLegal) ? rawTab : 'overview';

  const setTab = (next: string) => {
    const params = new URLSearchParams(search);
    if (next === 'overview') params.delete('tab'); else params.set('tab', next);
    setSearch(params, { replace: true });
  };

  const { data: detail, isLoading, error, refetch } = useQuery<EmployeeDetail360Response>({
    queryKey: ['employee-360', employeeId],
    queryFn: () => employeeService.getDetail360(employeeId),
    enabled: Boolean(employeeId),
  });
  const { data: profile, isLoading: profileLoading } = useEmployeeProfile(employeeId || undefined);
  const { data: legal, isLoading: legalLoading } = useEmployeeLegal(employeeId || undefined, canViewLegal);
  const { data: timeline = [], isLoading: timelineLoading } = useEmployeeTimeline(employeeId || undefined);
  const { data: account } = useEmployeeAccount(employeeId || undefined);

  const master = detail?.master;
  const resigned = master?.employeeStatus === 'Resigned';

  const [recordOpen, setRecordOpen] = useState(false);
  const [recordAction, setRecordAction] = useState<string | undefined>();
  const [correction, setCorrection] = useState<TimelineItem | null>(null);
  const [terminateOpen, setTerminateOpen] = useState(false);

  const openRecord = (systemAction?: string, item: TimelineItem | null = null) => {
    setCorrection(item);
    setRecordAction(systemAction);
    setRecordOpen(true);
  };

  // ?action=RENEW_CONTRACT (từ "Việc cần làm" / danh sách) → mở sẵn "Ghi nhận thay đổi" một lần
  useEffect(() => {
    const action = search.get('action');
    if (!action || !master || resigned) return;
    openRecord(action);
    const params = new URLSearchParams(search);
    params.delete('action');
    setSearch(params, { replace: true });
  }, [master?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const readiness = useMemo(
    () => (master ? computeProfileReadiness({ master, profile, legal, account }) : null),
    [master, profile, legal, account],
  );

  const legalContractCount = useMemo(() => {
    if (!legal) return undefined;
    const total = (legal.currentContract ? 1 : 0) + legal.upcomingContracts.length + legal.unsignedContracts.length;
    return total > 0 ? total : undefined;
  }, [legal]);

  const tabs = useMemo<TabItem[]>(() => [
    { id: 'overview', label: 'Tổng quan 360°', shortLabel: 'Tổng quan', icon: <LayoutGrid className="h-4 w-4" /> },
    { id: 'background', label: 'Lý lịch', icon: <User className="h-4 w-4" /> },
    ...(canViewLegal
      ? [{ id: 'legal', label: 'Pháp lý & Lương', shortLabel: 'Pháp lý', icon: <FileText className="h-4 w-4" />, count: legalContractCount }]
      : []),
    { id: 'work', label: 'Quá trình công tác', shortLabel: 'Công tác', icon: <History className="h-4 w-4" />, count: timeline.length > 0 ? timeline.length : undefined },
    { id: 'rewards', label: 'Khen thưởng & Kỷ luật', shortLabel: 'Khen thưởng', icon: <Award className="h-4 w-4" /> },
  ], [canViewLegal, legalContractCount, timeline.length]);

  if (isLoading) {
    return (
      <PageContainer compact title="Hồ sơ nhân sự 360°" breadcrumbs={[{ label: 'Nhân sự', href: '/hrm' }, { label: 'Danh sách nhân sự', href: '/hrm/employees' }]}>
        <ProfileSkeleton360 />
      </PageContainer>
    );
  }

  if (error || !master || !readiness) {
    return (
      <PageContainer compact title="Hồ sơ nhân sự" breadcrumbs={[{ label: 'Nhân sự', href: '/hrm' }, { label: 'Danh sách nhân sự', href: '/hrm/employees' }]}>
        {error ? (
          <QueryErrorState error={error} onRetry={() => refetch()} title="Không mở được hồ sơ" />
        ) : (
          <EmptyState
            title="Không tìm thấy hồ sơ"
            description="Hồ sơ không tồn tại hoặc đã bị xoá."
            action={<Button asChild size="sm" variant="outline"><Link to="/hrm/employees">Về danh sách nhân sự</Link></Button>}
          />
        )}
      </PageContainer>
    );
  }

  const tenure = seniority(master.hireDate, todayIso());
  const pendingActionCount = timeline.filter((i) => i.status === 'Submitted').length;

  const onAlert = (a: LegalAlert) => {
    const action = ALERT_ACTION[a.kind];
    if (action && !resigned) openRecord(action); else if (canViewLegal) setTab('legal');
  };

  /** "Nghỉ việc" tạo hồ sơ nghỉ việc (POST /hrm/offboarding) → cần hrm.offboarding.manage. */
  const openTerminate = () => {
    if (canOffboard) setTerminateOpen(true);
    else toast.error('Bạn không có quyền ghi nhận nghỉ việc. Liên hệ quản trị để được cấp quyền quản lý nghỉ việc.');
  };

  const focusReadiness = () => {
    if (tab !== 'overview') {
      setTab('overview');
      setTimeout(() => readinessRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
    } else {
      readinessRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <PageContainer
      compact
      title={master.fullName}
      subtitle={`${master.employeeCode}${master.hireDate ? ` · Vào làm ${formatDate(master.hireDate)}` : ''}${tenure ? ` · Thâm niên ${tenure}` : ''}`}
      breadcrumbs={[{ label: 'Nhân sự', href: '/hrm' }, { label: 'Danh sách nhân sự', href: '/hrm/employees' }, { label: master.fullName }]}
      actions={
        <Button asChild size="sm" variant="outline">
          <Link
            to="/hrm/employees"
            onClick={(e) => { if (window.history.length > 1) { e.preventDefault(); navigate(-1); } }}
          >
            ← Danh sách
          </Link>
        </Button>
      }
    >
      <div className="space-y-2 short:space-y-1.5">
        {/* 1. Hero Banner 360° */}
        <Employee360Hero
          master={master}
          tenure={tenure}
          legal={legal}
          account={account}
          readiness={readiness}
          pendingActionCount={pendingActionCount}
          resigned={resigned}
          onRecordChange={(sa) => openRecord(sa)}
          onSelectTab={setTab}
          onAlertClick={onAlert}
          onTerminate={openTerminate}
          onFocusReadiness={focusReadiness}
        />

        {/* 2. Dải 4 thẻ chỉ số sống 360° */}
        <Employee360KpiStrip
          master={master}
          tenure={tenure}
          legal={legal}
          account={account}
          timeline={timeline}
          resigned={resigned}
          onSelectTab={setTab}
          onRecordChange={(sa) => openRecord(sa)}
        />

        {/* 3. Thanh chuyển góc nhìn 360° & chuyên sâu */}
        <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <Tabs tabs={tabs} activeTab={tab} onChange={setTab} showDropdown={false} size="sm" />
        </div>

        {/* 4. Nội dung theo tab */}
        <div>
          {tab === 'overview' && (
            <EmployeeOverview360
              master={master}
              profile={profile}
              profileLoading={profileLoading}
              legal={legal}
              legalLoading={legalLoading}
              timeline={timeline}
              timelineLoading={timelineLoading}
              readiness={readiness}
              resigned={resigned}
              onSelectTab={setTab}
              onRecordChange={(sa) => openRecord(sa)}
              readinessRef={readinessRef}
            />
          )}

          {tab === 'background' && <BackgroundTab employeeId={employeeId} />}

          {tab === 'legal' && canViewLegal && (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <LegalTab employeeId={employeeId} onRecordChange={resigned ? undefined : (sa) => openRecord(sa)} />
            </div>
          )}

          {tab === 'work' && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              <CurrentWorkCard master={master} onRecordChange={resigned ? undefined : () => openRecord()} />
              <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs xl:col-span-2 dark:border-slate-800 dark:bg-slate-900">
                <EmployeeTimeline
                  employeeId={employeeId}
                  onRecordChange={resigned ? undefined : () => openRecord()}
                  onCorrect={(item) => openRecord(undefined, item)}
                />
              </div>
            </div>
          )}

          {tab === 'rewards' && (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <EmptyState
                icon={<Award className="h-6 w-6" />}
                title="Chưa có khen thưởng hoặc kỷ luật"
                description="Các quyết định khen thưởng cá nhân/tập thể và hồ sơ kỷ luật của nhân sự sẽ được lưu trữ và theo dõi thời hiệu tại đây."
              />
            </div>
          )}
        </div>
      </div>

      <RecordChangeDrawer
        isOpen={recordOpen}
        onClose={() => { setRecordOpen(false); setCorrection(null); setRecordAction(undefined); }}
        employeeId={employeeId}
        correction={correction}
        initialSystemAction={recordAction}
        onTerminate={openTerminate}
      />
      <TerminateEmploymentModal
        key={terminateOpen ? 'open' : 'closed'}
        isOpen={terminateOpen}
        onClose={() => setTerminateOpen(false)}
        employeeId={employeeId}
        employmentId={master.currentEmploymentId}
        fullName={master.fullName}
      />
    </PageContainer>
  );
};

/** Công việc hiện tại — chỉ xem; đổi qua "Ghi nhận thay đổi" để có quá trình công tác, quyết định, duyệt (mục 9.2). */
const CurrentWorkCard: React.FC<{ master: EmployeeMaster360; onRecordChange?: () => void }> = ({ master, onRecordChange }) => (
  <article className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
    <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-sky-400">
        <Briefcase className="h-4 w-4" />
      </span>
      Công việc hiện tại
    </h3>
    <div className="divide-y divide-slate-100 dark:divide-slate-800">
      <InfoLine label="Pháp nhân" value={master.legalEntityName} />
      <InfoLine label="Nơi làm việc" value={master.branchName || 'Trụ sở chính'} />
      <InfoLine label="Đơn vị" value={master.departmentName} />
      <InfoLine label="Vị trí" value={master.positionTitle} />
      <InfoLine label="Bậc" value={master.jobGrade} />
      <InfoLine
        label="Quản lý trực tiếp"
        value={
          master.directManagerFullName && master.reportingManagerEmployeeId ? (
            <EmployeeNameTag
              employeeId={master.reportingManagerEmployeeId}
              name={master.directManagerFullName}
              to={`/hrm/employees/${master.reportingManagerEmployeeId}`}
              nameClassName="font-medium"
            />
          ) : (
            master.directManagerFullName
          )
        }
      />
      <InfoLine label="Ngày vào làm" value={formatDate(master.hireDate)} />
      <EmployeeAccountInfo employeeId={master.id} fallbackUsername={master.username} />
    </div>
    {onRecordChange && (
      <Can permission="hrm.action.create">
        <div className="mt-3">
          {/* Rule 25 §6: câu hướng dẫn tĩnh → tooltip của nút */}
          <Button
            size="sm"
            variant="outline"
            className="w-full"
            onClick={onRecordChange}
            title="Đổi đơn vị, vị trí, bậc, quản lý hoặc lương qua Ghi nhận thay đổi để có lịch sử và quyết định"
          >
            Ghi nhận thay đổi
          </Button>
        </div>
      </Can>
    )}
  </article>
);

export default EmployeeProfilePage;
