-- =========================================================================
-- MIGRATION: 20261205_0103_TaScheduleRoster.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-1, màn "Bảng phân ca")
-- Mô tả: sp_Ta_Schedule_Roster_GetPaged — bảng phân ca dạng roster: mỗi dòng 1 nhân viên, mỗi ngày trong khoảng
--        là một ô lịch đã resolve (cùng hàm fn_Ta_ResolveSchedule mà màn "Lịch nhân viên" và engine dùng).
--        Phân trang THEO NHÂN VIÊN; các ngày của từng nhân viên trả trong cột DaysJson (FOR JSON, khóa camelCase).
-- Lọc: pháp nhân, chi nhánh, đơn vị (gồm cả đơn vị con), từ khóa (mã / tên NV).
-- Nhân viên được liệt kê: chưa xóa, có hợp đồng lao động giao với khoảng ngày; nếu chưa có dòng hợp đồng nào
--        thì lấy theo trạng thái hồ sơ khác 'Resigned'.
-- Phạm vi: chỉ nhân viên thuộc pháp nhân user có quyền ta.schedule.view (fn_Ta_CanSee). Khoảng ngày tối đa 31 ngày.
-- Phụ thuộc: 20261204_0100 (fn_Ta_CanSee, fn_Ta_ResolveSchedule), 20261205_0101.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL (sắp xếp theo whitelist).
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Schedule_Roster_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @FromDate DATE,
    @ToDate DATE,
    @SortBy NVARCHAR(50) = NULL,
    @SortOrder NVARCHAR(10) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 25,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @FromDate IS NULL OR @ToDate IS NULL OR @ToDate < @FromDate OR DATEDIFF(DAY, @FromDate, @ToDate) > 30
        RETURN;
    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 100 SET @PageSize = 100;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;
    DECLARE @Dir NVARCHAR(4) = CASE WHEN UPPER(ISNULL(@SortOrder, N'')) = N'DESC' THEN N'DESC' ELSE N'ASC' END;

    -- Đơn vị được chọn + toàn bộ đơn vị con
    DECLARE @Units TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @OrgUnitId IS NOT NULL
    BEGIN
        ;WITH tree AS (
            SELECT u.[Id], 0 AS [Depth] FROM [dbo].[Org_Units] u WHERE u.[Id] = @OrgUnitId
            UNION ALL
            SELECT c.[Id], t.[Depth] + 1 FROM [dbo].[Org_Units] c JOIN tree t ON c.[ParentOrgUnitId] = t.[Id] WHERE t.[Depth] < 30
        )
        INSERT @Units ([Id]) SELECT DISTINCT [Id] FROM tree;
    END;

    SELECT e.[Id] AS [EmployeeId], e.[EmployeeCode],
           LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
           e.[LegalEntityId], le.[Name] AS [LegalEntityName],
           wa.[OrgUnitId], COALESCE(ou.[Name], wa.[DepartmentName], e.[Department]) AS [OrgUnitName],
           COALESCE(wa.[BranchId], e.[BranchId]) AS [BranchId], br.[Name] AS [BranchName],
           COALESCE(wa.[PositionTitle], e.[JobTitle]) AS [JobTitle]
    INTO #emp
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    OUTER APPLY (SELECT TOP (1) w.[OrgUnitId], w.[BranchId], w.[DepartmentName], w.[PositionTitle]
                 FROM [dbo].[Hrm_WorkAssignments] w
                 WHERE w.[EmployeeId] = e.[Id] AND w.[EffectiveFrom] <= @ToDate AND (w.[EffectiveTo] IS NULL OR w.[EffectiveTo] >= @FromDate)
                 ORDER BY w.[IsPrimary] DESC, w.[EffectiveFrom] DESC) wa
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = wa.[OrgUnitId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = COALESCE(wa.[BranchId], e.[BranchId])
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.schedule.view', e.[LegalEntityId]) v
    WHERE e.[IsDeleted] = 0
      AND (EXISTS (SELECT 1 FROM [dbo].[Hrm_Employments] x
                   WHERE x.[EmployeeId] = e.[Id] AND x.[StartDate] <= @ToDate AND (x.[EndDate] IS NULL OR x.[EndDate] >= @FromDate))
           OR (NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_Employments] x WHERE x.[EmployeeId] = e.[Id]) AND e.[Status] <> N'Resigned'))
      AND (@LegalEntityId IS NULL OR e.[LegalEntityId] = @LegalEntityId)
      AND (@BranchId IS NULL OR COALESCE(wa.[BranchId], e.[BranchId]) = @BranchId)
      AND (@OrgUnitId IS NULL OR wa.[OrgUnitId] IN (SELECT u.[Id] FROM @Units u))
      AND (@Search IS NULL OR e.[EmployeeCode] LIKE @Search OR pp.[LastName] + N' ' + pp.[FirstName] LIKE @Search);

    SELECT @TotalCount = COUNT(1) FROM #emp;

    SELECT p.[EmployeeId], p.[EmployeeCode], p.[EmployeeName], p.[LegalEntityId], p.[LegalEntityName],
           p.[OrgUnitId], p.[OrgUnitName], p.[BranchId], p.[BranchName], p.[JobTitle],
           (SELECT r.[WorkDate] AS [workDate], r.[IsoDayOfWeek] AS [isoDayOfWeek], r.[HasEmployment] AS [hasEmployment],
                   r.[Source] AS [source], r.[OverrideId] AS [overrideId], r.[OverrideSource] AS [overrideSource], r.[OverrideReason] AS [overrideReason],
                   r.[AssignmentScopeType] AS [assignmentScopeType],
                   r.[WeeklyPatternCode] AS [weeklyPatternCode], r.[WeeklyPatternName] AS [weeklyPatternName],
                   r.[DailyPatternId] AS [dailyPatternId], r.[DailyPatternCode] AS [dailyPatternCode], r.[DailyPatternName] AS [dailyPatternName],
                   r.[RequiredOneShift] AS [requiredOneShift],
                   r.[ShiftId] AS [shiftId], r.[ShiftCode] AS [shiftCode], r.[ShiftName] AS [shiftName], r.[ShiftCardCount] AS [shiftCardCount],
                   r.[StartOffsetMinutes] AS [startOffsetMinutes], r.[EndOffsetMinutes] AS [endOffsetMinutes],
                   r.[HolidayName] AS [holidayName], r.[IsCompensatoryWorkingDay] AS [isCompensatoryWorkingDay], r.[DayType] AS [dayType]
            FROM [dbo].[fn_Ta_ResolveSchedule](p.[EmployeeId], @FromDate, @ToDate) r
            ORDER BY r.[WorkDate]
            FOR JSON PATH, INCLUDE_NULL_VALUES) AS [DaysJson]
    FROM (
        SELECT * FROM #emp
        ORDER BY
            CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'ASC' THEN [EmployeeCode] END ASC,
            CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'DESC' THEN [EmployeeCode] END DESC,
            CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'ASC' THEN [EmployeeName] END ASC,
            CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'DESC' THEN [EmployeeName] END DESC,
            CASE WHEN @SortBy = N'OrgUnitName' AND @Dir = N'DESC' THEN [OrgUnitName] END DESC,
            [OrgUnitName], [EmployeeCode], [EmployeeId]
        OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY
    ) p
    ORDER BY
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'ASC' THEN p.[EmployeeCode] END ASC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'DESC' THEN p.[EmployeeCode] END DESC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'ASC' THEN p.[EmployeeName] END ASC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'DESC' THEN p.[EmployeeName] END DESC,
        CASE WHEN @SortBy = N'OrgUnitName' AND @Dir = N'DESC' THEN p.[OrgUnitName] END DESC,
        p.[OrgUnitName], p.[EmployeeCode], p.[EmployeeId];
END;
GO

PRINT '--- Migration 20261205_0103 completed ---';
GO
