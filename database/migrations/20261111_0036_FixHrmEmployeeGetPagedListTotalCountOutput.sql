-- =========================================================================
-- MIGRATION: 20261111_0036_FixHrmEmployeeGetPagedListTotalCountOutput.sql
-- Module: HRM & Employee Directory
-- Description: Bổ sung tham số @TotalCount INT = 0 OUTPUT cho sp_Hrm_Employee_GetPagedList
--              để tương thích hoàn toàn với SpExecutor.ExecuteStoredProcedurePagedAsync,
--              khắc phục lỗi SqlException 8144 (too many arguments specified).
-- Safety: Idempotent - an toàn khi chạy lại nhiều lần.
-- =========================================================================

PRINT '--- Migration 20261111_0036: Fix sp_Hrm_Employee_GetPagedList TotalCount Output ---';
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @Department NVARCHAR(100) = NULL,
    @EmployeeRoleType NVARCHAR(50) = NULL,
    @Status NVARCHAR(30) = NULL,
    @IsSalesman BIT = NULL,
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

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    -- 1. Tính tổng số bản ghi thỏa mãn điều kiện lọc
    SELECT @TotalCount = COUNT(1)
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Party_Parties] party ON party.[Id] = e.[PartyId]
    JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    WHERE e.[IsDeleted] = 0
      AND (@LegalEntityId IS NULL OR e.[LegalEntityId] = @LegalEntityId)
      AND (@BranchId IS NULL OR e.[BranchId] = @BranchId)
      AND (@Department IS NULL OR e.[Department] = @Department)
      AND (@EmployeeRoleType IS NULL OR e.[EmployeeRoleType] = @EmployeeRoleType)
      AND (@Status IS NULL OR e.[Status] = @Status)
      AND (@IsSalesman IS NULL OR e.[IsSalesman] = @IsSalesman)
      AND (
          @SearchTerm IS NULL OR
          e.[EmployeeCode] LIKE N'%' + @SearchTerm + N'%' OR
          p.[FirstName] LIKE N'%' + @SearchTerm + N'%' OR
          p.[LastName] LIKE N'%' + @SearchTerm + N'%' OR
          CONCAT(p.[LastName], ' ', p.[FirstName]) LIKE N'%' + @SearchTerm + N'%' OR
          e.[JobTitle] LIKE N'%' + @SearchTerm + N'%' OR
          e.[Department] LIKE N'%' + @SearchTerm + N'%'
      );

    -- 2. Trả về tập dữ liệu phân trang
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
        LTRIM(RTRIM(CONCAT(mp.[LastName], ' ', mp.[FirstName]))) AS [DirectManagerFullName],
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
        (SELECT TOP 1 iden.[IdentificationNumber] FROM [dbo].[Party_PartyIdentifications] iden WHERE iden.[PartyId] = e.[PartyId] AND iden.[IdentificationType] = 'CitizenId' ORDER BY iden.[CreatedAtUtc] DESC) AS [CitizenId]
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Party_Parties] party ON party.[Id] = e.[PartyId]
    JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = e.[BusinessUnitId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = e.[BranchId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = e.[UserId]
    LEFT JOIN [dbo].[Hrm_Employees] me ON me.[Id] = e.[DirectManagerEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] mp ON mp.[PartyId] = me.[PartyId]
    WHERE e.[IsDeleted] = 0
      AND (@LegalEntityId IS NULL OR e.[LegalEntityId] = @LegalEntityId)
      AND (@BranchId IS NULL OR e.[BranchId] = @BranchId)
      AND (@Department IS NULL OR e.[Department] = @Department)
      AND (@EmployeeRoleType IS NULL OR e.[EmployeeRoleType] = @EmployeeRoleType)
      AND (@Status IS NULL OR e.[Status] = @Status)
      AND (@IsSalesman IS NULL OR e.[IsSalesman] = @IsSalesman)
      AND (
          @SearchTerm IS NULL OR
          e.[EmployeeCode] LIKE N'%' + @SearchTerm + N'%' OR
          p.[FirstName] LIKE N'%' + @SearchTerm + N'%' OR
          p.[LastName] LIKE N'%' + @SearchTerm + N'%' OR
          CONCAT(p.[LastName], ' ', p.[FirstName]) LIKE N'%' + @SearchTerm + N'%' OR
          e.[JobTitle] LIKE N'%' + @SearchTerm + N'%' OR
          e.[Department] LIKE N'%' + @SearchTerm + N'%'
      )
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

PRINT '--- Hoàn tất Migration 20261111_0036: Fix sp_Hrm_Employee_GetPagedList TotalCount Output ---';
GO
