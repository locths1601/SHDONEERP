-- =========================================================================
-- MIGRATION: 20261213_0213_EOfficeOutgoingDocuments.sql
-- Module: EOFFICE — Văn thư: dự thảo văn bản đi / nội bộ và duyệt tuần tự (ticket EO-05)
-- Thiết kế: docs/business/06.E_OFFICE/SPEC – Văn thư.md (v0.2), VT-O01, VT-O02, VT-O03, VT-O06, VT-S01, VT-S02.
-- Mô tả:
--   1. Văn bản đi (dự thảo → duyệt → chờ phát hành). Cột số / số ký hiệu / ngày ban hành để sẵn cho EO-06 (cấp số, phát hành).
--   2. Người duyệt theo vòng: mỗi lần gửi duyệt là một vòng (Round); trong vòng duyệt tuần tự theo StepOrder.
--      Chỉ mục duy nhất có lọc: mỗi văn bản chỉ một người đang "Đến lượt" (Pending).
--   3. Nơi nhận nội bộ (người dùng), phiên bản dự thảo mỗi lần gửi (ảnh chụp JSON), lịch sử thao tác.
--   4. fn_EOffice_OutgoingDocument_Access: người soạn; người duyệt đã tới lượt (mọi vòng); văn thư (outgoing_doc.manage) khi
--      văn bản đã duyệt xong; nơi nhận nội bộ khi đã phát hành. Độ mật khác "Thường": cần eoffice.confidential_doc.view
--      tại pháp nhân mới xem tệp, trừ người soạn.
--   5. SP đọc: danh sách, chi tiết, quyền một văn bản, tìm người (người ký / người duyệt / nơi nhận).
--   6. Thông báo trong ứng dụng NTF-EO-VBDI-01..03.
-- Quyết định kỹ thuật: chuỗi duyệt do người soạn chọn theo từng văn bản, không dùng Workflow engine chung (engine duyệt theo
-- mã quyền ở các bước cố định, không có người duyệt chỉ định theo văn bản). Ghi trong SPEC §6a.
-- Safety: Idempotent (IF OBJECT_ID / CREATE OR ALTER / MERGE), không NOLOCK, không dynamic SQL.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261213_0213: EOffice outgoing documents ---';
GO

-- =========================================================================
-- PHẦN 1: BẢNG
-- =========================================================================
IF OBJECT_ID(N'[dbo].[EOffice_OutgoingDocuments]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_OutgoingDocuments] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocuments_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [BookId] UNIQUEIDENTIFIER NOT NULL,
        [DocumentTypeId] UNIQUEIDENTIFIER NOT NULL,
        [Summary] NVARCHAR(1000) NOT NULL,
        [Content] NVARCHAR(4000) NULL,
        [ExternalRecipients] NVARCHAR(1000) NULL,
        [SignerUserId] UNIQUEIDENTIFIER NOT NULL,
        [Urgency] NVARCHAR(20) NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocuments_Urgency] DEFAULT (N'Normal'),
        [Confidentiality] NVARCHAR(20) NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocuments_Confidentiality] DEFAULT (N'Normal'),
        [Status] NVARCHAR(30) NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocuments_Status] DEFAULT (N'Draft'),
        [Round] INT NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocuments_Round] DEFAULT (0),
        [NoApproverConfirmed] BIT NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocuments_NoApprover] DEFAULT (0),
        -- EO-06: cấp số, phát hành
        [Year] INT NULL,
        [OutgoingNumber] INT NULL,
        [Symbol] NVARCHAR(50) NULL,
        [IssuedDate] DATE NULL,
        [IssuedAtUtc] DATETIME2 NULL,
        [IssuedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NOT NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocuments_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_OutgoingDocuments] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_OutgoingDocuments_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_EOffice_OutgoingDocuments_Book] FOREIGN KEY ([BookId]) REFERENCES [dbo].[EOffice_DocumentBooks] ([Id]),
        CONSTRAINT [FK_EOffice_OutgoingDocuments_Type] FOREIGN KEY ([DocumentTypeId]) REFERENCES [dbo].[EOffice_DocumentTypes] ([Id]),
        CONSTRAINT [CK_EOffice_OutgoingDocuments_Urgency] CHECK ([Urgency] IN (N'Normal', N'Urgent', N'VeryUrgent', N'Flash')),
        CONSTRAINT [CK_EOffice_OutgoingDocuments_Confidentiality] CHECK ([Confidentiality] IN (N'Normal', N'Confidential', N'Secret', N'TopSecret')),
        CONSTRAINT [CK_EOffice_OutgoingDocuments_Status] CHECK ([Status] IN (N'Draft', N'Returned', N'PendingApproval', N'AwaitingIssue', N'Issued')),
        CONSTRAINT [CK_EOffice_OutgoingDocuments_Round] CHECK ([Round] >= 0),
        CONSTRAINT [CK_EOffice_OutgoingDocuments_Number] CHECK ([OutgoingNumber] IS NULL OR [OutgoingNumber] >= 1)
    );
    CREATE UNIQUE INDEX [UX_EOffice_OutgoingDocuments_Number] ON [dbo].[EOffice_OutgoingDocuments] ([BookId], [Year], [OutgoingNumber])
        WHERE [OutgoingNumber] IS NOT NULL;
    CREATE INDEX [IX_EOffice_OutgoingDocuments_Creator] ON [dbo].[EOffice_OutgoingDocuments] ([CreatedByUserId], [Status]);
    CREATE INDEX [IX_EOffice_OutgoingDocuments_Status] ON [dbo].[EOffice_OutgoingDocuments] ([LegalEntityId], [Status]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_OutgoingDocumentApprovers]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_OutgoingDocumentApprovers] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocumentApprovers_Id] DEFAULT NEWSEQUENTIALID(),
        [DocumentId] UNIQUEIDENTIFIER NOT NULL,
        [Round] INT NOT NULL,
        [StepOrder] INT NOT NULL,
        [UserId] UNIQUEIDENTIFIER NOT NULL,
        [Status] NVARCHAR(20) NOT NULL,
        [ActedAtUtc] DATETIME2 NULL,
        [Comment] NVARCHAR(1000) NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocumentApprovers_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_OutgoingDocumentApprovers] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_OutgoingDocumentApprovers_Document] FOREIGN KEY ([DocumentId]) REFERENCES [dbo].[EOffice_OutgoingDocuments] ([Id]),
        CONSTRAINT [CK_EOffice_OutgoingDocumentApprovers_Status] CHECK ([Status] IN (N'Waiting', N'Pending', N'Approved', N'Returned', N'Recalled')),
        CONSTRAINT [CK_EOffice_OutgoingDocumentApprovers_Step] CHECK ([StepOrder] BETWEEN 1 AND 10 AND [Round] >= 1)
    );
    CREATE UNIQUE INDEX [UX_EOffice_OutgoingDocumentApprovers_Step] ON [dbo].[EOffice_OutgoingDocumentApprovers] ([DocumentId], [Round], [StepOrder]);
    CREATE UNIQUE INDEX [UX_EOffice_OutgoingDocumentApprovers_Pending] ON [dbo].[EOffice_OutgoingDocumentApprovers] ([DocumentId])
        WHERE [Status] = N'Pending';
    CREATE INDEX [IX_EOffice_OutgoingDocumentApprovers_User] ON [dbo].[EOffice_OutgoingDocumentApprovers] ([UserId], [Status]) INCLUDE ([DocumentId]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_OutgoingDocumentRecipients]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_OutgoingDocumentRecipients] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocumentRecipients_Id] DEFAULT NEWSEQUENTIALID(),
        [DocumentId] UNIQUEIDENTIFIER NOT NULL,
        [UserId] UNIQUEIDENTIFIER NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocumentRecipients_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_OutgoingDocumentRecipients] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_OutgoingDocumentRecipients_Document] FOREIGN KEY ([DocumentId]) REFERENCES [dbo].[EOffice_OutgoingDocuments] ([Id])
    );
    CREATE UNIQUE INDEX [UX_EOffice_OutgoingDocumentRecipients] ON [dbo].[EOffice_OutgoingDocumentRecipients] ([DocumentId], [UserId]);
    CREATE INDEX [IX_EOffice_OutgoingDocumentRecipients_User] ON [dbo].[EOffice_OutgoingDocumentRecipients] ([UserId]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_OutgoingDocumentVersions]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_OutgoingDocumentVersions] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocumentVersions_Id] DEFAULT NEWSEQUENTIALID(),
        [DocumentId] UNIQUEIDENTIFIER NOT NULL,
        [Round] INT NOT NULL,
        [SnapshotJson] NVARCHAR(MAX) NOT NULL,
        [SubmittedByUserId] UNIQUEIDENTIFIER NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocumentVersions_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_OutgoingDocumentVersions] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_OutgoingDocumentVersions_Document] FOREIGN KEY ([DocumentId]) REFERENCES [dbo].[EOffice_OutgoingDocuments] ([Id])
    );
    CREATE UNIQUE INDEX [UX_EOffice_OutgoingDocumentVersions_Round] ON [dbo].[EOffice_OutgoingDocumentVersions] ([DocumentId], [Round]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_OutgoingDocumentLogs]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_OutgoingDocumentLogs] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocumentLogs_Id] DEFAULT NEWSEQUENTIALID(),
        [DocumentId] UNIQUEIDENTIFIER NOT NULL,
        [Action] NVARCHAR(30) NOT NULL,
        [ActorUserId] UNIQUEIDENTIFIER NOT NULL,
        [Round] INT NULL,
        [Note] NVARCHAR(1000) NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocumentLogs_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_OutgoingDocumentLogs] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_OutgoingDocumentLogs_Document] FOREIGN KEY ([DocumentId]) REFERENCES [dbo].[EOffice_OutgoingDocuments] ([Id])
    );
    CREATE INDEX [IX_EOffice_OutgoingDocumentLogs_Document] ON [dbo].[EOffice_OutgoingDocumentLogs] ([DocumentId], [CreatedAtUtc]);
END;
GO

-- =========================================================================
-- PHẦN 2: AI THẤY VĂN BẢN NÀO (VT-S01, VT-S02)
-- =========================================================================
-- Mỗi dòng: một văn bản người dùng thấy được, kèm IsClerk (văn thư của pháp nhân), IsDrafter, CanViewContent (xem nội dung, tệp).
--   Người soạn: luôn thấy văn bản của mình.
--   Người duyệt: thấy khi đã tới lượt mình ở bất kỳ vòng nào (không còn "Chờ tới lượt").
--   Văn thư (outgoing_doc.manage tại pháp nhân): thấy khi văn bản đã duyệt xong (Chờ phát hành, Đã phát hành).
--   Nơi nhận nội bộ: thấy khi đã phát hành.
CREATE OR ALTER FUNCTION [dbo].[fn_EOffice_OutgoingDocument_Access] (@UserId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    WITH [Clerk] AS (
        SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.outgoing_doc.manage') a
    ),
    [Secret] AS (
        SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.confidential_doc.view') a
    ),
    [Visible] AS (
        SELECT d.[Id], d.[LegalEntityId], d.[Confidentiality],
               CAST(CASE WHEN d.[LegalEntityId] IN (SELECT [LegalEntityId] FROM [Clerk]) THEN 1 ELSE 0 END AS BIT) AS [IsClerk],
               CAST(CASE WHEN d.[CreatedByUserId] = @UserId THEN 1 ELSE 0 END AS BIT) AS [IsDrafter]
        FROM [dbo].[EOffice_OutgoingDocuments] d
        WHERE @UserId IS NOT NULL
          AND (d.[CreatedByUserId] = @UserId
               OR EXISTS (SELECT 1 FROM [dbo].[EOffice_OutgoingDocumentApprovers] p
                          WHERE p.[DocumentId] = d.[Id] AND p.[UserId] = @UserId AND p.[Status] <> N'Waiting')
               OR (d.[Status] IN (N'AwaitingIssue', N'Issued') AND d.[LegalEntityId] IN (SELECT [LegalEntityId] FROM [Clerk]))
               OR (d.[Status] = N'Issued' AND EXISTS (SELECT 1 FROM [dbo].[EOffice_OutgoingDocumentRecipients] r
                                                     WHERE r.[DocumentId] = d.[Id] AND r.[UserId] = @UserId)))
    )
    SELECT v.[Id] AS [DocumentId], v.[IsClerk], v.[IsDrafter],
           CAST(CASE WHEN v.[Confidentiality] = N'Normal' OR v.[IsDrafter] = 1
                          OR v.[LegalEntityId] IN (SELECT [LegalEntityId] FROM [Secret]) THEN 1 ELSE 0 END AS BIT) AS [CanViewContent]
    FROM [Visible] v;
GO

-- =========================================================================
-- PHẦN 3: SP ĐỌC
-- =========================================================================
-- Danh sách văn bản đi người dùng thấy được.
-- @Status: Draft | Returned | PendingApproval | AwaitingIssue | Issued | NULL. @Mine = 1: việc chờ tôi — đến lượt tôi duyệt,
-- hoặc dự thảo của tôi đang Dự thảo / Bị trả lại.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_OutgoingDocument_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BookId UNIQUEIDENTIFIER = NULL,
    @Status NVARCHAR(30) = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @Mine BIT = 0,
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
    IF @Status NOT IN (N'Draft', N'Returned', N'PendingApproval', N'AwaitingIssue', N'Issued') SET @Status = NULL;
    IF @SortOrder NOT IN (N'ASC', N'DESC') SET @SortOrder = N'DESC';
    SET @Mine = ISNULL(@Mine, 0);
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 200 SET @PageSize = 200;
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    DECLARE @Rows TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY, [SortAt] DATETIME2 NOT NULL, [CanViewContent] BIT NOT NULL);
    INSERT INTO @Rows ([Id], [SortAt], [CanViewContent])
    SELECT d.[Id], ISNULL(d.[UpdatedAtUtc], d.[CreatedAtUtc]), a.[CanViewContent]
    FROM [dbo].[fn_EOffice_OutgoingDocument_Access](@CurrentUserId) a
    JOIN [dbo].[EOffice_OutgoingDocuments] d ON d.[Id] = a.[DocumentId]
    WHERE (@LegalEntityId IS NULL OR d.[LegalEntityId] = @LegalEntityId)
      AND (@BookId IS NULL OR d.[BookId] = @BookId)
      AND (@Status IS NULL OR d.[Status] = @Status)
      AND (@Mine = 0
           OR (d.[CreatedByUserId] = @CurrentUserId AND d.[Status] IN (N'Draft', N'Returned'))
           OR (d.[Status] = N'PendingApproval' AND EXISTS (
                SELECT 1 FROM [dbo].[EOffice_OutgoingDocumentApprovers] p
                WHERE p.[DocumentId] = d.[Id] AND p.[Status] = N'Pending' AND p.[UserId] = @CurrentUserId)))
      AND (@SearchTerm IS NULL
           OR d.[Summary] LIKE N'%' + @SearchTerm + N'%'
           OR d.[Symbol] LIKE N'%' + @SearchTerm + N'%'
           OR d.[ExternalRecipients] LIKE N'%' + @SearchTerm + N'%');

    SELECT @TotalCount = COUNT(1) FROM @Rows;

    SELECT d.[Id], d.[LegalEntityId], le.[Name] AS [LegalEntityName], d.[BookId], b.[Name] AS [BookName], b.[Kind] AS [BookKind],
           d.[DocumentTypeId], t.[Name] AS [DocumentTypeName], d.[Summary], d.[ExternalRecipients],
           d.[Urgency], d.[Confidentiality], d.[Status], d.[Round], d.[Year], d.[OutgoingNumber], d.[Symbol], d.[IssuedDate],
           x.[CanViewContent],
           d.[CreatedByUserId], cu.[FullName] AS [CreatedByName], d.[CreatedAtUtc], d.[UpdatedAtUtc],
           pa.[UserId] AS [PendingApproverUserId], pu.[FullName] AS [PendingApproverName],
           (SELECT COUNT(*) FROM [dbo].[EOffice_Attachments] f WHERE f.[OwnerType] = N'OutgoingDocument' AND f.[OwnerId] = d.[Id]) AS [AttachmentCount]
    FROM @Rows x
    JOIN [dbo].[EOffice_OutgoingDocuments] d ON d.[Id] = x.[Id]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = d.[LegalEntityId]
    JOIN [dbo].[EOffice_DocumentBooks] b ON b.[Id] = d.[BookId]
    JOIN [dbo].[EOffice_DocumentTypes] t ON t.[Id] = d.[DocumentTypeId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = d.[CreatedByUserId]
    LEFT JOIN [dbo].[EOffice_OutgoingDocumentApprovers] pa ON pa.[DocumentId] = d.[Id] AND pa.[Status] = N'Pending'
    LEFT JOIN [dbo].[Identity_Users] pu ON pu.[Id] = pa.[UserId]
    ORDER BY
        CASE WHEN @SortOrder = N'ASC' THEN x.[SortAt] END ASC,
        CASE WHEN @SortOrder = N'DESC' THEN x.[SortAt] END DESC,
        x.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- Chi tiết: (1) văn bản + cờ thao tác, (2) lịch sử, (3) người duyệt mọi vòng, (4) nơi nhận nội bộ, (5) phiên bản mỗi lần gửi.
-- Không thấy văn bản → mọi tập kết quả rỗng. Nội dung (Content) chỉ trả khi CanViewContent.
-- Cờ (máy chủ kiểm lại khi ghi):
--   CanEdit    : người soạn, văn bản Dự thảo / Bị trả lại (sửa, gửi duyệt, xoá tệp…).
--   CanRecall  : người soạn, đang chờ duyệt và chưa người duyệt nào của vòng này xử lý (VT-O06).
--   CanApprove : đến lượt tôi duyệt.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_OutgoingDocument_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Visible BIT = 0, @CanViewContent BIT = 0, @IsDrafter BIT = 0, @IsClerk BIT = 0;
    SELECT @Visible = 1, @CanViewContent = a.[CanViewContent], @IsDrafter = a.[IsDrafter], @IsClerk = a.[IsClerk]
    FROM [dbo].[fn_EOffice_OutgoingDocument_Access](@CurrentUserId) a
    WHERE a.[DocumentId] = @Id;

    SELECT d.[Id], d.[LegalEntityId], le.[Name] AS [LegalEntityName], d.[BookId], b.[Name] AS [BookName], b.[Kind] AS [BookKind],
           d.[DocumentTypeId], t.[Name] AS [DocumentTypeName], d.[Summary],
           CASE WHEN @CanViewContent = 1 THEN d.[Content] END AS [Content],
           d.[ExternalRecipients], d.[SignerUserId], su.[FullName] AS [SignerName],
           d.[Urgency], d.[Confidentiality], d.[Status], d.[Round], d.[NoApproverConfirmed],
           d.[Year], d.[OutgoingNumber], d.[Symbol], d.[IssuedDate], d.[IssuedAtUtc],
           @CanViewContent AS [CanViewContent], @IsClerk AS [IsClerk],
           CAST(CASE WHEN @IsDrafter = 1 AND d.[Status] IN (N'Draft', N'Returned') THEN 1 ELSE 0 END AS BIT) AS [CanEdit],
           CAST(CASE WHEN @IsDrafter = 1 AND d.[Status] = N'PendingApproval'
                          AND NOT EXISTS (SELECT 1 FROM [dbo].[EOffice_OutgoingDocumentApprovers] p
                                          WHERE p.[DocumentId] = d.[Id] AND p.[Round] = d.[Round] AND p.[Status] IN (N'Approved', N'Returned'))
                     THEN 1 ELSE 0 END AS BIT) AS [CanRecall],
           CAST(CASE WHEN d.[Status] = N'PendingApproval'
                          AND EXISTS (SELECT 1 FROM [dbo].[EOffice_OutgoingDocumentApprovers] p
                                      WHERE p.[DocumentId] = d.[Id] AND p.[Status] = N'Pending' AND p.[UserId] = @CurrentUserId)
                     THEN 1 ELSE 0 END AS BIT) AS [CanApprove],
           d.[CreatedByUserId], cu.[FullName] AS [CreatedByName], d.[CreatedAtUtc], d.[UpdatedAtUtc], d.[RowVersion]
    FROM [dbo].[EOffice_OutgoingDocuments] d
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = d.[LegalEntityId]
    JOIN [dbo].[EOffice_DocumentBooks] b ON b.[Id] = d.[BookId]
    JOIN [dbo].[EOffice_DocumentTypes] t ON t.[Id] = d.[DocumentTypeId]
    LEFT JOIN [dbo].[Identity_Users] su ON su.[Id] = d.[SignerUserId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = d.[CreatedByUserId]
    WHERE d.[Id] = @Id AND @Visible = 1;

    SELECT l.[Id], l.[Action], l.[ActorUserId], u.[FullName] AS [ActorName], l.[Round], l.[Note], l.[CreatedAtUtc]
    FROM [dbo].[EOffice_OutgoingDocumentLogs] l
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = l.[ActorUserId]
    WHERE l.[DocumentId] = @Id AND @Visible = 1
    ORDER BY l.[CreatedAtUtc] DESC, l.[Id];

    SELECT p.[Id], p.[Round], p.[StepOrder], p.[UserId], u.[FullName], up.[EmployeeCode], p.[Status], p.[ActedAtUtc], p.[Comment]
    FROM [dbo].[EOffice_OutgoingDocumentApprovers] p
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = p.[UserId]
    OUTER APPLY (SELECT TOP 1 x.[EmployeeCode] FROM [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) x WHERE x.[UserId] = p.[UserId]) up
    WHERE p.[DocumentId] = @Id AND @Visible = 1
    ORDER BY p.[Round] DESC, p.[StepOrder];

    SELECT r.[UserId], u.[FullName], up.[EmployeeCode]
    FROM [dbo].[EOffice_OutgoingDocumentRecipients] r
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = r.[UserId]
    OUTER APPLY (SELECT TOP 1 x.[EmployeeCode] FROM [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) x WHERE x.[UserId] = r.[UserId]) up
    WHERE r.[DocumentId] = @Id AND @Visible = 1
    ORDER BY u.[FullName], r.[UserId];

    SELECT v.[Round], v.[SubmittedByUserId], u.[FullName] AS [SubmittedByName], v.[CreatedAtUtc],
           CASE WHEN @CanViewContent = 1 THEN v.[SnapshotJson] END AS [SnapshotJson]
    FROM [dbo].[EOffice_OutgoingDocumentVersions] v
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = v.[SubmittedByUserId]
    WHERE v.[DocumentId] = @Id AND @Visible = 1
    ORDER BY v.[Round] DESC;
END;
GO

-- Quyền với một văn bản (tệp đính kèm, thao tác): không thấy → không có dòng nào.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_OutgoingDocument_GetAccess]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT a.[DocumentId], a.[IsClerk], a.[IsDrafter], a.[CanViewContent]
    FROM [dbo].[fn_EOffice_OutgoingDocument_Access](@CurrentUserId) a
    WHERE a.[DocumentId] = @Id;
END;
GO

-- Tìm người cho form dự thảo tại một pháp nhân. Người gọi phải có outgoing_doc.create hoặc .edit tại pháp nhân đó.
-- @Role: Approver — có eoffice.outgoing_doc.approve; Recipient — có eoffice.outgoing_doc.view (mới mở được văn bản khi phát hành);
--        Signer — mọi tài khoản đang hoạt động có eoffice.outgoing_doc.view hoặc .approve.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_OutgoingDocument_People_Search]
    @LegalEntityId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @Role NVARCHAR(20) = N'Approver',
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    IF @Role NOT IN (N'Approver', N'Recipient', N'Signer') SET @Role = N'Approver';
    IF @CurrentUserId IS NULL OR @LegalEntityId IS NULL
       OR NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.outgoing_doc.create') a WHERE a.[LegalEntityId] = @LegalEntityId
                      UNION ALL
                      SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.outgoing_doc.edit') a WHERE a.[LegalEntityId] = @LegalEntityId)
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [UserId];
        RETURN;
    END;

    SELECT TOP 30 u.[Id] AS [UserId], u.[FullName], up.[EmployeeCode], up.[OrgUnitName], up.[JobTitle]
    FROM [dbo].[Identity_Users] u
    LEFT JOIN [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up ON up.[UserId] = u.[Id]
    WHERE u.[IsActive] = 1
      AND (@SearchTerm IS NULL OR u.[FullName] LIKE N'%' + @SearchTerm + N'%' OR up.[EmployeeCode] LIKE @SearchTerm + N'%')
      AND (
           (@Role = N'Approver' AND EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](u.[Id], N'eoffice.outgoing_doc.approve') p WHERE p.[LegalEntityId] = @LegalEntityId))
        OR (@Role = N'Recipient' AND EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](u.[Id], N'eoffice.outgoing_doc.view') p WHERE p.[LegalEntityId] = @LegalEntityId))
        OR (@Role = N'Signer' AND (EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](u.[Id], N'eoffice.outgoing_doc.view') p WHERE p.[LegalEntityId] = @LegalEntityId)
                                OR EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](u.[Id], N'eoffice.outgoing_doc.approve') p WHERE p.[LegalEntityId] = @LegalEntityId)))
      )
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
        (N'NTF-EO-VBDI-01', N'EOFFICE', N'Văn bản đi: đến lượt duyệt', N'Info', 0, N'InApp',
            N'Dự thảo chờ bạn duyệt: {{documentText}}', N'{{actorName}} gửi duyệt{{roundText}}', N'/eoffice/outgoing?doc={{documentId}}'),
        (N'NTF-EO-VBDI-02', N'EOFFICE', N'Văn bản đi: dự thảo bị trả lại', N'Warning', 0, N'InApp',
            N'{{actorName}} trả lại dự thảo: {{documentText}}', N'Ý kiến: {{note}}', N'/eoffice/outgoing?doc={{documentId}}'),
        (N'NTF-EO-VBDI-03', N'EOFFICE', N'Văn bản đi: đã duyệt xong', N'Info', 0, N'InApp',
            N'Dự thảo đã duyệt xong: {{documentText}}', N'Chờ văn thư cấp số và phát hành.', N'/eoffice/outgoing?doc={{documentId}}')
    ) AS src ([Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate])
    ON target.[Code] = src.[Code]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate],
                [EscalateAfterMinutes], [IsActive], [CreatedAtUtc])
        VALUES (NEWID(), src.[Code], src.[Module], src.[Name], src.[Severity], src.[IsMandatory], src.[DefaultChannels], src.[TitleTemplate],
                src.[BodyTemplate], src.[DeepLinkTemplate], NULL, 1, SYSUTCDATETIME());
END;
GO

PRINT '--- Migration 20261213_0213 done ---';
GO
