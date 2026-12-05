-- =========================================================================
-- MIGRATION: 20261112_0037_StudentWorkspaceEnterpriseUpgrade.sql
-- Module: Student Directory (Enterprise Workspace Upgrade)
-- Mô tả:
--   1. Tạo bảng Std_UserWorkspaceViews lưu Saved Views & Workspace Preferences
--      tách biệt tuyệt đối theo từng UserId (không chia sẻ trái phép).
--   2. Seed quyền độc lập student.directory.export & student.directory.import (Rule 40)
--      và gán cho nhóm ADMINISTRATORS + cập nhật System_Features & FeatureActionPermissions.
--   3. Tối ưu indexes cho phạm vi tổ chức + phân công Salesman.
--   4. Sửa lỗi legacy ở sp_Student_Directory_GetByPartyId (dùng party.pii.view, full GBAC scope,
--      trả đủ SalesOwnerEmployee* và ProcessingStaffEmployee*).
--   5. Nâng cấp sp_Student_Directory_GetPagedList (mở rộng filters, Direct GBAC đầy đủ,
--      tính điểm Completeness, Data Anomalies, Duplicate Severity ngay trong SQL).
--   6. Tạo sp_Student_Directory_GetStats (4 KPI bắt buộc + Data Quality summary đồng bộ).
--   7. Tạo sp_Student_Directory_GetOrgFilters (phân tầng LegalEntity -> BU -> Branch theo scope).
--   8. Tạo sp_Student_Directory_GetQuickView360 (xem nhanh 360 độ + Audit timeline + Party360 + Admission).
--   9. Tạo sp_Student_Directory_GetDuplicates (đối chiếu nghi vấn trùng lặp trong scope).
--  10. Tạo sp_Student_Directory_Export & sp_Student_Directory_GetWorkspaceViews.
--
-- Safety: Idempotent 100%, ZERO NOLOCK, fail-closed với @CurrentUserId NULL hoặc User Inactive.
-- =========================================================================

PRINT '--- Migration 20261112_0037: Student Workspace Enterprise Upgrade ---';
GO

-- =========================================================================
-- PHẦN 1: BẢNG Std_UserWorkspaceViews (SAVED VIEWS & WORKSPACE CONFIG)
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Std_UserWorkspaceViews' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Std_UserWorkspaceViews] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_UserWorkspaceViews_Id DEFAULT NEWSEQUENTIALID(),
        [UserId] UNIQUEIDENTIFIER NOT NULL,
        [WorkspaceKey] NVARCHAR(50) NOT NULL CONSTRAINT DF_Std_UserWorkspaceViews_WorkspaceKey DEFAULT N'STUDENT_DIRECTORY',
        [Name] NVARCHAR(150) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [Icon] NVARCHAR(50) NULL,
        [IsDefault] BIT NOT NULL CONSTRAINT DF_Std_UserWorkspaceViews_IsDefault DEFAULT 0,
        [IsPinned] BIT NOT NULL CONSTRAINT DF_Std_UserWorkspaceViews_IsPinned DEFAULT 1,
        [ConfigJson] NVARCHAR(MAX) NOT NULL,
        [DisplayOrder] INT NOT NULL CONSTRAINT DF_Std_UserWorkspaceViews_DisplayOrder DEFAULT 0,
        [IsDeleted] BIT NOT NULL CONSTRAINT DF_Std_UserWorkspaceViews_IsDeleted DEFAULT 0,
        [RowVersion] ROWVERSION NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_UserWorkspaceViews_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_Std_UserWorkspaceViews] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Std_UserWorkspaceViews_User] FOREIGN KEY ([UserId])
            REFERENCES [dbo].[Identity_Users]([Id]) ON DELETE NO ACTION
    );

    CREATE NONCLUSTERED INDEX [IX_Std_UserWorkspaceViews_UserWorkspace]
    ON [dbo].[Std_UserWorkspaceViews] ([UserId], [WorkspaceKey], [IsDeleted])
    INCLUDE ([Name], [IsDefault], [IsPinned], [DisplayOrder]);
END;
GO

-- =========================================================================
-- PHẦN 2: INDEXES BỔ SUNG TỐI ƯU QUERY & SCOPE
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'IX_Std_StudentProfiles_OrgScopeSales')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Std_StudentProfiles_OrgScopeSales]
    ON [dbo].[Std_StudentProfiles] ([LegalEntityId], [BusinessUnitId], [BranchId], [SalesOwnerEmployeeId])
    INCLUDE ([PartyId], [CreatedAtUtc], [UpdatedAtUtc], [LastContactDate])
    WHERE [IsDeleted] = 0;
END;
GO

-- =========================================================================
-- PHẦN 3: PERMISSIONS (Rule 40: .import & .export độc lập) & REGISTRY
-- =========================================================================
DECLARE @NewStudentPermissions TABLE (
    [Code] NVARCHAR(100),
    [Name] NVARCHAR(150),
    [Module] NVARCHAR(50),
    [Description] NVARCHAR(250)
);

INSERT INTO @NewStudentPermissions ([Code], [Name], [Module], [Description]) VALUES
('student.directory.import', N'Nhập dữ liệu học viên từ Excel/CSV', 'STUDENT', N'Cho phép tải mẫu, kiểm tra cấu trúc và import danh sách học viên hàng loạt'),
('student.directory.export', N'Xuất dữ liệu danh bạ học viên', 'STUDENT', N'Cho phép xuất danh sách học viên ra file Excel/CSV theo phạm vi được cấp quyền');

MERGE [dbo].[Identity_Permissions] AS target
USING @NewStudentPermissions AS src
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

-- Cấp cho nhóm ADMINISTRATORS (tra cứu theo Code, không hardcode ID)
DECLARE @AdminGroupId UNIQUEIDENTIFIER;
SELECT TOP 1 @AdminGroupId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS';

IF @AdminGroupId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Code] IN ('student.directory.import', 'student.directory.export')
      AND NOT EXISTS (
          SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
          WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]
      );
END;
GO

-- Cập nhật SupportedActions & Action-Permission mapping cho feature student.directory
UPDATE [dbo].[System_Features]
SET [SupportedActions] = '["view", "create", "edit", "upload", "import", "export"]',
    [UpdatedAtUtc] = SYSUTCDATETIME()
WHERE [Code] = 'student.directory';
GO

DECLARE @FeatureMappings TABLE (
    [FeatureCode] NVARCHAR(100),
    [ActionCode] NVARCHAR(50),
    [ActionName] NVARCHAR(100),
    [PermissionCode] NVARCHAR(100),
    [Description] NVARCHAR(500)
);

INSERT INTO @FeatureMappings ([FeatureCode], [ActionCode], [ActionName], [PermissionCode], [Description]) VALUES
('student.directory', 'import', N'Nhập Excel học viên', 'student.directory.import', N'Nhập danh sách học viên qua Import Wizard'),
('student.directory', 'export', N'Xuất Excel học viên', 'student.directory.export', N'Xuất danh sách học viên ra tệp Excel/CSV');

MERGE [dbo].[System_FeatureActionPermissions] AS target
USING (
    SELECT m.[ActionCode], m.[ActionName], m.[PermissionCode], m.[Description], f.[Id] AS [FeatureId], p.[Id] AS [PermissionId]
    FROM @FeatureMappings m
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
-- PHẦN 4: HELPER INLINE TABLE-VALUED FUNCTION CHO DIRECT GBAC SCOPE & QUALITY
-- Inline TVF được SQL Server optimizer mở rộng thành biểu thức inline giúp
-- toàn bộ KPI, DataGrid, Export, Duplicate Detection thống nhất 100% quy tắc.
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Student_Directory_ScopedStudents]
(
    @CurrentUserId UNIQUEIDENTIFIER,
    @HasGlobalScope BIT,
    @HasPiiAccess BIT,
    @ReferenceDate DATE
)
RETURNS TABLE
AS
RETURN
(
    WITH AllowedProfiles AS (
        SELECT prof.[PartyId]
        FROM [dbo].[Std_StudentProfiles] prof
        JOIN [dbo].[Party_Parties] p ON p.[Id] = prof.[PartyId] AND p.[IsDeleted] = 0
        WHERE prof.[IsDeleted] = 0
          AND (
              @HasGlobalScope = 1
              OR EXISTS (
                  SELECT 1
                  FROM [dbo].[Identity_Users] u
                  JOIN [dbo].[Identity_UserGroupMembers] ugm ON ugm.[UserId] = u.[Id]
                  JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
                  JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
                  JOIN [dbo].[Identity_Permissions] perm ON perm.[Id] = ugp.[PermissionId]
                  WHERE u.[Id] = @CurrentUserId
                    AND u.[IsActive] = 1
                    AND ug.[IsActive] = 1
                    AND perm.[Code] IN ('student.directory.view', 'student.directory.manage')
                    AND (
                        ug.[ScopeType] = 'Global'
                        OR (ug.[ScopeType] = 'LegalEntity' AND ugm.[ScopeLegalEntityId] = prof.[LegalEntityId])
                        OR (ug.[ScopeType] = 'BusinessUnit' AND (
                            ugm.[ScopeBusinessUnitId] = prof.[BusinessUnitId]
                            OR EXISTS (
                                SELECT 1 FROM [dbo].[Org_Branches] br_scope
                                WHERE br_scope.[Id] = prof.[BranchId]
                                  AND br_scope.[BusinessUnitId] = ugm.[ScopeBusinessUnitId]
                                  AND br_scope.[IsDeleted] = 0
                            )
                        ))
                        OR (ug.[ScopeType] = 'Branch' AND ugm.[ScopeBranchId] = prof.[BranchId])
                    )
              )
          )
    ),
    BaseRows AS (
        SELECT
            prof.[Id] AS [ProfileId],
            prof.[PartyId],
            p.[Code],
            p.[Status],
            prof.[RowVersion],
            per.[FirstName],
            per.[LastName],
            LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName]))) AS [FullName],
            per.[DateOfBirth],
            CASE
                WHEN per.[DateOfBirth] IS NOT NULL AND per.[DateOfBirth] <= @ReferenceDate AND per.[DateOfBirth] >= '1900-01-01'
                THEN DATEDIFF(YEAR, per.[DateOfBirth], @ReferenceDate) -
                     CASE WHEN MONTH(per.[DateOfBirth]) > MONTH(@ReferenceDate)
                            OR (MONTH(per.[DateOfBirth]) = MONTH(@ReferenceDate) AND DAY(per.[DateOfBirth]) > DAY(@ReferenceDate))
                          THEN 1 ELSE 0 END
                ELSE NULL
            END AS [Age],
            per.[Gender],
            CASE
                WHEN NULLIF(LTRIM(RTRIM(per.[Gender])), N'') IN (N'Male', N'Female', N'Other') THEN LTRIM(RTRIM(per.[Gender]))
                ELSE N'Unspecified'
            END AS [NormalizedGender],
            per.[Nationality],
            ph.[RawPhone],
            em.[RawEmail],
            iden.[RawIdNumber],
            NULLIF(REPLACE(REPLACE(REPLACE(REPLACE(LTRIM(RTRIM(ph.[RawPhone])), N' ', N''), N'-', N''), N'.', N''), N'+84', N'0'), N'') AS [PhoneNorm],
            NULLIF(LOWER(LTRIM(RTRIM(em.[RawEmail]))), N'') AS [EmailNorm],
            NULLIF(LOWER(LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName])))), N'') AS [FullNameNorm],
            NULLIF(UPPER(LTRIM(RTRIM(iden.[RawIdNumber]))), N'') AS [IdNumberNorm],
            prof.[EducationLevelItemId],
            edu.[Name] AS [EducationLevelName],
            prof.[DegreeItemId],
            deg.[Name] AS [DegreeName],
            prof.[SchoolItemId],
            sch.[Name] AS [SchoolName],
            prof.[AdditionalCertificates],
            prof.[EthnicityItemId],
            eth.[Name] AS [EthnicityName],
            prof.[MaritalStatusItemId],
            ms.[Name] AS [MaritalStatusName],
            prof.[LastContactDate],
            prof.[EmergencyContact1Name],
            prof.[EmergencyContact1Phone],
            prof.[EmergencyContact2Name],
            prof.[EmergencyContact2Phone],
            prof.[Notes],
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
            prof.[LegalEntityId],
            le.[Name] AS [LegalEntityName],
            COALESCE(prof.[BusinessUnitId], br.[BusinessUnitId]) AS [EffectiveBusinessUnitId],
            prof.[BusinessUnitId],
            COALESCE(bu.[Name], br_bu.[Name]) AS [BusinessUnitName],
            prof.[BranchId],
            br.[Name] AS [BranchName],
            prof.[CreatedAtUtc],
            prof.[UpdatedAtUtc],
            COALESCE(prof.[UpdatedAtUtc], prof.[CreatedAtUtc]) AS [EffectiveUpdatedAtUtc],
            u_upd.[FullName] AS [UpdatedByName],
            u_crt.[FullName] AS [CreatedByName],
            av.[AvatarDocumentId],
            prof.[StudyAbroadAspiration],
            prof.[ExpectedDepartureMonth],
            prof.[ProcessingStaffEmployeeId],
            ISNULL(LTRIM(RTRIM(CONCAT(e_proc_p.[LastName], N' ', e_proc_p.[FirstName]))), u_proc.[FullName]) AS [ProcessingStaffFullName],
            prof.[ProcessingStaffUserId],
            COALESCE(prof.[SalesOwnerEmployeeId], e_sales_u.[Id]) AS [EffectiveSalesOwnerEmployeeId],
            prof.[SalesOwnerEmployeeId],
            e_sales_eff.[EmployeeCode] AS [SalesOwnerEmployeeCode],
            CASE WHEN e_sales_eff.[Id] IS NOT NULL AND e_sales_eff.[IsDeleted] = 0 AND e_sales_eff.[Status] = 'Active' THEN 1 ELSE 0 END AS [HasActiveSalesEmployee],
            ISNULL(LTRIM(RTRIM(CONCAT(e_sales_eff_p.[LastName], N' ', e_sales_eff_p.[FirstName]))), u_sales.[FullName]) AS [SalesOwnerFullName],
            prof.[SalesOwnerUserId],
            prof.[InternalNotes],
            prof.[GraduationYear],
            prof.[HighSchoolGpaGrade10],
            prof.[HighSchoolGpaGrade11],
            prof.[HighSchoolGpaGrade12],
            -- Completeness component flags
            CASE WHEN NULLIF(LTRIM(RTRIM(per.[LastName])), N'') IS NOT NULL AND NULLIF(LTRIM(RTRIM(per.[FirstName])), N'') IS NOT NULL THEN 1 ELSE 0 END AS [HasValidName],
            CASE WHEN NULLIF(LTRIM(RTRIM(ph.[RawPhone])), N'') IS NOT NULL THEN 1 ELSE 0 END AS [HasPhone],
            CASE WHEN NULLIF(LTRIM(RTRIM(em.[RawEmail])), N'') IS NOT NULL THEN 1 ELSE 0 END AS [HasEmail],
            CASE WHEN per.[DateOfBirth] IS NOT NULL AND per.[DateOfBirth] <= @ReferenceDate AND per.[DateOfBirth] >= '1900-01-01' THEN 1 ELSE 0 END AS [HasValidDob],
            CASE WHEN LTRIM(RTRIM(ISNULL(per.[Gender], N''))) IN (N'Male', N'Female', N'Other') THEN 1 ELSE 0 END AS [HasGender],
            CASE WHEN pa.[ProvinceUnitId] IS NOT NULL OR NULLIF(LTRIM(RTRIM(pa.[Detail])), N'') IS NOT NULL THEN 1 ELSE 0 END AS [HasPermanentAddress],
            CASE WHEN COALESCE(prof.[SalesOwnerEmployeeId], e_sales_u.[Id], prof.[SalesOwnerUserId]) IS NOT NULL THEN 1 ELSE 0 END AS [HasSalesOwner],
            -- Anomaly checks
            CASE WHEN per.[DateOfBirth] IS NOT NULL AND (per.[DateOfBirth] > @ReferenceDate OR per.[DateOfBirth] < '1900-01-01') THEN 1 ELSE 0 END AS [AnomalyFutureOrBadDob],
            CASE WHEN em.[RawEmail] IS NOT NULL AND (em.[RawEmail] NOT LIKE N'%_@_%.__%' OR em.[RawEmail] LIKE N'% %') THEN 1 ELSE 0 END AS [AnomalyInvalidEmail],
            CASE WHEN ph.[RawPhone] IS NOT NULL AND LEN(REPLACE(REPLACE(REPLACE(ph.[RawPhone], N' ', N''), N'-', N''), N'+', N'')) < 8 THEN 1 ELSE 0 END AS [AnomalyInvalidPhone]
        FROM AllowedProfiles ap
        JOIN [dbo].[Std_StudentProfiles] prof ON prof.[PartyId] = ap.[PartyId]
        JOIN [dbo].[Party_Parties] p ON p.[Id] = prof.[PartyId]
        LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
        LEFT JOIN [dbo].[System_MasterDataItems] edu ON edu.[Id] = prof.[EducationLevelItemId]
        LEFT JOIN [dbo].[System_MasterDataItems] deg ON deg.[Id] = prof.[DegreeItemId]
        LEFT JOIN [dbo].[System_MasterDataItems] sch ON sch.[Id] = prof.[SchoolItemId]
        LEFT JOIN [dbo].[System_MasterDataItems] eth ON eth.[Id] = prof.[EthnicityItemId]
        LEFT JOIN [dbo].[System_MasterDataItems] ms ON ms.[Id] = prof.[MaritalStatusItemId]
        LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = prof.[LegalEntityId]
        LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = prof.[BusinessUnitId]
        LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = prof.[BranchId]
        LEFT JOIN [dbo].[Org_BusinessUnits] br_bu ON br_bu.[Id] = br.[BusinessUnitId]
        LEFT JOIN [dbo].[Identity_Users] u_upd ON u_upd.[Id] = prof.[UpdatedByUserId]
        LEFT JOIN [dbo].[Identity_Users] u_crt ON u_crt.[Id] = prof.[CreatedByUserId]
        LEFT JOIN [dbo].[Hrm_Employees] e_proc ON e_proc.[Id] = prof.[ProcessingStaffEmployeeId]
        LEFT JOIN [dbo].[Party_Persons] e_proc_p ON e_proc_p.[PartyId] = e_proc.[PartyId]
        LEFT JOIN [dbo].[Identity_Users] u_proc ON u_proc.[Id] = prof.[ProcessingStaffUserId]
        LEFT JOIN [dbo].[Hrm_Employees] e_sales_u ON prof.[SalesOwnerEmployeeId] IS NULL AND prof.[SalesOwnerUserId] IS NOT NULL AND e_sales_u.[UserId] = prof.[SalesOwnerUserId] AND e_sales_u.[IsDeleted] = 0
        LEFT JOIN [dbo].[Hrm_Employees] e_sales_eff ON e_sales_eff.[Id] = COALESCE(prof.[SalesOwnerEmployeeId], e_sales_u.[Id])
        LEFT JOIN [dbo].[Party_Persons] e_sales_eff_p ON e_sales_eff_p.[PartyId] = e_sales_eff.[PartyId]
        LEFT JOIN [dbo].[Identity_Users] u_sales ON u_sales.[Id] = prof.[SalesOwnerUserId]
        LEFT JOIN [dbo].[Std_StudentAddresses] pa ON pa.[PartyId] = p.[Id] AND pa.[AddressType] = 'Permanent' AND pa.[IsDeleted] = 0
        LEFT JOIN [dbo].[System_GeographyUnitVersions] pv ON pv.[Id] = pa.[ProvinceUnitVersionId]
        LEFT JOIN [dbo].[System_GeographyUnitVersions] wv ON wv.[Id] = pa.[WardUnitVersionId]
        LEFT JOIN [dbo].[Std_StudentAddresses] ta ON ta.[PartyId] = p.[Id] AND ta.[AddressType] = 'Temporary' AND ta.[IsDeleted] = 0
        LEFT JOIN [dbo].[System_GeographyUnitVersions] tv ON tv.[Id] = ta.[ProvinceUnitVersionId]
        LEFT JOIN [dbo].[System_GeographyUnitVersions] twv ON twv.[Id] = ta.[WardUnitVersionId]
        OUTER APPLY (
            SELECT TOP 1 cm.[Value] AS [RawPhone]
            FROM [dbo].[Party_PartyContactMethods] cm
            WHERE cm.[PartyId] = p.[Id] AND cm.[ContactType] = 'Phone'
            ORDER BY cm.[IsPrimary] DESC, cm.[CreatedAtUtc] DESC
        ) ph
        OUTER APPLY (
            SELECT TOP 1 cm.[Value] AS [RawEmail]
            FROM [dbo].[Party_PartyContactMethods] cm
            WHERE cm.[PartyId] = p.[Id] AND cm.[ContactType] = 'Email'
            ORDER BY cm.[IsPrimary] DESC, cm.[CreatedAtUtc] DESC
        ) em
        OUTER APPLY (
            SELECT TOP 1 iden.[IdentificationNumber] AS [RawIdNumber]
            FROM [dbo].[Party_PartyIdentifications] iden
            WHERE iden.[PartyId] = p.[Id]
            ORDER BY iden.[CreatedAtUtc] DESC
        ) iden
        OUTER APPLY (
            SELECT TOP 1 sd.[DocumentId] AS [AvatarDocumentId]
            FROM [dbo].[Std_StudentDocuments] sd
            JOIN [dbo].[Doc_Documents] d ON d.[Id] = sd.[DocumentId] AND d.[IsDeleted] = 0
            WHERE sd.[PartyId] = p.[Id] AND sd.[DocumentCategory] = 'Avatar' AND sd.[IsActive] = 1
            ORDER BY sd.[LinkedAtUtc] DESC
        ) av
    )
    SELECT
        b.*,
        (b.[HasValidName] * 20 + b.[HasPhone] * 20 + b.[HasEmail] * 10 + b.[HasValidDob] * 20 + b.[HasGender] * 10 + b.[HasPermanentAddress] * 10 + b.[HasSalesOwner] * 10) AS [CompletenessScore],
        CASE
            WHEN (b.[HasValidName] * 20 + b.[HasPhone] * 20 + b.[HasEmail] * 10 + b.[HasValidDob] * 20 + b.[HasGender] * 10 + b.[HasPermanentAddress] * 10 + b.[HasSalesOwner] * 10) >= 80
                 AND b.[HasValidName] = 1 AND (b.[HasPhone] = 1 OR b.[HasEmail] = 1) THEN N'Complete'
            WHEN (b.[HasValidName] * 20 + b.[HasPhone] * 20 + b.[HasEmail] * 10 + b.[HasValidDob] * 20 + b.[HasGender] * 10 + b.[HasPermanentAddress] * 10 + b.[HasSalesOwner] * 10) >= 50 THEN N'NeedsAttention'
            ELSE N'Incomplete'
        END AS [CompletenessLevel],
        CASE
            WHEN @HasPiiAccess = 1 OR b.[RawPhone] IS NULL THEN b.[RawPhone]
            WHEN LEN(b.[RawPhone]) <= 6 THEN N'***' + RIGHT(b.[RawPhone], 3)
            ELSE LEFT(b.[RawPhone], 3) + N'***' + RIGHT(b.[RawPhone], 3)
        END AS [PrimaryPhone],
        CASE
            WHEN @HasPiiAccess = 1 OR b.[RawEmail] IS NULL THEN b.[RawEmail]
            WHEN CHARINDEX(N'@', b.[RawEmail]) > 2
                THEN LEFT(b.[RawEmail], 2) + N'***@' + SUBSTRING(b.[RawEmail], CHARINDEX(N'@', b.[RawEmail]) + 1, 200)
            ELSE N'***'
        END AS [PrimaryEmail],
        CAST(
            CASE WHEN b.[AnomalyFutureOrBadDob] = 1 OR b.[AnomalyInvalidEmail] = 1 OR b.[AnomalyInvalidPhone] = 1 THEN 1 ELSE 0 END
        AS BIT) AS [HasDataAnomaly]
    FROM BaseRows b
);
GO

-- =========================================================================
-- PHẦN 5: SỬA & NÂNG CẤP sp_Student_Directory_GetByPartyId
-- Khắc phục thiếu sót ở migration 0035: áp dụng đúng permission 'party.pii.view',
-- Direct GBAC toàn diện (Global/LegalEntity/BU/Branch) và trả đủ Sales/Processing Staff Employee.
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
        s.[HighSchoolGpaGrade12]
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) s
    LEFT JOIN [dbo].[Hrm_Employees] e_proc ON e_proc.[Id] = s.[ProcessingStaffEmployeeId]
    LEFT JOIN [dbo].[Hrm_Employees] e_sales ON e_sales.[Id] = s.[EffectiveSalesOwnerEmployeeId]
    WHERE @IsActiveUser = 1 AND s.[PartyId] = @PartyId;

    SET @TotalCount = @@ROWCOUNT;
END;
GO

-- =========================================================================
-- PHẦN 6: sp_Student_Directory_GetPagedList (UPGRADED WITH FILTERS, COMPLETENESS, DUPLICATES)
-- Lưu ý: Giữ nguyên thứ tự 10 tham số đầu + @TotalCount OUTPUT để tương thích ngược,
-- mở rộng tham số mới có giá trị mặc định NULL.
-- =========================================================================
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
    @DataQualityFilter NVARCHAR(50) = NULL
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
        s.[CreatedAtUtc],
        s.[UpdatedAtUtc],
        s.[UpdatedByName],
        s.[RowVersion]
    INTO #FilteredRows
    FROM #ScopedStudents s
    LEFT JOIN #DupSummary dup ON dup.[PartyId] = s.[PartyId]
    WHERE (@Status IS NULL OR s.[Status] = @Status)
      AND (@Gender IS NULL OR s.[NormalizedGender] = @Gender)
      AND (@AgeMin IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] >= @AgeMin))
      AND (@AgeMax IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] <= @AgeMax))
      AND (@LegalEntityId IS NULL OR s.[LegalEntityId] = @LegalEntityId)
      AND (@BusinessUnitId IS NULL OR s.[EffectiveBusinessUnitId] = @BusinessUnitId)
      AND (@BranchId IS NULL OR s.[BranchId] = @BranchId)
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

-- =========================================================================
-- PHẦN 7: sp_Student_Directory_GetStats (4 KPI CHÍNH + DATA QUALITY SUMMARY)
-- Sử dụng CHÍNH XÁC cùng tập bộ lọc và Direct GBAC scope với DataGrid.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetStats]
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
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @ReferenceDate DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
    BEGIN
        SELECT
            0 AS [TotalStudents], 0 AS [ActiveCount], 0 AS [InactiveCount], 0 AS [NewLast30DaysCount],
            0 AS [MaleCount], 0 AS [FemaleCount], 0 AS [OtherGenderCount], 0 AS [UnspecifiedGenderCount],
            CAST(0 AS DECIMAL(5,1)) AS [MalePercentage], CAST(0 AS DECIMAL(5,1)) AS [FemalePercentage],
            CAST(NULL AS DECIMAL(5,1)) AS [AverageAge], 0 AS [ValidDobCount], 0 AS [MissingOrInvalidDobCount],
            @ReferenceDate AS [ReferenceDate],
            0 AS [CompleteCount], 0 AS [NeedsAttentionCount], 0 AS [IncompleteCount], 0 AS [MissingContactCount],
            0 AS [UnassignedSalesCount], 0 AS [SuspectedDuplicateCount], 0 AS [ConfirmedDuplicateCount], 0 AS [InvalidDataCount];
        SELECT TOP 0
            CAST(0 AS INT) AS [Rank],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [EmployeeId],
            CAST(N'' AS NVARCHAR(50)) AS [EmployeeCode],
            CAST(N'' AS NVARCHAR(200)) AS [FullName],
            CAST(NULL AS NVARCHAR(200)) AS [JobTitle],
            CAST(NULL AS NVARCHAR(200)) AS [Department],
            0 AS [StudentCount],
            CAST(0 AS DECIMAL(5,1)) AS [SharePercentage];
        RETURN;
    END;

    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @HasPiiAccess BIT = 0;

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

    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @Gender = NULLIF(LTRIM(RTRIM(@Gender)), N'');
    SET @DataQualityFilter = NULLIF(LTRIM(RTRIM(@DataQualityFilter)), N'');

    SELECT
        s.[PartyId],
        s.[Code],
        s.[FullName],
        s.[DateOfBirth],
        s.[Age],
        s.[NormalizedGender],
        s.[RawPhone],
        s.[RawEmail],
        s.[PhoneNorm],
        s.[EmailNorm],
        s.[FullNameNorm],
        s.[LegalEntityId],
        s.[EffectiveBusinessUnitId],
        s.[BranchId],
        s.[Status],
        s.[EffectiveSalesOwnerEmployeeId],
        s.[SalesOwnerEmployeeCode],
        s.[SalesOwnerFullName],
        s.[HasActiveSalesEmployee],
        s.[HasPhone],
        s.[HasEmail],
        s.[HasValidDob],
        s.[HasSalesOwner],
        s.[CompletenessLevel],
        s.[HasDataAnomaly],
        s.[CreatedAtUtc],
        s.[EffectiveUpdatedAtUtc]
    INTO #ScopedStatsStudents
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) s;

    CREATE CLUSTERED INDEX [PK_Temp_ScopedStatsStudents] ON #ScopedStatsStudents ([PartyId]);

    SELECT
        d.[PartyId],
        MAX(d.[SeverityOrder]) AS [MaxSeverity]
    INTO #DupStatsSummary
    FROM (
        SELECT pi1.[PartyId], 2 AS [SeverityOrder]
        FROM [dbo].[Party_PartyIdentifications] pi1
        JOIN [dbo].[Party_PartyIdentifications] pi2
          ON UPPER(LTRIM(RTRIM(pi1.[IdentificationNumber]))) = UPPER(LTRIM(RTRIM(pi2.[IdentificationNumber])))
         AND pi1.[PartyId] <> pi2.[PartyId]
         AND NULLIF(LTRIM(RTRIM(pi1.[IdentificationNumber])), N'') IS NOT NULL
        JOIN #ScopedStatsStudents s1 ON s1.[PartyId] = pi1.[PartyId]
        JOIN #ScopedStatsStudents s2 ON s2.[PartyId] = pi2.[PartyId]
        UNION ALL
        SELECT s1.[PartyId], 2 AS [SeverityOrder]
        FROM #ScopedStatsStudents s1
        JOIN #ScopedStatsStudents s2 ON s1.[EmailNorm] IS NOT NULL AND s1.[EmailNorm] = s2.[EmailNorm] AND s1.[PartyId] <> s2.[PartyId]
        UNION ALL
        SELECT s1.[PartyId], CASE WHEN s1.[FullNameNorm] IS NOT NULL AND s1.[FullNameNorm] = s2.[FullNameNorm] THEN 2 ELSE 1 END AS [SeverityOrder]
        FROM #ScopedStatsStudents s1
        JOIN #ScopedStatsStudents s2 ON s1.[PhoneNorm] IS NOT NULL AND s1.[PhoneNorm] = s2.[PhoneNorm] AND s1.[PartyId] <> s2.[PartyId]
        UNION ALL
        SELECT s1.[PartyId], 1 AS [SeverityOrder]
        FROM #ScopedStatsStudents s1
        JOIN #ScopedStatsStudents s2
          ON s1.[FullNameNorm] IS NOT NULL AND s1.[DateOfBirth] IS NOT NULL
         AND s1.[FullNameNorm] = s2.[FullNameNorm] AND s1.[DateOfBirth] = s2.[DateOfBirth] AND s1.[PartyId] <> s2.[PartyId]
    ) d
    GROUP BY d.[PartyId];

    SELECT
        s.*,
        ISNULL(dup.[MaxSeverity], 0) AS [DupSeverity]
    INTO #FilteredStatsStudents
    FROM #ScopedStatsStudents s
    LEFT JOIN #DupStatsSummary dup ON dup.[PartyId] = s.[PartyId]
    WHERE (@Status IS NULL OR s.[Status] = @Status)
      AND (@Gender IS NULL OR s.[NormalizedGender] = @Gender)
      AND (@AgeMin IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] >= @AgeMin))
      AND (@AgeMax IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] <= @AgeMax))
      AND (@LegalEntityId IS NULL OR s.[LegalEntityId] = @LegalEntityId)
      AND (@BusinessUnitId IS NULL OR s.[EffectiveBusinessUnitId] = @BusinessUnitId)
      AND (@BranchId IS NULL OR s.[BranchId] = @BranchId)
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

    DECLARE @Total INT = (SELECT COUNT(1) FROM #FilteredStatsStudents);
    DECLARE @ThirtyDaysAgo DATETIME2(7) = DATEADD(DAY, -30, SYSUTCDATETIME());

    -- Result Set 1: KPI 1, KPI 2, KPI 3 & Data Quality Summary
    SELECT
        @Total AS [TotalStudents],
        ISNULL(SUM(CASE WHEN [Status] = N'Active' THEN 1 ELSE 0 END), 0) AS [ActiveCount],
        ISNULL(SUM(CASE WHEN [Status] <> N'Active' THEN 1 ELSE 0 END), 0) AS [InactiveCount],
        ISNULL(SUM(CASE WHEN [CreatedAtUtc] >= @ThirtyDaysAgo THEN 1 ELSE 0 END), 0) AS [NewLast30DaysCount],
        ISNULL(SUM(CASE WHEN [NormalizedGender] = N'Male' THEN 1 ELSE 0 END), 0) AS [MaleCount],
        ISNULL(SUM(CASE WHEN [NormalizedGender] = N'Female' THEN 1 ELSE 0 END), 0) AS [FemaleCount],
        ISNULL(SUM(CASE WHEN [NormalizedGender] = N'Other' THEN 1 ELSE 0 END), 0) AS [OtherGenderCount],
        ISNULL(SUM(CASE WHEN [NormalizedGender] = N'Unspecified' THEN 1 ELSE 0 END), 0) AS [UnspecifiedGenderCount],
        CASE WHEN @Total > 0 THEN CAST(ROUND(ISNULL(SUM(CASE WHEN [NormalizedGender] = N'Male' THEN 1 ELSE 0 END), 0) * 100.0 / @Total, 1) AS DECIMAL(5,1)) ELSE CAST(0 AS DECIMAL(5,1)) END AS [MalePercentage],
        CASE WHEN @Total > 0 THEN CAST(ROUND(ISNULL(SUM(CASE WHEN [NormalizedGender] = N'Female' THEN 1 ELSE 0 END), 0) * 100.0 / @Total, 1) AS DECIMAL(5,1)) ELSE CAST(0 AS DECIMAL(5,1)) END AS [FemalePercentage],
        CASE
            WHEN ISNULL(SUM(CASE WHEN [HasValidDob] = 1 THEN 1 ELSE 0 END), 0) > 0
            THEN CAST(ROUND(AVG(CASE WHEN [HasValidDob] = 1 THEN CAST([Age] AS DECIMAL(10,4)) ELSE NULL END), 1) AS DECIMAL(5,1))
            ELSE NULL
        END AS [AverageAge],
        ISNULL(SUM(CASE WHEN [HasValidDob] = 1 THEN 1 ELSE 0 END), 0) AS [ValidDobCount],
        ISNULL(SUM(CASE WHEN [HasValidDob] = 0 THEN 1 ELSE 0 END), 0) AS [MissingOrInvalidDobCount],
        @ReferenceDate AS [ReferenceDate],
        ISNULL(SUM(CASE WHEN [CompletenessLevel] = N'Complete' THEN 1 ELSE 0 END), 0) AS [CompleteCount],
        ISNULL(SUM(CASE WHEN [CompletenessLevel] = N'NeedsAttention' THEN 1 ELSE 0 END), 0) AS [NeedsAttentionCount],
        ISNULL(SUM(CASE WHEN [CompletenessLevel] IN (N'NeedsAttention', N'Incomplete') THEN 1 ELSE 0 END), 0) AS [IncompleteCount],
        ISNULL(SUM(CASE WHEN [HasPhone] = 0 OR [HasEmail] = 0 THEN 1 ELSE 0 END), 0) AS [MissingContactCount],
        ISNULL(SUM(CASE WHEN [HasSalesOwner] = 0 THEN 1 ELSE 0 END), 0) AS [UnassignedSalesCount],
        ISNULL(SUM(CASE WHEN [DupSeverity] >= 1 THEN 1 ELSE 0 END), 0) AS [SuspectedDuplicateCount],
        ISNULL(SUM(CASE WHEN [DupSeverity] = 2 THEN 1 ELSE 0 END), 0) AS [ConfirmedDuplicateCount],
        ISNULL(SUM(CASE WHEN [HasDataAnomaly] = 1 THEN 1 ELSE 0 END), 0) AS [InvalidDataCount]
    FROM #FilteredStatsStudents;

    -- Result Set 2: KPI 4 — Top 3 Salesman (Xếp hạng theo số học viên duy nhất đang phụ trách hiệu lực)
    SELECT TOP 3
        CAST(ROW_NUMBER() OVER (ORDER BY COUNT(DISTINCT f.[PartyId]) DESC, e.[EmployeeCode] ASC, e.[Id] ASC) AS INT) AS [Rank],
        e.[Id] AS [EmployeeId],
        e.[EmployeeCode],
        LTRIM(RTRIM(CONCAT(ep.[LastName], N' ', ep.[FirstName]))) AS [FullName],
        e.[JobTitle],
        e.[Department],
        COUNT(DISTINCT f.[PartyId]) AS [StudentCount],
        CASE WHEN @Total > 0 THEN CAST(ROUND(COUNT(DISTINCT f.[PartyId]) * 100.0 / @Total, 1) AS DECIMAL(5,1)) ELSE CAST(0 AS DECIMAL(5,1)) END AS [SharePercentage]
    FROM #FilteredStatsStudents f
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = f.[EffectiveSalesOwnerEmployeeId] AND e.[IsDeleted] = 0 AND e.[Status] = 'Active'
    JOIN [dbo].[Party_Persons] ep ON ep.[PartyId] = e.[PartyId]
    WHERE f.[EffectiveSalesOwnerEmployeeId] IS NOT NULL
    GROUP BY e.[Id], e.[EmployeeCode], ep.[LastName], ep.[FirstName], e.[JobTitle], e.[Department]
    ORDER BY COUNT(DISTINCT f.[PartyId]) DESC, e.[EmployeeCode] ASC, e.[Id] ASC;

    DROP TABLE #FilteredStatsStudents;
    DROP TABLE #DupStatsSummary;
    DROP TABLE #ScopedStatsStudents;
END;
GO

-- =========================================================================
-- PHẦN 8: sp_Student_Directory_GetOrgFilters (CASCADING ORG TREE TRONG PHẠM VI QUYỀN)
-- Chỉ trả về Pháp nhân -> Khối/BU -> Cơ sở thuộc scope xem học viên của user.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetOrgFilters]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id], CAST(N'' AS NVARCHAR(50)) AS [Code], CAST(N'' AS NVARCHAR(200)) AS [Name], CAST(NULL AS UNIQUEIDENTIFIER) AS [ParentId];
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id], CAST(N'' AS NVARCHAR(50)) AS [Code], CAST(N'' AS NVARCHAR(200)) AS [Name], CAST(NULL AS UNIQUEIDENTIFIER) AS [ParentId];
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id], CAST(N'' AS NVARCHAR(50)) AS [Code], CAST(N'' AS NVARCHAR(200)) AS [Name], CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId], CAST(NULL AS UNIQUEIDENTIFIER) AS [BusinessUnitId];
        RETURN;
    END;

    DECLARE @HasGlobalScope BIT = 0;
    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
        SET @HasGlobalScope = 1;

    -- Allowed Grants
    SELECT DISTINCT
        ug.[ScopeType],
        ugm.[ScopeLegalEntityId],
        ugm.[ScopeBusinessUnitId],
        ugm.[ScopeBranchId]
    INTO #StudentGrants
    FROM [dbo].[Identity_UserGroupMembers] ugm
    JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
    JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
    JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
    WHERE ugm.[UserId] = @CurrentUserId
      AND ug.[IsActive] = 1
      AND p.[Code] IN ('student.directory.view', 'student.directory.manage');

    IF EXISTS (SELECT 1 FROM #StudentGrants WHERE [ScopeType] = 'Global')
        SET @HasGlobalScope = 1;

    -- 1. Legal Entities
    SELECT DISTINCT
        le.[Id],
        le.[Code],
        le.[Name],
        CAST(NULL AS UNIQUEIDENTIFIER) AS [ParentId]
    FROM [dbo].[Org_LegalEntities] le
    WHERE le.[IsDeleted] = 0 AND le.[Status] = 'Active'
      AND (
          @HasGlobalScope = 1
          OR EXISTS (
              SELECT 1 FROM #StudentGrants g
              WHERE (g.[ScopeType] = 'LegalEntity' AND g.[ScopeLegalEntityId] = le.[Id])
                 OR (g.[ScopeType] = 'BusinessUnit' AND EXISTS (SELECT 1 FROM [dbo].[Org_BusinessUnits] b WHERE b.[Id] = g.[ScopeBusinessUnitId] AND b.[LegalEntityId] = le.[Id] AND b.[IsDeleted] = 0))
                 OR (g.[ScopeType] = 'Branch' AND EXISTS (SELECT 1 FROM [dbo].[Org_Branches] br WHERE br.[Id] = g.[ScopeBranchId] AND br.[LegalEntityId] = le.[Id] AND br.[IsDeleted] = 0))
          )
      )
    ORDER BY le.[Name];

    -- 2. Business Units
    SELECT DISTINCT
        bu.[Id],
        bu.[Code],
        bu.[Name],
        bu.[LegalEntityId] AS [ParentId]
    FROM [dbo].[Org_BusinessUnits] bu
    WHERE bu.[IsDeleted] = 0 AND bu.[Status] = 'Active'
      AND (
          @HasGlobalScope = 1
          OR EXISTS (
              SELECT 1 FROM #StudentGrants g
              WHERE (g.[ScopeType] = 'LegalEntity' AND g.[ScopeLegalEntityId] = bu.[LegalEntityId])
                 OR (g.[ScopeType] = 'BusinessUnit' AND g.[ScopeBusinessUnitId] = bu.[Id])
                 OR (g.[ScopeType] = 'Branch' AND EXISTS (SELECT 1 FROM [dbo].[Org_Branches] br WHERE br.[Id] = g.[ScopeBranchId] AND br.[BusinessUnitId] = bu.[Id] AND br.[IsDeleted] = 0))
          )
      )
    ORDER BY bu.[Name];

    -- 3. Branches
    SELECT DISTINCT
        br.[Id],
        br.[Code],
        br.[Name],
        br.[LegalEntityId],
        br.[BusinessUnitId]
    FROM [dbo].[Org_Branches] br
    WHERE br.[IsDeleted] = 0 AND br.[Status] = 'Active'
      AND (
          @HasGlobalScope = 1
          OR EXISTS (
              SELECT 1 FROM #StudentGrants g
              WHERE (g.[ScopeType] = 'LegalEntity' AND g.[ScopeLegalEntityId] = br.[LegalEntityId])
                 OR (g.[ScopeType] = 'BusinessUnit' AND g.[ScopeBusinessUnitId] = br.[BusinessUnitId])
                 OR (g.[ScopeType] = 'Branch' AND g.[ScopeBranchId] = br.[Id])
          )
      )
    ORDER BY br.[Name];

    DROP TABLE #StudentGrants;
END;
GO

-- =========================================================================
-- PHẦN 9: sp_Student_Directory_GetQuickView360
-- Trả về toàn bộ thông tin xem nhanh 360 độ trong 1 roundtrip MultipleResultSets
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetQuickView360]
    @PartyId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL OR @PartyId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
        RETURN;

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

    -- Cache all scoped students to guarantee access check + duplicate scan
    SELECT *
    INTO #QuickScoped
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate);

    DECLARE @TargetProfileId UNIQUEIDENTIFIER;
    SELECT TOP 1 @TargetProfileId = [ProfileId] FROM #QuickScoped WHERE [PartyId] = @PartyId;

    IF @TargetProfileId IS NULL
    BEGIN
        DROP TABLE #QuickScoped;
        RETURN;
    END;

    -- 1. Main Profile Overview & Quality Metadata
    SELECT
        q.[PartyId],
        q.[Code],
        q.[Status],
        q.[RowVersion],
        q.[FirstName],
        q.[LastName],
        q.[FullName],
        q.[DateOfBirth],
        q.[Age],
        q.[Gender],
        q.[Nationality],
        q.[PrimaryPhone],
        q.[PrimaryEmail],
        q.[EducationLevelItemId],
        q.[EducationLevelName],
        q.[DegreeItemId],
        q.[DegreeName],
        q.[SchoolItemId],
        q.[SchoolName],
        q.[AdditionalCertificates],
        q.[EthnicityItemId],
        q.[EthnicityName],
        q.[MaritalStatusItemId],
        q.[MaritalStatusName],
        q.[LastContactDate],
        q.[EmergencyContact1Name],
        q.[EmergencyContact1Phone],
        q.[EmergencyContact2Name],
        q.[EmergencyContact2Phone],
        q.[Notes],
        q.[PermanentProvinceUnitId],
        q.[PermanentProvinceName],
        q.[PermanentWardUnitId],
        q.[PermanentWardName],
        q.[PermanentAddressDetail],
        q.[TemporaryProvinceUnitId],
        q.[TemporaryProvinceName],
        q.[TemporaryWardUnitId],
        q.[TemporaryWardName],
        q.[TemporaryAddressDetail],
        q.[LegalEntityId],
        q.[LegalEntityName],
        q.[EffectiveBusinessUnitId] AS [BusinessUnitId],
        q.[BusinessUnitName],
        q.[BranchId],
        q.[BranchName],
        q.[CreatedAtUtc],
        q.[UpdatedAtUtc],
        q.[CreatedByName],
        q.[UpdatedByName],
        q.[AvatarDocumentId],
        q.[StudyAbroadAspiration],
        q.[ExpectedDepartureMonth],
        q.[ProcessingStaffEmployeeId],
        q.[ProcessingStaffFullName],
        e_proc.[EmployeeCode] AS [ProcessingStaffCode],
        e_proc.[JobTitle] AS [ProcessingStaffJobTitle],
        q.[ProcessingStaffUserId],
        q.[EffectiveSalesOwnerEmployeeId] AS [SalesOwnerEmployeeId],
        q.[SalesOwnerFullName],
        q.[SalesOwnerEmployeeCode] AS [SalesOwnerCode],
        e_sales.[JobTitle] AS [SalesOwnerJobTitle],
        q.[SalesOwnerUserId],
        q.[InternalNotes],
        q.[GraduationYear],
        q.[HighSchoolGpaGrade10],
        q.[HighSchoolGpaGrade11],
        q.[HighSchoolGpaGrade12],
        q.[CompletenessScore],
        q.[CompletenessLevel],
        q.[HasValidName],
        q.[HasPhone],
        q.[HasEmail],
        q.[HasValidDob],
        q.[HasGender],
        q.[HasPermanentAddress],
        q.[HasSalesOwner],
        q.[HasDataAnomaly],
        q.[AnomalyFutureOrBadDob],
        q.[AnomalyInvalidEmail],
        q.[AnomalyInvalidPhone]
    FROM #QuickScoped q
    LEFT JOIN [dbo].[Hrm_Employees] e_proc ON e_proc.[Id] = q.[ProcessingStaffEmployeeId]
    LEFT JOIN [dbo].[Hrm_Employees] e_sales ON e_sales.[Id] = q.[EffectiveSalesOwnerEmployeeId]
    WHERE q.[PartyId] = @PartyId;

    -- 2. Duplicate Matches (strictly within user's accessible scope)
    SELECT
        o.[PartyId],
        o.[Code],
        o.[FullName],
        o.[DateOfBirth],
        o.[PrimaryPhone],
        o.[PrimaryEmail],
        o.[LegalEntityName],
        o.[BranchName],
        CASE
            WHEN MAX(m.[SeverityOrder]) = 2 THEN N'Confirmed'
            ELSE N'Suspected'
        END AS [MatchSeverity],
        STRING_AGG(m.[Reason], N'; ') AS [MatchReason]
    FROM (
        SELECT pi2.[PartyId], 2 AS [SeverityOrder], N'Trùng số CCCD/Hộ chiếu' AS [Reason]
        FROM [dbo].[Party_PartyIdentifications] pi1
        JOIN [dbo].[Party_PartyIdentifications] pi2
          ON UPPER(LTRIM(RTRIM(pi1.[IdentificationNumber]))) = UPPER(LTRIM(RTRIM(pi2.[IdentificationNumber])))
         AND pi2.[PartyId] <> @PartyId
         AND NULLIF(LTRIM(RTRIM(pi1.[IdentificationNumber])), N'') IS NOT NULL
        WHERE pi1.[PartyId] = @PartyId
        UNION ALL
        SELECT o.[PartyId], 2 AS [SeverityOrder], N'Trùng Email chính' AS [Reason]
        FROM #QuickScoped t
        JOIN #QuickScoped o ON t.[PartyId] = @PartyId AND t.[EmailNorm] IS NOT NULL AND t.[EmailNorm] = o.[EmailNorm] AND o.[PartyId] <> @PartyId
        UNION ALL
        SELECT o.[PartyId],
            CASE WHEN t.[FullNameNorm] IS NOT NULL AND t.[FullNameNorm] = o.[FullNameNorm] THEN 2 ELSE 1 END AS [SeverityOrder],
            CASE WHEN t.[FullNameNorm] IS NOT NULL AND t.[FullNameNorm] = o.[FullNameNorm] THEN N'Trùng SĐT & Họ tên' ELSE N'Trùng số điện thoại' END AS [Reason]
        FROM #QuickScoped t
        JOIN #QuickScoped o ON t.[PartyId] = @PartyId AND t.[PhoneNorm] IS NOT NULL AND t.[PhoneNorm] = o.[PhoneNorm] AND o.[PartyId] <> @PartyId
        UNION ALL
        SELECT o.[PartyId], 1 AS [SeverityOrder], N'Trùng Họ tên & Ngày sinh' AS [Reason]
        FROM #QuickScoped t
        JOIN #QuickScoped o ON t.[PartyId] = @PartyId AND t.[FullNameNorm] IS NOT NULL AND t.[DateOfBirth] IS NOT NULL
                           AND t.[FullNameNorm] = o.[FullNameNorm] AND t.[DateOfBirth] = o.[DateOfBirth] AND o.[PartyId] <> @PartyId
    ) m
    JOIN #QuickScoped o ON o.[PartyId] = m.[PartyId]
    GROUP BY o.[PartyId], o.[Code], o.[FullName], o.[DateOfBirth], o.[PrimaryPhone], o.[PrimaryEmail], o.[LegalEntityName], o.[BranchName]
    ORDER BY MAX(m.[SeverityOrder]) DESC, o.[FullName];

    -- 3. Party 360 Roles
    SELECT
        pr.[Id],
        pr.[RoleType],
        pr.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        pr.[IsActive],
        pr.[CreatedAtUtc]
    FROM [dbo].[Party_PartyRoles] pr
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = pr.[LegalEntityId]
    WHERE pr.[PartyId] = @PartyId
    ORDER BY pr.[IsActive] DESC, pr.[CreatedAtUtc] DESC;

    -- 4. Party 360 Identifications (PII-masked unless @HasPiiAccess = 1)
    SELECT
        iden.[Id],
        iden.[IdentificationType],
        CASE
            WHEN @HasPiiAccess = 1 THEN iden.[IdentificationNumber]
            WHEN LEN(iden.[IdentificationNumber]) <= 4 THEN N'***'
            ELSE N'***' + RIGHT(iden.[IdentificationNumber], 4)
        END AS [IdentificationNumber],
        iden.[IssueDate],
        iden.[ExpiryDate],
        iden.[IssuingAuthority]
    FROM [dbo].[Party_PartyIdentifications] iden
    WHERE iden.[PartyId] = @PartyId
    ORDER BY iden.[CreatedAtUtc] DESC;

    -- 5. Party 360 Relationships
    SELECT
        rel.[Id],
        rel.[RelationshipType],
        rel.[RelatedPersonName],
        CASE
            WHEN @HasPiiAccess = 1 OR rel.[PhoneNumber] IS NULL THEN rel.[PhoneNumber]
            WHEN LEN(rel.[PhoneNumber]) <= 6 THEN N'***' + RIGHT(rel.[PhoneNumber], 3)
            ELSE LEFT(rel.[PhoneNumber], 3) + N'***' + RIGHT(rel.[PhoneNumber], 3)
        END AS [PhoneNumber],
        rel.[Occupation],
        rel.[IsEmergencyContact],
        rel.[IsLegalGuardian],
        rel.[IsFinancialSponsor],
        rel.[IsActive]
    FROM [dbo].[Party_PartyRelationships] rel
    WHERE (rel.[FromPartyId] = @PartyId OR rel.[ToPartyId] = @PartyId) AND rel.[IsActive] = 1
    ORDER BY rel.[CreatedAtUtc] DESC;

    -- 6. Related Admission Applications (Dữ liệu thật từ Adm_StudentApplications)
    SELECT
        app.[Id],
        app.[ApplicationCode],
        app.[TargetMarket],
        app.[IntakeTerm],
        app.[ProgramName],
        app.[Status],
        le.[Name] AS [LegalEntityName],
        app.[CreatedAtUtc]
    FROM [dbo].[Adm_StudentApplications] app
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = app.[LegalEntityId]
    WHERE app.[StudentPartyId] = @PartyId AND app.[IsDeleted] = 0
    ORDER BY app.[CreatedAtUtc] DESC;

    -- 7. Documents
    SELECT
        sd.[DocumentId],
        d.[Title],
        d.[OriginalFileName],
        d.[ContentType],
        d.[FileSizeBytes],
        d.[Sha256Checksum],
        sd.[DocumentCategory],
        sd.[LinkedByUserId],
        sd.[LinkedAtUtc]
    FROM [dbo].[Std_StudentDocuments] sd
    JOIN [dbo].[Doc_Documents] d ON d.[Id] = sd.[DocumentId] AND d.[IsDeleted] = 0
    WHERE sd.[PartyId] = @PartyId AND sd.[IsActive] = 1
    ORDER BY sd.[LinkedAtUtc] DESC;

    -- 8. Real Audit Timeline (không trả raw Values nếu thiếu @HasPiiAccess để tránh lộ PII qua lịch sử)
    SELECT TOP 30
        a.[Id],
        a.[Action],
        a.[EntityName],
        a.[UserName],
        a.[AffectedColumns],
        CASE WHEN @HasPiiAccess = 1 THEN a.[NewValues] ELSE NULL END AS [SummaryJson],
        a.[CreatedAtUtc]
    FROM [dbo].[Audit_SystemLogs] a
    WHERE (
        a.[EntityName] IN (N'Party', N'Person', N'StudentProfile', N'StudentDirectory', N'StudentDocumentLink')
        AND a.[EntityId] IN (CAST(@PartyId AS NVARCHAR(100)), CAST(@TargetProfileId AS NVARCHAR(100)))
    )
    OR (
        a.[EntityName] = N'StudentAddress'
        AND a.[EntityId] IN (SELECT CAST([Id] AS NVARCHAR(100)) FROM [dbo].[Std_StudentAddresses] WHERE [PartyId] = @PartyId)
    )
    ORDER BY a.[CreatedAtUtc] DESC;

    DROP TABLE #QuickScoped;
END;
GO

-- =========================================================================
-- PHẦN 10: sp_Student_Directory_GetDuplicates (DANH SÁCH CẶP NGHI VẤN TRÙNG LẶP)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetDuplicates]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @Severity NVARCHAR(20) = NULL,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
        RETURN;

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

    SELECT *
    INTO #DupScoped
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) s
    WHERE (@LegalEntityId IS NULL OR s.[LegalEntityId] = @LegalEntityId);

    SELECT
        p.[PrimaryPartyId],
        s1.[Code] AS [PrimaryCode],
        s1.[FullName] AS [PrimaryFullName],
        s1.[DateOfBirth] AS [PrimaryDateOfBirth],
        s1.[PrimaryPhone] AS [PrimaryPhone],
        s1.[PrimaryEmail] AS [PrimaryEmail],
        s1.[LegalEntityName] AS [PrimaryLegalEntityName],
        s1.[BranchName] AS [PrimaryBranchName],
        p.[DuplicatePartyId],
        s2.[Code] AS [DuplicateCode],
        s2.[FullName] AS [DuplicateFullName],
        s2.[DateOfBirth] AS [DuplicateDateOfBirth],
        s2.[PrimaryPhone] AS [DuplicatePhone],
        s2.[PrimaryEmail] AS [DuplicateEmail],
        s2.[LegalEntityName] AS [DuplicateLegalEntityName],
        s2.[BranchName] AS [DuplicateBranchName],
        CASE WHEN MAX(p.[SeverityOrder]) = 2 THEN N'Confirmed' ELSE N'Suspected' END AS [MatchSeverity],
        STRING_AGG(p.[Reason], N'; ') AS [MatchReason]
    FROM (
        SELECT pi1.[PartyId] AS [PrimaryPartyId], pi2.[PartyId] AS [DuplicatePartyId], 2 AS [SeverityOrder], N'Trùng số CCCD/Hộ chiếu' AS [Reason]
        FROM [dbo].[Party_PartyIdentifications] pi1
        JOIN [dbo].[Party_PartyIdentifications] pi2
          ON UPPER(LTRIM(RTRIM(pi1.[IdentificationNumber]))) = UPPER(LTRIM(RTRIM(pi2.[IdentificationNumber])))
         AND pi1.[PartyId] < pi2.[PartyId]
         AND NULLIF(LTRIM(RTRIM(pi1.[IdentificationNumber])), N'') IS NOT NULL
        JOIN #DupScoped a ON a.[PartyId] = pi1.[PartyId]
        JOIN #DupScoped b ON b.[PartyId] = pi2.[PartyId]
        UNION ALL
        SELECT a.[PartyId], b.[PartyId], 2, N'Trùng Email chính'
        FROM #DupScoped a
        JOIN #DupScoped b ON a.[EmailNorm] IS NOT NULL AND a.[EmailNorm] = b.[EmailNorm] AND a.[PartyId] < b.[PartyId]
        UNION ALL
        SELECT a.[PartyId], b.[PartyId],
            CASE WHEN a.[FullNameNorm] IS NOT NULL AND a.[FullNameNorm] = b.[FullNameNorm] THEN 2 ELSE 1 END,
            CASE WHEN a.[FullNameNorm] IS NOT NULL AND a.[FullNameNorm] = b.[FullNameNorm] THEN N'Trùng SĐT & Họ tên' ELSE N'Trùng số điện thoại' END
        FROM #DupScoped a
        JOIN #DupScoped b ON a.[PhoneNorm] IS NOT NULL AND a.[PhoneNorm] = b.[PhoneNorm] AND a.[PartyId] < b.[PartyId]
        UNION ALL
        SELECT a.[PartyId], b.[PartyId], 1, N'Trùng Họ tên & Ngày sinh'
        FROM #DupScoped a
        JOIN #DupScoped b ON a.[FullNameNorm] IS NOT NULL AND a.[DateOfBirth] IS NOT NULL
                         AND a.[FullNameNorm] = b.[FullNameNorm] AND a.[DateOfBirth] = b.[DateOfBirth] AND a.[PartyId] < b.[PartyId]
    ) p
    JOIN #DupScoped s1 ON s1.[PartyId] = p.[PrimaryPartyId]
    JOIN #DupScoped s2 ON s2.[PartyId] = p.[DuplicatePartyId]
    GROUP BY
        p.[PrimaryPartyId], s1.[Code], s1.[FullName], s1.[DateOfBirth], s1.[PrimaryPhone], s1.[PrimaryEmail], s1.[LegalEntityName], s1.[BranchName],
        p.[DuplicatePartyId], s2.[Code], s2.[FullName], s2.[DateOfBirth], s2.[PrimaryPhone], s2.[PrimaryEmail], s2.[LegalEntityName], s2.[BranchName]
    HAVING (@Severity IS NULL OR (@Severity = N'Confirmed' AND MAX(p.[SeverityOrder]) = 2) OR (@Severity = N'Suspected' AND MAX(p.[SeverityOrder]) = 1))
    ORDER BY MAX(p.[SeverityOrder]) DESC, s1.[FullName] ASC;

    DROP TABLE #DupScoped;
END;
GO

-- =========================================================================
-- PHẦN 11: sp_Student_Directory_Export (XUẤT DỮ LIỆU AN TOÀN THEO SCOPE & PII)
-- =========================================================================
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
        s.[CreatedAtUtc],
        s.[UpdatedAtUtc]
    FROM #ExportScoped s
    WHERE (@PartyIdsCsv IS NULL OR s.[PartyId] IN (SELECT [PartyId] FROM @TargetIds))
      AND (@PartyIdsCsv IS NOT NULL OR (
          (@Status IS NULL OR s.[Status] = @Status)
          AND (@Gender IS NULL OR s.[NormalizedGender] = @Gender)
          AND (@AgeMin IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] >= @AgeMin))
          AND (@AgeMax IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] <= @AgeMax))
          AND (@LegalEntityId IS NULL OR s.[LegalEntityId] = @LegalEntityId)
          AND (@BusinessUnitId IS NULL OR s.[EffectiveBusinessUnitId] = @BusinessUnitId)
          AND (@BranchId IS NULL OR s.[BranchId] = @BranchId)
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

-- =========================================================================
-- PHẦN 12: sp_Student_Directory_GetWorkspaceViews (SAVED VIEWS CÁ NHÂN)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetWorkspaceViews]
    @WorkspaceKey NVARCHAR(50) = N'STUDENT_DIRECTORY',
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
        RETURN;

    SELECT
        v.[Id],
        v.[WorkspaceKey],
        v.[Name],
        v.[Description],
        v.[Icon],
        v.[IsDefault],
        v.[IsPinned],
        v.[ConfigJson],
        v.[DisplayOrder],
        v.[RowVersion],
        v.[CreatedAtUtc],
        v.[UpdatedAtUtc]
    FROM [dbo].[Std_UserWorkspaceViews] v
    WHERE v.[UserId] = @CurrentUserId
      AND v.[WorkspaceKey] = @WorkspaceKey
      AND v.[IsDeleted] = 0
    ORDER BY v.[IsDefault] DESC, v.[DisplayOrder] ASC, v.[CreatedAtUtc] ASC;
END;
GO

PRINT '--- Hoàn tất Migration 20261112_0037: Student Workspace Enterprise Upgrade ---';
GO
