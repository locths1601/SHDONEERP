-- =========================================================================
-- MIGRATION: 20261115_0042_TaskManagementModule.sql
-- Module: TASK — Quản lý công việc nhân viên SHD
-- Nguồn nghiệp vụ: docs/task/TASK_MODULE_BUSINESS_ANALYSIS_V1.md
-- Mô tả:
--   1. Đăng ký module TASK + phụ thuộc + feature.
--   2. Bảng: Task_RelationEntityTypes (danh mục loại đầu mối/liên kết — mở rộng bằng seed),
--      Task_Tasks, Task_TaskRelations, Task_TaskWorkLogs, Task_TaskHistories,
--      Task_Recurrences, Task_RecurrenceRelations, Task_ReviewRules.
--   3. Hàm phạm vi dữ liệu: fn_Task_SubordinateUsers, fn_Task_ManageLegalEntities,
--      fn_Task_IsGlobalManager, fn_Task_VisibleTasks, fn_Task_VisibleUsers.
--   4. SP đọc: Task GetPaged/GetById/MyDay, Workload, Report Period, Recurrence, ReviewRule,
--      RelationType, RelationTarget search.
--   5. Quyền task.* + cấp ADMINISTRATORS.
-- Safety: Idempotent, ZERO NOLOCK, fail-closed với @CurrentUserId NULL hoặc User Inactive.
-- =========================================================================

PRINT '--- Migration 20261115_0042: Task Management Module ---';
GO

-- =========================================================================
-- PHẦN 1: ĐĂNG KÝ MODULE
-- =========================================================================
IF OBJECT_ID('dbo.System_Modules', 'U') IS NOT NULL
BEGIN
    MERGE [dbo].[System_Modules] AS target
    USING (SELECT
        CAST('E1000000-0000-0000-0000-000000000042' AS UNIQUEIDENTIFIER) AS [Id],
        'TASK' AS [Code],
        N'Quản lý công việc (Task)' AS [Name],
        N'Công việc trong ngày, định kỳ, đầu mối, rà soát/phê duyệt, workload và báo cáo ngày/tuần/tháng' AS [Description],
        '1.0.0' AS [Version], 15 AS [OrderIndex], 'ListTodo' AS [Icon], 'Active' AS [Status]) AS src
    ON (target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description], target.[Version] = src.[Version],
                   target.[OrderIndex] = src.[OrderIndex], target.[Icon] = src.[Icon], target.[Status] = src.[Status]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [Code], [Name], [Description], [Version], [OrderIndex], [Icon], [Status], [IsActive], [CreatedAtUtc])
        VALUES (src.[Id], src.[Code], src.[Name], src.[Description], src.[Version], src.[OrderIndex], src.[Icon], src.[Status], 1, SYSUTCDATETIME());
END;
GO

IF OBJECT_ID('dbo.System_ModuleDependencies', 'U') IS NOT NULL
BEGIN
    DECLARE @Deps TABLE ([ModuleCode] NVARCHAR(50), [DependsOnCode] NVARCHAR(50));
    INSERT INTO @Deps VALUES ('TASK', 'IDENTITY'), ('TASK', 'ORGANIZATION'), ('TASK', 'HRM');

    MERGE [dbo].[System_ModuleDependencies] AS target
    USING (
        SELECT m1.[Id] AS [ModuleId], m2.[Id] AS [DependsOnModuleId]
        FROM @Deps d
        JOIN [dbo].[System_Modules] m1 ON m1.[Code] = d.[ModuleCode]
        JOIN [dbo].[System_Modules] m2 ON m2.[Code] = d.[DependsOnCode]
    ) AS src
    ON (target.[ModuleId] = src.[ModuleId] AND target.[DependsOnModuleId] = src.[DependsOnModuleId])
    WHEN NOT MATCHED THEN
        INSERT ([ModuleId], [DependsOnModuleId], [DependencyType], [MinVersion], [CreatedAtUtc])
        VALUES (src.[ModuleId], src.[DependsOnModuleId], 'Required', '1.0.0', SYSUTCDATETIME());
END;
GO

-- =========================================================================
-- PHẦN 2: BẢNG
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Task_RelationEntityTypes')
BEGIN
    CREATE TABLE [dbo].[Task_RelationEntityTypes] (
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(150) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [CanBeContact] BIT NOT NULL CONSTRAINT DF_Task_RelationEntityTypes_CanBeContact DEFAULT 1,
        -- 1 = tra cứu được thực thể trong hệ thống (sp_Task_RelationTarget_Search); 0 = nhập tự do
        [HasLookup] BIT NOT NULL CONSTRAINT DF_Task_RelationEntityTypes_HasLookup DEFAULT 1,
        [Icon] NVARCHAR(50) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Task_RelationEntityTypes_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Task_RelationEntityTypes_IsActive DEFAULT 1,
        CONSTRAINT [PK_Task_RelationEntityTypes] PRIMARY KEY CLUSTERED ([Code] ASC)
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Task_Recurrences')
BEGIN
    CREATE TABLE [dbo].[Task_Recurrences] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Task_Recurrences_Id DEFAULT NEWSEQUENTIALID(),
        [Title] NVARCHAR(300) NOT NULL,
        [Description] NVARCHAR(4000) NULL,
        [Priority] NVARCHAR(20) NOT NULL CONSTRAINT DF_Task_Recurrences_Priority DEFAULT N'Normal',
        [EstimatedHours] DECIMAL(6,2) NULL,
        [DueAfterDays] INT NULL,
        [AssigneeUserId] UNIQUEIDENTIFIER NOT NULL,
        [OrgUnitId] UNIQUEIDENTIFIER NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Frequency] NVARCHAR(20) NOT NULL,
        [Sessions] NVARCHAR(50) NOT NULL,
        [DaysOfWeek] NVARCHAR(30) NULL,
        [DaysOfMonth] NVARCHAR(150) NULL,
        [WorkingDaysOnly] BIT NOT NULL CONSTRAINT DF_Task_Recurrences_WorkingDaysOnly DEFAULT 0,
        [StartDate] DATE NOT NULL,
        [EndDate] DATE NULL,
        [GenerateAheadDays] INT NOT NULL CONSTRAINT DF_Task_Recurrences_GenerateAheadDays DEFAULT 7,
        [LastGeneratedDate] DATE NULL,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Task_Recurrences_IsActive DEFAULT 1,
        [RequiresReviewOverride] BIT NULL,
        [ReviewerUserId] UNIQUEIDENTIFIER NULL,
        [RequiresApprovalOverride] BIT NULL,
        [ApproverUserId] UNIQUEIDENTIFIER NULL,
        [IsDeleted] BIT NOT NULL CONSTRAINT DF_Task_Recurrences_IsDeleted DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Task_Recurrences_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Task_Recurrences] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Task_Recurrences_Assignee] FOREIGN KEY ([AssigneeUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [CK_Task_Recurrences_Frequency] CHECK ([Frequency] IN (N'Daily', N'Weekly', N'Monthly')),
        CONSTRAINT [CK_Task_Recurrences_Period] CHECK ([EndDate] IS NULL OR [EndDate] >= [StartDate])
    );
    CREATE NONCLUSTERED INDEX [IX_Task_Recurrences_Assignee] ON [dbo].[Task_Recurrences] ([AssigneeUserId]) WHERE [IsDeleted] = 0;
    CREATE NONCLUSTERED INDEX [IX_Task_Recurrences_Active] ON [dbo].[Task_Recurrences] ([IsActive], [LastGeneratedDate]) WHERE [IsDeleted] = 0;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Task_RecurrenceRelations')
BEGIN
    CREATE TABLE [dbo].[Task_RecurrenceRelations] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Task_RecurrenceRelations_Id DEFAULT NEWSEQUENTIALID(),
        [RecurrenceId] UNIQUEIDENTIFIER NOT NULL,
        [Role] NVARCHAR(30) NOT NULL,
        [EntityType] NVARCHAR(50) NOT NULL,
        [EntityId] UNIQUEIDENTIFIER NULL,
        [DisplayName] NVARCHAR(300) NOT NULL,
        [ReferenceCode] NVARCHAR(100) NULL,
        [Note] NVARCHAR(500) NULL,
        [DisplayOrder] INT NOT NULL CONSTRAINT DF_Task_RecurrenceRelations_DisplayOrder DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Task_RecurrenceRelations_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Task_RecurrenceRelations] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Task_RecurrenceRelations_Recurrence] FOREIGN KEY ([RecurrenceId]) REFERENCES [dbo].[Task_Recurrences] ([Id]) ON DELETE CASCADE
    );
    CREATE NONCLUSTERED INDEX [IX_Task_RecurrenceRelations_Recurrence] ON [dbo].[Task_RecurrenceRelations] ([RecurrenceId]);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Task_Tasks')
BEGIN
    CREATE TABLE [dbo].[Task_Tasks] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Task_Tasks_Id DEFAULT NEWSEQUENTIALID(),
        [Code] NVARCHAR(30) NOT NULL,
        [Title] NVARCHAR(300) NOT NULL,
        [Description] NVARCHAR(4000) NULL,
        [Priority] NVARCHAR(20) NOT NULL CONSTRAINT DF_Task_Tasks_Priority DEFAULT N'Normal',
        [Status] NVARCHAR(30) NOT NULL CONSTRAINT DF_Task_Tasks_Status DEFAULT N'Todo',
        [Session] NVARCHAR(20) NOT NULL CONSTRAINT DF_Task_Tasks_Session DEFAULT N'AllDay',
        [PlannedDate] DATE NOT NULL,
        [DueDate] DATE NULL,
        [EstimatedHours] DECIMAL(6,2) NULL,
        [ProgressPercent] INT NOT NULL CONSTRAINT DF_Task_Tasks_ProgressPercent DEFAULT 0,
        [AssigneeUserId] UNIQUEIDENTIFIER NOT NULL,
        [AssignedByUserId] UNIQUEIDENTIFIER NULL,
        [OrgUnitId] UNIQUEIDENTIFIER NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [ParentTaskId] UNIQUEIDENTIFIER NULL,
        [RequiresReview] BIT NOT NULL CONSTRAINT DF_Task_Tasks_RequiresReview DEFAULT 0,
        [ReviewerUserId] UNIQUEIDENTIFIER NULL,
        [RequiresApproval] BIT NOT NULL CONSTRAINT DF_Task_Tasks_RequiresApproval DEFAULT 0,
        [ApproverUserId] UNIQUEIDENTIFIER NULL,
        [ReturnCount] INT NOT NULL CONSTRAINT DF_Task_Tasks_ReturnCount DEFAULT 0,
        [Source] NVARCHAR(20) NOT NULL CONSTRAINT DF_Task_Tasks_Source DEFAULT N'Manual',
        [RecurrenceId] UNIQUEIDENTIFIER NULL,
        [OccurrenceDate] DATE NULL,
        [StartedAtUtc] DATETIME2(7) NULL,
        [SubmittedAtUtc] DATETIME2(7) NULL,
        [CompletedAtUtc] DATETIME2(7) NULL,
        [CompletedDate] DATE NULL,
        [ResultSummary] NVARCHAR(4000) NULL,
        [BlockedReason] NVARCHAR(2000) NULL,
        [LastReviewNote] NVARCHAR(2000) NULL,
        [IsDeleted] BIT NOT NULL CONSTRAINT DF_Task_Tasks_IsDeleted DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Task_Tasks_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Task_Tasks] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Task_Tasks_Assignee] FOREIGN KEY ([AssigneeUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [FK_Task_Tasks_Reviewer] FOREIGN KEY ([ReviewerUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [FK_Task_Tasks_Approver] FOREIGN KEY ([ApproverUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [FK_Task_Tasks_Parent] FOREIGN KEY ([ParentTaskId]) REFERENCES [dbo].[Task_Tasks] ([Id]),
        CONSTRAINT [FK_Task_Tasks_Recurrence] FOREIGN KEY ([RecurrenceId]) REFERENCES [dbo].[Task_Recurrences] ([Id]),
        CONSTRAINT [CK_Task_Tasks_Status] CHECK ([Status] IN (N'Todo', N'InProgress', N'Blocked', N'InReview', N'PendingApproval', N'Done', N'Cancelled')),
        CONSTRAINT [CK_Task_Tasks_Priority] CHECK ([Priority] IN (N'Low', N'Normal', N'High', N'Urgent')),
        CONSTRAINT [CK_Task_Tasks_Session] CHECK ([Session] IN (N'AllDay', N'Morning', N'Afternoon')),
        CONSTRAINT [CK_Task_Tasks_Progress] CHECK ([ProgressPercent] BETWEEN 0 AND 100),
        CONSTRAINT [CK_Task_Tasks_Due] CHECK ([DueDate] IS NULL OR [DueDate] >= [PlannedDate])
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_Task_Tasks_Code] ON [dbo].[Task_Tasks] ([Code]);
    -- R-REC-02: mỗi (mẫu lặp, ngày, buổi) chỉ sinh một lần.
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_Task_Tasks_Occurrence] ON [dbo].[Task_Tasks] ([RecurrenceId], [OccurrenceDate], [Session]) WHERE [RecurrenceId] IS NOT NULL;
    CREATE NONCLUSTERED INDEX [IX_Task_Tasks_Assignee_Planned] ON [dbo].[Task_Tasks] ([AssigneeUserId], [PlannedDate]) INCLUDE ([Status], [DueDate]) WHERE [IsDeleted] = 0;
    CREATE NONCLUSTERED INDEX [IX_Task_Tasks_Reviewer] ON [dbo].[Task_Tasks] ([ReviewerUserId], [Status]) WHERE [IsDeleted] = 0;
    CREATE NONCLUSTERED INDEX [IX_Task_Tasks_Approver] ON [dbo].[Task_Tasks] ([ApproverUserId], [Status]) WHERE [IsDeleted] = 0;
    CREATE NONCLUSTERED INDEX [IX_Task_Tasks_LegalEntity] ON [dbo].[Task_Tasks] ([LegalEntityId]) WHERE [IsDeleted] = 0;
    CREATE NONCLUSTERED INDEX [IX_Task_Tasks_CreatedBy] ON [dbo].[Task_Tasks] ([CreatedByUserId]) WHERE [IsDeleted] = 0;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Task_TaskRelations')
BEGIN
    CREATE TABLE [dbo].[Task_TaskRelations] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Task_TaskRelations_Id DEFAULT NEWSEQUENTIALID(),
        [TaskId] UNIQUEIDENTIFIER NOT NULL,
        [Role] NVARCHAR(30) NOT NULL,
        [EntityType] NVARCHAR(50) NOT NULL,
        [EntityId] UNIQUEIDENTIFIER NULL,
        [DisplayName] NVARCHAR(300) NOT NULL,
        [ReferenceCode] NVARCHAR(100) NULL,
        [Note] NVARCHAR(500) NULL,
        [DisplayOrder] INT NOT NULL CONSTRAINT DF_Task_TaskRelations_DisplayOrder DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Task_TaskRelations_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Task_TaskRelations] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Task_TaskRelations_Task] FOREIGN KEY ([TaskId]) REFERENCES [dbo].[Task_Tasks] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [CK_Task_TaskRelations_Role] CHECK ([Role] IN (N'PrimaryContact', N'SecondaryContact', N'Related'))
    );
    CREATE NONCLUSTERED INDEX [IX_Task_TaskRelations_Task] ON [dbo].[Task_TaskRelations] ([TaskId]);
    -- Lọc ngược: "mọi việc liên quan tới học viên X / phòng Y / đối tác Z".
    CREATE NONCLUSTERED INDEX [IX_Task_TaskRelations_Entity] ON [dbo].[Task_TaskRelations] ([EntityType], [EntityId]) INCLUDE ([TaskId], [Role]);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Task_TaskWorkLogs')
BEGIN
    CREATE TABLE [dbo].[Task_TaskWorkLogs] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Task_TaskWorkLogs_Id DEFAULT NEWSEQUENTIALID(),
        [TaskId] UNIQUEIDENTIFIER NOT NULL,
        [LogDate] DATE NOT NULL,
        [Hours] DECIMAL(5,2) NOT NULL CONSTRAINT DF_Task_TaskWorkLogs_Hours DEFAULT 0,
        [ProgressPercent] INT NOT NULL CONSTRAINT DF_Task_TaskWorkLogs_ProgressPercent DEFAULT 0,
        [Content] NVARCHAR(4000) NOT NULL,
        [Difficulty] NVARCHAR(2000) NULL,
        [NextPlan] NVARCHAR(2000) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Task_TaskWorkLogs_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Task_TaskWorkLogs] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Task_TaskWorkLogs_Task] FOREIGN KEY ([TaskId]) REFERENCES [dbo].[Task_Tasks] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [CK_Task_TaskWorkLogs_Hours] CHECK ([Hours] BETWEEN 0 AND 24),
        CONSTRAINT [CK_Task_TaskWorkLogs_Progress] CHECK ([ProgressPercent] BETWEEN 0 AND 100)
    );
    CREATE NONCLUSTERED INDEX [IX_Task_TaskWorkLogs_Task] ON [dbo].[Task_TaskWorkLogs] ([TaskId], [LogDate]);
    CREATE NONCLUSTERED INDEX [IX_Task_TaskWorkLogs_User_Date] ON [dbo].[Task_TaskWorkLogs] ([CreatedByUserId], [LogDate]) INCLUDE ([TaskId], [Hours]);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Task_TaskHistories')
BEGIN
    CREATE TABLE [dbo].[Task_TaskHistories] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Task_TaskHistories_Id DEFAULT NEWSEQUENTIALID(),
        [TaskId] UNIQUEIDENTIFIER NOT NULL,
        [Action] NVARCHAR(30) NOT NULL,
        [FromStatus] NVARCHAR(30) NULL,
        [ToStatus] NVARCHAR(30) NULL,
        [Note] NVARCHAR(2000) NULL,
        [ActorUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Task_TaskHistories_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Task_TaskHistories] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Task_TaskHistories_Task] FOREIGN KEY ([TaskId]) REFERENCES [dbo].[Task_Tasks] ([Id]) ON DELETE CASCADE
    );
    CREATE NONCLUSTERED INDEX [IX_Task_TaskHistories_Task] ON [dbo].[Task_TaskHistories] ([TaskId], [CreatedAtUtc]);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Task_ReviewRules')
BEGIN
    CREATE TABLE [dbo].[Task_ReviewRules] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Task_ReviewRules_Id DEFAULT NEWSEQUENTIALID(),
        [Name] NVARCHAR(200) NOT NULL,
        [TargetType] NVARCHAR(20) NOT NULL,
        [TargetUserId] UNIQUEIDENTIFIER NULL,
        [TargetOrgUnitId] UNIQUEIDENTIFIER NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [ReviewMode] NVARCHAR(20) NOT NULL CONSTRAINT DF_Task_ReviewRules_ReviewMode DEFAULT N'None',
        [ReviewerUserId] UNIQUEIDENTIFIER NULL,
        [ApprovalMode] NVARCHAR(20) NOT NULL CONSTRAINT DF_Task_ReviewRules_ApprovalMode DEFAULT N'None',
        [ApproverUserId] UNIQUEIDENTIFIER NULL,
        [MinPriority] NVARCHAR(20) NULL,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Task_ReviewRules_IsActive DEFAULT 1,
        [Note] NVARCHAR(1000) NULL,
        [IsDeleted] BIT NOT NULL CONSTRAINT DF_Task_ReviewRules_IsDeleted DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Task_ReviewRules_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Task_ReviewRules] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [CK_Task_ReviewRules_TargetType] CHECK ([TargetType] IN (N'User', N'OrgUnit', N'Default')),
        CONSTRAINT [CK_Task_ReviewRules_ReviewMode] CHECK ([ReviewMode] IN (N'None', N'DirectManager', N'SpecificUser')),
        CONSTRAINT [CK_Task_ReviewRules_ApprovalMode] CHECK ([ApprovalMode] IN (N'None', N'DirectManager', N'SpecificUser'))
    );
    CREATE NONCLUSTERED INDEX [IX_Task_ReviewRules_Target] ON [dbo].[Task_ReviewRules] ([TargetType], [TargetUserId], [TargetOrgUnitId]) WHERE [IsDeleted] = 0;
END;
GO

-- =========================================================================
-- PHẦN 3: SEED DANH MỤC LOẠI ĐẦU MỐI / LIÊN KẾT (mở rộng bằng cách thêm dòng)
-- =========================================================================
MERGE [dbo].[Task_RelationEntityTypes] AS target
USING (VALUES
    (N'USER',                N'Người dùng / nhân viên',      N'Tài khoản người dùng (kèm hồ sơ nhân sự nếu có)', 1, 1, N'User',          10),
    (N'ORG_UNIT',            N'Phòng ban / bộ phận',         N'Đơn vị trong cơ cấu tổ chức',                    1, 1, N'Network',       20),
    (N'PARTNER',             N'Đối tác',                      N'Tổ chức đối tác (trường, công ty, cơ quan…)',    1, 1, N'Handshake',     30),
    (N'STUDENT',             N'Học viên',                     N'Hồ sơ học viên',                                  1, 1, N'GraduationCap', 40),
    (N'PARTY',               N'Cá nhân / khách hàng',         N'Đối tượng Party 360 (cá nhân)',                   1, 1, N'Contact',       50),
    (N'STUDENT_APPLICATION', N'Hồ sơ tuyển sinh',             N'Hồ sơ du học / tuyển sinh',                       0, 1, N'FileText',      60),
    (N'LEGAL_ENTITY',        N'Pháp nhân',                    N'Công ty / pháp nhân trong tập đoàn',              1, 1, N'Landmark',      70),
    (N'BUSINESS_UNIT',       N'Đơn vị kinh doanh',            N'Đơn vị kinh doanh',                               1, 1, N'Boxes',         80),
    (N'BRANCH',              N'Chi nhánh / cơ sở',            N'Chi nhánh, văn phòng, cơ sở đào tạo',             1, 1, N'MapPin',        90),
    (N'PROJECT',             N'Dự án',                        N'Tham chiếu tự do (mã + tên) — TBD khi có module Dự án', 1, 0, N'FolderKanban', 100),
    (N'EXTERNAL',            N'Đầu mối ngoài hệ thống',       N'Nhập tay tên và thông tin liên hệ',               1, 0, N'UserRound',    110)
) AS src ([Code], [Name], [Description], [CanBeContact], [HasLookup], [Icon], [SortOrder])
ON target.[Code] = src.[Code]
WHEN MATCHED THEN
    UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description], target.[CanBeContact] = src.[CanBeContact],
               target.[HasLookup] = src.[HasLookup], target.[Icon] = src.[Icon], target.[SortOrder] = src.[SortOrder]
WHEN NOT MATCHED THEN
    INSERT ([Code], [Name], [Description], [CanBeContact], [HasLookup], [Icon], [SortOrder], [IsActive])
    VALUES (src.[Code], src.[Name], src.[Description], src.[CanBeContact], src.[HasLookup], src.[Icon], src.[SortOrder], 1);
GO

-- =========================================================================
-- PHẦN 4: HÀM PHẠM VI DỮ LIỆU
-- =========================================================================

-- Cấp dưới (đệ quy theo quản lý trực tiếp, tối đa 10 cấp) — trả UserId.
CREATE OR ALTER FUNCTION [dbo].[fn_Task_SubordinateUsers] (@ManagerUserId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    WITH chain AS (
        SELECT e.[Id] AS [EmployeeId], e.[UserId], 1 AS [Depth]
        FROM [dbo].[Hrm_Employees] e
        JOIN [dbo].[Hrm_Employees] m ON m.[Id] = e.[DirectManagerEmployeeId]
        WHERE m.[UserId] = @ManagerUserId AND m.[IsDeleted] = 0 AND e.[IsDeleted] = 0
        UNION ALL
        SELECT e.[Id], e.[UserId], c.[Depth] + 1
        FROM [dbo].[Hrm_Employees] e
        JOIN chain c ON e.[DirectManagerEmployeeId] = c.[EmployeeId]
        WHERE e.[IsDeleted] = 0 AND c.[Depth] < 10
    )
    SELECT DISTINCT c.[UserId]
    FROM chain c
    WHERE c.[UserId] IS NOT NULL AND c.[UserId] <> @ManagerUserId;
GO

-- 1 dòng nếu user hợp lệ: IsAdmin, HasGlobalManage.
CREATE OR ALTER FUNCTION [dbo].[fn_Task_AccessContext] (@CurrentUserId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    SELECT
        u.[Id] AS [UserId],
        CAST(CASE WHEN EXISTS (
            SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
            JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
            WHERE ugm.[UserId] = u.[Id] AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
        ) THEN 1 ELSE 0 END AS BIT) AS [IsAdmin],
        CAST(CASE WHEN EXISTS (
            SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
            JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
            WHERE ugm.[UserId] = u.[Id] AND ug.[IsActive] = 1
              AND (ug.[Code] = 'ADMINISTRATORS' OR (
                    ug.[ScopeType] = 'Global'
                    AND ugm.[ScopeLegalEntityId] IS NULL
                    AND EXISTS (
                        SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
                        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
                        WHERE ugp.[UserGroupId] = ug.[Id] AND p.[Code] = 'task.item.manage')))
        ) THEN 1 ELSE 0 END AS BIT) AS [HasGlobalManage]
    FROM [dbo].[Identity_Users] u
    WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1;
GO

-- Pháp nhân mà user được cấp task.item.manage theo scope.
CREATE OR ALTER FUNCTION [dbo].[fn_Task_ManageLegalEntities] (@CurrentUserId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    SELECT DISTINCT ugm.[ScopeLegalEntityId] AS [LegalEntityId]
    FROM [dbo].[Identity_UserGroupMembers] ugm
    JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
    JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
    JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
    JOIN [dbo].[Identity_Users] u ON u.[Id] = ugm.[UserId] AND u.[IsActive] = 1
    WHERE ugm.[UserId] = @CurrentUserId AND ug.[IsActive] = 1
      AND p.[Code] = 'task.item.manage' AND ugm.[ScopeLegalEntityId] IS NOT NULL;
GO

-- Tập công việc user được xem (mục 8).
CREATE OR ALTER FUNCTION [dbo].[fn_Task_VisibleTasks] (@CurrentUserId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    SELECT t.[Id] AS [TaskId]
    FROM [dbo].[Task_Tasks] t
    CROSS JOIN [dbo].[fn_Task_AccessContext](@CurrentUserId) ctx
    WHERE t.[IsDeleted] = 0
      AND (
            ctx.[HasGlobalManage] = 1
         OR t.[AssigneeUserId] = @CurrentUserId
         OR t.[CreatedByUserId] = @CurrentUserId
         OR t.[AssignedByUserId] = @CurrentUserId
         OR t.[ReviewerUserId] = @CurrentUserId
         OR t.[ApproverUserId] = @CurrentUserId
         OR EXISTS (SELECT 1 FROM [dbo].[Task_TaskRelations] r
                    WHERE r.[TaskId] = t.[Id] AND r.[EntityType] = N'USER' AND r.[EntityId] = @CurrentUserId)
         OR t.[AssigneeUserId] IN (SELECT s.[UserId] FROM [dbo].[fn_Task_SubordinateUsers](@CurrentUserId) s)
         OR t.[LegalEntityId] IN (SELECT le.[LegalEntityId] FROM [dbo].[fn_Task_ManageLegalEntities](@CurrentUserId) le)
      );
GO

-- Tập nhân sự xuất hiện trên workload/báo cáo: bản thân + cấp dưới + (quản trị) toàn bộ / theo pháp nhân.
CREATE OR ALTER FUNCTION [dbo].[fn_Task_VisibleUsers] (@CurrentUserId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    SELECT u.[Id] AS [UserId]
    FROM [dbo].[Identity_Users] u
    CROSS JOIN [dbo].[fn_Task_AccessContext](@CurrentUserId) ctx
    WHERE u.[IsActive] = 1
      AND (
            ctx.[HasGlobalManage] = 1
         OR u.[Id] = @CurrentUserId
         OR u.[Id] IN (SELECT s.[UserId] FROM [dbo].[fn_Task_SubordinateUsers](@CurrentUserId) s)
         OR EXISTS (SELECT 1 FROM [dbo].[Hrm_Employees] e
                    WHERE e.[UserId] = u.[Id] AND e.[IsDeleted] = 0
                      AND e.[LegalEntityId] IN (SELECT le.[LegalEntityId] FROM [dbo].[fn_Task_ManageLegalEntities](@CurrentUserId) le))
      );
GO

-- Thông tin nhân sự hiện hành theo user: phòng ban (phân công chính), chức danh, quản lý trực tiếp.
CREATE OR ALTER FUNCTION [dbo].[fn_Task_UserProfile] (@AsOfDate DATE)
RETURNS TABLE
AS
RETURN
    SELECT
        u.[Id] AS [UserId],
        u.[FullName],
        u.[Email],
        e.[Id] AS [EmployeeId],
        e.[EmployeeCode],
        e.[JobTitle],
        e.[LegalEntityId],
        COALESCE(wa.[OrgUnitId], NULL) AS [OrgUnitId],
        COALESCE(ou.[Name], NULLIF(wa.[DepartmentName], N''), NULLIF(e.[Department], N'')) AS [OrgUnitName],
        mgr.[UserId] AS [ManagerUserId]
    FROM [dbo].[Identity_Users] u
    OUTER APPLY (
        SELECT TOP 1 e1.* FROM [dbo].[Hrm_Employees] e1
        WHERE e1.[UserId] = u.[Id] AND e1.[IsDeleted] = 0
        ORDER BY CASE WHEN e1.[Status] IN (N'Active', N'Probation') THEN 0 ELSE 1 END, e1.[CreatedAtUtc] DESC
    ) e
    OUTER APPLY (
        SELECT TOP 1 w.[OrgUnitId], w.[DepartmentName] FROM [dbo].[Hrm_WorkAssignments] w
        WHERE w.[EmployeeId] = e.[Id] AND w.[IsPrimary] = 1
          AND w.[EffectiveFrom] <= @AsOfDate AND (w.[EffectiveTo] IS NULL OR w.[EffectiveTo] >= @AsOfDate)
        ORDER BY w.[EffectiveFrom] DESC
    ) wa
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = wa.[OrgUnitId]
    LEFT JOIN [dbo].[Hrm_Employees] mgr ON mgr.[Id] = e.[DirectManagerEmployeeId] AND mgr.[IsDeleted] = 0;
GO

-- =========================================================================
-- PHẦN 5: STORED PROCEDURES ĐỌC
-- =========================================================================

CREATE OR ALTER PROCEDURE [dbo].[sp_Task_Task_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @View NVARCHAR(20) = N'mine',          -- mine | assigned | involved | review | approve | team | all
    @Status NVARCHAR(30) = NULL,           -- một trạng thái | Open (chưa đóng) | Overdue
    @Priority NVARCHAR(20) = NULL,
    @AssigneeUserId UNIQUEIDENTIFIER = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @RelationEntityType NVARCHAR(50) = NULL,
    @RelationEntityId UNIQUEIDENTIFIER = NULL,
    @RecurrenceId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @SortBy NVARCHAR(50) = N'PlannedDate',
    @SortOrder NVARCHAR(4) = N'DESC',
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 200 SET @PageSize = 200;
    SET @View = LOWER(ISNULL(NULLIF(LTRIM(RTRIM(@View)), N''), N'mine'));
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @Priority = NULLIF(LTRIM(RTRIM(@Priority)), N'');
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @RelationEntityType = NULLIF(LTRIM(RTRIM(@RelationEntityType)), N'');
    IF @SortOrder IS NULL OR UPPER(@SortOrder) <> N'ASC' SET @SortOrder = N'DESC';
    IF @SortBy NOT IN (N'PlannedDate', N'DueDate', N'Priority', N'Status', N'Title', N'Code', N'AssigneeName', N'ProgressPercent', N'UpdatedAtUtc')
        SET @SortBy = N'PlannedDate';
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    DECLARE @Search NVARCHAR(210) = CASE WHEN @SearchTerm IS NULL THEN NULL ELSE N'%' + @SearchTerm + N'%' END;

    SELECT
        t.[Id], t.[Code], t.[Title], t.[Priority], t.[Status], t.[Session], t.[PlannedDate], t.[DueDate],
        t.[ProgressPercent], t.[EstimatedHours], t.[Source], t.[RecurrenceId], t.[ReturnCount],
        t.[AssigneeUserId], au.[FullName] AS [AssigneeName],
        t.[AssignedByUserId], abu.[FullName] AS [AssignedByName],
        t.[RequiresReview], t.[ReviewerUserId], ru.[FullName] AS [ReviewerName],
        t.[RequiresApproval], t.[ApproverUserId], apu.[FullName] AS [ApproverName],
        t.[OrgUnitId], ou.[Name] AS [OrgUnitName],
        pc.[DisplayName] AS [PrimaryContactName], pc.[EntityType] AS [PrimaryContactType],
        (SELECT COUNT(1) FROM [dbo].[Task_TaskRelations] r WHERE r.[TaskId] = t.[Id]) AS [RelationCount],
        ISNULL((SELECT SUM(l.[Hours]) FROM [dbo].[Task_TaskWorkLogs] l WHERE l.[TaskId] = t.[Id]), 0) AS [LoggedHours],
        CAST(CASE WHEN t.[Status] NOT IN (N'Done', N'Cancelled') AND t.[DueDate] < @Today THEN 1 ELSE 0 END AS BIT) AS [IsOverdue],
        CASE t.[Priority] WHEN N'Urgent' THEN 4 WHEN N'High' THEN 3 WHEN N'Normal' THEN 2 ELSE 1 END AS [PriorityRank],
        t.[CompletedDate], t.[CreatedAtUtc], ISNULL(t.[UpdatedAtUtc], t.[CreatedAtUtc]) AS [UpdatedAtUtc], t.[RowVersion]
    INTO #Rows
    FROM [dbo].[Task_Tasks] t
    JOIN [dbo].[fn_Task_VisibleTasks](@CurrentUserId) v ON v.[TaskId] = t.[Id]
    JOIN [dbo].[Identity_Users] au ON au.[Id] = t.[AssigneeUserId]
    LEFT JOIN [dbo].[Identity_Users] abu ON abu.[Id] = t.[AssignedByUserId]
    LEFT JOIN [dbo].[Identity_Users] ru ON ru.[Id] = t.[ReviewerUserId]
    LEFT JOIN [dbo].[Identity_Users] apu ON apu.[Id] = t.[ApproverUserId]
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = t.[OrgUnitId]
    OUTER APPLY (
        SELECT TOP 1 r.[DisplayName], r.[EntityType] FROM [dbo].[Task_TaskRelations] r
        WHERE r.[TaskId] = t.[Id] AND r.[Role] = N'PrimaryContact'
    ) pc
    WHERE
        (   (@View = N'mine'     AND t.[AssigneeUserId] = @CurrentUserId)
         OR (@View = N'assigned' AND (t.[CreatedByUserId] = @CurrentUserId OR t.[AssignedByUserId] = @CurrentUserId) AND t.[AssigneeUserId] <> @CurrentUserId)
         OR (@View = N'involved' AND EXISTS (SELECT 1 FROM [dbo].[Task_TaskRelations] r WHERE r.[TaskId] = t.[Id] AND r.[EntityType] = N'USER' AND r.[EntityId] = @CurrentUserId))
         OR (@View = N'review'   AND t.[ReviewerUserId] = @CurrentUserId AND t.[Status] = N'InReview')
         OR (@View = N'approve'  AND t.[ApproverUserId] = @CurrentUserId AND t.[Status] = N'PendingApproval')
         OR (@View = N'team'     AND t.[AssigneeUserId] IN (SELECT s.[UserId] FROM [dbo].[fn_Task_SubordinateUsers](@CurrentUserId) s))
         OR (@View = N'all')
        )
        AND (@Status IS NULL
             OR (@Status = N'Open' AND t.[Status] NOT IN (N'Done', N'Cancelled'))
             OR (@Status = N'Overdue' AND t.[Status] NOT IN (N'Done', N'Cancelled') AND t.[DueDate] < @Today)
             OR t.[Status] = @Status)
        AND (@Priority IS NULL OR t.[Priority] = @Priority)
        AND (@AssigneeUserId IS NULL OR t.[AssigneeUserId] = @AssigneeUserId)
        AND (@OrgUnitId IS NULL OR t.[OrgUnitId] = @OrgUnitId)
        AND (@FromDate IS NULL OR ISNULL(t.[DueDate], t.[PlannedDate]) >= @FromDate)
        AND (@ToDate IS NULL OR t.[PlannedDate] <= @ToDate)
        AND (@RecurrenceId IS NULL OR t.[RecurrenceId] = @RecurrenceId)
        AND (@RelationEntityType IS NULL OR EXISTS (
                SELECT 1 FROM [dbo].[Task_TaskRelations] r
                WHERE r.[TaskId] = t.[Id] AND r.[EntityType] = @RelationEntityType
                  AND (@RelationEntityId IS NULL OR r.[EntityId] = @RelationEntityId)))
        AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Title] LIKE @Search OR au.[FullName] LIKE @Search
             OR EXISTS (SELECT 1 FROM [dbo].[Task_TaskRelations] r WHERE r.[TaskId] = t.[Id] AND r.[DisplayName] LIKE @Search));

    SELECT @TotalCount = COUNT(1) FROM #Rows;

    SELECT *
    FROM #Rows
    ORDER BY
        CASE WHEN @SortBy = N'PlannedDate' AND @SortOrder = N'ASC' THEN [PlannedDate] END ASC,
        CASE WHEN @SortBy = N'PlannedDate' AND @SortOrder = N'DESC' THEN [PlannedDate] END DESC,
        CASE WHEN @SortBy = N'DueDate' AND @SortOrder = N'ASC' THEN ISNULL([DueDate], '9999-12-31') END ASC,
        CASE WHEN @SortBy = N'DueDate' AND @SortOrder = N'DESC' THEN [DueDate] END DESC,
        CASE WHEN @SortBy = N'Priority' AND @SortOrder = N'ASC' THEN [PriorityRank] END ASC,
        CASE WHEN @SortBy = N'Priority' AND @SortOrder = N'DESC' THEN [PriorityRank] END DESC,
        CASE WHEN @SortBy = N'Status' AND @SortOrder = N'ASC' THEN [Status] END ASC,
        CASE WHEN @SortBy = N'Status' AND @SortOrder = N'DESC' THEN [Status] END DESC,
        CASE WHEN @SortBy = N'Title' AND @SortOrder = N'ASC' THEN [Title] END ASC,
        CASE WHEN @SortBy = N'Title' AND @SortOrder = N'DESC' THEN [Title] END DESC,
        CASE WHEN @SortBy = N'Code' AND @SortOrder = N'ASC' THEN [Code] END ASC,
        CASE WHEN @SortBy = N'Code' AND @SortOrder = N'DESC' THEN [Code] END DESC,
        CASE WHEN @SortBy = N'AssigneeName' AND @SortOrder = N'ASC' THEN [AssigneeName] END ASC,
        CASE WHEN @SortBy = N'AssigneeName' AND @SortOrder = N'DESC' THEN [AssigneeName] END DESC,
        CASE WHEN @SortBy = N'ProgressPercent' AND @SortOrder = N'ASC' THEN [ProgressPercent] END ASC,
        CASE WHEN @SortBy = N'ProgressPercent' AND @SortOrder = N'DESC' THEN [ProgressPercent] END DESC,
        CASE WHEN @SortBy = N'UpdatedAtUtc' AND @SortOrder = N'ASC' THEN [UpdatedAtUtc] END ASC,
        CASE WHEN @SortBy = N'UpdatedAtUtc' AND @SortOrder = N'DESC' THEN [UpdatedAtUtc] END DESC,
        [PriorityRank] DESC, [Code] DESC
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;

    DROP TABLE #Rows;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Task_Task_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    IF NOT EXISTS (SELECT 1 FROM [dbo].[fn_Task_VisibleTasks](@CurrentUserId) v WHERE v.[TaskId] = @Id)
        SET @Id = NULL;

    -- Result 1: header
    SELECT
        t.[Id], t.[Code], t.[Title], t.[Description], t.[Priority], t.[Status], t.[Session],
        t.[PlannedDate], t.[DueDate], t.[EstimatedHours], t.[ProgressPercent],
        t.[AssigneeUserId], au.[FullName] AS [AssigneeName],
        t.[AssignedByUserId], abu.[FullName] AS [AssignedByName],
        t.[OrgUnitId], ou.[Name] AS [OrgUnitName],
        t.[LegalEntityId], le.[Name] AS [LegalEntityName],
        t.[ParentTaskId], pt.[Code] AS [ParentTaskCode], pt.[Title] AS [ParentTaskTitle],
        t.[RequiresReview], t.[ReviewerUserId], ru.[FullName] AS [ReviewerName],
        t.[RequiresApproval], t.[ApproverUserId], apu.[FullName] AS [ApproverName],
        t.[ReturnCount], t.[Source], t.[RecurrenceId], rc.[Title] AS [RecurrenceTitle], t.[OccurrenceDate],
        t.[StartedAtUtc], t.[SubmittedAtUtc], t.[CompletedAtUtc], t.[CompletedDate],
        t.[ResultSummary], t.[BlockedReason], t.[LastReviewNote],
        ISNULL((SELECT SUM(l.[Hours]) FROM [dbo].[Task_TaskWorkLogs] l WHERE l.[TaskId] = t.[Id]), 0) AS [LoggedHours],
        CAST(CASE WHEN t.[Status] NOT IN (N'Done', N'Cancelled') AND t.[DueDate] < @Today THEN 1 ELSE 0 END AS BIT) AS [IsOverdue],
        t.[CreatedByUserId], cu.[FullName] AS [CreatedByName], t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Task_Tasks] t
    JOIN [dbo].[Identity_Users] au ON au.[Id] = t.[AssigneeUserId]
    LEFT JOIN [dbo].[Identity_Users] abu ON abu.[Id] = t.[AssignedByUserId]
    LEFT JOIN [dbo].[Identity_Users] ru ON ru.[Id] = t.[ReviewerUserId]
    LEFT JOIN [dbo].[Identity_Users] apu ON apu.[Id] = t.[ApproverUserId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = t.[CreatedByUserId]
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = t.[OrgUnitId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    LEFT JOIN [dbo].[Task_Tasks] pt ON pt.[Id] = t.[ParentTaskId]
    LEFT JOIN [dbo].[Task_Recurrences] rc ON rc.[Id] = t.[RecurrenceId]
    WHERE t.[Id] = @Id AND t.[IsDeleted] = 0;

    -- Result 2: đầu mối / liên kết
    SELECT r.[Id], r.[Role], r.[EntityType], ret.[Name] AS [EntityTypeName], r.[EntityId], r.[DisplayName],
           r.[ReferenceCode], r.[Note], r.[DisplayOrder]
    FROM [dbo].[Task_TaskRelations] r
    LEFT JOIN [dbo].[Task_RelationEntityTypes] ret ON ret.[Code] = r.[EntityType]
    WHERE r.[TaskId] = @Id
    ORDER BY CASE r.[Role] WHEN N'PrimaryContact' THEN 0 WHEN N'SecondaryContact' THEN 1 ELSE 2 END, r.[DisplayOrder];

    -- Result 3: nhật ký tiến độ
    SELECT l.[Id], l.[LogDate], l.[Hours], l.[ProgressPercent], l.[Content], l.[Difficulty], l.[NextPlan],
           l.[CreatedByUserId], u.[FullName] AS [CreatedByName], l.[CreatedAtUtc]
    FROM [dbo].[Task_TaskWorkLogs] l
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = l.[CreatedByUserId]
    WHERE l.[TaskId] = @Id
    ORDER BY l.[LogDate] DESC, l.[CreatedAtUtc] DESC;

    -- Result 4: lịch sử
    SELECT h.[Id], h.[Action], h.[FromStatus], h.[ToStatus], h.[Note], h.[ActorUserId], u.[FullName] AS [ActorName], h.[CreatedAtUtc]
    FROM [dbo].[Task_TaskHistories] h
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = h.[ActorUserId]
    WHERE h.[TaskId] = @Id
    ORDER BY h.[CreatedAtUtc] DESC;

    -- Result 5: việc con
    SELECT c.[Id], c.[Code], c.[Title], c.[Status], c.[ProgressPercent], c.[DueDate], u.[FullName] AS [AssigneeName]
    FROM [dbo].[Task_Tasks] c
    JOIN [dbo].[Identity_Users] u ON u.[Id] = c.[AssigneeUserId]
    WHERE c.[ParentTaskId] = @Id AND c.[IsDeleted] = 0
    ORDER BY c.[PlannedDate], c.[Code];
END;
GO

-- "Hôm nay của tôi": việc trong ngày theo buổi, việc quá hạn/chuyển tiếp, nhật ký ngày làm việc gần nhất trước đó.
CREATE OR ALTER PROCEDURE [dbo].[sp_Task_MyDay_Get]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @Date DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);
    IF @Date IS NULL SET @Date = @Today;

    IF NOT EXISTS (SELECT 1 FROM [dbo].[fn_Task_AccessContext](@CurrentUserId))
        SET @CurrentUserId = NULL;

    DECLARE @PrevLogDate DATE = (
        SELECT MAX(l.[LogDate]) FROM [dbo].[Task_TaskWorkLogs] l
        JOIN [dbo].[Task_Tasks] t ON t.[Id] = l.[TaskId] AND t.[IsDeleted] = 0
        WHERE l.[CreatedByUserId] = @CurrentUserId AND l.[LogDate] < @Date);

    -- Result 1: tóm tắt
    SELECT
        @Date AS [Date],
        @PrevLogDate AS [PreviousLogDate],
        (SELECT COUNT(1) FROM [dbo].[Task_Tasks] t WHERE t.[AssigneeUserId] = @CurrentUserId AND t.[IsDeleted] = 0 AND t.[PlannedDate] = @Date AND t.[Status] <> N'Cancelled') AS [TodayCount],
        (SELECT COUNT(1) FROM [dbo].[Task_Tasks] t WHERE t.[AssigneeUserId] = @CurrentUserId AND t.[IsDeleted] = 0 AND t.[PlannedDate] = @Date AND t.[Status] = N'Done') AS [TodayDoneCount],
        (SELECT COUNT(1) FROM [dbo].[Task_Tasks] t WHERE t.[AssigneeUserId] = @CurrentUserId AND t.[IsDeleted] = 0 AND t.[Status] NOT IN (N'Done', N'Cancelled') AND t.[DueDate] < @Date) AS [OverdueCount],
        (SELECT COUNT(1) FROM [dbo].[Task_Tasks] t WHERE t.[AssigneeUserId] = @CurrentUserId AND t.[IsDeleted] = 0 AND t.[Status] = N'Blocked') AS [BlockedCount],
        (SELECT COUNT(1) FROM [dbo].[Task_Tasks] t WHERE t.[ReviewerUserId] = @CurrentUserId AND t.[IsDeleted] = 0 AND t.[Status] = N'InReview') AS [PendingMyReviewCount],
        (SELECT COUNT(1) FROM [dbo].[Task_Tasks] t WHERE t.[ApproverUserId] = @CurrentUserId AND t.[IsDeleted] = 0 AND t.[Status] = N'PendingApproval') AS [PendingMyApprovalCount],
        ISNULL((SELECT SUM(l.[Hours]) FROM [dbo].[Task_TaskWorkLogs] l WHERE l.[CreatedByUserId] = @CurrentUserId AND l.[LogDate] = @Date), 0) AS [LoggedHoursToday];

    -- Result 2: việc của tôi cho ngày (Today) + việc mở từ trước (CarryOver / Overdue)
    SELECT
        t.[Id], t.[Code], t.[Title], t.[Priority], t.[Status], t.[Session], t.[PlannedDate], t.[DueDate],
        t.[ProgressPercent], t.[EstimatedHours], t.[Source], t.[RowVersion],
        pc.[DisplayName] AS [PrimaryContactName], pc.[EntityType] AS [PrimaryContactType],
        ISNULL((SELECT SUM(l.[Hours]) FROM [dbo].[Task_TaskWorkLogs] l WHERE l.[TaskId] = t.[Id] AND l.[LogDate] = @Date), 0) AS [LoggedHoursToday],
        CAST(CASE WHEN t.[Status] NOT IN (N'Done', N'Cancelled') AND t.[DueDate] < @Date THEN 1 ELSE 0 END AS BIT) AS [IsOverdue],
        CASE
            WHEN t.[PlannedDate] = @Date THEN N'Today'
            WHEN t.[DueDate] < @Date THEN N'Overdue'
            ELSE N'CarryOver'
        END AS [Bucket]
    FROM [dbo].[Task_Tasks] t
    OUTER APPLY (
        SELECT TOP 1 r.[DisplayName], r.[EntityType] FROM [dbo].[Task_TaskRelations] r
        WHERE r.[TaskId] = t.[Id] AND r.[Role] = N'PrimaryContact'
    ) pc
    WHERE t.[AssigneeUserId] = @CurrentUserId AND t.[IsDeleted] = 0
      AND (
            (t.[PlannedDate] = @Date AND t.[Status] <> N'Cancelled')
         OR (t.[PlannedDate] < @Date AND t.[Status] NOT IN (N'Done', N'Cancelled'))
      )
    ORDER BY
        CASE t.[Session] WHEN N'Morning' THEN 1 WHEN N'Afternoon' THEN 2 ELSE 3 END,
        CASE t.[Priority] WHEN N'Urgent' THEN 4 WHEN N'High' THEN 3 WHEN N'Normal' THEN 2 ELSE 1 END DESC,
        t.[Code];

    -- Result 3: nhật ký ngày làm việc gần nhất trước đó ("hôm trước tôi đã làm gì")
    SELECT l.[Id], l.[TaskId], t.[Code] AS [TaskCode], t.[Title] AS [TaskTitle], t.[Status] AS [TaskStatus],
           l.[LogDate], l.[Hours], l.[ProgressPercent], l.[Content], l.[Difficulty], l.[NextPlan], l.[CreatedAtUtc]
    FROM [dbo].[Task_TaskWorkLogs] l
    JOIN [dbo].[Task_Tasks] t ON t.[Id] = l.[TaskId] AND t.[IsDeleted] = 0
    WHERE l.[CreatedByUserId] = @CurrentUserId AND l.[LogDate] = @PrevLogDate
    ORDER BY l.[CreatedAtUtc];
END;
GO

-- Workload theo người trong khoảng ngày (mục 6).
CREATE OR ALTER PROCEDURE [dbo].[sp_Task_Workload_Get]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @HoursPerDay DECIMAL(5,2) = 8
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);
    IF @FromDate IS NULL SET @FromDate = DATEADD(DAY, 1 - ((DATEPART(WEEKDAY, @Today) + @@DATEFIRST - 2) % 7 + 1), @Today);
    IF @ToDate IS NULL SET @ToDate = DATEADD(DAY, 6, @FromDate);
    IF @ToDate < @FromDate SET @ToDate = @FromDate;
    IF DATEDIFF(DAY, @FromDate, @ToDate) > 92 SET @ToDate = DATEADD(DAY, 92, @FromDate);
    IF @HoursPerDay IS NULL OR @HoursPerDay <= 0 SET @HoursPerDay = 8;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');

    -- Số ngày làm việc T2–T6 trong kỳ (TBD: lịch nghỉ lễ / ca).
    DECLARE @WorkingDays INT = 0, @d DATE = @FromDate;
    WHILE @d <= @ToDate
    BEGIN
        IF ((DATEPART(WEEKDAY, @d) + @@DATEFIRST - 2) % 7 + 1) <= 5 SET @WorkingDays += 1;
        SET @d = DATEADD(DAY, 1, @d);
    END;

    SELECT v.[TaskId] INTO #Vis FROM [dbo].[fn_Task_VisibleTasks](@CurrentUserId) v;

    SELECT
        p.[UserId], p.[FullName], p.[EmployeeCode], p.[JobTitle], p.[OrgUnitId], p.[OrgUnitName],
        ISNULL(agg.[OpenCount], 0) AS [OpenCount],
        ISNULL(agg.[OverdueCount], 0) AS [OverdueCount],
        ISNULL(agg.[BlockedCount], 0) AS [BlockedCount],
        ISNULL(agg.[InApprovalCount], 0) AS [InApprovalCount],
        ISNULL(agg.[PlannedInPeriodCount], 0) AS [PlannedInPeriodCount],
        ISNULL(agg.[DoneInPeriodCount], 0) AS [DoneInPeriodCount],
        ISNULL(agg.[PlannedHours], 0) AS [PlannedHours],
        ISNULL(lg.[LoggedHours], 0) AS [LoggedHours],
        CAST(@WorkingDays * @HoursPerDay AS DECIMAL(9,2)) AS [CapacityHours],
        CAST(CASE WHEN @WorkingDays = 0 THEN 0
                  ELSE ROUND(ISNULL(agg.[PlannedHours], 0) * 100.0 / (@WorkingDays * @HoursPerDay), 0) END AS INT) AS [LoadPercent],
        @FromDate AS [FromDate], @ToDate AS [ToDate], @WorkingDays AS [WorkingDays]
    INTO #W
    FROM [dbo].[fn_Task_VisibleUsers](@CurrentUserId) vu
    JOIN [dbo].[fn_Task_UserProfile](@Today) p ON p.[UserId] = vu.[UserId]
    OUTER APPLY (
        SELECT
            SUM(CASE WHEN t.[Status] NOT IN (N'Done', N'Cancelled') AND t.[PlannedDate] <= @ToDate THEN 1 ELSE 0 END) AS [OpenCount],
            SUM(CASE WHEN t.[Status] NOT IN (N'Done', N'Cancelled') AND t.[DueDate] < @Today THEN 1 ELSE 0 END) AS [OverdueCount],
            SUM(CASE WHEN t.[Status] = N'Blocked' THEN 1 ELSE 0 END) AS [BlockedCount],
            SUM(CASE WHEN t.[Status] IN (N'InReview', N'PendingApproval') THEN 1 ELSE 0 END) AS [InApprovalCount],
            SUM(CASE WHEN t.[PlannedDate] BETWEEN @FromDate AND @ToDate AND t.[Status] <> N'Cancelled' THEN 1 ELSE 0 END) AS [PlannedInPeriodCount],
            SUM(CASE WHEN t.[Status] = N'Done' AND t.[CompletedDate] BETWEEN @FromDate AND @ToDate THEN 1 ELSE 0 END) AS [DoneInPeriodCount],
            SUM(CASE WHEN t.[PlannedDate] BETWEEN @FromDate AND @ToDate AND t.[Status] <> N'Cancelled'
                     THEN ISNULL(t.[EstimatedHours], CASE WHEN t.[Session] = N'AllDay' THEN 8 ELSE 4 END) ELSE 0 END) AS [PlannedHours]
        FROM [dbo].[Task_Tasks] t
        JOIN #Vis v ON v.[TaskId] = t.[Id]
        WHERE t.[AssigneeUserId] = p.[UserId]
    ) agg
    OUTER APPLY (
        SELECT SUM(l.[Hours]) AS [LoggedHours]
        FROM [dbo].[Task_TaskWorkLogs] l
        JOIN #Vis v ON v.[TaskId] = l.[TaskId]
        WHERE l.[CreatedByUserId] = p.[UserId] AND l.[LogDate] BETWEEN @FromDate AND @ToDate
    ) lg
    WHERE (@OrgUnitId IS NULL OR p.[OrgUnitId] = @OrgUnitId)
      AND (@SearchTerm IS NULL OR p.[FullName] LIKE N'%' + @SearchTerm + N'%' OR p.[EmployeeCode] LIKE N'%' + @SearchTerm + N'%');

    SELECT *,
        CASE WHEN [LoadPercent] > 100 THEN N'Overloaded' WHEN [LoadPercent] >= 60 THEN N'Balanced' ELSE N'Low' END AS [LoadLevel]
    FROM #W
    ORDER BY [LoadPercent] DESC, [OverdueCount] DESC, [FullName];

    DROP TABLE #W;
    DROP TABLE #Vis;
END;
GO

-- Báo cáo kỳ (Ngày/Tuần/Tháng) — so sánh kỳ trước vs kỳ này (mục 7).
CREATE OR ALTER PROCEDURE [dbo].[sp_Task_Report_GetPeriod]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @PeriodType NVARCHAR(10) = N'Week',    -- Day | Week | Month
    @AnchorDate DATE = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,
    @UserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);
    IF @AnchorDate IS NULL SET @AnchorDate = @Today;
    IF @PeriodType NOT IN (N'Day', N'Week', N'Month') SET @PeriodType = N'Week';

    DECLARE @CurFrom DATE, @CurTo DATE, @PrevFrom DATE, @PrevTo DATE;
    IF @PeriodType = N'Day'
    BEGIN
        SET @CurFrom = @AnchorDate; SET @CurTo = @AnchorDate;
        SET @PrevFrom = DATEADD(DAY, -1, @AnchorDate); SET @PrevTo = @PrevFrom;
    END
    ELSE IF @PeriodType = N'Week'
    BEGIN
        -- Tuần ISO bắt đầu Thứ 2, độc lập @@DATEFIRST.
        SET @CurFrom = DATEADD(DAY, 1 - ((DATEPART(WEEKDAY, @AnchorDate) + @@DATEFIRST - 2) % 7 + 1), @AnchorDate);
        SET @CurTo = DATEADD(DAY, 6, @CurFrom);
        SET @PrevFrom = DATEADD(DAY, -7, @CurFrom); SET @PrevTo = DATEADD(DAY, -1, @CurFrom);
    END
    ELSE
    BEGIN
        SET @CurFrom = DATEFROMPARTS(YEAR(@AnchorDate), MONTH(@AnchorDate), 1);
        SET @CurTo = EOMONTH(@AnchorDate);
        SET @PrevFrom = DATEADD(MONTH, -1, @CurFrom); SET @PrevTo = EOMONTH(@PrevFrom);
    END;

    -- Result 1: thông tin kỳ
    SELECT @PeriodType AS [PeriodType], @AnchorDate AS [AnchorDate],
           @CurFrom AS [CurrentFrom], @CurTo AS [CurrentTo], @PrevFrom AS [PreviousFrom], @PrevTo AS [PreviousTo];

    SELECT v.[TaskId] INTO #Vis FROM [dbo].[fn_Task_VisibleTasks](@CurrentUserId) v;

    SELECT p.[UserId], p.[FullName], p.[EmployeeCode], p.[OrgUnitId], p.[OrgUnitName]
    INTO #Users
    FROM [dbo].[fn_Task_VisibleUsers](@CurrentUserId) vu
    JOIN [dbo].[fn_Task_UserProfile](@Today) p ON p.[UserId] = vu.[UserId]
    WHERE (@OrgUnitId IS NULL OR p.[OrgUnitId] = @OrgUnitId)
      AND (@UserId IS NULL OR p.[UserId] = @UserId);

    -- Chỉ số mỗi người × mỗi kỳ
    SELECT u.[UserId], k.[Period],
        ISNULL(SUM(CASE WHEN t.[PlannedDate] BETWEEN k.[F] AND k.[T] AND t.[Status] <> N'Cancelled' THEN 1 ELSE 0 END), 0) AS [PlannedCount],
        ISNULL(SUM(CASE WHEN t.[Status] = N'Done' AND t.[CompletedDate] BETWEEN k.[F] AND k.[T] THEN 1 ELSE 0 END), 0) AS [DoneCount],
        ISNULL(SUM(CASE WHEN t.[Status] = N'Done' AND t.[CompletedDate] BETWEEN k.[F] AND k.[T]
                         AND (t.[DueDate] IS NULL OR t.[CompletedDate] <= t.[DueDate]) THEN 1 ELSE 0 END), 0) AS [OnTimeCount],
        -- Quá hạn tại cuối kỳ: hạn trong/ trước kỳ và chưa xong tới cuối kỳ
        ISNULL(SUM(CASE WHEN t.[Status] <> N'Cancelled' AND t.[DueDate] < k.[T] AND t.[DueDate] < @Today
                         AND (t.[CompletedDate] IS NULL OR t.[CompletedDate] > k.[T]) AND t.[PlannedDate] <= k.[T] THEN 1 ELSE 0 END), 0) AS [OverdueCount],
        ISNULL(SUM(CASE WHEN t.[Status] = N'Done' AND t.[CompletedDate] BETWEEN k.[F] AND k.[T] AND t.[ReturnCount] > 0 THEN 1 ELSE 0 END), 0) AS [ReworkCount]
    INTO #Stat
    FROM #Users u
    CROSS JOIN (VALUES (N'Previous', @PrevFrom, @PrevTo), (N'Current', @CurFrom, @CurTo)) k ([Period], [F], [T])
    LEFT JOIN ([dbo].[Task_Tasks] t JOIN #Vis v ON v.[TaskId] = t.[Id]) ON t.[AssigneeUserId] = u.[UserId]
    GROUP BY u.[UserId], k.[Period];

    SELECT u.[UserId], k.[Period], ISNULL(SUM(l.[Hours]), 0) AS [LoggedHours], COUNT(l.[Id]) AS [LogCount],
           SUM(CASE WHEN l.[Difficulty] IS NOT NULL THEN 1 ELSE 0 END) AS [DifficultyCount]
    INTO #Log
    FROM #Users u
    CROSS JOIN (VALUES (N'Previous', @PrevFrom, @PrevTo), (N'Current', @CurFrom, @CurTo)) k ([Period], [F], [T])
    LEFT JOIN ([dbo].[Task_TaskWorkLogs] l JOIN #Vis v ON v.[TaskId] = l.[TaskId])
        ON l.[CreatedByUserId] = u.[UserId] AND l.[LogDate] BETWEEN k.[F] AND k.[T]
    GROUP BY u.[UserId], k.[Period];

    -- Result 2: tổng hợp theo người (kỳ trước vs kỳ này) + xu hướng
    ;WITH s AS (
        SELECT u.[UserId], u.[FullName], u.[EmployeeCode], u.[OrgUnitId], u.[OrgUnitName],
            pv.[PlannedCount] AS [PrevPlanned], pv.[DoneCount] AS [PrevDone], pv.[OnTimeCount] AS [PrevOnTime],
            pv.[OverdueCount] AS [PrevOverdue], pv.[ReworkCount] AS [PrevRework], pl.[LoggedHours] AS [PrevHours], pl.[DifficultyCount] AS [PrevDifficulties],
            cv.[PlannedCount] AS [CurPlanned], cv.[DoneCount] AS [CurDone], cv.[OnTimeCount] AS [CurOnTime],
            cv.[OverdueCount] AS [CurOverdue], cv.[ReworkCount] AS [CurRework], cl.[LoggedHours] AS [CurHours], cl.[DifficultyCount] AS [CurDifficulties],
            CASE WHEN pv.[DoneCount] = 0 THEN NULL ELSE CAST(ROUND(pv.[OnTimeCount] * 100.0 / pv.[DoneCount], 0) AS INT) END AS [PrevOnTimeRate],
            CASE WHEN cv.[DoneCount] = 0 THEN NULL ELSE CAST(ROUND(cv.[OnTimeCount] * 100.0 / cv.[DoneCount], 0) AS INT) END AS [CurOnTimeRate],
            (SELECT COUNT(1) FROM [dbo].[Task_Tasks] t JOIN #Vis v ON v.[TaskId] = t.[Id]
             WHERE t.[AssigneeUserId] = u.[UserId] AND t.[Status] = N'Blocked') AS [BlockedNow]
        FROM #Users u
        JOIN #Stat pv ON pv.[UserId] = u.[UserId] AND pv.[Period] = N'Previous'
        JOIN #Stat cv ON cv.[UserId] = u.[UserId] AND cv.[Period] = N'Current'
        JOIN #Log pl ON pl.[UserId] = u.[UserId] AND pl.[Period] = N'Previous'
        JOIN #Log cl ON cl.[UserId] = u.[UserId] AND cl.[Period] = N'Current'
    )
    SELECT s.*,
        CASE
            WHEN s.[PrevPlanned] + s.[CurPlanned] + s.[PrevDone] + s.[CurDone] = 0 AND s.[CurHours] = 0 AND s.[PrevHours] = 0 THEN N'NoData'
            WHEN (s.[PrevOnTimeRate] IS NOT NULL AND s.[CurOnTimeRate] IS NOT NULL AND s.[CurOnTimeRate] <= s.[PrevOnTimeRate] - 10)
                 OR s.[CurOverdue] > s.[PrevOverdue] THEN N'NeedsAttention'
            WHEN s.[CurDone] > s.[PrevDone] AND (s.[PrevOnTimeRate] IS NULL OR ISNULL(s.[CurOnTimeRate], 0) >= s.[PrevOnTimeRate]) THEN N'Improving'
            ELSE N'Stable'
        END AS [Trend]
    FROM s
    ORDER BY s.[OrgUnitName], s.[FullName];

    -- Result 3: chi tiết hoạt động (đã làm gì / kế hoạch tiếp) theo người & kỳ
    SELECT CASE WHEN l.[LogDate] >= @CurFrom THEN N'Current' ELSE N'Previous' END AS [Period],
           l.[CreatedByUserId] AS [UserId], u.[FullName], l.[LogDate], l.[TaskId], t.[Code] AS [TaskCode], t.[Title] AS [TaskTitle],
           t.[Status] AS [TaskStatus], l.[Hours], l.[ProgressPercent], l.[Content], l.[NextPlan], l.[Difficulty]
    FROM [dbo].[Task_TaskWorkLogs] l
    JOIN #Vis v ON v.[TaskId] = l.[TaskId]
    JOIN [dbo].[Task_Tasks] t ON t.[Id] = l.[TaskId]
    JOIN #Users u ON u.[UserId] = l.[CreatedByUserId]
    WHERE l.[LogDate] BETWEEN @PrevFrom AND @CurTo
    ORDER BY u.[FullName], l.[LogDate] DESC, l.[CreatedAtUtc] DESC;

    -- Result 4: công việc theo kỳ (kế hoạch hoặc hoàn thành trong kỳ) — "làm gì" khi chưa ghi nhật ký
    SELECT CASE WHEN ISNULL(t.[CompletedDate], t.[PlannedDate]) >= @CurFrom THEN N'Current' ELSE N'Previous' END AS [Period],
           t.[AssigneeUserId] AS [UserId], u.[FullName], t.[Id] AS [TaskId], t.[Code] AS [TaskCode], t.[Title] AS [TaskTitle],
           t.[Status] AS [TaskStatus], t.[Priority], t.[PlannedDate], t.[DueDate], t.[CompletedDate], t.[ProgressPercent],
           CAST(CASE WHEN t.[Status] NOT IN (N'Done', N'Cancelled') AND t.[DueDate] < @Today THEN 1 ELSE 0 END AS BIT) AS [IsOverdue]
    FROM [dbo].[Task_Tasks] t
    JOIN #Vis v ON v.[TaskId] = t.[Id]
    JOIN #Users u ON u.[UserId] = t.[AssigneeUserId]
    WHERE t.[Status] <> N'Cancelled'
      AND (t.[PlannedDate] BETWEEN @PrevFrom AND @CurTo OR t.[CompletedDate] BETWEEN @PrevFrom AND @CurTo)
    ORDER BY u.[FullName], t.[PlannedDate] DESC;

    -- Result 5: khó khăn — việc đang Blocked + nhật ký có khó khăn trong 2 kỳ
    SELECT N'Blocked' AS [Kind], t.[AssigneeUserId] AS [UserId], u.[FullName], t.[Id] AS [TaskId], t.[Code] AS [TaskCode],
           t.[Title] AS [TaskTitle], t.[BlockedReason] AS [Content], CAST(ISNULL(t.[UpdatedAtUtc], t.[CreatedAtUtc]) AS DATE) AS [Date]
    FROM [dbo].[Task_Tasks] t
    JOIN #Vis v ON v.[TaskId] = t.[Id]
    JOIN #Users u ON u.[UserId] = t.[AssigneeUserId]
    WHERE t.[Status] = N'Blocked'
    UNION ALL
    SELECT N'LogDifficulty', l.[CreatedByUserId], u.[FullName], t.[Id], t.[Code], t.[Title], l.[Difficulty], l.[LogDate]
    FROM [dbo].[Task_TaskWorkLogs] l
    JOIN #Vis v ON v.[TaskId] = l.[TaskId]
    JOIN [dbo].[Task_Tasks] t ON t.[Id] = l.[TaskId]
    JOIN #Users u ON u.[UserId] = l.[CreatedByUserId]
    WHERE l.[Difficulty] IS NOT NULL AND l.[LogDate] BETWEEN @PrevFrom AND @CurTo
    ORDER BY [Date] DESC;

    DROP TABLE #Log; DROP TABLE #Stat; DROP TABLE #Users; DROP TABLE #Vis;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Task_Recurrence_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @IsActive BIT = NULL,
    @AssigneeUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');

    SELECT r.[Id], r.[Title], r.[Priority], r.[Frequency], r.[Sessions], r.[DaysOfWeek], r.[DaysOfMonth], r.[WorkingDaysOnly],
           r.[StartDate], r.[EndDate], r.[GenerateAheadDays], r.[LastGeneratedDate], r.[IsActive], r.[EstimatedHours], r.[DueAfterDays],
           r.[AssigneeUserId], au.[FullName] AS [AssigneeName], r.[OrgUnitId], ou.[Name] AS [OrgUnitName],
           (SELECT COUNT(1) FROM [dbo].[Task_Tasks] t WHERE t.[RecurrenceId] = r.[Id] AND t.[IsDeleted] = 0) AS [GeneratedCount],
           (SELECT COUNT(1) FROM [dbo].[Task_Tasks] t WHERE t.[RecurrenceId] = r.[Id] AND t.[IsDeleted] = 0 AND t.[Status] NOT IN (N'Done', N'Cancelled')) AS [OpenCount],
           r.[CreatedByUserId], cu.[FullName] AS [CreatedByName], ISNULL(r.[UpdatedAtUtc], r.[CreatedAtUtc]) AS [UpdatedAtUtc], r.[RowVersion]
    FROM [dbo].[Task_Recurrences] r
    CROSS JOIN [dbo].[fn_Task_AccessContext](@CurrentUserId) ctx
    JOIN [dbo].[Identity_Users] au ON au.[Id] = r.[AssigneeUserId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = r.[CreatedByUserId]
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = r.[OrgUnitId]
    WHERE r.[IsDeleted] = 0
      AND (ctx.[HasGlobalManage] = 1
           OR r.[AssigneeUserId] = @CurrentUserId OR r.[CreatedByUserId] = @CurrentUserId
           OR r.[AssigneeUserId] IN (SELECT s.[UserId] FROM [dbo].[fn_Task_SubordinateUsers](@CurrentUserId) s)
           OR r.[LegalEntityId] IN (SELECT le.[LegalEntityId] FROM [dbo].[fn_Task_ManageLegalEntities](@CurrentUserId) le))
      AND (@IsActive IS NULL OR r.[IsActive] = @IsActive)
      AND (@AssigneeUserId IS NULL OR r.[AssigneeUserId] = @AssigneeUserId)
      AND (@SearchTerm IS NULL OR r.[Title] LIKE N'%' + @SearchTerm + N'%' OR au.[FullName] LIKE N'%' + @SearchTerm + N'%')
    ORDER BY r.[IsActive] DESC, r.[Title];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Task_Recurrence_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (
        SELECT 1 FROM [dbo].[Task_Recurrences] r
        CROSS JOIN [dbo].[fn_Task_AccessContext](@CurrentUserId) ctx
        WHERE r.[Id] = @Id AND r.[IsDeleted] = 0
          AND (ctx.[HasGlobalManage] = 1
               OR r.[AssigneeUserId] = @CurrentUserId OR r.[CreatedByUserId] = @CurrentUserId
               OR r.[AssigneeUserId] IN (SELECT s.[UserId] FROM [dbo].[fn_Task_SubordinateUsers](@CurrentUserId) s)
               OR r.[LegalEntityId] IN (SELECT le.[LegalEntityId] FROM [dbo].[fn_Task_ManageLegalEntities](@CurrentUserId) le)))
        SET @Id = NULL;

    SELECT r.[Id], r.[Title], r.[Description], r.[Priority], r.[EstimatedHours], r.[DueAfterDays],
           r.[AssigneeUserId], au.[FullName] AS [AssigneeName], r.[OrgUnitId], ou.[Name] AS [OrgUnitName], r.[LegalEntityId],
           r.[Frequency], r.[Sessions], r.[DaysOfWeek], r.[DaysOfMonth], r.[WorkingDaysOnly],
           r.[StartDate], r.[EndDate], r.[GenerateAheadDays], r.[LastGeneratedDate], r.[IsActive],
           r.[RequiresReviewOverride], r.[ReviewerUserId], ru.[FullName] AS [ReviewerName],
           r.[RequiresApprovalOverride], r.[ApproverUserId], apu.[FullName] AS [ApproverName],
           r.[CreatedByUserId], r.[CreatedAtUtc], r.[UpdatedAtUtc], r.[RowVersion]
    FROM [dbo].[Task_Recurrences] r
    JOIN [dbo].[Identity_Users] au ON au.[Id] = r.[AssigneeUserId]
    LEFT JOIN [dbo].[Identity_Users] ru ON ru.[Id] = r.[ReviewerUserId]
    LEFT JOIN [dbo].[Identity_Users] apu ON apu.[Id] = r.[ApproverUserId]
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = r.[OrgUnitId]
    WHERE r.[Id] = @Id;

    SELECT rr.[Id], rr.[Role], rr.[EntityType], ret.[Name] AS [EntityTypeName], rr.[EntityId], rr.[DisplayName],
           rr.[ReferenceCode], rr.[Note], rr.[DisplayOrder]
    FROM [dbo].[Task_RecurrenceRelations] rr
    LEFT JOIN [dbo].[Task_RelationEntityTypes] ret ON ret.[Code] = rr.[EntityType]
    WHERE rr.[RecurrenceId] = @Id
    ORDER BY rr.[DisplayOrder];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Task_ReviewRule_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    IF NOT EXISTS (SELECT 1 FROM [dbo].[fn_Task_AccessContext](@CurrentUserId)) SET @SearchTerm = N'__DENY__' + CAST(NEWID() AS NVARCHAR(50));

    SELECT r.[Id], r.[Name], r.[TargetType], r.[TargetUserId], tu.[FullName] AS [TargetUserName],
           r.[TargetOrgUnitId], ou.[Name] AS [TargetOrgUnitName], r.[LegalEntityId], le.[Name] AS [LegalEntityName],
           r.[ReviewMode], r.[ReviewerUserId], ru.[FullName] AS [ReviewerName],
           r.[ApprovalMode], r.[ApproverUserId], apu.[FullName] AS [ApproverName],
           r.[MinPriority], r.[IsActive], r.[Note], ISNULL(r.[UpdatedAtUtc], r.[CreatedAtUtc]) AS [UpdatedAtUtc], r.[RowVersion]
    FROM [dbo].[Task_ReviewRules] r
    LEFT JOIN [dbo].[Identity_Users] tu ON tu.[Id] = r.[TargetUserId]
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = r.[TargetOrgUnitId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = r.[LegalEntityId]
    LEFT JOIN [dbo].[Identity_Users] ru ON ru.[Id] = r.[ReviewerUserId]
    LEFT JOIN [dbo].[Identity_Users] apu ON apu.[Id] = r.[ApproverUserId]
    WHERE r.[IsDeleted] = 0
      AND (@SearchTerm IS NULL OR r.[Name] LIKE N'%' + @SearchTerm + N'%' OR tu.[FullName] LIKE N'%' + @SearchTerm + N'%' OR ou.[Name] LIKE N'%' + @SearchTerm + N'%')
    ORDER BY CASE r.[TargetType] WHEN N'User' THEN 1 WHEN N'OrgUnit' THEN 2 ELSE 3 END, r.[Name];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Task_RelationType_GetList]
AS
BEGIN
    SET NOCOUNT ON;
    SELECT [Code], [Name], [Description], [CanBeContact], [HasLookup], [Icon], [SortOrder]
    FROM [dbo].[Task_RelationEntityTypes]
    WHERE [IsActive] = 1
    ORDER BY [SortOrder], [Name];
END;
GO

-- Tra cứu thực thể cho đầu mối/liên kết — một SP cho mọi loại (whitelist theo @EntityType).
CREATE OR ALTER PROCEDURE [dbo].[sp_Task_RelationTarget_Search]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @EntityType NVARCHAR(50),
    @SearchTerm NVARCHAR(200) = NULL,
    @Top INT = 20
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);
    IF @Top IS NULL OR @Top < 1 OR @Top > 50 SET @Top = 20;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    DECLARE @Search NVARCHAR(210) = CASE WHEN @SearchTerm IS NULL THEN N'%' ELSE N'%' + @SearchTerm + N'%' END;

    IF NOT EXISTS (SELECT 1 FROM [dbo].[fn_Task_AccessContext](@CurrentUserId))
        SET @EntityType = N'__DENY__';

    DECLARE @R TABLE ([EntityId] UNIQUEIDENTIFIER, [Code] NVARCHAR(100), [Name] NVARCHAR(300), [SubTitle] NVARCHAR(300));

    IF @EntityType = N'USER'
        INSERT INTO @R
        SELECT TOP (@Top) p.[UserId], ISNULL(p.[EmployeeCode], u.[Username]), u.[FullName],
               CONCAT_WS(N' · ', p.[JobTitle], p.[OrgUnitName], u.[Email])
        FROM [dbo].[Identity_Users] u
        JOIN [dbo].[fn_Task_UserProfile](@Today) p ON p.[UserId] = u.[Id]
        WHERE u.[IsActive] = 1 AND (u.[FullName] LIKE @Search OR u.[Username] LIKE @Search OR u.[Email] LIKE @Search OR p.[EmployeeCode] LIKE @Search)
        ORDER BY u.[FullName];
    ELSE IF @EntityType = N'ORG_UNIT'
        INSERT INTO @R
        SELECT TOP (@Top) o.[Id], o.[Code], o.[Name], le.[Name]
        FROM [dbo].[Org_Units] o
        LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = o.[LegalEntityId]
        WHERE o.[Status] = N'Active' AND (o.[Name] LIKE @Search OR o.[Code] LIKE @Search OR o.[ShortName] LIKE @Search)
        ORDER BY o.[SortOrder], o.[Name];
    ELSE IF @EntityType = N'PARTNER'
        INSERT INTO @R
        SELECT TOP (@Top) p.[Id], p.[Code], op.[CompanyName], op.[TradingName]
        FROM [dbo].[Party_Parties] p
        JOIN [dbo].[Party_OrganizationParties] op ON op.[PartyId] = p.[Id]
        WHERE p.[IsDeleted] = 0 AND (op.[CompanyName] LIKE @Search OR op.[TradingName] LIKE @Search OR p.[Code] LIKE @Search OR op.[TaxId] LIKE @Search)
        ORDER BY op.[CompanyName];
    ELSE IF @EntityType = N'STUDENT'
        INSERT INTO @R
        SELECT TOP (@Top) s.[PartyId], p.[Code], LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName]))), le.[Name]
        FROM [dbo].[Std_StudentProfiles] s
        JOIN [dbo].[Party_Parties] p ON p.[Id] = s.[PartyId] AND p.[IsDeleted] = 0
        LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = s.[PartyId]
        LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = s.[LegalEntityId]
        WHERE s.[IsDeleted] = 0
          AND (p.[Code] LIKE @Search OR CONCAT(per.[LastName], N' ', per.[FirstName]) LIKE @Search)
        ORDER BY per.[FirstName], per.[LastName];
    ELSE IF @EntityType = N'PARTY'
        INSERT INTO @R
        SELECT TOP (@Top) p.[Id], p.[Code],
               COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName]))), N''), op.[CompanyName], p.[Code]),
               p.[PartyType]
        FROM [dbo].[Party_Parties] p
        LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
        LEFT JOIN [dbo].[Party_OrganizationParties] op ON op.[PartyId] = p.[Id]
        WHERE p.[IsDeleted] = 0
          AND (p.[Code] LIKE @Search OR CONCAT(per.[LastName], N' ', per.[FirstName]) LIKE @Search OR op.[CompanyName] LIKE @Search)
        ORDER BY p.[Code];
    ELSE IF @EntityType = N'STUDENT_APPLICATION'
        INSERT INTO @R
        SELECT TOP (@Top) a.[Id], a.[ApplicationCode],
               CONCAT(a.[ApplicationCode], N' — ', LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName])))),
               CONCAT_WS(N' · ', a.[TargetMarket], a.[IntakeTerm], a.[Status])
        FROM [dbo].[Adm_StudentApplications] a
        LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = a.[StudentPartyId]
        WHERE a.[IsDeleted] = 0
          AND (a.[ApplicationCode] LIKE @Search OR CONCAT(per.[LastName], N' ', per.[FirstName]) LIKE @Search)
        ORDER BY a.[CreatedAtUtc] DESC;
    ELSE IF @EntityType = N'LEGAL_ENTITY'
        INSERT INTO @R
        SELECT TOP (@Top) le.[Id], le.[Code], le.[Name], le.[TradingName]
        FROM [dbo].[Org_LegalEntities] le
        WHERE le.[IsDeleted] = 0 AND (le.[Name] LIKE @Search OR le.[Code] LIKE @Search)
        ORDER BY le.[Name];
    ELSE IF @EntityType = N'BUSINESS_UNIT'
        INSERT INTO @R
        SELECT TOP (@Top) bu.[Id], bu.[Code], bu.[Name], le.[Name]
        FROM [dbo].[Org_BusinessUnits] bu
        LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = bu.[LegalEntityId]
        WHERE bu.[IsDeleted] = 0 AND (bu.[Name] LIKE @Search OR bu.[Code] LIKE @Search)
        ORDER BY bu.[Name];
    ELSE IF @EntityType = N'BRANCH'
        INSERT INTO @R
        SELECT TOP (@Top) b.[Id], b.[Code], b.[Name], b.[Address]
        FROM [dbo].[Org_Branches] b
        WHERE b.[IsDeleted] = 0 AND (b.[Name] LIKE @Search OR b.[Code] LIKE @Search)
        ORDER BY b.[Name];

    SELECT [EntityId], [Code], [Name], [SubTitle] FROM @R;
END;
GO

-- =========================================================================
-- PHẦN 6: QUYỀN (Rule 40)
-- =========================================================================
DECLARE @TaskPermissions TABLE ([Code] NVARCHAR(100), [Name] NVARCHAR(150), [Module] NVARCHAR(50), [Description] NVARCHAR(250));
INSERT INTO @TaskPermissions ([Code], [Name], [Module], [Description]) VALUES
('task.item.view',     N'Xem công việc',                         'TASK', N'Xem công việc của tôi, tôi liên quan và của cấp dưới'),
('task.item.create',   N'Tạo công việc',                         'TASK', N'Tạo công việc và mẫu công việc định kỳ'),
('task.item.edit',     N'Cập nhật công việc',                    'TASK', N'Sửa công việc, ghi nhật ký tiến độ, chuyển trạng thái'),
('task.item.delete',   N'Xoá công việc',                         'TASK', N'Xoá mềm công việc chưa bắt đầu hoặc đã huỷ'),
('task.item.approve',  N'Rà soát & phê duyệt công việc',         'TASK', N'Rà soát / phê duyệt kết quả công việc được chỉ định'),
('task.item.manage',   N'Quản trị công việc',                    'TASK', N'Xem & thao tác mọi công việc trong phạm vi pháp nhân được cấp'),
('task.report.view',   N'Xem workload & báo cáo công việc',      'TASK', N'Xem workload, báo cáo ngày/tuần/tháng'),
('task.config.manage', N'Cấu hình module công việc',             'TASK', N'Cấu hình người rà soát / phê duyệt');

MERGE [dbo].[Identity_Permissions] AS target
USING @TaskPermissions AS src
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
    WHERE p.[Module] = 'TASK'
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
                      WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
END;
GO

-- Feature registry
IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL
BEGIN
    DECLARE @Features TABLE ([Id] UNIQUEIDENTIFIER, [Code] NVARCHAR(100), [Name] NVARCHAR(200), [Description] NVARCHAR(500),
                             [RoutePath] NVARCHAR(200), [ApiEndpoint] NVARCHAR(250), [ComponentKey] NVARCHAR(100), [Icon] NVARCHAR(100),
                             [OrderIndex] INT, [SupportedActions] NVARCHAR(500));
    INSERT INTO @Features VALUES
    ('E1000000-0000-0000-0000-000000004201', 'task.my_day',      N'Hôm nay của tôi',             N'Công việc trong ngày theo buổi, quá hạn, nhật ký hôm trước', '/tasks/my-day',     '/api/v1/tasks/my-day',           'MyDayPage',          'Sun',       10, '["view","edit"]'),
    ('E1000000-0000-0000-0000-000000004202', 'task.items',       N'Danh sách công việc',          N'Công việc, đầu mối, rà soát/phê duyệt',                      '/tasks',            '/api/v1/tasks',                  'TaskListPage',       'ListTodo',  20, '["view","create","edit","delete","approve"]'),
    ('E1000000-0000-0000-0000-000000004203', 'task.recurrences', N'Công việc định kỳ',            N'Mẫu lặp theo ngày / tuần / tháng',                           '/tasks/recurrences','/api/v1/tasks/recurrences',      'RecurrencePage',     'Repeat',    30, '["view","create","edit"]'),
    ('E1000000-0000-0000-0000-000000004204', 'task.workload',    N'Workload',                     N'Tải công việc theo nhân sự',                                 '/tasks/workload',   '/api/v1/tasks/workload',         'WorkloadPage',       'Gauge',     40, '["view"]'),
    ('E1000000-0000-0000-0000-000000004205', 'task.reports',     N'Báo cáo công việc',            N'Báo cáo ngày / tuần / tháng, so sánh kỳ',                    '/tasks/reports',    '/api/v1/tasks/reports/period',   'TaskReportPage',     'BarChart3', 50, '["view"]'),
    ('E1000000-0000-0000-0000-000000004206', 'task.review_rules',N'Cấu hình rà soát & phê duyệt', N'Người rà soát / phê duyệt theo nhân viên, phòng ban',        '/tasks/review-rules','/api/v1/tasks/review-rules',    'ReviewRulePage',     'ShieldCheck',60, '["view","create","edit","delete"]');

    MERGE [dbo].[System_Features] AS target
    USING (SELECT f.*, m.[Id] AS [ModuleId] FROM @Features f JOIN [dbo].[System_Modules] m ON m.[Code] = 'TASK') AS src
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

PRINT '--- Migration 20261115_0042 completed ---';
GO
