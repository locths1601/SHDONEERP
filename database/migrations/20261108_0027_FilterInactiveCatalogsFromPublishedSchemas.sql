-- =========================================================================
-- Migration: 20261108_0027_FilterInactiveCatalogsFromPublishedSchemas.sql
-- Description: Lọc bỏ các trường động / cột thuộc nhóm danh mục đã Ngưng sử dụng (IsActive = 0)
--              khỏi Published Schema của Drawer, Quick Entry Grid và Repeatable Collections.
--              Đồng thời bổ sung CatalogIsActive vào DTO metadata để UI và API kiểm soát chặt chẽ.
-- Stored Procedures cập nhật:
--   - sp_System_Form_GetPublishedSchema
--   - sp_System_Form_GetGridPublishedSchema
--   - sp_System_Form_Collection_GetPublishedSchema
--   - sp_System_Form_GetDraftDetails
-- Safety: Idempotent - an toàn khi chạy lại nhiều lần.
-- =========================================================================

PRINT '--- Migration 20261108_0027: Filter Inactive Catalogs From Published Schemas ---';
GO

-- 1. sp_System_Form_GetPublishedSchema
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Form_GetPublishedSchema]
    @FormCode NVARCHAR(100),
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @FormDefId UNIQUEIDENTIFIER;
    SELECT @FormDefId = [Id] FROM [dbo].[System_FormDefinitions] WHERE [FormCode] = @FormCode;

    IF @FormDefId IS NULL
    BEGIN
        RETURN;
    END;

    DECLARE @PublishedVersionId UNIQUEIDENTIFIER;
    SELECT TOP 1 @PublishedVersionId = [Id]
    FROM [dbo].[System_FormVersions]
    WHERE [FormDefinitionId] = @FormDefId AND [State] = 'PUBLISHED'
    ORDER BY [VersionNo] DESC;

    IF @PublishedVersionId IS NULL
    BEGIN
        RETURN;
    END;

    -- Result Set 1: Version Info
    SELECT 
        v.[Id] AS [VersionId],
        v.[FormDefinitionId],
        v.[VersionNo],
        v.[State],
        v.[PublishedAtUtc],
        v.[PublishedBy],
        v.[RowVersion]
    FROM [dbo].[System_FormVersions] v
    WHERE v.[Id] = @PublishedVersionId;

    -- Result Set 2: Fields (chỉ lấy trường visible và danh mục liên kết đang Active = 1)
    SELECT 
        f.[Id] AS [FieldId],
        f.[FieldCode],
        f.[SectionKey],
        f.[Label],
        f.[ControlType],
        f.[BindingMode],
        f.[BindingKey],
        f.[CatalogId],
        c.[Code] AS [CatalogCode],
        c.[Name] AS [CatalogName],
        c.[IsActive] AS [CatalogIsActive],
        f.[Required],
        f.[ReadOnly],
        f.[Visible],
        f.[DisplayOrder],
        f.[DataClassification],
        f.[ValidationJson],
        f.[DefaultValue]
    FROM [dbo].[System_FormFields] f
    LEFT JOIN [dbo].[System_MasterDataCatalogs] c ON c.[Id] = f.[CatalogId]
    WHERE f.[FormVersionId] = @PublishedVersionId
      AND f.[Visible] = 1
      AND (f.[CatalogId] IS NULL OR c.[IsActive] = 1)
    ORDER BY f.[DisplayOrder], f.[FieldCode];

    -- Result Set 3: Drawer Placements (chỉ lấy placement của trường visible và active catalog)
    SELECT 
        p.[FieldCode],
        p.[TabKey],
        p.[SectionKey],
        p.[ColumnOrder]
    FROM [dbo].[System_FormFieldPlacements] p
    INNER JOIN [dbo].[System_FormFields] f ON f.[FieldCode] = p.[FieldCode] AND f.[FormVersionId] = p.[FormVersionId]
    LEFT JOIN [dbo].[System_MasterDataCatalogs] c ON c.[Id] = f.[CatalogId]
    WHERE p.[FormVersionId] = @PublishedVersionId
      AND p.[Surface] = 'DRAWER'
      AND f.[Visible] = 1
      AND (f.[CatalogId] IS NULL OR c.[IsActive] = 1)
    ORDER BY p.[ColumnOrder];

    -- Result Set 4: Repeatable Groups for Drawer
    SELECT 
        g.[Id] AS [GroupId],
        g.[GroupCode],
        g.[Label],
        g.[ComponentType],
        g.[BindingMode],
        g.[BindingKey],
        g.[DrawerTabKey],
        g.[DrawerSectionKey],
        g.[MaxRows],
        g.[DisplayOrder]
    FROM [dbo].[System_FormRepeatableGroups] g
    WHERE g.[FormVersionId] = @PublishedVersionId
    ORDER BY g.[DisplayOrder], g.[GroupCode];

    -- Result Set 5: Repeatable Columns (lọc bỏ các cột có Catalog đã ngưng sử dụng)
    SELECT 
        c.[Id] AS [ColumnId],
        g.[GroupCode],
        c.[ColumnCode],
        c.[Label],
        c.[ColumnType],
        c.[CatalogId],
        cat.[Code] AS [CatalogCode],
        cat.[Name] AS [CatalogName],
        cat.[IsActive] AS [CatalogIsActive],
        c.[Required],
        c.[ReadOnly],
        c.[DisplayOrder],
        c.[Width]
    FROM [dbo].[System_FormRepeatableColumns] c
    JOIN [dbo].[System_FormRepeatableGroups] g ON g.[Id] = c.[GroupId]
    LEFT JOIN [dbo].[System_MasterDataCatalogs] cat ON cat.[Id] = c.[CatalogId]
    WHERE g.[FormVersionId] = @PublishedVersionId
      AND (c.[CatalogId] IS NULL OR cat.[IsActive] = 1)
    ORDER BY g.[GroupCode], c.[DisplayOrder], c.[ColumnCode];
END;
GO

-- 2. sp_System_Form_GetGridPublishedSchema (Dùng cho Runtime Quick Entry DataGrid)
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Form_GetGridPublishedSchema]
    @FormCode NVARCHAR(100),
    @GridKey NVARCHAR(100),
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @FormDefId UNIQUEIDENTIFIER;
    SELECT @FormDefId = [Id] FROM [dbo].[System_FormDefinitions] WHERE [FormCode] = @FormCode;

    IF @FormDefId IS NULL
    BEGIN
        RETURN;
    END;

    DECLARE @PublishedVersionId UNIQUEIDENTIFIER;
    SELECT TOP 1 @PublishedVersionId = [Id]
    FROM [dbo].[System_FormVersions]
    WHERE [FormDefinitionId] = @FormDefId AND [State] = 'PUBLISHED'
    ORDER BY [VersionNo] DESC;

    IF @PublishedVersionId IS NULL
    BEGIN
        RETURN;
    END;

    -- Result Set 1: Version header
    SELECT 
        v.[Id] AS [VersionId],
        v.[VersionNo],
        v.[State],
        v.[PublishedAtUtc],
        @GridKey AS [GridKey]
    FROM [dbo].[System_FormVersions] v
    WHERE v.[Id] = @PublishedVersionId;

    -- Result Set 2: Grid Columns sinh từ placements Surface = 'QUICK_ENTRY_GRID' (chỉ lấy Catalog đang Active)
    SELECT 
        f.[FieldCode],
        f.[Label],
        f.[ControlType] AS [DataType],
        f.[BindingMode],
        f.[BindingKey],
        f.[CatalogId],
        c.[Code] AS [CatalogCode],
        c.[Name] AS [CatalogName],
        c.[IsActive] AS [CatalogIsActive],
        f.[Required],
        CASE WHEN f.[ReadOnly] = 1 OR p.[GridEditable] = 0 THEN 1 ELSE 0 END AS [ReadOnly],
        p.[ColumnOrder],
        p.[DefaultVisible],
        p.[GridEditable] AS [Editable],
        p.[Width]
    FROM [dbo].[System_FormFieldPlacements] p
    JOIN [dbo].[System_FormFields] f ON f.[FormVersionId] = p.[FormVersionId] AND f.[FieldCode] = p.[FieldCode]
    LEFT JOIN [dbo].[System_MasterDataCatalogs] c ON c.[Id] = f.[CatalogId]
    WHERE p.[FormVersionId] = @PublishedVersionId
      AND p.[Surface] = 'QUICK_ENTRY_GRID'
      AND (p.[GridKey] = @GridKey OR p.[GridKey] IS NULL)
      AND f.[Visible] = 1
      AND (f.[CatalogId] IS NULL OR c.[IsActive] = 1)
    ORDER BY p.[ColumnOrder], f.[FieldCode];

    -- Result Set 3: Repeatable Groups mapped to this Grid as Summary Columns
    SELECT 
        g.[GroupCode],
        g.[Label],
        g.[BindingMode],
        g.[BindingKey],
        g.[QuickEntryMode],
        ISNULL(g.[QuickEntrySummaryLabel], g.[Label]) AS [SummaryLabel],
        g.[DisplayOrder]
    FROM [dbo].[System_FormRepeatableGroups] g
    WHERE g.[FormVersionId] = @PublishedVersionId
      AND g.[QuickEntryGridKey] = @GridKey
      AND g.[QuickEntryMode] <> 'NONE'
    ORDER BY g.[DisplayOrder], g.[GroupCode];
END;
GO

-- 3. sp_System_Form_Collection_GetPublishedSchema
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Form_Collection_GetPublishedSchema]
    @FormCode NVARCHAR(100),
    @GroupCode NVARCHAR(100),
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @FormDefId UNIQUEIDENTIFIER;
    SELECT @FormDefId = [Id] FROM [dbo].[System_FormDefinitions] WHERE [FormCode] = @FormCode;

    IF @FormDefId IS NULL RETURN;

    DECLARE @PublishedVersionId UNIQUEIDENTIFIER;
    SELECT TOP 1 @PublishedVersionId = [Id]
    FROM [dbo].[System_FormVersions]
    WHERE [FormDefinitionId] = @FormDefId AND [State] = 'PUBLISHED'
    ORDER BY [VersionNo] DESC;

    IF @PublishedVersionId IS NULL RETURN;

    -- Group header
    SELECT 
        g.[Id] AS [GroupId],
        g.[GroupCode],
        g.[Label],
        g.[ComponentType],
        g.[BindingMode],
        g.[BindingKey],
        g.[DrawerTabKey],
        g.[DrawerSectionKey],
        g.[QuickEntryGridKey],
        g.[QuickEntryMode],
        g.[QuickEntrySummaryLabel],
        g.[MaxRows],
        g.[DisplayOrder]
    FROM [dbo].[System_FormRepeatableGroups] g
    WHERE g.[FormVersionId] = @PublishedVersionId
      AND g.[GroupCode] = @GroupCode;

    -- Group Columns (lọc bỏ các catalog đã ngưng sử dụng)
    SELECT 
        c.[Id] AS [ColumnId],
        c.[ColumnCode],
        c.[Label],
        c.[ColumnType],
        c.[CatalogId],
        cat.[Code] AS [CatalogCode],
        cat.[Name] AS [CatalogName],
        cat.[IsActive] AS [CatalogIsActive],
        c.[Required],
        c.[ReadOnly],
        c.[DisplayOrder],
        c.[Width]
    FROM [dbo].[System_FormRepeatableColumns] c
    JOIN [dbo].[System_FormRepeatableGroups] g ON g.[Id] = c.[GroupId]
    LEFT JOIN [dbo].[System_MasterDataCatalogs] cat ON cat.[Id] = c.[CatalogId]
    WHERE g.[FormVersionId] = @PublishedVersionId
      AND g.[GroupCode] = @GroupCode
      AND (c.[CatalogId] IS NULL OR cat.[IsActive] = 1)
    ORDER BY c.[DisplayOrder], c.[ColumnCode];
END;
GO

-- 4. sp_System_Form_GetDraftDetails (Hiển thị CatalogIsActive để Form Configurator nhận diện)
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Form_GetDraftDetails]
    @FormCode NVARCHAR(100),
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @FormDefId UNIQUEIDENTIFIER;
    SELECT @FormDefId = [Id] FROM [dbo].[System_FormDefinitions] WHERE [FormCode] = @FormCode;

    IF @FormDefId IS NULL
    BEGIN
        RETURN;
    END;

    DECLARE @DraftVersionId UNIQUEIDENTIFIER;
    SELECT TOP 1 @DraftVersionId = [Id]
    FROM [dbo].[System_FormVersions]
    WHERE [FormDefinitionId] = @FormDefId AND [State] = 'DRAFT'
    ORDER BY [VersionNo] DESC;

    -- Nếu chưa có Draft, fallback sang Published để xem/clone
    IF @DraftVersionId IS NULL
    BEGIN
        SELECT TOP 1 @DraftVersionId = [Id]
        FROM [dbo].[System_FormVersions]
        WHERE [FormDefinitionId] = @FormDefId AND [State] = 'PUBLISHED'
        ORDER BY [VersionNo] DESC;
    END;

    -- Result Set 1: Version header
    SELECT 
        v.[Id] AS [VersionId],
        v.[FormDefinitionId],
        v.[VersionNo],
        v.[State],
        v.[PublishedAtUtc],
        v.[PublishedBy],
        v.[RowVersion],
        v.[CreatedAtUtc]
    FROM [dbo].[System_FormVersions] v
    WHERE v.[Id] = @DraftVersionId;

    -- Result Set 2: Fields
    SELECT 
        f.[Id] AS [FieldId],
        f.[FieldCode],
        f.[SectionKey],
        f.[Label],
        f.[ControlType],
        f.[BindingMode],
        f.[BindingKey],
        f.[CatalogId],
        c.[Code] AS [CatalogCode],
        c.[Name] AS [CatalogName],
        c.[IsActive] AS [CatalogIsActive],
        f.[Required],
        f.[ReadOnly],
        f.[Visible],
        f.[DisplayOrder],
        f.[DataClassification],
        f.[ValidationJson],
        f.[DefaultValue]
    FROM [dbo].[System_FormFields] f
    LEFT JOIN [dbo].[System_MasterDataCatalogs] c ON c.[Id] = f.[CatalogId]
    WHERE f.[FormVersionId] = @DraftVersionId
    ORDER BY f.[DisplayOrder], f.[FieldCode];

    -- Result Set 3: Placements
    SELECT 
        p.[Id] AS [PlacementId],
        p.[FieldCode],
        p.[Surface],
        p.[GridKey],
        p.[TabKey],
        p.[SectionKey],
        p.[ColumnOrder],
        p.[DefaultVisible],
        p.[GridEditable],
        p.[Width]
    FROM [dbo].[System_FormFieldPlacements] p
    WHERE p.[FormVersionId] = @DraftVersionId
    ORDER BY p.[ColumnOrder], p.[FieldCode];

    -- Result Set 4: Repeatable Groups
    SELECT 
        g.[Id] AS [GroupId],
        g.[GroupCode],
        g.[Label],
        g.[ComponentType],
        g.[BindingMode],
        g.[BindingKey],
        g.[DrawerTabKey],
        g.[DrawerSectionKey],
        g.[QuickEntryGridKey],
        g.[QuickEntryMode],
        g.[QuickEntrySummaryLabel],
        g.[MaxRows],
        g.[DisplayOrder]
    FROM [dbo].[System_FormRepeatableGroups] g
    WHERE g.[FormVersionId] = @DraftVersionId
    ORDER BY g.[DisplayOrder], g.[GroupCode];

    -- Result Set 5: Repeatable Columns
    SELECT 
        c.[Id] AS [ColumnId],
        g.[GroupCode],
        c.[ColumnCode],
        c.[Label],
        c.[ColumnType],
        c.[CatalogId],
        cat.[Code] AS [CatalogCode],
        cat.[Name] AS [CatalogName],
        cat.[IsActive] AS [CatalogIsActive],
        c.[Required],
        c.[ReadOnly],
        c.[DisplayOrder],
        c.[Width]
    FROM [dbo].[System_FormRepeatableColumns] c
    JOIN [dbo].[System_FormRepeatableGroups] g ON g.[Id] = c.[GroupId]
    LEFT JOIN [dbo].[System_MasterDataCatalogs] cat ON cat.[Id] = c.[CatalogId]
    WHERE g.[FormVersionId] = @DraftVersionId
    ORDER BY g.[GroupCode], c.[DisplayOrder], c.[ColumnCode];
END;
GO

PRINT '--- Hoàn tất Migration 20261108_0027: Filter Inactive Catalogs From Published Schemas ---';
GO
