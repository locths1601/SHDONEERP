-- =========================================================================
-- MIGRATION: 20261116_0049_HrmDetail360CurrentAssignment.sql
-- Module: HRM — E2 phát sinh khi kiểm thử
-- Mô tả: sp_Hrm_Employee_GetDetail360 chọn phân công có ngày bắt đầu muộn nhất, nên thay đổi ghi nhận
--        với ngày hiệu lực tương lai (vd. đổi phòng ban từ ngày mai) đã hiện như thông tin hiện tại.
--        Sửa: ưu tiên phân công đang hiệu lực hôm nay; chỉ khi chưa có mới lấy phân công sắp hiệu lực.
-- Safety: Idempotent (CREATE OR ALTER), không đổi cấu trúc kết quả.
-- =========================================================================

SET NOCOUNT ON;
GO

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
        -- E2: thay đổi hiệu lực tương lai chưa phải "hiện tại" — ưu tiên phân công đang hiệu lực hôm nay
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

PRINT '--- Migration 20261116_0049 completed ---';
GO
