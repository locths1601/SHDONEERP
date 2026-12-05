-- =========================================================================
-- MIGRATION: 20261205_0159_TaPeriodConfirmation.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-5; ticket T34 — nhân viên xác nhận công, tự xác nhận khi quá hạn)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §5.1 (EmployeeConfirming), §6 (tự phục vụ), TA-DEC-07; bảng Ta_TimecardConfirmations của 0098.
-- Mô tả:
--   1. IX_Ta_TimecardConfirmations_Employee — tra "xác nhận của tôi" theo nhân viên (UQ (PeriodId, EmployeeId) chỉ phục vụ theo kỳ).
--   2. sp_Ta_PeriodConfirmation_GetSummary  — tiến độ xác nhận của một kỳ: số dòng theo trạng thái, hạn, số nhân viên có ngày công
--                                             trong kỳ mà chưa có dòng xác nhận. Cần ta.period.manage tại pháp nhân của kỳ.
--   3. sp_Ta_PeriodConfirmation_GetPaged    — các dòng xác nhận của một kỳ (lọc trạng thái, tìm mã / tên nhân viên, sắp xếp whitelist,
--                                             phân trang). Cùng phạm vi với 2.
--   4. sp_Ta_PeriodConfirmation_Mine_GetList — xác nhận công của CHÍNH người đăng nhập (không nhận mã nhân viên): nhân viên =
--                                             Hrm_Employees.[UserId] = @CurrentUserId, chưa xoá; 24 kỳ gần nhất.
-- Phụ thuộc: 0098 (Ta_TimecardConfirmations, Ta_TimecardPeriods, Ta_TimecardDays), 0080 (fn_Hrm_AllowedLegalEntities), 0100 (fn_Ta_CanSee).
-- Phạm vi: FAIL-CLOSED — @CurrentUserId NULL / tài khoản Inactive / không được cấp quyền / chưa gắn nhân viên => không dòng nào.
-- Safety: Idempotent (IF NOT EXISTS, CREATE OR ALTER), không NOLOCK, không dynamic SQL, không đổi cột, không seed dữ liệu;
--         sắp xếp theo whitelist, luôn có khóa phụ để các trang không xáo trộn.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0159: TA period confirmation ---';
GO

-- =========================================================================
-- 1. Index theo nhân viên
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_Ta_TimecardConfirmations_Employee' AND [object_id] = OBJECT_ID(N'[dbo].[Ta_TimecardConfirmations]'))
    CREATE NONCLUSTERED INDEX [IX_Ta_TimecardConfirmations_Employee] ON [dbo].[Ta_TimecardConfirmations] ([EmployeeId]) INCLUDE ([PeriodId], [Status]);
GO

-- =========================================================================
-- 2. Tiến độ xác nhận của một kỳ
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_PeriodConfirmation_GetSummary]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @PeriodId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT p.[Id] AS [PeriodId], p.[LegalEntityId], p.[Code] AS [PeriodCode], p.[Status] AS [PeriodStatus], p.[ConfirmationDueDate],
           ISNULL(c.[TotalCount], 0) AS [TotalCount],
           ISNULL(c.[PendingCount], 0) AS [PendingCount],
           ISNULL(c.[ConfirmedCount], 0) AS [ConfirmedCount],
           ISNULL(c.[AutoConfirmedCount], 0) AS [AutoConfirmedCount],
           ISNULL(c.[DisputedCount], 0) AS [DisputedCount],
           ISNULL(c.[ResolvedCount], 0) AS [ResolvedCount],
           (SELECT COUNT(DISTINCT d.[EmployeeId])
            FROM [dbo].[Ta_TimecardDays] d
            WHERE d.[PeriodId] = p.[Id] AND d.[IsDeleted] = 0
              AND NOT EXISTS (SELECT 1 FROM [dbo].[Ta_TimecardConfirmations] x WHERE x.[PeriodId] = p.[Id] AND x.[EmployeeId] = d.[EmployeeId])
           ) AS [EmployeesWithoutConfirmationCount]
    FROM [dbo].[Ta_TimecardPeriods] p
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.period.manage', p.[LegalEntityId]) v
    OUTER APPLY (SELECT COUNT(1) AS [TotalCount],
                        SUM(CASE WHEN x.[Status] = N'Pending' THEN 1 ELSE 0 END) AS [PendingCount],
                        SUM(CASE WHEN x.[Status] = N'Confirmed' THEN 1 ELSE 0 END) AS [ConfirmedCount],
                        SUM(CASE WHEN x.[Status] = N'AutoConfirmed' THEN 1 ELSE 0 END) AS [AutoConfirmedCount],
                        SUM(CASE WHEN x.[Status] = N'Disputed' THEN 1 ELSE 0 END) AS [DisputedCount],
                        SUM(CASE WHEN x.[Status] = N'Resolved' THEN 1 ELSE 0 END) AS [ResolvedCount]
                 FROM [dbo].[Ta_TimecardConfirmations] x
                 WHERE x.[PeriodId] = p.[Id]) c
    WHERE p.[Id] = @PeriodId;
END;
GO

-- =========================================================================
-- 3. Các dòng xác nhận của một kỳ
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_PeriodConfirmation_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @PeriodId UNIQUEIDENTIFIER,
    @Status NVARCHAR(20) = NULL,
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
    DECLARE @Dir NVARCHAR(4) = CASE WHEN UPPER(ISNULL(@SortOrder, N'')) = N'DESC' THEN N'DESC' ELSE N'ASC' END;

    DECLARE @Allowed BIT = 0;
    SELECT @Allowed = 1
    FROM [dbo].[Ta_TimecardPeriods] p
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.period.manage', p.[LegalEntityId]) v
    WHERE p.[Id] = @PeriodId;

    SELECT c.[Id], c.[EmployeeId], e.[EmployeeCode], LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
           e.[UserId] AS [EmployeeUserId], c.[Status], c.[DisputedDatesJson], c.[Comment], c.[RespondedAtUtc],
           c.[ResolvedByUserId], ru.[FullName] AS [ResolvedByName], c.[ResolvedAtUtc], c.[ResolutionNote], c.[RowVersion]
    INTO #rows
    FROM [dbo].[Ta_TimecardConfirmations] c
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = c.[EmployeeId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[Identity_Users] ru ON ru.[Id] = c.[ResolvedByUserId]
    WHERE @Allowed = 1
      AND c.[PeriodId] = @PeriodId
      AND (@Status IS NULL OR c.[Status] = @Status)
      AND (@Search IS NULL OR e.[EmployeeCode] LIKE @Search OR CONCAT(pp.[LastName], N' ', pp.[FirstName]) LIKE @Search);

    SELECT @TotalCount = COUNT(1) FROM #rows;

    SELECT r.*
    FROM #rows r
    ORDER BY
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'ASC' THEN r.[EmployeeName] END ASC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'DESC' THEN r.[EmployeeName] END DESC,
        CASE WHEN @SortBy = N'Status' AND @Dir = N'ASC' THEN r.[Status] END ASC,
        CASE WHEN @SortBy = N'Status' AND @Dir = N'DESC' THEN r.[Status] END DESC,
        CASE WHEN @SortBy = N'RespondedAtUtc' AND @Dir = N'ASC' THEN r.[RespondedAtUtc] END ASC,
        CASE WHEN @SortBy = N'RespondedAtUtc' AND @Dir = N'DESC' THEN r.[RespondedAtUtc] END DESC,
        -- Mặc định: khiếu nại chưa xử lý lên đầu, rồi theo mã nhân viên.
        CASE WHEN @SortBy IS NULL OR @SortBy NOT IN (N'EmployeeName', N'Status', N'RespondedAtUtc', N'EmployeeCode')
             THEN CASE r.[Status] WHEN N'Disputed' THEN 0 WHEN N'Pending' THEN 1 ELSE 2 END END ASC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'DESC' THEN r.[EmployeeCode] END DESC,
        r.[EmployeeCode], r.[Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- =========================================================================
-- 4. Xác nhận công của chính người đăng nhập
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_PeriodConfirmation_Mine_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT TOP (24)
           c.[Id], c.[PeriodId], p.[Code] AS [PeriodCode], p.[LegalEntityId], le.[Name] AS [LegalEntityName], p.[FromDate], p.[ToDate],
           p.[Status] AS [PeriodStatus], p.[ConfirmationDueDate], c.[EmployeeId], c.[Status], c.[DisputedDatesJson], c.[Comment],
           c.[RespondedAtUtc], c.[ResolvedAtUtc], c.[ResolutionNote]
    FROM [dbo].[Ta_TimecardConfirmations] c
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = c.[EmployeeId]
    JOIN [dbo].[Ta_TimecardPeriods] p ON p.[Id] = c.[PeriodId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = p.[LegalEntityId]
    WHERE @CurrentUserId IS NOT NULL
      AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
      AND e.[UserId] = @CurrentUserId
      AND e.[IsDeleted] = 0
    ORDER BY p.[FromDate] DESC, p.[Id], c.[Id];
END;
GO

PRINT '--- Migration 20261205_0159 done ---';
GO
