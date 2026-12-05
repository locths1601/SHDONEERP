-- =========================================================================
-- MIGRATION: 20261116_0045_HrmEmployeeRecordE0Fixes.sql
-- Module: HRM — Quản lý hồ sơ nhân sự, bước E0 (vá lỗi)
-- Nguồn nghiệp vụ: docs/hrm/HRM_EMPLOYEE_RECORD_SPEC_V1.md (mục 1, lỗi E1/E3)
-- Mô tả:
--   1. Chuẩn hóa trạng thái hợp đồng: giao diện cũ tạo HĐ với Status = 'Active' (không thuộc vòng đời HĐ),
--      khiến không thêm được phụ lục. Đổi về 'Signed'.
--   2. "Quan hệ lao động đang hiệu lực" gồm Đang làm việc, Thử việc, Tạm hoãn (Active/Probation/OnLeave).
--      Sửa các SP đang chỉ lấy 'Active' làm nhân sự thử việc bị ẩn:
--        - sp_Hrm_Employee_GetDetail360 (quan hệ lao động hiện tại trong hồ sơ 360°)
--        - sp_Hrm_Employee_Lookup (@OnlyActive)
--        - sp_Student_Directory_LookupStaff (chọn nhân viên phụ trách học viên)
--      Thân SP sao chép từ bản mới nhất (0034, 0028, 0035), chỉ đổi điều kiện trạng thái.
-- Idempotent: chạy lại an toàn.
-- =========================================================================
SET NOCOUNT ON;
GO

-- 1. Trạng thái hợp đồng
UPDATE [dbo].[Hrm_EmploymentContracts]
SET [Status] = N'Signed',
    [UpdatedAtUtc] = SYSUTCDATETIME()
WHERE [Status] = N'Active';
GO

-- 2a. Hồ sơ 360°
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
        -- PII Masking
        CASE 
            WHEN @CanViewPii = 1 THEN id.[IdentificationNumber]
            WHEN id.[IdentificationNumber] IS NOT NULL 
                THEN CONCAT(REPLICATE('*', 8), RIGHT(id.[IdentificationNumber], 4))
            ELSE NULL 
        END AS [CitizenId],
        id.[IssueDate] AS [CitizenIdIssueDate],
        id.[IssuingAuthority] AS [CitizenIdIssuingAuthority],
        -- Current Employment & Assignment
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
        emp.[Status] AS [EmploymentStatus],
        emp.[StartDate] AS [HireDate],
        e.[Status] AS [EmployeeStatus],
        e.[IsSalesman],
        e.[MaxActiveLeads],
        e.[IsAutoLeadAssigned],
        e.[Notes],
        -- Contacts
        c_email.[Value] AS [Email],
        c_phone.[Value] AS [PhoneNumber],
        e.[CreatedAtUtc],
        e.[UpdatedAtUtc]
    FROM [dbo].[Hrm_Employees] e
    INNER JOIN [dbo].[Party_Parties] p ON e.[PartyId] = p.[Id]
    LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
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
    LEFT JOIN [dbo].[Org_LegalEntities] le ON emp.[LegalEntityId] = le.[Id]
    OUTER APPLY (
        SELECT TOP 1 * FROM [dbo].[Hrm_WorkAssignments]
        WHERE [EmploymentId] = emp.[Id] AND ([EffectiveTo] IS NULL OR [EffectiveTo] >= CAST(SYSUTCDATETIME() AS DATE))
        ORDER BY [IsPrimary] DESC, [EffectiveFrom] DESC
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
            cp.[Id],
            cp.[EmploymentId],
            cp.[PackageName],
            cp.[Currency],
            cp.[EffectiveFrom],
            cp.[EffectiveTo],
            cp.[Status],
            cp.[ApprovalDate],
            cp.[ChangeReason],
            (SELECT ISNULL(SUM([Amount]), 0) FROM [dbo].[Hrm_CompensationComponents] WHERE [PackageId] = cp.[Id]) AS [TotalGrossAmount]
        FROM [dbo].[Hrm_CompensationPackages] cp
        WHERE cp.[EmployeeId] = @EmployeeId
        ORDER BY cp.[EffectiveFrom] DESC;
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

-- 2b. Tra cứu nhân sự
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_Lookup]
    @IsSalesman BIT = NULL,
    @RoleType NVARCHAR(50) = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @OnlyActive BIT = 1
AS
BEGIN
    SET NOCOUNT ON;

    SELECT 
        e.[Id],
        e.[EmployeeCode],
        LTRIM(RTRIM(CONCAT(p.[LastName], ' ', p.[FirstName]))) AS [FullName],
        e.[JobTitle],
        e.[Department],
        e.[EmployeeRoleType],
        e.[IsSalesman],
        e.[MaxActiveLeads],
        e.[IsAutoLeadAssigned],
        e.[UserId],
        br.[Name] AS [BranchName],
        le.[Name] AS [LegalEntityName],
        (SELECT TOP 1 cm.[Value] FROM [dbo].[Party_PartyContactMethods] cm WHERE cm.[PartyId] = e.[PartyId] AND cm.[ContactType] = 'Email' ORDER BY cm.[IsPrimary] DESC) AS [Email],
        (SELECT TOP 1 cm.[Value] FROM [dbo].[Party_PartyContactMethods] cm WHERE cm.[PartyId] = e.[PartyId] AND cm.[ContactType] = 'Phone' ORDER BY cm.[IsPrimary] DESC) AS [PhoneNumber]
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = e.[BranchId]
    WHERE e.[IsDeleted] = 0
      AND (@OnlyActive = 0 OR e.[Status] IN (N'Active', N'Probation', N'OnLeave'))
      AND (@IsSalesman IS NULL OR e.[IsSalesman] = @IsSalesman)
      AND (@RoleType IS NULL OR e.[EmployeeRoleType] = @RoleType)
      AND (@BranchId IS NULL OR e.[BranchId] = @BranchId)
      AND (@LegalEntityId IS NULL OR e.[LegalEntityId] = @LegalEntityId)
    ORDER BY p.[LastName], p.[FirstName];
END;
GO

-- 2c. Tra cứu nhân viên phụ trách học viên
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
      AND e.[Status] IN (N'Active', N'Probation', N'OnLeave')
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
