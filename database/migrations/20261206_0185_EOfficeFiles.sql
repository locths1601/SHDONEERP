-- =========================================================================
-- MIGRATION: 20261206_0185_EOfficeFiles.sql
-- Module: EOFFICE — Văn phòng số (ticket EO-M1, nền tảng tệp và xem trực tiếp)
-- Thiết kế: docs/business/06.E_OFFICE/SPEC – Bảng tin.md (BT-F02, BT-V01..V05, §5)
-- Mô tả:
--   1. EOffice_UploadSessions: phiên tải tệp theo từng phần (phần tệp nằm trong kho tạm trên đĩa).
--   2. EOffice_Attachments: tệp đính kèm dùng chung (bản gốc / bản xem / ảnh bìa là Doc_Documents loại EOfficeAttachment).
--   3. SP sp_EOffice_UploadSession_GetById, sp_EOffice_Attachment_GetById, sp_EOffice_Attachment_GetByOwner.
--      Quyền xem tệp theo chủ (bài đăng, văn bản…) kiểm ở service của lane; SP chỉ đọc.
-- Safety: Idempotent (IF OBJECT_ID / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261206_0185: EOffice files ---';
GO

IF OBJECT_ID(N'[dbo].[EOffice_UploadSessions]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_UploadSessions] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_UploadSessions_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [OwnerType] NVARCHAR(40) NOT NULL,
        [UserId] UNIQUEIDENTIFIER NOT NULL,
        [FileName] NVARCHAR(255) NOT NULL,
        [Extension] NVARCHAR(10) NOT NULL,
        [ContentType] NVARCHAR(150) NOT NULL,
        [Kind] NVARCHAR(20) NOT NULL,
        [TotalBytes] BIGINT NOT NULL,
        [ChunkSizeBytes] INT NOT NULL,
        [TotalChunks] INT NOT NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_EOffice_UploadSessions_Status] DEFAULT (N'Open'),
        [AttachmentId] UNIQUEIDENTIFIER NULL,
        [ExpiresAtUtc] DATETIME2 NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_UploadSessions_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_UploadSessions] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_UploadSessions_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [CK_EOffice_UploadSessions_Sizes] CHECK ([TotalBytes] > 0 AND [ChunkSizeBytes] > 0 AND [TotalChunks] > 0),
        CONSTRAINT [CK_EOffice_UploadSessions_Status] CHECK ([Status] IN (N'Open', N'Completed', N'Cancelled'))
    );
    CREATE INDEX [IX_EOffice_UploadSessions_UserId] ON [dbo].[EOffice_UploadSessions] ([UserId], [Status]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_Attachments]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_Attachments] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_Attachments_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [OwnerType] NVARCHAR(40) NOT NULL,
        [OwnerId] UNIQUEIDENTIFIER NULL,
        [DocumentId] UNIQUEIDENTIFIER NOT NULL,
        [FileName] NVARCHAR(255) NOT NULL,
        [Extension] NVARCHAR(10) NOT NULL,
        [ContentType] NVARCHAR(150) NOT NULL,
        [Kind] NVARCHAR(20) NOT NULL,
        [SizeBytes] BIGINT NOT NULL,
        [PreviewStatus] NVARCHAR(20) NOT NULL,
        [PreviewDocumentId] UNIQUEIDENTIFIER NULL,
        [PreviewContentType] NVARCHAR(150) NULL,
        [PosterDocumentId] UNIQUEIDENTIFIER NULL,
        [PreviewError] NVARCHAR(500) NULL,
        [PreviewAttempts] INT NOT NULL CONSTRAINT [DF_EOffice_Attachments_PreviewAttempts] DEFAULT (0),
        [SortOrder] INT NOT NULL CONSTRAINT [DF_EOffice_Attachments_SortOrder] DEFAULT (0),
        [UploadedByUserId] UNIQUEIDENTIFIER NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_Attachments_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_Attachments] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_Attachments_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_EOffice_Attachments_Document] FOREIGN KEY ([DocumentId]) REFERENCES [dbo].[Doc_Documents] ([Id]),
        CONSTRAINT [CK_EOffice_Attachments_Kind] CHECK ([Kind] IN (N'Image', N'Video', N'Pdf', N'Office', N'Other')),
        CONSTRAINT [CK_EOffice_Attachments_PreviewStatus] CHECK ([PreviewStatus] IN (N'Ready', N'Pending', N'Processing', N'Failed', N'NotApplicable'))
    );
    CREATE INDEX [IX_EOffice_Attachments_Owner] ON [dbo].[EOffice_Attachments] ([OwnerType], [OwnerId]) INCLUDE ([SortOrder]);
    CREATE INDEX [IX_EOffice_Attachments_PreviewStatus] ON [dbo].[EOffice_Attachments] ([PreviewStatus]);
END;
GO

-- Phiên tải của chính người gọi; người khác (kể cả quản trị) không thấy.
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_UploadSession_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL RETURN;

    SELECT s.[Id], s.[UserId], s.[OwnerType], s.[FileName], s.[Kind], s.[TotalBytes], s.[ChunkSizeBytes], s.[TotalChunks],
           s.[Status], s.[AttachmentId], s.[ExpiresAtUtc]
    FROM [dbo].[EOffice_UploadSessions] s
    WHERE s.[Id] = @Id AND s.[UserId] = @CurrentUserId;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Attachment_GetById]
    @Id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SELECT a.[Id], a.[LegalEntityId], a.[OwnerType], a.[OwnerId], a.[DocumentId], a.[FileName], a.[Extension], a.[ContentType], a.[Kind],
           a.[SizeBytes], a.[PreviewStatus], a.[PreviewDocumentId], a.[PreviewContentType], a.[PosterDocumentId], a.[SortOrder],
           a.[UploadedByUserId], a.[CreatedAtUtc]
    FROM [dbo].[EOffice_Attachments] a
    WHERE a.[Id] = @Id;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Attachment_GetByOwner]
    @OwnerType NVARCHAR(40),
    @OwnerId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SELECT a.[Id], a.[LegalEntityId], a.[OwnerType], a.[OwnerId], a.[DocumentId], a.[FileName], a.[Extension], a.[ContentType], a.[Kind],
           a.[SizeBytes], a.[PreviewStatus], a.[PreviewDocumentId], a.[PreviewContentType], a.[PosterDocumentId], a.[SortOrder],
           a.[UploadedByUserId], a.[CreatedAtUtc]
    FROM [dbo].[EOffice_Attachments] a
    WHERE a.[OwnerType] = @OwnerType AND a.[OwnerId] = @OwnerId
    ORDER BY a.[SortOrder], a.[CreatedAtUtc], a.[Id];
END;
GO

PRINT '--- Migration 20261206_0185 done ---';
GO
