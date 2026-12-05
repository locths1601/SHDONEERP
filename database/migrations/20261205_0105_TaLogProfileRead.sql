-- =========================================================================
-- MIGRATION: 20261205_0105_TaLogProfileRead.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-2, ticket T04 — màn "Log chấm công", tab "Hồ sơ chấm công")
-- Mô tả: sp_Ta_Log_Profile_GetPaged — mỗi dòng MỘT NHÂN VIÊN kèm hồ sơ chấm công của người đó nếu đã có
--        (Ta_EmployeeTimeProfiles: mã trên máy chấm công, cho phép check-in web / mobile, miễn chấm công).
--        Nhân viên chưa có hồ sơ vẫn có dòng: ProfileId / AttendanceCode / RowVersion = NULL, các cờ = 0.
-- Nhân viên được liệt kê: chưa xóa, kể cả đã nghỉ việc (mã máy của họ còn chiếm chỗ cho tới khi HR gỡ) —
--        trả kèm EmployeeStatus để màn hình đánh dấu.
-- Lọc: pháp nhân, đơn vị (gồm cả đơn vị con), từ khóa (mã / họ tên nhân viên, mã chấm công).
-- Đơn vị / chức danh hiển thị: phân công công tác đang hiệu lực vào @AsOfDate (mặc định hôm nay theo giờ Việt Nam);
--        chưa có phân công thì lấy phòng ban / chức danh trên hồ sơ nhân sự.
-- Phạm vi: FAIL-CLOSED — chỉ nhân viên thuộc pháp nhân mà user có quyền ta.log.view (fn_Ta_CanSee);
--        không có user, user bị khóa hoặc không được cấp quyền => không dòng nào, @TotalCount = 0.
-- Sắp xếp: whitelist bằng CASE (EmployeeCode, EmployeeName, LegalEntityName, OrgUnitName, AttendanceCode,
--        WebCheckInAllowed, MobileCheckInAllowed, IsAttendanceExempt); cột lạ / bỏ trống => theo đơn vị rồi mã nhân viên.
--        Luôn có [EmployeeId] làm khóa phụ để các trang không xáo trộn.
-- Phụ thuộc: 20261204_0098 (Ta_EmployeeTimeProfiles), 20261204_0100 (fn_Ta_CanSee).
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL, không đổi schema bảng, không seed dữ liệu.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Log_Profile_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @AsOfDate DATE = NULL,
    @SortBy NVARCHAR(50) = NULL,
    @SortOrder NVARCHAR(10) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 25,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 100 SET @PageSize = 100;
    -- Máy chủ chạy UTC; "hôm nay" của nghiệp vụ là ngày theo giờ Việt Nam (UTC+7, không đổi giờ mùa).
    IF @AsOfDate IS NULL SET @AsOfDate = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;
    -- Sắp xếp theo whitelist (không ghép chuỗi SQL); cột lạ / bỏ trống → thứ tự mặc định.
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
           e.[Status] AS [EmployeeStatus],
           e.[LegalEntityId], le.[Name] AS [LegalEntityName],
           wa.[OrgUnitId], COALESCE(ou.[Name], wa.[DepartmentName], e.[Department]) AS [OrgUnitName],
           COALESCE(wa.[PositionTitle], e.[JobTitle]) AS [JobTitle],
           tp.[Id] AS [ProfileId], tp.[AttendanceCode],
           ISNULL(tp.[MobileCheckInAllowed], 0) AS [MobileCheckInAllowed],
           ISNULL(tp.[WebCheckInAllowed], 0) AS [WebCheckInAllowed],
           ISNULL(tp.[IsAttendanceExempt], 0) AS [IsAttendanceExempt],
           tp.[UpdatedAtUtc], tp.[RowVersion]
    INTO #rows
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    OUTER APPLY (SELECT TOP (1) w.[OrgUnitId], w.[DepartmentName], w.[PositionTitle]
                 FROM [dbo].[Hrm_WorkAssignments] w
                 WHERE w.[EmployeeId] = e.[Id] AND w.[EffectiveFrom] <= @AsOfDate AND (w.[EffectiveTo] IS NULL OR w.[EffectiveTo] >= @AsOfDate)
                 ORDER BY w.[IsPrimary] DESC, w.[EffectiveFrom] DESC) wa
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = wa.[OrgUnitId]
    LEFT JOIN [dbo].[Ta_EmployeeTimeProfiles] tp ON tp.[EmployeeId] = e.[Id]
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.log.view', e.[LegalEntityId]) v
    WHERE e.[IsDeleted] = 0
      AND (@LegalEntityId IS NULL OR e.[LegalEntityId] = @LegalEntityId)
      AND (@OrgUnitId IS NULL OR wa.[OrgUnitId] IN (SELECT u.[Id] FROM @Units u))
      AND (@Search IS NULL OR e.[EmployeeCode] LIKE @Search OR pp.[LastName] + N' ' + pp.[FirstName] LIKE @Search
           OR tp.[AttendanceCode] LIKE @Search);

    SELECT @TotalCount = COUNT(1) FROM #rows;

    SELECT [EmployeeId], [EmployeeCode], [EmployeeName], [EmployeeStatus], [LegalEntityId], [LegalEntityName],
           [OrgUnitId], [OrgUnitName], [JobTitle],
           [ProfileId], [AttendanceCode], [MobileCheckInAllowed], [WebCheckInAllowed], [IsAttendanceExempt],
           [UpdatedAtUtc], [RowVersion]
    FROM #rows
    ORDER BY
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'ASC' THEN [EmployeeCode] END ASC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'DESC' THEN [EmployeeCode] END DESC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'ASC' THEN [EmployeeName] END ASC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'DESC' THEN [EmployeeName] END DESC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'ASC' THEN [LegalEntityName] END ASC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'DESC' THEN [LegalEntityName] END DESC,
        CASE WHEN @SortBy = N'OrgUnitName' AND @Dir = N'DESC' THEN [OrgUnitName] END DESC,
        CASE WHEN @SortBy = N'AttendanceCode' AND @Dir = N'ASC' THEN [AttendanceCode] END ASC,
        CASE WHEN @SortBy = N'AttendanceCode' AND @Dir = N'DESC' THEN [AttendanceCode] END DESC,
        CASE WHEN @SortBy = N'WebCheckInAllowed' AND @Dir = N'ASC' THEN CAST([WebCheckInAllowed] AS INT) END ASC,
        CASE WHEN @SortBy = N'WebCheckInAllowed' AND @Dir = N'DESC' THEN CAST([WebCheckInAllowed] AS INT) END DESC,
        CASE WHEN @SortBy = N'MobileCheckInAllowed' AND @Dir = N'ASC' THEN CAST([MobileCheckInAllowed] AS INT) END ASC,
        CASE WHEN @SortBy = N'MobileCheckInAllowed' AND @Dir = N'DESC' THEN CAST([MobileCheckInAllowed] AS INT) END DESC,
        CASE WHEN @SortBy = N'IsAttendanceExempt' AND @Dir = N'ASC' THEN CAST([IsAttendanceExempt] AS INT) END ASC,
        CASE WHEN @SortBy = N'IsAttendanceExempt' AND @Dir = N'DESC' THEN CAST([IsAttendanceExempt] AS INT) END DESC,
        [OrgUnitName], [EmployeeCode], [EmployeeId]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

PRINT '--- Migration 20261205_0105 completed ---';
GO
