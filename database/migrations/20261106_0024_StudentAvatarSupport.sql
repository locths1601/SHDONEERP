-- =============================================================================
-- Migration: 20261106_0024_StudentAvatarSupport.sql
-- Purpose : Bổ sung AvatarDocumentId vào sp_Student_Directory_GetPagedList và
--            sp_Student_Directory_GetByPartyId để hỗ trợ ảnh đại diện học viên.
-- Safety  : CREATE OR ALTER - chạy lại an toàn (idempotent).
-- =============================================================================

PRINT '--- Migration 20261106_0024: Student Avatar Support in Stored Procedures ---';
GO

-- 1. sp_Student_Directory_GetPagedList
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
            CAST(NULL AS UNIQUEIDENTIFIER) AS [AvatarDocumentId],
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
                CAST(NULL AS UNIQUEIDENTIFIER) AS [AvatarDocumentId],
                CAST(0 AS INT) AS [TotalCount];
            RETURN;
        END;
    END;

    -- Lấy tập hợp bản ghi thoả điều kiện vào bảng tạm
    SELECT
        prof.[PartyId] AS [PartyId],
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
        prof.[CreatedAtUtc] AS [CreatedAtUtc],
        av.[AvatarDocumentId] AS [AvatarDocumentId]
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
    OUTER APPLY (
        SELECT TOP 1 sd.[DocumentId] AS [AvatarDocumentId]
        FROM [dbo].[Std_StudentDocuments] sd
        JOIN [dbo].[Doc_Documents] d ON d.[Id] = sd.[DocumentId] AND d.[IsDeleted] = 0
        WHERE sd.[PartyId] = p.[Id] AND sd.[DocumentCategory] = 'Avatar' AND sd.[IsActive] = 1
        ORDER BY sd.[LinkedAtUtc] DESC
    ) av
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
        r.[AvatarDocumentId],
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

-- 2. sp_Student_Directory_GetByPartyId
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
