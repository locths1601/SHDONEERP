-- =========================================================================
-- MIGRATION: 20261206_0184_TaskReportPeriodMetricsFix.sql
-- Module: TASK — Báo cáo công việc theo kỳ (/tasks/reports), giai đoạn 1: sửa logic số liệu.
--
-- Sửa sp_Task_Report_GetPeriod của migration 0042 (không sửa file cũ):
--   L1  Nhãn "Chưa có dữ liệu" bỏ qua việc quá hạn tồn → người có quá hạn mà không làm gì bị che.
--       Nay: chỉ "NoData" khi không có hoạt động, không quá hạn tồn và không việc đang vướng.
--   L2  Tách chỉ số TỒN (quá hạn tại cuối kỳ: PrevOverdue/CurOverdue) và PHÁT SINH
--       (việc mới chuyển sang quá hạn trong kỳ: PrevNewOverdue/CurNewOverdue).
--   L3  Kỳ Tuần/Tháng đang diễn ra: so cùng số ngày đã qua của kỳ trước (IsInProgress,
--       CurrentEffectiveTo, PreviousEffectiveTo). Chỉ số phát sinh tính trên khoảng hiệu lực này.
--   L4  Kỳ Ngày: so với NGÀY LÀM VIỆC trước đó (T2–T6, cùng quy ước Workload), không phải hôm qua theo lịch.
--       Ngày lễ trong lịch làm việc chưa xét — TBD PO.
--   L5  BlockedNow (việc đang vướng) chỉ có nghĩa khi kỳ hiện tại chứa hôm nay; kỳ đã qua trả NULL.
--   L6  Tỷ lệ đúng hạn chỉ tính trên việc xong CÓ hạn (mẫu số PrevDueDone/CurDueDone).
--   L7  Thêm tỷ lệ hoàn thành kế hoạch: trong số việc kế hoạch của kỳ, bao nhiêu việc xong trước cuối kỳ.
--   L8  Xu hướng theo tỷ lệ đúng hạn chỉ xét khi cả hai kỳ có ≥ @MinRateSample việc xong có hạn.
--       Trả thêm TrendReason để giao diện giải thích nhãn.
--   L9  Ẩn tài khoản không có hồ sơ nhân sự (tài khoản hệ thống / dev) KHI không có hoạt động nào.
--   L11 Bỏ 3 result set chi tiết (nhật ký, việc, khó khăn của MỌI người) khỏi SP kỳ; chi tiết một người
--       lấy riêng qua sp_Task_Report_GetUserDetail khi mở dòng.
-- Giữ nguyên: giờ ghi nhận tính theo người ghi nhật ký (công sức của người đó, kể cả trên việc mình rà soát).
--
-- Nội dung:
--   1. fn_Task_ReportPeriod (@PeriodType, @AnchorDate, @Today): khung kỳ dùng chung cho 2 SP.
--   2. sp_Task_Report_GetPeriod: 2 result set (thông tin kỳ, tổng hợp theo người).
--   3. sp_Task_Report_GetUserDetail: 3 result set (nhật ký, việc, khó khăn) cho một người — fail-closed khi
--      người đó không thuộc fn_Task_VisibleUsers(@CurrentUserId).
--   4. Index Task_Tasks (AssigneeUserId, CompletedDate).
-- Cả hai SP nhận @AsOfDate (mặc định: hôm nay giờ Việt Nam) để test cố định ngày; backend không truyền.
--
-- Phụ thuộc: 0042 (Task_*, fn_Task_VisibleTasks, fn_Task_VisibleUsers, fn_Task_UserProfile).
-- Safety: Idempotent (CREATE OR ALTER, IF NOT EXISTS). Không NOLOCK, không SQL động.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261206_0184: Task report period metrics fix ---';
GO

-- =========================================================================
-- 1. Khung kỳ
--    Thứ trong tuần tính từ mốc 1900-01-01 (Thứ Hai) → không phụ thuộc @@DATEFIRST.
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Task_ReportPeriod] (@PeriodType NVARCHAR(10), @AnchorDate DATE, @Today DATE)
RETURNS TABLE
AS
RETURN
    SELECT
        x.[PeriodType], x.[AnchorDate],
        w.[CurFrom], w.[CurTo], w.[PrevFrom], w.[PrevTo],
        p.[IsInProgress],
        CASE WHEN p.[IsInProgress] = 1 THEN @Today ELSE w.[CurTo] END AS [CurEffTo],
        CASE WHEN p.[IsInProgress] = 0 THEN w.[PrevTo]
             WHEN DATEADD(DAY, DATEDIFF(DAY, w.[CurFrom], @Today), w.[PrevFrom]) < w.[PrevTo]
                  THEN DATEADD(DAY, DATEDIFF(DAY, w.[CurFrom], @Today), w.[PrevFrom])
             ELSE w.[PrevTo] END AS [PrevEffTo]
    FROM (
        SELECT
            CASE WHEN @PeriodType IN (N'Day', N'Week', N'Month') THEN @PeriodType ELSE N'Week' END AS [PeriodType],
            ISNULL(@AnchorDate, @Today) AS [AnchorDate],
            DATEDIFF(DAY, CAST('19000101' AS DATE), ISNULL(@AnchorDate, @Today)) % 7 AS [Wd]   -- 0 = Thứ Hai … 6 = Chủ Nhật
    ) x
    CROSS APPLY (
        SELECT CASE x.[PeriodType]
                   WHEN N'Day'  THEN x.[AnchorDate]
                   WHEN N'Week' THEN DATEADD(DAY, -x.[Wd], x.[AnchorDate])
                   ELSE DATEFROMPARTS(YEAR(x.[AnchorDate]), MONTH(x.[AnchorDate]), 1) END AS [CurFrom]
    ) f
    CROSS APPLY (
        SELECT
            f.[CurFrom],
            CASE x.[PeriodType] WHEN N'Day' THEN f.[CurFrom] WHEN N'Week' THEN DATEADD(DAY, 6, f.[CurFrom]) ELSE EOMONTH(f.[CurFrom]) END AS [CurTo],
            -- Ngày: ngày làm việc trước đó (T2 → T6 tuần trước, CN → T6, T7 → T6).
            CASE x.[PeriodType]
                WHEN N'Day'  THEN DATEADD(DAY, -(CASE x.[Wd] WHEN 0 THEN 3 WHEN 6 THEN 2 ELSE 1 END), f.[CurFrom])
                WHEN N'Week' THEN DATEADD(DAY, -7, f.[CurFrom])
                ELSE DATEADD(MONTH, -1, f.[CurFrom]) END AS [PrevFrom]
    ) w0
    CROSS APPLY (
        SELECT w0.[CurFrom], w0.[CurTo], w0.[PrevFrom],
            CASE x.[PeriodType] WHEN N'Day' THEN w0.[PrevFrom] WHEN N'Week' THEN DATEADD(DAY, -1, w0.[CurFrom]) ELSE EOMONTH(w0.[PrevFrom]) END AS [PrevTo]
    ) w
    CROSS APPLY (
        SELECT CAST(CASE WHEN x.[PeriodType] <> N'Day' AND @Today >= w.[CurFrom] AND @Today < w.[CurTo] THEN 1 ELSE 0 END AS BIT) AS [IsInProgress]
    ) p;
GO

-- =========================================================================
-- 2. Báo cáo kỳ — tổng hợp theo người
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Task_Report_GetPeriod]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @PeriodType NVARCHAR(10) = N'Week',    -- Day | Week | Month
    @AnchorDate DATE = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,
    @UserId UNIQUEIDENTIFIER = NULL,
    @AsOfDate DATE = NULL                  -- chỉ dùng cho test; mặc định hôm nay (giờ Việt Nam)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = ISNULL(@AsOfDate, CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE));

    -- Ngưỡng xu hướng V1 — TBD PO tinh chỉnh (spec mục 7).
    DECLARE @MinRateSample INT = 3;        -- số việc xong có hạn tối thiểu mỗi kỳ để so tỷ lệ đúng hạn
    DECLARE @OnTimeDropPoints INT = 10;    -- tỷ lệ đúng hạn giảm từ chừng này điểm % → Cần chú ý

    DECLARE @PT NVARCHAR(10), @Anchor DATE, @CurFrom DATE, @CurTo DATE, @PrevFrom DATE, @PrevTo DATE,
            @IsInProgress BIT, @CurEffTo DATE, @PrevEffTo DATE;
    SELECT @PT = [PeriodType], @Anchor = [AnchorDate], @CurFrom = [CurFrom], @CurTo = [CurTo],
           @PrevFrom = [PrevFrom], @PrevTo = [PrevTo], @IsInProgress = [IsInProgress],
           @CurEffTo = [CurEffTo], @PrevEffTo = [PrevEffTo]
    FROM [dbo].[fn_Task_ReportPeriod](@PeriodType, @AnchorDate, @Today);

    DECLARE @CurIncludesToday BIT = CASE WHEN @Today BETWEEN @CurFrom AND @CurTo THEN 1 ELSE 0 END;

    -- Result 1: thông tin kỳ
    SELECT @PT AS [PeriodType], @Anchor AS [AnchorDate],
           @CurFrom AS [CurrentFrom], @CurTo AS [CurrentTo], @PrevFrom AS [PreviousFrom], @PrevTo AS [PreviousTo],
           @IsInProgress AS [IsInProgress], @CurEffTo AS [CurrentEffectiveTo], @PrevEffTo AS [PreviousEffectiveTo];

    SELECT v.[TaskId] INTO #Vis FROM [dbo].[fn_Task_VisibleTasks](@CurrentUserId) v;

    SELECT p.[UserId], p.[FullName], p.[EmployeeId], p.[EmployeeCode], p.[OrgUnitId], p.[OrgUnitName]
    INTO #Users
    FROM [dbo].[fn_Task_VisibleUsers](@CurrentUserId) vu
    JOIN [dbo].[fn_Task_UserProfile](@Today) p ON p.[UserId] = vu.[UserId]
    WHERE (@OrgUnitId IS NULL OR p.[OrgUnitId] = @OrgUnitId)
      AND (@UserId IS NULL OR p.[UserId] = @UserId);

    -- Khoảng hiệu lực từng kỳ. [OvF]: ngày hạn sớm nhất mà việc "mới quá hạn" thuộc kỳ này
    -- (việc quá hạn từ ngày DueDate + 1). Kỳ hiện tại nối tiếp cuối kỳ trước để không rơi T7/CN khi so Ngày.
    -- [Snap]: ngày chụp số tồn (cuối kỳ hiệu lực, không quá hôm nay).
    CREATE TABLE #K ([Period] NVARCHAR(10) NOT NULL, [F] DATE NOT NULL, [T] DATE NOT NULL, [OvF] DATE NOT NULL, [Snap] DATE NOT NULL);
    INSERT INTO #K ([Period], [F], [T], [OvF], [Snap]) VALUES
        (N'Previous', @PrevFrom, @PrevEffTo, DATEADD(DAY, -1, @PrevFrom), CASE WHEN @PrevEffTo < @Today THEN @PrevEffTo ELSE @Today END),
        (N'Current',  @CurFrom,  @CurEffTo,  @PrevTo,                     CASE WHEN @CurEffTo  < @Today THEN @CurEffTo  ELSE @Today END);

    -- Việc trong phạm vi xem; [DoneDate] chỉ có khi việc đang ở trạng thái Done (mở lại thì coi như chưa xong).
    SELECT t.[Id], t.[AssigneeUserId], t.[Status], t.[PlannedDate], t.[DueDate], t.[ReturnCount],
           CASE WHEN t.[Status] = N'Done' THEN t.[CompletedDate] END AS [DoneDate]
    INTO #T
    FROM [dbo].[Task_Tasks] t
    JOIN #Vis v ON v.[TaskId] = t.[Id]
    JOIN #Users u ON u.[UserId] = t.[AssigneeUserId]
    WHERE t.[Status] <> N'Cancelled';

    SELECT u.[UserId], k.[Period],
        ISNULL(SUM(CASE WHEN t.[PlannedDate] BETWEEN k.[F] AND k.[T] THEN 1 ELSE 0 END), 0) AS [PlannedCount],
        ISNULL(SUM(CASE WHEN t.[PlannedDate] BETWEEN k.[F] AND k.[T] AND t.[DoneDate] <= k.[T] THEN 1 ELSE 0 END), 0) AS [PlanDoneCount],
        ISNULL(SUM(CASE WHEN t.[DoneDate] BETWEEN k.[F] AND k.[T] THEN 1 ELSE 0 END), 0) AS [DoneCount],
        ISNULL(SUM(CASE WHEN t.[DoneDate] BETWEEN k.[F] AND k.[T] AND t.[DueDate] IS NOT NULL THEN 1 ELSE 0 END), 0) AS [DueDoneCount],
        ISNULL(SUM(CASE WHEN t.[DoneDate] BETWEEN k.[F] AND k.[T] AND t.[DoneDate] <= t.[DueDate] THEN 1 ELSE 0 END), 0) AS [OnTimeCount],
        -- Phát sinh: chuyển sang quá hạn trong kỳ (DueDate + 1 thuộc kỳ, đã tới ngày đó) và chưa xong đúng hạn.
        ISNULL(SUM(CASE WHEN t.[DueDate] >= k.[OvF] AND t.[DueDate] < k.[T] AND t.[DueDate] < @Today
                         AND (t.[DoneDate] IS NULL OR t.[DoneDate] > t.[DueDate]) THEN 1 ELSE 0 END), 0) AS [NewOverdueCount],
        -- Tồn: đang quá hạn tại ngày chụp.
        ISNULL(SUM(CASE WHEN t.[DueDate] < k.[Snap] AND (t.[DoneDate] IS NULL OR t.[DoneDate] > k.[Snap]) THEN 1 ELSE 0 END), 0) AS [OverdueEndCount],
        ISNULL(SUM(CASE WHEN t.[DoneDate] BETWEEN k.[F] AND k.[T] AND t.[ReturnCount] > 0 THEN 1 ELSE 0 END), 0) AS [ReworkCount]
    INTO #Stat
    FROM #Users u
    CROSS JOIN #K k
    LEFT JOIN #T t ON t.[AssigneeUserId] = u.[UserId]
    GROUP BY u.[UserId], k.[Period];

    SELECT u.[UserId], k.[Period],
        ISNULL(SUM(l.[Hours]), 0) AS [LoggedHours],
        COUNT(l.[Id]) AS [LogCount],
        ISNULL(SUM(CASE WHEN l.[Difficulty] IS NOT NULL THEN 1 ELSE 0 END), 0) AS [DifficultyCount]
    INTO #Log
    FROM #Users u
    CROSS JOIN #K k
    LEFT JOIN ([dbo].[Task_TaskWorkLogs] l JOIN #Vis v ON v.[TaskId] = l.[TaskId])
        ON l.[CreatedByUserId] = u.[UserId] AND l.[LogDate] BETWEEN k.[F] AND k.[T]
    GROUP BY u.[UserId], k.[Period];

    SELECT t.[AssigneeUserId] AS [UserId], COUNT(1) AS [BlockedCount]
    INTO #Blk
    FROM #T t
    WHERE t.[Status] = N'Blocked'
    GROUP BY t.[AssigneeUserId];

    -- Result 2: tổng hợp theo người (kỳ trước vs kỳ này) + xu hướng
    ;WITH s AS (
        SELECT u.[UserId], u.[FullName], u.[EmployeeId], u.[EmployeeCode], u.[OrgUnitId], u.[OrgUnitName],
            pv.[PlannedCount] AS [PrevPlanned], pv.[PlanDoneCount] AS [PrevPlanDone], pv.[DoneCount] AS [PrevDone],
            pv.[DueDoneCount] AS [PrevDueDone], pv.[OnTimeCount] AS [PrevOnTime],
            pv.[OverdueEndCount] AS [PrevOverdue], pv.[NewOverdueCount] AS [PrevNewOverdue], pv.[ReworkCount] AS [PrevRework],
            pl.[LoggedHours] AS [PrevHours], pl.[LogCount] AS [PrevLogs], pl.[DifficultyCount] AS [PrevDifficulties],
            cv.[PlannedCount] AS [CurPlanned], cv.[PlanDoneCount] AS [CurPlanDone], cv.[DoneCount] AS [CurDone],
            cv.[DueDoneCount] AS [CurDueDone], cv.[OnTimeCount] AS [CurOnTime],
            cv.[OverdueEndCount] AS [CurOverdue], cv.[NewOverdueCount] AS [CurNewOverdue], cv.[ReworkCount] AS [CurRework],
            cl.[LoggedHours] AS [CurHours], cl.[LogCount] AS [CurLogs], cl.[DifficultyCount] AS [CurDifficulties],
            CASE WHEN @CurIncludesToday = 1 THEN ISNULL(b.[BlockedCount], 0) END AS [BlockedNow]
        FROM #Users u
        JOIN #Stat pv ON pv.[UserId] = u.[UserId] AND pv.[Period] = N'Previous'
        JOIN #Stat cv ON cv.[UserId] = u.[UserId] AND cv.[Period] = N'Current'
        JOIN #Log pl ON pl.[UserId] = u.[UserId] AND pl.[Period] = N'Previous'
        JOIN #Log cl ON cl.[UserId] = u.[UserId] AND cl.[Period] = N'Current'
        LEFT JOIN #Blk b ON b.[UserId] = u.[UserId]
    ), r AS (
        SELECT s.*,
            CASE WHEN s.[PrevPlanned] = 0 THEN NULL ELSE CAST(ROUND(s.[PrevPlanDone] * 100.0 / s.[PrevPlanned], 0) AS INT) END AS [PrevCompletionRate],
            CASE WHEN s.[CurPlanned]  = 0 THEN NULL ELSE CAST(ROUND(s.[CurPlanDone]  * 100.0 / s.[CurPlanned],  0) AS INT) END AS [CurCompletionRate],
            CASE WHEN s.[PrevDueDone] = 0 THEN NULL ELSE CAST(ROUND(s.[PrevOnTime] * 100.0 / s.[PrevDueDone], 0) AS INT) END AS [PrevOnTimeRate],
            CASE WHEN s.[CurDueDone]  = 0 THEN NULL ELSE CAST(ROUND(s.[CurOnTime]  * 100.0 / s.[CurDueDone],  0) AS INT) END AS [CurOnTimeRate],
            CAST(CASE WHEN s.[PrevDueDone] >= @MinRateSample AND s.[CurDueDone] >= @MinRateSample THEN 1 ELSE 0 END AS BIT) AS [RateComparable]
        FROM s
    ), z AS (
        SELECT r.*,
            CASE
                WHEN r.[PrevPlanned] + r.[CurPlanned] + r.[PrevDone] + r.[CurDone] + r.[PrevLogs] + r.[CurLogs] = 0
                     AND r.[CurOverdue] = 0 AND r.[PrevOverdue] = 0 AND ISNULL(r.[BlockedNow], 0) = 0 THEN N'NoActivity'
                WHEN r.[CurOverdue] > r.[PrevOverdue] THEN N'OverdueUp'
                WHEN r.[RateComparable] = 1 AND r.[CurOnTimeRate] <= r.[PrevOnTimeRate] - @OnTimeDropPoints THEN N'OnTimeDrop'
                WHEN r.[CurOverdue] > 0 AND r.[CurDone] = 0 AND r.[CurLogs] = 0 THEN N'StalledOverdue'
                WHEN r.[CurDone] > r.[PrevDone] AND NOT (r.[RateComparable] = 1 AND r.[CurOnTimeRate] < r.[PrevOnTimeRate]) THEN N'DoneUp'
                ELSE N'Steady'
            END AS [TrendReason]
        FROM r
    )
    SELECT z.[UserId], z.[FullName], z.[EmployeeCode], z.[OrgUnitId], z.[OrgUnitName],
        z.[PrevPlanned], z.[PrevPlanDone], z.[PrevDone], z.[PrevDueDone], z.[PrevOnTime],
        z.[PrevOverdue], z.[PrevNewOverdue], z.[PrevRework], z.[PrevHours], z.[PrevLogs], z.[PrevDifficulties],
        z.[CurPlanned], z.[CurPlanDone], z.[CurDone], z.[CurDueDone], z.[CurOnTime],
        z.[CurOverdue], z.[CurNewOverdue], z.[CurRework], z.[CurHours], z.[CurLogs], z.[CurDifficulties],
        z.[PrevCompletionRate], z.[CurCompletionRate], z.[PrevOnTimeRate], z.[CurOnTimeRate],
        z.[BlockedNow],
        CASE z.[TrendReason]
            WHEN N'NoActivity' THEN N'NoData'
            WHEN N'OverdueUp' THEN N'NeedsAttention'
            WHEN N'OnTimeDrop' THEN N'NeedsAttention'
            WHEN N'StalledOverdue' THEN N'NeedsAttention'
            WHEN N'DoneUp' THEN N'Improving'
            ELSE N'Stable'
        END AS [Trend],
        z.[TrendReason]
    FROM z
    -- Tài khoản không có hồ sơ nhân sự (hệ thống / dev) chỉ hiện khi có hoạt động.
    WHERE z.[EmployeeId] IS NOT NULL OR z.[TrendReason] <> N'NoActivity'
    ORDER BY z.[OrgUnitName], z.[FullName];

    DROP TABLE #Blk; DROP TABLE #Log; DROP TABLE #Stat; DROP TABLE #T; DROP TABLE #K; DROP TABLE #Users; DROP TABLE #Vis;
END;
GO

-- =========================================================================
-- 3. Chi tiết một người trong 2 kỳ (gọi khi mở dòng) — khoảng ĐẦY ĐỦ của từng kỳ.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Task_Report_GetUserDetail]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @UserId UNIQUEIDENTIFIER = NULL,
    @PeriodType NVARCHAR(10) = N'Week',
    @AnchorDate DATE = NULL,
    @AsOfDate DATE = NULL                  -- chỉ dùng cho test; mặc định hôm nay (giờ Việt Nam)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = ISNULL(@AsOfDate, CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE));

    DECLARE @CurFrom DATE, @CurTo DATE, @PrevFrom DATE, @PrevTo DATE;
    SELECT @CurFrom = [CurFrom], @CurTo = [CurTo], @PrevFrom = [PrevFrom], @PrevTo = [PrevTo]
    FROM [dbo].[fn_Task_ReportPeriod](@PeriodType, @AnchorDate, @Today);

    DECLARE @CurIncludesToday BIT = CASE WHEN @Today BETWEEN @CurFrom AND @CurTo THEN 1 ELSE 0 END;

    -- Fail-closed: người được hỏi phải nằm trong tập nhân sự người xem được thấy trên báo cáo.
    DECLARE @Allowed BIT = CASE WHEN @UserId IS NOT NULL
                                 AND EXISTS (SELECT 1 FROM [dbo].[fn_Task_VisibleUsers](@CurrentUserId) vu WHERE vu.[UserId] = @UserId)
                                THEN 1 ELSE 0 END;

    SELECT v.[TaskId] INTO #Vis FROM [dbo].[fn_Task_VisibleTasks](@CurrentUserId) v WHERE @Allowed = 1;

    -- Result 1: nhật ký (đã làm gì / kế hoạch tiếp)
    SELECT CASE WHEN l.[LogDate] >= @CurFrom THEN N'Current' ELSE N'Previous' END AS [Period],
           l.[CreatedByUserId] AS [UserId], l.[LogDate], l.[TaskId], t.[Code] AS [TaskCode], t.[Title] AS [TaskTitle],
           t.[Status] AS [TaskStatus], l.[Hours], l.[ProgressPercent], l.[Content], l.[NextPlan], l.[Difficulty]
    FROM [dbo].[Task_TaskWorkLogs] l
    JOIN #Vis v ON v.[TaskId] = l.[TaskId]
    JOIN [dbo].[Task_Tasks] t ON t.[Id] = l.[TaskId]
    WHERE l.[CreatedByUserId] = @UserId
      AND (l.[LogDate] BETWEEN @PrevFrom AND @PrevTo OR l.[LogDate] BETWEEN @CurFrom AND @CurTo)
    ORDER BY l.[LogDate] DESC, l.[CreatedAtUtc] DESC;

    -- Result 2: việc kế hoạch hoặc hoàn thành trong kỳ — "làm gì" khi chưa ghi nhật ký
    SELECT CASE WHEN t.[PlannedDate] BETWEEN @CurFrom AND @CurTo
                  OR (t.[Status] = N'Done' AND t.[CompletedDate] BETWEEN @CurFrom AND @CurTo) THEN N'Current' ELSE N'Previous' END AS [Period],
           t.[AssigneeUserId] AS [UserId], t.[Id] AS [TaskId], t.[Code] AS [TaskCode], t.[Title] AS [TaskTitle],
           t.[Status] AS [TaskStatus], t.[Priority], t.[PlannedDate], t.[DueDate],
           CASE WHEN t.[Status] = N'Done' THEN t.[CompletedDate] END AS [CompletedDate], t.[ProgressPercent],
           CAST(CASE WHEN t.[Status] NOT IN (N'Done', N'Cancelled') AND t.[DueDate] < @Today THEN 1 ELSE 0 END AS BIT) AS [IsOverdue]
    FROM [dbo].[Task_Tasks] t
    JOIN #Vis v ON v.[TaskId] = t.[Id]
    WHERE t.[AssigneeUserId] = @UserId
      AND t.[Status] <> N'Cancelled'
      AND (   t.[PlannedDate] BETWEEN @PrevFrom AND @PrevTo
           OR t.[PlannedDate] BETWEEN @CurFrom AND @CurTo
           OR (t.[Status] = N'Done' AND (t.[CompletedDate] BETWEEN @PrevFrom AND @PrevTo OR t.[CompletedDate] BETWEEN @CurFrom AND @CurTo)))
    ORDER BY t.[PlannedDate] DESC;

    -- Result 3: khó khăn — việc đang Blocked (chỉ khi kỳ hiện tại chứa hôm nay) + nhật ký có khó khăn trong 2 kỳ
    SELECT N'Blocked' AS [Kind], t.[AssigneeUserId] AS [UserId], t.[Id] AS [TaskId], t.[Code] AS [TaskCode],
           t.[Title] AS [TaskTitle], t.[BlockedReason] AS [Content], CAST(ISNULL(t.[UpdatedAtUtc], t.[CreatedAtUtc]) AS DATE) AS [Date]
    FROM [dbo].[Task_Tasks] t
    JOIN #Vis v ON v.[TaskId] = t.[Id]
    WHERE t.[AssigneeUserId] = @UserId AND t.[Status] = N'Blocked' AND @CurIncludesToday = 1
    UNION ALL
    SELECT N'LogDifficulty', l.[CreatedByUserId], t.[Id], t.[Code], t.[Title], l.[Difficulty], l.[LogDate]
    FROM [dbo].[Task_TaskWorkLogs] l
    JOIN #Vis v ON v.[TaskId] = l.[TaskId]
    JOIN [dbo].[Task_Tasks] t ON t.[Id] = l.[TaskId]
    WHERE l.[CreatedByUserId] = @UserId AND l.[Difficulty] IS NOT NULL
      AND (l.[LogDate] BETWEEN @PrevFrom AND @PrevTo OR l.[LogDate] BETWEEN @CurFrom AND @CurTo)
    ORDER BY [Date] DESC;

    DROP TABLE #Vis;
END;
GO

-- =========================================================================
-- 4. Index cho chỉ số "hoàn thành trong kỳ"
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Task_Tasks_Assignee_Completed' AND object_id = OBJECT_ID('dbo.Task_Tasks'))
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Task_Tasks_Assignee_Completed] ON [dbo].[Task_Tasks] ([AssigneeUserId], [CompletedDate])
        INCLUDE ([Status], [DueDate], [PlannedDate], [ReturnCount]) WHERE [IsDeleted] = 0;
END;
GO

PRINT '--- Migration 20261206_0184 completed ---';
GO
