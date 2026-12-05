-- =========================================================================
-- MIGRATION: 20261127_0068_IdentityAccountAdmin.sql
-- Module: Identity — Quản trị tài khoản người dùng (đợt 1)
-- Thiết kế: docs/superpowers/specs/2026-11-27-account-admin-design.md (§5.1–5.4)
-- Mô tả:
--   1. Hrm_Employees.WorkEmail — email công việc (khớp tài khoản / SSO).
--   2. Identity_Users: thông tin khóa (nguồn, lý do, thời điểm), khóa tạm do đăng nhập sai, lần đổi mật khẩu, người tạo.
--   3. Quyền identity.user.manage (khóa / mở / đặt lại mật khẩu).
--   4. fn_Identity_HasGlobalPermission — kiểm quyền phạm vi Global dùng chung cho SP đọc.
--   5. SP đọc (Rule 15): sp_Identity_User_GetPaged / _GetById / _Lookup / _GetBulkCandidates, sp_Hrm_Employee_GetAccountInfo.
-- Phạm vi dữ liệu: quản trị tài khoản là nghiệp vụ toàn tập đoàn — identity.user.* chỉ hiệu lực ở phạm vi Global.
--   SP fail-closed khi @CurrentUserId NULL, tài khoản bị khóa hoặc không có quyền Global.
-- Safety: Idempotent (IF NOT EXISTS / MERGE / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
PRINT '--- Migration 20261127_0068: Identity account admin ---';
GO

-- =========================================================================
-- PHẦN 1: CỘT MỚI
-- =========================================================================
IF COL_LENGTH('dbo.Hrm_Employees', 'WorkEmail') IS NULL
    ALTER TABLE [dbo].[Hrm_Employees] ADD [WorkEmail] NVARCHAR(100) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'IX_Hrm_Employees_WorkEmail' AND [object_id] = OBJECT_ID('dbo.Hrm_Employees'))
    CREATE INDEX [IX_Hrm_Employees_WorkEmail] ON [dbo].[Hrm_Employees] ([WorkEmail]) WHERE [WorkEmail] IS NOT NULL;
GO

IF COL_LENGTH('dbo.Identity_Users', 'LockedAtUtc') IS NULL
    ALTER TABLE [dbo].[Identity_Users] ADD [LockedAtUtc] DATETIME2(7) NULL;
IF COL_LENGTH('dbo.Identity_Users', 'LockReason') IS NULL
    ALTER TABLE [dbo].[Identity_Users] ADD [LockReason] NVARCHAR(250) NULL;
IF COL_LENGTH('dbo.Identity_Users', 'LockSource') IS NULL
    ALTER TABLE [dbo].[Identity_Users] ADD [LockSource] NVARCHAR(30) NULL;
IF COL_LENGTH('dbo.Identity_Users', 'PasswordChangedAtUtc') IS NULL
    ALTER TABLE [dbo].[Identity_Users] ADD [PasswordChangedAtUtc] DATETIME2(7) NULL;
IF COL_LENGTH('dbo.Identity_Users', 'FailedLoginCount') IS NULL
    ALTER TABLE [dbo].[Identity_Users] ADD [FailedLoginCount] INT NOT NULL CONSTRAINT [DF_Identity_Users_FailedLoginCount] DEFAULT 0;
IF COL_LENGTH('dbo.Identity_Users', 'LockoutEndUtc') IS NULL
    ALTER TABLE [dbo].[Identity_Users] ADD [LockoutEndUtc] DATETIME2(7) NULL;
IF COL_LENGTH('dbo.Identity_Users', 'CreatedByUserId') IS NULL
    ALTER TABLE [dbo].[Identity_Users] ADD [CreatedByUserId] UNIQUEIDENTIFIER NULL;
GO

-- Tài khoản đang bị khóa trước migration chỉ có thể do HRM khóa (chưa có màn quản trị tài khoản)
UPDATE [dbo].[Identity_Users] SET [LockSource] = 'Hrm' WHERE [IsActive] = 0 AND [LockSource] IS NULL;
GO

-- =========================================================================
-- PHẦN 2: QUYỀN (Rule 40)
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('identity.user.manage', N'Quản trị tài khoản', 'Identity', N'Khóa, mở khóa, đặt lại mật khẩu tài khoản người dùng')
) AS src ([Code], [Name], [Module], [Description])
ON (target.[Code] = src.[Code])
WHEN MATCHED THEN
    UPDATE SET target.[Name] = src.[Name], target.[Module] = src.[Module], target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Module], [Description], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Module], src.[Description], SYSUTCDATETIME());
GO

-- =========================================================================
-- PHẦN 3: HÀM KIỂM QUYỀN
-- =========================================================================
/* Người dùng đang hoạt động có mã quyền ở phạm vi Global (thành viên ADMINISTRATORS = mọi quyền). */
CREATE OR ALTER FUNCTION [dbo].[fn_Identity_HasGlobalPermission] (@UserId UNIQUEIDENTIFIER, @Code NVARCHAR(100))
RETURNS TABLE
AS
RETURN
    SELECT CAST(CASE WHEN EXISTS (
        SELECT 1
        FROM [dbo].[Identity_Users] u
        WHERE u.[Id] = @UserId AND u.[IsActive] = 1
          AND (
              EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupMembers] m
                      JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
                      WHERE m.[UserId] = u.[Id] AND g.[Code] = 'ADMINISTRATORS' AND g.[IsActive] = 1)
              OR EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupMembers] m
                         JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
                         JOIN [dbo].[Identity_UserGroupPermissions] gp ON gp.[UserGroupId] = g.[Id]
                         JOIN [dbo].[Identity_Permissions] p ON p.[Id] = gp.[PermissionId]
                         WHERE m.[UserId] = u.[Id] AND g.[IsActive] = 1 AND g.[ScopeType] = 'Global' AND p.[Code] = @Code)
          )
    ) THEN 1 ELSE 0 END AS BIT) AS [HasPermission];
GO

/* Người dùng đang hoạt động có mã quyền ở bất kỳ phạm vi nào. */
CREATE OR ALTER FUNCTION [dbo].[fn_Identity_HasAnyScopePermission] (@UserId UNIQUEIDENTIFIER, @Code NVARCHAR(100))
RETURNS TABLE
AS
RETURN
    SELECT CAST(CASE WHEN EXISTS (
        SELECT 1
        FROM [dbo].[Identity_Users] u
        WHERE u.[Id] = @UserId AND u.[IsActive] = 1
          AND (
              EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupMembers] m
                      JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
                      WHERE m.[UserId] = u.[Id] AND g.[Code] = 'ADMINISTRATORS' AND g.[IsActive] = 1)
              OR EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupMembers] m
                         JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
                         JOIN [dbo].[Identity_UserGroupPermissions] gp ON gp.[UserGroupId] = g.[Id]
                         JOIN [dbo].[Identity_Permissions] p ON p.[Id] = gp.[PermissionId]
                         WHERE m.[UserId] = u.[Id] AND g.[IsActive] = 1 AND p.[Code] = @Code)
          )
    ) THEN 1 ELSE 0 END AS BIT) AS [HasPermission];
GO

-- =========================================================================
-- PHẦN 4: SP ĐỌC
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Identity_User_GetPaged]
    @SearchTerm NVARCHAR(200) = NULL,
    @Status NVARCHAR(30) = NULL,             -- Active | Locked | MustChangePassword
    @HasEmployee BIT = NULL,
    @UserGroupId UNIQUEIDENTIFIER = NULL,
    @SortBy NVARCHAR(50) = N'CreatedAtUtc',
    @SortOrder NVARCHAR(10) = N'DESC',
    @PageNumber INT = 1,
    @PageSize INT = 25,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 200 SET @PageSize = 200;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    IF @SortBy IS NULL OR @SortBy NOT IN (N'Username', N'FullName', N'Email', N'LastLoginAtUtc', N'CreatedAtUtc') SET @SortBy = N'CreatedAtUtc';
    DECLARE @Desc BIT = CASE WHEN UPPER(ISNULL(@SortOrder, N'DESC')) = N'ASC' THEN 0 ELSE 1 END;

    IF @CurrentUserId IS NULL
       OR NOT EXISTS (SELECT 1 FROM [dbo].[fn_Identity_HasGlobalPermission](@CurrentUserId, N'identity.user.view') f WHERE f.[HasPermission] = 1)
    BEGIN
        SELECT TOP 0 u.[Id], u.[Username], u.[Email], u.[FullName], u.[PhoneNumber], u.[IsActive], u.[MustChangePassword],
               CAST(0 AS BIT) AS [HasPassword], u.[LastLoginAtUtc], u.[LockedAtUtc], u.[LockReason], u.[LockSource], u.[CreatedAtUtc],
               0 AS [EmployeeCount], CAST(NULL AS UNIQUEIDENTIFIER) AS [PrimaryEmployeeId], CAST(NULL AS NVARCHAR(50)) AS [PrimaryEmployeeCode],
               CAST(NULL AS NVARCHAR(300)) AS [PrimaryEmployeeName], CAST(NULL AS NVARCHAR(MAX)) AS [GroupNames]
        FROM [dbo].[Identity_Users] u;
        RETURN;
    END;

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    SELECT u.[Id]
    INTO #f
    FROM [dbo].[Identity_Users] u
    WHERE (@Status IS NULL
           OR (@Status = N'Active' AND u.[IsActive] = 1)
           OR (@Status = N'Locked' AND u.[IsActive] = 0)
           OR (@Status = N'MustChangePassword' AND u.[IsActive] = 1 AND u.[MustChangePassword] = 1))
      AND (@HasEmployee IS NULL
           OR (@HasEmployee = 1 AND EXISTS (SELECT 1 FROM [dbo].[Hrm_Employees] e WHERE e.[UserId] = u.[Id] AND e.[IsDeleted] = 0))
           OR (@HasEmployee = 0 AND NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_Employees] e WHERE e.[UserId] = u.[Id] AND e.[IsDeleted] = 0)))
      AND (@UserGroupId IS NULL OR EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupMembers] m WHERE m.[UserId] = u.[Id] AND m.[UserGroupId] = @UserGroupId))
      AND (@SearchTerm IS NULL
           OR u.[Username] LIKE N'%' + @SearchTerm + N'%'
           OR u.[Email] LIKE N'%' + @SearchTerm + N'%'
           OR u.[FullName] LIKE N'%' + @SearchTerm + N'%'
           OR EXISTS (SELECT 1 FROM [dbo].[Hrm_Employees] e WHERE e.[UserId] = u.[Id] AND e.[IsDeleted] = 0
                      AND (e.[EmployeeCode] LIKE N'%' + @SearchTerm + N'%' OR e.[WorkEmail] LIKE N'%' + @SearchTerm + N'%')));

    SELECT @TotalCount = COUNT(1) FROM #f;

    SELECT u.[Id], u.[Username], u.[Email], u.[FullName], u.[PhoneNumber], u.[IsActive], u.[MustChangePassword],
           CAST(CASE WHEN LEN(u.[PasswordHash]) > 0 THEN 1 ELSE 0 END AS BIT) AS [HasPassword],
           u.[LastLoginAtUtc], u.[LockedAtUtc], u.[LockReason], u.[LockSource], u.[CreatedAtUtc],
           (SELECT COUNT(1) FROM [dbo].[Hrm_Employees] e WHERE e.[UserId] = u.[Id] AND e.[IsDeleted] = 0) AS [EmployeeCount],
           pe.[Id] AS [PrimaryEmployeeId], pe.[EmployeeCode] AS [PrimaryEmployeeCode],
           LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [PrimaryEmployeeName],
           (SELECT STRING_AGG(x.[Name], N', ') FROM (SELECT DISTINCT g.[Name] FROM [dbo].[Identity_UserGroupMembers] m
                JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId] WHERE m.[UserId] = u.[Id]) x) AS [GroupNames]
    FROM [dbo].[Identity_Users] u
    JOIN #f ON #f.[Id] = u.[Id]
    OUTER APPLY (SELECT TOP 1 e.[Id], e.[EmployeeCode], e.[PartyId] FROM [dbo].[Hrm_Employees] e
                 WHERE e.[UserId] = u.[Id] AND e.[IsDeleted] = 0 ORDER BY e.[CreatedAtUtc]) pe
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = pe.[PartyId]
    ORDER BY
        CASE WHEN @Desc = 0 THEN CASE @SortBy WHEN N'Username' THEN u.[Username] WHEN N'FullName' THEN u.[FullName] WHEN N'Email' THEN u.[Email] END END ASC,
        CASE WHEN @Desc = 1 THEN CASE @SortBy WHEN N'Username' THEN u.[Username] WHEN N'FullName' THEN u.[FullName] WHEN N'Email' THEN u.[Email] END END DESC,
        CASE WHEN @Desc = 0 THEN CASE @SortBy WHEN N'LastLoginAtUtc' THEN u.[LastLoginAtUtc] WHEN N'CreatedAtUtc' THEN u.[CreatedAtUtc] END END ASC,
        CASE WHEN @Desc = 1 THEN CASE @SortBy WHEN N'LastLoginAtUtc' THEN u.[LastLoginAtUtc] WHEN N'CreatedAtUtc' THEN u.[CreatedAtUtc] END END DESC,
        u.[Username], u.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

/* 3 tập kết quả: (1) tài khoản, (2) hồ sơ nhân sự đã gắn, (3) nhóm + phạm vi. */
CREATE OR ALTER PROCEDURE [dbo].[sp_Identity_User_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Allowed BIT = 0;
    IF @CurrentUserId IS NOT NULL
       AND EXISTS (SELECT 1 FROM [dbo].[fn_Identity_HasGlobalPermission](@CurrentUserId, N'identity.user.view') f WHERE f.[HasPermission] = 1)
        SET @Allowed = 1;

    SELECT u.[Id], u.[Username], u.[Email], u.[FullName], u.[PhoneNumber], u.[IsActive], u.[MustChangePassword],
           CAST(CASE WHEN LEN(u.[PasswordHash]) > 0 THEN 1 ELSE 0 END AS BIT) AS [HasPassword],
           u.[LastLoginAtUtc], u.[LockedAtUtc], u.[LockReason], u.[LockSource], u.[PasswordChangedAtUtc], u.[LockoutEndUtc],
           u.[CreatedAtUtc], u.[UpdatedAtUtc], u.[CreatedByUserId], cb.[FullName] AS [CreatedByName], u.[RowVersion],
           CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupMembers] m JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
                                  WHERE m.[UserId] = u.[Id] AND g.[Code] = 'ADMINISTRATORS') THEN 1 ELSE 0 END AS BIT) AS [IsAdministrator]
    FROM [dbo].[Identity_Users] u
    LEFT JOIN [dbo].[Identity_Users] cb ON cb.[Id] = u.[CreatedByUserId]
    WHERE u.[Id] = @Id AND @Allowed = 1;

    SELECT e.[Id] AS [EmployeeId], e.[EmployeeCode], LTRIM(RTRIM(CONCAT(p.[LastName], N' ', p.[FirstName]))) AS [FullName],
           le.[Name] AS [LegalEntityName], e.[JobTitle], e.[Status], e.[WorkEmail]
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    WHERE e.[UserId] = @Id AND e.[IsDeleted] = 0 AND @Allowed = 1
    ORDER BY e.[CreatedAtUtc];

    SELECT m.[Id] AS [MembershipId], g.[Id] AS [UserGroupId], g.[Code] AS [GroupCode], g.[Name] AS [GroupName], g.[ScopeType],
           m.[ScopeLegalEntityId], le.[Name] AS [ScopeLegalEntityName],
           m.[ScopeBusinessUnitId], bu.[Name] AS [ScopeBusinessUnitName],
           m.[ScopeBranchId], br.[Name] AS [ScopeBranchName], m.[AssignedAtUtc]
    FROM [dbo].[Identity_UserGroupMembers] m
    JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = m.[ScopeLegalEntityId]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = m.[ScopeBusinessUnitId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = m.[ScopeBranchId]
    WHERE m.[UserId] = @Id AND @Allowed = 1
    ORDER BY g.[Name];
END;
GO

/* Ô chọn người dùng (thêm thành viên nhóm…): chỉ tài khoản đang hoạt động. */
CREATE OR ALTER PROCEDURE [dbo].[sp_Identity_User_Lookup]
    @SearchTerm NVARCHAR(200) = NULL,
    @Top INT = 20,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    IF @Top IS NULL OR @Top < 1 SET @Top = 20;
    IF @Top > 50 SET @Top = 50;

    IF @CurrentUserId IS NULL
       OR (NOT EXISTS (SELECT 1 FROM [dbo].[fn_Identity_HasAnyScopePermission](@CurrentUserId, N'identity.user.view') f WHERE f.[HasPermission] = 1)
           AND NOT EXISTS (SELECT 1 FROM [dbo].[fn_Identity_HasAnyScopePermission](@CurrentUserId, N'identity.group.assign') f WHERE f.[HasPermission] = 1))
    BEGIN
        SELECT TOP 0 u.[Id], u.[Username], u.[FullName], u.[Email], CAST(NULL AS NVARCHAR(50)) AS [EmployeeCode] FROM [dbo].[Identity_Users] u;
        RETURN;
    END;

    SELECT TOP (@Top) u.[Id], u.[Username], u.[FullName], u.[Email], pe.[EmployeeCode]
    FROM [dbo].[Identity_Users] u
    OUTER APPLY (SELECT TOP 1 e.[EmployeeCode] FROM [dbo].[Hrm_Employees] e WHERE e.[UserId] = u.[Id] AND e.[IsDeleted] = 0 ORDER BY e.[CreatedAtUtc]) pe
    WHERE u.[IsActive] = 1
      AND (@SearchTerm IS NULL
           OR u.[Username] LIKE N'%' + @SearchTerm + N'%'
           OR u.[FullName] LIKE N'%' + @SearchTerm + N'%'
           OR u.[Email] LIKE N'%' + @SearchTerm + N'%'
           OR pe.[EmployeeCode] LIKE N'%' + @SearchTerm + N'%')
    ORDER BY u.[FullName], u.[Username];
END;
GO

/* Hồ sơ nhân sự chưa có tài khoản (chưa xóa, chưa nghỉ) — cho "Tạo hàng loạt". */
CREATE OR ALTER PROCEDURE [dbo].[sp_Identity_User_GetBulkCandidates]
    @SearchTerm NVARCHAR(200) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 50,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 50;
    IF @PageSize > 500 SET @PageSize = 500;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');

    IF @CurrentUserId IS NULL
       OR NOT EXISTS (SELECT 1 FROM [dbo].[fn_Identity_HasGlobalPermission](@CurrentUserId, N'identity.user.create') f WHERE f.[HasPermission] = 1)
    BEGIN
        SELECT TOP 0 e.[Id] AS [EmployeeId], e.[EmployeeCode], CAST(NULL AS NVARCHAR(300)) AS [FullName], CAST(NULL AS NVARCHAR(250)) AS [LegalEntityName],
               e.[JobTitle], e.[Status], e.[WorkEmail], CAST(0 AS BIT) AS [EmailInUse], CAST(0 AS BIT) AS [UsernameInUse]
        FROM [dbo].[Hrm_Employees] e;
        RETURN;
    END;

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    SELECT e.[Id]
    INTO #f
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    WHERE e.[IsDeleted] = 0 AND e.[UserId] IS NULL AND ISNULL(e.[Status], N'Active') <> N'Resigned'
      AND (@LegalEntityId IS NULL OR e.[LegalEntityId] = @LegalEntityId)
      AND (@SearchTerm IS NULL
           OR e.[EmployeeCode] LIKE N'%' + @SearchTerm + N'%'
           OR e.[WorkEmail] LIKE N'%' + @SearchTerm + N'%'
           OR CONCAT(p.[LastName], N' ', p.[FirstName]) LIKE N'%' + @SearchTerm + N'%');

    SELECT @TotalCount = COUNT(1) FROM #f;

    SELECT e.[Id] AS [EmployeeId], e.[EmployeeCode], LTRIM(RTRIM(CONCAT(p.[LastName], N' ', p.[FirstName]))) AS [FullName],
           le.[Name] AS [LegalEntityName], e.[JobTitle], e.[Status], e.[WorkEmail],
           CAST(CASE WHEN e.[WorkEmail] IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Email] = e.[WorkEmail]) THEN 1 ELSE 0 END AS BIT) AS [EmailInUse],
           CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Username] = LOWER(e.[EmployeeCode])) THEN 1 ELSE 0 END AS BIT) AS [UsernameInUse]
    FROM [dbo].[Hrm_Employees] e
    JOIN #f ON #f.[Id] = e.[Id]
    JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    ORDER BY e.[EmployeeCode], e.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

/* Tài khoản đăng nhập + email công việc của một hồ sơ (quyền và phạm vi kiểm ở service). */
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_GetAccountInfo]
    @EmployeeId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SELECT e.[Id] AS [EmployeeId], e.[EmployeeCode], e.[LegalEntityId], e.[Status] AS [EmployeeStatus], e.[WorkEmail],
           e.[UserId], u.[Username], u.[Email] AS [UserEmail], u.[IsActive] AS [IsUserActive], u.[LockSource]
    FROM [dbo].[Hrm_Employees] e
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = e.[UserId]
    WHERE e.[Id] = @EmployeeId AND e.[IsDeleted] = 0;
END;
GO

PRINT '--- Migration 20261127_0068 completed ---';
