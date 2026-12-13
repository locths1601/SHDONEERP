-- =========================================================================
-- MIGRATION: 20261213_0211_EOfficeIncomingDocuments.sql
-- Module: EOFFICE — Văn thư: vào sổ văn bản đến (ticket EO-03)
-- Thiết kế: docs/business/06.E_OFFICE/SPEC – Văn thư.md (v0.2, PO duyệt 13/12/2026), VT-I01, VT-I02, VT-I06, VT-S01, VT-S02.
-- Mô tả:
--   1. Bộ đếm số theo sổ và năm (số đến tăng liên tục, đánh lại từ 1 mỗi năm).
--   2. Văn bản đến + lịch sử thao tác. Chỉ mục duy nhất (sổ, năm, số đến) chặn cấp trùng số.
--      SymbolKey / AuthorityKey: dạng viết hoa, bỏ khoảng trắng để cảnh báo trùng (VT-I02).
--   3. Hàm fn_EOffice_IncomingDocument_Access: ai thấy văn bản nào, có xem được nội dung tệp không.
--      EO-03: văn thư của pháp nhân (incoming_doc.create hoặc .edit) và người vào sổ. EO-04 bổ sung người phân công,
--      chủ trì, phối hợp bằng CREATE OR ALTER hàm này.
--      Độ mật khác "Thường": cần thêm eoffice.confidential_doc.view tại pháp nhân mới xem được tệp (VT-S02).
--   4. SP đọc: danh sách, chi tiết + lịch sử, tìm trùng, quyền xem một văn bản.
-- Safety: Idempotent (IF OBJECT_ID / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261213_0211: EOffice incoming documents ---';
GO

-- =========================================================================
-- PHẦN 1: BẢNG
-- =========================================================================
IF OBJECT_ID(N'[dbo].[EOffice_DocumentBookCounters]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_DocumentBookCounters] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_DocumentBookCounters_Id] DEFAULT NEWSEQUENTIALID(),
        [BookId] UNIQUEIDENTIFIER NOT NULL,
        [Year] INT NOT NULL,
        [LastNumber] INT NOT NULL CONSTRAINT [DF_EOffice_DocumentBookCounters_LastNumber] DEFAULT (0),
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_DocumentBookCounters_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_DocumentBookCounters] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_DocumentBookCounters_Book] FOREIGN KEY ([BookId]) REFERENCES [dbo].[EOffice_DocumentBooks] ([Id]),
        CONSTRAINT [CK_EOffice_DocumentBookCounters_Number] CHECK ([LastNumber] >= 0)
    );
    CREATE UNIQUE INDEX [UX_EOffice_DocumentBookCounters_BookYear] ON [dbo].[EOffice_DocumentBookCounters] ([BookId], [Year]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_IncomingDocuments]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_IncomingDocuments] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_IncomingDocuments_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [BookId] UNIQUEIDENTIFIER NOT NULL,
        [Year] INT NOT NULL,
        [IncomingNumber] INT NOT NULL,
        [ReceivedDate] DATE NOT NULL,
        [DocumentTypeId] UNIQUEIDENTIFIER NOT NULL,
        [Symbol] NVARCHAR(50) NOT NULL,
        [SymbolKey] NVARCHAR(50) NOT NULL,
        [Summary] NVARCHAR(1000) NOT NULL,
        [IssuingAuthority] NVARCHAR(250) NOT NULL,
        [AuthorityKey] NVARCHAR(250) NOT NULL,
        [SignerName] NVARCHAR(100) NULL,
        [SignedDate] DATE NOT NULL,
        [DueDate] DATE NULL,
        [Urgency] NVARCHAR(20) NOT NULL CONSTRAINT [DF_EOffice_IncomingDocuments_Urgency] DEFAULT (N'Normal'),
        [Confidentiality] NVARCHAR(20) NOT NULL CONSTRAINT [DF_EOffice_IncomingDocuments_Confidentiality] DEFAULT (N'Normal'),
        [Status] NVARCHAR(30) NOT NULL CONSTRAINT [DF_EOffice_IncomingDocuments_Status] DEFAULT (N'AwaitingAssignment'),
        [CreatedByUserId] UNIQUEIDENTIFIER NOT NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_IncomingDocuments_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_IncomingDocuments] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_IncomingDocuments_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_EOffice_IncomingDocuments_Book] FOREIGN KEY ([BookId]) REFERENCES [dbo].[EOffice_DocumentBooks] ([Id]),
        CONSTRAINT [FK_EOffice_IncomingDocuments_Type] FOREIGN KEY ([DocumentTypeId]) REFERENCES [dbo].[EOffice_DocumentTypes] ([Id]),
        CONSTRAINT [CK_EOffice_IncomingDocuments_Number] CHECK ([IncomingNumber] >= 1),
        CONSTRAINT [CK_EOffice_IncomingDocuments_Year] CHECK ([Year] = YEAR([ReceivedDate])),
        CONSTRAINT [CK_EOffice_IncomingDocuments_Urgency] CHECK ([Urgency] IN (N'Normal', N'Urgent', N'VeryUrgent', N'Flash')),
        CONSTRAINT [CK_EOffice_IncomingDocuments_Confidentiality] CHECK ([Confidentiality] IN (N'Normal', N'Confidential', N'Secret', N'TopSecret')),
        CONSTRAINT [CK_EOffice_IncomingDocuments_Status] CHECK ([Status] IN (N'AwaitingAssignment', N'InProgress', N'Completed'))
    );
    CREATE UNIQUE INDEX [UX_EOffice_IncomingDocuments_Number] ON [dbo].[EOffice_IncomingDocuments] ([BookId], [Year], [IncomingNumber]);
    CREATE INDEX [IX_EOffice_IncomingDocuments_Duplicate] ON [dbo].[EOffice_IncomingDocuments] ([LegalEntityId], [Year], [SymbolKey]) INCLUDE ([AuthorityKey]);
    CREATE INDEX [IX_EOffice_IncomingDocuments_Received] ON [dbo].[EOffice_IncomingDocuments] ([LegalEntityId], [ReceivedDate] DESC);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_IncomingDocumentLogs]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_IncomingDocumentLogs] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_IncomingDocumentLogs_Id] DEFAULT NEWSEQUENTIALID(),
        [DocumentId] UNIQUEIDENTIFIER NOT NULL,
        [Action] NVARCHAR(30) NOT NULL,
        [ActorUserId] UNIQUEIDENTIFIER NOT NULL,
        [Note] NVARCHAR(1000) NULL,
        [ChangesJson] NVARCHAR(MAX) NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_IncomingDocumentLogs_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_IncomingDocumentLogs] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_IncomingDocumentLogs_Document] FOREIGN KEY ([DocumentId]) REFERENCES [dbo].[EOffice_IncomingDocuments] ([Id])
    );
    CREATE INDEX [IX_EOffice_IncomingDocumentLogs_Document] ON [dbo].[EOffice_IncomingDocumentLogs] ([DocumentId], [CreatedAtUtc]);
END;
GO

-- =========================================================================
-- PHẦN 2: AI THẤY VĂN BẢN NÀO (VT-S01, VT-S02)
-- =========================================================================
-- Mỗi dòng: một văn bản người dùng thấy được trong sổ, kèm CanViewContent (xem tệp) và IsClerk (văn thư của pháp nhân).
CREATE OR ALTER FUNCTION [dbo].[fn_EOffice_IncomingDocument_Access] (@UserId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    WITH [Clerk] AS (
        SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.incoming_doc.create') a
        UNION
        SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.incoming_doc.edit') a
    ),
    [Secret] AS (
        SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@UserId, N'eoffice.confidential_doc.view') a
    ),
    [Visible] AS (
        SELECT d.[Id], d.[LegalEntityId], d.[Confidentiality],
               CAST(CASE WHEN d.[LegalEntityId] IN (SELECT [LegalEntityId] FROM [Clerk]) THEN 1 ELSE 0 END AS BIT) AS [IsClerk]
        FROM [dbo].[EOffice_IncomingDocuments] d
        WHERE @UserId IS NOT NULL
          AND (d.[LegalEntityId] IN (SELECT [LegalEntityId] FROM [Clerk]) OR d.[CreatedByUserId] = @UserId)
    )
    SELECT v.[Id] AS [DocumentId], v.[IsClerk],
           CAST(CASE WHEN v.[Confidentiality] = N'Normal' OR v.[LegalEntityId] IN (SELECT [LegalEntityId] FROM [Secret]) THEN 1 ELSE 0 END AS BIT) AS [CanViewContent]
    FROM [Visible] v;
GO

-- =========================================================================
-- PHẦN 3: SP ĐỌC
-- =========================================================================
-- Danh sách văn bản đến người dùng thấy được. @Status: AwaitingAssignment | InProgress | Completed | Overdue | NULL.
-- Overdue = chưa hoàn thành và hạn xử lý trước hôm nay (giờ Việt Nam).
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
           (SELECT COUNT(*) FROM [dbo].[EOffice_Attachments] f WHERE f.[OwnerType] = N'IncomingDocument' AND f.[OwnerId] = d.[Id]) AS [AttachmentCount]
    FROM @Rows x
    JOIN [dbo].[EOffice_IncomingDocuments] d ON d.[Id] = x.[Id]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = d.[LegalEntityId]
    JOIN [dbo].[EOffice_DocumentBooks] b ON b.[Id] = d.[BookId]
    JOIN [dbo].[EOffice_DocumentTypes] t ON t.[Id] = d.[DocumentTypeId]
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

-- Chi tiết + lịch sử. Không thấy văn bản → không có dòng nào (cả hai tập kết quả rỗng).
-- CanEdit: có eoffice.incoming_doc.edit tại pháp nhân của văn bản.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_IncomingDocument_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);
    DECLARE @Visible BIT = 0, @CanViewContent BIT = 0;
    SELECT @Visible = 1, @CanViewContent = a.[CanViewContent]
    FROM [dbo].[fn_EOffice_IncomingDocument_Access](@CurrentUserId) a
    WHERE a.[DocumentId] = @Id;

    SELECT d.[Id], d.[LegalEntityId], le.[Name] AS [LegalEntityName], d.[BookId], b.[Name] AS [BookName],
           d.[Year], d.[IncomingNumber], d.[ReceivedDate], d.[DocumentTypeId], t.[Name] AS [DocumentTypeName],
           d.[Symbol], d.[Summary], d.[IssuingAuthority], d.[SignerName], d.[SignedDate], d.[DueDate], d.[Urgency], d.[Confidentiality], d.[Status],
           CAST(CASE WHEN d.[Status] <> N'Completed' AND d.[DueDate] < @Today THEN 1 ELSE 0 END AS BIT) AS [IsOverdue],
           @CanViewContent AS [CanViewContent],
           CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.incoming_doc.edit') e
                                  WHERE e.[LegalEntityId] = d.[LegalEntityId]) THEN 1 ELSE 0 END AS BIT) AS [CanEdit],
           d.[CreatedByUserId], cu.[FullName] AS [CreatedByName], d.[CreatedAtUtc], d.[UpdatedAtUtc], d.[RowVersion]
    FROM [dbo].[EOffice_IncomingDocuments] d
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = d.[LegalEntityId]
    JOIN [dbo].[EOffice_DocumentBooks] b ON b.[Id] = d.[BookId]
    JOIN [dbo].[EOffice_DocumentTypes] t ON t.[Id] = d.[DocumentTypeId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = d.[CreatedByUserId]
    WHERE d.[Id] = @Id AND @Visible = 1;

    SELECT l.[Id], l.[Action], l.[ActorUserId], u.[FullName] AS [ActorName], l.[Note], l.[ChangesJson], l.[CreatedAtUtc]
    FROM [dbo].[EOffice_IncomingDocumentLogs] l
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = l.[ActorUserId]
    WHERE l.[DocumentId] = @Id AND @Visible = 1
    ORDER BY l.[CreatedAtUtc] DESC, l.[Id];
END;
GO

-- Văn bản đã vào sổ cùng pháp nhân, cùng năm, cùng số ký hiệu và cơ quan ban hành (VT-I02). Chỉ văn thư của pháp nhân gọi.
-- @ExcludeId: bỏ chính văn bản đang sửa.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_IncomingDocument_FindDuplicates]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER,
    @Year INT,
    @SymbolKey NVARCHAR(50),
    @AuthorityKey NVARCHAR(250),
    @ExcludeId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (
        SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.incoming_doc.create') a WHERE a.[LegalEntityId] = @LegalEntityId
        UNION ALL
        SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.incoming_doc.edit') a WHERE a.[LegalEntityId] = @LegalEntityId)
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;

    SELECT TOP 20 d.[Id], d.[BookId], b.[Name] AS [BookName], d.[Year], d.[IncomingNumber], d.[ReceivedDate], d.[Symbol], d.[IssuingAuthority],
           d.[Summary], d.[Status]
    FROM [dbo].[EOffice_IncomingDocuments] d
    JOIN [dbo].[EOffice_DocumentBooks] b ON b.[Id] = d.[BookId]
    WHERE d.[LegalEntityId] = @LegalEntityId AND d.[Year] = @Year AND d.[SymbolKey] = @SymbolKey AND d.[AuthorityKey] = @AuthorityKey
      AND (@ExcludeId IS NULL OR d.[Id] <> @ExcludeId)
    ORDER BY d.[ReceivedDate] DESC, d.[IncomingNumber] DESC;
END;
GO

-- Quyền với một văn bản (dùng cho tệp đính kèm): không thấy → không có dòng nào.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_IncomingDocument_GetAccess]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT a.[DocumentId], a.[IsClerk], a.[CanViewContent]
    FROM [dbo].[fn_EOffice_IncomingDocument_Access](@CurrentUserId) a
    WHERE a.[DocumentId] = @Id;
END;
GO

PRINT '--- Migration 20261213_0211 done ---';
GO
