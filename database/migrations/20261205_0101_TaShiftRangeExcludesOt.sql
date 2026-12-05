-- =========================================================================
-- MIGRATION: 20261205_0101_TaShiftRangeExcludesOt.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-1)
-- Mô tả: "Giờ ca" (Start/EndOffsetMinutes) chỉ tính các period KHÔNG phải OT (OtIndex = 0), theo quyết định PO
--        2026-12-05 (ca HC 08:00–17:30 thay vì 08:00–20:00 khi có khoảng OT sau ca). Ca chỉ gồm period OT
--        → giữ khoảng của toàn bộ period. Áp dụng cho:
--          sp_Ta_Setup_Shift_GetList, sp_Ta_Setup_DailyPattern_GetList, fn_Ta_ResolveSchedule.
-- Phụ thuộc: 20261204_0100.
-- Safety: Idempotent (CREATE OR ALTER), không đổi schema, không đổi cột trả về.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Setup_Shift_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[Description], t.[IsActive],
           t.[ShiftCardCount], t.[TheoryNonOtMinutes], t.[IsAttendanceExempt],
           t.[LogRuleId], lr.[Code] AS [LogRuleCode],
           t.[LateEarlyRuleId], ler.[Code] AS [LateEarlyRuleCode],
           t.[GeneralRuleId], gr.[Code] AS [GeneralRuleCode],
           t.[OtScaleSetId], os.[Code] AS [OtScaleSetCode],
           rng.[StartOffsetMinutes], rng.[EndOffsetMinutes],
           (SELECT p.[Seq] AS [seq], p.[StartOffsetMinutes] AS [startOffsetMinutes], p.[EndOffsetMinutes] AS [endOffsetMinutes],
                   p.[IsWorking] AS [isWorking], p.[UseForCardCount] AS [useForCardCount], p.[IsRequired] AS [isRequired],
                   p.[OtIndex] AS [otIndex], p.[AutoApproveOt] AS [autoApproveOt]
            FROM [dbo].[Ta_ShiftPeriods] p WHERE p.[ShiftId] = t.[Id] ORDER BY p.[Seq]
            FOR JSON PATH) AS [PeriodsJson],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Ta_Shifts] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    LEFT JOIN [dbo].[Ta_LogRules] lr ON lr.[Id] = t.[LogRuleId]
    LEFT JOIN [dbo].[Ta_LateEarlyRules] ler ON ler.[Id] = t.[LateEarlyRuleId]
    LEFT JOIN [dbo].[Ta_GeneralRules] gr ON gr.[Id] = t.[GeneralRuleId]
    LEFT JOIN [dbo].[Ta_OtScaleSets] os ON os.[Id] = t.[OtScaleSetId]
    OUTER APPLY (SELECT ISNULL(MIN(CASE WHEN p.[OtIndex] = 0 THEN p.[StartOffsetMinutes] END), MIN(p.[StartOffsetMinutes])) AS [StartOffsetMinutes],
                        ISNULL(MAX(CASE WHEN p.[OtIndex] = 0 THEN p.[EndOffsetMinutes] END), MAX(p.[EndOffsetMinutes])) AS [EndOffsetMinutes]
                 FROM [dbo].[Ta_ShiftPeriods] p WHERE p.[ShiftId] = t.[Id]) rng
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.setup.view', t.[LegalEntityId]) v
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 0 ELSE 1 END, rng.[StartOffsetMinutes], t.[Code];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Setup_DailyPattern_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[IsActive],
           t.[ShiftId], s.[Code] AS [ShiftCode], s.[Name] AS [ShiftName], t.[RequiredOneShift],
           rng.[StartOffsetMinutes], rng.[EndOffsetMinutes], s.[ShiftCardCount],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Ta_DailyPatterns] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    LEFT JOIN [dbo].[Ta_Shifts] s ON s.[Id] = t.[ShiftId]
    OUTER APPLY (SELECT ISNULL(MIN(CASE WHEN p.[OtIndex] = 0 THEN p.[StartOffsetMinutes] END), MIN(p.[StartOffsetMinutes])) AS [StartOffsetMinutes],
                        ISNULL(MAX(CASE WHEN p.[OtIndex] = 0 THEN p.[EndOffsetMinutes] END), MAX(p.[EndOffsetMinutes])) AS [EndOffsetMinutes]
                 FROM [dbo].[Ta_ShiftPeriods] p WHERE p.[ShiftId] = t.[ShiftId]) rng
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.setup.view', t.[LegalEntityId]) v
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search OR s.[Code] LIKE @Search)
    ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 0 ELSE 1 END, t.[Code];
END;
GO

CREATE OR ALTER FUNCTION [dbo].[fn_Ta_ResolveSchedule] (@EmployeeId UNIQUEIDENTIFIER, @FromDate DATE, @ToDate DATE)
RETURNS TABLE
AS
RETURN
WITH n10 AS (SELECT v.[n] FROM (VALUES (0),(1),(2),(3),(4),(5),(6),(7),(8),(9)) v([n])),
days AS (
    SELECT DATEADD(DAY, a.[n] * 100 + b.[n] * 10 + c.[n], @FromDate) AS [WorkDate]
    FROM n10 a CROSS JOIN n10 b CROSS JOIN n10 c
    WHERE a.[n] * 100 + b.[n] * 10 + c.[n] <= DATEDIFF(DAY, @FromDate, @ToDate)
),
ctx AS (
    SELECT d.[WorkDate], e.[Id] AS [EmployeeId],
           COALESCE(em.[LegalEntityId], e.[LegalEntityId]) AS [LegalEntityId],
           COALESCE(wa.[BranchId], e.[BranchId]) AS [BranchId],
           COALESCE(wa.[BusinessUnitId], e.[BusinessUnitId]) AS [BusinessUnitId],
           wa.[OrgUnitId],
           CAST(CASE WHEN em.[Id] IS NULL THEN 0 ELSE 1 END AS BIT) AS [HasEmployment]
    FROM days d
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = @EmployeeId
    OUTER APPLY (SELECT TOP (1) x.[Id], x.[LegalEntityId]
                 FROM [dbo].[Hrm_Employments] x
                 WHERE x.[EmployeeId] = e.[Id] AND x.[StartDate] <= d.[WorkDate] AND (x.[EndDate] IS NULL OR x.[EndDate] >= d.[WorkDate])
                 ORDER BY x.[IsPrimary] DESC, x.[StartDate] DESC) em
    OUTER APPLY (SELECT TOP (1) w.[OrgUnitId], w.[BranchId], w.[BusinessUnitId]
                 FROM [dbo].[Hrm_WorkAssignments] w
                 WHERE w.[EmployeeId] = e.[Id] AND w.[EffectiveFrom] <= d.[WorkDate] AND (w.[EffectiveTo] IS NULL OR w.[EffectiveTo] >= d.[WorkDate])
                 ORDER BY CASE WHEN w.[EmploymentId] = em.[Id] THEN 0 ELSE 1 END, w.[IsPrimary] DESC, w.[EffectiveFrom] DESC) wa
),
chain AS (
    SELECT u.[Id] AS [StartOrgUnitId], u.[Id] AS [OrgUnitId], u.[ParentOrgUnitId], 0 AS [Depth]
    FROM [dbo].[Org_Units] u
    WHERE u.[Id] IN (SELECT c.[OrgUnitId] FROM ctx c WHERE c.[OrgUnitId] IS NOT NULL)
    UNION ALL
    SELECT ch.[StartOrgUnitId], p.[Id], p.[ParentOrgUnitId], ch.[Depth] + 1
    FROM chain ch
    JOIN [dbo].[Org_Units] p ON p.[Id] = ch.[ParentOrgUnitId]
    WHERE ch.[Depth] < 30
),
cand AS (
    SELECT c.[WorkDate], a.[Id], a.[ScopeType], a.[ScopeId], a.[WeeklyPatternId], a.[EffectiveFrom], 1 AS [Priority], 0 AS [Depth]
    FROM ctx c
    JOIN [dbo].[Ta_ScheduleAssignments] a ON a.[ScopeType] = N'Employee' AND a.[ScopeId] = c.[EmployeeId]
    WHERE a.[EffectiveFrom] <= c.[WorkDate] AND (a.[EffectiveTo] IS NULL OR a.[EffectiveTo] >= c.[WorkDate])
    UNION ALL
    SELECT c.[WorkDate], a.[Id], a.[ScopeType], a.[ScopeId], a.[WeeklyPatternId], a.[EffectiveFrom], 2, ch.[Depth]
    FROM ctx c
    JOIN chain ch ON ch.[StartOrgUnitId] = c.[OrgUnitId]
    JOIN [dbo].[Ta_ScheduleAssignments] a ON a.[ScopeType] = N'OrgUnit' AND a.[ScopeId] = ch.[OrgUnitId]
    WHERE a.[EffectiveFrom] <= c.[WorkDate] AND (a.[EffectiveTo] IS NULL OR a.[EffectiveTo] >= c.[WorkDate])
    UNION ALL
    SELECT c.[WorkDate], a.[Id], a.[ScopeType], a.[ScopeId], a.[WeeklyPatternId], a.[EffectiveFrom], 3, 0
    FROM ctx c
    JOIN [dbo].[Ta_ScheduleAssignments] a ON a.[ScopeType] = N'Branch' AND a.[ScopeId] = c.[BranchId]
    WHERE a.[EffectiveFrom] <= c.[WorkDate] AND (a.[EffectiveTo] IS NULL OR a.[EffectiveTo] >= c.[WorkDate])
    UNION ALL
    SELECT c.[WorkDate], a.[Id], a.[ScopeType], a.[ScopeId], a.[WeeklyPatternId], a.[EffectiveFrom], 4, 0
    FROM ctx c
    JOIN [dbo].[Ta_ScheduleAssignments] a ON a.[ScopeType] = N'LegalEntity' AND a.[ScopeId] = c.[LegalEntityId]
    WHERE a.[EffectiveFrom] <= c.[WorkDate] AND (a.[EffectiveTo] IS NULL OR a.[EffectiveTo] >= c.[WorkDate])
    UNION ALL
    SELECT c.[WorkDate], a.[Id], a.[ScopeType], a.[ScopeId], a.[WeeklyPatternId], a.[EffectiveFrom], 5, 0
    FROM ctx c
    JOIN [dbo].[Ta_ScheduleAssignments] a ON a.[ScopeType] = N'Global'
    WHERE a.[EffectiveFrom] <= c.[WorkDate] AND (a.[EffectiveTo] IS NULL OR a.[EffectiveTo] >= c.[WorkDate])
),
best AS (
    SELECT x.*, ROW_NUMBER() OVER (PARTITION BY x.[WorkDate] ORDER BY x.[Priority], x.[Depth], x.[EffectiveFrom] DESC) AS [rn]
    FROM cand x
),
resolved AS (
    SELECT c.[WorkDate], c.[EmployeeId], c.[LegalEntityId], c.[BranchId], c.[BusinessUnitId], c.[OrgUnitId], c.[HasEmployment],
           DATEDIFF(DAY, CAST('19000101' AS DATE), c.[WorkDate]) % 7 AS [DayIndex],  -- 0 = Thứ 2 (01/01/1900 là Thứ 2), không phụ thuộc DATEFIRST
           o.[Id] AS [OverrideId], o.[Source] AS [OverrideSource], o.[Reason] AS [OverrideReason], o.[DailyPatternId] AS [OverridePatternId],
           b.[Id] AS [AssignmentId], b.[ScopeType] AS [AssignmentScopeType], b.[ScopeId] AS [AssignmentScopeId], b.[WeeklyPatternId]
    FROM ctx c
    LEFT JOIN [dbo].[Ta_DailyOverrides] o ON o.[EmployeeId] = c.[EmployeeId] AND o.[WorkDate] = c.[WorkDate]
    LEFT JOIN best b ON b.[WorkDate] = c.[WorkDate] AND b.[rn] = 1
)
SELECT r.[WorkDate], r.[DayIndex] + 1 AS [IsoDayOfWeek], r.[EmployeeId], r.[LegalEntityId], r.[BranchId], r.[BusinessUnitId], r.[OrgUnitId],
       r.[HasEmployment],
       CASE WHEN r.[OverrideId] IS NOT NULL THEN N'DailyOverride' WHEN r.[AssignmentId] IS NOT NULL THEN r.[AssignmentScopeType] ELSE N'None' END AS [Source],
       r.[OverrideId], r.[OverrideSource], r.[OverrideReason],
       r.[AssignmentId], r.[AssignmentScopeType], r.[AssignmentScopeId],
       r.[WeeklyPatternId], wp.[Code] AS [WeeklyPatternCode], wp.[Name] AS [WeeklyPatternName],
       dp.[Id] AS [DailyPatternId], dp.[Code] AS [DailyPatternCode], dp.[Name] AS [DailyPatternName],
       ISNULL(dp.[RequiredOneShift], 0) AS [RequiredOneShift],
       s.[Id] AS [ShiftId], s.[Code] AS [ShiftCode], s.[Name] AS [ShiftName], s.[ShiftCardCount],
       rng.[StartOffsetMinutes], rng.[EndOffsetMinutes],
       cal.[CalendarId], hol.[Name] AS [HolidayName], ISNULL(hol.[IsWorkingDay], 0) AS [IsCompensatoryWorkingDay],
       CASE WHEN hol.[Id] IS NOT NULL AND hol.[IsWorkingDay] = 0 THEN N'Holiday'
            WHEN dp.[Id] IS NULL THEN NULL
            WHEN dp.[ShiftId] IS NULL THEN N'Weekend'
            ELSE N'Workday' END AS [DayType]
FROM resolved r
LEFT JOIN [dbo].[Ta_WeeklyPatterns] wp ON wp.[Id] = r.[WeeklyPatternId]
LEFT JOIN [dbo].[Ta_DailyPatterns] dp ON dp.[Id] = COALESCE(r.[OverridePatternId],
        CASE r.[DayIndex] WHEN 0 THEN wp.[MonPatternId] WHEN 1 THEN wp.[TuePatternId] WHEN 2 THEN wp.[WedPatternId]
                          WHEN 3 THEN wp.[ThuPatternId] WHEN 4 THEN wp.[FriPatternId] WHEN 5 THEN wp.[SatPatternId]
                          ELSE wp.[SunPatternId] END)
LEFT JOIN [dbo].[Ta_Shifts] s ON s.[Id] = dp.[ShiftId]
OUTER APPLY (SELECT ISNULL(MIN(CASE WHEN p.[OtIndex] = 0 THEN p.[StartOffsetMinutes] END), MIN(p.[StartOffsetMinutes])) AS [StartOffsetMinutes],
                        ISNULL(MAX(CASE WHEN p.[OtIndex] = 0 THEN p.[EndOffsetMinutes] END), MAX(p.[EndOffsetMinutes])) AS [EndOffsetMinutes]
             FROM [dbo].[Ta_ShiftPeriods] p WHERE p.[ShiftId] = s.[Id]) rng
OUTER APPLY (SELECT COALESCE(
                 (SELECT ts.[DefaultCalendarId] FROM [dbo].[Ta_LegalEntitySettings] ts WHERE ts.[LegalEntityId] = r.[LegalEntityId]),
                 (SELECT ca.[CalendarId] FROM [dbo].[Sys_BusinessCalendarAssignments] ca WHERE ca.[ScopeType] = N'Branch' AND ca.[ScopeId] = r.[BranchId]),
                 (SELECT ca.[CalendarId] FROM [dbo].[Sys_BusinessCalendarAssignments] ca WHERE ca.[ScopeType] = N'BusinessUnit' AND ca.[ScopeId] = r.[BusinessUnitId]),
                 (SELECT ca.[CalendarId] FROM [dbo].[Sys_BusinessCalendarAssignments] ca WHERE ca.[ScopeType] = N'LegalEntity' AND ca.[ScopeId] = r.[LegalEntityId]),
                 (SELECT TOP (1) bc.[Id] FROM [dbo].[Sys_BusinessCalendars] bc WHERE bc.[IsDefault] = 1 AND bc.[IsActive] = 1 ORDER BY bc.[CreatedAtUtc])
             ) AS [CalendarId]) cal
LEFT JOIN [dbo].[Sys_BusinessCalendarHolidays] hol ON hol.[CalendarId] = cal.[CalendarId] AND hol.[Date] = r.[WorkDate];
GO

PRINT '--- Migration 20261205_0101 completed ---';
GO
