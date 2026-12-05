-- =========================================================================
-- MIGRATION: 20261113_0039_StudentTrainingStatusAndDossierMilestone.sql
-- Module: Student Directory — Đợt 1 khắc phục khoảng trống (GAP_REVIEW_STUDENT_LIST.md)
--   G01 Trạng thái học viên (STUDENT_TRAINING_STATUS — Excel › Danh mục cột A)
--   G02 Mốc tiến độ hồ sơ 13 mốc (STUDENT_DOSSIER_MILESTONE — Excel › Danh mục cột B) + lịch sử
--   G07 Lọc / cột Nhân viên xử lý
--   G11 Ngày nhập học trên danh sách, chi tiết, export
-- Giả định PO-016 (mặc định an toàn, chờ PO xác nhận):
--   - Danh sách trạng thái & 13 mốc lấy nguyên từ Excel SHD, quản trị tiếp qua Dữ liệu nguồn.
--   - Người có student.directory.manage theo Data Scope được chuyển mốc.
--   - Được lùi mốc nhưng bắt buộc ghi lý do; mọi lần chuyển mốc lưu lịch sử bất biến.
--   - KHÔNG backfill trạng thái/mốc cho học viên hiện có (để trống = "Chưa cập nhật").
-- Safety: Idempotent, ZERO NOLOCK, fail-closed với @CurrentUserId NULL hoặc User Inactive.
-- =========================================================================

PRINT '--- Migration 20261113_0039: Student Training Status & Dossier Milestone ---';
GO

-- =========================================================================
-- PHẦN 1: CỘT MỚI TRÊN HỒ SƠ HỌC VIÊN
-- =========================================================================
IF COL_LENGTH('dbo.Std_StudentProfiles', 'TrainingStatusItemId') IS NULL
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [TrainingStatusItemId] UNIQUEIDENTIFIER NULL;
GO
IF COL_LENGTH('dbo.Std_StudentProfiles', 'DossierMilestoneItemId') IS NULL
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [DossierMilestoneItemId] UNIQUEIDENTIFIER NULL;
GO
IF COL_LENGTH('dbo.Std_StudentProfiles', 'DossierMilestoneChangedAtUtc') IS NULL
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [DossierMilestoneChangedAtUtc] DATETIME2(7) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Std_StudentProfiles_TrainingStatus')
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD CONSTRAINT [FK_Std_StudentProfiles_TrainingStatus]
        FOREIGN KEY ([TrainingStatusItemId]) REFERENCES [dbo].[System_MasterDataItems] ([Id]);
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Std_StudentProfiles_DossierMilestone')
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD CONSTRAINT [FK_Std_StudentProfiles_DossierMilestone]
        FOREIGN KEY ([DossierMilestoneItemId]) REFERENCES [dbo].[System_MasterDataItems] ([Id]);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'IX_Std_StudentProfiles_TrackingFilters')
    CREATE NONCLUSTERED INDEX [IX_Std_StudentProfiles_TrackingFilters]
        ON [dbo].[Std_StudentProfiles] ([TrainingStatusItemId], [DossierMilestoneItemId], [ProcessingStaffEmployeeId])
        INCLUDE ([PartyId], [EnrollmentDate], [IsDeleted]);
GO

-- =========================================================================
-- PHẦN 2: LỊCH SỬ CHUYỂN MỐC (APPEND-ONLY)
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Std_StudentDossierMilestoneHistory' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Std_StudentDossierMilestoneHistory] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_DossierMilestoneHistory_Id DEFAULT NEWSEQUENTIALID(),
        [PartyId] UNIQUEIDENTIFIER NOT NULL,
        [FromItemId] UNIQUEIDENTIFIER NULL,
        [ToItemId] UNIQUEIDENTIFIER NOT NULL,
        [IsBackward] BIT NOT NULL CONSTRAINT DF_Std_DossierMilestoneHistory_IsBackward DEFAULT 0,
        [Note] NVARCHAR(1000) NULL,
        [ChangedByUserId] UNIQUEIDENTIFIER NULL,
        [ChangedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_DossierMilestoneHistory_ChangedAtUtc DEFAULT SYSUTCDATETIME(),
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_DossierMilestoneHistory_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Std_StudentDossierMilestoneHistory] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Std_DossierMilestoneHistory_Party] FOREIGN KEY ([PartyId]) REFERENCES [dbo].[Party_Parties] ([Id]),
        CONSTRAINT [FK_Std_DossierMilestoneHistory_From] FOREIGN KEY ([FromItemId]) REFERENCES [dbo].[System_MasterDataItems] ([Id]),
        CONSTRAINT [FK_Std_DossierMilestoneHistory_To] FOREIGN KEY ([ToItemId]) REFERENCES [dbo].[System_MasterDataItems] ([Id])
    );

    CREATE NONCLUSTERED INDEX [IX_Std_DossierMilestoneHistory_Party] ON [dbo].[Std_StudentDossierMilestoneHistory] ([PartyId], [ChangedAtUtc] DESC);
END;
GO

-- =========================================================================
-- PHẦN 3: DANH MỤC (Dữ liệu nguồn) — nguồn Excel SHD › sheet "Danh mục"
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'STUDENT_TRAINING_STATUS')
    INSERT INTO [dbo].[System_MasterDataCatalogs] ([Id], [Code], [Name], [Description], [IsSystem], [CreatedAtUtc], [OwnerModule], [ScopePolicy], [IsActive])
    VALUES (NEWID(), 'STUDENT_TRAINING_STATUS', N'Trạng thái học viên',
            N'Trạng thái học tập của học viên (Mới nhập học, Đang học tiếng, TOPIK, Bảo lưu, Rút hồ sơ). Nguồn: QUẢN LÝ HỒ SƠ DU HỌC HÀN.xlsx',
            0, SYSUTCDATETIME(), 'STUDENT', 'GLOBAL', 1);
GO
IF NOT EXISTS (SELECT 1 FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'STUDENT_DOSSIER_MILESTONE')
    INSERT INTO [dbo].[System_MasterDataCatalogs] ([Id], [Code], [Name], [Description], [IsSystem], [CreatedAtUtc], [OwnerModule], [ScopePolicy], [IsActive])
    VALUES (NEWID(), 'STUDENT_DOSSIER_MILESTONE', N'Mốc tiến độ hồ sơ du học',
            N'13 mốc xử lý hồ sơ từ Thu hồ sơ đến Đã xuất cảnh; thứ tự (DisplayOrder) dùng để nhận biết lùi mốc. Nguồn: QUẢN LÝ HỒ SƠ DU HỌC HÀN.xlsx, SHD-KR-HS-02',
            0, SYSUTCDATETIME(), 'STUDENT', 'GLOBAL', 1);
GO

DECLARE @Items TABLE ([CatalogCode] NVARCHAR(50), [Code] NVARCHAR(50), [Name] NVARCHAR(200), [DisplayOrder] INT, [MetadataJson] NVARCHAR(400));
INSERT INTO @Items VALUES
    ('STUDENT_TRAINING_STATUS', 'MOI_NHAP_HOC',   N'Mới nhập học',        1, NULL),
    ('STUDENT_TRAINING_STATUS', 'DANG_HOC_TIENG', N'Đang học tiếng',      2, NULL),
    ('STUDENT_TRAINING_STATUS', 'TOPIK_I',        N'Đã có TOPIK I',       3, NULL),
    ('STUDENT_TRAINING_STATUS', 'TOPIK_II',       N'Đã có TOPIK II',      4, NULL),
    ('STUDENT_TRAINING_STATUS', 'BAO_LUU',        N'Bảo lưu',             5, NULL),
    ('STUDENT_TRAINING_STATUS', 'RUT_HO_SO',      N'Rút hồ sơ',           6, NULL),
    ('STUDENT_DOSSIER_MILESTONE', 'THU_HO_SO',        N'Thu hồ sơ',          1,  N'{"stage":"GD1"}'),
    ('STUDENT_DOSSIER_MILESTONE', 'KIEM_TRA_HO_SO',   N'Kiểm tra hồ sơ',     2,  N'{"stage":"GD1"}'),
    ('STUDENT_DOSSIER_MILESTONE', 'DICH_THUAT',       N'Dịch thuật',         3,  N'{"stage":"GD2"}'),
    ('STUDENT_DOSSIER_MILESTONE', 'CONG_CHUNG',       N'Công chứng',         4,  N'{"stage":"GD2"}'),
    ('STUDENT_DOSSIER_MILESTONE', 'NOP_TRUONG',       N'Nộp trường',         5,  N'{"stage":"GD3"}'),
    ('STUDENT_DOSSIER_MILESTONE', 'CHO_INVOICE',      N'Chờ Invoice',        6,  N'{"stage":"GD4"}'),
    ('STUDENT_DOSSIER_MILESTONE', 'DONG_HOC_PHI',     N'Đóng học phí',       7,  N'{"stage":"GD4"}'),
    ('STUDENT_DOSSIER_MILESTONE', 'NHAN_COA',         N'Nhận COA',           8,  N'{"stage":"GD5"}'),
    ('STUDENT_DOSSIER_MILESTONE', 'XIN_VISA',         N'Xin Visa',           9,  N'{"stage":"GD6"}'),
    ('STUDENT_DOSSIER_MILESTONE', 'CO_VISA',          N'Có Visa',            10, N'{"stage":"GD6"}'),
    ('STUDENT_DOSSIER_MILESTONE', 'BOOK_VE',          N'Book vé',            11, N'{"stage":"GD7"}'),
    ('STUDENT_DOSSIER_MILESTONE', 'DAO_TAO_TRUOC_BAY',N'Đào tạo trước bay',  12, N'{"stage":"GD7"}'),
    ('STUDENT_DOSSIER_MILESTONE', 'DA_XUAT_CANH',     N'Đã xuất cảnh',       13, N'{"stage":"GD7"}');

-- Chỉ thêm giá trị còn thiếu; KHÔNG ghi đè tên/thứ tự quản trị viên đã chỉnh.
INSERT INTO [dbo].[System_MasterDataItems] ([Id], [CatalogId], [Code], [Name], [DisplayOrder], [IsActive], [MetadataJson], [CreatedAtUtc])
SELECT NEWID(), c.[Id], i.[Code], i.[Name], i.[DisplayOrder], 1, i.[MetadataJson], SYSUTCDATETIME()
FROM @Items i
JOIN [dbo].[System_MasterDataCatalogs] c ON c.[Code] = i.[CatalogCode]
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[System_MasterDataItems] x WHERE x.[CatalogId] = c.[Id] AND x.[Code] = i.[Code]);
GO

-- =========================================================================
-- PHẦN 4: SP THEO DÕI HỒ SƠ (trạng thái, mốc hiện tại, lịch sử) — Data Scope như danh bạ
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Dossier_GetTracking]
    @PartyId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @ReferenceDate DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
        SET @PartyId = NULL;

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
        SET @HasGlobalScope = 1;

    IF NOT EXISTS (
        SELECT 1 FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, 0, @ReferenceDate) s
        WHERE s.[PartyId] = @PartyId
    )
        SET @PartyId = NULL;

    SELECT
        prof.[PartyId],
        prof.[EnrollmentDate],
        prof.[TrainingStatusItemId],
        ts.[Code] AS [TrainingStatusCode],
        ts.[Name] AS [TrainingStatusName],
        prof.[DossierMilestoneItemId],
        ms.[Code] AS [DossierMilestoneCode],
        ms.[Name] AS [DossierMilestoneName],
        ms.[DisplayOrder] AS [DossierMilestoneOrder],
        prof.[DossierMilestoneChangedAtUtc],
        prof.[ProcessingStaffEmployeeId],
        LTRIM(RTRIM(CONCAT(e_proc_p.[LastName], N' ', e_proc_p.[FirstName]))) AS [ProcessingStaffFullName],
        prof.[SalesOwnerEmployeeId],
        LTRIM(RTRIM(CONCAT(e_sales_p.[LastName], N' ', e_sales_p.[FirstName]))) AS [SalesOwnerFullName],
        prof.[RowVersion]
    FROM [dbo].[Std_StudentProfiles] prof
    LEFT JOIN [dbo].[System_MasterDataItems] ts ON ts.[Id] = prof.[TrainingStatusItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] ms ON ms.[Id] = prof.[DossierMilestoneItemId]
    LEFT JOIN [dbo].[Hrm_Employees] e_proc ON e_proc.[Id] = prof.[ProcessingStaffEmployeeId]
    LEFT JOIN [dbo].[Hrm_Employees] e_sales ON e_sales.[Id] = prof.[SalesOwnerEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] e_proc_p ON e_proc_p.[PartyId] = e_proc.[PartyId]
    LEFT JOIN [dbo].[Party_Persons] e_sales_p ON e_sales_p.[PartyId] = e_sales.[PartyId]
    WHERE prof.[PartyId] = @PartyId AND prof.[IsDeleted] = 0;

    SELECT
        h.[Id],
        h.[FromItemId],
        f.[Name] AS [FromName],
        h.[ToItemId],
        t.[Name] AS [ToName],
        h.[IsBackward],
        h.[Note],
        u.[FullName] AS [ChangedByName],
        h.[ChangedAtUtc]
    FROM [dbo].[Std_StudentDossierMilestoneHistory] h
    LEFT JOIN [dbo].[System_MasterDataItems] f ON f.[Id] = h.[FromItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] t ON t.[Id] = h.[ToItemId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = h.[ChangedByUserId]
    WHERE h.[PartyId] = @PartyId
    ORDER BY h.[ChangedAtUtc] DESC;
END;
GO

-- =========================================================================
-- PHẦN 5: CẬP NHẬT SP DANH BẠ (GetByPartyId / GetPagedList / Export)
--   Kế thừa nguyên văn bản gần nhất (0037/0038), bổ sung:
--   + Cột: EnrollmentDate, TrainingStatus*, DossierMilestone*, ProcessingStaffCode.
--   + Lọc: @ProcessingStaffEmployeeId, @HasProcessingStaff, @TrainingStatusItemId, @DossierMilestoneItemId.
--   + Sắp xếp: EnrollmentDate, DossierMilestone, ProcessingStaffFullName.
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
            CAST(NULL AS UNIQUEIDENTIFIER) AS [ProcessingStaffEmployeeId],
            CAST(NULL AS NVARCHAR(200)) AS [ProcessingStaffFullName],
            CAST(NULL AS NVARCHAR(50)) AS [ProcessingStaffCode],
            CAST(NULL AS NVARCHAR(200)) AS [ProcessingStaffJobTitle],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [ProcessingStaffUserId],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerEmployeeId],
            CAST(NULL AS NVARCHAR(200)) AS [SalesOwnerFullName],
            CAST(NULL AS NVARCHAR(50)) AS [SalesOwnerCode],
            CAST(NULL AS NVARCHAR(200)) AS [SalesOwnerJobTitle],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerUserId],
            CAST(NULL AS NVARCHAR(MAX)) AS [InternalNotes],
            CAST(NULL AS INT) AS [GraduationYear],
            CAST(NULL AS DECIMAL(4,2)) AS [HighSchoolGpaGrade10],
            CAST(NULL AS DECIMAL(4,2)) AS [HighSchoolGpaGrade11],
            CAST(NULL AS DECIMAL(4,2)) AS [HighSchoolGpaGrade12];
        RETURN;
    END;

    DECLARE @IsActiveUser BIT = 0;
    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @HasPiiAccess BIT = 0;
    DECLARE @ReferenceDate DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    SELECT @IsActiveUser = CASE WHEN [IsActive] = 1 THEN 1 ELSE 0 END FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId;

    IF @IsActiveUser = 1 AND EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
    BEGIN
        SET @HasGlobalScope = 1;
        SET @HasPiiAccess = 1;
    END;

    IF @IsActiveUser = 1 AND @HasPiiAccess = 0
    BEGIN
        IF EXISTS (
            SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
            JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
            JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
            JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
            WHERE ugm.[UserId] = @CurrentUserId AND ug.[IsActive] = 1 AND p.[Code] = 'party.pii.view'
        )
            SET @HasPiiAccess = 1;
    END;

    SELECT
        s.[PartyId],
        s.[Code],
        s.[Status],
        s.[RowVersion],
        s.[FirstName],
        s.[LastName],
        s.[FullName],
        s.[DateOfBirth],
        s.[Gender],
        s.[Nationality],
        s.[PrimaryPhone],
        s.[PrimaryEmail],
        s.[EducationLevelItemId],
        s.[EducationLevelName],
        s.[DegreeItemId],
        s.[DegreeName],
        s.[SchoolItemId],
        s.[SchoolName],
        s.[AdditionalCertificates],
        s.[EthnicityItemId],
        s.[EthnicityName],
        s.[MaritalStatusItemId],
        s.[MaritalStatusName],
        s.[LastContactDate],
        s.[EmergencyContact1Name],
        s.[EmergencyContact1Phone],
        s.[EmergencyContact2Name],
        s.[EmergencyContact2Phone],
        s.[Notes],
        s.[PermanentProvinceUnitId],
        s.[PermanentProvinceName],
        s.[PermanentWardUnitId],
        s.[PermanentWardName],
        s.[PermanentAddressDetail],
        s.[TemporaryProvinceUnitId],
        s.[TemporaryProvinceName],
        s.[TemporaryWardUnitId],
        s.[TemporaryWardName],
        s.[TemporaryAddressDetail],
        s.[LegalEntityId],
        s.[LegalEntityName],
        s.[BusinessUnitId],
        s.[BusinessUnitName],
        s.[BranchId],
        s.[BranchName],
        s.[CreatedAtUtc],
        s.[UpdatedAtUtc],
        s.[AvatarDocumentId],
        s.[StudyAbroadAspiration],
        s.[ExpectedDepartureMonth],
        s.[ProcessingStaffEmployeeId],
        s.[ProcessingStaffFullName],
        e_proc.[EmployeeCode] AS [ProcessingStaffCode],
        e_proc.[JobTitle] AS [ProcessingStaffJobTitle],
        s.[ProcessingStaffUserId],
        s.[EffectiveSalesOwnerEmployeeId] AS [SalesOwnerEmployeeId],
        s.[SalesOwnerFullName],
        s.[SalesOwnerEmployeeCode] AS [SalesOwnerCode],
        e_sales.[JobTitle] AS [SalesOwnerJobTitle],
        s.[SalesOwnerUserId],
        s.[InternalNotes],
        s.[GraduationYear],
        s.[HighSchoolGpaGrade10],
        s.[HighSchoolGpaGrade11],
        s.[HighSchoolGpaGrade12],
        ext.[EnrollmentDate],
        ext.[TrainingStatusItemId],
        ts.[Name] AS [TrainingStatusName],
        ext.[DossierMilestoneItemId],
        ms.[Name] AS [DossierMilestoneName],
        ext.[DossierMilestoneChangedAtUtc]
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) s
    LEFT JOIN [dbo].[Hrm_Employees] e_proc ON e_proc.[Id] = s.[ProcessingStaffEmployeeId]
    LEFT JOIN [dbo].[Hrm_Employees] e_sales ON e_sales.[Id] = s.[EffectiveSalesOwnerEmployeeId]
    LEFT JOIN [dbo].[Std_StudentProfiles] ext ON ext.[PartyId] = s.[PartyId] AND ext.[IsDeleted] = 0
    LEFT JOIN [dbo].[System_MasterDataItems] ts ON ts.[Id] = ext.[TrainingStatusItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] ms ON ms.[Id] = ext.[DossierMilestoneItemId]
    WHERE @IsActiveUser = 1 AND s.[PartyId] = @PartyId;

    SET @TotalCount = @@ROWCOUNT;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @Status NVARCHAR(30) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @SortBy NVARCHAR(50) = N'FullName',
    @SortOrder NVARCHAR(4) = N'ASC',
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT,
    @Gender NVARCHAR(20) = NULL,
    @AgeMin INT = NULL,
    @AgeMax INT = NULL,
    @BusinessUnitId UNIQUEIDENTIFIER = NULL,
    @SalesOwnerEmployeeId UNIQUEIDENTIFIER = NULL,
    @HasSalesOwner BIT = NULL,
    @CreatedFrom DATETIME2(7) = NULL,
    @CreatedTo DATETIME2(7) = NULL,
    @UpdatedFrom DATETIME2(7) = NULL,
    @UpdatedTo DATETIME2(7) = NULL,
    @DataQualityFilter NVARCHAR(50) = NULL,
    @ProcessingStaffEmployeeId UNIQUEIDENTIFIER = NULL,
    @HasProcessingStaff BIT = NULL,
    @TrainingStatusItemId UNIQUEIDENTIFIER = NULL,
    @DossierMilestoneItemId UNIQUEIDENTIFIER = NULL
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
            CAST(NULL AS INT) AS [Age],
            CAST(NULL AS NVARCHAR(10)) AS [Gender],
            CAST(NULL AS NVARCHAR(50)) AS [PrimaryPhone],
            CAST(NULL AS NVARCHAR(250)) AS [PrimaryEmail],
            CAST(NULL AS NVARCHAR(200)) AS [EducationLevelName],
            CAST(NULL AS NVARCHAR(200)) AS [DegreeName],
            CAST(NULL AS NVARCHAR(200)) AS [PermanentProvinceName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [BusinessUnitId],
            CAST(NULL AS NVARCHAR(200)) AS [BusinessUnitName],
            CAST(NULL AS NVARCHAR(200)) AS [BranchName],
            CAST(NULL AS DATE) AS [LastContactDate],
            CAST(NULL AS DATE) AS [ExpectedDepartureMonth],
            CAST(NULL AS NVARCHAR(30)) AS [Status],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId],
            CAST(NULL AS NVARCHAR(200)) AS [LegalEntityName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [ProcessingStaffEmployeeId],
            CAST(NULL AS NVARCHAR(200)) AS [ProcessingStaffFullName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [ProcessingStaffUserId],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerEmployeeId],
            CAST(NULL AS NVARCHAR(50)) AS [SalesOwnerEmployeeCode],
            CAST(NULL AS NVARCHAR(200)) AS [SalesOwnerFullName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerUserId],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [AvatarDocumentId],
            CAST(0 AS INT) AS [CompletenessScore],
            CAST(N'Incomplete' AS NVARCHAR(30)) AS [CompletenessLevel],
            CAST(NULL AS NVARCHAR(500)) AS [MissingFieldsCsv],
            CAST(0 AS BIT) AS [HasDataAnomaly],
            CAST(NULL AS NVARCHAR(500)) AS [AnomalySummary],
            CAST(NULL AS NVARCHAR(20)) AS [DuplicateSeverity],
            CAST(0 AS INT) AS [DuplicateCount],
            CAST(N'NoChecklist' AS NVARCHAR(30)) AS [DossierProgressLevel],
            CAST(NULL AS INT) AS [DossierProgressPercent],
            CAST(NULL AS INT) AS [DossierTotalItems],
            CAST(NULL AS INT) AS [DossierPassedItems],
            CAST(NULL AS INT) AS [DossierOverdueItems],
            CAST(NULL AS INT) AS [DossierNeedsSupplementItems],
            CAST(NULL AS NVARCHAR(200)) AS [DossierCurrentStage],
            CAST(NULL AS DATE) AS [DossierNextDueDate],
            CAST(NULL AS NVARCHAR(MAX)) AS [DossierOverdueItemsCsv],
            CAST(NULL AS NVARCHAR(200)) AS [DossierTemplateName],
            CAST(NULL AS DATETIME2(7)) AS [CreatedAtUtc],
            CAST(NULL AS DATETIME2(7)) AS [UpdatedAtUtc],
            CAST(NULL AS NVARCHAR(200)) AS [UpdatedByName],
            CAST(NULL AS VARBINARY(8)) AS [RowVersion];
        RETURN;
    END;

    DECLARE @IsActiveUser BIT = 0;
    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @HasPiiAccess BIT = 0;
    DECLARE @ReferenceDate DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    SELECT @IsActiveUser = CASE WHEN [IsActive] = 1 THEN 1 ELSE 0 END FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId;

    IF @IsActiveUser = 0
    BEGIN
        SET @TotalCount = 0;
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId], CAST(NULL AS NVARCHAR(50)) AS [Code], CAST(NULL AS NVARCHAR(200)) AS [FullName];
        RETURN;
    END;

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
    BEGIN
        SET @HasGlobalScope = 1;
        SET @HasPiiAccess = 1;
    END;

    IF @HasPiiAccess = 0 AND EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[IsActive] = 1 AND p.[Code] = 'party.pii.view'
    )
    BEGIN
        SET @HasPiiAccess = 1;
    END;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @Gender = NULLIF(LTRIM(RTRIM(@Gender)), N'');
    SET @DataQualityFilter = NULLIF(LTRIM(RTRIM(@DataQualityFilter)), N'');
    IF @SortOrder IS NULL OR UPPER(@SortOrder) <> N'DESC' SET @SortOrder = N'ASC';
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    -- Snapshot toàn bộ học viên trong phạm vi quyền để tính phát hiện trùng lặp chính xác và nhanh
    SELECT
        s.[PartyId],
        s.[Code],
        s.[FullName],
        s.[DateOfBirth],
        s.[Age],
        s.[Gender],
        s.[NormalizedGender],
        s.[RawPhone],
        s.[PrimaryPhone],
        s.[RawEmail],
        s.[PrimaryEmail],
        s.[RawIdNumber],
        s.[PhoneNorm],
        s.[EmailNorm],
        s.[FullNameNorm],
        s.[IdNumberNorm],
        s.[EducationLevelName],
        s.[DegreeName],
        s.[PermanentProvinceName],
        s.[LegalEntityId],
        s.[LegalEntityName],
        s.[BusinessUnitId],
        s.[EffectiveBusinessUnitId],
        s.[BusinessUnitName],
        s.[BranchId],
        s.[BranchName],
        s.[LastContactDate],
        s.[ExpectedDepartureMonth],
        s.[Status],
        s.[ProcessingStaffEmployeeId],
        s.[ProcessingStaffFullName],
        s.[ProcessingStaffUserId],
        s.[EffectiveSalesOwnerEmployeeId],
        s.[SalesOwnerEmployeeCode],
        s.[SalesOwnerFullName],
        s.[SalesOwnerUserId],
        s.[AvatarDocumentId],
        s.[HasValidName],
        s.[HasPhone],
        s.[HasEmail],
        s.[HasValidDob],
        s.[HasGender],
        s.[HasPermanentAddress],
        s.[HasSalesOwner],
        s.[CompletenessScore],
        s.[CompletenessLevel],
        s.[AnomalyFutureOrBadDob],
        s.[AnomalyInvalidEmail],
        s.[AnomalyInvalidPhone],
        s.[HasDataAnomaly],
        s.[CreatedAtUtc],
        s.[UpdatedAtUtc],
        s.[EffectiveUpdatedAtUtc],
        s.[UpdatedByName],
        s.[RowVersion]
    INTO #ScopedStudents
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) s;

    CREATE CLUSTERED INDEX [PK_Temp_ScopedStudents] ON #ScopedStudents ([PartyId]);

    -- Tính phát hiện trùng lặp trong nội bộ phạm vi được phép (KHÔNG rò rỉ liên pháp nhân)
    SELECT
        d.[PartyId],
        MAX(d.[SeverityOrder]) AS [MaxSeverity],
        COUNT(DISTINCT d.[OtherPartyId]) AS [DupCount]
    INTO #DupSummary
    FROM (
        SELECT pi1.[PartyId], pi2.[PartyId] AS [OtherPartyId], 2 AS [SeverityOrder]
        FROM [dbo].[Party_PartyIdentifications] pi1
        JOIN [dbo].[Party_PartyIdentifications] pi2
          ON UPPER(LTRIM(RTRIM(pi1.[IdentificationNumber]))) = UPPER(LTRIM(RTRIM(pi2.[IdentificationNumber])))
         AND pi1.[PartyId] <> pi2.[PartyId]
         AND NULLIF(LTRIM(RTRIM(pi1.[IdentificationNumber])), N'') IS NOT NULL
        JOIN #ScopedStudents s1 ON s1.[PartyId] = pi1.[PartyId]
        JOIN #ScopedStudents s2 ON s2.[PartyId] = pi2.[PartyId]
        UNION ALL
        SELECT s1.[PartyId], s2.[PartyId] AS [OtherPartyId], 2 AS [SeverityOrder]
        FROM #ScopedStudents s1
        JOIN #ScopedStudents s2 ON s1.[EmailNorm] IS NOT NULL AND s1.[EmailNorm] = s2.[EmailNorm] AND s1.[PartyId] <> s2.[PartyId]
        UNION ALL
        SELECT s1.[PartyId], s2.[PartyId] AS [OtherPartyId],
            CASE WHEN s1.[FullNameNorm] IS NOT NULL AND s1.[FullNameNorm] = s2.[FullNameNorm] THEN 2 ELSE 1 END AS [SeverityOrder]
        FROM #ScopedStudents s1
        JOIN #ScopedStudents s2 ON s1.[PhoneNorm] IS NOT NULL AND s1.[PhoneNorm] = s2.[PhoneNorm] AND s1.[PartyId] <> s2.[PartyId]
        UNION ALL
        SELECT s1.[PartyId], s2.[PartyId] AS [OtherPartyId], 1 AS [SeverityOrder]
        FROM #ScopedStudents s1
        JOIN #ScopedStudents s2
          ON s1.[FullNameNorm] IS NOT NULL AND s1.[DateOfBirth] IS NOT NULL
         AND s1.[FullNameNorm] = s2.[FullNameNorm] AND s1.[DateOfBirth] = s2.[DateOfBirth] AND s1.[PartyId] <> s2.[PartyId]
    ) d
    GROUP BY d.[PartyId];

    SELECT
        s.[PartyId],
        s.[Code],
        s.[FullName],
        s.[DateOfBirth],
        s.[Age],
        s.[Gender],
        s.[PrimaryPhone],
        s.[PrimaryEmail],
        s.[EducationLevelName],
        s.[DegreeName],
        s.[PermanentProvinceName],
        s.[EffectiveBusinessUnitId] AS [BusinessUnitId],
        s.[BusinessUnitName],
        s.[BranchName],
        s.[LastContactDate],
        s.[ExpectedDepartureMonth],
        s.[Status],
        s.[LegalEntityId],
        s.[LegalEntityName],
        s.[ProcessingStaffEmployeeId],
        s.[ProcessingStaffFullName],
        s.[ProcessingStaffUserId],
        s.[EffectiveSalesOwnerEmployeeId] AS [SalesOwnerEmployeeId],
        s.[SalesOwnerEmployeeCode],
        s.[SalesOwnerFullName],
        s.[SalesOwnerUserId],
        s.[AvatarDocumentId],
        s.[CompletenessScore],
        s.[CompletenessLevel],
        NULLIF(STUFF(
            (CASE WHEN s.[HasValidName] = 0 THEN N', Họ tên' ELSE N'' END) +
            (CASE WHEN s.[HasPhone] = 0 THEN N', Số điện thoại' ELSE N'' END) +
            (CASE WHEN s.[HasEmail] = 0 THEN N', Email' ELSE N'' END) +
            (CASE WHEN s.[HasValidDob] = 0 THEN N', Ngày sinh' ELSE N'' END) +
            (CASE WHEN s.[HasGender] = 0 THEN N', Giới tính' ELSE N'' END) +
            (CASE WHEN s.[HasPermanentAddress] = 0 THEN N', Địa chỉ thường trú' ELSE N'' END) +
            (CASE WHEN s.[HasSalesOwner] = 0 THEN N', Sales phụ trách' ELSE N'' END),
            1, 2, N''
        ), N'') AS [MissingFieldsCsv],
        s.[HasDataAnomaly],
        NULLIF(STUFF(
            (CASE WHEN s.[AnomalyFutureOrBadDob] = 1 THEN N', Ngày sinh không hợp lệ' ELSE N'' END) +
            (CASE WHEN s.[AnomalyInvalidEmail] = 1 THEN N', Email sai định dạng' ELSE N'' END) +
            (CASE WHEN s.[AnomalyInvalidPhone] = 1 THEN N', SĐT quá ngắn/không hợp lệ' ELSE N'' END),
            1, 2, N''
        ), N'') AS [AnomalySummary],
        CASE
            WHEN dup.[MaxSeverity] = 2 THEN N'Confirmed'
            WHEN dup.[MaxSeverity] = 1 THEN N'Suspected'
            ELSE NULL
        END AS [DuplicateSeverity],
        ISNULL(dup.[DupCount], 0) AS [DuplicateCount],
        ISNULL(cp.[ProgressLevel], N'NoChecklist') AS [DossierProgressLevel],
        cp.[ProgressPercent] AS [DossierProgressPercent],
        cp.[CountedItems] AS [DossierTotalItems],
        cp.[PassedItems] AS [DossierPassedItems],
        cp.[OverdueItems] AS [DossierOverdueItems],
        cp.[NeedsSupplementItems] AS [DossierNeedsSupplementItems],
        cp.[CurrentStageName] AS [DossierCurrentStage],
        cp.[NextDueDate] AS [DossierNextDueDate],
        cp.[OverdueItemsCsv] AS [DossierOverdueItemsCsv],
        cp.[TemplateName] AS [DossierTemplateName],
        ext.[EnrollmentDate],
        ext.[TrainingStatusItemId],
        ts.[Code] AS [TrainingStatusCode],
        ts.[Name] AS [TrainingStatusName],
        ext.[DossierMilestoneItemId],
        ms.[Code] AS [DossierMilestoneCode],
        ms.[Name] AS [DossierMilestoneName],
        ms.[DisplayOrder] AS [DossierMilestoneOrder],
        ext.[DossierMilestoneChangedAtUtc],
        e_proc_x.[EmployeeCode] AS [ProcessingStaffCode],
        s.[CreatedAtUtc],
        s.[UpdatedAtUtc],
        s.[UpdatedByName],
        s.[RowVersion]
    INTO #FilteredRows
    FROM #ScopedStudents s
    LEFT JOIN #DupSummary dup ON dup.[PartyId] = s.[PartyId]
    LEFT JOIN [dbo].[fn_Student_Checklist_Progress](@ReferenceDate) cp ON cp.[PartyId] = s.[PartyId]
    LEFT JOIN [dbo].[Std_StudentProfiles] ext ON ext.[PartyId] = s.[PartyId] AND ext.[IsDeleted] = 0
    LEFT JOIN [dbo].[System_MasterDataItems] ts ON ts.[Id] = ext.[TrainingStatusItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] ms ON ms.[Id] = ext.[DossierMilestoneItemId]
    LEFT JOIN [dbo].[Hrm_Employees] e_proc_x ON e_proc_x.[Id] = s.[ProcessingStaffEmployeeId]
    WHERE (@Status IS NULL OR s.[Status] = @Status)
      AND (@Gender IS NULL OR s.[NormalizedGender] = @Gender)
      AND (@AgeMin IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] >= @AgeMin))
      AND (@AgeMax IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] <= @AgeMax))
      AND (@LegalEntityId IS NULL OR s.[LegalEntityId] = @LegalEntityId)
      AND (@BusinessUnitId IS NULL OR s.[EffectiveBusinessUnitId] = @BusinessUnitId)
      AND (@BranchId IS NULL OR s.[BranchId] = @BranchId)
      AND (@ProcessingStaffEmployeeId IS NULL OR s.[ProcessingStaffEmployeeId] = @ProcessingStaffEmployeeId)
      AND (@HasProcessingStaff IS NULL OR (@HasProcessingStaff = 1 AND s.[ProcessingStaffEmployeeId] IS NOT NULL) OR (@HasProcessingStaff = 0 AND s.[ProcessingStaffEmployeeId] IS NULL))
      AND (@TrainingStatusItemId IS NULL OR ext.[TrainingStatusItemId] = @TrainingStatusItemId)
      AND (@DossierMilestoneItemId IS NULL OR ext.[DossierMilestoneItemId] = @DossierMilestoneItemId)
      AND (@SalesOwnerEmployeeId IS NULL OR s.[EffectiveSalesOwnerEmployeeId] = @SalesOwnerEmployeeId)
      AND (@HasSalesOwner IS NULL OR (@HasSalesOwner = 1 AND s.[HasSalesOwner] = 1) OR (@HasSalesOwner = 0 AND s.[HasSalesOwner] = 0))
      AND (@CreatedFrom IS NULL OR s.[CreatedAtUtc] >= @CreatedFrom)
      AND (@CreatedTo IS NULL OR s.[CreatedAtUtc] < DATEADD(DAY, 1, CAST(@CreatedTo AS DATE)))
      AND (@UpdatedFrom IS NULL OR s.[EffectiveUpdatedAtUtc] >= @UpdatedFrom)
      AND (@UpdatedTo IS NULL OR s.[EffectiveUpdatedAtUtc] < DATEADD(DAY, 1, CAST(@UpdatedTo AS DATE)))
      AND (
          @DataQualityFilter IS NULL
          OR (@DataQualityFilter = N'Complete' AND s.[CompletenessLevel] = N'Complete')
          OR (@DataQualityFilter = N'NeedsAttention' AND s.[CompletenessLevel] = N'NeedsAttention')
          OR (@DataQualityFilter = N'Incomplete' AND s.[CompletenessLevel] IN (N'NeedsAttention', N'Incomplete'))
          OR (@DataQualityFilter = N'CriticalIncomplete' AND s.[CompletenessLevel] = N'Incomplete')
          OR (@DataQualityFilter = N'MissingContact' AND (s.[HasPhone] = 0 OR s.[HasEmail] = 0))
          OR (@DataQualityFilter = N'UnassignedSales' AND s.[HasSalesOwner] = 0)
          OR (@DataQualityFilter = N'SuspectedDuplicate' AND ISNULL(dup.[MaxSeverity], 0) >= 1)
          OR (@DataQualityFilter = N'InvalidData' AND s.[HasDataAnomaly] = 1)
          OR (@DataQualityFilter = N'DossierOverdue' AND cp.[ProgressLevel] = N'Overdue')
          OR (@DataQualityFilter = N'DossierNeedsSupplement' AND cp.[ProgressLevel] = N'NeedsSupplement')
          OR (@DataQualityFilter = N'DossierInProgress' AND cp.[ProgressLevel] IN (N'OnTrack', N'NeedsSupplement', N'Overdue'))
          OR (@DataQualityFilter = N'DossierCompleted' AND cp.[ProgressLevel] = N'Completed')
          OR (@DataQualityFilter = N'DossierNoChecklist' AND cp.[PartyId] IS NULL)
      )
      AND (
          @SearchTerm IS NULL
          OR s.[Code] LIKE N'%' + @SearchTerm + N'%'
          OR s.[FullName] LIKE N'%' + @SearchTerm + N'%'
          OR (@HasPiiAccess = 1 AND (
              s.[RawPhone] LIKE N'%' + @SearchTerm + N'%'
              OR s.[RawEmail] LIKE N'%' + @SearchTerm + N'%'
              OR EXISTS (
                  SELECT 1 FROM [dbo].[Party_PartyIdentifications] pi_s
                  WHERE pi_s.[PartyId] = s.[PartyId] AND pi_s.[IdentificationNumber] LIKE N'%' + @SearchTerm + N'%'
              )
          ))
      );

    SELECT @TotalCount = COUNT(1) FROM #FilteredRows;

    SELECT *
    FROM #FilteredRows
    ORDER BY
        CASE WHEN @SortBy = N'FullName' AND @SortOrder = N'ASC' THEN [FullName] END ASC,
        CASE WHEN @SortBy = N'FullName' AND @SortOrder = N'DESC' THEN [FullName] END DESC,
        CASE WHEN @SortBy = N'Code' AND @SortOrder = N'ASC' THEN [Code] END ASC,
        CASE WHEN @SortBy = N'Code' AND @SortOrder = N'DESC' THEN [Code] END DESC,
        CASE WHEN @SortBy = N'DateOfBirth' AND @SortOrder = N'ASC' THEN [DateOfBirth] END ASC,
        CASE WHEN @SortBy = N'DateOfBirth' AND @SortOrder = N'DESC' THEN [DateOfBirth] END DESC,
        CASE WHEN @SortBy = N'LastContactDate' AND @SortOrder = N'ASC' THEN [LastContactDate] END ASC,
        CASE WHEN @SortBy = N'LastContactDate' AND @SortOrder = N'DESC' THEN [LastContactDate] END DESC,
        CASE WHEN @SortBy = N'Status' AND @SortOrder = N'ASC' THEN [Status] END ASC,
        CASE WHEN @SortBy = N'Status' AND @SortOrder = N'DESC' THEN [Status] END DESC,
        CASE WHEN @SortBy = N'UpdatedAtUtc' AND @SortOrder = N'ASC' THEN ISNULL([UpdatedAtUtc], [CreatedAtUtc]) END ASC,
        CASE WHEN @SortBy = N'UpdatedAtUtc' AND @SortOrder = N'DESC' THEN ISNULL([UpdatedAtUtc], [CreatedAtUtc]) END DESC,
        CASE WHEN @SortBy = N'CreatedAtUtc' AND @SortOrder = N'ASC' THEN [CreatedAtUtc] END ASC,
        CASE WHEN @SortBy = N'CreatedAtUtc' AND @SortOrder = N'DESC' THEN [CreatedAtUtc] END DESC,
        CASE WHEN @SortBy = N'CompletenessScore' AND @SortOrder = N'ASC' THEN [CompletenessScore] END ASC,
        CASE WHEN @SortBy = N'CompletenessScore' AND @SortOrder = N'DESC' THEN [CompletenessScore] END DESC,
        CASE WHEN @SortBy = N'DossierProgress' AND @SortOrder = N'ASC' THEN ISNULL([DossierProgressPercent], 101) END ASC,
        CASE WHEN @SortBy = N'DossierProgress' AND @SortOrder = N'DESC' THEN ISNULL([DossierProgressPercent], -1) END DESC,
        CASE WHEN @SortBy = N'EnrollmentDate' AND @SortOrder = N'ASC' THEN [EnrollmentDate] END ASC,
        CASE WHEN @SortBy = N'EnrollmentDate' AND @SortOrder = N'DESC' THEN [EnrollmentDate] END DESC,
        CASE WHEN @SortBy = N'DossierMilestone' AND @SortOrder = N'ASC' THEN ISNULL([DossierMilestoneOrder], 999) END ASC,
        CASE WHEN @SortBy = N'DossierMilestone' AND @SortOrder = N'DESC' THEN ISNULL([DossierMilestoneOrder], -1) END DESC,
        CASE WHEN @SortBy = N'ProcessingStaffFullName' AND @SortOrder = N'ASC' THEN [ProcessingStaffFullName] END ASC,
        CASE WHEN @SortBy = N'ProcessingStaffFullName' AND @SortOrder = N'DESC' THEN [ProcessingStaffFullName] END DESC,
        CASE WHEN @SortBy = N'SalesOwnerFullName' AND @SortOrder = N'ASC' THEN [SalesOwnerFullName] END ASC,
        CASE WHEN @SortBy = N'SalesOwnerFullName' AND @SortOrder = N'DESC' THEN [SalesOwnerFullName] END DESC,
        CASE WHEN @SortBy = N'BranchName' AND @SortOrder = N'ASC' THEN [BranchName] END ASC,
        CASE WHEN @SortBy = N'BranchName' AND @SortOrder = N'DESC' THEN [BranchName] END DESC,
        [FullName] ASC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;

    DROP TABLE #FilteredRows;
    DROP TABLE #DupSummary;
    DROP TABLE #ScopedStudents;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_Export]
    @PartyIdsCsv NVARCHAR(MAX) = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @Status NVARCHAR(30) = NULL,
    @Gender NVARCHAR(20) = NULL,
    @AgeMin INT = NULL,
    @AgeMax INT = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BusinessUnitId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @SalesOwnerEmployeeId UNIQUEIDENTIFIER = NULL,
    @HasSalesOwner BIT = NULL,
    @CreatedFrom DATETIME2(7) = NULL,
    @CreatedTo DATETIME2(7) = NULL,
    @UpdatedFrom DATETIME2(7) = NULL,
    @UpdatedTo DATETIME2(7) = NULL,
    @DataQualityFilter NVARCHAR(50) = NULL,
    @MaxRows INT = 10000,
    @ProcessingStaffEmployeeId UNIQUEIDENTIFIER = NULL,
    @HasProcessingStaff BIT = NULL,
    @TrainingStatusItemId UNIQUEIDENTIFIER = NULL,
    @DossierMilestoneItemId UNIQUEIDENTIFIER = NULL,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
        RETURN;

    IF @MaxRows < 1 SET @MaxRows = 1000;
    IF @MaxRows > 10000 SET @MaxRows = 10000;

    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @HasPiiAccess BIT = 0;
    DECLARE @ReferenceDate DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
    BEGIN
        SET @HasGlobalScope = 1;
        SET @HasPiiAccess = 1;
    END;

    IF @HasPiiAccess = 0 AND EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[IsActive] = 1 AND p.[Code] = 'party.pii.view'
    )
        SET @HasPiiAccess = 1;

    SET @PartyIdsCsv = NULLIF(LTRIM(RTRIM(@PartyIdsCsv)), N'');
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @Gender = NULLIF(LTRIM(RTRIM(@Gender)), N'');
    SET @DataQualityFilter = NULLIF(LTRIM(RTRIM(@DataQualityFilter)), N'');

    DECLARE @TargetIds TABLE ([PartyId] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @PartyIdsCsv IS NOT NULL
    BEGIN
        INSERT INTO @TargetIds ([PartyId])
        SELECT DISTINCT TRY_CAST(LTRIM(RTRIM([value])) AS UNIQUEIDENTIFIER)
        FROM STRING_SPLIT(@PartyIdsCsv, ',')
        WHERE TRY_CAST(LTRIM(RTRIM([value])) AS UNIQUEIDENTIFIER) IS NOT NULL;
    END;

    SELECT
        s.*,
        CASE WHEN EXISTS (
            SELECT 1 FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) o
            WHERE o.[PartyId] <> s.[PartyId]
              AND (
                  (s.[PhoneNorm] IS NOT NULL AND s.[PhoneNorm] = o.[PhoneNorm])
                  OR (s.[EmailNorm] IS NOT NULL AND s.[EmailNorm] = o.[EmailNorm])
              )
        ) THEN 1 ELSE 0 END AS [HasDupHint]
    INTO #ExportScoped
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) s;

    SELECT TOP (@MaxRows)
        s.[PartyId],
        s.[Code],
        s.[LastName],
        s.[FirstName],
        s.[FullName],
        s.[DateOfBirth],
        s.[Age],
        s.[Gender],
        s.[Nationality],
        s.[PrimaryPhone],
        s.[PrimaryEmail],
        CASE
            WHEN @HasPiiAccess = 1 OR s.[RawIdNumber] IS NULL THEN s.[RawIdNumber]
            WHEN LEN(s.[RawIdNumber]) <= 4 THEN N'***'
            ELSE N'***' + RIGHT(s.[RawIdNumber], 4)
        END AS [IdentificationNumber],
        s.[EducationLevelName],
        s.[DegreeName],
        s.[SchoolName],
        s.[PermanentProvinceName],
        s.[PermanentWardName],
        s.[PermanentAddressDetail],
        s.[LegalEntityName],
        s.[BusinessUnitName],
        s.[BranchName],
        s.[SalesOwnerEmployeeCode],
        s.[SalesOwnerFullName],
        s.[ProcessingStaffFullName],
        s.[LastContactDate],
        s.[ExpectedDepartureMonth],
        s.[StudyAbroadAspiration],
        s.[Status],
        s.[CompletenessScore],
        s.[CompletenessLevel],
        NULLIF(STUFF(
            (CASE WHEN s.[HasValidName] = 0 THEN N', Họ tên' ELSE N'' END) +
            (CASE WHEN s.[HasPhone] = 0 THEN N', Số điện thoại' ELSE N'' END) +
            (CASE WHEN s.[HasEmail] = 0 THEN N', Email' ELSE N'' END) +
            (CASE WHEN s.[HasValidDob] = 0 THEN N', Ngày sinh' ELSE N'' END) +
            (CASE WHEN s.[HasGender] = 0 THEN N', Giới tính' ELSE N'' END) +
            (CASE WHEN s.[HasPermanentAddress] = 0 THEN N', Địa chỉ thường trú' ELSE N'' END) +
            (CASE WHEN s.[HasSalesOwner] = 0 THEN N', Sales phụ trách' ELSE N'' END),
            1, 2, N''
        ), N'') AS [MissingFieldsCsv],
        s.[Notes],
        ext.[EnrollmentDate],
        ext.[TrainingStatusItemId],
        ts.[Code] AS [TrainingStatusCode],
        ts.[Name] AS [TrainingStatusName],
        ext.[DossierMilestoneItemId],
        ms.[Code] AS [DossierMilestoneCode],
        ms.[Name] AS [DossierMilestoneName],
        ms.[DisplayOrder] AS [DossierMilestoneOrder],
        ext.[DossierMilestoneChangedAtUtc],
        e_proc_x.[EmployeeCode] AS [ProcessingStaffCode],
        cp.[ProgressPercent] AS [DossierProgressPercent],
        cp.[ProgressLevel] AS [DossierProgressLevel],
        cp.[CurrentStageName] AS [DossierCurrentStage],
        cp.[NextDueDate] AS [DossierNextDueDate],
        cp.[OverdueItemsCsv] AS [DossierOverdueItemsCsv],
        pp.[IdentificationNumber] AS [PassportNumber],
        pp.[ExpiryDate] AS [PassportExpiryDate],
        s.[CreatedAtUtc],
        s.[UpdatedAtUtc]
    FROM #ExportScoped s
    LEFT JOIN [dbo].[Std_StudentProfiles] ext ON ext.[PartyId] = s.[PartyId] AND ext.[IsDeleted] = 0
    LEFT JOIN [dbo].[System_MasterDataItems] ts ON ts.[Id] = ext.[TrainingStatusItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] ms ON ms.[Id] = ext.[DossierMilestoneItemId]
    LEFT JOIN [dbo].[Hrm_Employees] e_proc_x ON e_proc_x.[Id] = s.[ProcessingStaffEmployeeId]
    LEFT JOIN [dbo].[fn_Student_Checklist_Progress](CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE)) cp ON cp.[PartyId] = s.[PartyId]
    OUTER APPLY (
        SELECT TOP 1
            CASE WHEN @HasPiiAccess = 1 THEN pi.[IdentificationNumber] ELSE N'***' END AS [IdentificationNumber],
            pi.[ExpiryDate]
        FROM [dbo].[Party_PartyIdentifications] pi
        WHERE pi.[PartyId] = s.[PartyId] AND UPPER(pi.[IdentificationType]) IN (N'PASSPORT', N'HO_CHIEU', N'HOCHIEU')
        ORDER BY pi.[CreatedAtUtc] DESC
    ) pp
    WHERE (@PartyIdsCsv IS NULL OR s.[PartyId] IN (SELECT [PartyId] FROM @TargetIds))
      AND (@PartyIdsCsv IS NOT NULL OR (
          (@Status IS NULL OR s.[Status] = @Status)
          AND (@Gender IS NULL OR s.[NormalizedGender] = @Gender)
          AND (@AgeMin IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] >= @AgeMin))
          AND (@AgeMax IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] <= @AgeMax))
          AND (@LegalEntityId IS NULL OR s.[LegalEntityId] = @LegalEntityId)
          AND (@BusinessUnitId IS NULL OR s.[EffectiveBusinessUnitId] = @BusinessUnitId)
          AND (@BranchId IS NULL OR s.[BranchId] = @BranchId)
          AND (@ProcessingStaffEmployeeId IS NULL OR s.[ProcessingStaffEmployeeId] = @ProcessingStaffEmployeeId)
          AND (@HasProcessingStaff IS NULL OR (@HasProcessingStaff = 1 AND s.[ProcessingStaffEmployeeId] IS NOT NULL) OR (@HasProcessingStaff = 0 AND s.[ProcessingStaffEmployeeId] IS NULL))
          AND (@TrainingStatusItemId IS NULL OR ext.[TrainingStatusItemId] = @TrainingStatusItemId)
          AND (@DossierMilestoneItemId IS NULL OR ext.[DossierMilestoneItemId] = @DossierMilestoneItemId)
          AND (@SalesOwnerEmployeeId IS NULL OR s.[EffectiveSalesOwnerEmployeeId] = @SalesOwnerEmployeeId)
          AND (@HasSalesOwner IS NULL OR (@HasSalesOwner = 1 AND s.[HasSalesOwner] = 1) OR (@HasSalesOwner = 0 AND s.[HasSalesOwner] = 0))
          AND (@CreatedFrom IS NULL OR s.[CreatedAtUtc] >= @CreatedFrom)
          AND (@CreatedTo IS NULL OR s.[CreatedAtUtc] < DATEADD(DAY, 1, CAST(@CreatedTo AS DATE)))
          AND (@UpdatedFrom IS NULL OR s.[EffectiveUpdatedAtUtc] >= @UpdatedFrom)
          AND (@UpdatedTo IS NULL OR s.[EffectiveUpdatedAtUtc] < DATEADD(DAY, 1, CAST(@UpdatedTo AS DATE)))
          AND (
              @DataQualityFilter IS NULL
              OR (@DataQualityFilter = N'Complete' AND s.[CompletenessLevel] = N'Complete')
              OR (@DataQualityFilter = N'NeedsAttention' AND s.[CompletenessLevel] = N'NeedsAttention')
              OR (@DataQualityFilter = N'Incomplete' AND s.[CompletenessLevel] IN (N'NeedsAttention', N'Incomplete'))
              OR (@DataQualityFilter = N'CriticalIncomplete' AND s.[CompletenessLevel] = N'Incomplete')
              OR (@DataQualityFilter = N'MissingContact' AND (s.[HasPhone] = 0 OR s.[HasEmail] = 0))
              OR (@DataQualityFilter = N'UnassignedSales' AND s.[HasSalesOwner] = 0)
              OR (@DataQualityFilter = N'SuspectedDuplicate' AND s.[HasDupHint] = 1)
              OR (@DataQualityFilter = N'InvalidData' AND s.[HasDataAnomaly] = 1)
              OR (@DataQualityFilter = N'DossierOverdue' AND cp.[ProgressLevel] = N'Overdue')
              OR (@DataQualityFilter = N'DossierNeedsSupplement' AND cp.[ProgressLevel] = N'NeedsSupplement')
              OR (@DataQualityFilter = N'DossierInProgress' AND cp.[ProgressLevel] IN (N'OnTrack', N'NeedsSupplement', N'Overdue'))
              OR (@DataQualityFilter = N'DossierCompleted' AND cp.[ProgressLevel] = N'Completed')
              OR (@DataQualityFilter = N'DossierNoChecklist' AND cp.[PartyId] IS NULL)
          )
          AND (
              @SearchTerm IS NULL
              OR s.[Code] LIKE N'%' + @SearchTerm + N'%'
              OR s.[FullName] LIKE N'%' + @SearchTerm + N'%'
              OR (@HasPiiAccess = 1 AND (s.[RawPhone] LIKE N'%' + @SearchTerm + N'%' OR s.[RawEmail] LIKE N'%' + @SearchTerm + N'%'))
          )
      ))
    ORDER BY s.[FullName] ASC;

    DROP TABLE #ExportScoped;
END;
GO

PRINT '--- Migration 20261113_0039 completed ---';
GO
