using Microsoft.EntityFrameworkCore;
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

namespace ShdOneErp.Application.Common.Interfaces;

public interface IShdOneErpDbContext
{
    // Identity & Access
    DbSet<User> Users { get; }
    DbSet<UserGroup> UserGroups { get; }
    DbSet<Permission> Permissions { get; }
    DbSet<UserGroupPermission> UserGroupPermissions { get; }
    DbSet<UserGroupMember> UserGroupMembers { get; }
    DbSet<RefreshToken> RefreshTokens { get; }
    DbSet<UserExternalLogin> UserExternalLogins { get; }

    // HRM & Personnel
    DbSet<Employee> Employees { get; }
    /// <summary>Dùng khi một nghiệp vụ cần nhiều lần lưu trong cùng một transaction (vd. đính chính quyết định nhân sự).</summary>
    Microsoft.EntityFrameworkCore.Infrastructure.DatabaseFacade Database { get; }
    Microsoft.EntityFrameworkCore.ChangeTracking.ChangeTracker ChangeTracker { get; }

    DbSet<Employment> Employments { get; }
    DbSet<WorkAssignment> WorkAssignments { get; }
    DbSet<EmploymentContract> EmploymentContracts { get; }
    DbSet<ContractAmendment> ContractAmendments { get; }
    DbSet<CompensationPackage> CompensationPackages { get; }
    DbSet<CompensationComponent> CompensationComponents { get; }
    DbSet<EmployeeAddress> EmployeeAddresses { get; }
    DbSet<EmploymentEvent> EmploymentEvents { get; }
    DbSet<KpiCommitment> KpiCommitments { get; }

    // HRM Setup Catalogs (S1)
    DbSet<EmployeeStatus> EmployeeStatuses { get; }
    DbSet<EmploymentType> EmploymentTypes { get; }
    DbSet<ContractType> ContractTypes { get; }
    DbSet<ContractAmendmentType> ContractAmendmentTypes { get; }
    DbSet<TerminationReasonGroup> TerminationReasonGroups { get; }
    DbSet<TerminationReason> TerminationReasons { get; }
    DbSet<Generation> Generations { get; }
    DbSet<AgeBand> AgeBands { get; }
    DbSet<JobFamily> JobFamilies { get; }
    DbSet<Job> Jobs { get; }
    DbSet<PositionType> PositionTypes { get; }
    DbSet<PositionTemplate> PositionTemplates { get; }
    DbSet<OrgUnitPosition> OrgUnitPositions { get; }
    DbSet<GradeScale> GradeScales { get; }
    DbSet<Grade> Grades { get; }
    DbSet<DecisionType> DecisionTypes { get; }
    DbSet<DecisionTypeOverride> DecisionTypeOverrides { get; }
    DbSet<HrmLegalEntitySetting> HrmLegalEntitySettings { get; }
    DbSet<DecisionNumberSequence> DecisionNumberSequences { get; }
    DbSet<DocumentNumberSequence> DocumentNumberSequences { get; }
    DbSet<PayComponentType> PayComponentTypes { get; }
    DbSet<EmployeeFieldChange> EmployeeFieldChanges { get; }
    DbSet<EmployeeDependent> EmployeeDependents { get; }
    DbSet<EmployeeEducation> EmployeeEducations { get; }
    DbSet<OnboardingDraft> OnboardingDrafts { get; }
    DbSet<HrActionBatchDraft> HrActionBatchDrafts { get; }
    DbSet<HrAction> HrActions { get; }
    DbSet<HrActionBatch> HrActionBatches { get; }
    DbSet<OffboardingCase> OffboardingCases { get; }
    DbSet<ApprovalChain> ApprovalChains { get; }
    DbSet<ApprovalChainStep> ApprovalChainSteps { get; }
    DbSet<ApprovalTask> ApprovalTasks { get; }
    DbSet<ExitInterviewMetric> ExitInterviewMetrics { get; }
    DbSet<ExitInterviewTemplate> ExitInterviewTemplates { get; }
    DbSet<ExitInterviewTemplateField> ExitInterviewTemplateFields { get; }
    DbSet<ExitInterview> ExitInterviews { get; }
    DbSet<ExitInterviewMetricValue> ExitInterviewMetricValues { get; }
    DbSet<EmailMessage> EmailMessages { get; }

    // HRM — công thức mã nhân viên (E1)
    DbSet<EmployeeCodeRule> EmployeeCodeRules { get; }
    DbSet<EmployeeCodeSequence> EmployeeCodeSequences { get; }

    // Organization
    DbSet<LegalEntity> LegalEntities { get; }
    DbSet<BusinessUnit> BusinessUnits { get; }
    DbSet<Branch> Branches { get; }
    DbSet<OrgUnit> OrgUnits { get; }
    DbSet<OrgUnitHierarchyHistory> OrgUnitHierarchyHistories { get; }

    // Party 360
    DbSet<Party> Parties { get; }
    DbSet<Person> Persons { get; }
    DbSet<OrganizationParty> OrganizationParties { get; }
    DbSet<PartyRole> PartyRoles { get; }
    DbSet<PartyContactMethod> PartyContactMethods { get; }
    DbSet<PartyIdentification> PartyIdentifications { get; }
    DbSet<PartyRelationship> PartyRelationships { get; }
    DbSet<PartyDuplicateRule> PartyDuplicateRules { get; }
    DbSet<PartyDuplicateRuleOverride> PartyDuplicateRuleOverrides { get; }
    DbSet<PartyDuplicateDecision> PartyDuplicateDecisions { get; }

    // Admission & Visa
    DbSet<StudentApplication> StudentApplications { get; }
    DbSet<ChecklistItem> ChecklistItems { get; }
    DbSet<ApplicationDocumentLink> ApplicationDocumentLinks { get; }

    // Foundation Platform
    DbSet<AuditLog> AuditLogs { get; }
    DbSet<OutboxMessage> OutboxMessages { get; }
    DbSet<SystemModule> SystemModules { get; }
    DbSet<SystemFeature> SystemFeatures { get; }
    DbSet<SystemModuleDependency> SystemModuleDependencies { get; }
    DbSet<SystemFeatureActionPermission> SystemFeatureActionPermissions { get; }
    DbSet<MasterDataCatalog> MasterDataCatalogs { get; }
    DbSet<MasterDataItem> MasterDataItems { get; }
    DbSet<Document> Documents { get; }
    DbSet<WorkflowDefinition> WorkflowDefinitions { get; }
    DbSet<WorkflowDefinitionVersion> WorkflowDefinitionVersions { get; }
    DbSet<WorkflowInstance> WorkflowInstances { get; }
    DbSet<WorkflowHistory> WorkflowHistories { get; }
    DbSet<OutboxProcessingHistory> OutboxProcessingHistories { get; }

    // Geography (SYS-REF-03)
    DbSet<GeographySource> GeographySources { get; }
    DbSet<GeographyUnitType> GeographyUnitTypes { get; }
    DbSet<GeographyUnit> GeographyUnits { get; }
    DbSet<GeographyUnitVersion> GeographyUnitVersions { get; }
    DbSet<GeographyImportBatch> GeographyImportBatches { get; }
    DbSet<GeographyImportRow> GeographyImportRows { get; }

    // Student Directory (STUDENT-DIR-01)
    DbSet<StudentProfile> StudentProfiles { get; }
    DbSet<StudentAddress> StudentAddresses { get; }
    DbSet<StudentDocumentLink> StudentDocumentLinks { get; }
    DbSet<StudentAcademicResult> StudentAcademicResults { get; }
    DbSet<StudentFamilyMember> StudentFamilyMembers { get; }
    DbSet<StudentFamilyIncomePeriod> StudentFamilyIncomePeriods { get; }
    DbSet<UserWorkspaceView> UserWorkspaceViews { get; }
    DbSet<SavedView> SavedViews { get; }

    // CRM (Phase A)
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmProgram> CrmPrograms { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmProgramProduct> CrmProgramProducts { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmIntake> CrmIntakes { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmLead> CrmLeads { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmLeadTouchpoint> CrmLeadTouchpoints { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmLeadMerge> CrmLeadMerges { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmLeadLink> CrmLeadLinks { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmLeadParticipant> CrmLeadParticipants { get; }

    // Module PRIVACY (CR-PRV-01, migration 0089)
    DbSet<ShdOneErp.Domain.Entities.Privacy.PrvConsentPurpose> PrvConsentPurposes { get; }
    DbSet<ShdOneErp.Domain.Entities.Privacy.PrvPrivacyNotice> PrvPrivacyNotices { get; }
    DbSet<ShdOneErp.Domain.Entities.Privacy.PrvContactPoint> PrvContactPoints { get; }
    DbSet<ShdOneErp.Domain.Entities.Privacy.PrvConsentEvent> PrvConsentEvents { get; }
    DbSet<ShdOneErp.Domain.Entities.Privacy.PrvConsentState> PrvConsentStates { get; }
    DbSet<ShdOneErp.Domain.Entities.Privacy.PrvSetting> PrvSettings { get; }

    // Nền tảng lịch / hẹn giờ / outbox (CRM Phase B — B0, migration 0090)
    DbSet<ShdOneErp.Domain.Entities.System.BusinessCalendar> BusinessCalendars { get; }
    DbSet<ShdOneErp.Domain.Entities.System.BusinessCalendarAssignment> BusinessCalendarAssignments { get; }
    DbSet<ShdOneErp.Domain.Entities.System.SysTimer> SysTimers { get; }
    DbSet<ShdOneErp.Domain.Entities.System.OutboxConsumerLog> OutboxConsumerLogs { get; }

    // FND-NTF (CRM Phase B — B1, migration 0091)
    DbSet<ShdOneErp.Domain.Entities.System.NtfEventDefinition> NtfEventDefinitions { get; }
    DbSet<ShdOneErp.Domain.Entities.System.NtfNotification> NtfNotifications { get; }
    DbSet<ShdOneErp.Domain.Entities.System.NtfDelivery> NtfDeliveries { get; }
    DbSet<ShdOneErp.Domain.Entities.System.NtfUserPreference> NtfUserPreferences { get; }
    DbSet<ShdOneErp.Domain.Entities.System.NtfUserSetting> NtfUserSettings { get; }
    DbSet<ShdOneErp.Domain.Entities.System.NtfRun> NtfRuns { get; }

    // CRM Phase B — B4 Communication (migration 0095)
    DbSet<ShdOneErp.Domain.Entities.Communication.CommBrand> CommBrands { get; }
    DbSet<ShdOneErp.Domain.Entities.Communication.CommSenderIdentity> CommSenderIdentities { get; }
    DbSet<ShdOneErp.Domain.Entities.Communication.CommTemplate> CommTemplates { get; }
    DbSet<ShdOneErp.Domain.Entities.Communication.CommTemplateVersion> CommTemplateVersions { get; }

    // CRM Phase B — B5 Communication Hub (migration 0096)
    DbSet<ShdOneErp.Domain.Entities.Communication.CommMessage> CommMessages { get; }
    DbSet<ShdOneErp.Domain.Entities.Communication.CommMessageEvent> CommMessageEvents { get; }
    DbSet<ShdOneErp.Domain.Entities.Communication.CommConversation> CommConversations { get; }
    DbSet<ShdOneErp.Domain.Entities.Communication.CommExternalIdentity> CommExternalIdentities { get; }
    DbSet<ShdOneErp.Domain.Entities.Communication.CommQuota> CommQuotas { get; }
    DbSet<ShdOneErp.Domain.Entities.Communication.CommUnsubscribeToken> CommUnsubscribeTokens { get; }

    // CRM Phase B — B2 SLA & phân bổ (migration 0092)
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmSlaPolicy> CrmSlaPolicies { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmSlaViolation> CrmSlaViolations { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmAssignmentPool> CrmAssignmentPools { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmConsultationLog> CrmConsultationLogs { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmLostReason> CrmLostReasons { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmCampaign> CrmCampaigns { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmPipeline> CrmPipelines { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmPipelineProgram> CrmPipelinePrograms { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmPipelineVersion> CrmPipelineVersions { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmPipelineStage> CrmPipelineStages { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmStageRequirement> CrmStageRequirements { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmStageTransition> CrmStageTransitions { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmOpportunity> CrmOpportunities { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmChecklistTemplate> CrmChecklistTemplates { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmChecklistTemplateItem> CrmChecklistTemplateItems { get; }
    DbSet<ShdOneErp.Domain.Entities.Crm.CrmOpportunityChecklistItem> CrmOpportunityChecklistItems { get; }
    DbSet<ChecklistTemplate> ChecklistTemplates { get; }
    DbSet<ChecklistTemplateStage> ChecklistTemplateStages { get; }
    DbSet<ChecklistTemplateItem> ChecklistTemplateItems { get; }
    DbSet<StudentChecklist> StudentChecklists { get; }
    DbSet<StudentDossierMilestoneHistory> StudentDossierMilestoneHistories { get; }
    DbSet<StudentChecklistItem> StudentChecklistItems { get; }
    DbSet<StudentSponsorshipFile> StudentSponsorshipFiles { get; }
    DbSet<StudentSchoolInvoice> StudentSchoolInvoices { get; }

    // Dynamic Forms (SYS-FORM-01 + 02 + 03)
    DbSet<FormDefinition> FormDefinitions { get; }
    DbSet<FormSection> FormSections { get; }
    DbSet<FormVersion> FormVersions { get; }
    DbSet<FormField> FormFields { get; }
    DbSet<FormFieldPlacement> FormFieldPlacements { get; }
    DbSet<FormFieldValue> FormFieldValues { get; }
    DbSet<FormFieldSelectedItem> FormFieldSelectedItems { get; }
    DbSet<FormRepeatableGroup> FormRepeatableGroups { get; }
    DbSet<FormRepeatableColumn> FormRepeatableColumns { get; }
    DbSet<FormCollectionRow> FormCollectionRows { get; }
    DbSet<FormCollectionCellValue> FormCollectionCellValues { get; }

    // Task Management (TASK-01)
    DbSet<WorkTask> WorkTasks { get; }
    DbSet<WorkTaskRelation> WorkTaskRelations { get; }
    DbSet<WorkTaskWorkLog> WorkTaskWorkLogs { get; }
    DbSet<WorkTaskHistory> WorkTaskHistories { get; }
    DbSet<WorkTaskRecurrence> WorkTaskRecurrences { get; }
    DbSet<WorkTaskRecurrenceRelation> WorkTaskRecurrenceRelations { get; }
    DbSet<WorkTaskReviewRule> WorkTaskReviewRules { get; }
    DbSet<WorkTaskRelationEntityType> WorkTaskRelationEntityTypes { get; }

    // Chấm công & Nghỉ phép (TA-1)
    DbSet<TaLogRule> TaLogRules { get; }
    DbSet<TaLateEarlyRule> TaLateEarlyRules { get; }
    DbSet<TaGeneralRule> TaGeneralRules { get; }
    DbSet<TaOtScaleSet> TaOtScaleSets { get; }
    DbSet<TaShift> TaShifts { get; }
    DbSet<TaDailyPattern> TaDailyPatterns { get; }
    DbSet<TaWeeklyPattern> TaWeeklyPatterns { get; }
    DbSet<TaLeaveType> TaLeaveTypes { get; }
    DbSet<TaLegalEntitySetting> TaLegalEntitySettings { get; }
    DbSet<TaScheduleAssignment> TaScheduleAssignments { get; }
    DbSet<TaDailyOverride> TaDailyOverrides { get; }

    // Asset Management (AST-01)
    DbSet<AssetCategory> AssetCategories { get; }
    DbSet<AssetItem> AssetItems { get; }
    DbSet<AssetAllocation> AssetAllocations { get; }
    DbSet<AssetTransaction> AssetTransactions { get; }
    DbSet<EmployeeAssetClearance> EmployeeAssetClearances { get; }
    DbSet<AssetRequest> AssetRequests { get; }
    DbSet<AssetRequestItem> AssetRequestItems { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
