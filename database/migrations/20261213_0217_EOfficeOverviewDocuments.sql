-- =========================================================================
-- MIGRATION: 20261213_0217_EOfficeOverviewDocuments.sql
-- Module: EOFFICE — Tổng quan: ô Văn thư (ticket EO-15, phần còn chờ EO-04..06)
-- Mô tả: sp_EOffice_Overview_GetCounts (0208) thêm các ô, mỗi ô khớp đúng danh sách nó dẫn tới:
--   IncomingMine         = văn bản đến "Cần tôi xử lý" (sp_EOffice_IncomingDocument_GetPaged @Mine = 1)
--   IncomingMineOverdue  = trong số đó, đã quá hạn (@Mine = 1, @Status = 'Overdue')
--   IncomingToAssign     = văn bản đến chờ phân công ở pháp nhân tôi có quyền eoffice.incoming_doc.approve
--   OutgoingMine         = văn bản đi "Cần tôi xử lý" (sp_EOffice_OutgoingDocument_GetPaged @Mine = 1)
--   kèm cờ CanIncoming / CanAssignIncoming / CanOutgoing (cùng bộ quyền mà endpoint danh sách đòi).
-- Quyền: không thêm mã mới. Các ô cũ giữ nguyên.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261213_0217: EOffice overview documents ---';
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
               OR (a.[IsClerk] = 1 AND d.[Status] = N'AwaitingIssue')
               OR (d.[Status] = N'PendingApproval' AND EXISTS (
                    SELECT 1 FROM [dbo].[EOffice_OutgoingDocumentApprovers] p
                    WHERE p.[DocumentId] = d.[Id] AND p.[Status] = N'Pending' AND p.[UserId] = @CurrentUserId))
        ) END AS [OutgoingMine];
END;
GO

PRINT '--- Migration 20261213_0217 done ---';
GO
