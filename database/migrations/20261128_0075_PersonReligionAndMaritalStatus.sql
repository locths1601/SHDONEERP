-- =========================================================================
-- MIGRATION: 20261128_0075_PersonReligionAndMaritalStatus.sql
-- Module: Party / HRM — Bổ sung Tôn giáo & Tình trạng hôn nhân (Master Data)
-- Mô tả:
--   1. Seed danh mục Master Data 'PERSON_RELIGION' (Tôn giáo) và các giá trị chuẩn.
--      ('STUDENT_MARITAL_STATUS' - Tình trạng hôn nhân đã tồn tại sẵn trong System_MasterDataCatalogs).
--   2. Bổ sung cột ReligionItemId, MaritalStatusItemId trên dbo.Party_Persons + FK tới System_MasterDataItems.
--   3. Cập nhật sp_Hrm_Employee_GetProfile và sp_Hrm_Employee_GetDetail360 trả thêm
--      ReligionItemId, ReligionName, MaritalStatusItemId, MaritalStatusName.
--   4. Cấp quyền system.reference_data.view cho các nhóm có hrm.employee.view/create/edit.
-- Safety: Idempotent, không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
PRINT '--- Migration 20261128_0075: Person Religion & MaritalStatus from Master Data ---';
GO

-- 1. Seed Master Data Catalog: PERSON_RELIGION
MERGE [dbo].[System_MasterDataCatalogs] AS target
USING (VALUES (
    CAST('A1D00000-0000-0000-0000-000000007501' AS UNIQUEIDENTIFIER),
    N'PERSON_RELIGION',
    N'Tôn giáo',
    N'Danh mục tôn giáo dùng chung cho Lý lịch nhân sự và hồ sơ cá nhân',
    N'PARTY',
    N'GLOBAL'
)) AS src ([Id], [Code], [Name], [Description], [OwnerModule], [ScopePolicy])
ON (target.[Code] = src.[Code])
WHEN MATCHED THEN
    UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Description], [OwnerModule], [ScopePolicy], [IsSystem], [IsActive], [CreatedAtUtc])
    VALUES (src.[Id], src.[Code], src.[Name], src.[Description], src.[OwnerModule], src.[ScopePolicy], 0, 1, SYSUTCDATETIME());
GO

DECLARE @ReligionCatalogId UNIQUEIDENTIFIER;
SELECT TOP 1 @ReligionCatalogId = [Id] FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = N'PERSON_RELIGION';

IF @ReligionCatalogId IS NOT NULL
BEGIN
    MERGE [dbo].[System_MasterDataItems] AS target
    USING (VALUES
        (N'KHONG',     N'Không',             10),
        (N'PHAT_GIAO', N'Phật giáo',         20),
        (N'CONG_GIAO', N'Công giáo',         30),
        (N'TIN_LANH',  N'Tin Lành',          40),
        (N'CAO_DAI',   N'Cao Đài',           50),
        (N'HOA_HAO',   N'Phật giáo Hòa Hảo', 60),
        (N'HOI_GIAO',  N'Hồi giáo',          70),
        (N'KHAC',      N'Khác',              80)
    ) AS src ([Code], [Name], [DisplayOrder])
    ON (target.[CatalogId] = @ReligionCatalogId AND target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET target.[Name] = src.[Name], target.[DisplayOrder] = src.[DisplayOrder]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [CatalogId], [Code], [Name], [DisplayOrder], [IsActive], [CreatedAtUtc])
        VALUES (NEWID(), @ReligionCatalogId, src.[Code], src.[Name], src.[DisplayOrder], 1, SYSUTCDATETIME());
END;
GO

-- 2. Bổ sung cột ReligionItemId, MaritalStatusItemId trên Party_Persons
IF COL_LENGTH('dbo.Party_Persons', 'ReligionItemId') IS NULL
    ALTER TABLE [dbo].[Party_Persons] ADD [ReligionItemId] UNIQUEIDENTIFIER NULL;
GO

IF COL_LENGTH('dbo.Party_Persons', 'MaritalStatusItemId') IS NULL
    ALTER TABLE [dbo].[Party_Persons] ADD [MaritalStatusItemId] UNIQUEIDENTIFIER NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Party_Persons_ReligionItem')
    ALTER TABLE [dbo].[Party_Persons]
        ADD CONSTRAINT [FK_Party_Persons_ReligionItem] FOREIGN KEY ([ReligionItemId]) REFERENCES [dbo].[System_MasterDataItems]([Id]) ON DELETE NO ACTION;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Party_Persons_MaritalStatusItem')
    ALTER TABLE [dbo].[Party_Persons]
        ADD CONSTRAINT [FK_Party_Persons_MaritalStatusItem] FOREIGN KEY ([MaritalStatusItemId]) REFERENCES [dbo].[System_MasterDataItems]([Id]) ON DELETE NO ACTION;
GO

-- 3. Cập nhật sp_Hrm_Employee_GetProfile (bản 20261117_0051 + Religion & MaritalStatus)
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_GetProfile]
    @EmployeeId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        e.[Id] AS [EmployeeId], e.[EmployeeCode], e.[LegalEntityId], e.[PartyId],
        p.[FirstName], p.[LastName], LTRIM(RTRIM(CONCAT(p.[LastName], N' ', p.[FirstName]))) AS [FullName],
        p.[DateOfBirth], p.[Gender], p.[Nationality],
        p.[ReligionItemId], rel.[Name] AS [ReligionName],
        p.[MaritalStatusItemId], ms.[Name] AS [MaritalStatusName],
        idn.[IdentificationNumber] AS [CitizenId], idn.[IssueDate] AS [CitizenIdIssueDate], idn.[IssuingAuthority] AS [CitizenIdIssuingAuthority],
        (SELECT TOP 1 cm.[Value] FROM [dbo].[Party_PartyContactMethods] cm
          WHERE cm.[PartyId] = e.[PartyId] AND cm.[ContactType] = 'Phone' AND cm.[IsPrimary] = 1 ORDER BY cm.[CreatedAtUtc] DESC) AS [PhoneNumber],
        (SELECT TOP 1 cm.[Value] FROM [dbo].[Party_PartyContactMethods] cm
          WHERE cm.[PartyId] = e.[PartyId] AND cm.[ContactType] = 'Email' AND cm.[IsPrimary] = 1 ORDER BY cm.[CreatedAtUtc] DESC) AS [Email],
        e.[IsSalesman], e.[MaxActiveLeads], e.[IsAutoLeadAssigned], e.[Notes],
        e.[RowVersion]
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[System_MasterDataItems] rel ON rel.[Id] = p.[ReligionItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] ms ON ms.[Id] = p.[MaritalStatusItemId]
    OUTER APPLY (SELECT TOP 1 i.[IdentificationNumber], i.[IssueDate], i.[IssuingAuthority]
                 FROM [dbo].[Party_PartyIdentifications] i
                 WHERE i.[PartyId] = e.[PartyId] AND i.[IdentificationType] = 'CitizenId' AND i.[IsActive] = 1
                 ORDER BY i.[CreatedAtUtc] DESC) idn
    WHERE e.[Id] = @EmployeeId AND e.[IsDeleted] = 0;

    SELECT i.[Id], i.[IdentificationNumber] AS [Number], i.[IssueDate], i.[IssuingAuthority], i.[IsActive], i.[CreatedAtUtc]
    FROM [dbo].[Party_PartyIdentifications] i
    JOIN [dbo].[Hrm_Employees] e ON e.[PartyId] = i.[PartyId]
    WHERE e.[Id] = @EmployeeId AND i.[IdentificationType] = 'CitizenId'
    ORDER BY i.[IsActive] DESC, i.[CreatedAtUtc] DESC;

    SELECT a.[Id], a.[AddressType], a.[ProvinceUnitId], prov.[Name] AS [ProvinceName], a.[WardUnitId], ward.[Name] AS [WardName],
           a.[AddressLine], a.[ContactPersonName], a.[ContactPhoneNumber], a.[Relationship], a.[IsPrimary],
           COALESCE(a.[UpdatedAtUtc], a.[CreatedAtUtc]) AS [UpdatedAtUtc]
    FROM [dbo].[Hrm_EmployeeAddresses] a
    OUTER APPLY (SELECT TOP 1 v.[Name] FROM [dbo].[System_GeographyUnitVersions] v
                 WHERE v.[UnitId] = a.[ProvinceUnitId] ORDER BY v.[EffectiveFromUtc] DESC, v.[VersionNo] DESC) prov
    OUTER APPLY (SELECT TOP 1 v.[Name] FROM [dbo].[System_GeographyUnitVersions] v
                 WHERE v.[UnitId] = a.[WardUnitId] ORDER BY v.[EffectiveFromUtc] DESC, v.[VersionNo] DESC) ward
    WHERE a.[EmployeeId] = @EmployeeId
    ORDER BY CASE a.[AddressType] WHEN 'PermanentResidence' THEN 1 WHEN 'TemporaryResidence' THEN 2 WHEN 'CurrentContact' THEN 3 ELSE 4 END,
             a.[IsPrimary] DESC, a.[CreatedAtUtc];

    SELECT d.[Id], d.[FullName], d.[Relationship], d.[DateOfBirth], d.[CitizenId], d.[PhoneNumber], d.[IsTaxDependent],
           d.[TaxDependentFrom], d.[TaxDependentTo], d.[Notes]
    FROM [dbo].[Hrm_EmployeeDependents] d
    WHERE d.[EmployeeId] = @EmployeeId
    ORDER BY CASE d.[Relationship] WHEN 'SPOUSE' THEN 1 WHEN 'CHILD' THEN 2 WHEN 'FATHER' THEN 3 WHEN 'MOTHER' THEN 4 ELSE 5 END,
             d.[DateOfBirth], d.[CreatedAtUtc];

    SELECT x.[Id], x.[Level], x.[Title], x.[Major], x.[School], x.[GraduationYear], x.[Classification], x.[IsHighest], x.[Notes]
    FROM [dbo].[Hrm_EmployeeEducations] x
    WHERE x.[EmployeeId] = @EmployeeId
    ORDER BY x.[IsHighest] DESC, x.[GraduationYear] DESC, x.[CreatedAtUtc] DESC;

    SELECT h.[FieldKey], COUNT(1) AS [ChangeCount], MAX(h.[CreatedAtUtc]) AS [LastChangedAtUtc]
    FROM [dbo].[Hrm_EmployeeFieldChanges] h
    WHERE h.[EmployeeId] = @EmployeeId
    GROUP BY h.[FieldKey];
END;
GO

-- 4. Cập nhật sp_Hrm_Employee_GetDetail360 (bản 20261128_0074 + Religion & MaritalStatus)
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_GetDetail360]
    @EmployeeId UNIQUEIDENTIFIER,
    @CanViewPii BIT = 0,
    @CanViewCompensation BIT = 0
AS
BEGIN
    SET NOCOUNT ON;

    -- Result Set 1: Master Profile & Active Assignment
    SELECT 
        e.[Id],
        e.[EmployeeCode],
        e.[PartyId],
        e.[UserId],
        u.[Username],
        u.[IsActive] AS [IsUserActive],
        p.[Code] AS [PartyCode],
        per.[FirstName],
        per.[LastName],
        CONCAT(per.[LastName], ' ', per.[FirstName]) AS [FullName],
        per.[DateOfBirth],
        per.[Gender],
        per.[Nationality],
        per.[ReligionItemId],
        rel.[Name] AS [ReligionName],
        per.[MaritalStatusItemId],
        ms.[Name] AS [MaritalStatusName],
        CASE 
            WHEN @CanViewPii = 1 THEN id.[IdentificationNumber]
            WHEN id.[IdentificationNumber] IS NOT NULL 
                THEN CONCAT(REPLICATE('*', 8), RIGHT(id.[IdentificationNumber], 4))
            ELSE NULL 
        END AS [CitizenId],
        id.[IssueDate] AS [CitizenIdIssueDate],
        id.[IssuingAuthority] AS [CitizenIdIssuingAuthority],
        emp.[Id] AS [CurrentEmploymentId],
        emp.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        le.[Code] AS [LegalEntityCode],
        wa.[Id] AS [CurrentAssignmentId],
        wa.[OrgUnitId],
        wa.[BusinessUnitId],
        bu.[Name] AS [BusinessUnitName],
        wa.[BranchId],
        br.[Name] AS [BranchName],
        wa.[DepartmentName],
        wa.[TeamName],
        COALESCE(wa.[PositionId], e.[PositionId]) AS [PositionId],
        COALESCE(wa.[PositionTitle], e.[JobTitle]) AS [PositionTitle],
        COALESCE(wa.[JobGradeId], e.[JobGradeId]) AS [JobGradeId],
        wa.[JobGrade],
        wa.[ReportingManagerEmployeeId],
        CONCAT(mper.[LastName], ' ', mper.[FirstName]) AS [DirectManagerFullName],
        emp.[EmploymentType],
        COALESCE(et.[Name],
            CASE emp.[EmploymentType]
                WHEN N'Probation' THEN N'Thử việc'
                WHEN N'FullTime' THEN N'Toàn thời gian'
                WHEN N'PartTime' THEN N'Bán thời gian'
                WHEN N'Contractor' THEN N'Cộng tác viên'
                ELSE emp.[EmploymentType]
            END) AS [EmploymentTypeName],
        emp.[Status] AS [EmploymentStatus],
        emp.[StartDate] AS [HireDate],
        e.[Status] AS [EmployeeStatus],
        COALESCE(st.[Name],
            CASE e.[Status]
                WHEN N'Active' THEN N'Chính thức'
                WHEN N'Probation' THEN N'Thử việc'
                WHEN N'OnLeave' THEN N'Tạm nghỉ'
                WHEN N'Resigned' THEN N'Đã nghỉ việc'
                ELSE e.[Status]
            END) AS [EmployeeStatusName],
        COALESCE(st.[BadgeTone], N'info') AS [EmployeeStatusTone],
        e.[IsSalesman],
        e.[MaxActiveLeads],
        e.[IsAutoLeadAssigned],
        e.[Notes],
        c_email.[Value] AS [Email],
        c_phone.[Value] AS [PhoneNumber],
        e.[CreatedAtUtc],
        e.[UpdatedAtUtc]
    FROM [dbo].[Hrm_Employees] e
    INNER JOIN [dbo].[Party_Parties] p ON e.[PartyId] = p.[Id]
    LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
    LEFT JOIN [dbo].[System_MasterDataItems] rel ON rel.[Id] = per.[ReligionItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] ms ON ms.[Id] = per.[MaritalStatusItemId]
    LEFT JOIN [dbo].[Identity_Users] u ON e.[UserId] = u.[Id]
    OUTER APPLY (
        SELECT TOP 1 [IdentificationNumber], [IssueDate], [IssuingAuthority]
        FROM [dbo].[Party_PartyIdentifications]
        WHERE [PartyId] = e.[PartyId] AND [IdentificationType] = 'CitizenId'
        ORDER BY [CreatedAtUtc] DESC
    ) id
    OUTER APPLY (
        SELECT TOP 1 [Value] FROM [dbo].[Party_PartyContactMethods]
        WHERE [PartyId] = e.[PartyId] AND [ContactType] = 'Email'
        ORDER BY [IsPrimary] DESC, [CreatedAtUtc] DESC
    ) c_email
    OUTER APPLY (
        SELECT TOP 1 [Value] FROM [dbo].[Party_PartyContactMethods]
        WHERE [PartyId] = e.[PartyId] AND [ContactType] = 'Phone'
        ORDER BY [IsPrimary] DESC, [CreatedAtUtc] DESC
    ) c_phone
    OUTER APPLY (
        SELECT TOP 1 * FROM [dbo].[Hrm_Employments]
        WHERE [EmployeeId] = e.[Id] AND [Status] IN (N'Active', N'Probation', N'OnLeave')
        ORDER BY [IsPrimary] DESC, [StartDate] DESC
    ) emp
    OUTER APPLY (
        SELECT TOP 1 s.[Name], s.[BadgeTone]
        FROM [dbo].[Hrm_EmployeeStatuses] s
        WHERE s.[Code] = e.[Status]
           OR (e.[Status] = N'Active' AND s.[Code] = N'ACTIVE')
           OR (e.[Status] = N'Probation' AND s.[Code] = N'PROBATION')
           OR (e.[Status] = N'OnLeave' AND s.[Code] = N'ON_LEAVE')
           OR (e.[Status] = N'Resigned' AND s.[Code] = N'RESIGNED')
        ORDER BY s.[SortOrder]
    ) st
    OUTER APPLY (
        SELECT TOP 1 t.[Name]
        FROM [dbo].[Hrm_EmploymentTypes] t
        WHERE (t.[Code] = COALESCE(emp.[EmploymentType], e.[EmploymentType])
               OR (COALESCE(emp.[EmploymentType], e.[EmploymentType]) = N'FullTime' AND t.[Code] = N'PERMANENT')
               OR (COALESCE(emp.[EmploymentType], e.[EmploymentType]) = N'PartTime' AND t.[Code] = N'PART_TIME')
               OR (COALESCE(emp.[EmploymentType], e.[EmploymentType]) = N'Contractor' AND t.[Code] = N'COLLABORATOR'))
          AND (t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = COALESCE(emp.[LegalEntityId], e.[LegalEntityId]))
        ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 1 ELSE 0 END
    ) et
    LEFT JOIN [dbo].[Org_LegalEntities] le ON emp.[LegalEntityId] = le.[Id]
    OUTER APPLY (
        SELECT TOP 1 * FROM [dbo].[Hrm_WorkAssignments]
        WHERE [EmploymentId] = emp.[Id] AND ([EffectiveTo] IS NULL OR [EffectiveTo] >= CAST(SYSUTCDATETIME() AS DATE))
        ORDER BY CASE WHEN [EffectiveFrom] <= CAST(SYSUTCDATETIME() AS DATE) THEN 0 ELSE 1 END, [IsPrimary] DESC, [EffectiveFrom] DESC
    ) wa
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON wa.[BusinessUnitId] = bu.[Id]
    LEFT JOIN [dbo].[Org_Branches] br ON wa.[BranchId] = br.[Id]
    LEFT JOIN [dbo].[Hrm_Employees] me ON wa.[ReportingManagerEmployeeId] = me.[Id]
    LEFT JOIN [dbo].[Party_Persons] mper ON me.[PartyId] = mper.[PartyId]
    WHERE e.[Id] = @EmployeeId;

    -- Result Set 2: Addresses
    SELECT 
        a.[Id],
        a.[EmployeeId],
        a.[AddressType],
        a.[ProvinceUnitId],
        prov.[Name] AS [ProvinceName],
        a.[WardUnitId],
        ward.[Name] AS [WardName],
        a.[AddressLine],
        a.[ContactPersonName],
        a.[ContactPhoneNumber],
        a.[Relationship],
        a.[IsPrimary],
        a.[CreatedAtUtc]
    FROM [dbo].[Hrm_EmployeeAddresses] a
    OUTER APPLY (
        SELECT TOP 1 [Name] 
        FROM [dbo].[System_GeographyUnitVersions] 
        WHERE [UnitId] = a.[ProvinceUnitId] 
        ORDER BY [EffectiveFromUtc] DESC, [VersionNo] DESC
    ) prov
    OUTER APPLY (
        SELECT TOP 1 [Name] 
        FROM [dbo].[System_GeographyUnitVersions] 
        WHERE [UnitId] = a.[WardUnitId] 
        ORDER BY [EffectiveFromUtc] DESC, [VersionNo] DESC
    ) ward
    WHERE a.[EmployeeId] = @EmployeeId
    ORDER BY a.[IsPrimary] DESC, a.[CreatedAtUtc] DESC;

    -- Result Set 3: Contracts & Amendments
    SELECT 
        c.[Id],
        c.[EmploymentId],
        c.[ContractNumber],
        c.[ContractType],
        c.[SignDate],
        c.[EffectiveFrom],
        c.[EffectiveTo],
        c.[SignerRepresentativeName],
        c.[DocumentId],
        d.[OriginalFileName] AS [DocumentFileName],
        c.[Status],
        c.[Notes],
        c.[CreatedAtUtc],
        (SELECT COUNT(1) FROM [dbo].[Hrm_ContractAmendments] WHERE [ContractId] = c.[Id]) AS [AmendmentCount]
    FROM [dbo].[Hrm_EmploymentContracts] c
    LEFT JOIN [dbo].[Doc_Documents] d ON c.[DocumentId] = d.[Id]
    WHERE c.[EmployeeId] = @EmployeeId
    ORDER BY c.[EffectiveFrom] DESC;

    -- Result Set 4: Compensation Packages (nếu có quyền xem lương)
    IF @CanViewCompensation = 1
    BEGIN
        SELECT 
            p.[Id],
            p.[EmploymentId],
            p.[PackageName],
            p.[Currency],
            p.[EffectiveFrom],
            p.[EffectiveTo],
            p.[Status],
            p.[ApprovalDate],
            p.[ChangeReason],
            (SELECT SUM(cc.[Amount]) FROM [dbo].[Hrm_CompensationComponents] cc WHERE cc.[PackageId] = p.[Id]) AS [TotalGrossAmount]
        FROM [dbo].[Hrm_CompensationPackages] p
        WHERE p.[EmployeeId] = @EmployeeId
        ORDER BY p.[EffectiveFrom] DESC;
    END
    ELSE
    BEGIN
        SELECT TOP 0 
            CAST(NULL AS UNIQUEIDENTIFIER) AS [Id],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [EmploymentId],
            CAST(NULL AS NVARCHAR(150)) AS [PackageName],
            CAST(NULL AS NVARCHAR(10)) AS [Currency],
            CAST(NULL AS DATE) AS [EffectiveFrom],
            CAST(NULL AS DATE) AS [EffectiveTo],
            CAST(NULL AS NVARCHAR(30)) AS [Status],
            CAST(NULL AS DATE) AS [ApprovalDate],
            CAST(NULL AS NVARCHAR(500)) AS [ChangeReason],
            CAST(NULL AS DECIMAL(18,2)) AS [TotalGrossAmount];
    END;

    -- Result Set 5: Lifecycle Events (Timeline)
    SELECT 
        ev.[Id],
        ev.[EventCode],
        ev.[EffectiveDate],
        ev.[DecisionNumber],
        ev.[Reason],
        ev.[CreatedAtUtc],
        u.[Username] AS [ActorUsername]
    FROM [dbo].[Hrm_EmploymentEvents] ev
    LEFT JOIN [dbo].[Identity_Users] u ON ev.[ActorUserId] = u.[Id]
    WHERE ev.[EmployeeId] = @EmployeeId
    ORDER BY ev.[EffectiveDate] DESC, ev.[CreatedAtUtc] DESC;
END;
GO

-- 5. Bảo đảm các nhóm quyền nhân sự đọc được Master Data cho ô chọn Tôn giáo / Tình trạng hôn nhân
INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
SELECT DISTINCT ugp.[UserGroupId], targetPerm.[Id], SYSUTCDATETIME()
FROM [dbo].[Identity_UserGroupPermissions] ugp
JOIN [dbo].[Identity_Permissions] empPerm ON empPerm.[Id] = ugp.[PermissionId]
JOIN [dbo].[Identity_Permissions] targetPerm ON targetPerm.[Code] = N'system.reference_data.view'
WHERE empPerm.[Code] IN (N'hrm.employee.view', N'hrm.employee.create', N'hrm.employee.edit')
  AND NOT EXISTS (
      SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] existing
      WHERE existing.[UserGroupId] = ugp.[UserGroupId] AND existing.[PermissionId] = targetPerm.[Id]
  );
GO

PRINT '--- Migration 20261128_0075 completed ---';
GO
