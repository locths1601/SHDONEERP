-- =========================================================================
-- Migration: 20261213_0212_EOfficeIncomingAssignments
-- Văn phòng số — Văn thư EO-04: phân công và xử lý văn bản đến (SPEC – Văn thư §2, VT-I03..I05; Q5 "một lãnh đạo, giao nhiều cấp").
--   1. EOffice_IncomingDocumentAssignments: mỗi lượt giao việc. Cấp 1 = lãnh đạo (incoming_doc.approve) giao người chủ trì;
--      cấp 2+ = người chủ trì giao tiếp (Trưởng phòng → chuyên viên). Mỗi văn bản tối đa một lượt Active (chỉ mục lọc).
--      Trạng thái lượt: Active | Delegated (đã giao tiếp xuống) | Returned (chuyển lại) | Replaced (bị đổi phân công) | Completed.
--   2. EOffice_IncomingDocumentCoordinators: người phối hợp của một lượt.
--   3. Văn bản đến: thêm người / lúc hoàn thành, kết quả xử lý.
--   4. fn_EOffice_IncomingDocument_Access (CREATE OR ALTER): thêm lãnh đạo phân công của pháp nhân (approve) và mọi người
--      đã tham gia xử lý (người giao, chủ trì, phối hợp ở bất kỳ lượt nào) — VT-S01. Độ mật giữ nguyên VT-S02.
--   5. SP: danh sách thêm bộ lọc "Cần tôi xử lý" (@Mine) và người chủ trì hiện tại; chi tiết thêm các lượt phân công,
--      người phối hợp và cờ thao tác; tìm người nhận việc (có incoming_doc.view tại pháp nhân của văn bản).
--   6. Mã thông báo NTF-EO-VB-01..05.
-- Safety: Idempotent (IF OBJECT_ID / COL_LENGTH / CREATE OR ALTER / MERGE), không NOLOCK, không dynamic SQL.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261213_0212: EOffice incoming document assignments ---';
GO

-- =========================================================================
-- PHẦN 1: BẢNG
-- =========================================================================
IF OBJECT_ID(N'[dbo].[EOffice_IncomingDocumentAssignments]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_IncomingDocumentAssignments] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_IncomingDocumentAssignments_Id] DEFAULT NEWSEQUENTIALID(),
        [DocumentId] UNIQUEIDENTIFIER NOT NULL,
        [ParentAssignmentId] UNIQUEIDENTIFIER NULL,
        [Level] INT NOT NULL,
        [AssignerUserId] UNIQUEIDENTIFIER NOT NULL,
        [LeadUserId] UNIQUEIDENTIFIER NOT NULL,
        [DueDate] DATE NULL,
        [Direction] NVARCHAR(1000) NULL,
        [Status] NVARCHAR(20) NOT NULL,
        [ClosedAtUtc] DATETIME2 NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_IncomingDocumentAssignments_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_IncomingDocumentAssignments] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_IncomingDocumentAssignments_Document] FOREIGN KEY ([DocumentId]) REFERENCES [dbo].[EOffice_IncomingDocuments] ([Id]),
        CONSTRAINT [FK_EOffice_IncomingDocumentAssignments_Parent] FOREIGN KEY ([ParentAssignmentId]) REFERENCES [dbo].[EOffice_IncomingDocumentAssignments] ([Id]),
        CONSTRAINT [CK_EOffice_IncomingDocumentAssignments_Level] CHECK ([Level] BETWEEN 1 AND 10),
        CONSTRAINT [CK_EOffice_IncomingDocumentAssignments_Status] CHECK ([Status] IN (N'Active', N'Delegated', N'Returned', N'Replaced', N'Completed'))
    );
    CREATE INDEX [IX_EOffice_IncomingDocumentAssignments_Document] ON [dbo].[EOffice_IncomingDocumentAssignments] ([DocumentId], [CreatedAtUtc]);
    CREATE INDEX [IX_EOffice_IncomingDocumentAssignments_Lead] ON [dbo].[EOffice_IncomingDocumentAssignments] ([LeadUserId], [Status]) INCLUDE ([DocumentId]);
    CREATE INDEX [IX_EOffice_IncomingDocumentAssignments_Assigner] ON [dbo].[EOffice_IncomingDocumentAssignments] ([AssignerUserId]) INCLUDE ([DocumentId]);
    CREATE UNIQUE INDEX [UX_EOffice_IncomingDocumentAssignments_Active] ON [dbo].[EOffice_IncomingDocumentAssignments] ([DocumentId])
        WHERE [Status] = N'Active';
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_IncomingDocumentCoordinators]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_IncomingDocumentCoordinators] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_IncomingDocumentCoordinators_Id] DEFAULT NEWSEQUENTIALID(),
        [AssignmentId] UNIQUEIDENTIFIER NOT NULL,
        [UserId] UNIQUEIDENTIFIER NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_IncomingDocumentCoordinators_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_IncomingDocumentCoordinators] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_IncomingDocumentCoordinators_Assignment] FOREIGN KEY ([AssignmentId]) REFERENCES [dbo].[EOffice_IncomingDocumentAssignments] ([Id])
    );
    CREATE UNIQUE INDEX [UX_EOffice_IncomingDocumentCoordinators_User] ON [dbo].[EOffice_IncomingDocumentCoordinators] ([AssignmentId], [UserId]);
    CREATE INDEX [IX_EOffice_IncomingDocumentCoordinators_UserId] ON [dbo].[EOffice_IncomingDocumentCoordinators] ([UserId]) INCLUDE ([AssignmentId]);
END;
GO

IF COL_LENGTH(N'dbo.EOffice_IncomingDocuments', N'CompletedAtUtc') IS NULL
    ALTER TABLE [dbo].[EOffice_IncomingDocuments] ADD [CompletedAtUtc] DATETIME2 NULL;
IF COL_LENGTH(N'dbo.EOffice_IncomingDocuments', N'CompletedByUserId') IS NULL
    ALTER TABLE [dbo].[EOffice_IncomingDocuments] ADD [CompletedByUserId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH(N'dbo.EOffice_IncomingDocuments', N'ResultNote') IS NULL
    ALTER TABLE [dbo].[EOffice_IncomingDocuments] ADD [ResultNote] NVARCHAR(2000) NULL;
GO

-- =========================================================================
-- PHẦN 2: AI THẤY VĂN BẢN NÀO (VT-S01, VT-S02)
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_EOffice_IncomingDocument_Access] (@UserId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    WITH [Clerk] AS (
        SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.incoming_doc.create') a
        UNION
        SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.incoming_doc.edit') a
    ),
    [Leader] AS (
        SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.incoming_doc.approve') a
    ),
    [Secret] AS (
        SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.confidential_doc.view') a
    ),
    [Participant] AS (
        SELECT s.[DocumentId] FROM [dbo].[EOffice_IncomingDocumentAssignments] s WHERE s.[LeadUserId] = @UserId
        UNION
        SELECT s.[DocumentId] FROM [dbo].[EOffice_IncomingDocumentAssignments] s WHERE s.[AssignerUserId] = @UserId
        UNION
        SELECT s.[DocumentId] FROM [dbo].[EOffice_IncomingDocumentCoordinators] c
        JOIN [dbo].[EOffice_IncomingDocumentAssignments] s ON s.[Id] = c.[AssignmentId]
        WHERE c.[UserId] = @UserId
    ),
    [Visible] AS (
        SELECT d.[Id], d.[LegalEntityId], d.[Confidentiality],
               CAST(CASE WHEN d.[LegalEntityId] IN (SELECT [LegalEntityId] FROM [Clerk]) THEN 1 ELSE 0 END AS BIT) AS [IsClerk],
               CAST(CASE WHEN d.[LegalEntityId] IN (SELECT [LegalEntityId] FROM [Leader]) THEN 1 ELSE 0 END AS BIT) AS [IsLeader]
        FROM [dbo].[EOffice_IncomingDocuments] d
        WHERE @UserId IS NOT NULL
          AND (d.[LegalEntityId] IN (SELECT [LegalEntityId] FROM [Clerk])
               OR d.[LegalEntityId] IN (SELECT [LegalEntityId] FROM [Leader])
               OR d.[CreatedByUserId] = @UserId
               OR d.[Id] IN (SELECT [DocumentId] FROM [Participant]))
    )
    SELECT v.[Id] AS [DocumentId], v.[IsClerk], v.[IsLeader],
           CAST(CASE WHEN v.[Confidentiality] = N'Normal' OR v.[LegalEntityId] IN (SELECT [LegalEntityId] FROM [Secret]) THEN 1 ELSE 0 END AS BIT) AS [CanViewContent]
    FROM [Visible] v;
GO

-- =========================================================================
-- PHẦN 3: SP ĐỌC
-- =========================================================================
-- Danh sách văn bản đến người dùng thấy được. @Status: AwaitingAssignment | InProgress | Completed | Overdue | NULL.
-- @Mine = 1: "Cần tôi xử lý" — tôi là chủ trì hoặc phối hợp của lượt đang xử lý, văn bản chưa hoàn thành.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_IncomingDocument_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BookId UNIQUEIDENTIFIER = NULL,
    @Year INT = NULL,
    @Status NVARCHAR(30) = NULL,
    @Urgency NVARCHAR(20) = NULL,
    @DocumentTypeId UNIQUEIDENTIFIER = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @Mine BIT = 0,
    @SortBy NVARCHAR(20) = N'Received',
    @SortOrder NVARCHAR(4) = N'DESC',
    @PageNumber INT = 1,
    @PageSize INT = 25,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @CurrentUserId IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;
    IF @Status NOT IN (N'AwaitingAssignment', N'InProgress', N'Completed', N'Overdue') SET @Status = NULL;
    IF @Urgency NOT IN (N'Normal', N'Urgent', N'VeryUrgent', N'Flash') SET @Urgency = NULL;
    IF @SortBy NOT IN (N'Received', N'Number', N'Due') SET @SortBy = N'Received';
    IF @SortOrder NOT IN (N'ASC', N'DESC') SET @SortOrder = N'DESC';
    SET @Mine = ISNULL(@Mine, 0);
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 200 SET @PageSize = 200;
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    DECLARE @Today DATE = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);

    DECLARE @Rows TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY, [ReceivedDate] DATE NOT NULL, [Year] INT NOT NULL, [IncomingNumber] INT NOT NULL,
                         [DueDate] DATE NULL, [CanViewContent] BIT NOT NULL);
    INSERT INTO @Rows ([Id], [ReceivedDate], [Year], [IncomingNumber], [DueDate], [CanViewContent])
    SELECT d.[Id], d.[ReceivedDate], d.[Year], d.[IncomingNumber], d.[DueDate], a.[CanViewContent]
    FROM [dbo].[fn_EOffice_IncomingDocument_Access](@CurrentUserId) a
    JOIN [dbo].[EOffice_IncomingDocuments] d ON d.[Id] = a.[DocumentId]
    WHERE (@LegalEntityId IS NULL OR d.[LegalEntityId] = @LegalEntityId)
      AND (@BookId IS NULL OR d.[BookId] = @BookId)
      AND (@Year IS NULL OR d.[Year] = @Year)
      AND (@Urgency IS NULL OR d.[Urgency] = @Urgency)
      AND (@DocumentTypeId IS NULL OR d.[DocumentTypeId] = @DocumentTypeId)
      AND (@FromDate IS NULL OR d.[ReceivedDate] >= @FromDate)
      AND (@ToDate IS NULL OR d.[ReceivedDate] <= @ToDate)
      AND (@Status IS NULL
           OR (@Status = N'Overdue' AND d.[Status] <> N'Completed' AND d.[DueDate] < @Today)
           OR (@Status <> N'Overdue' AND d.[Status] = @Status))
      AND (@Mine = 0
           OR (d.[Status] = N'InProgress' AND EXISTS (
                SELECT 1 FROM [dbo].[EOffice_IncomingDocumentAssignments] s
                WHERE s.[DocumentId] = d.[Id] AND s.[Status] = N'Active'
                  AND (s.[LeadUserId] = @CurrentUserId
                       OR EXISTS (SELECT 1 FROM [dbo].[EOffice_IncomingDocumentCoordinators] c
                                  WHERE c.[AssignmentId] = s.[Id] AND c.[UserId] = @CurrentUserId)))))
      AND (@SearchTerm IS NULL
           OR d.[Symbol] LIKE N'%' + @SearchTerm + N'%'
           OR d.[Summary] LIKE N'%' + @SearchTerm + N'%'
           OR d.[IssuingAuthority] LIKE N'%' + @SearchTerm + N'%'
           OR CAST(d.[IncomingNumber] AS NVARCHAR(10)) = @SearchTerm);

    SELECT @TotalCount = COUNT(1) FROM @Rows;

    SELECT d.[Id], d.[LegalEntityId], le.[Name] AS [LegalEntityName], d.[BookId], b.[Name] AS [BookName],
           d.[Year], d.[IncomingNumber], d.[ReceivedDate], d.[DocumentTypeId], t.[Name] AS [DocumentTypeName],
           d.[Symbol], d.[Summary], d.[IssuingAuthority], d.[SignedDate], d.[DueDate], d.[Urgency], d.[Confidentiality], d.[Status],
           CAST(CASE WHEN d.[Status] <> N'Completed' AND d.[DueDate] < @Today THEN 1 ELSE 0 END AS BIT) AS [IsOverdue],
           x.[CanViewContent],
           (SELECT COUNT(*) FROM [dbo].[EOffice_Attachments] f WHERE f.[OwnerType] = N'IncomingDocument' AND f.[OwnerId] = d.[Id]) AS [AttachmentCount],
           act.[LeadUserId], lu.[FullName] AS [LeadName]
    FROM @Rows x
    JOIN [dbo].[EOffice_IncomingDocuments] d ON d.[Id] = x.[Id]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = d.[LegalEntityId]
    JOIN [dbo].[EOffice_DocumentBooks] b ON b.[Id] = d.[BookId]
    JOIN [dbo].[EOffice_DocumentTypes] t ON t.[Id] = d.[DocumentTypeId]
    LEFT JOIN [dbo].[EOffice_IncomingDocumentAssignments] act ON act.[DocumentId] = d.[Id] AND act.[Status] = N'Active'
    LEFT JOIN [dbo].[Identity_Users] lu ON lu.[Id] = act.[LeadUserId]
    ORDER BY
        CASE WHEN @SortBy = N'Received' AND @SortOrder = N'ASC' THEN x.[ReceivedDate] END ASC,
        CASE WHEN @SortBy = N'Received' AND @SortOrder = N'DESC' THEN x.[ReceivedDate] END DESC,
        CASE WHEN @SortBy = N'Due' AND @SortOrder = N'ASC' THEN ISNULL(x.[DueDate], '9999-12-31') END ASC,
        CASE WHEN @SortBy = N'Due' AND @SortOrder = N'DESC' THEN x.[DueDate] END DESC,
        CASE WHEN @SortOrder = N'ASC' THEN x.[Year] END ASC,
        CASE WHEN @SortOrder = N'DESC' THEN x.[Year] END DESC,
        CASE WHEN @SortOrder = N'ASC' THEN x.[IncomingNumber] END ASC,
        CASE WHEN @SortOrder = N'DESC' THEN x.[IncomingNumber] END DESC,
        x.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- Chi tiết: (1) văn bản + cờ thao tác, (2) lịch sử, (3) các lượt phân công, (4) người phối hợp của các lượt.
-- Không thấy văn bản → mọi tập kết quả rỗng.
-- Cờ thao tác (máy chủ kiểm lại khi ghi):
--   CanAssign  : lãnh đạo pháp nhân, văn bản Chờ phân công.
--   CanManage  : đổi phân công / gia hạn — lãnh đạo pháp nhân hoặc người giao lượt đang xử lý; văn bản Đang xử lý.
--   IsLead     : tôi là chủ trì lượt đang xử lý (giao tiếp, chuyển lại, cập nhật tiến độ, hoàn thành).
--   IsCoordinator: tôi là phối hợp của lượt đang xử lý (ghi ý kiến).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_IncomingDocument_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);
    DECLARE @Visible BIT = 0, @CanViewContent BIT = 0, @IsLeader BIT = 0;
    SELECT @Visible = 1, @CanViewContent = a.[CanViewContent], @IsLeader = a.[IsLeader]
    FROM [dbo].[fn_EOffice_IncomingDocument_Access](@CurrentUserId) a
    WHERE a.[DocumentId] = @Id;

    DECLARE @ActiveId UNIQUEIDENTIFIER, @ActiveLead UNIQUEIDENTIFIER, @ActiveAssigner UNIQUEIDENTIFIER;
    SELECT @ActiveId = s.[Id], @ActiveLead = s.[LeadUserId], @ActiveAssigner = s.[AssignerUserId]
    FROM [dbo].[EOffice_IncomingDocumentAssignments] s
    WHERE s.[DocumentId] = @Id AND s.[Status] = N'Active' AND @Visible = 1;

    SELECT d.[Id], d.[LegalEntityId], le.[Name] AS [LegalEntityName], d.[BookId], b.[Name] AS [BookName],
           d.[Year], d.[IncomingNumber], d.[ReceivedDate], d.[DocumentTypeId], t.[Name] AS [DocumentTypeName],
           d.[Symbol], d.[Summary], d.[IssuingAuthority], d.[SignerName], d.[SignedDate], d.[DueDate], d.[Urgency], d.[Confidentiality], d.[Status],
           CAST(CASE WHEN d.[Status] <> N'Completed' AND d.[DueDate] < @Today THEN 1 ELSE 0 END AS BIT) AS [IsOverdue],
           @CanViewContent AS [CanViewContent],
           CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.incoming_doc.edit') e
                                  WHERE e.[LegalEntityId] = d.[LegalEntityId]) THEN 1 ELSE 0 END AS BIT) AS [CanEdit],
           CAST(CASE WHEN @IsLeader = 1 AND d.[Status] = N'AwaitingAssignment' THEN 1 ELSE 0 END AS BIT) AS [CanAssign],
           CAST(CASE WHEN d.[Status] = N'InProgress' AND (@IsLeader = 1 OR @ActiveAssigner = @CurrentUserId) THEN 1 ELSE 0 END AS BIT) AS [CanManage],
           CAST(CASE WHEN d.[Status] = N'InProgress' AND @ActiveLead = @CurrentUserId THEN 1 ELSE 0 END AS BIT) AS [IsLead],
           CAST(CASE WHEN d.[Status] = N'InProgress' AND EXISTS (SELECT 1 FROM [dbo].[EOffice_IncomingDocumentCoordinators] c
                                                                 WHERE c.[AssignmentId] = @ActiveId AND c.[UserId] = @CurrentUserId)
                     THEN 1 ELSE 0 END AS BIT) AS [IsCoordinator],
           d.[CompletedAtUtc], d.[CompletedByUserId], cb.[FullName] AS [CompletedByName], d.[ResultNote],
           d.[CreatedByUserId], cu.[FullName] AS [CreatedByName], d.[CreatedAtUtc], d.[UpdatedAtUtc], d.[RowVersion]
    FROM [dbo].[EOffice_IncomingDocuments] d
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = d.[LegalEntityId]
    JOIN [dbo].[EOffice_DocumentBooks] b ON b.[Id] = d.[BookId]
    JOIN [dbo].[EOffice_DocumentTypes] t ON t.[Id] = d.[DocumentTypeId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = d.[CreatedByUserId]
    LEFT JOIN [dbo].[Identity_Users] cb ON cb.[Id] = d.[CompletedByUserId]
    WHERE d.[Id] = @Id AND @Visible = 1;

    SELECT l.[Id], l.[Action], l.[ActorUserId], u.[FullName] AS [ActorName], l.[Note], l.[ChangesJson], l.[CreatedAtUtc]
    FROM [dbo].[EOffice_IncomingDocumentLogs] l
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = l.[ActorUserId]
    WHERE l.[DocumentId] = @Id AND @Visible = 1
    ORDER BY l.[CreatedAtUtc] DESC, l.[Id];

    SELECT s.[Id], s.[ParentAssignmentId], s.[Level], s.[AssignerUserId], au.[FullName] AS [AssignerName],
           s.[LeadUserId], lu.[FullName] AS [LeadName], lp.[EmployeeCode] AS [LeadEmployeeCode],
           s.[DueDate], s.[Direction], s.[Status], s.[CreatedAtUtc], s.[ClosedAtUtc], s.[RowVersion]
    FROM [dbo].[EOffice_IncomingDocumentAssignments] s
    LEFT JOIN [dbo].[Identity_Users] au ON au.[Id] = s.[AssignerUserId]
    LEFT JOIN [dbo].[Identity_Users] lu ON lu.[Id] = s.[LeadUserId]
    OUTER APPLY (SELECT TOP 1 up.[EmployeeCode] FROM [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up WHERE up.[UserId] = s.[LeadUserId]) lp
    WHERE s.[DocumentId] = @Id AND @Visible = 1
    ORDER BY s.[CreatedAtUtc], s.[Level], s.[Id];

    SELECT c.[AssignmentId], c.[UserId], u.[FullName], cp.[EmployeeCode]
    FROM [dbo].[EOffice_IncomingDocumentCoordinators] c
    JOIN [dbo].[EOffice_IncomingDocumentAssignments] s ON s.[Id] = c.[AssignmentId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = c.[UserId]
    OUTER APPLY (SELECT TOP 1 up.[EmployeeCode] FROM [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up WHERE up.[UserId] = c.[UserId]) cp
    WHERE s.[DocumentId] = @Id AND @Visible = 1
    ORDER BY u.[FullName], c.[UserId];
END;
GO

-- Quyền với một văn bản (tệp đính kèm, thao tác): không thấy → không có dòng nào.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_IncomingDocument_GetAccess]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT a.[DocumentId], a.[IsClerk], a.[IsLeader], a.[CanViewContent]
    FROM [dbo].[fn_EOffice_IncomingDocument_Access](@CurrentUserId) a
    WHERE a.[DocumentId] = @Id;
END;
GO

-- Người nhận việc cho một văn bản: đang hoạt động, có eoffice.incoming_doc.view tại pháp nhân của văn bản (mới mở được văn bản).
-- Người gọi phải thấy văn bản. Tìm theo tên hoặc mã nhân viên, tối đa 30.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_IncomingDocument_Assignee_Search]
    @DocumentId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    DECLARE @LegalEntityId UNIQUEIDENTIFIER;
    SELECT @LegalEntityId = d.[LegalEntityId]
    FROM [dbo].[EOffice_IncomingDocuments] d
    JOIN [dbo].[fn_EOffice_IncomingDocument_Access](@CurrentUserId) a ON a.[DocumentId] = d.[Id]
    WHERE d.[Id] = @DocumentId;
    IF @LegalEntityId IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [UserId];
        RETURN;
    END;

    SELECT TOP 30 u.[Id] AS [UserId], u.[FullName], up.[EmployeeCode], up.[OrgUnitName], up.[JobTitle]
    FROM [dbo].[Identity_Users] u
    LEFT JOIN [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up ON up.[UserId] = u.[Id]
    WHERE u.[IsActive] = 1
      AND (@SearchTerm IS NULL OR u.[FullName] LIKE N'%' + @SearchTerm + N'%' OR up.[EmployeeCode] LIKE @SearchTerm + N'%')
      AND EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](u.[Id], N'eoffice.incoming_doc.view') p WHERE p.[LegalEntityId] = @LegalEntityId)
    ORDER BY u.[FullName], u.[Id];
END;
GO

-- =========================================================================
-- PHẦN 4: THÔNG BÁO
-- =========================================================================
IF OBJECT_ID(N'[dbo].[Ntf_EventDefinitions]', N'U') IS NOT NULL
BEGIN
    MERGE [dbo].[Ntf_EventDefinitions] AS target
    USING (VALUES
        (N'NTF-EO-VB-01', N'EOFFICE', N'Văn bản đến: được giao chủ trì', N'Info', 0, N'InApp',
            N'{{actorName}} giao bạn chủ trì: {{documentText}}', N'{{summary}}{{dueText}}{{directionText}}', N'/eoffice/incoming?doc={{documentId}}'),
        (N'NTF-EO-VB-02', N'EOFFICE', N'Văn bản đến: được mời phối hợp', N'Info', 0, N'InApp',
            N'{{actorName}} mời bạn phối hợp: {{documentText}}', N'{{summary}}{{dueText}}', N'/eoffice/incoming?doc={{documentId}}'),
        (N'NTF-EO-VB-03', N'EOFFICE', N'Văn bản đến: bị chuyển lại', N'Warning', 0, N'InApp',
            N'{{actorName}} chuyển lại: {{documentText}}', N'Lý do: {{note}}', N'/eoffice/incoming?doc={{documentId}}'),
        (N'NTF-EO-VB-04', N'EOFFICE', N'Văn bản đến: đổi hạn xử lý', N'Warning', 0, N'InApp',
            N'Hạn xử lý mới: {{documentText}}', N'{{actorName}} đổi hạn{{dueText}}. Lý do: {{note}}', N'/eoffice/incoming?doc={{documentId}}'),
        (N'NTF-EO-VB-05', N'EOFFICE', N'Văn bản đến: đã hoàn thành', N'Info', 0, N'InApp',
            N'Đã xử lý xong: {{documentText}}', N'{{actorName}}: {{note}}', N'/eoffice/incoming?doc={{documentId}}')
    ) AS src ([Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate])
    ON target.[Code] = src.[Code]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate],
                [EscalateAfterMinutes], [IsActive], [CreatedAtUtc])
        VALUES (NEWID(), src.[Code], src.[Module], src.[Name], src.[Severity], src.[IsMandatory], src.[DefaultChannels], src.[TitleTemplate],
                src.[BodyTemplate], src.[DeepLinkTemplate], NULL, 1, SYSUTCDATETIME());
END;
GO

PRINT '--- Migration 20261213_0212 done ---';
GO
