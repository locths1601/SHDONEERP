import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';

import { MainLayout } from './components/layout/MainLayout';
import { RequireAuth } from './components/common/AuthGuards';
import { LoginPage } from './pages/LoginPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { SsoCallbackPage } from './pages/SsoCallbackPage';
import { MyAccountPage } from './pages/MyAccountPage';
import { ComingSoonPage } from './pages/ComingSoonPage';
import { UserAccountsPage } from './features/identity/accounts/UserAccountsPage';
import { AccessMatrixPage } from './features/identity/access-matrix/AccessMatrixPage';
import { DashboardPage } from './pages/DashboardPage';
import { LegalEntitiesPage } from './pages/organization/LegalEntitiesPage';
import { BusinessUnitsPage } from './pages/organization/BusinessUnitsPage';
import { BranchesPage } from './pages/organization/BranchesPage';
import { OrgUnitsPage } from './pages/organization/OrgUnitsPage';
import { PartiesPage } from './pages/party360/PartiesPage';
import { StudentDirectoryPage } from './pages/studentDirectory/StudentDirectoryPage';
import { StudentDetailPage } from './pages/studentWorkspace/StudentDetailPage';
import { UserGroupsPage } from './pages/admin/UserGroupsPage';
import { AuditLogsPage } from './pages/admin/AuditLogsPage';
import { EmailQueuePage } from './features/system-email';
import { ModuleRegistryPage } from './pages/admin/ModuleRegistryPage';
import { MasterDataCatalogListPage } from './features/system-reference-data';
import { GeographyAdminPage } from './features/system-geography';
import { EmployeesPage } from './pages/hrm/EmployeesPage';
import { WorkHistoryPage } from './pages/hrm/WorkHistoryPage';
import { ContractsPage } from './pages/hrm/ContractsPage';
import { CompensationPage } from './pages/hrm/CompensationPage';
import { AsOfDatePage } from './pages/hrm/AsOfDatePage';
import { LifecycleEventsPage } from './pages/hrm/LifecycleEventsPage';
import { EmployeeCodeRulesPage, GradeScalesPage, HrmSetupPage, OrgUnitPositionsPage } from './features/hrm-setup';
import { DecisionTypesPage } from './features/hrm-actions';
import { TA_ROUTES } from './features/ta';
import {
  ApprovalChainSetupPage, ApprovalInboxPage, ExitInterviewListPage, ExitInterviewReportPage, ExitInterviewSetupPage, MyExitInterviewPage, MyOffboardingPage, OffboardingListPage,
} from './features/hrm-offboarding';
import { HrmTodayPage } from './features/hrm-legal';
import { EmployeeProfilePage } from './features/hrm-profile';
import { DuplicateRulesPage } from './features/party-duplicates';
import { Forbidden403Page, NotFound404Page } from './pages/ErrorPages';
import { ChecklistTemplateListPage } from './features/studentChecklist/pages/ChecklistTemplateListPage';
import { ChecklistItemFilePage } from './features/studentChecklist/pages/ChecklistItemFilePage';
import { StudentInvoiceListPage } from './features/studentFinance/pages/StudentInvoiceListPage';
import { MyDayPage } from './features/workTasks/pages/MyDayPage';
import { TaskListPage } from './features/workTasks/pages/TaskListPage';
import { RecurrenceListPage } from './features/workTasks/pages/RecurrenceListPage';
import { WorkloadPage } from './features/workTasks/pages/WorkloadPage';
import { TaskReportPage } from './features/workTasks/pages/TaskReportPage';
import { ReviewRulePage } from './features/workTasks/pages/ReviewRulePage';
import { AssetClearancesPage, AssetRequestsPage, AssetsPage, MyAssetsPage } from './features/assets';
import { CalendarPage, EOfficeOverviewPage, EOfficeSettingsPage, IncomingDocumentsPage, NewsfeedPage, OutgoingDocumentsPage, NewsfeedReviewPage, StationeryPage } from './features/eoffice';
import { RequireAuth as RequireAnyPermission } from './components/common/RequireAuth';
import { CrmChecklistTemplateListPage, CrmSlaPage, LeadDetailPage, LeadListPage, OpportunityDetailPage, OpportunityWorkspacePage, PipelineDesignerPage, PipelineListPage, ProgramAdminPage } from './features/crm';
import { CrmTourProvider } from './features/crm/onboarding';
import { PrivacyConsentAdminPage } from './features/privacy';
import { NotificationEventsAdminPage, NotificationInboxPage, NotificationPreferencesPage } from './features/notifications';
import { BusinessCalendarsPage } from './features/calendars';
import { CommInboxPage, CommMessagesPage, CommTemplatesPage, UnsubscribePage } from './features/comm';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 1000 * 30, // 30 seconds
    },
  },
});

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          {/* Public routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/change-password" element={<ChangePasswordPage />} />
          <Route path="/login/sso-callback" element={<SsoCallbackPage />} />
          <Route path="/403" element={<Forbidden403Page />} />
          {/* CRM Phase B — B5: Hủy đăng ký một chạm (SCR-PUB-01) — công khai, ngoài khung ứng dụng, không cần đăng nhập */}
          <Route path="/p/unsubscribe/:token" element={<UnsubscribePage />} />

          {/* Trang xem tệp toàn màn hình, mở ở tab mới — ngoài khung menu ứng dụng */}
          <Route
            path="/files/checklist-item/:itemId"
            element={
              <RequireAuth permission="student.directory.view">
                <ChecklistItemFilePage />
              </RequireAuth>
            }
          />

          {/* Authenticated ERP routes */}
          <Route
            path="/"
            element={
              <RequireAuth>
                <CrmTourProvider>
                  <MainLayout />
                </CrmTourProvider>
              </RequireAuth>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="account" element={<MyAccountPage />} />
            <Route
              path="organization/legal-entities"
              element={
                <RequireAuth permission="org.legal_entity.view">
                  <LegalEntitiesPage />
                </RequireAuth>
              }
            />
            <Route
              path="organization/branches"
              element={
                <RequireAuth permission="org.branch.view">
                  <BranchesPage />
                </RequireAuth>
              }
            />
            <Route
              path="organization/business-units"
              element={
                <RequireAuth permission="org.business_unit.view">
                  <BusinessUnitsPage />
                </RequireAuth>
              }
            />
            <Route
              path="organization/units"
              element={
                <RequireAuth permission="org.unit.view">
                  <OrgUnitsPage />
                </RequireAuth>
              }
            />
            <Route
              path="party-360"
              element={
                <RequireAuth permission="party.profile.view">
                  <PartiesPage />
                </RequireAuth>
              }
            />
            {/* HRM: Quản trị Hồ sơ Nhân sự 360 & Vòng đời Lao động */}
            {/* HRM-EMP-001 E3: trang chủ HRM = Việc cần làm hôm nay */}
            <Route
              path="hrm"
              element={
                <RequireAuth permission="hrm.employee.view">
                  <HrmTodayPage />
                </RequireAuth>
              }
            />
            <Route
              path="hrm/employees"
              element={
                <RequireAuth permission="hrm.employee.view">
                  <EmployeesPage />
                </RequireAuth>
              }
            />
            <Route
              path="hrm/work-history"
              element={
                <RequireAuth permission="hrm.employee.view">
                  <WorkHistoryPage />
                </RequireAuth>
              }
            />
            {/* HRM-EMP-001 E4: trang hồ sơ thay drawer 360° */}
            <Route
              path="hrm/employees/:employeeId"
              element={
                <RequireAuth permission="hrm.employee.view">
                  <EmployeeProfilePage />
                </RequireAuth>
              }
            />
            <Route
              path="hrm/contracts"
              element={
                <RequireAuth permission="hrm.contract.view">
                  <ContractsPage />
                </RequireAuth>
              }
            />
            <Route
              path="hrm/compensation"
              element={
                <RequireAuth permission="hrm.compensation.view">
                  <CompensationPage />
                </RequireAuth>
              }
            />
            <Route
              path="hrm/as-of-date"
              element={
                <RequireAuth permission="hrm.employee.view">
                  <AsOfDatePage />
                </RequireAuth>
              }
            />
            <Route
              path="hrm/events"
              element={
                <RequireAuth permission="hrm.employment.view">
                  <LifecycleEventsPage />
                </RequireAuth>
              }
            />
            {/* HRM-SETUP-001 / S1: Thiết lập danh mục nhân sự */}
            <Route
              path="hrm/setup"
              element={
                <RequireAuth permission="hrm.setup_catalog.view">
                  <HrmSetupPage />
                </RequireAuth>
              }
            />
            {/* HRM E5: Nghỉ việc — tự phục vụ, chờ tôi duyệt (mọi người dùng), thiết lập quy trình duyệt */}
            <Route
              path="me/offboarding"
              element={
                <RequireAuth>
                  <MyOffboardingPage />
                </RequireAuth>
              }
            />
            <Route
              path="me/exit-interviews"
              element={
                <RequireAuth>
                  <MyExitInterviewPage />
                </RequireAuth>
              }
            />
            {/* Của tôi — chức năng đã có trong kế hoạch, chưa xây: trang giữ chỗ "Sắp ra mắt" (thay bằng màn thật khi có) */}
            <Route
              path="me/compensation"
              element={
                <RequireAuth>
                  <ComingSoonPage title="Thu nhập của tôi" section="Lương & phúc lợi" />
                </RequireAuth>
              }
            />
            <Route
              path="me/career"
              element={
                <RequireAuth>
                  <ComingSoonPage title="Lộ trình của tôi" section="Lộ trình thăng tiến" />
                </RequireAuth>
              }
            />
            <Route
              path="approvals"
              element={
                <RequireAuth>
                  <ApprovalInboxPage />
                </RequireAuth>
              }
            />
            <Route
              path="hrm/offboarding"
              element={
                <RequireAuth permission="hrm.offboarding.view">
                  <OffboardingListPage />
                </RequireAuth>
              }
            />
            {/* HRM E5.3: Phỏng vấn nghỉ việc */}
            <Route
              path="hrm/exit-interviews"
              element={
                <RequireAuth permission="hrm.exit_interview.view">
                  <ExitInterviewListPage />
                </RequireAuth>
              }
            />
            <Route
              path="hrm/exit-interviews/report"
              element={
                <RequireAuth permission="hrm.exit_interview.view">
                  <ExitInterviewReportPage />
                </RequireAuth>
              }
            />
            <Route
              path="hrm/setup/exit-interview"
              element={
                <RequireAuth permission="hrm.offboarding.config">
                  <ExitInterviewSetupPage />
                </RequireAuth>
              }
            />
            <Route
              path="hrm/setup/approval-chains"
              element={
                <RequireAuth permission="hrm.offboarding.config">
                  <ApprovalChainSetupPage />
                </RequireAuth>
              }
            />
            {/* HRM-EMP-001 E1: Công thức mã nhân viên */}
            <Route
              path="hrm/setup/employee-code"
              element={
                <RequireAuth permission="hrm.setup_catalog.view">
                  <EmployeeCodeRulesPage />
                </RequireAuth>
              }
            />
            {/* HRM-EMP-001 E2 / S4: loại quyết định, quyết định chờ duyệt */}
            <Route
              path="hrm/setup/decision-types"
              element={
                <RequireAnyPermission requireAnyPermission={['hrm.setup_catalog.view', 'hrm.setup.decision']}>
                  <DecisionTypesPage />
                </RequireAnyPermission>
              }
            />
            <Route
              path="hrm/actions/pending"
              element={
                <Navigate to="/approvals?tab=hr-actions" replace />
              }
            />
            {/* HRM-SETUP-001 S3: Chức vụ theo bộ phận, thang cấp bậc */}
            <Route
              path="hrm/setup/positions"
              element={
                <RequireAnyPermission requireAnyPermission={['hrm.setup_catalog.view', 'hrm.setup.position']}>
                  <OrgUnitPositionsPage />
                </RequireAnyPermission>
              }
            />
            <Route
              path="hrm/setup/grades"
              element={
                <RequireAnyPermission requireAnyPermission={['hrm.setup_catalog.view', 'hrm.setup.grade']}>
                  <GradeScalesPage />
                </RequireAnyPermission>
              }
            />
            {/* Chấm công (TA): tuyến do từng khu vực tự khai báo ở features/ta/<khu vực>/area.ts — thêm màn TA không sửa file này */}
            {TA_ROUTES.map(({ path, permission, page: Page }) => (
              <Route
                key={path}
                path={path}
                element={
                  <RequireAuth permission={permission ?? undefined}>
                    <Page />
                  </RequireAuth>
                }
              />
            ))}
            {/* HRM-EMP-001 E1: Quy tắc kiểm tra trùng hồ sơ người */}
            <Route
              path="admin/duplicate-rules"
              element={
                <RequireAuth permission="party.duplicate_rule.view">
                  <DuplicateRulesPage />
                </RequireAuth>
              }
            />
            {/* STUDENT-DIR-01: Danh bạ học viên (danh sách + nhập nhanh) */}
            <Route
              path="students"
              element={
                <RequireAuth permission="student.directory.view">
                  <StudentDirectoryPage />
                </RequireAuth>
              }
            />
            <Route
              path="students/:partyId"
              element={
                <RequireAuth permission="student.directory.view">
                  <StudentDirectoryPage />
                </RequireAuth>
              }
            />

            {/* PO-1 (06/12/2026): /students là danh sách học viên duy nhất; /student-dossier/:id là trang hồ sơ 360° đầy đủ. */}
            <Route path="student-dossier" element={<Navigate to="/students" replace />} />
            <Route
              path="student-dossier/:id"
              element={
                <RequireAuth permission="party.profile.view">
                  <StudentDetailPage />
                </RequireAuth>
              }
            />

            {/* Foundation Admin routes */}
            <Route
              path="admin/users"
              element={
                <RequireAuth permission="identity.user.view">
                  <UserAccountsPage />
                </RequireAuth>
              }
            />
            <Route
              path="admin/access-matrix"
              element={
                <RequireAuth permission="identity.permission.view">
                  <AccessMatrixPage />
                </RequireAuth>
              }
            />
            <Route
              path="admin/user-groups"
              element={
                <RequireAuth permission="identity.group.view">
                  <UserGroupsPage />
                </RequireAuth>
              }
            />
            <Route
              path="admin/email-queue"
              element={
                <RequireAuth permission="system.email.view">
                  <EmailQueuePage />
                </RequireAuth>
              }
            />
            <Route
              path="admin/audit-logs"
              element={
                <RequireAuth permission="identity.audit.view">
                  <AuditLogsPage />
                </RequireAuth>
              }
            />

            {/* System Module & Feature Registry (FND-04) */}
            <Route
              path="admin/registry"
              element={
                <RequireAuth permission="system.module.view">
                  <ModuleRegistryPage />
                </RequireAuth>
              }
            />
            <Route
              path="admin/modules"
              element={
                <RequireAuth permission="system.module.view">
                  <ModuleRegistryPage initialTab="modules" />
                </RequireAuth>
              }
            />
            <Route
              path="admin/features"
              element={
                <RequireAuth permission="system.feature.view">
                  <ModuleRegistryPage initialTab="features" />
                </RequireAuth>
              }
            />
            <Route
              path="admin/permission-mapping"
              element={
                <RequireAuth permission="system.permission_map.view">
                  <ModuleRegistryPage initialTab="mappings" />
                </RequireAuth>
              }
            />
            {/* Cấu hình checklist hồ sơ học viên (migration 0038) */}
            <Route
              path="student-checklist-templates"
              element={
                <RequireAuth permission="student.checklist_template.view">
                  <ChecklistTemplateListPage />
                </RequireAuth>
              }
            />
            {/* Invoice & thanh toán học phí trường (migration 0041) */}
            <Route
              path="student-invoices"
              element={
                <RequireAuth permission="student.invoice.view">
                  <StudentInvoiceListPage />
                </RequireAuth>
              }
            />
            <Route
              path="admin/reference-data"
              element={
                <RequireAuth permission="system.reference_data.view">
                  <MasterDataCatalogListPage />
                </RequireAuth>
              }
            />

            {/* FND-CAL / FND-NTF — CRM Phase B (B0/B1): lịch làm việc, trung tâm thông báo */}
            <Route path="admin/calendars" element={<BusinessCalendarsPage />} />
            <Route path="admin/notification-events" element={<RequireAuth permission="system.notification.manage"><NotificationEventsAdminPage /></RequireAuth>} />
            <Route path="notifications" element={<NotificationInboxPage />} />
            <Route path="notifications/preferences" element={<NotificationPreferencesPage />} />

            {/* TASK-01: Quản lý công việc */}
            <Route path="tasks/my-day" element={<RequireAuth permission="task.item.view"><MyDayPage /></RequireAuth>} />
            <Route path="tasks" element={<RequireAuth permission="task.item.view"><TaskListPage /></RequireAuth>} />
            <Route path="tasks/recurrences" element={<RequireAuth permission="task.item.view"><RecurrenceListPage /></RequireAuth>} />
            <Route path="tasks/workload" element={<RequireAuth permission="task.report.view"><WorkloadPage /></RequireAuth>} />
            <Route path="tasks/reports" element={<RequireAuth permission="task.report.view"><TaskReportPage /></RequireAuth>} />
            <Route path="tasks/review-rules" element={<RequireAuth permission="task.config.manage"><ReviewRulePage /></RequireAuth>} />

            {/* CRM Phase A — A1: Lead & Chương trình / kỳ nhập học */}
            <Route path="crm/leads" element={<RequireAnyPermission requireAnyPermission={['crm.lead.view', 'crm.lead.own']}><LeadListPage /></RequireAnyPermission>} />
            <Route path="crm/leads/sla" element={<RequireAuth permission="crm.sla.view"><CrmSlaPage /></RequireAuth>} />
            <Route path="crm/leads/:id" element={<RequireAnyPermission requireAnyPermission={['crm.lead.view', 'crm.lead.own']}><LeadDetailPage /></RequireAnyPermission>} />
            <Route path="crm/admin/programs" element={<RequireAuth permission="crm.program.view"><ProgramAdminPage /></RequireAuth>} />
            {/* CRM Phase A — A2: Pipeline (SCR-CRM-06/07) */}
            <Route path="crm/admin/pipelines" element={<RequireAuth permission="crm.pipeline.view"><PipelineListPage /></RequireAuth>} />
            <Route path="crm/admin/pipelines/:pipelineId/versions/:versionId" element={<RequireAuth permission="crm.pipeline.view"><PipelineDesignerPage /></RequireAuth>} />
            {/* CRM Phase A — A3: Cơ hội & stage gating (SCR-CRM-09/09P), mẫu checklist (SCR-CRM-12) */}
            {/* CRM Phase A — A4: Views cấu hình — Kanban / List cơ hội + saved views (FEAT-26) */}
            <Route path="crm/opportunities" element={<RequireAnyPermission requireAnyPermission={['crm.opportunity.view', 'crm.lead.own']}><OpportunityWorkspacePage /></RequireAnyPermission>} />
            <Route path="crm/opportunities/:id" element={<RequireAnyPermission requireAnyPermission={['crm.opportunity.view', 'crm.lead.own']}><OpportunityDetailPage /></RequireAnyPermission>} />
            <Route path="crm/admin/checklist-templates" element={<RequireAuth permission="crm.pipeline.view"><CrmChecklistTemplateListPage /></RequireAuth>} />
            {/* CRM Phase A — A5: Đồng ý & quyền riêng tư (SCR-CRM-11) */}
            <Route path="crm/admin/consent" element={<RequireAnyPermission requireAnyPermission={['privacy.consent.admin', 'crm.consent.view']}><PrivacyConsentAdminPage /></RequireAnyPermission>} />
            {/* CRM Phase B — B4: Mẫu tin & thương hiệu (SCR-CRM-14, FEAT-18) */}
            <Route path="comm/templates" element={<RequireAnyPermission requireAnyPermission={['comm.template.manage', 'comm.brand.manage']}><CommTemplatesPage /></RequireAnyPermission>} />
            {/* CRM Phase B — B5: Communication Hub — nhật ký gửi (SCR-CRM-16), hộp thư khách hàng (SCR-CRM-15) */}
            <Route path="comm/messages" element={<RequireAuth permission="comm.log.view"><CommMessagesPage /></RequireAuth>} />
            <Route path="comm/inbox" element={<RequireAuth permission="comm.inbox.view"><CommInboxPage /></RequireAuth>} />

            {/* AST-01: Quản lý Tài sản & Cấp phát */}
            <Route path="my-assets" element={<MyAssetsPage />} />
            <Route path="assets" element={<RequireAuth permission="asset.item.view"><AssetsPage /></RequireAuth>} />
            <Route path="assets/requests" element={<RequireAuth permission="asset.request.view"><AssetRequestsPage /></RequireAuth>} />
            <Route path="assets/clearances" element={<RequireAuth permission="asset.clearance.manage"><AssetClearancesPage /></RequireAuth>} />

            {/* EO-01: Văn phòng số — Thiết lập chung */}
            <Route
              path="eoffice/overview"
              element={<RequireAnyPermission requireAnyPermission={['eoffice.meeting.view', 'eoffice.newsfeed_post.view', 'eoffice.stationery_request.view']}><EOfficeOverviewPage /></RequireAnyPermission>}
            />
            <Route path="eoffice/settings" element={<RequireAuth permission="eoffice.setting.manage"><EOfficeSettingsPage /></RequireAuth>} />
            {/* EO-19..25: Bảng tin */}
            <Route path="eoffice/newsfeed" element={<RequireAuth permission="eoffice.newsfeed_post.view"><NewsfeedPage /></RequireAuth>} />
            <Route path="eoffice/calendar" element={<RequireAuth permission="eoffice.meeting.view"><CalendarPage /></RequireAuth>} />
            {/* EO-13, EO-14: Hành chính — văn phòng phẩm */}
            <Route path="eoffice/stationery" element={<RequireAuth permission="eoffice.stationery_request.view"><StationeryPage /></RequireAuth>} />
            <Route path="eoffice/incoming" element={<RequireAnyPermission requireAnyPermission={['eoffice.incoming_doc.view', 'eoffice.incoming_doc.create', 'eoffice.incoming_doc.edit']}><IncomingDocumentsPage /></RequireAnyPermission>} />
            <Route path="eoffice/outgoing" element={<RequireAnyPermission requireAnyPermission={['eoffice.outgoing_doc.view', 'eoffice.outgoing_doc.create', 'eoffice.outgoing_doc.edit', 'eoffice.outgoing_doc.approve', 'eoffice.outgoing_doc.manage']}><OutgoingDocumentsPage /></RequireAnyPermission>} />
            <Route
              path="eoffice/newsfeed/review"
              element={<RequireAnyPermission requireAnyPermission={['eoffice.newsfeed_post.approve', 'eoffice.newsfeed_post.manage']}><NewsfeedReviewPage /></RequireAnyPermission>}
            />

            {/* SYS-REF-03: Địa lý phân cấp và lịch sử địa giới */}
            <Route
              path="admin/geography"
              element={
                <RequireAuth permission="system.geography.view">
                  <GeographyAdminPage />
                </RequireAuth>
              }
            />

            {/* Redirect legacy or shortcuts */}
            <Route path="organization" element={<Navigate to="/organization/legal-entities" replace />} />
            <Route path="admin" element={<Navigate to="/admin/user-groups" replace />} />
          </Route>

          {/* 404 fallback */}
          <Route path="*" element={<NotFound404Page />} />
        </Routes>
      </BrowserRouter>
      <Toaster position="top-right" richColors />
    </QueryClientProvider>
  );
};
export default App;
