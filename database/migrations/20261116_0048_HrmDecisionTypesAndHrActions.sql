-- =========================================================================
-- MIGRATION: 20261116_0048_HrmDecisionTypesAndHrActions.sql
-- Module: HRM — S4 (Loại quyết định nhân sự) + E2 (Ghi nhận thay đổi quá trình công tác)
-- Nguồn nghiệp vụ: docs/hrm/HRM_ORG_AND_CATALOG_SETUP_SPEC_V1.md mục 8
--                  docs/hrm/HRM_EMPLOYEE_RECORD_SPEC_V1.md mục 5 (DEC-EMP-04/05/06)
--                  docs/hrm/HRM_TARGET_ARCHITECTURE_V2.md mục 3.4 (HrAction)
-- Mô tả:
--   1. Hrm_DecisionTypes (+ 3 cấu hình: văn bản pháp lý đi kèm, số quyết định, phê duyệt),
--      Hrm_DecisionTypeOverrides (pháp nhân tự chỉnh 3 cấu hình), Hrm_LegalEntitySettings (DEC-EMP-04),
--      Hrm_DecisionNumberSequences (số QĐ tự sinh theo pháp nhân + năm).
--   2. Hrm_HrActions — mọi thay đổi quá trình công tác đi qua một quyết định nhân sự.
--      Cột HrActionId trên phân công / hợp đồng / phụ lục / gói lương / sổ cái để liên kết và hủy.
--   3. Quy trình duyệt HRM_ACTION_APPROVAL (Workflow Engine, 1 cấp; ma trận duyệt DEC-HRM-16 chưa chốt).
--   4. Seed loại quyết định theo bảng mặc định mục 5.1 (SHD).
--   5. SP dòng thời gian + hộp chờ duyệt; quyền hrm.action.* và hrm.setup.decision.
-- Safety: Idempotent, không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
GO

-- =========================================================================
-- PHẦN 1: DANH MỤC LOẠI QUYẾT ĐỊNH (S4)
-- =========================================================================

IF OBJECT_ID('dbo.Hrm_DecisionTypes', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_DecisionTypes] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_DecisionTypes_Id DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_DecisionTypes_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_DecisionTypes_IsActive DEFAULT 1,
        [IsSystem] BIT NOT NULL CONSTRAINT DF_Hrm_DecisionTypes_IsSystem DEFAULT 0,
        [Category] NVARCHAR(30) NOT NULL,          -- Movement / Compensation / Contract / Termination
        [SystemAction] NVARCHAR(40) NOT NULL,      -- mã hành vi code hiểu (HRM-SETUP-001 nguyên tắc 4)
        [LegalDocumentMode] NVARCHAR(20) NOT NULL, -- None / Optional / Amendment / NewContract
        [DecisionNumberMode] NVARCHAR(20) NOT NULL,-- Hidden / Optional / Required / Auto
        [NumberingPattern] NVARCHAR(100) NULL,     -- vd {SEQ:3}/{YYYY}/QĐ-{LE}
        [ApprovalMode] NVARCHAR(30) NOT NULL,      -- ApplyImmediately / RequiresApproval
        [AllowBackdateDays] INT NULL,              -- NULL = không giới hạn (DEC-HRM-17 chưa chốt)
        [IsQuickAction] BIT NOT NULL CONSTRAINT DF_Hrm_DecisionTypes_Quick DEFAULT 1, -- hiện nút lớn ở bước A
        [Icon] NVARCHAR(30) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_DecisionTypes_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_DecisionTypes] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_DecisionTypes_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [CK_Hrm_DecisionTypes_LegalDoc] CHECK ([LegalDocumentMode] IN ('None', 'Optional', 'Amendment', 'NewContract')),
        CONSTRAINT [CK_Hrm_DecisionTypes_Number] CHECK ([DecisionNumberMode] IN ('Hidden', 'Optional', 'Required', 'Auto')),
        CONSTRAINT [CK_Hrm_DecisionTypes_Approval] CHECK ([ApprovalMode] IN ('ApplyImmediately', 'RequiresApproval')),
        CONSTRAINT [CK_Hrm_DecisionTypes_Backdate] CHECK ([AllowBackdateDays] IS NULL OR [AllowBackdateDays] >= 0)
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_DecisionTypes_Global_Code] ON [dbo].[Hrm_DecisionTypes] ([Code]) WHERE [LegalEntityId] IS NULL;
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_DecisionTypes_LE_Code] ON [dbo].[Hrm_DecisionTypes] ([LegalEntityId], [Code]) WHERE [LegalEntityId] IS NOT NULL;
END;
GO

-- Pháp nhân tự chỉnh 3 cấu hình của loại quyết định dùng chung (mục 5.1: "HR / PO tự chỉnh theo từng pháp nhân")
IF OBJECT_ID('dbo.Hrm_DecisionTypeOverrides', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_DecisionTypeOverrides] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_DecisionTypeOverrides_Id DEFAULT NEWSEQUENTIALID(),
        [DecisionTypeId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [LegalDocumentMode] NVARCHAR(20) NULL,
        [DecisionNumberMode] NVARCHAR(20) NULL,
        [ApprovalMode] NVARCHAR(30) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_DecisionTypeOverrides_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_DecisionTypeOverrides] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_DecisionTypeOverrides_Type] FOREIGN KEY ([DecisionTypeId]) REFERENCES [dbo].[Hrm_DecisionTypes] ([Id]),
        CONSTRAINT [FK_Hrm_DecisionTypeOverrides_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [CK_Hrm_DecisionTypeOverrides_LegalDoc] CHECK ([LegalDocumentMode] IS NULL OR [LegalDocumentMode] IN ('None', 'Optional', 'Amendment', 'NewContract')),
        CONSTRAINT [CK_Hrm_DecisionTypeOverrides_Number] CHECK ([DecisionNumberMode] IS NULL OR [DecisionNumberMode] IN ('Hidden', 'Optional', 'Required', 'Auto')),
        CONSTRAINT [CK_Hrm_DecisionTypeOverrides_Approval] CHECK ([ApprovalMode] IS NULL OR [ApprovalMode] IN ('ApplyImmediately', 'RequiresApproval'))
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_DecisionTypeOverrides] ON [dbo].[Hrm_DecisionTypeOverrides] ([DecisionTypeId], [LegalEntityId]);
END;
GO

-- Cấu hình HRM theo pháp nhân. DEC-EMP-04: đổi lương / phụ cấp thì bắt buộc kèm phụ lục (mặc định bật, pháp nhân được tắt)
IF OBJECT_ID('dbo.Hrm_LegalEntitySettings', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_LegalEntitySettings] (
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [RequireAmendmentOnCompensationChange] BIT NOT NULL CONSTRAINT DF_Hrm_LESettings_AmendComp DEFAULT 1,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_LESettings_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_LegalEntitySettings] PRIMARY KEY CLUSTERED ([LegalEntityId]),
        CONSTRAINT [FK_Hrm_LegalEntitySettings_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id])
    );
END;
GO

-- Số quyết định tự sinh: một dãy cho mỗi pháp nhân mỗi năm (dùng chung mọi loại quyết định)
IF OBJECT_ID('dbo.Hrm_DecisionNumberSequences', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_DecisionNumberSequences] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_DecisionNumberSequences_Id DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [Year] INT NOT NULL,
        [LastValue] INT NOT NULL CONSTRAINT DF_Hrm_DecisionNumberSequences_Last DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_DecisionNumberSequences_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_DecisionNumberSequences] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_DecisionNumberSequences_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [CK_Hrm_DecisionNumberSequences_Last] CHECK ([LastValue] >= 0)
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_DecisionNumberSequences] ON [dbo].[Hrm_DecisionNumberSequences] ([LegalEntityId], [Year]);
END;
GO

-- =========================================================================
-- PHẦN 2: QUYẾT ĐỊNH NHÂN SỰ (HrAction)
-- =========================================================================

IF OBJECT_ID('dbo.Hrm_HrActions', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_HrActions] (
        [Id] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [EmploymentId] UNIQUEIDENTIFIER NOT NULL,
        [DecisionTypeId] UNIQUEIDENTIFIER NOT NULL,
        [SystemAction] NVARCHAR(40) NOT NULL,
        [EffectiveDate] DATE NOT NULL,
        [DecisionNumber] NVARCHAR(50) NULL,
        [Status] NVARCHAR(20) NOT NULL,            -- Submitted / Applied / Rejected / Cancelled / Reverted / Corrected
        [PayloadJson] NVARCHAR(MAX) NOT NULL,      -- giá trị mới người dùng nhập
        [BeforeJson] NVARCHAR(MAX) NULL,           -- ảnh chụp trước khi áp dụng (để hiển thị cũ → mới)
        [UndoJson] NVARCHAR(MAX) NULL,             -- những gì cần trả lại khi hủy / đính chính
        [Summary] NVARCHAR(1000) NOT NULL,         -- câu tóm tắt bằng lời
        [Notes] NVARCHAR(1000) NULL,
        [WorkflowInstanceId] UNIQUEIDENTIFIER NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [DecidedByUserId] UNIQUEIDENTIFIER NULL,
        [DecidedAtUtc] DATETIME2(7) NULL,
        [DecisionComment] NVARCHAR(1000) NULL,
        [AppliedByUserId] UNIQUEIDENTIFIER NULL,
        [AppliedAtUtc] DATETIME2(7) NULL,
        [CancelledByUserId] UNIQUEIDENTIFIER NULL,
        [CancelledAtUtc] DATETIME2(7) NULL,
        [CancelReason] NVARCHAR(1000) NULL,
        [IsCorrection] BIT NOT NULL CONSTRAINT DF_Hrm_HrActions_IsCorrection DEFAULT 0,
        [CorrectsActionId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_HrActions_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_HrActions] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_HrActions_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Hrm_HrActions_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Hrm_HrActions_Employment] FOREIGN KEY ([EmploymentId]) REFERENCES [dbo].[Hrm_Employments] ([Id]),
        CONSTRAINT [FK_Hrm_HrActions_DecisionType] FOREIGN KEY ([DecisionTypeId]) REFERENCES [dbo].[Hrm_DecisionTypes] ([Id]),
        CONSTRAINT [FK_Hrm_HrActions_Corrects] FOREIGN KEY ([CorrectsActionId]) REFERENCES [dbo].[Hrm_HrActions] ([Id]),
        CONSTRAINT [CK_Hrm_HrActions_Status] CHECK ([Status] IN ('Submitted', 'Applied', 'Rejected', 'Cancelled', 'Reverted', 'Corrected'))
    );
    CREATE NONCLUSTERED INDEX [IX_Hrm_HrActions_Employee] ON [dbo].[Hrm_HrActions] ([EmployeeId], [EffectiveDate] DESC);
    CREATE NONCLUSTERED INDEX [IX_Hrm_HrActions_Employment_Status] ON [dbo].[Hrm_HrActions] ([EmploymentId], [Status]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_HrActions_Pending] ON [dbo].[Hrm_HrActions] ([LegalEntityId], [Status], [CreatedAtUtc]);
    -- Số quyết định không trùng trong pháp nhân (chỉ tính quyết định đang chờ duyệt / đã áp dụng)
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_HrActions_DecisionNumber] ON [dbo].[Hrm_HrActions] ([LegalEntityId], [DecisionNumber])
        WHERE [DecisionNumber] IS NOT NULL AND [Status] IN ('Submitted', 'Applied');
END;
GO

-- Liên kết các bản ghi do quyết định tạo ra
IF COL_LENGTH('dbo.Hrm_WorkAssignments', 'HrActionId') IS NULL ALTER TABLE [dbo].[Hrm_WorkAssignments] ADD [HrActionId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Hrm_EmploymentContracts', 'HrActionId') IS NULL ALTER TABLE [dbo].[Hrm_EmploymentContracts] ADD [HrActionId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Hrm_ContractAmendments', 'HrActionId') IS NULL ALTER TABLE [dbo].[Hrm_ContractAmendments] ADD [HrActionId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Hrm_CompensationPackages', 'HrActionId') IS NULL ALTER TABLE [dbo].[Hrm_CompensationPackages] ADD [HrActionId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Hrm_EmploymentEvents', 'HrActionId') IS NULL ALTER TABLE [dbo].[Hrm_EmploymentEvents] ADD [HrActionId] UNIQUEIDENTIFIER NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Hrm_EmploymentEvents_HrAction' AND object_id = OBJECT_ID('dbo.Hrm_EmploymentEvents'))
    CREATE NONCLUSTERED INDEX [IX_Hrm_EmploymentEvents_HrAction] ON [dbo].[Hrm_EmploymentEvents] ([HrActionId]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Hrm_WorkAssignments_HrAction' AND object_id = OBJECT_ID('dbo.Hrm_WorkAssignments'))
    CREATE NONCLUSTERED INDEX [IX_Hrm_WorkAssignments_HrAction] ON [dbo].[Hrm_WorkAssignments] ([HrActionId]);
GO

-- =========================================================================
-- PHẦN 3: QUY TRÌNH DUYỆT (Workflow Engine)
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM [dbo].[Wf_Definitions] WHERE [Code] = 'HRM_ACTION_APPROVAL')
BEGIN
    DECLARE @HrmDefId UNIQUEIDENTIFIER = 'D1000000-0000-0000-0000-000000004801';
    DECLARE @HrmSchemaJson NVARCHAR(MAX) = N'{
        "version": 1,
        "initialState": "PendingApproval",
        "states": [
            { "code": "PendingApproval", "name": "Chờ duyệt", "stateType": 1, "description": "Quyết định nhân sự chờ người có thẩm quyền duyệt" },
            { "code": "Approved", "name": "Đã duyệt", "stateType": 3, "description": "Quyết định được duyệt và áp dụng vào hồ sơ" },
            { "code": "Rejected", "name": "Trả lại", "stateType": 4, "description": "Quyết định không được duyệt" },
            { "code": "Cancelled", "name": "Đã hủy", "stateType": 5, "description": "Người lập rút lại trước khi duyệt" }
        ],
        "transitions": [
            { "id": "a1", "fromState": "PendingApproval", "toState": "Approved", "action": "Approve", "requiredPermission": "hrm.action.approve", "targetStatus": 2, "requiresComment": false },
            { "id": "a2", "fromState": "PendingApproval", "toState": "Rejected", "action": "Reject", "requiredPermission": "hrm.action.approve", "targetStatus": 3, "requiresComment": true },
            { "id": "a3", "fromState": "PendingApproval", "toState": "Cancelled", "action": "Cancel", "targetStatus": 4, "requiresComment": true }
        ]
    }';

    INSERT INTO [dbo].[Wf_Definitions] ([Id], [Code], [Name], [Description], [EntityType], [Version], [InitialState], [DefinitionJson], [IsActive], [CreatedAtUtc])
    VALUES (@HrmDefId, 'HRM_ACTION_APPROVAL', N'Duyệt quyết định nhân sự',
            N'Duyệt 1 cấp cho loại thay đổi "Cần duyệt" (HRM-EMP-001 E2). Ma trận duyệt nhiều cấp chờ DEC-HRM-16.',
            'HrmHrAction', 1, 'PendingApproval', @HrmSchemaJson, 1, SYSUTCDATETIME());

    INSERT INTO [dbo].[Wf_DefinitionVersions] ([Id], [DefinitionId], [Version], [InitialState], [DefinitionJson], [Status], [PublishedAtUtc])
    VALUES (NEWID(), @HrmDefId, 1, 'PendingApproval', @HrmSchemaJson, 'Published', SYSUTCDATETIME());
END;
GO

-- =========================================================================
-- PHẦN 4: SEED LOẠI QUYẾT ĐỊNH (bảng mặc định SHD — mục 5.1, DEC-EMP-05)
-- =========================================================================
MERGE [dbo].[Hrm_DecisionTypes] AS target
USING (VALUES
    -- Code,                 Name,                                  Category,       SystemAction,          LegalDoc,      Number,     Approval,            Backdate, Quick, Icon,        Sort, Pattern
    ('TRANSFER',             N'Đổi phòng ban / đơn vị',             'Movement',     'TRANSFER',            'None',        'Optional', 'ApplyImmediately',  30,       1,     'building',  10,   NULL),
    ('PROMOTE',              N'Thăng chức',                         'Movement',     'PROMOTE',             'Amendment',   'Auto',     'RequiresApproval',  30,       1,     'arrow-up',  20,   N'{SEQ:3}/{YYYY}/QĐ-{LE}'),
    ('CHANGE_COMPENSATION',  N'Điều chỉnh lương / phụ cấp',         'Compensation', 'CHANGE_COMPENSATION', 'Amendment',   'Auto',     'RequiresApproval',  30,       1,     'wallet',    30,   N'{SEQ:3}/{YYYY}/QĐ-{LE}'),
    ('CHANGE_MANAGER',       N'Đổi quản lý trực tiếp',              'Movement',     'CHANGE_MANAGER',      'None',        'Hidden',   'ApplyImmediately',  30,       1,     'user',      40,   NULL),
    ('CONCURRENT_ASSIGN',    N'Kiêm nhiệm',                         'Movement',     'CONCURRENT_ASSIGN',   'Optional',    'Optional', 'ApplyImmediately',  30,       1,     'plus',      50,   NULL),
    ('RELOCATE',             N'Đổi nơi làm việc (chi nhánh)',       'Movement',     'RELOCATE',            'None',        'Optional', 'ApplyImmediately',  30,       1,     'map-pin',   60,   NULL),
    ('CONFIRM_PROBATION',    N'Công nhận hết thử việc',             'Contract',     'CONFIRM_PROBATION',   'NewContract', 'Optional', 'ApplyImmediately',  30,       1,     'check',     70,   NULL),
    ('RENEW_CONTRACT',       N'Ký tiếp hợp đồng',                   'Contract',     'RENEW_CONTRACT',      'NewContract', 'Hidden',   'ApplyImmediately',  30,       1,     'file',      80,   NULL),
    ('CHANGE_GRADE',         N'Đổi cấp bậc (không đổi lương)',      'Movement',     'CHANGE_GRADE',        'None',        'Optional', 'ApplyImmediately',  30,       0,     'layers',    90,   NULL),
    ('DEMOTE',               N'Giáng chức / miễn nhiệm',            'Movement',     'DEMOTE',              'Amendment',   'Auto',     'RequiresApproval',  30,       0,     'arrow-down',100,  N'{SEQ:3}/{YYYY}/QĐ-{LE}'),
    ('APPOINT',              N'Bổ nhiệm',                           'Movement',     'APPOINT',             'Amendment',   'Auto',     'RequiresApproval',  30,       0,     'award',     110,  N'{SEQ:3}/{YYYY}/QĐ-{LE}'),
    ('END_CONCURRENT',       N'Thôi kiêm nhiệm',                    'Movement',     'END_CONCURRENT',      'None',        'Optional', 'ApplyImmediately',  30,       0,     'minus',     120,  NULL),
    ('TERMINATE',            N'Nghỉ việc',                          'Termination',  'TERMINATE',           'None',        'Auto',     'RequiresApproval',  30,       1,     'door',      900,  N'{SEQ:3}/{YYYY}/QĐ-{LE}')
) AS src ([Code], [Name], [Category], [SystemAction], [LegalDocumentMode], [DecisionNumberMode], [ApprovalMode], [AllowBackdateDays], [IsQuickAction], [Icon], [SortOrder], [NumberingPattern])
ON (target.[LegalEntityId] IS NULL AND target.[Code] = src.[Code])
WHEN NOT MATCHED THEN
    INSERT ([Code], [Name], [Category], [SystemAction], [LegalDocumentMode], [DecisionNumberMode], [ApprovalMode], [AllowBackdateDays],
            [IsQuickAction], [Icon], [SortOrder], [NumberingPattern], [IsSystem])
    VALUES (src.[Code], src.[Name], src.[Category], src.[SystemAction], src.[LegalDocumentMode], src.[DecisionNumberMode], src.[ApprovalMode],
            src.[AllowBackdateDays], src.[IsQuickAction], src.[Icon], src.[SortOrder], src.[NumberingPattern], 1);
GO

-- =========================================================================
-- PHẦN 5: SP ĐỌC
-- =========================================================================

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Setup_DecisionType_GetList]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    -- Cấu hình hiệu lực = ghi đè của pháp nhân (nếu có) rồi tới cấu hình chung
    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[Description], t.[SortOrder],
           t.[IsActive], t.[IsSystem], t.[Category], t.[SystemAction],
           t.[LegalDocumentMode], t.[DecisionNumberMode], t.[ApprovalMode], t.[NumberingPattern], t.[AllowBackdateDays],
           t.[IsQuickAction], t.[Icon],
           COALESCE(o.[LegalDocumentMode], t.[LegalDocumentMode]) AS [EffectiveLegalDocumentMode],
           COALESCE(o.[DecisionNumberMode], t.[DecisionNumberMode]) AS [EffectiveDecisionNumberMode],
           COALESCE(o.[ApprovalMode], t.[ApprovalMode]) AS [EffectiveApprovalMode],
           o.[Id] AS [OverrideId], o.[LegalDocumentMode] AS [OverrideLegalDocumentMode], o.[DecisionNumberMode] AS [OverrideDecisionNumberMode],
           o.[ApprovalMode] AS [OverrideApprovalMode], o.[RowVersion] AS [OverrideRowVersion],
           (SELECT COUNT(1) FROM [dbo].[Hrm_HrActions] a WHERE a.[DecisionTypeId] = t.[Id] AND a.[Status] IN ('Submitted', 'Applied')) AS [UsageCount],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Hrm_DecisionTypes] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    LEFT JOIN [dbo].[Hrm_DecisionTypeOverrides] o ON o.[DecisionTypeId] = t.[Id] AND o.[LegalEntityId] = @LegalEntityId
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY t.[SortOrder], t.[Name];
END;
GO

/*
  Dòng thời gian quá trình công tác (HRM-EMP-001 mục 5.4): quyết định nhân sự (mọi trạng thái)
  + sự kiện sổ cái cũ chưa gắn quyết định (tiếp nhận, tái tuyển, nghỉ việc, điều chuyển trước E2).
*/
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_GetTimeline]
    @EmployeeId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT x.* FROM (
        SELECT CAST('Action' AS NVARCHAR(10)) AS [Kind],
               a.[Id] AS [Id], a.[EmploymentId], a.[EffectiveDate], a.[Status], a.[SystemAction],
               a.[DecisionTypeId], t.[Code] AS [DecisionTypeCode], t.[Name] AS [Title], t.[Icon], t.[Category],
               a.[DecisionNumber], a.[Summary], a.[Notes], a.[PayloadJson], a.[BeforeJson],
               a.[CreatedByUserId], cu.[FullName] AS [CreatedByName], a.[CreatedAtUtc],
               a.[DecidedByUserId], du.[FullName] AS [DecidedByName], a.[DecidedAtUtc], a.[DecisionComment],
               a.[AppliedAtUtc], a.[CancelledAtUtc], a.[CancelReason], xu.[FullName] AS [CancelledByName],
               a.[IsCorrection], a.[CorrectsActionId], a.[WorkflowInstanceId], a.[RowVersion]
        FROM [dbo].[Hrm_HrActions] a
        JOIN [dbo].[Hrm_DecisionTypes] t ON t.[Id] = a.[DecisionTypeId]
        LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = a.[CreatedByUserId]
        LEFT JOIN [dbo].[Identity_Users] du ON du.[Id] = a.[DecidedByUserId]
        LEFT JOIN [dbo].[Identity_Users] xu ON xu.[Id] = a.[CancelledByUserId]
        WHERE a.[EmployeeId] = @EmployeeId

        UNION ALL

        SELECT CAST('Event' AS NVARCHAR(10)), e.[Id], e.[EmploymentId], CAST(e.[EffectiveDate] AS DATE), CAST('Applied' AS NVARCHAR(20)), e.[EventCode],
               NULL, NULL,
               CASE e.[EventCode]
                    WHEN 'HIRED' THEN N'Tiếp nhận'
                    WHEN 'REHIRED' THEN N'Tái tuyển dụng'
                    WHEN 'TERMINATED' THEN N'Nghỉ việc'
                    WHEN 'ASSIGNMENT_TRANSFERRED' THEN N'Điều chuyển / phân công'
                    WHEN 'PROBATION_PASSED' THEN N'Hết thử việc'
                    WHEN 'CONTRACT_SIGNED' THEN N'Ký hợp đồng'
                    WHEN 'CONTRACT_AMENDED' THEN N'Ký phụ lục'
                    WHEN 'COMPENSATION_CHANGED' THEN N'Thay đổi lương'
                    ELSE e.[EventCode] END,
               CASE e.[EventCode] WHEN 'HIRED' THEN 'building' WHEN 'REHIRED' THEN 'rotate' WHEN 'TERMINATED' THEN 'door' ELSE 'file' END,
               CAST('Legacy' AS NVARCHAR(30)),
               e.[DecisionNumber], COALESCE(e.[Reason], N''), NULL, NULL, NULL,
               e.[ActorUserId], au.[FullName], e.[CreatedAtUtc],
               NULL, NULL, NULL, NULL, e.[CreatedAtUtc], NULL, NULL, NULL,
               CAST(0 AS BIT), NULL, NULL, NULL
        FROM [dbo].[Hrm_EmploymentEvents] e
        LEFT JOIN [dbo].[Identity_Users] au ON au.[Id] = e.[ActorUserId]
        WHERE e.[EmployeeId] = @EmployeeId AND e.[HrActionId] IS NULL
    ) x
    ORDER BY x.[EffectiveDate] DESC, x.[CreatedAtUtc] DESC;
END;
GO

/* Hộp quyết định chờ duyệt theo pháp nhân (NULL = mọi pháp nhân; quyền lọc ở tầng ứng dụng). */
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_HrAction_GetPending]
    @LegalEntityId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT a.[Id], a.[LegalEntityId], le.[Name] AS [LegalEntityName], a.[EmployeeId], e.[EmployeeCode],
           LTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName])) AS [EmployeeName],
           a.[EffectiveDate], a.[DecisionNumber], t.[Name] AS [Title], t.[Icon], a.[Summary],
           a.[CreatedByUserId], cu.[FullName] AS [CreatedByName], a.[CreatedAtUtc], a.[RowVersion]
    FROM [dbo].[Hrm_HrActions] a
    JOIN [dbo].[Hrm_DecisionTypes] t ON t.[Id] = a.[DecisionTypeId]
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = a.[EmployeeId]
    JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = a.[LegalEntityId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = a.[CreatedByUserId]
    WHERE a.[Status] = 'Submitted' AND (@LegalEntityId IS NULL OR a.[LegalEntityId] = @LegalEntityId)
    ORDER BY a.[CreatedAtUtc];
END;
GO

-- =========================================================================
-- PHẦN 6: QUYỀN (Rule 40) + FEATURE REGISTRY
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('hrm.action.create',   N'Ghi nhận thay đổi nhân sự',      'HRM', N'Lập quyết định thay đổi quá trình công tác (đổi phòng ban, thăng chức, điều chỉnh lương...)'),
    ('hrm.action.approve',  N'Duyệt quyết định nhân sự',       'HRM', N'Duyệt / trả lại quyết định thuộc loại "Cần duyệt" trong pháp nhân. Người lập không tự duyệt'),
    ('hrm.action.correct',  N'Đính chính quyết định nhân sự',  'HRM', N'Đính chính thay đổi đã áp dụng (bắt buộc lý do) và ghi nhận hồi tố quá số ngày cho phép'),
    ('hrm.setup.decision',  N'Quản trị loại quyết định',       'HRM', N'Thêm, sửa loại quyết định nhân sự và 3 cấu hình (văn bản đi kèm, số quyết định, phê duyệt) theo pháp nhân')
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
    WHERE p.[Code] IN ('hrm.action.create', 'hrm.action.approve', 'hrm.action.correct', 'hrm.setup.decision')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
                      WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
END;
GO

IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[System_Modules] WHERE [Code] = 'HRM')
BEGIN
    MERGE [dbo].[System_Features] AS target
    USING (
        SELECT CAST(src.[Id] AS UNIQUEIDENTIFIER) AS [Id], m.[Id] AS [ModuleId], src.[Code], src.[Name], src.[Description],
               src.[RoutePath], src.[ApiEndpoint], src.[ComponentKey], src.[Icon], src.[OrderIndex], '["view","create","edit"]' AS [SupportedActions]
        FROM [dbo].[System_Modules] m
        CROSS JOIN (VALUES
            ('E1000000-0000-0000-0000-000000004801', 'hrm.setup.decision-types', N'Loại quyết định nhân sự',
             N'Loại thay đổi + văn bản pháp lý đi kèm, số quyết định, phê duyệt theo pháp nhân', '/hrm/setup/decision-types',
             '/api/v1/hrm/decision-types', 'DecisionTypesPage', 'FileSignature', 93),
            ('E1000000-0000-0000-0000-000000004802', 'hrm.actions.pending', N'Quyết định chờ duyệt',
             N'Duyệt / trả lại quyết định nhân sự cần duyệt', '/hrm/actions/pending', '/api/v1/hrm/actions', 'PendingHrActionsPage', 'ClipboardCheck', 25)
        ) AS src ([Id], [Code], [Name], [Description], [RoutePath], [ApiEndpoint], [ComponentKey], [Icon], [OrderIndex])
        WHERE m.[Code] = 'HRM'
    ) AS src
    ON (target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description], target.[RoutePath] = src.[RoutePath],
                   target.[ApiEndpoint] = src.[ApiEndpoint], target.[ComponentKey] = src.[ComponentKey], target.[Icon] = src.[Icon],
                   target.[OrderIndex] = src.[OrderIndex], target.[SupportedActions] = src.[SupportedActions], target.[ModuleId] = src.[ModuleId]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey], [Icon], [OrderIndex],
                [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
        VALUES (src.[Id], src.[ModuleId], src.[Code], src.[Name], src.[Description], 'Screen', src.[RoutePath], src.[ApiEndpoint], src.[ComponentKey],
                src.[Icon], src.[OrderIndex], src.[SupportedActions], 'Active', 'HR / Corporate Team', 'Internal', 1, SYSUTCDATETIME());
END;
GO

PRINT '--- Migration 20261116_0048 completed ---';
GO
