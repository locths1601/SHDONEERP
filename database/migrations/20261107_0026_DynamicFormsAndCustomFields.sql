-- =========================================================================
-- Migration: 20261107_0026_DynamicFormsAndCustomFields.sql
-- Description: SYS-FORM-01 + SYS-FORM-02 + SYS-FORM-03 Dynamic Form, Custom Fields,
--              Repeatable Grid & Student Quick Entry Integration
--   1. Schema DDL:
--      - System_FormDefinitions: Định nghĩa biểu mẫu theo màn hình / Feature
--      - System_FormSections: Định nghĩa các tab / section / slot cấu hình
--      - System_FormVersions: Phiên bản cấu hình (Draft, Published, Archived)
--      - System_FormFields: Metadata trường thuộc phiên bản
--      - System_FormFieldPlacements: Vị trí hiển thị theo surface (Drawer, Quick Entry Grid)
--      - System_FormFieldValues: Lưu trữ giá trị generic/typed cho custom fields
--      - System_FormFieldSelectedItems: Giá trị nhiều lựa chọn (MULTISELECT)
--      - System_FormRepeatableGroups: Nhóm lặp nhiều dòng (Repeatable Grid)
--      - System_FormRepeatableColumns: Metadata cột của nhóm lặp
--      - System_FormCollectionRows: Generic row storage cho CUSTOM_COLLECTION
--      - System_FormCollectionCellValues: Generic cell value storage cho CUSTOM_COLLECTION
--   2. Reference Data & Catalogs:
--      - Seed Catalog STUDENT_LEAD_SOURCE + Items (FACEBOOK, TIKTOK, WEBSITE, REFERRAL, ZALO)
--   3. Features & Permissions:
--      - Feature system.forms
--      - Permissions: system.form.view, system.form.manage, system.form.publish
--      - Gán quyền cho nhóm ADMINISTRATORS
--   4. Seed Data:
--      - FormDefinition: STUDENT_PROFILE
--      - Sections: GENERAL, GENERAL_EXTRA, STAFF_IN_CHARGE, EDUCATION, ACADEMIC_RESULTS, ADDRESS_CONTACT, FAMILY_FINANCE
--      - Version 1 (PUBLISHED):
--          + Repeatable Group ACADEMIC_RESULTS (BUSINESS_COLLECTION -> student.academicResults)
--          + Dynamic Field student_lead_source (SELECT -> STUDENT_LEAD_SOURCE, Placements: DRAWER + QUICK_ENTRY_GRID)
--   5. Stored Procedures:
--      - sp_System_Form_GetConfigurableScreens
--      - sp_System_Form_GetDefinitionByCode
--      - sp_System_Form_GetDraftDetails
--      - sp_System_Form_GetPublishedSchema
--      - sp_System_Form_GetGridPublishedSchema
--      - sp_System_Form_FieldValue_GetByRecord
--      - sp_System_Form_FieldValue_GetByRecords
--      - sp_System_Form_Collection_GetPublishedSchema
--      - sp_System_Form_CustomCollection_GetRowsByTarget
--      - sp_System_Form_Collection_GetSummariesByRecords
--
-- Safety: Idempotent - an toàn khi chạy lại nhiều lần.
-- =========================================================================

PRINT '--- Migration 20261107_0026: Dynamic Forms, Custom Fields & Repeatable Groups ---';
GO

-- =========================================================================
-- PHẦN I: TẠO BẢNG QUẢN LÝ BIỂU MẪU ĐỘNG & GIÁ TRỊ TÙY CHỈNH
-- =========================================================================

-- 1. System_FormDefinitions
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_FormDefinitions' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_FormDefinitions] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_FormDefinitions_Id DEFAULT NEWSEQUENTIALID(),
        [FeatureId] UNIQUEIDENTIFIER NOT NULL,
        [FormCode] NVARCHAR(100) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [TargetType] NVARCHAR(100) NOT NULL,
        [Status] NVARCHAR(50) NOT NULL CONSTRAINT DF_System_FormDefinitions_Status DEFAULT 'ACTIVE',
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_FormDefinitions_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_System_FormDefinitions] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_System_FormDefinitions_Feature] FOREIGN KEY ([FeatureId]) REFERENCES [dbo].[System_Features] ([Id]),
        CONSTRAINT [UQ_System_FormDefinitions_FormCode] UNIQUE NONCLUSTERED ([FormCode])
    );
END;
GO

-- 2. System_FormSections
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_FormSections' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_FormSections] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_FormSections_Id DEFAULT NEWSEQUENTIALID(),
        [FormDefinitionId] UNIQUEIDENTIFIER NOT NULL,
        [SectionKey] NVARCHAR(100) NOT NULL,
        [TabKey] NVARCHAR(100) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [DisplayOrder] INT NOT NULL CONSTRAINT DF_System_FormSections_DisplayOrder DEFAULT 0,
        [IsConfigurable] BIT NOT NULL CONSTRAINT DF_System_FormSections_IsConfigurable DEFAULT 1,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_FormSections_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_System_FormSections] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_System_FormSections_FormDefinition] FOREIGN KEY ([FormDefinitionId]) REFERENCES [dbo].[System_FormDefinitions] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [UQ_System_FormSections_Form_Section] UNIQUE NONCLUSTERED ([FormDefinitionId], [SectionKey])
    );
END;
GO

-- 3. System_FormVersions
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_FormVersions' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_FormVersions] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_FormVersions_Id DEFAULT NEWSEQUENTIALID(),
        [FormDefinitionId] UNIQUEIDENTIFIER NOT NULL,
        [VersionNo] INT NOT NULL,
        [State] NVARCHAR(50) NOT NULL CONSTRAINT DF_System_FormVersions_State DEFAULT 'DRAFT', -- DRAFT, PUBLISHED, ARCHIVED
        [PublishedAtUtc] DATETIME2(7) NULL,
        [PublishedBy] NVARCHAR(100) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_FormVersions_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_System_FormVersions] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_System_FormVersions_FormDefinition] FOREIGN KEY ([FormDefinitionId]) REFERENCES [dbo].[System_FormDefinitions] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [UQ_System_FormVersions_Form_Version] UNIQUE NONCLUSTERED ([FormDefinitionId], [VersionNo])
    );
END;
GO

-- 4. System_FormFields
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_FormFields' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_FormFields] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_FormFields_Id DEFAULT NEWSEQUENTIALID(),
        [FormVersionId] UNIQUEIDENTIFIER NOT NULL,
        [FieldCode] NVARCHAR(100) NOT NULL,
        [SectionKey] NVARCHAR(100) NOT NULL,
        [Label] NVARCHAR(200) NOT NULL,
        [ControlType] NVARCHAR(50) NOT NULL, -- TEXT, TEXTAREA, NUMBER, DATE, BOOLEAN, SELECT, RADIO, MULTISELECT
        [BindingMode] NVARCHAR(50) NOT NULL CONSTRAINT DF_System_FormFields_BindingMode DEFAULT 'DYNAMIC_VALUE', -- DYNAMIC_VALUE, EXISTING_FIELD
        [BindingKey] NVARCHAR(150) NULL,
        [CatalogId] UNIQUEIDENTIFIER NULL,
        [Required] BIT NOT NULL CONSTRAINT DF_System_FormFields_Required DEFAULT 0,
        [ReadOnly] BIT NOT NULL CONSTRAINT DF_System_FormFields_ReadOnly DEFAULT 0,
        [Visible] BIT NOT NULL CONSTRAINT DF_System_FormFields_Visible DEFAULT 1,
        [DisplayOrder] INT NOT NULL CONSTRAINT DF_System_FormFields_DisplayOrder DEFAULT 0,
        [DataClassification] NVARCHAR(50) NOT NULL CONSTRAINT DF_System_FormFields_Classification DEFAULT 'INTERNAL',
        [ValidationJson] NVARCHAR(MAX) NULL,
        [DefaultValue] NVARCHAR(500) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_FormFields_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_System_FormFields] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_System_FormFields_FormVersion] FOREIGN KEY ([FormVersionId]) REFERENCES [dbo].[System_FormVersions] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_System_FormFields_Catalog] FOREIGN KEY ([CatalogId]) REFERENCES [dbo].[System_MasterDataCatalogs] ([Id]),
        CONSTRAINT [UQ_System_FormFields_Version_FieldCode] UNIQUE NONCLUSTERED ([FormVersionId], [FieldCode])
    );
END;
GO

-- 5. System_FormFieldPlacements
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_FormFieldPlacements' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_FormFieldPlacements] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_FormFieldPlacements_Id DEFAULT NEWSEQUENTIALID(),
        [FormVersionId] UNIQUEIDENTIFIER NOT NULL,
        [FieldCode] NVARCHAR(100) NOT NULL,
        [Surface] NVARCHAR(50) NOT NULL, -- DRAWER, QUICK_ENTRY_GRID
        [GridKey] NVARCHAR(100) NULL, -- STUDENT_QUICK_ENTRY
        [TabKey] NVARCHAR(100) NULL,
        [SectionKey] NVARCHAR(100) NULL,
        [ColumnOrder] INT NOT NULL CONSTRAINT DF_System_FormFieldPlacements_ColumnOrder DEFAULT 0,
        [DefaultVisible] BIT NOT NULL CONSTRAINT DF_System_FormFieldPlacements_DefaultVisible DEFAULT 1,
        [GridEditable] BIT NOT NULL CONSTRAINT DF_System_FormFieldPlacements_GridEditable DEFAULT 1,
        [Width] INT NOT NULL CONSTRAINT DF_System_FormFieldPlacements_Width DEFAULT 150,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_FormFieldPlacements_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_System_FormFieldPlacements] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_System_FormFieldPlacements_FormVersion] FOREIGN KEY ([FormVersionId]) REFERENCES [dbo].[System_FormVersions] ([Id]) ON DELETE CASCADE
    );

    CREATE UNIQUE NONCLUSTERED INDEX [UQ_System_FormFieldPlacements_Scope]
    ON [dbo].[System_FormFieldPlacements] ([FormVersionId], [FieldCode], [Surface], [GridKey]);
END;
GO

-- 6. System_FormFieldValues (Lưu giá trị cho DYNAMIC_VALUE)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_FormFieldValues' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_FormFieldValues] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_FormFieldValues_Id DEFAULT NEWSEQUENTIALID(),
        [FormTargetType] NVARCHAR(100) NOT NULL, -- STUDENT_PROFILE
        [RecordId] UNIQUEIDENTIFIER NOT NULL, -- PartyId của học viên
        [FieldCode] NVARCHAR(100) NOT NULL,
        [ScopeContext] NVARCHAR(100) NULL,
        [StringValue] NVARCHAR(MAX) NULL,
        [DecimalValue] DECIMAL(18,4) NULL,
        [DateValue] DATE NULL,
        [BoolValue] BIT NULL,
        [SelectedItemId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_FormFieldValues_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_System_FormFieldValues] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_System_FormFieldValues_Item] FOREIGN KEY ([SelectedItemId]) REFERENCES [dbo].[System_MasterDataItems] ([Id]),
        CONSTRAINT [UQ_System_FormFieldValues_Target_Record_Field] UNIQUE NONCLUSTERED ([FormTargetType], [RecordId], [FieldCode])
    );

    CREATE NONCLUSTERED INDEX [IX_System_FormFieldValues_Record]
    ON [dbo].[System_FormFieldValues] ([FormTargetType], [RecordId])
    INCLUDE ([FieldCode], [SelectedItemId], [StringValue], [DecimalValue], [DateValue], [BoolValue]);
END;
GO

-- 7. System_FormFieldSelectedItems (Cho MULTISELECT)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_FormFieldSelectedItems' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_FormFieldSelectedItems] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_FormFieldSelectedItems_Id DEFAULT NEWSEQUENTIALID(),
        [FieldValueId] UNIQUEIDENTIFIER NOT NULL,
        [ItemId] UNIQUEIDENTIFIER NOT NULL,
        [DisplayOrder] INT NOT NULL CONSTRAINT DF_System_FormFieldSelectedItems_DisplayOrder DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_FormFieldSelectedItems_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_System_FormFieldSelectedItems] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_System_FormFieldSelectedItems_Value] FOREIGN KEY ([FieldValueId]) REFERENCES [dbo].[System_FormFieldValues] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_System_FormFieldSelectedItems_Item] FOREIGN KEY ([ItemId]) REFERENCES [dbo].[System_MasterDataItems] ([Id]),
        CONSTRAINT [UQ_System_FormFieldSelectedItems] UNIQUE NONCLUSTERED ([FieldValueId], [ItemId])
    );
END;
GO

-- 8. System_FormRepeatableGroups (Nhóm lặp nhiều dòng)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_FormRepeatableGroups' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_FormRepeatableGroups] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_FormRepeatableGroups_Id DEFAULT NEWSEQUENTIALID(),
        [FormVersionId] UNIQUEIDENTIFIER NOT NULL,
        [GroupCode] NVARCHAR(100) NOT NULL,
        [Label] NVARCHAR(200) NOT NULL,
        [ComponentType] NVARCHAR(50) NOT NULL CONSTRAINT DF_System_FormRepeatableGroups_CompType DEFAULT 'REPEATABLE_GRID',
        [BindingMode] NVARCHAR(50) NOT NULL, -- BUSINESS_COLLECTION, CUSTOM_COLLECTION
        [BindingKey] NVARCHAR(150) NULL, -- e.g. student.academicResults
        [DrawerTabKey] NVARCHAR(100) NOT NULL,
        [DrawerSectionKey] NVARCHAR(100) NOT NULL,
        [QuickEntryGridKey] NVARCHAR(100) NULL,
        [QuickEntryMode] NVARCHAR(50) NOT NULL CONSTRAINT DF_System_FormRepeatableGroups_QEMode DEFAULT 'SUMMARY_EDITOR',
        [QuickEntrySummaryLabel] NVARCHAR(100) NULL,
        [MaxRows] INT NOT NULL CONSTRAINT DF_System_FormRepeatableGroups_MaxRows DEFAULT 50,
        [DisplayOrder] INT NOT NULL CONSTRAINT DF_System_FormRepeatableGroups_DisplayOrder DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_FormRepeatableGroups_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_System_FormRepeatableGroups] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_System_FormRepeatableGroups_FormVersion] FOREIGN KEY ([FormVersionId]) REFERENCES [dbo].[System_FormVersions] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [UQ_System_FormRepeatableGroups_Version_Code] UNIQUE NONCLUSTERED ([FormVersionId], [GroupCode])
    );
END;
GO

-- 9. System_FormRepeatableColumns (Cột của nhóm lặp)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_FormRepeatableColumns' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_FormRepeatableColumns] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_FormRepeatableColumns_Id DEFAULT NEWSEQUENTIALID(),
        [GroupId] UNIQUEIDENTIFIER NOT NULL,
        [ColumnCode] NVARCHAR(100) NOT NULL,
        [Label] NVARCHAR(200) NOT NULL,
        [ColumnType] NVARCHAR(50) NOT NULL, -- TEXT, NUMBER, DATE, BOOLEAN, SELECT
        [CatalogId] UNIQUEIDENTIFIER NULL,
        [Required] BIT NOT NULL CONSTRAINT DF_System_FormRepeatableColumns_Required DEFAULT 0,
        [ReadOnly] BIT NOT NULL CONSTRAINT DF_System_FormRepeatableColumns_ReadOnly DEFAULT 0,
        [DisplayOrder] INT NOT NULL CONSTRAINT DF_System_FormRepeatableColumns_DisplayOrder DEFAULT 0,
        [Width] INT NOT NULL CONSTRAINT DF_System_FormRepeatableColumns_Width DEFAULT 150,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_FormRepeatableColumns_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_System_FormRepeatableColumns] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_System_FormRepeatableColumns_Group] FOREIGN KEY ([GroupId]) REFERENCES [dbo].[System_FormRepeatableGroups] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_System_FormRepeatableColumns_Catalog] FOREIGN KEY ([CatalogId]) REFERENCES [dbo].[System_MasterDataCatalogs] ([Id]),
        CONSTRAINT [UQ_System_FormRepeatableColumns_Group_Code] UNIQUE NONCLUSTERED ([GroupId], [ColumnCode])
    );
END;
GO

-- 10. System_FormCollectionRows (Generic storage cho CUSTOM_COLLECTION)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_FormCollectionRows' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_FormCollectionRows] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_FormCollectionRows_Id DEFAULT NEWSEQUENTIALID(),
        [FormTargetType] NVARCHAR(100) NOT NULL,
        [RecordId] UNIQUEIDENTIFIER NOT NULL,
        [GroupCode] NVARCHAR(100) NOT NULL,
        [RowOrder] INT NOT NULL CONSTRAINT DF_System_FormCollectionRows_RowOrder DEFAULT 0,
        [IsActive] BIT NOT NULL CONSTRAINT DF_System_FormCollectionRows_IsActive DEFAULT 1,
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_FormCollectionRows_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_System_FormCollectionRows] PRIMARY KEY CLUSTERED ([Id] ASC)
    );

    CREATE NONCLUSTERED INDEX [IX_System_FormCollectionRows_Target_Record_Group]
    ON [dbo].[System_FormCollectionRows] ([FormTargetType], [RecordId], [GroupCode], [IsActive])
    INCLUDE ([RowOrder]);
END;
GO

-- 11. System_FormCollectionCellValues (Generic cell values cho CUSTOM_COLLECTION)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'System_FormCollectionCellValues' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[System_FormCollectionCellValues] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_System_FormCollectionCellValues_Id DEFAULT NEWSEQUENTIALID(),
        [RowId] UNIQUEIDENTIFIER NOT NULL,
        [ColumnCode] NVARCHAR(100) NOT NULL,
        [StringValue] NVARCHAR(MAX) NULL,
        [DecimalValue] DECIMAL(18,4) NULL,
        [DateValue] DATE NULL,
        [BoolValue] BIT NULL,
        [SelectedItemId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_System_FormCollectionCellValues_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_System_FormCollectionCellValues] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_System_FormCollectionCellValues_Row] FOREIGN KEY ([RowId]) REFERENCES [dbo].[System_FormCollectionRows] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_System_FormCollectionCellValues_Item] FOREIGN KEY ([SelectedItemId]) REFERENCES [dbo].[System_MasterDataItems] ([Id]),
        CONSTRAINT [UQ_System_FormCollectionCellValues_Row_Column] UNIQUE NONCLUSTERED ([RowId], [ColumnCode])
    );

    CREATE NONCLUSTERED INDEX [IX_System_FormCollectionCellValues_Row]
    ON [dbo].[System_FormCollectionCellValues] ([RowId])
    INCLUDE ([ColumnCode], [SelectedItemId], [StringValue], [DecimalValue], [DateValue], [BoolValue]);
END;
GO

-- =========================================================================
-- PHẦN II: SEED REFERENCE DATA CATALOG STUDENT_LEAD_SOURCE
-- =========================================================================
DECLARE @CatalogLeadSourceId UNIQUEIDENTIFIER = 'D4B8E1A0-7C32-4E5F-8A91-5B2C3D4E5F60';
IF NOT EXISTS (SELECT 1 FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'STUDENT_LEAD_SOURCE')
BEGIN
    INSERT INTO [dbo].[System_MasterDataCatalogs] (
        [Id], [Code], [Name], [Description], [OwnerModule], [ScopePolicy], [IsSystem], [IsActive], [CreatedAtUtc]
    ) VALUES (
        @CatalogLeadSourceId,
        'STUDENT_LEAD_SOURCE',
        N'Nguồn biết đến SHD',
        N'Kênh truyền thông, quảng cáo hoặc giới thiệu học viên tiếp cận SHD',
        'STUDENT',
        'GLOBAL',
        0,
        1,
        SYSUTCDATETIME()
    );
END
ELSE
BEGIN
    SELECT @CatalogLeadSourceId = [Id] FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'STUDENT_LEAD_SOURCE';
END;

-- Seed Items cho STUDENT_LEAD_SOURCE
DECLARE @LeadSourceItems TABLE (
    [Id] UNIQUEIDENTIFIER,
    [Code] NVARCHAR(50),
    [Name] NVARCHAR(200),
    [DisplayOrder] INT
);

INSERT INTO @LeadSourceItems VALUES
('D4B8E1A0-7C32-4E5F-8A91-5B2C3D4E5F61', 'FACEBOOK', N'Facebook', 1),
('D4B8E1A0-7C32-4E5F-8A91-5B2C3D4E5F62', 'TIKTOK', N'TikTok', 2),
('D4B8E1A0-7C32-4E5F-8A91-5B2C3D4E5F63', 'WEBSITE', N'Website công ty', 3),
('D4B8E1A0-7C32-4E5F-8A91-5B2C3D4E5F64', 'REFERRAL', N'Người quen giới thiệu', 4),
('D4B8E1A0-7C32-4E5F-8A91-5B2C3D4E5F65', 'ZALO', N'Zalo OA / Tin nhắn', 5);

MERGE [dbo].[System_MasterDataItems] AS target
USING @LeadSourceItems AS src
ON (target.[CatalogId] = @CatalogLeadSourceId AND target.[Code] = src.[Code])
WHEN MATCHED THEN
    UPDATE SET target.[Name] = src.[Name], target.[DisplayOrder] = src.[DisplayOrder], target.[IsActive] = 1
WHEN NOT MATCHED THEN
    INSERT ([Id], [CatalogId], [Code], [Name], [DisplayOrder], [IsActive], [CreatedAtUtc])
    VALUES (src.[Id], @CatalogLeadSourceId, src.[Code], src.[Name], src.[DisplayOrder], 1, SYSUTCDATETIME());
GO

-- =========================================================================
-- PHẦN III: SEED PERMISSIONS, FEATURES & GÁN QUYỀN ADMINISTRATORS
-- =========================================================================

-- 1. Permissions
DECLARE @FormPermissions TABLE (
    [Code] NVARCHAR(100),
    [Name] NVARCHAR(200),
    [Description] NVARCHAR(500)
);

INSERT INTO @FormPermissions VALUES
('system.form.view', N'Xem cấu hình biểu mẫu động', N'Cho phép xem cấu hình, màn hình đăng ký và lược đồ biểu mẫu động'),
('system.form.manage', N'Quản lý cấu hình biểu mẫu động', N'Cho phép tạo, sửa dự thảo (Draft) cấu hình trường và nhóm lặp'),
('system.form.publish', N'Xuất bản cấu hình biểu mẫu động', N'Cho phép xuất bản (Publish) hoặc hoàn nguyên (Rollback) phiên bản biểu mẫu');

MERGE [dbo].[Identity_Permissions] AS target
USING @FormPermissions AS src
ON (target.[Code] = src.[Code])
WHEN MATCHED THEN
    UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Code], [Name], [Description], [Module], [CreatedAtUtc])
    VALUES (src.[Code], src.[Name], src.[Description], 'SYSTEM', SYSUTCDATETIME());
GO

-- 2. Gán quyền cho nhóm ADMINISTRATORS
DECLARE @AdminGroupId UNIQUEIDENTIFIER;
SELECT @AdminGroupId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS';

IF @AdminGroupId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Code] IN ('system.form.view', 'system.form.manage', 'system.form.publish')
      AND NOT EXISTS (
          SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
          WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]
      );
END;
GO

-- 3. Feature system.forms
DECLARE @SystemModuleId UNIQUEIDENTIFIER;
SELECT @SystemModuleId = [Id] FROM [dbo].[System_Modules] WHERE [Code] = 'SYSTEM';

IF @SystemModuleId IS NOT NULL
BEGIN
    DECLARE @FormsFeatureId UNIQUEIDENTIFIER = 'F1000000-0000-0000-0000-000000000040';
    MERGE [dbo].[System_Features] AS target
    USING (
        SELECT
            @FormsFeatureId AS [Id],
            @SystemModuleId AS [ModuleId],
            'system.forms' AS [Code],
            N'Cấu hình biểu mẫu & Trường động' AS [Name],
            N'Đăng ký màn hình, cấu hình trường danh mục, trường tùy chỉnh và nhóm lặp (Drawer / DataGrid)' AS [Description],
            'Screen' AS [FeatureType],
            '/admin/forms' AS [RoutePath],
            '/api/v1/system/forms' AS [ApiEndpoint],
            'SystemFormsPage' AS [ComponentKey],
            'FileCode' AS [Icon],
            6 AS [OrderIndex],
            '["view", "manage", "publish"]' AS [SupportedActions],
            'Active' AS [Status],
            'Core Platform Team' AS [OwnerTeam],
            'Internal' AS [DataClassification],
            1 AS [IsEnabledGlobal]
    ) AS src
    ON (target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description], target.[RoutePath] = src.[RoutePath]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey], [Icon], [OrderIndex], [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
        VALUES (src.[Id], src.[ModuleId], src.[Code], src.[Name], src.[Description], src.[FeatureType], src.[RoutePath], src.[ApiEndpoint], src.[ComponentKey], src.[Icon], src.[OrderIndex], src.[SupportedActions], src.[Status], src.[OwnerTeam], src.[DataClassification], src.[IsEnabledGlobal], SYSUTCDATETIME());
END;
GO

-- =========================================================================
-- PHẦN IV: SEED CẤU HÌNH BIỂU MẪU BAN ĐẦU CHO STUDENT_PROFILE
-- =========================================================================

DECLARE @StudentFeatureId UNIQUEIDENTIFIER;
SELECT @StudentFeatureId = [Id] FROM [dbo].[System_Features] WHERE [Code] = 'student.directory';

IF @StudentFeatureId IS NOT NULL
BEGIN
    DECLARE @FormDefId UNIQUEIDENTIFIER = 'E1000000-0000-0000-0000-000000000001';
    
    -- 1. FormDefinition: STUDENT_PROFILE
    IF NOT EXISTS (SELECT 1 FROM [dbo].[System_FormDefinitions] WHERE [FormCode] = 'STUDENT_PROFILE')
    BEGIN
        INSERT INTO [dbo].[System_FormDefinitions] (
            [Id], [FeatureId], [FormCode], [Name], [TargetType], [Status], [CreatedAtUtc]
        ) VALUES (
            @FormDefId,
            @StudentFeatureId,
            'STUDENT_PROFILE',
            N'Hồ sơ học viên',
            'STUDENT_PROFILE',
            'ACTIVE',
            SYSUTCDATETIME()
        );
    END
    ELSE
    BEGIN
        SELECT @FormDefId = [Id] FROM [dbo].[System_FormDefinitions] WHERE [FormCode] = 'STUDENT_PROFILE';
    END;

    -- 2. Registered Sections cho STUDENT_PROFILE
    DECLARE @Sections TABLE (
        [SectionKey] NVARCHAR(100),
        [TabKey] NVARCHAR(100),
        [Name] NVARCHAR(200),
        [DisplayOrder] INT
    );

    INSERT INTO @Sections VALUES
    ('GENERAL', 'GENERAL', N'Thông tin cá nhân & Liên hệ', 1),
    ('GENERAL_EXTRA', 'GENERAL', N'Nguyện vọng & Kế hoạch du học', 2),
    ('STAFF_IN_CHARGE', 'GENERAL', N'Nhân sự phụ trách', 3),
    ('EDUCATION', 'EDUCATION', N'Học vấn & Bằng cấp', 10),
    ('ACADEMIC_RESULTS', 'EDUCATION', N'Kết quả học tập Đại học / Cao đẳng', 11),
    ('ADDRESS_CONTACT', 'ADDRESS_CONTACT', N'Địa chỉ thường trú & tạm trú', 20),
    ('FAMILY_FINANCE', 'FAMILY_FINANCE', N'Gia đình & Tài chính', 30);

    MERGE [dbo].[System_FormSections] AS target
    USING @Sections AS src
    ON (target.[FormDefinitionId] = @FormDefId AND target.[SectionKey] = src.[SectionKey])
    WHEN MATCHED THEN
        UPDATE SET target.[TabKey] = src.[TabKey], target.[Name] = src.[Name], target.[DisplayOrder] = src.[DisplayOrder]
    WHEN NOT MATCHED THEN
        INSERT ([FormDefinitionId], [SectionKey], [TabKey], [Name], [DisplayOrder], [IsConfigurable], [CreatedAtUtc])
        VALUES (@FormDefId, src.[SectionKey], src.[TabKey], src.[Name], src.[DisplayOrder], 1, SYSUTCDATETIME());

    -- 3. Version 1: PUBLISHED
    DECLARE @Version1Id UNIQUEIDENTIFIER = 'E2000000-0000-0000-0000-000000000001';
    IF NOT EXISTS (SELECT 1 FROM [dbo].[System_FormVersions] WHERE [FormDefinitionId] = @FormDefId AND [VersionNo] = 1)
    BEGIN
        INSERT INTO [dbo].[System_FormVersions] (
            [Id], [FormDefinitionId], [VersionNo], [State], [PublishedAtUtc], [PublishedBy], [CreatedAtUtc]
        ) VALUES (
            @Version1Id,
            @FormDefId,
            1,
            'PUBLISHED',
            SYSUTCDATETIME(),
            'SYSTEM_SEED',
            SYSUTCDATETIME()
        );
    END
    ELSE
    BEGIN
        SELECT @Version1Id = [Id] FROM [dbo].[System_FormVersions] WHERE [FormDefinitionId] = @FormDefId AND [VersionNo] = 1;
    END;

    -- 4. Seed Dynamic Field: student_lead_source (Nguồn biết đến SHD)
    DECLARE @LeadSourceCatalogId UNIQUEIDENTIFIER;
    SELECT @LeadSourceCatalogId = [Id] FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'STUDENT_LEAD_SOURCE';

    DECLARE @FieldLeadSourceId UNIQUEIDENTIFIER = 'E3000000-0000-0000-0000-000000000001';
    IF NOT EXISTS (SELECT 1 FROM [dbo].[System_FormFields] WHERE [FormVersionId] = @Version1Id AND [FieldCode] = 'student_lead_source')
    BEGIN
        INSERT INTO [dbo].[System_FormFields] (
            [Id], [FormVersionId], [FieldCode], [SectionKey], [Label], [ControlType],
            [BindingMode], [BindingKey], [CatalogId], [Required], [ReadOnly], [Visible],
            [DisplayOrder], [DataClassification], [CreatedAtUtc]
        ) VALUES (
            @FieldLeadSourceId,
            @Version1Id,
            'student_lead_source',
            'GENERAL',
            N'Nguồn biết đến SHD',
            'SELECT',
            'DYNAMIC_VALUE',
            NULL,
            @LeadSourceCatalogId,
            0,
            0,
            1,
            90,
            'INTERNAL',
            SYSUTCDATETIME()
        );
    END;

    -- 5. Placements cho student_lead_source: DRAWER + QUICK_ENTRY_GRID
    IF NOT EXISTS (SELECT 1 FROM [dbo].[System_FormFieldPlacements] WHERE [FormVersionId] = @Version1Id AND [FieldCode] = 'student_lead_source' AND [Surface] = 'DRAWER')
    BEGIN
        INSERT INTO [dbo].[System_FormFieldPlacements] (
            [FormVersionId], [FieldCode], [Surface], [GridKey], [TabKey], [SectionKey], [ColumnOrder], [DefaultVisible], [GridEditable], [Width], [CreatedAtUtc]
        ) VALUES (
            @Version1Id,
            'student_lead_source',
            'DRAWER',
            NULL,
            'GENERAL',
            'GENERAL',
            90,
            1,
            1,
            160,
            SYSUTCDATETIME()
        );
    END;

    IF NOT EXISTS (SELECT 1 FROM [dbo].[System_FormFieldPlacements] WHERE [FormVersionId] = @Version1Id AND [FieldCode] = 'student_lead_source' AND [Surface] = 'QUICK_ENTRY_GRID')
    BEGIN
        INSERT INTO [dbo].[System_FormFieldPlacements] (
            [FormVersionId], [FieldCode], [Surface], [GridKey], [TabKey], [SectionKey], [ColumnOrder], [DefaultVisible], [GridEditable], [Width], [CreatedAtUtc]
        ) VALUES (
            @Version1Id,
            'student_lead_source',
            'QUICK_ENTRY_GRID',
            'STUDENT_QUICK_ENTRY',
            NULL,
            NULL,
            80,
            1,
            1,
            160,
            SYSUTCDATETIME()
        );
    END;

    -- 6. Seed Repeatable Group: ACADEMIC_RESULTS (BUSINESS_COLLECTION -> student.academicResults)
    DECLARE @GroupAcademicId UNIQUEIDENTIFIER = 'E4000000-0000-0000-0000-000000000001';
    IF NOT EXISTS (SELECT 1 FROM [dbo].[System_FormRepeatableGroups] WHERE [FormVersionId] = @Version1Id AND [GroupCode] = 'ACADEMIC_RESULTS')
    BEGIN
        INSERT INTO [dbo].[System_FormRepeatableGroups] (
            [Id], [FormVersionId], [GroupCode], [Label], [ComponentType], [BindingMode], [BindingKey],
            [DrawerTabKey], [DrawerSectionKey], [QuickEntryGridKey], [QuickEntryMode], [QuickEntrySummaryLabel],
            [MaxRows], [DisplayOrder], [CreatedAtUtc]
        ) VALUES (
            @GroupAcademicId,
            @Version1Id,
            'ACADEMIC_RESULTS',
            N'Kết quả học tập Đại học / Cao đẳng',
            'REPEATABLE_GRID',
            'BUSINESS_COLLECTION',
            'student.academicResults',
            'EDUCATION',
            'ACADEMIC_RESULTS',
            'STUDENT_QUICK_ENTRY',
            'SUMMARY_EDITOR',
            N'GPA ĐH/CĐ',
            10,
            1,
            SYSUTCDATETIME()
        );

        -- Columns cho ACADEMIC_RESULTS
        INSERT INTO [dbo].[System_FormRepeatableColumns] (
            [GroupId], [ColumnCode], [Label], [ColumnType], [CatalogId], [Required], [ReadOnly], [DisplayOrder], [Width], [CreatedAtUtc]
        ) VALUES
        (@GroupAcademicId, 'education_type', N'Bậc học', 'SELECT', NULL, 1, 0, 1, 150, SYSUTCDATETIME()),
        (@GroupAcademicId, 'year_number', N'Năm học', 'NUMBER', NULL, 1, 0, 2, 100, SYSUTCDATETIME()),
        (@GroupAcademicId, 'gpa', N'Điểm GPA', 'NUMBER', NULL, 0, 0, 3, 110, SYSUTCDATETIME()),
        (@GroupAcademicId, 'grading_scale', N'Thang điểm', 'SELECT', NULL, 0, 0, 4, 130, SYSUTCDATETIME());
    END;
END;
GO

-- =========================================================================
-- PHẦN V: STORED PROCEDURES (ISpExecutor READ-SIDE)
-- =========================================================================

-- 1. sp_System_Form_GetConfigurableScreens
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Form_GetConfigurableScreens]
AS
BEGIN
    SET NOCOUNT ON;

    SELECT 
        f.[Id] AS [FeatureId],
        f.[Code] AS [FeatureCode],
        f.[Name] AS [FeatureName],
        f.[Description] AS [FeatureDescription],
        f.[RoutePath],
        m.[Code] AS [ModuleCode],
        m.[Name] AS [ModuleName],
        fd.[Id] AS [FormDefinitionId],
        fd.[FormCode],
        fd.[Name] AS [FormName],
        fd.[TargetType],
        fd.[Status] AS [FormStatus],
        fv.[VersionNo] AS [PublishedVersionNo],
        fv.[PublishedAtUtc],
        fv.[PublishedBy]
    FROM [dbo].[System_Features] f
    JOIN [dbo].[System_Modules] m ON m.[Id] = f.[ModuleId]
    LEFT JOIN [dbo].[System_FormDefinitions] fd ON fd.[FeatureId] = f.[Id]
    LEFT JOIN [dbo].[System_FormVersions] fv ON fv.[FormDefinitionId] = fd.[Id] AND fv.[State] = 'PUBLISHED'
    WHERE f.[IsEnabledGlobal] = 1
      AND (f.[FeatureType] = 'Screen' OR fd.[Id] IS NOT NULL)
    ORDER BY m.[OrderIndex], f.[OrderIndex], f.[Name];
END;
GO

-- 2. sp_System_Form_GetDefinitionByCode
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Form_GetDefinitionByCode]
    @FormCode NVARCHAR(100),
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Header FormDefinition
    SELECT 
        fd.[Id] AS [FormDefinitionId],
        fd.[FormCode],
        fd.[Name] AS [FormName],
        fd.[TargetType],
        fd.[Status],
        fd.[RowVersion],
        f.[Code] AS [FeatureCode],
        f.[Name] AS [FeatureName],
        f.[RoutePath],
        m.[Code] AS [ModuleCode],
        m.[Name] AS [ModuleName],
        (SELECT MAX(VersionNo) FROM [dbo].[System_FormVersions] WHERE [FormDefinitionId] = fd.[Id] AND [State] = 'PUBLISHED') AS [PublishedVersionNo],
        (SELECT MAX(VersionNo) FROM [dbo].[System_FormVersions] WHERE [FormDefinitionId] = fd.[Id] AND [State] = 'DRAFT') AS [DraftVersionNo]
    FROM [dbo].[System_FormDefinitions] fd
    JOIN [dbo].[System_Features] f ON f.[Id] = fd.[FeatureId]
    JOIN [dbo].[System_Modules] m ON m.[Id] = f.[ModuleId]
    WHERE fd.[FormCode] = @FormCode;

    -- Registered Sections
    SELECT 
        s.[Id] AS [SectionId],
        s.[SectionKey],
        s.[TabKey],
        s.[Name],
        s.[DisplayOrder],
        s.[IsConfigurable]
    FROM [dbo].[System_FormSections] s
    JOIN [dbo].[System_FormDefinitions] fd ON fd.[Id] = s.[FormDefinitionId]
    WHERE fd.[FormCode] = @FormCode
    ORDER BY s.[DisplayOrder], s.[Name];
END;
GO

-- 3. sp_System_Form_GetDraftDetails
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

-- 4. sp_System_Form_GetPublishedSchema (Dùng cho Runtime Drawer)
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

    -- Result Set 2: Fields (đã lọc các trường có Placement Drawer hoặc default Visible)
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
    ORDER BY f.[DisplayOrder], f.[FieldCode];

    -- Result Set 3: Drawer Placements
    SELECT 
        p.[FieldCode],
        p.[TabKey],
        p.[SectionKey],
        p.[ColumnOrder]
    FROM [dbo].[System_FormFieldPlacements] p
    WHERE p.[FormVersionId] = @PublishedVersionId
      AND p.[Surface] = 'DRAWER'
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
        c.[Required],
        c.[ReadOnly],
        c.[DisplayOrder],
        c.[Width]
    FROM [dbo].[System_FormRepeatableColumns] c
    JOIN [dbo].[System_FormRepeatableGroups] g ON g.[Id] = c.[GroupId]
    LEFT JOIN [dbo].[System_MasterDataCatalogs] cat ON cat.[Id] = c.[CatalogId]
    WHERE g.[FormVersionId] = @PublishedVersionId
    ORDER BY g.[GroupCode], c.[DisplayOrder], c.[ColumnCode];
END;
GO

-- 5. sp_System_Form_GetGridPublishedSchema (Dùng cho Runtime Quick Entry DataGrid)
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

    -- Result Set 2: Grid Columns sinh từ placements Surface = 'QUICK_ENTRY_GRID'
    SELECT 
        f.[FieldCode],
        f.[Label],
        f.[ControlType] AS [DataType],
        f.[BindingMode],
        f.[BindingKey],
        f.[CatalogId],
        c.[Code] AS [CatalogCode],
        c.[Name] AS [CatalogName],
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

-- 6. sp_System_Form_FieldValue_GetByRecord
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Form_FieldValue_GetByRecord]
    @FormTargetType NVARCHAR(100),
    @RecordId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT 
        v.[FieldCode],
        v.[StringValue],
        v.[DecimalValue],
        v.[DateValue],
        v.[BoolValue],
        v.[SelectedItemId],
        i.[Code] AS [SelectedItemCode],
        i.[Name] AS [SelectedItemName],
        (
            SELECT 
                si.[ItemId],
                mi.[Code] AS [ItemCode],
                mi.[Name] AS [ItemName]
            FROM [dbo].[System_FormFieldSelectedItems] si
            JOIN [dbo].[System_MasterDataItems] mi ON mi.[Id] = si.[ItemId]
            WHERE si.[FieldValueId] = v.[Id]
            ORDER BY si.[DisplayOrder]
            FOR JSON PATH
        ) AS [MultiSelectedItemsJson]
    FROM [dbo].[System_FormFieldValues] v
    LEFT JOIN [dbo].[System_MasterDataItems] i ON i.[Id] = v.[SelectedItemId]
    WHERE v.[FormTargetType] = @FormTargetType
      AND v.[RecordId] = @RecordId;
END;
GO

-- 7. sp_System_Form_FieldValue_GetByRecords (Bulk fetch cho Quick Entry, tránh N+1)
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Form_FieldValue_GetByRecords]
    @FormTargetType NVARCHAR(100),
    @RecordIds NVARCHAR(MAX), -- Chuỗi các GUID phân cách bằng dấu phẩy
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Tách chuỗi GUIDs thành bảng tạm
    DECLARE @IdTable TABLE ([RecordId] UNIQUEIDENTIFIER PRIMARY KEY);
    
    INSERT INTO @IdTable ([RecordId])
    SELECT DISTINCT CAST(TRIM(value) AS UNIQUEIDENTIFIER)
    FROM STRING_SPLIT(@RecordIds, ',')
    WHERE LEN(TRIM(value)) = 36;

    SELECT 
        v.[RecordId],
        v.[FieldCode],
        v.[StringValue],
        v.[DecimalValue],
        v.[DateValue],
        v.[BoolValue],
        v.[SelectedItemId],
        i.[Code] AS [SelectedItemCode],
        i.[Name] AS [SelectedItemName]
    FROM [dbo].[System_FormFieldValues] v
    JOIN @IdTable t ON t.[RecordId] = v.[RecordId]
    LEFT JOIN [dbo].[System_MasterDataItems] i ON i.[Id] = v.[SelectedItemId]
    WHERE v.[FormTargetType] = @FormTargetType;
END;
GO

-- 8. sp_System_Form_Collection_GetPublishedSchema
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

    -- Group Columns
    SELECT 
        c.[Id] AS [ColumnId],
        c.[ColumnCode],
        c.[Label],
        c.[ColumnType],
        c.[CatalogId],
        cat.[Code] AS [CatalogCode],
        cat.[Name] AS [CatalogName],
        c.[Required],
        c.[ReadOnly],
        c.[DisplayOrder],
        c.[Width]
    FROM [dbo].[System_FormRepeatableColumns] c
    JOIN [dbo].[System_FormRepeatableGroups] g ON g.[Id] = c.[GroupId]
    LEFT JOIN [dbo].[System_MasterDataCatalogs] cat ON cat.[Id] = c.[CatalogId]
    WHERE g.[FormVersionId] = @PublishedVersionId
      AND g.[GroupCode] = @GroupCode
    ORDER BY c.[DisplayOrder], c.[ColumnCode];
END;
GO

-- 9. sp_System_Form_CustomCollection_GetRowsByTarget
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Form_CustomCollection_GetRowsByTarget]
    @FormTargetType NVARCHAR(100),
    @RecordId UNIQUEIDENTIFIER,
    @GroupCode NVARCHAR(100),
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Result Set 1: Rows
    SELECT 
        r.[Id] AS [RowId],
        r.[RecordId],
        r.[GroupCode],
        r.[RowOrder],
        r.[RowVersion]
    FROM [dbo].[System_FormCollectionRows] r
    WHERE r.[FormTargetType] = @FormTargetType
      AND r.[RecordId] = @RecordId
      AND r.[GroupCode] = @GroupCode
      AND r.[IsActive] = 1
    ORDER BY r.[RowOrder], r.[CreatedAtUtc];

    -- Result Set 2: Cell values của các rows
    SELECT 
        cv.[RowId],
        cv.[ColumnCode],
        cv.[StringValue],
        cv.[DecimalValue],
        cv.[DateValue],
        cv.[BoolValue],
        cv.[SelectedItemId],
        i.[Code] AS [SelectedItemCode],
        i.[Name] AS [SelectedItemName]
    FROM [dbo].[System_FormCollectionCellValues] cv
    JOIN [dbo].[System_FormCollectionRows] r ON r.[Id] = cv.[RowId]
    LEFT JOIN [dbo].[System_MasterDataItems] i ON i.[Id] = cv.[SelectedItemId]
    WHERE r.[FormTargetType] = @FormTargetType
      AND r.[RecordId] = @RecordId
      AND r.[GroupCode] = @GroupCode
      AND r.[IsActive] = 1;
END;
GO

-- 10. sp_System_Form_Collection_GetSummariesByRecords
CREATE OR ALTER PROCEDURE [dbo].[sp_System_Form_Collection_GetSummariesByRecords]
    @FormTargetType NVARCHAR(100),
    @RecordIds NVARCHAR(MAX),
    @GroupCode NVARCHAR(100),
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @IdTable TABLE ([RecordId] UNIQUEIDENTIFIER PRIMARY KEY);
    INSERT INTO @IdTable ([RecordId])
    SELECT DISTINCT CAST(TRIM(value) AS UNIQUEIDENTIFIER)
    FROM STRING_SPLIT(@RecordIds, ',')
    WHERE LEN(TRIM(value)) = 36;

    IF @GroupCode = 'ACADEMIC_RESULTS'
    BEGIN
        -- Business collection: Đếm từ bảng Std_StudentAcademicResults
        SELECT 
            t.[RecordId],
            COUNT(ar.[Id]) AS [ItemCount]
        FROM @IdTable t
        LEFT JOIN [dbo].[Std_StudentAcademicResults] ar ON ar.[PartyId] = t.[RecordId]
        GROUP BY t.[RecordId];
    END
    ELSE
    BEGIN
        -- Custom collection: Đếm từ bảng System_FormCollectionRows
        SELECT 
            t.[RecordId],
            COUNT(r.[Id]) AS [ItemCount]
        FROM @IdTable t
        LEFT JOIN [dbo].[System_FormCollectionRows] r 
            ON r.[RecordId] = t.[RecordId] 
           AND r.[FormTargetType] = @FormTargetType 
           AND r.[GroupCode] = @GroupCode 
           AND r.[IsActive] = 1
        GROUP BY t.[RecordId];
    END;
END;
GO

PRINT '--- Hoàn tất Migration 20261107_0026: Dynamic Forms, Custom Fields & Repeatable Groups ---';
GO
