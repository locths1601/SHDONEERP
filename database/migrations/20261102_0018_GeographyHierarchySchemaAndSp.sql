-- =========================================================================
-- Migration: 20261102_0018_GeographyHierarchySchemaAndSp.sql
-- Description: SYS-REF-03 Địa lý phân cấp và lịch sử địa giới
--   1. Schema: 6 bảng System_Geography* (Units, UnitTypes, Sources, UnitVersions, ImportBatches, ImportRows)
--   2. Constraint / Unique / Index (chống tự làm cha, unique code theo phạm vi, version hiện hành duy nhất)
--   3. Stored Procedures CQRS read-side (14 SP, CREATE OR ALTER, whitelist sort, @TotalCount OUTPUT)
--   4. Seed Permissions / Feature Registry / Feature Action Mappings
--   5. Grant Permissions cho nhóm ADMINISTRATORS (theo Code, không hardcode Id)
--   KHÔNG seed dữ liệu địa lý (PO decision no-seed).
-- Module: SYSTEM / GEOGRAPHY
-- =========================================================================

SET NOCOUNT ON;

-- =========================================================================
-- PHẦN I: SCHEMA
-- =========================================================================

-- 1. System_GeographySources
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_GeographySources' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_GeographySources] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_GeographySources_Id DEFAULT NEWSEQUENTIALID(),
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SourceUrl] NVARCHAR(300) NULL,
        [IsActive] BIT NOT NULL CONSTRAINT DF_System_GeographySources_IsActive DEFAULT 1,
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_GeographySources_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_System_GeographySources] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [CK_System_GeographySources_Code_NotEmpty] CHECK (LEN(LTRIM(RTRIM([Code]))) > 0)
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.System_GeographySources') AND name = 'UQ_System_GeographySources_Code')
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_System_GeographySources_Code] ON [dbo].[System_GeographySources] ([Code] ASC);
END;
GO

-- 2. System_GeographyUnitTypes (taxonomy cấp đơn vị; ParentTypeId NULL = cấp quốc gia)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_GeographyUnitTypes' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_GeographyUnitTypes] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_GeographyUnitTypes_Id DEFAULT NEWSEQUENTIALID(),
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [ParentTypeId] UNIQUEIDENTIFIER NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_System_GeographyUnitTypes_SortOrder DEFAULT 0,
        [IsActive] BIT NOT NULL CONSTRAINT DF_System_GeographyUnitTypes_IsActive DEFAULT 1,
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_GeographyUnitTypes_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_System_GeographyUnitTypes] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [CK_System_GeographyUnitTypes_NoSelfParent] CHECK ([ParentTypeId] IS NULL OR [ParentTypeId] <> [Id]),
        CONSTRAINT [FK_System_GeographyUnitTypes_ParentType] FOREIGN KEY ([ParentTypeId])
            REFERENCES [dbo].[System_GeographyUnitTypes] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.System_GeographyUnitTypes') AND name = 'UQ_System_GeographyUnitTypes_Code')
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_System_GeographyUnitTypes_Code] ON [dbo].[System_GeographyUnitTypes] ([Code] ASC);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.System_GeographyUnitTypes') AND name = 'IX_System_GeographyUnitTypes_ParentTypeId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_System_GeographyUnitTypes_ParentTypeId]
    ON [dbo].[System_GeographyUnitTypes] ([ParentTypeId]) WHERE [ParentTypeId] IS NOT NULL;
END;
GO

-- 3. System_GeographyUnits (Country là một GeographyUnit cấp gốc: CountryId NULL)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_GeographyUnits' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_GeographyUnits] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_GeographyUnits_Id DEFAULT NEWSEQUENTIALID(),
        [UnitTypeId] UNIQUEIDENTIFIER NOT NULL,
        [CountryId] UNIQUEIDENTIFIER NULL,
        [ParentUnitId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [IsActive] BIT NOT NULL CONSTRAINT DF_System_GeographyUnits_IsActive DEFAULT 1,
        [MergedIntoUnitId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_GeographyUnits_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_System_GeographyUnits] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [CK_System_GeographyUnits_NoSelfParent] CHECK ([ParentUnitId] IS NULL OR [ParentUnitId] <> [Id]),
        CONSTRAINT [CK_System_GeographyUnits_NoSelfCountry] CHECK ([CountryId] IS NULL OR [CountryId] <> [Id]),
        CONSTRAINT [CK_System_GeographyUnits_NoSelfMerge] CHECK ([MergedIntoUnitId] IS NULL OR [MergedIntoUnitId] <> [Id]),
        CONSTRAINT [FK_System_GeographyUnits_UnitType] FOREIGN KEY ([UnitTypeId])
            REFERENCES [dbo].[System_GeographyUnitTypes] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_System_GeographyUnits_Country] FOREIGN KEY ([CountryId])
            REFERENCES [dbo].[System_GeographyUnits] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_System_GeographyUnits_Parent] FOREIGN KEY ([ParentUnitId])
            REFERENCES [dbo].[System_GeographyUnits] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_System_GeographyUnits_MergedInto] FOREIGN KEY ([MergedIntoUnitId])
            REFERENCES [dbo].[System_GeographyUnits] ([Id]) ON DELETE NO ACTION
    );
END;
GO

-- Unique code theo phạm vi: cấp quốc gia (CountryId IS NULL) và cấp con (CountryId IS NOT NULL)
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.System_GeographyUnits') AND name = 'UQ_System_GeographyUnits_CountryLevel_Code')
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_System_GeographyUnits_CountryLevel_Code]
    ON [dbo].[System_GeographyUnits] ([Code] ASC)
    WHERE [CountryId] IS NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.System_GeographyUnits') AND name = 'UQ_System_GeographyUnits_Country_Code')
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_System_GeographyUnits_Country_Code]
    ON [dbo].[System_GeographyUnits] ([CountryId] ASC, [Code] ASC)
    WHERE [CountryId] IS NOT NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.System_GeographyUnits') AND name = 'IX_System_GeographyUnits_CountryId_ParentUnitId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_System_GeographyUnits_CountryId_ParentUnitId]
    ON [dbo].[System_GeographyUnits] ([CountryId] ASC, [ParentUnitId] ASC)
    INCLUDE ([UnitTypeId], [Code], [IsActive], [MergedIntoUnitId]);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.System_GeographyUnits') AND name = 'IX_System_GeographyUnits_ParentUnitId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_System_GeographyUnits_ParentUnitId]
    ON [dbo].[System_GeographyUnits] ([ParentUnitId] ASC)
    WHERE [ParentUnitId] IS NOT NULL;
END;
GO

-- 4. System_GeographyUnitVersions (lịch sử hiệu lực; EffectiveToUtc NULL = version hiện hành)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_GeographyUnitVersions' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_GeographyUnitVersions] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_GeographyUnitVersions_Id DEFAULT NEWSEQUENTIALID(),
        [UnitId] UNIQUEIDENTIFIER NOT NULL,
        [VersionNo] INT NOT NULL CONSTRAINT DF_System_GeographyUnitVersions_VersionNo DEFAULT 1,
        [Name] NVARCHAR(200) NOT NULL,
        [EffectiveFromUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_GeographyUnitVersions_EffectiveFromUtc DEFAULT SYSUTCDATETIME(),
        [EffectiveToUtc] DATETIME2(7) NULL,
        [SourceId] UNIQUEIDENTIFIER NULL,
        [SourceVersion] NVARCHAR(100) NULL,
        [ChangeType] NVARCHAR(30) NOT NULL CONSTRAINT DF_System_GeographyUnitVersions_ChangeType DEFAULT 'CREATE',
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_GeographyUnitVersions_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_System_GeographyUnitVersions] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [CK_System_GeographyUnitVersions_VersionNo_Positive] CHECK ([VersionNo] >= 1),
        CONSTRAINT [CK_System_GeographyUnitVersions_EffectiveRange] CHECK ([EffectiveToUtc] IS NULL OR [EffectiveToUtc] > [EffectiveFromUtc]),
        CONSTRAINT [FK_System_GeographyUnitVersions_Unit] FOREIGN KEY ([UnitId])
            REFERENCES [dbo].[System_GeographyUnits] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_System_GeographyUnitVersions_Source] FOREIGN KEY ([SourceId])
            REFERENCES [dbo].[System_GeographySources] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.System_GeographyUnitVersions') AND name = 'UQ_System_GeographyUnitVersions_UnitId_VersionNo')
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_System_GeographyUnitVersions_UnitId_VersionNo]
    ON [dbo].[System_GeographyUnitVersions] ([UnitId] ASC, [VersionNo] ASC);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.System_GeographyUnitVersions') AND name = 'UQ_System_GeographyUnitVersions_CurrentVersion')
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_System_GeographyUnitVersions_CurrentVersion]
    ON [dbo].[System_GeographyUnitVersions] ([UnitId] ASC)
    WHERE [EffectiveToUtc] IS NULL;
END;
GO

-- 5. System_GeographyImportBatches
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_GeographyImportBatches' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_GeographyImportBatches] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_GeographyImportBatches_Id DEFAULT NEWSEQUENTIALID(),
        [FileName] NVARCHAR(255) NOT NULL,
        [ContentHash] NVARCHAR(64) NOT NULL,
        [SourceId] UNIQUEIDENTIFIER NULL,
        [Status] NVARCHAR(30) NOT NULL CONSTRAINT DF_System_GeographyImportBatches_Status DEFAULT 'PREVIEW',
        [TotalRows] INT NOT NULL CONSTRAINT DF_System_GeographyImportBatches_TotalRows DEFAULT 0,
        [CreateCount] INT NOT NULL CONSTRAINT DF_System_GeographyImportBatches_CreateCount DEFAULT 0,
        [UpdateCount] INT NOT NULL CONSTRAINT DF_System_GeographyImportBatches_UpdateCount DEFAULT 0,
        [UnchangedCount] INT NOT NULL CONSTRAINT DF_System_GeographyImportBatches_UnchangedCount DEFAULT 0,
        [ErrorCount] INT NOT NULL CONSTRAINT DF_System_GeographyImportBatches_ErrorCount DEFAULT 0,
        [CommittedAtUtc] DATETIME2(7) NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_GeographyImportBatches_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_System_GeographyImportBatches] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_System_GeographyImportBatches_Source] FOREIGN KEY ([SourceId])
            REFERENCES [dbo].[System_GeographySources] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.System_GeographyImportBatches') AND name = 'IX_System_GeographyImportBatches_Status_CreatedAtUtc')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_System_GeographyImportBatches_Status_CreatedAtUtc]
    ON [dbo].[System_GeographyImportBatches] ([Status] ASC, [CreatedAtUtc] DESC);
END;
GO

-- 6. System_GeographyImportRows (staging, lỗi theo dòng)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_GeographyImportRows' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_GeographyImportRows] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_GeographyImportRows_Id DEFAULT NEWSEQUENTIALID(),
        [BatchId] UNIQUEIDENTIFIER NOT NULL,
        [RowNumber] INT NOT NULL,
        [Action] NVARCHAR(20) NOT NULL CONSTRAINT DF_System_GeographyImportRows_Action DEFAULT 'ERROR',
        [Code] NVARCHAR(50) NULL,
        [Name] NVARCHAR(200) NULL,
        [ParentCode] NVARCHAR(50) NULL,
        [UnitTypeCode] NVARCHAR(50) NULL,
        [CountryCode] NVARCHAR(50) NULL,
        [ErrorMessage] NVARCHAR(1000) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_GeographyImportRows_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_System_GeographyImportRows] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [CK_System_GeographyImportRows_RowNumber_Positive] CHECK ([RowNumber] >= 1),
        CONSTRAINT [FK_System_GeographyImportRows_Batch] FOREIGN KEY ([BatchId])
            REFERENCES [dbo].[System_GeographyImportBatches] ([Id]) ON DELETE CASCADE
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.System_GeographyImportRows') AND name = 'UQ_System_GeographyImportRows_BatchId_RowNumber')
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_System_GeographyImportRows_BatchId_RowNumber]
    ON [dbo].[System_GeographyImportRows] ([BatchId] ASC, [RowNumber] ASC);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.System_GeographyImportRows') AND name = 'IX_System_GeographyImportRows_BatchId_Action')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_System_GeographyImportRows_BatchId_Action]
    ON [dbo].[System_GeographyImportRows] ([BatchId] ASC, [Action] ASC);
END;
GO

-- =========================================================================
-- PHẦN II: STORED PROCEDURES (CQRS READ-SIDE)
-- =========================================================================

-- 1. Nguồn dữ liệu - danh sách phân trang
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Geography_Source_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @IsActive BIT = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @SortBy NVARCHAR(50) = 'Code',
    @SortOrder NVARCHAR(4) = 'ASC',
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 200 SET @PageSize = 200;
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');

    DECLARE @SafeSortBy NVARCHAR(50);
    SET @SafeSortBy = CASE LOWER(@SortBy)
        WHEN 'code' THEN 'Code'
        WHEN 'name' THEN 'Name'
        WHEN 'createdatutc' THEN 'CreatedAtUtc'
        ELSE 'Code'
    END;

    DECLARE @SafeSortOrder NVARCHAR(4);
    SET @SafeSortOrder = CASE UPPER(@SortOrder)
        WHEN 'DESC' THEN 'DESC'
        ELSE 'ASC'
    END;

    SELECT @TotalCount = COUNT(1)
    FROM [dbo].[System_GeographySources] s
    WHERE (@SearchTerm IS NULL OR s.[Code] LIKE '%' + @SearchTerm + '%' OR s.[Name] LIKE '%' + @SearchTerm + '%')
      AND (@IsActive IS NULL OR s.[IsActive] = @IsActive);

    SELECT
        s.[Id],
        s.[Code],
        s.[Name],
        s.[Description],
        s.[SourceUrl],
        s.[IsActive],
        s.[RowVersion],
        s.[CreatedAtUtc],
        s.[UpdatedAtUtc]
    FROM [dbo].[System_GeographySources] s
    WHERE (@SearchTerm IS NULL OR s.[Code] LIKE '%' + @SearchTerm + '%' OR s.[Name] LIKE '%' + @SearchTerm + '%')
      AND (@IsActive IS NULL OR s.[IsActive] = @IsActive)
    ORDER BY
        CASE WHEN @SafeSortBy = 'Code' AND @SafeSortOrder = 'ASC' THEN s.[Code] END ASC,
        CASE WHEN @SafeSortBy = 'Code' AND @SafeSortOrder = 'DESC' THEN s.[Code] END DESC,
        CASE WHEN @SafeSortBy = 'Name' AND @SafeSortOrder = 'ASC' THEN s.[Name] END ASC,
        CASE WHEN @SafeSortBy = 'Name' AND @SafeSortOrder = 'DESC' THEN s.[Name] END DESC,
        CASE WHEN @SafeSortBy = 'CreatedAtUtc' AND @SafeSortOrder = 'ASC' THEN s.[CreatedAtUtc] END ASC,
        CASE WHEN @SafeSortBy = 'CreatedAtUtc' AND @SafeSortOrder = 'DESC' THEN s.[CreatedAtUtc] END DESC,
        s.[Code] ASC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- 2. Nguồn dữ liệu - chi tiết
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Geography_Source_GetById]
    @SourceId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        s.[Id],
        s.[Code],
        s.[Name],
        s.[Description],
        s.[SourceUrl],
        s.[IsActive],
        s.[RowVersion],
        s.[CreatedAtUtc],
        s.[UpdatedAtUtc]
    FROM [dbo].[System_GeographySources] s
    WHERE s.[Id] = @SourceId;
END;
GO

-- 3. Loại đơn vị - danh sách phân trang
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Geography_UnitType_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @ParentTypeId UNIQUEIDENTIFIER = NULL,
    @IsActive BIT = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @SortBy NVARCHAR(50) = 'SortOrder',
    @SortOrder NVARCHAR(4) = 'ASC',
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 200 SET @PageSize = 200;
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');

    DECLARE @SafeSortBy NVARCHAR(50);
    SET @SafeSortBy = CASE LOWER(@SortBy)
        WHEN 'code' THEN 'Code'
        WHEN 'name' THEN 'Name'
        WHEN 'sortorder' THEN 'SortOrder'
        WHEN 'createdatutc' THEN 'CreatedAtUtc'
        ELSE 'SortOrder'
    END;

    DECLARE @SafeSortOrder NVARCHAR(4);
    SET @SafeSortOrder = CASE UPPER(@SortOrder)
        WHEN 'DESC' THEN 'DESC'
        ELSE 'ASC'
    END;

    SELECT @TotalCount = COUNT(1)
    FROM [dbo].[System_GeographyUnitTypes] t
    WHERE (@SearchTerm IS NULL OR t.[Code] LIKE '%' + @SearchTerm + '%' OR t.[Name] LIKE '%' + @SearchTerm + '%')
      AND (@ParentTypeId IS NULL OR t.[ParentTypeId] = @ParentTypeId)
      AND (@IsActive IS NULL OR t.[IsActive] = @IsActive);

    SELECT
        t.[Id],
        t.[Code],
        t.[Name],
        t.[Description],
        t.[ParentTypeId],
        t.[SortOrder],
        t.[IsActive],
        t.[RowVersion],
        t.[CreatedAtUtc],
        t.[UpdatedAtUtc],
        pt.[Code] AS [ParentTypeCode],
        CASE WHEN t.[ParentTypeId] IS NULL THEN 0 ELSE 1 END AS [IsCountryLevel]
    FROM [dbo].[System_GeographyUnitTypes] t
    LEFT JOIN [dbo].[System_GeographyUnitTypes] pt ON pt.[Id] = t.[ParentTypeId]
    WHERE (@SearchTerm IS NULL OR t.[Code] LIKE '%' + @SearchTerm + '%' OR t.[Name] LIKE '%' + @SearchTerm + '%')
      AND (@ParentTypeId IS NULL OR t.[ParentTypeId] = @ParentTypeId)
      AND (@IsActive IS NULL OR t.[IsActive] = @IsActive)
    ORDER BY
        CASE WHEN @SafeSortBy = 'Code' AND @SafeSortOrder = 'ASC' THEN t.[Code] END ASC,
        CASE WHEN @SafeSortBy = 'Code' AND @SafeSortOrder = 'DESC' THEN t.[Code] END DESC,
        CASE WHEN @SafeSortBy = 'Name' AND @SafeSortOrder = 'ASC' THEN t.[Name] END ASC,
        CASE WHEN @SafeSortBy = 'Name' AND @SafeSortOrder = 'DESC' THEN t.[Name] END DESC,
        CASE WHEN @SafeSortBy = 'SortOrder' AND @SafeSortOrder = 'ASC' THEN t.[SortOrder] END ASC,
        CASE WHEN @SafeSortBy = 'SortOrder' AND @SafeSortOrder = 'DESC' THEN t.[SortOrder] END DESC,
        CASE WHEN @SafeSortBy = 'CreatedAtUtc' AND @SafeSortOrder = 'ASC' THEN t.[CreatedAtUtc] END ASC,
        CASE WHEN @SafeSortBy = 'CreatedAtUtc' AND @SafeSortOrder = 'DESC' THEN t.[CreatedAtUtc] END DESC,
        t.[SortOrder] ASC, t.[Code] ASC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- 4. Loại đơn vị - chi tiết
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Geography_UnitType_GetById]
    @UnitTypeId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        t.[Id],
        t.[Code],
        t.[Name],
        t.[Description],
        t.[ParentTypeId],
        t.[SortOrder],
        t.[IsActive],
        t.[RowVersion],
        t.[CreatedAtUtc],
        t.[UpdatedAtUtc],
        pt.[Code] AS [ParentTypeCode],
        CASE WHEN t.[ParentTypeId] IS NULL THEN 0 ELSE 1 END AS [IsCountryLevel]
    FROM [dbo].[System_GeographyUnitTypes] t
    LEFT JOIN [dbo].[System_GeographyUnitTypes] pt ON pt.[Id] = t.[ParentTypeId]
    WHERE t.[Id] = @UnitTypeId;
END;
GO

-- 5. Quốc gia (đơn vị cấp gốc) - danh sách phân trang
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Geography_Country_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @IsActive BIT = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @SortBy NVARCHAR(50) = 'Code',
    @SortOrder NVARCHAR(4) = 'ASC',
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 200 SET @PageSize = 200;
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');

    DECLARE @SafeSortBy NVARCHAR(50);
    SET @SafeSortBy = CASE LOWER(@SortBy)
        WHEN 'code' THEN 'Code'
        WHEN 'name' THEN 'Name'
        WHEN 'createdatutc' THEN 'CreatedAtUtc'
        ELSE 'Code'
    END;

    DECLARE @SafeSortOrder NVARCHAR(4);
    SET @SafeSortOrder = CASE UPPER(@SortOrder)
        WHEN 'DESC' THEN 'DESC'
        ELSE 'ASC'
    END;

    SELECT @TotalCount = COUNT(1)
    FROM [dbo].[System_GeographyUnits] u
    WHERE u.[CountryId] IS NULL
      AND (@SearchTerm IS NULL OR u.[Code] LIKE '%' + @SearchTerm + '%')
      AND (@IsActive IS NULL OR u.[IsActive] = @IsActive);

    SELECT
        u.[Id],
        u.[Code],
        u.[UnitTypeId],
        ut.[Code] AS [UnitTypeCode],
        ut.[Name] AS [UnitTypeName],
        u.[CountryId],
        u.[ParentUnitId],
        u.[IsActive],
        u.[MergedIntoUnitId],
        u.[RowVersion],
        u.[CreatedAtUtc],
        u.[UpdatedAtUtc],
        v.[Name],
        v.[VersionNo],
        v.[EffectiveFromUtc],
        v.[EffectiveToUtc],
        v.[SourceId],
        v.[SourceVersion],
        v.[ChangeType]
    FROM [dbo].[System_GeographyUnits] u
    INNER JOIN [dbo].[System_GeographyUnitTypes] ut ON ut.[Id] = u.[UnitTypeId]
    LEFT JOIN [dbo].[System_GeographyUnitVersions] v
        ON v.[Id] = (SELECT TOP 1 vv.[Id] FROM [dbo].[System_GeographyUnitVersions] vv
                     WHERE vv.[UnitId] = u.[Id] AND vv.[EffectiveToUtc] IS NULL
                     ORDER BY vv.[VersionNo] DESC)
    WHERE u.[CountryId] IS NULL
      AND (@SearchTerm IS NULL OR u.[Code] LIKE '%' + @SearchTerm + '%')
      AND (@IsActive IS NULL OR u.[IsActive] = @IsActive)
    ORDER BY
        CASE WHEN @SafeSortBy = 'Code' AND @SafeSortOrder = 'ASC' THEN u.[Code] END ASC,
        CASE WHEN @SafeSortBy = 'Code' AND @SafeSortOrder = 'DESC' THEN u.[Code] END DESC,
        CASE WHEN @SafeSortBy = 'Name' AND @SafeSortOrder = 'ASC' THEN
            (SELECT TOP 1 v2.[Name] FROM [dbo].[System_GeographyUnitVersions] v2
             WHERE v2.[UnitId] = u.[Id] AND v2.[EffectiveToUtc] IS NULL ORDER BY v2.[VersionNo] DESC) END ASC,
        CASE WHEN @SafeSortBy = 'Name' AND @SafeSortOrder = 'DESC' THEN
            (SELECT TOP 1 v2.[Name] FROM [dbo].[System_GeographyUnitVersions] v2
             WHERE v2.[UnitId] = u.[Id] AND v2.[EffectiveToUtc] IS NULL ORDER BY v2.[VersionNo] DESC) END DESC,
        CASE WHEN @SafeSortBy = 'CreatedAtUtc' AND @SafeSortOrder = 'ASC' THEN u.[CreatedAtUtc] END ASC,
        CASE WHEN @SafeSortBy = 'CreatedAtUtc' AND @SafeSortOrder = 'DESC' THEN u.[CreatedAtUtc] END DESC,
        u.[Code] ASC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- 6. Quốc gia - chi tiết
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Geography_Country_GetById]
    @CountryId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        u.[Id],
        u.[Code],
        u.[UnitTypeId],
        ut.[Code] AS [UnitTypeCode],
        ut.[Name] AS [UnitTypeName],
        u.[CountryId],
        u.[ParentUnitId],
        u.[IsActive],
        u.[MergedIntoUnitId],
        u.[RowVersion],
        u.[CreatedAtUtc],
        u.[UpdatedAtUtc],
        v.[Name],
        v.[VersionNo],
        v.[EffectiveFromUtc],
        v.[EffectiveToUtc],
        v.[SourceId],
        v.[SourceVersion],
        v.[ChangeType]
    FROM [dbo].[System_GeographyUnits] u
    INNER JOIN [dbo].[System_GeographyUnitTypes] ut ON ut.[Id] = u.[UnitTypeId]
    LEFT JOIN [dbo].[System_GeographyUnitVersions] v
        ON v.[Id] = (SELECT TOP 1 vv.[Id] FROM [dbo].[System_GeographyUnitVersions] vv
                     WHERE vv.[UnitId] = u.[Id] AND vv.[EffectiveToUtc] IS NULL
                     ORDER BY vv.[VersionNo] DESC)
    WHERE u.[Id] = @CountryId AND u.[CountryId] IS NULL;
END;
GO

-- 7. Đơn vị - danh sách phân trang (AC01: lọc theo phiên bản hiệu lực)
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Geography_Unit_GetPagedList]
    @CountryId UNIQUEIDENTIFIER = NULL,
    @ParentUnitId UNIQUEIDENTIFIER = NULL,
    @UnitTypeCode NVARCHAR(50) = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @AsOfDate DATETIME2(7) = NULL,
    @IsActive BIT = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @SortBy NVARCHAR(50) = 'Code',
    @SortOrder NVARCHAR(4) = 'ASC',
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 200 SET @PageSize = 200;
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');
    SET @UnitTypeCode = NULLIF(LTRIM(RTRIM(@UnitTypeCode)), '');

    DECLARE @SafeSortBy NVARCHAR(50);
    SET @SafeSortBy = CASE LOWER(@SortBy)
        WHEN 'code' THEN 'Code'
        WHEN 'name' THEN 'Name'
        WHEN 'unittype' THEN 'UnitTypeCode'
        WHEN 'createdatutc' THEN 'CreatedAtUtc'
        ELSE 'Code'
    END;

    DECLARE @SafeSortOrder NVARCHAR(4);
    SET @SafeSortOrder = CASE UPPER(@SortOrder)
        WHEN 'DESC' THEN 'DESC'
        ELSE 'ASC'
    END;

    SELECT @TotalCount = COUNT(1)
    FROM [dbo].[System_GeographyUnits] u
    INNER JOIN [dbo].[System_GeographyUnitTypes] t ON t.[Id] = u.[UnitTypeId]
    WHERE (@CountryId IS NULL OR u.[CountryId] = @CountryId)
      AND (@ParentUnitId IS NULL OR u.[ParentUnitId] = @ParentUnitId)
      AND (@UnitTypeCode IS NULL OR t.[Code] = @UnitTypeCode)
      AND (@IsActive IS NULL OR u.[IsActive] = @IsActive)
      AND (@SearchTerm IS NULL OR u.[Code] LIKE '%' + @SearchTerm + '%')
      AND (@AsOfDate IS NULL OR EXISTS (
            SELECT 1 FROM [dbo].[System_GeographyUnitVersions] v
            WHERE v.[UnitId] = u.[Id]
              AND v.[EffectiveFromUtc] <= @AsOfDate
              AND (v.[EffectiveToUtc] IS NULL OR v.[EffectiveToUtc] > @AsOfDate)));

    SELECT
        u.[Id],
        u.[Code],
        u.[UnitTypeId],
        t.[Code] AS [UnitTypeCode],
        t.[Name] AS [UnitTypeName],
        u.[CountryId],
        u.[ParentUnitId],
        u.[IsActive],
        u.[MergedIntoUnitId],
        u.[RowVersion],
        u.[CreatedAtUtc],
        u.[UpdatedAtUtc],
        v.[Name] AS [Name],
        v.[VersionNo] AS [VersionNo],
        v.[EffectiveFromUtc] AS [EffectiveFromUtc],
        v.[EffectiveToUtc] AS [EffectiveToUtc]
    FROM [dbo].[System_GeographyUnits] u
    INNER JOIN [dbo].[System_GeographyUnitTypes] t ON t.[Id] = u.[UnitTypeId]
    LEFT JOIN [dbo].[System_GeographyUnitVersions] v
        ON v.[Id] = (SELECT TOP 1 vv.[Id] FROM [dbo].[System_GeographyUnitVersions] vv
                     WHERE vv.[UnitId] = u.[Id]
                       AND (@AsOfDate IS NULL OR (vv.[EffectiveFromUtc] <= @AsOfDate AND (vv.[EffectiveToUtc] IS NULL OR vv.[EffectiveToUtc] > @AsOfDate)))
                     ORDER BY vv.[VersionNo] DESC)
    WHERE (@CountryId IS NULL OR u.[CountryId] = @CountryId)
      AND (@ParentUnitId IS NULL OR u.[ParentUnitId] = @ParentUnitId)
      AND (@UnitTypeCode IS NULL OR t.[Code] = @UnitTypeCode)
      AND (@IsActive IS NULL OR u.[IsActive] = @IsActive)
      AND (@SearchTerm IS NULL OR u.[Code] LIKE '%' + @SearchTerm + '%')
      AND (@AsOfDate IS NULL OR v.[Id] IS NOT NULL)
    ORDER BY
        CASE WHEN @SafeSortBy = 'Code' AND @SafeSortOrder = 'ASC' THEN u.[Code] END ASC,
        CASE WHEN @SafeSortBy = 'Code' AND @SafeSortOrder = 'DESC' THEN u.[Code] END DESC,
        CASE WHEN @SafeSortBy = 'Name' AND @SafeSortOrder = 'ASC' THEN v.[Name] END ASC,
        CASE WHEN @SafeSortBy = 'Name' AND @SafeSortOrder = 'DESC' THEN v.[Name] END DESC,
        CASE WHEN @SafeSortBy = 'UnitType' AND @SafeSortOrder = 'ASC' THEN t.[Code] END ASC,
        CASE WHEN @SafeSortBy = 'UnitType' AND @SafeSortOrder = 'DESC' THEN t.[Code] END DESC,
        CASE WHEN @SafeSortBy = 'CreatedAtUtc' AND @SafeSortOrder = 'ASC' THEN u.[CreatedAtUtc] END ASC,
        CASE WHEN @SafeSortBy = 'CreatedAtUtc' AND @SafeSortOrder = 'DESC' THEN u.[CreatedAtUtc] END DESC,
        u.[Code] ASC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- 8. Đơn vị - chi tiết (kèm version hiện hành, cha, quốc gia, loại)
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Geography_Unit_GetById]
    @UnitId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        u.[Id],
        u.[Code],
        u.[UnitTypeId],
        t.[Code] AS [UnitTypeCode],
        t.[Name] AS [UnitTypeName],
        u.[CountryId],
        u.[ParentUnitId],
        u.[IsActive],
        u.[MergedIntoUnitId],
        u.[RowVersion],
        u.[CreatedAtUtc],
        u.[UpdatedAtUtc],
        v.[Name] AS [Name],
        v.[VersionNo] AS [VersionNo],
        v.[EffectiveFromUtc] AS [EffectiveFromUtc],
        v.[EffectiveToUtc] AS [EffectiveToUtc],
        v.[SourceId] AS [SourceId],
        v.[SourceVersion] AS [SourceVersion],
        v.[ChangeType] AS [ChangeType],
        p.[Code] AS [ParentCode],
        c.[Code] AS [CountryCode]
    FROM [dbo].[System_GeographyUnits] u
    INNER JOIN [dbo].[System_GeographyUnitTypes] t ON t.[Id] = u.[UnitTypeId]
    LEFT JOIN [dbo].[System_GeographyUnitVersions] v
        ON v.[Id] = (SELECT TOP 1 vv.[Id] FROM [dbo].[System_GeographyUnitVersions] vv
                     WHERE vv.[UnitId] = u.[Id] AND vv.[EffectiveToUtc] IS NULL
                     ORDER BY vv.[VersionNo] DESC)
    LEFT JOIN [dbo].[System_GeographyUnits] p ON p.[Id] = u.[ParentUnitId]
    LEFT JOIN [dbo].[System_GeographyUnits] c ON c.[Id] = u.[CountryId]
    WHERE u.[Id] = @UnitId;
END;
GO

-- 9. Đơn vị con (AC01)
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Geography_Unit_GetChildren]
    @CountryId UNIQUEIDENTIFIER = NULL,
    @ParentUnitId UNIQUEIDENTIFIER = NULL,
    @AsOfDate DATETIME2(7) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 100,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 100;
    IF @PageSize > 500 SET @PageSize = 500;
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    SELECT @TotalCount = COUNT(1)
    FROM [dbo].[System_GeographyUnits] u
    WHERE (@CountryId IS NULL OR u.[CountryId] = @CountryId)
      AND (@ParentUnitId IS NULL OR u.[ParentUnitId] = @ParentUnitId)
      AND (@AsOfDate IS NULL OR EXISTS (
            SELECT 1 FROM [dbo].[System_GeographyUnitVersions] v
            WHERE v.[UnitId] = u.[Id]
              AND v.[EffectiveFromUtc] <= @AsOfDate
              AND (v.[EffectiveToUtc] IS NULL OR v.[EffectiveToUtc] > @AsOfDate)));

    SELECT
        u.[Id],
        u.[Code],
        u.[UnitTypeId],
        t.[Code] AS [UnitTypeCode],
        t.[Name] AS [UnitTypeName],
        u.[CountryId],
        u.[ParentUnitId],
        u.[IsActive],
        u.[MergedIntoUnitId],
        u.[RowVersion],
        u.[CreatedAtUtc],
        u.[UpdatedAtUtc],
        v.[Name] AS [Name],
        v.[VersionNo] AS [VersionNo],
        v.[EffectiveFromUtc] AS [EffectiveFromUtc],
        v.[EffectiveToUtc] AS [EffectiveToUtc]
    FROM [dbo].[System_GeographyUnits] u
    INNER JOIN [dbo].[System_GeographyUnitTypes] t ON t.[Id] = u.[UnitTypeId]
    LEFT JOIN [dbo].[System_GeographyUnitVersions] v
        ON v.[Id] = (SELECT TOP 1 vv.[Id] FROM [dbo].[System_GeographyUnitVersions] vv
                     WHERE vv.[UnitId] = u.[Id]
                       AND (@AsOfDate IS NULL OR (vv.[EffectiveFromUtc] <= @AsOfDate AND (vv.[EffectiveToUtc] IS NULL OR vv.[EffectiveToUtc] > @AsOfDate)))
                     ORDER BY vv.[VersionNo] DESC)
    WHERE (@CountryId IS NULL OR u.[CountryId] = @CountryId)
      AND (@ParentUnitId IS NULL OR u.[ParentUnitId] = @ParentUnitId)
      AND (@AsOfDate IS NULL OR v.[Id] IS NOT NULL)
    ORDER BY u.[Code] ASC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- 10. Cây địa lý theo quốc gia (dùng cho UI tree)
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Geography_Unit_GetTree]
    @CountryId UNIQUEIDENTIFIER = NULL,
    @AsOfDate DATETIME2(7) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- EffectiveVersion: chọn version hiệu hành (hoặc version tại @AsOfDate) cho mỗi đơn vị.
    -- Tính trước bằng ROW_NUMBER để phần recursive của CTE không chứa TOP/OUTER JOIN/subquery
    -- (SQL Server không cho phép các thành phần này trong recursive member).
    WITH EffectiveVersion AS (
        SELECT
            vv.[UnitId],
            vv.[Name],
            vv.[VersionNo],
            ROW_NUMBER() OVER (PARTITION BY vv.[UnitId] ORDER BY vv.[VersionNo] DESC) AS [rn]
        FROM [dbo].[System_GeographyUnitVersions] vv
        WHERE @AsOfDate IS NULL
           OR (vv.[EffectiveFromUtc] <= @AsOfDate
               AND (vv.[EffectiveToUtc] IS NULL OR vv.[EffectiveToUtc] > @AsOfDate))
    ),
    UnitTree AS (
        SELECT
            u.[Id],
            u.[Code],
            u.[UnitTypeId],
            t.[Code] AS [UnitTypeCode],
            t.[Name] AS [UnitTypeName],
            u.[CountryId],
            u.[ParentUnitId],
            u.[IsActive],
            u.[MergedIntoUnitId],
            u.[RowVersion],
            u.[CreatedAtUtc],
            u.[UpdatedAtUtc],
            v.[Name] AS [Name],
            v.[VersionNo] AS [VersionNo],
            0 AS [Level]
        FROM [dbo].[System_GeographyUnits] u
        INNER JOIN [dbo].[System_GeographyUnitTypes] t ON t.[Id] = u.[UnitTypeId]
        INNER JOIN EffectiveVersion v ON v.[UnitId] = u.[Id] AND v.[rn] = 1
        WHERE (@CountryId IS NOT NULL AND u.[Id] = @CountryId)
           OR (@CountryId IS NULL AND u.[ParentUnitId] IS NULL)

        UNION ALL

        SELECT
            c.[Id],
            c.[Code],
            c.[UnitTypeId],
            t.[Code],
            t.[Name],
            c.[CountryId],
            c.[ParentUnitId],
            c.[IsActive],
            c.[MergedIntoUnitId],
            c.[RowVersion],
            c.[CreatedAtUtc],
            c.[UpdatedAtUtc],
            v.[Name],
            v.[VersionNo],
            p.[Level] + 1
        FROM [dbo].[System_GeographyUnits] c
        INNER JOIN UnitTree p ON c.[ParentUnitId] = p.[Id]
        INNER JOIN [dbo].[System_GeographyUnitTypes] t ON t.[Id] = c.[UnitTypeId]
        INNER JOIN EffectiveVersion v ON v.[UnitId] = c.[Id] AND v.[rn] = 1
    )
    SELECT
        x.[Id],
        x.[Code],
        x.[UnitTypeId],
        x.[UnitTypeCode],
        x.[UnitTypeName],
        x.[CountryId],
        x.[ParentUnitId],
        x.[IsActive],
        x.[MergedIntoUnitId],
        x.[RowVersion],
        x.[CreatedAtUtc],
        x.[UpdatedAtUtc],
        x.[Name],
        x.[VersionNo],
        x.[Level]
    FROM UnitTree x
    ORDER BY x.[Level] ASC, x.[Code] ASC;
END;
GO

-- 11. Lịch sử phiên bản của đơn vị (AC02)
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Geography_Unit_GetHistory]
    @UnitId UNIQUEIDENTIFIER,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 200 SET @PageSize = 200;
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    SELECT @TotalCount = COUNT(1)
    FROM [dbo].[System_GeographyUnitVersions] v
    WHERE v.[UnitId] = @UnitId;

    SELECT
        v.[Id],
        v.[UnitId],
        v.[VersionNo],
        v.[Name],
        v.[EffectiveFromUtc],
        v.[EffectiveToUtc],
        v.[SourceId],
        v.[SourceVersion],
        v.[ChangeType],
        v.[RowVersion],
        v.[CreatedAtUtc],
        v.[UpdatedAtUtc]
    FROM [dbo].[System_GeographyUnitVersions] v
    WHERE v.[UnitId] = @UnitId
    ORDER BY v.[VersionNo] DESC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- 12. Giải quyết tên tại thời điểm (giữ ngữ cảnh địa chỉ lịch sử)
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Geography_Unit_ResolveAsOf]
    @UnitId UNIQUEIDENTIFIER,
    @AsOfDate DATETIME2(7) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        u.[Id] AS [UnitId],
        u.[Code],
        u.[CountryId],
        u.[ParentUnitId],
        v.[Name],
        v.[VersionNo],
        v.[EffectiveFromUtc],
        v.[EffectiveToUtc],
        v.[ChangeType],
        v.[SourceId],
        v.[SourceVersion],
        CASE WHEN @AsOfDate IS NULL THEN 0
             WHEN v.[EffectiveFromUtc] <= @AsOfDate AND (v.[EffectiveToUtc] IS NULL OR v.[EffectiveToUtc] > @AsOfDate) THEN 1
             ELSE 0 END AS [IsValidAtAsOf]
    FROM [dbo].[System_GeographyUnits] u
    LEFT JOIN [dbo].[System_GeographyUnitVersions] v
        ON v.[Id] = (SELECT TOP 1 vv.[Id] FROM [dbo].[System_GeographyUnitVersions] vv
                     WHERE vv.[UnitId] = u.[Id]
                       AND (@AsOfDate IS NULL OR (vv.[EffectiveFromUtc] <= @AsOfDate AND (vv.[EffectiveToUtc] IS NULL OR vv.[EffectiveToUtc] > @AsOfDate)))
                     ORDER BY vv.[VersionNo] DESC)
    WHERE u.[Id] = @UnitId;
END;
GO

-- 13. Import batch - danh sách phân trang
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Geography_Import_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @Status NVARCHAR(30) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @SortBy NVARCHAR(50) = 'CreatedAtUtc',
    @SortOrder NVARCHAR(4) = 'DESC',
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 200 SET @PageSize = 200;
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), '');

    DECLARE @SafeSortBy NVARCHAR(50);
    SET @SafeSortBy = CASE LOWER(@SortBy)
        WHEN 'filename' THEN 'FileName'
        WHEN 'status' THEN 'Status'
        WHEN 'createdatutc' THEN 'CreatedAtUtc'
        WHEN 'committedatutc' THEN 'CommittedAtUtc'
        ELSE 'CreatedAtUtc'
    END;

    DECLARE @SafeSortOrder NVARCHAR(4);
    SET @SafeSortOrder = CASE UPPER(@SortOrder)
        WHEN 'DESC' THEN 'DESC'
        ELSE 'ASC'
    END;

    SELECT @TotalCount = COUNT(1)
    FROM [dbo].[System_GeographyImportBatches] b
    WHERE (@SearchTerm IS NULL OR b.[FileName] LIKE '%' + @SearchTerm + '%')
      AND (@Status IS NULL OR b.[Status] = @Status);

    SELECT
        b.[Id],
        b.[FileName],
        b.[ContentHash],
        b.[SourceId],
        b.[Status],
        b.[TotalRows],
        b.[CreateCount],
        b.[UpdateCount],
        b.[UnchangedCount],
        b.[ErrorCount],
        b.[CommittedAtUtc],
        b.[CreatedByUserId],
        b.[RowVersion],
        b.[CreatedAtUtc],
        b.[UpdatedAtUtc]
    FROM [dbo].[System_GeographyImportBatches] b
    WHERE (@SearchTerm IS NULL OR b.[FileName] LIKE '%' + @SearchTerm + '%')
      AND (@Status IS NULL OR b.[Status] = @Status)
    ORDER BY
        CASE WHEN @SafeSortBy = 'FileName' AND @SafeSortOrder = 'ASC' THEN b.[FileName] END ASC,
        CASE WHEN @SafeSortBy = 'FileName' AND @SafeSortOrder = 'DESC' THEN b.[FileName] END DESC,
        CASE WHEN @SafeSortBy = 'Status' AND @SafeSortOrder = 'ASC' THEN b.[Status] END ASC,
        CASE WHEN @SafeSortBy = 'Status' AND @SafeSortOrder = 'DESC' THEN b.[Status] END DESC,
        CASE WHEN @SafeSortBy = 'CommittedAtUtc' AND @SafeSortOrder = 'ASC' THEN b.[CommittedAtUtc] END ASC,
        CASE WHEN @SafeSortBy = 'CommittedAtUtc' AND @SafeSortOrder = 'DESC' THEN b.[CommittedAtUtc] END DESC,
        CASE WHEN @SafeSortBy = 'CreatedAtUtc' AND @SafeSortOrder = 'ASC' THEN b.[CreatedAtUtc] END ASC,
        CASE WHEN @SafeSortBy = 'CreatedAtUtc' AND @SafeSortOrder = 'DESC' THEN b.[CreatedAtUtc] END DESC,
        b.[CreatedAtUtc] DESC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- 14. Import batch - chi tiết (batch + các dòng + lỗi theo dòng) (AC04)
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Geography_Import_GetById]
    @BatchId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        b.[Id] AS [BatchId],
        b.[FileName],
        b.[ContentHash],
        b.[SourceId],
        b.[Status],
        b.[TotalRows],
        b.[CreateCount],
        b.[UpdateCount],
        b.[UnchangedCount],
        b.[ErrorCount],
        b.[CommittedAtUtc],
        b.[CreatedByUserId],
        b.[RowVersion],
        b.[CreatedAtUtc],
        b.[UpdatedAtUtc],
        r.[Id] AS [RowId],
        r.[RowNumber],
        r.[Action],
        r.[Code],
        r.[Name],
        r.[ParentCode],
        r.[UnitTypeCode],
        r.[CountryCode],
        r.[ErrorMessage]
    FROM [dbo].[System_GeographyImportBatches] b
    LEFT JOIN [dbo].[System_GeographyImportRows] r ON r.[BatchId] = b.[Id]
    WHERE b.[Id] = @BatchId
    ORDER BY r.[RowNumber] ASC;
END;
GO

-- =========================================================================
-- PHẦN III: SEED PERMISSIONS, FEATURE REGISTRY & ACTION MAPPINGS
-- =========================================================================

-- 1. SEED PERMISSIONS
DECLARE @GeographyPermissions TABLE (
    [Code] NVARCHAR(100),
    [Name] NVARCHAR(200),
    [Description] NVARCHAR(500),
    [Module] NVARCHAR(50)
);

INSERT INTO @GeographyPermissions VALUES
('system.geography.view', N'Xem dữ liệu địa lý phân cấp', N'Quyền tra cứu quốc gia, cấp đơn vị hành chính, cây địa lý và lịch sử hiệu lực', 'SYSTEM'),
('system.geography.manage', N'Quản trị dữ liệu địa lý phân cấp', N'Quyền tạo mới, đổi tên, sáp nhập và thay đổi trạng thái đơn vị địa lý, loại cấp và nguồn dữ liệu', 'SYSTEM'),
('system.geography.import', N'Import dữ liệu địa lý', N'Quyền preview và commit dữ liệu địa lý hàng loạt từ tệp CSV', 'SYSTEM');

MERGE [dbo].[Identity_Permissions] AS target
USING @GeographyPermissions AS src
ON target.[Code] = src.[Code]
WHEN MATCHED THEN
    UPDATE SET
        target.[Name] = src.[Name],
        target.[Description] = src.[Description],
        target.[Module] = src.[Module]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Description], [Module], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Description], src.[Module], SYSUTCDATETIME());
GO

-- 2. SEED FEATURE REGISTRY
DECLARE @SystemModuleId UNIQUEIDENTIFIER;
SELECT @SystemModuleId = [Id] FROM [dbo].[System_Modules] WHERE [Code] = 'SYSTEM';

IF @SystemModuleId IS NOT NULL
BEGIN
    DECLARE @FeatureId UNIQUEIDENTIFIER = 'F1000000-0000-0000-0000-000000000035';
    IF NOT EXISTS (SELECT 1 FROM [dbo].[System_Features] WHERE [Code] = 'system.geography')
    BEGIN
        INSERT INTO [dbo].[System_Features] (
            [Id], [ModuleId], [Code], [Name], [Description],
            [FeatureType], [RoutePath], [ApiEndpoint], [Icon], [OrderIndex],
            [SupportedActions], [Status], [IsEnabledGlobal], [OwnerTeam], [DataClassification], [CreatedAtUtc]
        ) VALUES (
            @FeatureId,
            @SystemModuleId,
            'system.geography',
            N'Địa lý & Lịch sử địa giới',
            N'Quản lý cây địa lý phân cấp (quốc gia và cấp đơn vị hành chính) kèm hiệu lực theo thời điểm và import dữ liệu hàng loạt',
            'STANDARD',
            '/admin/geography',
            '/api/v1/system/geography',
            'Globe',
            50,
            N'["view", "manage", "import"]',
            'Active',
            1,
            N'Platform Team',
            'Internal',
            SYSUTCDATETIME()
        );
    END;
END;
GO

-- 3. SEED FEATURE ACTION MAPPINGS
DECLARE @GeoActionMappings TABLE (
    [FeatureCode] NVARCHAR(100),
    [ActionCode] NVARCHAR(50),
    [ActionName] NVARCHAR(100),
    [PermissionCode] NVARCHAR(100),
    [Description] NVARCHAR(500)
);

INSERT INTO @GeoActionMappings VALUES
('system.geography', 'view', N'Xem địa lý', 'system.geography.view', N'Xem danh sách, cây, chi tiết và lịch sử địa lý'),
('system.geography', 'manage', N'Quản trị địa lý', 'system.geography.manage', N'Tạo, đổi tên, sáp nhập và thay đổi trạng thái đơn vị địa lý'),
('system.geography', 'import', N'Import địa lý', 'system.geography.import', N'Preview và commit dữ liệu địa lý từ tệp CSV');

MERGE [dbo].[System_FeatureActionPermissions] AS target
USING (
    SELECT
        m.[ActionCode],
        m.[ActionName],
        m.[PermissionCode],
        m.[Description],
        f.[Id] AS [FeatureId],
        p.[Id] AS [PermissionId]
    FROM @GeoActionMappings m
    JOIN [dbo].[System_Features] f ON f.[Code] = m.[FeatureCode]
    JOIN [dbo].[Identity_Permissions] p ON p.[Code] = m.[PermissionCode]
) AS src
ON (target.[FeatureId] = src.[FeatureId] AND target.[ActionCode] = src.[ActionCode])
WHEN MATCHED THEN
    UPDATE SET
        target.[ActionName] = src.[ActionName],
        target.[PermissionCode] = src.[PermissionCode],
        target.[PermissionId] = src.[PermissionId],
        target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([FeatureId], [ActionCode], [ActionName], [PermissionCode], [PermissionId], [Description], [IsDefault], [CreatedAtUtc])
    VALUES (src.[FeatureId], src.[ActionCode], src.[ActionName], src.[PermissionCode], src.[PermissionId], src.[Description], 1, SYSUTCDATETIME());
GO

-- 4. CẤP QUYỀN CHO NHÓM ADMINISTRATORS (theo Code, tuyệt đối không hardcode GroupId)
DECLARE @AdminGroupId UNIQUEIDENTIFIER;
SELECT @AdminGroupId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS';

IF @AdminGroupId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Code] IN ('system.geography.view', 'system.geography.manage', 'system.geography.import')
      AND NOT EXISTS (
          SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] existing
          WHERE existing.[UserGroupId] = @AdminGroupId AND existing.[PermissionId] = p.[Id]
      );
END;
GO
