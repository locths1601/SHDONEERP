using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Domain.Entities.AdmissionVisa;
using ShdOneErp.Domain.Entities.Asset;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Entities.StudentDirectory;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.WorkTasks;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence.Configurations;

namespace ShdOneErp.Infrastructure.Persistence;

public class ShdOneErpDbContext : DbContext, IShdOneErpDbContext
{
    public ShdOneErpDbContext(DbContextOptions<ShdOneErpDbContext> options) : base(options)
    {
    }

    // Identity & Access
    public DbSet<User> Users => Set<User>();
    public DbSet<UserGroup> UserGroups => Set<UserGroup>();
    public DbSet<Permission> Permissions => Set<Permission>();
    public DbSet<UserGroupPermission> UserGroupPermissions => Set<UserGroupPermission>();
    public DbSet<UserGroupMember> UserGroupMembers => Set<UserGroupMember>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<UserExternalLogin> UserExternalLogins => Set<UserExternalLogin>();

    // HRM & Personnel
    public DbSet<Employee> Employees => Set<Employee>();
    public DbSet<Employment> Employments => Set<Employment>();
    public DbSet<WorkAssignment> WorkAssignments => Set<WorkAssignment>();
    public DbSet<EmploymentContract> EmploymentContracts => Set<EmploymentContract>();
    public DbSet<ContractAmendment> ContractAmendments => Set<ContractAmendment>();
    public DbSet<CompensationPackage> CompensationPackages => Set<CompensationPackage>();
    public DbSet<CompensationComponent> CompensationComponents => Set<CompensationComponent>();
    public DbSet<EmployeeAddress> EmployeeAddresses => Set<EmployeeAddress>();
    public DbSet<EmploymentEvent> EmploymentEvents => Set<EmploymentEvent>();
    public DbSet<KpiCommitment> KpiCommitments => Set<KpiCommitment>();

    // HRM Setup Catalogs (HRM-SETUP-001 / S1)
    public DbSet<EmployeeStatus> EmployeeStatuses => Set<EmployeeStatus>();
    public DbSet<EmploymentType> EmploymentTypes => Set<EmploymentType>();
    public DbSet<ContractType> ContractTypes => Set<ContractType>();
    public DbSet<ContractAmendmentType> ContractAmendmentTypes => Set<ContractAmendmentType>();
    public DbSet<TerminationReasonGroup> TerminationReasonGroups => Set<TerminationReasonGroup>();
    public DbSet<TerminationReason> TerminationReasons => Set<TerminationReason>();
    public DbSet<Generation> Generations => Set<Generation>();
    public DbSet<AgeBand> AgeBands => Set<AgeBand>();
    public DbSet<JobFamily> JobFamilies => Set<JobFamily>();
    public DbSet<Job> Jobs => Set<Job>();
    public DbSet<PositionType> PositionTypes => Set<PositionType>();
    public DbSet<PositionTemplate> PositionTemplates => Set<PositionTemplate>();
    public DbSet<OrgUnitPosition> OrgUnitPositions => Set<OrgUnitPosition>();
    public DbSet<GradeScale> GradeScales => Set<GradeScale>();
    public DbSet<Grade> Grades => Set<Grade>();
    public DbSet<DecisionType> DecisionTypes => Set<DecisionType>();
    public DbSet<DecisionTypeOverride> DecisionTypeOverrides => Set<DecisionTypeOverride>();
    public DbSet<HrmLegalEntitySetting> HrmLegalEntitySettings => Set<HrmLegalEntitySetting>();
    public DbSet<DecisionNumberSequence> DecisionNumberSequences => Set<DecisionNumberSequence>();
    public DbSet<DocumentNumberSequence> DocumentNumberSequences => Set<DocumentNumberSequence>();
    public DbSet<PayComponentType> PayComponentTypes => Set<PayComponentType>();
    public DbSet<EmployeeFieldChange> EmployeeFieldChanges => Set<EmployeeFieldChange>();
    public DbSet<EmployeeDependent> EmployeeDependents => Set<EmployeeDependent>();
    public DbSet<EmployeeEducation> EmployeeEducations => Set<EmployeeEducation>();
    public DbSet<OnboardingDraft> OnboardingDrafts => Set<OnboardingDraft>();
    public DbSet<HrActionBatchDraft> HrActionBatchDrafts => Set<HrActionBatchDraft>();
    public DbSet<HrAction> HrActions => Set<HrAction>();
    public DbSet<HrActionBatch> HrActionBatches => Set<HrActionBatch>();
    public DbSet<OffboardingCase> OffboardingCases => Set<OffboardingCase>();
    public DbSet<ApprovalChain> ApprovalChains => Set<ApprovalChain>();
    public DbSet<ApprovalChainStep> ApprovalChainSteps => Set<ApprovalChainStep>();
    public DbSet<ApprovalTask> ApprovalTasks => Set<ApprovalTask>();
    public DbSet<ExitInterviewMetric> ExitInterviewMetrics => Set<ExitInterviewMetric>();
    public DbSet<ExitInterviewTemplate> ExitInterviewTemplates => Set<ExitInterviewTemplate>();
    public DbSet<ExitInterviewTemplateField> ExitInterviewTemplateFields => Set<ExitInterviewTemplateField>();
    public DbSet<ExitInterview> ExitInterviews => Set<ExitInterview>();
    public DbSet<ExitInterviewMetricValue> ExitInterviewMetricValues => Set<ExitInterviewMetricValue>();
    public DbSet<EmailMessage> EmailMessages => Set<EmailMessage>();
    public DbSet<EmployeeCodeRule> EmployeeCodeRules => Set<EmployeeCodeRule>();
    public DbSet<EmployeeCodeSequence> EmployeeCodeSequences => Set<EmployeeCodeSequence>();

    // Organization
    public DbSet<LegalEntity> LegalEntities => Set<LegalEntity>();
    public DbSet<BusinessUnit> BusinessUnits => Set<BusinessUnit>();
    public DbSet<Branch> Branches => Set<Branch>();
    public DbSet<OrgUnit> OrgUnits => Set<OrgUnit>();
    public DbSet<OrgUnitHierarchyHistory> OrgUnitHierarchyHistories => Set<OrgUnitHierarchyHistory>();

    // Party 360
    public DbSet<Party> Parties => Set<Party>();
    public DbSet<Person> Persons => Set<Person>();
    public DbSet<OrganizationParty> OrganizationParties => Set<OrganizationParty>();
    public DbSet<PartyRole> PartyRoles => Set<PartyRole>();
    public DbSet<PartyContactMethod> PartyContactMethods => Set<PartyContactMethod>();
    public DbSet<PartyIdentification> PartyIdentifications => Set<PartyIdentification>();
    public DbSet<PartyDuplicateRule> PartyDuplicateRules => Set<PartyDuplicateRule>();
    public DbSet<PartyDuplicateRuleOverride> PartyDuplicateRuleOverrides => Set<PartyDuplicateRuleOverride>();
    public DbSet<PartyDuplicateDecision> PartyDuplicateDecisions => Set<PartyDuplicateDecision>();
    public DbSet<PartyRelationship> PartyRelationships => Set<PartyRelationship>();

    // Admission & Visa
    public DbSet<StudentApplication> StudentApplications => Set<StudentApplication>();
    public DbSet<ChecklistItem> ChecklistItems => Set<ChecklistItem>();
    public DbSet<ApplicationDocumentLink> ApplicationDocumentLinks => Set<ApplicationDocumentLink>();

    // Foundation Platform
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<OutboxMessage> OutboxMessages => Set<OutboxMessage>();
    public DbSet<SystemModule> SystemModules => Set<SystemModule>();
    public DbSet<SystemFeature> SystemFeatures => Set<SystemFeature>();
    public DbSet<SystemModuleDependency> SystemModuleDependencies => Set<SystemModuleDependency>();
    public DbSet<SystemFeatureActionPermission> SystemFeatureActionPermissions => Set<SystemFeatureActionPermission>();
    public DbSet<MasterDataCatalog> MasterDataCatalogs => Set<MasterDataCatalog>();
    public DbSet<MasterDataItem> MasterDataItems => Set<MasterDataItem>();
    public DbSet<Document> Documents => Set<Document>();
    public DbSet<WorkflowDefinition> WorkflowDefinitions => Set<WorkflowDefinition>();
    public DbSet<WorkflowDefinitionVersion> WorkflowDefinitionVersions => Set<WorkflowDefinitionVersion>();
    public DbSet<WorkflowInstance> WorkflowInstances => Set<WorkflowInstance>();
    public DbSet<WorkflowHistory> WorkflowHistories => Set<WorkflowHistory>();
    public DbSet<OutboxProcessingHistory> OutboxProcessingHistories => Set<OutboxProcessingHistory>();

    // Geography (SYS-REF-03)
    public DbSet<GeographySource> GeographySources => Set<GeographySource>();
    public DbSet<GeographyUnitType> GeographyUnitTypes => Set<GeographyUnitType>();
    public DbSet<GeographyUnit> GeographyUnits => Set<GeographyUnit>();
    public DbSet<GeographyUnitVersion> GeographyUnitVersions => Set<GeographyUnitVersion>();
    public DbSet<GeographyImportBatch> GeographyImportBatches => Set<GeographyImportBatch>();
    public DbSet<GeographyImportRow> GeographyImportRows => Set<GeographyImportRow>();

    // Student Directory (STUDENT-DIR-01)
    public DbSet<StudentProfile> StudentProfiles => Set<StudentProfile>();
    public DbSet<StudentAddress> StudentAddresses => Set<StudentAddress>();
    public DbSet<StudentDocumentLink> StudentDocumentLinks => Set<StudentDocumentLink>();
    public DbSet<StudentAcademicResult> StudentAcademicResults => Set<StudentAcademicResult>();
    public DbSet<StudentFamilyMember> StudentFamilyMembers => Set<StudentFamilyMember>();
    public DbSet<StudentFamilyIncomePeriod> StudentFamilyIncomePeriods => Set<StudentFamilyIncomePeriod>();
    public DbSet<UserWorkspaceView> UserWorkspaceViews => Set<UserWorkspaceView>();
    public DbSet<SavedView> SavedViews => Set<SavedView>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmProgram> CrmPrograms => Set<ShdOneErp.Domain.Entities.Crm.CrmProgram>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmProgramProduct> CrmProgramProducts => Set<ShdOneErp.Domain.Entities.Crm.CrmProgramProduct>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmIntake> CrmIntakes => Set<ShdOneErp.Domain.Entities.Crm.CrmIntake>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmLead> CrmLeads => Set<ShdOneErp.Domain.Entities.Crm.CrmLead>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmLeadTouchpoint> CrmLeadTouchpoints => Set<ShdOneErp.Domain.Entities.Crm.CrmLeadTouchpoint>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmLeadMerge> CrmLeadMerges => Set<ShdOneErp.Domain.Entities.Crm.CrmLeadMerge>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmLeadLink> CrmLeadLinks => Set<ShdOneErp.Domain.Entities.Crm.CrmLeadLink>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmLeadParticipant> CrmLeadParticipants => Set<ShdOneErp.Domain.Entities.Crm.CrmLeadParticipant>();

    // Module PRIVACY (CR-PRV-01, migration 0089)
    public DbSet<ShdOneErp.Domain.Entities.Privacy.PrvConsentPurpose> PrvConsentPurposes => Set<ShdOneErp.Domain.Entities.Privacy.PrvConsentPurpose>();
    public DbSet<ShdOneErp.Domain.Entities.Privacy.PrvPrivacyNotice> PrvPrivacyNotices => Set<ShdOneErp.Domain.Entities.Privacy.PrvPrivacyNotice>();
    public DbSet<ShdOneErp.Domain.Entities.Privacy.PrvContactPoint> PrvContactPoints => Set<ShdOneErp.Domain.Entities.Privacy.PrvContactPoint>();
    public DbSet<ShdOneErp.Domain.Entities.Privacy.PrvConsentEvent> PrvConsentEvents => Set<ShdOneErp.Domain.Entities.Privacy.PrvConsentEvent>();
    public DbSet<ShdOneErp.Domain.Entities.Privacy.PrvConsentState> PrvConsentStates => Set<ShdOneErp.Domain.Entities.Privacy.PrvConsentState>();
    public DbSet<ShdOneErp.Domain.Entities.Privacy.PrvSetting> PrvSettings => Set<ShdOneErp.Domain.Entities.Privacy.PrvSetting>();

    // Nền tảng lịch / hẹn giờ / outbox (CRM Phase B — B0, migration 0090)
    public DbSet<ShdOneErp.Domain.Entities.System.BusinessCalendar> BusinessCalendars => Set<ShdOneErp.Domain.Entities.System.BusinessCalendar>();
    public DbSet<ShdOneErp.Domain.Entities.System.BusinessCalendarAssignment> BusinessCalendarAssignments => Set<ShdOneErp.Domain.Entities.System.BusinessCalendarAssignment>();
    public DbSet<ShdOneErp.Domain.Entities.System.SysTimer> SysTimers => Set<ShdOneErp.Domain.Entities.System.SysTimer>();
    public DbSet<ShdOneErp.Domain.Entities.System.OutboxConsumerLog> OutboxConsumerLogs => Set<ShdOneErp.Domain.Entities.System.OutboxConsumerLog>();

    // FND-NTF (CRM Phase B — B1, migration 0091)
    public DbSet<ShdOneErp.Domain.Entities.System.NtfEventDefinition> NtfEventDefinitions => Set<ShdOneErp.Domain.Entities.System.NtfEventDefinition>();
    public DbSet<ShdOneErp.Domain.Entities.System.NtfNotification> NtfNotifications => Set<ShdOneErp.Domain.Entities.System.NtfNotification>();
    public DbSet<ShdOneErp.Domain.Entities.System.NtfDelivery> NtfDeliveries => Set<ShdOneErp.Domain.Entities.System.NtfDelivery>();
    public DbSet<ShdOneErp.Domain.Entities.System.NtfUserPreference> NtfUserPreferences => Set<ShdOneErp.Domain.Entities.System.NtfUserPreference>();
    public DbSet<ShdOneErp.Domain.Entities.System.NtfUserSetting> NtfUserSettings => Set<ShdOneErp.Domain.Entities.System.NtfUserSetting>();
    public DbSet<ShdOneErp.Domain.Entities.System.NtfRun> NtfRuns => Set<ShdOneErp.Domain.Entities.System.NtfRun>();

    // CRM Phase B — B4 Communication (migration 0095)
    public DbSet<ShdOneErp.Domain.Entities.Communication.CommBrand> CommBrands => Set<ShdOneErp.Domain.Entities.Communication.CommBrand>();
    public DbSet<ShdOneErp.Domain.Entities.Communication.CommSenderIdentity> CommSenderIdentities => Set<ShdOneErp.Domain.Entities.Communication.CommSenderIdentity>();
    public DbSet<ShdOneErp.Domain.Entities.Communication.CommTemplate> CommTemplates => Set<ShdOneErp.Domain.Entities.Communication.CommTemplate>();
    public DbSet<ShdOneErp.Domain.Entities.Communication.CommTemplateVersion> CommTemplateVersions => Set<ShdOneErp.Domain.Entities.Communication.CommTemplateVersion>();

    // CRM Phase B — B5 Communication Hub (migration 0096)
    public DbSet<ShdOneErp.Domain.Entities.Communication.CommMessage> CommMessages => Set<ShdOneErp.Domain.Entities.Communication.CommMessage>();
    public DbSet<ShdOneErp.Domain.Entities.Communication.CommMessageEvent> CommMessageEvents => Set<ShdOneErp.Domain.Entities.Communication.CommMessageEvent>();
    public DbSet<ShdOneErp.Domain.Entities.Communication.CommConversation> CommConversations => Set<ShdOneErp.Domain.Entities.Communication.CommConversation>();
    public DbSet<ShdOneErp.Domain.Entities.Communication.CommExternalIdentity> CommExternalIdentities => Set<ShdOneErp.Domain.Entities.Communication.CommExternalIdentity>();
    public DbSet<ShdOneErp.Domain.Entities.Communication.CommQuota> CommQuotas => Set<ShdOneErp.Domain.Entities.Communication.CommQuota>();
    public DbSet<ShdOneErp.Domain.Entities.Communication.CommUnsubscribeToken> CommUnsubscribeTokens => Set<ShdOneErp.Domain.Entities.Communication.CommUnsubscribeToken>();

    // CRM Phase B — B2 SLA & phân bổ (migration 0092)
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmSlaPolicy> CrmSlaPolicies => Set<ShdOneErp.Domain.Entities.Crm.CrmSlaPolicy>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmSlaViolation> CrmSlaViolations => Set<ShdOneErp.Domain.Entities.Crm.CrmSlaViolation>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmAssignmentPool> CrmAssignmentPools => Set<ShdOneErp.Domain.Entities.Crm.CrmAssignmentPool>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmConsultationLog> CrmConsultationLogs => Set<ShdOneErp.Domain.Entities.Crm.CrmConsultationLog>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmLostReason> CrmLostReasons => Set<ShdOneErp.Domain.Entities.Crm.CrmLostReason>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmCampaign> CrmCampaigns => Set<ShdOneErp.Domain.Entities.Crm.CrmCampaign>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmPipeline> CrmPipelines => Set<ShdOneErp.Domain.Entities.Crm.CrmPipeline>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmPipelineProgram> CrmPipelinePrograms => Set<ShdOneErp.Domain.Entities.Crm.CrmPipelineProgram>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmPipelineVersion> CrmPipelineVersions => Set<ShdOneErp.Domain.Entities.Crm.CrmPipelineVersion>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmPipelineStage> CrmPipelineStages => Set<ShdOneErp.Domain.Entities.Crm.CrmPipelineStage>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmStageRequirement> CrmStageRequirements => Set<ShdOneErp.Domain.Entities.Crm.CrmStageRequirement>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmStageTransition> CrmStageTransitions => Set<ShdOneErp.Domain.Entities.Crm.CrmStageTransition>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmOpportunity> CrmOpportunities => Set<ShdOneErp.Domain.Entities.Crm.CrmOpportunity>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmChecklistTemplate> CrmChecklistTemplates => Set<ShdOneErp.Domain.Entities.Crm.CrmChecklistTemplate>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmChecklistTemplateItem> CrmChecklistTemplateItems => Set<ShdOneErp.Domain.Entities.Crm.CrmChecklistTemplateItem>();
    public DbSet<ShdOneErp.Domain.Entities.Crm.CrmOpportunityChecklistItem> CrmOpportunityChecklistItems => Set<ShdOneErp.Domain.Entities.Crm.CrmOpportunityChecklistItem>();
    public DbSet<ChecklistTemplate> ChecklistTemplates => Set<ChecklistTemplate>();
    public DbSet<ChecklistTemplateStage> ChecklistTemplateStages => Set<ChecklistTemplateStage>();
    public DbSet<ChecklistTemplateItem> ChecklistTemplateItems => Set<ChecklistTemplateItem>();
    public DbSet<StudentChecklist> StudentChecklists => Set<StudentChecklist>();
    public DbSet<StudentDossierMilestoneHistory> StudentDossierMilestoneHistories => Set<StudentDossierMilestoneHistory>();
    public DbSet<StudentChecklistItem> StudentChecklistItems => Set<StudentChecklistItem>();
    public DbSet<StudentSponsorshipFile> StudentSponsorshipFiles => Set<StudentSponsorshipFile>();
    public DbSet<StudentSchoolInvoice> StudentSchoolInvoices => Set<StudentSchoolInvoice>();

    // Dynamic Forms (SYS-FORM-01 + 02 + 03)
    public DbSet<FormDefinition> FormDefinitions => Set<FormDefinition>();
    public DbSet<FormSection> FormSections => Set<FormSection>();
    public DbSet<FormVersion> FormVersions => Set<FormVersion>();
    public DbSet<FormField> FormFields => Set<FormField>();
    public DbSet<FormFieldPlacement> FormFieldPlacements => Set<FormFieldPlacement>();
    public DbSet<FormFieldValue> FormFieldValues => Set<FormFieldValue>();
    public DbSet<FormFieldSelectedItem> FormFieldSelectedItems => Set<FormFieldSelectedItem>();
    public DbSet<FormRepeatableGroup> FormRepeatableGroups => Set<FormRepeatableGroup>();
    public DbSet<FormRepeatableColumn> FormRepeatableColumns => Set<FormRepeatableColumn>();
    public DbSet<FormCollectionRow> FormCollectionRows => Set<FormCollectionRow>();
    public DbSet<FormCollectionCellValue> FormCollectionCellValues => Set<FormCollectionCellValue>();

    // Task Management (TASK-01)
    public DbSet<WorkTask> WorkTasks => Set<WorkTask>();
    public DbSet<WorkTaskRelation> WorkTaskRelations => Set<WorkTaskRelation>();
    public DbSet<WorkTaskWorkLog> WorkTaskWorkLogs => Set<WorkTaskWorkLog>();
    public DbSet<WorkTaskHistory> WorkTaskHistories => Set<WorkTaskHistory>();
    public DbSet<WorkTaskRecurrence> WorkTaskRecurrences => Set<WorkTaskRecurrence>();
    public DbSet<WorkTaskRecurrenceRelation> WorkTaskRecurrenceRelations => Set<WorkTaskRecurrenceRelation>();
    public DbSet<WorkTaskReviewRule> WorkTaskReviewRules => Set<WorkTaskReviewRule>();
    public DbSet<WorkTaskRelationEntityType> WorkTaskRelationEntityTypes => Set<WorkTaskRelationEntityType>();

    // Chấm công & Nghỉ phép (TA-1)
    public DbSet<TaLogRule> TaLogRules => Set<TaLogRule>();
    public DbSet<TaLateEarlyRule> TaLateEarlyRules => Set<TaLateEarlyRule>();
    public DbSet<TaGeneralRule> TaGeneralRules => Set<TaGeneralRule>();
    public DbSet<TaOtScaleSet> TaOtScaleSets => Set<TaOtScaleSet>();
    public DbSet<TaShift> TaShifts => Set<TaShift>();
    public DbSet<TaDailyPattern> TaDailyPatterns => Set<TaDailyPattern>();
    public DbSet<TaWeeklyPattern> TaWeeklyPatterns => Set<TaWeeklyPattern>();
    public DbSet<TaLeaveType> TaLeaveTypes => Set<TaLeaveType>();
    public DbSet<TaLegalEntitySetting> TaLegalEntitySettings => Set<TaLegalEntitySetting>();
    public DbSet<TaScheduleAssignment> TaScheduleAssignments => Set<TaScheduleAssignment>();
    public DbSet<TaDailyOverride> TaDailyOverrides => Set<TaDailyOverride>();

    // Asset Management (AST-01)
    public DbSet<AssetCategory> AssetCategories => Set<AssetCategory>();
    public DbSet<AssetItem> AssetItems => Set<AssetItem>();
    public DbSet<AssetAllocation> AssetAllocations => Set<AssetAllocation>();
    public DbSet<AssetTransaction> AssetTransactions => Set<AssetTransaction>();
    public DbSet<EmployeeAssetClearance> EmployeeAssetClearances => Set<EmployeeAssetClearance>();
    public DbSet<AssetRequest> AssetRequests => Set<AssetRequest>();
    public DbSet<AssetRequestItem> AssetRequestItems => Set<AssetRequestItem>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // Apply Configurations - Identity & Access
        modelBuilder.ApplyConfiguration(new UserConfiguration());
        modelBuilder.ApplyConfiguration(new UserGroupConfiguration());
        modelBuilder.ApplyConfiguration(new PermissionConfiguration());
        modelBuilder.ApplyConfiguration(new UserGroupPermissionConfiguration());
        modelBuilder.ApplyConfiguration(new UserGroupMemberConfiguration());
        modelBuilder.ApplyConfiguration(new RefreshTokenConfiguration());
        modelBuilder.ApplyConfiguration(new UserExternalLoginConfiguration());

        // Apply Configurations - Organization
        modelBuilder.ApplyConfiguration(new LegalEntityConfiguration());
        modelBuilder.ApplyConfiguration(new BusinessUnitConfiguration());
        modelBuilder.ApplyConfiguration(new BranchConfiguration());
        modelBuilder.ApplyConfiguration(new OrgUnitConfiguration());
        modelBuilder.ApplyConfiguration(new OrgUnitHierarchyHistoryConfiguration());

        // Apply Configurations - Party 360
        modelBuilder.ApplyConfiguration(new PartyConfiguration());
        modelBuilder.ApplyConfiguration(new PersonConfiguration());
        modelBuilder.ApplyConfiguration(new OrganizationPartyConfiguration());
        modelBuilder.ApplyConfiguration(new PartyRoleConfiguration());
        modelBuilder.ApplyConfiguration(new PartyContactMethodConfiguration());
        modelBuilder.ApplyConfiguration(new PartyIdentificationConfiguration());
        modelBuilder.ApplyConfiguration(new PartyRelationshipConfiguration());

        // Apply Configurations - Admission & Visa
        modelBuilder.ApplyConfiguration(new StudentApplicationConfiguration());
        modelBuilder.ApplyConfiguration(new ChecklistItemConfiguration());
        modelBuilder.ApplyConfiguration(new ApplicationDocumentLinkConfiguration());

        // Apply Configurations - Foundation Platform
        modelBuilder.ApplyConfiguration(new AuditLogConfiguration());
        modelBuilder.ApplyConfiguration(new OutboxMessageConfiguration());
        modelBuilder.ApplyConfiguration(new OutboxProcessingHistoryConfiguration());
        modelBuilder.ApplyConfiguration(new SystemModuleConfiguration());
        modelBuilder.ApplyConfiguration(new SystemFeatureConfiguration());
        modelBuilder.ApplyConfiguration(new SystemModuleDependencyConfiguration());
        modelBuilder.ApplyConfiguration(new SystemFeatureActionPermissionConfiguration());
        modelBuilder.ApplyConfiguration(new MasterDataCatalogConfiguration());
        modelBuilder.ApplyConfiguration(new MasterDataItemConfiguration());
        modelBuilder.ApplyConfiguration(new DocumentConfiguration());
        modelBuilder.ApplyConfiguration(new WorkflowDefinitionConfiguration());
        modelBuilder.ApplyConfiguration(new WorkflowDefinitionVersionConfiguration());
        modelBuilder.ApplyConfiguration(new WorkflowInstanceConfiguration());
        modelBuilder.ApplyConfiguration(new WorkflowHistoryConfiguration());

        // Apply Configurations - Geography (SYS-REF-03)
        modelBuilder.ApplyConfiguration(new GeographySourceConfiguration());
        modelBuilder.ApplyConfiguration(new GeographyUnitTypeConfiguration());
        modelBuilder.ApplyConfiguration(new GeographyUnitConfiguration());
        modelBuilder.ApplyConfiguration(new GeographyUnitVersionConfiguration());
        modelBuilder.ApplyConfiguration(new GeographyImportBatchConfiguration());
        modelBuilder.ApplyConfiguration(new GeographyImportRowConfiguration());

        // Apply Configurations - Student Directory (STUDENT-DIR-01)
        modelBuilder.ApplyConfiguration(new StudentDirectoryConfigurations());
        modelBuilder.ApplyConfiguration(new StudentAddressConfiguration());
        modelBuilder.ApplyConfiguration(new StudentDocumentLinkConfiguration());
        modelBuilder.ApplyConfiguration(new StudentAcademicResultConfiguration());
        modelBuilder.ApplyConfiguration(new StudentFamilyMemberConfiguration());
        modelBuilder.ApplyConfiguration(new StudentFamilyIncomePeriodConfiguration());
        modelBuilder.ApplyConfiguration(new UserWorkspaceViewConfiguration());
        modelBuilder.ApplyConfiguration(new SavedViewConfiguration());
        modelBuilder.ApplyConfiguration(new CrmProgramConfiguration());
        modelBuilder.ApplyConfiguration(new CrmProgramProductConfiguration());
        modelBuilder.ApplyConfiguration(new CrmIntakeConfiguration());
        modelBuilder.ApplyConfiguration(new CrmLeadConfiguration());
        modelBuilder.ApplyConfiguration(new CrmLeadTouchpointConfiguration());
        modelBuilder.ApplyConfiguration(new CrmLeadMergeConfiguration());
        modelBuilder.ApplyConfiguration(new CrmLeadLinkConfiguration());
        modelBuilder.ApplyConfiguration(new CrmLeadParticipantConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.PrvConsentPurposeConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.PrvPrivacyNoticeConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.PrvContactPointConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.PrvConsentEventConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.PrvConsentStateConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.PrvSettingConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.BusinessCalendarConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.BusinessCalendarHourConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.BusinessCalendarHolidayConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.BusinessCalendarAssignmentConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.SysTimerConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.OutboxConsumerLogConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.NtfEventDefinitionConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.NtfNotificationConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.NtfDeliveryConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.NtfUserPreferenceConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.NtfUserSettingConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.NtfRunConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.CommBrandConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.CommSenderIdentityConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.CommTemplateConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.CommTemplateVersionConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.CommMessageConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.CommMessageEventConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.CommConversationConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.CommExternalIdentityConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.CommQuotaConfiguration());
        modelBuilder.ApplyConfiguration(new ShdOneErp.Infrastructure.Persistence.Configurations.CommUnsubscribeTokenConfiguration());
        modelBuilder.ApplyConfiguration(new CrmSlaPolicyConfiguration());
        modelBuilder.ApplyConfiguration(new CrmSlaViolationConfiguration());
        modelBuilder.ApplyConfiguration(new CrmAssignmentPoolConfiguration());
        modelBuilder.ApplyConfiguration(new CrmAssignmentPoolMemberConfiguration());
        modelBuilder.ApplyConfiguration(new CrmConsultationLogConfiguration());
        modelBuilder.ApplyConfiguration(new CrmLostReasonConfiguration());
        modelBuilder.ApplyConfiguration(new CrmCampaignConfiguration());
        modelBuilder.ApplyConfiguration(new CrmPipelineConfiguration());
        modelBuilder.ApplyConfiguration(new CrmPipelineProgramConfiguration());
        modelBuilder.ApplyConfiguration(new CrmPipelineVersionConfiguration());
        modelBuilder.ApplyConfiguration(new CrmPipelineStageConfiguration());
        modelBuilder.ApplyConfiguration(new CrmStageRequirementConfiguration());
        modelBuilder.ApplyConfiguration(new CrmStageTransitionConfiguration());
        modelBuilder.ApplyConfiguration(new CrmOpportunityConfiguration());
        modelBuilder.ApplyConfiguration(new CrmChecklistTemplateConfiguration());
        modelBuilder.ApplyConfiguration(new CrmChecklistTemplateItemConfiguration());
        modelBuilder.ApplyConfiguration(new CrmOpportunityChecklistItemConfiguration());
        modelBuilder.ApplyConfiguration(new ChecklistTemplateConfiguration());
        modelBuilder.ApplyConfiguration(new ChecklistTemplateStageConfiguration());
        modelBuilder.ApplyConfiguration(new ChecklistTemplateItemConfiguration());
        modelBuilder.ApplyConfiguration(new StudentChecklistConfiguration());
        modelBuilder.ApplyConfiguration(new StudentDossierMilestoneHistoryConfiguration());
        modelBuilder.ApplyConfiguration(new StudentChecklistItemConfiguration());
        modelBuilder.ApplyConfiguration(new StudentSponsorshipFileConfiguration());
        modelBuilder.ApplyConfiguration(new StudentSchoolInvoiceConfiguration());

        // Apply Configurations - HRM & Personnel
        modelBuilder.ApplyConfiguration(new EmployeeConfiguration());
        modelBuilder.ApplyConfiguration(new EmploymentConfiguration());
        modelBuilder.ApplyConfiguration(new WorkAssignmentConfiguration());
        modelBuilder.ApplyConfiguration(new EmploymentContractConfiguration());
        modelBuilder.ApplyConfiguration(new ContractAmendmentConfiguration());
        modelBuilder.ApplyConfiguration(new CompensationPackageConfiguration());
        modelBuilder.ApplyConfiguration(new CompensationComponentConfiguration());
        modelBuilder.ApplyConfiguration(new EmployeeAddressConfiguration());
        modelBuilder.ApplyConfiguration(new EmploymentEventConfiguration());
        modelBuilder.ApplyConfiguration(new KpiCommitmentConfiguration());

        // Apply Configurations - HRM Setup Catalogs (S1)
        modelBuilder.ApplyConfiguration(new EmployeeStatusConfiguration());
        modelBuilder.ApplyConfiguration(new EmploymentTypeConfiguration());
        modelBuilder.ApplyConfiguration(new ContractTypeConfiguration());
        modelBuilder.ApplyConfiguration(new ContractAmendmentTypeConfiguration());
        modelBuilder.ApplyConfiguration(new TerminationReasonGroupConfiguration());
        modelBuilder.ApplyConfiguration(new TerminationReasonConfiguration());
        modelBuilder.ApplyConfiguration(new GenerationConfiguration());
        modelBuilder.ApplyConfiguration(new AgeBandConfiguration());
        modelBuilder.ApplyConfiguration(new JobFamilyConfiguration());
        modelBuilder.ApplyConfiguration(new JobConfiguration());
        modelBuilder.ApplyConfiguration(new PositionTypeConfiguration());
        modelBuilder.ApplyConfiguration(new PositionTemplateConfiguration());
        modelBuilder.ApplyConfiguration(new OrgUnitPositionConfiguration());
        modelBuilder.ApplyConfiguration(new GradeScaleConfiguration());
        modelBuilder.ApplyConfiguration(new GradeConfiguration());
        modelBuilder.ApplyConfiguration(new DecisionTypeConfiguration());
        modelBuilder.ApplyConfiguration(new DecisionTypeOverrideConfiguration());
        modelBuilder.ApplyConfiguration(new HrmLegalEntitySettingConfiguration());
        modelBuilder.ApplyConfiguration(new DecisionNumberSequenceConfiguration());
        modelBuilder.ApplyConfiguration(new DocumentNumberSequenceConfiguration());
        modelBuilder.ApplyConfiguration(new PayComponentTypeConfiguration());
        modelBuilder.ApplyConfiguration(new EmployeeFieldChangeConfiguration());
        modelBuilder.ApplyConfiguration(new EmployeeDependentConfiguration());
        modelBuilder.ApplyConfiguration(new EmployeeEducationConfiguration());
        modelBuilder.ApplyConfiguration(new OnboardingDraftConfiguration());
        modelBuilder.ApplyConfiguration(new HrActionBatchDraftConfiguration());
        modelBuilder.ApplyConfiguration(new HrActionConfiguration());
        modelBuilder.ApplyConfiguration(new HrActionBatchConfiguration());
        modelBuilder.ApplyConfiguration(new OffboardingCaseConfiguration());
        modelBuilder.ApplyConfiguration(new ApprovalChainConfiguration());
        modelBuilder.ApplyConfiguration(new ApprovalChainStepConfiguration());
        modelBuilder.ApplyConfiguration(new ApprovalTaskConfiguration());
        modelBuilder.ApplyConfiguration(new ExitInterviewMetricConfiguration());
        modelBuilder.ApplyConfiguration(new ExitInterviewTemplateConfiguration());
        modelBuilder.ApplyConfiguration(new ExitInterviewTemplateFieldConfiguration());
        modelBuilder.ApplyConfiguration(new ExitInterviewConfiguration());
        modelBuilder.ApplyConfiguration(new ExitInterviewMetricValueConfiguration());
        modelBuilder.ApplyConfiguration(new EmailMessageConfiguration());
        modelBuilder.ApplyConfiguration(new EmployeeCodeRuleConfiguration());
        modelBuilder.ApplyConfiguration(new EmployeeCodeSequenceConfiguration());
        modelBuilder.ApplyConfiguration(new PartyDuplicateRuleConfiguration());
        modelBuilder.ApplyConfiguration(new PartyDuplicateRuleOverrideConfiguration());
        modelBuilder.ApplyConfiguration(new PartyDuplicateDecisionConfiguration());

        // Apply Configurations - Dynamic Forms (SYS-FORM-01 + 02 + 03)
        modelBuilder.ApplyConfiguration(new FormDefinitionConfiguration());
        modelBuilder.ApplyConfiguration(new FormSectionConfiguration());
        modelBuilder.ApplyConfiguration(new FormVersionConfiguration());
        modelBuilder.ApplyConfiguration(new FormFieldConfiguration());
        modelBuilder.ApplyConfiguration(new FormFieldPlacementConfiguration());
        modelBuilder.ApplyConfiguration(new FormFieldValueConfiguration());
        modelBuilder.ApplyConfiguration(new FormFieldSelectedItemConfiguration());
        modelBuilder.ApplyConfiguration(new FormRepeatableGroupConfiguration());
        modelBuilder.ApplyConfiguration(new FormRepeatableColumnConfiguration());
        modelBuilder.ApplyConfiguration(new FormCollectionRowConfiguration());
        modelBuilder.ApplyConfiguration(new FormCollectionCellValueConfiguration());

        // Task Management (TASK-01)
        modelBuilder.ApplyConfiguration(new WorkTaskConfiguration());
        modelBuilder.ApplyConfiguration(new WorkTaskRelationConfiguration());
        modelBuilder.ApplyConfiguration(new WorkTaskWorkLogConfiguration());
        modelBuilder.ApplyConfiguration(new WorkTaskHistoryConfiguration());
        modelBuilder.ApplyConfiguration(new WorkTaskRecurrenceConfiguration());
        modelBuilder.ApplyConfiguration(new WorkTaskRecurrenceRelationConfiguration());
        modelBuilder.ApplyConfiguration(new WorkTaskReviewRuleConfiguration());
        modelBuilder.ApplyConfiguration(new WorkTaskRelationEntityTypeConfiguration());

        // Chấm công & Nghỉ phép (TA-1)
        modelBuilder.ApplyConfiguration(new TaLogRuleConfiguration());
        modelBuilder.ApplyConfiguration(new TaLateEarlyRuleConfiguration());
        modelBuilder.ApplyConfiguration(new TaGeneralRuleConfiguration());
        modelBuilder.ApplyConfiguration(new TaOtScaleSetConfiguration());
        modelBuilder.ApplyConfiguration(new TaOtScaleLineConfiguration());
        modelBuilder.ApplyConfiguration(new TaShiftConfiguration());
        modelBuilder.ApplyConfiguration(new TaShiftPeriodConfiguration());
        modelBuilder.ApplyConfiguration(new TaDailyPatternConfiguration());
        modelBuilder.ApplyConfiguration(new TaWeeklyPatternConfiguration());
        modelBuilder.ApplyConfiguration(new TaLeaveTypeConfiguration());
        modelBuilder.ApplyConfiguration(new TaLegalEntitySettingConfiguration());
        modelBuilder.ApplyConfiguration(new TaScheduleAssignmentConfiguration());
        modelBuilder.ApplyConfiguration(new TaDailyOverrideConfiguration());

        // Asset Management (AST-01)
        modelBuilder.ApplyConfiguration(new AssetCategoryConfiguration());
        modelBuilder.ApplyConfiguration(new AssetItemConfiguration());
        modelBuilder.ApplyConfiguration(new AssetAllocationConfiguration());
        modelBuilder.ApplyConfiguration(new AssetTransactionConfiguration());
        modelBuilder.ApplyConfiguration(new EmployeeAssetClearanceConfiguration());
        modelBuilder.ApplyConfiguration(new AssetRequestConfiguration());
        modelBuilder.ApplyConfiguration(new AssetRequestItemConfiguration());
    }
}
