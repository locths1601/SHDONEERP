-- ============================================================================
-- Migration: 20261108_0033_AddLeaderNameToOrgUnitsAndEnhanceProcedures.sql
-- Description: Bổ sung trường LeaderName (Trưởng đơn vị) cho Org_Units và cập nhật
--              các Stored Procedures để phục vụ giao diện sơ đồ cây Org Chart trực quan.
-- ============================================================================

-- 1. Bổ sung cột LeaderName vào Org_Units nếu chưa tồn tại
IF NOT EXISTS (
    SELECT 1 
    FROM INFORMATION_SCHEMA.COLUMNS 
    WHERE TABLE_NAME = 'Org_Units' AND COLUMN_NAME = 'LeaderName'
)
BEGIN
    ALTER TABLE [dbo].[Org_Units]
    ADD [LeaderName] NVARCHAR(150) NULL;
END
GO

-- 2. Cập nhật dữ liệu mẫu LeaderName cho các đơn vị hiện hữu
UPDATE [dbo].[Org_Units] SET [LeaderName] = N'Trần Xuân Đành' WHERE [Code] = 'DIV-BOD';
UPDATE [dbo].[Org_Units] SET [LeaderName] = N'Trần Xuân Đành' WHERE [Code] = 'DEPT-BOD';
UPDATE [dbo].[Org_Units] SET [LeaderName] = N'Trần Thị Hoa' WHERE [Code] = 'DEPT-HR';
UPDATE [dbo].[Org_Units] SET [LeaderName] = N'Phạm Thu Hà' WHERE [Code] = 'DEPT-FIN';
UPDATE [dbo].[Org_Units] SET [LeaderName] = N'Hoàng Đức Nam' WHERE [Code] = 'DIV-SALES';
UPDATE [dbo].[Org_Units] SET [LeaderName] = N'Hoàng Đức Nam' WHERE [Code] = 'DEPT-SALES';
UPDATE [dbo].[Org_Units] SET [LeaderName] = N'Nguyễn Thị Mai' WHERE [Code] = 'DEPT-MKT';
UPDATE [dbo].[Org_Units] SET [LeaderName] = N'Phạm Quốc Việt' WHERE [Code] = 'DIV-OPS';
UPDATE [dbo].[Org_Units] SET [LeaderName] = N'Phạm Quốc Việt' WHERE [Code] = 'DEPT-VISA';
UPDATE [dbo].[Org_Units] SET [LeaderName] = N'Kim Min-soo' WHERE [Code] = 'DIV-ACAD';
UPDATE [dbo].[Org_Units] SET [LeaderName] = N'Kim Min-soo' WHERE [Code] = 'DEPT-KOR';
UPDATE [dbo].[Org_Units] SET [LeaderName] = N'Nguyễn Văn Tuấn' WHERE [Code] = 'SEC-KOR';
UPDATE [dbo].[Org_Units] SET [LeaderName] = N'Mai Anh Thư' WHERE [Code] = 'SEC-JPN';
UPDATE [dbo].[Org_Units] SET [LeaderName] = N'Huỳnh Phước An' WHERE [Code] = 'TEAM-SALES-HN1';
UPDATE [dbo].[Org_Units] SET [LeaderName] = N'Đỗ Quang Huy' WHERE [Code] = 'TEAM-SALES-HN2';
GO

-- 3. Cập nhật Stored Procedure: sp_Org_Unit_GetTreeByLegalEntity
CREATE OR ALTER PROCEDURE [dbo].[sp_Org_Unit_GetTreeByLegalEntity]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0
AS
BEGIN
    SET NOCOUNT ON;

    WITH OrgTree AS (
        -- Anchor member: Gốc cây tổ chức (ParentOrgUnitId IS NULL)
        SELECT 
            u.[Id],
            u.[LegalEntityId],
            u.[ParentOrgUnitId],
            u.[Code],
            u.[Name],
            u.[ShortName],
            u.[OrgUnitType],
            u.[Description],
            u.[SortOrder],
            u.[BusinessUnitId],
            u.[LeaderName],
            u.[Status],
            u.[EffectiveFrom],
            u.[EffectiveTo],
            u.[CreatedAtUtc],
            0 AS [Level],
            CAST(RIGHT('000' + CAST(u.[SortOrder] AS VARCHAR(10)), 4) AS VARCHAR(MAX)) AS [HierarchySortPath],
            CAST(u.[Name] AS NVARCHAR(MAX)) AS [HierarchyPath]
        FROM [dbo].[Org_Units] u
        WHERE (@LegalEntityId IS NULL OR u.[LegalEntityId] = @LegalEntityId)
          AND u.[ParentOrgUnitId] IS NULL
          AND (@IncludeInactive = 1 OR u.[Status] = 'Active')

        UNION ALL

        -- Recursive member: Các đơn vị con
        SELECT 
            c.[Id],
            c.[LegalEntityId],
            c.[ParentOrgUnitId],
            c.[Code],
            c.[Name],
            c.[ShortName],
            c.[OrgUnitType],
            c.[Description],
            c.[SortOrder],
            c.[BusinessUnitId],
            c.[LeaderName],
            c.[Status],
            c.[EffectiveFrom],
            c.[EffectiveTo],
            c.[CreatedAtUtc],
            p.[Level] + 1 AS [Level],
            CAST(p.[HierarchySortPath] + '.' + RIGHT('000' + CAST(c.[SortOrder] AS VARCHAR(10)), 4) AS VARCHAR(MAX)),
            CAST(p.[HierarchyPath] + N' / ' + c.[Name] AS NVARCHAR(MAX))
        FROM [dbo].[Org_Units] c
        INNER JOIN OrgTree p ON c.[ParentOrgUnitId] = p.[Id]
        WHERE (@LegalEntityId IS NULL OR c.[LegalEntityId] = @LegalEntityId)
          AND (@IncludeInactive = 1 OR c.[Status] = 'Active')
    )
    SELECT 
        t.[Id],
        t.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        t.[ParentOrgUnitId],
        t.[Code],
        t.[Name],
        t.[ShortName],
        t.[OrgUnitType],
        t.[Description],
        t.[SortOrder],
        t.[BusinessUnitId],
        bu.[Name] AS [BusinessUnitName],
        t.[LeaderName],
        t.[Status],
        t.[EffectiveFrom],
        t.[EffectiveTo],
        t.[CreatedAtUtc],
        t.[Level],
        t.[HierarchyPath],
        (SELECT COUNT(1) FROM [dbo].[Org_Units] cu WHERE cu.[ParentOrgUnitId] = t.[Id] AND (@IncludeInactive = 1 OR cu.[Status] = 'Active')) AS [ChildCount],
        (SELECT COUNT(DISTINCT wa.[EmployeeId]) 
         FROM [dbo].[Hrm_WorkAssignments] wa 
         WHERE wa.[OrgUnitId] = t.[Id] 
           AND wa.[IsPrimary] = 1 
           AND (wa.[EffectiveTo] IS NULL OR wa.[EffectiveTo] >= CAST(SYSUTCDATETIME() AS DATE))) AS [ActiveEmployeeCount]
    FROM OrgTree t
    INNER JOIN [dbo].[Org_LegalEntities] le ON t.[LegalEntityId] = le.[Id]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON t.[BusinessUnitId] = bu.[Id]
    ORDER BY le.[Name] ASC, t.[HierarchySortPath] ASC, t.[SortOrder] ASC, t.[Code] ASC
    OPTION (MAXRECURSION 50);
END;
GO

-- 4. Cập nhật Stored Procedure: sp_Org_Unit_GetLookup
CREATE OR ALTER PROCEDURE [dbo].[sp_Org_Unit_GetLookup]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @OnlyActive BIT = 1
AS
BEGIN
    SET NOCOUNT ON;

    SELECT 
        u.[Id],
        u.[LegalEntityId],
        u.[ParentOrgUnitId],
        p.[Name] AS [ParentOrgUnitName],
        u.[Code],
        u.[Name],
        u.[ShortName],
        u.[OrgUnitType],
        u.[BusinessUnitId],
        bu.[Name] AS [BusinessUnitName],
        u.[LeaderName],
        u.[Status],
        u.[SortOrder]
    FROM [dbo].[Org_Units] u
    LEFT JOIN [dbo].[Org_Units] p ON u.[ParentOrgUnitId] = p.[Id]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON u.[BusinessUnitId] = bu.[Id]
    WHERE (@LegalEntityId IS NULL OR u.[LegalEntityId] = @LegalEntityId)
      AND (@OnlyActive = 0 OR u.[Status] = 'Active')
    ORDER BY u.[SortOrder] ASC, u.[Name] ASC;
END;
GO

-- 5. Cập nhật Stored Procedure: sp_Org_Unit_GetById
CREATE OR ALTER PROCEDURE [dbo].[sp_Org_Unit_GetById]
    @Id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    -- Result set 1: Thông tin chi tiết đơn vị
    SELECT 
        u.[Id],
        u.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        u.[ParentOrgUnitId],
        pu.[Name] AS [ParentOrgUnitName],
        u.[Code],
        u.[Name],
        u.[ShortName],
        u.[OrgUnitType],
        u.[Description],
        u.[SortOrder],
        u.[BusinessUnitId],
        bu.[Name] AS [BusinessUnitName],
        u.[LeaderName],
        u.[Status],
        u.[EffectiveFrom],
        u.[EffectiveTo],
        u.[CreatedAtUtc],
        u.[UpdatedAtUtc],
        (SELECT COUNT(1) FROM [dbo].[Org_Units] cu WHERE cu.[ParentOrgUnitId] = u.[Id]) AS [ChildCount],
        (SELECT COUNT(DISTINCT wa.[EmployeeId]) 
         FROM [dbo].[Hrm_WorkAssignments] wa 
         WHERE wa.[OrgUnitId] = u.[Id] 
           AND wa.[IsPrimary] = 1 
           AND (wa.[EffectiveTo] IS NULL OR wa.[EffectiveTo] >= CAST(SYSUTCDATETIME() AS DATE))) AS [ActiveEmployeeCount]
    FROM [dbo].[Org_Units] u
    INNER JOIN [dbo].[Org_LegalEntities] le ON u.[LegalEntityId] = le.[Id]
    LEFT JOIN [dbo].[Org_Units] pu ON u.[ParentOrgUnitId] = pu.[Id]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON u.[BusinessUnitId] = bu.[Id]
    WHERE u.[Id] = @Id;

    -- Result set 2: Lịch sử phân cấp
    SELECT 
        h.[Id],
        h.[OrgUnitId],
        h.[ParentOrgUnitId],
        pu.[Name] AS [ParentOrgUnitName],
        h.[EffectiveFrom],
        h.[EffectiveTo],
        h.[ChangeReason],
        u.[Username] AS [ActorUsername],
        h.[CreatedAtUtc]
    FROM [dbo].[Org_UnitHierarchyHistory] h
    LEFT JOIN [dbo].[Org_Units] pu ON h.[ParentOrgUnitId] = pu.[Id]
    LEFT JOIN [dbo].[Identity_Users] u ON h.[ActorUserId] = u.[Id]
    WHERE h.[OrgUnitId] = @Id
    ORDER BY h.[EffectiveFrom] DESC, h.[CreatedAtUtc] DESC;
END;
GO
