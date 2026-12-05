-- =========================================================================
-- MIGRATION: 20261205_0137_TaPeriodRead.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-5; ticket T30 — kỳ công: danh sách, tạo, chuyển trạng thái, mở lại)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.5 (Ta_TimecardPeriods), §5.1 (vòng đời kỳ), §6, §7 (Kỳ)
-- Mô tả:
--   1. sp_Ta_Period_GetPaged        — danh sách kỳ của các pháp nhân người dùng có quyền ta.timecard.view
--                                      (không có mã quyền xem kỳ riêng — Q-PERM-1, TBD – default applied).
--   2. sp_Ta_Period_GetById         — một kỳ, cùng phạm vi.
--   3. sp_Ta_Period_GetCreateContext — ngày bắt đầu kỳ (Ta_LegalEntitySettings, mặc định 1) + ngày cuối của kỳ muộn nhất,
--                                      để Application đề xuất kỳ kế tiếp; cần ta.period.manage tại pháp nhân.
--   4. sp_Ta_Period_GetLockBlockers — điều kiện khóa kỳ: số đối tượng duyệt theo đơn vị chưa Approved (T35) và số xác nhận
--                                      đang khiếu nại (T34); cần ta.period.manage tại pháp nhân của kỳ.
-- Phụ thuộc: 0080 (fn_Hrm_AllowedLegalEntities), 0098 (Ta_TimecardPeriods, Ta_TimecardDays, Ta_TimecardApprovals,
--            Ta_TimecardConfirmations, Ta_LegalEntitySettings), 0100 (fn_Ta_CanSee).
-- Phạm vi: FAIL-CLOSED — @CurrentUserId NULL / tài khoản Inactive / không được cấp quyền => không dòng nào.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL, không đổi schema bảng, không seed dữ liệu;
--         sắp xếp theo whitelist, luôn có khóa phụ để các trang không xáo trộn.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0137: TA period read ---';
GO

-- =========================================================================
-- 1. Danh sách kỳ công
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Period_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @Status NVARCHAR(20) = NULL,
    @Year INT = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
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
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;
    DECLARE @Dir NVARCHAR(4) = CASE WHEN UPPER(ISNULL(@SortOrder, N'')) = N'ASC' THEN N'ASC' ELSE N'DESC' END;
    DECLARE @YearFrom DATE = CASE WHEN @Year BETWEEN 2000 AND 2100 THEN DATEFROMPARTS(@Year, 1, 1) END;
    DECLARE @YearTo DATE = CASE WHEN @Year BETWEEN 2000 AND 2100 THEN DATEFROMPARTS(@Year, 12, 31) END;

    SELECT p.[Id]
    INTO #ids
    FROM [dbo].[Ta_TimecardPeriods] p
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.timecard.view', p.[LegalEntityId]) v
    WHERE (@LegalEntityId IS NULL OR p.[LegalEntityId] = @LegalEntityId)
      AND (@Status IS NULL OR p.[Status] = @Status)
      AND (@Year IS NULL OR (p.[FromDate] <= @YearTo AND p.[ToDate] >= @YearFrom))
      AND (@Search IS NULL OR p.[Code] LIKE @Search);

    SELECT @TotalCount = COUNT(1) FROM #ids;

    SELECT p.[Id], p.[LegalEntityId], le.[Name] AS [LegalEntityName], p.[Code], p.[FromDate], p.[ToDate],
           DATEDIFF(DAY, p.[FromDate], p.[ToDate]) + 1 AS [DayCount],
           p.[Status], p.[ConfirmationDueDate], p.[LockedAtUtc], p.[LockedByUserId], lu.[FullName] AS [LockedByName], p.[ReopenReason],
           ISNULL(dc.[TimecardDayCount], 0) AS [TimecardDayCount], ISNULL(dc.[EmployeeCount], 0) AS [EmployeeCount],
           p.[CreatedAtUtc], p.[UpdatedAtUtc], p.[RowVersion]
    FROM #ids i
    JOIN [dbo].[Ta_TimecardPeriods] p ON p.[Id] = i.[Id]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = p.[LegalEntityId]
    LEFT JOIN [dbo].[Identity_Users] lu ON lu.[Id] = p.[LockedByUserId]
    OUTER APPLY (SELECT COUNT(1) AS [TimecardDayCount], COUNT(DISTINCT d.[EmployeeId]) AS [EmployeeCount]
                 FROM [dbo].[Ta_TimecardDays] d
                 WHERE d.[PeriodId] = p.[Id] AND d.[IsDeleted] = 0) dc
    ORDER BY
        CASE WHEN @SortBy = N'Code' AND @Dir = N'ASC' THEN p.[Code] END ASC,
        CASE WHEN @SortBy = N'Code' AND @Dir = N'DESC' THEN p.[Code] END DESC,
        CASE WHEN @SortBy = N'Status' AND @Dir = N'ASC' THEN p.[Status] END ASC,
        CASE WHEN @SortBy = N'Status' AND @Dir = N'DESC' THEN p.[Status] END DESC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'ASC' THEN le.[Name] END ASC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'DESC' THEN le.[Name] END DESC,
        CASE WHEN ISNULL(@SortBy, N'FromDate') NOT IN (N'Code', N'Status', N'LegalEntityName') AND @Dir = N'ASC' THEN p.[FromDate] END ASC,
        CASE WHEN ISNULL(@SortBy, N'FromDate') NOT IN (N'Code', N'Status', N'LegalEntityName') AND @Dir = N'DESC' THEN p.[FromDate] END DESC,
        p.[FromDate] DESC, le.[Name], p.[Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- =========================================================================
-- 2. Một kỳ công
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Period_GetById]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @Id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT p.[Id], p.[LegalEntityId], le.[Name] AS [LegalEntityName], p.[Code], p.[FromDate], p.[ToDate],
           DATEDIFF(DAY, p.[FromDate], p.[ToDate]) + 1 AS [DayCount],
           p.[Status], p.[ConfirmationDueDate], p.[LockedAtUtc], p.[LockedByUserId], lu.[FullName] AS [LockedByName], p.[ReopenReason],
           ISNULL(dc.[TimecardDayCount], 0) AS [TimecardDayCount], ISNULL(dc.[EmployeeCount], 0) AS [EmployeeCount],
           p.[CreatedAtUtc], p.[UpdatedAtUtc], p.[RowVersion]
    FROM [dbo].[Ta_TimecardPeriods] p
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = p.[LegalEntityId]
    LEFT JOIN [dbo].[Identity_Users] lu ON lu.[Id] = p.[LockedByUserId]
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.timecard.view', p.[LegalEntityId]) v
    OUTER APPLY (SELECT COUNT(1) AS [TimecardDayCount], COUNT(DISTINCT d.[EmployeeId]) AS [EmployeeCount]
                 FROM [dbo].[Ta_TimecardDays] d
                 WHERE d.[PeriodId] = p.[Id] AND d.[IsDeleted] = 0) dc
    WHERE p.[Id] = @Id;
END;
GO

-- =========================================================================
-- 3. Dữ liệu nền để đề xuất kỳ kế tiếp
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Period_GetCreateContext]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT CAST(ISNULL(s.[PeriodStartDay], 1) AS INT) AS [PeriodStartDay],
           (SELECT MAX(p.[ToDate]) FROM [dbo].[Ta_TimecardPeriods] p WHERE p.[LegalEntityId] = le.[Id]) AS [LatestToDate]
    FROM [dbo].[Org_LegalEntities] le
    LEFT JOIN [dbo].[Ta_LegalEntitySettings] s ON s.[LegalEntityId] = le.[Id]
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.period.manage', le.[Id]) v
    WHERE le.[Id] = @LegalEntityId;
END;
GO

-- =========================================================================
-- 4. Điều kiện khóa kỳ (spec §5.1: "HR khóa: mọi phòng ban Approved"; khiếu nại phải xử lý xong)
--    Chưa có đối tượng duyệt nào (trước T35) = không có gì chặn. Cách chọn đơn vị duyệt (Q-UNIT-1) không ảnh hưởng ở đây:
--    mọi đối tượng duyệt của kỳ đều phải Approved.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Period_GetLockBlockers]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @PeriodId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT (SELECT COUNT(1) FROM [dbo].[Ta_TimecardApprovals] a WHERE a.[PeriodId] = p.[Id] AND a.[Status] <> N'Approved') AS [PendingApprovalCount],
           (SELECT COUNT(1) FROM [dbo].[Ta_TimecardConfirmations] c WHERE c.[PeriodId] = p.[Id] AND c.[Status] = N'Disputed') AS [OpenDisputeCount]
    FROM [dbo].[Ta_TimecardPeriods] p
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.period.manage', p.[LegalEntityId]) v
    WHERE p.[Id] = @PeriodId;
END;
GO

PRINT '--- Migration 20261205_0137 done ---';
GO
