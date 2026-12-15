-- =========================================================================
-- MIGRATION: 20261206_0186_HomeOverviewStats.sql
-- Module: MyWork — trang chủ (Tổng quan): số liệu tình hình hoạt động của công ty theo phạm vi người xem.
--
-- sp_Home_HrHeadcount_GetStats: nhân sự đang làm (không xoá, trạng thái khác Resigned) trong các pháp nhân người gọi
--   xem được với quyền hrm.employee.view (fn_Hrm_AllowedLegalEntities — fail closed khi @CurrentUserId NULL / không scope).
--   Result 1: tổng + nam / nữ / khác / chưa khai báo + thử việc / chính thức / tạm nghỉ + vào làm trong tháng.
--   Result 2: theo phòng ban (top 8, phần còn lại gộp "Khác").
--   Result 3: theo nhóm tuổi.
--   Result 4: tuyển mới (JoinedDate) và nghỉ việc (Hrm_Employments.EndDate, Terminated) theo 12 tháng gần nhất.
--
-- sp_Home_CrmOverview_GetStats: lead trong fn_Crm_VisibleLeads, cơ hội trong fn_Crm_VisibleOpportunities (cả hai fail closed).
--   Result 1: tổng lead đang mở, lead mới tháng này / tháng trước, lead giao cho tôi đang mở,
--             cơ hội đang mở + giá trị ước tính, thắng / thua trong tháng, tỉ lệ thắng 90 ngày.
--   Result 2: lead theo trạng thái.
--   Result 3: lead mới và cơ hội thắng theo 12 tháng gần nhất.
--
-- Phụ thuộc: 0080 (fn_Hrm_AllowedLegalEntities), 0079 (fn_Crm_VisibleLeads), 0088 (fn_Crm_VisibleOpportunities),
--            0071 (Crm_Opportunities.StageCategory).
-- Safety: Idempotent (CREATE OR ALTER). Chỉ đọc. Không NOLOCK, không SQL động. Chỉ trả số đếm — không PII.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261206_0186: Home overview stats ---';
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Home_HrHeadcount_GetStats]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @AsOfDate DATE = NULL                  -- chỉ dùng cho test; mặc định hôm nay (giờ Việt Nam)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = ISNULL(@AsOfDate, CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE));
    DECLARE @MonthStart DATE = DATEFROMPARTS(YEAR(@Today), MONTH(@Today), 1);
    DECLARE @TrendStart DATE = DATEADD(MONTH, -11, @MonthStart);

    SELECT s.[LegalEntityId]
    INTO #le
    FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'hrm.employee.view') s;

    SELECT
        e.[Id],
        e.[Status],
        NULLIF(LTRIM(RTRIM(e.[Department])), N'') AS [Department],
        e.[JoinedDate],
        CASE WHEN LTRIM(RTRIM(ISNULL(p.[Gender], N''))) IN (N'Male', N'Female', N'Other')
             THEN LTRIM(RTRIM(p.[Gender])) ELSE N'Unknown' END AS [Gender],
        CASE WHEN p.[DateOfBirth] IS NULL THEN NULL
             ELSE DATEDIFF(YEAR, p.[DateOfBirth], @Today)
                  - CASE WHEN DATEADD(YEAR, DATEDIFF(YEAR, p.[DateOfBirth], @Today), p.[DateOfBirth]) > @Today THEN 1 ELSE 0 END
        END AS [Age]
    INTO #emp
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    WHERE e.[IsDeleted] = 0
      AND e.[Status] <> N'Resigned'
      AND e.[LegalEntityId] IN (SELECT [LegalEntityId] FROM #le);

    -- Result 1: tổng quan
    SELECT
        COUNT(1) AS [Total],
        SUM(CASE WHEN [Gender] = N'Male' THEN 1 ELSE 0 END) AS [MaleCount],
        SUM(CASE WHEN [Gender] = N'Female' THEN 1 ELSE 0 END) AS [FemaleCount],
        SUM(CASE WHEN [Gender] = N'Other' THEN 1 ELSE 0 END) AS [OtherGenderCount],
        SUM(CASE WHEN [Gender] = N'Unknown' THEN 1 ELSE 0 END) AS [UnknownGenderCount],
        SUM(CASE WHEN [Status] = N'Active' THEN 1 ELSE 0 END) AS [ActiveCount],
        SUM(CASE WHEN [Status] = N'Probation' THEN 1 ELSE 0 END) AS [ProbationCount],
        SUM(CASE WHEN [Status] = N'OnLeave' THEN 1 ELSE 0 END) AS [OnLeaveCount],
        SUM(CASE WHEN [JoinedDate] >= @MonthStart AND [JoinedDate] <= @Today THEN 1 ELSE 0 END) AS [JoinedThisMonthCount],
        CAST(ROUND(AVG(CAST([Age] AS DECIMAL(9, 2))), 1) AS DECIMAL(9, 1)) AS [AverageAge]
    FROM #emp;

    -- Result 2: theo phòng ban (top 8 + "Khác")
    ;WITH d AS (
        SELECT ISNULL([Department], N'Chưa xếp phòng ban') AS [Department], COUNT(1) AS [Count]
        FROM #emp GROUP BY ISNULL([Department], N'Chưa xếp phòng ban')
    ), r AS (
        SELECT [Department], [Count], ROW_NUMBER() OVER (ORDER BY [Count] DESC, [Department]) AS [Rn] FROM d
    )
    SELECT CASE WHEN [Rn] <= 8 THEN [Department] ELSE N'Khác' END AS [Label],
           SUM([Count]) AS [Count],
           MIN([Rn]) AS [SortOrder]
    FROM r
    GROUP BY CASE WHEN [Rn] <= 8 THEN [Department] ELSE N'Khác' END
    ORDER BY MIN([Rn]);

    -- Result 3: theo nhóm tuổi (đủ các nhóm, kể cả nhóm 0)
    SELECT b.[Label], b.[SortOrder],
           (SELECT COUNT(1) FROM #emp x
             WHERE (b.[SortOrder] = 6 AND x.[Age] IS NULL)
                OR (b.[SortOrder] < 6 AND x.[Age] >= b.[MinAge] AND x.[Age] <= b.[MaxAge])) AS [Count]
    FROM (VALUES (1, N'Dưới 25', 0, 24), (2, N'25–34', 25, 34), (3, N'35–44', 35, 44),
                 (4, N'45–54', 45, 54), (5, N'Từ 55', 55, 200), (6, N'Chưa rõ', NULL, NULL)) b([SortOrder], [Label], [MinAge], [MaxAge])
    ORDER BY b.[SortOrder];

    -- Result 4: tuyển mới / nghỉ việc theo tháng (12 tháng, cũ → mới)
    ;WITH m AS (
        SELECT 0 AS [i], @TrendStart AS [MonthStart]
        UNION ALL SELECT [i] + 1, DATEADD(MONTH, 1, [MonthStart]) FROM m WHERE [i] < 11
    )
    SELECT
        m.[MonthStart],
        (SELECT COUNT(1) FROM [dbo].[Hrm_Employees] e
          WHERE e.[IsDeleted] = 0
            AND e.[LegalEntityId] IN (SELECT [LegalEntityId] FROM #le)
            AND e.[JoinedDate] >= m.[MonthStart] AND e.[JoinedDate] < DATEADD(MONTH, 1, m.[MonthStart])
            AND e.[JoinedDate] <= @Today) AS [HiredCount],
        (SELECT COUNT(DISTINCT em.[EmployeeId]) FROM [dbo].[Hrm_Employments] em
          JOIN [dbo].[Hrm_Employees] e ON e.[Id] = em.[EmployeeId]
          WHERE e.[IsDeleted] = 0
            AND e.[LegalEntityId] IN (SELECT [LegalEntityId] FROM #le)
            AND em.[Status] = N'Terminated'
            AND em.[EndDate] >= m.[MonthStart] AND em.[EndDate] < DATEADD(MONTH, 1, m.[MonthStart])
            AND em.[EndDate] <= @Today) AS [LeftCount]
    FROM m
    ORDER BY m.[MonthStart]
    OPTION (MAXRECURSION 12);
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Home_CrmOverview_GetStats]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @AsOfDate DATE = NULL                  -- chỉ dùng cho test; mặc định hôm nay (giờ Việt Nam)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = ISNULL(@AsOfDate, CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE));
    DECLARE @MonthStart DATE = DATEFROMPARTS(YEAR(@Today), MONTH(@Today), 1);
    DECLARE @PrevMonthStart DATE = DATEADD(MONTH, -1, @MonthStart);
    DECLARE @TrendStart DATE = DATEADD(MONTH, -11, @MonthStart);
    DECLARE @WinRateFrom DATE = DATEADD(DAY, -90, @Today);
    DECLARE @Tomorrow DATE = DATEADD(DAY, 1, @Today);

    -- Ngày tạo / chốt quy về giờ Việt Nam để khớp ranh giới tháng người dùng thấy.
    SELECT l.[Id], l.[Status], l.[AssignedToUserId],
           CAST((l.[CreatedAtUtc] AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE) AS [CreatedDate]
    INTO #lead
    FROM [dbo].[Crm_Leads] l
    WHERE l.[Id] IN (SELECT v.[Id] FROM [dbo].[fn_Crm_VisibleLeads](@CurrentUserId) v);

    SELECT o.[Id], o.[EstimatedValue],
           CASE
               WHEN o.[StageCategory] IN (N'Open', N'OnHold', N'Won', N'Lost') THEN o.[StageCategory]
               WHEN o.[Stage] = N'ClosedWon' THEN N'Won'
               WHEN o.[Stage] = N'ClosedLost' THEN N'Lost'
               ELSE N'Open'
           END AS [Category],
           CAST((o.[ClosedAtUtc] AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE) AS [ClosedDate]
    INTO #opp
    FROM [dbo].[Crm_Opportunities] o
    WHERE o.[Id] IN (SELECT v.[Id] FROM [dbo].[fn_Crm_VisibleOpportunities](@CurrentUserId) v);

    DECLARE @WonRecent INT = (SELECT COUNT(1) FROM #opp WHERE [Category] = N'Won' AND [ClosedDate] >= @WinRateFrom AND [ClosedDate] < @Tomorrow);
    DECLARE @LostRecent INT = (SELECT COUNT(1) FROM #opp WHERE [Category] = N'Lost' AND [ClosedDate] >= @WinRateFrom AND [ClosedDate] < @Tomorrow);

    -- Result 1: tổng quan
    SELECT
        (SELECT COUNT(1) FROM #lead WHERE [Status] NOT IN (N'Converted', N'Lost', N'Disqualified')) AS [OpenLeadCount],
        (SELECT COUNT(1) FROM #lead WHERE [CreatedDate] >= @MonthStart AND [CreatedDate] < @Tomorrow) AS [NewLeadsThisMonth],
        (SELECT COUNT(1) FROM #lead WHERE [CreatedDate] >= @PrevMonthStart AND [CreatedDate] < @MonthStart) AS [NewLeadsPrevMonth],
        (SELECT COUNT(1) FROM #lead WHERE [AssignedToUserId] = @CurrentUserId
            AND [Status] NOT IN (N'Converted', N'Lost', N'Disqualified')) AS [MyOpenLeadCount],
        (SELECT COUNT(1) FROM #opp WHERE [Category] IN (N'Open', N'OnHold')) AS [OpenOpportunityCount],
        (SELECT ISNULL(SUM([EstimatedValue]), 0) FROM #opp WHERE [Category] IN (N'Open', N'OnHold')) AS [OpenPipelineValue],
        (SELECT COUNT(1) FROM #opp WHERE [Category] = N'Won' AND [ClosedDate] >= @MonthStart AND [ClosedDate] < @Tomorrow) AS [WonThisMonth],
        (SELECT COUNT(1) FROM #opp WHERE [Category] = N'Lost' AND [ClosedDate] >= @MonthStart AND [ClosedDate] < @Tomorrow) AS [LostThisMonth],
        CASE WHEN @WonRecent + @LostRecent = 0 THEN NULL
             ELSE CAST(ROUND(100.0 * @WonRecent / (@WonRecent + @LostRecent), 1) AS DECIMAL(5, 1)) END AS [WinRate90Days];

    -- Result 2: lead theo trạng thái (đủ các trạng thái, kể cả trạng thái 0)
    SELECT s.[Status], s.[SortOrder], (SELECT COUNT(1) FROM #lead x WHERE x.[Status] = s.[Status]) AS [Count]
    FROM (VALUES (1, N'New'), (2, N'Assigned'), (3, N'Contacted'), (4, N'Qualified'), (5, N'Recycled'),
                 (6, N'Converted'), (7, N'Lost'), (8, N'Disqualified')) s([SortOrder], [Status])
    ORDER BY s.[SortOrder];

    -- Result 3: lead mới / cơ hội thắng theo tháng (12 tháng, cũ → mới)
    ;WITH m AS (
        SELECT 0 AS [i], @TrendStart AS [MonthStart]
        UNION ALL SELECT [i] + 1, DATEADD(MONTH, 1, [MonthStart]) FROM m WHERE [i] < 11
    )
    SELECT
        m.[MonthStart],
        (SELECT COUNT(1) FROM #lead x WHERE x.[CreatedDate] >= m.[MonthStart] AND x.[CreatedDate] < DATEADD(MONTH, 1, m.[MonthStart])) AS [NewLeadCount],
        (SELECT COUNT(1) FROM #opp x WHERE x.[Category] = N'Won'
            AND x.[ClosedDate] >= m.[MonthStart] AND x.[ClosedDate] < DATEADD(MONTH, 1, m.[MonthStart])) AS [WonCount]
    FROM m
    ORDER BY m.[MonthStart]
    OPTION (MAXRECURSION 12);
END;
GO

PRINT '--- Migration 20261206_0186 done ---';
GO
