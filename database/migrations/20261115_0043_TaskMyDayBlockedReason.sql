-- =========================================================================
-- MIGRATION: 20261115_0043_TaskMyDayBlockedReason.sql
-- Module: TASK — nâng cấp UI/UX "Hôm nay của tôi"
-- Mô tả: sp_Task_MyDay_Get trả thêm BlockedReason, ReturnCount, LastReviewNote cho từng việc
--        (phục vụ thẻ việc hiển thị khó khăn/nhận xét và tóm tắt báo cáo ngày).
-- Safety: CREATE OR ALTER — idempotent; logic phạm vi dữ liệu giữ nguyên như 0042.
-- =========================================================================
PRINT '--- Migration 20261115_0043: Task MyDay BlockedReason ---';
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Task_MyDay_Get]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @Date DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);
    IF @Date IS NULL SET @Date = @Today;

    IF NOT EXISTS (SELECT 1 FROM [dbo].[fn_Task_AccessContext](@CurrentUserId))
        SET @CurrentUserId = NULL;

    DECLARE @PrevLogDate DATE = (
        SELECT MAX(l.[LogDate]) FROM [dbo].[Task_TaskWorkLogs] l
        JOIN [dbo].[Task_Tasks] t ON t.[Id] = l.[TaskId] AND t.[IsDeleted] = 0
        WHERE l.[CreatedByUserId] = @CurrentUserId AND l.[LogDate] < @Date);

    -- Result 1: tóm tắt
    SELECT
        @Date AS [Date],
        @PrevLogDate AS [PreviousLogDate],
        (SELECT COUNT(1) FROM [dbo].[Task_Tasks] t WHERE t.[AssigneeUserId] = @CurrentUserId AND t.[IsDeleted] = 0 AND t.[PlannedDate] = @Date AND t.[Status] <> N'Cancelled') AS [TodayCount],
        (SELECT COUNT(1) FROM [dbo].[Task_Tasks] t WHERE t.[AssigneeUserId] = @CurrentUserId AND t.[IsDeleted] = 0 AND t.[PlannedDate] = @Date AND t.[Status] = N'Done') AS [TodayDoneCount],
        (SELECT COUNT(1) FROM [dbo].[Task_Tasks] t WHERE t.[AssigneeUserId] = @CurrentUserId AND t.[IsDeleted] = 0 AND t.[Status] NOT IN (N'Done', N'Cancelled') AND t.[DueDate] < @Date) AS [OverdueCount],
        (SELECT COUNT(1) FROM [dbo].[Task_Tasks] t WHERE t.[AssigneeUserId] = @CurrentUserId AND t.[IsDeleted] = 0 AND t.[Status] = N'Blocked') AS [BlockedCount],
        (SELECT COUNT(1) FROM [dbo].[Task_Tasks] t WHERE t.[ReviewerUserId] = @CurrentUserId AND t.[IsDeleted] = 0 AND t.[Status] = N'InReview') AS [PendingMyReviewCount],
        (SELECT COUNT(1) FROM [dbo].[Task_Tasks] t WHERE t.[ApproverUserId] = @CurrentUserId AND t.[IsDeleted] = 0 AND t.[Status] = N'PendingApproval') AS [PendingMyApprovalCount],
        ISNULL((SELECT SUM(l.[Hours]) FROM [dbo].[Task_TaskWorkLogs] l WHERE l.[CreatedByUserId] = @CurrentUserId AND l.[LogDate] = @Date), 0) AS [LoggedHoursToday];

    -- Result 2: việc của tôi cho ngày (Today) + việc mở từ trước (CarryOver / Overdue)
    SELECT
        t.[Id], t.[Code], t.[Title], t.[Priority], t.[Status], t.[Session], t.[PlannedDate], t.[DueDate],
        t.[ProgressPercent], t.[EstimatedHours], t.[Source], t.[RowVersion],
        t.[BlockedReason], t.[ReturnCount], t.[LastReviewNote],
        pc.[DisplayName] AS [PrimaryContactName], pc.[EntityType] AS [PrimaryContactType],
        ISNULL((SELECT SUM(l.[Hours]) FROM [dbo].[Task_TaskWorkLogs] l WHERE l.[TaskId] = t.[Id] AND l.[LogDate] = @Date), 0) AS [LoggedHoursToday],
        CAST(CASE WHEN t.[Status] NOT IN (N'Done', N'Cancelled') AND t.[DueDate] < @Date THEN 1 ELSE 0 END AS BIT) AS [IsOverdue],
        CASE
            WHEN t.[PlannedDate] = @Date THEN N'Today'
            WHEN t.[DueDate] < @Date THEN N'Overdue'
            ELSE N'CarryOver'
        END AS [Bucket]
    FROM [dbo].[Task_Tasks] t
    OUTER APPLY (
        SELECT TOP 1 r.[DisplayName], r.[EntityType] FROM [dbo].[Task_TaskRelations] r
        WHERE r.[TaskId] = t.[Id] AND r.[Role] = N'PrimaryContact'
    ) pc
    WHERE t.[AssigneeUserId] = @CurrentUserId AND t.[IsDeleted] = 0
      AND (
            (t.[PlannedDate] = @Date AND t.[Status] <> N'Cancelled')
         OR (t.[PlannedDate] < @Date AND t.[Status] NOT IN (N'Done', N'Cancelled'))
      )
    ORDER BY
        CASE t.[Session] WHEN N'Morning' THEN 1 WHEN N'Afternoon' THEN 2 ELSE 3 END,
        CASE t.[Priority] WHEN N'Urgent' THEN 4 WHEN N'High' THEN 3 WHEN N'Normal' THEN 2 ELSE 1 END DESC,
        t.[Code];

    -- Result 3: nhật ký ngày làm việc gần nhất trước đó ("hôm trước tôi đã làm gì")
    SELECT l.[Id], l.[TaskId], t.[Code] AS [TaskCode], t.[Title] AS [TaskTitle], t.[Status] AS [TaskStatus],
           l.[LogDate], l.[Hours], l.[ProgressPercent], l.[Content], l.[Difficulty], l.[NextPlan], l.[CreatedAtUtc]
    FROM [dbo].[Task_TaskWorkLogs] l
    JOIN [dbo].[Task_Tasks] t ON t.[Id] = l.[TaskId] AND t.[IsDeleted] = 0
    WHERE l.[CreatedByUserId] = @CurrentUserId AND l.[LogDate] = @PrevLogDate
    ORDER BY l.[CreatedAtUtc];
END;
GO

PRINT '--- Migration 20261115_0043 completed ---';
GO
