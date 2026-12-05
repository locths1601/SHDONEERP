-- =========================================================================
-- MIGRATION: 20261127_0069_IdentityAccessMatrix.sql
-- Module: Identity — Ma trận phân quyền 3 lớp (đợt 2)
-- Thiết kế: docs/superpowers/specs/2026-11-27-account-admin-design.md §5.5
-- Mô tả (chỉ SP đọc, không đổi schema):
--   1. sp_Identity_AccessMatrix_Get — quyền (phân loại Chức năng / Nghiệp vụ, phân hệ + tính năng theo registry), nhóm, grant.
--   2. sp_Identity_AccessMatrix_GetMemberships — người dùng × nhóm + phạm vi (phân trang theo người dùng, membership dạng JSON).
--   3. sp_Identity_Permission_GetHolders — ai đang có một mã quyền (qua nhóm nào, phạm vi nào).
-- Phân loại: action view/create/edit/delete/manage/assign/config = Functional; còn lại (approve, import, export, sign…) = Business.
-- Fail-closed: @CurrentUserId NULL / bị khóa / thiếu quyền Global (thiết kế §5.3: identity.* chỉ hiệu lực ở phạm vi Global) → tập rỗng. Không dynamic SQL, không NOLOCK. Idempotent (CREATE OR ALTER).
-- Phụ thuộc: 20261127_0068 (fn_Identity_HasGlobalPermission).
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
PRINT '--- Migration 20261127_0069: Identity access matrix ---';
GO

/* 3 tập kết quả: (1) quyền, (2) nhóm, (3) grant nhóm × quyền. */
CREATE OR ALTER PROCEDURE [dbo].[sp_Identity_AccessMatrix_Get]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Allowed BIT = 0;
    IF @CurrentUserId IS NOT NULL
       AND EXISTS (SELECT 1 FROM [dbo].[fn_Identity_HasGlobalPermission](@CurrentUserId, N'identity.group.view') f WHERE f.[HasPermission] = 1)
       AND EXISTS (SELECT 1 FROM [dbo].[fn_Identity_HasGlobalPermission](@CurrentUserId, N'identity.permission.view') f WHERE f.[HasPermission] = 1)
        SET @Allowed = 1;

    ;WITH mapped AS (
        SELECT p.[Id] AS [PermissionId], ft.[Id] AS [FeatureId], ft.[Name] AS [FeatureName], m.[Name] AS [ModuleName],
               ISNULL(m.[OrderIndex], 999) AS [ModuleOrder],
               ROW_NUMBER() OVER (PARTITION BY p.[Id] ORDER BY ISNULL(m.[OrderIndex], 999), ISNULL(ft.[OrderIndex], 999), ft.[Name]) AS [rn]
        FROM [dbo].[Identity_Permissions] p
        JOIN [dbo].[System_FeatureActionPermissions] a ON a.[PermissionId] = p.[Id] OR a.[PermissionCode] = p.[Code]
        JOIN [dbo].[System_Features] ft ON ft.[Id] = a.[FeatureId]
        JOIN [dbo].[System_Modules] m ON m.[Id] = ft.[ModuleId]
    ),
    perms AS (
        SELECT p.[Id], p.[Code], p.[Name], p.[Description], p.[Module],
               CASE WHEN CHARINDEX(N'.', p.[Code]) > 0 THEN RIGHT(p.[Code], CHARINDEX(N'.', REVERSE(p.[Code])) - 1) ELSE p.[Code] END AS [ActionCode]
        FROM [dbo].[Identity_Permissions] p
    )
    SELECT pr.[Id] AS [PermissionId], pr.[Code], pr.[Name], pr.[Description], pr.[Module],
           COALESCE(mp.[ModuleName], pr.[Module]) AS [ModuleName],
           ISNULL(mp.[ModuleOrder], 999) AS [ModuleOrder],
           mp.[FeatureId], COALESCE(mp.[FeatureName], N'Khác') AS [FeatureName],
           pr.[ActionCode],
           CASE WHEN pr.[ActionCode] IN (N'view', N'create', N'edit', N'delete', N'manage', N'assign', N'config') THEN N'Functional' ELSE N'Business' END AS [Category],
           CAST(CASE WHEN pr.[Code] LIKE N'identity.%' THEN 1 ELSE 0 END AS BIT) AS [IsIdentity]
    FROM perms pr
    LEFT JOIN mapped mp ON mp.[PermissionId] = pr.[Id] AND mp.[rn] = 1
    WHERE @Allowed = 1
    ORDER BY ISNULL(mp.[ModuleOrder], 999), COALESCE(mp.[ModuleName], pr.[Module]), COALESCE(mp.[FeatureName], N'Khác'), pr.[Code];

    SELECT g.[Id], g.[Code], g.[Name], g.[Description], g.[ScopeType], g.[IsSystem], g.[IsActive],
           (SELECT COUNT(DISTINCT m.[UserId]) FROM [dbo].[Identity_UserGroupMembers] m WHERE m.[UserGroupId] = g.[Id]) AS [MemberCount],
           g.[RowVersion]
    FROM [dbo].[Identity_UserGroups] g
    WHERE @Allowed = 1
    ORDER BY CASE g.[Code] WHEN N'ADMINISTRATORS' THEN 0 WHEN N'ALL_STAFF' THEN 1 ELSE 2 END, g.[Name];

    SELECT gp.[UserGroupId], gp.[PermissionId]
    FROM [dbo].[Identity_UserGroupPermissions] gp
    WHERE @Allowed = 1;
END;
GO

/* Người dùng × nhóm + phạm vi. Phân trang theo người dùng; membership của từng người ở cột JSON. */
CREATE OR ALTER PROCEDURE [dbo].[sp_Identity_AccessMatrix_GetMemberships]
    @SearchTerm NVARCHAR(200) = NULL,
    @UserGroupId UNIQUEIDENTIFIER = NULL,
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
    IF @PageSize > 200 SET @PageSize = 200;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');

    IF @CurrentUserId IS NULL
       OR NOT EXISTS (SELECT 1 FROM [dbo].[fn_Identity_HasGlobalPermission](@CurrentUserId, N'identity.group.view') f WHERE f.[HasPermission] = 1)
    BEGIN
        SELECT TOP 0 u.[Id] AS [UserId], u.[Username], u.[FullName], u.[IsActive], CAST(NULL AS NVARCHAR(50)) AS [EmployeeCode],
               CAST(NULL AS NVARCHAR(MAX)) AS [MembershipsJson]
        FROM [dbo].[Identity_Users] u;
        RETURN;
    END;

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    SELECT u.[Id]
    INTO #f
    FROM [dbo].[Identity_Users] u
    WHERE (@UserGroupId IS NULL OR EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupMembers] m WHERE m.[UserId] = u.[Id] AND m.[UserGroupId] = @UserGroupId))
      AND (@SearchTerm IS NULL
           OR u.[Username] LIKE N'%' + @SearchTerm + N'%'
           OR u.[FullName] LIKE N'%' + @SearchTerm + N'%'
           OR u.[Email] LIKE N'%' + @SearchTerm + N'%'
           OR EXISTS (SELECT 1 FROM [dbo].[Hrm_Employees] e WHERE e.[UserId] = u.[Id] AND e.[IsDeleted] = 0 AND e.[EmployeeCode] LIKE N'%' + @SearchTerm + N'%'));

    SELECT @TotalCount = COUNT(1) FROM #f;

    SELECT u.[Id] AS [UserId], u.[Username], u.[FullName], u.[IsActive], pe.[EmployeeCode],
           (SELECT m.[Id] AS [membershipId], m.[UserGroupId] AS [userGroupId], g.[ScopeType] AS [scopeType],
                   m.[ScopeLegalEntityId] AS [scopeLegalEntityId], le.[Name] AS [scopeLegalEntityName],
                   m.[ScopeBusinessUnitId] AS [scopeBusinessUnitId], bu.[Name] AS [scopeBusinessUnitName],
                   m.[ScopeBranchId] AS [scopeBranchId], br.[Name] AS [scopeBranchName]
            FROM [dbo].[Identity_UserGroupMembers] m
            JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
            LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = m.[ScopeLegalEntityId]
            LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = m.[ScopeBusinessUnitId]
            LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = m.[ScopeBranchId]
            WHERE m.[UserId] = u.[Id]
            FOR JSON PATH, INCLUDE_NULL_VALUES) AS [MembershipsJson]
    FROM [dbo].[Identity_Users] u
    JOIN #f ON #f.[Id] = u.[Id]
    OUTER APPLY (SELECT TOP 1 e.[EmployeeCode] FROM [dbo].[Hrm_Employees] e WHERE e.[UserId] = u.[Id] AND e.[IsDeleted] = 0 ORDER BY e.[CreatedAtUtc]) pe
    ORDER BY u.[IsActive] DESC, u.[FullName], u.[Username], u.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

/* Ai đang có một mã quyền: qua nhóm được cấp (kèm phạm vi) hoặc qua ADMINISTRATORS (mọi quyền). */
CREATE OR ALTER PROCEDURE [dbo].[sp_Identity_Permission_GetHolders]
    @PermissionId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL
       OR NOT EXISTS (SELECT 1 FROM [dbo].[fn_Identity_HasGlobalPermission](@CurrentUserId, N'identity.permission.view') f WHERE f.[HasPermission] = 1)
    BEGIN
        SELECT TOP 0 u.[Id] AS [UserId], u.[Username], u.[FullName], u.[IsActive], CAST(NULL AS NVARCHAR(100)) AS [GroupName],
               CAST(NULL AS NVARCHAR(30)) AS [ScopeType], CAST(NULL AS NVARCHAR(250)) AS [ScopeName]
        FROM [dbo].[Identity_Users] u;
        RETURN;
    END;

    SELECT u.[Id] AS [UserId], u.[Username], u.[FullName], u.[IsActive], g.[Name] AS [GroupName], g.[ScopeType],
           COALESCE(br.[Name], bu.[Name], le.[Name]) AS [ScopeName]
    FROM [dbo].[Identity_UserGroupPermissions] gp
    JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = gp.[UserGroupId] AND g.[IsActive] = 1
    JOIN [dbo].[Identity_UserGroupMembers] m ON m.[UserGroupId] = g.[Id]
    JOIN [dbo].[Identity_Users] u ON u.[Id] = m.[UserId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = m.[ScopeLegalEntityId]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = m.[ScopeBusinessUnitId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = m.[ScopeBranchId]
    WHERE gp.[PermissionId] = @PermissionId AND g.[Code] <> N'ADMINISTRATORS'
    UNION ALL
    SELECT u.[Id], u.[Username], u.[FullName], u.[IsActive], g.[Name], g.[ScopeType], CAST(NULL AS NVARCHAR(250))
    FROM [dbo].[Identity_UserGroupMembers] m
    JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId] AND g.[Code] = N'ADMINISTRATORS' AND g.[IsActive] = 1
    JOIN [dbo].[Identity_Users] u ON u.[Id] = m.[UserId]
    WHERE EXISTS (SELECT 1 FROM [dbo].[Identity_Permissions] p WHERE p.[Id] = @PermissionId)
    ORDER BY [IsActive] DESC, [FullName];
END;
GO

PRINT '--- Migration 20261127_0069 completed ---';
