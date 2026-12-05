-- =========================================================================
-- MIGRATION: 20261127_0067_SysEmailQueueAdmin.sql
-- Module: Hệ thống — Quản trị hàng đợi email (docs/hrm/HRM_OFFBOARDING_E5_DESIGN.md mục 9, mục 14)
-- Mô tả:
--   1. Quyền system.email.view (xem hàng đợi, nội dung mail, lỗi gửi) / system.email.manage (gửi lại, hủy mail chưa gửi).
--   2. Chỉ mục theo thời điểm tạo cho màn danh sách.
--   3. SP đọc (Rule 15): sp_Sys_EmailMessage_GetPagedList / _GetById / _GetSummary.
-- Phạm vi dữ liệu: hàng đợi email là dữ liệu hệ thống (không theo pháp nhân) — chỉ người có quyền system.email.view
--   (kiểm ở API + service). SP fail-closed khi @CurrentUserId NULL hoặc tài khoản bị khóa.
-- Safety: Idempotent (MERGE / IF NOT EXISTS / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- Phụ thuộc: 20261126_0063 (bảng Sys_EmailMessages).
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
PRINT '--- Migration 20261127_0067: Email queue admin ---';
GO

-- =========================================================================
-- PHẦN 1: QUYỀN (Rule 40)
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('system.email.view',   N'Xem hàng đợi email',      'System', N'Xem danh sách email hệ thống đã / đang gửi, nội dung và lỗi gửi'),
    ('system.email.manage', N'Quản trị hàng đợi email', 'System', N'Gửi lại email lỗi / đã ghi ra thư mục thử, hủy email chưa gửi')
) AS src ([Code], [Name], [Module], [Description])
ON (target.[Code] = src.[Code])
WHEN MATCHED THEN
    UPDATE SET target.[Name] = src.[Name], target.[Module] = src.[Module], target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Module], [Description], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Module], src.[Description], SYSUTCDATETIME());
GO

DECLARE @AdminGroupId UNIQUEIDENTIFIER;
SELECT TOP 1 @AdminGroupId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS';
IF @AdminGroupId IS NOT NULL
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Code] IN ('system.email.view', 'system.email.manage')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
GO

-- =========================================================================
-- PHẦN 2: CHỈ MỤC
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'IX_Sys_EmailMessages_CreatedAtUtc' AND [object_id] = OBJECT_ID('dbo.Sys_EmailMessages'))
    CREATE INDEX [IX_Sys_EmailMessages_CreatedAtUtc] ON [dbo].[Sys_EmailMessages] ([CreatedAtUtc] DESC) INCLUDE ([Status], [Category]);
GO

-- =========================================================================
-- PHẦN 3: SP ĐỌC
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Sys_EmailMessage_GetPagedList]
    @Status NVARCHAR(20) = NULL,
    @Category NVARCHAR(60) = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @CreatedFrom DATE = NULL,
    @CreatedTo DATE = NULL,
    @RelatedEntityId UNIQUEIDENTIFIER = NULL,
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
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @Category = NULLIF(LTRIM(RTRIM(@Category)), N'');
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    IF @SortBy IS NULL OR @SortBy NOT IN (N'CreatedAtUtc', N'SentAtUtc', N'Status', N'ToAddress', N'Subject', N'Category', N'Attempts') SET @SortBy = N'CreatedAtUtc';
    DECLARE @Desc BIT = CASE WHEN UPPER(ISNULL(@SortOrder, N'DESC')) = N'ASC' THEN 0 ELSE 1 END;

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
    BEGIN
        SELECT TOP 0 m.[Id], m.[ToAddress], m.[ToName], m.[ToUserId], m.[Subject], m.[Category], m.[RelatedEntityType], m.[RelatedEntityId],
               m.[Status], m.[Attempts], m.[LastError], m.[SentAtUtc], m.[NextAttemptAtUtc], m.[CreatedAtUtc], m.[UpdatedAtUtc]
        FROM [dbo].[Sys_EmailMessages] m;
        RETURN;
    END;

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    DECLARE @ToExclusive DATETIME2 = CASE WHEN @CreatedTo IS NULL THEN NULL ELSE DATEADD(DAY, 1, CAST(@CreatedTo AS DATETIME2)) END;

    SELECT m.[Id]
    INTO #f
    FROM [dbo].[Sys_EmailMessages] m
    WHERE (@Status IS NULL OR m.[Status] = @Status)
      AND (@Category IS NULL OR m.[Category] = @Category)
      AND (@RelatedEntityId IS NULL OR m.[RelatedEntityId] = @RelatedEntityId)
      AND (@CreatedFrom IS NULL OR m.[CreatedAtUtc] >= CAST(@CreatedFrom AS DATETIME2))
      AND (@ToExclusive IS NULL OR m.[CreatedAtUtc] < @ToExclusive)
      AND (@SearchTerm IS NULL
           OR m.[ToAddress] LIKE N'%' + @SearchTerm + N'%'
           OR m.[ToName] LIKE N'%' + @SearchTerm + N'%'
           OR m.[Subject] LIKE N'%' + @SearchTerm + N'%');

    SELECT @TotalCount = COUNT(1) FROM #f;

    SELECT m.[Id], m.[ToAddress], m.[ToName], m.[ToUserId], m.[Subject], m.[Category], m.[RelatedEntityType], m.[RelatedEntityId],
           m.[Status], m.[Attempts], m.[LastError], m.[SentAtUtc], m.[NextAttemptAtUtc], m.[CreatedAtUtc], m.[UpdatedAtUtc]
    FROM [dbo].[Sys_EmailMessages] m
    JOIN #f ON #f.[Id] = m.[Id]
    ORDER BY
        CASE WHEN @Desc = 0 THEN CASE @SortBy WHEN N'Status' THEN m.[Status] WHEN N'ToAddress' THEN m.[ToAddress] WHEN N'Subject' THEN m.[Subject] WHEN N'Category' THEN m.[Category] END END ASC,
        CASE WHEN @Desc = 1 THEN CASE @SortBy WHEN N'Status' THEN m.[Status] WHEN N'ToAddress' THEN m.[ToAddress] WHEN N'Subject' THEN m.[Subject] WHEN N'Category' THEN m.[Category] END END DESC,
        CASE WHEN @Desc = 0 THEN CASE @SortBy WHEN N'CreatedAtUtc' THEN m.[CreatedAtUtc] WHEN N'SentAtUtc' THEN m.[SentAtUtc] END END ASC,
        CASE WHEN @Desc = 1 THEN CASE @SortBy WHEN N'CreatedAtUtc' THEN m.[CreatedAtUtc] WHEN N'SentAtUtc' THEN m.[SentAtUtc] END END DESC,
        CASE WHEN @Desc = 0 AND @SortBy = N'Attempts' THEN m.[Attempts] END ASC,
        CASE WHEN @Desc = 1 AND @SortBy = N'Attempts' THEN m.[Attempts] END DESC,
        m.[CreatedAtUtc] DESC, m.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Sys_EmailMessage_GetById]
    @Id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SELECT m.[Id], m.[ToAddress], m.[ToName], m.[ToUserId], u.[FullName] AS [ToUserName], m.[Subject], m.[BodyHtml], m.[Category],
           m.[RelatedEntityType], m.[RelatedEntityId], m.[Status], m.[Attempts], m.[LastError], m.[SentAtUtc], m.[NextAttemptAtUtc],
           m.[CreatedAtUtc], m.[UpdatedAtUtc], m.[RowVersion]
    FROM [dbo].[Sys_EmailMessages] m
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = m.[ToUserId]
    WHERE m.[Id] = @Id;
END;
GO

/* 2 tập kết quả: (1) số mail theo trạng thái, (2) loại mail đang có (cho bộ lọc). */
CREATE OR ALTER PROCEDURE [dbo].[sp_Sys_EmailMessage_GetSummary]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Ok BIT = CASE WHEN @CurrentUserId IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1) THEN 1 ELSE 0 END;

    SELECT m.[Status], COUNT(1) AS [Count]
    FROM [dbo].[Sys_EmailMessages] m
    WHERE @Ok = 1
    GROUP BY m.[Status];

    SELECT m.[Category], COUNT(1) AS [Count]
    FROM [dbo].[Sys_EmailMessages] m
    WHERE @Ok = 1
    GROUP BY m.[Category]
    ORDER BY m.[Category];
END;
GO

PRINT '--- Migration 20261127_0067 done ---';
GO
