-- =========================================================================
-- MIGRATION: 20261205_0123_TaLeaveBalanceRead.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4; ticket T21 — quỹ phép MVP)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.4 (Ta_LeaveEntitlements: "Số dư = Σ Days − Σ đơn đã duyệt có DeductBalance"), §6
-- Mô tả:
--   1. fn_Ta_LeaveBalance_Usage — ngày nghỉ theo từng ngày công của đơn ĐANG CHỜ DUYỆT (giữ chỗ) và ĐÃ DUYỆT thuộc loại
--      nghỉ có trừ quỹ. Đơn nháp / từ chối / hủy không có dòng. Quy đổi: cả ngày = 1, nửa ngày = 0,5, theo giờ = tổng
--      ngày của đơn chia theo phút của dòng (tổng ngày của đơn theo giờ = phút nghỉ ÷ phút chuẩn của ca, 3 chữ số — Q-BAL-2).
--   2. fn_Ta_LeaveBalance_Rows — một dòng / (nhân viên, loại nghỉ) của MỘT năm:
--        E(k) = Σ dòng khai báo cả năm + Σ dòng tháng ≤ k      (dòng theo tháng chỉ dùng được từ tháng đó — Q-BAL-3)
--        U(k) = Σ ngày nghỉ (đã duyệt + chờ duyệt) có ngày công trong tháng ≤ k
--        EntitledDays = E(12); AvailableDays = E(@AsOfMonth); UsedDays / PendingDays = cả năm;
--        RemainingDays = MIN(E(k) − U(k)) với k = @AsOfMonth..12 — số ngày còn xin thêm được.
--      Không chuyển quỹ giữa các năm. Cùng công thức với TaLeaveBalanceCalculator (C#) dùng khi chặn đơn.
--   3. sp_Ta_LeaveBalance_GetPaged — danh sách cho HR; chỉ pháp nhân có quyền ta.leave_balance.view.
--   4. sp_Ta_LeaveBalance_GetMine — quỹ của chính người đăng nhập (nhân viên suy ra từ tài khoản; SP không nhận mã nhân viên).
--   5. sp_Ta_LeaveEntitlement_GetList — các dòng khai báo của một nhân viên, một loại nghỉ, một năm.
--   6. sp_Ta_LeaveBalance_LeaveType_GetList — loại nghỉ có trừ quỹ trong phạm vi quyền xem (hoặc quyền nhập, cho file mẫu).
-- Phụ thuộc: 0080 (fn_Hrm_AllowedLegalEntities), 0098 (Ta_LeaveEntitlements, Ta_LeaveRequests*), 0100 (fn_Ta_CanSee).
-- Phạm vi: FAIL-CLOSED — @CurrentUserId NULL / tài khoản Inactive / không được cấp quyền => không dòng nào.
-- Kiểu số: mọi tổng ép về DECIMAL(12,3) trước khi trừ — SUM trả DECIMAL(38,x) và phép trừ hai DECIMAL(38) làm mất chữ số thập phân.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL, không đổi schema bảng, không seed dữ liệu;
--         sắp xếp theo whitelist, luôn có khóa phụ để các trang không xáo trộn.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0123: TA leave balance read ---';
GO

-- =========================================================================
-- 1. Ngày nghỉ chiếm quỹ, theo từng ngày công
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Ta_LeaveBalance_Usage] ()
RETURNS TABLE
AS
RETURN
    SELECT r.[Id] AS [LeaveRequestId], r.[EmployeeId], r.[LeaveTypeId], i.[WorkDate],
           CAST(CASE i.[Unit]
                    WHEN N'Day' THEN 1
                    WHEN N'HalfDay' THEN 0.5
                    ELSE r.[TotalDays] * i.[Minutes] / NULLIF(r.[TotalMinutes], 0)
                END AS DECIMAL(9,3)) AS [Days],
           CAST(CASE WHEN r.[Status] = N'Submitted' THEN 1 ELSE 0 END AS BIT) AS [IsPending]
    FROM [dbo].[Ta_LeaveRequests] r
    JOIN [dbo].[Ta_LeaveRequestIntervals] i ON i.[LeaveRequestId] = r.[Id]
    JOIN [dbo].[Ta_LeaveTypes] t ON t.[Id] = r.[LeaveTypeId] AND t.[DeductBalance] = 1
    WHERE r.[Status] IN (N'Submitted', N'Approved');
GO

-- =========================================================================
-- 2. Quỹ của một năm
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Ta_LeaveBalance_Rows] (@Year INT, @AsOfMonth INT)
RETURNS TABLE
AS
RETURN
    WITH months AS (
        SELECT v.[M] FROM (VALUES (1), (2), (3), (4), (5), (6), (7), (8), (9), (10), (11), (12)) v([M])
    ),
    ent AS (
        SELECT e.[EmployeeId], e.[LeaveTypeId], e.[Month], e.[Days]
        FROM [dbo].[Ta_LeaveEntitlements] e
        WHERE e.[Year] = @Year
    ),
    used AS (
        SELECT u.[EmployeeId], u.[LeaveTypeId], MONTH(u.[WorkDate]) AS [M], u.[Days], u.[IsPending]
        FROM [dbo].[fn_Ta_LeaveBalance_Usage]() u
        WHERE @Year BETWEEN 2000 AND 2100
          AND u.[WorkDate] >= DATEFROMPARTS(@Year, 1, 1) AND u.[WorkDate] <= DATEFROMPARTS(@Year, 12, 31)
    ),
    keys AS (
        SELECT e.[EmployeeId], e.[LeaveTypeId] FROM ent e
        UNION
        SELECT u.[EmployeeId], u.[LeaveTypeId] FROM used u
    )
    SELECT k.[EmployeeId], k.[LeaveTypeId], @Year AS [Year],
           ISNULL((SELECT CAST(SUM(e.[Days]) AS DECIMAL(12,3)) FROM ent e WHERE e.[EmployeeId] = k.[EmployeeId] AND e.[LeaveTypeId] = k.[LeaveTypeId]), 0) AS [EntitledDays],
           ISNULL((SELECT CAST(SUM(e.[Days]) AS DECIMAL(12,3)) FROM ent e WHERE e.[EmployeeId] = k.[EmployeeId] AND e.[LeaveTypeId] = k.[LeaveTypeId]
                                                     AND (e.[Month] IS NULL OR e.[Month] <= @AsOfMonth)), 0) AS [AvailableDays],
           ISNULL((SELECT CAST(SUM(u.[Days]) AS DECIMAL(12,3)) FROM used u WHERE u.[EmployeeId] = k.[EmployeeId] AND u.[LeaveTypeId] = k.[LeaveTypeId] AND u.[IsPending] = 0), 0) AS [UsedDays],
           ISNULL((SELECT CAST(SUM(u.[Days]) AS DECIMAL(12,3)) FROM used u WHERE u.[EmployeeId] = k.[EmployeeId] AND u.[LeaveTypeId] = k.[LeaveTypeId] AND u.[IsPending] = 1), 0) AS [PendingDays],
           ISNULL((SELECT MIN(b.[Balance])
                   FROM (SELECT ISNULL((SELECT CAST(SUM(e.[Days]) AS DECIMAL(12,3)) FROM ent e WHERE e.[EmployeeId] = k.[EmployeeId] AND e.[LeaveTypeId] = k.[LeaveTypeId]
                                                                          AND (e.[Month] IS NULL OR e.[Month] <= m.[M])), 0)
                              - ISNULL((SELECT CAST(SUM(u.[Days]) AS DECIMAL(12,3)) FROM used u WHERE u.[EmployeeId] = k.[EmployeeId] AND u.[LeaveTypeId] = k.[LeaveTypeId]
                                                                           AND u.[M] <= m.[M]), 0) AS [Balance]
                         FROM months m
                         WHERE m.[M] >= CASE WHEN @AsOfMonth < 1 THEN 1 WHEN @AsOfMonth > 12 THEN 12 ELSE @AsOfMonth END) b), 0) AS [RemainingDays]
    FROM keys k
    JOIN [dbo].[Ta_LeaveTypes] t ON t.[Id] = k.[LeaveTypeId] AND t.[DeductBalance] = 1;
GO

-- =========================================================================
-- 3. Danh sách quỹ phép cho HR
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_LeaveBalance_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,
    @LeaveTypeId UNIQUEIDENTIFIER = NULL,
    @Year INT = NULL,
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
    IF @Year IS NULL SET @Year = YEAR(@AsOfDate);
    -- Năm đã qua: cả 12 tháng đã dùng được; năm sau: mới tính từ tháng 1.
    DECLARE @AsOfMonth INT = CASE WHEN @Year < YEAR(@AsOfDate) THEN 12 WHEN @Year > YEAR(@AsOfDate) THEN 1 ELSE MONTH(@AsOfDate) END;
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
           e.[Status] AS [EmployeeStatus],
           e.[LegalEntityId], le.[Name] AS [LegalEntityName],
           wa.[OrgUnitId], COALESCE(ou.[Name], wa.[DepartmentName], e.[Department]) AS [OrgUnitName],
           lt.[Id] AS [LeaveTypeId], lt.[Code] AS [LeaveTypeCode], lt.[Name] AS [LeaveTypeName], lt.[OrderIndex] AS [LeaveTypeOrder],
           b.[Year], b.[EntitledDays], b.[AvailableDays], b.[UsedDays], b.[PendingDays], b.[RemainingDays]
    INTO #rows
    FROM [dbo].[fn_Ta_LeaveBalance_Rows](@Year, @AsOfMonth) b
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = b.[EmployeeId]
    JOIN [dbo].[Ta_LeaveTypes] lt ON lt.[Id] = b.[LeaveTypeId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    OUTER APPLY (SELECT TOP (1) w.[OrgUnitId], w.[DepartmentName]
                 FROM [dbo].[Hrm_WorkAssignments] w
                 WHERE w.[EmployeeId] = e.[Id] AND w.[EffectiveFrom] <= @AsOfDate AND (w.[EffectiveTo] IS NULL OR w.[EffectiveTo] >= @AsOfDate)
                 ORDER BY w.[IsPrimary] DESC, w.[EffectiveFrom] DESC) wa
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = wa.[OrgUnitId]
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.leave_balance.view', e.[LegalEntityId]) v
    WHERE e.[IsDeleted] = 0
      AND (@LegalEntityId IS NULL OR e.[LegalEntityId] = @LegalEntityId)
      AND (@OrgUnitId IS NULL OR wa.[OrgUnitId] IN (SELECT u.[Id] FROM @Units u))
      AND (@LeaveTypeId IS NULL OR b.[LeaveTypeId] = @LeaveTypeId)
      AND (@Search IS NULL OR e.[EmployeeCode] LIKE @Search OR pp.[LastName] + N' ' + pp.[FirstName] LIKE @Search);

    SELECT @TotalCount = COUNT(1) FROM #rows;

    SELECT [EmployeeId], [EmployeeCode], [EmployeeName], [EmployeeStatus], [LegalEntityId], [LegalEntityName],
           [OrgUnitId], [OrgUnitName], [LeaveTypeId], [LeaveTypeCode], [LeaveTypeName],
           [Year], [EntitledDays], [AvailableDays], [UsedDays], [PendingDays], [RemainingDays]
    FROM #rows
    ORDER BY
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'ASC' THEN [EmployeeCode] END ASC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'DESC' THEN [EmployeeCode] END DESC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'ASC' THEN [EmployeeName] END ASC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'DESC' THEN [EmployeeName] END DESC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'ASC' THEN [LegalEntityName] END ASC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'DESC' THEN [LegalEntityName] END DESC,
        CASE WHEN @SortBy = N'OrgUnitName' AND @Dir = N'ASC' THEN [OrgUnitName] END ASC,
        CASE WHEN @SortBy = N'OrgUnitName' AND @Dir = N'DESC' THEN [OrgUnitName] END DESC,
        CASE WHEN @SortBy = N'LeaveTypeName' AND @Dir = N'ASC' THEN [LeaveTypeName] END ASC,
        CASE WHEN @SortBy = N'LeaveTypeName' AND @Dir = N'DESC' THEN [LeaveTypeName] END DESC,
        CASE WHEN @SortBy = N'EntitledDays' AND @Dir = N'ASC' THEN [EntitledDays] END ASC,
        CASE WHEN @SortBy = N'EntitledDays' AND @Dir = N'DESC' THEN [EntitledDays] END DESC,
        CASE WHEN @SortBy = N'AvailableDays' AND @Dir = N'ASC' THEN [AvailableDays] END ASC,
        CASE WHEN @SortBy = N'AvailableDays' AND @Dir = N'DESC' THEN [AvailableDays] END DESC,
        CASE WHEN @SortBy = N'UsedDays' AND @Dir = N'ASC' THEN [UsedDays] END ASC,
        CASE WHEN @SortBy = N'UsedDays' AND @Dir = N'DESC' THEN [UsedDays] END DESC,
        CASE WHEN @SortBy = N'PendingDays' AND @Dir = N'ASC' THEN [PendingDays] END ASC,
        CASE WHEN @SortBy = N'PendingDays' AND @Dir = N'DESC' THEN [PendingDays] END DESC,
        CASE WHEN @SortBy = N'RemainingDays' AND @Dir = N'ASC' THEN [RemainingDays] END ASC,
        CASE WHEN @SortBy = N'RemainingDays' AND @Dir = N'DESC' THEN [RemainingDays] END DESC,
        [OrgUnitName], [EmployeeCode], [LeaveTypeOrder], [LeaveTypeCode], [EmployeeId], [LeaveTypeId]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- =========================================================================
-- 4. Quỹ phép của tôi
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_LeaveBalance_GetMine]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @Year INT = NULL,
    @AsOfDate DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @AsOfDate IS NULL SET @AsOfDate = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);
    IF @Year IS NULL SET @Year = YEAR(@AsOfDate);
    DECLARE @AsOfMonth INT = CASE WHEN @Year < YEAR(@AsOfDate) THEN 12 WHEN @Year > YEAR(@AsOfDate) THEN 1 ELSE MONTH(@AsOfDate) END;

    -- Nhân viên được suy ra từ tài khoản đăng nhập; SP không nhận mã nhân viên.
    SELECT e.[Id] AS [EmployeeId], e.[EmployeeCode],
           LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
           e.[Status] AS [EmployeeStatus],
           e.[LegalEntityId], le.[Name] AS [LegalEntityName],
           CAST(NULL AS UNIQUEIDENTIFIER) AS [OrgUnitId], e.[Department] AS [OrgUnitName],
           lt.[Id] AS [LeaveTypeId], lt.[Code] AS [LeaveTypeCode], lt.[Name] AS [LeaveTypeName],
           b.[Year], b.[EntitledDays], b.[AvailableDays], b.[UsedDays], b.[PendingDays], b.[RemainingDays]
    FROM [dbo].[fn_Ta_LeaveBalance_Rows](@Year, @AsOfMonth) b
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = b.[EmployeeId]
    JOIN [dbo].[Ta_LeaveTypes] lt ON lt.[Id] = b.[LeaveTypeId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    WHERE @CurrentUserId IS NOT NULL
      AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
      AND e.[UserId] = @CurrentUserId AND e.[IsDeleted] = 0
    ORDER BY lt.[OrderIndex], lt.[Code], lt.[Id];
END;
GO

-- =========================================================================
-- 5. Các dòng khai báo của một nhân viên, một loại nghỉ, một năm
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_LeaveEntitlement_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @EmployeeId UNIQUEIDENTIFIER = NULL,
    @LeaveTypeId UNIQUEIDENTIFIER = NULL,
    @Year INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT t.[Id], t.[EmployeeId], t.[LegalEntityId], t.[LeaveTypeId], CAST(t.[Year] AS INT) AS [Year], CAST(t.[Month] AS INT) AS [Month],
           t.[Days], t.[Note], t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Ta_LeaveEntitlements] t
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.leave_balance.view', t.[LegalEntityId]) v
    WHERE t.[EmployeeId] = @EmployeeId AND t.[LeaveTypeId] = @LeaveTypeId AND t.[Year] = @Year
    ORDER BY CASE WHEN t.[Month] IS NULL THEN 0 ELSE 1 END, t.[Month], t.[Id];
END;
GO

-- =========================================================================
-- 6. Loại nghỉ có trừ quỹ trong phạm vi của người dùng
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_LeaveBalance_LeaveType_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @ForImport BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    -- Mã quyền chọn trong SP (không nhận từ client): xem cho màn hình, nhập cho sheet danh mục của file mẫu.
    DECLARE @Permission NVARCHAR(100) = CASE WHEN @ForImport = 1 THEN N'ta.leave_balance.import' ELSE N'ta.leave_balance.view' END;

    DECLARE @Allowed TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @CurrentUserId IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
        INSERT @Allowed ([LegalEntityId])
        SELECT DISTINCT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, @Permission) s WHERE s.[LegalEntityId] IS NOT NULL;

    -- Loại dùng chung (LegalEntityId NULL): thấy khi có quyền ở ít nhất một pháp nhân; loại riêng: cần quyền tại pháp nhân đó.
    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[IsActive]
    FROM [dbo].[Ta_LeaveTypes] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    WHERE t.[DeductBalance] = 1
      AND EXISTS (SELECT 1 FROM @Allowed)
      AND (t.[LegalEntityId] IS NULL OR t.[LegalEntityId] IN (SELECT a.[LegalEntityId] FROM @Allowed a))
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
    ORDER BY t.[OrderIndex], t.[Code], t.[Id];
END;
GO

PRINT '--- Migration 20261205_0123 completed ---';
GO
