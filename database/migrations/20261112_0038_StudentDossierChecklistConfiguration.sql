-- =========================================================================
-- MIGRATION: 20261112_0038_StudentDossierChecklistConfiguration.sql
-- Module: Student Directory — Cấu hình Checklist hồ sơ học viên & Tiến độ hồ sơ
-- Nguồn nghiệp vụ: SHD-KR-HS-01 (Phụ lục 1A/2A/3A/4A), SHD-KR-HS-02 (7 giai đoạn),
--                  QUẢN LÝ HỒ SƠ DU HOC HÀN.xlsx (Checklist, % HT, Deadline).
-- Quyết định PO (12/11/2026):
--   - Cột "Chất lượng hồ sơ" trên danh sách => "Tiến độ hồ sơ" theo checklist.
--   - Thêm Ngày nhập học (Std_StudentProfiles.EnrollmentDate) làm mốc tính hạn giai đoạn.
--   - Seed sẵn bộ "SHD-KR-HS-01" ở trạng thái Draft để quản trị viên rà soát & ban hành.
--   - Checklist chỉ được áp cho học viên THỦ CÔNG (từng người hoặc hàng loạt).
-- Mô tả:
--   1. Std_StudentProfiles.EnrollmentDate.
--   2. Cấu hình: Std_ChecklistTemplates / Std_ChecklistTemplateStages / Std_ChecklistTemplateItems
--      (hiệu lực EffectiveFrom..EffectiveTo, phiên bản, Draft -> Published -> Retired).
--   3. Thực thể học viên (snapshot): Std_StudentChecklists / Std_StudentChecklistItems.
--   4. fn_Student_Checklist_Progress (inline TVF) — một công thức tiến độ dùng chung.
--   5. SP đọc: template list/detail/applicable, checklist theo học viên.
--   6. sp_Student_Directory_GetPagedList: thêm cột/lọc/sắp xếp theo tiến độ hồ sơ.
--   7. Quyền student.checklist_template.view/manage/approve + cấp ADMINISTRATORS.
--   8. Seed bộ Draft SHD-KR-HS-01 (7 giai đoạn, 36 hạng mục).
-- Safety: Idempotent, ZERO NOLOCK, fail-closed với @CurrentUserId NULL hoặc User Inactive.
-- =========================================================================

PRINT '--- Migration 20261112_0038: Student Dossier Checklist Configuration ---';
GO

-- =========================================================================
-- PHẦN 1: NGÀY NHẬP HỌC
-- =========================================================================
IF COL_LENGTH('dbo.Std_StudentProfiles', 'EnrollmentDate') IS NULL
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [EnrollmentDate] DATE NULL;
END;
GO

-- =========================================================================
-- PHẦN 2: BẢNG CẤU HÌNH CHECKLIST
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Std_ChecklistTemplates' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Std_ChecklistTemplates] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_ChecklistTemplates_Id DEFAULT NEWSEQUENTIALID(),
        [Code] NVARCHAR(50) NOT NULL,
        [VersionNo] INT NOT NULL CONSTRAINT DF_Std_ChecklistTemplates_VersionNo DEFAULT 1,
        [Name] NVARCHAR(200) NOT NULL,
        [MarketCode] NVARCHAR(30) NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Description] NVARCHAR(1000) NULL,
        [SourceDocument] NVARCHAR(200) NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT DF_Std_ChecklistTemplates_Status DEFAULT N'Draft',
        [EffectiveFrom] DATE NOT NULL,
        [EffectiveTo] DATE NULL,
        [PublishedAtUtc] DATETIME2(7) NULL,
        [PublishedByUserId] UNIQUEIDENTIFIER NULL,
        [RetiredAtUtc] DATETIME2(7) NULL,
        [IsDeleted] BIT NOT NULL CONSTRAINT DF_Std_ChecklistTemplates_IsDeleted DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_ChecklistTemplates_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Std_ChecklistTemplates] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [UQ_Std_ChecklistTemplates_CodeVersion] UNIQUE ([Code], [VersionNo]),
        CONSTRAINT [CK_Std_ChecklistTemplates_Status] CHECK ([Status] IN (N'Draft', N'Published', N'Retired')),
        CONSTRAINT [CK_Std_ChecklistTemplates_Effective] CHECK ([EffectiveTo] IS NULL OR [EffectiveTo] >= [EffectiveFrom]),
        CONSTRAINT [FK_Std_ChecklistTemplates_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id])
    );

    CREATE NONCLUSTERED INDEX [IX_Std_ChecklistTemplates_Applicable]
        ON [dbo].[Std_ChecklistTemplates] ([MarketCode], [Status], [EffectiveFrom])
        INCLUDE ([EffectiveTo], [LegalEntityId], [IsDeleted]);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Std_ChecklistTemplateStages' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Std_ChecklistTemplateStages] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_ChecklistTemplateStages_Id DEFAULT NEWSEQUENTIALID(),
        [TemplateId] UNIQUEIDENTIFIER NOT NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(1000) NULL,
        [DisplayOrder] INT NOT NULL,
        [StartOffsetDays] INT NOT NULL,
        [DueOffsetDays] INT NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_ChecklistTemplateStages_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Std_ChecklistTemplateStages] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [UQ_Std_ChecklistTemplateStages_Code] UNIQUE ([TemplateId], [Code]),
        CONSTRAINT [CK_Std_ChecklistTemplateStages_Offsets] CHECK ([StartOffsetDays] >= 0 AND [DueOffsetDays] >= [StartOffsetDays]),
        CONSTRAINT [FK_Std_ChecklistTemplateStages_Template] FOREIGN KEY ([TemplateId])
            REFERENCES [dbo].[Std_ChecklistTemplates] ([Id]) ON DELETE CASCADE
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Std_ChecklistTemplateItems' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Std_ChecklistTemplateItems] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_ChecklistTemplateItems_Id DEFAULT NEWSEQUENTIALID(),
        [TemplateId] UNIQUEIDENTIFIER NOT NULL,
        [StageId] UNIQUEIDENTIFIER NOT NULL,
        [DocumentCode] NVARCHAR(50) NOT NULL,
        [DocumentName] NVARCHAR(200) NOT NULL,
        [Requirement] NVARCHAR(1000) NULL,
        [RequirementLevel] NVARCHAR(20) NOT NULL,
        [SubmissionTiming] NVARCHAR(20) NOT NULL,
        [DueOffsetDays] INT NULL,
        [ValidityDays] INT NULL,
        [FileNamePattern] NVARCHAR(200) NULL,
        [DisplayOrder] INT NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_ChecklistTemplateItems_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Std_ChecklistTemplateItems] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [UQ_Std_ChecklistTemplateItems_StageDoc] UNIQUE ([StageId], [DocumentCode]),
        CONSTRAINT [CK_Std_ChecklistTemplateItems_Level] CHECK ([RequirementLevel] IN (N'Required', N'Conditional', N'Optional')),
        CONSTRAINT [CK_Std_ChecklistTemplateItems_Timing] CHECK ([SubmissionTiming] IN (N'AtIntake', N'Later')),
        CONSTRAINT [CK_Std_ChecklistTemplateItems_Days] CHECK (([DueOffsetDays] IS NULL OR [DueOffsetDays] >= 0) AND ([ValidityDays] IS NULL OR [ValidityDays] > 0)),
        CONSTRAINT [FK_Std_ChecklistTemplateItems_Template] FOREIGN KEY ([TemplateId])
            REFERENCES [dbo].[Std_ChecklistTemplates] ([Id]) ON DELETE CASCADE,
        -- NO ACTION: tránh multiple cascade path (Template -> Stage -> Item và Template -> Item)
        CONSTRAINT [FK_Std_ChecklistTemplateItems_Stage] FOREIGN KEY ([StageId])
            REFERENCES [dbo].[Std_ChecklistTemplateStages] ([Id])
    );

    CREATE NONCLUSTERED INDEX [IX_Std_ChecklistTemplateItems_Template] ON [dbo].[Std_ChecklistTemplateItems] ([TemplateId], [StageId], [DisplayOrder]);
END;
GO

-- =========================================================================
-- PHẦN 3: CHECKLIST CỦA HỌC VIÊN (SNAPSHOT PHIÊN BẢN TẠI THỜI ĐIỂM ÁP)
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Std_StudentChecklists' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Std_StudentChecklists] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_StudentChecklists_Id DEFAULT NEWSEQUENTIALID(),
        [PartyId] UNIQUEIDENTIFIER NOT NULL,
        [TemplateId] UNIQUEIDENTIFIER NOT NULL,
        [TemplateCode] NVARCHAR(50) NOT NULL,
        [TemplateName] NVARCHAR(200) NOT NULL,
        [TemplateVersionNo] INT NOT NULL,
        [EnrollmentDate] DATE NOT NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT DF_Std_StudentChecklists_Status DEFAULT N'Active',
        [AppliedByUserId] UNIQUEIDENTIFIER NULL,
        [ClosedAtUtc] DATETIME2(7) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_StudentChecklists_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Std_StudentChecklists] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [CK_Std_StudentChecklists_Status] CHECK ([Status] IN (N'Active', N'Closed')),
        CONSTRAINT [FK_Std_StudentChecklists_Party] FOREIGN KEY ([PartyId]) REFERENCES [dbo].[Party_Parties] ([Id]),
        CONSTRAINT [FK_Std_StudentChecklists_Template] FOREIGN KEY ([TemplateId]) REFERENCES [dbo].[Std_ChecklistTemplates] ([Id])
    );

    -- Mỗi học viên chỉ có tối đa 1 checklist đang hoạt động.
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Std_StudentChecklists_ActiveParty]
        ON [dbo].[Std_StudentChecklists] ([PartyId]) WHERE [Status] = N'Active';
    CREATE NONCLUSTERED INDEX [IX_Std_StudentChecklists_Template] ON [dbo].[Std_StudentChecklists] ([TemplateId]);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Std_StudentChecklistItems' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Std_StudentChecklistItems] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_StudentChecklistItems_Id DEFAULT NEWSEQUENTIALID(),
        [StudentChecklistId] UNIQUEIDENTIFIER NOT NULL,
        [StageCode] NVARCHAR(50) NOT NULL,
        [StageName] NVARCHAR(200) NOT NULL,
        [StageOrder] INT NOT NULL,
        [StageStartDate] DATE NOT NULL,
        [DocumentCode] NVARCHAR(50) NOT NULL,
        [DocumentName] NVARCHAR(200) NOT NULL,
        [Requirement] NVARCHAR(1000) NULL,
        [RequirementLevel] NVARCHAR(20) NOT NULL,
        [SubmissionTiming] NVARCHAR(20) NOT NULL,
        [DueOffsetDays] INT NOT NULL,
        [DueDate] DATE NOT NULL,
        [ValidityDays] INT NULL,
        [FileNamePattern] NVARCHAR(200) NULL,
        [DisplayOrder] INT NOT NULL,
        [Status] NVARCHAR(30) NOT NULL CONSTRAINT DF_Std_StudentChecklistItems_Status DEFAULT N'Pending',
        [IssuedDate] DATE NULL,
        [ReceivedDate] DATE NULL,
        [ReceivedByUserId] UNIQUEIDENTIFIER NULL,
        [CheckedByUserId] UNIQUEIDENTIFIER NULL,
        [CheckedAtUtc] DATETIME2(7) NULL,
        [Note] NVARCHAR(1000) NULL,
        [DocumentId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_StudentChecklistItems_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Std_StudentChecklistItems] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [UQ_Std_StudentChecklistItems_StageDoc] UNIQUE ([StudentChecklistId], [StageCode], [DocumentCode]),
        CONSTRAINT [CK_Std_StudentChecklistItems_Status] CHECK ([Status] IN (N'Pending', N'Submitted', N'Passed', N'NeedsSupplement', N'NotApplicable')),
        CONSTRAINT [FK_Std_StudentChecklistItems_Checklist] FOREIGN KEY ([StudentChecklistId])
            REFERENCES [dbo].[Std_StudentChecklists] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_Std_StudentChecklistItems_Document] FOREIGN KEY ([DocumentId]) REFERENCES [dbo].[Doc_Documents] ([Id])
    );

    CREATE NONCLUSTERED INDEX [IX_Std_StudentChecklistItems_Progress]
        ON [dbo].[Std_StudentChecklistItems] ([StudentChecklistId])
        INCLUDE ([Status], [RequirementLevel], [DueDate], [StageOrder], [StageStartDate], [IssuedDate], [ValidityDays], [DocumentName]);
END;
GO

-- =========================================================================
-- PHẦN 4: HÀM TIẾN ĐỘ HỒ SƠ (MỘT CÔNG THỨC DÙNG CHUNG CHO GRID / CHI TIẾT)
--   Hạng mục được tính   : Required, hoặc Conditional đã đánh dấu áp dụng (khác NotApplicable).
--   Hạng mục đạt         : Status = Passed và giấy tờ còn hiệu lực (IssuedDate + ValidityDays).
--   Quá hạn              : được tính, chưa đạt, DueDate < ngày tham chiếu.
--   ProgressLevel        : Completed > Overdue > NeedsSupplement > OnTrack.
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Student_Checklist_Progress]
(
    @ReferenceDate DATE
)
RETURNS TABLE
AS
RETURN
(
    WITH ItemFlags AS (
        SELECT
            i.[StudentChecklistId],
            i.[DocumentName],
            i.[DueDate],
            i.[StageOrder],
            i.[StageName],
            i.[StageStartDate],
            i.[Status],
            CAST(CASE
                WHEN i.[Status] = N'NotApplicable' THEN 0
                WHEN i.[RequirementLevel] IN (N'Required', N'Conditional') THEN 1
                ELSE 0
            END AS INT) AS [IsCounted],
            CAST(CASE
                WHEN i.[Status] = N'Passed'
                     AND (i.[ValidityDays] IS NULL OR i.[IssuedDate] IS NULL OR DATEADD(DAY, i.[ValidityDays], i.[IssuedDate]) >= @ReferenceDate)
                THEN 1 ELSE 0
            END AS INT) AS [IsPassedValid]
        FROM [dbo].[Std_StudentChecklistItems] i
    )
    SELECT
        sc.[PartyId],
        sc.[Id] AS [StudentChecklistId],
        sc.[TemplateName],
        sc.[TemplateVersionNo],
        sc.[EnrollmentDate],
        agg.[CountedItems],
        agg.[PassedItems],
        agg.[DueItems],
        agg.[OverdueItems],
        agg.[NeedsSupplementItems],
        agg.[SubmittedItems],
        CAST(CASE WHEN agg.[CountedItems] = 0 THEN 100
                  ELSE ROUND(100.0 * agg.[PassedItems] / agg.[CountedItems], 0) END AS INT) AS [ProgressPercent],
        cs.[CurrentStageName],
        cs.[CurrentStageOrder],
        nd.[NextDueDate],
        CASE
            WHEN agg.[CountedItems] > 0 AND agg.[PassedItems] = agg.[CountedItems] THEN N'Completed'
            WHEN agg.[OverdueItems] > 0 THEN N'Overdue'
            WHEN agg.[NeedsSupplementItems] > 0 THEN N'NeedsSupplement'
            ELSE N'OnTrack'
        END AS [ProgressLevel],
        ov.[OverdueItemsCsv]
    FROM [dbo].[Std_StudentChecklists] sc
    CROSS APPLY (
        SELECT
            ISNULL(SUM(f.[IsCounted]), 0) AS [CountedItems],
            ISNULL(SUM(CASE WHEN f.[IsCounted] = 1 AND f.[IsPassedValid] = 1 THEN 1 ELSE 0 END), 0) AS [PassedItems],
            ISNULL(SUM(CASE WHEN f.[IsCounted] = 1 AND f.[DueDate] <= @ReferenceDate THEN 1 ELSE 0 END), 0) AS [DueItems],
            ISNULL(SUM(CASE WHEN f.[IsCounted] = 1 AND f.[IsPassedValid] = 0 AND f.[DueDate] < @ReferenceDate THEN 1 ELSE 0 END), 0) AS [OverdueItems],
            ISNULL(SUM(CASE WHEN f.[IsCounted] = 1 AND f.[Status] = N'NeedsSupplement' THEN 1 ELSE 0 END), 0) AS [NeedsSupplementItems],
            ISNULL(SUM(CASE WHEN f.[IsCounted] = 1 AND f.[Status] = N'Submitted' THEN 1 ELSE 0 END), 0) AS [SubmittedItems]
        FROM ItemFlags f
        WHERE f.[StudentChecklistId] = sc.[Id]
    ) agg
    OUTER APPLY (
        SELECT TOP 1 f.[StageName] AS [CurrentStageName], f.[StageOrder] AS [CurrentStageOrder]
        FROM ItemFlags f
        WHERE f.[StudentChecklistId] = sc.[Id]
        ORDER BY CASE WHEN f.[StageStartDate] <= @ReferenceDate THEN 0 ELSE 1 END,
                 CASE WHEN f.[StageStartDate] <= @ReferenceDate THEN f.[StageOrder] END DESC,
                 f.[StageOrder] ASC
    ) cs
    OUTER APPLY (
        SELECT MIN(f.[DueDate]) AS [NextDueDate]
        FROM ItemFlags f
        WHERE f.[StudentChecklistId] = sc.[Id] AND f.[IsCounted] = 1 AND f.[IsPassedValid] = 0
    ) nd
    OUTER APPLY (
        SELECT STRING_AGG(CAST(x.[DocumentName] AS NVARCHAR(MAX)), N', ') WITHIN GROUP (ORDER BY x.[DueDate], x.[DocumentName]) AS [OverdueItemsCsv]
        FROM (
            SELECT DISTINCT f.[DocumentName], f.[DueDate]
            FROM ItemFlags f
            WHERE f.[StudentChecklistId] = sc.[Id] AND f.[IsCounted] = 1 AND f.[IsPassedValid] = 0 AND f.[DueDate] < @ReferenceDate
        ) x
    ) ov
    WHERE sc.[Status] = N'Active'
);
GO

-- =========================================================================
-- PHẦN 5: STORED PROCEDURES ĐỌC (READ-SIDE)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_ChecklistTemplate_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @Status NVARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id], CAST(NULL AS NVARCHAR(50)) AS [Code], CAST(NULL AS NVARCHAR(200)) AS [Name];
        RETURN;
    END;

    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');

    SELECT
        t.[Id], t.[Code], t.[VersionNo], t.[Name], t.[MarketCode], t.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        t.[Description], t.[SourceDocument], t.[Status], t.[EffectiveFrom], t.[EffectiveTo],
        t.[PublishedAtUtc], pu.[FullName] AS [PublishedByName],
        (SELECT COUNT(1) FROM [dbo].[Std_ChecklistTemplateStages] s WHERE s.[TemplateId] = t.[Id]) AS [StageCount],
        (SELECT COUNT(1) FROM [dbo].[Std_ChecklistTemplateItems] i WHERE i.[TemplateId] = t.[Id]) AS [ItemCount],
        (SELECT COUNT(1) FROM [dbo].[Std_ChecklistTemplateItems] i WHERE i.[TemplateId] = t.[Id] AND i.[RequirementLevel] = N'Required') AS [RequiredItemCount],
        (SELECT COUNT(1) FROM [dbo].[Std_StudentChecklists] sc WHERE sc.[TemplateId] = t.[Id] AND sc.[Status] = N'Active') AS [AppliedStudentCount],
        t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Std_ChecklistTemplates] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    LEFT JOIN [dbo].[Identity_Users] pu ON pu.[Id] = t.[PublishedByUserId]
    WHERE t.[IsDeleted] = 0
      AND (@Status IS NULL OR t.[Status] = @Status)
      AND (@SearchTerm IS NULL OR t.[Code] LIKE N'%' + @SearchTerm + N'%' OR t.[Name] LIKE N'%' + @SearchTerm + N'%')
    ORDER BY t.[Code] ASC, t.[VersionNo] DESC;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Student_ChecklistTemplate_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
        SET @Id = NULL;  -- fail-closed: trả 3 tập rỗng

    SELECT
        t.[Id], t.[Code], t.[VersionNo], t.[Name], t.[MarketCode], t.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        t.[Description], t.[SourceDocument], t.[Status], t.[EffectiveFrom], t.[EffectiveTo],
        t.[PublishedAtUtc], pu.[FullName] AS [PublishedByName],
        (SELECT COUNT(1) FROM [dbo].[Std_StudentChecklists] sc WHERE sc.[TemplateId] = t.[Id] AND sc.[Status] = N'Active') AS [AppliedStudentCount],
        t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Std_ChecklistTemplates] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    LEFT JOIN [dbo].[Identity_Users] pu ON pu.[Id] = t.[PublishedByUserId]
    WHERE t.[Id] = @Id AND t.[IsDeleted] = 0;

    SELECT s.[Id], s.[Code], s.[Name], s.[Description], s.[DisplayOrder], s.[StartOffsetDays], s.[DueOffsetDays]
    FROM [dbo].[Std_ChecklistTemplateStages] s
    JOIN [dbo].[Std_ChecklistTemplates] t ON t.[Id] = s.[TemplateId] AND t.[IsDeleted] = 0
    WHERE s.[TemplateId] = @Id
    ORDER BY s.[DisplayOrder], s.[Code];

    SELECT
        i.[Id], i.[StageId], s.[Code] AS [StageCode], i.[DocumentCode], i.[DocumentName], i.[Requirement],
        i.[RequirementLevel], i.[SubmissionTiming], i.[DueOffsetDays],
        ISNULL(i.[DueOffsetDays], s.[DueOffsetDays]) AS [EffectiveDueOffsetDays],
        i.[ValidityDays], i.[FileNamePattern], i.[DisplayOrder]
    FROM [dbo].[Std_ChecklistTemplateItems] i
    JOIN [dbo].[Std_ChecklistTemplateStages] s ON s.[Id] = i.[StageId]
    JOIN [dbo].[Std_ChecklistTemplates] t ON t.[Id] = i.[TemplateId] AND t.[IsDeleted] = 0
    WHERE i.[TemplateId] = @Id
    ORDER BY s.[DisplayOrder], i.[DisplayOrder], i.[DocumentName];
END;
GO

-- Bộ checklist ĐÃ BAN HÀNH áp được cho học viên: hiệu lực bao trùm ngày nhập học
-- (hoặc ngày tạo hồ sơ nếu chưa có) và phạm vi pháp nhân phù hợp.
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_ChecklistTemplate_GetApplicable]
    @PartyId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @AsOfDate DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @LegalEntityId UNIQUEIDENTIFIER, @BaseDate DATE;

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
        SET @PartyId = NULL;

    SELECT
        @LegalEntityId = prof.[LegalEntityId],
        @BaseDate = COALESCE(@AsOfDate, prof.[EnrollmentDate], CAST(prof.[CreatedAtUtc] AS DATE))
    FROM [dbo].[Std_StudentProfiles] prof
    WHERE prof.[PartyId] = @PartyId AND prof.[IsDeleted] = 0;

    SELECT
        t.[Id], t.[Code], t.[VersionNo], t.[Name], t.[MarketCode], t.[LegalEntityId], le.[Name] AS [LegalEntityName],
        t.[EffectiveFrom], t.[EffectiveTo], @BaseDate AS [BaseDate],
        CAST(CASE WHEN t.[LegalEntityId] IS NOT NULL THEN 1 ELSE 0 END AS BIT) AS [IsLegalEntitySpecific]
    FROM [dbo].[Std_ChecklistTemplates] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    WHERE @BaseDate IS NOT NULL
      AND t.[IsDeleted] = 0
      AND t.[Status] = N'Published'
      AND t.[EffectiveFrom] <= @BaseDate
      AND (t.[EffectiveTo] IS NULL OR t.[EffectiveTo] >= @BaseDate)
      AND (t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
    ORDER BY CASE WHEN t.[LegalEntityId] IS NOT NULL THEN 0 ELSE 1 END, t.[MarketCode], t.[EffectiveFrom] DESC;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Checklist_GetByPartyId]
    @PartyId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @ReferenceDate DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
        SET @PartyId = NULL;

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
        SET @HasGlobalScope = 1;

    -- Direct GBAC: học viên phải nằm trong phạm vi được xem (cùng quy tắc với danh bạ).
    IF NOT EXISTS (
        SELECT 1 FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, 0, @ReferenceDate) s
        WHERE s.[PartyId] = @PartyId
    )
        SET @PartyId = NULL;

    DECLARE @ChecklistId UNIQUEIDENTIFIER;
    SELECT @ChecklistId = sc.[Id]
    FROM [dbo].[Std_StudentChecklists] sc
    WHERE sc.[PartyId] = @PartyId AND sc.[Status] = N'Active';

    -- Result 1: header học viên + checklist + tiến độ
    SELECT
        prof.[PartyId],
        party.[Code] AS [StudentCode],
        LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName]))) AS [FullName],
        prof.[LegalEntityId],
        prof.[EnrollmentDate] AS [ProfileEnrollmentDate],
        prof.[CreatedAtUtc] AS [ProfileCreatedAtUtc],
        sc.[Id] AS [ChecklistId],
        sc.[TemplateId],
        sc.[TemplateCode],
        sc.[TemplateName],
        sc.[TemplateVersionNo],
        sc.[EnrollmentDate] AS [ChecklistEnrollmentDate],
        sc.[CreatedAtUtc] AS [AppliedAtUtc],
        au.[FullName] AS [AppliedByName],
        prog.[CountedItems], prog.[PassedItems], prog.[DueItems], prog.[OverdueItems],
        prog.[NeedsSupplementItems], prog.[SubmittedItems], prog.[ProgressPercent],
        prog.[CurrentStageName], prog.[NextDueDate], prog.[ProgressLevel], prog.[OverdueItemsCsv],
        @ReferenceDate AS [ReferenceDate],
        sc.[RowVersion]
    FROM [dbo].[Std_StudentProfiles] prof
    JOIN [dbo].[Party_Parties] party ON party.[Id] = prof.[PartyId]
    LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = prof.[PartyId]
    LEFT JOIN [dbo].[Std_StudentChecklists] sc ON sc.[Id] = @ChecklistId
    LEFT JOIN [dbo].[Identity_Users] au ON au.[Id] = sc.[AppliedByUserId]
    LEFT JOIN [dbo].[fn_Student_Checklist_Progress](@ReferenceDate) prog ON prog.[StudentChecklistId] = sc.[Id]
    WHERE prof.[PartyId] = @PartyId AND prof.[IsDeleted] = 0;

    -- Result 2: hạng mục
    SELECT
        i.[Id], i.[StageCode], i.[StageName], i.[StageOrder], i.[StageStartDate],
        i.[DocumentCode], i.[DocumentName], i.[Requirement], i.[RequirementLevel], i.[SubmissionTiming],
        i.[DueDate], i.[ValidityDays], i.[FileNamePattern], i.[DisplayOrder],
        i.[Status], i.[IssuedDate],
        CASE WHEN i.[ValidityDays] IS NOT NULL AND i.[IssuedDate] IS NOT NULL
             THEN DATEADD(DAY, i.[ValidityDays], i.[IssuedDate]) END AS [ExpiryDate],
        CAST(CASE WHEN i.[ValidityDays] IS NOT NULL AND i.[IssuedDate] IS NOT NULL
                   AND DATEADD(DAY, i.[ValidityDays], i.[IssuedDate]) < @ReferenceDate THEN 1 ELSE 0 END AS BIT) AS [IsExpired],
        CAST(CASE WHEN i.[Status] <> N'NotApplicable' AND i.[RequirementLevel] IN (N'Required', N'Conditional') THEN 1 ELSE 0 END AS BIT) AS [IsCounted],
        CAST(CASE WHEN i.[Status] NOT IN (N'Passed', N'NotApplicable') AND i.[RequirementLevel] IN (N'Required', N'Conditional')
                   AND i.[DueDate] < @ReferenceDate THEN 1 ELSE 0 END AS BIT) AS [IsOverdue],
        i.[ReceivedDate], ru.[FullName] AS [ReceivedByName],
        i.[CheckedAtUtc], cu.[FullName] AS [CheckedByName],
        i.[Note], i.[DocumentId], i.[UpdatedAtUtc], i.[RowVersion]
    FROM [dbo].[Std_StudentChecklistItems] i
    LEFT JOIN [dbo].[Identity_Users] ru ON ru.[Id] = i.[ReceivedByUserId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = i.[CheckedByUserId]
    WHERE i.[StudentChecklistId] = @ChecklistId
    ORDER BY i.[StageOrder], i.[DisplayOrder], i.[DocumentName];
END;
GO

-- =========================================================================
-- PHẦN 6: QUYỀN (Rule 40) — cấu hình bộ checklist
--   student.checklist_template.view    : xem cấu hình
--   student.checklist_template.manage  : tạo/sửa bản nháp, tạo phiên bản mới
--   student.checklist_template.approve : ban hành / ngừng áp dụng
--   (Áp checklist & cập nhật hạng mục cho học viên dùng student.directory.manage theo Data Scope.)
-- =========================================================================
DECLARE @ChecklistPermissions TABLE ([Code] NVARCHAR(100), [Name] NVARCHAR(150), [Module] NVARCHAR(50), [Description] NVARCHAR(250));

INSERT INTO @ChecklistPermissions ([Code], [Name], [Module], [Description]) VALUES
('student.checklist_template.view', N'Xem cấu hình checklist hồ sơ học viên', 'STUDENT', N'Xem các bộ checklist hồ sơ, giai đoạn, hạng mục và hiệu lực áp dụng'),
('student.checklist_template.manage', N'Cấu hình checklist hồ sơ học viên', 'STUDENT', N'Tạo/sửa bản nháp bộ checklist, tạo phiên bản mới'),
('student.checklist_template.approve', N'Ban hành checklist hồ sơ học viên', 'STUDENT', N'Ban hành hoặc ngừng áp dụng bộ checklist hồ sơ');

MERGE [dbo].[Identity_Permissions] AS target
USING @ChecklistPermissions AS src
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
    WHERE p.[Code] IN ('student.checklist_template.view', 'student.checklist_template.manage', 'student.checklist_template.approve')
      AND NOT EXISTS (
          SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
          WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]
      );
END;
GO

-- =========================================================================
-- PHẦN 7: SEED BỘ CHECKLIST MẪU (DRAFT) THEO SHD-KR-HS-01 / SHD-KR-HS-02
--   Trạng thái Draft: KHÔNG áp dụng cho học viên cho tới khi được rà soát & ban hành.
--   Mốc giai đoạn (ngày kể từ nhập học) theo sơ đồ tổng quan SHD-KR-HS-02.
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM [dbo].[Std_ChecklistTemplates] WHERE [Code] = N'KR-HS-01')
BEGIN
    DECLARE @TplId UNIQUEIDENTIFIER = NEWID();

    INSERT INTO [dbo].[Std_ChecklistTemplates]
        ([Id], [Code], [VersionNo], [Name], [MarketCode], [LegalEntityId], [Description], [SourceDocument], [Status], [EffectiveFrom], [EffectiveTo])
    VALUES
        (@TplId, N'KR-HS-01', 1, N'Checklist hồ sơ du học Hàn Quốc', N'KOREA', NULL,
         N'Bản nháp dựng từ Phụ lục 1A/2A/3A của SHD-KR-HS-01. Phòng Hồ sơ rà soát mức độ bắt buộc, hạn bổ sung, ngày hiệu lực rồi ban hành.',
         N'SHD-KR-HS-01 / SHD-KR-HS-02 (Ban hành lần 01)', N'Draft', '2026-11-01', NULL);

    DECLARE @Stages TABLE ([Code] NVARCHAR(50), [Name] NVARCHAR(200), [Description] NVARCHAR(1000), [DisplayOrder] INT, [StartOffsetDays] INT, [DueOffsetDays] INT);
    INSERT INTO @Stages VALUES
        (N'GD1_TIEP_NHAN',  N'GĐ1 – Tiếp nhận & hồ sơ đầu vào', N'Phụ lục 1A. Trong 02 tuần sau nhập học phải bổ sung đầy đủ hồ sơ cơ bản.', 1, 0, 14),
        (N'GD2_HS_TRUONG',  N'GĐ2 – Xử lý hồ sơ trường',        N'Phụ lục 2A. Bắt đầu tuần 3 sau nhập học: dựng thu nhập, dịch thuật, hợp pháp hoá.', 2, 21, 62),
        (N'GD3_NOP_TRUONG', N'GĐ3 – Nộp hồ sơ trường',          N'Bắt đầu tuần 9: GTBT & KHHT, khai form, nộp trường.', 3, 63, 69),
        (N'GD4_PHONG_VAN',  N'GĐ4 – Phỏng vấn trường',          N'Bắt đầu tuần 10: ôn luyện, phỏng vấn, chốt trường.', 4, 70, 76),
        (N'GD5_LANH_SU',    N'GĐ5 – Hồ sơ lãnh sự',             N'Phụ lục 3A. Bắt đầu tuần 11. Hồ sơ ký/dịch công chứng trong vòng 3 tháng.', 5, 77, 97),
        (N'GD6_NOP_VISA',   N'GĐ6 – Nộp visa',                  N'Bắt đầu tuần 14: nộp KVAC, phỏng vấn lãnh sự, theo dõi kết quả.', 6, 98, 125),
        (N'GD7_XUAT_CANH',  N'GĐ7 – Xuất cảnh & bàn giao',      N'Tuần 18–20: hướng dẫn trước bay, bàn giao hồ sơ gốc.', 7, 126, 140);

    INSERT INTO [dbo].[Std_ChecklistTemplateStages] ([Id], [TemplateId], [Code], [Name], [Description], [DisplayOrder], [StartOffsetDays], [DueOffsetDays])
    SELECT NEWID(), @TplId, s.[Code], s.[Name], s.[Description], s.[DisplayOrder], s.[StartOffsetDays], s.[DueOffsetDays]
    FROM @Stages s;

    DECLARE @Items TABLE ([StageCode] NVARCHAR(50), [DisplayOrder] INT, [DocumentCode] NVARCHAR(50), [DocumentName] NVARCHAR(200),
                          [Requirement] NVARCHAR(1000), [RequirementLevel] NVARCHAR(20), [SubmissionTiming] NVARCHAR(20),
                          [ValidityDays] INT, [FileNamePattern] NVARCHAR(200));

    -- Phụ lục 1A — Checklist hồ sơ đầu vào
    INSERT INTO @Items VALUES
        (N'GD1_TIEP_NHAN', 1,  N'DIPLOMA',           N'Bằng tốt nghiệp/GCN tốt nghiệp tạm thời', N'Bản gốc; đúng thông tin; không rách, mờ.', N'Required', N'AtIntake', NULL, N'04. High School Diploma_University Degree_<HoTen>'),
        (N'GD1_TIEP_NHAN', 2,  N'TRANSCRIPT',        N'Học bạ/bảng điểm', N'Bản gốc; đầy đủ trang và thông tin.', N'Required', N'AtIntake', NULL, N'05. School Report_Transcript_<HoTen>'),
        (N'GD1_TIEP_NHAN', 3,  N'BIRTH_CERT',        N'Giấy khai sinh/trích lục khai sinh', N'Bản sao rõ thông tin.', N'Required', N'AtIntake', NULL, N'06. Certificate Of Birth_<HoTen>'),
        (N'GD1_TIEP_NHAN', 4,  N'ID_CARDS',          N'CCCD học viên, bố, mẹ', N'Mỗi loại 02 bản photo công chứng tại UBND nơi đăng ký cư trú. Photo hai mặt trên cùng một mặt A4; không cắt xén.', N'Required', N'AtIntake', NULL, N'08–10. ID Card_Student/Father/Mother_<HoTen>'),
        (N'GD1_TIEP_NHAN', 5,  N'RESIDENCE_CONFIRM', N'Giấy xác nhận cư trú', N'01 bản gốc còn hạn; ghi đủ thành viên gia đình.', N'Required', N'AtIntake', NULL, N'07. Confirmation Of Residence Information_<HoTen>'),
        (N'GD1_TIEP_NHAN', 6,  N'PASSPORT',          N'Hộ chiếu', N'Bản gốc còn hạn, có nơi sinh.', N'Required', N'AtIntake', NULL, N'02. Passport_<HoTen>'),
        (N'GD1_TIEP_NHAN', 7,  N'LAND_CERT',         N'Giấy chứng nhận quyền sử dụng đất/sổ đỏ', N'Photo công chứng. Nếu đang thế chấp, xin ngân hàng photo và đóng dấu xác nhận. Đủ thông tin, không cắt xén hoặc mất chữ.', N'Conditional', N'AtIntake', NULL, N'13. Land Use Certificate_<HoTen>'),
        (N'GD1_TIEP_NHAN', 8,  N'PHOTO',             N'Ảnh thẻ 3,5 x 4,5 cm', N'10 ảnh + file ảnh; nền trắng, sơ mi trắng, tóc tối màu/gọn gàng, không mang kính.', N'Required', N'AtIntake', NULL, N'03. Picture_<HoTen>'),
        (N'GD1_TIEP_NHAN', 9,  N'BUSINESS_LICENSE',  N'Giấy phép kinh doanh (nếu có)', N'Bản photo rõ thông tin.', N'Conditional', N'AtIntake', NULL, NULL),
        (N'GD1_TIEP_NHAN', 10, N'TAX_RECEIPTS',      N'Chứng từ nộp thuế 03 tháng liền kề (nếu có)', N'Bản photo rõ thông tin.', N'Conditional', N'AtIntake', NULL, NULL),
        (N'GD1_TIEP_NHAN', 11, N'VEHICLE_DOCS',      N'Giấy tờ phương tiện (nếu có)', N'Bản photo; chuẩn bị đăng kiểm/bằng lái/chứng nhận an toàn tùy loại phương tiện.', N'Conditional', N'AtIntake', NULL, NULL);

    -- Phụ lục 2A — Checklist hồ sơ trường
    INSERT INTO @Items VALUES
        (N'GD2_HS_TRUONG', 1,  N'DIPLOMA',           N'Bằng tốt nghiệp/Chứng nhận tốt nghiệp', N'Bằng: chữ ký sống, mộc đỏ, đủ ngày ký; thông tin đúng, không mờ/phai. Chứng nhận: có số vào sổ, mộc đỏ.', N'Required', N'Later', NULL, N'04. High School Diploma_University Degree_<HoTen>'),
        (N'GD2_HS_TRUONG', 2,  N'TRANSCRIPT',        N'Học bạ/Bảng điểm', N'Học bạ có ảnh và dấu giáp lai ảnh; giáp lai giữa các trang; phần chỉnh sửa phải có mộc và chú thích. Bảng điểm có chữ ký và mộc đỏ.', N'Required', N'Later', NULL, N'05. School Report_Transcript_<HoTen>'),
        (N'GD2_HS_TRUONG', 3,  N'BIRTH_CERT',        N'Giấy khai sinh', N'Bản photo rõ thông tin, không mờ, không rách.', N'Required', N'Later', NULL, N'06. Certificate Of Birth_<HoTen>'),
        (N'GD2_HS_TRUONG', 4,  N'ID_CARDS',          N'CCCD học viên, bố, mẹ', N'Photo công chứng; hai mặt trên cùng một tờ A4; không cắt xén.', N'Required', N'Later', NULL, N'08–10. ID Card_Student/Father/Mother_<HoTen>'),
        (N'GD2_HS_TRUONG', 5,  N'RESIDENCE_CONFIRM', N'Giấy xác nhận cư trú', N'Mục II ghi đủ thành viên gia đình; chữ ký sống, mộc đỏ; còn hạn.', N'Required', N'Later', NULL, N'07. Confirmation Of Residence Information_<HoTen>'),
        (N'GD2_HS_TRUONG', 6,  N'PASSPORT',          N'Hộ chiếu', N'Còn hạn, không rách/mờ; có nơi sinh.', N'Required', N'Later', NULL, N'02. Passport_<HoTen>'),
        (N'GD2_HS_TRUONG', 7,  N'LAND_CERT',         N'Sổ đỏ', N'Photo đầy đủ các trang; không mờ/mất thông tin. Nếu thế chấp, bản photo có dấu ngân hàng.', N'Conditional', N'Later', NULL, N'13. Land Use Certificate_<HoTen>'),
        (N'GD2_HS_TRUONG', 8,  N'PHOTO',             N'Ảnh thẻ', N'Nền trắng, 3,5 x 4,5 cm; sơ mi trắng; tóc tối màu; nữ vén tóc sau tai; không mang kính.', N'Required', N'Later', NULL, N'03. Picture_<HoTen>'),
        (N'GD2_HS_TRUONG', 9,  N'BUSINESS_LICENSE',  N'Giấy phép kinh doanh', N'Photo đầy đủ, không mờ/rách.', N'Conditional', N'Later', NULL, NULL),
        (N'GD2_HS_TRUONG', 10, N'TAX_RECEIPTS',      N'Giấy nộp thuế', N'03 tháng liền kề; photo đầy đủ, không mờ/rách.', N'Conditional', N'Later', NULL, NULL),
        (N'GD2_HS_TRUONG', 11, N'VEHICLE_DOCS',      N'Giấy tờ xe/tàu/ghe', N'Bằng lái photo hai mặt cùng tờ A4; đăng kiểm. Tàu/ghe bổ sung giấy chứng nhận an toàn kỹ thuật và bảo vệ môi trường.', N'Conditional', N'Later', NULL, NULL);

    -- Phụ lục 3A — Checklist hồ sơ lãnh sự (ký/công chứng/dịch trong vòng 3 tháng)
    INSERT INTO @Items VALUES
        (N'GD5_LANH_SU', 1,  N'BIRTH_CERT',        N'Giấy khai sinh', N'Bản sao (không phải bản sao y công chứng); cấp gần nhất trong vòng 3 tháng; thông tin học sinh và bố mẹ trùng CCCD.', N'Required', N'Later', 90, N'06. Certificate Of Birth_<HoTen>'),
        (N'GD5_LANH_SU', 2,  N'INCOME_CONFIRM',    N'Xác nhận thu nhập', N'Chữ ký sống và mộc đỏ của phường/xã cư trú; có câu xác nhận của phường/xã (vd: Hộ ông Nguyễn Văn A có nuôi tôm cua là đúng).', N'Required', N'Later', 90, N'12. Application For Income Confirmation_<HoTen>'),
        (N'GD5_LANH_SU', 3,  N'GUARANTEE_COMMIT',  N'Cam kết bảo lãnh', N'Chữ ký sống và mộc đỏ; thông tin người bảo lãnh khớp giấy tờ.', N'Required', N'Later', 90, N'11. Guarantee Commitment_<HoTen>'),
        (N'GD5_LANH_SU', 4,  N'ID_CARDS',          N'CCCD học viên, bố, mẹ', N'Photo hai mặt trên cùng tờ A4, không cắt xén; còn hạn.', N'Required', N'Later', NULL, N'08–10. ID Card_Student/Father/Mother_<HoTen>'),
        (N'GD5_LANH_SU', 5,  N'RESIDENCE_CONFIRM', N'Giấy xác nhận cư trú', N'Mục II ghi đủ thành viên; chữ ký sống, mộc đỏ; còn hạn.', N'Required', N'Later', 90, N'07. Confirmation Of Residence Information_<HoTen>'),
        (N'GD5_LANH_SU', 6,  N'PASSPORT',          N'Hộ chiếu', N'Còn hạn, không rách/mờ; có nơi sinh.', N'Required', N'Later', NULL, N'02. Passport_<HoTen>'),
        (N'GD5_LANH_SU', 7,  N'LAND_CERT',         N'Sổ đỏ', N'Photo đầy đủ các trang; nếu thế chấp thì nhờ ngân hàng photo và đóng mộc; công chứng gần nhất trong vòng 3 tháng.', N'Conditional', N'Later', 90, N'13. Land Use Certificate_<HoTen>'),
        (N'GD5_LANH_SU', 8,  N'PHOTO',             N'Ảnh thẻ', N'Nền trắng, 3,5 x 4,5 cm; sơ mi trắng, tóc tối màu, nữ vén tóc; không kính; chụp trong 06 tháng gần nhất.', N'Required', N'Later', 180, N'03. Picture_<HoTen>'),
        (N'GD5_LANH_SU', 9,  N'BUSINESS_LICENSE',  N'Giấy phép kinh doanh', N'Photo rõ; công chứng gần nhất trong vòng 3 tháng.', N'Conditional', N'Later', 90, NULL),
        (N'GD5_LANH_SU', 10, N'TAX_RECEIPTS',      N'Giấy nộp thuế', N'03 tháng liền kề; photo rõ, không mất hoặc mờ thông tin.', N'Conditional', N'Later', NULL, NULL),
        (N'GD5_LANH_SU', 11, N'VEHICLE_DOCS',      N'Giấy tờ phương tiện', N'Bằng lái, đăng kiểm và giấy chứng nhận chuyên ngành phù hợp với loại phương tiện.', N'Conditional', N'Later', NULL, NULL),
        (N'GD5_LANH_SU', 12, N'LABOR_CONTRACT_SI', N'Hợp đồng lao động & BHXH', N'HĐLĐ photo công chứng gần nhất trong vòng 3 tháng; BHXH: chụp màn hình VssID quá trình làm việc (tiếng Anh).', N'Conditional', N'Later', 90, NULL),
        (N'GD5_LANH_SU', 13, N'TB_TEST',           N'Khám lao', N'Khám tại cơ sở được chỉ định; kết quả đủ chữ ký/mộc, đúng số hộ chiếu và thông tin học viên.', N'Required', N'Later', NULL, NULL),
        (N'GD5_LANH_SU', 14, N'BANK_BOOK',         N'Sổ ngân hàng', N'Sổ/tài khoản đúng tên; đúng số tiền; đúng thời gian duy trì.', N'Required', N'Later', NULL, N'14. Bank_<HoTen>');

    INSERT INTO [dbo].[Std_ChecklistTemplateItems]
        ([Id], [TemplateId], [StageId], [DocumentCode], [DocumentName], [Requirement], [RequirementLevel], [SubmissionTiming],
         [DueOffsetDays], [ValidityDays], [FileNamePattern], [DisplayOrder])
    SELECT NEWID(), @TplId, st.[Id], it.[DocumentCode], it.[DocumentName], it.[Requirement], it.[RequirementLevel], it.[SubmissionTiming],
           NULL, it.[ValidityDays], it.[FileNamePattern], it.[DisplayOrder]
    FROM @Items it
    JOIN [dbo].[Std_ChecklistTemplateStages] st ON st.[TemplateId] = @TplId AND st.[Code] = it.[StageCode];
END;
GO

-- =========================================================================
-- PHẦN 8: sp_Student_Directory_GetPagedList — CỘT / LỌC / SẮP XẾP TIẾN ĐỘ HỒ SƠ
--   Kế thừa nguyên văn bản 0037, bổ sung:
--     + Cột Dossier* từ fn_Student_Checklist_Progress.
--     + @DataQualityFilter: DossierOverdue | DossierNeedsSupplement | DossierInProgress
--                           | DossierCompleted | DossierNoChecklist.
--     + @SortBy = DossierProgress.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @Status NVARCHAR(30) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @SortBy NVARCHAR(50) = N'FullName',
    @SortOrder NVARCHAR(4) = N'ASC',
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT,
    @Gender NVARCHAR(20) = NULL,
    @AgeMin INT = NULL,
    @AgeMax INT = NULL,
    @BusinessUnitId UNIQUEIDENTIFIER = NULL,
    @SalesOwnerEmployeeId UNIQUEIDENTIFIER = NULL,
    @HasSalesOwner BIT = NULL,
    @CreatedFrom DATETIME2(7) = NULL,
    @CreatedTo DATETIME2(7) = NULL,
    @UpdatedFrom DATETIME2(7) = NULL,
    @UpdatedTo DATETIME2(7) = NULL,
    @DataQualityFilter NVARCHAR(50) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL
    BEGIN
        SET @TotalCount = 0;
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId],
            CAST(NULL AS NVARCHAR(50)) AS [Code],
            CAST(NULL AS NVARCHAR(200)) AS [FullName],
            CAST(NULL AS DATE) AS [DateOfBirth],
            CAST(NULL AS INT) AS [Age],
            CAST(NULL AS NVARCHAR(10)) AS [Gender],
            CAST(NULL AS NVARCHAR(50)) AS [PrimaryPhone],
            CAST(NULL AS NVARCHAR(250)) AS [PrimaryEmail],
            CAST(NULL AS NVARCHAR(200)) AS [EducationLevelName],
            CAST(NULL AS NVARCHAR(200)) AS [DegreeName],
            CAST(NULL AS NVARCHAR(200)) AS [PermanentProvinceName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [BusinessUnitId],
            CAST(NULL AS NVARCHAR(200)) AS [BusinessUnitName],
            CAST(NULL AS NVARCHAR(200)) AS [BranchName],
            CAST(NULL AS DATE) AS [LastContactDate],
            CAST(NULL AS DATE) AS [ExpectedDepartureMonth],
            CAST(NULL AS NVARCHAR(30)) AS [Status],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId],
            CAST(NULL AS NVARCHAR(200)) AS [LegalEntityName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [ProcessingStaffEmployeeId],
            CAST(NULL AS NVARCHAR(200)) AS [ProcessingStaffFullName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [ProcessingStaffUserId],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerEmployeeId],
            CAST(NULL AS NVARCHAR(50)) AS [SalesOwnerEmployeeCode],
            CAST(NULL AS NVARCHAR(200)) AS [SalesOwnerFullName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerUserId],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [AvatarDocumentId],
            CAST(0 AS INT) AS [CompletenessScore],
            CAST(N'Incomplete' AS NVARCHAR(30)) AS [CompletenessLevel],
            CAST(NULL AS NVARCHAR(500)) AS [MissingFieldsCsv],
            CAST(0 AS BIT) AS [HasDataAnomaly],
            CAST(NULL AS NVARCHAR(500)) AS [AnomalySummary],
            CAST(NULL AS NVARCHAR(20)) AS [DuplicateSeverity],
            CAST(0 AS INT) AS [DuplicateCount],
            CAST(N'NoChecklist' AS NVARCHAR(30)) AS [DossierProgressLevel],
            CAST(NULL AS INT) AS [DossierProgressPercent],
            CAST(NULL AS INT) AS [DossierTotalItems],
            CAST(NULL AS INT) AS [DossierPassedItems],
            CAST(NULL AS INT) AS [DossierOverdueItems],
            CAST(NULL AS INT) AS [DossierNeedsSupplementItems],
            CAST(NULL AS NVARCHAR(200)) AS [DossierCurrentStage],
            CAST(NULL AS DATE) AS [DossierNextDueDate],
            CAST(NULL AS NVARCHAR(MAX)) AS [DossierOverdueItemsCsv],
            CAST(NULL AS NVARCHAR(200)) AS [DossierTemplateName],
            CAST(NULL AS DATETIME2(7)) AS [CreatedAtUtc],
            CAST(NULL AS DATETIME2(7)) AS [UpdatedAtUtc],
            CAST(NULL AS NVARCHAR(200)) AS [UpdatedByName],
            CAST(NULL AS VARBINARY(8)) AS [RowVersion];
        RETURN;
    END;

    DECLARE @IsActiveUser BIT = 0;
    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @HasPiiAccess BIT = 0;
    DECLARE @ReferenceDate DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    SELECT @IsActiveUser = CASE WHEN [IsActive] = 1 THEN 1 ELSE 0 END FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId;

    IF @IsActiveUser = 0
    BEGIN
        SET @TotalCount = 0;
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId], CAST(NULL AS NVARCHAR(50)) AS [Code], CAST(NULL AS NVARCHAR(200)) AS [FullName];
        RETURN;
    END;

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
    BEGIN
        SET @HasGlobalScope = 1;
        SET @HasPiiAccess = 1;
    END;

    IF @HasPiiAccess = 0 AND EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[IsActive] = 1 AND p.[Code] = 'party.pii.view'
    )
    BEGIN
        SET @HasPiiAccess = 1;
    END;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @Gender = NULLIF(LTRIM(RTRIM(@Gender)), N'');
    SET @DataQualityFilter = NULLIF(LTRIM(RTRIM(@DataQualityFilter)), N'');
    IF @SortOrder IS NULL OR UPPER(@SortOrder) <> N'DESC' SET @SortOrder = N'ASC';
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    -- Snapshot toàn bộ học viên trong phạm vi quyền để tính phát hiện trùng lặp chính xác và nhanh
    SELECT
        s.[PartyId],
        s.[Code],
        s.[FullName],
        s.[DateOfBirth],
        s.[Age],
        s.[Gender],
        s.[NormalizedGender],
        s.[RawPhone],
        s.[PrimaryPhone],
        s.[RawEmail],
        s.[PrimaryEmail],
        s.[RawIdNumber],
        s.[PhoneNorm],
        s.[EmailNorm],
        s.[FullNameNorm],
        s.[IdNumberNorm],
        s.[EducationLevelName],
        s.[DegreeName],
        s.[PermanentProvinceName],
        s.[LegalEntityId],
        s.[LegalEntityName],
        s.[BusinessUnitId],
        s.[EffectiveBusinessUnitId],
        s.[BusinessUnitName],
        s.[BranchId],
        s.[BranchName],
        s.[LastContactDate],
        s.[ExpectedDepartureMonth],
        s.[Status],
        s.[ProcessingStaffEmployeeId],
        s.[ProcessingStaffFullName],
        s.[ProcessingStaffUserId],
        s.[EffectiveSalesOwnerEmployeeId],
        s.[SalesOwnerEmployeeCode],
        s.[SalesOwnerFullName],
        s.[SalesOwnerUserId],
        s.[AvatarDocumentId],
        s.[HasValidName],
        s.[HasPhone],
        s.[HasEmail],
        s.[HasValidDob],
        s.[HasGender],
        s.[HasPermanentAddress],
        s.[HasSalesOwner],
        s.[CompletenessScore],
        s.[CompletenessLevel],
        s.[AnomalyFutureOrBadDob],
        s.[AnomalyInvalidEmail],
        s.[AnomalyInvalidPhone],
        s.[HasDataAnomaly],
        s.[CreatedAtUtc],
        s.[UpdatedAtUtc],
        s.[EffectiveUpdatedAtUtc],
        s.[UpdatedByName],
        s.[RowVersion]
    INTO #ScopedStudents
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) s;

    CREATE CLUSTERED INDEX [PK_Temp_ScopedStudents] ON #ScopedStudents ([PartyId]);

    -- Tính phát hiện trùng lặp trong nội bộ phạm vi được phép (KHÔNG rò rỉ liên pháp nhân)
    SELECT
        d.[PartyId],
        MAX(d.[SeverityOrder]) AS [MaxSeverity],
        COUNT(DISTINCT d.[OtherPartyId]) AS [DupCount]
    INTO #DupSummary
    FROM (
        SELECT pi1.[PartyId], pi2.[PartyId] AS [OtherPartyId], 2 AS [SeverityOrder]
        FROM [dbo].[Party_PartyIdentifications] pi1
        JOIN [dbo].[Party_PartyIdentifications] pi2
          ON UPPER(LTRIM(RTRIM(pi1.[IdentificationNumber]))) = UPPER(LTRIM(RTRIM(pi2.[IdentificationNumber])))
         AND pi1.[PartyId] <> pi2.[PartyId]
         AND NULLIF(LTRIM(RTRIM(pi1.[IdentificationNumber])), N'') IS NOT NULL
        JOIN #ScopedStudents s1 ON s1.[PartyId] = pi1.[PartyId]
        JOIN #ScopedStudents s2 ON s2.[PartyId] = pi2.[PartyId]
        UNION ALL
        SELECT s1.[PartyId], s2.[PartyId] AS [OtherPartyId], 2 AS [SeverityOrder]
        FROM #ScopedStudents s1
        JOIN #ScopedStudents s2 ON s1.[EmailNorm] IS NOT NULL AND s1.[EmailNorm] = s2.[EmailNorm] AND s1.[PartyId] <> s2.[PartyId]
        UNION ALL
        SELECT s1.[PartyId], s2.[PartyId] AS [OtherPartyId],
            CASE WHEN s1.[FullNameNorm] IS NOT NULL AND s1.[FullNameNorm] = s2.[FullNameNorm] THEN 2 ELSE 1 END AS [SeverityOrder]
        FROM #ScopedStudents s1
        JOIN #ScopedStudents s2 ON s1.[PhoneNorm] IS NOT NULL AND s1.[PhoneNorm] = s2.[PhoneNorm] AND s1.[PartyId] <> s2.[PartyId]
        UNION ALL
        SELECT s1.[PartyId], s2.[PartyId] AS [OtherPartyId], 1 AS [SeverityOrder]
        FROM #ScopedStudents s1
        JOIN #ScopedStudents s2
          ON s1.[FullNameNorm] IS NOT NULL AND s1.[DateOfBirth] IS NOT NULL
         AND s1.[FullNameNorm] = s2.[FullNameNorm] AND s1.[DateOfBirth] = s2.[DateOfBirth] AND s1.[PartyId] <> s2.[PartyId]
    ) d
    GROUP BY d.[PartyId];

    SELECT
        s.[PartyId],
        s.[Code],
        s.[FullName],
        s.[DateOfBirth],
        s.[Age],
        s.[Gender],
        s.[PrimaryPhone],
        s.[PrimaryEmail],
        s.[EducationLevelName],
        s.[DegreeName],
        s.[PermanentProvinceName],
        s.[EffectiveBusinessUnitId] AS [BusinessUnitId],
        s.[BusinessUnitName],
        s.[BranchName],
        s.[LastContactDate],
        s.[ExpectedDepartureMonth],
        s.[Status],
        s.[LegalEntityId],
        s.[LegalEntityName],
        s.[ProcessingStaffEmployeeId],
        s.[ProcessingStaffFullName],
        s.[ProcessingStaffUserId],
        s.[EffectiveSalesOwnerEmployeeId] AS [SalesOwnerEmployeeId],
        s.[SalesOwnerEmployeeCode],
        s.[SalesOwnerFullName],
        s.[SalesOwnerUserId],
        s.[AvatarDocumentId],
        s.[CompletenessScore],
        s.[CompletenessLevel],
        NULLIF(STUFF(
            (CASE WHEN s.[HasValidName] = 0 THEN N', Họ tên' ELSE N'' END) +
            (CASE WHEN s.[HasPhone] = 0 THEN N', Số điện thoại' ELSE N'' END) +
            (CASE WHEN s.[HasEmail] = 0 THEN N', Email' ELSE N'' END) +
            (CASE WHEN s.[HasValidDob] = 0 THEN N', Ngày sinh' ELSE N'' END) +
            (CASE WHEN s.[HasGender] = 0 THEN N', Giới tính' ELSE N'' END) +
            (CASE WHEN s.[HasPermanentAddress] = 0 THEN N', Địa chỉ thường trú' ELSE N'' END) +
            (CASE WHEN s.[HasSalesOwner] = 0 THEN N', Sales phụ trách' ELSE N'' END),
            1, 2, N''
        ), N'') AS [MissingFieldsCsv],
        s.[HasDataAnomaly],
        NULLIF(STUFF(
            (CASE WHEN s.[AnomalyFutureOrBadDob] = 1 THEN N', Ngày sinh không hợp lệ' ELSE N'' END) +
            (CASE WHEN s.[AnomalyInvalidEmail] = 1 THEN N', Email sai định dạng' ELSE N'' END) +
            (CASE WHEN s.[AnomalyInvalidPhone] = 1 THEN N', SĐT quá ngắn/không hợp lệ' ELSE N'' END),
            1, 2, N''
        ), N'') AS [AnomalySummary],
        CASE
            WHEN dup.[MaxSeverity] = 2 THEN N'Confirmed'
            WHEN dup.[MaxSeverity] = 1 THEN N'Suspected'
            ELSE NULL
        END AS [DuplicateSeverity],
        ISNULL(dup.[DupCount], 0) AS [DuplicateCount],
        ISNULL(cp.[ProgressLevel], N'NoChecklist') AS [DossierProgressLevel],
        cp.[ProgressPercent] AS [DossierProgressPercent],
        cp.[CountedItems] AS [DossierTotalItems],
        cp.[PassedItems] AS [DossierPassedItems],
        cp.[OverdueItems] AS [DossierOverdueItems],
        cp.[NeedsSupplementItems] AS [DossierNeedsSupplementItems],
        cp.[CurrentStageName] AS [DossierCurrentStage],
        cp.[NextDueDate] AS [DossierNextDueDate],
        cp.[OverdueItemsCsv] AS [DossierOverdueItemsCsv],
        cp.[TemplateName] AS [DossierTemplateName],
        s.[CreatedAtUtc],
        s.[UpdatedAtUtc],
        s.[UpdatedByName],
        s.[RowVersion]
    INTO #FilteredRows
    FROM #ScopedStudents s
    LEFT JOIN #DupSummary dup ON dup.[PartyId] = s.[PartyId]
    LEFT JOIN [dbo].[fn_Student_Checklist_Progress](@ReferenceDate) cp ON cp.[PartyId] = s.[PartyId]
    WHERE (@Status IS NULL OR s.[Status] = @Status)
      AND (@Gender IS NULL OR s.[NormalizedGender] = @Gender)
      AND (@AgeMin IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] >= @AgeMin))
      AND (@AgeMax IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] <= @AgeMax))
      AND (@LegalEntityId IS NULL OR s.[LegalEntityId] = @LegalEntityId)
      AND (@BusinessUnitId IS NULL OR s.[EffectiveBusinessUnitId] = @BusinessUnitId)
      AND (@BranchId IS NULL OR s.[BranchId] = @BranchId)
      AND (@SalesOwnerEmployeeId IS NULL OR s.[EffectiveSalesOwnerEmployeeId] = @SalesOwnerEmployeeId)
      AND (@HasSalesOwner IS NULL OR (@HasSalesOwner = 1 AND s.[HasSalesOwner] = 1) OR (@HasSalesOwner = 0 AND s.[HasSalesOwner] = 0))
      AND (@CreatedFrom IS NULL OR s.[CreatedAtUtc] >= @CreatedFrom)
      AND (@CreatedTo IS NULL OR s.[CreatedAtUtc] < DATEADD(DAY, 1, CAST(@CreatedTo AS DATE)))
      AND (@UpdatedFrom IS NULL OR s.[EffectiveUpdatedAtUtc] >= @UpdatedFrom)
      AND (@UpdatedTo IS NULL OR s.[EffectiveUpdatedAtUtc] < DATEADD(DAY, 1, CAST(@UpdatedTo AS DATE)))
      AND (
          @DataQualityFilter IS NULL
          OR (@DataQualityFilter = N'Complete' AND s.[CompletenessLevel] = N'Complete')
          OR (@DataQualityFilter = N'NeedsAttention' AND s.[CompletenessLevel] = N'NeedsAttention')
          OR (@DataQualityFilter = N'Incomplete' AND s.[CompletenessLevel] IN (N'NeedsAttention', N'Incomplete'))
          OR (@DataQualityFilter = N'CriticalIncomplete' AND s.[CompletenessLevel] = N'Incomplete')
          OR (@DataQualityFilter = N'MissingContact' AND (s.[HasPhone] = 0 OR s.[HasEmail] = 0))
          OR (@DataQualityFilter = N'UnassignedSales' AND s.[HasSalesOwner] = 0)
          OR (@DataQualityFilter = N'SuspectedDuplicate' AND ISNULL(dup.[MaxSeverity], 0) >= 1)
          OR (@DataQualityFilter = N'InvalidData' AND s.[HasDataAnomaly] = 1)
          OR (@DataQualityFilter = N'DossierOverdue' AND cp.[ProgressLevel] = N'Overdue')
          OR (@DataQualityFilter = N'DossierNeedsSupplement' AND cp.[ProgressLevel] = N'NeedsSupplement')
          OR (@DataQualityFilter = N'DossierInProgress' AND cp.[ProgressLevel] IN (N'OnTrack', N'NeedsSupplement', N'Overdue'))
          OR (@DataQualityFilter = N'DossierCompleted' AND cp.[ProgressLevel] = N'Completed')
          OR (@DataQualityFilter = N'DossierNoChecklist' AND cp.[PartyId] IS NULL)
      )
      AND (
          @SearchTerm IS NULL
          OR s.[Code] LIKE N'%' + @SearchTerm + N'%'
          OR s.[FullName] LIKE N'%' + @SearchTerm + N'%'
          OR (@HasPiiAccess = 1 AND (
              s.[RawPhone] LIKE N'%' + @SearchTerm + N'%'
              OR s.[RawEmail] LIKE N'%' + @SearchTerm + N'%'
              OR EXISTS (
                  SELECT 1 FROM [dbo].[Party_PartyIdentifications] pi_s
                  WHERE pi_s.[PartyId] = s.[PartyId] AND pi_s.[IdentificationNumber] LIKE N'%' + @SearchTerm + N'%'
              )
          ))
      );

    SELECT @TotalCount = COUNT(1) FROM #FilteredRows;

    SELECT *
    FROM #FilteredRows
    ORDER BY
        CASE WHEN @SortBy = N'FullName' AND @SortOrder = N'ASC' THEN [FullName] END ASC,
        CASE WHEN @SortBy = N'FullName' AND @SortOrder = N'DESC' THEN [FullName] END DESC,
        CASE WHEN @SortBy = N'Code' AND @SortOrder = N'ASC' THEN [Code] END ASC,
        CASE WHEN @SortBy = N'Code' AND @SortOrder = N'DESC' THEN [Code] END DESC,
        CASE WHEN @SortBy = N'DateOfBirth' AND @SortOrder = N'ASC' THEN [DateOfBirth] END ASC,
        CASE WHEN @SortBy = N'DateOfBirth' AND @SortOrder = N'DESC' THEN [DateOfBirth] END DESC,
        CASE WHEN @SortBy = N'LastContactDate' AND @SortOrder = N'ASC' THEN [LastContactDate] END ASC,
        CASE WHEN @SortBy = N'LastContactDate' AND @SortOrder = N'DESC' THEN [LastContactDate] END DESC,
        CASE WHEN @SortBy = N'Status' AND @SortOrder = N'ASC' THEN [Status] END ASC,
        CASE WHEN @SortBy = N'Status' AND @SortOrder = N'DESC' THEN [Status] END DESC,
        CASE WHEN @SortBy = N'UpdatedAtUtc' AND @SortOrder = N'ASC' THEN ISNULL([UpdatedAtUtc], [CreatedAtUtc]) END ASC,
        CASE WHEN @SortBy = N'UpdatedAtUtc' AND @SortOrder = N'DESC' THEN ISNULL([UpdatedAtUtc], [CreatedAtUtc]) END DESC,
        CASE WHEN @SortBy = N'CreatedAtUtc' AND @SortOrder = N'ASC' THEN [CreatedAtUtc] END ASC,
        CASE WHEN @SortBy = N'CreatedAtUtc' AND @SortOrder = N'DESC' THEN [CreatedAtUtc] END DESC,
        CASE WHEN @SortBy = N'CompletenessScore' AND @SortOrder = N'ASC' THEN [CompletenessScore] END ASC,
        CASE WHEN @SortBy = N'CompletenessScore' AND @SortOrder = N'DESC' THEN [CompletenessScore] END DESC,
        CASE WHEN @SortBy = N'DossierProgress' AND @SortOrder = N'ASC' THEN ISNULL([DossierProgressPercent], 101) END ASC,
        CASE WHEN @SortBy = N'DossierProgress' AND @SortOrder = N'DESC' THEN ISNULL([DossierProgressPercent], -1) END DESC,
        CASE WHEN @SortBy = N'SalesOwnerFullName' AND @SortOrder = N'ASC' THEN [SalesOwnerFullName] END ASC,
        CASE WHEN @SortBy = N'SalesOwnerFullName' AND @SortOrder = N'DESC' THEN [SalesOwnerFullName] END DESC,
        CASE WHEN @SortBy = N'BranchName' AND @SortOrder = N'ASC' THEN [BranchName] END ASC,
        CASE WHEN @SortBy = N'BranchName' AND @SortOrder = N'DESC' THEN [BranchName] END DESC,
        [FullName] ASC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;

    DROP TABLE #FilteredRows;
    DROP TABLE #DupSummary;
    DROP TABLE #ScopedStudents;
END;
GO

PRINT '--- Migration 20261112_0038 completed ---';
GO
