-- =========================================================================
-- MIGRATION: 20261213_0214_EOfficeOutgoingIssue.sql
-- Module: EOFFICE — Văn thư: cấp số và phát hành văn bản đi / nội bộ (ticket EO-06)
-- Thiết kế: docs/business/06.E_OFFICE/SPEC – Văn thư.md, VT-O04, VT-O05; Q11 (ký giấy / hệ thống khác, văn thư tải bản đã ký).
-- Mô tả:
--   Bảng và cột cấp số đã có từ 0213 (Year, OutgoingNumber, Symbol, IssuedDate, IssuedAtUtc, IssuedByUserId, chỉ mục duy nhất
--   (BookId, Year, OutgoingNumber)); bộ đếm số dùng chung EOffice_DocumentBookCounters (0211). Bản đã ký lưu ở tệp đính kèm
--   dùng chung với OwnerType 'OutgoingDocumentSigned' (không cần bảng mới).
--   Migration này thêm:
--   1. sp_EOffice_OutgoingDocument_GetPaged: "Việc chờ tôi" gồm cả văn bản Chờ phát hành với văn thư (outgoing_doc.manage).
--   2. Thông báo NTF-EO-VBDI-04 (đã phát hành → người nhận nội bộ và người soạn).
-- Safety: Idempotent (CREATE OR ALTER / MERGE ... WHEN NOT MATCHED), không NOLOCK, không dynamic SQL.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

PRINT '--- Migration 20261213_0214: EOffice outgoing issue ---';
GO

-- Danh sách văn bản đi (thay bản 0213): "Việc chờ tôi" = dự thảo của tôi chưa gửi / bị trả lại, đến lượt tôi duyệt,
-- hoặc (EO-06) tôi là văn thư và văn bản chờ phát hành.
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

IF OBJECT_ID(N'[dbo].[Ntf_EventDefinitions]', N'U') IS NOT NULL
BEGIN
    MERGE [dbo].[Ntf_EventDefinitions] AS target
    USING (VALUES
        (N'NTF-EO-VBDI-04', N'EOFFICE', N'Văn bản đi: đã phát hành', N'Info', 0, N'InApp',
            N'Văn bản {{symbol}} đã phát hành: {{documentText}}', N'{{actorName}} cấp số và phát hành.', N'/eoffice/outgoing?doc={{documentId}}')
    ) AS src ([Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate])
    ON target.[Code] = src.[Code]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate],
                [EscalateAfterMinutes], [IsActive], [CreatedAtUtc])
        VALUES (NEWID(), src.[Code], src.[Module], src.[Name], src.[Severity], src.[IsMandatory], src.[DefaultChannels], src.[TitleTemplate],
                src.[BodyTemplate], src.[DeepLinkTemplate], NULL, 1, SYSUTCDATETIME());
END;
GO

PRINT '--- Migration 20261213_0214 done ---';
