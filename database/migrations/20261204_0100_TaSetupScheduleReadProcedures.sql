-- =========================================================================
-- MIGRATION: 20261204_0100_TaSetupScheduleReadProcedures.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-1)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.1–3.2, §4.1, §7 (Setup, Lịch)
-- Mô tả:
--   1. SP đọc danh mục thiết lập: rule log / trễ-sớm / chung, bộ hệ số OT, ca, mẫu ngày, mẫu tuần, loại nghỉ,
--      cài đặt theo pháp nhân.
--   2. SP đọc lịch: gán lịch (phân trang), đổi ca theo ngày (phân trang).
--   3. fn_Ta_ResolveSchedule: resolve lịch từng ngày cho 1 nhân viên
--      (DailyOverride > Employee > OrgUnit [đơn vị gần nhất trên cây] > Branch > LegalEntity > Global) + ngày lễ.
--      Dùng lại cho engine TA-3 (P1–P2) bằng CROSS APPLY theo danh sách nhân viên.
--   4. sp_Ta_Schedule_GetResolved: bọc hàm trên + kiểm tra phạm vi pháp nhân.
-- Phụ thuộc: 0080 (fn_Hrm_AllowedLegalEntities), 0090 (Sys_BusinessCalendar*), 0098 (schema Ta_*).
-- Phạm vi: mục dùng chung (LegalEntityId NULL) hiển thị cho mọi user đang hoạt động; mục riêng chỉ hiển thị
--          khi user có quyền đọc tại pháp nhân đó. @CurrentUserId NULL / user Inactive → không trả dữ liệu.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261204_0100: TA setup & schedule read procedures ---';
GO

-- =========================================================================
-- PHẦN 0: HÀM PHẠM VI ĐỌC
-- =========================================================================
-- Trả 1 dòng nếu user đang hoạt động được thấy mục có @LegalEntityId (NULL = mục dùng chung).
CREATE OR ALTER FUNCTION [dbo].[fn_Ta_CanSee] (@CurrentUserId UNIQUEIDENTIFIER, @PermissionCode NVARCHAR(100), @LegalEntityId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    SELECT 1 AS [Allowed]
    WHERE @CurrentUserId IS NOT NULL
      AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
      AND (@LegalEntityId IS NULL
           OR @LegalEntityId IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, @PermissionCode) s));
GO

-- =========================================================================
-- PHẦN 1: DANH MỤC THIẾT LẬP
-- Tham số chung: @LegalEntityId NULL = mọi mục được thấy; có giá trị = mục dùng chung + mục riêng của pháp nhân đó.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Setup_LogRule_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[IsActive],
           t.[BeforeTimeInMinutes], t.[AfterTimeInMinutes], t.[BeforeTimeOutMinutes], t.[AfterTimeOutMinutes], t.[RejectDuplicateWithinMinutes],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Ta_LogRules] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.setup.view', t.[LegalEntityId]) v
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 0 ELSE 1 END, t.[Code];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Setup_LateEarlyRule_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[IsActive],
           t.[AllowLateInMinutes], t.[AllowEarlyOutMinutes], t.[BasedOnShiftEndPoints], t.[ApplyOnHoliday],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Ta_LateEarlyRules] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.setup.view', t.[LegalEntityId]) v
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 0 ELSE 1 END, t.[Code];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Setup_GeneralRule_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[IsActive],
           t.[WorkingRoundingMinutes], t.[WorkingRoundingFormula], t.[CardCountDecimals], t.[CardCountRoundingFormula],
           t.[HalfCardCountRounding], t.[OtMinimumMinutes], t.[OtBlockMinutes], t.[OtRoundingFormula],
           t.[CardCountMode], t.[CardCountThresholdsJson], t.[CardCountIfMissingLog],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Ta_GeneralRules] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.setup.view', t.[LegalEntityId]) v
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 0 ELSE 1 END, t.[Code];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Setup_OtScaleSet_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[IsActive],
           (SELECT l.[OtIndex] AS [otIndex], l.[Name] AS [name], l.[DayType] AS [dayType], l.[IsNight] AS [isNight], l.[RatePercent] AS [ratePercent]
            FROM [dbo].[Ta_OtScaleLines] l WHERE l.[OtScaleSetId] = t.[Id] ORDER BY l.[OtIndex]
            FOR JSON PATH) AS [LinesJson],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Ta_OtScaleSets] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.setup.view', t.[LegalEntityId]) v
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 0 ELSE 1 END, t.[Code];
END;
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
    OUTER APPLY (SELECT MIN(p.[StartOffsetMinutes]) AS [StartOffsetMinutes], MAX(p.[EndOffsetMinutes]) AS [EndOffsetMinutes]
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
    OUTER APPLY (SELECT MIN(p.[StartOffsetMinutes]) AS [StartOffsetMinutes], MAX(p.[EndOffsetMinutes]) AS [EndOffsetMinutes]
                 FROM [dbo].[Ta_ShiftPeriods] p WHERE p.[ShiftId] = t.[ShiftId]) rng
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.setup.view', t.[LegalEntityId]) v
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search OR s.[Code] LIKE @Search)
    ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 0 ELSE 1 END, t.[Code];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Setup_WeeklyPattern_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[IsActive],
           t.[MonPatternId], d1.[Code] AS [MonPatternCode], t.[TuePatternId], d2.[Code] AS [TuePatternCode],
           t.[WedPatternId], d3.[Code] AS [WedPatternCode], t.[ThuPatternId], d4.[Code] AS [ThuPatternCode],
           t.[FriPatternId], d5.[Code] AS [FriPatternCode], t.[SatPatternId], d6.[Code] AS [SatPatternCode],
           t.[SunPatternId], d7.[Code] AS [SunPatternCode],
           (CASE WHEN d1.[ShiftId] IS NULL THEN 0 ELSE 1 END + CASE WHEN d2.[ShiftId] IS NULL THEN 0 ELSE 1 END
            + CASE WHEN d3.[ShiftId] IS NULL THEN 0 ELSE 1 END + CASE WHEN d4.[ShiftId] IS NULL THEN 0 ELSE 1 END
            + CASE WHEN d5.[ShiftId] IS NULL THEN 0 ELSE 1 END + CASE WHEN d6.[ShiftId] IS NULL THEN 0 ELSE 1 END
            + CASE WHEN d7.[ShiftId] IS NULL THEN 0 ELSE 1 END) AS [WorkingDayCount],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Ta_WeeklyPatterns] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    JOIN [dbo].[Ta_DailyPatterns] d1 ON d1.[Id] = t.[MonPatternId]
    JOIN [dbo].[Ta_DailyPatterns] d2 ON d2.[Id] = t.[TuePatternId]
    JOIN [dbo].[Ta_DailyPatterns] d3 ON d3.[Id] = t.[WedPatternId]
    JOIN [dbo].[Ta_DailyPatterns] d4 ON d4.[Id] = t.[ThuPatternId]
    JOIN [dbo].[Ta_DailyPatterns] d5 ON d5.[Id] = t.[FriPatternId]
    JOIN [dbo].[Ta_DailyPatterns] d6 ON d6.[Id] = t.[SatPatternId]
    JOIN [dbo].[Ta_DailyPatterns] d7 ON d7.[Id] = t.[SunPatternId]
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.setup.view', t.[LegalEntityId]) v
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 0 ELSE 1 END, t.[Code];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Setup_LeaveType_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[IsActive],
           t.[PayType], t.[DeductBalance], t.[AllowDay], t.[AllowHalfDay], t.[AllowHour], t.[RequiresAttachment],
           t.[MaxDaysPerRequest], t.[OrderIndex],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Ta_LeaveTypes] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.setup.view', t.[LegalEntityId]) v
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY t.[OrderIndex], t.[Code];
END;
GO

-- Mọi pháp nhân user được xem; pháp nhân chưa có cài đặt trả giá trị mặc định (HasSetting = 0).
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Setup_LegalEntitySetting_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT le.[Id] AS [LegalEntityId], le.[Code] AS [LegalEntityCode], le.[Name] AS [LegalEntityName],
           s.[Id], CAST(CASE WHEN s.[Id] IS NULL THEN 0 ELSE 1 END AS BIT) AS [HasSetting],
           ISNULL(s.[NightStartMinutes], 1320) AS [NightStartMinutes], ISNULL(s.[NightEndMinutes], 360) AS [NightEndMinutes],
           ISNULL(s.[PeriodStartDay], 1) AS [PeriodStartDay], ISNULL(s.[CompOffEnabled], 0) AS [CompOffEnabled],
           ISNULL(s.[CompOffExpiryMonths], 0) AS [CompOffExpiryMonths], ISNULL(s.[ConfirmationDays], 3) AS [ConfirmationDays],
           ISNULL(s.[OtLateRegistrationDays], 0) AS [OtLateRegistrationDays], ISNULL(s.[MobilePhotoRequired], 0) AS [MobilePhotoRequired],
           s.[DefaultCalendarId], cal.[Name] AS [DefaultCalendarName],
           s.[UpdatedAtUtc], s.[RowVersion]
    FROM [dbo].[Org_LegalEntities] le
    LEFT JOIN [dbo].[Ta_LegalEntitySettings] s ON s.[LegalEntityId] = le.[Id]
    LEFT JOIN [dbo].[Sys_BusinessCalendars] cal ON cal.[Id] = s.[DefaultCalendarId]
    WHERE le.[IsDeleted] = 0
      AND le.[Id] IN (SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.setup.view') a)
    ORDER BY le.[Name];
END;
GO

-- =========================================================================
-- PHẦN 2: LỊCH — GÁN LỊCH, ĐỔI CA THEO NGÀY
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Schedule_Assignment_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @ScopeType NVARCHAR(20) = NULL,
    @ScopeId UNIQUEIDENTIFIER = NULL,
    @ActiveOn DATE = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    ;WITH src AS (
        SELECT a.[Id], a.[LegalEntityId], le.[Name] AS [LegalEntityName], a.[ScopeType], a.[ScopeId],
               CASE a.[ScopeType]
                   WHEN N'Employee' THEN e.[EmployeeCode]
                   WHEN N'OrgUnit' THEN ou.[Code]
                   WHEN N'Branch' THEN br.[Code]
                   WHEN N'LegalEntity' THEN le.[Code]
                   ELSE NULL END AS [ScopeCode],
               CASE a.[ScopeType]
                   WHEN N'Employee' THEN LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName])))
                   WHEN N'OrgUnit' THEN ou.[Name]
                   WHEN N'Branch' THEN br.[Name]
                   WHEN N'LegalEntity' THEN le.[Name]
                   ELSE N'Toàn tập đoàn' END AS [ScopeName],
               CASE a.[ScopeType] WHEN N'Employee' THEN 1 WHEN N'OrgUnit' THEN 2 WHEN N'Branch' THEN 3 WHEN N'LegalEntity' THEN 4 ELSE 5 END AS [ScopePriority],
               a.[WeeklyPatternId], wp.[Code] AS [WeeklyPatternCode], wp.[Name] AS [WeeklyPatternName],
               a.[EffectiveFrom], a.[EffectiveTo], a.[Note], a.[CreatedAtUtc], a.[UpdatedAtUtc], a.[RowVersion]
        FROM [dbo].[Ta_ScheduleAssignments] a
        JOIN [dbo].[Ta_WeeklyPatterns] wp ON wp.[Id] = a.[WeeklyPatternId]
        LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = a.[LegalEntityId]
        LEFT JOIN [dbo].[Hrm_Employees] e ON a.[ScopeType] = N'Employee' AND e.[Id] = a.[ScopeId]
        LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
        LEFT JOIN [dbo].[Org_Units] ou ON a.[ScopeType] = N'OrgUnit' AND ou.[Id] = a.[ScopeId]
        LEFT JOIN [dbo].[Org_Branches] br ON a.[ScopeType] = N'Branch' AND br.[Id] = a.[ScopeId]
        CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.schedule.view', a.[LegalEntityId]) v
        WHERE (@LegalEntityId IS NULL OR a.[LegalEntityId] IS NULL OR a.[LegalEntityId] = @LegalEntityId)
          AND (@ScopeType IS NULL OR a.[ScopeType] = @ScopeType)
          AND (@ScopeId IS NULL OR a.[ScopeId] = @ScopeId)
          AND (@ActiveOn IS NULL OR (a.[EffectiveFrom] <= @ActiveOn AND (a.[EffectiveTo] IS NULL OR a.[EffectiveTo] >= @ActiveOn)))
    )
    SELECT * INTO #rows FROM src
    WHERE (@Search IS NULL OR [ScopeCode] LIKE @Search OR [ScopeName] LIKE @Search
           OR [WeeklyPatternCode] LIKE @Search OR [WeeklyPatternName] LIKE @Search);

    SELECT @TotalCount = COUNT(1) FROM #rows;

    SELECT [Id], [LegalEntityId], [LegalEntityName], [ScopeType], [ScopeId], [ScopeCode], [ScopeName],
           [WeeklyPatternId], [WeeklyPatternCode], [WeeklyPatternName], [EffectiveFrom], [EffectiveTo], [Note],
           [CreatedAtUtc], [UpdatedAtUtc], [RowVersion]
    FROM #rows
    ORDER BY [ScopePriority], [ScopeName], [EffectiveFrom] DESC
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Schedule_DailyOverride_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @EmployeeId UNIQUEIDENTIFIER = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT o.[Id], o.[EmployeeId], e.[EmployeeCode], LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
           o.[LegalEntityId], le.[Name] AS [LegalEntityName], o.[WorkDate],
           o.[DailyPatternId], dp.[Code] AS [DailyPatternCode], dp.[Name] AS [DailyPatternName],
           s.[Code] AS [ShiftCode], s.[Name] AS [ShiftName],
           o.[Source], o.[Reason], o.[CreatedAtUtc], o.[UpdatedAtUtc], o.[RowVersion]
    INTO #rows
    FROM [dbo].[Ta_DailyOverrides] o
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = o.[EmployeeId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = o.[LegalEntityId]
    JOIN [dbo].[Ta_DailyPatterns] dp ON dp.[Id] = o.[DailyPatternId]
    LEFT JOIN [dbo].[Ta_Shifts] s ON s.[Id] = dp.[ShiftId]
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.schedule.view', o.[LegalEntityId]) v
    WHERE (@LegalEntityId IS NULL OR o.[LegalEntityId] = @LegalEntityId)
      AND (@EmployeeId IS NULL OR o.[EmployeeId] = @EmployeeId)
      AND (@FromDate IS NULL OR o.[WorkDate] >= @FromDate)
      AND (@ToDate IS NULL OR o.[WorkDate] <= @ToDate)
      AND (@Search IS NULL OR e.[EmployeeCode] LIKE @Search OR pp.[LastName] + N' ' + pp.[FirstName] LIKE @Search OR dp.[Code] LIKE @Search);

    SELECT @TotalCount = COUNT(1) FROM #rows;

    SELECT * FROM #rows
    ORDER BY [WorkDate] DESC, [EmployeeCode]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- =========================================================================
-- PHẦN 3: RESOLVE LỊCH TỪNG NGÀY
-- Thứ tự: DailyOverride > Employee > OrgUnit (đơn vị gần nhất từ đơn vị của NV đi lên cây) > Branch > LegalEntity > Global.
-- Cùng tầng có nhiều bản ghi hiệu lực (dữ liệu lỗi) → lấy EffectiveFrom mới nhất.
-- Ngữ cảnh tổ chức theo ngày: hợp đồng lao động hiệu lực (ưu tiên IsPrimary) + phân công công việc hiệu lực.
-- Lịch nghỉ lễ: Ta_LegalEntitySettings.DefaultCalendarId > gán lịch Branch > BusinessUnit > LegalEntity > lịch mặc định.
-- Tối đa 1.000 ngày một lần gọi.
-- =========================================================================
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
OUTER APPLY (SELECT MIN(p.[StartOffsetMinutes]) AS [StartOffsetMinutes], MAX(p.[EndOffsetMinutes]) AS [EndOffsetMinutes]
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

-- Lịch đã resolve của 1 nhân viên (tối đa 62 ngày). Nhân viên ngoài phạm vi pháp nhân được xem → không trả dòng nào.
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Schedule_GetResolved]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @EmployeeId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF @EmployeeId IS NULL OR @FromDate IS NULL OR @ToDate IS NULL OR @ToDate < @FromDate OR DATEDIFF(DAY, @FromDate, @ToDate) > 61
        RETURN;

    IF NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_Employees] e
                   CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.schedule.view', e.[LegalEntityId]) v
                   WHERE e.[Id] = @EmployeeId AND e.[IsDeleted] = 0)
        RETURN;

    SELECT r.*, ou.[Name] AS [OrgUnitName], br.[Name] AS [BranchName], le.[Name] AS [LegalEntityName]
    FROM [dbo].[fn_Ta_ResolveSchedule](@EmployeeId, @FromDate, @ToDate) r
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = r.[OrgUnitId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = r.[BranchId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = r.[LegalEntityId]
    ORDER BY r.[WorkDate];
END;
GO

PRINT '--- Migration 20261204_0100 completed ---';
GO
