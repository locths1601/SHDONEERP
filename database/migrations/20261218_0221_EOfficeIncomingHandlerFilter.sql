-- =========================================================================
-- MIGRATION: 20261218_0221_EOfficeIncomingHandlerFilter.sql
-- Module: EOFFICE — Văn thư: lọc văn bản đến theo người xử lý và cơ quan ban hành (VT-L01, Must)
-- Thiết kế: docs/business/06.E_OFFICE/SPEC – Văn thư.md, VT-L01, VT-S01.
-- Mô tả:
--   1. sp_EOffice_IncomingDocument_GetPaged (thay bản 0212) và sp_EOffice_IncomingDocument_StatusCounts (thay bản 0215): thêm
--      @HandlerUserId, @IssuingAuthority. Phần còn lại giữ nguyên.
--      "Người xử lý" = chủ trì hoặc phối hợp của lượt đang xử lý, hoặc của lượt đã hoàn thành văn bản. Người đã giao tiếp,
--      chuyển lại hoặc bị đổi ra không tính.
--      @IssuingAuthority khớp một phần tên, không phân biệt hoa/thường; % và _ là chữ thường (CHARINDEX).
--   2. sp_EOffice_IncomingDocument_Handler_GetList: người xử lý của các văn bản người dùng thấy được (danh sách cho ô lọc).
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL. Bộ lọc chỉ thu hẹp tập văn bản của
--   fn_EOffice_IncomingDocument_Access, không mở rộng phạm vi xem.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

PRINT '--- Migration 20261218_0221: EOffice incoming handler filter ---';
GO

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
    @HandlerUserId UNIQUEIDENTIFIER = NULL,
    @IssuingAuthority NVARCHAR(200) = NULL,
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
    SET @IssuingAuthority = NULLIF(LTRIM(RTRIM(@IssuingAuthority)), N'');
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
      AND (@IssuingAuthority IS NULL OR CHARINDEX(@IssuingAuthority, d.[IssuingAuthority]) > 0)
      AND (@HandlerUserId IS NULL OR EXISTS (
            SELECT 1 FROM [dbo].[EOffice_IncomingDocumentAssignments] h
            WHERE h.[DocumentId] = d.[Id] AND h.[Status] IN (N'Active', N'Completed')
              AND (h.[LeadUserId] = @HandlerUserId
                   OR EXISTS (SELECT 1 FROM [dbo].[EOffice_IncomingDocumentCoordinators] hc
                              WHERE hc.[AssignmentId] = h.[Id] AND hc.[UserId] = @HandlerUserId))))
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

-- Ô đếm văn bản đến theo trạng thái, cùng bộ lọc danh sách (trừ trạng thái). Quá hạn đếm riêng.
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
    @Mine BIT = 0,
    @HandlerUserId UNIQUEIDENTIFIER = NULL,
    @IssuingAuthority NVARCHAR(200) = NULL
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
    SET @IssuingAuthority = NULLIF(LTRIM(RTRIM(@IssuingAuthority)), N'');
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
      AND (@IssuingAuthority IS NULL OR CHARINDEX(@IssuingAuthority, d.[IssuingAuthority]) > 0)
      AND (@HandlerUserId IS NULL OR EXISTS (
            SELECT 1 FROM [dbo].[EOffice_IncomingDocumentAssignments] h
            WHERE h.[DocumentId] = d.[Id] AND h.[Status] IN (N'Active', N'Completed')
              AND (h.[LeadUserId] = @HandlerUserId
                   OR EXISTS (SELECT 1 FROM [dbo].[EOffice_IncomingDocumentCoordinators] hc
                              WHERE hc.[AssignmentId] = h.[Id] AND hc.[UserId] = @HandlerUserId))))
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

-- Người xử lý (chủ trì, phối hợp của lượt đang xử lý hoặc lượt đã hoàn thành) trong các văn bản người dùng thấy được.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_IncomingDocument_Handler_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @People TABLE ([UserId] UNIQUEIDENTIFIER PRIMARY KEY);
    WITH [Turn] AS (
        SELECT s.[Id], s.[LeadUserId]
        FROM [dbo].[fn_EOffice_IncomingDocument_Access](@CurrentUserId) a
        JOIN [dbo].[EOffice_IncomingDocumentAssignments] s ON s.[DocumentId] = a.[DocumentId]
        WHERE s.[Status] IN (N'Active', N'Completed')
    )
    INSERT INTO @People ([UserId])
    SELECT t.[LeadUserId] FROM [Turn] t
    UNION
    SELECT c.[UserId] FROM [dbo].[EOffice_IncomingDocumentCoordinators] c JOIN [Turn] t ON t.[Id] = c.[AssignmentId];

    SELECT u.[Id] AS [UserId], u.[FullName], up.[EmployeeCode], up.[OrgUnitName], up.[JobTitle]
    FROM @People p
    JOIN [dbo].[Identity_Users] u ON u.[Id] = p.[UserId]
    LEFT JOIN [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up ON up.[UserId] = u.[Id]
    ORDER BY u.[FullName], u.[Id];
END;
GO

PRINT '--- Migration 20261218_0221 done ---';
GO
