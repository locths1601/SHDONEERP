using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Audit.Interfaces;
using ShdOneErp.Application.Modules.Identity.Interfaces;
using ShdOneErp.Application.Modules.Identity.Services;
using ShdOneErp.Application.Modules.HrmSetup.Interfaces;
using ShdOneErp.Application.Modules.HrmSetup.Services;
using ShdOneErp.Application.Modules.Organization.Interfaces;
using ShdOneErp.Application.Modules.Organization.Services;
using ShdOneErp.Application.Modules.Party360.Interfaces;
using ShdOneErp.Application.Modules.Party360.Services;
using ShdOneErp.Application.Modules.SystemReferenceData.Interfaces;
using ShdOneErp.Application.Modules.SystemReferenceData.Services;
using ShdOneErp.Infrastructure.Authentication;
using ShdOneErp.Infrastructure.Extensions;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Infrastructure.Services;
using ShdOneErp.Infrastructure.Services.StudentDirectory;

namespace ShdOneErp.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("DefaultConnection")
            ?? "Server=localhost;Database=ShdOneErpDb;User Id=sa;Password=YourStrong@Passw0rd!;TrustServerCertificate=True;";

        // 1. Caching & Interceptors
        services.AddMemoryCache();
        services.AddScoped<AuditSaveChangesInterceptor>();

        // 2. Entity Framework Core DbContext (Write-side with Auto Audit & Outbox Interceptor)
        services.AddDbContext<ShdOneErpDbContext>((sp, options) =>
        {
            options.UseSqlServer(connectionString, sqlOptions =>
            {
                sqlOptions.MigrationsAssembly(typeof(ShdOneErpDbContext).Assembly.FullName);
                sqlOptions.EnableRetryOnFailure(maxRetryCount: 3, maxRetryDelay: TimeSpan.FromSeconds(5), errorNumbersToAdd: null);
            });
            options.AddInterceptors(sp.GetRequiredService<AuditSaveChangesInterceptor>());
        });

        services.AddScoped<IShdOneErpDbContext>(provider => provider.GetRequiredService<ShdOneErpDbContext>());

        // 3. Stored Procedure Executor (Read-side)
        services.AddScoped<ISpExecutor, SpExecutor>();

        // 4. Security & Direct GBAC Authorization Services
        services.AddHttpContextAccessor();
        services.AddScoped<ICurrentUser, CurrentUser>();
        services.AddSingleton<IPasswordHasher, PasswordHasher>();
        services.AddSingleton<ITokenService, TokenService>();
        services.AddScoped<PermissionResolver>();
        services.AddScoped<UserSessionValidator>();
        services.AddScoped<IPermissionResolver>(sp => sp.GetRequiredService<PermissionResolver>());
        services.AddScoped<IPermissionCacheInvalidator>(sp => sp.GetRequiredService<PermissionResolver>());
        services.AddScoped<IScopeResolver, ScopeResolver>();
        services.AddScoped<IAuthService, AuthService>();
        // Đợt 3 SSO (thiết kế §5.6): ClientSecret lấy từ user-secrets / biến môi trường
        services.Configure<ShdOneErp.Infrastructure.Authentication.Sso.SsoOptions>(configuration.GetSection(ShdOneErp.Infrastructure.Authentication.Sso.SsoOptions.SectionName));
        services.AddHttpClient(ShdOneErp.Infrastructure.Authentication.Sso.OidcProviderClient.HttpClientName, c => c.Timeout = TimeSpan.FromSeconds(15));
        services.AddSingleton<ShdOneErp.Application.Modules.Identity.Sso.IOidcProviderClient, ShdOneErp.Infrastructure.Authentication.Sso.OidcProviderClient>();
        services.AddScoped<ShdOneErp.Application.Modules.Identity.Sso.ISsoAccountMatcher, ShdOneErp.Application.Modules.Identity.Sso.SsoAccountMatcher>();
        services.AddScoped<ShdOneErp.Application.Modules.Identity.Sso.ISsoService, ShdOneErp.Infrastructure.Authentication.Sso.SsoService>();
        services.AddScoped<IUserGroupWriteService, UserGroupWriteService>();
        services.AddScoped<IUserGroupReadService, UserGroupReadService>();
        // Quản trị tài khoản (2026-11-27)
        services.AddScoped<ShdOneErp.Application.Modules.Identity.Accounts.IIdentityAdminGuard, ShdOneErp.Application.Modules.Identity.Accounts.IdentityAdminGuard>();
        services.AddScoped<ShdOneErp.Application.Modules.Identity.Accounts.IUserAccountLockService, ShdOneErp.Application.Modules.Identity.Accounts.UserAccountLockService>();
        services.AddScoped<ShdOneErp.Application.Modules.Identity.Accounts.IUserAccountWriteService, ShdOneErp.Application.Modules.Identity.Accounts.UserAccountWriteService>();
        services.AddScoped<ShdOneErp.Application.Modules.Identity.Accounts.IUserAccountReadService, UserAccountReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Accounts.IEmployeeAccountLinkService, ShdOneErp.Application.Modules.Hrm.Accounts.EmployeeAccountLinkService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Accounts.IEmployeeAccountService, ShdOneErp.Application.Modules.Hrm.Accounts.EmployeeAccountService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Accounts.IEmployeeContactCardService, EmployeeContactCardReadService>();
        // Ma trận phân quyền (đợt 2)
        services.AddScoped<ShdOneErp.Application.Modules.Identity.AccessMatrix.IAccessMatrixReadService, AccessMatrixReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Identity.AccessMatrix.IAccessMatrixWriteService, ShdOneErp.Application.Modules.Identity.AccessMatrix.AccessMatrixWriteService>();

        // 5. Organization Module Services
        services.AddScoped<ILegalEntityWriteService, LegalEntityWriteService>();
        services.AddScoped<ILegalEntityReadService, LegalEntityReadService>();
        services.AddScoped<IBusinessUnitWriteService, BusinessUnitWriteService>();
        services.AddScoped<IBusinessUnitReadService, BusinessUnitReadService>();
        services.AddScoped<IBranchWriteService, BranchWriteService>();
        services.AddScoped<IBranchReadService, BranchReadService>();
        services.AddScoped<IOrgUnitWriteService, OrgUnitWriteService>();
        services.AddScoped<IOrgUnitReadService, OrgUnitReadService>();

        // HRM Setup Catalogs (S1)
        services.AddScoped<IHrmSetupWriteService, HrmSetupWriteService>();
        services.AddScoped<IHrmSetupReadService, HrmSetupReadService>();

        // Chấm công & Nghỉ phép: mỗi khu vực TA tự đăng ký qua ITaAreaRegistration (Extensions/Ta*Registration.cs)
        services.AddTaModule(configuration);

        // Văn phòng số: mỗi lane tự đăng ký qua IEOfficeAreaRegistration (Extensions/EOffice*.cs)
        services.AddEOfficeModule(configuration);
        services.AddScoped<IHrmOrgStructureReadService, HrmOrgStructureReadService>();
        services.AddScoped<IHrmOrgStructureWriteService, ShdOneErp.Application.Modules.HrmSetup.Services.HrmOrgStructureWriteService>();
        services.AddScoped<IAssignmentCatalogResolver, ShdOneErp.Application.Modules.HrmSetup.Services.AssignmentCatalogResolver>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Actions.IHrActionReadService, HrActionReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Actions.IHrActionService, ShdOneErp.Application.Modules.Hrm.Actions.HrActionService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Actions.IHrActionBulkService, ShdOneErp.Application.Modules.Hrm.Actions.HrActionBulkService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Actions.IHrActionBatchDraftService, ShdOneErp.Application.Modules.Hrm.Actions.HrActionBatchDraftService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Legal.IHrmLegalReadService, HrmLegalReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Legal.IHrmLegalService, ShdOneErp.Application.Modules.Hrm.Legal.HrmLegalService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Profile.IHrmProfileReadService, HrmProfileReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Profile.IHrmProfileService, ShdOneErp.Application.Modules.Hrm.Profile.HrmProfileService>();

        // HRM-EMP-001 E1: kiểm tra trùng hồ sơ người + công thức mã nhân viên
        services.AddScoped<ShdOneErp.Application.Modules.Party360.Duplicates.IPartyDuplicateCandidateFinder, PartyDuplicateCandidateFinder>();
        services.AddScoped<ShdOneErp.Application.Modules.Party360.Duplicates.IPartyDuplicateService, ShdOneErp.Application.Modules.Party360.Duplicates.PartyDuplicateService>();
        services.AddScoped<ShdOneErp.Application.Modules.Party360.Duplicates.IPartyDuplicateRuleService, ShdOneErp.Application.Modules.Party360.Duplicates.PartyDuplicateRuleService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Services.IEmployeeCodeService, ShdOneErp.Application.Modules.Hrm.Services.EmployeeCodeService>();

        // 6. Party 360 Module Services
        services.AddScoped<IPartyWriteService, PartyWriteService>();
        services.AddScoped<IPartyReadService, PartyReadService>();

        // 7. Admission & Visa Module Services
        services.AddScoped<ShdOneErp.Application.Modules.AdmissionVisa.Interfaces.IStudentApplicationWriteService, ShdOneErp.Application.Modules.AdmissionVisa.Services.StudentApplicationWriteService>();
        services.AddScoped<ShdOneErp.Application.Modules.AdmissionVisa.Interfaces.IStudentApplicationReadService, ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices.StudentApplicationReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.AdmissionVisa.Interfaces.IChecklistWriteService, ShdOneErp.Application.Modules.AdmissionVisa.Services.ChecklistWriteService>();
        services.AddScoped<ShdOneErp.Application.Modules.AdmissionVisa.Interfaces.IChecklistReadService, ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices.ChecklistReadService>();
        // PO-3 (06/12/2026): hồ sơ visa
        services.AddScoped<ShdOneErp.Application.Modules.AdmissionVisa.Interfaces.IVisaCaseWriteService, ShdOneErp.Application.Modules.AdmissionVisa.Services.VisaCaseWriteService>();
        services.AddScoped<ShdOneErp.Application.Modules.AdmissionVisa.Interfaces.IVisaCaseReadService, ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices.VisaCaseReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.StudentDirectory.Interfaces.IStudentVisaOutcomeSync, ShdOneErp.Application.Modules.StudentDirectory.Services.StudentVisaOutcomeSync>();

        // 8. Document Storage Service
        services.AddScoped<IDocumentStorageService, ShdOneErp.Infrastructure.Services.DocumentStorage.LocalFileSystemDocumentStorageService>();

        // 9. Audit Log Platform Service
        services.AddScoped<IAuditLogReadService, AuditLogReadService>();

        // 10. Module & Feature Registry Platform
        services.AddModuleRegistryModule();

        // 11. Workflow Engine & Transactional Outbox Foundation
        services.AddWorkflowEngineServices();
        services.AddTransactionalOutboxPlatform();

        // 12. System Reference Data Module Services (SYS-REF-01 & SYS-REF-02)
        services.AddScoped<IMasterDataCatalogWriteService, MasterDataCatalogWriteService>();
        services.AddScoped<IMasterDataCatalogReadService, MasterDataCatalogReadService>();
        services.AddScoped<IMasterDataItemWriteService, MasterDataItemWriteService>();
        services.AddScoped<IMasterDataItemReadService, MasterDataItemReadService>();
        services.AddScoped<IMasterDataService, MasterDataService>();

        // 13. System Geography Module Services (SYS-REF-03)
        services.AddScoped<ShdOneErp.Application.Modules.SystemGeography.Interfaces.IGeographyWriteService, ShdOneErp.Application.Modules.SystemGeography.Services.GeographyWriteService>();
        services.AddScoped<ShdOneErp.Application.Modules.SystemGeography.Interfaces.IGeographyImportService, ShdOneErp.Application.Modules.SystemGeography.Services.GeographyImportService>();
        services.AddScoped<ShdOneErp.Application.Modules.SystemGeography.Interfaces.IGeographyReadService, GeographyReadService>();

        // 14. Student Directory Module Services (STUDENT-DIR-01)
        services.AddScoped<ShdOneErp.Application.Modules.StudentDirectory.Interfaces.IStudentDirectoryUploadOptions, StudentDirectoryUploadOptions>();
        services.AddScoped<ShdOneErp.Application.Modules.StudentDirectory.Interfaces.IStudentDirectoryWriteService, ShdOneErp.Application.Modules.StudentDirectory.Services.StudentDirectoryWriteService>();
        services.AddScoped<ShdOneErp.Application.Modules.StudentDirectory.Interfaces.IStudentDirectoryReadService, StudentDirectoryReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.StudentDirectory.Interfaces.IStudentChecklistReadService, StudentChecklistReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.StudentDirectory.Interfaces.IStudentChecklistWriteService, ShdOneErp.Application.Modules.StudentDirectory.Services.StudentChecklistWriteService>();
        services.AddScoped<ShdOneErp.Application.Modules.StudentDirectory.Interfaces.IStudentFinanceReadService, StudentFinanceReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.StudentDirectory.Interfaces.IStudentFinanceWriteService, ShdOneErp.Application.Modules.StudentDirectory.Services.StudentFinanceWriteService>();
        services.AddScoped<ShdOneErp.Application.Modules.StudentDirectory.Interfaces.IStudentDossierExportService, StudentDossierExportService>();
        services.AddScoped<ShdOneErp.Application.Modules.StudentDirectory.Interfaces.IStudentDirectoryTransferService, ShdOneErp.Application.Modules.StudentDirectory.Services.StudentDirectoryImportExportService>();

        // 15. HRM & Personnel Module Services (HRM-01)
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Interfaces.IEmployeeWriteService, ShdOneErp.Application.Modules.Hrm.Services.EmployeeWriteService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Services.IEmployeeAccessService, ShdOneErp.Application.Modules.Hrm.Services.EmployeeAccessService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Interfaces.IEmployeeReadService, ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices.EmployeeReadService>();

        // 16. Dynamic Forms Module Services (SYS-FORM-01 + 02 + 03)
        services.AddScoped<ShdOneErp.Application.Modules.SystemForms.Interfaces.ISystemFormReadService, ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices.SystemFormReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.SystemForms.Interfaces.ISystemFormService, ShdOneErp.Application.Modules.SystemForms.Services.SystemFormService>();
        services.AddScoped<ShdOneErp.Application.Modules.SystemForms.Interfaces.ISystemFormRuntimeService, ShdOneErp.Application.Modules.SystemForms.Services.SystemFormRuntimeService>();
        services.AddScoped<ShdOneErp.Application.Modules.SavedViews.ISavedViewService, ShdOneErp.Application.Modules.SavedViews.SavedViewService>();
        services.AddScoped<ShdOneErp.Application.Modules.SystemForms.Interfaces.ISystemFormCollectionService, ShdOneErp.Application.Modules.SystemForms.Services.SystemFormCollectionService>();

        // 17. Task Management Module (TASK-01)
        services.AddScoped<ShdOneErp.Application.Modules.WorkTasks.Interfaces.IWorkTaskReadService, WorkTaskReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.WorkTasks.Interfaces.IWorkTaskWriteService, ShdOneErp.Application.Modules.WorkTasks.Services.WorkTaskWriteService>();
        services.AddScoped<ShdOneErp.Application.Modules.WorkTasks.Interfaces.IWorkTaskRecurrenceService, ShdOneErp.Application.Modules.WorkTasks.Services.WorkTaskRecurrenceService>();
        services.AddScoped<ShdOneErp.Application.Modules.WorkTasks.Interfaces.IWorkTaskReviewRuleService, ShdOneErp.Application.Modules.WorkTasks.Services.WorkTaskReviewRuleService>();
        if (configuration.GetValue("WorkTasks:RecurrenceJobEnabled", true))
            services.AddHostedService<ShdOneErp.Infrastructure.Services.WorkTasks.WorkTaskRecurrenceHostedService>();

        // 18. CRM Phase A — A1 (chương trình/kỳ nhập học, lõi lead)
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmProgramService, ShdOneErp.Application.Modules.Crm.CrmProgramService>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmLeadService, ShdOneErp.Application.Modules.Crm.CrmLeadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmLeadReadService, CrmLeadReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmLeadCodeGenerator, SqlCrmLeadCodeGenerator>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmPipelineService, ShdOneErp.Application.Modules.Crm.CrmPipelineService>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmOpportunityService, ShdOneErp.Application.Modules.Crm.CrmOpportunityService>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmChecklistTemplateService, ShdOneErp.Application.Modules.Crm.CrmChecklistTemplateService>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmOpportunityCodeGenerator, SqlCrmOpportunityCodeGenerator>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmDuplicateService, ShdOneErp.Application.Modules.Crm.CrmDuplicateService>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmOpportunityReadService, CrmOpportunityReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmOpportunityViewService, ShdOneErp.Application.Modules.Crm.CrmOpportunityViewService>();
        // CRM Phase A — A5 (gia đình, đồng ý, chuyển phiên bản pipeline) + module PRIVACY (CR-PRV-01)
        services.AddScoped<ShdOneErp.Application.Modules.Privacy.IPrivacyConsentLedger, ShdOneErp.Application.Modules.Privacy.PrivacyConsentLedger>();
        services.AddScoped<ShdOneErp.Application.Modules.Privacy.IPrivacyAdminService, ShdOneErp.Application.Modules.Privacy.PrivacyAdminService>();
        services.AddScoped<ShdOneErp.Application.Modules.Privacy.IPrivacyReadService, PrivacyReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmHouseholdReadService, CrmHouseholdReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmHouseholdService, ShdOneErp.Application.Modules.Crm.CrmHouseholdService>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmPipelineMigrationService, ShdOneErp.Application.Modules.Crm.CrmPipelineMigrationService>();

        // Phase B — B0: lịch làm việc (FND-CAL), hẹn giờ (FND-TMR), outbox tự chạy (CR-SYS-02)
        services.AddScoped<ShdOneErp.Application.Common.Scheduling.IBusinessCalendarService, ShdOneErp.Application.Common.Scheduling.BusinessCalendarService>();
        services.AddScoped<ShdOneErp.Application.Common.Scheduling.IBusinessCalendarAdminService, ShdOneErp.Application.Common.Scheduling.BusinessCalendarAdminService>();
        services.AddScoped<ShdOneErp.Application.Common.Scheduling.IBusinessCalendarReadService, BusinessCalendarReadService>();
        services.AddScoped<ShdOneErp.Application.Common.Scheduling.ITimerService, ShdOneErp.Application.Common.Scheduling.TimerService>();

        // Phase B — B1: thông báo nội bộ (FND-NTF) + handler CRM → thông báo
        services.AddSingleton(new ShdOneErp.Application.Common.Notifications.NotificationOptions { FrontendBaseUrl = configuration["App:FrontendBaseUrl"] });
        services.AddScoped<ShdOneErp.Application.Common.Notifications.INotificationService, ShdOneErp.Application.Common.Notifications.NotificationService>();
        services.AddScoped<ShdOneErp.Application.Common.Notifications.INotificationInboxService, ShdOneErp.Application.Common.Notifications.NotificationInboxService>();
        services.AddScoped<ShdOneErp.Application.Common.Notifications.INotificationReadService, NotificationReadService>();
        services.AddScoped<ShdOneErp.Application.Common.Notifications.IUserScopeDirectory, UserScopeDirectory>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.CrmNotificationEventHandler>();
        services.AddScoped<ShdOneErp.Application.Common.Events.IEventHandler<ShdOneErp.Domain.Events.CrmLeadAssignedEvent>>(sp => sp.GetRequiredService<ShdOneErp.Application.Modules.Crm.CrmNotificationEventHandler>());
        services.AddScoped<ShdOneErp.Application.Common.Events.IEventHandler<ShdOneErp.Domain.Events.CrmLeadReinteractedEvent>>(sp => sp.GetRequiredService<ShdOneErp.Application.Modules.Crm.CrmNotificationEventHandler>());
        services.AddScoped<ShdOneErp.Application.Common.Events.IEventHandler<ShdOneErp.Domain.Events.CrmOpportunityStageChangedEvent>>(sp => sp.GetRequiredService<ShdOneErp.Application.Modules.Crm.CrmNotificationEventHandler>());
        services.AddScoped<ShdOneErp.Application.Common.Events.IEventHandler<ShdOneErp.Domain.Events.CrmStageGateOverriddenEvent>>(sp => sp.GetRequiredService<ShdOneErp.Application.Modules.Crm.CrmNotificationEventHandler>());
        services.AddScoped<ShdOneErp.Application.Common.Events.IEventHandler<ShdOneErp.Domain.Events.ConsentWithdrawn>>(sp => sp.GetRequiredService<ShdOneErp.Application.Modules.Crm.CrmNotificationEventHandler>());
        // Phase B — B4: thương hiệu, danh tính gửi, mẫu tin (FEAT-18)
        services.AddScoped<ShdOneErp.Application.Modules.Communication.ICommReadService, CommReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Communication.ICommBrandService, ShdOneErp.Application.Modules.Communication.CommBrandService>();
        services.AddScoped<ShdOneErp.Application.Modules.Communication.ICommTemplateService, ShdOneErp.Application.Modules.Communication.CommTemplateService>();

        // Phase B — B6: dòng thời gian hợp nhất (FEAT-27)
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmTimelineReadService, CrmTimelineReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmTimelineService, ShdOneErp.Application.Modules.Crm.CrmTimelineService>();

        // Phase B — B5: Communication Hub (FEAT-17) — adapter Sandbox / SmtpQueue, không gửi thật (AS-B-05)
        var commOptions = new ShdOneErp.Application.Modules.Communication.CommHubOptions();
        configuration.GetSection("Comm").Bind(commOptions);
        commOptions.PublicBaseUrl ??= configuration["App:FrontendBaseUrl"];
        services.AddSingleton(commOptions);
        services.AddScoped<ShdOneErp.Application.Modules.Communication.CommSendPlanner>();
        services.AddScoped<ShdOneErp.Application.Modules.Communication.CommHubService>();
        services.AddScoped<ShdOneErp.Application.Modules.Communication.ICommHubService>(sp => sp.GetRequiredService<ShdOneErp.Application.Modules.Communication.CommHubService>());
        services.AddScoped<Func<ShdOneErp.Application.Modules.Communication.CommHubService>>(sp => () => sp.GetRequiredService<ShdOneErp.Application.Modules.Communication.CommHubService>());
        services.AddScoped<ShdOneErp.Application.Modules.Communication.CommFallback>();
        services.AddScoped<ShdOneErp.Application.Modules.Communication.ICommProviderAdapter, ShdOneErp.Application.Modules.Communication.SandboxCommAdapter>();
        services.AddScoped<ShdOneErp.Application.Modules.Communication.ICommProviderAdapter, ShdOneErp.Application.Modules.Communication.SmtpQueueCommAdapter>();
        services.AddScoped<ShdOneErp.Application.Modules.Communication.ICommDispatcher, ShdOneErp.Application.Modules.Communication.CommDispatcher>();
        services.AddScoped<ShdOneErp.Application.Modules.Communication.ICommWebhookService, ShdOneErp.Application.Modules.Communication.CommWebhookService>();
        services.AddScoped<ShdOneErp.Application.Modules.Communication.ICommInboxService, ShdOneErp.Application.Modules.Communication.CommInboxService>();
        services.AddScoped<ShdOneErp.Application.Modules.Communication.IUnsubscribeService, ShdOneErp.Application.Modules.Communication.UnsubscribeService>();
        services.AddScoped<ShdOneErp.Application.Modules.Communication.ICommHubReadService, CommHubReadService>();
        if (configuration.GetValue("Comm:DispatchEnabled", true))
            services.AddHostedService<ShdOneErp.Infrastructure.Services.Platform.MessageDispatchHostedService>();

        // Phase B — B3: bản tin hằng ngày, leo thang, job quét cơ hội (NTF-CRM-10/11), nhật ký gửi
        services.AddScoped<ShdOneErp.Application.Common.Notifications.INotificationDigestService, ShdOneErp.Application.Common.Notifications.NotificationDigestService>();
        services.AddScoped<ShdOneErp.Application.Common.Notifications.IDailyNotificationJob, ShdOneErp.Application.Modules.Crm.CrmOpportunityAlertJob>();
        services.AddScoped<ShdOneErp.Application.Common.Scheduling.ITimerHandler, ShdOneErp.Application.Common.Notifications.NotificationEscalation>();
        services.AddScoped<ShdOneErp.Application.Common.Notifications.INotificationDeliveryReadService, NotificationDeliveryReadService>();
        if (configuration.GetValue("Notifications:DigestEnabled", true))
            services.AddHostedService<ShdOneErp.Infrastructure.Services.Platform.NotificationDigestHostedService>();

        // Phase B — B2: SLA phản hồi lead + phân bổ vòng tròn (FEAT-15)
        services.AddScoped<ShdOneErp.Application.Modules.Crm.CrmSlaEngine>();
        services.AddScoped<ShdOneErp.Application.Common.Events.IEventHandler<ShdOneErp.Domain.Events.CrmLeadAssignedEvent>>(sp => sp.GetRequiredService<ShdOneErp.Application.Modules.Crm.CrmSlaEngine>());
        services.AddScoped<ShdOneErp.Application.Common.Events.IEventHandler<ShdOneErp.Domain.Events.CrmLeadContactedEvent>>(sp => sp.GetRequiredService<ShdOneErp.Application.Modules.Crm.CrmSlaEngine>());
        services.AddScoped<ShdOneErp.Application.Common.Events.IEventHandler<ShdOneErp.Domain.Events.CrmLeadCreatedEvent>>(sp => sp.GetRequiredService<ShdOneErp.Application.Modules.Crm.CrmSlaEngine>());
        services.AddScoped<ShdOneErp.Application.Common.Scheduling.ITimerHandler, ShdOneErp.Application.Modules.Crm.CrmSlaWarnTimerHandler>();
        services.AddScoped<ShdOneErp.Application.Common.Scheduling.ITimerHandler, ShdOneErp.Application.Modules.Crm.CrmSlaBreachTimerHandler>();
        services.AddScoped<ShdOneErp.Application.Common.Scheduling.ITimerHandler, ShdOneErp.Application.Modules.Crm.CrmSlaReclaimTimerHandler>();
        services.AddScoped<ShdOneErp.Application.Common.Scheduling.ITimerHandler, ShdOneErp.Application.Modules.Crm.CrmFollowUpTimerHandler>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmSlaReadService, CrmSlaReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Crm.ICrmSlaAdminService, ShdOneErp.Application.Modules.Crm.CrmSlaAdminService>();
        if (Guid.TryParse(configuration["Platform:SystemActorUserId"], out var systemActor))
            ShdOneErp.Application.Common.Scheduling.SystemActor.ConfiguredUserId = systemActor;
        if (configuration.GetValue("Outbox:DispatchEnabled", true))
            services.AddHostedService<ShdOneErp.Infrastructure.Services.Platform.OutboxDispatchHostedService>();
        if (configuration.GetValue("Timers:DispatchEnabled", true))
            services.AddHostedService<ShdOneErp.Infrastructure.Services.Platform.TimerDispatchHostedService>();
        if (configuration.GetValue("Crm:IntakeAutoCloseEnabled", true))
            services.AddHostedService<ShdOneErp.Infrastructure.Services.Crm.CrmIntakeAutoCloseHostedService>();

        // 19. HRM E5 — Nghỉ việc, chuỗi duyệt; email dùng chung (hàng đợi + job gửi)
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Offboarding.IApprovalChainService, ShdOneErp.Application.Modules.Hrm.Offboarding.ApprovalChainService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Offboarding.IOffboardingService, ShdOneErp.Application.Modules.Hrm.Offboarding.OffboardingService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Offboarding.IOffboardingImportService, ShdOneErp.Application.Modules.Hrm.Offboarding.OffboardingImportService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Offboarding.IOffboardingReadService, ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices.OffboardingReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Offboarding.IExitInterviewReadService, ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices.ExitInterviewReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Offboarding.IExitInterviewService, ShdOneErp.Application.Modules.Hrm.Offboarding.ExitInterviewService>();
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Offboarding.IExitInterviewSetupService, ShdOneErp.Application.Modules.Hrm.Offboarding.ExitInterviewSetupService>();
        services.AddScoped<ShdOneErp.Application.Common.Email.IEmailQueue, ShdOneErp.Application.Common.Email.EmailQueue>();
        services.AddScoped<ShdOneErp.Infrastructure.Services.Email.IEmailTransport, ShdOneErp.Infrastructure.Services.Email.SmtpEmailTransport>();
        services.AddScoped<ShdOneErp.Application.Common.Email.IEmailMessageReadService, ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices.EmailMessageReadService>();
        services.AddSingleton<ShdOneErp.Application.Common.Email.IEmailDeliveryInfo, ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices.EmailDeliveryInfo>();
        services.AddScoped<ShdOneErp.Application.Common.Email.IEmailAdminService, ShdOneErp.Application.Common.Email.EmailAdminService>();
        services.AddScoped<ShdOneErp.Application.Modules.MyWork.ITodayTasksService, ShdOneErp.Application.Modules.MyWork.TodayTasksService>();
        services.AddScoped<ShdOneErp.Application.Modules.MyWork.IHomeOverviewReadService, HomeOverviewReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.MyWork.IHomeOverviewService, ShdOneErp.Application.Modules.MyWork.HomeOverviewService>();
        if (configuration.GetValue("Email:DispatchEnabled", true))
            services.AddHostedService<ShdOneErp.Infrastructure.Services.Email.EmailDispatchHostedService>();

        // 18. HRM — áp dụng trạng thái có hiệu lực tương lai khi đến ngày (chuyển chính thức, nghỉ việc)
        services.AddScoped<ShdOneErp.Application.Modules.Hrm.Services.IHrmScheduledStatusService, ShdOneErp.Application.Modules.Hrm.Services.HrmScheduledStatusService>();
        if (configuration.GetValue("Hrm:ScheduledStatusJobEnabled", true))
            services.AddHostedService<ShdOneErp.Infrastructure.Services.Hrm.HrmScheduledStatusHostedService>();

        // 20. Asset Management & Allocation (AST-01)
        services.AddScoped<ShdOneErp.Application.Modules.Asset.IAssetReadService, AssetReadService>();
        services.AddScoped<ShdOneErp.Application.Modules.Asset.IAssetWriteService, ShdOneErp.Application.Modules.Asset.AssetWriteService>();

        return services;
    }
}
