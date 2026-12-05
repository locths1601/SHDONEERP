-- ============================================================================
-- Migration: 20261108_0032_OrgUnitsHierarchyAndTreeFoundation.sql
-- Description: Triển khai cấu trúc cây phân cấp tổ chức động (Org Chart):
--              Pháp nhân -> Khối (Division tùy chọn) -> Phòng ban -> Bộ phận -> Team.
--              Tạo bảng Org_Units, Org_UnitHierarchyHistory, bổ sung OrgUnitId
--              vào Hrm_WorkAssignments, thêm Stored Procedures và Seed Data.
-- ============================================================================

-- 1. Bảng Org_Units
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE [name] = 'Org_Units' AND [schema_id] = SCHEMA_ID('dbo'))
BEGIN
    CREATE TABLE [dbo].[Org_Units] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Org_Units_Id DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [ParentOrgUnitId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [ShortName] NVARCHAR(100) NULL,
        [OrgUnitType] NVARCHAR(50) NOT NULL CONSTRAINT DF_Org_Units_Type DEFAULT 'Department', -- Division, Department, Section, Team, Other
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Org_Units_SortOrder DEFAULT 0,
        [BusinessUnitId] UNIQUEIDENTIFIER NULL,
        [Status] NVARCHAR(30) NOT NULL CONSTRAINT DF_Org_Units_Status DEFAULT 'Active', -- Active, Inactive, Draft
        [EffectiveFrom] DATE NOT NULL CONSTRAINT DF_Org_Units_EffectiveFrom DEFAULT CAST(SYSUTCDATETIME() AS DATE),
        [EffectiveTo] DATE NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Org_Units_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Org_Units] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Org_Units_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Org_Units_Parent] FOREIGN KEY ([ParentOrgUnitId]) REFERENCES [dbo].[Org_Units] ([Id]),
        CONSTRAINT [FK_Org_Units_BusinessUnit] FOREIGN KEY ([BusinessUnitId]) REFERENCES [dbo].[Org_BusinessUnits] ([Id]),
        CONSTRAINT [UQ_Org_Units_LegalEntity_Code] UNIQUE NONCLUSTERED ([LegalEntityId] ASC, [Code] ASC)
    );

    CREATE NONCLUSTERED INDEX [IX_Org_Units_LegalEntityId] ON [dbo].[Org_Units] ([LegalEntityId] ASC);
    CREATE NONCLUSTERED INDEX [IX_Org_Units_ParentOrgUnitId] ON [dbo].[Org_Units] ([ParentOrgUnitId] ASC);
    CREATE NONCLUSTERED INDEX [IX_Org_Units_Status] ON [dbo].[Org_Units] ([Status] ASC);
END;
GO

-- 2. Bảng Org_UnitHierarchyHistory (Lưu vết lịch sử thay đổi cơ cấu / chuyển đơn vị cha)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE [name] = 'Org_UnitHierarchyHistory' AND [schema_id] = SCHEMA_ID('dbo'))
BEGIN
    CREATE TABLE [dbo].[Org_UnitHierarchyHistory] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Org_UnitHistory_Id DEFAULT NEWSEQUENTIALID(),
        [OrgUnitId] UNIQUEIDENTIFIER NOT NULL,
        [ParentOrgUnitId] UNIQUEIDENTIFIER NULL,
        [EffectiveFrom] DATE NOT NULL,
        [EffectiveTo] DATE NULL,
        [ChangeReason] NVARCHAR(500) NULL,
        [ActorUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Org_UnitHistory_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Org_UnitHierarchyHistory] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Org_UnitHistory_OrgUnit] FOREIGN KEY ([OrgUnitId]) REFERENCES [dbo].[Org_Units] ([Id]),
        CONSTRAINT [FK_Org_UnitHistory_Parent] FOREIGN KEY ([ParentOrgUnitId]) REFERENCES [dbo].[Org_Units] ([Id]),
        CONSTRAINT [FK_Org_UnitHistory_Actor] FOREIGN KEY ([ActorUserId]) REFERENCES [dbo].[Identity_Users] ([Id])
    );

    CREATE NONCLUSTERED INDEX [IX_Org_UnitHistory_OrgUnitId] ON [dbo].[Org_UnitHierarchyHistory] ([OrgUnitId] ASC, [EffectiveFrom] ASC);
END;
GO

-- 3. Nâng cấp Hrm_WorkAssignments: Thêm OrgUnitId
IF NOT EXISTS (
    SELECT 1 FROM sys.columns 
    WHERE [object_id] = OBJECT_ID(N'[dbo].[Hrm_WorkAssignments]') 
      AND [name] = 'OrgUnitId'
)
BEGIN
    ALTER TABLE [dbo].[Hrm_WorkAssignments]
    ADD [OrgUnitId] UNIQUEIDENTIFIER NULL;

    ALTER TABLE [dbo].[Hrm_WorkAssignments]
    ADD CONSTRAINT [FK_Hrm_WorkAssignments_OrgUnit] FOREIGN KEY ([OrgUnitId]) REFERENCES [dbo].[Org_Units] ([Id]);

    CREATE NONCLUSTERED INDEX [IX_Hrm_WorkAssignments_OrgUnitId] ON [dbo].[Hrm_WorkAssignments] ([OrgUnitId] ASC);
END;
GO

-- 4. Đăng ký quyền Direct GBAC v4.2 cho Org Units
IF NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Permissions] WHERE [Code] = 'org.unit.view')
BEGIN
    DECLARE @PermViewId UNIQUEIDENTIFIER = NEWID();
    DECLARE @PermManageId UNIQUEIDENTIFIER = NEWID();

    INSERT INTO [dbo].[Identity_Permissions] ([Id], [Code], [Name], [Module], [Description], [CreatedAtUtc])
    VALUES 
        (@PermViewId, 'org.unit.view', N'Xem sơ đồ tổ chức', 'Organization', N'Xem sơ đồ tổ chức & danh mục đơn vị', SYSUTCDATETIME()),
        (@PermManageId, 'org.unit.manage', N'Quản trị cơ cấu tổ chức', 'Organization', N'Quản trị cơ cấu cây tổ chức (Thêm/Sửa/Chuyển đơn vị)', SYSUTCDATETIME());

    -- Gán quyền cho SYS_ADMIN
    DECLARE @SysAdminGroupId UNIQUEIDENTIFIER = '11111111-1111-1111-1111-111111111111';
    IF EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroups] WHERE [Id] = @SysAdminGroupId)
    BEGIN
        INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
        VALUES 
            (@SysAdminGroupId, @PermViewId, SYSUTCDATETIME()),
            (@SysAdminGroupId, @PermManageId, SYSUTCDATETIME());
    END
END;
GO

-- 5. Seed dữ liệu Org Units mẫu chuẩn cho Pháp nhân đầu tiên (SHD)
DECLARE @LegalEntityId UNIQUEIDENTIFIER;
SELECT TOP 1 @LegalEntityId = [Id] FROM [dbo].[Org_LegalEntities] ORDER BY [CreatedAtUtc] ASC;

IF @LegalEntityId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM [dbo].[Org_Units] WHERE [LegalEntityId] = @LegalEntityId)
BEGIN
    -- 5.1 Khối Tuyển Sinh & Kinh Doanh (Division)
    DECLARE @DivSalesId UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@DivSalesId, @LegalEntityId, NULL, 'DIV-SALES', N'Khối Kinh Doanh & Tuyển Sinh', N'K.Tuyển Sinh', 'Division', N'Quản trị toàn bộ hoạt động tư vấn tuyển sinh và thị trường du học', 10, 'Active', '2026-01-01');

    -- 5.1.1 Phòng Tuyển Sinh & Tư Vấn Du Học (Department)
    DECLARE @DeptSalesId UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@DeptSalesId, @LegalEntityId, @DivSalesId, 'DEPT-SALES', N'Phòng Tuyển Sinh & Tư Vấn Du Học', N'P.Tuyển Sinh', 'Department', N'Tiếp nhận, tư vấn tuyển sinh và chăm sóc khách hàng', 11, 'Active', '2026-01-01');

    -- 5.1.1.1 Bộ Phận Du Học Hàn Quốc (Section)
    DECLARE @SecKorId UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@SecKorId, @LegalEntityId, @DeptSalesId, 'SEC-KOR', N'Bộ Phận Du Học Hàn Quốc', N'BP.Hàn Quốc', 'Section', N'Chuyên trách tư vấn du học Hàn Quốc các hệ D4-1, D2-1, D2-2', 12, 'Active', '2026-01-01');

    -- 5.1.1.1.1 Team Sales Hà Nội 1 (Team)
    DECLARE @TeamSales1Id UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@TeamSales1Id, @LegalEntityId, @SecKorId, 'TEAM-SALES-HN1', N'Đội Tư Vấn Hà Nội 1', N'Team HN1', 'Team', N'Đội tuyển sinh phụ trách thị trường miền Bắc', 13, 'Active', '2026-01-01');

    -- 5.1.1.1.2 Team Sales Hà Nội 2 (Team)
    DECLARE @TeamSales2Id UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@TeamSales2Id, @LegalEntityId, @SecKorId, 'TEAM-SALES-HN2', N'Đội Tư Vấn Hà Nội 2', N'Team HN2', 'Team', N'Đội tuyển sinh phụ trách thị trường miền Trung', 14, 'Active', '2026-01-01');

    -- 5.1.1.2 Bộ Phận Du Học Nhật Bản (Section)
    DECLARE @SecJpnId UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@SecJpnId, @LegalEntityId, @DeptSalesId, 'SEC-JPN', N'Bộ Phận Du Học Nhật Bản', N'BP.Nhật Bản', 'Section', N'Chuyên trách tư vấn du học và học bổng Nhật Bản', 15, 'Active', '2026-01-01');

    -- 5.1.2 Phòng Marketing & Phát Triển Kênh (Department)
    DECLARE @DeptMktId UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@DeptMktId, @LegalEntityId, @DivSalesId, 'DEPT-MKT', N'Phòng Marketing & Phát Triển Kênh', N'P.Marketing', 'Department', N'Truyền thông số, thu hút Lead và liên kết trường THPT/Đại học', 16, 'Active', '2026-01-01');

    -- 5.2 Khối Đào Tạo Ngôn Ngữ (Division)
    DECLARE @DivAcadId UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@DivAcadId, @LegalEntityId, NULL, 'DIV-ACAD', N'Khối Đào Tạo Ngôn Ngữ', N'K.Đào Tạo', 'Division', N'Quản trị chương trình học, giảng viên và khảo thí tiếng Hàn/Nhật', 20, 'Active', '2026-01-01');

    -- 5.2.1 Phòng Đào Tạo Tiếng Hàn (Department)
    DECLARE @DeptKorId UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@DeptKorId, @LegalEntityId, @DivAcadId, 'DEPT-KOR', N'Phòng Đào Tạo Tiếng Hàn', N'P.Tiếng Hàn', 'Department', N'Đào tạo tiếng Hàn từ Topik 1 đến Topik 4 cho học viên du học', 21, 'Active', '2026-01-01');

    -- 5.2.2 Phòng Quản Lý & Phát Triển Giáo Viên (Department)
    DECLARE @DeptTeacherId UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@DeptTeacherId, @LegalEntityId, @DivAcadId, 'DEPT-TEACHER', N'Phòng Quản Lý & Phát Triển Giáo Viên', N'P.Giáo Viên', 'Department', N'Tuyển dụng, bồi dưỡng sư phạm và phân công giáo viên', 22, 'Active', '2026-01-01');

    -- 5.3 Khối Vận Hành & Học Vụ (Division)
    DECLARE @DivOpsId UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@DivOpsId, @LegalEntityId, NULL, 'DIV-OPS', N'Khối Vận Hành & Học Vụ', N'K.Vận Hành', 'Division', N'Quản trị hồ sơ, xin thư mời trường, visa và công tác xuất cảnh', 30, 'Active', '2026-01-01');

    -- 5.3.1 Phòng Xử Lý Hồ Sơ & Visa (Department)
    DECLARE @DeptVisaId UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@DeptVisaId, @LegalEntityId, @DivOpsId, 'DEPT-VISA', N'Phòng Xử Lý Hồ Sơ & Visa', N'P.Hồ Sơ', 'Department', N'Dịch thuật, công chứng, thẩm định hồ sơ và nộp visa Đại sứ quán', 31, 'Active', '2026-01-01');

    -- 5.4 Ban Giám Đốc & Khối Tham Mưu (Division)
    DECLARE @DivBodId UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@DivBodId, @LegalEntityId, NULL, 'DIV-BOD', N'Ban Giám Đốc & Khối Tham Mưu', N'K.Ban Giám Đốc', 'Division', N'Hội đồng quản trị, Ban Tổng Giám Đốc và các phòng chức năng hội sở', 40, 'Active', '2026-01-01');

    -- 5.4.1 Ban Giám Đốc (Department)
    DECLARE @DeptBodId UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@DeptBodId, @LegalEntityId, @DivBodId, 'DEPT-BOD', N'Ban Giám Đốc', N'Ban Giám Đốc', 'Department', N'Điều hành chiến lược toàn tập đoàn', 41, 'Active', '2026-01-01');

    -- 5.4.2 Phòng Hành Chính & Nhân Sự (Department)
    DECLARE @DeptHrId UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@DeptHrId, @LegalEntityId, @DivBodId, 'DEPT-HR', N'Phòng Hành Chính & Nhân Sự', N'P.Nhân Sự', 'Department', N'Quản trị nhân lực, tiền lương, chế độ chính sách và tài sản', 42, 'Active', '2026-01-01');

    -- 5.4.3 Phòng Tài Chính & Kế Toán (Department)
    DECLARE @DeptFinId UNIQUEIDENTIFIER = NEWID();
    INSERT INTO [dbo].[Org_Units] ([Id], [LegalEntityId], [ParentOrgUnitId], [Code], [Name], [ShortName], [OrgUnitType], [Description], [SortOrder], [Status], [EffectiveFrom])
    VALUES (@DeptFinId, @LegalEntityId, @DivBodId, 'DEPT-FIN', N'Phòng Tài Chính & Kế Toán', N'P.Kế Toán', 'Department', N'Kế toán doanh thu, công nợ học viên, thanh toán và báo cáo thuế', 43, 'Active', '2026-01-01');

    -- 5.5 Ghi nhận lịch sử Hierarchy ban đầu
    INSERT INTO [dbo].[Org_UnitHierarchyHistory] ([OrgUnitId], [ParentOrgUnitId], [EffectiveFrom], [ChangeReason])
    SELECT [Id], [ParentOrgUnitId], [EffectiveFrom], N'Khởi tạo cơ cấu tổ chức chuẩn SHD ban đầu'
    FROM [dbo].[Org_Units]
    WHERE [LegalEntityId] = @LegalEntityId;

    -- 5.6 Backfill tự động cho Hrm_WorkAssignments hiện có
    UPDATE wa
    SET wa.[OrgUnitId] = @DeptSalesId
    FROM [dbo].[Hrm_WorkAssignments] wa
    WHERE wa.[OrgUnitId] IS NULL AND (wa.[DepartmentName] LIKE N'%Tuyển Sinh%' OR wa.[DepartmentName] LIKE N'%Kinh Doanh%');

    UPDATE wa
    SET wa.[OrgUnitId] = @DeptVisaId
    FROM [dbo].[Hrm_WorkAssignments] wa
    WHERE wa.[OrgUnitId] IS NULL AND (wa.[DepartmentName] LIKE N'%Hồ Sơ%' OR wa.[DepartmentName] LIKE N'%Visa%');

    UPDATE wa
    SET wa.[OrgUnitId] = @DeptKorId
    FROM [dbo].[Hrm_WorkAssignments] wa
    WHERE wa.[OrgUnitId] IS NULL AND (wa.[DepartmentName] LIKE N'%Đào Tạo%' OR wa.[DepartmentName] LIKE N'%Ngôn Ngữ%');

    UPDATE wa
    SET wa.[OrgUnitId] = @DeptBodId
    FROM [dbo].[Hrm_WorkAssignments] wa
    WHERE wa.[OrgUnitId] IS NULL AND (wa.[DepartmentName] LIKE N'%Giám Đốc%');
END;
GO

-- 6. Stored Procedures: Truy vấn Cây Sơ đồ Tổ chức (Org Chart Tree)
CREATE OR ALTER PROCEDURE [dbo].[sp_Org_Unit_GetTreeByLegalEntity]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0
AS
BEGIN
    SET NOCOUNT ON;

    WITH OrgTree AS (
        -- Anchor: Root units (ParentOrgUnitId IS NULL)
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

        -- Recursive member: Children units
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

-- 7. Stored Procedure: Lookup Org Units cho Dropdown
CREATE OR ALTER PROCEDURE [dbo].[sp_Org_Unit_GetLookup]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @OnlyActive BIT = 1
AS
BEGIN
    SET NOCOUNT ON;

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
        u.[Status],
        u.[SortOrder]
    FROM [dbo].[Org_Units] u
    INNER JOIN [dbo].[Org_LegalEntities] le ON u.[LegalEntityId] = le.[Id]
    LEFT JOIN [dbo].[Org_Units] pu ON u.[ParentOrgUnitId] = pu.[Id]
    WHERE (@LegalEntityId IS NULL OR u.[LegalEntityId] = @LegalEntityId)
      AND (@OnlyActive = 0 OR u.[Status] = 'Active')
    ORDER BY le.[Name] ASC, u.[SortOrder] ASC, u.[Name] ASC;
END;
GO

-- 8. Stored Procedure: Chi tiết Org Unit kèm lịch sử
CREATE OR ALTER PROCEDURE [dbo].[sp_Org_Unit_GetById]
    @Id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    -- Result set 1: Unit detail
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

    -- Result set 2: Hierarchy history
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
