-- =========================================================================
-- MIGRATION: 20261111_0035_StandardizeStudentStaffToHrmEmployee.sql
-- Module: Student Directory & HRM Integration
-- Mục tiêu:
--   1. Chuẩn hóa Salesman & Người phụ trách trong hồ sơ học viên (Std_StudentProfiles)
--      thành liên kết trực tiếp đến danh sách nhân sự (Hrm_Employees).
--   2. Bổ sung cột SalesOwnerEmployeeId, ProcessingStaffEmployeeId kèm Foreign Key
--      và Index vào bảng Std_StudentProfiles.
--   3. Backfill dữ liệu từ SalesOwnerUserId, ProcessingStaffUserId sang EmployeeId tương ứng.
--   4. Cập nhật sp_Student_Directory_LookupStaff để tra cứu nhân sự từ Hrm_Employees
--      (hỗ trợ lọc IsSalesman, RoleType, Branch, LegalEntity, SearchTerm).
--   5. Cập nhật sp_Student_Directory_GetDetail và sp_Student_Directory_GetPagedList.
-- =========================================================================

-- 1. Bổ sung cột SalesOwnerEmployeeId và ProcessingStaffEmployeeId vào Std_StudentProfiles
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'SalesOwnerEmployeeId')
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [SalesOwnerEmployeeId] UNIQUEIDENTIFIER NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'ProcessingStaffEmployeeId')
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [ProcessingStaffEmployeeId] UNIQUEIDENTIFIER NULL;
END;
GO

-- 2. Foreign Keys đến Hrm_Employees
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE object_id = OBJECT_ID('dbo.FK_Std_StudentProfiles_SalesOwnerEmployee') AND parent_object_id = OBJECT_ID('dbo.Std_StudentProfiles'))
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles]
        ADD CONSTRAINT [FK_Std_StudentProfiles_SalesOwnerEmployee]
        FOREIGN KEY ([SalesOwnerEmployeeId]) REFERENCES [dbo].[Hrm_Employees]([Id]) ON DELETE NO ACTION;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE object_id = OBJECT_ID('dbo.FK_Std_StudentProfiles_ProcessingStaffEmployee') AND parent_object_id = OBJECT_ID('dbo.Std_StudentProfiles'))
BEGIN
    ALTER TABLE [dbo].[Std_StudentProfiles]
        ADD CONSTRAINT [FK_Std_StudentProfiles_ProcessingStaffEmployee]
        FOREIGN KEY ([ProcessingStaffEmployeeId]) REFERENCES [dbo].[Hrm_Employees]([Id]) ON DELETE NO ACTION;
END;
GO

-- 3. Indexes
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'IX_Std_StudentProfiles_SalesOwnerEmployeeId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Std_StudentProfiles_SalesOwnerEmployeeId]
    ON [dbo].[Std_StudentProfiles] ([SalesOwnerEmployeeId])
    WHERE [SalesOwnerEmployeeId] IS NOT NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Std_StudentProfiles') AND name = 'IX_Std_StudentProfiles_ProcessingStaffEmployeeId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Std_StudentProfiles_ProcessingStaffEmployeeId]
    ON [dbo].[Std_StudentProfiles] ([ProcessingStaffEmployeeId])
    WHERE [ProcessingStaffEmployeeId] IS NOT NULL;
END;
GO

-- 4. Backfill dữ liệu từ User sang Employee nếu đã có liên kết UserId trong Hrm_Employees
UPDATE prof
SET prof.[SalesOwnerEmployeeId] = e.[Id]
FROM [dbo].[Std_StudentProfiles] prof
JOIN [dbo].[Hrm_Employees] e ON e.[UserId] = prof.[SalesOwnerUserId]
WHERE prof.[SalesOwnerEmployeeId] IS NULL AND prof.[SalesOwnerUserId] IS NOT NULL;
GO

UPDATE prof
SET prof.[ProcessingStaffEmployeeId] = e.[Id]
FROM [dbo].[Std_StudentProfiles] prof
JOIN [dbo].[Hrm_Employees] e ON e.[UserId] = prof.[ProcessingStaffUserId]
WHERE prof.[ProcessingStaffEmployeeId] IS NULL AND prof.[ProcessingStaffUserId] IS NOT NULL;
GO

-- 5. sp_Student_Directory_LookupStaff: Tra cứu nhân viên từ danh sách nhân sự (Hrm_Employees)
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_LookupStaff]
    @SearchTerm NVARCHAR(100) = NULL,
    @IsSalesman BIT = NULL,
    @RoleType NVARCHAR(50) = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL
    BEGIN
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [Id],
            CAST(NULL AS NVARCHAR(50)) AS [EmployeeCode],
            CAST(NULL AS NVARCHAR(200)) AS [FullName],
            CAST(NULL AS NVARCHAR(200)) AS [JobTitle],
            CAST(NULL AS NVARCHAR(200)) AS [Department],
            CAST(NULL AS NVARCHAR(200)) AS [BranchName],
            CAST(NULL AS NVARCHAR(250)) AS [Email],
            CAST(NULL AS NVARCHAR(50)) AS [PhoneNumber],
            CAST(0 AS BIT) AS [IsSalesman],
            CAST(NULL AS NVARCHAR(50)) AS [EmployeeRoleType],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [UserId],
            CAST(NULL AS NVARCHAR(100)) AS [Username];
        RETURN;
    END;

    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');

    SELECT TOP 50
        e.[Id],
        e.[EmployeeCode],
        LTRIM(RTRIM(CONCAT(p.[LastName], ' ', p.[FirstName]))) AS [FullName],
        e.[JobTitle],
        e.[Department],
        br.[Name] AS [BranchName],
        (SELECT TOP 1 cm.[Value] FROM [dbo].[Party_PartyContactMethods] cm WHERE cm.[PartyId] = e.[PartyId] AND cm.[ContactType] = 'Email' ORDER BY cm.[IsPrimary] DESC) AS [Email],
        (SELECT TOP 1 cm.[Value] FROM [dbo].[Party_PartyContactMethods] cm WHERE cm.[PartyId] = e.[PartyId] AND cm.[ContactType] = 'Phone' ORDER BY cm.[IsPrimary] DESC) AS [PhoneNumber],
        e.[IsSalesman],
        e.[EmployeeRoleType],
        e.[UserId],
        u.[Username]
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = e.[BranchId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = e.[UserId]
    WHERE e.[IsDeleted] = 0
      AND e.[Status] = 'Active'
      AND (@IsSalesman IS NULL OR e.[IsSalesman] = @IsSalesman)
      AND (@RoleType IS NULL OR e.[EmployeeRoleType] = @RoleType)
      AND (@BranchId IS NULL OR e.[BranchId] = @BranchId)
      AND (@LegalEntityId IS NULL OR e.[LegalEntityId] = @LegalEntityId)
      AND (
          @SearchTerm IS NULL
          OR e.[EmployeeCode] LIKE N'%' + @SearchTerm + N'%'
          OR p.[FirstName] LIKE N'%' + @SearchTerm + N'%'
          OR p.[LastName] LIKE N'%' + @SearchTerm + N'%'
          OR CONCAT(p.[LastName], ' ', p.[FirstName]) LIKE N'%' + @SearchTerm + N'%'
          OR e.[JobTitle] LIKE N'%' + @SearchTerm + N'%'
          OR e.[Department] LIKE N'%' + @SearchTerm + N'%'
          OR u.[Username] LIKE N'%' + @SearchTerm + N'%'
      )
    ORDER BY p.[LastName], p.[FirstName];
END;
GO

-- 6. sp_Student_Directory_GetDetail: Cập nhật trả về thông tin Employee cho Salesman và Cán bộ xử lý
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetDetail]
    @PartyId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @TotalCount INT = 0;

    IF @CurrentUserId IS NULL OR @PartyId IS NULL
    BEGIN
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
            JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ugm.[UserGroupId]
            JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
            WHERE ugm.[UserId] = @CurrentUserId
              AND p.[Code] = 'student.pii.view'
        )
        BEGIN
            SET @HasPiiAccess = 1;
        END;
    END;

    DECLARE @AllowedLegalEntities TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);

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
        LTRIM(RTRIM(CONCAT(per.[LastName], ' ', per.[FirstName]))) AS [FullName],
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

        -- Processing Staff (Người phụ trách)
        prof.[ProcessingStaffEmployeeId] AS [ProcessingStaffEmployeeId],
        ISNULL(LTRIM(RTRIM(CONCAT(e_proc_p.[LastName], ' ', e_proc_p.[FirstName]))), u_proc.[FullName]) AS [ProcessingStaffFullName],
        e_proc.[EmployeeCode] AS [ProcessingStaffCode],
        e_proc.[JobTitle] AS [ProcessingStaffJobTitle],
        prof.[ProcessingStaffUserId] AS [ProcessingStaffUserId],

        -- Sales Owner (Salesman / Tư vấn tuyển sinh)
        prof.[SalesOwnerEmployeeId] AS [SalesOwnerEmployeeId],
        ISNULL(LTRIM(RTRIM(CONCAT(e_sales_p.[LastName], ' ', e_sales_p.[FirstName]))), u_sales.[FullName]) AS [SalesOwnerFullName],
        e_sales.[EmployeeCode] AS [SalesOwnerCode],
        e_sales.[JobTitle] AS [SalesOwnerJobTitle],
        prof.[SalesOwnerUserId] AS [SalesOwnerUserId],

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

    -- Employee & User Joins for Processing Staff
    LEFT JOIN [dbo].[Hrm_Employees] e_proc ON e_proc.[Id] = prof.[ProcessingStaffEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] e_proc_p ON e_proc_p.[PartyId] = e_proc.[PartyId]
    LEFT JOIN [dbo].[Identity_Users] u_proc ON u_proc.[Id] = prof.[ProcessingStaffUserId]

    -- Employee & User Joins for Sales Owner
    LEFT JOIN [dbo].[Hrm_Employees] e_sales ON e_sales.[Id] = prof.[SalesOwnerEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] e_sales_p ON e_sales_p.[PartyId] = e_sales.[PartyId]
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

-- 7. sp_Student_Directory_GetPagedList: Cập nhật hiển thị tên Salesman và Cán bộ xử lý từ Hrm_Employees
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
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL
    BEGIN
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
            CAST(NULL AS UNIQUEIDENTIFIER) AS [ProcessingStaffUserId],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerEmployeeId],
            CAST(NULL AS NVARCHAR(200)) AS [SalesOwnerFullName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerUserId],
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
            JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ugm.[UserGroupId]
            JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
            WHERE ugm.[UserId] = @CurrentUserId
              AND p.[Code] = 'student.pii.view'
        )
        BEGIN
            SET @HasPiiAccess = 1;
        END;
    END;

    DECLARE @AllowedLegalEntities TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);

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
                CAST(NULL AS UNIQUEIDENTIFIER) AS [ProcessingStaffEmployeeId],
                CAST(NULL AS NVARCHAR(200)) AS [ProcessingStaffFullName],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [ProcessingStaffUserId],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerEmployeeId],
                CAST(NULL AS NVARCHAR(200)) AS [SalesOwnerFullName],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerUserId],
                CAST(NULL AS NVARCHAR(MAX)) AS [InternalNotes],
                CAST(NULL AS INT) AS [GraduationYear],
                CAST(NULL AS DECIMAL(4,2)) AS [HighSchoolGpaGrade10],
                CAST(NULL AS DECIMAL(4,2)) AS [HighSchoolGpaGrade11],
                CAST(NULL AS DECIMAL(4,2)) AS [HighSchoolGpaGrade12],
                CAST(0 AS INT) AS [TotalCount];
            RETURN;
        END;
    END;

    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), '');

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    SELECT
        prof.[PartyId] AS [PartyId],
            p.[Code] AS [Code],
            p.[Status] AS [Status],
            prof.[RowVersion] AS [RowVersion],
            per.[FirstName] AS [FirstName],
            per.[LastName] AS [LastName],
            LTRIM(RTRIM(CONCAT(per.[LastName], ' ', per.[FirstName]))) AS [FullName],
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

            -- Staff info
            prof.[ProcessingStaffEmployeeId] AS [ProcessingStaffEmployeeId],
            ISNULL(LTRIM(RTRIM(CONCAT(e_proc_p.[LastName], ' ', e_proc_p.[FirstName]))), u_proc.[FullName]) AS [ProcessingStaffFullName],
            prof.[ProcessingStaffUserId] AS [ProcessingStaffUserId],

            prof.[SalesOwnerEmployeeId] AS [SalesOwnerEmployeeId],
            ISNULL(LTRIM(RTRIM(CONCAT(e_sales_p.[LastName], ' ', e_sales_p.[FirstName]))), u_sales.[FullName]) AS [SalesOwnerFullName],
            prof.[SalesOwnerUserId] AS [SalesOwnerUserId],

            prof.[InternalNotes] AS [InternalNotes],
            prof.[GraduationYear] AS [GraduationYear],
            prof.[HighSchoolGpaGrade10] AS [HighSchoolGpaGrade10],
            prof.[HighSchoolGpaGrade11] AS [HighSchoolGpaGrade11],
            prof.[HighSchoolGpaGrade12] AS [HighSchoolGpaGrade12]
        INTO #StudentDirectoryRows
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

        -- Employee & User Joins for Processing Staff
        LEFT JOIN [dbo].[Hrm_Employees] e_proc ON e_proc.[Id] = prof.[ProcessingStaffEmployeeId]
        LEFT JOIN [dbo].[Party_Persons] e_proc_p ON e_proc_p.[PartyId] = e_proc.[PartyId]
        LEFT JOIN [dbo].[Identity_Users] u_proc ON u_proc.[Id] = prof.[ProcessingStaffUserId]

        -- Employee & User Joins for Sales Owner
        LEFT JOIN [dbo].[Hrm_Employees] e_sales ON e_sales.[Id] = prof.[SalesOwnerEmployeeId]
        LEFT JOIN [dbo].[Party_Persons] e_sales_p ON e_sales_p.[PartyId] = e_sales.[PartyId]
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
          AND (@HasGlobalScope = 1 OR prof.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @AllowedLegalEntities))
          AND (@Status IS NULL OR p.[Status] = @Status)
          AND (@LegalEntityId IS NULL OR prof.[LegalEntityId] = @LegalEntityId)
          AND (@BranchId IS NULL OR prof.[BranchId] = @BranchId)
          AND (
              @SearchTerm IS NULL
              OR p.[Code] LIKE N'%' + @SearchTerm + N'%'
              OR per.[FirstName] LIKE N'%' + @SearchTerm + N'%'
              OR per.[LastName] LIKE N'%' + @SearchTerm + N'%'
              OR CONCAT(per.[LastName], ' ', per.[FirstName]) LIKE N'%' + @SearchTerm + N'%'
              OR ph.[RawPhone] LIKE N'%' + @SearchTerm + N'%'
              OR em.[RawEmail] LIKE N'%' + @SearchTerm + N'%'
          );

    SELECT @TotalCount = COUNT(1) FROM #StudentDirectoryRows;

    SELECT
        *,
        @TotalCount AS [TotalCount]
    FROM #StudentDirectoryRows
    ORDER BY
        CASE WHEN @SortBy = 'FullName' AND @SortOrder = 'ASC' THEN [FullName] END ASC,
        CASE WHEN @SortBy = 'FullName' AND @SortOrder = 'DESC' THEN [FullName] END DESC,
        CASE WHEN @SortBy = 'Code' AND @SortOrder = 'ASC' THEN [Code] END ASC,
        CASE WHEN @SortBy = 'Code' AND @SortOrder = 'DESC' THEN [Code] END DESC,
        CASE WHEN @SortBy = 'DateOfBirth' AND @SortOrder = 'ASC' THEN [DateOfBirth] END ASC,
        CASE WHEN @SortBy = 'DateOfBirth' AND @SortOrder = 'DESC' THEN [DateOfBirth] END DESC,
        CASE WHEN @SortBy = 'LastContactDate' AND @SortOrder = 'ASC' THEN [LastContactDate] END ASC,
        CASE WHEN @SortBy = 'LastContactDate' AND @SortOrder = 'DESC' THEN [LastContactDate] END DESC,
        CASE WHEN @SortBy = 'Status' AND @SortOrder = 'ASC' THEN [Status] END ASC,
        CASE WHEN @SortBy = 'Status' AND @SortOrder = 'DESC' THEN [Status] END DESC,
        [FullName] ASC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;

    DROP TABLE #StudentDirectoryRows;
END;
GO
