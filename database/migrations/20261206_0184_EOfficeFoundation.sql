-- =========================================================================
-- MIGRATION: 20261206_0184_EOfficeFoundation.sql
-- Module: EOFFICE — Văn phòng số (ticket EO-01, nền tảng)
-- Thiết kế: docs/business/06.E_OFFICE/SPEC – Nền tảng, Thiết lập, Tổng quan.md (NT-01..NT-05, §2)
--           và mã quyền của các SPEC Văn thư, Lịch họp, Hành chính, Bảng tin.
-- Mô tả:
--   1. Đăng ký module EOFFICE + phụ thuộc IDENTITY / ORGANIZATION.
--   2. Seed toàn bộ quyền eoffice.* (Direct GBAC, mỗi mã một dòng — rule 40) + cấp cho nhóm ADMINISTRATORS.
--   3. Đăng ký feature "Thiết lập Văn phòng số" (các màn khác do ticket của từng lane đăng ký).
--   4. Bảng EOffice_LegalEntitySettings: mã viết tắt đơn vị, khung giờ đặt phòng theo pháp nhân.
--   5. SP sp_EOffice_Setting_LegalEntity_GetList (lọc pháp nhân theo quyền eoffice.setting.manage).
-- Safety: Idempotent (MERGE / IF OBJECT_ID / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261206_0184: EOffice foundation ---';
GO

-- =========================================================================
-- PHẦN 1: MODULE
-- =========================================================================
IF OBJECT_ID('dbo.System_Modules', 'U') IS NOT NULL
BEGIN
    MERGE [dbo].[System_Modules] AS target
    USING (SELECT
        CAST('E1000000-0000-0000-0000-000000000070' AS UNIQUEIDENTIFIER) AS [Id],
        'EOFFICE' AS [Code],
        N'Văn phòng số' AS [Name],
        N'Bảng tin, văn thư, lịch họp, tài liệu, hành chính (đặt xe, văn phòng phẩm), danh bạ và thiết lập văn phòng' AS [Description],
        '1.0.0' AS [Version], 17 AS [OrderIndex], 'Briefcase' AS [Icon], 'Active' AS [Status]) AS src
    ON (target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description], target.[Version] = src.[Version],
                   target.[OrderIndex] = src.[OrderIndex], target.[Icon] = src.[Icon], target.[Status] = src.[Status]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [Code], [Name], [Description], [Version], [OrderIndex], [Icon], [Status], [IsActive], [CreatedAtUtc])
        VALUES (src.[Id], src.[Code], src.[Name], src.[Description], src.[Version], src.[OrderIndex], src.[Icon], src.[Status], 1, SYSUTCDATETIME());
END;
GO

IF OBJECT_ID('dbo.System_ModuleDependencies', 'U') IS NOT NULL
BEGIN
    DECLARE @Deps TABLE ([ModuleCode] NVARCHAR(50), [DependsOnCode] NVARCHAR(50));
    INSERT INTO @Deps VALUES ('EOFFICE', 'IDENTITY'), ('EOFFICE', 'ORGANIZATION');

    MERGE [dbo].[System_ModuleDependencies] AS target
    USING (
        SELECT m1.[Id] AS [ModuleId], m2.[Id] AS [DependsOnModuleId]
        FROM @Deps d
        JOIN [dbo].[System_Modules] m1 ON m1.[Code] = d.[ModuleCode]
        JOIN [dbo].[System_Modules] m2 ON m2.[Code] = d.[DependsOnCode]
    ) AS src
    ON (target.[ModuleId] = src.[ModuleId] AND target.[DependsOnModuleId] = src.[DependsOnModuleId])
    WHEN NOT MATCHED THEN
        INSERT ([ModuleId], [DependsOnModuleId], [DependencyType], [MinVersion], [CreatedAtUtc])
        VALUES (src.[ModuleId], src.[DependsOnModuleId], 'Required', '1.0.0', SYSUTCDATETIME());
END;
GO

-- =========================================================================
-- PHẦN 2: QUYỀN eoffice.*
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    -- Văn thư — văn bản đến (SPEC – Văn thư §5)
    ('eoffice.incoming_doc.view',          N'Xem văn bản đến',                 'EOFFICE', N'Xem văn bản đến mình liên quan (văn thư, người phân công, chủ trì, phối hợp)'),
    ('eoffice.incoming_doc.create',        N'Vào sổ văn bản đến',              'EOFFICE', N'Văn thư vào sổ văn bản đến, đính kèm tệp'),
    ('eoffice.incoming_doc.edit',          N'Sửa sổ văn bản đến',              'EOFFICE', N'Văn thư sửa thông tin sổ của văn bản đến'),
    ('eoffice.incoming_doc.approve',       N'Phân công văn bản đến',           'EOFFICE', N'Phân công, đổi phân công, gia hạn xử lý văn bản đến'),
    ('eoffice.incoming_doc.export',        N'Xuất sổ văn bản đến',             'EOFFICE', N'Xuất sổ văn bản đến ra Excel'),
    -- Văn thư — văn bản đi / nội bộ
    ('eoffice.outgoing_doc.view',          N'Xem văn bản đi',                  'EOFFICE', N'Xem dự thảo và văn bản đi, văn bản nội bộ mình liên quan'),
    ('eoffice.outgoing_doc.create',        N'Tạo dự thảo văn bản',             'EOFFICE', N'Soạn dự thảo văn bản đi và văn bản nội bộ'),
    ('eoffice.outgoing_doc.edit',          N'Sửa dự thảo văn bản',             'EOFFICE', N'Sửa, gửi duyệt, thu hồi dự thảo của mình'),
    ('eoffice.outgoing_doc.approve',       N'Duyệt dự thảo văn bản',           'EOFFICE', N'Duyệt hoặc trả lại dự thảo được giao'),
    ('eoffice.outgoing_doc.manage',        N'Cấp số và phát hành văn bản',     'EOFFICE', N'Văn thư cấp số, phát hành văn bản đi và nội bộ'),
    ('eoffice.outgoing_doc.export',        N'Xuất sổ văn bản đi',              'EOFFICE', N'Xuất sổ văn bản đi ra Excel'),
    ('eoffice.confidential_doc.view',      N'Xem nội dung văn bản mật',        'EOFFICE', N'Xem nội dung tệp của văn bản có độ mật khác "Thường"'),
    -- Lịch họp (SPEC – Lịch họp §4)
    ('eoffice.meeting.view',               N'Xem lịch họp',                    'EOFFICE', N'Xem lịch họp theo quy tắc riêng tư'),
    ('eoffice.meeting.create',             N'Đặt lịch họp',                    'EOFFICE', N'Đặt lịch họp và phòng họp'),
    ('eoffice.meeting.edit',               N'Đổi, hủy lịch họp',               'EOFFICE', N'Đổi hoặc hủy lịch họp do mình tổ chức'),
    ('eoffice.meeting.manage',             N'Quản lý mọi lịch họp',            'EOFFICE', N'Đổi, hủy lịch họp bất kỳ, giải phóng phòng'),
    ('eoffice.meeting_room.manage',        N'Thiết lập phòng họp',             'EOFFICE', N'Thêm, sửa, ngừng phòng họp'),
    -- Hành chính (SPEC – Hành chính §4)
    ('eoffice.vehicle_booking.view',       N'Xem phiếu đặt xe',                'EOFFICE', N'Xem phiếu đặt xe của mình'),
    ('eoffice.vehicle_booking.create',     N'Lập phiếu đặt xe',                'EOFFICE', N'Lập phiếu đặt xe công tác'),
    ('eoffice.vehicle_booking.approve',    N'Điều xe',                         'EOFFICE', N'Điều xe, từ chối, hoàn thành phiếu đặt xe'),
    ('eoffice.vehicle.manage',             N'Thiết lập xe công',               'EOFFICE', N'Thêm, sửa, ngừng xe và tài xế'),
    ('eoffice.stationery_request.view',    N'Xem đề nghị văn phòng phẩm',      'EOFFICE', N'Xem đề nghị văn phòng phẩm của mình'),
    ('eoffice.stationery_request.create',  N'Lập đề nghị văn phòng phẩm',      'EOFFICE', N'Lập đề nghị cấp văn phòng phẩm'),
    ('eoffice.stationery_request.approve', N'Duyệt và cấp văn phòng phẩm',     'EOFFICE', N'Duyệt đề nghị và cấp phát văn phòng phẩm'),
    ('eoffice.stationery.manage',          N'Quản lý kho văn phòng phẩm',      'EOFFICE', N'Danh mục, nhập kho, kiểm kê văn phòng phẩm'),
    ('eoffice.stationery.import',          N'Nhập danh mục văn phòng phẩm',    'EOFFICE', N'Nhập danh mục văn phòng phẩm từ Excel'),
    ('eoffice.stationery.export',          N'Xuất báo cáo văn phòng phẩm',     'EOFFICE', N'Xuất báo cáo cấp phát văn phòng phẩm ra Excel'),
    -- Bảng tin (SPEC – Bảng tin §3)
    ('eoffice.newsfeed_post.view',         N'Xem Bảng tin',                    'EOFFICE', N'Xem bảng tin, bày tỏ cảm xúc, bình luận'),
    ('eoffice.newsfeed_post.create',       N'Đăng bài Bảng tin',               'EOFFICE', N'Soạn, gửi duyệt, sửa và gỡ bài của mình'),
    ('eoffice.newsfeed_post.approve',      N'Duyệt bài Bảng tin',              'EOFFICE', N'Duyệt, trả lại, từ chối, ghim bài'),
    ('eoffice.newsfeed_post.manage',       N'Quản trị nội dung Bảng tin',      'EOFFICE', N'Gỡ bài bất kỳ, ẩn bình luận, xử lý báo cáo vi phạm'),
    -- Thiết lập (SPEC – Nền tảng, Thiết lập, Tổng quan §2)
    ('eoffice.setting.manage',             N'Thiết lập Văn phòng số',          'EOFFICE', N'Cài đặt chung Văn phòng số theo pháp nhân')
) AS src ([Code], [Name], [Module], [Description])
ON target.[Code] = src.[Code]
WHEN MATCHED THEN
    UPDATE SET target.[Name] = src.[Name], target.[Module] = src.[Module], target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Module], [Description], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Module], src.[Description], SYSUTCDATETIME());
GO

DECLARE @AdminGroupId UNIQUEIDENTIFIER;
SELECT TOP 1 @AdminGroupId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS';

IF @AdminGroupId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Module] = 'EOFFICE' AND p.[Code] LIKE 'eoffice.%'
      AND NOT EXISTS (
          SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] gp
          WHERE gp.[UserGroupId] = @AdminGroupId AND gp.[PermissionId] = p.[Id]
      );
END;
GO

-- =========================================================================
-- PHẦN 3: FEATURE — chỉ màn đã có; màn của từng lane do ticket của lane đó đăng ký
-- =========================================================================
IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL
BEGIN
    DECLARE @Features TABLE ([Id] UNIQUEIDENTIFIER, [Code] NVARCHAR(100), [Name] NVARCHAR(200), [Description] NVARCHAR(500),
                             [RoutePath] NVARCHAR(200), [ApiEndpoint] NVARCHAR(250), [ComponentKey] NVARCHAR(100), [Icon] NVARCHAR(100),
                             [OrderIndex] INT, [SupportedActions] NVARCHAR(500));
    INSERT INTO @Features VALUES
    ('E1000000-0000-0000-0000-000000007001', 'eoffice.settings', N'Thiết lập Văn phòng số', N'Cài đặt chung theo pháp nhân: mã viết tắt đơn vị, khung giờ đặt phòng',
     '/eoffice/settings', '/api/v1/eoffice/settings/legal-entities', 'EOfficeSettingsPage', 'Settings2', 90, '["manage"]');

    MERGE [dbo].[System_Features] AS target
    USING (SELECT f.*, m.[Id] AS [ModuleId] FROM @Features f JOIN [dbo].[System_Modules] m ON m.[Code] = 'EOFFICE') AS src
    ON (target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description], target.[RoutePath] = src.[RoutePath],
                   target.[ApiEndpoint] = src.[ApiEndpoint], target.[ComponentKey] = src.[ComponentKey], target.[Icon] = src.[Icon],
                   target.[OrderIndex] = src.[OrderIndex], target.[SupportedActions] = src.[SupportedActions], target.[ModuleId] = src.[ModuleId]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey], [Icon], [OrderIndex],
                [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
        VALUES (src.[Id], src.[ModuleId], src.[Code], src.[Name], src.[Description], 'Screen', src.[RoutePath], src.[ApiEndpoint], src.[ComponentKey],
                src.[Icon], src.[OrderIndex], src.[SupportedActions], 'Active', 'Administration', 'Internal', 1, SYSUTCDATETIME());
END;
GO

-- =========================================================================
-- PHẦN 4: BẢNG CÀI ĐẶT CHUNG THEO PHÁP NHÂN
-- =========================================================================
IF OBJECT_ID(N'[dbo].[EOffice_LegalEntitySettings]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EOffice_LegalEntitySettings] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_EOffice_LegalEntitySettings_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [UnitAbbreviation] NVARCHAR(20) NULL,
        [RoomBookingStartMinutes] INT NOT NULL CONSTRAINT [DF_EOffice_LegalEntitySettings_BookingStart] DEFAULT (420),   -- 07:00
        [RoomBookingEndMinutes] INT NOT NULL CONSTRAINT [DF_EOffice_LegalEntitySettings_BookingEnd] DEFAULT (1200),      -- 20:00
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_EOffice_LegalEntitySettings_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_EOffice_LegalEntitySettings] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_EOffice_LegalEntitySettings_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [CK_EOffice_LegalEntitySettings_BookingWindow] CHECK (
            [RoomBookingStartMinutes] BETWEEN 0 AND 1439
            AND [RoomBookingEndMinutes] BETWEEN 1 AND 1440
            AND [RoomBookingEndMinutes] > [RoomBookingStartMinutes])
    );
    CREATE UNIQUE INDEX [UX_EOffice_LegalEntitySettings_LegalEntityId] ON [dbo].[EOffice_LegalEntitySettings] ([LegalEntityId]);
END;
GO

-- =========================================================================
-- PHẦN 5: SP ĐỌC — một dòng / pháp nhân người dùng được quản lý; chưa cài đặt → giá trị mặc định
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_EOffice_Setting_LegalEntity_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT le.[Id] AS [LegalEntityId], le.[Code] AS [LegalEntityCode], le.[Name] AS [LegalEntityName],
           s.[Id], CAST(CASE WHEN s.[Id] IS NULL THEN 0 ELSE 1 END AS BIT) AS [HasSetting],
           s.[UnitAbbreviation],
           ISNULL(s.[RoomBookingStartMinutes], 420) AS [RoomBookingStartMinutes],
           ISNULL(s.[RoomBookingEndMinutes], 1200) AS [RoomBookingEndMinutes],
           s.[UpdatedAtUtc], s.[RowVersion]
    FROM [dbo].[Org_LegalEntities] le
    LEFT JOIN [dbo].[EOffice_LegalEntitySettings] s ON s.[LegalEntityId] = le.[Id]
    WHERE le.[IsDeleted] = 0
      AND le.[Id] IN (SELECT a.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'eoffice.setting.manage') a)
    ORDER BY le.[Name], le.[Id];
END;
GO

PRINT '--- Migration 20261206_0184 completed ---';
GO
