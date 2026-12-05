-- =========================================================================
-- MIGRATION: 20261127_0070_IdentitySso.sql
-- Module: Identity — Đăng nhập SSO Microsoft Entra ID / Google Workspace (đợt 3)
-- Thiết kế: docs/superpowers/specs/2026-11-27-account-admin-design.md (§5.1, §5.6)
-- Mô tả:
--   1. Identity_UserExternalLogins — liên kết tài khoản với định danh nhà cung cấp (unique Provider + ProviderSubject).
--   2. Identity_RefreshTokens.LoginMethod — Password | Sso (phiên SSO không bị buộc đổi mật khẩu khi làm mới token).
--   3. sp_Identity_User_GetPaged (+HasSso), sp_Identity_User_GetById (+ tập kết quả liên kết SSO).
-- Safety: Idempotent (IF NOT EXISTS / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
PRINT '--- Migration 20261127_0070: Identity SSO ---';
GO

IF OBJECT_ID('dbo.Identity_UserExternalLogins', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Identity_UserExternalLogins] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_Identity_UserExternalLogins] PRIMARY KEY,
        [UserId] UNIQUEIDENTIFIER NOT NULL,
        [Provider] NVARCHAR(20) NOT NULL,
        [ProviderSubject] NVARCHAR(200) NOT NULL,
        [EmailAtLink] NVARCHAR(100) NULL,
        [LinkedAtUtc] DATETIME2(7) NOT NULL,
        [LastUsedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [FK_Identity_UserExternalLogins_User] FOREIGN KEY ([UserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [CK_Identity_UserExternalLogins_Provider] CHECK ([Provider] IN (N'Microsoft', N'Google'))
    );
END;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'UX_Identity_UserExternalLogins_Provider_Subject' AND [object_id] = OBJECT_ID('dbo.Identity_UserExternalLogins'))
    CREATE UNIQUE INDEX [UX_Identity_UserExternalLogins_Provider_Subject] ON [dbo].[Identity_UserExternalLogins] ([Provider], [ProviderSubject]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'IX_Identity_UserExternalLogins_UserId' AND [object_id] = OBJECT_ID('dbo.Identity_UserExternalLogins'))
    CREATE INDEX [IX_Identity_UserExternalLogins_UserId] ON [dbo].[Identity_UserExternalLogins] ([UserId]);
GO

IF COL_LENGTH('dbo.Identity_RefreshTokens', 'LoginMethod') IS NULL
    ALTER TABLE [dbo].[Identity_RefreshTokens] ADD [LoginMethod] NVARCHAR(20) NULL;
GO

-- =========================================================================
-- SP ĐỌC (Rule 15) — bản 0068 + cột / tập kết quả SSO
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
               CAST(0 AS BIT) AS [HasPassword], CAST(0 AS BIT) AS [HasSso], u.[LastLoginAtUtc], u.[LockedAtUtc], u.[LockReason], u.[LockSource], u.[CreatedAtUtc],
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
           CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[Identity_UserExternalLogins] x WHERE x.[UserId] = u.[Id]) THEN 1 ELSE 0 END AS BIT) AS [HasSso],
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

/* 4 tập kết quả: (1) tài khoản, (2) hồ sơ nhân sự đã gắn, (3) nhóm + phạm vi, (4) liên kết SSO (đợt 3). */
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

    SELECT x.[Id], x.[Provider], x.[EmailAtLink], x.[LinkedAtUtc], x.[LastUsedAtUtc]
    FROM [dbo].[Identity_UserExternalLogins] x
    WHERE x.[UserId] = @Id AND @Allowed = 1
    ORDER BY x.[Provider], x.[LinkedAtUtc];
END;
GO

/* Liên kết SSO của chính người đang đăng nhập (trang Tài khoản của tôi). Tài khoản khóa / không có → rỗng. */
CREATE OR ALTER PROCEDURE [dbo].[sp_Identity_User_GetMyExternalLogins]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT x.[Id], x.[Provider], x.[EmailAtLink], x.[LinkedAtUtc], x.[LastUsedAtUtc]
    FROM [dbo].[Identity_UserExternalLogins] x
    JOIN [dbo].[Identity_Users] u ON u.[Id] = x.[UserId] AND u.[IsActive] = 1
    WHERE @CurrentUserId IS NOT NULL AND x.[UserId] = @CurrentUserId
    ORDER BY x.[Provider], x.[LinkedAtUtc];
END;
GO

PRINT '--- Migration 20261127_0070 hoàn tất ---';
GO
