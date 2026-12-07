-- =========================================================================
-- MIGRATION: 20261206_0185_TaskReportTrend.sql
-- Module: TASK — Báo cáo công việc (/tasks/reports), giai đoạn 2: chuỗi xu hướng cho tab "Tổng quan".
--
-- sp_Task_Report_GetTrend: tổng của cả nhóm (mọi người trong phạm vi xem) theo @Periods kỳ liên tiếp,
-- kỳ mới nhất là kỳ chứa @AnchorDate. Các kỳ nối nhau bằng fn_Task_ReportPeriod (migration 0184):
-- kỳ trước của kỳ i là kỳ i + 1, nên kỳ Ngày bỏ qua T7/CN như báo cáo kỳ.
-- Định nghĩa chỉ số giống hệt sp_Task_Report_GetPeriod (0184); kỳ mới nhất đang diễn ra chỉ tính tới hôm nay.
--
-- Result: một dòng mỗi kỳ, [PeriodIndex] 0 = kỳ mới nhất, sắp xếp từ cũ đến mới.
-- Phụ thuộc: 0042 (Task_*, fn_Task_VisibleTasks, fn_Task_VisibleUsers, fn_Task_UserProfile), 0184 (fn_Task_ReportPeriod).
-- Safety: Idempotent (CREATE OR ALTER). Không NOLOCK, không SQL động. @Periods giới hạn 2..12.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261206_0185: Task report trend ---';
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Task_Report_GetTrend]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @PeriodType NVARCHAR(10) = N'Week',    -- Day | Week | Month
    @AnchorDate DATE = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,
    @UserId UNIQUEIDENTIFIER = NULL,
    @Periods INT = 8,
    @AsOfDate DATE = NULL                  -- chỉ dùng cho test; mặc định hôm nay (giờ Việt Nam)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = ISNULL(@AsOfDate, CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE));
    IF @Periods IS NULL OR @Periods < 2 SET @Periods = 2;
    IF @Periods > 12 SET @Periods = 12;

    -- Khung các kỳ: kỳ 0 lấy khoảng hiệu lực (đang diễn ra → tới hôm nay), các kỳ cũ hơn lấy trọn kỳ.
    CREATE TABLE #K ([PeriodIndex] INT NOT NULL PRIMARY KEY, [F] DATE NOT NULL, [T] DATE NOT NULL, [FullTo] DATE NOT NULL,
                     [OvF] DATE NOT NULL, [Snap] DATE NOT NULL);

    DECLARE @i INT = 0, @Anchor DATE = @AnchorDate, @CurFrom DATE, @CurTo DATE, @PrevFrom DATE, @PrevTo DATE, @CurEffTo DATE, @T DATE;
    WHILE @i < @Periods
    BEGIN
        SELECT @CurFrom = [CurFrom], @CurTo = [CurTo], @PrevFrom = [PrevFrom], @PrevTo = [PrevTo], @CurEffTo = [CurEffTo]
        FROM [dbo].[fn_Task_ReportPeriod](@PeriodType, @Anchor, @Today);

        SET @T = CASE WHEN @i = 0 THEN @CurEffTo ELSE @CurTo END;
        INSERT INTO #K ([PeriodIndex], [F], [T], [FullTo], [OvF], [Snap])
        VALUES (@i, @CurFrom, @T, @CurTo, @PrevTo, CASE WHEN @T < @Today THEN @T ELSE @Today END);

        SET @Anchor = @PrevFrom;
        SET @i += 1;
    END;

    SELECT v.[TaskId] INTO #Vis FROM [dbo].[fn_Task_VisibleTasks](@CurrentUserId) v;

    SELECT p.[UserId]
    INTO #Users
    FROM [dbo].[fn_Task_VisibleUsers](@CurrentUserId) vu
    JOIN [dbo].[fn_Task_UserProfile](@Today) p ON p.[UserId] = vu.[UserId]
    WHERE (@OrgUnitId IS NULL OR p.[OrgUnitId] = @OrgUnitId)
      AND (@UserId IS NULL OR p.[UserId] = @UserId);

    SELECT t.[Status], t.[PlannedDate], t.[DueDate], CASE WHEN t.[Status] = N'Done' THEN t.[CompletedDate] END AS [DoneDate]
    INTO #T
    FROM [dbo].[Task_Tasks] t
    JOIN #Vis v ON v.[TaskId] = t.[Id]
    JOIN #Users u ON u.[UserId] = t.[AssigneeUserId]
    WHERE t.[Status] <> N'Cancelled';

    SELECT k.[PeriodIndex],
        ISNULL(SUM(CASE WHEN t.[PlannedDate] BETWEEN k.[F] AND k.[T] THEN 1 ELSE 0 END), 0) AS [Planned],
        ISNULL(SUM(CASE WHEN t.[PlannedDate] BETWEEN k.[F] AND k.[T] AND t.[DoneDate] <= k.[T] THEN 1 ELSE 0 END), 0) AS [PlanDone],
        ISNULL(SUM(CASE WHEN t.[DoneDate] BETWEEN k.[F] AND k.[T] THEN 1 ELSE 0 END), 0) AS [Done],
        ISNULL(SUM(CASE WHEN t.[DoneDate] BETWEEN k.[F] AND k.[T] AND t.[DueDate] IS NOT NULL THEN 1 ELSE 0 END), 0) AS [DueDone],
        ISNULL(SUM(CASE WHEN t.[DoneDate] BETWEEN k.[F] AND k.[T] AND t.[DoneDate] <= t.[DueDate] THEN 1 ELSE 0 END), 0) AS [OnTime],
        ISNULL(SUM(CASE WHEN t.[DueDate] >= k.[OvF] AND t.[DueDate] < k.[T] AND t.[DueDate] < @Today
                         AND (t.[DoneDate] IS NULL OR t.[DoneDate] > t.[DueDate]) THEN 1 ELSE 0 END), 0) AS [NewOverdue],
        ISNULL(SUM(CASE WHEN t.[DueDate] < k.[Snap] AND (t.[DoneDate] IS NULL OR t.[DoneDate] > k.[Snap]) THEN 1 ELSE 0 END), 0) AS [Overdue]
    INTO #Stat
    FROM #K k
    LEFT JOIN #T t ON 1 = 1
    GROUP BY k.[PeriodIndex];

    SELECT k.[PeriodIndex], ISNULL(SUM(l.[Hours]), 0) AS [Hours]
    INTO #Log
    FROM #K k
    LEFT JOIN ([dbo].[Task_TaskWorkLogs] l
               JOIN #Vis v ON v.[TaskId] = l.[TaskId]
               JOIN #Users u ON u.[UserId] = l.[CreatedByUserId])
        ON l.[LogDate] BETWEEN k.[F] AND k.[T]
    GROUP BY k.[PeriodIndex];

    SELECT k.[PeriodIndex], k.[F] AS [FromDate], k.[FullTo] AS [ToDate], k.[T] AS [EffectiveTo],
        s.[Planned], s.[PlanDone], s.[Done], s.[DueDone], s.[OnTime], s.[NewOverdue], s.[Overdue], l.[Hours],
        CASE WHEN s.[Planned] = 0 THEN NULL ELSE CAST(ROUND(s.[PlanDone] * 100.0 / s.[Planned], 0) AS INT) END AS [CompletionRate],
        CASE WHEN s.[DueDone] = 0 THEN NULL ELSE CAST(ROUND(s.[OnTime] * 100.0 / s.[DueDone], 0) AS INT) END AS [OnTimeRate]
    FROM #K k
    JOIN #Stat s ON s.[PeriodIndex] = k.[PeriodIndex]
    JOIN #Log l ON l.[PeriodIndex] = k.[PeriodIndex]
    ORDER BY k.[PeriodIndex] DESC;

    DROP TABLE #Log; DROP TABLE #Stat; DROP TABLE #T; DROP TABLE #Users; DROP TABLE #Vis; DROP TABLE #K;
END;
GO

PRINT '--- Migration 20261206_0185 completed ---';
GO
