-- =========================================================================
-- Migration: 20261215_0220_EOfficeOutgoingNumberFirst
-- Mục đích: PO 15/12/2026 — văn thư CẤP SỐ TRƯỚC, tải bản đã ký SAU.
--   Trạng thái mới "Numbered" (Đã cấp số): đã có số / ký hiệu / ngày ban hành, chưa phát hành (chưa có bản ký, chưa ai nhận).
--   - CK_EOffice_OutgoingDocuments_Status thêm Numbered.
--   - fn_EOffice_OutgoingDocument_Access: văn thư thấy cả văn bản Đã cấp số; người nhận chỉ thấy khi đã phát hành (giữ nguyên).
--   - GetPaged / StatusCounts: lọc được Numbered; "Việc chờ tôi" của văn thư gồm Chờ phát hành và Đã cấp số.
--   - Register: sổ văn bản đi gồm cả văn bản Đã cấp số (số đã chiếm trong sổ), thêm cột Status.
--   - sp_EOffice_Overview_GetCounts: ô "văn bản đi chờ tôi" của văn thư tính cả Đã cấp số.
--   Còn lại giữ nguyên như 0213 / 0215 / 0217.
-- Safety: Idempotent (CREATE OR ALTER; ràng buộc dựng lại khi chưa có Numbered), không NOLOCK, không dynamic SQL.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261215_0220: EOffice outgoing number first ---';
GO

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE [name] = N'CK_EOffice_OutgoingDocuments_Status'
           AND [definition] NOT LIKE N'%Numbered%')
    ALTER TABLE [dbo].[EOffice_OutgoingDocuments] DROP CONSTRAINT [CK_EOffice_OutgoingDocuments_Status];
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE [name] = N'CK_EOffice_OutgoingDocuments_Status')
    ALTER TABLE [dbo].[EOffice_OutgoingDocuments] ADD CONSTRAINT [CK_EOffice_OutgoingDocuments_Status]
        CHECK ([Status] IN (N'Draft', N'Returned', N'PendingApproval', N'AwaitingIssue', N'Numbered', N'Issued'));
GO

CREATE OR ALTER FUNCTION [dbo].[fn_EOffice_OutgoingDocument_Access] (@UserId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    WITH [Clerk] AS (
        SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.outgoing_doc.manage') a
    ),
    [Secret] AS (
        SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.confidential_doc.view') a
    ),
    [Visible] AS (
        SELECT d.[Id], d.[LegalEntityId], d.[Confidentiality],
               CAST(CASE WHEN d.[LegalEntityId] IN (SELECT [LegalEntityId] FROM [Clerk]) THEN 1 ELSE 0 END AS BIT) AS [IsClerk],
               CAST(CASE WHEN d.[CreatedByUserId] = @UserId THEN 1 ELSE 0 END AS BIT) AS [IsDrafter]
        FROM [dbo].[EOffice_OutgoingDocuments] d
        WHERE @UserId IS NOT NULL
          AND (d.[CreatedByUserId] = @UserId
               OR EXISTS (SELECT 1 FROM [dbo].[EOffice_OutgoingDocumentApprovers] p
                          WHERE p.[DocumentId] = d.[Id] AND p.[UserId] = @UserId AND p.[Status] <> N'Waiting')
               OR (d.[Status] IN (N'AwaitingIssue', N'Numbered', N'Issued') AND d.[LegalEntityId] IN (SELECT [LegalEntityId] FROM [Clerk]))
               OR (d.[Status] = N'Issued' AND EXISTS (SELECT 1 FROM [dbo].[EOffice_OutgoingDocumentRecipients] r
                                                     WHERE r.[DocumentId] = d.[Id] AND r.[UserId] = @UserId)))
    )
    SELECT v.[Id] AS [DocumentId], v.[IsClerk], v.[IsDrafter],
           CAST(CASE WHEN v.[Confidentiality] = N'Normal' OR v.[IsDrafter] = 1
                          OR v.[LegalEntityId] IN (SELECT [LegalEntityId] FROM [Secret]) THEN 1 ELSE 0 END AS BIT) AS [CanViewContent]
    FROM [Visible] v;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_OutgoingDocument_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BookId UNIQUEIDENTIFIER = NULL,
    @Status NVARCHAR(30) = NULL,
    @Year INT = NULL,
    @Urgency NVARCHAR(20) = NULL,
    @DocumentTypeId UNIQUEIDENTIFIER = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @Mine BIT = 0,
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
    IF @Status NOT IN (N'Draft', N'Returned', N'PendingApproval', N'AwaitingIssue', N'Numbered', N'Issued') SET @Status = NULL;
    IF @Urgency NOT IN (N'Normal', N'Urgent', N'VeryUrgent', N'Flash') SET @Urgency = NULL;
    IF @SortOrder NOT IN (N'ASC', N'DESC') SET @SortOrder = N'DESC';
    SET @Mine = ISNULL(@Mine, 0);
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 200 SET @PageSize = 200;
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    DECLARE @Rows TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY, [SortAt] DATETIME2 NOT NULL, [CanViewContent] BIT NOT NULL);
    INSERT INTO @Rows ([Id], [SortAt], [CanViewContent])
    SELECT d.[Id], ISNULL(d.[UpdatedAtUtc], d.[CreatedAtUtc]), a.[CanViewContent]
    FROM [dbo].[fn_EOffice_OutgoingDocument_Access](@CurrentUserId) a
    JOIN [dbo].[EOffice_OutgoingDocuments] d ON d.[Id] = a.[DocumentId]
    WHERE (@LegalEntityId IS NULL OR d.[LegalEntityId] = @LegalEntityId)
      AND (@BookId IS NULL OR d.[BookId] = @BookId)
      AND (@Status IS NULL OR d.[Status] = @Status)
      AND (@Year IS NULL OR d.[Year] = @Year)
      AND (@Urgency IS NULL OR d.[Urgency] = @Urgency)
      AND (@DocumentTypeId IS NULL OR d.[DocumentTypeId] = @DocumentTypeId)
      -- Khoảng ngày: ngày ban hành nếu đã phát hành, ngày tạo dự thảo (giờ VN) nếu chưa.
      AND (@FromDate IS NULL OR ISNULL(d.[IssuedDate], CAST(DATEADD(HOUR, 7, d.[CreatedAtUtc]) AS DATE)) >= @FromDate)
      AND (@ToDate IS NULL OR ISNULL(d.[IssuedDate], CAST(DATEADD(HOUR, 7, d.[CreatedAtUtc]) AS DATE)) <= @ToDate)
      AND (@Mine = 0
           OR (d.[CreatedByUserId] = @CurrentUserId AND d.[Status] IN (N'Draft', N'Returned'))
           OR (a.[IsClerk] = 1 AND d.[Status] IN (N'AwaitingIssue', N'Numbered'))
           OR (d.[Status] = N'PendingApproval' AND EXISTS (
                SELECT 1 FROM [dbo].[EOffice_OutgoingDocumentApprovers] p
                WHERE p.[DocumentId] = d.[Id] AND p.[Status] = N'Pending' AND p.[UserId] = @CurrentUserId)))
      AND (@SearchTerm IS NULL
           OR d.[Summary] LIKE N'%' + @SearchTerm + N'%'
           OR d.[Symbol] LIKE N'%' + @SearchTerm + N'%'
           OR d.[ExternalRecipients] LIKE N'%' + @SearchTerm + N'%');

    SELECT @TotalCount = COUNT(1) FROM @Rows;

    SELECT d.[Id], d.[LegalEntityId], le.[Name] AS [LegalEntityName], d.[BookId], b.[Name] AS [BookName], b.[Kind] AS [BookKind],
           d.[DocumentTypeId], t.[Name] AS [DocumentTypeName], d.[Summary], d.[ExternalRecipients],
           d.[Urgency], d.[Confidentiality], d.[Status], d.[Round], d.[Year], d.[OutgoingNumber], d.[Symbol], d.[IssuedDate],
           x.[CanViewContent],
           d.[CreatedByUserId], cu.[FullName] AS [CreatedByName], d.[CreatedAtUtc], d.[UpdatedAtUtc],
           pa.[UserId] AS [PendingApproverUserId], pu.[FullName] AS [PendingApproverName],
           (SELECT COUNT(*) FROM [dbo].[EOffice_Attachments] f WHERE f.[OwnerType] = N'OutgoingDocument' AND f.[OwnerId] = d.[Id]) AS [AttachmentCount]
    FROM @Rows x
    JOIN [dbo].[EOffice_OutgoingDocuments] d ON d.[Id] = x.[Id]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = d.[LegalEntityId]
    JOIN [dbo].[EOffice_DocumentBooks] b ON b.[Id] = d.[BookId]
    JOIN [dbo].[EOffice_DocumentTypes] t ON t.[Id] = d.[DocumentTypeId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = d.[CreatedByUserId]
    LEFT JOIN [dbo].[EOffice_OutgoingDocumentApprovers] pa ON pa.[DocumentId] = d.[Id] AND pa.[Status] = N'Pending'
    LEFT JOIN [dbo].[Identity_Users] pu ON pu.[Id] = pa.[UserId]
    ORDER BY
        CASE WHEN @SortOrder = N'ASC' THEN x.[SortAt] END ASC,
        CASE WHEN @SortOrder = N'DESC' THEN x.[SortAt] END DESC,
        x.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_OutgoingDocument_StatusCounts]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BookId UNIQUEIDENTIFIER = NULL,
    @Year INT = NULL,
    @Urgency NVARCHAR(20) = NULL,
    @DocumentTypeId UNIQUEIDENTIFIER = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @Mine BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS NVARCHAR(30)) AS [Status], CAST(0 AS INT) AS [Count];
        RETURN;
    END;
    IF @Urgency NOT IN (N'Normal', N'Urgent', N'VeryUrgent', N'Flash') SET @Urgency = NULL;
    SET @Mine = ISNULL(@Mine, 0);
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');

    SELECT d.[Status], COUNT(1) AS [Count]
    FROM [dbo].[fn_EOffice_OutgoingDocument_Access](@CurrentUserId) a
    JOIN [dbo].[EOffice_OutgoingDocuments] d ON d.[Id] = a.[DocumentId]
    WHERE (@LegalEntityId IS NULL OR d.[LegalEntityId] = @LegalEntityId)
      AND (@BookId IS NULL OR d.[BookId] = @BookId)
      AND (@Year IS NULL OR d.[Year] = @Year)
      AND (@Urgency IS NULL OR d.[Urgency] = @Urgency)
      AND (@DocumentTypeId IS NULL OR d.[DocumentTypeId] = @DocumentTypeId)
      -- Khoảng ngày: ngày ban hành nếu đã phát hành, ngày tạo dự thảo (giờ VN) nếu chưa.
      AND (@FromDate IS NULL OR ISNULL(d.[IssuedDate], CAST(DATEADD(HOUR, 7, d.[CreatedAtUtc]) AS DATE)) >= @FromDate)
      AND (@ToDate IS NULL OR ISNULL(d.[IssuedDate], CAST(DATEADD(HOUR, 7, d.[CreatedAtUtc]) AS DATE)) <= @ToDate)
      AND (@Mine = 0
           OR (d.[CreatedByUserId] = @CurrentUserId AND d.[Status] IN (N'Draft', N'Returned'))
           OR (a.[IsClerk] = 1 AND d.[Status] IN (N'AwaitingIssue', N'Numbered'))
           OR (d.[Status] = N'PendingApproval' AND EXISTS (
                SELECT 1 FROM [dbo].[EOffice_OutgoingDocumentApprovers] p
                WHERE p.[DocumentId] = d.[Id] AND p.[Status] = N'Pending' AND p.[UserId] = @CurrentUserId)))
      AND (@SearchTerm IS NULL
           OR d.[Summary] LIKE N'%' + @SearchTerm + N'%'
           OR d.[Symbol] LIKE N'%' + @SearchTerm + N'%'
           OR d.[ExternalRecipients] LIKE N'%' + @SearchTerm + N'%')
    GROUP BY d.[Status];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_OutgoingDocument_Register]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @BookId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @BookId IS NULL OR @FromDate IS NULL OR @ToDate IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;

    SELECT d.[Id], d.[Year], d.[OutgoingNumber], d.[Symbol], d.[IssuedDate], t.[Name] AS [DocumentTypeName], d.[Summary],
           su.[FullName] AS [SignerName], d.[ExternalRecipients],
           (SELECT COUNT(*) FROM [dbo].[EOffice_OutgoingDocumentRecipients] r WHERE r.[DocumentId] = d.[Id]) AS [InternalRecipientCount],
           d.[Urgency], d.[Confidentiality], cu.[FullName] AS [CreatedByName], d.[Status]
    FROM [dbo].[fn_EOffice_OutgoingDocument_Access](@CurrentUserId) a
    JOIN [dbo].[EOffice_OutgoingDocuments] d ON d.[Id] = a.[DocumentId]
    JOIN [dbo].[EOffice_DocumentTypes] t ON t.[Id] = d.[DocumentTypeId]
    LEFT JOIN [dbo].[Identity_Users] su ON su.[Id] = d.[SignerUserId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = d.[CreatedByUserId]
    WHERE d.[BookId] = @BookId AND d.[Status] IN (N'Numbered', N'Issued') AND d.[IssuedDate] >= @FromDate AND d.[IssuedDate] <= @ToDate
    ORDER BY d.[Year], d.[OutgoingNumber], d.[Id];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Overview_GetCounts]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TodayFromUtc DATETIME2,
    @TodayToUtc DATETIME2
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @TodayFromUtc IS NULL OR @TodayToUtc IS NULL OR @TodayToUtc <= @TodayFromUtc
       OR DATEDIFF(HOUR, @TodayFromUtc, @TodayToUtc) > 48
        RETURN;

    DECLARE @Now DATETIME2 = SYSUTCDATETIME();

    DECLARE @CanMeeting BIT = CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.meeting.view')) THEN 1 ELSE 0 END;
    DECLARE @CanNewsfeed BIT = CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.newsfeed_post.view')) THEN 1 ELSE 0 END;
    DECLARE @CanStationery BIT = CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery_request.view')) THEN 1 ELSE 0 END;

    DECLARE @ReviewLe TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    INSERT INTO @ReviewLe SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.newsfeed_post.approve') a;
    INSERT INTO @ReviewLe SELECT m.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.newsfeed_post.manage') m
        WHERE NOT EXISTS (SELECT 1 FROM @ReviewLe x WHERE x.[LegalEntityId] = m.[LegalEntityId]);

    DECLARE @IssueLe TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    INSERT INTO @IssueLe SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery_request.approve') a;

    DECLARE @CanIncoming BIT = CASE WHEN EXISTS (
        SELECT 1 FROM [dbo].[Identity_Permissions] pm
        CROSS APPLY [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, pm.[Code]) a
        WHERE pm.[Code] IN (N'eoffice.incoming_doc.view', N'eoffice.incoming_doc.create', N'eoffice.incoming_doc.edit', N'eoffice.incoming_doc.approve'))
        THEN 1 ELSE 0 END;
    DECLARE @CanOutgoing BIT = CASE WHEN EXISTS (
        SELECT 1 FROM [dbo].[Identity_Permissions] pm
        CROSS APPLY [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, pm.[Code]) a
        WHERE pm.[Code] IN (N'eoffice.outgoing_doc.view', N'eoffice.outgoing_doc.create', N'eoffice.outgoing_doc.edit',
                            N'eoffice.outgoing_doc.approve', N'eoffice.outgoing_doc.manage'))
        THEN 1 ELSE 0 END;
    DECLARE @CanAssignIncoming BIT = CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.incoming_doc.approve')) THEN 1 ELSE 0 END;
    DECLARE @Today DATE = CAST(DATEADD(HOUR, 7, @Now) AS DATE);

    -- Văn bản đến "Cần tôi xử lý" (= GetPaged @Mine = 1): chủ trì hoặc phối hợp của lượt đang xử lý.
    DECLARE @IncomingMine TABLE ([DueDate] DATE NULL);
    IF @CanIncoming = 1
        INSERT INTO @IncomingMine ([DueDate])
        SELECT d.[DueDate]
        FROM [dbo].[fn_EOffice_IncomingDocument_Access](@CurrentUserId) a
        JOIN [dbo].[EOffice_IncomingDocuments] d ON d.[Id] = a.[DocumentId]
        WHERE d.[Status] = N'InProgress' AND EXISTS (
            SELECT 1 FROM [dbo].[EOffice_IncomingDocumentAssignments] s
            WHERE s.[DocumentId] = d.[Id] AND s.[Status] = N'Active'
              AND (s.[LeadUserId] = @CurrentUserId
                   OR EXISTS (SELECT 1 FROM [dbo].[EOffice_IncomingDocumentCoordinators] c
                              WHERE c.[AssignmentId] = s.[Id] AND c.[UserId] = @CurrentUserId)));

    DECLARE @StockLe TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    INSERT INTO @StockLe SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery.manage') a;

    SELECT
        @CanMeeting AS [CanMeeting],
        @CanNewsfeed AS [CanNewsfeed],
        CAST(CASE WHEN EXISTS (SELECT 1 FROM @ReviewLe) THEN 1 ELSE 0 END AS BIT) AS [CanReviewNewsfeed],
        @CanStationery AS [CanStationery],
        CAST(CASE WHEN EXISTS (SELECT 1 FROM @IssueLe) THEN 1 ELSE 0 END AS BIT) AS [CanIssueStationery],
        CAST(CASE WHEN EXISTS (SELECT 1 FROM @StockLe) THEN 1 ELSE 0 END AS BIT) AS [CanManageStationery],
        @CanIncoming AS [CanIncoming],
        CAST(@CanIncoming & @CanAssignIncoming AS BIT) AS [CanAssignIncoming],
        @CanOutgoing AS [CanOutgoing],

        CASE WHEN @CanMeeting = 0 THEN 0 ELSE (
            SELECT COUNT(*) FROM [dbo].[EOffice_CalendarEvents] e
            WHERE e.[Status] = N'Scheduled' AND e.[StartUtc] < @TodayToUtc AND e.[EndUtc] > @TodayFromUtc
              AND (e.[HostUserId] = @CurrentUserId OR e.[CreatedByUserId] = @CurrentUserId
                   OR EXISTS (SELECT 1 FROM [dbo].[EOffice_CalendarParticipants] p WHERE p.[EventId] = e.[Id] AND p.[UserId] = @CurrentUserId))
              AND NOT EXISTS (SELECT 1 FROM [dbo].[EOffice_CalendarParticipants] d
                              WHERE d.[EventId] = e.[Id] AND d.[UserId] = @CurrentUserId AND d.[Response] = N'Declined')
        ) END AS [MeetingsToday],

        CASE WHEN @CanMeeting = 0 THEN 0 ELSE (
            SELECT COUNT(*) FROM [dbo].[EOffice_CalendarEvents] e
            JOIN [dbo].[EOffice_CalendarParticipants] p ON p.[EventId] = e.[Id] AND p.[UserId] = @CurrentUserId
            WHERE e.[Status] = N'Scheduled' AND e.[EndUtc] > @Now AND p.[Response] = N'Pending'
              AND e.[HostUserId] <> @CurrentUserId
        ) END AS [PendingInvitations],

        CASE WHEN @CanNewsfeed = 0 THEN 0 ELSE (
            SELECT COUNT(*) FROM [dbo].[EOffice_NewsfeedPosts] p
            WHERE (p.[Status] = N'Published' OR (p.[Status] = N'Scheduled' AND p.[PublishAtUtc] <= @Now))
              AND p.[RequireReadConfirm] = 1
              AND NOT EXISTS (SELECT 1 FROM [dbo].[EOffice_NewsfeedReadConfirmations] rc WHERE rc.[PostId] = p.[Id] AND rc.[UserId] = @CurrentUserId)
              AND EXISTS (SELECT 1 FROM [dbo].[fn_EOffice_Newsfeed_InAudience](p.[Id], @CurrentUserId))
        ) END AS [UnconfirmedPosts],

        (SELECT COUNT(*) FROM [dbo].[EOffice_NewsfeedPosts] p
         WHERE p.[Status] = N'Pending' AND p.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @ReviewLe)) AS [NewsfeedReviewPending],

        CASE WHEN @CanStationery = 0 THEN 0 ELSE (
            SELECT COUNT(*) FROM [dbo].[EOffice_StationeryRequests] r
            WHERE r.[RequesterUserId] = @CurrentUserId AND r.[Status] = N'Submitted'
        ) END AS [StationeryMyPending],

        (SELECT COUNT(*) FROM [dbo].[EOffice_StationeryRequests] r
         WHERE r.[Status] = N'Submitted' AND r.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @IssueLe)) AS [StationeryToIssue],

        (SELECT COUNT(*) FROM [dbo].[EOffice_StationeryItems] i
         WHERE i.[IsActive] = 1 AND i.[MinStock] > 0 AND i.[OnHand] < i.[MinStock]
           AND i.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @StockLe)) AS [StationeryLowStock],

        (SELECT COUNT(*) FROM @IncomingMine) AS [IncomingMine],
        (SELECT COUNT(*) FROM @IncomingMine WHERE [DueDate] < @Today) AS [IncomingMineOverdue],

        -- Văn bản đến chờ phân công ở pháp nhân tôi là lãnh đạo phân công (= GetPaged @Status = 'AwaitingAssignment', phần IsLeader).
        CASE WHEN @CanAssignIncoming = 0 OR @CanIncoming = 0 THEN 0 ELSE (
            SELECT COUNT(*) FROM [dbo].[fn_EOffice_IncomingDocument_Access](@CurrentUserId) a
            JOIN [dbo].[EOffice_IncomingDocuments] d ON d.[Id] = a.[DocumentId]
            WHERE a.[IsLeader] = 1 AND d.[Status] = N'AwaitingAssignment'
        ) END AS [IncomingToAssign],

        -- Văn bản đi "Cần tôi xử lý" (= GetPaged @Mine = 1): dự thảo / bị trả lại của tôi, chờ tôi duyệt, chờ tôi (văn thư) phát hành.
        CASE WHEN @CanOutgoing = 0 THEN 0 ELSE (
            SELECT COUNT(*) FROM [dbo].[fn_EOffice_OutgoingDocument_Access](@CurrentUserId) a
            JOIN [dbo].[EOffice_OutgoingDocuments] d ON d.[Id] = a.[DocumentId]
            WHERE (d.[CreatedByUserId] = @CurrentUserId AND d.[Status] IN (N'Draft', N'Returned'))
               OR (a.[IsClerk] = 1 AND d.[Status] IN (N'AwaitingIssue', N'Numbered'))
               OR (d.[Status] = N'PendingApproval' AND EXISTS (
                    SELECT 1 FROM [dbo].[EOffice_OutgoingDocumentApprovers] p
                    WHERE p.[DocumentId] = d.[Id] AND p.[Status] = N'Pending' AND p.[UserId] = @CurrentUserId))
        ) END AS [OutgoingMine];
END;
GO

PRINT '--- Migration 20261215_0220 done ---';
GO
