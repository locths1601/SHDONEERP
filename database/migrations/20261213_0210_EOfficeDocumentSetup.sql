-- =========================================================================
-- MIGRATION: 20261213_0210_EOfficeDocumentSetup.sql
-- Module: EOFFICE — Văn thư: thiết lập (ticket EO-02)
-- Thiết kế: docs/business/06.E_OFFICE/SPEC – Văn thư.md (v0.2, PO duyệt 13/12/2026).
-- Mô tả:
--   1. Loại văn bản: danh mục dùng chung toàn SHD (như loại sự kiện lịch). Mã nội bộ không dấu (QD, TTR…)
--      và ký hiệu dùng trong số ký hiệu văn bản theo NĐ 30/2020 (QĐ, TTr…); Công văn không có ký hiệu.
--      Seed các loại văn bản hành chính của NĐ 30/2020 Phụ lục III.
--   2. Sổ văn bản theo pháp nhân (mặc định đã chọn, chờ PO xác nhận: mỗi pháp nhân có sổ riêng):
--      nhóm Đến / Đi / Nội bộ, mỗi nhóm tối đa một sổ mặc định. Seed 3 sổ mặc định cho mọi pháp nhân đang có.
--   3. SP đọc: loại văn bản, sổ văn bản (theo quyền tại pháp nhân).
--   Độ khẩn và độ mật là giá trị cố định theo NĐ 30/2020, không có bảng.
-- Quyền: eoffice.setting.manage / eoffice.incoming_doc.* / eoffice.outgoing_doc.* đã seed ở 0196.
-- Safety: Idempotent (IF OBJECT_ID / MERGE / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261213_0210: EOffice document setup ---';
GO

-- =========================================================================
-- PHẦN 1: BẢNG
-- =========================================================================
IF OBJECT_ID(N'[dbo].[EOffice_DocumentTypes]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_DocumentTypes] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_DocumentTypes_Id] DEFAULT NEWSEQUENTIALID(),
        [Code] NVARCHAR(20) NOT NULL,
        [Name] NVARCHAR(100) NOT NULL,
        [Abbreviation] NVARCHAR(10) NULL,
        [ForIncoming] BIT NOT NULL CONSTRAINT [DF_EOffice_DocumentTypes_ForIncoming] DEFAULT (1),
        [ForOutgoing] BIT NOT NULL CONSTRAINT [DF_EOffice_DocumentTypes_ForOutgoing] DEFAULT (1),
        [SortOrder] INT NOT NULL CONSTRAINT [DF_EOffice_DocumentTypes_SortOrder] DEFAULT (0),
        [IsActive] BIT NOT NULL CONSTRAINT [DF_EOffice_DocumentTypes_IsActive] DEFAULT (1),
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_DocumentTypes_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_DocumentTypes] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_EOffice_DocumentTypes_Usage] CHECK ([ForIncoming] = 1 OR [ForOutgoing] = 1)
    );
    CREATE UNIQUE INDEX [UX_EOffice_DocumentTypes_Code] ON [dbo].[EOffice_DocumentTypes] ([Code]);
END;
GO

IF OBJECT_ID(N'[dbo].[EOffice_DocumentBooks]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_DocumentBooks] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_DocumentBooks_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [Kind] NVARCHAR(20) NOT NULL,
        [Code] NVARCHAR(30) NOT NULL,
        [Name] NVARCHAR(150) NOT NULL,
        [IsDefault] BIT NOT NULL CONSTRAINT [DF_EOffice_DocumentBooks_IsDefault] DEFAULT (0),
        [SortOrder] INT NOT NULL CONSTRAINT [DF_EOffice_DocumentBooks_SortOrder] DEFAULT (0),
        [IsActive] BIT NOT NULL CONSTRAINT [DF_EOffice_DocumentBooks_IsActive] DEFAULT (1),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_DocumentBooks_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_DocumentBooks] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_DocumentBooks_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [CK_EOffice_DocumentBooks_Kind] CHECK ([Kind] IN (N'Incoming', N'Outgoing', N'Internal')),
        -- Sổ mặc định phải đang dùng.
        CONSTRAINT [CK_EOffice_DocumentBooks_DefaultActive] CHECK ([IsDefault] = 0 OR [IsActive] = 1)
    );
    CREATE UNIQUE INDEX [UX_EOffice_DocumentBooks_LegalEntity_Code] ON [dbo].[EOffice_DocumentBooks] ([LegalEntityId], [Code]);
    CREATE UNIQUE INDEX [UX_EOffice_DocumentBooks_Default] ON [dbo].[EOffice_DocumentBooks] ([LegalEntityId], [Kind]) WHERE [IsDefault] = 1;
END;
GO

-- =========================================================================
-- PHẦN 2: SEED
-- =========================================================================
-- Loại văn bản hành chính theo NĐ 30/2020/NĐ-CP, Phụ lục III (tên và chữ viết tắt).
MERGE [dbo].[EOffice_DocumentTypes] AS t
USING (VALUES
    (N'NQ',    N'Nghị quyết',          N'NQ',   10),
    (N'QD',    N'Quyết định',          N'QĐ',   20),
    (N'CT',    N'Chỉ thị',             N'CT',   30),
    (N'QC',    N'Quy chế',             N'QC',   40),
    (N'QYD',   N'Quy định',            N'QyĐ',  50),
    (N'TC',    N'Thông cáo',           N'TC',   60),
    (N'TB',    N'Thông báo',           N'TB',   70),
    (N'HD',    N'Hướng dẫn',           N'HD',   80),
    (N'CTR',   N'Chương trình',        N'CTr',  90),
    (N'KH',    N'Kế hoạch',            N'KH',  100),
    (N'PA',    N'Phương án',           N'PA',  110),
    (N'DEAN',  N'Đề án',               N'ĐA',  120),
    (N'DUAN',  N'Dự án',               N'DA',  130),
    (N'BC',    N'Báo cáo',             N'BC',  140),
    (N'BB',    N'Biên bản',            N'BB',  150),
    (N'TTR',   N'Tờ trình',            N'TTr', 160),
    (N'HOPDONG', N'Hợp đồng',          N'HĐ',  170),
    (N'CV',    N'Công văn',            NULL,   180),
    (N'CD',    N'Công điện',           N'CĐ',  190),
    (N'BGN',   N'Bản ghi nhớ',         N'GN',  200),
    (N'BTT',   N'Bản thỏa thuận',      N'TTh', 210),
    (N'GUQ',   N'Giấy ủy quyền',       N'GUQ', 220),
    (N'GM',    N'Giấy mời',            N'GM',  230),
    (N'GGT',   N'Giấy giới thiệu',     N'GGT', 240),
    (N'GNP',   N'Giấy nghỉ phép',      N'NP',  250),
    (N'PG',    N'Phiếu gửi',           N'PG',  260),
    (N'PC',    N'Phiếu chuyển',        N'PC',  270),
    (N'PB',    N'Phiếu báo',           N'PB',  280),
    (N'THU',   N'Thư công',            NULL,   290)
) AS s ([Code], [Name], [Abbreviation], [SortOrder])
ON t.[Code] = s.[Code]
WHEN NOT MATCHED BY TARGET THEN
    INSERT ([Code], [Name], [Abbreviation], [ForIncoming], [ForOutgoing], [SortOrder], [IsActive])
    VALUES (s.[Code], s.[Name], s.[Abbreviation], 1, 1, s.[SortOrder], 1);
GO

-- Ba sổ mặc định cho mọi pháp nhân đang có (pháp nhân mới: Thiết lập có nút tạo sổ mặc định).
INSERT INTO [dbo].[EOffice_DocumentBooks] ([LegalEntityId], [Kind], [Code], [Name], [IsDefault], [SortOrder], [IsActive])
SELECT le.[Id], b.[Kind], b.[Code], b.[Name], 1, b.[SortOrder], 1
FROM [dbo].[Org_LegalEntities] le
CROSS JOIN (VALUES
    (N'Incoming', N'VBDEN', N'Sổ văn bản đến', 10),
    (N'Outgoing', N'VBDI',  N'Sổ văn bản đi', 20),
    (N'Internal', N'VBNB',  N'Sổ văn bản nội bộ', 30)
) AS b ([Kind], [Code], [Name], [SortOrder])
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[EOffice_DocumentBooks] x WHERE x.[LegalEntityId] = le.[Id] AND x.[Code] = b.[Code])
  AND NOT EXISTS (SELECT 1 FROM [dbo].[EOffice_DocumentBooks] x WHERE x.[LegalEntityId] = le.[Id] AND x.[Kind] = b.[Kind] AND x.[IsDefault] = 1);
GO

-- =========================================================================
-- PHẦN 3: STORED PROCEDURES (đọc)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Document_Type_GetList]
    @IncludeInactive BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    SELECT t.[Id], t.[Code], t.[Name], t.[Abbreviation], t.[ForIncoming], t.[ForOutgoing], t.[SortOrder], t.[IsActive], t.[RowVersion]
    FROM [dbo].[EOffice_DocumentTypes] t
    WHERE ISNULL(@IncludeInactive, 0) = 1 OR t.[IsActive] = 1
    ORDER BY t.[SortOrder], t.[Name], t.[Id];
END;
GO

-- @ManageOnly = 1: sổ ở pháp nhân người dùng có eoffice.setting.manage (màn Thiết lập, kể cả sổ ngừng dùng nếu @IncludeInactive).
-- @ManageOnly = 0: sổ ở pháp nhân người dùng làm việc với văn bản (vào sổ, soạn, cấp số).
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Document_Book_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @ManageOnly BIT = 0,
    @IncludeInactive BIT = 0,
    @LegalEntityId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL RETURN;

    DECLARE @Allowed TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    IF ISNULL(@ManageOnly, 0) = 1
        INSERT INTO @Allowed ([LegalEntityId])
        SELECT DISTINCT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.setting.manage') a;
    ELSE
        INSERT INTO @Allowed ([LegalEntityId])
        SELECT DISTINCT x.[LegalEntityId] FROM (
            SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.incoming_doc.create') a
            UNION SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.outgoing_doc.create') a
            UNION SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.outgoing_doc.manage') a
        ) x;

    SELECT b.[Id], b.[LegalEntityId], le.[Name] AS [LegalEntityName], b.[Kind], b.[Code], b.[Name], b.[IsDefault], b.[SortOrder],
           b.[IsActive], b.[UpdatedAtUtc], b.[RowVersion]
    FROM [dbo].[EOffice_DocumentBooks] b
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = b.[LegalEntityId]
    JOIN @Allowed a ON a.[LegalEntityId] = b.[LegalEntityId]
    WHERE (ISNULL(@IncludeInactive, 0) = 1 OR b.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR b.[LegalEntityId] = @LegalEntityId)
    ORDER BY le.[Name], CASE b.[Kind] WHEN N'Incoming' THEN 1 WHEN N'Outgoing' THEN 2 ELSE 3 END, b.[SortOrder], b.[Name], b.[Id];
END;
GO

PRINT '--- Migration 20261213_0210 done ---';
GO
