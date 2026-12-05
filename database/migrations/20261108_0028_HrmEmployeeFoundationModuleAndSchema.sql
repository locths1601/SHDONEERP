-- =========================================================================
-- Migration: 20261108_0028_HrmEmployeeFoundationModuleAndSchema.sql
-- Description: Khởi tạo phân hệ HRM Foundation (Hồ sơ Nhân sự)
--   - US-HRM-01: Đăng ký System_Modules ('HRM') & System_ModuleDependencies
--   - US-HRM-02: Đăng ký Permissions ('hrm.employee.*') & gán cho ADMINISTRATORS
--   - US-HRM-03: Đăng ký System_Features ('hrm.employees.directory')
--   - US-HRM-04: Tạo bảng Hrm_Employees (Hồ sơ nhân viên liên kết Party360, Org, Identity)
--   - US-HRM-05: Seed dữ liệu mẫu ban đầu (liên kết admin và nhân sự chuyên môn)
--   - US-HRM-06: Stored Procedures (GetPagedList, GetById, Lookup)
-- Idempotent: An toàn khi thực thi lại nhiều lần
-- =========================================================================

PRINT '--- Migration 20261108_0028: HRM Employee Foundation Module & Schema ---';
GO

-- 1. ĐĂNG KÝ PHÂN HỆ VÀO SYSTEM_MODULES
DECLARE @Modules TABLE (
    [Id] UNIQUEIDENTIFIER,
    [Code] NVARCHAR(50),
    [Name] NVARCHAR(150),
    [Description] NVARCHAR(500),
    [Version] NVARCHAR(30),
    [OrderIndex] INT,
    [Icon] NVARCHAR(100),
    [Status] NVARCHAR(30),
    [ParentCode] NVARCHAR(50) NULL
);

INSERT INTO @Modules ([Id], [Code], [Name], [Description], [Version], [OrderIndex], [Icon], [Status], [ParentCode]) VALUES
('E1000000-0000-0000-0000-000000000010', 'HRM', N'Quản Trị Hồ Sơ Nhân Sự (HRM Foundation)', N'Quản lý hồ sơ cán bộ nhân viên, chức danh, phân công chi nhánh/phòng ban, và vai trò kinh doanh (Sales)/xử lý hồ sơ/giảng dạy', '1.0.0', 55, 'UserCheck', 'Active', NULL);

MERGE [dbo].[System_Modules] AS target
USING @Modules AS src
ON (target.[Code] = src.[Code])
WHEN MATCHED THEN
    UPDATE SET 
        target.[Name] = src.[Name],
        target.[Description] = src.[Description],
        target.[Version] = src.[Version],
        target.[OrderIndex] = src.[OrderIndex],
        target.[Icon] = src.[Icon],
        target.[Status] = src.[Status]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Description], [Version], [OrderIndex], [Icon], [Status], [IsActive], [CreatedAtUtc])
    VALUES (src.[Id], src.[Code], src.[Name], src.[Description], src.[Version], src.[OrderIndex], src.[Icon], src.[Status], 1, SYSUTCDATETIME());
GO

-- 2. ĐĂNG KÝ QUAN HỆ PHỤ THUỘC MODULE (SYSTEM_MODULEDEPENDENCIES)
DECLARE @Deps TABLE (
    [ModuleCode] NVARCHAR(50),
    [DependsOnCode] NVARCHAR(50),
    [Type] NVARCHAR(50),
    [MinVersion] NVARCHAR(30)
);

INSERT INTO @Deps ([ModuleCode], [DependsOnCode], [Type], [MinVersion]) VALUES
('HRM', 'IDENTITY', 'Required', '1.0.0'),
('HRM', 'ORGANIZATION', 'Required', '1.0.0'),
('HRM', 'PARTY360', 'Required', '1.0.0');

MERGE [dbo].[System_ModuleDependencies] AS target
USING (
    SELECT d.[Type], d.[MinVersion], m1.[Id] AS [ModuleId], m2.[Id] AS [DependsOnModuleId]
    FROM @Deps d
    JOIN [dbo].[System_Modules] m1 ON m1.[Code] = d.[ModuleCode]
    JOIN [dbo].[System_Modules] m2 ON m2.[Code] = d.[DependsOnCode]
) AS src
ON (target.[ModuleId] = src.[ModuleId] AND target.[DependsOnModuleId] = src.[DependsOnModuleId])
WHEN MATCHED THEN
    UPDATE SET target.[DependencyType] = src.[Type], target.[MinVersion] = src.[MinVersion]
WHEN NOT MATCHED THEN
    INSERT ([ModuleId], [DependsOnModuleId], [DependencyType], [MinVersion], [CreatedAtUtc])
    VALUES (src.[ModuleId], src.[DependsOnModuleId], src.[Type], src.[MinVersion], SYSUTCDATETIME());
GO

-- 3. ĐĂNG KÝ PERMISSIONS CHO HRM VÀO IDENTITY_PERMISSIONS
DECLARE @Permissions TABLE (
    [Code] NVARCHAR(100),
    [Name] NVARCHAR(150),
    [Module] NVARCHAR(50),
    [Description] NVARCHAR(250)
);

INSERT INTO @Permissions ([Code], [Name], [Module], [Description]) VALUES
('hrm.employee.view', N'Xem danh sách & Hồ sơ nhân sự', 'HRM', N'Cho phép tra cứu và xem chi tiết hồ sơ cán bộ nhân viên theo Data Scope'),
('hrm.employee.create', N'Tạo mới Hồ sơ nhân sự', 'HRM', N'Cho phép tiếp nhận và tạo hồ sơ nhân viên/tư vấn viên mới'),
('hrm.employee.edit', N'Cập nhật Hồ sơ nhân sự', 'HRM', N'Cho phép chỉnh sửa thông tin chức danh, phòng ban, chi nhánh và trạng thái'),
('hrm.employee.delete', N'Xóa / Ngưng sử dụng Nhân sự', 'HRM', N'Cho phép dừng hoạt động hoặc xóa mềm hồ sơ nhân sự'),
('hrm.employee.export', N'Xuất dữ liệu Danh sách nhân sự', 'HRM', N'Cho phép xuất danh sách cán bộ nhân viên ra file Excel/CSV');

MERGE [dbo].[Identity_Permissions] AS target
USING @Permissions AS source
ON (target.[Code] = source.[Code])
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Module], [Description], [CreatedAtUtc])
    VALUES (NEWID(), source.[Code], source.[Name], source.[Module], source.[Description], SYSUTCDATETIME());
GO

-- 4. GÁN QUYỀN MỚI CHO NHÓM 'ADMINISTRATORS'
DECLARE @AdminGroupId UNIQUEIDENTIFIER = 'A0000000-0000-0000-0000-000000000001';
IF EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroups] WHERE [Id] = @AdminGroupId)
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Module] = 'HRM'
      AND NOT EXISTS (
          SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
          WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]
      );
END;
GO

-- 5. ĐĂNG KÝ CORE FEATURE VÀO SYSTEM_FEATURES
DECLARE @Features TABLE (
    [Id] UNIQUEIDENTIFIER,
    [ModuleCode] NVARCHAR(50),
    [Code] NVARCHAR(100),
    [Name] NVARCHAR(200),
    [Description] NVARCHAR(500),
    [FeatureType] NVARCHAR(50),
    [RoutePath] NVARCHAR(200),
    [ApiEndpoint] NVARCHAR(250),
    [ComponentKey] NVARCHAR(100),
    [Icon] NVARCHAR(100),
    [OrderIndex] INT,
    [SupportedActions] NVARCHAR(500),
    [Status] NVARCHAR(30),
    [OwnerTeam] NVARCHAR(100),
    [DataClassification] NVARCHAR(30)
);

INSERT INTO @Features ([Id], [ModuleCode], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey], [Icon], [OrderIndex], [SupportedActions], [Status], [OwnerTeam], [DataClassification]) VALUES
('E1000000-0000-0000-0000-000000000101', 'HRM', 'hrm.employees.directory', N'Danh bạ & Quản trị Hồ sơ Nhân sự', N'Quản lý danh bạ nhân sự, vị trí công tác, chi nhánh, hồ sơ tư vấn viên (Salesman) và phân bổ lead', 'Screen', '/hrm/employees', '/api/v1/hrm/employees', 'EmployeesPage', 'Users', 10, '["view", "create", "edit", "delete", "export"]', 'Active', 'HR / Corporate Team', 'Confidential');

MERGE [dbo].[System_Features] AS target
USING (
    SELECT f.*, m.[Id] AS [ResolvedModuleId]
    FROM @Features f
    JOIN [dbo].[System_Modules] m ON m.[Code] = f.[ModuleCode]
) AS src
ON (target.[Code] = src.[Code])
WHEN MATCHED THEN
    UPDATE SET
        target.[Name] = src.[Name],
        target.[Description] = src.[Description],
        target.[FeatureType] = src.[FeatureType],
        target.[RoutePath] = src.[RoutePath],
        target.[ApiEndpoint] = src.[ApiEndpoint],
        target.[ComponentKey] = src.[ComponentKey],
        target.[Icon] = src.[Icon],
        target.[OrderIndex] = src.[OrderIndex],
        target.[SupportedActions] = src.[SupportedActions],
        target.[Status] = src.[Status],
        target.[OwnerTeam] = src.[OwnerTeam],
        target.[DataClassification] = src.[DataClassification],
        target.[ModuleId] = src.[ResolvedModuleId]
WHEN NOT MATCHED THEN
    INSERT ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey], [Icon], [OrderIndex], [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
    VALUES (
        src.[Id],
        src.[ResolvedModuleId],
        src.[Code],
        src.[Name],
        src.[Description],
        src.[FeatureType],
        src.[RoutePath],
        src.[ApiEndpoint],
        src.[ComponentKey],
        src.[Icon],
        src.[OrderIndex],
        src.[SupportedActions],
        src.[Status],
        src.[OwnerTeam],
        src.[DataClassification],
        1,
        SYSUTCDATETIME()
    );
GO

-- 6. TẠO BẢNG HRM_EMPLOYEES
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Hrm_Employees')
BEGIN
    CREATE TABLE [dbo].[Hrm_Employees] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_Employees_Id DEFAULT NEWSEQUENTIALID(),
        [EmployeeCode] NVARCHAR(50) NOT NULL,
        [PartyId] UNIQUEIDENTIFIER NOT NULL,
        [UserId] UNIQUEIDENTIFIER NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [BusinessUnitId] UNIQUEIDENTIFIER NULL,
        [BranchId] UNIQUEIDENTIFIER NULL,
        [Department] NVARCHAR(100) NOT NULL,
        [JobTitle] NVARCHAR(100) NOT NULL,
        [EmployeeRoleType] NVARCHAR(50) NOT NULL CONSTRAINT DF_Hrm_Employees_RoleType DEFAULT 'Salesman',
        [EmploymentType] NVARCHAR(50) NOT NULL CONSTRAINT DF_Hrm_Employees_EmploymentType DEFAULT 'FullTime',
        [DirectManagerEmployeeId] UNIQUEIDENTIFIER NULL,
        [JoinedDate] DATE NULL,
        [Status] NVARCHAR(30) NOT NULL CONSTRAINT DF_Hrm_Employees_Status DEFAULT 'Active',
        [IsSalesman] BIT NOT NULL CONSTRAINT DF_Hrm_Employees_IsSalesman DEFAULT 0,
        [MaxActiveLeads] INT NOT NULL CONSTRAINT DF_Hrm_Employees_MaxActiveLeads DEFAULT 50,
        [IsAutoLeadAssigned] BIT NOT NULL CONSTRAINT DF_Hrm_Employees_IsAutoLead DEFAULT 1,
        [Notes] NVARCHAR(1000) NULL,
        [IsDeleted] BIT NOT NULL CONSTRAINT DF_Hrm_Employees_IsDeleted DEFAULT 0,
        [DeletedAtUtc] DATETIME2(7) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_Employees_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_Employees] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Hrm_Employees_Party] FOREIGN KEY ([PartyId]) REFERENCES [dbo].[Party_Parties] ([Id]),
        CONSTRAINT [FK_Hrm_Employees_User] FOREIGN KEY ([UserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [FK_Hrm_Employees_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Hrm_Employees_BusinessUnit] FOREIGN KEY ([BusinessUnitId]) REFERENCES [dbo].[Org_BusinessUnits] ([Id]),
        CONSTRAINT [FK_Hrm_Employees_Branch] FOREIGN KEY ([BranchId]) REFERENCES [dbo].[Org_Branches] ([Id]),
        CONSTRAINT [FK_Hrm_Employees_DirectManager] FOREIGN KEY ([DirectManagerEmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id])
    );

    CREATE UNIQUE NONCLUSTERED INDEX [UQ_Hrm_Employees_EmployeeCode] ON [dbo].[Hrm_Employees] ([EmployeeCode]) WHERE [IsDeleted] = 0;
    CREATE NONCLUSTERED INDEX [IX_Hrm_Employees_PartyId] ON [dbo].[Hrm_Employees] ([PartyId]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_Employees_UserId] ON [dbo].[Hrm_Employees] ([UserId]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_Employees_LegalEntityId] ON [dbo].[Hrm_Employees] ([LegalEntityId]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_Employees_BranchId] ON [dbo].[Hrm_Employees] ([BranchId]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_Employees_Status] ON [dbo].[Hrm_Employees] ([Status]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_Employees_IsSalesman] ON [dbo].[Hrm_Employees] ([IsSalesman]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_Employees_RoleType] ON [dbo].[Hrm_Employees] ([EmployeeRoleType]);
END;
GO

-- 7. SEED DỮ LIỆU BAN ĐẦU CHO HRM_EMPLOYEES (Nếu có legal entity và admin)
DECLARE @AdminUserId UNIQUEIDENTIFIER = (SELECT TOP 1 [Id] FROM [dbo].[Identity_Users] WHERE [Username] = 'admin');
DECLARE @DefaultLegalEntityId UNIQUEIDENTIFIER = (SELECT TOP 1 [Id] FROM [dbo].[Org_LegalEntities] WHERE [IsDeleted] = 0 ORDER BY [CreatedAtUtc] ASC);
DECLARE @DefaultBranchId UNIQUEIDENTIFIER = (SELECT TOP 1 [Id] FROM [dbo].[Org_Branches] WHERE [IsDeleted] = 0 ORDER BY [CreatedAtUtc] ASC);

IF @DefaultLegalEntityId IS NOT NULL
BEGIN
    -- 0. Quản trị viên (nếu có tài khoản admin)
    IF @AdminUserId IS NOT NULL
    BEGIN
        DECLARE @AdminPartyId UNIQUEIDENTIFIER = (SELECT TOP 1 [Id] FROM [dbo].[Party_Parties] WHERE [Code] = 'EMP-ADMIN-001');
        IF @AdminPartyId IS NULL
        BEGIN
            SET @AdminPartyId = NEWID();
            INSERT INTO [dbo].[Party_Parties] ([Id], [PartyType], [Code], [Status], [IsDeleted], [CreatedAtUtc])
            VALUES (@AdminPartyId, 'Person', 'EMP-ADMIN-001', 'Active', 0, SYSUTCDATETIME());

            INSERT INTO [dbo].[Party_Persons] ([PartyId], [FirstName], [LastName], [DateOfBirth], [Gender], [Nationality])
            VALUES (@AdminPartyId, N'Quản trị', N'Hệ thống', '1990-01-01', 'Male', 'Vietnamese');

            INSERT INTO [dbo].[Party_PartyRoles] ([PartyId], [RoleType], [LegalEntityId], [IsActive], [CreatedAtUtc])
            VALUES (@AdminPartyId, 'Employee', @DefaultLegalEntityId, 1, SYSUTCDATETIME());

            INSERT INTO [dbo].[Party_PartyContactMethods] ([PartyId], [ContactType], [Value], [IsPrimary], [CreatedAtUtc])
            VALUES (@AdminPartyId, 'Email', 'admin@shd.edu.vn', 1, SYSUTCDATETIME()),
                   (@AdminPartyId, 'Phone', '0901234567', 1, SYSUTCDATETIME());
        END;

        IF NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_Employees] WHERE [UserId] = @AdminUserId)
        BEGIN
            INSERT INTO [dbo].[Hrm_Employees] (
                [EmployeeCode], [PartyId], [UserId], [LegalEntityId], [BranchId],
                [Department], [JobTitle], [EmployeeRoleType], [EmploymentType],
                [JoinedDate], [Status], [IsSalesman], [MaxActiveLeads], [IsAutoLeadAssigned], [Notes]
            ) VALUES (
                'SHD-EMP-001', @AdminPartyId, @AdminUserId, @DefaultLegalEntityId, @DefaultBranchId,
                N'Ban Giám Đốc', N'Quản Trị Hệ Thống & Vận Hành', 'Manager', 'FullTime',
                '2024-01-01', 'Active', 1, 50, 1, N'Tài khoản quản trị viên kiêm điều hành'
            );
        END;
    END;

    -- Seed thêm một số nhân sự mẫu chuyên môn đại diện cho: Salesman, Processing Officer, Giáo viên
    -- 1. Salesman: Nguyễn Văn Tuấn (NTV Tuyển sinh)
    DECLARE @SalesPartyId UNIQUEIDENTIFIER = (SELECT TOP 1 [Id] FROM [dbo].[Party_Parties] WHERE [Code] = 'EMP-SALES-001');
    IF @SalesPartyId IS NULL
    BEGIN
        SET @SalesPartyId = NEWID();
        INSERT INTO [dbo].[Party_Parties] ([Id], [PartyType], [Code], [Status], [IsDeleted], [CreatedAtUtc])
        VALUES (@SalesPartyId, 'Person', 'EMP-SALES-001', 'Active', 0, SYSUTCDATETIME());

        INSERT INTO [dbo].[Party_Persons] ([PartyId], [FirstName], [LastName], [DateOfBirth], [Gender], [Nationality])
        VALUES (@SalesPartyId, N'Văn Tuấn', N'Nguyễn', '1995-05-15', 'Male', 'Vietnamese');

        INSERT INTO [dbo].[Party_PartyRoles] ([PartyId], [RoleType], [LegalEntityId], [IsActive], [CreatedAtUtc])
        VALUES (@SalesPartyId, 'Employee', @DefaultLegalEntityId, 1, SYSUTCDATETIME()),
               (@SalesPartyId, 'Salesperson', @DefaultLegalEntityId, 1, SYSUTCDATETIME());

        INSERT INTO [dbo].[Party_PartyContactMethods] ([PartyId], [ContactType], [Value], [IsPrimary], [CreatedAtUtc])
        VALUES (@SalesPartyId, 'Email', 'tuan.nguyen@shd.edu.vn', 1, SYSUTCDATETIME()),
               (@SalesPartyId, 'Phone', '0912345678', 1, SYSUTCDATETIME());

        INSERT INTO [dbo].[Hrm_Employees] (
            [EmployeeCode], [PartyId], [UserId], [LegalEntityId], [BranchId],
            [Department], [JobTitle], [EmployeeRoleType], [EmploymentType],
            [JoinedDate], [Status], [IsSalesman], [MaxActiveLeads], [IsAutoLeadAssigned], [Notes]
        ) VALUES (
            'SHD-SALES-001', @SalesPartyId, NULL, @DefaultLegalEntityId, @DefaultBranchId,
            N'Phòng Tuyển Sinh & Tư Vấn Du Học', N'Chuyên viên Tư vấn Tuyển sinh (Sales Counselor)', 'Salesman', 'FullTime',
            '2024-03-01', 'Active', 1, 50, 1, N'Tư vấn viên du học Hàn Quốc - Cơ sở chính'
        );
    END;

    -- 2. Processing Officer: Trần Thị Mai (Cán bộ Xử lý hồ sơ)
    DECLARE @ProcPartyId UNIQUEIDENTIFIER = (SELECT TOP 1 [Id] FROM [dbo].[Party_Parties] WHERE [Code] = 'EMP-PROC-001');
    IF @ProcPartyId IS NULL
    BEGIN
        SET @ProcPartyId = NEWID();
        INSERT INTO [dbo].[Party_Parties] ([Id], [PartyType], [Code], [Status], [IsDeleted], [CreatedAtUtc])
        VALUES (@ProcPartyId, 'Person', 'EMP-PROC-001', 'Active', 0, SYSUTCDATETIME());

        INSERT INTO [dbo].[Party_Persons] ([PartyId], [FirstName], [LastName], [DateOfBirth], [Gender], [Nationality])
        VALUES (@ProcPartyId, N'Thị Mai', N'Trần', '1993-08-20', 'Female', 'Vietnamese');

        INSERT INTO [dbo].[Party_PartyRoles] ([PartyId], [RoleType], [LegalEntityId], [IsActive], [CreatedAtUtc])
        VALUES (@ProcPartyId, 'Employee', @DefaultLegalEntityId, 1, SYSUTCDATETIME());

        INSERT INTO [dbo].[Party_PartyContactMethods] ([PartyId], [ContactType], [Value], [IsPrimary], [CreatedAtUtc])
        VALUES (@ProcPartyId, 'Email', 'mai.tran@shd.edu.vn', 1, SYSUTCDATETIME()),
               (@ProcPartyId, 'Phone', '0987654321', 1, SYSUTCDATETIME());

        INSERT INTO [dbo].[Hrm_Employees] (
            [EmployeeCode], [PartyId], [UserId], [LegalEntityId], [BranchId],
            [Department], [JobTitle], [EmployeeRoleType], [EmploymentType],
            [JoinedDate], [Status], [IsSalesman], [MaxActiveLeads], [IsAutoLeadAssigned], [Notes]
        ) VALUES (
            'SHD-PROC-001', @ProcPartyId, NULL, @DefaultLegalEntityId, @DefaultBranchId,
            N'Phòng Xử Lý Hồ Sơ & Visa', N'Cán bộ Xử lý Hồ sơ (Dossier Processing Officer)', 'ProcessingOfficer', 'FullTime',
            '2024-02-15', 'Active', 0, 0, 0, N'Chuyên trách nộp trường và đại sứ quán Hàn Quốc'
        );
    END;

    -- 3. Teacher: Kim Min-soo (Giáo viên Tiếng Hàn)
    DECLARE @TeacherPartyId UNIQUEIDENTIFIER = (SELECT TOP 1 [Id] FROM [dbo].[Party_Parties] WHERE [Code] = 'EMP-TEACH-001');
    IF @TeacherPartyId IS NULL
    BEGIN
        SET @TeacherPartyId = NEWID();
        INSERT INTO [dbo].[Party_Parties] ([Id], [PartyType], [Code], [Status], [IsDeleted], [CreatedAtUtc])
        VALUES (@TeacherPartyId, 'Person', 'EMP-TEACH-001', 'Active', 0, SYSUTCDATETIME());

        INSERT INTO [dbo].[Party_Persons] ([PartyId], [FirstName], [LastName], [DateOfBirth], [Gender], [Nationality])
        VALUES (@TeacherPartyId, N'Min-soo', N'Kim', '1988-12-05', 'Male', 'Korean');

        INSERT INTO [dbo].[Party_PartyRoles] ([PartyId], [RoleType], [LegalEntityId], [IsActive], [CreatedAtUtc])
        VALUES (@TeacherPartyId, 'Employee', @DefaultLegalEntityId, 1, SYSUTCDATETIME());

        INSERT INTO [dbo].[Party_PartyContactMethods] ([PartyId], [ContactType], [Value], [IsPrimary], [CreatedAtUtc])
        VALUES (@TeacherPartyId, 'Email', 'minsoo.kim@shd.edu.vn', 1, SYSUTCDATETIME()),
               (@TeacherPartyId, 'Phone', '0933445566', 1, SYSUTCDATETIME());

        INSERT INTO [dbo].[Hrm_Employees] (
            [EmployeeCode], [PartyId], [UserId], [LegalEntityId], [BranchId],
            [Department], [JobTitle], [EmployeeRoleType], [EmploymentType],
            [JoinedDate], [Status], [IsSalesman], [MaxActiveLeads], [IsAutoLeadAssigned], [Notes]
        ) VALUES (
            'SHD-TEACH-001', @TeacherPartyId, NULL, @DefaultLegalEntityId, @DefaultBranchId,
            N'Khối Đào Tạo Ngôn Ngữ', N'Giáo viên Tiếng Hàn Bản ngữ (Instructor)', 'Teacher', 'FullTime',
            '2024-01-10', 'Active', 0, 0, 0, N'Giảng viên Topik & Phỏng vấn visa Hàn Quốc'
        );
    END;
END;
GO

-- =========================================================================
-- PHẦN II: STORED PROCEDURES
-- =========================================================================

-- 1. STORED PROCEDURE: sp_Hrm_Employee_GetPagedList
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @Department NVARCHAR(100) = NULL,
    @EmployeeRoleType NVARCHAR(50) = NULL,
    @Status NVARCHAR(30) = NULL,
    @IsSalesman BIT = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @SortBy NVARCHAR(50) = 'CreatedAtUtc',
    @SortOrder NVARCHAR(10) = 'DESC',
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');

    -- Whitelist SortBy
    DECLARE @OrderBy NVARCHAR(100) = CASE 
        WHEN @SortBy = 'EmployeeCode' THEN 'e.[EmployeeCode]'
        WHEN @SortBy = 'FullName' THEN 'p.[LastName]'
        WHEN @SortBy = 'Department' THEN 'e.[Department]'
        WHEN @SortBy = 'JobTitle' THEN 'e.[JobTitle]'
        WHEN @SortBy = 'Status' THEN 'e.[Status]'
        WHEN @SortBy = 'JoinedDate' THEN 'e.[JoinedDate]'
        ELSE 'e.[CreatedAtUtc]'
    END;

    -- Tính tổng số bản ghi vào Output Parameter
    SELECT @TotalCount = COUNT(1)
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
          @SearchTerm IS NULL OR
          e.[EmployeeCode] LIKE N'%' + @SearchTerm + N'%' OR
          p.[FirstName] LIKE N'%' + @SearchTerm + N'%' OR
          p.[LastName] LIKE N'%' + @SearchTerm + N'%' OR
          CONCAT(p.[LastName], ' ', p.[FirstName]) LIKE N'%' + @SearchTerm + N'%' OR
          e.[JobTitle] LIKE N'%' + @SearchTerm + N'%' OR
          e.[Department] LIKE N'%' + @SearchTerm + N'%'
      );

    -- Result Set 1: Data List
    ;WITH FilteredEmployees AS (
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
            e.[JobTitle],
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
            -- Lấy email và phone chính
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
    )
    SELECT *
    FROM FilteredEmployees
    ORDER BY 
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'EmployeeCode' THEN [EmployeeCode] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'EmployeeCode' THEN [EmployeeCode] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'FullName' THEN [FullName] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'FullName' THEN [FullName] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'Department' THEN [Department] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'Department' THEN [Department] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'JobTitle' THEN [JobTitle] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'JobTitle' THEN [JobTitle] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'Status' THEN [Status] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'Status' THEN [Status] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'JoinedDate' THEN [JoinedDate] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'JoinedDate' THEN [JoinedDate] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND (@SortBy IS NULL OR @SortBy = 'CreatedAtUtc') THEN [CreatedAtUtc] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND (@SortBy IS NULL OR @SortBy = 'CreatedAtUtc') THEN [CreatedAtUtc] END DESC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- 2. STORED PROCEDURE: sp_Hrm_Employee_GetById
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_GetById]
    @Id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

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
        e.[JobTitle],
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
    WHERE e.[Id] = @Id AND e.[IsDeleted] = 0;
END;
GO

-- 3. STORED PROCEDURE: sp_Hrm_Employee_Lookup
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
      AND (@OnlyActive = 0 OR e.[Status] = 'Active')
      AND (@IsSalesman IS NULL OR e.[IsSalesman] = @IsSalesman)
      AND (@RoleType IS NULL OR e.[EmployeeRoleType] = @RoleType)
      AND (@BranchId IS NULL OR e.[BranchId] = @BranchId)
      AND (@LegalEntityId IS NULL OR e.[LegalEntityId] = @LegalEntityId)
    ORDER BY p.[LastName], p.[FirstName];
END;
GO
