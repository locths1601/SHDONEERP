-- =========================================================================
-- MIGRATION: 20261117_0053_StudentStatsDataQualityBuckets.sql
-- Module: Student Directory — KPI chất lượng dữ liệu
-- Mô tả:
--   sp_Student_Directory_GetStats trả [IncompleteCount] = NeedsAttention + Incomplete, nên
--   Complete + NeedsAttention + Incomplete > TotalStudents và trùng tên nhưng khác nghĩa với
--   IncompleteCount của bulk-quality-check (chỉ mức Incomplete).
--   Sửa:
--     [IncompleteCount]  = chỉ mức Incomplete (ba nhóm Complete/NeedsAttention/Incomplete cộng = Total).
--     [MissingInfoCount] = NeedsAttention + Incomplete — dùng cho tab "Thiếu thông tin",
--                          khớp với bộ lọc @DataQualityFilter = 'Incomplete' của danh sách.
--   Phần còn lại của SP giữ nguyên như migration 0037.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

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
            0 AS [CompleteCount], 0 AS [NeedsAttentionCount], 0 AS [IncompleteCount], 0 AS [MissingInfoCount], 0 AS [MissingContactCount],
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
        ISNULL(SUM(CASE WHEN [CompletenessLevel] = N'Incomplete' THEN 1 ELSE 0 END), 0) AS [IncompleteCount],
        ISNULL(SUM(CASE WHEN [CompletenessLevel] IN (N'NeedsAttention', N'Incomplete') THEN 1 ELSE 0 END), 0) AS [MissingInfoCount],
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

PRINT '--- Migration 20261117_0053 completed ---';
GO
