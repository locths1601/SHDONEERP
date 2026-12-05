-- =========================================================================
-- MIGRATION: 20261127_0071_CrmPhaseA0ConfigurationFoundation.sql
-- Module: CRM — Phase A, Sprint A0 (nền cấu hình đa pipeline)
-- Thiết kế: docs/business/02_CRM/CRM_PHASE_A_SPECIFICATION.md (§5.1 A, B, F; §5.2; §8)
-- Mô tả:
--   1. Chương trình & kỳ nhập học: Crm_Programs, Crm_ProgramProducts, Crm_Intakes (FEAT-28).
--   2. Pipeline cấu hình có phiên bản: Crm_Pipelines, Crm_PipelinePrograms, Crm_PipelineVersions,
--      Crm_PipelineStages, Crm_StageRequirements, Crm_StageTransitions (FEAT-12, FEAT-13).
--   3. Checklist của stage: Crm_ChecklistTemplates, Crm_ChecklistTemplateItems, Crm_OpportunityChecklistItems.
--   4. Góc nhìn đã lưu dùng chung: System_SavedViews (CR-SYS-01, FEAT-26).
--   5. Bổ sung cột cho Crm_Opportunities, Crm_Leads, Crm_LostReasons (§5.2).
--      Cột pipeline/chương trình của opportunity để NULL ở A0; siết NOT NULL ở A2 sau khi seed pipeline mặc định.
--   6. Quyền CRM Phase A (§8.1, trừ privacy.* thuộc module PRIVACY ở A5) + feature registry.
-- Không thuộc migration này: household, hợp nhất lead, consent (A4/A5).
-- Safety: Idempotent (IF NOT EXISTS / COL_LENGTH / MERGE), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261127_0071: CRM Phase A0 configuration foundation ---';
GO

-- =========================================================================
-- 1. CHƯƠNG TRÌNH & KỲ NHẬP HỌC (FEAT-28)
-- =========================================================================
IF OBJECT_ID('dbo.Crm_Programs', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_Programs] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_Programs_Id] DEFAULT NEWSEQUENTIALID(),
        [Code] NVARCHAR(40) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [CountryCode] NCHAR(2) NOT NULL,
        [ProgramType] NVARCHAR(50) NOT NULL,          -- cùng giá trị Com_Products.ProgramType
        [OwningBusinessUnitId] UNIQUEIDENTIFIER NOT NULL,
        [DefaultPipelineId] UNIQUEIDENTIFIER NULL,     -- FK thêm sau khi có Crm_Pipelines
        [RequiresIntake] BIT NOT NULL CONSTRAINT [DF_Crm_Programs_RequiresIntake] DEFAULT 1,
        [DisplayOrder] INT NOT NULL CONSTRAINT [DF_Crm_Programs_DisplayOrder] DEFAULT 0,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Crm_Programs_Status] DEFAULT N'Active',
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT [DF_Crm_Programs_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Crm_Programs] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_Crm_Programs_Code] UNIQUE ([Code]),
        CONSTRAINT [FK_Crm_Programs_BusinessUnit] FOREIGN KEY ([OwningBusinessUnitId]) REFERENCES [dbo].[Org_BusinessUnits] ([Id]),
        CONSTRAINT [CK_Crm_Programs_Status] CHECK ([Status] IN (N'Active', N'Inactive')),
        CONSTRAINT [CK_Crm_Programs_Code] CHECK ([Code] NOT LIKE N'%[^A-Z0-9_]%')
    );
END;
GO

IF OBJECT_ID('dbo.Crm_ProgramProducts', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_ProgramProducts] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_ProgramProducts_Id] DEFAULT NEWSEQUENTIALID(),
        [ProgramId] UNIQUEIDENTIFIER NOT NULL,
        [ProductId] UNIQUEIDENTIFIER NOT NULL,
        [IsDefault] BIT NOT NULL CONSTRAINT [DF_Crm_ProgramProducts_IsDefault] DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT [DF_Crm_ProgramProducts_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Crm_ProgramProducts] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_Crm_ProgramProducts] UNIQUE ([ProgramId], [ProductId]),
        CONSTRAINT [FK_Crm_ProgramProducts_Program] FOREIGN KEY ([ProgramId]) REFERENCES [dbo].[Crm_Programs] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_Crm_ProgramProducts_Product] FOREIGN KEY ([ProductId]) REFERENCES [dbo].[Com_Products] ([Id])
    );
END;
GO

IF OBJECT_ID('dbo.Crm_Intakes', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_Intakes] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_Intakes_Id] DEFAULT NEWSEQUENTIALID(),
        [ProgramId] UNIQUEIDENTIFIER NOT NULL,
        [IntakeTermItemId] UNIQUEIDENTIFIER NOT NULL,  -- System_MasterDataItems của catalog STUDENT_INTAKE_TERM
        [Code] NVARCHAR(60) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [StartDate] DATE NOT NULL,
        [ApplicationDeadline] DATE NULL,
        [DocumentDeadline] DATE NULL,
        [VisaDeadline] DATE NULL,
        [Capacity] INT NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Crm_Intakes_Status] DEFAULT N'Planned',
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT [DF_Crm_Intakes_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Crm_Intakes] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_Crm_Intakes_Code] UNIQUE ([Code]),
        CONSTRAINT [UQ_Crm_Intakes_ProgramTerm] UNIQUE ([ProgramId], [IntakeTermItemId]),
        CONSTRAINT [FK_Crm_Intakes_Program] FOREIGN KEY ([ProgramId]) REFERENCES [dbo].[Crm_Programs] ([Id]),
        CONSTRAINT [FK_Crm_Intakes_Term] FOREIGN KEY ([IntakeTermItemId]) REFERENCES [dbo].[System_MasterDataItems] ([Id]),
        CONSTRAINT [CK_Crm_Intakes_Status] CHECK ([Status] IN (N'Planned', N'Open', N'Closed', N'Archived')),
        CONSTRAINT [CK_Crm_Intakes_Deadline] CHECK ([ApplicationDeadline] IS NULL OR [ApplicationDeadline] <= [StartDate]),
        CONSTRAINT [CK_Crm_Intakes_Capacity] CHECK ([Capacity] IS NULL OR [Capacity] > 0)
    );
    CREATE INDEX [IX_Crm_Intakes_Program_Status] ON [dbo].[Crm_Intakes] ([ProgramId], [Status]) INCLUDE ([StartDate], [ApplicationDeadline]);
END;
GO

-- =========================================================================
-- 2. PIPELINE CÓ PHIÊN BẢN (FEAT-12, FEAT-13)
-- =========================================================================
IF OBJECT_ID('dbo.Crm_Pipelines', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_Pipelines] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_Pipelines_Id] DEFAULT NEWSEQUENTIALID(),
        [Code] NVARCHAR(40) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [ObjectType] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Crm_Pipelines_ObjectType] DEFAULT N'Opportunity',
        [ScopeLegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [ScopeBusinessUnitId] UNIQUEIDENTIFIER NOT NULL,
        [Description] NVARCHAR(1000) NULL,
        [IsDefaultForScope] BIT NOT NULL CONSTRAINT [DF_Crm_Pipelines_IsDefault] DEFAULT 0,
        [DisplayOrder] INT NOT NULL CONSTRAINT [DF_Crm_Pipelines_DisplayOrder] DEFAULT 0,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Crm_Pipelines_Status] DEFAULT N'Draft',
        [CurrentPublishedVersionId] UNIQUEIDENTIFIER NULL,  -- FK thêm sau khi có Crm_PipelineVersions
        [WfDefinitionId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT [DF_Crm_Pipelines_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Crm_Pipelines] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_Crm_Pipelines_Code] UNIQUE ([Code]),
        CONSTRAINT [FK_Crm_Pipelines_LegalEntity] FOREIGN KEY ([ScopeLegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Crm_Pipelines_BusinessUnit] FOREIGN KEY ([ScopeBusinessUnitId]) REFERENCES [dbo].[Org_BusinessUnits] ([Id]),
        CONSTRAINT [FK_Crm_Pipelines_WfDefinition] FOREIGN KEY ([WfDefinitionId]) REFERENCES [dbo].[Wf_Definitions] ([Id]),
        CONSTRAINT [CK_Crm_Pipelines_ObjectType] CHECK ([ObjectType] IN (N'Opportunity', N'Lead')),
        CONSTRAINT [CK_Crm_Pipelines_Status] CHECK ([Status] IN (N'Draft', N'Active', N'Retired')),
        CONSTRAINT [CK_Crm_Pipelines_Code] CHECK ([Code] NOT LIKE N'%[^A-Z0-9_]%')
    );
    -- Tối đa 1 pipeline mặc định / (BU, ObjectType) còn hiệu lực
    CREATE UNIQUE INDEX [UX_Crm_Pipelines_DefaultPerScope] ON [dbo].[Crm_Pipelines] ([ScopeBusinessUnitId], [ObjectType])
        WHERE [IsDefaultForScope] = 1 AND [Status] <> N'Retired';
    CREATE INDEX [IX_Crm_Pipelines_Scope_Status] ON [dbo].[Crm_Pipelines] ([ScopeBusinessUnitId], [ObjectType], [Status]);
END;
GO

IF OBJECT_ID('dbo.Crm_PipelinePrograms', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_PipelinePrograms] (
        [PipelineId] UNIQUEIDENTIFIER NOT NULL,
        [ProgramId] UNIQUEIDENTIFIER NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT [DF_Crm_PipelinePrograms_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Crm_PipelinePrograms] PRIMARY KEY CLUSTERED ([PipelineId], [ProgramId]),
        CONSTRAINT [FK_Crm_PipelinePrograms_Pipeline] FOREIGN KEY ([PipelineId]) REFERENCES [dbo].[Crm_Pipelines] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_Crm_PipelinePrograms_Program] FOREIGN KEY ([ProgramId]) REFERENCES [dbo].[Crm_Programs] ([Id])
    );
END;
GO

IF OBJECT_ID('dbo.Crm_PipelineVersions', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_PipelineVersions] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_PipelineVersions_Id] DEFAULT NEWSEQUENTIALID(),
        [PipelineId] UNIQUEIDENTIFIER NOT NULL,
        [VersionNo] INT NOT NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Crm_PipelineVersions_Status] DEFAULT N'Draft',
        [TransitionMode] NVARCHAR(10) NOT NULL CONSTRAINT [DF_Crm_PipelineVersions_Mode] DEFAULT N'Free',
        [FormVersionId] UNIQUEIDENTIFIER NULL,
        [WfDefinitionVersionId] UNIQUEIDENTIFIER NULL,
        [ChangeNote] NVARCHAR(1000) NULL,
        [SubmittedAtUtc] DATETIME2(7) NULL,
        [SubmittedByUserId] UNIQUEIDENTIFIER NULL,
        [PublishedAtUtc] DATETIME2(7) NULL,
        [PublishedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT [DF_Crm_PipelineVersions_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Crm_PipelineVersions] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_Crm_PipelineVersions_No] UNIQUE ([PipelineId], [VersionNo]),
        CONSTRAINT [FK_Crm_PipelineVersions_Pipeline] FOREIGN KEY ([PipelineId]) REFERENCES [dbo].[Crm_Pipelines] ([Id]),
        CONSTRAINT [FK_Crm_PipelineVersions_FormVersion] FOREIGN KEY ([FormVersionId]) REFERENCES [dbo].[System_FormVersions] ([Id]),
        CONSTRAINT [FK_Crm_PipelineVersions_WfVersion] FOREIGN KEY ([WfDefinitionVersionId]) REFERENCES [dbo].[Wf_DefinitionVersions] ([Id]),
        CONSTRAINT [CK_Crm_PipelineVersions_Status] CHECK ([Status] IN (N'Draft', N'Submitted', N'Published', N'Superseded')),
        CONSTRAINT [CK_Crm_PipelineVersions_Mode] CHECK ([TransitionMode] IN (N'Free', N'Strict')),
        CONSTRAINT [CK_Crm_PipelineVersions_VersionNo] CHECK ([VersionNo] >= 1)
    );
    -- Tối đa 1 bản đang soạn (Draft hoặc chờ duyệt) / pipeline
    CREATE UNIQUE INDEX [UX_Crm_PipelineVersions_OneOpenDraft] ON [dbo].[Crm_PipelineVersions] ([PipelineId])
        WHERE [Status] IN (N'Draft', N'Submitted');
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE [name] = 'FK_Crm_Pipelines_CurrentVersion')
    ALTER TABLE [dbo].[Crm_Pipelines] ADD CONSTRAINT [FK_Crm_Pipelines_CurrentVersion]
        FOREIGN KEY ([CurrentPublishedVersionId]) REFERENCES [dbo].[Crm_PipelineVersions] ([Id]);
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE [name] = 'FK_Crm_Programs_DefaultPipeline')
    ALTER TABLE [dbo].[Crm_Programs] ADD CONSTRAINT [FK_Crm_Programs_DefaultPipeline]
        FOREIGN KEY ([DefaultPipelineId]) REFERENCES [dbo].[Crm_Pipelines] ([Id]);
GO

IF OBJECT_ID('dbo.Crm_PipelineStages', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_PipelineStages] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_PipelineStages_Id] DEFAULT NEWSEQUENTIALID(),
        [PipelineVersionId] UNIQUEIDENTIFIER NOT NULL,
        [StageCode] NVARCHAR(40) NOT NULL,
        [Name] NVARCHAR(150) NOT NULL,
        [NameEn] NVARCHAR(150) NULL,
        [DisplayOrder] INT NOT NULL,
        [Category] NVARCHAR(10) NOT NULL,
        [DefaultProbability] INT NOT NULL,
        [ColorToken] NVARCHAR(30) NULL,
        [GuidanceMarkdown] NVARCHAR(1000) NULL,
        [KeyFieldCodes] NVARCHAR(1000) NULL,          -- JSON array, tối đa 5 phần tử (kiểm ở tầng ứng dụng)
        [RottingDays] INT NULL,                       -- dành cho Phase B (FEAT-15)
        [IsInitial] BIT NOT NULL CONSTRAINT [DF_Crm_PipelineStages_IsInitial] DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT [DF_Crm_PipelineStages_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Crm_PipelineStages] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_Crm_PipelineStages_Code] UNIQUE ([PipelineVersionId], [StageCode]),
        CONSTRAINT [FK_Crm_PipelineStages_Version] FOREIGN KEY ([PipelineVersionId]) REFERENCES [dbo].[Crm_PipelineVersions] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [CK_Crm_PipelineStages_Category] CHECK ([Category] IN (N'Open', N'OnHold', N'Won', N'Lost')),
        CONSTRAINT [CK_Crm_PipelineStages_Probability] CHECK (
            ([Category] = N'Won' AND [DefaultProbability] = 100) OR
            ([Category] = N'Lost' AND [DefaultProbability] = 0) OR
            ([Category] IN (N'Open', N'OnHold') AND [DefaultProbability] BETWEEN 1 AND 99)),
        CONSTRAINT [CK_Crm_PipelineStages_Initial] CHECK ([IsInitial] = 0 OR [Category] = N'Open'),
        CONSTRAINT [CK_Crm_PipelineStages_Code] CHECK ([StageCode] NOT LIKE N'%[^A-Z0-9_]%' AND LEN([StageCode]) >= 2),
        CONSTRAINT [CK_Crm_PipelineStages_Rotting] CHECK ([RottingDays] IS NULL OR [RottingDays] > 0)
    );
    CREATE UNIQUE INDEX [UX_Crm_PipelineStages_OneInitial] ON [dbo].[Crm_PipelineStages] ([PipelineVersionId]) WHERE [IsInitial] = 1;
END;
GO

IF OBJECT_ID('dbo.Crm_ChecklistTemplates', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_ChecklistTemplates] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_ChecklistTemplates_Id] DEFAULT NEWSEQUENTIALID(),
        [Code] NVARCHAR(50) NOT NULL,
        [VersionNo] INT NOT NULL CONSTRAINT [DF_Crm_ChecklistTemplates_VersionNo] DEFAULT 1,
        [Name] NVARCHAR(200) NOT NULL,
        [ProgramId] UNIQUEIDENTIFIER NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Crm_ChecklistTemplates_Status] DEFAULT N'Draft',
        [PublishedAtUtc] DATETIME2(7) NULL,
        [PublishedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT [DF_Crm_ChecklistTemplates_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Crm_ChecklistTemplates] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_Crm_ChecklistTemplates_CodeVersion] UNIQUE ([Code], [VersionNo]),
        CONSTRAINT [FK_Crm_ChecklistTemplates_Program] FOREIGN KEY ([ProgramId]) REFERENCES [dbo].[Crm_Programs] ([Id]),
        CONSTRAINT [CK_Crm_ChecklistTemplates_Status] CHECK ([Status] IN (N'Draft', N'Published', N'Retired'))
    );
END;
GO

IF OBJECT_ID('dbo.Crm_ChecklistTemplateItems', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_ChecklistTemplateItems] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_ChecklistTemplateItems_Id] DEFAULT NEWSEQUENTIALID(),
        [TemplateId] UNIQUEIDENTIFIER NOT NULL,
        [ItemCode] NVARCHAR(50) NOT NULL,
        [Label] NVARCHAR(250) NOT NULL,
        [EvidenceType] NVARCHAR(20) NOT NULL,
        [DocumentCode] NVARCHAR(50) NULL,     -- cùng bộ mã Std_ChecklistTemplateItems.DocumentCode (handoff hồ sơ)
        [FieldCode] NVARCHAR(100) NULL,
        [IsMandatory] BIT NOT NULL CONSTRAINT [DF_Crm_ChecklistTemplateItems_IsMandatory] DEFAULT 1,
        [AllowWaive] BIT NOT NULL CONSTRAINT [DF_Crm_ChecklistTemplateItems_AllowWaive] DEFAULT 0,
        [DisplayOrder] INT NOT NULL CONSTRAINT [DF_Crm_ChecklistTemplateItems_DisplayOrder] DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT [DF_Crm_ChecklistTemplateItems_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Crm_ChecklistTemplateItems] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_Crm_ChecklistTemplateItems_Code] UNIQUE ([TemplateId], [ItemCode]),
        CONSTRAINT [FK_Crm_ChecklistTemplateItems_Template] FOREIGN KEY ([TemplateId]) REFERENCES [dbo].[Crm_ChecklistTemplates] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [CK_Crm_ChecklistTemplateItems_Evidence] CHECK (
            ([EvidenceType] = N'Manual') OR
            ([EvidenceType] = N'Document' AND [DocumentCode] IS NOT NULL) OR
            ([EvidenceType] = N'Field' AND [FieldCode] IS NOT NULL))
    );
END;
GO

IF OBJECT_ID('dbo.Crm_StageRequirements', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_StageRequirements] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_StageRequirements_Id] DEFAULT NEWSEQUENTIALID(),
        [PipelineVersionId] UNIQUEIDENTIFIER NOT NULL,
        [StageCode] NVARCHAR(40) NOT NULL,
        [Kind] NVARCHAR(10) NOT NULL,
        [RequirementType] NVARCHAR(30) NOT NULL,
        [FieldCode] NVARCHAR(100) NULL,
        [ChecklistTemplateId] UNIQUEIDENTIFIER NULL,
        [ActivityType] NVARCHAR(30) NULL,
        [ActivityOutcome] NVARCHAR(30) NULL,
        [MinCount] INT NULL,
        [ParticipantRole] NVARCHAR(30) NULL,
        [ConsentPurposeCode] NVARCHAR(50) NULL,
        [IsBlocking] BIT NOT NULL CONSTRAINT [DF_Crm_StageRequirements_IsBlocking] DEFAULT 1,
        [Message] NVARCHAR(300) NULL,
        [DisplayOrder] INT NOT NULL CONSTRAINT [DF_Crm_StageRequirements_DisplayOrder] DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT [DF_Crm_StageRequirements_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Crm_StageRequirements] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Crm_StageRequirements_Stage] FOREIGN KEY ([PipelineVersionId], [StageCode])
            REFERENCES [dbo].[Crm_PipelineStages] ([PipelineVersionId], [StageCode]) ON DELETE CASCADE,
        CONSTRAINT [FK_Crm_StageRequirements_Checklist] FOREIGN KEY ([ChecklistTemplateId]) REFERENCES [dbo].[Crm_ChecklistTemplates] ([Id]),
        CONSTRAINT [CK_Crm_StageRequirements_Kind] CHECK ([Kind] IN (N'Entry', N'Exit')),
        CONSTRAINT [CK_Crm_StageRequirements_Type] CHECK (
            ([RequirementType] = N'RequiredField' AND [FieldCode] IS NOT NULL) OR
            ([RequirementType] = N'Checklist' AND [ChecklistTemplateId] IS NOT NULL) OR
            ([RequirementType] = N'RequiredActivity' AND [ActivityType] IS NOT NULL AND ISNULL([MinCount], 1) >= 1) OR
            ([RequirementType] = N'RequiredParticipant' AND [ParticipantRole] IN (N'Payer', N'LegalGuardian', N'DecisionMaker', N'Parent')) OR
            ([RequirementType] = N'IntakeOpen') OR
            ([RequirementType] = N'ConsentGranted' AND [ConsentPurposeCode] IS NOT NULL))
    );
    CREATE INDEX [IX_Crm_StageRequirements_Stage] ON [dbo].[Crm_StageRequirements] ([PipelineVersionId], [StageCode], [Kind]);
END;
GO

IF OBJECT_ID('dbo.Crm_StageTransitions', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_StageTransitions] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_StageTransitions_Id] DEFAULT NEWSEQUENTIALID(),
        [PipelineVersionId] UNIQUEIDENTIFIER NOT NULL,
        [FromStageCode] NVARCHAR(40) NOT NULL,
        [ToStageCode] NVARCHAR(40) NOT NULL,
        [ActionCode] NVARCHAR(50) NOT NULL,
        [RequiresComment] BIT NOT NULL CONSTRAINT [DF_Crm_StageTransitions_RequiresComment] DEFAULT 0,
        [RequiresLostReason] BIT NOT NULL CONSTRAINT [DF_Crm_StageTransitions_RequiresLostReason] DEFAULT 0,
        [PopupFieldCodes] NVARCHAR(1000) NULL,    -- JSON array
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT [DF_Crm_StageTransitions_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Crm_StageTransitions] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_Crm_StageTransitions_Pair] UNIQUE ([PipelineVersionId], [FromStageCode], [ToStageCode]),
        CONSTRAINT [UQ_Crm_StageTransitions_Action] UNIQUE ([PipelineVersionId], [FromStageCode], [ActionCode]),
        CONSTRAINT [FK_Crm_StageTransitions_From] FOREIGN KEY ([PipelineVersionId], [FromStageCode])
            REFERENCES [dbo].[Crm_PipelineStages] ([PipelineVersionId], [StageCode]),
        CONSTRAINT [FK_Crm_StageTransitions_To] FOREIGN KEY ([PipelineVersionId], [ToStageCode])
            REFERENCES [dbo].[Crm_PipelineStages] ([PipelineVersionId], [StageCode]),
        CONSTRAINT [CK_Crm_StageTransitions_NotSelf] CHECK ([FromStageCode] <> [ToStageCode])
    );
END;
GO

-- =========================================================================
-- 3. BỔ SUNG CỘT CHO BẢNG CRM HIỆN CÓ (§5.2)
-- =========================================================================
IF COL_LENGTH('dbo.Crm_Opportunities', 'PipelineId') IS NULL
    ALTER TABLE [dbo].[Crm_Opportunities] ADD [PipelineId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Crm_Opportunities', 'PipelineVersionId') IS NULL
    ALTER TABLE [dbo].[Crm_Opportunities] ADD [PipelineVersionId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Crm_Opportunities', 'StageCode') IS NULL
    ALTER TABLE [dbo].[Crm_Opportunities] ADD [StageCode] NVARCHAR(40) NULL;
IF COL_LENGTH('dbo.Crm_Opportunities', 'StageCategory') IS NULL
    ALTER TABLE [dbo].[Crm_Opportunities] ADD [StageCategory] NVARCHAR(10) NULL;
IF COL_LENGTH('dbo.Crm_Opportunities', 'StageEnteredAtUtc') IS NULL
    ALTER TABLE [dbo].[Crm_Opportunities] ADD [StageEnteredAtUtc] DATETIME2(7) NULL;
IF COL_LENGTH('dbo.Crm_Opportunities', 'ProgramId') IS NULL
    ALTER TABLE [dbo].[Crm_Opportunities] ADD [ProgramId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Crm_Opportunities', 'IntakeId') IS NULL
    ALTER TABLE [dbo].[Crm_Opportunities] ADD [IntakeId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Crm_Opportunities', 'WfInstanceId') IS NULL
    ALTER TABLE [dbo].[Crm_Opportunities] ADD [WfInstanceId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Crm_Opportunities', 'OriginOpportunityId') IS NULL
    ALTER TABLE [dbo].[Crm_Opportunities] ADD [OriginOpportunityId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Crm_Opportunities', 'IsProbabilityOverridden') IS NULL
    ALTER TABLE [dbo].[Crm_Opportunities] ADD [IsProbabilityOverridden] BIT NOT NULL
        CONSTRAINT [DF_Crm_Opportunities_ProbOverridden] DEFAULT 0;
IF COL_LENGTH('dbo.Crm_Opportunities', 'BrandCode') IS NULL
    ALTER TABLE [dbo].[Crm_Opportunities] ADD [BrandCode] NVARCHAR(50) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE [name] = 'FK_Crm_Opportunities_Pipeline')
    ALTER TABLE [dbo].[Crm_Opportunities] ADD CONSTRAINT [FK_Crm_Opportunities_Pipeline] FOREIGN KEY ([PipelineId]) REFERENCES [dbo].[Crm_Pipelines] ([Id]);
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE [name] = 'FK_Crm_Opportunities_PipelineVersion')
    ALTER TABLE [dbo].[Crm_Opportunities] ADD CONSTRAINT [FK_Crm_Opportunities_PipelineVersion] FOREIGN KEY ([PipelineVersionId]) REFERENCES [dbo].[Crm_PipelineVersions] ([Id]);
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE [name] = 'FK_Crm_Opportunities_Program')
    ALTER TABLE [dbo].[Crm_Opportunities] ADD CONSTRAINT [FK_Crm_Opportunities_Program] FOREIGN KEY ([ProgramId]) REFERENCES [dbo].[Crm_Programs] ([Id]);
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE [name] = 'FK_Crm_Opportunities_Intake')
    ALTER TABLE [dbo].[Crm_Opportunities] ADD CONSTRAINT [FK_Crm_Opportunities_Intake] FOREIGN KEY ([IntakeId]) REFERENCES [dbo].[Crm_Intakes] ([Id]);
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE [name] = 'FK_Crm_Opportunities_WfInstance')
    ALTER TABLE [dbo].[Crm_Opportunities] ADD CONSTRAINT [FK_Crm_Opportunities_WfInstance] FOREIGN KEY ([WfInstanceId]) REFERENCES [dbo].[Wf_Instances] ([Id]);
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE [name] = 'FK_Crm_Opportunities_Origin')
    ALTER TABLE [dbo].[Crm_Opportunities] ADD CONSTRAINT [FK_Crm_Opportunities_Origin] FOREIGN KEY ([OriginOpportunityId]) REFERENCES [dbo].[Crm_Opportunities] ([Id]);
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE [name] = 'CK_Crm_Opportunities_StageCategory')
    ALTER TABLE [dbo].[Crm_Opportunities] ADD CONSTRAINT [CK_Crm_Opportunities_StageCategory]
        CHECK ([StageCategory] IS NULL OR [StageCategory] IN (N'Open', N'OnHold', N'Won', N'Lost'));
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'IX_Crm_Opportunities_PipelineStage' AND [object_id] = OBJECT_ID('dbo.Crm_Opportunities'))
    CREATE INDEX [IX_Crm_Opportunities_PipelineStage] ON [dbo].[Crm_Opportunities] ([PipelineId], [StageCode])
        INCLUDE ([AssignedToUserId], [EstimatedValue], [OwningBranchId], [IntakeId]) WHERE [IsDeleted] = 0;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'UX_Crm_Opportunities_WfInstance' AND [object_id] = OBJECT_ID('dbo.Crm_Opportunities'))
    CREATE UNIQUE INDEX [UX_Crm_Opportunities_WfInstance] ON [dbo].[Crm_Opportunities] ([WfInstanceId]) WHERE [WfInstanceId] IS NOT NULL;
GO

-- BR: Wf_Instances.LegalEntityId NOT NULL ⇒ opportunity bắt buộc có pháp nhân và khối.
-- Chỉ siết khi không có dữ liệu thiếu (bảng CRM chưa có code ghi dữ liệu tại thời điểm A0).
IF EXISTS (SELECT 1 FROM sys.columns WHERE [object_id] = OBJECT_ID('dbo.Crm_Opportunities') AND [name] = 'OwningLegalEntityId' AND is_nullable = 1)
BEGIN
    IF NOT EXISTS (SELECT 1 FROM [dbo].[Crm_Opportunities] WHERE [OwningLegalEntityId] IS NULL OR [OwningBusinessUnitId] IS NULL)
    BEGIN
        ALTER TABLE [dbo].[Crm_Opportunities] ALTER COLUMN [OwningLegalEntityId] UNIQUEIDENTIFIER NOT NULL;
        ALTER TABLE [dbo].[Crm_Opportunities] ALTER COLUMN [OwningBusinessUnitId] UNIQUEIDENTIFIER NOT NULL;
    END
    ELSE
        PRINT 'WARNING: Crm_Opportunities có dòng thiếu pháp nhân/khối — chưa siết NOT NULL, cần backfill trước A2.';
END;
GO

IF COL_LENGTH('dbo.Crm_Leads', 'ProgramId') IS NULL
    ALTER TABLE [dbo].[Crm_Leads] ADD [ProgramId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Crm_Leads', 'PhoneE164') IS NULL
    ALTER TABLE [dbo].[Crm_Leads] ADD [PhoneE164] NVARCHAR(20) NULL;
IF COL_LENGTH('dbo.Crm_Leads', 'SubmitterRelation') IS NULL
    ALTER TABLE [dbo].[Crm_Leads] ADD [SubmitterRelation] NVARCHAR(10) NOT NULL
        CONSTRAINT [DF_Crm_Leads_SubmitterRelation] DEFAULT N'Self';
IF COL_LENGTH('dbo.Crm_Leads', 'ConsentSummary') IS NULL
    ALTER TABLE [dbo].[Crm_Leads] ADD [ConsentSummary] NVARCHAR(10) NOT NULL
        CONSTRAINT [DF_Crm_Leads_ConsentSummary] DEFAULT N'Unknown';
IF COL_LENGTH('dbo.Crm_Leads', 'MergedIntoLeadId') IS NULL
    ALTER TABLE [dbo].[Crm_Leads] ADD [MergedIntoLeadId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Crm_Leads', 'BrandCode') IS NULL
    ALTER TABLE [dbo].[Crm_Leads] ADD [BrandCode] NVARCHAR(50) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE [name] = 'FK_Crm_Leads_Program')
    ALTER TABLE [dbo].[Crm_Leads] ADD CONSTRAINT [FK_Crm_Leads_Program] FOREIGN KEY ([ProgramId]) REFERENCES [dbo].[Crm_Programs] ([Id]);
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE [name] = 'FK_Crm_Leads_MergedInto')
    ALTER TABLE [dbo].[Crm_Leads] ADD CONSTRAINT [FK_Crm_Leads_MergedInto] FOREIGN KEY ([MergedIntoLeadId]) REFERENCES [dbo].[Crm_Leads] ([Id]);
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE [name] = 'CK_Crm_Leads_SubmitterRelation')
    ALTER TABLE [dbo].[Crm_Leads] ADD CONSTRAINT [CK_Crm_Leads_SubmitterRelation] CHECK ([SubmitterRelation] IN (N'Self', N'Parent', N'Other'));
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE [name] = 'CK_Crm_Leads_ConsentSummary')
    ALTER TABLE [dbo].[Crm_Leads] ADD CONSTRAINT [CK_Crm_Leads_ConsentSummary] CHECK ([ConsentSummary] IN (N'Granted', N'Partial', N'Unknown', N'Withdrawn'));
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'IX_Crm_Leads_PhoneE164_BU' AND [object_id] = OBJECT_ID('dbo.Crm_Leads'))
    CREATE INDEX [IX_Crm_Leads_PhoneE164_BU] ON [dbo].[Crm_Leads] ([PhoneE164], [ScopeBusinessUnitId])
        INCLUDE ([Status], [LastInteractedAtUtc], [AssignedToUserId]) WHERE [PhoneE164] IS NOT NULL AND [IsDeleted] = 0;
GO

IF COL_LENGTH('dbo.Crm_LostReasons', 'PipelineId') IS NULL
    ALTER TABLE [dbo].[Crm_LostReasons] ADD [PipelineId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Crm_LostReasons', 'AppliesToStageCategory') IS NULL
    ALTER TABLE [dbo].[Crm_LostReasons] ADD [AppliesToStageCategory] NVARCHAR(10) NOT NULL
        CONSTRAINT [DF_Crm_LostReasons_AppliesTo] DEFAULT N'Lost';
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE [name] = 'FK_Crm_LostReasons_Pipeline')
    ALTER TABLE [dbo].[Crm_LostReasons] ADD CONSTRAINT [FK_Crm_LostReasons_Pipeline] FOREIGN KEY ([PipelineId]) REFERENCES [dbo].[Crm_Pipelines] ([Id]);
GO

-- Lý do Lost dùng chung (§11.2). REROUTED: đổi chương trình/nước (BR-CRM-024).
MERGE [dbo].[Crm_LostReasons] AS target
USING (VALUES
    (N'REROUTED',             N'Other',           N'Chuyển sang chương trình / quốc gia khác',  10),
    (N'VISA_REFUSED_PRIOR',   N'VisaRequirement', N'Từng bị từ chối visa, không đủ điều kiện',   20),
    (N'FINANCE_INSUFFICIENT', N'Family',          N'Không đủ điều kiện tài chính',               30),
    (N'CHOSE_COMPETITOR',     N'Competitor',      N'Chọn đơn vị khác',                           40),
    (N'NO_RESPONSE',          N'Other',           N'Không liên lạc được / không phản hồi',      50),
    (N'PLAN_POSTPONED',       N'Family',          N'Hoãn kế hoạch du học',                       60)
) AS src ([Code], [Category], [ReasonText], [OrderIndex])
ON (target.[Code] = src.[Code])
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Category], [ReasonText], [OrderIndex], [IsActive], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Category], src.[ReasonText], src.[OrderIndex], 1, SYSUTCDATETIME());
GO

-- =========================================================================
-- 4. CHECKLIST THEO CƠ HỘI
-- =========================================================================
IF OBJECT_ID('dbo.Crm_OpportunityChecklistItems', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_OpportunityChecklistItems] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_OpportunityChecklistItems_Id] DEFAULT NEWSEQUENTIALID(),
        [OpportunityId] UNIQUEIDENTIFIER NOT NULL,
        [TemplateId] UNIQUEIDENTIFIER NOT NULL,
        [ItemCode] NVARCHAR(50) NOT NULL,
        [Status] NVARCHAR(10) NOT NULL CONSTRAINT [DF_Crm_OpportunityChecklistItems_Status] DEFAULT N'Pending',
        [DocumentId] UNIQUEIDENTIFIER NULL,
        [WaiveReason] NVARCHAR(500) NULL,
        [CompletedByUserId] UNIQUEIDENTIFIER NULL,
        [CompletedAtUtc] DATETIME2(7) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT [DF_Crm_OpportunityChecklistItems_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Crm_OpportunityChecklistItems] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_Crm_OpportunityChecklistItems] UNIQUE ([OpportunityId], [TemplateId], [ItemCode]),
        CONSTRAINT [FK_Crm_OpportunityChecklistItems_Opportunity] FOREIGN KEY ([OpportunityId]) REFERENCES [dbo].[Crm_Opportunities] ([Id]),
        CONSTRAINT [FK_Crm_OpportunityChecklistItems_Template] FOREIGN KEY ([TemplateId]) REFERENCES [dbo].[Crm_ChecklistTemplates] ([Id]),
        CONSTRAINT [FK_Crm_OpportunityChecklistItems_Document] FOREIGN KEY ([DocumentId]) REFERENCES [dbo].[Doc_Documents] ([Id]),
        CONSTRAINT [CK_Crm_OpportunityChecklistItems_Status] CHECK ([Status] IN (N'Pending', N'Done', N'Waived')),
        CONSTRAINT [CK_Crm_OpportunityChecklistItems_Waive] CHECK ([Status] <> N'Waived' OR LEN(ISNULL([WaiveReason], N'')) > 0)
    );
END;
GO

-- =========================================================================
-- 5. GÓC NHÌN ĐÃ LƯU DÙNG CHUNG (CR-SYS-01)
-- =========================================================================
IF OBJECT_ID('dbo.System_SavedViews', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[System_SavedViews] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_System_SavedViews_Id] DEFAULT NEWSEQUENTIALID(),
        [WorkspaceKey] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(150) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [ViewType] NVARCHAR(20) NOT NULL CONSTRAINT [DF_System_SavedViews_ViewType] DEFAULT N'List',
        [OwnerUserId] UNIQUEIDENTIFIER NOT NULL,
        [Visibility] NVARCHAR(20) NOT NULL CONSTRAINT [DF_System_SavedViews_Visibility] DEFAULT N'Private',
        [VisibilityLegalEntityId] UNIQUEIDENTIFIER NULL,
        [VisibilityBusinessUnitId] UNIQUEIDENTIFIER NULL,
        [VisibilityBranchId] UNIQUEIDENTIFIER NULL,
        [ContextId] UNIQUEIDENTIFIER NULL,
        [ConfigJson] NVARCHAR(MAX) NOT NULL,
        [IsDefault] BIT NOT NULL CONSTRAINT [DF_System_SavedViews_IsDefault] DEFAULT 0,
        [IsPinned] BIT NOT NULL CONSTRAINT [DF_System_SavedViews_IsPinned] DEFAULT 1,
        [DisplayOrder] INT NOT NULL CONSTRAINT [DF_System_SavedViews_DisplayOrder] DEFAULT 0,
        [IsSystem] BIT NOT NULL CONSTRAINT [DF_System_SavedViews_IsSystem] DEFAULT 0,
        [IsDeleted] BIT NOT NULL CONSTRAINT [DF_System_SavedViews_IsDeleted] DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT [DF_System_SavedViews_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_System_SavedViews] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_System_SavedViews_Owner] FOREIGN KEY ([OwnerUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [FK_System_SavedViews_LegalEntity] FOREIGN KEY ([VisibilityLegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_System_SavedViews_BusinessUnit] FOREIGN KEY ([VisibilityBusinessUnitId]) REFERENCES [dbo].[Org_BusinessUnits] ([Id]),
        CONSTRAINT [FK_System_SavedViews_Branch] FOREIGN KEY ([VisibilityBranchId]) REFERENCES [dbo].[Org_Branches] ([Id]),
        CONSTRAINT [CK_System_SavedViews_ViewType] CHECK ([ViewType] IN (N'List', N'Kanban')),
        CONSTRAINT [CK_System_SavedViews_Visibility] CHECK (
            ([Visibility] IN (N'Private', N'Global') AND [VisibilityLegalEntityId] IS NULL AND [VisibilityBusinessUnitId] IS NULL AND [VisibilityBranchId] IS NULL) OR
            ([Visibility] = N'BusinessUnit' AND [VisibilityLegalEntityId] IS NOT NULL AND [VisibilityBusinessUnitId] IS NOT NULL AND [VisibilityBranchId] IS NULL) OR
            ([Visibility] = N'Branch' AND [VisibilityLegalEntityId] IS NOT NULL AND [VisibilityBranchId] IS NOT NULL)),
        CONSTRAINT [CK_System_SavedViews_ConfigJson] CHECK (ISJSON([ConfigJson]) = 1)
    );
    CREATE INDEX [IX_System_SavedViews_Workspace_Owner] ON [dbo].[System_SavedViews] ([WorkspaceKey], [OwnerUserId], [IsDeleted]);
    CREATE INDEX [IX_System_SavedViews_Workspace_Visibility] ON [dbo].[System_SavedViews] ([WorkspaceKey], [Visibility], [IsDeleted]);
END;
GO

-- =========================================================================
-- 6. QUYỀN CRM PHASE A (§8.1) — privacy.* đăng ký cùng module PRIVACY ở A5
-- =========================================================================
DECLARE @CrmPhaseAPermissions TABLE ([Code] NVARCHAR(100), [Name] NVARCHAR(200), [Module] NVARCHAR(50), [Description] NVARCHAR(500));
INSERT INTO @CrmPhaseAPermissions VALUES
('crm.program.view',       N'Xem chương trình & kỳ nhập học',     'CRM', N'Xem danh mục chương trình và kỳ nhập học'),
('crm.program.manage',     N'Quản trị chương trình & kỳ nhập học', 'CRM', N'Tạo/sửa chương trình (Global) và kỳ nhập học (theo khối)'),
('crm.pipeline.view',      N'Xem cấu hình pipeline',              'CRM', N'Xem pipeline, stage, điều kiện chuyển stage'),
('crm.pipeline.configure', N'Soạn cấu hình pipeline',             'CRM', N'Tạo/sửa bản nháp, gửi duyệt, chuyển dữ liệu sang phiên bản mới (theo khối)'),
('crm.pipeline.publish',   N'Xuất bản pipeline',                  'CRM', N'Xuất bản, từ chối hoặc ngừng pipeline'),
('crm.opportunity.win',    N'Chốt cơ hội thành công',             'CRM', N'Chuyển cơ hội sang stage thành công (Won)'),
('crm.stage.override',     N'Vượt điều kiện stage',               'CRM', N'Chuyển stage khi chưa đạt điều kiện, bắt buộc lý do'),
('crm.checklist.manage',   N'Quản trị checklist CRM',             'CRM', N'Quản lý mẫu checklist dùng trong điều kiện stage'),
('crm.view.share',         N'Chia sẻ góc nhìn CRM',               'CRM', N'Chia sẻ góc nhìn cho chi nhánh/khối trong phạm vi'),
('crm.view.share.global',  N'Chia sẻ góc nhìn CRM toàn hệ thống', 'CRM', N'Chia sẻ góc nhìn cho mọi người dùng CRM'),
('crm.lead.merge',         N'Hợp nhất lead',                      'CRM', N'Hợp nhất các lead trùng cùng một khối'),
('crm.duplicate.override', N'Vượt quy tắc trùng lặp',             'CRM', N'Tạo bản ghi khi quy tắc trùng lặp ở mức Chặn'),
('crm.consent.view',       N'Xem đồng ý liên lạc',                'CRM', N'Xem trạng thái và lịch sử đồng ý xử lý dữ liệu của khách'),
('crm.consent.manage',     N'Ghi nhận đồng ý liên lạc',           'CRM', N'Ghi nhận đồng ý / rút lại thay khách hàng');

MERGE [dbo].[Identity_Permissions] AS target
USING @CrmPhaseAPermissions AS src
ON (target.[Code] = src.[Code])
WHEN MATCHED THEN
    UPDATE SET target.[Name] = src.[Name], target.[Module] = src.[Module], target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Module], [Description], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Module], src.[Description], SYSUTCDATETIME());
GO

DECLARE @AdminGroupId UNIQUEIDENTIFIER;
SELECT TOP 1 @AdminGroupId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS';
IF @AdminGroupId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Code] IN ('crm.program.view', 'crm.program.manage', 'crm.pipeline.view', 'crm.pipeline.configure', 'crm.pipeline.publish',
                       'crm.opportunity.win', 'crm.stage.override', 'crm.checklist.manage', 'crm.view.share', 'crm.view.share.global',
                       'crm.lead.merge', 'crm.duplicate.override', 'crm.consent.view', 'crm.consent.manage')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
                      WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
END;
GO

-- Feature registry (FND-04)
IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL
BEGIN
    DECLARE @Features TABLE ([Id] UNIQUEIDENTIFIER, [Code] NVARCHAR(100), [Name] NVARCHAR(200), [Description] NVARCHAR(500),
                             [RoutePath] NVARCHAR(200), [ApiEndpoint] NVARCHAR(250), [ComponentKey] NVARCHAR(100), [Icon] NVARCHAR(100),
                             [OrderIndex] INT, [SupportedActions] NVARCHAR(500));
    INSERT INTO @Features VALUES
    ('F1000000-0000-0000-0000-000000000112', 'crm.programs.catalog',   N'Chương trình & Kỳ nhập học', N'Danh mục chương trình, kỳ nhập học, sản phẩm liên kết (FEAT-28)', '/crm/admin/programs',  '/api/v1/crm/programs',          'CrmProgramsPage',         'GraduationCap', 120, '["view","create","edit"]'),
    ('F1000000-0000-0000-0000-000000000113', 'crm.pipelines.designer', N'Cấu hình Pipeline',          N'Thiết kế pipeline có phiên bản, Draft → Publish (FEAT-12)',     '/crm/admin/pipelines', '/api/v1/crm/pipelines',         'CrmPipelineDesignerPage', 'Workflow',      130, '["view","create","edit","approve"]'),
    ('F1000000-0000-0000-0000-000000000114', 'crm.pipelines.gating',   N'Điều kiện chuyển Stage',     N'Trường bắt buộc, checklist, guidance theo stage (FEAT-13)',     NULL,                   '/api/v1/crm/opportunities',     NULL,                      'ShieldCheck',   140, '["view","edit"]'),
    ('F1000000-0000-0000-0000-000000000115', 'crm.views.saved',        N'Góc nhìn CRM',               N'Kanban/List theo pipeline, góc nhìn chia sẻ (FEAT-26)',         NULL,                   '/api/v1/system/saved-views',    NULL,                      'LayoutGrid',    150, '["view","create","edit","delete"]'),
    ('F1000000-0000-0000-0000-000000000116', 'crm.leads.household',    N'Gia đình học sinh',          N'Học sinh, phụ huynh, người chi trả ở cấp lead (FEAT-23)',       NULL,                   '/api/v1/crm/leads',             NULL,                      'Users',         160, '["view","create","edit"]'),
    ('F1000000-0000-0000-0000-000000000117', 'crm.leads.merge',        N'Trùng lặp & Hợp nhất Lead',  N'Quy tắc trùng lặp cấu hình, hợp nhất lead (FEAT-34)',           NULL,                   '/api/v1/crm/leads/merge',       NULL,                      'Merge',         170, '["view","edit"]'),
    ('F1000000-0000-0000-0000-000000000118', 'crm.consent.ledger',     N'Đồng ý liên lạc',            N'Ghi nhận và tra cứu đồng ý xử lý dữ liệu (FEAT-22)',            NULL,                   '/api/v1/privacy/consents',      NULL,                      'BadgeCheck',    180, '["view","create"]');

    MERGE [dbo].[System_Features] AS target
    USING (SELECT f.*, m.[Id] AS [ModuleId] FROM @Features f JOIN [dbo].[System_Modules] m ON m.[Code] = 'CRM') AS src
    ON (target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description], target.[RoutePath] = src.[RoutePath],
                   target.[ApiEndpoint] = src.[ApiEndpoint], target.[ComponentKey] = src.[ComponentKey], target.[Icon] = src.[Icon],
                   target.[OrderIndex] = src.[OrderIndex], target.[SupportedActions] = src.[SupportedActions], target.[ModuleId] = src.[ModuleId]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey], [Icon], [OrderIndex],
                [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
        VALUES (src.[Id], src.[ModuleId], src.[Code], src.[Name], src.[Description], 'Screen', src.[RoutePath], src.[ApiEndpoint], src.[ComponentKey],
                src.[Icon], src.[OrderIndex], src.[SupportedActions], 'Active', 'Operations', 'Internal', 1, SYSUTCDATETIME());
END;
GO

PRINT '--- Migration 20261127_0071 completed ---';
GO
