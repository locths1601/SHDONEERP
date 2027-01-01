-- =========================================================================
-- Migration: 20261213_0208_EOfficeOverview
-- Mục đích: Tổng quan Văn phòng số (EO-15, SPEC Nền tảng §3 TQ-01..TQ-04) — phần làm được với các phân hệ đã có
--   (Lịch công tác, Bảng tin, Văn phòng phẩm). Văn thư (EO-02..08) và Đặt xe (EO-12, đang tạm dừng) thêm cột khi làm.
--   1. SP sp_EOffice_Overview_GetCounts: các ô đếm của người đang dùng, đọc trong MỘT SP (TQ-01). Mỗi ô chỉ đếm khi
--      người dùng có quyền tương ứng (ở ít nhất một pháp nhân); kèm cờ quyền để giao diện ẩn ô không liên quan.
--      Điều kiện đếm khớp đúng danh sách mà ô dẫn tới:
--        MeetingsToday          = lịch của tôi (view Mine, sp_EOffice_Calendar_Event_GetRange) trong khoảng hôm nay, trừ lịch tôi đã từ chối
--        PendingInvitations     = lời mời họp sắp tới tôi chưa trả lời
--        UnconfirmedPosts       = bài Bảng tin cần xác nhận đã đọc mà tôi chưa xác nhận (= GetFeed @OnlyUnconfirmed = 1)
--        NewsfeedReviewPending  = bài chờ duyệt ở pháp nhân tôi duyệt / quản trị (= GetReviewQueue @Status = 'Pending')
--        StationeryMyPending    = đề nghị VPP của tôi đang chờ cấp
--        StationeryToIssue      = đề nghị VPP chờ tôi cấp (= Request_GetPaged @View = 'All', @Status = 'Submitted')
--        StationeryLowStock     = mặt hàng đang dùng dưới tồn tối thiểu ở pháp nhân tôi quản lý kho
--   2. Màn hình (System_Features) eoffice.overview — /eoffice/overview.
-- Quyền: không thêm mã mới; endpoint mở cho người có một trong các quyền xem của Văn phòng số (RequireAnyPermission).
-- Safety: Idempotent (CREATE OR ALTER / MERGE), không NOLOCK, không dynamic SQL.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261213_0208: EOffice overview ---';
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

    DECLARE @StockLe TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    INSERT INTO @StockLe SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.stationery.manage') a;

    SELECT
        @CanMeeting AS [CanMeeting],
        @CanNewsfeed AS [CanNewsfeed],
        CAST(CASE WHEN EXISTS (SELECT 1 FROM @ReviewLe) THEN 1 ELSE 0 END AS BIT) AS [CanReviewNewsfeed],
        @CanStationery AS [CanStationery],
        CAST(CASE WHEN EXISTS (SELECT 1 FROM @IssueLe) THEN 1 ELSE 0 END AS BIT) AS [CanIssueStationery],
        CAST(CASE WHEN EXISTS (SELECT 1 FROM @StockLe) THEN 1 ELSE 0 END AS BIT) AS [CanManageStationery],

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
           AND i.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @StockLe)) AS [StationeryLowStock];
END;
GO

-- =========================================================================
-- Màn hình
-- =========================================================================
IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL
BEGIN
    DECLARE @Features TABLE ([Id] UNIQUEIDENTIFIER, [Code] NVARCHAR(100), [Name] NVARCHAR(200), [Description] NVARCHAR(500),
                             [RoutePath] NVARCHAR(200), [ApiEndpoint] NVARCHAR(250), [ComponentKey] NVARCHAR(100), [Icon] NVARCHAR(100),
                             [OrderIndex] INT, [SupportedActions] NVARCHAR(500));
    INSERT INTO @Features VALUES
    ('E1000000-0000-0000-0000-000000007000', 'eoffice.overview', N'Tổng quan Văn phòng số', N'Việc của tôi hôm nay: lịch, bài cần xác nhận đọc, phiếu chờ duyệt, tồn kho văn phòng phẩm',
     '/eoffice/overview', '/api/v1/eoffice/overview/counts', 'EOfficeOverviewPage', 'LayoutDashboard', 0, '["view"]');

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

PRINT '--- Migration 20261213_0208 xong ---';
GO
