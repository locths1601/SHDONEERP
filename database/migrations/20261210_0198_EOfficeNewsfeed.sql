-- =========================================================================
-- MIGRATION: 20261210_0198_EOfficeNewsfeed.sql
-- Module: EOFFICE — Bảng tin (ticket EO-19..EO-25)
-- Thiết kế: docs/business/06.E_OFFICE/SPEC – Bảng tin.md (v1.0 đã duyệt)
-- Mô tả:
--   1. Cài đặt Bảng tin theo pháp nhân (cột mới của EOffice_LegalEntitySettings) + SP đọc cài đặt phát hành lại.
--   2. Danh mục bài (seed Thông báo, Tin tức, Sự kiện, Vinh danh).
--   3. Bài đăng, đối tượng xem, lịch sử phiên bản, cảm xúc, bình luận, lượt xem, xác nhận đã đọc, báo cáo vi phạm.
--   4. Hàm quyền xem: fn_EOffice_Newsfeed_InAudience (một người có thuộc đối tượng xem của một bài không)
--      và fn_EOffice_Newsfeed_Access (một người xem được bài với tư cách gì). Mọi SP đọc dùng chung hai hàm này.
--   5. SP đọc: feed, chi tiết, hàng chờ duyệt, bài của tôi, tệp theo bài, bình luận, cảm xúc, thống kê đã đọc, báo cáo.
--   6. Màn hình (System_Features) và sự kiện thông báo NTF-EO-NF-*.
-- Safety: Idempotent (IF OBJECT_ID / COL_LENGTH / MERGE / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261210_0198: EOffice newsfeed ---';
GO

-- =========================================================================
-- PHẦN 1: CÀI ĐẶT BẢNG TIN THEO PHÁP NHÂN
-- =========================================================================
IF COL_LENGTH('dbo.EOffice_LegalEntitySettings', 'NewsfeedRequireApproval') IS NULL
    ALTER TABLE [dbo].[EOffice_LegalEntitySettings]
        ADD [NewsfeedRequireApproval] BIT NOT NULL CONSTRAINT [DF_EOffice_LegalEntitySettings_NfRequireApproval] DEFAULT (1);
GO
IF COL_LENGTH('dbo.EOffice_LegalEntitySettings', 'NewsfeedAllowComments') IS NULL
    ALTER TABLE [dbo].[EOffice_LegalEntitySettings]
        ADD [NewsfeedAllowComments] BIT NOT NULL CONSTRAINT [DF_EOffice_LegalEntitySettings_NfAllowComments] DEFAULT (1);
GO
IF COL_LENGTH('dbo.EOffice_LegalEntitySettings', 'NewsfeedApproverSelfPublish') IS NULL
    ALTER TABLE [dbo].[EOffice_LegalEntitySettings]
        ADD [NewsfeedApproverSelfPublish] BIT NOT NULL CONSTRAINT [DF_EOffice_LegalEntitySettings_NfSelfPublish] DEFAULT (1);
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Setting_LegalEntity_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT le.[Id] AS [LegalEntityId], le.[Code] AS [LegalEntityCode], le.[Name] AS [LegalEntityName],
           s.[Id], CAST(CASE WHEN s.[Id] IS NULL THEN 0 ELSE 1 END AS BIT) AS [HasSetting],
           s.[UnitAbbreviation],
           ISNULL(s.[RoomBookingStartMinutes], 420) AS [RoomBookingStartMinutes],
           ISNULL(s.[RoomBookingEndMinutes], 1200) AS [RoomBookingEndMinutes],
           ISNULL(s.[NewsfeedRequireApproval], CAST(1 AS BIT)) AS [NewsfeedRequireApproval],
           ISNULL(s.[NewsfeedAllowComments], CAST(1 AS BIT)) AS [NewsfeedAllowComments],
           ISNULL(s.[NewsfeedApproverSelfPublish], CAST(1 AS BIT)) AS [NewsfeedApproverSelfPublish],
           s.[UpdatedAtUtc], s.[RowVersion]
    FROM [dbo].[Org_LegalEntities] le
    LEFT JOIN [dbo].[EOffice_LegalEntitySettings] s ON s.[LegalEntityId] = le.[Id]
    WHERE le.[IsDeleted] = 0
      AND le.[Id] IN (SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.setting.manage') a)
    ORDER BY le.[Name], le.[Id];
END;
GO

-- =========================================================================
-- PHẦN 2: DANH MỤC BÀI
-- =========================================================================
IF OBJECT_ID(N'[dbo].[EOffice_NewsfeedCategories]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_NewsfeedCategories] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_NewsfeedCategories_Id] DEFAULT NEWSEQUENTIALID(),
        [Code] NVARCHAR(40) NOT NULL,
        [Name] NVARCHAR(100) NOT NULL,
        [Color] NVARCHAR(20) NOT NULL CONSTRAINT [DF_EOffice_NewsfeedCategories_Color] DEFAULT (N'info'),
        [SortOrder] INT NOT NULL CONSTRAINT [DF_EOffice_NewsfeedCategories_SortOrder] DEFAULT (0),
        [IsActive] BIT NOT NULL CONSTRAINT [DF_EOffice_NewsfeedCategories_IsActive] DEFAULT (1),
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_NewsfeedCategories_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_NewsfeedCategories] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_EOffice_NewsfeedCategories_Color] CHECK ([Color] IN (N'info', N'success', N'warning', N'danger', N'purple', N'neutral'))
    );
    CREATE UNIQUE INDEX [UX_EOffice_NewsfeedCategories_Code] ON [dbo].[EOffice_NewsfeedCategories] ([Code]);
END;
GO

MERGE [dbo].[EOffice_NewsfeedCategories] AS target
USING (VALUES
    (N'ANNOUNCEMENT', N'Thông báo', N'warning', 10),
    (N'NEWS',         N'Tin tức',   N'info',    20),
    (N'EVENT',        N'Sự kiện',   N'purple',  30),
    (N'RECOGNITION',  N'Vinh danh', N'success', 40)
) AS src ([Code], [Name], [Color], [SortOrder])
ON target.[Code] = src.[Code]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Color], [SortOrder], [IsActive], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Color], src.[SortOrder], 1, SYSUTCDATETIME());
GO

-- =========================================================================
-- PHẦN 3: BÀI ĐĂNG VÀ TƯƠNG TÁC
-- =========================================================================
IF OBJECT_ID(N'[dbo].[EOffice_NewsfeedPosts]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_NewsfeedPosts] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_NewsfeedPosts_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [CategoryId] UNIQUEIDENTIFIER NOT NULL,
        [Title] NVARCHAR(200) NOT NULL,
        [ContentHtml] NVARCHAR(MAX) NOT NULL,
        [ContentText] NVARCHAR(MAX) NOT NULL,
        [Status] NVARCHAR(20) NOT NULL,
        [AudienceType] NVARCHAR(20) NOT NULL CONSTRAINT [DF_EOffice_NewsfeedPosts_AudienceType] DEFAULT (N'All'),
        [AuthorUserId] UNIQUEIDENTIFIER NOT NULL,
        [SubmittedAtUtc] DATETIME2 NULL,
        [ReviewedByUserId] UNIQUEIDENTIFIER NULL,
        [ReviewedAtUtc] DATETIME2 NULL,
        [ReviewNote] NVARCHAR(1000) NULL,
        [PublishAtUtc] DATETIME2 NULL,
        [PublishedAtUtc] DATETIME2 NULL,
        [IsPinned] BIT NOT NULL CONSTRAINT [DF_EOffice_NewsfeedPosts_IsPinned] DEFAULT (0),
        [PinnedAtUtc] DATETIME2 NULL,
        [RequireReadConfirm] BIT NOT NULL CONSTRAINT [DF_EOffice_NewsfeedPosts_RequireReadConfirm] DEFAULT (0),
        [AllowComments] BIT NOT NULL CONSTRAINT [DF_EOffice_NewsfeedPosts_AllowComments] DEFAULT (1),
        [AllowDownload] BIT NOT NULL CONSTRAINT [DF_EOffice_NewsfeedPosts_AllowDownload] DEFAULT (1),
        [RemovedByUserId] UNIQUEIDENTIFIER NULL,
        [RemovedAtUtc] DATETIME2 NULL,
        [RemovedReason] NVARCHAR(1000) NULL,
        [Version] INT NOT NULL CONSTRAINT [DF_EOffice_NewsfeedPosts_Version] DEFAULT (1),
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_NewsfeedPosts_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_NewsfeedPosts] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_NewsfeedPosts_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_EOffice_NewsfeedPosts_Category] FOREIGN KEY ([CategoryId]) REFERENCES [dbo].[EOffice_NewsfeedCategories] ([Id]),
        CONSTRAINT [FK_EOffice_NewsfeedPosts_Author] FOREIGN KEY ([AuthorUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [CK_EOffice_NewsfeedPosts_Status] CHECK ([Status] IN (N'Draft', N'Pending', N'Returned', N'Rejected', N'Scheduled', N'Published', N'Removed')),
        CONSTRAINT [CK_EOffice_NewsfeedPosts_AudienceType] CHECK ([AudienceType] IN (N'All', N'LegalEntity', N'OrgUnit'))
    );
    CREATE INDEX [IX_EOffice_NewsfeedPosts_Status_Published] ON [dbo].[EOffice_NewsfeedPosts] ([Status], [PublishedAtUtc] DESC) INCLUDE ([LegalEntityId], [CategoryId], [IsPinned]);
    CREATE INDEX [IX_EOffice_NewsfeedPosts_Author] ON [dbo].[EOffice_NewsfeedPosts] ([AuthorUserId], [CreatedAtUtc] DESC);
    CREATE INDEX [IX_EOffice_NewsfeedPosts_LegalEntity_Status] ON [dbo].[EOffice_NewsfeedPosts] ([LegalEntityId], [Status]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_NewsfeedPostAudiences]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_NewsfeedPostAudiences] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_NewsfeedPostAudiences_Id] DEFAULT NEWSEQUENTIALID(),
        [PostId] UNIQUEIDENTIFIER NOT NULL,
        [TargetId] UNIQUEIDENTIFIER NOT NULL,       -- Org_LegalEntities.Id hoặc Org_Units.Id tuỳ AudienceType của bài
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_NewsfeedPostAudiences_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_NewsfeedPostAudiences] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_NewsfeedPostAudiences_Post] FOREIGN KEY ([PostId]) REFERENCES [dbo].[EOffice_NewsfeedPosts] ([Id]) ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX [UX_EOffice_NewsfeedPostAudiences_Post_Target] ON [dbo].[EOffice_NewsfeedPostAudiences] ([PostId], [TargetId]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_NewsfeedPostVersions]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_NewsfeedPostVersions] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_NewsfeedPostVersions_Id] DEFAULT NEWSEQUENTIALID(),
        [PostId] UNIQUEIDENTIFIER NOT NULL,
        [VersionNo] INT NOT NULL,
        [CategoryId] UNIQUEIDENTIFIER NOT NULL,
        [Title] NVARCHAR(200) NOT NULL,
        [ContentHtml] NVARCHAR(MAX) NOT NULL,
        [EditedByUserId] UNIQUEIDENTIFIER NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_NewsfeedPostVersions_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_NewsfeedPostVersions] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_NewsfeedPostVersions_Post] FOREIGN KEY ([PostId]) REFERENCES [dbo].[EOffice_NewsfeedPosts] ([Id]) ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX [UX_EOffice_NewsfeedPostVersions_Post_Version] ON [dbo].[EOffice_NewsfeedPostVersions] ([PostId], [VersionNo]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_NewsfeedReactions]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_NewsfeedReactions] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_NewsfeedReactions_Id] DEFAULT NEWSEQUENTIALID(),
        [PostId] UNIQUEIDENTIFIER NOT NULL,
        [UserId] UNIQUEIDENTIFIER NOT NULL,
        [ReactionType] NVARCHAR(20) NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_NewsfeedReactions_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_NewsfeedReactions] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_NewsfeedReactions_Post] FOREIGN KEY ([PostId]) REFERENCES [dbo].[EOffice_NewsfeedPosts] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_EOffice_NewsfeedReactions_User] FOREIGN KEY ([UserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [CK_EOffice_NewsfeedReactions_Type] CHECK ([ReactionType] IN (N'Like', N'Love', N'Haha', N'Wow', N'Sad', N'Congrats'))
    );
    CREATE UNIQUE INDEX [UX_EOffice_NewsfeedReactions_Post_User] ON [dbo].[EOffice_NewsfeedReactions] ([PostId], [UserId]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_NewsfeedComments]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_NewsfeedComments] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_NewsfeedComments_Id] DEFAULT NEWSEQUENTIALID(),
        [PostId] UNIQUEIDENTIFIER NOT NULL,
        [ParentCommentId] UNIQUEIDENTIFIER NULL,
        [AuthorUserId] UNIQUEIDENTIFIER NOT NULL,
        [Content] NVARCHAR(2000) NOT NULL,
        [IsEdited] BIT NOT NULL CONSTRAINT [DF_EOffice_NewsfeedComments_IsEdited] DEFAULT (0),
        [IsDeleted] BIT NOT NULL CONSTRAINT [DF_EOffice_NewsfeedComments_IsDeleted] DEFAULT (0),
        [IsHidden] BIT NOT NULL CONSTRAINT [DF_EOffice_NewsfeedComments_IsHidden] DEFAULT (0),
        [HiddenByUserId] UNIQUEIDENTIFIER NULL,
        [HiddenAtUtc] DATETIME2 NULL,
        [HiddenReason] NVARCHAR(1000) NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_NewsfeedComments_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_NewsfeedComments] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_NewsfeedComments_Post] FOREIGN KEY ([PostId]) REFERENCES [dbo].[EOffice_NewsfeedPosts] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_EOffice_NewsfeedComments_Parent] FOREIGN KEY ([ParentCommentId]) REFERENCES [dbo].[EOffice_NewsfeedComments] ([Id]),
        CONSTRAINT [FK_EOffice_NewsfeedComments_Author] FOREIGN KEY ([AuthorUserId]) REFERENCES [dbo].[Identity_Users] ([Id])
    );
    CREATE INDEX [IX_EOffice_NewsfeedComments_Post] ON [dbo].[EOffice_NewsfeedComments] ([PostId], [CreatedAtUtc]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_NewsfeedViews]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_NewsfeedViews] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_NewsfeedViews_Id] DEFAULT NEWSEQUENTIALID(),
        [PostId] UNIQUEIDENTIFIER NOT NULL,
        [UserId] UNIQUEIDENTIFIER NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_NewsfeedViews_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_NewsfeedViews] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_NewsfeedViews_Post] FOREIGN KEY ([PostId]) REFERENCES [dbo].[EOffice_NewsfeedPosts] ([Id]) ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX [UX_EOffice_NewsfeedViews_Post_User] ON [dbo].[EOffice_NewsfeedViews] ([PostId], [UserId]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_NewsfeedReadConfirmations]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_NewsfeedReadConfirmations] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_NewsfeedReadConfirmations_Id] DEFAULT NEWSEQUENTIALID(),
        [PostId] UNIQUEIDENTIFIER NOT NULL,
        [UserId] UNIQUEIDENTIFIER NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_NewsfeedReadConfirmations_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_NewsfeedReadConfirmations] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_NewsfeedReadConfirmations_Post] FOREIGN KEY ([PostId]) REFERENCES [dbo].[EOffice_NewsfeedPosts] ([Id]) ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX [UX_EOffice_NewsfeedReadConfirmations_Post_User] ON [dbo].[EOffice_NewsfeedReadConfirmations] ([PostId], [UserId]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_NewsfeedReports]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_NewsfeedReports] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_NewsfeedReports_Id] DEFAULT NEWSEQUENTIALID(),
        [PostId] UNIQUEIDENTIFIER NOT NULL,
        [CommentId] UNIQUEIDENTIFIER NULL,
        [ReporterUserId] UNIQUEIDENTIFIER NOT NULL,
        [Reason] NVARCHAR(1000) NOT NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_EOffice_NewsfeedReports_Status] DEFAULT (N'Open'),
        [ResolvedByUserId] UNIQUEIDENTIFIER NULL,
        [ResolvedAtUtc] DATETIME2 NULL,
        [Resolution] NVARCHAR(1000) NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_NewsfeedReports_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_NewsfeedReports] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_NewsfeedReports_Post] FOREIGN KEY ([PostId]) REFERENCES [dbo].[EOffice_NewsfeedPosts] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_EOffice_NewsfeedReports_Comment] FOREIGN KEY ([CommentId]) REFERENCES [dbo].[EOffice_NewsfeedComments] ([Id]),
        CONSTRAINT [CK_EOffice_NewsfeedReports_Status] CHECK ([Status] IN (N'Open', N'ContentRemoved', N'Dismissed'))
    );
    CREATE INDEX [IX_EOffice_NewsfeedReports_Status] ON [dbo].[EOffice_NewsfeedReports] ([Status], [CreatedAtUtc]);
    -- Mỗi người chỉ có một báo cáo đang mở cho cùng một nội dung.
    CREATE UNIQUE INDEX [UX_EOffice_NewsfeedReports_OpenPerReporter] ON [dbo].[EOffice_NewsfeedReports] ([PostId], [CommentId], [ReporterUserId])
        WHERE [Status] = N'Open';
END;
GO

-- =========================================================================
-- PHẦN 4: HÀM QUYỀN XEM — nguồn duy nhất cho mọi SP đọc và cho kiểm quyền tệp đính kèm
-- =========================================================================

-- Một người có thuộc đối tượng xem của một bài không (BT-F03): có quyền xem Bảng tin ở bất kỳ pháp nhân nào
-- và (bài gửi toàn SHD, hoặc pháp nhân của người đó nằm trong danh sách, hoặc phòng ban của người đó / phòng ban cha nằm trong danh sách).
-- Pháp nhân và phòng ban lấy từ hồ sơ nhân sự hiện hành (fn_Task_UserProfile: phân công chính đang hiệu lực).
CREATE OR ALTER FUNCTION [dbo].[fn_EOffice_Newsfeed_InAudience] (@PostId UNIQUEIDENTIFIER, @UserId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    WITH [viewer] AS (
        SELECT TOP 1 up.[LegalEntityId], up.[OrgUnitId]
        FROM [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up
        WHERE up.[UserId] = @UserId
    ),
    [units] AS (
        SELECT ou.[Id], ou.[ParentOrgUnitId], 0 AS [Depth]
        FROM [dbo].[Org_Units] ou
        WHERE ou.[Id] = (SELECT v.[OrgUnitId] FROM [viewer] v)
        UNION ALL
        SELECT p.[Id], p.[ParentOrgUnitId], u.[Depth] + 1
        FROM [dbo].[Org_Units] p
        JOIN [units] u ON p.[Id] = u.[ParentOrgUnitId]
        WHERE u.[Depth] < 20
    )
    SELECT CAST(1 AS BIT) AS [InAudience]
    FROM [dbo].[EOffice_NewsfeedPosts] p
    WHERE p.[Id] = @PostId
      AND @UserId IS NOT NULL
      AND EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.newsfeed_post.view'))
      AND (
            p.[AudienceType] = N'All'
         OR (p.[AudienceType] = N'LegalEntity' AND EXISTS (
                SELECT 1 FROM [dbo].[EOffice_NewsfeedPostAudiences] a
                WHERE a.[PostId] = p.[Id] AND a.[TargetId] IN (SELECT v.[LegalEntityId] FROM [viewer] v)))
         OR (p.[AudienceType] = N'OrgUnit' AND EXISTS (
                SELECT 1 FROM [dbo].[EOffice_NewsfeedPostAudiences] a
                WHERE a.[PostId] = p.[Id] AND a.[TargetId] IN (SELECT u.[Id] FROM [units] u)))
      );
GO

-- Một người xem được bài với tư cách gì. Không có dòng → không xem được.
--   IsAuthor     : tác giả — thấy bài của mình ở mọi trạng thái.
--   CanApprove   : có eoffice.newsfeed_post.approve tại pháp nhân của bài — thấy mọi bài đã gửi (trừ Nháp).
--   CanManage    : có eoffice.newsfeed_post.manage tại pháp nhân của bài — thấy mọi bài đã gửi, kể cả đã gỡ.
--   IsLive       : bài đang hiện trên feed (Đã đăng, hoặc Đã lên lịch và đã tới giờ).
--   InAudience   : người xem thuộc đối tượng xem (chỉ có nghĩa khi IsLive).
CREATE OR ALTER FUNCTION [dbo].[fn_EOffice_Newsfeed_Access] (@PostId UNIQUEIDENTIFIER, @UserId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    SELECT x.[PostId], x.[IsAuthor], x.[CanApprove], x.[CanManage], x.[IsLive], x.[InAudience]
    FROM (
        SELECT p.[Id] AS [PostId],
               CAST(CASE WHEN p.[AuthorUserId] = @UserId THEN 1 ELSE 0 END AS BIT) AS [IsAuthor],
               CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.newsfeed_post.approve') a
                                      WHERE a.[LegalEntityId] = p.[LegalEntityId]) THEN 1 ELSE 0 END AS BIT) AS [CanApprove],
               CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.newsfeed_post.manage') a
                                      WHERE a.[LegalEntityId] = p.[LegalEntityId]) THEN 1 ELSE 0 END AS BIT) AS [CanManage],
               CAST(CASE WHEN p.[Status] = N'Published'
                           OR (p.[Status] = N'Scheduled' AND p.[PublishAtUtc] <= SYSUTCDATETIME()) THEN 1 ELSE 0 END AS BIT) AS [IsLive],
               CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_EOffice_Newsfeed_InAudience](p.[Id], @UserId)) THEN 1 ELSE 0 END AS BIT) AS [InAudience],
               p.[Status]
        FROM [dbo].[EOffice_NewsfeedPosts] p
        WHERE p.[Id] = @PostId AND @UserId IS NOT NULL
    ) x
    WHERE x.[IsAuthor] = 1
       OR (x.[Status] <> N'Draft' AND (x.[CanApprove] = 1 OR x.[CanManage] = 1))
       OR (x.[IsLive] = 1 AND x.[InAudience] = 1);
GO

-- =========================================================================
-- PHẦN 5: SP ĐỌC
-- =========================================================================

-- Quyền của một người trên một bài (dùng cho kiểm quyền tệp đính kèm, bình luận, cảm xúc ở tầng service).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_Post_GetAccess]
    @PostId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT a.[PostId], a.[IsAuthor], a.[CanApprove], a.[CanManage], a.[IsLive], a.[InAudience], p.[Status], p.[LegalEntityId],
           CAST(CASE WHEN p.[AllowComments] = 1 AND ISNULL(s.[NewsfeedAllowComments], 1) = 1 THEN 1 ELSE 0 END AS BIT) AS [AllowComments]
    FROM [dbo].[fn_EOffice_Newsfeed_Access](@PostId, @CurrentUserId) a
    JOIN [dbo].[EOffice_NewsfeedPosts] p ON p.[Id] = a.[PostId]
    LEFT JOIN [dbo].[EOffice_LegalEntitySettings] s ON s.[LegalEntityId] = p.[LegalEntityId];
END;
GO

-- Lọc danh sách người dùng (CSV) giữ lại những người thuộc đối tượng xem của một bài đang hiện (dùng cho @nhắc tên, thông báo).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_Post_FilterAudience]
    @PostId UNIQUEIDENTIFIER,
    @UserIds NVARCHAR(MAX)
AS
BEGIN
    SET NOCOUNT ON;
    SELECT DISTINCT TRY_CAST(s.[value] AS UNIQUEIDENTIFIER) AS [UserId]
    FROM STRING_SPLIT(@UserIds, N',') s
    WHERE TRY_CAST(s.[value] AS UNIQUEIDENTIFIER) IS NOT NULL
      AND EXISTS (SELECT 1 FROM [dbo].[fn_EOffice_Newsfeed_InAudience](@PostId, TRY_CAST(s.[value] AS UNIQUEIDENTIFIER)));
END;
GO

-- Toàn bộ người thuộc đối tượng xem của một bài (tài khoản đang hoạt động) — thông báo "cần xác nhận đã đọc", thống kê.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_Post_GetAudienceUserIds]
    @PostId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SELECT u.[Id] AS [UserId]
    FROM [dbo].[Identity_Users] u
    WHERE u.[IsActive] = 1
      AND EXISTS (SELECT 1 FROM [dbo].[fn_EOffice_Newsfeed_InAudience](@PostId, u.[Id]));
END;
GO

-- Cột chung của một dòng bài (feed, chi tiết, hàng chờ, bài của tôi) — viết lặp ở từng SP vì T-SQL không có view tham số hoá có quyền.

-- Feed (BT-S01): bài đang hiện mà người xem thuộc đối tượng; ghim trước, mới nhất trước; lọc danh mục, tìm kiếm; phân trang để cuộn vô hạn.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_Post_GetFeed]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @CategoryId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @OnlyUnconfirmed BIT = 0,
    @PageNumber INT = 1,
    @PageSize INT = 10,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 10;
    IF @PageSize > 50 SET @PageSize = 50;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');

    DECLARE @Visible TABLE ([PostId] UNIQUEIDENTIFIER PRIMARY KEY, [SortPinned] INT, [SortDate] DATETIME2);

    INSERT INTO @Visible ([PostId], [SortPinned], [SortDate])
    SELECT p.[Id], CASE WHEN p.[IsPinned] = 1 THEN 0 ELSE 1 END, COALESCE(p.[PublishedAtUtc], p.[PublishAtUtc], p.[CreatedAtUtc])
    FROM [dbo].[EOffice_NewsfeedPosts] p
    WHERE @CurrentUserId IS NOT NULL
      AND (p.[Status] = N'Published' OR (p.[Status] = N'Scheduled' AND p.[PublishAtUtc] <= SYSUTCDATETIME()))
      AND (@CategoryId IS NULL OR p.[CategoryId] = @CategoryId)
      AND (@SearchTerm IS NULL OR p.[Title] LIKE N'%' + @SearchTerm + N'%' OR p.[ContentText] LIKE N'%' + @SearchTerm + N'%')
      AND (ISNULL(@OnlyUnconfirmed, 0) = 0 OR (p.[RequireReadConfirm] = 1 AND NOT EXISTS (
              SELECT 1 FROM [dbo].[EOffice_NewsfeedReadConfirmations] rc WHERE rc.[PostId] = p.[Id] AND rc.[UserId] = @CurrentUserId)))
      AND EXISTS (SELECT 1 FROM [dbo].[fn_EOffice_Newsfeed_InAudience](p.[Id], @CurrentUserId));

    SELECT @TotalCount = COUNT(*) FROM @Visible;

    SELECT p.[Id], p.[LegalEntityId], le.[Name] AS [LegalEntityName], p.[CategoryId], c.[Name] AS [CategoryName], c.[Color] AS [CategoryColor],
           p.[Title], p.[ContentHtml], p.[Status], p.[AudienceType], p.[AuthorUserId], au.[FullName] AS [AuthorName],
           p.[SubmittedAtUtc], p.[ReviewedByUserId], rv.[FullName] AS [ReviewedByName], p.[ReviewedAtUtc], p.[ReviewNote],
           p.[PublishAtUtc], COALESCE(p.[PublishedAtUtc], p.[PublishAtUtc]) AS [PublishedAtUtc], p.[IsPinned],
           p.[RequireReadConfirm], p.[AllowComments], p.[AllowDownload], p.[Version], p.[CreatedAtUtc], p.[UpdatedAtUtc],
           p.[RemovedAtUtc], p.[RemovedReason], p.[RowVersion],
           CAST(CASE WHEN p.[AllowComments] = 1 AND ISNULL(st.[NewsfeedAllowComments], 1) = 1 THEN 1 ELSE 0 END AS BIT) AS [CommentsEnabled],
           (SELECT COUNT(*) FROM [dbo].[EOffice_NewsfeedReactions] r WHERE r.[PostId] = p.[Id]) AS [ReactionCount],
           (SELECT STRING_AGG(t.[ReactionType], N',') WITHIN GROUP (ORDER BY t.[Cnt] DESC, t.[ReactionType])
              FROM (SELECT r.[ReactionType], COUNT(*) AS [Cnt] FROM [dbo].[EOffice_NewsfeedReactions] r
                    WHERE r.[PostId] = p.[Id] GROUP BY r.[ReactionType]) t) AS [TopReactions],
           (SELECT r.[ReactionType] FROM [dbo].[EOffice_NewsfeedReactions] r WHERE r.[PostId] = p.[Id] AND r.[UserId] = @CurrentUserId) AS [MyReaction],
           (SELECT COUNT(*) FROM [dbo].[EOffice_NewsfeedComments] cm WHERE cm.[PostId] = p.[Id] AND cm.[IsDeleted] = 0 AND cm.[IsHidden] = 0) AS [CommentCount],
           (SELECT COUNT(*) FROM [dbo].[EOffice_NewsfeedViews] w WHERE w.[PostId] = p.[Id]) AS [ViewCount],
           CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[EOffice_NewsfeedReadConfirmations] rc
                                  WHERE rc.[PostId] = p.[Id] AND rc.[UserId] = @CurrentUserId) THEN 1 ELSE 0 END AS BIT) AS [IsReadConfirmed],
           CAST(CASE WHEN p.[AuthorUserId] = @CurrentUserId THEN 1 ELSE 0 END AS BIT) AS [IsAuthor],
           CAST(1 AS BIT) AS [IsLive]
    FROM @Visible v
    JOIN [dbo].[EOffice_NewsfeedPosts] p ON p.[Id] = v.[PostId]
    JOIN [dbo].[EOffice_NewsfeedCategories] c ON c.[Id] = p.[CategoryId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = p.[LegalEntityId]
    JOIN [dbo].[Identity_Users] au ON au.[Id] = p.[AuthorUserId]
    LEFT JOIN [dbo].[Identity_Users] rv ON rv.[Id] = p.[ReviewedByUserId]
    LEFT JOIN [dbo].[EOffice_LegalEntitySettings] st ON st.[LegalEntityId] = p.[LegalEntityId]
    ORDER BY v.[SortPinned], v.[SortDate] DESC, p.[Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- Chi tiết một bài: chỉ trả khi người xem có quyền (fn_EOffice_Newsfeed_Access).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_Post_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT p.[Id], p.[LegalEntityId], le.[Name] AS [LegalEntityName], p.[CategoryId], c.[Name] AS [CategoryName], c.[Color] AS [CategoryColor],
           p.[Title], p.[ContentHtml], p.[Status], p.[AudienceType], p.[AuthorUserId], au.[FullName] AS [AuthorName],
           p.[SubmittedAtUtc], p.[ReviewedByUserId], rv.[FullName] AS [ReviewedByName], p.[ReviewedAtUtc], p.[ReviewNote],
           p.[PublishAtUtc], COALESCE(p.[PublishedAtUtc], CASE WHEN acc.[IsLive] = 1 THEN p.[PublishAtUtc] END) AS [PublishedAtUtc], p.[IsPinned],
           p.[RequireReadConfirm], p.[AllowComments], p.[AllowDownload], p.[Version], p.[CreatedAtUtc], p.[UpdatedAtUtc],
           p.[RemovedAtUtc], p.[RemovedReason], p.[RowVersion],
           CAST(CASE WHEN p.[AllowComments] = 1 AND ISNULL(st.[NewsfeedAllowComments], 1) = 1 THEN 1 ELSE 0 END AS BIT) AS [CommentsEnabled],
           (SELECT COUNT(*) FROM [dbo].[EOffice_NewsfeedReactions] r WHERE r.[PostId] = p.[Id]) AS [ReactionCount],
           (SELECT STRING_AGG(t.[ReactionType], N',') WITHIN GROUP (ORDER BY t.[Cnt] DESC, t.[ReactionType])
              FROM (SELECT r.[ReactionType], COUNT(*) AS [Cnt] FROM [dbo].[EOffice_NewsfeedReactions] r
                    WHERE r.[PostId] = p.[Id] GROUP BY r.[ReactionType]) t) AS [TopReactions],
           (SELECT r.[ReactionType] FROM [dbo].[EOffice_NewsfeedReactions] r WHERE r.[PostId] = p.[Id] AND r.[UserId] = @CurrentUserId) AS [MyReaction],
           (SELECT COUNT(*) FROM [dbo].[EOffice_NewsfeedComments] cm WHERE cm.[PostId] = p.[Id] AND cm.[IsDeleted] = 0 AND cm.[IsHidden] = 0) AS [CommentCount],
           (SELECT COUNT(*) FROM [dbo].[EOffice_NewsfeedViews] w WHERE w.[PostId] = p.[Id]) AS [ViewCount],
           CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[EOffice_NewsfeedReadConfirmations] rc
                                  WHERE rc.[PostId] = p.[Id] AND rc.[UserId] = @CurrentUserId) THEN 1 ELSE 0 END AS BIT) AS [IsReadConfirmed],
           acc.[IsAuthor], acc.[IsLive], acc.[CanApprove], acc.[CanManage],
           (SELECT STRING_AGG(CAST(a.[TargetId] AS NVARCHAR(36)), N',') FROM [dbo].[EOffice_NewsfeedPostAudiences] a WHERE a.[PostId] = p.[Id]) AS [AudienceTargetIds]
    FROM [dbo].[fn_EOffice_Newsfeed_Access](@Id, @CurrentUserId) acc
    JOIN [dbo].[EOffice_NewsfeedPosts] p ON p.[Id] = acc.[PostId]
    JOIN [dbo].[EOffice_NewsfeedCategories] c ON c.[Id] = p.[CategoryId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = p.[LegalEntityId]
    JOIN [dbo].[Identity_Users] au ON au.[Id] = p.[AuthorUserId]
    LEFT JOIN [dbo].[Identity_Users] rv ON rv.[Id] = p.[ReviewedByUserId]
    LEFT JOIN [dbo].[EOffice_LegalEntitySettings] st ON st.[LegalEntityId] = p.[LegalEntityId];
END;
GO

-- Hàng chờ duyệt (BT-A01) và bài đã xử lý: chỉ bài thuộc pháp nhân người dùng có quyền duyệt (hoặc quản trị nội dung với @Status = Removed).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_Post_GetReviewQueue]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @Status NVARCHAR(20) = N'Pending',
    @SearchTerm NVARCHAR(200) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    IF @Status NOT IN (N'Pending', N'Returned', N'Rejected', N'Scheduled', N'Published', N'Removed') SET @Status = N'Pending';

    DECLARE @Allowed TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    INSERT INTO @Allowed SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.newsfeed_post.approve') a;
    INSERT INTO @Allowed SELECT m.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.newsfeed_post.manage') m
        WHERE NOT EXISTS (SELECT 1 FROM @Allowed x WHERE x.[LegalEntityId] = m.[LegalEntityId]);

    SELECT @TotalCount = COUNT(*)
    FROM [dbo].[EOffice_NewsfeedPosts] p
    WHERE p.[Status] = @Status AND p.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @Allowed)
      AND (@SearchTerm IS NULL OR p.[Title] LIKE N'%' + @SearchTerm + N'%');

    SELECT p.[Id], p.[LegalEntityId], le.[Name] AS [LegalEntityName], p.[CategoryId], c.[Name] AS [CategoryName], c.[Color] AS [CategoryColor],
           p.[Title], p.[Status], p.[AudienceType], p.[AuthorUserId], au.[FullName] AS [AuthorName],
           p.[SubmittedAtUtc], p.[ReviewedByUserId], rv.[FullName] AS [ReviewedByName], p.[ReviewedAtUtc], p.[ReviewNote],
           p.[PublishAtUtc], p.[PublishedAtUtc], p.[IsPinned], p.[RequireReadConfirm], p.[Version], p.[CreatedAtUtc], p.[UpdatedAtUtc],
           p.[RemovedAtUtc], p.[RemovedReason], p.[RowVersion],
           (SELECT COUNT(*) FROM [dbo].[EOffice_Attachments] at WHERE at.[OwnerType] = N'NewsfeedPost' AND at.[OwnerId] = p.[Id]) AS [AttachmentCount]
    FROM [dbo].[EOffice_NewsfeedPosts] p
    JOIN [dbo].[EOffice_NewsfeedCategories] c ON c.[Id] = p.[CategoryId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = p.[LegalEntityId]
    JOIN [dbo].[Identity_Users] au ON au.[Id] = p.[AuthorUserId]
    LEFT JOIN [dbo].[Identity_Users] rv ON rv.[Id] = p.[ReviewedByUserId]
    WHERE p.[Status] = @Status AND p.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @Allowed)
      AND (@SearchTerm IS NULL OR p.[Title] LIKE N'%' + @SearchTerm + N'%')
    ORDER BY CASE WHEN @Status = N'Pending' THEN p.[SubmittedAtUtc] END ASC,
             COALESCE(p.[ReviewedAtUtc], p.[UpdatedAtUtc], p.[CreatedAtUtc]) DESC, p.[Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- Bài của tôi (mọi trạng thái).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_Post_GetMine]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @Status NVARCHAR(20) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    SET @Status = NULLIF(@Status, N'');

    SELECT @TotalCount = COUNT(*) FROM [dbo].[EOffice_NewsfeedPosts] p
    WHERE @CurrentUserId IS NOT NULL AND p.[AuthorUserId] = @CurrentUserId AND (@Status IS NULL OR p.[Status] = @Status);

    SELECT p.[Id], p.[LegalEntityId], le.[Name] AS [LegalEntityName], p.[CategoryId], c.[Name] AS [CategoryName], c.[Color] AS [CategoryColor],
           p.[Title], p.[Status], p.[AudienceType], p.[AuthorUserId], au.[FullName] AS [AuthorName],
           p.[SubmittedAtUtc], p.[ReviewedByUserId], rv.[FullName] AS [ReviewedByName], p.[ReviewedAtUtc], p.[ReviewNote],
           p.[PublishAtUtc], p.[PublishedAtUtc], p.[IsPinned], p.[RequireReadConfirm], p.[Version], p.[CreatedAtUtc], p.[UpdatedAtUtc],
           p.[RemovedAtUtc], p.[RemovedReason], p.[RowVersion],
           (SELECT COUNT(*) FROM [dbo].[EOffice_Attachments] at WHERE at.[OwnerType] = N'NewsfeedPost' AND at.[OwnerId] = p.[Id]) AS [AttachmentCount]
    FROM [dbo].[EOffice_NewsfeedPosts] p
    JOIN [dbo].[EOffice_NewsfeedCategories] c ON c.[Id] = p.[CategoryId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = p.[LegalEntityId]
    JOIN [dbo].[Identity_Users] au ON au.[Id] = p.[AuthorUserId]
    LEFT JOIN [dbo].[Identity_Users] rv ON rv.[Id] = p.[ReviewedByUserId]
    WHERE @CurrentUserId IS NOT NULL AND p.[AuthorUserId] = @CurrentUserId AND (@Status IS NULL OR p.[Status] = @Status)
    ORDER BY COALESCE(p.[UpdatedAtUtc], p.[CreatedAtUtc]) DESC, p.[Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- Tệp đính kèm của nhiều bài (CSV) trong một lần gọi — chỉ bài người xem có quyền.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_Attachment_GetByPosts]
    @PostIds NVARCHAR(MAX),
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT at.[Id], at.[LegalEntityId], at.[OwnerType], at.[OwnerId], at.[DocumentId], at.[FileName], at.[Extension], at.[ContentType], at.[Kind],
           at.[SizeBytes], at.[PreviewStatus], at.[PreviewDocumentId], at.[PreviewContentType], at.[PosterDocumentId], at.[SortOrder],
           at.[UploadedByUserId], at.[CreatedAtUtc]
    FROM (SELECT DISTINCT TRY_CAST(s.[value] AS UNIQUEIDENTIFIER) AS [PostId] FROM STRING_SPLIT(@PostIds, N',') s) ids
    JOIN [dbo].[EOffice_Attachments] at ON at.[OwnerType] = N'NewsfeedPost' AND at.[OwnerId] = ids.[PostId]
    WHERE ids.[PostId] IS NOT NULL
      AND EXISTS (SELECT 1 FROM [dbo].[fn_EOffice_Newsfeed_Access](ids.[PostId], @CurrentUserId))
    ORDER BY at.[OwnerId], at.[SortOrder], at.[CreatedAtUtc];
END;
GO

-- Bình luận của một bài (BT-S03): bình luận đã xoá không trả; bình luận bị ẩn chỉ trả nội dung cho người quản trị nội dung và tác giả bình luận.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_Comment_GetByPost]
    @PostId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    -- Luôn trả hai tập kết quả (rỗng khi không xem được bài) để bên gọi đọc cố định.
    DECLARE @CanManage BIT = 0, @HasAccess BIT = 0;
    SELECT @HasAccess = 1, @CanManage = a.[CanManage] FROM [dbo].[fn_EOffice_Newsfeed_Access](@PostId, @CurrentUserId) a;

    SELECT cm.[Id], cm.[PostId], cm.[ParentCommentId], cm.[AuthorUserId], u.[FullName] AS [AuthorName],
           CASE WHEN cm.[IsHidden] = 1 AND @CanManage = 0 AND cm.[AuthorUserId] <> @CurrentUserId THEN N'' ELSE cm.[Content] END AS [Content],
           cm.[IsEdited], cm.[IsHidden], cm.[HiddenReason], cm.[CreatedAtUtc], cm.[UpdatedAtUtc], cm.[RowVersion],
           CAST(CASE WHEN cm.[AuthorUserId] = @CurrentUserId THEN 1 ELSE 0 END AS BIT) AS [IsMine],
           (SELECT STRING_AGG(CAST(at.[Id] AS NVARCHAR(36)), N',') WITHIN GROUP (ORDER BY at.[SortOrder])
              FROM [dbo].[EOffice_Attachments] at WHERE at.[OwnerType] = N'NewsfeedComment' AND at.[OwnerId] = cm.[Id]) AS [AttachmentIds]
    FROM [dbo].[EOffice_NewsfeedComments] cm
    JOIN [dbo].[Identity_Users] u ON u.[Id] = cm.[AuthorUserId]
    WHERE @HasAccess = 1 AND cm.[PostId] = @PostId AND cm.[IsDeleted] = 0
      AND (cm.[IsHidden] = 0 OR @CanManage = 1 OR cm.[AuthorUserId] = @CurrentUserId)
    ORDER BY cm.[CreatedAtUtc], cm.[Id];

    -- Tệp ảnh của các bình luận trên (một lần gọi).
    SELECT at.[Id], at.[LegalEntityId], at.[OwnerType], at.[OwnerId], at.[DocumentId], at.[FileName], at.[Extension], at.[ContentType], at.[Kind],
           at.[SizeBytes], at.[PreviewStatus], at.[PreviewDocumentId], at.[PreviewContentType], at.[PosterDocumentId], at.[SortOrder],
           at.[UploadedByUserId], at.[CreatedAtUtc]
    FROM [dbo].[EOffice_NewsfeedComments] cm
    JOIN [dbo].[EOffice_Attachments] at ON at.[OwnerType] = N'NewsfeedComment' AND at.[OwnerId] = cm.[Id]
    WHERE @HasAccess = 1 AND cm.[PostId] = @PostId AND cm.[IsDeleted] = 0
      AND (cm.[IsHidden] = 0 OR @CanManage = 1 OR cm.[AuthorUserId] = @CurrentUserId)
    ORDER BY at.[OwnerId], at.[SortOrder];
END;
GO

-- Quyền xem một bình luận (cho tệp ảnh trong bình luận): xem được bài và bình luận chưa xoá, chưa ẩn (trừ quản trị / tác giả).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_Comment_CanView]
    @CommentId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT CAST(1 AS BIT) AS [CanView]
    FROM [dbo].[EOffice_NewsfeedComments] cm
    CROSS APPLY [dbo].[fn_EOffice_Newsfeed_Access](cm.[PostId], @CurrentUserId) a
    WHERE cm.[Id] = @CommentId AND cm.[IsDeleted] = 0
      AND (cm.[IsHidden] = 0 OR a.[CanManage] = 1 OR cm.[AuthorUserId] = @CurrentUserId);
END;
GO

-- Ai đã bày tỏ cảm xúc (BT-S02).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_Reaction_GetByPost]
    @PostId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT r.[UserId], u.[FullName] AS [UserName], r.[ReactionType], COALESCE(r.[UpdatedAtUtc], r.[CreatedAtUtc]) AS [ReactedAtUtc]
    FROM [dbo].[EOffice_NewsfeedReactions] r
    JOIN [dbo].[Identity_Users] u ON u.[Id] = r.[UserId]
    WHERE r.[PostId] = @PostId
      AND EXISTS (SELECT 1 FROM [dbo].[fn_EOffice_Newsfeed_Access](@PostId, @CurrentUserId))
    ORDER BY COALESCE(r.[UpdatedAtUtc], r.[CreatedAtUtc]) DESC;
END;
GO

-- Thống kê đã đọc / chưa đọc (BT-S06): chỉ tác giả, người duyệt, quản trị nội dung của bài.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_ReadConfirmation_GetByPost]
    @PostId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM [dbo].[fn_EOffice_Newsfeed_Access](@PostId, @CurrentUserId) a
                   WHERE a.[IsAuthor] = 1 OR a.[CanApprove] = 1 OR a.[CanManage] = 1)
        RETURN;

    SELECT u.[Id] AS [UserId], u.[FullName] AS [UserName], up.[EmployeeCode], up.[OrgUnitName],
           rc.[CreatedAtUtc] AS [ConfirmedAtUtc],
           CAST(CASE WHEN w.[Id] IS NULL THEN 0 ELSE 1 END AS BIT) AS [HasViewed]
    FROM [dbo].[Identity_Users] u
    LEFT JOIN [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up ON up.[UserId] = u.[Id]
    LEFT JOIN [dbo].[EOffice_NewsfeedReadConfirmations] rc ON rc.[PostId] = @PostId AND rc.[UserId] = u.[Id]
    LEFT JOIN [dbo].[EOffice_NewsfeedViews] w ON w.[PostId] = @PostId AND w.[UserId] = u.[Id]
    WHERE u.[IsActive] = 1
      AND EXISTS (SELECT 1 FROM [dbo].[fn_EOffice_Newsfeed_InAudience](@PostId, u.[Id]))
    ORDER BY CASE WHEN rc.[Id] IS NULL THEN 0 ELSE 1 END, u.[FullName], u.[Id];
END;
GO

-- Số thông báo bắt buộc xác nhận mà tôi chưa xác nhận (ô "thông báo chưa xác nhận" ở Tổng quan, BT-S06).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_GetMySummary]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT
        (SELECT COUNT(*) FROM [dbo].[EOffice_NewsfeedPosts] p
          WHERE @CurrentUserId IS NOT NULL AND p.[RequireReadConfirm] = 1
            AND (p.[Status] = N'Published' OR (p.[Status] = N'Scheduled' AND p.[PublishAtUtc] <= SYSUTCDATETIME()))
            AND NOT EXISTS (SELECT 1 FROM [dbo].[EOffice_NewsfeedReadConfirmations] rc WHERE rc.[PostId] = p.[Id] AND rc.[UserId] = @CurrentUserId)
            AND EXISTS (SELECT 1 FROM [dbo].[fn_EOffice_Newsfeed_InAudience](p.[Id], @CurrentUserId))) AS [UnconfirmedCount],
        (SELECT COUNT(*) FROM [dbo].[EOffice_NewsfeedPosts] p
          WHERE p.[Status] = N'Pending'
            AND p.[LegalEntityId] IN (SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.newsfeed_post.approve') a)) AS [PendingReviewCount],
        (SELECT COUNT(*) FROM [dbo].[EOffice_NewsfeedReports] r
          JOIN [dbo].[EOffice_NewsfeedPosts] p ON p.[Id] = r.[PostId]
          WHERE r.[Status] = N'Open'
            AND p.[LegalEntityId] IN (SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.newsfeed_post.manage') a)) AS [OpenReportCount];
END;
GO

-- Báo cáo vi phạm (BT-S07): người quản trị nội dung thấy báo cáo của bài thuộc pháp nhân mình quản trị.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_Report_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @Status NVARCHAR(20) = N'Open',
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    IF @Status NOT IN (N'Open', N'ContentRemoved', N'Dismissed') SET @Status = N'Open';

    DECLARE @Allowed TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    INSERT INTO @Allowed SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.newsfeed_post.manage') a;

    SELECT @TotalCount = COUNT(*)
    FROM [dbo].[EOffice_NewsfeedReports] r
    JOIN [dbo].[EOffice_NewsfeedPosts] p ON p.[Id] = r.[PostId]
    WHERE r.[Status] = @Status AND p.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @Allowed);

    SELECT r.[Id], r.[PostId], p.[Title] AS [PostTitle], p.[Status] AS [PostStatus], r.[CommentId],
           cm.[Content] AS [CommentContent], cm.[IsHidden] AS [CommentIsHidden], cm.[IsDeleted] AS [CommentIsDeleted],
           cm.[AuthorUserId] AS [CommentAuthorUserId], ca.[FullName] AS [CommentAuthorName],
           p.[AuthorUserId] AS [PostAuthorUserId], pa.[FullName] AS [PostAuthorName],
           r.[ReporterUserId], ru.[FullName] AS [ReporterName], r.[Reason], r.[Status],
           r.[ResolvedByUserId], rb.[FullName] AS [ResolvedByName], r.[ResolvedAtUtc], r.[Resolution], r.[CreatedAtUtc], r.[RowVersion]
    FROM [dbo].[EOffice_NewsfeedReports] r
    JOIN [dbo].[EOffice_NewsfeedPosts] p ON p.[Id] = r.[PostId]
    JOIN [dbo].[Identity_Users] pa ON pa.[Id] = p.[AuthorUserId]
    JOIN [dbo].[Identity_Users] ru ON ru.[Id] = r.[ReporterUserId]
    LEFT JOIN [dbo].[EOffice_NewsfeedComments] cm ON cm.[Id] = r.[CommentId]
    LEFT JOIN [dbo].[Identity_Users] ca ON ca.[Id] = cm.[AuthorUserId]
    LEFT JOIN [dbo].[Identity_Users] rb ON rb.[Id] = r.[ResolvedByUserId]
    WHERE r.[Status] = @Status AND p.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @Allowed)
    ORDER BY r.[CreatedAtUtc] DESC, r.[Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- Danh mục bài (mọi người có quyền xem Bảng tin đọc được; @IncludeInactive chỉ dùng cho màn thiết lập).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_Category_GetList]
    @IncludeInactive BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    SELECT c.[Id], c.[Code], c.[Name], c.[Color], c.[SortOrder], c.[IsActive], c.[RowVersion],
           (SELECT COUNT(*) FROM [dbo].[EOffice_NewsfeedPosts] p WHERE p.[CategoryId] = c.[Id]) AS [PostCount]
    FROM [dbo].[EOffice_NewsfeedCategories] c
    WHERE ISNULL(@IncludeInactive, 0) = 1 OR c.[IsActive] = 1
    ORDER BY c.[SortOrder], c.[Name], c.[Id];
END;
GO

-- Đối tượng xem có thể chọn khi soạn bài (BT-F03): pháp nhân và phòng ban đang hoạt động.
-- CanPost: pháp nhân người gọi được đăng bài (quyền eoffice.newsfeed_post.create) — ô "Đăng tại" của khung soạn bài.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_AudienceOption_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT N'LegalEntity' AS [Kind], le.[Id], le.[Name], CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId], CAST(NULL AS UNIQUEIDENTIFIER) AS [ParentId],
           CAST(CASE WHEN @CurrentUserId IS NOT NULL AND EXISTS (
                    SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.newsfeed_post.create') a WHERE a.[LegalEntityId] = le.[Id])
                THEN 1 ELSE 0 END AS BIT) AS [CanPost]
    FROM [dbo].[Org_LegalEntities] le
    WHERE le.[IsDeleted] = 0
    UNION ALL
    SELECT N'OrgUnit', ou.[Id], ou.[Name], ou.[LegalEntityId], ou.[ParentOrgUnitId], CAST(0 AS BIT)
    FROM [dbo].[Org_Units] ou
    WHERE ou.[Status] = N'Active' AND (ou.[EffectiveTo] IS NULL OR ou.[EffectiveTo] >= CAST(SYSUTCDATETIME() AS DATE))
    ORDER BY [Kind], [Name];
END;
GO

-- Tìm người để @nhắc tên (BT-S04): tài khoản đang hoạt động, tối đa 20 người.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Newsfeed_MentionCandidate_Search]
    @SearchTerm NVARCHAR(100) = NULL,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.newsfeed_post.view'))
        RETURN;

    SELECT TOP 20 u.[Id] AS [UserId], u.[FullName], up.[EmployeeCode], up.[OrgUnitName]
    FROM [dbo].[Identity_Users] u
    LEFT JOIN [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up ON up.[UserId] = u.[Id]
    WHERE u.[IsActive] = 1
      AND (@SearchTerm IS NULL OR u.[FullName] LIKE N'%' + @SearchTerm + N'%' OR up.[EmployeeCode] LIKE @SearchTerm + N'%')
    ORDER BY u.[FullName], u.[Id];
END;
GO

-- =========================================================================
-- PHẦN 6: MÀN HÌNH VÀ SỰ KIỆN THÔNG BÁO
-- =========================================================================
IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL
BEGIN
    DECLARE @Features TABLE ([Id] UNIQUEIDENTIFIER, [Code] NVARCHAR(100), [Name] NVARCHAR(200), [Description] NVARCHAR(500),
                             [RoutePath] NVARCHAR(200), [ApiEndpoint] NVARCHAR(250), [ComponentKey] NVARCHAR(100), [Icon] NVARCHAR(100),
                             [OrderIndex] INT, [SupportedActions] NVARCHAR(500));
    INSERT INTO @Features VALUES
    ('E1000000-0000-0000-0000-000000007010', 'eoffice.newsfeed', N'Bảng tin', N'Tin nội bộ: đăng bài, cảm xúc, bình luận, xem tệp trực tiếp',
     '/eoffice/newsfeed', '/api/v1/eoffice/newsfeed/posts', 'NewsfeedPage', 'Newspaper', 10, '["view","create"]'),
    ('E1000000-0000-0000-0000-000000007011', 'eoffice.newsfeed.review', N'Duyệt bài Bảng tin', N'Hàng chờ duyệt, bài đã xử lý, báo cáo vi phạm',
     '/eoffice/newsfeed/review', '/api/v1/eoffice/newsfeed/review', 'NewsfeedReviewPage', 'ClipboardCheck', 11, '["approve","manage"]');

    MERGE [dbo].[System_Features] AS target
    USING (SELECT f.*, m.[Id] AS [ModuleId] FROM @Features f JOIN [dbo].[System_Modules] m ON m.[Code] = 'EOFFICE') AS src
    ON (target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description], target.[RoutePath] = src.[RoutePath],
                   target.[ApiEndpoint] = src.[ApiEndpoint], target.[ComponentKey] = src.[ComponentKey], target.[Icon] = src.[Icon],
                   target.[OrderIndex] = src.[OrderIndex], target.[SupportedActions] = src.[SupportedActions], target.[ModuleId] = src.[ModuleId]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey], [Icon], [OrderIndex],
                [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
        VALUES (src.[Id], src.[ModuleId], src.[Code], src.[Name], src.[Description], 'Screen', src.[RoutePath], src.[ApiEndpoint], src.[ComponentKey],
                src.[Icon], src.[OrderIndex], src.[SupportedActions], 'Active', 'Administration', 'Internal', 1, SYSUTCDATETIME());
END;
GO

-- Sự kiện thông báo Bảng tin — chỉ kênh trong ứng dụng (rule 50: không gửi email thật ở giai đoạn này). Không ghi đè nội dung admin đã sửa.
IF OBJECT_ID('dbo.Ntf_EventDefinitions', 'U') IS NOT NULL
BEGIN
    MERGE [dbo].[Ntf_EventDefinitions] AS target
    USING (VALUES
        (N'NTF-EO-NF-01', N'EOFFICE', N'Bảng tin: có bài chờ duyệt', N'Info', 0, N'InApp',
            N'Bài "{{postTitle}}" chờ duyệt', N'{{actorName}} gửi bài "{{postTitle}}" ({{categoryName}}).', N'/eoffice/newsfeed/review?post={{postId}}'),
        (N'NTF-EO-NF-02', N'EOFFICE', N'Bảng tin: bài đã được duyệt', N'Info', 0, N'InApp',
            N'Bài "{{postTitle}}" đã được duyệt', N'{{actorName}} đã duyệt bài của bạn. {{publishText}}', N'/eoffice/newsfeed?post={{postId}}'),
        (N'NTF-EO-NF-03', N'EOFFICE', N'Bảng tin: bài bị trả lại', N'Warning', 1, N'InApp',
            N'Bài "{{postTitle}}" bị trả lại', N'{{actorName}} trả lại bài của bạn. Lý do: {{reason}}', N'/eoffice/newsfeed?mine=1&post={{postId}}'),
        (N'NTF-EO-NF-04', N'EOFFICE', N'Bảng tin: bài bị từ chối', N'Warning', 1, N'InApp',
            N'Bài "{{postTitle}}" bị từ chối', N'{{actorName}} từ chối bài của bạn. Lý do: {{reason}}', N'/eoffice/newsfeed?mine=1&post={{postId}}'),
        (N'NTF-EO-NF-05', N'EOFFICE', N'Bảng tin: được nhắc tên', N'Info', 0, N'InApp',
            N'{{actorName}} nhắc đến bạn', N'{{actorName}} nhắc đến bạn trong {{where}} "{{postTitle}}".', N'/eoffice/newsfeed?post={{postId}}'),
        (N'NTF-EO-NF-06', N'EOFFICE', N'Bảng tin: bình luận mới', N'Info', 0, N'InApp',
            N'{{actorName}} đã bình luận', N'{{actorName}} {{action}} "{{postTitle}}": {{excerpt}}', N'/eoffice/newsfeed?post={{postId}}'),
        (N'NTF-EO-NF-07', N'EOFFICE', N'Bảng tin: thông báo cần xác nhận đã đọc', N'Warning', 1, N'InApp',
            N'Cần xác nhận đã đọc: {{postTitle}}', N'Thông báo "{{postTitle}}" yêu cầu bạn xác nhận đã đọc.', N'/eoffice/newsfeed?post={{postId}}'),
        (N'NTF-EO-NF-08', N'EOFFICE', N'Bảng tin: bài bị gỡ', N'Warning', 1, N'InApp',
            N'Bài "{{postTitle}}" đã bị gỡ', N'{{actorName}} đã gỡ bài của bạn. Lý do: {{reason}}', N'/eoffice/newsfeed?mine=1&post={{postId}}'),
        (N'NTF-EO-NF-09', N'EOFFICE', N'Bảng tin: có báo cáo vi phạm', N'Warning', 0, N'InApp',
            N'Báo cáo vi phạm: {{postTitle}}', N'{{actorName}} báo cáo {{target}} trong bài "{{postTitle}}". Lý do: {{reason}}', N'/eoffice/newsfeed/review?tab=reports')
    ) AS src ([Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate])
    ON target.[Code] = src.[Code]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate],
                [EscalateAfterMinutes], [IsActive], [CreatedAtUtc])
        VALUES (NEWID(), src.[Code], src.[Module], src.[Name], src.[Severity], src.[IsMandatory], src.[DefaultChannels], src.[TitleTemplate],
                src.[BodyTemplate], src.[DeepLinkTemplate], NULL, 1, SYSUTCDATETIME());
END;
GO

PRINT '--- Migration 20261210_0198 completed ---';
GO
