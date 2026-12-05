-- =========================================================================
-- Migration: 20261107_0025_StudentProfileExtensionV3.sql
-- Description: STUDENT PROFILE EXTENSION V3 (Extended Student Profile - Phase 2)
--   1. Schema:
--      - Thêm các cột vô hướng vào Std_StudentProfiles:
--          + StudyAbroadAspiration (NVARCHAR(MAX) NULL)
--          + ExpectedDepartureMonth (DATE NULL, quy ước ngày 01 của tháng MM/yyyy)
--          + ProcessingStaffUserId (UNIQUEIDENTIFIER NULL, FK Identity_Users)
--          + SalesOwnerUserId (UNIQUEIDENTIFIER NULL, FK Identity_Users)
--          + InternalNotes (NVARCHAR(MAX) NULL)
--          + GraduationYear (INT NULL)
--          + HighSchoolGpaGrade10 (DECIMAL(4,2) NULL)
--          + HighSchoolGpaGrade11 (DECIMAL(4,2) NULL)
--          + HighSchoolGpaGrade12 (DECIMAL(4,2) NULL)
--      - Bảng con Std_StudentAcademicResults (GPA Đại học / Cao đẳng theo năm)
--      - Bảng con Std_StudentFamilyMembers (Thành viên gia đình)
--      - Bảng con Std_StudentFamilyIncomePeriods (Thu nhập gia đình theo giai đoạn)
--   2. MasterData:
--      - Catalog FAMILY_RELATIONSHIP + Items (Bố, Mẹ, Vợ/Chồng, Anh, Chị, Em, Người giám hộ)
--   3. Stored Procedures:
--      - Cập nhật sp_Student_Directory_GetByPartyId trả về các cột mới
--      - Tạo sp_Student_Directory_GetAcademicResults
--      - Tạo sp_Student_Directory_GetFamilyMembers
--      - Tạo sp_Student_Directory_GetFamilyIncomePeriods
--      - Tạo sp_Student_Directory_LookupStaff
--
-- Safety: Idempotent - an toàn khi chạy lại nhiều lần.
-- =========================================================================

PRINT '--- Migration 20261107_0025: Student Profile Extension V3 ---';
GO

-- =========================================================================
-- PHẦN I: THÊM CỘT VÀO Std_StudentProfiles
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'StudyAbroadAspiration')
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [StudyAbroadAspiration] NVARCHAR(MAX) NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'ExpectedDepartureMonth')
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [ExpectedDepartureMonth] DATE NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'ProcessingStaffUserId')
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [ProcessingStaffUserId] UNIQUEIDENTIFIER NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'SalesOwnerUserId')
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [SalesOwnerUserId] UNIQUEIDENTIFIER NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'InternalNotes')
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [InternalNotes] NVARCHAR(MAX) NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'GraduationYear')
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [GraduationYear] INT NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'HighSchoolGpaGrade10')
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [HighSchoolGpaGrade10] DECIMAL(4,2) NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'HighSchoolGpaGrade11')
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [HighSchoolGpaGrade11] DECIMAL(4,2) NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'HighSchoolGpaGrade12')
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [HighSchoolGpaGrade12] DECIMAL(4,2) NULL;
END;
GO

-- Foreign keys cho ProcessingStaffUserId và SalesOwnerUserId
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE object_id = OBJECT_ID('dbo.FK_Std_StudentProfiles_ProcessingStaff') AND parent_object_id = OBJECT_ID('dbo.Std_StudentProfiles'))
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles]
        ADD CONSTRAINT [FK_Std_StudentProfiles_ProcessingStaff]
        FOREIGN KEY ([ProcessingStaffUserId]) REFERENCES [dbo].[Identity_Users]([Id]) ON DELETE NO ACTION;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE object_id = OBJECT_ID('dbo.FK_Std_StudentProfiles_SalesOwner') AND parent_object_id = OBJECT_ID('dbo.Std_StudentProfiles'))
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles]
        ADD CONSTRAINT [FK_Std_StudentProfiles_SalesOwner]
        FOREIGN KEY ([SalesOwnerUserId]) REFERENCES [dbo].[Identity_Users]([Id]) ON DELETE NO ACTION;
END;
GO

-- Indexes cho các trường nhân viên
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'IX_Std_StudentProfiles_ProcessingStaffUserId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Std_StudentProfiles_ProcessingStaffUserId]
    ON [dbo].[Std_StudentProfiles] ([ProcessingStaffUserId])
    WHERE [ProcessingStaffUserId] IS NOT NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'IX_Std_StudentProfiles_SalesOwnerUserId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Std_StudentProfiles_SalesOwnerUserId]
    ON [dbo].[Std_StudentProfiles] ([SalesOwnerUserId])
    WHERE [SalesOwnerUserId] IS NOT NULL;
END;
GO

-- =========================================================================
-- PHẦN II: BẢNG CON Std_StudentAcademicResults (GPA ĐẠI HỌC / CAO ĐẲNG THEO NĂM)
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Std_StudentAcademicResults' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Std_StudentAcademicResults] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_StudentAcademicResults_Id DEFAULT NEWSEQUENTIALID(),
        [PartyId] UNIQUEIDENTIFIER NOT NULL,
        [EducationLevel] NVARCHAR(50) NOT NULL, -- 'Đại học' | 'Cao đẳng' | 'University' | 'College'
        [AcademicYear] INT NOT NULL,           -- 1, 2, 3, 4...
        [Gpa] DECIMAL(4,2) NOT NULL,
        [GradingScale] DECIMAL(4,2) NOT NULL CONSTRAINT DF_Std_StudentAcademicResults_GradingScale DEFAULT 10.0,
        [IsDeleted] BIT NOT NULL CONSTRAINT DF_Std_StudentAcademicResults_IsDeleted DEFAULT 0,
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_StudentAcademicResults_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_Std_StudentAcademicResults] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Std_StudentAcademicResults_Party] FOREIGN KEY ([PartyId])
            REFERENCES [dbo].[Party_Parties]([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Std_StudentAcademicResults') AND name = 'IX_Std_StudentAcademicResults_PartyId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Std_StudentAcademicResults_PartyId]
    ON [dbo].[Std_StudentAcademicResults] ([PartyId])
    INCLUDE ([AcademicYear], [Gpa], [IsDeleted]);
END;
GO

-- =========================================================================
-- PHẦN III: BẢNG CON Std_StudentFamilyMembers (THÀNH VIÊN GIA ĐÌNH)
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Std_StudentFamilyMembers' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Std_StudentFamilyMembers] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_StudentFamilyMembers_Id DEFAULT NEWSEQUENTIALID(),
        [PartyId] UNIQUEIDENTIFIER NOT NULL,
        [FullName] NVARCHAR(200) NOT NULL,
        [RelationshipItemId] UNIQUEIDENTIFIER NOT NULL,
        [DateOfBirth] DATE NULL,
        [Occupation] NVARCHAR(200) NULL,
        [Notes] NVARCHAR(500) NULL,
        [IsDeleted] BIT NOT NULL CONSTRAINT DF_Std_StudentFamilyMembers_IsDeleted DEFAULT 0,
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_StudentFamilyMembers_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_Std_StudentFamilyMembers] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Std_StudentFamilyMembers_Party] FOREIGN KEY ([PartyId])
            REFERENCES [dbo].[Party_Parties]([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Std_StudentFamilyMembers_Relationship] FOREIGN KEY ([RelationshipItemId])
            REFERENCES [dbo].[System_MasterDataItems]([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Std_StudentFamilyMembers') AND name = 'IX_Std_StudentFamilyMembers_PartyId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Std_StudentFamilyMembers_PartyId]
    ON [dbo].[Std_StudentFamilyMembers] ([PartyId])
    INCLUDE ([FullName], [RelationshipItemId], [IsDeleted]);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Std_StudentFamilyMembers') AND name = 'IX_Std_StudentFamilyMembers_RelationshipItemId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Std_StudentFamilyMembers_RelationshipItemId]
    ON [dbo].[Std_StudentFamilyMembers] ([RelationshipItemId]);
END;
GO

-- =========================================================================
-- PHẦN IV: BẢNG CON Std_StudentFamilyIncomePeriods (THU NHẬP GIA ĐÌNH THEO GIAI ĐOẠN)
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Std_StudentFamilyIncomePeriods' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Std_StudentFamilyIncomePeriods] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_StudentFamilyIncomePeriods_Id DEFAULT NEWSEQUENTIALID(),
        [PartyId] UNIQUEIDENTIFIER NOT NULL,
        [IncomeYear] INT NOT NULL,
        [PeriodFromMonth] DATE NOT NULL, -- Quy ước ngày 01 đầu tháng
        [PeriodToMonth] DATE NOT NULL,   -- Quy ước ngày 01 đầu tháng
        [TotalIncome] DECIMAL(18,2) NOT NULL,
        [CurrencyCode] NVARCHAR(10) NOT NULL CONSTRAINT DF_Std_StudentFamilyIncomePeriods_CurrencyCode DEFAULT 'VND',
        [IsDeleted] BIT NOT NULL CONSTRAINT DF_Std_StudentFamilyIncomePeriods_IsDeleted DEFAULT 0,
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_StudentFamilyIncomePeriods_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_Std_StudentFamilyIncomePeriods] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Std_StudentFamilyIncomePeriods_Party] FOREIGN KEY ([PartyId])
            REFERENCES [dbo].[Party_Parties]([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Std_StudentFamilyIncomePeriods') AND name = 'IX_Std_StudentFamilyIncomePeriods_PartyId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Std_StudentFamilyIncomePeriods_PartyId]
    ON [dbo].[Std_StudentFamilyIncomePeriods] ([PartyId])
    INCLUDE ([IncomeYear], [PeriodFromMonth], [PeriodToMonth], [TotalIncome], [IsDeleted]);
END;
GO

-- =========================================================================
-- PHẦN V: MASTER DATA CATALOG & ITEMS — FAMILY_RELATIONSHIP
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'FAMILY_RELATIONSHIP')
BEGIN
    INSERT INTO [dbo].[System_MasterDataCatalogs]
        ([Id], [Code], [Name], [Description], [IsSystem], [CreatedAtUtc], [OwnerModule], [ScopePolicy], [IsActive])
    VALUES
        (NEWID(), 'FAMILY_RELATIONSHIP', N'Mối quan hệ gia đình',
         N'Danh mục mối quan hệ thành viên gia đình (Bố, Mẹ, Vợ/Chồng, Anh, Chị, Em, ...)',
         0, SYSUTCDATETIME(), 'STUDENT', 'GLOBAL', 1);
END;
GO

DECLARE @FamilyItems TABLE (
    [Code] NVARCHAR(50),
    [Name] NVARCHAR(200),
    [DisplayOrder] INT
);

INSERT INTO @FamilyItems ([Code], [Name], [DisplayOrder]) VALUES
('FATHER', N'Bố / Cha', 10),
('MOTHER', N'Mẹ', 20),
('SPOUSE', N'Vợ / Chồng', 30),
('OLDER_BROTHER', N'Anh trai', 40),
('OLDER_SISTER', N'Chị gái', 50),
('YOUNGER_BROTHER', N'Em trai', 60),
('YOUNGER_SISTER', N'Em gái', 70),
('GUARDIAN', N'Người giám hộ', 80),
('OTHER', N'Khác', 90);

DECLARE @FamilyCatalogId UNIQUEIDENTIFIER = (
    SELECT TOP 1 [Id] FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'FAMILY_RELATIONSHIP'
);

IF @FamilyCatalogId IS NOT NULL
BEGIN
    MERGE [dbo].[System_MasterDataItems] AS target
    USING @FamilyItems AS src
    ON (target.[CatalogId] = @FamilyCatalogId AND target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET
            target.[Name] = src.[Name],
            target.[DisplayOrder] = src.[DisplayOrder],
            target.[IsActive] = 1,
            target.[UpdatedAtUtc] = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN
        INSERT ([Id], [CatalogId], [Code], [Name], [DisplayOrder], [IsActive], [CreatedAtUtc])
        VALUES (NEWID(), @FamilyCatalogId, src.[Code], src.[Name], src.[DisplayOrder], 1, SYSUTCDATETIME());
END;
GO

-- =========================================================================
-- PHẦN VI: STORED PROCEDURE — sp_Student_Directory_GetByPartyId (CẬP NHẬT)
-- =========================================================================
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
            CAST(NULL AS UNIQUEIDENTIFIER) AS [AvatarDocumentId],
            CAST(NULL AS NVARCHAR(MAX)) AS [StudyAbroadAspiration],
            CAST(NULL AS DATE) AS [ExpectedDepartureMonth],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [ProcessingStaffUserId],
            CAST(NULL AS NVARCHAR(200)) AS [ProcessingStaffFullName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerUserId],
            CAST(NULL AS NVARCHAR(200)) AS [SalesOwnerFullName],
            CAST(NULL AS NVARCHAR(MAX)) AS [InternalNotes],
            CAST(NULL AS INT) AS [GraduationYear],
            CAST(NULL AS DECIMAL(4,2)) AS [HighSchoolGpaGrade10],
            CAST(NULL AS DECIMAL(4,2)) AS [HighSchoolGpaGrade11],
            CAST(NULL AS DECIMAL(4,2)) AS [HighSchoolGpaGrade12],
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
                CAST(NULL AS UNIQUEIDENTIFIER) AS [AvatarDocumentId],
                CAST(NULL AS NVARCHAR(MAX)) AS [StudyAbroadAspiration],
                CAST(NULL AS DATE) AS [ExpectedDepartureMonth],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [ProcessingStaffUserId],
                CAST(NULL AS NVARCHAR(200)) AS [ProcessingStaffFullName],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerUserId],
                CAST(NULL AS NVARCHAR(200)) AS [SalesOwnerFullName],
                CAST(NULL AS NVARCHAR(MAX)) AS [InternalNotes],
                CAST(NULL AS INT) AS [GraduationYear],
                CAST(NULL AS DECIMAL(4,2)) AS [HighSchoolGpaGrade10],
                CAST(NULL AS DECIMAL(4,2)) AS [HighSchoolGpaGrade11],
                CAST(NULL AS DECIMAL(4,2)) AS [HighSchoolGpaGrade12],
                CAST(0 AS INT) AS [TotalCount];
            RETURN;
        END;
    END;

    SELECT
        prof.[PartyId] AS [PartyId],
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
        av.[AvatarDocumentId] AS [AvatarDocumentId],
        prof.[StudyAbroadAspiration] AS [StudyAbroadAspiration],
        prof.[ExpectedDepartureMonth] AS [ExpectedDepartureMonth],
        prof.[ProcessingStaffUserId] AS [ProcessingStaffUserId],
        u_proc.[FullName] AS [ProcessingStaffFullName],
        prof.[SalesOwnerUserId] AS [SalesOwnerUserId],
        u_sales.[FullName] AS [SalesOwnerFullName],
        prof.[InternalNotes] AS [InternalNotes],
        prof.[GraduationYear] AS [GraduationYear],
        prof.[HighSchoolGpaGrade10] AS [HighSchoolGpaGrade10],
        prof.[HighSchoolGpaGrade11] AS [HighSchoolGpaGrade11],
        prof.[HighSchoolGpaGrade12] AS [HighSchoolGpaGrade12],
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
    LEFT JOIN [dbo].[Identity_Users] u_proc ON u_proc.[Id] = prof.[ProcessingStaffUserId]
    LEFT JOIN [dbo].[Identity_Users] u_sales ON u_sales.[Id] = prof.[SalesOwnerUserId]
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
    OUTER APPLY (
        SELECT TOP 1 sd.[DocumentId] AS [AvatarDocumentId]
        FROM [dbo].[Std_StudentDocuments] sd
        JOIN [dbo].[Doc_Documents] d ON d.[Id] = sd.[DocumentId] AND d.[IsDeleted] = 0
        WHERE sd.[PartyId] = p.[Id] AND sd.[DocumentCategory] = 'Avatar' AND sd.[IsActive] = 1
        ORDER BY sd.[LinkedAtUtc] DESC
    ) av
    WHERE prof.[IsDeleted] = 0
      AND prof.[PartyId] = @PartyId
      AND (@HasGlobalScope = 1 OR prof.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @AllowedLegalEntities));
    SET @TotalCount = @@ROWCOUNT;
END;
GO

-- =========================================================================
-- PHẦN VII: STORED PROCEDURES CHO BẢNG CON
-- =========================================================================

-- 1. sp_Student_Directory_GetAcademicResults
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetAcademicResults]
    @PartyId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @PartyId IS NULL
    BEGIN
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [Id],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId],
            CAST(NULL AS NVARCHAR(50)) AS [EducationLevel],
            CAST(0 AS INT) AS [AcademicYear],
            CAST(0 AS DECIMAL(4,2)) AS [Gpa],
            CAST(0 AS DECIMAL(4,2)) AS [GradingScale];
        RETURN;
    END;

    SELECT
        ar.[Id],
        ar.[PartyId],
        ar.[EducationLevel],
        ar.[AcademicYear],
        ar.[Gpa],
        ar.[GradingScale]
    FROM [dbo].[Std_StudentAcademicResults] ar
    JOIN [dbo].[Std_StudentProfiles] prof ON prof.[PartyId] = ar.[PartyId]
    WHERE ar.[PartyId] = @PartyId
      AND ar.[IsDeleted] = 0
      AND prof.[IsDeleted] = 0
    ORDER BY ar.[AcademicYear] ASC, ar.[CreatedAtUtc] ASC;
END;
GO

-- 2. sp_Student_Directory_GetFamilyMembers
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetFamilyMembers]
    @PartyId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @PartyId IS NULL
    BEGIN
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [Id],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId],
            CAST(NULL AS NVARCHAR(200)) AS [FullName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [RelationshipItemId],
            CAST(NULL AS NVARCHAR(200)) AS [RelationshipName],
            CAST(NULL AS DATE) AS [DateOfBirth],
            CAST(NULL AS NVARCHAR(200)) AS [Occupation],
            CAST(NULL AS NVARCHAR(500)) AS [Notes];
        RETURN;
    END;

    SELECT
        fm.[Id],
        fm.[PartyId],
        fm.[FullName],
        fm.[RelationshipItemId],
        mdi.[Name] AS [RelationshipName],
        fm.[DateOfBirth],
        fm.[Occupation],
        fm.[Notes]
    FROM [dbo].[Std_StudentFamilyMembers] fm
    JOIN [dbo].[Std_StudentProfiles] prof ON prof.[PartyId] = fm.[PartyId]
    LEFT JOIN [dbo].[System_MasterDataItems] mdi ON mdi.[Id] = fm.[RelationshipItemId]
    WHERE fm.[PartyId] = @PartyId
      AND fm.[IsDeleted] = 0
      AND prof.[IsDeleted] = 0
    ORDER BY mdi.[DisplayOrder] ASC, fm.[CreatedAtUtc] ASC;
END;
GO

-- 3. sp_Student_Directory_GetFamilyIncomePeriods
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetFamilyIncomePeriods]
    @PartyId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @PartyId IS NULL
    BEGIN
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [Id],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId],
            CAST(0 AS INT) AS [IncomeYear],
            CAST(NULL AS DATE) AS [PeriodFromMonth],
            CAST(NULL AS DATE) AS [PeriodToMonth],
            CAST(0 AS DECIMAL(18,2)) AS [TotalIncome],
            CAST(NULL AS NVARCHAR(10)) AS [CurrencyCode];
        RETURN;
    END;

    SELECT
        ip.[Id],
        ip.[PartyId],
        ip.[IncomeYear],
        ip.[PeriodFromMonth],
        ip.[PeriodToMonth],
        ip.[TotalIncome],
        ip.[CurrencyCode]
    FROM [dbo].[Std_StudentFamilyIncomePeriods] ip
    JOIN [dbo].[Std_StudentProfiles] prof ON prof.[PartyId] = ip.[PartyId]
    WHERE ip.[PartyId] = @PartyId
      AND ip.[IsDeleted] = 0
      AND prof.[IsDeleted] = 0
    ORDER BY ip.[IncomeYear] DESC, ip.[PeriodFromMonth] ASC;
END;
GO

-- 4. sp_Student_Directory_LookupStaff
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_LookupStaff]
    @SearchTerm NVARCHAR(100) = NULL,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL
    BEGIN
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [Id],
            CAST(NULL AS NVARCHAR(100)) AS [Username],
            CAST(NULL AS NVARCHAR(200)) AS [FullName],
            CAST(NULL AS NVARCHAR(250)) AS [Email];
        RETURN;
    END;

    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');

    SELECT TOP 50
        u.[Id],
        u.[Username],
        u.[FullName],
        u.[Email]
    FROM [dbo].[Identity_Users] u
    WHERE u.[IsActive] = 1
      AND (
          @SearchTerm IS NULL
          OR u.[FullName] LIKE N'%' + @SearchTerm + N'%'
          OR u.[Email] LIKE N'%' + @SearchTerm + N'%'
          OR u.[Username] LIKE N'%' + @SearchTerm + N'%'
      )
    ORDER BY u.[FullName] ASC;
END;
GO
