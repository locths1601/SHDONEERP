-- =========================================================================
-- MIGRATION: 20261205_0102_TaSchedulePagedSorting.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-1, rà soát theo rule 15)
-- Mô tả: Bổ sung @SortBy / @SortOrder (whitelist bằng CASE, không dynamic SQL) cho 2 SP phân trang lịch:
--          sp_Ta_Schedule_Assignment_GetPaged   — ScopeName, ScopeType, LegalEntityName, WeeklyPatternCode, EffectiveFrom, EffectiveTo
--          sp_Ta_Schedule_DailyOverride_GetPaged — WorkDate, EmployeeCode, EmployeeName, LegalEntityName, DailyPatternCode, ShiftCode, Source
--        Không truyền / cột ngoài whitelist → giữ thứ tự mặc định cũ; thêm [Id] làm khóa phụ để phân trang ổn định.
-- Phụ thuộc: 20261204_0100.
-- Safety: Idempotent (CREATE OR ALTER); tham số mới có mặc định NULL nên client cũ vẫn gọi được.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Schedule_Assignment_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @ScopeType NVARCHAR(20) = NULL,
    @ScopeId UNIQUEIDENTIFIER = NULL,
    @ActiveOn DATE = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @SortBy NVARCHAR(50) = NULL,
    @SortOrder NVARCHAR(10) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    -- Sắp xếp theo whitelist (không ghép chuỗi SQL); cột lạ / bỏ trống → thứ tự mặc định.
    DECLARE @Dir NVARCHAR(4) = CASE WHEN UPPER(ISNULL(@SortOrder, N'')) = N'DESC' THEN N'DESC' ELSE N'ASC' END;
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
    ORDER BY
        CASE WHEN @SortBy = N'ScopeName' AND @Dir = N'ASC' THEN [ScopeName] END ASC,
        CASE WHEN @SortBy = N'ScopeName' AND @Dir = N'DESC' THEN [ScopeName] END DESC,
        CASE WHEN @SortBy = N'ScopeType' AND @Dir = N'ASC' THEN [ScopePriority] END ASC,
        CASE WHEN @SortBy = N'ScopeType' AND @Dir = N'DESC' THEN [ScopePriority] END DESC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'ASC' THEN [LegalEntityName] END ASC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'DESC' THEN [LegalEntityName] END DESC,
        CASE WHEN @SortBy = N'WeeklyPatternCode' AND @Dir = N'ASC' THEN [WeeklyPatternCode] END ASC,
        CASE WHEN @SortBy = N'WeeklyPatternCode' AND @Dir = N'DESC' THEN [WeeklyPatternCode] END DESC,
        CASE WHEN @SortBy = N'EffectiveFrom' AND @Dir = N'ASC' THEN [EffectiveFrom] END ASC,
        CASE WHEN @SortBy = N'EffectiveFrom' AND @Dir = N'DESC' THEN [EffectiveFrom] END DESC,
        CASE WHEN @SortBy = N'EffectiveTo' AND @Dir = N'ASC' THEN ISNULL([EffectiveTo], '9999-12-31') END ASC,
        CASE WHEN @SortBy = N'EffectiveTo' AND @Dir = N'DESC' THEN ISNULL([EffectiveTo], '9999-12-31') END DESC,
        [ScopePriority], [ScopeName], [EffectiveFrom] DESC, [Id]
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
    @SortBy NVARCHAR(50) = NULL,
    @SortOrder NVARCHAR(10) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    -- Sắp xếp theo whitelist (không ghép chuỗi SQL); cột lạ / bỏ trống → thứ tự mặc định.
    DECLARE @Dir NVARCHAR(4) = CASE WHEN UPPER(ISNULL(@SortOrder, N'')) = N'DESC' THEN N'DESC' ELSE N'ASC' END;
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
    ORDER BY
        CASE WHEN @SortBy = N'WorkDate' AND @Dir = N'ASC' THEN [WorkDate] END ASC,
        CASE WHEN @SortBy = N'WorkDate' AND @Dir = N'DESC' THEN [WorkDate] END DESC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'ASC' THEN [EmployeeCode] END ASC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'DESC' THEN [EmployeeCode] END DESC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'ASC' THEN [EmployeeName] END ASC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'DESC' THEN [EmployeeName] END DESC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'ASC' THEN [LegalEntityName] END ASC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'DESC' THEN [LegalEntityName] END DESC,
        CASE WHEN @SortBy = N'DailyPatternCode' AND @Dir = N'ASC' THEN [DailyPatternCode] END ASC,
        CASE WHEN @SortBy = N'DailyPatternCode' AND @Dir = N'DESC' THEN [DailyPatternCode] END DESC,
        CASE WHEN @SortBy = N'ShiftCode' AND @Dir = N'ASC' THEN [ShiftCode] END ASC,
        CASE WHEN @SortBy = N'ShiftCode' AND @Dir = N'DESC' THEN [ShiftCode] END DESC,
        CASE WHEN @SortBy = N'Source' AND @Dir = N'ASC' THEN [Source] END ASC,
        CASE WHEN @SortBy = N'Source' AND @Dir = N'DESC' THEN [Source] END DESC,
        [WorkDate] DESC, [EmployeeCode], [Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

PRINT '--- Migration 20261205_0102 completed ---';
GO
