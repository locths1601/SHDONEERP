-- =========================================================================
-- MIGRATION: 20261127_0072_HrmEmployeeWorkPhoneContactCard.sql
-- Module: HRM — Số điện thoại công việc + thẻ liên hệ nhanh (PO 27/11/2026)
-- Mô tả:
--   1. Hrm_Employees.WorkPhone — SĐT công việc do HR nhập (khác SĐT cá nhân trong lý lịch).
--   2. sp_Hrm_Employee_GetAccountInfo (+WorkPhone) — tab Quá trình công tác sửa email / SĐT công việc.
--   3. sp_Hrm_Employee_GetContactCard — thẻ liên hệ nhanh: MỌI tài khoản đang hoạt động xem được, CHỈ trả thông tin
--      công việc (mã, tên, chức danh, đơn vị, pháp nhân, email + SĐT công việc). Tra theo hồ sơ hoặc theo tài khoản
--      (người lập / người duyệt); tài khoản không gắn hồ sơ → tên + email tài khoản.
-- Safety: Idempotent (IF NOT EXISTS / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
PRINT '--- Migration 20261127_0072: HRM work phone + contact card ---';
GO

IF COL_LENGTH('dbo.Hrm_Employees', 'WorkPhone') IS NULL
    ALTER TABLE [dbo].[Hrm_Employees] ADD [WorkPhone] NVARCHAR(20) NULL;
GO

/* Tài khoản đăng nhập + email / SĐT công việc của một hồ sơ (quyền và phạm vi kiểm ở service). */
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_GetAccountInfo]
    @EmployeeId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SELECT e.[Id] AS [EmployeeId], e.[EmployeeCode], e.[LegalEntityId], e.[Status] AS [EmployeeStatus], e.[WorkEmail], e.[WorkPhone],
           e.[UserId], u.[Username], u.[Email] AS [UserEmail], u.[IsActive] AS [IsUserActive], u.[LockSource]
    FROM [dbo].[Hrm_Employees] e
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = e.[UserId]
    WHERE e.[Id] = @EmployeeId AND e.[IsDeleted] = 0;
END;
GO

/*
 * Thẻ liên hệ nhanh. Fail-closed: người xem phải là tài khoản đang hoạt động; không có → không trả dòng nào.
 * Ưu tiên @EmployeeId; không có thì tìm hồ sơ gắn @UserId (hồ sơ đang làm việc trước, mới nhất trước).
 */
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_GetContactCard]
    @EmployeeId UNIQUEIDENTIFIER = NULL,
    @UserId UNIQUEIDENTIFIER = NULL,
    @CurrentUserId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL
       OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] cu WHERE cu.[Id] = @CurrentUserId AND cu.[IsActive] = 1)
        RETURN;
    IF @EmployeeId IS NULL AND @UserId IS NULL
        RETURN;

    DECLARE @Target UNIQUEIDENTIFIER = @EmployeeId;
    IF @Target IS NULL
        SELECT TOP 1 @Target = e.[Id]
        FROM [dbo].[Hrm_Employees] e
        WHERE e.[UserId] = @UserId AND e.[IsDeleted] = 0
        ORDER BY CASE WHEN e.[Status] = N'Resigned' THEN 1 ELSE 0 END, e.[JoinedDate] DESC, e.[EmployeeCode];

    IF @Target IS NOT NULL
    BEGIN
        SELECT e.[Id] AS [EmployeeId], e.[EmployeeCode],
               COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(p.[LastName], N' ', p.[FirstName]))), N''), e.[EmployeeCode]) AS [FullName],
               NULLIF(e.[JobTitle], N'') AS [PositionName], NULLIF(e.[Department], N'') AS [DepartmentName],
               le.[Name] AS [LegalEntityName], e.[WorkEmail], e.[WorkPhone], e.[Status] AS [EmployeeStatus],
               CAST(0 AS BIT) AS [IsAccountOnly]
        FROM [dbo].[Hrm_Employees] e
        LEFT JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
        LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
        WHERE e.[Id] = @Target AND e.[IsDeleted] = 0;
        RETURN;
    END;

    -- Tài khoản không gắn hồ sơ nhân sự (vd. quản trị hệ thống): chỉ tên + email tài khoản
    SELECT CAST(NULL AS UNIQUEIDENTIFIER) AS [EmployeeId], CAST(NULL AS NVARCHAR(50)) AS [EmployeeCode],
           u.[FullName], CAST(NULL AS NVARCHAR(200)) AS [PositionName], CAST(NULL AS NVARCHAR(200)) AS [DepartmentName],
           CAST(NULL AS NVARCHAR(200)) AS [LegalEntityName], u.[Email] AS [WorkEmail], CAST(NULL AS NVARCHAR(20)) AS [WorkPhone],
           CAST(NULL AS NVARCHAR(20)) AS [EmployeeStatus], CAST(1 AS BIT) AS [IsAccountOnly]
    FROM [dbo].[Identity_Users] u
    WHERE u.[Id] = @UserId;
END;
GO

PRINT '--- Migration 20261127_0072 completed ---';
