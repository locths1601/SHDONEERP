-- =========================================================================
-- MIGRATION: 20261118_0054_HrmEmployeeListColumns.sql
-- Module: HRM — Danh sách nhân sự: bổ sung cột cho lưới (yêu cầu 18/11/2026)
-- Mô tả: sp_Hrm_Employee_GetPagedList trả thêm MST, số sổ BHXH, bậc, vị trí (phân công chính hôm nay)
--        và HĐ đang hiệu lực hôm nay (số, tên loại, từ ngày, đến ngày). Tên quản lý trống trả NULL.
--        Bộ lọc, sắp xếp, phân trang giữ nguyên như 20261117_0051.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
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

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    DECLARE @nName NVARCHAR(400) = [dbo].[fn_Party_NormalizeName](@SearchTerm);
    DECLARE @nPhone NVARCHAR(250) = [dbo].[fn_Party_NormalizePhone](@SearchTerm);
    DECLARE @nId NVARCHAR(100) = [dbo].[fn_Party_NormalizeIdNumber](@SearchTerm);
    -- SĐT / CCCD chỉ so khi chuỗi tìm toàn chữ số (tránh "an" khớp mọi số điện thoại)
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
      AND (@Status IS NULL OR e.[Status] = @Status)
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
        e.[DirectManagerEmployeeId],
        NULLIF(LTRIM(RTRIM(CONCAT(mp.[LastName], ' ', mp.[FirstName]))), N'') AS [DirectManagerFullName],
        e.[JoinedDate],
        e.[Status],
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
        -- Bổ sung cột cho lưới danh sách (18/11/2026): MST / BHXH, bậc, vị trí và HĐ đang hiệu lực hôm nay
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
        k.[EffectiveTo] AS [CurrentContractTo]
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

PRINT '--- Migration 20261118_0054 completed ---';
GO
