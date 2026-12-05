-- =========================================================================
-- MIGRATION: 20261126_0063_HrmOffboardingE5.sql
-- Module: HRM — E5.1 Nghỉ việc (docs/hrm/HRM_OFFBOARDING_E5_DESIGN.md)
-- Mô tả:
--   1. Hồ sơ nghỉ việc Hrm_OffboardingCases (đơn → duyệt → ghi nhận → đóng).
--   2. Chuỗi duyệt cấu hình được, dùng chung theo mã quy trình: Hrm_ApprovalChains / Hrm_ApprovalChainSteps;
--      bước duyệt của từng đơn: Hrm_ApprovalTasks (người duyệt được giải lúc gửi đơn).
--   3. Hàng đợi email dùng chung Sys_EmailMessages.
--   4. Hrm_Employments: lý do nghỉ theo danh mục, được tái tuyển dụng, liên kết hồ sơ nghỉ việc.
--   5. Quyền E5; nhóm ALL_STAFF ("Toàn bộ nhân viên") + tự thêm mọi tài khoản đã gắn hồ sơ nhân sự;
--      chuỗi duyệt mặc định OFFBOARDING: Quản lý trực tiếp → HR (bước HR được sửa ngày nghỉ, chọn khóa tài khoản).
-- Safety: Idempotent, không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

-- =========================================================================
-- PHẦN 1: BẢNG
-- =========================================================================
IF OBJECT_ID('dbo.Hrm_OffboardingCases', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_OffboardingCases] (
        [Id] UNIQUEIDENTIFIER NOT NULL,
        [CaseNumber] NVARCHAR(60) NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [EmploymentId] UNIQUEIDENTIFIER NOT NULL,
        [Channel] NVARCHAR(20) NOT NULL,
        [Status] NVARCHAR(20) NOT NULL,
        [SubmittedDate] DATE NOT NULL,
        [RequestedLastDay] DATE NOT NULL,
        [ApprovedLastDay] DATE NULL,
        [TerminationReasonId] UNIQUEIDENTIFIER NOT NULL,
        [ReasonNote] NVARCHAR(1000) NULL,
        [RehireEligible] BIT NOT NULL,
        [ExitInterviewRequired] BIT NOT NULL,
        [ExitInterviewWaiverReason] NVARCHAR(500) NULL,
        [AccountLockMode] NVARCHAR(20) NULL,
        [AccountLockedAtUtc] DATETIME2(7) NULL,
        [LetterDocumentId] UNIQUEIDENTIFIER NULL,
        [LetterFileName] NVARCHAR(260) NULL,
        [CurrentStepNo] INT NULL,
        [WorkflowInstanceId] UNIQUEIDENTIFIER NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [SubmittedByUserId] UNIQUEIDENTIFIER NULL,
        [SubmittedAtUtc] DATETIME2(7) NULL,
        [DecidedByUserId] UNIQUEIDENTIFIER NULL,
        [DecidedAtUtc] DATETIME2(7) NULL,
        [DecisionComment] NVARCHAR(1000) NULL,
        [RecordedAtUtc] DATETIME2(7) NULL,
        [UndoJson] NVARCHAR(MAX) NULL,
        [CancelledByUserId] UNIQUEIDENTIFIER NULL,
        [CancelledAtUtc] DATETIME2(7) NULL,
        [CancelReason] NVARCHAR(1000) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_OffboardingCases] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_OffboardingCases_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Hrm_OffboardingCases_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Hrm_OffboardingCases_Employment] FOREIGN KEY ([EmploymentId]) REFERENCES [dbo].[Hrm_Employments] ([Id]),
        CONSTRAINT [FK_Hrm_OffboardingCases_Reason] FOREIGN KEY ([TerminationReasonId]) REFERENCES [dbo].[Hrm_TerminationReasons] ([Id])
    );
    CREATE UNIQUE INDEX [UX_Hrm_OffboardingCases_Number] ON [dbo].[Hrm_OffboardingCases] ([LegalEntityId], [CaseNumber]);
    CREATE INDEX [IX_Hrm_OffboardingCases_Employment_Status] ON [dbo].[Hrm_OffboardingCases] ([EmploymentId], [Status]);
    -- Mỗi quan hệ lao động chỉ có một hồ sơ đang mở
    CREATE UNIQUE INDEX [UX_Hrm_OffboardingCases_OpenPerEmployment] ON [dbo].[Hrm_OffboardingCases] ([EmploymentId])
        WHERE [Status] IN (N'Draft', N'InApproval', N'Recorded');
END;
GO

IF OBJECT_ID('dbo.Hrm_ApprovalChains', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_ApprovalChains] (
        [Id] UNIQUEIDENTIFIER NOT NULL,
        [ProcessCode] NVARCHAR(40) NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [IsActive] BIT NOT NULL CONSTRAINT [DF_Hrm_ApprovalChains_IsActive] DEFAULT 1,
        [CreatedAtUtc] DATETIME2(7) NOT NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_ApprovalChains] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_ApprovalChains_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id])
    );
    -- Một chuỗi cho mỗi (quy trình, phạm vi)
    CREATE UNIQUE INDEX [UX_Hrm_ApprovalChains_Process_Scope] ON [dbo].[Hrm_ApprovalChains] ([ProcessCode], [LegalEntityId]) WHERE [LegalEntityId] IS NOT NULL;
    CREATE UNIQUE INDEX [UX_Hrm_ApprovalChains_Process_Group] ON [dbo].[Hrm_ApprovalChains] ([ProcessCode]) WHERE [LegalEntityId] IS NULL;
END;
GO

IF OBJECT_ID('dbo.Hrm_ApprovalChainSteps', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_ApprovalChainSteps] (
        [Id] UNIQUEIDENTIFIER NOT NULL,
        [ChainId] UNIQUEIDENTIFIER NOT NULL,
        [StepNo] INT NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [ApproverType] NVARCHAR(30) NOT NULL,
        [ApproverRefId] UNIQUEIDENTIFIER NULL,
        [WhenMissing] NVARCHAR(20) NOT NULL,
        [SkipIfSameAsRequesterOrPrevious] BIT NOT NULL,
        [CanAdjustOutcome] BIT NOT NULL,
        [DueDays] INT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_ApprovalChainSteps] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_ApprovalChainSteps_Chain] FOREIGN KEY ([ChainId]) REFERENCES [dbo].[Hrm_ApprovalChains] ([Id]) ON DELETE CASCADE
    );
    CREATE INDEX [IX_Hrm_ApprovalChainSteps_Chain] ON [dbo].[Hrm_ApprovalChainSteps] ([ChainId], [StepNo]);
END;
GO

IF OBJECT_ID('dbo.Hrm_ApprovalTasks', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_ApprovalTasks] (
        [Id] UNIQUEIDENTIFIER NOT NULL,
        [ProcessCode] NVARCHAR(40) NOT NULL,
        [EntityId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [StepNo] INT NOT NULL,
        [StepName] NVARCHAR(200) NOT NULL,
        [ApproverType] NVARCHAR(30) NOT NULL,
        [ApproverUserId] UNIQUEIDENTIFIER NULL,
        [ApproverPermission] NVARCHAR(100) NULL,
        [ApproverDisplay] NVARCHAR(300) NULL,
        [CanAdjustOutcome] BIT NOT NULL,
        [Status] NVARCHAR(20) NOT NULL,
        [ActivatedAtUtc] DATETIME2(7) NULL,
        [DueAtUtc] DATETIME2(7) NULL,
        [DueDays] INT NULL,
        [DecidedByUserId] UNIQUEIDENTIFIER NULL,
        [DecidedAtUtc] DATETIME2(7) NULL,
        [Comment] NVARCHAR(1000) NULL,
        [Note] NVARCHAR(500) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_ApprovalTasks] PRIMARY KEY CLUSTERED ([Id])
    );
    CREATE INDEX [IX_Hrm_ApprovalTasks_Entity] ON [dbo].[Hrm_ApprovalTasks] ([ProcessCode], [EntityId], [StepNo]);
    CREATE INDEX [IX_Hrm_ApprovalTasks_Inbox] ON [dbo].[Hrm_ApprovalTasks] ([Status], [ApproverUserId]);
END;
GO

IF OBJECT_ID('dbo.Sys_EmailMessages', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Sys_EmailMessages] (
        [Id] UNIQUEIDENTIFIER NOT NULL,
        [ToAddress] NVARCHAR(320) NOT NULL,
        [ToName] NVARCHAR(200) NULL,
        [ToUserId] UNIQUEIDENTIFIER NULL,
        [Subject] NVARCHAR(400) NOT NULL,
        [BodyHtml] NVARCHAR(MAX) NOT NULL,
        [Category] NVARCHAR(60) NOT NULL,
        [RelatedEntityType] NVARCHAR(60) NULL,
        [RelatedEntityId] UNIQUEIDENTIFIER NULL,
        [Status] NVARCHAR(20) NOT NULL,
        [Attempts] INT NOT NULL,
        [LastError] NVARCHAR(1000) NULL,
        [SentAtUtc] DATETIME2(7) NULL,
        [NextAttemptAtUtc] DATETIME2(7) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Sys_EmailMessages] PRIMARY KEY CLUSTERED ([Id])
    );
    CREATE INDEX [IX_Sys_EmailMessages_Queue] ON [dbo].[Sys_EmailMessages] ([Status], [NextAttemptAtUtc]);
END;
GO

IF COL_LENGTH('dbo.Hrm_Employments', 'TerminationReasonId') IS NULL
    ALTER TABLE [dbo].[Hrm_Employments] ADD [TerminationReasonId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Hrm_Employments', 'RehireEligible') IS NULL
    ALTER TABLE [dbo].[Hrm_Employments] ADD [RehireEligible] BIT NULL;
IF COL_LENGTH('dbo.Hrm_Employments', 'OffboardingCaseId') IS NULL
    ALTER TABLE [dbo].[Hrm_Employments] ADD [OffboardingCaseId] UNIQUEIDENTIFIER NULL;
GO

-- =========================================================================
-- PHẦN 2: QUYỀN (Rule 40)
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('hrm.self.offboarding.create', N'Tự tạo đơn nghỉ việc',            'HRM', N'Nhân viên tự tạo / gửi / rút đơn nghỉ việc của chính mình và điền phiếu phỏng vấn nghỉ việc'),
    ('hrm.offboarding.view',        N'Xem hồ sơ nghỉ việc',             'HRM', N'Xem danh sách và chi tiết hồ sơ nghỉ việc trong pháp nhân'),
    ('hrm.offboarding.manage',      N'Quản lý nghỉ việc',               'HRM', N'HR tạo nghỉ việc trực tiếp (không qua duyệt), sửa ngày, hủy nghỉ việc, đổi người duyệt'),
    ('hrm.offboarding.import',      N'Nhập nghỉ việc từ file',          'HRM', N'Nhập danh sách nghỉ việc từ file Excel'),
    ('hrm.offboarding.approve',     N'Duyệt đơn nghỉ việc (theo quyền)', 'HRM', N'Duyệt các bước loại "theo quyền" và nhận đơn được chuyển lên khi không tìm được người duyệt'),
    ('hrm.offboarding.config',      N'Thiết lập quy trình duyệt',       'HRM', N'Thiết lập chuỗi duyệt cho các quy trình HRM (nghỉ việc…)')
) AS src ([Code], [Name], [Module], [Description])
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
    WHERE p.[Code] IN ('hrm.self.offboarding.create', 'hrm.offboarding.view', 'hrm.offboarding.manage', 'hrm.offboarding.import',
                       'hrm.offboarding.approve', 'hrm.offboarding.config')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
                      WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
END;
GO

-- =========================================================================
-- PHẦN 3: NHÓM "TOÀN BỘ NHÂN VIÊN" (PO 26/11/2026)
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ALL_STAFF')
    INSERT INTO [dbo].[Identity_UserGroups] ([Id], [Code], [Name], [Description], [ScopeType], [IsSystem], [IsActive], [CreatedAtUtc])
    VALUES (NEWID(), 'ALL_STAFF', N'Toàn bộ nhân viên',
            N'Mọi tài khoản đã gắn hồ sơ nhân sự — quyền tự phục vụ (đơn nghỉ việc, phiếu phỏng vấn nghỉ việc…). Hệ thống tự thêm khi gắn tài khoản.',
            'Global', 1, 1, SYSUTCDATETIME());
GO

DECLARE @AllStaffId UNIQUEIDENTIFIER;
SELECT TOP 1 @AllStaffId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ALL_STAFF';

INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
SELECT @AllStaffId, p.[Id], SYSUTCDATETIME()
FROM [dbo].[Identity_Permissions] p
WHERE p.[Code] = 'hrm.self.offboarding.create'
  AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp WHERE ugp.[UserGroupId] = @AllStaffId AND ugp.[PermissionId] = p.[Id]);

INSERT INTO [dbo].[Identity_UserGroupMembers] ([Id], [UserId], [UserGroupId], [AssignedAtUtc])
SELECT NEWID(), e.[UserId], @AllStaffId, SYSUTCDATETIME()
FROM (SELECT DISTINCT [UserId] FROM [dbo].[Hrm_Employees] WHERE [UserId] IS NOT NULL AND [IsDeleted] = 0) e
WHERE EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = e.[UserId])
  AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupMembers] m WHERE m.[UserGroupId] = @AllStaffId AND m.[UserId] = e.[UserId]);
GO

-- =========================================================================
-- PHẦN 4: CHUỖI DUYỆT MẶC ĐỊNH CHO NGHỈ VIỆC (chung tập đoàn)
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_ApprovalChains] WHERE [ProcessCode] = 'OFFBOARDING' AND [LegalEntityId] IS NULL)
BEGIN
    DECLARE @ChainId UNIQUEIDENTIFIER = 'C5000000-0000-0000-0000-000000005601';
    INSERT INTO [dbo].[Hrm_ApprovalChains] ([Id], [ProcessCode], [LegalEntityId], [Name], [IsActive], [CreatedAtUtc])
    VALUES (@ChainId, 'OFFBOARDING', NULL, N'Duyệt đơn nghỉ việc (mặc định)', 1, SYSUTCDATETIME());

    INSERT INTO [dbo].[Hrm_ApprovalChainSteps]
        ([Id], [ChainId], [StepNo], [Name], [ApproverType], [ApproverRefId], [WhenMissing], [SkipIfSameAsRequesterOrPrevious], [CanAdjustOutcome], [DueDays], [CreatedAtUtc])
    VALUES
        (NEWID(), @ChainId, 1, N'Quản lý trực tiếp', 'DirectManager', NULL, 'Skip', 1, 0, 3, SYSUTCDATETIME()),
        (NEWID(), @ChainId, 2, N'Phòng Nhân sự',     'Permission',    NULL, 'Escalate', 1, 1, 3, SYSUTCDATETIME());
END;
GO

PRINT '--- Migration 20261126_0063 completed ---';
GO
