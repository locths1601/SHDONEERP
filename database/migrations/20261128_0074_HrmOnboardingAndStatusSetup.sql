-- =========================================================================
-- MIGRATION: 20261128_0074_HrmOnboardingAndStatusSetup.sql
-- Module: HRM — Danh mục Trạng thái nhân sự (/hrm/setup) + chuẩn hóa Status/EmploymentType
-- Mô tả:
--   1. Tạo bảng dbo.Hrm_EmployeeStatuses (global catalog) và seed 4 trạng thái vòng đời cốt lõi
--      (PROBATION, ACTIVE, ON_LEAVE, RESIGNED) với IsSystem = 1.
--   2. Tạo sp_Hrm_Setup_EmployeeStatus_GetList cho /hrm/setup và màn hình tiếp nhận.
--   3. Cập nhật sp_Hrm_Employee_GetPagedList và sp_Hrm_Employee_GetDetail360 để trả thêm
--      StatusName / StatusTone / EmploymentTypeName từ danh mục /hrm/setup (tương thích ngược dữ liệu cũ).
--   4. Cấp hrm.setup_catalog.view & system.geography.view cho các nhóm có hrm.employee.view / hrm.employee.create.
-- Safety: Idempotent, không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
PRINT '--- Migration 20261128_0074: Hrm_EmployeeStatuses & Onboarding Catalog Wiring ---';
GO

IF OBJECT_ID('dbo.Hrm_EmployeeStatuses', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_EmployeeStatuses] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_EmployeeStatuses_Id DEFAULT NEWSEQUENTIALID(),
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_EmployeeStatuses_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_EmployeeStatuses_IsActive DEFAULT 1,
        [IsSystem] BIT NOT NULL CONSTRAINT DF_Hrm_EmployeeStatuses_IsSystem DEFAULT 0,
        [BadgeTone] NVARCHAR(20) NOT NULL CONSTRAINT DF_Hrm_EmployeeStatuses_BadgeTone DEFAULT N'info',
        [AllowedOnOnboarding] BIT NOT NULL CONSTRAINT DF_Hrm_EmployeeStatuses_AllowedOnOnboarding DEFAULT 0,
        [CountsAsWorking] BIT NOT NULL CONSTRAINT DF_Hrm_EmployeeStatuses_CountsAsWorking DEFAULT 1,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_EmployeeStatuses_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_EmployeeStatuses] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_Hrm_EmployeeStatuses_BadgeTone] CHECK ([BadgeTone] IN (N'success', N'info', N'warning', N'danger', N'neutral'))
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_EmployeeStatuses_Code] ON [dbo].[Hrm_EmployeeStatuses] ([Code]);
END;
GO

MERGE [dbo].[Hrm_EmployeeStatuses] AS target
USING (VALUES
    (N'PROBATION', N'Thử việc',     N'Nhân sự đang trong giai đoạn thử việc trước khi ký HĐ chính thức.', 10, N'warning', 1, 1),
    (N'ACTIVE',    N'Chính thức',   N'Nhân sự đang làm việc chính thức.',                                  20, N'success', 1, 1),
    (N'ON_LEAVE',  N'Tạm nghỉ',     N'Nhân sự đang tạm hoãn hợp đồng hoặc nghỉ dài hạn (thai sản, không lương...).', 30, N'info', 0, 1),
    (N'RESIGNED',  N'Đã nghỉ việc', N'Nhân sự đã hoàn tất nghỉ việc / chấm dứt quan hệ lao động.',        40, N'neutral', 0, 0)
) AS src ([Code], [Name], [Description], [SortOrder], [BadgeTone], [AllowedOnOnboarding], [CountsAsWorking])
ON (target.[Code] = src.[Code])
WHEN MATCHED AND target.[IsSystem] = 1 THEN
    UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Code], [Name], [Description], [SortOrder], [IsActive], [IsSystem], [BadgeTone], [AllowedOnOnboarding], [CountsAsWorking])
    VALUES (src.[Code], src.[Name], src.[Description], src.[SortOrder], 1, 1, src.[BadgeTone], src.[AllowedOnOnboarding], src.[CountsAsWorking]);
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Setup_EmployeeStatus_GetList]
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[Code], t.[Name], t.[Description], t.[SortOrder],
           t.[IsActive], t.[IsSystem], t.[BadgeTone], t.[AllowedOnOnboarding], t.[CountsAsWorking],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Hrm_EmployeeStatuses] t
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY t.[SortOrder], t.[Name];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @Department NVARCHAR(100) = NULL,
    @EmployeeRoleType NVARCHAR(50) = NULL,
    @Status NVARCHAR(30) = NULL,
    @IsSalesman BIT = NULL,
    @QuickFilter NVARCHAR(30) = NULL,
    @SortBy NVARCHAR(50) = 'CreatedAtUtc',
    @SortOrder NVARCHAR(10) = 'DESC',
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');
    SET @Department = NULLIF(LTRIM(RTRIM(@Department)), '');
    SET @EmployeeRoleType = NULLIF(LTRIM(RTRIM(@EmployeeRoleType)), '');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), '');
    SET @QuickFilter = NULLIF(LTRIM(RTRIM(@QuickFilter)), '');

    DECLARE @MappedStatus NVARCHAR(30) = CASE UPPER(@Status)
        WHEN N'ACTIVE' THEN N'Active'
        WHEN N'PROBATION' THEN N'Probation'
        WHEN N'ON_LEAVE' THEN N'OnLeave'
        WHEN N'RESIGNED' THEN N'Resigned'
        ELSE @Status
    END;

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    DECLARE @nName NVARCHAR(400) = [dbo].[fn_Party_NormalizeName](@SearchTerm);
    DECLARE @nPhone NVARCHAR(250) = [dbo].[fn_Party_NormalizePhone](@SearchTerm);
    DECLARE @nId NVARCHAR(100) = [dbo].[fn_Party_NormalizeIdNumber](@SearchTerm);
    IF @nPhone IS NOT NULL AND (@nPhone LIKE N'%[^0-9]%' OR LEN(@nPhone) < 3) SET @nPhone = NULL;
    IF @nId IS NOT NULL AND LEN(@nId) < 3 SET @nId = NULL;

    CREATE TABLE #todo (
        [Kind] NVARCHAR(30), [LegalEntityId] UNIQUEIDENTIFIER, [LegalEntityName] NVARCHAR(400), [EmployeeId] UNIQUEIDENTIFIER,
        [EmployeeCode] NVARCHAR(100), [EmployeeName] NVARCHAR(400), [Department] NVARCHAR(400), [EmploymentId] UNIQUEIDENTIFIER,
        [DueDate] DATE NULL, [ContractId] UNIQUEIDENTIFIER NULL, [ContractNumber] NVARCHAR(200) NULL, [ContractType] NVARCHAR(100) NULL,
        [DaysLeft] INT NULL
    );
    INSERT INTO #todo EXEC [dbo].[sp_Hrm_Todo_GetList] @LegalEntityId = @LegalEntityId;

    SELECT e.[Id], e.[CreatedAtUtc]
    INTO #f
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    WHERE e.[IsDeleted] = 0
      AND (@LegalEntityId IS NULL OR e.[LegalEntityId] = @LegalEntityId)
      AND (@BranchId IS NULL OR e.[BranchId] = @BranchId)
      AND (@Department IS NULL OR e.[Department] = @Department)
      AND (@EmployeeRoleType IS NULL OR e.[EmployeeRoleType] = @EmployeeRoleType)
      AND (@Status IS NULL OR e.[Status] = @Status OR e.[Status] = @MappedStatus)
      AND (@IsSalesman IS NULL OR e.[IsSalesman] = @IsSalesman)
      AND (
          @SearchTerm IS NULL
          OR e.[EmployeeCode] LIKE N'%' + @SearchTerm + N'%'
          OR p.[NormalizedFullName] LIKE N'%' + @nName + N'%'
          OR e.[JobTitle] LIKE N'%' + @SearchTerm + N'%'
          OR e.[Department] LIKE N'%' + @SearchTerm + N'%'
          OR (@nPhone IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[Party_PartyContactMethods] cm
                WHERE cm.[PartyId] = e.[PartyId] AND cm.[ContactType] = N'Phone' AND cm.[NormalizedValue] LIKE N'%' + @nPhone + N'%'))
          OR (@nId IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[Party_PartyIdentifications] i
                WHERE i.[PartyId] = e.[PartyId] AND i.[IsActive] = 1 AND i.[NormalizedNumber] LIKE @nId + N'%'))
      )
      AND (
          @QuickFilter IS NULL
          OR (@QuickFilter = N'ContractExpiring' AND EXISTS (SELECT 1 FROM #todo t WHERE t.[EmployeeId] = e.[Id] AND t.[Kind] = N'ContractExpiring'))
          OR (@QuickFilter = N'ProbationEnding' AND EXISTS (SELECT 1 FROM #todo t WHERE t.[EmployeeId] = e.[Id] AND t.[Kind] = N'ProbationEnding'))
          OR (@QuickFilter = N'ContractIssue' AND EXISTS (SELECT 1 FROM #todo t WHERE t.[EmployeeId] = e.[Id] AND t.[Kind] IN (N'ContractUnsigned', N'NoContract')))
          OR (@QuickFilter = N'PendingAction' AND EXISTS (SELECT 1 FROM [dbo].[Hrm_HrActions] a WHERE a.[EmployeeId] = e.[Id] AND a.[Status] = N'Submitted'))
          OR (@QuickFilter = N'LeavingSoon' AND EXISTS (SELECT 1 FROM [dbo].[Hrm_Employments] lm
                WHERE lm.[EmployeeId] = e.[Id] AND lm.[EndDate] IS NOT NULL AND lm.[Status] <> N'Terminated'
                  AND lm.[EndDate] >= CAST(SYSUTCDATETIME() AS DATE)))
      );

    SELECT @TotalCount = COUNT(1) FROM #f;

    SELECT
        e.[Id],
        e.[EmployeeCode],
        e.[PartyId],
        e.[UserId],
        u.[Username],
        u.[IsActive] AS [IsUserActive],
        p.[FirstName],
        p.[LastName],
        LTRIM(RTRIM(CONCAT(p.[LastName], ' ', p.[FirstName]))) AS [FullName],
        p.[DateOfBirth],
        p.[Gender],
        p.[Nationality],
        e.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        le.[Code] AS [LegalEntityCode],
        e.[BusinessUnitId],
        bu.[Name] AS [BusinessUnitName],
        e.[BranchId],
        br.[Name] AS [BranchName],
        br.[Code] AS [BranchCode],
        e.[Department],
        e.[PositionId],
        e.[JobTitle],
        e.[JobGradeId],
        e.[EmployeeRoleType],
        e.[EmploymentType],
        COALESCE(et.[Name],
            CASE e.[EmploymentType]
                WHEN N'Probation' THEN N'Thử việc'
                WHEN N'FullTime' THEN N'Toàn thời gian'
                WHEN N'PartTime' THEN N'Bán thời gian'
                WHEN N'Contractor' THEN N'Cộng tác viên'
                ELSE e.[EmploymentType]
            END) AS [EmploymentTypeName],
        e.[DirectManagerEmployeeId],
        NULLIF(LTRIM(RTRIM(CONCAT(mp.[LastName], ' ', mp.[FirstName]))), N'') AS [DirectManagerFullName],
        e.[JoinedDate],
        e.[Status],
        COALESCE(st.[Name],
            CASE e.[Status]
                WHEN N'Active' THEN N'Chính thức'
                WHEN N'Probation' THEN N'Thử việc'
                WHEN N'OnLeave' THEN N'Tạm nghỉ'
                WHEN N'Resigned' THEN N'Đã nghỉ việc'
                ELSE e.[Status]
            END) AS [StatusName],
        COALESCE(st.[BadgeTone], N'info') AS [StatusTone],
        e.[IsSalesman],
        e.[MaxActiveLeads],
        e.[IsAutoLeadAssigned],
        e.[Notes],
        e.[CreatedAtUtc],
        e.[UpdatedAtUtc],
        (SELECT TOP 1 cm.[Value] FROM [dbo].[Party_PartyContactMethods] cm WHERE cm.[PartyId] = e.[PartyId] AND cm.[ContactType] = 'Email' ORDER BY cm.[IsPrimary] DESC) AS [Email],
        (SELECT TOP 1 cm.[Value] FROM [dbo].[Party_PartyContactMethods] cm WHERE cm.[PartyId] = e.[PartyId] AND cm.[ContactType] = 'Phone' ORDER BY cm.[IsPrimary] DESC) AS [PhoneNumber],
        (SELECT TOP 1 iden.[IdentificationNumber] FROM [dbo].[Party_PartyIdentifications] iden
          WHERE iden.[PartyId] = e.[PartyId] AND iden.[IdentificationType] = 'CitizenId' ORDER BY iden.[IsActive] DESC, iden.[CreatedAtUtc] DESC) AS [CitizenId],
        (SELECT STRING_AGG(k.[Kind], N',') FROM (SELECT DISTINCT t.[Kind] FROM #todo t WHERE t.[EmployeeId] = e.[Id]) k) AS [AlertKinds],
        (SELECT MIN(t.[DaysLeft]) FROM #todo t WHERE t.[EmployeeId] = e.[Id] AND t.[Kind] IN (N'ContractExpiring', N'ProbationEnding')) AS [AlertDaysLeft],
        (SELECT COUNT(1) FROM [dbo].[Hrm_HrActions] a WHERE a.[EmployeeId] = e.[Id] AND a.[Status] = N'Submitted') AS [PendingActionCount],
        e.[TaxCode],
        e.[SocialInsuranceNumber],
        g.[Name] AS [JobGrade],
        wa.[PositionTitle] AS [PositionName],
        wa.[EffectiveFrom] AS [AssignmentFrom],
        k.[ContractNumber] AS [CurrentContractNumber],
        COALESCE(kt.[Name],
            CASE k.[ContractType]
                WHEN N'Probation' THEN N'Thỏa thuận thử việc'
                WHEN N'ProbationAgreement' THEN N'Thỏa thuận thử việc'
                WHEN N'DefinitePeriod' THEN N'HĐLĐ xác định thời hạn'
                WHEN N'IndefinitePeriod' THEN N'HĐLĐ không xác định thời hạn'
                ELSE k.[ContractType]
            END) AS [CurrentContractTypeName],
        k.[EffectiveFrom] AS [CurrentContractFrom],
        k.[EffectiveTo] AS [CurrentContractTo],
        (SELECT MIN(lm.[EndDate]) FROM [dbo].[Hrm_Employments] lm
          WHERE lm.[EmployeeId] = e.[Id] AND lm.[EndDate] IS NOT NULL AND lm.[Status] <> N'Terminated'
            AND lm.[EndDate] >= CAST(SYSUTCDATETIME() AS DATE)) AS [ScheduledLastDay]
    FROM #f f
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = f.[Id]
    JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = e.[BusinessUnitId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = e.[BranchId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = e.[UserId]
    LEFT JOIN [dbo].[Hrm_Employees] me ON me.[Id] = e.[DirectManagerEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] mp ON mp.[PartyId] = me.[PartyId]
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
        WHERE (t.[Code] = e.[EmploymentType]
               OR (e.[EmploymentType] = N'FullTime' AND t.[Code] = N'PERMANENT')
               OR (e.[EmploymentType] = N'PartTime' AND t.[Code] = N'PART_TIME')
               OR (e.[EmploymentType] = N'Contractor' AND t.[Code] = N'COLLABORATOR'))
          AND (t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = e.[LegalEntityId])
        ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 1 ELSE 0 END
    ) et
    OUTER APPLY (
        SELECT TOP 1 w.[PositionTitle], w.[EffectiveFrom], COALESCE(w.[GradeId], w.[JobGradeId]) AS [GradeId]
        FROM [dbo].[Hrm_WorkAssignments] w
        WHERE w.[EmployeeId] = e.[Id] AND w.[IsPrimary] = 1
          AND w.[EffectiveFrom] <= CAST(SYSUTCDATETIME() AS DATE)
          AND (w.[EffectiveTo] IS NULL OR w.[EffectiveTo] >= CAST(SYSUTCDATETIME() AS DATE))
        ORDER BY w.[EffectiveFrom] DESC
    ) wa
    LEFT JOIN [dbo].[Hrm_Grades] g ON g.[Id] = COALESCE(wa.[GradeId], e.[JobGradeId])
    OUTER APPLY (
        SELECT TOP 1 c.[ContractNumber], c.[ContractType], c.[EffectiveFrom], c.[EffectiveTo], emp.[LegalEntityId]
        FROM [dbo].[Hrm_EmploymentContracts] c
        JOIN [dbo].[Hrm_Employments] emp ON emp.[Id] = c.[EmploymentId]
        WHERE emp.[EmployeeId] = e.[Id]
          AND c.[Status] NOT IN (N'Cancelled', N'Draft')
          AND c.[EffectiveFrom] <= CAST(SYSUTCDATETIME() AS DATE)
          AND (c.[EffectiveTo] IS NULL OR c.[EffectiveTo] >= CAST(SYSUTCDATETIME() AS DATE))
        ORDER BY c.[EffectiveFrom] DESC
    ) k
    OUTER APPLY (
        SELECT TOP 1 t.[Name]
        FROM [dbo].[Hrm_ContractTypes] t
        WHERE t.[Code] = k.[ContractType] AND (t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = k.[LegalEntityId])
        ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 1 ELSE 0 END
    ) kt
    ORDER BY
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'EmployeeCode' THEN e.[EmployeeCode] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'EmployeeCode' THEN e.[EmployeeCode] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'FullName' THEN LTRIM(RTRIM(CONCAT(p.[LastName], ' ', p.[FirstName]))) END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'FullName' THEN LTRIM(RTRIM(CONCAT(p.[LastName], ' ', p.[FirstName]))) END DESC,
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'Department' THEN e.[Department] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'Department' THEN e.[Department] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'JobTitle' THEN e.[JobTitle] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'JobTitle' THEN e.[JobTitle] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'Status' THEN e.[Status] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'Status' THEN e.[Status] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'JoinedDate' THEN e.[JoinedDate] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'JoinedDate' THEN e.[JoinedDate] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND (@SortBy IS NULL OR @SortBy = 'CreatedAtUtc') THEN e.[CreatedAtUtc] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND (@SortBy IS NULL OR @SortBy = 'CreatedAtUtc') THEN e.[CreatedAtUtc] END DESC,
        e.[CreatedAtUtc] DESC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;
END;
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

-- Bảo đảm các nhóm quyền có quyền xem/tạo nhân sự cũng xem được danh mục HRM & địa lý dùng trong form tiếp nhận / hồ sơ
INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
SELECT DISTINCT ugp.[UserGroupId], targetPerm.[Id], SYSUTCDATETIME()
FROM [dbo].[Identity_UserGroupPermissions] ugp
JOIN [dbo].[Identity_Permissions] empPerm ON empPerm.[Id] = ugp.[PermissionId]
JOIN [dbo].[Identity_Permissions] targetPerm ON targetPerm.[Code] IN ('hrm.setup_catalog.view', 'system.geography.view')
WHERE empPerm.[Code] IN ('hrm.employee.view', 'hrm.employee.create', 'hrm.employee.edit')
  AND NOT EXISTS (
      SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] existing
      WHERE existing.[UserGroupId] = ugp.[UserGroupId] AND existing.[PermissionId] = targetPerm.[Id]
  );
GO

PRINT '--- Migration 20261128_0074 completed ---';
GO
