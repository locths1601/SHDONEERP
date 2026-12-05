-- =========================================================================
-- MIGRATION: 20261118_0044_TaskAttentionReminders.sql
-- Module: TASK — Nhắc việc "Cần chú ý" (UI V1.2)
-- Mô tả:
--   sp_Task_Attention_Get(@CurrentUserId): danh sách nhắc việc hợp nhất, xếp theo mức độ:
--     Của tôi   : MyOverdue, MyBlocked, MyReturned, MyDueToday, MyStale (đang làm ≥ 2 ngày chưa ghi nhật ký)
--     Chờ tôi   : ReviewWaiting, ApprovalWaiting (kèm số ngày đã chờ)
--     Nhóm tôi  : TeamOverdue, TeamBlocked (cấp dưới đệ quy theo quản lý trực tiếp)
--   Result 1: số lượng theo loại · Result 2: tối đa 60 mục chi tiết.
-- Safety: CREATE OR ALTER — idempotent; fail-closed khi user NULL/Inactive (fn_Task_AccessContext).
-- =========================================================================
PRINT '--- Migration 20261118_0044: Task Attention Reminders ---';
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Task_Attention_Get]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @StaleDays INT = 2
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);
    IF @StaleDays IS NULL OR @StaleDays < 1 SET @StaleDays = 2;

    IF NOT EXISTS (SELECT 1 FROM [dbo].[fn_Task_AccessContext](@CurrentUserId))
        SET @CurrentUserId = NULL;

    SELECT s.[UserId] INTO #Team FROM [dbo].[fn_Task_SubordinateUsers](@CurrentUserId) s;

    ;WITH lastlog AS (
        SELECT l.[TaskId], MAX(l.[LogDate]) AS [LastLogDate]
        FROM [dbo].[Task_TaskWorkLogs] l
        GROUP BY l.[TaskId]
    ),
    base AS (
        SELECT t.*, ll.[LastLogDate],
               CAST(COALESCE(ll.[LastLogDate], CAST(SWITCHOFFSET(CAST(ISNULL(t.[StartedAtUtc], t.[CreatedAtUtc]) AS DATETIMEOFFSET), '+07:00') AS DATE)) AS DATE) AS [LastActivityDate]
        FROM [dbo].[Task_Tasks] t
        LEFT JOIN lastlog ll ON ll.[TaskId] = t.[Id]
        WHERE t.[IsDeleted] = 0 AND t.[Status] NOT IN (N'Done', N'Cancelled')
    ),
    items AS (
        -- ---------- Của tôi
        SELECT N'MyOverdue' AS [Kind], 1 AS [Severity], b.[Id] AS [TaskId], DATEDIFF(DAY, b.[DueDate], @Today) AS [Days], CAST(NULL AS NVARCHAR(2000)) AS [Detail]
        FROM base b WHERE b.[AssigneeUserId] = @CurrentUserId AND b.[DueDate] < @Today
          AND b.[Status] NOT IN (N'InReview', N'PendingApproval') -- đã nộp: bóng nằm ở người duyệt
        UNION ALL
        SELECT N'MyBlocked', 1, b.[Id], DATEDIFF(DAY, CAST(ISNULL(b.[UpdatedAtUtc], b.[CreatedAtUtc]) AS DATE), @Today), b.[BlockedReason]
        FROM base b WHERE b.[AssigneeUserId] = @CurrentUserId AND b.[Status] = N'Blocked'
        UNION ALL
        SELECT N'MyReturned', 1, b.[Id], b.[ReturnCount], b.[LastReviewNote]
        FROM base b WHERE b.[AssigneeUserId] = @CurrentUserId AND b.[Status] = N'InProgress' AND b.[ReturnCount] > 0
          AND EXISTS (SELECT 1 FROM [dbo].[Task_TaskHistories] h
                      WHERE h.[TaskId] = b.[Id] AND h.[Action] IN (N'ReviewReturned', N'Rejected')
                        AND h.[CreatedAtUtc] = (SELECT MAX(h2.[CreatedAtUtc]) FROM [dbo].[Task_TaskHistories] h2 WHERE h2.[TaskId] = b.[Id]))
        UNION ALL
        SELECT N'MyDueToday', 2, b.[Id], 0, NULL
        FROM base b WHERE b.[AssigneeUserId] = @CurrentUserId AND b.[DueDate] = @Today AND b.[Status] NOT IN (N'InReview', N'PendingApproval')
        UNION ALL
        SELECT N'MyStale', 3, b.[Id], DATEDIFF(DAY, b.[LastActivityDate], @Today), NULL
        FROM base b WHERE b.[AssigneeUserId] = @CurrentUserId AND b.[Status] = N'InProgress'
          AND DATEDIFF(DAY, b.[LastActivityDate], @Today) >= @StaleDays
          AND (b.[DueDate] IS NULL OR b.[DueDate] >= @Today)
        -- ---------- Chờ tôi xử lý
        UNION ALL
        SELECT N'ReviewWaiting', CASE WHEN DATEDIFF(DAY, CAST(b.[SubmittedAtUtc] AS DATE), @Today) >= 2 THEN 1 ELSE 2 END, b.[Id],
               DATEDIFF(DAY, CAST(ISNULL(b.[SubmittedAtUtc], b.[UpdatedAtUtc]) AS DATE), @Today), b.[ResultSummary]
        FROM base b WHERE b.[ReviewerUserId] = @CurrentUserId AND b.[Status] = N'InReview'
        UNION ALL
        SELECT N'ApprovalWaiting', CASE WHEN DATEDIFF(DAY, CAST(ISNULL(b.[UpdatedAtUtc], b.[SubmittedAtUtc]) AS DATE), @Today) >= 2 THEN 1 ELSE 2 END, b.[Id],
               DATEDIFF(DAY, CAST(ISNULL(b.[UpdatedAtUtc], b.[SubmittedAtUtc]) AS DATE), @Today), b.[ResultSummary]
        FROM base b WHERE b.[ApproverUserId] = @CurrentUserId AND b.[Status] = N'PendingApproval'
        -- ---------- Nhóm của tôi (cấp dưới)
        UNION ALL
        SELECT N'TeamBlocked', 2, b.[Id], DATEDIFF(DAY, CAST(ISNULL(b.[UpdatedAtUtc], b.[CreatedAtUtc]) AS DATE), @Today), b.[BlockedReason]
        FROM base b JOIN #Team tm ON tm.[UserId] = b.[AssigneeUserId] WHERE b.[Status] = N'Blocked'
        UNION ALL
        SELECT N'TeamOverdue', 2, b.[Id], DATEDIFF(DAY, b.[DueDate], @Today), NULL
        FROM base b JOIN #Team tm ON tm.[UserId] = b.[AssigneeUserId] WHERE b.[DueDate] < @Today
          AND b.[Status] NOT IN (N'InReview', N'PendingApproval')
    ),
    -- Mỗi việc chỉ nhắc 1 lần với lý do nghiêm trọng nhất.
    ranked AS (
        SELECT i.*, ROW_NUMBER() OVER (PARTITION BY i.[TaskId] ORDER BY i.[Severity],
                    CASE i.[Kind] WHEN N'MyBlocked' THEN 1 WHEN N'MyReturned' THEN 2 WHEN N'MyOverdue' THEN 3
                                  WHEN N'ReviewWaiting' THEN 4 WHEN N'ApprovalWaiting' THEN 5 WHEN N'TeamBlocked' THEN 6
                                  WHEN N'TeamOverdue' THEN 7 WHEN N'MyDueToday' THEN 8 ELSE 9 END) AS [PerTask]
        FROM items i
    )
    SELECT r.[Kind], r.[Severity], r.[TaskId], r.[Days], r.[Detail],
           ROW_NUMBER() OVER (ORDER BY r.[Severity], r.[Days] DESC, r.[TaskId]) AS [Rn]
    INTO #Items
    FROM ranked r
    WHERE r.[PerTask] = 1;

    -- Result 1: số lượng theo loại
    SELECT [Kind], COUNT(1) AS [Count] FROM #Items GROUP BY [Kind];

    -- Result 2: chi tiết (tối đa 60)
    SELECT TOP (60)
        i.[Kind], i.[Severity], i.[Days], i.[Detail],
        t.[Id] AS [TaskId], t.[Code], t.[Title], t.[Status], t.[Priority], t.[Session], t.[PlannedDate], t.[DueDate],
        t.[ProgressPercent], t.[ReturnCount], t.[RowVersion],
        t.[AssigneeUserId], au.[FullName] AS [AssigneeName],
        pc.[DisplayName] AS [PrimaryContactName]
    FROM #Items i
    JOIN [dbo].[Task_Tasks] t ON t.[Id] = i.[TaskId]
    JOIN [dbo].[Identity_Users] au ON au.[Id] = t.[AssigneeUserId]
    OUTER APPLY (
        SELECT TOP 1 r.[DisplayName] FROM [dbo].[Task_TaskRelations] r
        WHERE r.[TaskId] = t.[Id] AND r.[Role] = N'PrimaryContact'
    ) pc
    ORDER BY i.[Rn];

    DROP TABLE #Items;
    DROP TABLE #Team;
END;
GO

PRINT '--- Migration 20261118_0044 completed ---';
GO
