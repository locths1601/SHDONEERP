-- =========================================================================
-- MIGRATION: 20261129_0077_AssetManagementMvp.sql
-- Module: Asset Management & Allocation (Quản lý Tài sản & Cấp phát)
-- Mô tả:
--   1. Danh mục nhóm tài sản (Ast_AssetCategories) — hỗ trợ Serialized / QuantityPooled / SeatLicense.
--   2. Hồ sơ tài sản (Ast_Assets) — sở hữu pháp nhân, chi nhánh quản lý, tồn kho, thông tin tài chính & RowVersion.
--   3. Chi tiết nắm giữ (Ast_AssetAllocations) — giao cho Nhân viên / Phòng ban / Phòng chức năng, ký nhận điện tử.
--   4. Sổ cái giao dịch bất biến (Ast_AssetTransactions) — lịch sử nhập, cấp phát, mượn, thu hồi, điều chuyển, thanh lý.
--   5. Kiểm soát thu hồi nghỉ việc (Ast_EmployeeAssetClearances) — liên kết Hrm_OffboardingCases.
--   6. Seed danh mục mặc định, mã quyền Direct GBAC (asset.*) và gán quyền cho ADMINISTRATORS / ALL_STAFF.
--   7. Stored Procedures Read-side (Rule 15 + RowVersion Base64 + Fail-closed Scope).
-- Safety: Idempotent, không NOLOCK, không dynamic SQL.
-- =========================================================================

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
SET NOCOUNT ON;
PRINT '--- Migration 20261129_0077: Asset Management MVP ---';
GO

-- =========================================================================
-- PHẦN 1: BẢNG DỮ LIỆU (Ast_*)
-- =========================================================================

IF OBJECT_ID('dbo.Ast_AssetCategories', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ast_AssetCategories] (
        [Id]                          UNIQUEIDENTIFIER NOT NULL,
        [ParentCategoryId]            UNIQUEIDENTIFIER NULL,
        [Code]                        NVARCHAR(40)     NOT NULL,
        [Name]                        NVARCHAR(150)    NOT NULL,
        [AccountingClass]             NVARCHAR(30)     NOT NULL CONSTRAINT [DF_Ast_AssetCategories_AccountingClass] DEFAULT N'ToolEquipment',
        [TrackingMode]                NVARCHAR(30)     NOT NULL CONSTRAINT [DF_Ast_AssetCategories_TrackingMode] DEFAULT N'Serialized',
        [CodePrefix]                  NVARCHAR(15)     NOT NULL,
        [DefaultUsefulLifeMonths]     INT              NULL,
        [RequireHandoverConfirmation] BIT              NOT NULL CONSTRAINT [DF_Ast_AssetCategories_RequireConfirm] DEFAULT 1,
        [IsActive]                    BIT              NOT NULL CONSTRAINT [DF_Ast_AssetCategories_IsActive] DEFAULT 1,
        [CreatedAtUtc]                DATETIME2(7)     NOT NULL CONSTRAINT [DF_Ast_AssetCategories_CreatedAt] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]                DATETIME2(7)     NULL,
        [RowVersion]                  ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Ast_AssetCategories] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ast_AssetCategories_Parent] FOREIGN KEY ([ParentCategoryId]) REFERENCES [dbo].[Ast_AssetCategories] ([Id])
    );
    CREATE UNIQUE INDEX [UX_Ast_AssetCategories_Code] ON [dbo].[Ast_AssetCategories] ([Code]);
END;
GO

IF OBJECT_ID('dbo.Ast_Assets', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ast_Assets] (
        [Id]                         UNIQUEIDENTIFIER NOT NULL,
        [OwnerLegalEntityId]         UNIQUEIDENTIFIER NOT NULL,
        [ManagingBranchId]           UNIQUEIDENTIFIER NULL,
        [CategoryId]                 UNIQUEIDENTIFIER NOT NULL,
        [ParentAssetId]              UNIQUEIDENTIFIER NULL,
        [AssetCode]                  NVARCHAR(60)     NOT NULL,
        [BarcodeValue]               NVARCHAR(100)    NOT NULL,
        [Name]                       NVARCHAR(250)    NOT NULL,
        [ModelName]                  NVARCHAR(200)    NULL,
        [Manufacturer]               NVARCHAR(120)    NULL,
        [SerialNumber]               NVARCHAR(120)    NULL,
        [TrackingMode]               NVARCHAR(30)     NOT NULL,
        [Status]                     NVARCHAR(30)     NOT NULL CONSTRAINT [DF_Ast_Assets_Status] DEFAULT N'InStock',
        [Condition]                  NVARCHAR(30)     NOT NULL CONSTRAINT [DF_Ast_Assets_Condition] DEFAULT N'New',
        [TotalQty]                   INT              NOT NULL CONSTRAINT [DF_Ast_Assets_TotalQty] DEFAULT 1,
        [AvailableQty]               INT              NOT NULL CONSTRAINT [DF_Ast_Assets_AvailableQty] DEFAULT 1,
        [AllocatedQty]               INT              NOT NULL CONSTRAINT [DF_Ast_Assets_AllocatedQty] DEFAULT 0,
        [MaintenanceQty]             INT              NOT NULL CONSTRAINT [DF_Ast_Assets_MaintenanceQty] DEFAULT 0,
        [CurrentCustodianType]       NVARCHAR(30)     NULL,
        [CurrentCustodianEmployeeId] UNIQUEIDENTIFIER NULL,
        [CurrentOrgUnitId]           UNIQUEIDENTIFIER NULL,
        [CurrentLocationText]        NVARCHAR(200)    NULL,
        [CustodyConfirmed]           BIT              NOT NULL CONSTRAINT [DF_Ast_Assets_CustodyConfirmed] DEFAULT 0,
        [AllocatedAtUtc]             DATETIME2(7)     NULL,
        [DueReturnDate]              DATE             NULL,
        [PurchaseDate]               DATE             NULL,
        [InServiceDate]              DATE             NULL,
        [InvoiceNumber]              NVARCHAR(100)    NULL,
        [OriginalCost]               DECIMAL(18,2)    NOT NULL CONSTRAINT [DF_Ast_Assets_OriginalCost] DEFAULT 0,
        [NetBookValue]               DECIMAL(18,2)    NOT NULL CONSTRAINT [DF_Ast_Assets_NetBookValue] DEFAULT 0,
        [UsefulLifeMonths]           INT              NULL,
        [WarrantyEndDate]            DATE             NULL,
        [Notes]                      NVARCHAR(1000)   NULL,
        [IsDeleted]                  BIT              NOT NULL CONSTRAINT [DF_Ast_Assets_IsDeleted] DEFAULT 0,
        [DeletedAtUtc]               DATETIME2(7)     NULL,
        [CreatedAtUtc]               DATETIME2(7)     NOT NULL CONSTRAINT [DF_Ast_Assets_CreatedAt] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]               DATETIME2(7)     NULL,
        [RowVersion]                 ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Ast_Assets] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ast_Assets_LegalEntity] FOREIGN KEY ([OwnerLegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ast_Assets_Branch] FOREIGN KEY ([ManagingBranchId]) REFERENCES [dbo].[Org_Branches] ([Id]),
        CONSTRAINT [FK_Ast_Assets_Category] FOREIGN KEY ([CategoryId]) REFERENCES [dbo].[Ast_AssetCategories] ([Id]),
        CONSTRAINT [FK_Ast_Assets_Parent] FOREIGN KEY ([ParentAssetId]) REFERENCES [dbo].[Ast_Assets] ([Id]),
        CONSTRAINT [FK_Ast_Assets_Employee] FOREIGN KEY ([CurrentCustodianEmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ast_Assets_OrgUnit] FOREIGN KEY ([CurrentOrgUnitId]) REFERENCES [dbo].[Org_Units] ([Id]),
        CONSTRAINT [CK_Ast_Assets_QtyNonNegative] CHECK ([TotalQty] >= 0 AND [AvailableQty] >= 0 AND [AllocatedQty] >= 0 AND [MaintenanceQty] >= 0)
    );
    CREATE UNIQUE INDEX [UX_Ast_Assets_Code_LegalEntity] ON [dbo].[Ast_Assets] ([OwnerLegalEntityId], [AssetCode]) WHERE [IsDeleted] = 0;
    CREATE UNIQUE INDEX [UX_Ast_Assets_Barcode] ON [dbo].[Ast_Assets] ([BarcodeValue]) WHERE [IsDeleted] = 0;
    CREATE UNIQUE INDEX [UX_Ast_Assets_Serial_Category] ON [dbo].[Ast_Assets] ([CategoryId], [SerialNumber]) WHERE [SerialNumber] IS NOT NULL AND [IsDeleted] = 0;
    CREATE INDEX [IX_Ast_Assets_Scope_Status] ON [dbo].[Ast_Assets] ([OwnerLegalEntityId], [Status], [IsDeleted]);
    CREATE INDEX [IX_Ast_Assets_CustodianEmployee] ON [dbo].[Ast_Assets] ([CurrentCustodianEmployeeId]) WHERE [CurrentCustodianEmployeeId] IS NOT NULL AND [IsDeleted] = 0;
END;
GO

IF OBJECT_ID('dbo.Ast_AssetAllocations', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ast_AssetAllocations] (
        [Id]                    UNIQUEIDENTIFIER NOT NULL,
        [AssetId]               UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId]         UNIQUEIDENTIFIER NOT NULL,
        [CustodianType]         NVARCHAR(30)     NOT NULL,
        [CustodianEmployeeId]   UNIQUEIDENTIFIER NULL,
        [CustodianOrgUnitId]    UNIQUEIDENTIFIER NULL,
        [LocationName]          NVARCHAR(200)    NULL,
        [AllocationType]        NVARCHAR(30)     NOT NULL CONSTRAINT [DF_Ast_AssetAllocations_AllocType] DEFAULT N'Assigned',
        [Quantity]              INT              NOT NULL,
        [AllocatedAtUtc]        DATETIME2(7)     NOT NULL,
        [ExpectedReturnDate]    DATE             NULL,
        [Status]                NVARCHAR(30)     NOT NULL CONSTRAINT [DF_Ast_AssetAllocations_Status] DEFAULT N'Active',
        [HandoverTransactionId] UNIQUEIDENTIFIER NULL,
        [ConfirmationStatus]    NVARCHAR(30)     NOT NULL CONSTRAINT [DF_Ast_AssetAllocations_ConfirmStatus] DEFAULT N'Pending',
        [ConfirmedAtUtc]        DATETIME2(7)     NULL,
        [ConfirmedByUserId]     UNIQUEIDENTIFIER NULL,
        [DisputeReason]         NVARCHAR(1000)   NULL,
        [CreatedAtUtc]          DATETIME2(7)     NOT NULL CONSTRAINT [DF_Ast_AssetAllocations_CreatedAt] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]          DATETIME2(7)     NULL,
        [RowVersion]            ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Ast_AssetAllocations] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ast_AssetAllocations_Asset] FOREIGN KEY ([AssetId]) REFERENCES [dbo].[Ast_Assets] ([Id]),
        CONSTRAINT [FK_Ast_AssetAllocations_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ast_AssetAllocations_Employee] FOREIGN KEY ([CustodianEmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ast_AssetAllocations_OrgUnit] FOREIGN KEY ([CustodianOrgUnitId]) REFERENCES [dbo].[Org_Units] ([Id]),
        CONSTRAINT [CK_Ast_AssetAllocations_QtyPositive] CHECK ([Quantity] > 0)
    );
    CREATE INDEX [IX_Ast_AssetAllocations_Asset_Status] ON [dbo].[Ast_AssetAllocations] ([AssetId], [Status]);
    CREATE INDEX [IX_Ast_AssetAllocations_Employee_Status] ON [dbo].[Ast_AssetAllocations] ([CustodianEmployeeId], [Status]) WHERE [CustodianEmployeeId] IS NOT NULL;
END;
GO

IF OBJECT_ID('dbo.Ast_AssetTransactions', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ast_AssetTransactions] (
        [Id]                  UNIQUEIDENTIFIER NOT NULL,
        [TransactionNo]       NVARCHAR(60)     NOT NULL,
        [LegalEntityId]       UNIQUEIDENTIFIER NOT NULL,
        [AssetId]             UNIQUEIDENTIFIER NOT NULL,
        [AllocationId]        UNIQUEIDENTIFIER NULL,
        [TransactionType]     NVARCHAR(30)     NOT NULL,
        [Quantity]            INT              NOT NULL,
        [FromCustodianType]   NVARCHAR(30)     NULL,
        [FromEmployeeId]      UNIQUEIDENTIFIER NULL,
        [FromOrgUnitId]       UNIQUEIDENTIFIER NULL,
        [FromBranchId]        UNIQUEIDENTIFIER NULL,
        [ToCustodianType]     NVARCHAR(30)     NULL,
        [ToEmployeeId]        UNIQUEIDENTIFIER NULL,
        [ToOrgUnitId]         UNIQUEIDENTIFIER NULL,
        [ToBranchId]          UNIQUEIDENTIFIER NULL,
        [ConditionBefore]     NVARCHAR(30)     NULL,
        [ConditionAfter]      NVARCHAR(30)     NULL,
        [ConfirmationStatus]  NVARCHAR(30)     NOT NULL CONSTRAINT [DF_Ast_AssetTransactions_Confirm] DEFAULT N'NotRequired',
        [ConfirmedByUserId]   UNIQUEIDENTIFIER NULL,
        [ConfirmedAtUtc]      DATETIME2(7)     NULL,
        [ConfirmationNote]    NVARCHAR(1000)   NULL,
        [CompensationAmount]  DECIMAL(18,2)    NULL,
        [Note]                NVARCHAR(1000)   NULL,
        [BeforeSnapshotJson]  NVARCHAR(MAX)    NULL,
        [AfterSnapshotJson]   NVARCHAR(MAX)    NULL,
        [PerformedByUserId]   UNIQUEIDENTIFIER NULL,
        [PerformedAtUtc]      DATETIME2(7)     NOT NULL CONSTRAINT [DF_Ast_AssetTransactions_PerformedAt] DEFAULT SYSUTCDATETIME(),
        [CreatedAtUtc]        DATETIME2(7)     NOT NULL CONSTRAINT [DF_Ast_AssetTransactions_CreatedAt] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]        DATETIME2(7)     NULL,
        [RowVersion]          ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Ast_AssetTransactions] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ast_AssetTransactions_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ast_AssetTransactions_Asset] FOREIGN KEY ([AssetId]) REFERENCES [dbo].[Ast_Assets] ([Id]),
        CONSTRAINT [FK_Ast_AssetTransactions_Allocation] FOREIGN KEY ([AllocationId]) REFERENCES [dbo].[Ast_AssetAllocations] ([Id])
    );
    CREATE UNIQUE INDEX [UX_Ast_AssetTransactions_No] ON [dbo].[Ast_AssetTransactions] ([LegalEntityId], [TransactionNo]);
    CREATE INDEX [IX_Ast_AssetTransactions_Asset_Time] ON [dbo].[Ast_AssetTransactions] ([AssetId], [PerformedAtUtc] DESC);
END;
GO

IF OBJECT_ID('dbo.Ast_EmployeeAssetClearances', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ast_EmployeeAssetClearances] (
        [Id]                 UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId]      UNIQUEIDENTIFIER NOT NULL,
        [OffboardingCaseId]  UNIQUEIDENTIFIER NOT NULL,
        [EmployeeId]         UNIQUEIDENTIFIER NOT NULL,
        [AllocationId]       UNIQUEIDENTIFIER NOT NULL,
        [AssetId]            UNIQUEIDENTIFIER NOT NULL,
        [ClearanceStatus]    NVARCHAR(30)     NOT NULL CONSTRAINT [DF_Ast_Clearance_Status] DEFAULT N'PendingReturn',
        [ResolutionNote]     NVARCHAR(1000)   NULL,
        [CompensationAmount] DECIMAL(18,2)    NULL,
        [ResolvedByUserId]   UNIQUEIDENTIFIER NULL,
        [ResolvedAtUtc]      DATETIME2(7)     NULL,
        [CreatedAtUtc]       DATETIME2(7)     NOT NULL CONSTRAINT [DF_Ast_Clearance_CreatedAt] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]       DATETIME2(7)     NULL,
        [RowVersion]         ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Ast_EmployeeAssetClearances] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ast_Clearance_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ast_Clearance_Offboarding] FOREIGN KEY ([OffboardingCaseId]) REFERENCES [dbo].[Hrm_OffboardingCases] ([Id]),
        CONSTRAINT [FK_Ast_Clearance_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ast_Clearance_Allocation] FOREIGN KEY ([AllocationId]) REFERENCES [dbo].[Ast_AssetAllocations] ([Id]),
        CONSTRAINT [FK_Ast_Clearance_Asset] FOREIGN KEY ([AssetId]) REFERENCES [dbo].[Ast_Assets] ([Id])
    );
    CREATE UNIQUE INDEX [UX_Ast_Clearance_Case_Allocation] ON [dbo].[Ast_EmployeeAssetClearances] ([OffboardingCaseId], [AllocationId]);
    CREATE INDEX [IX_Ast_Clearance_LegalEntity_Status] ON [dbo].[Ast_EmployeeAssetClearances] ([LegalEntityId], [ClearanceStatus]);
END;
GO

-- =========================================================================
-- PHẦN 2: SEED DANH MỤC TÀI SẢN MẶC ĐỊNH
-- =========================================================================

MERGE [dbo].[Ast_AssetCategories] AS target
USING (VALUES
    ('A5700000-0000-0000-0000-000000000001', 'IT_LAPTOP',        N'Laptop & Máy tính xách tay',   'ToolEquipment',     'Serialized',     'LAP', 36, 1),
    ('A5700000-0000-0000-0000-000000000002', 'IT_MONITOR',       N'Màn hình & Thiết bị hiển thị', 'ToolEquipment',     'Serialized',     'MON', 36, 1),
    ('A5700000-0000-0000-0000-000000000003', 'IT_PHONE',         N'Điện thoại & Tablet công ty',  'ToolEquipment',     'Serialized',     'PHN', 24, 1),
    ('A5700000-0000-0000-0000-000000000004', 'IT_ACCESSORY',     N'Phụ kiện CNTT (Chuột/Sạc/Tai nghe)', 'ConsumableReusable', 'QuantityPooled', 'ACC', 12, 0),
    ('A5700000-0000-0000-0000-000000000005', 'OFFICE_FURNITURE', N'Bàn ghế & Nội thất văn phòng', 'ToolEquipment',     'QuantityPooled', 'FUR', 60, 0),
    ('A5700000-0000-0000-0000-000000000006', 'FACILITY_AV',      N'Máy chiếu, Tivi & TB Phòng học', 'FixedAsset',      'Serialized',     'FAV', 60, 1),
    ('A5700000-0000-0000-0000-000000000007', 'SW_LICENSE',       N'Bản quyền Phần mềm / SaaS',    'IntangibleLicense', 'SeatLicense',    'LIC', 12, 1)
) AS src ([Id], [Code], [Name], [AccountingClass], [TrackingMode], [CodePrefix], [DefaultUsefulLifeMonths], [RequireHandoverConfirmation])
ON (target.[Code] = src.[Code])
WHEN MATCHED THEN
    UPDATE SET target.[Name] = src.[Name],
               target.[AccountingClass] = src.[AccountingClass],
               target.[TrackingMode] = src.[TrackingMode],
               target.[CodePrefix] = src.[CodePrefix],
               target.[DefaultUsefulLifeMonths] = src.[DefaultUsefulLifeMonths],
               target.[RequireHandoverConfirmation] = src.[RequireHandoverConfirmation]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [AccountingClass], [TrackingMode], [CodePrefix], [DefaultUsefulLifeMonths], [RequireHandoverConfirmation], [IsActive], [CreatedAtUtc])
    VALUES (src.[Id], src.[Code], src.[Name], src.[AccountingClass], src.[TrackingMode], src.[CodePrefix], src.[DefaultUsefulLifeMonths], src.[RequireHandoverConfirmation], 1, SYSUTCDATETIME());
GO

-- =========================================================================
-- PHẦN 3: QUYỀN DIRECT GBAC (Rule 40)
-- =========================================================================

MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('asset.catalog.view',       N'Xem danh mục nhóm tài sản',           'Asset', N'Xem cấu hình nhóm tài sản, phân loại TSCĐ/CCDC'),
    ('asset.catalog.manage',     N'Quản lý danh mục nhóm tài sản',       'Asset', N'Thêm/sửa danh mục nhóm tài sản và quy tắc theo dõi'),
    ('asset.item.view',          N'Xem danh sách & hồ sơ tài sản',       'Asset', N'Xem danh sách, chi tiết 360 và lịch sử cấp phát tài sản trong phạm vi pháp nhân'),
    ('asset.item.create',        N'Tạo mới / Nhập kho tài sản',          'Asset', N'Khai báo tài sản mới và ghi nhận nhập kho'),
    ('asset.item.edit',          N'Cập nhật thông tin tài sản',          'Asset', N'Chỉnh sửa thông tin tài sản, bảo hành, thanh lý'),
    ('asset.allocation.execute', N'Cấp phát, thu hồi & điều chuyển TS',  'Asset', N'Thực hiện bàn giao, cho mượn, thu hồi và điều chuyển tài sản'),
    ('asset.clearance.manage',   N'Quản lý thu hồi tài sản nghỉ việc',   'Asset', N'Đồng bộ và xác nhận clearance tài sản khi nhân sự nghỉ việc'),
    ('asset.financial.view',     N'Xem thông tin tài chính tài sản',     'Asset', N'Xem nguyên giá, giá trị còn lại, số hóa đơn mua sắm (Field-level)'),
    ('asset.self.view',          N'Xem & ký nhận tài sản của tôi',       'Asset', N'Nhân viên tự xem tài sản đang giữ và ký xác nhận / khiếu nại bàn giao')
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
    WHERE p.[Code] LIKE 'asset.%'
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
                      WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
END;

DECLARE @AllStaffId UNIQUEIDENTIFIER;
SELECT TOP 1 @AllStaffId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ALL_STAFF';
IF @AllStaffId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AllStaffId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Code] = 'asset.self.view'
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
                      WHERE ugp.[UserGroupId] = @AllStaffId AND ugp.[PermissionId] = p.[Id]);
END;
GO

-- =========================================================================
-- PHẦN 4: STORED PROCEDURES (READ-SIDE — Rule 15 & Base64 RowVersion)
-- =========================================================================

CREATE OR ALTER PROCEDURE [dbo].[sp_Asset_Category_GetList]
    @IncludeInactive BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    SELECT
        c.[Id],
        c.[ParentCategoryId],
        pc.[Name] AS [ParentCategoryName],
        c.[Code],
        c.[Name],
        c.[AccountingClass],
        c.[TrackingMode],
        c.[CodePrefix],
        c.[DefaultUsefulLifeMonths],
        c.[RequireHandoverConfirmation],
        c.[IsActive],
        CONVERT(VARCHAR(50), (SELECT CAST(c.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersionBase64]
    FROM [dbo].[Ast_AssetCategories] c
    LEFT JOIN [dbo].[Ast_AssetCategories] pc ON pc.[Id] = c.[ParentCategoryId]
    WHERE (@IncludeInactive = 1 OR c.[IsActive] = 1)
    ORDER BY c.[Name] ASC;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Asset_Item_GetPagedList]
    @SearchTerm          NVARCHAR(200) = NULL,
    @LegalEntityId       UNIQUEIDENTIFIER = NULL,
    @BranchId            UNIQUEIDENTIFIER = NULL,
    @CategoryId          UNIQUEIDENTIFIER = NULL,
    @Status              NVARCHAR(30) = NULL,
    @TrackingMode        NVARCHAR(30) = NULL,
    @CustodianEmployeeId UNIQUEIDENTIFIER = NULL,
    @OverdueOnly         BIT = 0,
    @IncludeFinancial    BIT = 0,
    @SortBy              NVARCHAR(50) = N'CreatedAtUtc',
    @SortOrder           NVARCHAR(4) = N'DESC',
    @PageNumber          INT = 1,
    @PageSize            INT = 25,
    @CurrentUserId       UNIQUEIDENTIFIER = NULL,
    @ScopeAll            BIT = 0,
    @ScopeLegalEntityIds NVARCHAR(MAX) = NULL,
    @TotalCount          INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;

    IF @CurrentUserId IS NULL OR (@ScopeAll = 0 AND NULLIF(LTRIM(RTRIM(@ScopeLegalEntityIds)), N'') IS NULL)
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;

    DECLARE @ScopeIds TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @ScopeAll = 0
    BEGIN
        INSERT INTO @ScopeIds ([Id])
        SELECT DISTINCT TRY_CAST([value] AS UNIQUEIDENTIFIER)
        FROM STRING_SPLIT(@ScopeLegalEntityIds, N',')
        WHERE TRY_CAST([value] AS UNIQUEIDENTIFIER) IS NOT NULL;
    END;

    DECLARE @Search NVARCHAR(210) = NULL;
    IF NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NOT NULL
        SET @Search = N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%';

    DECLARE @Today DATE = CAST(SYSUTCDATETIME() AS DATE);

    ;WITH Filtered AS (
        SELECT
            a.[Id],
            a.[OwnerLegalEntityId],
            ISNULL(le.[Name], N'') AS [OwnerLegalEntityName],
            le.[Code] AS [OwnerLegalEntityCode],
            a.[ManagingBranchId],
            br.[Name] AS [ManagingBranchName],
            a.[CategoryId],
            cat.[Name] AS [CategoryName],
            cat.[CodePrefix] AS [CategoryCodePrefix],
            a.[AssetCode],
            a.[BarcodeValue],
            a.[Name],
            a.[ModelName],
            a.[Manufacturer],
            a.[SerialNumber],
            a.[TrackingMode],
            a.[Status],
            a.[Condition],
            a.[TotalQty],
            a.[AvailableQty],
            a.[AllocatedQty],
            a.[MaintenanceQty],
            a.[CurrentCustodianType],
            a.[CurrentCustodianEmployeeId],
            emp.[EmployeeCode] AS [CurrentCustodianEmployeeCode],
            CASE WHEN emp.[Id] IS NULL THEN NULL
                 ELSE COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName]))), N''), emp.[EmployeeCode]) END AS [CurrentCustodianEmployeeName],
            a.[CurrentOrgUnitId],
            ou.[Name] AS [CurrentOrgUnitName],
            a.[CurrentLocationText],
            a.[CustodyConfirmed],
            a.[AllocatedAtUtc],
            a.[DueReturnDate],
            a.[PurchaseDate],
            CASE WHEN @IncludeFinancial = 1 THEN a.[OriginalCost] ELSE NULL END AS [OriginalCost],
            CASE WHEN @IncludeFinancial = 1 THEN a.[NetBookValue] ELSE NULL END AS [NetBookValue],
            a.[WarrantyEndDate],
            a.[CreatedAtUtc],
            CONVERT(VARCHAR(50), (SELECT CAST(a.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersionBase64]
        FROM [dbo].[Ast_Assets] a
        JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = a.[OwnerLegalEntityId]
        JOIN [dbo].[Ast_AssetCategories] cat ON cat.[Id] = a.[CategoryId]
        LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = a.[ManagingBranchId]
        LEFT JOIN [dbo].[Hrm_Employees] emp ON emp.[Id] = a.[CurrentCustodianEmployeeId]
        LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = emp.[PartyId]
        LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = a.[CurrentOrgUnitId]
        WHERE a.[IsDeleted] = 0
          AND (@ScopeAll = 1 OR EXISTS (SELECT 1 FROM @ScopeIds s WHERE s.[Id] = a.[OwnerLegalEntityId]))
          AND (@LegalEntityId IS NULL OR a.[OwnerLegalEntityId] = @LegalEntityId)
          AND (@BranchId IS NULL OR a.[ManagingBranchId] = @BranchId)
          AND (@CategoryId IS NULL OR a.[CategoryId] = @CategoryId)
          AND (@Status IS NULL OR a.[Status] = @Status)
          AND (@TrackingMode IS NULL OR a.[TrackingMode] = @TrackingMode)
          AND (@CustodianEmployeeId IS NULL OR a.[CurrentCustodianEmployeeId] = @CustodianEmployeeId)
          AND (@OverdueOnly = 0 OR (a.[Status] = N'OnLoan' AND a.[DueReturnDate] IS NOT NULL AND a.[DueReturnDate] < @Today))
          AND (@Search IS NULL OR (
                a.[AssetCode] LIKE @Search
             OR a.[Name] LIKE @Search
             OR a.[ModelName] LIKE @Search
             OR a.[SerialNumber] LIKE @Search
             OR a.[BarcodeValue] LIKE @Search
             OR emp.[EmployeeCode] LIKE @Search
             OR CONCAT(per.[LastName], N' ', per.[FirstName]) LIKE @Search
             OR ou.[Name] LIKE @Search
          ))
    )
    SELECT @TotalCount = COUNT(1) FROM Filtered;

    DECLARE @Offset INT = CASE WHEN @PageNumber < 1 THEN 0 ELSE (@PageNumber - 1) * @PageSize END;

    SELECT
        a.[Id], a.[OwnerLegalEntityId], a.[OwnerLegalEntityName], a.[OwnerLegalEntityCode],
        a.[ManagingBranchId], a.[ManagingBranchName],
        a.[CategoryId], a.[CategoryName], a.[CategoryCodePrefix],
        a.[AssetCode], a.[BarcodeValue], a.[Name], a.[ModelName], a.[Manufacturer], a.[SerialNumber],
        a.[TrackingMode], a.[Status], a.[Condition],
        a.[TotalQty], a.[AvailableQty], a.[AllocatedQty], a.[MaintenanceQty],
        a.[CurrentCustodianType], a.[CurrentCustodianEmployeeId], a.[CurrentCustodianEmployeeCode], a.[CurrentCustodianEmployeeName],
        a.[CurrentOrgUnitId], a.[CurrentOrgUnitName], a.[CurrentLocationText],
        a.[CustodyConfirmed], a.[AllocatedAtUtc], a.[DueReturnDate], a.[PurchaseDate],
        a.[OriginalCost], a.[NetBookValue], a.[WarrantyEndDate], a.[CreatedAtUtc], a.[RowVersionBase64]
    FROM (
        SELECT
            a.[Id],
            a.[OwnerLegalEntityId],
            ISNULL(le.[Name], N'') AS [OwnerLegalEntityName],
            le.[Code] AS [OwnerLegalEntityCode],
            a.[ManagingBranchId],
            br.[Name] AS [ManagingBranchName],
            a.[CategoryId],
            cat.[Name] AS [CategoryName],
            cat.[CodePrefix] AS [CategoryCodePrefix],
            a.[AssetCode],
            a.[BarcodeValue],
            a.[Name],
            a.[ModelName],
            a.[Manufacturer],
            a.[SerialNumber],
            a.[TrackingMode],
            a.[Status],
            a.[Condition],
            a.[TotalQty],
            a.[AvailableQty],
            a.[AllocatedQty],
            a.[MaintenanceQty],
            a.[CurrentCustodianType],
            a.[CurrentCustodianEmployeeId],
            emp.[EmployeeCode] AS [CurrentCustodianEmployeeCode],
            CASE WHEN emp.[Id] IS NULL THEN NULL
                 ELSE COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName]))), N''), emp.[EmployeeCode]) END AS [CurrentCustodianEmployeeName],
            a.[CurrentOrgUnitId],
            ou.[Name] AS [CurrentOrgUnitName],
            a.[CurrentLocationText],
            a.[CustodyConfirmed],
            a.[AllocatedAtUtc],
            a.[DueReturnDate],
            a.[PurchaseDate],
            CASE WHEN @IncludeFinancial = 1 THEN a.[OriginalCost] ELSE NULL END AS [OriginalCost],
            CASE WHEN @IncludeFinancial = 1 THEN a.[NetBookValue] ELSE NULL END AS [NetBookValue],
            a.[WarrantyEndDate],
            a.[CreatedAtUtc],
            CONVERT(VARCHAR(50), (SELECT CAST(a.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersionBase64]
        FROM [dbo].[Ast_Assets] a
        JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = a.[OwnerLegalEntityId]
        JOIN [dbo].[Ast_AssetCategories] cat ON cat.[Id] = a.[CategoryId]
        LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = a.[ManagingBranchId]
        LEFT JOIN [dbo].[Hrm_Employees] emp ON emp.[Id] = a.[CurrentCustodianEmployeeId]
        LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = emp.[PartyId]
        LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = a.[CurrentOrgUnitId]
        WHERE a.[IsDeleted] = 0
          AND (@ScopeAll = 1 OR EXISTS (SELECT 1 FROM @ScopeIds s WHERE s.[Id] = a.[OwnerLegalEntityId]))
          AND (@LegalEntityId IS NULL OR a.[OwnerLegalEntityId] = @LegalEntityId)
          AND (@BranchId IS NULL OR a.[ManagingBranchId] = @BranchId)
          AND (@CategoryId IS NULL OR a.[CategoryId] = @CategoryId)
          AND (@Status IS NULL OR a.[Status] = @Status)
          AND (@TrackingMode IS NULL OR a.[TrackingMode] = @TrackingMode)
          AND (@CustodianEmployeeId IS NULL OR a.[CurrentCustodianEmployeeId] = @CustodianEmployeeId)
          AND (@OverdueOnly = 0 OR (a.[Status] = N'OnLoan' AND a.[DueReturnDate] IS NOT NULL AND a.[DueReturnDate] < @Today))
          AND (@Search IS NULL OR (
                a.[AssetCode] LIKE @Search
             OR a.[Name] LIKE @Search
             OR a.[ModelName] LIKE @Search
             OR a.[SerialNumber] LIKE @Search
             OR a.[BarcodeValue] LIKE @Search
             OR emp.[EmployeeCode] LIKE @Search
             OR CONCAT(per.[LastName], N' ', per.[FirstName]) LIKE @Search
             OR ou.[Name] LIKE @Search
          ))
    ) a
    ORDER BY
        CASE WHEN @SortBy = N'AssetCode' AND @SortOrder = N'ASC' THEN a.[AssetCode] END ASC,
        CASE WHEN @SortBy = N'AssetCode' AND @SortOrder = N'DESC' THEN a.[AssetCode] END DESC,
        CASE WHEN @SortBy = N'Name' AND @SortOrder = N'ASC' THEN a.[Name] END ASC,
        CASE WHEN @SortBy = N'Name' AND @SortOrder = N'DESC' THEN a.[Name] END DESC,
        CASE WHEN @SortBy = N'Status' AND @SortOrder = N'ASC' THEN a.[Status] END ASC,
        CASE WHEN @SortBy = N'Status' AND @SortOrder = N'DESC' THEN a.[Status] END DESC,
        CASE WHEN @SortBy = N'CreatedAtUtc' AND @SortOrder = N'ASC' THEN a.[CreatedAtUtc] END ASC,
        CASE WHEN @SortBy = N'CreatedAtUtc' AND @SortOrder = N'DESC' THEN a.[CreatedAtUtc] END DESC,
        a.[CreatedAtUtc] DESC
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Asset_Item_GetById]
    @Id                  UNIQUEIDENTIFIER,
    @IncludeFinancial    BIT = 0,
    @CurrentUserId       UNIQUEIDENTIFIER = NULL,
    @ScopeAll            BIT = 0,
    @ScopeLegalEntityIds NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL OR (@ScopeAll = 0 AND NULLIF(LTRIM(RTRIM(@ScopeLegalEntityIds)), N'') IS NULL)
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;

    DECLARE @ScopeIds TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @ScopeAll = 0
    BEGIN
        INSERT INTO @ScopeIds ([Id])
        SELECT DISTINCT TRY_CAST([value] AS UNIQUEIDENTIFIER)
        FROM STRING_SPLIT(@ScopeLegalEntityIds, N',')
        WHERE TRY_CAST([value] AS UNIQUEIDENTIFIER) IS NOT NULL;
    END;

    -- Result 1: Header
    SELECT
        a.[Id],
        a.[OwnerLegalEntityId],
        ISNULL(le.[Name], N'') AS [OwnerLegalEntityName],
        le.[Code] AS [OwnerLegalEntityCode],
        a.[ManagingBranchId],
        br.[Name] AS [ManagingBranchName],
        a.[CategoryId],
        cat.[Name] AS [CategoryName],
        cat.[AccountingClass],
        cat.[RequireHandoverConfirmation],
        a.[ParentAssetId],
        pa.[AssetCode] AS [ParentAssetCode],
        pa.[Name] AS [ParentAssetName],
        a.[AssetCode],
        a.[BarcodeValue],
        a.[Name],
        a.[ModelName],
        a.[Manufacturer],
        a.[SerialNumber],
        a.[TrackingMode],
        a.[Status],
        a.[Condition],
        a.[TotalQty],
        a.[AvailableQty],
        a.[AllocatedQty],
        a.[MaintenanceQty],
        a.[CurrentCustodianType],
        a.[CurrentCustodianEmployeeId],
        emp.[EmployeeCode] AS [CurrentCustodianEmployeeCode],
        CASE WHEN emp.[Id] IS NULL THEN NULL
             ELSE COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName]))), N''), emp.[EmployeeCode]) END AS [CurrentCustodianEmployeeName],
        a.[CurrentOrgUnitId],
        ou.[Name] AS [CurrentOrgUnitName],
        a.[CurrentLocationText],
        a.[CustodyConfirmed],
        a.[AllocatedAtUtc],
        a.[DueReturnDate],
        a.[PurchaseDate],
        a.[InServiceDate],
        CASE WHEN @IncludeFinancial = 1 THEN a.[InvoiceNumber] ELSE NULL END AS [InvoiceNumber],
        CASE WHEN @IncludeFinancial = 1 THEN a.[OriginalCost] ELSE NULL END AS [OriginalCost],
        CASE WHEN @IncludeFinancial = 1 THEN a.[NetBookValue] ELSE NULL END AS [NetBookValue],
        a.[UsefulLifeMonths],
        a.[WarrantyEndDate],
        a.[Notes],
        a.[CreatedAtUtc],
        a.[UpdatedAtUtc],
        CONVERT(VARCHAR(50), (SELECT CAST(a.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersionBase64]
    FROM [dbo].[Ast_Assets] a
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = a.[OwnerLegalEntityId]
    JOIN [dbo].[Ast_AssetCategories] cat ON cat.[Id] = a.[CategoryId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = a.[ManagingBranchId]
    LEFT JOIN [dbo].[Ast_Assets] pa ON pa.[Id] = a.[ParentAssetId]
    LEFT JOIN [dbo].[Hrm_Employees] emp ON emp.[Id] = a.[CurrentCustodianEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = emp.[PartyId]
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = a.[CurrentOrgUnitId]
    WHERE a.[Id] = @Id
      AND a.[IsDeleted] = 0
      AND (@ScopeAll = 1 OR EXISTS (SELECT 1 FROM @ScopeIds s WHERE s.[Id] = a.[OwnerLegalEntityId]));

    IF @@ROWCOUNT = 0 RETURN;

    -- Result 2: Active Allocations
    SELECT
        al.[Id],
        al.[AssetId],
        al.[CustodianType],
        al.[CustodianEmployeeId],
        emp.[EmployeeCode] AS [CustodianEmployeeCode],
        CASE WHEN emp.[Id] IS NULL THEN NULL
             ELSE COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName]))), N''), emp.[EmployeeCode]) END AS [CustodianEmployeeName],
        al.[CustodianOrgUnitId],
        ou.[Name] AS [CustodianOrgUnitName],
        al.[LocationName],
        al.[AllocationType],
        al.[Quantity],
        al.[AllocatedAtUtc],
        al.[ExpectedReturnDate],
        al.[Status],
        al.[ConfirmationStatus],
        al.[ConfirmedAtUtc],
        al.[DisputeReason],
        CONVERT(VARCHAR(50), (SELECT CAST(al.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersionBase64]
    FROM [dbo].[Ast_AssetAllocations] al
    LEFT JOIN [dbo].[Hrm_Employees] emp ON emp.[Id] = al.[CustodianEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = emp.[PartyId]
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = al.[CustodianOrgUnitId]
    WHERE al.[AssetId] = @Id
      AND al.[Status] IN (N'Active', N'PartiallyReturned')
    ORDER BY al.[AllocatedAtUtc] DESC;

    -- Result 3: Transaction Ledger (Top 50)
    SELECT TOP 50
        tx.[Id],
        tx.[TransactionNo],
        tx.[TransactionType],
        tx.[Quantity],
        tx.[FromCustodianType],
        fe.[EmployeeCode] AS [FromEmployeeCode],
        CASE WHEN fe.[Id] IS NULL THEN NULL
             ELSE COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(fp.[LastName], N' ', fp.[FirstName]))), N''), fe.[EmployeeCode]) END AS [FromEmployeeName],
        fou.[Name] AS [FromOrgUnitName],
        tx.[ToCustodianType],
        te.[EmployeeCode] AS [ToEmployeeCode],
        CASE WHEN te.[Id] IS NULL THEN NULL
             ELSE COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(tp.[LastName], N' ', tp.[FirstName]))), N''), te.[EmployeeCode]) END AS [ToEmployeeName],
        tou.[Name] AS [ToOrgUnitName],
        tx.[ConditionBefore],
        tx.[ConditionAfter],
        tx.[ConfirmationStatus],
        tx.[ConfirmedAtUtc],
        tx.[ConfirmationNote],
        tx.[CompensationAmount],
        tx.[Note],
        pu.[FullName] AS [PerformedByName],
        tx.[PerformedAtUtc]
    FROM [dbo].[Ast_AssetTransactions] tx
    LEFT JOIN [dbo].[Hrm_Employees] fe ON fe.[Id] = tx.[FromEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] fp ON fp.[PartyId] = fe.[PartyId]
    LEFT JOIN [dbo].[Org_Units] fou ON fou.[Id] = tx.[FromOrgUnitId]
    LEFT JOIN [dbo].[Hrm_Employees] te ON te.[Id] = tx.[ToEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] tp ON tp.[PartyId] = te.[PartyId]
    LEFT JOIN [dbo].[Org_Units] tou ON tou.[Id] = tx.[ToOrgUnitId]
    LEFT JOIN [dbo].[Identity_Users] pu ON pu.[Id] = tx.[PerformedByUserId]
    WHERE tx.[AssetId] = @Id
    ORDER BY tx.[PerformedAtUtc] DESC;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Asset_My_GetOverview]
    @UserId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @EmployeeId UNIQUEIDENTIFIER = NULL;
    SELECT TOP 1 @EmployeeId = e.[Id]
    FROM [dbo].[Hrm_Employees] e
    WHERE e.[UserId] = @UserId AND e.[IsDeleted] = 0;

    -- Result 1: Employee Context
    SELECT
        e.[Id] AS [EmployeeId],
        e.[EmployeeCode],
        COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(p.[LastName], N' ', p.[FirstName]))), N''), e.[EmployeeCode]) AS [EmployeeName]
    FROM [dbo].[Hrm_Employees] e
    LEFT JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    WHERE e.[Id] = @EmployeeId;

    IF @EmployeeId IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;

    -- Result 2: Active / Pending Confirmation Allocations
    SELECT
        al.[Id] AS [AllocationId],
        al.[AssetId],
        a.[AssetCode],
        a.[BarcodeValue],
        a.[Name] AS [AssetName],
        a.[ModelName],
        a.[SerialNumber],
        cat.[Name] AS [CategoryName],
        a.[Condition],
        le.[Name] AS [LegalEntityName],
        al.[AllocationType],
        al.[Quantity],
        al.[AllocatedAtUtc],
        al.[ExpectedReturnDate],
        al.[Status] AS [AllocationStatus],
        al.[ConfirmationStatus],
        al.[ConfirmedAtUtc],
        al.[DisputeReason],
        tx.[TransactionNo],
        tx.[Note] AS [HandoverNote],
        pu.[FullName] AS [HandoverByName],
        CONVERT(VARCHAR(50), (SELECT CAST(al.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersionBase64]
    FROM [dbo].[Ast_AssetAllocations] al
    JOIN [dbo].[Ast_Assets] a ON a.[Id] = al.[AssetId]
    JOIN [dbo].[Ast_AssetCategories] cat ON cat.[Id] = a.[CategoryId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = al.[LegalEntityId]
    LEFT JOIN [dbo].[Ast_AssetTransactions] tx ON tx.[Id] = al.[HandoverTransactionId]
    LEFT JOIN [dbo].[Identity_Users] pu ON pu.[Id] = tx.[PerformedByUserId]
    WHERE al.[CustodianEmployeeId] = @EmployeeId
      AND al.[Status] IN (N'Active', N'PartiallyReturned')
      AND a.[IsDeleted] = 0
    ORDER BY
        CASE WHEN al.[ConfirmationStatus] = N'Pending' THEN 0 WHEN al.[ConfirmationStatus] = N'Disputed' THEN 1 ELSE 2 END,
        al.[AllocatedAtUtc] DESC;

    -- Result 3: Recent History
    SELECT TOP 30
        tx.[Id],
        tx.[TransactionNo],
        tx.[TransactionType],
        a.[AssetCode],
        a.[Name] AS [AssetName],
        tx.[Quantity],
        tx.[ConditionAfter],
        tx.[ConfirmationStatus],
        tx.[ConfirmedAtUtc],
        tx.[Note],
        tx.[PerformedAtUtc]
    FROM [dbo].[Ast_AssetTransactions] tx
    JOIN [dbo].[Ast_Assets] a ON a.[Id] = tx.[AssetId]
    WHERE tx.[ToEmployeeId] = @EmployeeId OR tx.[FromEmployeeId] = @EmployeeId
    ORDER BY tx.[PerformedAtUtc] DESC;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Asset_Clearance_GetPagedList]
    @SearchTerm          NVARCHAR(200) = NULL,
    @LegalEntityId       UNIQUEIDENTIFIER = NULL,
    @ClearanceStatus     NVARCHAR(30) = NULL,
    @OffboardingCaseId   UNIQUEIDENTIFIER = NULL,
    @OpenOnly            BIT = 0,
    @PageNumber          INT = 1,
    @PageSize            INT = 25,
    @CurrentUserId       UNIQUEIDENTIFIER = NULL,
    @ScopeAll            BIT = 0,
    @ScopeLegalEntityIds NVARCHAR(MAX) = NULL,
    @TotalCount          INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;

    IF @CurrentUserId IS NULL OR (@ScopeAll = 0 AND NULLIF(LTRIM(RTRIM(@ScopeLegalEntityIds)), N'') IS NULL)
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;

    DECLARE @ScopeIds TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @ScopeAll = 0
    BEGIN
        INSERT INTO @ScopeIds ([Id])
        SELECT DISTINCT TRY_CAST([value] AS UNIQUEIDENTIFIER)
        FROM STRING_SPLIT(@ScopeLegalEntityIds, N',')
        WHERE TRY_CAST([value] AS UNIQUEIDENTIFIER) IS NOT NULL;
    END;

    DECLARE @Search NVARCHAR(210) = NULL;
    IF NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NOT NULL
        SET @Search = N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%';

    DECLARE @Offset INT = CASE WHEN @PageNumber < 1 THEN 0 ELSE (@PageNumber - 1) * @PageSize END;

    SELECT @TotalCount = COUNT(1)
    FROM [dbo].[Ast_EmployeeAssetClearances] cl
    JOIN [dbo].[Hrm_OffboardingCases] ob ON ob.[Id] = cl.[OffboardingCaseId]
    JOIN [dbo].[Hrm_Employees] emp ON emp.[Id] = cl.[EmployeeId]
    LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = emp.[PartyId]
    JOIN [dbo].[Ast_Assets] a ON a.[Id] = cl.[AssetId]
    WHERE (@ScopeAll = 1 OR EXISTS (SELECT 1 FROM @ScopeIds s WHERE s.[Id] = cl.[LegalEntityId]))
      AND (@LegalEntityId IS NULL OR cl.[LegalEntityId] = @LegalEntityId)
      AND (@ClearanceStatus IS NULL OR cl.[ClearanceStatus] = @ClearanceStatus)
      AND (@OffboardingCaseId IS NULL OR cl.[OffboardingCaseId] = @OffboardingCaseId)
      AND (@OpenOnly = 0 OR cl.[ClearanceStatus] = N'PendingReturn')
      AND (@Search IS NULL OR (
            ob.[CaseNumber] LIKE @Search
         OR a.[AssetCode] LIKE @Search
         OR a.[Name] LIKE @Search
         OR emp.[EmployeeCode] LIKE @Search
         OR CONCAT(per.[LastName], N' ', per.[FirstName]) LIKE @Search
      ));

    SELECT
        cl.[Id],
        cl.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        cl.[OffboardingCaseId],
        ob.[CaseNumber] AS [OffboardingCaseNumber],
        ob.[Status] AS [OffboardingStatus],
        COALESCE(ob.[ApprovedLastDay], ob.[RequestedLastDay]) AS [LastWorkingDay],
        cl.[EmployeeId],
        emp.[EmployeeCode],
        COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName]))), N''), emp.[EmployeeCode]) AS [EmployeeName],
        cl.[AllocationId],
        al.[Quantity] AS [AllocatedQuantity],
        cl.[AssetId],
        a.[AssetCode],
        a.[Name] AS [AssetName],
        a.[SerialNumber],
        cl.[ClearanceStatus],
        cl.[ResolutionNote],
        cl.[CompensationAmount],
        ru.[FullName] AS [ResolvedByName],
        cl.[ResolvedAtUtc],
        cl.[CreatedAtUtc],
        CONVERT(VARCHAR(50), (SELECT CAST(cl.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersionBase64]
    FROM [dbo].[Ast_EmployeeAssetClearances] cl
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = cl.[LegalEntityId]
    JOIN [dbo].[Hrm_OffboardingCases] ob ON ob.[Id] = cl.[OffboardingCaseId]
    JOIN [dbo].[Hrm_Employees] emp ON emp.[Id] = cl.[EmployeeId]
    LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = emp.[PartyId]
    JOIN [dbo].[Ast_AssetAllocations] al ON al.[Id] = cl.[AllocationId]
    JOIN [dbo].[Ast_Assets] a ON a.[Id] = cl.[AssetId]
    LEFT JOIN [dbo].[Identity_Users] ru ON ru.[Id] = cl.[ResolvedByUserId]
    WHERE (@ScopeAll = 1 OR EXISTS (SELECT 1 FROM @ScopeIds s WHERE s.[Id] = cl.[LegalEntityId]))
      AND (@LegalEntityId IS NULL OR cl.[LegalEntityId] = @LegalEntityId)
      AND (@ClearanceStatus IS NULL OR cl.[ClearanceStatus] = @ClearanceStatus)
      AND (@OffboardingCaseId IS NULL OR cl.[OffboardingCaseId] = @OffboardingCaseId)
      AND (@OpenOnly = 0 OR cl.[ClearanceStatus] = N'PendingReturn')
      AND (@Search IS NULL OR (
            ob.[CaseNumber] LIKE @Search
         OR a.[AssetCode] LIKE @Search
         OR a.[Name] LIKE @Search
         OR emp.[EmployeeCode] LIKE @Search
         OR CONCAT(per.[LastName], N' ', per.[FirstName]) LIKE @Search
      ))
    ORDER BY
        CASE WHEN cl.[ClearanceStatus] = N'PendingReturn' THEN 0 ELSE 1 END,
        COALESCE(ob.[ApprovedLastDay], ob.[RequestedLastDay]) ASC,
        cl.[CreatedAtUtc] DESC
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Asset_Dashboard_GetSummary]
    @LegalEntityId       UNIQUEIDENTIFIER = NULL,
    @IncludeFinancial    BIT = 0,
    @CurrentUserId       UNIQUEIDENTIFIER = NULL,
    @ScopeAll            BIT = 0,
    @ScopeLegalEntityIds NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL OR (@ScopeAll = 0 AND NULLIF(LTRIM(RTRIM(@ScopeLegalEntityIds)), N'') IS NULL)
    BEGIN
        SELECT 0 AS [TotalAssets], 0 AS [InStockCount], 0 AS [AllocatedCount], 0 AS [OnLoanCount],
               0 AS [OverdueLoanCount], 0 AS [InMaintenanceCount], 0 AS [PendingConfirmationCount],
               0 AS [PendingClearanceCount], CAST(NULL AS DECIMAL(18,2)) AS [TotalOriginalCost],
               CAST(NULL AS DECIMAL(18,2)) AS [TotalNetBookValue];
        RETURN;
    END;

    DECLARE @ScopeIds TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @ScopeAll = 0
    BEGIN
        INSERT INTO @ScopeIds ([Id])
        SELECT DISTINCT TRY_CAST([value] AS UNIQUEIDENTIFIER)
        FROM STRING_SPLIT(@ScopeLegalEntityIds, N',')
        WHERE TRY_CAST([value] AS UNIQUEIDENTIFIER) IS NOT NULL;
    END;

    DECLARE @Today DATE = CAST(SYSUTCDATETIME() AS DATE);

    DECLARE @PendingConf INT = (
        SELECT COUNT(1)
        FROM [dbo].[Ast_AssetAllocations] al
        WHERE al.[Status] IN (N'Active', N'PartiallyReturned')
          AND al.[ConfirmationStatus] = N'Pending'
          AND (@ScopeAll = 1 OR EXISTS (SELECT 1 FROM @ScopeIds s WHERE s.[Id] = al.[LegalEntityId]))
          AND (@LegalEntityId IS NULL OR al.[LegalEntityId] = @LegalEntityId)
    );

    DECLARE @PendingClr INT = (
        SELECT COUNT(1)
        FROM [dbo].[Ast_EmployeeAssetClearances] cl
        WHERE cl.[ClearanceStatus] = N'PendingReturn'
          AND (@ScopeAll = 1 OR EXISTS (SELECT 1 FROM @ScopeIds s WHERE s.[Id] = cl.[LegalEntityId]))
          AND (@LegalEntityId IS NULL OR cl.[LegalEntityId] = @LegalEntityId)
    );

    SELECT
        COUNT(1) AS [TotalAssets],
        SUM(CASE WHEN a.[Status] = N'InStock' OR (a.[TrackingMode] = N'QuantityPooled' AND a.[AvailableQty] > 0) THEN 1 ELSE 0 END) AS [InStockCount],
        SUM(CASE WHEN a.[Status] = N'Allocated' THEN 1 ELSE 0 END) AS [AllocatedCount],
        SUM(CASE WHEN a.[Status] = N'OnLoan' THEN 1 ELSE 0 END) AS [OnLoanCount],
        SUM(CASE WHEN a.[Status] = N'OnLoan' AND a.[DueReturnDate] IS NOT NULL AND a.[DueReturnDate] < @Today THEN 1 ELSE 0 END) AS [OverdueLoanCount],
        SUM(CASE WHEN a.[Status] = N'InMaintenance' THEN 1 ELSE 0 END) AS [InMaintenanceCount],
        @PendingConf AS [PendingConfirmationCount],
        @PendingClr AS [PendingClearanceCount],
        CASE WHEN @IncludeFinancial = 1 THEN ISNULL(SUM(a.[OriginalCost]), 0) ELSE NULL END AS [TotalOriginalCost],
        CASE WHEN @IncludeFinancial = 1 THEN ISNULL(SUM(a.[NetBookValue]), 0) ELSE NULL END AS [TotalNetBookValue]
    FROM [dbo].[Ast_Assets] a
    WHERE a.[IsDeleted] = 0
      AND a.[Status] NOT IN (N'Disposed', N'WrittenOff')
      AND (@ScopeAll = 1 OR EXISTS (SELECT 1 FROM @ScopeIds s WHERE s.[Id] = a.[OwnerLegalEntityId]))
      AND (@LegalEntityId IS NULL OR a.[OwnerLegalEntityId] = @LegalEntityId);
END;
GO

PRINT '--- Migration 20261129_0077 completed ---';
GO
