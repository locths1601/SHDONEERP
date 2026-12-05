-- =========================================================================
-- MIGRATION: 20261119_0057_AuditLogLegalEntityCode.sql
-- Module: Identity / Audit — Nhật ký kiểm toán
-- Mô tả (QA 19/11/2026 — BUG-UI-01):
--   Lưới Nhật ký kiểm toán hiển thị cột "Pháp nhân" bằng TÊN đầy đủ vì SP không trả
--   LegalEntityCode (FE ưu tiên Code, fallback Name) -> tên dài gãy 5-6 dòng, mỗi dòng
--   lưới cao gấp ~4 lần, giảm mật độ hiển thị (vi phạm Rule 25 mục 4).
--   Sửa: bổ sung cột [LegalEntityCode] cho sp_Audit_SystemLog_GetPaged / _GetById.
--   Định nghĩa SP lấy nguyên từ 20261026_0011; chỉ thêm 1 cột đầu ra, không đổi logic/quyền.
--   Đồng thời cấp đủ các mã quyền chưa gán cho nhóm hệ thống ADMINISTRATORS
--   (org.unit.view/manage, identity.audit.view/export) để màn "Nhóm người dùng" phản ánh
--   đúng toàn quyền (idempotent).
-- =========================================================================
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Audit_SystemLog_GetPaged]
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @FromDateUtc DATETIME2 = NULL,
    @ToDateUtc DATETIME2 = NULL,
    @UserId UNIQUEIDENTIFIER = NULL,
    @Action NVARCHAR(50) = NULL,
    @EntityName NVARCHAR(100) = NULL,
    @EntityId NVARCHAR(100) = NULL,
    @CorrelationId NVARCHAR(100) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;

    -- Kiểm tra quyền xem audit log (identity.audit.view)
    DECLARE @IsGlobalAdmin BIT = 0;
    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
    BEGIN
        SET @IsGlobalAdmin = 1;
    END;

    -- Lấy danh sách pháp nhân mà CurrentUser được phép xem audit
    DECLARE @AllowedLegalEntities TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @IsGlobalAdmin = 1
    BEGIN
        INSERT INTO @AllowedLegalEntities ([Id]) SELECT [Id] FROM [dbo].[Org_LegalEntities];
    END
    ELSE
    BEGIN
        INSERT INTO @AllowedLegalEntities ([Id])
        SELECT DISTINCT ugm.[ScopeLegalEntityId]
        FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
        WHERE ugm.[UserId] = @CurrentUserId 
          AND ug.[IsActive] = 1 
          AND p.[Code] = 'identity.audit.view'
          AND ugm.[ScopeLegalEntityId] IS NOT NULL;

        -- Nếu có nhóm Global với quyền identity.audit.view
        IF EXISTS (
            SELECT 1
            FROM [dbo].[Identity_UserGroupMembers] ugm
            JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
            JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
            JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
            WHERE ugm.[UserId] = @CurrentUserId 
              AND ug.[IsActive] = 1 
              AND p.[Code] = 'identity.audit.view'
              AND ug.[ScopeType] = 'Global'
        )
        BEGIN
            INSERT INTO @AllowedLegalEntities ([Id]) SELECT [Id] FROM [dbo].[Org_LegalEntities];
        END;
    END;

    -- Nếu user không có quyền trên bất kỳ scope nào, trả về 0 kết quả
    IF NOT EXISTS (SELECT 1 FROM @AllowedLegalEntities) AND @IsGlobalAdmin = 0
    BEGIN
        SET @TotalCount = 0;
        RETURN;
    END;

    -- Đếm tổng số bản ghi phù hợp
    SELECT @TotalCount = COUNT(1)
    FROM [dbo].[Audit_SystemLogs] a
    WHERE (@FromDateUtc IS NULL OR a.[CreatedAtUtc] >= @FromDateUtc)
      AND (@ToDateUtc IS NULL OR a.[CreatedAtUtc] <= @ToDateUtc)
      AND (@UserId IS NULL OR a.[UserId] = @UserId)
      AND (@Action IS NULL OR a.[Action] = @Action)
      AND (@EntityName IS NULL OR a.[EntityName] = @EntityName)
      AND (@EntityId IS NULL OR a.[EntityId] = @EntityId)
      AND (@CorrelationId IS NULL OR a.[CorrelationId] = @CorrelationId)
      AND (@LegalEntityId IS NULL OR a.[LegalEntityId] = @LegalEntityId)
      AND (
          @IsGlobalAdmin = 1 
          OR a.[LegalEntityId] IS NULL 
          OR a.[LegalEntityId] IN (SELECT [Id] FROM @AllowedLegalEntities)
      );

    -- Lấy dữ liệu phân trang
    SELECT 
        a.[Id],
        a.[UserId],
        a.[UserName],
        a.[LegalEntityId],
        le.[Code] AS [LegalEntityCode],
        le.[Name] AS [LegalEntityName],
        a.[Action],
        a.[EntityName],
        a.[EntityId],
        a.[AffectedColumns],
        a.[IpAddress],
        a.[UserAgent],
        a.[CorrelationId],
        a.[CreatedAtUtc]
    FROM [dbo].[Audit_SystemLogs] a
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = a.[LegalEntityId]
    WHERE (@FromDateUtc IS NULL OR a.[CreatedAtUtc] >= @FromDateUtc)
      AND (@ToDateUtc IS NULL OR a.[CreatedAtUtc] <= @ToDateUtc)
      AND (@UserId IS NULL OR a.[UserId] = @UserId)
      AND (@Action IS NULL OR a.[Action] = @Action)
      AND (@EntityName IS NULL OR a.[EntityName] = @EntityName)
      AND (@EntityId IS NULL OR a.[EntityId] = @EntityId)
      AND (@CorrelationId IS NULL OR a.[CorrelationId] = @CorrelationId)
      AND (@LegalEntityId IS NULL OR a.[LegalEntityId] = @LegalEntityId)
      AND (
          @IsGlobalAdmin = 1 
          OR a.[LegalEntityId] IS NULL 
          OR a.[LegalEntityId] IN (SELECT [Id] FROM @AllowedLegalEntities)
      )
    ORDER BY a.[CreatedAtUtc] DESC
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- 9. Stored Procedure: Xem chi tiết một bản ghi Audit Log (Before/After snapshot)
CREATE OR ALTER PROCEDURE [dbo].[sp_Audit_SystemLog_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Kiểm tra phân quyền truy cập
    DECLARE @LogLegalEntityId UNIQUEIDENTIFIER;
    SELECT @LogLegalEntityId = [LegalEntityId] FROM [dbo].[Audit_SystemLogs] WHERE [Id] = @Id;

    DECLARE @CanAccess BIT = 0;
    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
    BEGIN
        SET @CanAccess = 1;
    END
    ELSE IF @LogLegalEntityId IS NULL
    BEGIN
        SET @CanAccess = 1;
    END
    ELSE IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
        WHERE ugm.[UserId] = @CurrentUserId 
          AND ug.[IsActive] = 1 
          AND p.[Code] = 'identity.audit.view'
          AND (ug.[ScopeType] = 'Global' OR ugm.[ScopeLegalEntityId] = @LogLegalEntityId)
    )
    BEGIN
        SET @CanAccess = 1;
    END;

    IF @CanAccess = 0
    BEGIN
        RETURN;
    END;

    SELECT 
        a.[Id],
        a.[UserId],
        a.[UserName],
        a.[LegalEntityId],
        le.[Code] AS [LegalEntityCode],
        le.[Name] AS [LegalEntityName],
        a.[Action],
        a.[EntityName],
        a.[EntityId],
        a.[OldValues],
        a.[NewValues],
        a.[AffectedColumns],
        a.[IpAddress],
        a.[UserAgent],
        a.[CorrelationId],
        a.[CreatedAtUtc]
    FROM [dbo].[Audit_SystemLogs] a
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = a.[LegalEntityId]
    WHERE a.[Id] = @Id;
END;
GO

-- Cấp các quyền còn thiếu cho nhóm ADMINISTRATORS (theo Code, không hardcode Id)
DECLARE @AdminGroupId UNIQUEIDENTIFIER = (SELECT TOP 1 [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS');
IF @AdminGroupId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId])
    SELECT @AdminGroupId, p.[Id]
    FROM [dbo].[Identity_Permissions] p
    WHERE NOT EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] gp
        WHERE gp.[UserGroupId] = @AdminGroupId AND gp.[PermissionId] = p.[Id]
    );
END;
GO
