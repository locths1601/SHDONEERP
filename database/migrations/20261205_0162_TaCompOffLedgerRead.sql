-- =========================================================================
-- MIGRATION: 20261205_0162_TaCompOffLedgerRead.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4; ticket T26 — sổ nghỉ bù)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.4 (Ta_CompOffLedger), §6 (ta.leave_balance.view, tự phục vụ), §7 (GET comp-off-ledger),
--           TA-DEC-02 (hạn nghỉ bù theo pháp nhân; v1 chỉ cảnh báo, không tự trừ).
-- Mô tả (chỉ đọc):
--   1. fn_Ta_CompOff_Entries — mỗi dòng sổ kèm phần còn lại và trạng thái hạn. Phần còn lại tính theo thứ tự dùng trước hết hạn
--      trước (FIFO theo ExpireDate, không hạn xếp cuối, rồi EntryDate): tổng phút trừ (dòng âm) lần lượt ăn các dòng cộng.
--      ExpiryState: 'Expired' (đã quá hạn mà còn phút), 'ExpiringSoon' (hết hạn trong @WarnDays ngày tới), NULL. Chỉ cảnh báo.
--   2. fn_Ta_CompOff_Pending — phút đang giữ chỗ: đơn nghỉ loại DebitsCompOff đang chờ duyệt, hoặc đã duyệt mà tính công chưa ghi
--      dòng LeaveUse cho ngày đó. Cùng công thức với TaLeaveBalanceGuard.CheckCompOffAsync (Application).
--   3. fn_Ta_CompOff_Summary — tổng theo nhân viên: phát sinh / đã dùng / điều chỉnh / số dư / giữ chỗ / dùng được / sắp hết hạn / quá hạn.
--   4. sp_Ta_CompOffBalance_GetPaged (HR, phân trang, sort whitelist), sp_Ta_CompOffLedger_GetList (HR, một nhân viên: tổng + dòng),
--      sp_Ta_CompOffLedger_GetMine (tự phục vụ: nhân viên suy ra từ tài khoản; tổng + dòng).
--   Phạm vi: quyền ta.leave_balance.view tại pháp nhân HIỆN TẠI của nhân viên (fn_Ta_CanSee), fail-closed khi thiếu người dùng.
-- Phụ thuộc: 0098 (bảng), 0100 (fn_Ta_CanSee), 0161 (Ta_LeaveTypes.DebitsCompOff).
-- Safety: Idempotent (CREATE OR ALTER), không dynamic SQL, không NOLOCK.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0162: TA comp-off ledger read procedures ---';
GO

-- =========================================================================
-- 1. Dòng sổ + phần còn lại (FIFO theo hạn) + trạng thái hạn
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Ta_CompOff_Entries] (@EmployeeId UNIQUEIDENTIFIER, @AsOfDate DATE, @WarnDays INT)
RETURNS TABLE
AS
RETURN
    WITH l AS (
        SELECT c.[Id], c.[EmployeeId], c.[LegalEntityId], c.[EntryDate], c.[Minutes], c.[SourceType], c.[SourceId], c.[ExpireDate],
               c.[Note], c.[CreatedByUserId], c.[CreatedAtUtc], c.[UpdatedAtUtc],
               SUM(CASE WHEN c.[Minutes] < 0 THEN -c.[Minutes] ELSE 0 END) OVER (PARTITION BY c.[EmployeeId]) AS [Debits],
               SUM(CASE WHEN c.[Minutes] > 0 THEN c.[Minutes] ELSE 0 END) OVER (
                   PARTITION BY c.[EmployeeId]
                   ORDER BY CASE WHEN c.[Minutes] > 0 THEN 0 ELSE 1 END, ISNULL(c.[ExpireDate], '9999-12-31'), c.[EntryDate], c.[CreatedAtUtc], c.[Id]
                   ROWS UNBOUNDED PRECEDING) AS [CumCredit]
        FROM [dbo].[Ta_CompOffLedger] c
        WHERE @EmployeeId IS NULL OR c.[EmployeeId] = @EmployeeId
    )
    SELECT l.[Id], l.[EmployeeId], l.[LegalEntityId], l.[EntryDate], l.[Minutes], l.[SourceType], l.[SourceId], l.[ExpireDate],
           l.[Note], l.[CreatedByUserId], l.[CreatedAtUtc], l.[UpdatedAtUtc],
           r.[RemainingMinutes],
           CASE WHEN r.[RemainingMinutes] > 0 AND l.[ExpireDate] IS NOT NULL THEN
                CASE WHEN l.[ExpireDate] < @AsOfDate THEN N'Expired'
                     WHEN l.[ExpireDate] <= DATEADD(DAY, @WarnDays, @AsOfDate) THEN N'ExpiringSoon' END
           END AS [ExpiryState]
    FROM l
    CROSS APPLY (SELECT CASE WHEN l.[Minutes] <= 0 THEN 0
                             WHEN l.[CumCredit] - l.[Debits] <= 0 THEN 0
                             WHEN l.[CumCredit] - l.[Debits] >= l.[Minutes] THEN l.[Minutes]
                             ELSE l.[CumCredit] - l.[Debits] END AS [RemainingMinutes]) r;
GO

-- =========================================================================
-- 2. Phút đang giữ chỗ bởi đơn nghỉ bù chưa vào sổ
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Ta_CompOff_Pending] (@EmployeeId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    SELECT r.[EmployeeId], SUM(i.[Minutes]) AS [PendingMinutes]
    FROM [dbo].[Ta_LeaveRequests] r
    JOIN [dbo].[Ta_LeaveTypes] t ON t.[Id] = r.[LeaveTypeId] AND t.[DebitsCompOff] = 1
    JOIN [dbo].[Ta_LeaveRequestIntervals] i ON i.[LeaveRequestId] = r.[Id]
    WHERE (@EmployeeId IS NULL OR r.[EmployeeId] = @EmployeeId)
      AND (r.[Status] = N'Submitted'
           OR (r.[Status] = N'Approved'
               AND NOT EXISTS (SELECT 1 FROM [dbo].[Ta_CompOffLedger] c
                               WHERE c.[SourceType] = N'LeaveUse' AND c.[SourceId] = r.[Id] AND c.[EntryDate] = i.[WorkDate])))
    GROUP BY r.[EmployeeId];
GO

-- =========================================================================
-- 3. Tổng theo nhân viên (nhân viên có ít nhất một dòng sổ hoặc một đơn nghỉ bù đang giữ chỗ)
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Ta_CompOff_Summary] (@EmployeeId UNIQUEIDENTIFIER, @AsOfDate DATE, @WarnDays INT)
RETURNS TABLE
AS
RETURN
    WITH e AS (
        SELECT x.[EmployeeId],
               SUM(CASE WHEN x.[SourceType] = N'Ot' THEN x.[Minutes] ELSE 0 END) AS [EarnedMinutes],
               -SUM(CASE WHEN x.[SourceType] = N'LeaveUse' THEN x.[Minutes] ELSE 0 END) AS [UsedMinutes],
               SUM(CASE WHEN x.[SourceType] IN (N'Adjust', N'Expire') THEN x.[Minutes] ELSE 0 END) AS [AdjustedMinutes],
               SUM(x.[Minutes]) AS [BalanceMinutes],
               SUM(CASE WHEN x.[ExpiryState] = N'ExpiringSoon' THEN x.[RemainingMinutes] ELSE 0 END) AS [ExpiringSoonMinutes],
               SUM(CASE WHEN x.[ExpiryState] = N'Expired' THEN x.[RemainingMinutes] ELSE 0 END) AS [ExpiredMinutes],
               MIN(CASE WHEN x.[RemainingMinutes] > 0 AND x.[ExpireDate] >= @AsOfDate THEN x.[ExpireDate] END) AS [NextExpireDate]
        FROM [dbo].[fn_Ta_CompOff_Entries](@EmployeeId, @AsOfDate, @WarnDays) x
        GROUP BY x.[EmployeeId]
    ),
    k AS (
        SELECT [EmployeeId] FROM e
        UNION
        SELECT [EmployeeId] FROM [dbo].[fn_Ta_CompOff_Pending](@EmployeeId)
    )
    SELECT k.[EmployeeId],
           ISNULL(e.[EarnedMinutes], 0) AS [EarnedMinutes],
           ISNULL(e.[UsedMinutes], 0) AS [UsedMinutes],
           ISNULL(e.[AdjustedMinutes], 0) AS [AdjustedMinutes],
           ISNULL(e.[BalanceMinutes], 0) AS [BalanceMinutes],
           ISNULL(p.[PendingMinutes], 0) AS [PendingMinutes],
           ISNULL(e.[BalanceMinutes], 0) - ISNULL(p.[PendingMinutes], 0) AS [AvailableMinutes],
           ISNULL(e.[ExpiringSoonMinutes], 0) AS [ExpiringSoonMinutes],
           ISNULL(e.[ExpiredMinutes], 0) AS [ExpiredMinutes],
           e.[NextExpireDate]
    FROM k
    LEFT JOIN e ON e.[EmployeeId] = k.[EmployeeId]
    LEFT JOIN [dbo].[fn_Ta_CompOff_Pending](@EmployeeId) p ON p.[EmployeeId] = k.[EmployeeId];
GO

-- =========================================================================
-- 4. Danh sách số dư nghỉ bù cho HR
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_CompOffBalance_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @ExpiringOnly BIT = 0,
    @AsOfDate DATE = NULL,
    @WarnDays INT = 30,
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
    -- Máy chủ chạy UTC; "hôm nay" của nghiệp vụ là ngày theo giờ Việt Nam (UTC+7).
    IF @AsOfDate IS NULL SET @AsOfDate = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);
    IF @WarnDays IS NULL OR @WarnDays < 0 SET @WarnDays = 30;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;
    DECLARE @Dir NVARCHAR(4) = CASE WHEN UPPER(ISNULL(@SortOrder, N'')) = N'DESC' THEN N'DESC' ELSE N'ASC' END;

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
           s.[EarnedMinutes], s.[UsedMinutes], s.[AdjustedMinutes], s.[BalanceMinutes], s.[PendingMinutes], s.[AvailableMinutes],
           s.[ExpiringSoonMinutes], s.[ExpiredMinutes], s.[NextExpireDate]
    INTO #rows
    FROM [dbo].[fn_Ta_CompOff_Summary](NULL, @AsOfDate, @WarnDays) s
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = s.[EmployeeId]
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
      AND (@ExpiringOnly = 0 OR s.[ExpiringSoonMinutes] > 0 OR s.[ExpiredMinutes] > 0)
      AND (@Search IS NULL OR e.[EmployeeCode] LIKE @Search OR pp.[LastName] + N' ' + pp.[FirstName] LIKE @Search);

    SELECT @TotalCount = COUNT(1) FROM #rows;

    SELECT [EmployeeId], [EmployeeCode], [EmployeeName], [EmployeeStatus], [LegalEntityId], [LegalEntityName], [OrgUnitId], [OrgUnitName],
           [EarnedMinutes], [UsedMinutes], [AdjustedMinutes], [BalanceMinutes], [PendingMinutes], [AvailableMinutes],
           [ExpiringSoonMinutes], [ExpiredMinutes], [NextExpireDate]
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
        CASE WHEN @SortBy = N'EarnedMinutes' AND @Dir = N'ASC' THEN [EarnedMinutes] END ASC,
        CASE WHEN @SortBy = N'EarnedMinutes' AND @Dir = N'DESC' THEN [EarnedMinutes] END DESC,
        CASE WHEN @SortBy = N'UsedMinutes' AND @Dir = N'ASC' THEN [UsedMinutes] END ASC,
        CASE WHEN @SortBy = N'UsedMinutes' AND @Dir = N'DESC' THEN [UsedMinutes] END DESC,
        CASE WHEN @SortBy = N'AdjustedMinutes' AND @Dir = N'ASC' THEN [AdjustedMinutes] END ASC,
        CASE WHEN @SortBy = N'AdjustedMinutes' AND @Dir = N'DESC' THEN [AdjustedMinutes] END DESC,
        CASE WHEN @SortBy = N'BalanceMinutes' AND @Dir = N'ASC' THEN [BalanceMinutes] END ASC,
        CASE WHEN @SortBy = N'BalanceMinutes' AND @Dir = N'DESC' THEN [BalanceMinutes] END DESC,
        CASE WHEN @SortBy = N'PendingMinutes' AND @Dir = N'ASC' THEN [PendingMinutes] END ASC,
        CASE WHEN @SortBy = N'PendingMinutes' AND @Dir = N'DESC' THEN [PendingMinutes] END DESC,
        CASE WHEN @SortBy = N'AvailableMinutes' AND @Dir = N'ASC' THEN [AvailableMinutes] END ASC,
        CASE WHEN @SortBy = N'AvailableMinutes' AND @Dir = N'DESC' THEN [AvailableMinutes] END DESC,
        CASE WHEN @SortBy = N'ExpiringSoonMinutes' AND @Dir = N'ASC' THEN [ExpiringSoonMinutes] END ASC,
        CASE WHEN @SortBy = N'ExpiringSoonMinutes' AND @Dir = N'DESC' THEN [ExpiringSoonMinutes] END DESC,
        CASE WHEN @SortBy = N'NextExpireDate' AND @Dir = N'ASC' THEN [NextExpireDate] END ASC,
        CASE WHEN @SortBy = N'NextExpireDate' AND @Dir = N'DESC' THEN [NextExpireDate] END DESC,
        [OrgUnitName], [EmployeeCode], [EmployeeId]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- =========================================================================
-- 5. Sổ của một nhân viên cho HR: result set 1 = tổng (0 hoặc 1 dòng), result set 2 = các dòng sổ
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_CompOffLedger_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @EmployeeId UNIQUEIDENTIFIER = NULL,
    @AsOfDate DATE = NULL,
    @WarnDays INT = 30
AS
BEGIN
    SET NOCOUNT ON;
    IF @AsOfDate IS NULL SET @AsOfDate = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);
    IF @WarnDays IS NULL OR @WarnDays < 0 SET @WarnDays = 30;

    DECLARE @Visible UNIQUEIDENTIFIER =
        (SELECT e.[Id] FROM [dbo].[Hrm_Employees] e
         CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.leave_balance.view', e.[LegalEntityId]) v
         WHERE e.[Id] = @EmployeeId AND e.[IsDeleted] = 0 AND @EmployeeId IS NOT NULL);

    SELECT e.[Id] AS [EmployeeId], e.[EmployeeCode],
           LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
           e.[Status] AS [EmployeeStatus], e.[LegalEntityId], le.[Name] AS [LegalEntityName],
           CAST(NULL AS UNIQUEIDENTIFIER) AS [OrgUnitId], e.[Department] AS [OrgUnitName],
           ISNULL(s.[EarnedMinutes], 0) AS [EarnedMinutes], ISNULL(s.[UsedMinutes], 0) AS [UsedMinutes],
           ISNULL(s.[AdjustedMinutes], 0) AS [AdjustedMinutes], ISNULL(s.[BalanceMinutes], 0) AS [BalanceMinutes],
           ISNULL(s.[PendingMinutes], 0) AS [PendingMinutes], ISNULL(s.[AvailableMinutes], 0) AS [AvailableMinutes],
           ISNULL(s.[ExpiringSoonMinutes], 0) AS [ExpiringSoonMinutes], ISNULL(s.[ExpiredMinutes], 0) AS [ExpiredMinutes],
           s.[NextExpireDate]
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[fn_Ta_CompOff_Summary](@Visible, @AsOfDate, @WarnDays) s ON s.[EmployeeId] = e.[Id]
    WHERE @Visible IS NOT NULL AND e.[Id] = @Visible;

    SELECT x.[Id], x.[EmployeeId], x.[LegalEntityId], x.[EntryDate], x.[Minutes], x.[SourceType], x.[SourceId],
           lt.[Name] AS [LeaveTypeName], x.[ExpireDate], x.[RemainingMinutes], x.[ExpiryState], x.[Note],
           x.[CreatedByUserId], u.[FullName] AS [CreatedByName], x.[CreatedAtUtc], x.[UpdatedAtUtc]
    FROM [dbo].[fn_Ta_CompOff_Entries](@Visible, @AsOfDate, @WarnDays) x
    LEFT JOIN [dbo].[Ta_LeaveRequests] lr ON x.[SourceType] = N'LeaveUse' AND lr.[Id] = x.[SourceId]
    LEFT JOIN [dbo].[Ta_LeaveTypes] lt ON lt.[Id] = lr.[LeaveTypeId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = x.[CreatedByUserId]
    WHERE @Visible IS NOT NULL
    ORDER BY x.[EntryDate] DESC, x.[CreatedAtUtc] DESC, x.[Id];
END;
GO

-- =========================================================================
-- 6. Sổ nghỉ bù của tôi: cùng hai result set, nhân viên suy ra từ tài khoản (SP không nhận mã nhân viên)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_CompOffLedger_GetMine]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @AsOfDate DATE = NULL,
    @WarnDays INT = 30
AS
BEGIN
    SET NOCOUNT ON;
    IF @AsOfDate IS NULL SET @AsOfDate = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);
    IF @WarnDays IS NULL OR @WarnDays < 0 SET @WarnDays = 30;

    DECLARE @Me UNIQUEIDENTIFIER =
        (SELECT TOP (1) e.[Id] FROM [dbo].[Hrm_Employees] e
         WHERE @CurrentUserId IS NOT NULL AND e.[UserId] = @CurrentUserId AND e.[IsDeleted] = 0
           AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
         ORDER BY e.[CreatedAtUtc] DESC, e.[Id]);

    SELECT e.[Id] AS [EmployeeId], e.[EmployeeCode],
           LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
           e.[Status] AS [EmployeeStatus], e.[LegalEntityId], le.[Name] AS [LegalEntityName],
           CAST(NULL AS UNIQUEIDENTIFIER) AS [OrgUnitId], e.[Department] AS [OrgUnitName],
           ISNULL(s.[EarnedMinutes], 0) AS [EarnedMinutes], ISNULL(s.[UsedMinutes], 0) AS [UsedMinutes],
           ISNULL(s.[AdjustedMinutes], 0) AS [AdjustedMinutes], ISNULL(s.[BalanceMinutes], 0) AS [BalanceMinutes],
           ISNULL(s.[PendingMinutes], 0) AS [PendingMinutes], ISNULL(s.[AvailableMinutes], 0) AS [AvailableMinutes],
           ISNULL(s.[ExpiringSoonMinutes], 0) AS [ExpiringSoonMinutes], ISNULL(s.[ExpiredMinutes], 0) AS [ExpiredMinutes],
           s.[NextExpireDate]
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[fn_Ta_CompOff_Summary](@Me, @AsOfDate, @WarnDays) s ON s.[EmployeeId] = e.[Id]
    WHERE @Me IS NOT NULL AND e.[Id] = @Me;

    SELECT x.[Id], x.[EmployeeId], x.[LegalEntityId], x.[EntryDate], x.[Minutes], x.[SourceType], x.[SourceId],
           lt.[Name] AS [LeaveTypeName], x.[ExpireDate], x.[RemainingMinutes], x.[ExpiryState], x.[Note],
           CAST(NULL AS UNIQUEIDENTIFIER) AS [CreatedByUserId], CAST(NULL AS NVARCHAR(200)) AS [CreatedByName], x.[CreatedAtUtc], x.[UpdatedAtUtc]
    FROM [dbo].[fn_Ta_CompOff_Entries](@Me, @AsOfDate, @WarnDays) x
    LEFT JOIN [dbo].[Ta_LeaveRequests] lr ON x.[SourceType] = N'LeaveUse' AND lr.[Id] = x.[SourceId]
    LEFT JOIN [dbo].[Ta_LeaveTypes] lt ON lt.[Id] = lr.[LeaveTypeId]
    WHERE @Me IS NOT NULL
    ORDER BY x.[EntryDate] DESC, x.[CreatedAtUtc] DESC, x.[Id];
END;
GO

PRINT '--- Migration 20261205_0162 completed ---';
GO
