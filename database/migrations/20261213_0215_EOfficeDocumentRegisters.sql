-- =========================================================================
-- MIGRATION: 20261213_0215_EOfficeDocumentRegisters.sql
-- Module: EOFFICE — Văn thư: tra cứu, ô đếm theo trạng thái, xuất sổ văn bản (ticket EO-07)
-- Thiết kế: docs/business/06.E_OFFICE/SPEC – Văn thư.md, VT-L01, VT-L02, VT-L04, VT-S01, VT-S02.
-- Mô tả:
--   1. sp_EOffice_OutgoingDocument_GetPaged (thay bản 0214): thêm lọc năm, độ khẩn, loại văn bản, khoảng ngày.
--   2. sp_EOffice_IncomingDocument_StatusCounts / sp_EOffice_OutgoingDocument_StatusCounts: số văn bản theo trạng thái với
--      cùng bộ lọc của danh sách (trừ trạng thái), chỉ đếm văn bản người dùng được thấy (VT-S01: ô đếm không lộ văn bản).
--   3. sp_EOffice_IncomingDocument_Register / sp_EOffice_OutgoingDocument_Register: dữ liệu sổ theo khoảng ngày để xuất Excel
--      (VT-L04). Chỉ văn bản người dùng được thấy; máy chủ kiểm thêm quyền .export tại pháp nhân của sổ.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

PRINT '--- Migration 20261213_0215: EOffice document registers ---';
GO

-- Danh sách văn bản đi (thay bản 0214): thêm bộ lọc năm (năm cấp số), độ khẩn, loại, khoảng ngày.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_OutgoingDocument_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BookId UNIQUEIDENTIFIER = NULL,
    @Status NVARCHAR(30) = NULL,
    @Year INT = NULL,
    @Urgency NVARCHAR(20) = NULL,
    @DocumentTypeId UNIQUEIDENTIFIER = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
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
    IF @Urgency NOT IN (N'Normal', N'Urgent', N'VeryUrgent', N'Flash') SET @Urgency = NULL;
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
      AND (@Year IS NULL OR d.[Year] = @Year)
      AND (@Urgency IS NULL OR d.[Urgency] = @Urgency)
      AND (@DocumentTypeId IS NULL OR d.[DocumentTypeId] = @DocumentTypeId)
      -- Khoảng ngày: ngày ban hành nếu đã phát hành, ngày tạo dự thảo (giờ VN) nếu chưa.
      AND (@FromDate IS NULL OR ISNULL(d.[IssuedDate], CAST(DATEADD(HOUR, 7, d.[CreatedAtUtc]) AS DATE)) >= @FromDate)
      AND (@ToDate IS NULL OR ISNULL(d.[IssuedDate], CAST(DATEADD(HOUR, 7, d.[CreatedAtUtc]) AS DATE)) <= @ToDate)
      AND (@Mine = 0
           OR (d.[CreatedByUserId] = @CurrentUserId AND d.[Status] IN (N'Draft', N'Returned'))
           OR (a.[IsClerk] = 1 AND d.[Status] = N'AwaitingIssue')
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

-- Ô đếm văn bản đến theo trạng thái. Quá hạn đếm riêng (văn bản chưa hoàn thành có hạn trước hôm nay, trùng với trạng thái của nó).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_IncomingDocument_StatusCounts]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BookId UNIQUEIDENTIFIER = NULL,
    @Year INT = NULL,
    @Urgency NVARCHAR(20) = NULL,
    @DocumentTypeId UNIQUEIDENTIFIER = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @Mine BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS NVARCHAR(30)) AS [Status], CAST(0 AS INT) AS [Count];
        RETURN;
    END;
    IF @Urgency NOT IN (N'Normal', N'Urgent', N'VeryUrgent', N'Flash') SET @Urgency = NULL;
    SET @Mine = ISNULL(@Mine, 0);
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    DECLARE @Today DATE = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);

    DECLARE @Rows TABLE ([Status] NVARCHAR(30) NOT NULL, [IsOverdue] BIT NOT NULL);
    INSERT INTO @Rows ([Status], [IsOverdue])
    SELECT d.[Status], CAST(CASE WHEN d.[Status] <> N'Completed' AND d.[DueDate] < @Today THEN 1 ELSE 0 END AS BIT)
    FROM [dbo].[fn_EOffice_IncomingDocument_Access](@CurrentUserId) a
    JOIN [dbo].[EOffice_IncomingDocuments] d ON d.[Id] = a.[DocumentId]
    WHERE (@LegalEntityId IS NULL OR d.[LegalEntityId] = @LegalEntityId)
      AND (@BookId IS NULL OR d.[BookId] = @BookId)
      AND (@Year IS NULL OR d.[Year] = @Year)
      AND (@Urgency IS NULL OR d.[Urgency] = @Urgency)
      AND (@DocumentTypeId IS NULL OR d.[DocumentTypeId] = @DocumentTypeId)
      AND (@FromDate IS NULL OR d.[ReceivedDate] >= @FromDate)
      AND (@ToDate IS NULL OR d.[ReceivedDate] <= @ToDate)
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

    SELECT [Status], COUNT(1) AS [Count] FROM @Rows GROUP BY [Status]
    UNION ALL
    SELECT N'Overdue', COUNT(1) FROM @Rows WHERE [IsOverdue] = 1 HAVING COUNT(1) > 0;
END;
GO

-- Ô đếm văn bản đi theo trạng thái (cùng bộ lọc danh sách, trừ trạng thái).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_OutgoingDocument_StatusCounts]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BookId UNIQUEIDENTIFIER = NULL,
    @Year INT = NULL,
    @Urgency NVARCHAR(20) = NULL,
    @DocumentTypeId UNIQUEIDENTIFIER = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @Mine BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS NVARCHAR(30)) AS [Status], CAST(0 AS INT) AS [Count];
        RETURN;
    END;
    IF @Urgency NOT IN (N'Normal', N'Urgent', N'VeryUrgent', N'Flash') SET @Urgency = NULL;
    SET @Mine = ISNULL(@Mine, 0);
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');

    SELECT d.[Status], COUNT(1) AS [Count]
    FROM [dbo].[fn_EOffice_OutgoingDocument_Access](@CurrentUserId) a
    JOIN [dbo].[EOffice_OutgoingDocuments] d ON d.[Id] = a.[DocumentId]
    WHERE (@LegalEntityId IS NULL OR d.[LegalEntityId] = @LegalEntityId)
      AND (@BookId IS NULL OR d.[BookId] = @BookId)
      AND (@Year IS NULL OR d.[Year] = @Year)
      AND (@Urgency IS NULL OR d.[Urgency] = @Urgency)
      AND (@DocumentTypeId IS NULL OR d.[DocumentTypeId] = @DocumentTypeId)
      -- Khoảng ngày: ngày ban hành nếu đã phát hành, ngày tạo dự thảo (giờ VN) nếu chưa.
      AND (@FromDate IS NULL OR ISNULL(d.[IssuedDate], CAST(DATEADD(HOUR, 7, d.[CreatedAtUtc]) AS DATE)) >= @FromDate)
      AND (@ToDate IS NULL OR ISNULL(d.[IssuedDate], CAST(DATEADD(HOUR, 7, d.[CreatedAtUtc]) AS DATE)) <= @ToDate)
      AND (@Mine = 0
           OR (d.[CreatedByUserId] = @CurrentUserId AND d.[Status] IN (N'Draft', N'Returned'))
           OR (a.[IsClerk] = 1 AND d.[Status] = N'AwaitingIssue')
           OR (d.[Status] = N'PendingApproval' AND EXISTS (
                SELECT 1 FROM [dbo].[EOffice_OutgoingDocumentApprovers] p
                WHERE p.[DocumentId] = d.[Id] AND p.[Status] = N'Pending' AND p.[UserId] = @CurrentUserId)))
      AND (@SearchTerm IS NULL
           OR d.[Summary] LIKE N'%' + @SearchTerm + N'%'
           OR d.[Symbol] LIKE N'%' + @SearchTerm + N'%'
           OR d.[ExternalRecipients] LIKE N'%' + @SearchTerm + N'%')
    GROUP BY d.[Status];
END;
GO

-- Sổ văn bản đến theo khoảng ngày đến (xuất Excel, VT-L04). Thứ tự theo năm, số đến.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_IncomingDocument_Register]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @BookId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @BookId IS NULL OR @FromDate IS NULL OR @ToDate IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;
    DECLARE @Today DATE = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);

    SELECT d.[Id], d.[Year], d.[IncomingNumber], d.[ReceivedDate], d.[Symbol], d.[SignedDate], d.[IssuingAuthority],
           t.[Name] AS [DocumentTypeName], d.[Summary], d.[Urgency], d.[Confidentiality], d.[Status], d.[DueDate],
           CAST(CASE WHEN d.[Status] <> N'Completed' AND d.[DueDate] < @Today THEN 1 ELSE 0 END AS BIT) AS [IsOverdue],
           lu.[FullName] AS [LeadName],
           (SELECT COUNT(*) FROM [dbo].[EOffice_Attachments] f WHERE f.[OwnerType] = N'IncomingDocument' AND f.[OwnerId] = d.[Id]) AS [AttachmentCount]
    FROM [dbo].[fn_EOffice_IncomingDocument_Access](@CurrentUserId) a
    JOIN [dbo].[EOffice_IncomingDocuments] d ON d.[Id] = a.[DocumentId]
    JOIN [dbo].[EOffice_DocumentTypes] t ON t.[Id] = d.[DocumentTypeId]
    LEFT JOIN [dbo].[EOffice_IncomingDocumentAssignments] act ON act.[DocumentId] = d.[Id] AND act.[Status] = N'Active'
    LEFT JOIN [dbo].[Identity_Users] lu ON lu.[Id] = act.[LeadUserId]
    WHERE d.[BookId] = @BookId AND d.[ReceivedDate] >= @FromDate AND d.[ReceivedDate] <= @ToDate
    ORDER BY d.[Year], d.[IncomingNumber], d.[Id];
END;
GO

-- Sổ văn bản đi / nội bộ theo khoảng ngày ban hành (chỉ văn bản đã phát hành). Thứ tự theo năm, số.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_OutgoingDocument_Register]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @BookId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @BookId IS NULL OR @FromDate IS NULL OR @ToDate IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;

    SELECT d.[Id], d.[Year], d.[OutgoingNumber], d.[Symbol], d.[IssuedDate], t.[Name] AS [DocumentTypeName], d.[Summary],
           su.[FullName] AS [SignerName], d.[ExternalRecipients],
           (SELECT COUNT(*) FROM [dbo].[EOffice_OutgoingDocumentRecipients] r WHERE r.[DocumentId] = d.[Id]) AS [InternalRecipientCount],
           d.[Urgency], d.[Confidentiality], cu.[FullName] AS [CreatedByName]
    FROM [dbo].[fn_EOffice_OutgoingDocument_Access](@CurrentUserId) a
    JOIN [dbo].[EOffice_OutgoingDocuments] d ON d.[Id] = a.[DocumentId]
    JOIN [dbo].[EOffice_DocumentTypes] t ON t.[Id] = d.[DocumentTypeId]
    LEFT JOIN [dbo].[Identity_Users] su ON su.[Id] = d.[SignerUserId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = d.[CreatedByUserId]
    WHERE d.[BookId] = @BookId AND d.[Status] = N'Issued' AND d.[IssuedDate] >= @FromDate AND d.[IssuedDate] <= @ToDate
    ORDER BY d.[Year], d.[OutgoingNumber], d.[Id];
END;
GO

PRINT '--- Migration 20261213_0215 done ---';
GO
