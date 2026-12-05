-- =========================================================================
-- Migration: 20261104_0020_StudentDirectoryProfileSchemaAndSp.sql
-- Description: STUDENT-DIR-01 — Danh bạ Học viên (Student Directory)
--   1. Schema (prefix Std_):
--      - Std_StudentProfiles   (1:1 với Party_Parties, chỉ tồn tại cho Party có vai trò Student)
--      - Std_StudentAddresses  (thường trú / tạm trú, snapshot version địa lý)
--      - Std_StudentDocuments  (link sang Doc_Documents của Document Foundation)
--   2. Indexes bắt buộc
--   3. MasterData Catalog + Item seeds (5 catalog; STUDENT_SCHOOL cố ý KHÔNG seed item)
--   4. Permissions (student.directory.view / student.directory.manage) + grant ADMINISTRATORS
--   5. Module / Feature registry + System_FeatureActionPermissions mapping
--   6. Read-side Stored Procedures (Rule 15): fail-closed scope, PII masking,
--      whitelist ORDER BY, TotalCount OUTPUT, KHÔNG dùng NOLOCK
--
-- Quy ước:
--   - Idempotent: IF NOT EXISTS cho DDL/index, MERGE cho seed.
--   - KHÔNG hardcode GUID/numeric Id: mọi tham chiếu resolve theo Code.
--   - Tên địa lý đọc từ System_GeographyUnitVersions (snapshot) để bảo toàn
--     ngữ nghĩa lịch sử, KHÔNG dùng tên "latest" của System_GeographyUnits.
-- =========================================================================

-- =========================================================================
-- PHẦN I: SCHEMA — BẢNG Std_StudentProfiles
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Std_StudentProfiles' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Std_StudentProfiles] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_StudentProfiles_Id DEFAULT NEWSEQUENTIALID(),
        [PartyId] UNIQUEIDENTIFIER NOT NULL,
        [EducationLevelItemId] UNIQUEIDENTIFIER NULL,
        [DegreeItemId] UNIQUEIDENTIFIER NULL,
        [SchoolItemId] UNIQUEIDENTIFIER NULL,
        [AdditionalCertificates] NVARCHAR(2000) NULL,
        [EthnicityItemId] UNIQUEIDENTIFIER NULL,
        [MaritalStatusItemId] UNIQUEIDENTIFIER NULL,
        [LastContactDate] DATE NULL,
        [EmergencyContact1Name] NVARCHAR(200) NULL,
        [EmergencyContact1Phone] NVARCHAR(50) NULL,
        [EmergencyContact2Name] NVARCHAR(200) NULL,
        [EmergencyContact2Phone] NVARCHAR(50) NULL,
        [Notes] NVARCHAR(MAX) NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [BusinessUnitId] UNIQUEIDENTIFIER NULL,
        [BranchId] UNIQUEIDENTIFIER NULL,
        [IsDeleted] BIT NOT NULL CONSTRAINT DF_Std_StudentProfiles_IsDeleted DEFAULT 0,
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_StudentProfiles_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        CONSTRAINT [PK_Std_StudentProfiles] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [UQ_Std_StudentProfiles_PartyId] UNIQUE NONCLUSTERED ([PartyId] ASC),
        CONSTRAINT [FK_Std_StudentProfiles_Party] FOREIGN KEY ([PartyId])
            REFERENCES [dbo].[Party_Parties]([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Std_StudentProfiles_EducationLevel] FOREIGN KEY ([EducationLevelItemId])
            REFERENCES [dbo].[System_MasterDataItems]([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Std_StudentProfiles_Degree] FOREIGN KEY ([DegreeItemId])
            REFERENCES [dbo].[System_MasterDataItems]([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Std_StudentProfiles_School] FOREIGN KEY ([SchoolItemId])
            REFERENCES [dbo].[System_MasterDataItems]([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Std_StudentProfiles_Ethnicity] FOREIGN KEY ([EthnicityItemId])
            REFERENCES [dbo].[System_MasterDataItems]([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Std_StudentProfiles_MaritalStatus] FOREIGN KEY ([MaritalStatusItemId])
            REFERENCES [dbo].[System_MasterDataItems]([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Std_StudentProfiles_LegalEntity] FOREIGN KEY ([LegalEntityId])
            REFERENCES [dbo].[Org_LegalEntities]([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Std_StudentProfiles_BusinessUnit] FOREIGN KEY ([BusinessUnitId])
            REFERENCES [dbo].[Org_BusinessUnits]([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Std_StudentProfiles_Branch] FOREIGN KEY ([BranchId])
            REFERENCES [dbo].[Org_Branches]([Id]) ON DELETE NO ACTION
    );
END;
GO

-- =========================================================================
-- PHẦN II: SCHEMA — BẢNG Std_StudentAddresses
-- AC17: lưu ProvinceUnitVersionId / WardUnitVersionId = snapshot tên địa lý tại
-- thời điểm ghi nhận. KHÔNG cập nhật hàng loạt khi Geography có version mới.
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Std_StudentAddresses' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Std_StudentAddresses] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_StudentAddresses_Id DEFAULT NEWSEQUENTIALID(),
        [PartyId] UNIQUEIDENTIFIER NOT NULL,
        [AddressType] NVARCHAR(20) NOT NULL, -- 'Permanent' | 'Temporary'
        [ProvinceUnitId] UNIQUEIDENTIFIER NULL,
        [ProvinceUnitVersionId] UNIQUEIDENTIFIER NULL,
        [WardUnitId] UNIQUEIDENTIFIER NULL,
        [WardUnitVersionId] UNIQUEIDENTIFIER NULL,
        [Detail] NVARCHAR(500) NULL,
        [IsDeleted] BIT NOT NULL CONSTRAINT DF_Std_StudentAddresses_IsDeleted DEFAULT 0,
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_StudentAddresses_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_Std_StudentAddresses] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [UQ_Std_StudentAddresses_Party_Type] UNIQUE NONCLUSTERED ([PartyId] ASC, [AddressType] ASC),
        CONSTRAINT [CK_Std_StudentAddresses_AddressType] CHECK ([AddressType] IN ('Permanent','Temporary')),
        CONSTRAINT [FK_Std_StudentAddresses_Party] FOREIGN KEY ([PartyId])
            REFERENCES [dbo].[Party_Parties]([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Std_StudentAddresses_ProvinceUnit] FOREIGN KEY ([ProvinceUnitId])
            REFERENCES [dbo].[System_GeographyUnits]([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Std_StudentAddresses_ProvinceVersion] FOREIGN KEY ([ProvinceUnitVersionId])
            REFERENCES [dbo].[System_GeographyUnitVersions]([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Std_StudentAddresses_WardUnit] FOREIGN KEY ([WardUnitId])
            REFERENCES [dbo].[System_GeographyUnits]([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Std_StudentAddresses_WardVersion] FOREIGN KEY ([WardUnitVersionId])
            REFERENCES [dbo].[System_GeographyUnitVersions]([Id]) ON DELETE NO ACTION
    );
END;
GO

-- =========================================================================
-- PHẦN III: SCHEMA — BẢNG Std_StudentDocuments
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Std_StudentDocuments' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Std_StudentDocuments] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_StudentDocuments_Id DEFAULT NEWSEQUENTIALID(),
        [PartyId] UNIQUEIDENTIFIER NOT NULL,
        [DocumentId] UNIQUEIDENTIFIER NOT NULL,
        [DocumentCategory] NVARCHAR(50) NOT NULL CONSTRAINT DF_Std_StudentDocuments_Category DEFAULT 'StudentProfile',
        [LinkedByUserId] UNIQUEIDENTIFIER NOT NULL,
        [LinkedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_StudentDocuments_LinkedAtUtc DEFAULT SYSUTCDATETIME(),
        [IsActive] BIT NOT NULL CONSTRAINT DF_Std_StudentDocuments_IsActive DEFAULT 1,
        CONSTRAINT [PK_Std_StudentDocuments] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [UQ_Std_StudentDocuments_Party_Document] UNIQUE NONCLUSTERED ([PartyId] ASC, [DocumentId] ASC),
        CONSTRAINT [FK_Std_StudentDocuments_Party] FOREIGN KEY ([PartyId])
            REFERENCES [dbo].[Party_Parties]([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Std_StudentDocuments_Document] FOREIGN KEY ([DocumentId])
            REFERENCES [dbo].[Doc_Documents]([Id]) ON DELETE NO ACTION
    );
END;
GO

-- =========================================================================
-- PHẦN IV: INDEXES BẮT BUỘC
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'IX_Std_StudentProfiles_LegalEntityId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Std_StudentProfiles_LegalEntityId] ON [dbo].[Std_StudentProfiles] ([LegalEntityId]);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'IX_Std_StudentProfiles_LastContactDate')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Std_StudentProfiles_LastContactDate] ON [dbo].[Std_StudentProfiles] ([LastContactDate]) WHERE [LastContactDate] IS NOT NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Std_StudentAddresses') AND name = 'IX_Std_StudentAddresses_ProvinceUnitId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Std_StudentAddresses_ProvinceUnitId] ON [dbo].[Std_StudentAddresses] ([ProvinceUnitId]);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Std_StudentAddresses') AND name = 'IX_Std_StudentAddresses_WardUnitId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Std_StudentAddresses_WardUnitId] ON [dbo].[Std_StudentAddresses] ([WardUnitId]);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Std_StudentDocuments') AND name = 'IX_Std_StudentDocuments_DocumentId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Std_StudentDocuments_DocumentId] ON [dbo].[Std_StudentDocuments] ([DocumentId]);
END;
GO

-- =========================================================================
-- PHẦN V: MASTER DATA CATALOGS (seed idempotent)
-- IsSystem = 0 => ADMIN_MANAGED (admin quản trị được, không xoá cứng item đã tham chiếu)
-- =========================================================================
DECLARE @StudentCatalogs TABLE (
    [Code] NVARCHAR(50),
    [Name] NVARCHAR(150),
    [Description] NVARCHAR(500)
);

INSERT INTO @StudentCatalogs ([Code], [Name], [Description]) VALUES
('STUDENT_EDUCATION_LEVEL', N'Trình độ học vấn', N'Danh mục trình độ học vấn của học viên (ADMIN_MANAGED)'),
('STUDENT_DEGREE', N'Bằng cấp', N'Danh mục bằng cấp / học hành của học viên (ADMIN_MANAGED)'),
('STUDENT_ETHNICITY', N'Dân tộc', N'Danh mục 54 dân tộc chính thức của Việt Nam (ADMIN_MANAGED)'),
('STUDENT_MARITAL_STATUS', N'Tình trạng hôn nhân', N'Danh mục tình trạng hôn nhân của học viên (ADMIN_MANAGED)'),
('STUDENT_SCHOOL', N'Trường học', N'Danh mục trường học của học viên — quản trị qua màn hình Reference Data (ADMIN_MANAGED)');

MERGE [dbo].[System_MasterDataCatalogs] AS target
USING @StudentCatalogs AS src
ON (target.[Code] = src.[Code])
WHEN MATCHED THEN
    UPDATE SET
        target.[Name] = src.[Name],
        target.[Description] = src.[Description],
        target.[OwnerModule] = 'STUDENT',
        target.[ScopePolicy] = 'GLOBAL',
        target.[IsSystem] = 0,
        target.[IsActive] = 1,
        target.[UpdatedAtUtc] = SYSUTCDATETIME()
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Description], [IsSystem], [CreatedAtUtc], [OwnerModule], [ScopePolicy], [IsActive])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Description], 0, SYSUTCDATETIME(), 'STUDENT', 'GLOBAL', 1);
GO

-- =========================================================================
-- PHẦN VI: MASTER DATA ITEMS
--   - MERGE idempotent theo (CatalogCode, Code) — KHÔNG hardcode GUID
--   - STUDENT_SCHOOL: KHÔNG seed item (PO chưa có nguồn danh sách chính thức)
-- =========================================================================
DECLARE @StudentItems TABLE (
    [CatalogCode] NVARCHAR(50),
    [Code] NVARCHAR(50),
    [Name] NVARCHAR(200),
    [DisplayOrder] INT
);

-- 6.1 Trình độ học vấn (5 mục chuẩn)
INSERT INTO @StudentItems ([CatalogCode], [Code], [Name], [DisplayOrder]) VALUES
('STUDENT_EDUCATION_LEVEL', 'THCS', N'Trung học cơ sở', 10),
('STUDENT_EDUCATION_LEVEL', 'THPT', N'Trung học phổ thông', 20),
('STUDENT_EDUCATION_LEVEL', 'CAO_DANG', N'Cao đẳng', 30),
('STUDENT_EDUCATION_LEVEL', 'DAI_HOC', N'Đại học', 40),
('STUDENT_EDUCATION_LEVEL', 'SAU_DAI_HOC', N'Sau đại học', 50);

-- 6.2 Bằng cấp (5 mục chuẩn)
INSERT INTO @StudentItems ([CatalogCode], [Code], [Name], [DisplayOrder]) VALUES
('STUDENT_DEGREE', 'CAO_DANG', N'Cao đẳng', 10),
('STUDENT_DEGREE', 'CU_NHAN', N'Cử nhân', 20),
('STUDENT_DEGREE', 'KY_SU', N'Kỹ sư', 30),
('STUDENT_DEGREE', 'THAC_SI', N'Thạc sĩ', 40),
('STUDENT_DEGREE', 'TIEN_SI', N'Tiến sĩ', 50);

-- 6.3 Dân tộc (54 dân tộc chính thức theo Danh mục các dân tộc Việt Nam)
INSERT INTO @StudentItems ([CatalogCode], [Code], [Name], [DisplayOrder]) VALUES
('STUDENT_ETHNICITY', 'KINH', N'Kinh', 10),
('STUDENT_ETHNICITY', 'MUONG', N'Mường', 20),
('STUDENT_ETHNICITY', 'THO', N'Thổ', 30),
('STUDENT_ETHNICITY', 'CHUT', N'Chứt', 40),
('STUDENT_ETHNICITY', 'BA_NA', N'Ba Na', 50),
('STUDENT_ETHNICITY', 'XO_DANG', N'Xơ Đăng', 60),
('STUDENT_ETHNICITY', 'CO_HO', N'Cơ Ho', 70),
('STUDENT_ETHNICITY', 'HRE', N'H''Rê', 80),
('STUDENT_ETHNICITY', 'MNONG', N'M''Nông', 90),
('STUDENT_ETHNICITY', 'XTIENG', N'Xtiêng', 100),
('STUDENT_ETHNICITY', 'GIE_TRIENG', N'Giẻ Triêng', 110),
('STUDENT_ETHNICITY', 'MA', N'Mạ', 120),
('STUDENT_ETHNICITY', 'CO', N'Co', 130),
('STUDENT_ETHNICITY', 'CHO_RO', N'Chơ Ro', 140),
('STUDENT_ETHNICITY', 'RO_MAM', N'Rơ Măm', 150),
('STUDENT_ETHNICITY', 'BRAU', N'Brâu', 160),
('STUDENT_ETHNICITY', 'BRU_VAN_KIEU', N'Bru - Vân Kiều', 170),
('STUDENT_ETHNICITY', 'CO_TU', N'Cơ Tu', 180),
('STUDENT_ETHNICITY', 'TA_OI', N'Tà Ôi', 190),
('STUDENT_ETHNICITY', 'KHO_MU', N'Khơ Mú', 200),
('STUDENT_ETHNICITY', 'XINH_MUN', N'Xinh Mun', 210),
('STUDENT_ETHNICITY', 'O_DU', N'Ơ Đu', 220),
('STUDENT_ETHNICITY', 'KHMER', N'Khmer', 230),
('STUDENT_ETHNICITY', 'KHANG', N'Kháng', 240),
('STUDENT_ETHNICITY', 'MANG', N'Mảng', 250),
('STUDENT_ETHNICITY', 'THAI', N'Thái', 260),
('STUDENT_ETHNICITY', 'TAY', N'Tày', 270),
('STUDENT_ETHNICITY', 'NUNG', N'Nùng', 280),
('STUDENT_ETHNICITY', 'SAN_CHAY', N'Sán Chay', 290),
('STUDENT_ETHNICITY', 'GIAY', N'Giáy', 300),
('STUDENT_ETHNICITY', 'LAO', N'Lào', 310),
('STUDENT_ETHNICITY', 'LU', N'Lự', 320),
('STUDENT_ETHNICITY', 'BO_Y', N'Bố Y', 330),
('STUDENT_ETHNICITY', 'LA_CHI', N'La Chí', 340),
('STUDENT_ETHNICITY', 'LA_HA', N'La Ha', 350),
('STUDENT_ETHNICITY', 'CO_LAO', N'Cờ Lao', 360),
('STUDENT_ETHNICITY', 'PU_PEO', N'Pu Péo', 370),
('STUDENT_ETHNICITY', 'HMONG', N'H''Mông', 380),
('STUDENT_ETHNICITY', 'PA_THEN', N'Pà Thẻn', 390),
('STUDENT_ETHNICITY', 'DAO', N'Dao', 400),
('STUDENT_ETHNICITY', 'GIA_RAI', N'Gia Rai', 410),
('STUDENT_ETHNICITY', 'EDE', N'Ê Đê', 420),
('STUDENT_ETHNICITY', 'CHAM', N'Chăm', 430),
('STUDENT_ETHNICITY', 'RA_GLAI', N'Ra Glai', 440),
('STUDENT_ETHNICITY', 'CHU_RU', N'Chu Ru', 450),
('STUDENT_ETHNICITY', 'HOA', N'Hoa', 460),
('STUDENT_ETHNICITY', 'SAN_DIU', N'Sán Dìu', 470),
('STUDENT_ETHNICITY', 'NGAI', N'Ngái', 480),
('STUDENT_ETHNICITY', 'HA_NHI', N'Hà Nhì', 490),
('STUDENT_ETHNICITY', 'PHU_LA', N'Phù Lá', 500),
('STUDENT_ETHNICITY', 'LA_HU', N'La Hủ', 510),
('STUDENT_ETHNICITY', 'LO_LO', N'Lô Lô', 520),
('STUDENT_ETHNICITY', 'CONG', N'Cống', 530),
('STUDENT_ETHNICITY', 'SI_LA', N'Si La', 540);

-- 6.4 Tình trạng hôn nhân (4 mục chuẩn)
INSERT INTO @StudentItems ([CatalogCode], [Code], [Name], [DisplayOrder]) VALUES
('STUDENT_MARITAL_STATUS', 'DOC_THAN', N'Độc thân', 10),
('STUDENT_MARITAL_STATUS', 'DAO_HON', N'Đã hôn nhân', 20),
('STUDENT_MARITAL_STATUS', 'GOA', N'Góa', 30),
('STUDENT_MARITAL_STATUS', 'LY_TAN', N'Ly tân', 40);

MERGE [dbo].[System_MasterDataItems] AS target
USING (
    SELECT i.[CatalogCode], i.[Code], i.[Name], i.[DisplayOrder], c.[Id] AS [CatalogId]
    FROM @StudentItems i
    JOIN [dbo].[System_MasterDataCatalogs] c ON c.[Code] = i.[CatalogCode]
) AS src
ON (target.[CatalogId] = src.[CatalogId] AND target.[Code] = src.[Code])
WHEN MATCHED THEN
    UPDATE SET
        target.[Name] = src.[Name],
        target.[DisplayOrder] = src.[DisplayOrder],
        target.[IsActive] = 1,
        target.[UpdatedAtUtc] = SYSUTCDATETIME()
WHEN NOT MATCHED THEN
    INSERT ([Id], [CatalogId], [Code], [Name], [DisplayOrder], [IsActive], [CreatedAtUtc])
    VALUES (NEWID(), src.[CatalogId], src.[Code], src.[Name], src.[DisplayOrder], 1, SYSUTCDATETIME());
GO

-- =========================================================================
-- PHẦN VII: PERMISSIONS — student.directory.view / student.directory.manage
-- =========================================================================
DECLARE @StudentPermissions TABLE (
    [Code] NVARCHAR(100),
    [Name] NVARCHAR(150),
    [Module] NVARCHAR(50),
    [Description] NVARCHAR(250)
);

INSERT INTO @StudentPermissions ([Code], [Name], [Module], [Description]) VALUES
('student.directory.view', N'Xem danh sách & chi tiết học viên', 'STUDENT', N'Quyền xem danh sách, chi tiết, tra cứu hồ sơ học viên theo Data Scope'),
('student.directory.manage', N'Quản lý hồ sơ học viên', 'STUDENT', N'Quyền thêm/sửa/liên kết/upload tài liệu hồ sơ học viên');

MERGE [dbo].[Identity_Permissions] AS target
USING @StudentPermissions AS src
ON (target.[Code] = src.[Code])
WHEN MATCHED THEN
    UPDATE SET
        target.[Name] = src.[Name],
        target.[Module] = src.[Module],
        target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Module], [Description], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Module], src.[Description], SYSUTCDATETIME());
GO

-- Cấp quyền cho nhóm ADMINISTRATORS — tra cứu theo Code, KHÔNG hardcode Id
DECLARE @AdminGroupId UNIQUEIDENTIFIER;
SELECT @AdminGroupId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS';

IF @AdminGroupId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Code] IN ('student.directory.view', 'student.directory.manage')
      AND NOT EXISTS (
          SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
          WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]
      );
END;
GO

-- =========================================================================
-- PHẦN VIII: MODULE / FEATURE REGISTRY + ACTION -> PERMISSION MAPPING
-- =========================================================================

-- 8.1 Module STUDENT (dùng cho cả Feature registry và OwnerModule của catalog)
IF NOT EXISTS (SELECT 1 FROM [dbo].[System_Modules] WHERE [Code] = 'STUDENT')
BEGIN
    INSERT INTO [dbo].[System_Modules] ([Id], [Code], [Name], [Description], [Version], [OrderIndex], [Icon], [Status], [IsActive], [CreatedAtUtc])
    VALUES (
        NEWID(),
        'STUDENT',
        N'Quản lý Học viên',
        N'Phân hệ quản lý danh bạ học viên: hồ sơ học vấn, địa chỉ, liên hệ khẩn cấp và tài liệu đính kèm',
        '1.0.0',
        35,
        'Users',
        'Active',
        1,
        SYSUTCDATETIME()
    );
END
ELSE
BEGIN
    UPDATE [dbo].[System_Modules]
    SET [Name] = N'Quản lý Học viên',
        [Description] = N'Phân hệ quản lý danh bạ học viên: hồ sơ học vấn, địa chỉ, liên hệ khẩn cấp và tài liệu đính kèm',
        [Status] = 'Active',
        [IsActive] = 1,
        [UpdatedAtUtc] = SYSUTCDATETIME()
    WHERE [Code] = 'STUDENT';
END;
GO

-- 8.2 Feature student.directory
MERGE [dbo].[System_Features] AS target
USING (
    SELECT
        m.[Id] AS [ResolvedModuleId],
        'student.directory' AS [Code],
        N'Danh sách học viên' AS [Name],
        N'Tra cứu và quản lý danh bạ học viên: hồ sơ học vấn, địa chỉ thường trú/tạm trú, liên hệ khẩn cấp, tài liệu đính kèm' AS [Description],
        'Screen' AS [FeatureType],
        '/students' AS [RoutePath],
        '/api/v1/students' AS [ApiEndpoint],
        'StudentDirectoryPage' AS [ComponentKey],
        'Users' AS [Icon],
        10 AS [OrderIndex],
        '["view", "create", "edit", "upload"]' AS [SupportedActions],
        'Active' AS [Status],
        'Student Operations Team' AS [OwnerTeam],
        'Confidential' AS [DataClassification]
    FROM [dbo].[System_Modules] m
    WHERE m.[Code] = 'STUDENT'
) AS src
ON (target.[Code] = src.[Code])
WHEN MATCHED THEN
    UPDATE SET
        target.[ModuleId] = src.[ResolvedModuleId],
        target.[Name] = src.[Name],
        target.[Description] = src.[Description],
        target.[FeatureType] = src.[FeatureType],
        target.[RoutePath] = src.[RoutePath],
        target.[ApiEndpoint] = src.[ApiEndpoint],
        target.[ComponentKey] = src.[ComponentKey],
        target.[Icon] = src.[Icon],
        target.[OrderIndex] = src.[OrderIndex],
        target.[SupportedActions] = src.[SupportedActions],
        target.[Status] = src.[Status],
        target.[OwnerTeam] = src.[OwnerTeam],
        target.[DataClassification] = src.[DataClassification],
        target.[IsEnabledGlobal] = 1,
        target.[UpdatedAtUtc] = SYSUTCDATETIME()
WHEN NOT MATCHED THEN
    INSERT ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey], [Icon], [OrderIndex], [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
    VALUES (NEWID(), src.[ResolvedModuleId], src.[Code], src.[Name], src.[Description], src.[FeatureType], src.[RoutePath], src.[ApiEndpoint], src.[ComponentKey], src.[Icon], src.[OrderIndex], src.[SupportedActions], src.[Status], src.[OwnerTeam], src.[DataClassification], 1, SYSUTCDATETIME());
GO

-- 8.3 Nới ràng buộc UNIQUE (FeatureId, PermissionCode) của System_FeatureActionPermissions
--     thành (FeatureId, ActionCode, PermissionCode) để cho phép nhiều action
--     (create/edit/upload) cùng trỏ về MỘT permission (student.directory.manage),
--     đúng như contract §2.3 yêu cầu. Không làm mất tính duy nhất thực chất.
-- 8.3 Nới ràng buộc UNIQUE (FeatureId, PermissionCode) của System_FeatureActionPermissions
--     thành UNIQUE (FeatureId, ActionCode, PermissionCode) để cho phép nhiều action
--     (create/edit/upload) cùng trỏ về MỘT permission (student.directory.manage),
--     đúng như contract §2.3 yêu cầu. Vẫn giữ tính duy nhất thực chất và
--     không xung đột với UQ_System_FeatureActionPermissions_Action (FeatureId, ActionCode).
IF EXISTS (
    SELECT 1
    FROM sys.key_constraints kc
    JOIN sys.index_columns ic
      ON ic.[object_id] = kc.[parent_object_id] AND ic.[index_id] = kc.[unique_index_id]
    JOIN sys.columns c
      ON c.[object_id] = ic.[object_id] AND c.[column_id] = ic.[column_id]
    WHERE kc.[parent_object_id] = OBJECT_ID('dbo.System_FeatureActionPermissions')
      AND kc.[name] = 'UQ_System_FeatureActionPermissions_Perm'
      AND c.[name] = 'PermissionCode'
      AND ic.[key_ordinal] = 2
)
BEGIN
    ALTER TABLE [dbo].[System_FeatureActionPermissions]
        DROP CONSTRAINT [UQ_System_FeatureActionPermissions_Perm];

    ALTER TABLE [dbo].[System_FeatureActionPermissions]
        ADD CONSTRAINT [UQ_System_FeatureActionPermissions_Perm]
        UNIQUE NONCLUSTERED ([FeatureId] ASC, [ActionCode] ASC, [PermissionCode] ASC);
END;
GO

-- 8.4 Mapping Action -> Permission cho feature student.directory
DECLARE @StudentActionMappings TABLE (
    [FeatureCode] NVARCHAR(100),
    [ActionCode] NVARCHAR(50),
    [ActionName] NVARCHAR(100),
    [PermissionCode] NVARCHAR(100),
    [Description] NVARCHAR(500)
);

INSERT INTO @StudentActionMappings ([FeatureCode], [ActionCode], [ActionName], [PermissionCode], [Description]) VALUES
('student.directory', 'view', N'Xem học viên', 'student.directory.view', N'Xem danh sách & chi tiết học viên'),
('student.directory', 'create', N'Tạo học viên', 'student.directory.manage', N'Tạo mới hồ sơ học viên'),
('student.directory', 'edit', N'Sửa hồ sơ học viên', 'student.directory.manage', N'Cập nhật hồ sơ học viên'),
('student.directory', 'upload', N'Đính kèm tài liệu', 'student.directory.manage', N'Tải lên / gỡ tài liệu đính kèm của học viên');

MERGE [dbo].[System_FeatureActionPermissions] AS target
USING (
    SELECT
        m.[ActionCode],
        m.[ActionName],
        m.[PermissionCode],
        m.[Description],
        f.[Id] AS [FeatureId],
        p.[Id] AS [PermissionId]
    FROM @StudentActionMappings m
    JOIN [dbo].[System_Features] f ON f.[Code] = m.[FeatureCode]
    JOIN [dbo].[Identity_Permissions] p ON p.[Code] = m.[PermissionCode]
) AS src
ON (target.[FeatureId] = src.[FeatureId] AND target.[ActionCode] = src.[ActionCode])
WHEN MATCHED THEN
    UPDATE SET
        target.[ActionName] = src.[ActionName],
        target.[PermissionCode] = src.[PermissionCode],
        target.[PermissionId] = src.[PermissionId],
        target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Id], [FeatureId], [ActionCode], [ActionName], [PermissionCode], [PermissionId], [Description], [IsDefault], [CreatedAtUtc])
    VALUES (NEWID(), src.[FeatureId], src.[ActionCode], src.[ActionName], src.[PermissionCode], src.[PermissionId], src.[Description], 1, SYSUTCDATETIME());
GO

-- =========================================================================
-- PHẦN IX: STORED PROCEDURES (READ-SIDE)
-- Quy tắc chung:
--   * @CurrentUserId bắt buộc, NULL => trả về rỗng (fail-closed)
--   * KHÔNG dùng NOLOCK
--   * Scope: nhóm ADMINISTRATORS (Code) => Global; ngược lại lấy
--     ScopeLegalEntityId từ Identity_UserGroupMembers cho nhóm có
--     permission student.directory.view / student.directory.manage
--   * PII masking phone/email khi user KHÔNG có party.pii.view
--   * Tên địa lý lấy từ System_GeographyUnitVersions (snapshot theo version)
--   * ORDER BY whitelist tuyệt đối bằng CASE WHEN, KHÔNG ghép chuỗi SQL
-- =========================================================================

-- -------------------------------------------------------------------------
-- 9.1 sp_Student_Directory_GetPagedList
-- -------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @Status NVARCHAR(30) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @SortBy NVARCHAR(50) = 'FullName',
    @SortOrder NVARCHAR(4) = 'ASC',
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    -- FAIL-CLOSED: bắt buộc @CurrentUserId
    IF @CurrentUserId IS NULL
    BEGIN
        SET @TotalCount = 0;
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId],
            CAST(NULL AS NVARCHAR(50)) AS [Code],
            CAST(NULL AS NVARCHAR(200)) AS [FullName],
            CAST(NULL AS DATE) AS [DateOfBirth],
            CAST(NULL AS NVARCHAR(10)) AS [Gender],
            CAST(NULL AS NVARCHAR(50)) AS [PrimaryPhone],
            CAST(NULL AS NVARCHAR(250)) AS [PrimaryEmail],
            CAST(NULL AS NVARCHAR(200)) AS [EducationLevelName],
            CAST(NULL AS NVARCHAR(200)) AS [DegreeName],
            CAST(NULL AS NVARCHAR(200)) AS [PermanentProvinceName],
            CAST(NULL AS NVARCHAR(200)) AS [BranchName],
            CAST(NULL AS DATE) AS [LastContactDate],
            CAST(NULL AS NVARCHAR(30)) AS [Status],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId],
            CAST(NULL AS NVARCHAR(200)) AS [LegalEntityName],
            CAST(NULL AS VARBINARY(8)) AS [RowVersion],
            CAST(0 AS INT) AS [TotalCount];
        RETURN;
    END;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');
    IF @SortOrder IS NULL OR UPPER(@SortOrder) <> 'DESC' SET @SortOrder = 'ASC';

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    -- Quyền admin (theo Code) => Global scope + được xem PII
    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @HasPiiAccess BIT = 0;

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId
          AND ug.[Code] = 'ADMINISTRATORS'
          AND ug.[IsActive] = 1
    )
    BEGIN
        SET @HasGlobalScope = 1;
        SET @HasPiiAccess = 1;
    END;

    IF @HasPiiAccess = 0
    BEGIN
        IF EXISTS (
            SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
            JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
            JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
            JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
            WHERE ugm.[UserId] = @CurrentUserId
              AND p.[Code] = 'party.pii.view'
        )
        BEGIN
            SET @HasPiiAccess = 1;
        END;
    END;

    -- Tập pháp nhân được cấp quyền xem danh bạ học viên
    DECLARE @AllowedLegalEntities TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);

    IF @HasGlobalScope = 0
    BEGIN
        IF EXISTS (
            SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
            JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
            JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
            JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
            WHERE ugm.[UserId] = @CurrentUserId
              AND p.[Code] IN ('student.directory.view', 'student.directory.manage')
              AND ug.[ScopeType] = 'Global'
        )
        BEGIN
            SET @HasGlobalScope = 1;
        END;
    END;

    IF @HasGlobalScope = 0
    BEGIN
        INSERT INTO @AllowedLegalEntities ([LegalEntityId])
        SELECT DISTINCT ugm.[ScopeLegalEntityId]
        FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ugm.[UserGroupId]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
        WHERE ugm.[UserId] = @CurrentUserId
          AND p.[Code] IN ('student.directory.view', 'student.directory.manage')
          AND ugm.[ScopeLegalEntityId] IS NOT NULL;

        -- FAIL-CLOSED: không có scope pháp nhân nào => trả về rỗng
        IF NOT EXISTS (SELECT 1 FROM @AllowedLegalEntities)
        BEGIN
            SET @TotalCount = 0;
            SELECT TOP 0
                CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId],
                CAST(NULL AS NVARCHAR(50)) AS [Code],
                CAST(NULL AS NVARCHAR(200)) AS [FullName],
                CAST(NULL AS DATE) AS [DateOfBirth],
                CAST(NULL AS NVARCHAR(10)) AS [Gender],
                CAST(NULL AS NVARCHAR(50)) AS [PrimaryPhone],
                CAST(NULL AS NVARCHAR(250)) AS [PrimaryEmail],
                CAST(NULL AS NVARCHAR(200)) AS [EducationLevelName],
                CAST(NULL AS NVARCHAR(200)) AS [DegreeName],
                CAST(NULL AS NVARCHAR(200)) AS [PermanentProvinceName],
                CAST(NULL AS NVARCHAR(200)) AS [BranchName],
                CAST(NULL AS DATE) AS [LastContactDate],
                CAST(NULL AS NVARCHAR(30)) AS [Status],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId],
                CAST(NULL AS NVARCHAR(200)) AS [LegalEntityName],
                CAST(NULL AS VARBINARY(8)) AS [RowVersion],
                CAST(0 AS INT) AS [TotalCount];
            RETURN;
        END;
    END;

    -- Tập dữ liệu đã lọc (tính TotalCount và phân trang trên cùng một tập)
    SELECT
        p.[Id] AS [PartyId],
        p.[Code] AS [Code],
        p.[Status] AS [Status],
        (per.[LastName] + N' ' + per.[FirstName]) AS [FullName],
        per.[DateOfBirth] AS [DateOfBirth],
        per.[Gender] AS [Gender],
        ph.[RawPhone] AS [RawPhone],
        em.[RawEmail] AS [RawEmail],
        edu.[Name] AS [EducationLevelName],
        deg.[Name] AS [DegreeName],
        pv.[Name] AS [PermanentProvinceName],
        br.[Name] AS [BranchName],
        prof.[LastContactDate] AS [LastContactDate],
        prof.[LegalEntityId] AS [LegalEntityId],
        le.[Name] AS [LegalEntityName],
        prof.[RowVersion] AS [RowVersion],
        prof.[CreatedAtUtc] AS [CreatedAtUtc]
    INTO #StudentDirectoryRows
    FROM [dbo].[Std_StudentProfiles] prof
    JOIN [dbo].[Party_Parties] p ON p.[Id] = prof.[PartyId] AND p.[IsDeleted] = 0
    LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
    LEFT JOIN [dbo].[System_MasterDataItems] edu ON edu.[Id] = prof.[EducationLevelItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] deg ON deg.[Id] = prof.[DegreeItemId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = prof.[LegalEntityId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = prof.[BranchId]
    LEFT JOIN [dbo].[Std_StudentAddresses] pa
           ON pa.[PartyId] = p.[Id] AND pa.[AddressType] = 'Permanent' AND pa.[IsDeleted] = 0
    LEFT JOIN [dbo].[System_GeographyUnitVersions] pv ON pv.[Id] = pa.[ProvinceUnitVersionId]
    OUTER APPLY (
        SELECT TOP 1 cm.[Value] AS [RawPhone]
        FROM [dbo].[Party_PartyContactMethods] cm
        WHERE cm.[PartyId] = p.[Id] AND cm.[ContactType] = 'Phone' AND cm.[IsPrimary] = 1
        ORDER BY cm.[CreatedAtUtc] DESC
    ) ph
    OUTER APPLY (
        SELECT TOP 1 cm.[Value] AS [RawEmail]
        FROM [dbo].[Party_PartyContactMethods] cm
        WHERE cm.[PartyId] = p.[Id] AND cm.[ContactType] = 'Email' AND cm.[IsPrimary] = 1
        ORDER BY cm.[CreatedAtUtc] DESC
    ) em
    WHERE prof.[IsDeleted] = 0
      AND (@Status IS NULL OR p.[Status] = @Status)
      AND (@LegalEntityId IS NULL OR prof.[LegalEntityId] = @LegalEntityId)
      AND (@BranchId IS NULL OR prof.[BranchId] = @BranchId)
      AND (@HasGlobalScope = 1 OR prof.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @AllowedLegalEntities))
      AND (
            @SearchTerm IS NULL
            OR p.[Code] LIKE N'%' + @SearchTerm + N'%'
            OR per.[FirstName] LIKE N'%' + @SearchTerm + N'%'
            OR per.[LastName] LIKE N'%' + @SearchTerm + N'%'
            OR (per.[LastName] + N' ' + per.[FirstName]) LIKE N'%' + @SearchTerm + N'%'
            OR EXISTS (
                SELECT 1 FROM [dbo].[Party_PartyContactMethods] cm2
                WHERE cm2.[PartyId] = p.[Id]
                  AND cm2.[Value] LIKE N'%' + @SearchTerm + N'%'
            )
      );

    SELECT @TotalCount = COUNT(1) FROM #StudentDirectoryRows;

    SELECT
        r.[PartyId],
        r.[Code],
        r.[FullName],
        r.[DateOfBirth],
        r.[Gender],
        CASE
            WHEN @HasPiiAccess = 1 OR r.[RawPhone] IS NULL THEN r.[RawPhone]
            WHEN LEN(r.[RawPhone]) <= 6 THEN N'***' + RIGHT(r.[RawPhone], 3)
            ELSE LEFT(r.[RawPhone], 3) + N'***' + RIGHT(r.[RawPhone], 3)
        END AS [PrimaryPhone],
        CASE
            WHEN @HasPiiAccess = 1 OR r.[RawEmail] IS NULL THEN r.[RawEmail]
            WHEN CHARINDEX(N'@', r.[RawEmail]) > 2
                THEN LEFT(r.[RawEmail], 2) + N'***@' + SUBSTRING(r.[RawEmail], CHARINDEX(N'@', r.[RawEmail]) + 1, 200)
            ELSE N'***'
        END AS [PrimaryEmail],
        r.[EducationLevelName],
        r.[DegreeName],
        r.[PermanentProvinceName],
        r.[BranchName],
        r.[LastContactDate],
        r.[Status],
        r.[LegalEntityId],
        r.[LegalEntityName],
        r.[RowVersion],
        @TotalCount AS [TotalCount]
    FROM #StudentDirectoryRows r
    ORDER BY
        CASE WHEN @SortBy = 'Code' AND @SortOrder = 'ASC' THEN r.[Code] END ASC,
        CASE WHEN @SortBy = 'Code' AND @SortOrder = 'DESC' THEN r.[Code] END DESC,
        CASE WHEN @SortBy = 'FullName' AND @SortOrder = 'ASC' THEN r.[FullName] END ASC,
        CASE WHEN @SortBy = 'FullName' AND @SortOrder = 'DESC' THEN r.[FullName] END DESC,
        CASE WHEN @SortBy = 'DateOfBirth' AND @SortOrder = 'ASC' THEN r.[DateOfBirth] END ASC,
        CASE WHEN @SortBy = 'DateOfBirth' AND @SortOrder = 'DESC' THEN r.[DateOfBirth] END DESC,
        CASE WHEN @SortBy = 'LastContactDate' AND @SortOrder = 'ASC' THEN r.[LastContactDate] END ASC,
        CASE WHEN @SortBy = 'LastContactDate' AND @SortOrder = 'DESC' THEN r.[LastContactDate] END DESC,
        CASE WHEN @SortBy = 'Status' AND @SortOrder = 'ASC' THEN r.[Status] END ASC,
        CASE WHEN @SortBy = 'Status' AND @SortOrder = 'DESC' THEN r.[Status] END DESC,
        CASE WHEN @SortBy = 'LegalEntityName' AND @SortOrder = 'ASC' THEN r.[LegalEntityName] END ASC,
        CASE WHEN @SortBy = 'LegalEntityName' AND @SortOrder = 'DESC' THEN r.[LegalEntityName] END DESC,
        CASE WHEN @SortBy = 'CreatedAtUtc' AND @SortOrder = 'ASC' THEN r.[CreatedAtUtc] END ASC,
        CASE WHEN @SortBy = 'CreatedAtUtc' AND @SortOrder = 'DESC' THEN r.[CreatedAtUtc] END DESC,
        r.[FullName] ASC,
        r.[PartyId] ASC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;

    DROP TABLE #StudentDirectoryRows;
END;
GO

-- -------------------------------------------------------------------------
-- 9.2 sp_Student_Directory_GetByPartyId
--     Trả về 1 result set duy nhất chứa đầy đủ StudentDirectoryDetailDto
--     (địa chỉ thường trú / tạm trú được trải phẳng theo tiền tố
--      Permanent* / Temporary* để map về object lồng nhau ở tầng Application)
-- -------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetByPartyId]
    @PartyId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL OR @PartyId IS NULL
    BEGIN
        SET @TotalCount = 0;
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId],
            CAST(NULL AS NVARCHAR(50)) AS [Code],
            CAST(NULL AS NVARCHAR(30)) AS [Status],
            CAST(NULL AS VARBINARY(8)) AS [RowVersion],
            CAST(NULL AS NVARCHAR(100)) AS [FirstName],
            CAST(NULL AS NVARCHAR(100)) AS [LastName],
            CAST(NULL AS NVARCHAR(200)) AS [FullName],
            CAST(NULL AS DATE) AS [DateOfBirth],
            CAST(NULL AS NVARCHAR(10)) AS [Gender],
            CAST(NULL AS NVARCHAR(50)) AS [Nationality],
            CAST(NULL AS NVARCHAR(50)) AS [PrimaryPhone],
            CAST(NULL AS NVARCHAR(250)) AS [PrimaryEmail],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [EducationLevelItemId],
            CAST(NULL AS NVARCHAR(200)) AS [EducationLevelName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [DegreeItemId],
            CAST(NULL AS NVARCHAR(200)) AS [DegreeName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [SchoolItemId],
            CAST(NULL AS NVARCHAR(200)) AS [SchoolName],
            CAST(NULL AS NVARCHAR(2000)) AS [AdditionalCertificates],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [EthnicityItemId],
            CAST(NULL AS NVARCHAR(200)) AS [EthnicityName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [MaritalStatusItemId],
            CAST(NULL AS NVARCHAR(200)) AS [MaritalStatusName],
            CAST(NULL AS DATE) AS [LastContactDate],
            CAST(NULL AS NVARCHAR(200)) AS [EmergencyContact1Name],
            CAST(NULL AS NVARCHAR(50)) AS [EmergencyContact1Phone],
            CAST(NULL AS NVARCHAR(200)) AS [EmergencyContact2Name],
            CAST(NULL AS NVARCHAR(50)) AS [EmergencyContact2Phone],
            CAST(NULL AS NVARCHAR(MAX)) AS [Notes],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [PermanentProvinceUnitId],
            CAST(NULL AS NVARCHAR(200)) AS [PermanentProvinceName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [PermanentWardUnitId],
            CAST(NULL AS NVARCHAR(200)) AS [PermanentWardName],
            CAST(NULL AS NVARCHAR(500)) AS [PermanentAddressDetail],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [TemporaryProvinceUnitId],
            CAST(NULL AS NVARCHAR(200)) AS [TemporaryProvinceName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [TemporaryWardUnitId],
            CAST(NULL AS NVARCHAR(200)) AS [TemporaryWardName],
            CAST(NULL AS NVARCHAR(500)) AS [TemporaryAddressDetail],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId],
            CAST(NULL AS NVARCHAR(200)) AS [LegalEntityName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [BusinessUnitId],
            CAST(NULL AS NVARCHAR(200)) AS [BusinessUnitName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [BranchId],
            CAST(NULL AS NVARCHAR(200)) AS [BranchName],
            CAST(NULL AS DATETIME2(7)) AS [CreatedAtUtc],
            CAST(NULL AS DATETIME2(7)) AS [UpdatedAtUtc],
            CAST(0 AS INT) AS [TotalCount];
        RETURN;
    END;

    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @HasPiiAccess BIT = 0;

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId
          AND ug.[Code] = 'ADMINISTRATORS'
          AND ug.[IsActive] = 1
    )
    BEGIN
        SET @HasGlobalScope = 1;
        SET @HasPiiAccess = 1;
    END;

    IF @HasPiiAccess = 0
    BEGIN
        IF EXISTS (
            SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
            JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ugm.[UserGroupId]
            JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
            WHERE ugm.[UserId] = @CurrentUserId AND p.[Code] = 'party.pii.view'
        )
        BEGIN
            SET @HasPiiAccess = 1;
        END;
    END;

    DECLARE @AllowedLegalEntities TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);

    IF @HasGlobalScope = 0
    BEGIN
        IF EXISTS (
            SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
            JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
            JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
            JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
            WHERE ugm.[UserId] = @CurrentUserId
              AND p.[Code] IN ('student.directory.view', 'student.directory.manage')
              AND ug.[ScopeType] = 'Global'
        )
        BEGIN
            SET @HasGlobalScope = 1;
        END;
    END;

    IF @HasGlobalScope = 0
    BEGIN
        INSERT INTO @AllowedLegalEntities ([LegalEntityId])
        SELECT DISTINCT ugm.[ScopeLegalEntityId]
        FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ugm.[UserGroupId]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
        WHERE ugm.[UserId] = @CurrentUserId
          AND p.[Code] IN ('student.directory.view', 'student.directory.manage')
          AND ugm.[ScopeLegalEntityId] IS NOT NULL;

        IF NOT EXISTS (SELECT 1 FROM @AllowedLegalEntities)
        BEGIN
            SET @TotalCount = 0;
            SELECT TOP 0
                CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId],
                CAST(NULL AS NVARCHAR(50)) AS [Code],
                CAST(NULL AS NVARCHAR(30)) AS [Status],
                CAST(NULL AS VARBINARY(8)) AS [RowVersion],
                CAST(NULL AS NVARCHAR(100)) AS [FirstName],
                CAST(NULL AS NVARCHAR(100)) AS [LastName],
                CAST(NULL AS NVARCHAR(200)) AS [FullName],
                CAST(NULL AS DATE) AS [DateOfBirth],
                CAST(NULL AS NVARCHAR(10)) AS [Gender],
                CAST(NULL AS NVARCHAR(50)) AS [Nationality],
                CAST(NULL AS NVARCHAR(50)) AS [PrimaryPhone],
                CAST(NULL AS NVARCHAR(250)) AS [PrimaryEmail],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [EducationLevelItemId],
                CAST(NULL AS NVARCHAR(200)) AS [EducationLevelName],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [DegreeItemId],
                CAST(NULL AS NVARCHAR(200)) AS [DegreeName],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [SchoolItemId],
                CAST(NULL AS NVARCHAR(200)) AS [SchoolName],
                CAST(NULL AS NVARCHAR(2000)) AS [AdditionalCertificates],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [EthnicityItemId],
                CAST(NULL AS NVARCHAR(200)) AS [EthnicityName],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [MaritalStatusItemId],
                CAST(NULL AS NVARCHAR(200)) AS [MaritalStatusName],
                CAST(NULL AS DATE) AS [LastContactDate],
                CAST(NULL AS NVARCHAR(200)) AS [EmergencyContact1Name],
                CAST(NULL AS NVARCHAR(50)) AS [EmergencyContact1Phone],
                CAST(NULL AS NVARCHAR(200)) AS [EmergencyContact2Name],
                CAST(NULL AS NVARCHAR(50)) AS [EmergencyContact2Phone],
                CAST(NULL AS NVARCHAR(MAX)) AS [Notes],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [PermanentProvinceUnitId],
                CAST(NULL AS NVARCHAR(200)) AS [PermanentProvinceName],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [PermanentWardUnitId],
                CAST(NULL AS NVARCHAR(200)) AS [PermanentWardName],
                CAST(NULL AS NVARCHAR(500)) AS [PermanentAddressDetail],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [TemporaryProvinceUnitId],
                CAST(NULL AS NVARCHAR(200)) AS [TemporaryProvinceName],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [TemporaryWardUnitId],
                CAST(NULL AS NVARCHAR(200)) AS [TemporaryWardName],
                CAST(NULL AS NVARCHAR(500)) AS [TemporaryAddressDetail],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId],
                CAST(NULL AS NVARCHAR(200)) AS [LegalEntityName],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [BusinessUnitId],
                CAST(NULL AS NVARCHAR(200)) AS [BusinessUnitName],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [BranchId],
                CAST(NULL AS NVARCHAR(200)) AS [BranchName],
                CAST(NULL AS DATETIME2(7)) AS [CreatedAtUtc],
                CAST(NULL AS DATETIME2(7)) AS [UpdatedAtUtc],
                CAST(0 AS INT) AS [TotalCount];
            RETURN;
        END;
    END;

    SELECT
        p.[Id] AS [PartyId],
        p.[Code] AS [Code],
        p.[Status] AS [Status],
        prof.[RowVersion] AS [RowVersion],
        per.[FirstName] AS [FirstName],
        per.[LastName] AS [LastName],
        (per.[LastName] + N' ' + per.[FirstName]) AS [FullName],
        per.[DateOfBirth] AS [DateOfBirth],
        per.[Gender] AS [Gender],
        per.[Nationality] AS [Nationality],
        CASE
            WHEN @HasPiiAccess = 1 OR ph.[RawPhone] IS NULL THEN ph.[RawPhone]
            WHEN LEN(ph.[RawPhone]) <= 6 THEN N'***' + RIGHT(ph.[RawPhone], 3)
            ELSE LEFT(ph.[RawPhone], 3) + N'***' + RIGHT(ph.[RawPhone], 3)
        END AS [PrimaryPhone],
        CASE
            WHEN @HasPiiAccess = 1 OR em.[RawEmail] IS NULL THEN em.[RawEmail]
            WHEN CHARINDEX(N'@', em.[RawEmail]) > 2
                THEN LEFT(em.[RawEmail], 2) + N'***@' + SUBSTRING(em.[RawEmail], CHARINDEX(N'@', em.[RawEmail]) + 1, 200)
            ELSE N'***'
        END AS [PrimaryEmail],
        prof.[EducationLevelItemId] AS [EducationLevelItemId],
        edu.[Name] AS [EducationLevelName],
        prof.[DegreeItemId] AS [DegreeItemId],
        deg.[Name] AS [DegreeName],
        prof.[SchoolItemId] AS [SchoolItemId],
        sch.[Name] AS [SchoolName],
        prof.[AdditionalCertificates] AS [AdditionalCertificates],
        prof.[EthnicityItemId] AS [EthnicityItemId],
        eth.[Name] AS [EthnicityName],
        prof.[MaritalStatusItemId] AS [MaritalStatusItemId],
        ms.[Name] AS [MaritalStatusName],
        prof.[LastContactDate] AS [LastContactDate],
        prof.[EmergencyContact1Name] AS [EmergencyContact1Name],
        prof.[EmergencyContact1Phone] AS [EmergencyContact1Phone],
        prof.[EmergencyContact2Name] AS [EmergencyContact2Name],
        prof.[EmergencyContact2Phone] AS [EmergencyContact2Phone],
        prof.[Notes] AS [Notes],
        pa.[ProvinceUnitId] AS [PermanentProvinceUnitId],
        pv.[Name] AS [PermanentProvinceName],
        pa.[WardUnitId] AS [PermanentWardUnitId],
        wv.[Name] AS [PermanentWardName],
        pa.[Detail] AS [PermanentAddressDetail],
        ta.[ProvinceUnitId] AS [TemporaryProvinceUnitId],
        tv.[Name] AS [TemporaryProvinceName],
        ta.[WardUnitId] AS [TemporaryWardUnitId],
        twv.[Name] AS [TemporaryWardName],
        ta.[Detail] AS [TemporaryAddressDetail],
        prof.[LegalEntityId] AS [LegalEntityId],
        le.[Name] AS [LegalEntityName],
        prof.[BusinessUnitId] AS [BusinessUnitId],
        bu.[Name] AS [BusinessUnitName],
        prof.[BranchId] AS [BranchId],
        br.[Name] AS [BranchName],
        prof.[CreatedAtUtc] AS [CreatedAtUtc],
        prof.[UpdatedAtUtc] AS [UpdatedAtUtc],
        1 AS [TotalCount]
    FROM [dbo].[Std_StudentProfiles] prof
    JOIN [dbo].[Party_Parties] p ON p.[Id] = prof.[PartyId] AND p.[IsDeleted] = 0
    LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
    LEFT JOIN [dbo].[System_MasterDataItems] edu ON edu.[Id] = prof.[EducationLevelItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] deg ON deg.[Id] = prof.[DegreeItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] sch ON sch.[Id] = prof.[SchoolItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] eth ON eth.[Id] = prof.[EthnicityItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] ms ON ms.[Id] = prof.[MaritalStatusItemId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = prof.[LegalEntityId]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = prof.[BusinessUnitId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = prof.[BranchId]
    LEFT JOIN [dbo].[Std_StudentAddresses] pa
           ON pa.[PartyId] = p.[Id] AND pa.[AddressType] = 'Permanent' AND pa.[IsDeleted] = 0
    LEFT JOIN [dbo].[System_GeographyUnitVersions] pv ON pv.[Id] = pa.[ProvinceUnitVersionId]
    LEFT JOIN [dbo].[System_GeographyUnitVersions] wv ON wv.[Id] = pa.[WardUnitVersionId]
    LEFT JOIN [dbo].[Std_StudentAddresses] ta
           ON ta.[PartyId] = p.[Id] AND ta.[AddressType] = 'Temporary' AND ta.[IsDeleted] = 0
    LEFT JOIN [dbo].[System_GeographyUnitVersions] tv ON tv.[Id] = ta.[ProvinceUnitVersionId]
    LEFT JOIN [dbo].[System_GeographyUnitVersions] twv ON twv.[Id] = ta.[WardUnitVersionId]
    OUTER APPLY (
        SELECT TOP 1 cm.[Value] AS [RawPhone]
        FROM [dbo].[Party_PartyContactMethods] cm
        WHERE cm.[PartyId] = p.[Id] AND cm.[ContactType] = 'Phone' AND cm.[IsPrimary] = 1
        ORDER BY cm.[CreatedAtUtc] DESC
    ) ph
    OUTER APPLY (
        SELECT TOP 1 cm.[Value] AS [RawEmail]
        FROM [dbo].[Party_PartyContactMethods] cm
        WHERE cm.[PartyId] = p.[Id] AND cm.[ContactType] = 'Email' AND cm.[IsPrimary] = 1
        ORDER BY cm.[CreatedAtUtc] DESC
    ) em
    WHERE prof.[IsDeleted] = 0
      AND (@HasGlobalScope = 1 OR prof.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @AllowedLegalEntities));

    SET @TotalCount = @@ROWCOUNT;
END;
GO

-- -------------------------------------------------------------------------
-- 9.3 sp_Student_Directory_Lookup
--     Tra cứu nhanh Party (người) để liên kết / chọn trong ô DataGrid.
-- -------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_Lookup]
    @SearchTerm NVARCHAR(100) = NULL,
    @Limit INT = 20,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL
    BEGIN
        SET @TotalCount = 0;
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId],
            CAST(NULL AS NVARCHAR(50)) AS [Code],
            CAST(NULL AS NVARCHAR(200)) AS [FullName],
            CAST(NULL AS DATE) AS [DateOfBirth],
            CAST(NULL AS NVARCHAR(30)) AS [Status],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId],
            CAST(NULL AS NVARCHAR(200)) AS [LegalEntityName],
            CAST(0 AS BIT) AS [IsAlreadyStudent],
            CAST(0 AS INT) AS [TotalCount];
        RETURN;
    END;

    IF @Limit < 1 SET @Limit = 20;
    IF @Limit > 100 SET @Limit = 100;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');

    DECLARE @HasGlobalScope BIT = 0;

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId
          AND ug.[Code] = 'ADMINISTRATORS'
          AND ug.[IsActive] = 1
    )
    BEGIN
        SET @HasGlobalScope = 1;
    END;

    DECLARE @AllowedLegalEntities TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);

    IF @HasGlobalScope = 0
    BEGIN
        IF EXISTS (
            SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
            JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
            JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
            JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
            WHERE ugm.[UserId] = @CurrentUserId
              AND p.[Code] IN ('student.directory.view', 'student.directory.manage')
              AND ug.[ScopeType] = 'Global'
        )
        BEGIN
            SET @HasGlobalScope = 1;
        END;
    END;

    IF @HasGlobalScope = 0
    BEGIN
        INSERT INTO @AllowedLegalEntities ([LegalEntityId])
        SELECT DISTINCT ugm.[ScopeLegalEntityId]
        FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ugm.[UserGroupId]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
        WHERE ugm.[UserId] = @CurrentUserId
          AND p.[Code] IN ('student.directory.view', 'student.directory.manage')
          AND ugm.[ScopeLegalEntityId] IS NOT NULL;

        IF NOT EXISTS (SELECT 1 FROM @AllowedLegalEntities)
        BEGIN
            SET @TotalCount = 0;
            SELECT TOP 0
                CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId],
                CAST(NULL AS NVARCHAR(50)) AS [Code],
                CAST(NULL AS NVARCHAR(200)) AS [FullName],
                CAST(NULL AS DATE) AS [DateOfBirth],
                CAST(NULL AS NVARCHAR(30)) AS [Status],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId],
                CAST(NULL AS NVARCHAR(200)) AS [LegalEntityName],
                CAST(0 AS BIT) AS [IsAlreadyStudent],
                CAST(0 AS INT) AS [TotalCount];
            RETURN;
        END;
    END;

    SELECT
        p.[Id] AS [PartyId],
        p.[Code] AS [Code],
        (per.[LastName] + N' ' + per.[FirstName]) AS [FullName],
        per.[DateOfBirth] AS [DateOfBirth],
        p.[Status] AS [Status],
        le.[Id] AS [LegalEntityId],
        le.[Name] AS [LegalEntityName],
        CAST(CASE WHEN EXISTS (
            SELECT 1 FROM [dbo].[Std_StudentProfiles] sp2 WHERE sp2.[PartyId] = p.[Id] AND sp2.[IsDeleted] = 0
        ) THEN 1 ELSE 0 END AS BIT) AS [IsAlreadyStudent]
    INTO #StudentLookupRows
    FROM [dbo].[Party_Parties] p
    LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
    LEFT JOIN [dbo].[Party_PartyRoles] pr ON pr.[PartyId] = p.[Id] AND pr.[IsActive] = 1
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = pr.[LegalEntityId]
    WHERE p.[IsDeleted] = 0
      AND (@HasGlobalScope = 1 OR pr.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @AllowedLegalEntities))
      AND (
            @SearchTerm IS NULL
            OR p.[Code] LIKE N'%' + @SearchTerm + N'%'
            OR per.[FirstName] LIKE N'%' + @SearchTerm + N'%'
            OR per.[LastName] LIKE N'%' + @SearchTerm + N'%'
            OR (per.[LastName] + N' ' + per.[FirstName]) LIKE N'%' + @SearchTerm + N'%'
      )
    GROUP BY p.[Id], p.[Code], per.[LastName], per.[FirstName], per.[DateOfBirth], p.[Status], le.[Id], le.[Name];

    SELECT @TotalCount = COUNT(1) FROM #StudentLookupRows;

    SELECT
        r.[PartyId],
        r.[Code],
        r.[FullName],
        r.[DateOfBirth],
        r.[Status],
        r.[LegalEntityId],
        r.[LegalEntityName],
        r.[IsAlreadyStudent],
        @TotalCount AS [TotalCount]
    FROM #StudentLookupRows r
    ORDER BY r.[FullName] ASC, r.[Code] ASC
    OFFSET 0 ROWS FETCH NEXT @Limit ROWS ONLY;

    DROP TABLE #StudentLookupRows;
END;
GO

-- -------------------------------------------------------------------------
-- 9.4 sp_Student_Directory_GetDocuments
-- -------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetDocuments]
    @PartyId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL OR @PartyId IS NULL
    BEGIN
        SET @TotalCount = 0;
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [DocumentId],
            CAST(NULL AS NVARCHAR(250)) AS [Title],
            CAST(NULL AS NVARCHAR(250)) AS [OriginalFileName],
            CAST(NULL AS NVARCHAR(100)) AS [ContentType],
            CAST(NULL AS BIGINT) AS [FileSizeBytes],
            CAST(NULL AS NVARCHAR(64)) AS [Sha256Checksum],
            CAST(NULL AS NVARCHAR(50)) AS [DocumentCategory],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [LinkedByUserId],
            CAST(NULL AS DATETIME2(7)) AS [LinkedAtUtc],
            CAST(0 AS INT) AS [TotalCount];
        RETURN;
    END;

    DECLARE @HasGlobalScope BIT = 0;

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId
          AND ug.[Code] = 'ADMINISTRATORS'
          AND ug.[IsActive] = 1
    )
    BEGIN
        SET @HasGlobalScope = 1;
    END;

    DECLARE @AllowedLegalEntities TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);

    IF @HasGlobalScope = 0
    BEGIN
        IF EXISTS (
            SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
            JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
            JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
            JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
            WHERE ugm.[UserId] = @CurrentUserId
              AND p.[Code] IN ('student.directory.view', 'student.directory.manage')
              AND ug.[ScopeType] = 'Global'
        )
        BEGIN
            SET @HasGlobalScope = 1;
        END;
    END;

    IF @HasGlobalScope = 0
    BEGIN
        INSERT INTO @AllowedLegalEntities ([LegalEntityId])
        SELECT DISTINCT ugm.[ScopeLegalEntityId]
        FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ugm.[UserGroupId]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
        WHERE ugm.[UserId] = @CurrentUserId
          AND p.[Code] IN ('student.directory.view', 'student.directory.manage')
          AND ugm.[ScopeLegalEntityId] IS NOT NULL;

        IF NOT EXISTS (SELECT 1 FROM @AllowedLegalEntities)
        BEGIN
            SET @TotalCount = 0;
            SELECT TOP 0
                CAST(NULL AS UNIQUEIDENTIFIER) AS [DocumentId],
                CAST(NULL AS NVARCHAR(250)) AS [Title],
                CAST(NULL AS NVARCHAR(250)) AS [OriginalFileName],
                CAST(NULL AS NVARCHAR(100)) AS [ContentType],
                CAST(NULL AS BIGINT) AS [FileSizeBytes],
                CAST(NULL AS NVARCHAR(64)) AS [Sha256Checksum],
                CAST(NULL AS NVARCHAR(50)) AS [DocumentCategory],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [LinkedByUserId],
                CAST(NULL AS DATETIME2(7)) AS [LinkedAtUtc],
                CAST(0 AS INT) AS [TotalCount];
            RETURN;
        END;
    END;

    SELECT
        d.[Id] AS [DocumentId],
        d.[Title] AS [Title],
        d.[OriginalFileName] AS [OriginalFileName],
        d.[ContentType] AS [ContentType],
        d.[FileSizeBytes] AS [FileSizeBytes],
        d.[Sha256Checksum] AS [Sha256Checksum],
        sd.[DocumentCategory] AS [DocumentCategory],
        sd.[LinkedByUserId] AS [LinkedByUserId],
        sd.[LinkedAtUtc] AS [LinkedAtUtc]
    FROM [dbo].[Std_StudentDocuments] sd
    JOIN [dbo].[Doc_Documents] d ON d.[Id] = sd.[DocumentId] AND d.[IsDeleted] = 0
    JOIN [dbo].[Std_StudentProfiles] prof ON prof.[PartyId] = sd.[PartyId] AND prof.[IsDeleted] = 0
    WHERE sd.[PartyId] = @PartyId
      AND sd.[IsActive] = 1
      AND (@HasGlobalScope = 1 OR prof.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @AllowedLegalEntities))
    ORDER BY sd.[LinkedAtUtc] DESC;

    SET @TotalCount = @@ROWCOUNT;
END;
GO

-- -------------------------------------------------------------------------
-- 9.5 sp_Student_Directory_GetBatchLookup
--     Tra cứu nhiều partyId một lần (dùng cho DataGrid quick entry).
--     @PartyIds là chuỗi GUID phân tách bằng dấu phẩy (không ghép SQL động).
-- -------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetBatchLookup]
    @PartyIds NVARCHAR(MAX) = NULL,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL
    BEGIN
        SET @TotalCount = 0;
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId],
            CAST(NULL AS NVARCHAR(50)) AS [Code],
            CAST(NULL AS NVARCHAR(200)) AS [FullName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId],
            CAST(NULL AS NVARCHAR(200)) AS [LegalEntityName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [BranchId],
            CAST(NULL AS NVARCHAR(200)) AS [BranchName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [EducationLevelItemId],
            CAST(NULL AS NVARCHAR(200)) AS [EducationLevelName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [DegreeItemId],
            CAST(NULL AS NVARCHAR(200)) AS [DegreeName],
            CAST(NULL AS VARBINARY(8)) AS [RowVersion],
            CAST(0 AS INT) AS [TotalCount];
        RETURN;
    END;

    DECLARE @HasGlobalScope BIT = 0;

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId
          AND ug.[Code] = 'ADMINISTRATORS'
          AND ug.[IsActive] = 1
    )
    BEGIN
        SET @HasGlobalScope = 1;
    END;

    DECLARE @AllowedLegalEntities TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);

    IF @HasGlobalScope = 0
    BEGIN
        IF EXISTS (
            SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
            JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
            JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
            JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
            WHERE ugm.[UserId] = @CurrentUserId
              AND p.[Code] IN ('student.directory.view', 'student.directory.manage')
              AND ug.[ScopeType] = 'Global'
        )
        BEGIN
            SET @HasGlobalScope = 1;
        END;
    END;

    IF @HasGlobalScope = 0
    BEGIN
        INSERT INTO @AllowedLegalEntities ([LegalEntityId])
        SELECT DISTINCT ugm.[ScopeLegalEntityId]
        FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ugm.[UserGroupId]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
        WHERE ugm.[UserId] = @CurrentUserId
          AND p.[Code] IN ('student.directory.view', 'student.directory.manage')
          AND ugm.[ScopeLegalEntityId] IS NOT NULL;

        IF NOT EXISTS (SELECT 1 FROM @AllowedLegalEntities)
        BEGIN
            SET @TotalCount = 0;
            SELECT TOP 0
                CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId],
                CAST(NULL AS NVARCHAR(50)) AS [Code],
                CAST(NULL AS NVARCHAR(200)) AS [FullName],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId],
                CAST(NULL AS NVARCHAR(200)) AS [LegalEntityName],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [BranchId],
                CAST(NULL AS NVARCHAR(200)) AS [BranchName],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [EducationLevelItemId],
                CAST(NULL AS NVARCHAR(200)) AS [EducationLevelName],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [DegreeItemId],
                CAST(NULL AS NVARCHAR(200)) AS [DegreeName],
                CAST(NULL AS VARBINARY(8)) AS [RowVersion],
                CAST(0 AS INT) AS [TotalCount];
            RETURN;
        END;
    END;

    SELECT
        p.[Id] AS [PartyId],
        p.[Code] AS [Code],
        (per.[LastName] + N' ' + per.[FirstName]) AS [FullName],
        prof.[LegalEntityId] AS [LegalEntityId],
        le.[Name] AS [LegalEntityName],
        prof.[BranchId] AS [BranchId],
        br.[Name] AS [BranchName],
        prof.[EducationLevelItemId] AS [EducationLevelItemId],
        edu.[Name] AS [EducationLevelName],
        prof.[DegreeItemId] AS [DegreeItemId],
        deg.[Name] AS [DegreeName],
        prof.[RowVersion] AS [RowVersion]
    INTO #StudentBatchRows
    FROM [dbo].[Std_StudentProfiles] prof
    JOIN [dbo].[Party_Parties] p ON p.[Id] = prof.[PartyId] AND p.[IsDeleted] = 0
    LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = prof.[LegalEntityId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = prof.[BranchId]
    LEFT JOIN [dbo].[System_MasterDataItems] edu ON edu.[Id] = prof.[EducationLevelItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] deg ON deg.[Id] = prof.[DegreeItemId]
    WHERE prof.[IsDeleted] = 0
      AND (@HasGlobalScope = 1 OR prof.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @AllowedLegalEntities))
      AND p.[Id] IN (
            SELECT TRY_CONVERT(UNIQUEIDENTIFIER, LTRIM(RTRIM(s.[value])))
            FROM STRING_SPLIT(ISNULL(@PartyIds, N''), N',') s
            WHERE LTRIM(RTRIM(s.[value])) <> N''
      );

    SELECT @TotalCount = COUNT(1) FROM #StudentBatchRows;

    SELECT
        r.[PartyId],
        r.[Code],
        r.[FullName],
        r.[LegalEntityId],
        r.[LegalEntityName],
        r.[BranchId],
        r.[BranchName],
        r.[EducationLevelItemId],
        r.[EducationLevelName],
        r.[DegreeItemId],
        r.[DegreeName],
        r.[RowVersion],
        @TotalCount AS [TotalCount]
    FROM #StudentBatchRows r
    ORDER BY r.[FullName] ASC, r.[Code] ASC;

    DROP TABLE #StudentBatchRows;
END;
GO
