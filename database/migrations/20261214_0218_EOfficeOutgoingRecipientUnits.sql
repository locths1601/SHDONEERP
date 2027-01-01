-- =========================================================================
-- MIGRATION: 20261214_0218_EOfficeOutgoingRecipientUnits.sql
-- Module: EOFFICE — Văn thư: phòng ban làm nơi nhận nội bộ của văn bản đi (PO 14/12/2026)
-- Mô tả:
--   1. EOffice_OutgoingDocumentRecipientUnits: phòng ban nơi nhận của dự thảo.
--   2. EOffice_OutgoingDocumentRecipients.SourceOrgUnitId: người được thêm khi phát hành vì thuộc phòng ban nơi nhận
--      (NULL = chọn đích danh). Quyền xem văn bản đã phát hành (fn_EOffice_OutgoingDocument_Access) giữ nguyên: dựa trên bảng người nhận.
--   3. sp_EOffice_OutgoingDocument_RecipientUnitMembers: người đang hoạt động thuộc phòng ban (gồm phòng con) tại ngày phát hành,
--      có eoffice.outgoing_doc.view tại pháp nhân — cùng điều kiện với người nhận chọn đích danh.
--   4. sp_EOffice_OutgoingDocument_OrgUnitOptions: phòng ban đang hoạt động của pháp nhân cho form dự thảo.
--   5. sp_EOffice_OutgoingDocument_GetById: người nhận kèm SourceOrgUnitId, thêm tập phòng ban nơi nhận (cuối cùng).
-- Safety: Idempotent (IF OBJECT_ID / COL_LENGTH / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261214_0218: EOffice outgoing recipient units ---';
GO

IF OBJECT_ID(N'[dbo].[EOffice_OutgoingDocumentRecipientUnits]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_OutgoingDocumentRecipientUnits] (
        [Id]           UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocumentRecipientUnits_Id] DEFAULT NEWSEQUENTIALID(),
        [DocumentId]   UNIQUEIDENTIFIER NOT NULL,
        [OrgUnitId]    UNIQUEIDENTIFIER NOT NULL,
        [CreatedAtUtc] DATETIME2        NOT NULL CONSTRAINT [DF_EOffice_OutgoingDocumentRecipientUnits_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2        NULL,
        [RowVersion]   ROWVERSION       NOT NULL,
        CONSTRAINT [PK_EOffice_OutgoingDocumentRecipientUnits] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_OutgoingDocumentRecipientUnits_Document] FOREIGN KEY ([DocumentId]) REFERENCES [dbo].[EOffice_OutgoingDocuments] ([Id]),
        CONSTRAINT [FK_EOffice_OutgoingDocumentRecipientUnits_OrgUnit] FOREIGN KEY ([OrgUnitId]) REFERENCES [dbo].[Org_Units] ([Id])
    );
    CREATE UNIQUE INDEX [UX_EOffice_OutgoingDocumentRecipientUnits] ON [dbo].[EOffice_OutgoingDocumentRecipientUnits] ([DocumentId], [OrgUnitId]);
END;
GO

IF COL_LENGTH('dbo.EOffice_OutgoingDocumentRecipients', 'SourceOrgUnitId') IS NULL
    ALTER TABLE [dbo].[EOffice_OutgoingDocumentRecipients] ADD [SourceOrgUnitId] UNIQUEIDENTIFIER NULL;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_OutgoingDocument_RecipientUnitMembers]
    @LegalEntityId UNIQUEIDENTIFIER,
    @OrgUnitIds NVARCHAR(MAX),
    @AsOfDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Roots TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @LegalEntityId IS NULL OR @AsOfDate IS NULL OR ISJSON(@OrgUnitIds) <> 1
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [UserId], CAST(NULL AS UNIQUEIDENTIFIER) AS [OrgUnitId];
        RETURN;
    END;
    INSERT INTO @Roots ([Id])
    SELECT DISTINCT x.[Id]
    FROM OPENJSON(@OrgUnitIds) j
    CROSS APPLY (SELECT TRY_CONVERT(UNIQUEIDENTIFIER, j.[value]) AS [Id]) x
    JOIN [dbo].[Org_Units] ou ON ou.[Id] = x.[Id] AND ou.[LegalEntityId] = @LegalEntityId
    WHERE x.[Id] IS NOT NULL;

    -- Cây con của từng phòng ban được chọn; [RootId] = phòng ban nơi nhận mà người đó thuộc về.
    WITH [tree] AS (
        SELECT r.[Id] AS [RootId], r.[Id] AS [Id], 0 AS [Depth] FROM @Roots r
        UNION ALL
        SELECT t.[RootId], c.[Id], t.[Depth] + 1
        FROM [dbo].[Org_Units] c
        JOIN [tree] t ON c.[ParentOrgUnitId] = t.[Id]
        WHERE t.[Depth] < 20
    ),
    [members] AS (
        SELECT up.[UserId], t.[RootId],
               ROW_NUMBER() OVER (PARTITION BY up.[UserId] ORDER BY t.[Depth], t.[RootId]) AS [rn]
        FROM [tree] t
        JOIN [dbo].[fn_Task_UserProfile](@AsOfDate) up ON up.[OrgUnitId] = t.[Id]
        JOIN [dbo].[Identity_Users] u ON u.[Id] = up.[UserId] AND u.[IsActive] = 1
        WHERE EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](up.[UserId], N'eoffice.outgoing_doc.view') a
                      WHERE a.[LegalEntityId] = @LegalEntityId)
    )
    SELECT m.[UserId], m.[RootId] AS [OrgUnitId] FROM [members] m WHERE m.[rn] = 1
    OPTION (MAXRECURSION 2000);
END;
GO

-- Phòng ban chọn làm nơi nhận. Người gọi phải có outgoing_doc.create hoặc .edit tại pháp nhân (như tìm người).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_OutgoingDocument_OrgUnitOptions]
    @LegalEntityId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @LegalEntityId IS NULL
       OR NOT EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.outgoing_doc.create') a WHERE a.[LegalEntityId] = @LegalEntityId
                      UNION ALL
                      SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.outgoing_doc.edit') a WHERE a.[LegalEntityId] = @LegalEntityId)
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id], CAST(NULL AS NVARCHAR(200)) AS [Name];
        RETURN;
    END;
    SELECT ou.[Id], ou.[Name], ou.[Code], ou.[ParentOrgUnitId]
    FROM [dbo].[Org_Units] ou
    WHERE ou.[LegalEntityId] = @LegalEntityId AND ou.[Status] = N'Active'
    ORDER BY ou.[SortOrder], ou.[Name];
END;
GO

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

    SELECT r.[UserId], u.[FullName], up.[EmployeeCode], r.[SourceOrgUnitId]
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

    -- Phòng ban nơi nhận; MemberCount = số người đã nhận qua phòng ban đó (chỉ có sau khi phát hành).
    SELECT ru.[OrgUnitId], ou.[Name],
           (SELECT COUNT(1) FROM [dbo].[EOffice_OutgoingDocumentRecipients] r
            WHERE r.[DocumentId] = ru.[DocumentId] AND r.[SourceOrgUnitId] = ru.[OrgUnitId]) AS [MemberCount]
    FROM [dbo].[EOffice_OutgoingDocumentRecipientUnits] ru
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = ru.[OrgUnitId]
    WHERE ru.[DocumentId] = @Id AND @Visible = 1
    ORDER BY ou.[Name], ru.[OrgUnitId];
END;
GO

PRINT '--- Migration 20261214_0218 done ---';
GO
