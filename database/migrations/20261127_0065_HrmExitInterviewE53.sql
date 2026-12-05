-- =========================================================================
-- MIGRATION: 20261127_0065_HrmExitInterviewE53.sql
-- Module: HRM — E5.3 Phỏng vấn nghỉ việc (docs/hrm/HRM_OFFBOARDING_E5_DESIGN.md mục 6)
-- Mô tả:
--   1. Bảng: Hrm_ExitInterviewMetrics (chỉ tiêu chuẩn), Hrm_ExitInterviewTemplates (mẫu: biểu mẫu động + điều kiện áp dụng),
--      Hrm_ExitInterviewTemplateFields (câu hỏi ↔ chỉ tiêu), Hrm_ExitInterviews (phiếu + ảnh chụp câu hỏi + câu trả lời),
--      Hrm_ExitInterviewMetricValues (giá trị chuẩn hóa cho báo cáo).
--   2. Quyền hrm.exit_interview.view / .conduct (Rule 40) — cấp ADMINISTRATORS.
--   3. Tính năng hrm.exit-interview (chủ sở hữu biểu mẫu động HRM_EXIT_INTERVIEW_*).
--   4. Danh mục HRM_EXIT_SCALE5 (thang 1–5), HRM_EXIT_PRIMARY_REASON (lý do chính rời đi).
--   5. Chỉ tiêu chuẩn + mẫu chuẩn STD (biểu mẫu HRM_EXIT_INTERVIEW_STD phiên bản 1 đã xuất bản + ánh xạ chỉ tiêu).
-- Câu trả lời KHÔNG lưu ở System_FormFieldValues: bảng đó không gắn phiên bản biểu mẫu và API form-runtime không kiểm quyền
-- theo nghiệp vụ — câu trả lời phỏng vấn chỉ người có hrm.exit_interview.view được xem (mục 6.3).
-- Safety: Idempotent (IF NOT EXISTS / MERGE), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
PRINT '--- Migration 20261127_0065: HRM E5.3 Exit interview ---';
GO

-- =========================================================================
-- PHẦN 1: BẢNG
-- =========================================================================
IF OBJECT_ID(N'[dbo].[Hrm_ExitInterviewMetrics]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_ExitInterviewMetrics] (
        [Id] UNIQUEIDENTIFIER NOT NULL,
        [Code] NVARCHAR(40) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [ValueKind] NVARCHAR(20) NOT NULL,
        [SortOrder] INT NOT NULL CONSTRAINT [DF_Hrm_ExitInterviewMetrics_SortOrder] DEFAULT 0,
        [IsActive] BIT NOT NULL CONSTRAINT [DF_Hrm_ExitInterviewMetrics_IsActive] DEFAULT 1,
        [CreatedAtUtc] DATETIME2(7) NOT NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_ExitInterviewMetrics] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_Hrm_ExitInterviewMetrics_Kind] CHECK ([ValueKind] IN (N'Scale5', N'YesNo', N'Choice', N'Text'))
    );
    CREATE UNIQUE INDEX [UX_Hrm_ExitInterviewMetrics_Code] ON [dbo].[Hrm_ExitInterviewMetrics] ([Code]);
END;
GO

IF OBJECT_ID(N'[dbo].[Hrm_ExitInterviewTemplates]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_ExitInterviewTemplates] (
        [Id] UNIQUEIDENTIFIER NOT NULL,
        [Code] NVARCHAR(30) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [FormCode] NVARCHAR(100) NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [ReasonGroupId] UNIQUEIDENTIFIER NULL,
        [Priority] INT NOT NULL CONSTRAINT [DF_Hrm_ExitInterviewTemplates_Priority] DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT [DF_Hrm_ExitInterviewTemplates_IsActive] DEFAULT 1,
        [Description] NVARCHAR(500) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_ExitInterviewTemplates] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Hrm_ExitInterviewTemplates_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Hrm_ExitInterviewTemplates_ReasonGroup] FOREIGN KEY ([ReasonGroupId]) REFERENCES [dbo].[Hrm_TerminationReasonGroups] ([Id])
    );
    CREATE UNIQUE INDEX [UX_Hrm_ExitInterviewTemplates_Code] ON [dbo].[Hrm_ExitInterviewTemplates] ([Code]);
END;
GO

IF OBJECT_ID(N'[dbo].[Hrm_ExitInterviewTemplateFields]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_ExitInterviewTemplateFields] (
        [Id] UNIQUEIDENTIFIER NOT NULL,
        [TemplateId] UNIQUEIDENTIFIER NOT NULL,
        [FieldCode] NVARCHAR(100) NOT NULL,
        [MetricCode] NVARCHAR(40) NOT NULL,
        CONSTRAINT [PK_Hrm_ExitInterviewTemplateFields] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Hrm_ExitInterviewTemplateFields_Template] FOREIGN KEY ([TemplateId]) REFERENCES [dbo].[Hrm_ExitInterviewTemplates] ([Id]) ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX [UX_Hrm_ExitInterviewTemplateFields_Field] ON [dbo].[Hrm_ExitInterviewTemplateFields] ([TemplateId], [FieldCode]);
END;
GO

IF OBJECT_ID(N'[dbo].[Hrm_ExitInterviews]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_ExitInterviews] (
        [Id] UNIQUEIDENTIFIER NOT NULL,
        [OffboardingCaseId] UNIQUEIDENTIFIER NOT NULL,
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [TemplateId] UNIQUEIDENTIFIER NULL,
        [TemplateName] NVARCHAR(200) NULL,
        [FormCode] NVARCHAR(100) NULL,
        [FormVersionNo] INT NULL,
        [QuestionsJson] NVARCHAR(MAX) NOT NULL,
        [AnswersJson] NVARCHAR(MAX) NULL,
        [Status] NVARCHAR(20) NOT NULL,
        [DueDate] DATE NOT NULL,
        [InvitedAtUtc] DATETIME2(7) NULL,
        [LastRemindedAtUtc] DATETIME2(7) NULL,
        [ReminderCount] INT NOT NULL CONSTRAINT [DF_Hrm_ExitInterviews_ReminderCount] DEFAULT 0,
        [SubmittedAtUtc] DATETIME2(7) NULL,
        [DeclineReason] NVARCHAR(1000) NULL,
        [HrNote] NVARCHAR(2000) NULL,
        [ClosedByUserId] UNIQUEIDENTIFIER NULL,
        [ClosedAtUtc] DATETIME2(7) NULL,
        [WaiveReason] NVARCHAR(500) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_ExitInterviews] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Hrm_ExitInterviews_Case] FOREIGN KEY ([OffboardingCaseId]) REFERENCES [dbo].[Hrm_OffboardingCases] ([Id]),
        CONSTRAINT [FK_Hrm_ExitInterviews_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Hrm_ExitInterviews_Template] FOREIGN KEY ([TemplateId]) REFERENCES [dbo].[Hrm_ExitInterviewTemplates] ([Id]),
        CONSTRAINT [CK_Hrm_ExitInterviews_Status] CHECK ([Status] IN (N'Pending', N'Submitted', N'Completed', N'Declined', N'Waived', N'Cancelled')),
        CONSTRAINT [CK_Hrm_ExitInterviews_Questions] CHECK (ISJSON([QuestionsJson]) = 1),
        CONSTRAINT [CK_Hrm_ExitInterviews_Answers] CHECK ([AnswersJson] IS NULL OR ISJSON([AnswersJson]) = 1)
    );
    CREATE UNIQUE INDEX [UX_Hrm_ExitInterviews_Case] ON [dbo].[Hrm_ExitInterviews] ([OffboardingCaseId]);
    CREATE INDEX [IX_Hrm_ExitInterviews_LegalEntity_Status] ON [dbo].[Hrm_ExitInterviews] ([LegalEntityId], [Status]) INCLUDE ([DueDate]);
    CREATE INDEX [IX_Hrm_ExitInterviews_Employee] ON [dbo].[Hrm_ExitInterviews] ([EmployeeId]);
END;
GO

IF OBJECT_ID(N'[dbo].[Hrm_ExitInterviewMetricValues]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_ExitInterviewMetricValues] (
        [Id] UNIQUEIDENTIFIER NOT NULL,
        [ExitInterviewId] UNIQUEIDENTIFIER NOT NULL,
        [MetricCode] NVARCHAR(40) NOT NULL,
        [FieldCode] NVARCHAR(100) NOT NULL,
        [NumericValue] DECIMAL(9, 2) NULL,
        [OptionCode] NVARCHAR(100) NULL,
        [OptionLabel] NVARCHAR(300) NULL,
        [TextValue] NVARCHAR(2000) NULL,
        CONSTRAINT [PK_Hrm_ExitInterviewMetricValues] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Hrm_ExitInterviewMetricValues_Interview] FOREIGN KEY ([ExitInterviewId]) REFERENCES [dbo].[Hrm_ExitInterviews] ([Id]) ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX [UX_Hrm_ExitInterviewMetricValues] ON [dbo].[Hrm_ExitInterviewMetricValues] ([ExitInterviewId], [MetricCode]);
    CREATE INDEX [IX_Hrm_ExitInterviewMetricValues_Metric] ON [dbo].[Hrm_ExitInterviewMetricValues] ([MetricCode]) INCLUDE ([NumericValue], [OptionCode]);
END;
GO

-- =========================================================================
-- PHẦN 2: QUYỀN (Rule 40)
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('hrm.exit_interview.view',    N'Xem kết quả phỏng vấn nghỉ việc', 'HRM', N'Xem phiếu, câu trả lời, nhận xét nội bộ và báo cáo phân tích nghỉ việc trong pháp nhân'),
    ('hrm.exit_interview.conduct', N'Xử lý phỏng vấn nghỉ việc',       'HRM', N'Nhắc điền phiếu, gia hạn, miễn phỏng vấn, ghi nhận xét nội bộ, hoàn tất phiếu')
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
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Code] IN ('hrm.exit_interview.view', 'hrm.exit_interview.conduct')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
GO

-- =========================================================================
-- PHẦN 3: TÍNH NĂNG (chủ sở hữu biểu mẫu động)
-- =========================================================================
IF OBJECT_ID(N'[dbo].[System_Features]', N'U') IS NOT NULL
BEGIN
    MERGE [dbo].[System_Features] AS target
    USING (
        SELECT CAST('E1000000-0000-0000-0000-000000006501' AS UNIQUEIDENTIFIER) AS [Id], m.[Id] AS [ModuleId], 'hrm.exit-interview' AS [Code],
               N'Phỏng vấn nghỉ việc' AS [Name], N'Phiếu phỏng vấn nghỉ việc (biểu mẫu động), theo dõi và báo cáo phân tích nghỉ việc' AS [Description],
               '/hrm/exit-interviews' AS [RoutePath], '/api/v1/hrm/exit-interviews' AS [ApiEndpoint], 'ExitInterviewListPage' AS [ComponentKey],
               'MessageSquareQuote' AS [Icon], 60 AS [OrderIndex], '["view","conduct"]' AS [SupportedActions]
        FROM [dbo].[System_Modules] m WHERE m.[Code] = 'HRM'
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
                src.[Icon], src.[OrderIndex], src.[SupportedActions], 'Active', 'HR / Corporate Team', 'Confidential', 1, SYSUTCDATETIME());
END;
GO

-- =========================================================================
-- PHẦN 4: DANH MỤC LỰA CHỌN
-- =========================================================================
MERGE [dbo].[System_MasterDataCatalogs] AS target
USING (VALUES
    (CAST('C5000000-0000-0000-0000-000000006510' AS UNIQUEIDENTIFIER), 'HRM_EXIT_SCALE5', N'Thang hài lòng 1–5 (phỏng vấn nghỉ việc)'),
    (CAST('C5000000-0000-0000-0000-000000006511' AS UNIQUEIDENTIFIER), 'HRM_EXIT_PRIMARY_REASON', N'Lý do chính rời công ty (phỏng vấn nghỉ việc)')
) AS src ([Id], [Code], [Name])
ON (target.[Code] = src.[Code])
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Description], [IsSystem], [CreatedAtUtc], [OwnerModule], [ScopePolicy], [IsActive])
    VALUES (src.[Id], src.[Code], src.[Name], N'Dùng cho biểu mẫu phỏng vấn nghỉ việc', 1, SYSUTCDATETIME(), 'HRM', 'GLOBAL', 1);
GO

DECLARE @Scale UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'HRM_EXIT_SCALE5');
DECLARE @Reason UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'HRM_EXIT_PRIMARY_REASON');

INSERT INTO [dbo].[System_MasterDataItems] ([Id], [CatalogId], [Code], [Name], [Value], [DisplayOrder], [IsActive], [CreatedAtUtc])
SELECT NEWID(), s.[CatalogId], s.[Code], s.[Name], s.[Value], s.[DisplayOrder], 1, SYSUTCDATETIME()
FROM (VALUES
    (@Scale, '1', N'1 — Rất không hài lòng', '1', 1),
    (@Scale, '2', N'2 — Không hài lòng', '2', 2),
    (@Scale, '3', N'3 — Bình thường', '3', 3),
    (@Scale, '4', N'4 — Hài lòng', '4', 4),
    (@Scale, '5', N'5 — Rất hài lòng', '5', 5),
    (@Reason, 'PAY', N'Thu nhập, phúc lợi', NULL, 1),
    (@Reason, 'GROWTH', N'Cơ hội học hỏi, thăng tiến', NULL, 2),
    (@Reason, 'MANAGER', N'Quản lý trực tiếp', NULL, 3),
    (@Reason, 'WORKLOAD', N'Khối lượng, áp lực công việc', NULL, 4),
    (@Reason, 'ENVIRONMENT', N'Môi trường, văn hóa làm việc', NULL, 5),
    (@Reason, 'NEW_JOB', N'Có cơ hội việc làm tốt hơn', NULL, 6),
    (@Reason, 'PERSONAL', N'Lý do cá nhân, gia đình', NULL, 7),
    (@Reason, 'RELOCATION', N'Chuyển nơi ở', NULL, 8),
    (@Reason, 'STUDY', N'Đi học', NULL, 9),
    (@Reason, 'OTHER', N'Khác', NULL, 10)
) AS s ([CatalogId], [Code], [Name], [Value], [DisplayOrder])
WHERE s.[CatalogId] IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM [dbo].[System_MasterDataItems] i WHERE i.[CatalogId] = s.[CatalogId] AND i.[Code] = s.[Code]);
GO

-- =========================================================================
-- PHẦN 5: CHỈ TIÊU CHUẨN + MẪU CHUẨN
-- =========================================================================
MERGE [dbo].[Hrm_ExitInterviewMetrics] AS target
USING (VALUES
    ('REASON_PRIMARY',  N'Lý do chính rời đi',                  'Choice', 10),
    ('SAT_JOB',         N'Hài lòng với công việc',              'Scale5', 20),
    ('SAT_MANAGER',     N'Hài lòng với quản lý trực tiếp',      'Scale5', 30),
    ('SAT_PAY',         N'Hài lòng với thu nhập, phúc lợi',     'Scale5', 40),
    ('SAT_ENV',         N'Hài lòng với môi trường làm việc',    'Scale5', 50),
    ('SAT_GROWTH',      N'Hài lòng với cơ hội phát triển',      'Scale5', 60),
    ('WOULD_RETURN',    N'Sẵn sàng quay lại làm việc',          'YesNo',  70),
    ('WOULD_RECOMMEND', N'Sẵn sàng giới thiệu người quen',      'YesNo',  80),
    ('SUGGESTION',      N'Góp ý cho công ty',                    'Text',   90)
) AS src ([Code], [Name], [ValueKind], [SortOrder])
ON (target.[Code] = src.[Code])
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [ValueKind], [SortOrder], [IsActive], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[ValueKind], src.[SortOrder], 1, SYSUTCDATETIME());
GO

DECLARE @FeatureId UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[System_Features] WHERE [Code] = 'hrm.exit-interview');
DECLARE @FormId UNIQUEIDENTIFIER = 'C5000000-0000-0000-0000-000000006501';
DECLARE @VersionId UNIQUEIDENTIFIER = 'C5000000-0000-0000-0000-000000006502';
DECLARE @TemplateId UNIQUEIDENTIFIER = 'C5000000-0000-0000-0000-000000006503';
DECLARE @Scale UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'HRM_EXIT_SCALE5');
DECLARE @Reason UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'HRM_EXIT_PRIMARY_REASON');

IF @FeatureId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM [dbo].[System_FormDefinitions] WHERE [FormCode] = 'HRM_EXIT_INTERVIEW_STD')
BEGIN
    INSERT INTO [dbo].[System_FormDefinitions] ([Id], [FeatureId], [FormCode], [Name], [TargetType], [Status], [CreatedAtUtc])
    VALUES (@FormId, @FeatureId, 'HRM_EXIT_INTERVIEW_STD', N'Phỏng vấn nghỉ việc — mẫu chuẩn', 'HRM_EXIT_INTERVIEW_STD', 'ACTIVE', SYSUTCDATETIME());

    INSERT INTO [dbo].[System_FormSections] ([FormDefinitionId], [SectionKey], [TabKey], [Name], [DisplayOrder], [IsConfigurable], [CreatedAtUtc])
    VALUES (@FormId, 'MAIN', 'MAIN', N'Câu hỏi', 1, 1, SYSUTCDATETIME());

    INSERT INTO [dbo].[System_FormVersions] ([Id], [FormDefinitionId], [VersionNo], [State], [PublishedAtUtc], [PublishedBy], [CreatedAtUtc])
    VALUES (@VersionId, @FormId, 1, 'PUBLISHED', SYSUTCDATETIME(), 'SYSTEM_SEED', SYSUTCDATETIME());

    INSERT INTO [dbo].[System_FormFields] ([Id], [FormVersionId], [FieldCode], [SectionKey], [Label], [ControlType], [BindingMode], [BindingKey],
                                           [CatalogId], [Required], [ReadOnly], [Visible], [DisplayOrder], [DataClassification], [CreatedAtUtc])
    SELECT NEWID(), @VersionId, f.[Code], 'MAIN', f.[Label], f.[Control], 'DYNAMIC_VALUE', NULL, f.[CatalogId], f.[Required], 0, 1, f.[Ord], 'CONFIDENTIAL', SYSUTCDATETIME()
    FROM (VALUES
        ('reason_primary',  N'Lý do chính khiến bạn rời công ty là gì?',                         'RADIO',    @Reason, 1, 10),
        ('reason_detail',   N'Bạn có thể chia sẻ thêm về lý do này không?',                      'TEXTAREA', NULL,    0, 20),
        ('sat_job',         N'Mức độ hài lòng với công việc đảm nhận',                           'RADIO',    @Scale,  1, 30),
        ('sat_manager',     N'Mức độ hài lòng với quản lý trực tiếp',                            'RADIO',    @Scale,  1, 40),
        ('sat_pay',         N'Mức độ hài lòng với thu nhập, phúc lợi',                           'RADIO',    @Scale,  1, 50),
        ('sat_env',         N'Mức độ hài lòng với môi trường, văn hóa làm việc',                 'RADIO',    @Scale,  1, 60),
        ('sat_growth',      N'Mức độ hài lòng với cơ hội học hỏi, phát triển',                   'RADIO',    @Scale,  1, 70),
        ('would_return',    N'Bạn có sẵn sàng quay lại làm việc với công ty trong tương lai?',   'BOOLEAN',  NULL,    1, 80),
        ('would_recommend', N'Bạn có sẵn sàng giới thiệu người quen vào làm việc tại công ty?',  'BOOLEAN',  NULL,    1, 90),
        ('suggestions',     N'Góp ý để công ty làm tốt hơn',                                     'TEXTAREA', NULL,    0, 100)
    ) AS f ([Code], [Label], [Control], [CatalogId], [Required], [Ord]);
END;

IF NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_ExitInterviewTemplates] WHERE [Code] = 'STD')
BEGIN
    INSERT INTO [dbo].[Hrm_ExitInterviewTemplates] ([Id], [Code], [Name], [FormCode], [LegalEntityId], [ReasonGroupId], [Priority], [IsActive], [Description], [CreatedAtUtc])
    VALUES (@TemplateId, 'STD', N'Mẫu chuẩn', 'HRM_EXIT_INTERVIEW_STD', NULL, NULL, 1000, 1,
            N'Áp dụng khi không có mẫu riêng khớp pháp nhân / nhóm lý do nghỉ việc', SYSUTCDATETIME());

    INSERT INTO [dbo].[Hrm_ExitInterviewTemplateFields] ([Id], [TemplateId], [FieldCode], [MetricCode])
    SELECT NEWID(), @TemplateId, m.[FieldCode], m.[MetricCode]
    FROM (VALUES
        ('reason_primary', 'REASON_PRIMARY'), ('sat_job', 'SAT_JOB'), ('sat_manager', 'SAT_MANAGER'), ('sat_pay', 'SAT_PAY'),
        ('sat_env', 'SAT_ENV'), ('sat_growth', 'SAT_GROWTH'), ('would_return', 'WOULD_RETURN'), ('would_recommend', 'WOULD_RECOMMEND'),
        ('suggestions', 'SUGGESTION')
    ) AS m ([FieldCode], [MetricCode]);
END;
GO

PRINT '--- Migration 20261127_0065 completed ---';
GO
