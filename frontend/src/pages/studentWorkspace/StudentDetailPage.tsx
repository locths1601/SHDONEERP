import React, { useCallback, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { AlertCircle, ArrowLeft, ClipboardCheck, FileText, Contact, LayoutDashboard, RefreshCw, ShieldAlert, Users } from 'lucide-react';
import { useStudentApplications, useStudentDetail } from '../../features/studentWorkspace/hooks/useStudents';
import { StudentOverviewTab, type Dossier360TabId } from '../../features/studentWorkspace/components/StudentOverviewTab';
import { StudentIdentificationsTab } from '../../features/studentWorkspace/components/StudentIdentificationsTab';
import {
  ADMISSION_APPLICATION_PERMS,
  StudentApplicationsTab,
} from '../../features/studentWorkspace/components/StudentApplicationsTab';
import { StudentRelationshipsTab } from '../../features/studentWorkspace/components/StudentRelationshipsTab';
import { ApplicationDetailModal } from '../../features/studentWorkspace/components/ApplicationDetailModal';
import { Student360Header } from '../../features/studentWorkspace/components/dossier360/Student360Header';
import { DossierReadinessPanel } from '../../features/studentWorkspace/components/dossier360/DossierReadinessPanel';
import {
  buildDossierInsights,
  type DossierQuickAction,
} from '../../features/studentWorkspace/utils/dossierInsights';
import { PageContainer, Button, Tabs, TabItem, Skeleton } from '@/components/common';
import { asApiError } from '@/components/common/QueryState';
import { useAuthStore } from '@/stores/authStore';
import { useStudentChecklist } from '@/features/studentChecklist/hooks';
import { StudentChecklistPanel } from '@/features/studentChecklist/components/StudentChecklistPanel';

const TAB_IDS: Dossier360TabId[] = ['overview', 'checklist', 'applications', 'identifications', 'relationships'];
// PO-1: danh sách học viên duy nhất là /students; trang này là chi tiết hồ sơ 360° của một học viên.
const LIST_PATH = '/students';

type PendingAdd = 'addIdentification' | 'addRelationship' | 'createApplication' | null;

export const StudentDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [pendingAdd, setPendingAdd] = useState<PendingAdd>(null);

  // Route chỉ yêu cầu party.profile.view; tab hồ sơ du học gọi API admission.* → ẩn khi thiếu quyền (backend vẫn kiểm lại).
  const canViewApplications = useAuthStore((s) => s.hasPermission(ADMISSION_APPLICATION_PERMS.view));
  const canCreateApplication = useAuthStore((s) => s.hasPermission(ADMISSION_APPLICATION_PERMS.create));
  // PO-2: checklist theo mẫu thuộc học viên (API /students/{partyId}/checklist, quyền student.directory.*).
  const canViewChecklist = useAuthStore((s) => s.hasPermission('student.directory.view'));
  const canManageChecklist = useAuthStore((s) => s.hasPermission('student.directory.manage'));

  // Tab + hồ sơ đang mở lưu trên URL → F5, chia sẻ link, nút Back đều giữ đúng ngữ cảnh.
  const tabParam = searchParams.get('tab') as Dossier360TabId | null;
  const requestedTab: Dossier360TabId = tabParam && TAB_IDS.includes(tabParam) ? tabParam : 'overview';
  const activeTab: Dossier360TabId =
    (requestedTab === 'applications' && !canViewApplications) || (requestedTab === 'checklist' && !canViewChecklist)
      ? 'overview'
      : requestedTab;
  const openAppId = searchParams.get('app');

  const updateParams = useCallback(
    (patch: Record<string, string | null>, replace = false) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(patch).forEach(([k, v]) => (v === null ? next.delete(k) : next.set(k, v)));
          if (next.get('tab') === 'overview') next.delete('tab');
          return next;
        },
        { replace }
      );
    },
    [setSearchParams]
  );

  const setTab = useCallback((tab: Dossier360TabId) => updateParams({ tab }, true), [updateParams]);
  const openApplication = useCallback((appId: string) => updateParams({ app: appId }), [updateParams]);
  const closeApplication = useCallback(() => updateParams({ app: null }, true), [updateParams]);
  const clearPending = useCallback(() => setPendingAdd(null), []);

  const { data: student, isLoading, isError, error, refetch, isFetching } = useStudentDetail(id);
  const {
    data: applications,
    isLoading: isAppsLoading,
    refetch: refetchApps,
    isFetching: isAppsFetching,
  } = useStudentApplications(canViewApplications ? id : undefined);
  const { data: studentChecklist, refetch: refetchChecklist } = useStudentChecklist(canViewChecklist && id ? id : null);

  const insights = useMemo(() => {
    if (!student) return null;
    // undefined = chưa tải / không có quyền → bảng "Việc cần làm" dùng số cũ; null = học viên chưa áp checklist.
    const progress = !canViewChecklist || !studentChecklist ? undefined : studentChecklist.checklistId ? studentChecklist : null;
    return buildDossierInsights(student, applications, new Date(), progress);
  }, [student, applications, studentChecklist, canViewChecklist]);

  const handleAction = useCallback(
    (action: DossierQuickAction) => {
      const needsView = action === 'createApplication' || action === 'openApplications';
      if ((needsView && !canViewApplications) || (action === 'createApplication' && !canCreateApplication)) {
        toast.error('Bạn không có quyền thao tác hồ sơ du học.', {
          description: 'Liên hệ quản trị hệ thống nếu bạn cần được cấp quyền tuyển sinh (admission).',
        });
        return;
      }
      switch (action) {
        case 'addIdentification':
          setTab('identifications');
          setPendingAdd('addIdentification');
          break;
        case 'addRelationship':
          setTab('relationships');
          setPendingAdd('addRelationship');
          break;
        case 'createApplication':
          setTab('applications');
          setPendingAdd('createApplication');
          break;
        case 'openApplications':
          setTab('applications');
          break;
        case 'openChecklist':
          setTab('checklist');
          break;
        case 'openIdentifications':
          setTab('identifications');
          break;
      }
    },
    [setTab, canViewApplications, canCreateApplication]
  );

  // Quay lại danh sách giữ nguyên bộ lọc/trang (dùng history nếu đến từ trong app).
  const goBack = () => {
    if (location.key !== 'default') navigate(-1);
    else navigate(LIST_PATH);
  };

  const breadcrumbsBase = [
    { label: 'Trang chủ', href: '/' },
    { label: 'Danh sách học viên', href: LIST_PATH },
  ];

  if (isLoading) {
    return (
      <PageContainer title="Hồ sơ du học 360°" breadcrumbs={[...breadcrumbsBase, { label: 'Đang tải...' }]}>
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-32 w-full rounded-2xl" />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="space-y-3">
              <Skeleton className="h-10 w-full max-w-lg" />
              <Skeleton className="h-40 w-full rounded-xl" />
              <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                <Skeleton className="h-56 w-full rounded-xl" />
                <Skeleton className="h-56 w-full rounded-xl" />
              </div>
            </div>
            <Skeleton className="hidden h-96 w-full rounded-xl lg:block" />
          </div>
        </div>
      </PageContainer>
    );
  }

  if (isError || !student || !insights) {
    const apiError = asApiError(error);
    const status = apiError.status;
    return (
      <PageContainer title="Hồ sơ du học 360°" breadcrumbs={[...breadcrumbsBase, { label: 'Lỗi' }]}>
        <div className="rounded-2xl border border-border bg-card p-12 text-center">
          {status === 403 ? (
            <ShieldAlert className="mx-auto mb-3 h-12 w-12 text-amber-500" />
          ) : (
            <AlertCircle className="mx-auto mb-3 h-12 w-12 text-red-500" />
          )}
          <h3 className="mb-1 text-base font-semibold text-foreground">
            {status === 403
              ? 'Bạn không có quyền xem hồ sơ học viên này'
              : status === 404 || !isError
                ? 'Không tìm thấy hồ sơ học viên'
                : 'Không tải được hồ sơ học viên'}
          </h3>
          <p className="mx-auto mb-4 max-w-md text-sm text-muted-foreground">
            {status === 403
              ? 'Liên hệ quản trị hệ thống hoặc quản lý đơn vị nếu bạn cần được cấp quyền.'
              : apiError.message || 'Hồ sơ không tồn tại hoặc đã bị xóa.'}
          </p>
          <div className="flex justify-center gap-2">
            <Button variant="outline" onClick={() => navigate(LIST_PATH)} className="gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              Quay lại danh sách
            </Button>
            {status !== 403 && status !== 404 && (
              <Button onClick={() => refetch()} className="gap-1.5">
                <RefreshCw className="h-4 w-4" />
                Thử lại
              </Button>
            )}
          </div>
        </div>
      </PageContainer>
    );
  }

  const relCount = student.relationships.filter((r) => r.isActive !== false).length;
  const tabItems: TabItem[] = [
    { id: 'overview', label: 'Tổng quan', icon: <LayoutDashboard className="h-4 w-4" /> },
    ...(canViewChecklist
      ? [
          {
            id: 'checklist',
            label: 'Checklist hồ sơ',
            shortLabel: 'Checklist',
            icon: <ClipboardCheck className="h-4 w-4" />,
          },
        ]
      : []),
    ...(canViewApplications
      ? [
          {
            id: 'applications',
            label: 'Hồ sơ du học',
            shortLabel: 'Hồ sơ du học',
            icon: <FileText className="h-4 w-4" />,
            count: applications?.length,
          },
        ]
      : []),
    {
      id: 'identifications',
      label: 'Giấy tờ định danh',
      shortLabel: 'Giấy tờ',
      icon: <Contact className="h-4 w-4" />,
      count: student.identifications.length,
    },
    {
      id: 'relationships',
      label: 'Thân nhân & Bảo trợ',
      shortLabel: 'Thân nhân',
      icon: <Users className="h-4 w-4" />,
      count: relCount,
    },
  ];

  const refreshing = isFetching || isAppsFetching;

  return (
    <PageContainer
      compact
      title="Hồ sơ du học 360°"
      subtitle="Toàn cảnh nhân thân, giấy tờ, thân nhân và tiến trình hồ sơ du học của học viên"
      breadcrumbs={[...breadcrumbsBase, { label: student.fullName || student.code }]}
      actions={
        <div className="flex items-center gap-1.5 shrink-0">
          <Button variant="outline" size="sm" onClick={goBack} className="gap-1.5">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Quay lại danh sách</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              refetch();
              if (canViewApplications) refetchApps();
              if (canViewChecklist) refetchChecklist();
            }}
            disabled={refreshing}
            className="w-8 px-0"
            title="Làm mới dữ liệu"
            aria-label="Làm mới dữ liệu"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-blue-600' : ''}`} />
          </Button>
        </div>
      }
    >
      <div className="space-y-3 short:space-y-2">
        <Student360Header student={student} insights={insights} onAction={handleAction} />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
          {/* Cột phải: Việc cần làm (sticky trên desktop, lên đầu trên mobile) */}
          <aside className="min-w-0 lg:order-2 lg:sticky lg:top-4 lg:self-start lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
            <DossierReadinessPanel insights={insights} onAction={handleAction} isApplicationsLoading={isAppsLoading} />
          </aside>

          {/* Cột trái: tab nội dung */}
          <div className="min-w-0 space-y-3.5 lg:order-1">
            <Tabs tabs={tabItems} activeTab={activeTab} onChange={(t) => setTab(t as Dossier360TabId)} />

            <div role="tabpanel" aria-label={tabItems.find((t) => t.id === activeTab)?.label}>
              {activeTab === 'overview' && (
                <StudentOverviewTab
                  student={student}
                  applications={applications ?? []}
                  isApplicationsLoading={isAppsLoading}
                  onNavigate={setTab}
                  onOpenApplication={openApplication}
                  onAction={handleAction}
                />
              )}
              {activeTab === 'checklist' && canViewChecklist && id && (
                <StudentChecklistPanel partyId={id} canManage={canManageChecklist} />
              )}
              {activeTab === 'applications' && canViewApplications && (
                <StudentApplicationsTab
                  student={student}
                  onOpenApplication={openApplication}
                  autoOpenCreate={pendingAdd === 'createApplication'}
                  onAutoOpenHandled={clearPending}
                />
              )}
              {activeTab === 'identifications' && (
                <StudentIdentificationsTab
                  student={student}
                  autoOpenAdd={pendingAdd === 'addIdentification'}
                  onAutoOpenHandled={clearPending}
                />
              )}
              {activeTab === 'relationships' && (
                <StudentRelationshipsTab
                  student={student}
                  autoOpenAdd={pendingAdd === 'addRelationship'}
                  onAutoOpenHandled={clearPending}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {openAppId && <ApplicationDetailModal applicationId={openAppId} onClose={closeApplication} />}
    </PageContainer>
  );
};
