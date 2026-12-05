-- =========================================================================
-- MIGRATION: 20261129_0078_AssetRequestWorkflow.sql
-- Module: Asset Management & Allocation — Quy trình Đề xuất, Duyệt & Xuất kho Cấp phát
-- Mô tả:
--   1. Tạo bảng Ast_AssetRequests & Ast_AssetRequestItems (Draft -> Submitted -> Approved -> PartiallyFulfilled -> Fulfilled | Rejected | Cancelled).
--   2. Liên kết RequestId vào Ast_AssetAllocations & Ast_AssetTransactions để truy vết từ đề xuất đến biên bản bàn giao.
--   3. Seed quyền Direct GBAC: asset.request.view, asset.request.create, asset.request.approve (cấp cho ADMINISTRATORS; asset.request.create cho ALL_STAFF).
--   4. Stored Procedures read-side: sp_Asset_Request_GetPagedList, sp_Asset_Request_GetById, và cập nhật sp_Asset_My_GetOverview.
-- Safety: Idempotent, không NOLOCK, không dynamic SQL, RowVersion xuất Base64.
-- =========================================================================

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
SET NOCOUNT ON;
PRINT '--- Migration 20261129_0078: Asset Request & Approval Workflow ---';
GO

-- =========================================================================
-- PHẦN 1: BẢNG ĐỀ XUẤT CẤP PHÁT & LIÊN KẾT
-- =========================================================================

IF OBJECT_ID('dbo.Ast_AssetRequests', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ast_AssetRequests] (
        [Id]                  UNIQUEIDENTIFIER NOT NULL,
        [RequestNo]           NVARCHAR(60)     NOT NULL,
        [LegalEntityId]       UNIQUEIDENTIFIER NOT NULL,
        [BranchId]            UNIQUEIDENTIFIER NULL,
        [RequestType]         NVARCHAR(30)     NOT NULL CONSTRAINT [DF_Ast_Requests_Type] DEFAULT N'NewAllocation',
        [RequesterEmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [TargetEmployeeId]    UNIQUEIDENTIFIER NOT NULL,
        [TargetOrgUnitId]     UNIQUEIDENTIFIER NULL,
        [NeededByDate]        DATE             NULL,
        [ReturnByDate]        DATE             NULL,
        [Reason]              NVARCHAR(1000)   NOT NULL,
        [Status]              NVARCHAR(30)     NOT NULL CONSTRAINT [DF_Ast_Requests_Status] DEFAULT N'Draft',
        [SubmittedAtUtc]      DATETIME2(7)     NULL,
        [ApprovedByUserId]    UNIQUEIDENTIFIER NULL,
        [ApprovedAtUtc]       DATETIME2(7)     NULL,
        [ApprovalNote]        NVARCHAR(1000)   NULL,
        [RejectedByUserId]    UNIQUEIDENTIFIER NULL,
        [RejectedAtUtc]       DATETIME2(7)     NULL,
        [RejectionReason]     NVARCHAR(1000)   NULL,
        [CancelledByUserId]   UNIQUEIDENTIFIER NULL,
        [CancelledAtUtc]      DATETIME2(7)     NULL,
        [CancelReason]        NVARCHAR(1000)   NULL,
        [CreatedByUserId]     UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc]        DATETIME2(7)     NOT NULL CONSTRAINT [DF_Ast_Requests_CreatedAt] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]        DATETIME2(7)     NULL,
        [RowVersion]          ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Ast_AssetRequests] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ast_Requests_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ast_Requests_Branch] FOREIGN KEY ([BranchId]) REFERENCES [dbo].[Org_Branches] ([Id]),
        CONSTRAINT [FK_Ast_Requests_Requester] FOREIGN KEY ([RequesterEmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ast_Requests_TargetEmployee] FOREIGN KEY ([TargetEmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ast_Requests_TargetOrgUnit] FOREIGN KEY ([TargetOrgUnitId]) REFERENCES [dbo].[Org_Units] ([Id])
    );
    CREATE UNIQUE INDEX [UX_Ast_AssetRequests_No] ON [dbo].[Ast_AssetRequests] ([LegalEntityId], [RequestNo]);
    CREATE INDEX [IX_Ast_AssetRequests_Status] ON [dbo].[Ast_AssetRequests] ([LegalEntityId], [Status], [CreatedAtUtc] DESC);
    CREATE INDEX [IX_Ast_AssetRequests_TargetEmployee] ON [dbo].[Ast_AssetRequests] ([TargetEmployeeId], [Status]);
END;
GO

IF OBJECT_ID('dbo.Ast_AssetRequestItems', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ast_AssetRequestItems] (
        [Id]                 UNIQUEIDENTIFIER NOT NULL,
        [RequestId]          UNIQUEIDENTIFIER NOT NULL,
        [CategoryId]         UNIQUEIDENTIFIER NOT NULL,
        [PreferredModelName] NVARCHAR(200)    NULL,
        [RequestedQty]       INT              NOT NULL,
        [FulfilledQty]       INT              NOT NULL CONSTRAINT [DF_Ast_RequestItems_Fulfilled] DEFAULT 0,
        [Notes]              NVARCHAR(500)    NULL,
        [CreatedAtUtc]       DATETIME2(7)     NOT NULL CONSTRAINT [DF_Ast_RequestItems_CreatedAt] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]       DATETIME2(7)     NULL,
        [RowVersion]         ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Ast_AssetRequestItems] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ast_RequestItems_Request] FOREIGN KEY ([RequestId]) REFERENCES [dbo].[Ast_AssetRequests] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_Ast_RequestItems_Category] FOREIGN KEY ([CategoryId]) REFERENCES [dbo].[Ast_AssetCategories] ([Id]),
        CONSTRAINT [CK_Ast_RequestItems_Qty] CHECK ([RequestedQty] > 0 AND [FulfilledQty] >= 0)
    );
    CREATE INDEX [IX_Ast_RequestItems_Request] ON [dbo].[Ast_AssetRequestItems] ([RequestId]);
END;
GO

IF COL_LENGTH('dbo.Ast_AssetAllocations', 'RequestId') IS NULL
BEGIN
    ALTER TABLE [dbo].[Ast_AssetAllocations] ADD [RequestId] UNIQUEIDENTIFIER NULL;
    ALTER TABLE [dbo].[Ast_AssetAllocations] ADD CONSTRAINT [FK_Ast_Allocations_Request]
        FOREIGN KEY ([RequestId]) REFERENCES [dbo].[Ast_AssetRequests] ([Id]);
END;
GO

IF COL_LENGTH('dbo.Ast_AssetTransactions', 'RequestId') IS NULL
BEGIN
    ALTER TABLE [dbo].[Ast_AssetTransactions] ADD [RequestId] UNIQUEIDENTIFIER NULL;
    ALTER TABLE [dbo].[Ast_AssetTransactions] ADD CONSTRAINT [FK_Ast_Transactions_Request]
        FOREIGN KEY ([RequestId]) REFERENCES [dbo].[Ast_AssetRequests] ([Id]);
END;
GO

-- =========================================================================
-- PHẦN 2: QUYỀN DIRECT GBAC CHO QUY TRÌNH ĐỀ XUẤT & PHÊ DUYỆT
-- =========================================================================

MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('asset.request.view',    N'Xem danh sách đề xuất cấp phát TS',    'Asset', N'Xem hàng chờ đề xuất cấp phát/mượn tài sản trong phạm vi pháp nhân'),
    ('asset.request.create',  N'Tạo đề xuất cấp phát / mượn tài sản',  'Asset', N'Nhân viên tự đề xuất hoặc quản lý tạo phiếu đề xuất cấp phát tài sản'),
    ('asset.request.approve', N'Phê duyệt / từ chối đề xuất tài sản',  'Asset', N'Duyệt hoặc từ chối phiếu đề xuất cấp phát/mượn tài sản')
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
    WHERE p.[Code] IN ('asset.request.view', 'asset.request.create', 'asset.request.approve')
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
    WHERE p.[Code] = 'asset.request.create'
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
                      WHERE ugp.[UserGroupId] = @AllStaffId AND ugp.[PermissionId] = p.[Id]);
END;
GO

-- =========================================================================
-- PHẦN 3: STORED PROCEDURES CHO QUY TRÌNH ĐỀ XUẤT CẤP PHÁT
-- =========================================================================

CREATE OR ALTER PROCEDURE [dbo].[sp_Asset_Request_GetPagedList]
    @SearchTerm          NVARCHAR(200) = NULL,
    @LegalEntityId       UNIQUEIDENTIFIER = NULL,
    @Status              NVARCHAR(30) = NULL,
    @RequestType         NVARCHAR(30) = NULL,
    @TargetEmployeeId    UNIQUEIDENTIFIER = NULL,
    @PendingOnly         BIT = 0,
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
    FROM [dbo].[Ast_AssetRequests] r
    JOIN [dbo].[Hrm_Employees] te ON te.[Id] = r.[TargetEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] tp ON tp.[PartyId] = te.[PartyId]
    WHERE (@ScopeAll = 1 OR EXISTS (SELECT 1 FROM @ScopeIds s WHERE s.[Id] = r.[LegalEntityId]))
      AND (@LegalEntityId IS NULL OR r.[LegalEntityId] = @LegalEntityId)
      AND (@Status IS NULL OR r.[Status] = @Status)
      AND (@RequestType IS NULL OR r.[RequestType] = @RequestType)
      AND (@TargetEmployeeId IS NULL OR r.[TargetEmployeeId] = @TargetEmployeeId)
      AND (@PendingOnly = 0 OR r.[Status] IN (N'Submitted', N'Approved', N'PartiallyFulfilled'))
      AND (@Search IS NULL OR (
            r.[RequestNo] LIKE @Search
         OR r.[Reason] LIKE @Search
         OR te.[EmployeeCode] LIKE @Search
         OR CONCAT(tp.[LastName], N' ', tp.[FirstName]) LIKE @Search
      ));

    SELECT
        r.[Id],
        r.[RequestNo],
        r.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        r.[BranchId],
        br.[Name] AS [BranchName],
        r.[RequestType],
        r.[RequesterEmployeeId],
        re.[EmployeeCode] AS [RequesterEmployeeCode],
        COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(rp.[LastName], N' ', rp.[FirstName]))), N''), re.[EmployeeCode]) AS [RequesterEmployeeName],
        r.[TargetEmployeeId],
        te.[EmployeeCode] AS [TargetEmployeeCode],
        COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(tp.[LastName], N' ', tp.[FirstName]))), N''), te.[EmployeeCode]) AS [TargetEmployeeName],
        r.[TargetOrgUnitId],
        ou.[Name] AS [TargetOrgUnitName],
        r.[NeededByDate],
        r.[ReturnByDate],
        r.[Reason],
        r.[Status],
        r.[SubmittedAtUtc],
        au.[FullName] AS [ApprovedByName],
        r.[ApprovedAtUtc],
        ISNULL(agg.[TotalRequestedQty], 0) AS [TotalRequestedQty],
        ISNULL(agg.[TotalFulfilledQty], 0) AS [TotalFulfilledQty],
        ISNULL(agg.[CategoriesSummary], N'') AS [CategoriesSummary],
        r.[CreatedAtUtc],
        CONVERT(VARCHAR(50), (SELECT CAST(r.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersionBase64]
    FROM [dbo].[Ast_AssetRequests] r
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = r.[LegalEntityId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = r.[BranchId]
    JOIN [dbo].[Hrm_Employees] re ON re.[Id] = r.[RequesterEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] rp ON rp.[PartyId] = re.[PartyId]
    JOIN [dbo].[Hrm_Employees] te ON te.[Id] = r.[TargetEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] tp ON tp.[PartyId] = te.[PartyId]
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = r.[TargetOrgUnitId]
    LEFT JOIN [dbo].[Identity_Users] au ON au.[Id] = r.[ApprovedByUserId]
    OUTER APPLY (
        SELECT
            SUM(i.[RequestedQty]) AS [TotalRequestedQty],
            SUM(i.[FulfilledQty]) AS [TotalFulfilledQty],
            STRING_AGG(CONCAT(cat.[Name], N' (', i.[RequestedQty], N')'), N', ') AS [CategoriesSummary]
        FROM [dbo].[Ast_AssetRequestItems] i
        JOIN [dbo].[Ast_AssetCategories] cat ON cat.[Id] = i.[CategoryId]
        WHERE i.[RequestId] = r.[Id]
    ) agg
    WHERE (@ScopeAll = 1 OR EXISTS (SELECT 1 FROM @ScopeIds s WHERE s.[Id] = r.[LegalEntityId]))
      AND (@LegalEntityId IS NULL OR r.[LegalEntityId] = @LegalEntityId)
      AND (@Status IS NULL OR r.[Status] = @Status)
      AND (@RequestType IS NULL OR r.[RequestType] = @RequestType)
      AND (@TargetEmployeeId IS NULL OR r.[TargetEmployeeId] = @TargetEmployeeId)
      AND (@PendingOnly = 0 OR r.[Status] IN (N'Submitted', N'Approved', N'PartiallyFulfilled'))
      AND (@Search IS NULL OR (
            r.[RequestNo] LIKE @Search
         OR r.[Reason] LIKE @Search
         OR te.[EmployeeCode] LIKE @Search
         OR CONCAT(tp.[LastName], N' ', tp.[FirstName]) LIKE @Search
      ))
    ORDER BY
        CASE WHEN r.[Status] = N'Submitted' THEN 0 WHEN r.[Status] IN (N'Approved', N'PartiallyFulfilled') THEN 1 ELSE 2 END,
        r.[CreatedAtUtc] DESC
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Asset_Request_GetById]
    @Id                  UNIQUEIDENTIFIER,
    @CurrentUserId       UNIQUEIDENTIFIER = NULL,
    @ScopeAll            BIT = 0,
    @ScopeLegalEntityIds NVARCHAR(MAX) = NULL,
    @AllowSelfEmployeeId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;

    DECLARE @ScopeIds TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @ScopeAll = 0 AND NULLIF(LTRIM(RTRIM(@ScopeLegalEntityIds)), N'') IS NOT NULL
    BEGIN
        INSERT INTO @ScopeIds ([Id])
        SELECT DISTINCT TRY_CAST([value] AS UNIQUEIDENTIFIER)
        FROM STRING_SPLIT(@ScopeLegalEntityIds, N',')
        WHERE TRY_CAST([value] AS UNIQUEIDENTIFIER) IS NOT NULL;
    END;

    -- Result 1: Header
    SELECT
        r.[Id],
        r.[RequestNo],
        r.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        r.[BranchId],
        br.[Name] AS [BranchName],
        r.[RequestType],
        r.[RequesterEmployeeId],
        re.[EmployeeCode] AS [RequesterEmployeeCode],
        COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(rp.[LastName], N' ', rp.[FirstName]))), N''), re.[EmployeeCode]) AS [RequesterEmployeeName],
        r.[TargetEmployeeId],
        te.[EmployeeCode] AS [TargetEmployeeCode],
        COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(tp.[LastName], N' ', tp.[FirstName]))), N''), te.[EmployeeCode]) AS [TargetEmployeeName],
        r.[TargetOrgUnitId],
        ou.[Name] AS [TargetOrgUnitName],
        r.[NeededByDate],
        r.[ReturnByDate],
        r.[Reason],
        r.[Status],
        r.[SubmittedAtUtc],
        au.[FullName] AS [ApprovedByName],
        r.[ApprovedAtUtc],
        r.[ApprovalNote],
        rju.[FullName] AS [RejectedByName],
        r.[RejectedAtUtc],
        r.[RejectionReason],
        cu.[FullName] AS [CancelledByName],
        r.[CancelledAtUtc],
        r.[CancelReason],
        r.[CreatedByUserId],
        r.[CreatedAtUtc],
        CONVERT(VARCHAR(50), (SELECT CAST(r.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersionBase64]
    FROM [dbo].[Ast_AssetRequests] r
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = r.[LegalEntityId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = r.[BranchId]
    JOIN [dbo].[Hrm_Employees] re ON re.[Id] = r.[RequesterEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] rp ON rp.[PartyId] = re.[PartyId]
    JOIN [dbo].[Hrm_Employees] te ON te.[Id] = r.[TargetEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] tp ON tp.[PartyId] = te.[PartyId]
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = r.[TargetOrgUnitId]
    LEFT JOIN [dbo].[Identity_Users] au ON au.[Id] = r.[ApprovedByUserId]
    LEFT JOIN [dbo].[Identity_Users] rju ON rju.[Id] = r.[RejectedByUserId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = r.[CancelledByUserId]
    WHERE r.[Id] = @Id
      AND (
            @ScopeAll = 1
         OR EXISTS (SELECT 1 FROM @ScopeIds s WHERE s.[Id] = r.[LegalEntityId])
         OR (@AllowSelfEmployeeId IS NOT NULL AND (r.[RequesterEmployeeId] = @AllowSelfEmployeeId OR r.[TargetEmployeeId] = @AllowSelfEmployeeId))
      );

    IF @@ROWCOUNT = 0 RETURN;

    -- Result 2: Request Items + Available Stock in same LegalEntity
    SELECT
        i.[Id],
        i.[RequestId],
        i.[CategoryId],
        cat.[Name] AS [CategoryName],
        cat.[TrackingMode],
        i.[PreferredModelName],
        i.[RequestedQty],
        i.[FulfilledQty],
        i.[Notes],
        ISNULL((
            SELECT SUM(a.[AvailableQty])
            FROM [dbo].[Ast_Assets] a
            WHERE a.[IsDeleted] = 0
              AND a.[CategoryId] = i.[CategoryId]
              AND a.[OwnerLegalEntityId] = req.[LegalEntityId]
              AND a.[Status] NOT IN (N'PendingDisposal', N'Disposed', N'Lost', N'WrittenOff')
        ), 0) AS [AvailableInStockQty],
        CONVERT(VARCHAR(50), (SELECT CAST(i.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersionBase64]
    FROM [dbo].[Ast_AssetRequestItems] i
    JOIN [dbo].[Ast_AssetRequests] req ON req.[Id] = i.[RequestId]
    JOIN [dbo].[Ast_AssetCategories] cat ON cat.[Id] = i.[CategoryId]
    WHERE i.[RequestId] = @Id
    ORDER BY i.[CreatedAtUtc] ASC;

    -- Result 3: Allocations already fulfilled from this request
    SELECT
        al.[Id] AS [AllocationId],
        al.[AssetId],
        a.[AssetCode],
        a.[Name] AS [AssetName],
        a.[SerialNumber],
        al.[Quantity],
        al.[AllocatedAtUtc],
        al.[Status] AS [AllocationStatus],
        al.[ConfirmationStatus],
        tx.[TransactionNo]
    FROM [dbo].[Ast_AssetAllocations] al
    JOIN [dbo].[Ast_Assets] a ON a.[Id] = al.[AssetId]
    LEFT JOIN [dbo].[Ast_AssetTransactions] tx ON tx.[Id] = al.[HandoverTransactionId]
    WHERE al.[RequestId] = @Id
    ORDER BY al.[AllocatedAtUtc] DESC;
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
        COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(p.[LastName], N' ', p.[FirstName]))), N''), e.[EmployeeCode]) AS [EmployeeName],
        e.[LegalEntityId] AS [DefaultLegalEntityId]
    FROM [dbo].[Hrm_Employees] e
    LEFT JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    WHERE e.[Id] = @EmployeeId;

    IF @EmployeeId IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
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

    -- Result 4: My Requests (Requester or Target)
    SELECT TOP 30
        r.[Id],
        r.[RequestNo],
        r.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        r.[RequestType],
        r.[TargetEmployeeId],
        te.[EmployeeCode] AS [TargetEmployeeCode],
        COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(tp.[LastName], N' ', tp.[FirstName]))), N''), te.[EmployeeCode]) AS [TargetEmployeeName],
        r.[NeededByDate],
        r.[ReturnByDate],
        r.[Reason],
        r.[Status],
        r.[RejectionReason],
        ISNULL(agg.[TotalRequestedQty], 0) AS [TotalRequestedQty],
        ISNULL(agg.[TotalFulfilledQty], 0) AS [TotalFulfilledQty],
        ISNULL(agg.[CategoriesSummary], N'') AS [CategoriesSummary],
        r.[CreatedAtUtc],
        CONVERT(VARCHAR(50), (SELECT CAST(r.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersionBase64]
    FROM [dbo].[Ast_AssetRequests] r
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = r.[LegalEntityId]
    JOIN [dbo].[Hrm_Employees] te ON te.[Id] = r.[TargetEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] tp ON tp.[PartyId] = te.[PartyId]
    OUTER APPLY (
        SELECT
            SUM(i.[RequestedQty]) AS [TotalRequestedQty],
            SUM(i.[FulfilledQty]) AS [TotalFulfilledQty],
            STRING_AGG(CONCAT(cat.[Name], N' (', i.[RequestedQty], N')'), N', ') AS [CategoriesSummary]
        FROM [dbo].[Ast_AssetRequestItems] i
        JOIN [dbo].[Ast_AssetCategories] cat ON cat.[Id] = i.[CategoryId]
        WHERE i.[RequestId] = r.[Id]
    ) agg
    WHERE r.[RequesterEmployeeId] = @EmployeeId OR r.[TargetEmployeeId] = @EmployeeId
    ORDER BY r.[CreatedAtUtc] DESC;
END;
GO

PRINT '--- Migration 20261129_0078 completed ---';
GO
