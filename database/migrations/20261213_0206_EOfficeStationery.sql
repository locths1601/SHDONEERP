-- =========================================================================
-- MIGRATION: 20261213_0206_EOfficeStationery.sql
-- Module: EOFFICE — Hành chính: văn phòng phẩm (ticket EO-13, EO-14)
-- Thiết kế: docs/business/06.E_OFFICE/SPEC – Hành chính.md (v0.2, PO 13/12/2026: một kho mỗi pháp nhân,
--           Hành chính duyệt và cấp luôn — không qua Trưởng phòng, chưa có định mức).
-- Mô tả:
--   1. Danh mục VPP theo pháp nhân (mã không trùng trong pháp nhân), tồn hiện có (OnHand) chỉ đổi qua phiếu kho.
--   2. Phiếu kho: nhập kho, kiểm kê (điều chỉnh kèm lý do), xuất cấp phát — lịch sử đầy đủ, ghi tồn sau phiếu.
--   3. Đề nghị VPP và dòng đề nghị; cấp phát ghi số thực cấp từng dòng.
--   4. SP đọc: pháp nhân, danh mục (phân trang), nhóm hàng, lịch sử kho, đề nghị (phân trang), chi tiết đề nghị.
--   5. Màn hình (System_Features) và sự kiện thông báo NTF-EO-VPP-*.
-- Quyền: eoffice.stationery_request.* / eoffice.stationery.* đã seed và cấp cho ADMINISTRATORS ở 0196.
-- Safety: Idempotent (IF OBJECT_ID / MERGE / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261213_0206: EOffice stationery ---';
GO

-- =========================================================================
-- PHẦN 1: BẢNG
-- =========================================================================
IF OBJECT_ID(N'[dbo].[EOffice_StationeryItems]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_StationeryItems] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_StationeryItems_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [Code] NVARCHAR(30) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [GroupName] NVARCHAR(100) NULL,
        [Unit] NVARCHAR(30) NOT NULL,
        [UnitPrice] DECIMAL(18, 2) NOT NULL CONSTRAINT [DF_EOffice_StationeryItems_UnitPrice] DEFAULT (0),
        [MinStock] INT NOT NULL CONSTRAINT [DF_EOffice_StationeryItems_MinStock] DEFAULT (0),
        [OnHand] INT NOT NULL CONSTRAINT [DF_EOffice_StationeryItems_OnHand] DEFAULT (0),
        [IsActive] BIT NOT NULL CONSTRAINT [DF_EOffice_StationeryItems_IsActive] DEFAULT (1),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_StationeryItems_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_StationeryItems] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_StationeryItems_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [CK_EOffice_StationeryItems_OnHand] CHECK ([OnHand] >= 0),
        CONSTRAINT [CK_EOffice_StationeryItems_MinStock] CHECK ([MinStock] >= 0),
        CONSTRAINT [CK_EOffice_StationeryItems_UnitPrice] CHECK ([UnitPrice] >= 0)
    );
    CREATE UNIQUE INDEX [UX_EOffice_StationeryItems_LegalEntity_Code] ON [dbo].[EOffice_StationeryItems] ([LegalEntityId], [Code]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_StationeryRequests]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_StationeryRequests] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_StationeryRequests_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [RequesterUserId] UNIQUEIDENTIFIER NOT NULL,
        [Note] NVARCHAR(500) NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_EOffice_StationeryRequests_Status] DEFAULT (N'Submitted'),
        [DecidedByUserId] UNIQUEIDENTIFIER NULL,
        [DecidedAtUtc] DATETIME2 NULL,
        [DecisionNote] NVARCHAR(500) NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_StationeryRequests_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_StationeryRequests] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_StationeryRequests_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_EOffice_StationeryRequests_Requester] FOREIGN KEY ([RequesterUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [CK_EOffice_StationeryRequests_Status] CHECK ([Status] IN (N'Submitted', N'Issued', N'Rejected', N'Cancelled'))
    );
    CREATE INDEX [IX_EOffice_StationeryRequests_LegalEntity_Status] ON [dbo].[EOffice_StationeryRequests] ([LegalEntityId], [Status], [CreatedAtUtc]);
    CREATE INDEX [IX_EOffice_StationeryRequests_Requester] ON [dbo].[EOffice_StationeryRequests] ([RequesterUserId], [CreatedAtUtc]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_StationeryRequestLines]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_StationeryRequestLines] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_StationeryRequestLines_Id] DEFAULT NEWSEQUENTIALID(),
        [RequestId] UNIQUEIDENTIFIER NOT NULL,
        [ItemId] UNIQUEIDENTIFIER NOT NULL,
        [RequestedQuantity] INT NOT NULL,
        [IssuedQuantity] INT NULL,
        [Note] NVARCHAR(200) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT [DF_EOffice_StationeryRequestLines_SortOrder] DEFAULT (0),
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_StationeryRequestLines_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_StationeryRequestLines] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_StationeryRequestLines_Request] FOREIGN KEY ([RequestId]) REFERENCES [dbo].[EOffice_StationeryRequests] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_EOffice_StationeryRequestLines_Item] FOREIGN KEY ([ItemId]) REFERENCES [dbo].[EOffice_StationeryItems] ([Id]),
        CONSTRAINT [CK_EOffice_StationeryRequestLines_Requested] CHECK ([RequestedQuantity] > 0),
        CONSTRAINT [CK_EOffice_StationeryRequestLines_Issued] CHECK ([IssuedQuantity] IS NULL OR [IssuedQuantity] >= 0)
    );
    CREATE UNIQUE INDEX [UX_EOffice_StationeryRequestLines_Request_Item] ON [dbo].[EOffice_StationeryRequestLines] ([RequestId], [ItemId]);
    CREATE INDEX [IX_EOffice_StationeryRequestLines_Item] ON [dbo].[EOffice_StationeryRequestLines] ([ItemId]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_StationeryMovements]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_StationeryMovements] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_StationeryMovements_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [ItemId] UNIQUEIDENTIFIER NOT NULL,
        [Kind] NVARCHAR(20) NOT NULL,              -- Receipt | Adjustment | Issue
        [Quantity] INT NOT NULL,                   -- có dấu: nhập +, cấp −, kiểm kê ±
        [BalanceAfter] INT NOT NULL,
        [UnitPrice] DECIMAL(18, 2) NULL,           -- đơn giá nhập (phiếu nhập kho)
        [OccurredOn] DATE NOT NULL,
        [Note] NVARCHAR(500) NULL,
        [RequestId] UNIQUEIDENTIFIER NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_StationeryMovements_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_StationeryMovements] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_StationeryMovements_Item] FOREIGN KEY ([ItemId]) REFERENCES [dbo].[EOffice_StationeryItems] ([Id]),
        CONSTRAINT [FK_EOffice_StationeryMovements_Request] FOREIGN KEY ([RequestId]) REFERENCES [dbo].[EOffice_StationeryRequests] ([Id]),
        CONSTRAINT [CK_EOffice_StationeryMovements_Kind] CHECK ([Kind] IN (N'Receipt', N'Adjustment', N'Issue')),
        CONSTRAINT [CK_EOffice_StationeryMovements_Quantity] CHECK ([Quantity] <> 0),
        CONSTRAINT [CK_EOffice_StationeryMovements_Balance] CHECK ([BalanceAfter] >= 0)
    );
    CREATE INDEX [IX_EOffice_StationeryMovements_Item] ON [dbo].[EOffice_StationeryMovements] ([ItemId], [CreatedAtUtc]);
    CREATE INDEX [IX_EOffice_StationeryMovements_Request] ON [dbo].[EOffice_StationeryMovements] ([RequestId]) WHERE [RequestId] IS NOT NULL;
END;
GO

-- =========================================================================
-- PHẦN 2: SP ĐỌC
-- Quyền đọc danh mục: người có một trong eoffice.stationery_request.create / .approve / eoffice.stationery.manage tại pháp nhân.
-- Mặt hàng ngừng dùng chỉ người quản lý kho thấy.
-- =========================================================================

-- Pháp nhân theo mục đích: Request (lập đề nghị), Approve (duyệt, cấp), Manage (danh mục, kho), Any (bất kỳ quyền VPP nào).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Stationery_LegalEntityOption_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @Purpose NVARCHAR(20) = N'Request'
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL RETURN;
    DECLARE @HomeLegalEntityId UNIQUEIDENTIFIER =
        (SELECT TOP 1 up.[LegalEntityId] FROM [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up WHERE up.[UserId] = @CurrentUserId);

    SELECT le.[Id], le.[Name], CAST(CASE WHEN le.[Id] = @HomeLegalEntityId THEN 1 ELSE 0 END AS BIT) AS [IsHome],
           CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery_request.create') a WHERE a.[LegalEntityId] = le.[Id]) THEN 1 ELSE 0 END AS BIT) AS [CanRequest],
           CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery_request.approve') a WHERE a.[LegalEntityId] = le.[Id]) THEN 1 ELSE 0 END AS BIT) AS [CanApprove],
           CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery.manage') a WHERE a.[LegalEntityId] = le.[Id]) THEN 1 ELSE 0 END AS BIT) AS [CanManage]
    FROM [dbo].[Org_LegalEntities] le
    WHERE le.[IsDeleted] = 0
      AND (   (@Purpose IN (N'Request', N'Any') AND le.[Id] IN (SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery_request.create') a))
           OR (@Purpose IN (N'Approve', N'Any') AND le.[Id] IN (SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery_request.approve') a))
           OR (@Purpose IN (N'Manage', N'Any') AND le.[Id] IN (SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery.manage') a)))
    ORDER BY CASE WHEN le.[Id] = @HomeLegalEntityId THEN 0 ELSE 1 END, le.[Name], le.[Id];
END;
GO

-- Danh mục VPP một pháp nhân (HC-V01). @Status: Active | Inactive | NULL (tất cả, chỉ người quản lý kho).
-- PendingQuantity: tổng số đang đề nghị chờ cấp — để Hành chính thấy nhu cầu so với tồn.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Stationery_Item_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @GroupName NVARCHAR(100) = NULL,
    @Status NVARCHAR(20) = N'Active',
    @LowStockOnly BIT = 0,
    @SortBy NVARCHAR(30) = N'Code',
    @SortOrder NVARCHAR(4) = N'ASC',
    @PageNumber INT = 1,
    @PageSize INT = 50,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @CurrentUserId IS NULL OR @LegalEntityId IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;

    DECLARE @CanManage BIT = CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery.manage') a WHERE a.[LegalEntityId] = @LegalEntityId) THEN 1 ELSE 0 END;
    DECLARE @CanRead BIT = CASE WHEN @CanManage = 1
        OR EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery_request.create') a WHERE a.[LegalEntityId] = @LegalEntityId)
        OR EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery_request.approve') a WHERE a.[LegalEntityId] = @LegalEntityId)
        THEN 1 ELSE 0 END;
    IF @CanRead = 0
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;

    IF @CanManage = 0 SET @Status = N'Active';
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @GroupName = NULLIF(LTRIM(RTRIM(@GroupName)), N'');
    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 50;
    IF @PageSize > 200 SET @PageSize = 200;
    IF @SortBy NOT IN (N'Code', N'Name', N'GroupName', N'OnHand') SET @SortBy = N'Code';
    IF @SortOrder NOT IN (N'ASC', N'DESC') SET @SortOrder = N'ASC';
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    DECLARE @Rows TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY, [PendingQuantity] INT NOT NULL);
    INSERT INTO @Rows ([Id], [PendingQuantity])
    SELECT i.[Id],
           ISNULL((SELECT SUM(l.[RequestedQuantity]) FROM [dbo].[EOffice_StationeryRequestLines] l
                   JOIN [dbo].[EOffice_StationeryRequests] r ON r.[Id] = l.[RequestId]
                   WHERE l.[ItemId] = i.[Id] AND r.[Status] = N'Submitted'), 0)
    FROM [dbo].[EOffice_StationeryItems] i
    WHERE i.[LegalEntityId] = @LegalEntityId
      AND (@Status IS NULL OR (@Status = N'Active' AND i.[IsActive] = 1) OR (@Status = N'Inactive' AND i.[IsActive] = 0))
      AND (@GroupName IS NULL OR i.[GroupName] = @GroupName)
      AND (ISNULL(@LowStockOnly, 0) = 0 OR (i.[MinStock] > 0 AND i.[OnHand] < i.[MinStock]))
      AND (@SearchTerm IS NULL OR i.[Code] LIKE N'%' + @SearchTerm + N'%' OR i.[Name] LIKE N'%' + @SearchTerm + N'%');

    SELECT @TotalCount = COUNT(1) FROM @Rows;

    SELECT i.[Id], i.[LegalEntityId], i.[Code], i.[Name], i.[GroupName], i.[Unit], i.[UnitPrice], i.[MinStock], i.[OnHand], i.[IsActive],
           CAST(CASE WHEN i.[MinStock] > 0 AND i.[OnHand] < i.[MinStock] THEN 1 ELSE 0 END AS BIT) AS [IsLowStock],
           r.[PendingQuantity], i.[UpdatedAtUtc], i.[RowVersion]
    FROM @Rows r
    JOIN [dbo].[EOffice_StationeryItems] i ON i.[Id] = r.[Id]
    ORDER BY
        CASE WHEN @SortBy = N'Code' AND @SortOrder = N'ASC' THEN i.[Code] END ASC,
        CASE WHEN @SortBy = N'Code' AND @SortOrder = N'DESC' THEN i.[Code] END DESC,
        CASE WHEN @SortBy = N'Name' AND @SortOrder = N'ASC' THEN i.[Name] END ASC,
        CASE WHEN @SortBy = N'Name' AND @SortOrder = N'DESC' THEN i.[Name] END DESC,
        CASE WHEN @SortBy = N'GroupName' AND @SortOrder = N'ASC' THEN i.[GroupName] END ASC,
        CASE WHEN @SortBy = N'GroupName' AND @SortOrder = N'DESC' THEN i.[GroupName] END DESC,
        CASE WHEN @SortBy = N'OnHand' AND @SortOrder = N'ASC' THEN i.[OnHand] END ASC,
        CASE WHEN @SortBy = N'OnHand' AND @SortOrder = N'DESC' THEN i.[OnHand] END DESC,
        i.[Code], i.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- Nhóm hàng đang dùng trong một pháp nhân (ô lọc, gợi ý khi nhập).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Stationery_Group_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @LegalEntityId IS NULL RETURN;
    IF NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery.manage') a WHERE a.[LegalEntityId] = @LegalEntityId)
       AND NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery_request.create') a WHERE a.[LegalEntityId] = @LegalEntityId)
       AND NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery_request.approve') a WHERE a.[LegalEntityId] = @LegalEntityId)
        RETURN;

    SELECT DISTINCT i.[GroupName] AS [Name]
    FROM [dbo].[EOffice_StationeryItems] i
    WHERE i.[LegalEntityId] = @LegalEntityId AND i.[GroupName] IS NOT NULL
    ORDER BY i.[GroupName];
END;
GO

-- Lịch sử phiếu kho của một mặt hàng (HC-V02) — chỉ người quản lý kho hoặc người duyệt cấp tại pháp nhân của mặt hàng.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Stationery_Movement_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @ItemId UNIQUEIDENTIFIER = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 50,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    DECLARE @LegalEntityId UNIQUEIDENTIFIER = (SELECT i.[LegalEntityId] FROM [dbo].[EOffice_StationeryItems] i WHERE i.[Id] = @ItemId);
    IF @CurrentUserId IS NULL OR @LegalEntityId IS NULL
       OR (NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery.manage') a WHERE a.[LegalEntityId] = @LegalEntityId)
           AND NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery_request.approve') a WHERE a.[LegalEntityId] = @LegalEntityId))
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;
    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 50;
    IF @PageSize > 200 SET @PageSize = 200;

    SELECT @TotalCount = COUNT(1) FROM [dbo].[EOffice_StationeryMovements] m WHERE m.[ItemId] = @ItemId;

    SELECT m.[Id], m.[Kind], m.[Quantity], m.[BalanceAfter], m.[UnitPrice], m.[OccurredOn], m.[Note], m.[RequestId],
           ru.[FullName] AS [RequesterName], u.[FullName] AS [CreatedByName], m.[CreatedAtUtc]
    FROM [dbo].[EOffice_StationeryMovements] m
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = m.[CreatedByUserId]
    LEFT JOIN [dbo].[EOffice_StationeryRequests] r ON r.[Id] = m.[RequestId]
    LEFT JOIN [dbo].[Identity_Users] ru ON ru.[Id] = r.[RequesterUserId]
    WHERE m.[ItemId] = @ItemId
    ORDER BY m.[CreatedAtUtc] DESC, m.[Id] DESC
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- Đề nghị VPP (HC-V03, HC-V04). @View:
--   Mine : đề nghị người gọi lập (mọi pháp nhân).
--   All  : đề nghị trong các pháp nhân người gọi có eoffice.stationery_request.approve.
-- HasShortage: đề nghị chờ cấp có dòng xin nhiều hơn tồn hiện có.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Stationery_Request_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @View NVARCHAR(10) = N'Mine',
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @Status NVARCHAR(20) = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @SortOrder NVARCHAR(4) = N'DESC',
    @PageNumber INT = 1,
    @PageSize INT = 25,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @CurrentUserId IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;
    IF @View NOT IN (N'Mine', N'All') SET @View = N'Mine';
    IF @Status NOT IN (N'Submitted', N'Issued', N'Rejected', N'Cancelled') SET @Status = NULL;
    IF @SortOrder NOT IN (N'ASC', N'DESC') SET @SortOrder = N'DESC';
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 200 SET @PageSize = 200;
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    DECLARE @Approvable TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @View = N'All'
        INSERT INTO @Approvable SELECT DISTINCT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery_request.approve') a;

    DECLARE @Rows TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY, [CreatedAtUtc] DATETIME2 NOT NULL);
    INSERT INTO @Rows ([Id], [CreatedAtUtc])
    SELECT r.[Id], r.[CreatedAtUtc]
    FROM [dbo].[EOffice_StationeryRequests] r
    JOIN [dbo].[Identity_Users] u ON u.[Id] = r.[RequesterUserId]
    WHERE ((@View = N'Mine' AND r.[RequesterUserId] = @CurrentUserId)
           OR (@View = N'All' AND r.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @Approvable)))
      AND (@LegalEntityId IS NULL OR r.[LegalEntityId] = @LegalEntityId)
      AND (@Status IS NULL OR r.[Status] = @Status)
      AND (@SearchTerm IS NULL OR u.[FullName] LIKE N'%' + @SearchTerm + N'%' OR r.[Note] LIKE N'%' + @SearchTerm + N'%'
           OR EXISTS (SELECT 1 FROM [dbo].[EOffice_StationeryRequestLines] l JOIN [dbo].[EOffice_StationeryItems] i ON i.[Id] = l.[ItemId]
                      WHERE l.[RequestId] = r.[Id] AND (i.[Name] LIKE N'%' + @SearchTerm + N'%' OR i.[Code] LIKE N'%' + @SearchTerm + N'%')));

    SELECT @TotalCount = COUNT(1) FROM @Rows;

    SELECT r.[Id], r.[LegalEntityId], le.[Name] AS [LegalEntityName], r.[RequesterUserId], u.[FullName] AS [RequesterName],
           up.[EmployeeCode] AS [RequesterEmployeeCode], up.[OrgUnitName] AS [RequesterOrgUnitName],
           r.[Status], r.[Note], r.[CreatedAtUtc], r.[DecidedAtUtc], du.[FullName] AS [DecidedByName], r.[DecisionNote],
           (SELECT COUNT(*) FROM [dbo].[EOffice_StationeryRequestLines] l WHERE l.[RequestId] = r.[Id]) AS [LineCount],
           (SELECT TOP 1 i.[Name] FROM [dbo].[EOffice_StationeryRequestLines] l JOIN [dbo].[EOffice_StationeryItems] i ON i.[Id] = l.[ItemId]
            WHERE l.[RequestId] = r.[Id] ORDER BY l.[SortOrder], l.[Id]) AS [FirstItemName],
           CAST(CASE WHEN r.[Status] = N'Submitted' AND EXISTS (
                SELECT 1 FROM [dbo].[EOffice_StationeryRequestLines] l JOIN [dbo].[EOffice_StationeryItems] i ON i.[Id] = l.[ItemId]
                WHERE l.[RequestId] = r.[Id] AND l.[RequestedQuantity] > i.[OnHand]) THEN 1 ELSE 0 END AS BIT) AS [HasShortage],
           r.[RowVersion]
    FROM @Rows x
    JOIN [dbo].[EOffice_StationeryRequests] r ON r.[Id] = x.[Id]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = r.[LegalEntityId]
    JOIN [dbo].[Identity_Users] u ON u.[Id] = r.[RequesterUserId]
    LEFT JOIN [dbo].[Identity_Users] du ON du.[Id] = r.[DecidedByUserId]
    LEFT JOIN [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up ON up.[UserId] = r.[RequesterUserId]
    ORDER BY
        CASE WHEN @SortOrder = N'ASC' THEN x.[CreatedAtUtc] END ASC,
        CASE WHEN @SortOrder = N'DESC' THEN x.[CreatedAtUtc] END DESC,
        x.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- Chi tiết một đề nghị: người lập hoặc người có eoffice.stationery_request.approve tại pháp nhân. Không thấy → không có dòng nào.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Stationery_Request_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @CanApprove BIT = 0, @Visible BIT = 0;
    SELECT @CanApprove = CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery_request.approve') a
                                           WHERE a.[LegalEntityId] = r.[LegalEntityId]) THEN 1 ELSE 0 END,
           @Visible = CASE WHEN r.[RequesterUserId] = @CurrentUserId THEN 1 ELSE 0 END
    FROM [dbo].[EOffice_StationeryRequests] r WHERE r.[Id] = @Id AND @CurrentUserId IS NOT NULL;
    IF @CanApprove = 1 SET @Visible = 1;

    SELECT r.[Id], r.[LegalEntityId], le.[Name] AS [LegalEntityName], r.[RequesterUserId], u.[FullName] AS [RequesterName],
           up.[EmployeeCode] AS [RequesterEmployeeCode], up.[OrgUnitName] AS [RequesterOrgUnitName],
           r.[Status], r.[Note], r.[CreatedAtUtc], r.[DecidedAtUtc], r.[DecidedByUserId], du.[FullName] AS [DecidedByName], r.[DecisionNote],
           @CanApprove AS [CanApprove], r.[RowVersion]
    FROM [dbo].[EOffice_StationeryRequests] r
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = r.[LegalEntityId]
    JOIN [dbo].[Identity_Users] u ON u.[Id] = r.[RequesterUserId]
    LEFT JOIN [dbo].[Identity_Users] du ON du.[Id] = r.[DecidedByUserId]
    LEFT JOIN [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up ON up.[UserId] = r.[RequesterUserId]
    WHERE r.[Id] = @Id AND @Visible = 1;

    SELECT l.[Id], l.[ItemId], i.[Code] AS [ItemCode], i.[Name] AS [ItemName], i.[Unit], i.[OnHand], i.[IsActive] AS [ItemIsActive],
           l.[RequestedQuantity], l.[IssuedQuantity], l.[Note], l.[SortOrder]
    FROM [dbo].[EOffice_StationeryRequestLines] l
    JOIN [dbo].[EOffice_StationeryItems] i ON i.[Id] = l.[ItemId]
    WHERE l.[RequestId] = @Id AND @Visible = 1
    ORDER BY l.[SortOrder], l.[Id];
END;
GO

-- =========================================================================
-- PHẦN 3: MÀN HÌNH VÀ SỰ KIỆN THÔNG BÁO
-- =========================================================================
IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL
BEGIN
    DECLARE @Features TABLE ([Id] UNIQUEIDENTIFIER, [Code] NVARCHAR(100), [Name] NVARCHAR(200), [Description] NVARCHAR(500),
                             [RoutePath] NVARCHAR(200), [ApiEndpoint] NVARCHAR(250), [ComponentKey] NVARCHAR(100), [Icon] NVARCHAR(100),
                             [OrderIndex] INT, [SupportedActions] NVARCHAR(500));
    INSERT INTO @Features VALUES
    ('E1000000-0000-0000-0000-000000007030', 'eoffice.stationery', N'Văn phòng phẩm', N'Đề nghị cấp văn phòng phẩm, duyệt và cấp phát, danh mục và tồn kho theo pháp nhân',
     '/eoffice/stationery', '/api/v1/eoffice/stationery/requests', 'StationeryPage', 'PenLine', 30, '["view","create","approve","manage"]');

    MERGE [dbo].[System_Features] AS target
    USING (SELECT f.*, m.[Id] AS [ModuleId] FROM @Features f JOIN [dbo].[System_Modules] m ON m.[Code] = 'EOFFICE') AS src
    ON (target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description], target.[RoutePath] = src.[RoutePath],
                   target.[ApiEndpoint] = src.[ApiEndpoint], target.[ComponentKey] = src.[ComponentKey], target.[Icon] = src.[Icon],
                   target.[OrderIndex] = src.[OrderIndex], target.[SupportedActions] = src.[SupportedActions], target.[ModuleId] = src.[ModuleId]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey], [Icon], [OrderIndex],
                [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
        VALUES (src.[Id], src.[ModuleId], src.[Code], src.[Name], src.[Description], 'Screen', src.[RoutePath], src.[ApiEndpoint], src.[ComponentKey],
                src.[Icon], src.[OrderIndex], src.[SupportedActions], 'Active', 'Administration', 'Internal', 1, SYSUTCDATETIME());
END;
GO

-- Chỉ kênh trong ứng dụng (rule 50). Không ghi đè nội dung admin đã sửa.
IF OBJECT_ID('dbo.Ntf_EventDefinitions', 'U') IS NOT NULL
BEGIN
    MERGE [dbo].[Ntf_EventDefinitions] AS target
    USING (VALUES
        (N'NTF-EO-VPP-01', N'EOFFICE', N'Văn phòng phẩm: đề nghị mới', N'Info', 0, N'InApp',
            N'Đề nghị VPP mới: {{requesterName}}', N'{{requesterName}} đề nghị {{itemText}}.', N'/eoffice/stationery?tab=approve&request={{requestId}}'),
        (N'NTF-EO-VPP-02', N'EOFFICE', N'Văn phòng phẩm: đã cấp', N'Info', 0, N'InApp',
            N'Đã cấp văn phòng phẩm', N'{{actorName}} đã cấp: {{itemText}}. {{note}}', N'/eoffice/stationery?request={{requestId}}'),
        (N'NTF-EO-VPP-03', N'EOFFICE', N'Văn phòng phẩm: từ chối đề nghị', N'Warning', 0, N'InApp',
            N'Đề nghị VPP bị từ chối', N'{{actorName}} từ chối đề nghị {{itemText}}. Lý do: {{note}}', N'/eoffice/stationery?request={{requestId}}')
    ) AS src ([Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate])
    ON target.[Code] = src.[Code]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate],
                [EscalateAfterMinutes], [IsActive], [CreatedAtUtc])
        VALUES (NEWID(), src.[Code], src.[Module], src.[Name], src.[Severity], src.[IsMandatory], src.[DefaultChannels], src.[TitleTemplate],
                src.[BodyTemplate], src.[DeepLinkTemplate], NULL, 1, SYSUTCDATETIME());
END;
GO

PRINT '--- Migration 20261213_0206 completed ---';
GO
