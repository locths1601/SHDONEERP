-- =========================================================================
-- MIGRATION: 20261213_0216_EOfficeIncomingDueReminders.sql
-- Module: EOFFICE — Văn thư: nhắc hạn xử lý văn bản đến (ticket EO-08)
-- Thiết kế: docs/business/06.E_OFFICE/SPEC – Văn thư.md, VT-L03.
-- Mô tả:
--   1. EOffice_IncomingDocumentReminders: văn bản đã được nhắc (DocumentId, Kind, DueDate) — duy nhất, chặn nhắc trùng khi nhiều
--      instance cùng chạy; đổi hạn thì hạn mới được nhắc lại.
--   2. Chỉ mục cho job tìm văn bản chưa hoàn thành theo hạn.
--   3. Thông báo NTF-EO-VB-06 (sắp đến hạn) và NTF-EO-VB-07 (quá hạn) tới người chủ trì và người phân công của lượt đang xử lý.
--   "Quá hạn" không phải trạng thái lưu: danh sách, chi tiết, ô đếm tính từ hạn < hôm nay và chưa hoàn thành (0211/0212/0215).
-- Safety: Idempotent (IF OBJECT_ID / IF NOT EXISTS / MERGE ... WHEN NOT MATCHED), không NOLOCK, không dynamic SQL.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

PRINT '--- Migration 20261213_0216: EOffice incoming due reminders ---';
GO

IF OBJECT_ID(N'[dbo].[EOffice_IncomingDocumentReminders]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_IncomingDocumentReminders] (
        [Id]           UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_IncomingDocumentReminders_Id] DEFAULT NEWSEQUENTIALID()
                                                 CONSTRAINT [PK_EOffice_IncomingDocumentReminders] PRIMARY KEY,
        [DocumentId]   UNIQUEIDENTIFIER NOT NULL,
        [Kind]         NVARCHAR(20)     NOT NULL,
        [DueDate]      DATE             NOT NULL,
        [CreatedAtUtc] DATETIME2        NOT NULL CONSTRAINT [DF_EOffice_IncomingDocumentReminders_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2        NULL,
        [RowVersion]   ROWVERSION       NOT NULL,
        CONSTRAINT [CK_EOffice_IncomingDocumentReminders_Kind] CHECK ([Kind] IN (N'DueSoon', N'Overdue')),
        CONSTRAINT [FK_EOffice_IncomingDocumentReminders_Document] FOREIGN KEY ([DocumentId])
            REFERENCES [dbo].[EOffice_IncomingDocuments] ([Id]) ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX [UX_EOffice_IncomingDocumentReminders_DocKindDue]
        ON [dbo].[EOffice_IncomingDocumentReminders] ([DocumentId], [Kind], [DueDate]);
END;
GO

-- Job tìm văn bản đang xử lý theo hạn.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_EOffice_IncomingDocuments_DueReminder' AND object_id = OBJECT_ID('dbo.EOffice_IncomingDocuments'))
    CREATE INDEX [IX_EOffice_IncomingDocuments_DueReminder] ON [dbo].[EOffice_IncomingDocuments] ([Status], [DueDate]);
GO

IF OBJECT_ID(N'[dbo].[Ntf_EventDefinitions]', N'U') IS NOT NULL
BEGIN
    MERGE [dbo].[Ntf_EventDefinitions] AS target
    USING (VALUES
        (N'NTF-EO-VB-06', N'EOFFICE', N'Văn bản đến: sắp đến hạn xử lý', N'Warning', 0, N'InApp',
            N'Sắp đến hạn: {{documentText}}', N'{{summary}}{{dueText}}', N'/eoffice/incoming?doc={{documentId}}'),
        (N'NTF-EO-VB-07', N'EOFFICE', N'Văn bản đến: quá hạn xử lý', N'Critical', 0, N'InApp',
            N'Quá hạn: {{documentText}}', N'{{summary}}{{dueText}}', N'/eoffice/incoming?doc={{documentId}}')
    ) AS src ([Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate])
    ON target.[Code] = src.[Code]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate],
                [EscalateAfterMinutes], [IsActive], [CreatedAtUtc])
        VALUES (NEWID(), src.[Code], src.[Module], src.[Name], src.[Severity], src.[IsMandatory], src.[DefaultChannels], src.[TitleTemplate],
                src.[BodyTemplate], src.[DeepLinkTemplate], NULL, 1, SYSUTCDATETIME());
END;
GO

PRINT '--- Migration 20261213_0216 done ---';
GO
