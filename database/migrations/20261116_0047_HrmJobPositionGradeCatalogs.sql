-- =========================================================================
-- MIGRATION: 20261116_0047_HrmJobPositionGradeCatalogs.sql
-- Module: HRM — S3: Chức danh, Chức vụ chuẩn, Chức vụ theo bộ phận, Thang cấp bậc
-- Nguồn nghiệp vụ: docs/hrm/HRM_ORG_AND_CATALOG_SETUP_SPEC_V1.md mục 3, 4, 5, 11, 13
--                  (DEC-ORG-01, 03, 04, 05, 06, 10)
-- Mô tả:
--   1. Bảng: Hrm_JobFamilies, Hrm_Jobs, Hrm_PositionTypes, Hrm_PositionTemplates,
--            Hrm_OrgUnitPositions, Hrm_GradeScales, Hrm_Grades.
--   2. Hrm_WorkAssignments thêm OrgUnitPositionId, JobId, GradeId (cột cũ PositionId/JobGradeId giữ để tương thích).
--   3. Seed: nhóm chức danh, chức danh (từ các mục chuyên môn của JOB_POSITION), chức vụ chuẩn,
--      bộ chức vụ mẫu theo loại đơn vị, sinh bộ chức vụ cho các đơn vị đang có (DEC-ORG-03),
--      "Thang chung SHD" từ JOB_GRADE (Level 6–8 để ngừng sử dụng vì trùng chức vụ — mục 5, lưu ý).
--   4. Chuyển dữ liệu phân công hiện có sang danh mục mới (best-effort; HR rà soát lại qua E2).
--   5. SP đọc + quyền hrm.setup.job / hrm.setup.position / hrm.setup.grade.
-- Safety: Idempotent, không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
GO

-- =========================================================================
-- PHẦN 1: BẢNG
-- =========================================================================

-- 1.1 Nhóm chức danh (có phạm vi pháp nhân — DEC-ORG-01)
IF OBJECT_ID('dbo.Hrm_JobFamilies', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_JobFamilies] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_JobFamilies_Id DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_JobFamilies_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_JobFamilies_IsActive DEFAULT 1,
        [IsSystem] BIT NOT NULL CONSTRAINT DF_Hrm_JobFamilies_IsSystem DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_JobFamilies_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_JobFamilies] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_JobFamilies_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id])
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_JobFamilies_Global_Code] ON [dbo].[Hrm_JobFamilies] ([Code]) WHERE [LegalEntityId] IS NULL;
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_JobFamilies_LE_Code] ON [dbo].[Hrm_JobFamilies] ([LegalEntityId], [Code]) WHERE [LegalEntityId] IS NOT NULL;
END;
GO

-- 1.2 Chức danh (mục 3)
IF OBJECT_ID('dbo.Hrm_Jobs', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_Jobs] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_Jobs_Id DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_Jobs_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_Jobs_IsActive DEFAULT 1,
        [IsSystem] BIT NOT NULL CONSTRAINT DF_Hrm_Jobs_IsSystem DEFAULT 0,
        [JobFamilyId] UNIQUEIDENTIFIER NULL,
        -- Thay cho EmployeeRoleType/IsSalesman: chức danh quyết định năng lực nghiệp vụ mặc định
        [DefaultEmployeeRoleType] NVARCHAR(30) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_Jobs_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_Jobs] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_Jobs_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Hrm_Jobs_JobFamily] FOREIGN KEY ([JobFamilyId]) REFERENCES [dbo].[Hrm_JobFamilies] ([Id]),
        CONSTRAINT [CK_Hrm_Jobs_RoleType] CHECK ([DefaultEmployeeRoleType] IS NULL OR [DefaultEmployeeRoleType] IN
            ('Salesman', 'ProcessingOfficer', 'Teacher', 'Accountant', 'Manager', 'Other'))
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_Jobs_Global_Code] ON [dbo].[Hrm_Jobs] ([Code]) WHERE [LegalEntityId] IS NULL;
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_Jobs_LE_Code] ON [dbo].[Hrm_Jobs] ([LegalEntityId], [Code]) WHERE [LegalEntityId] IS NOT NULL;
    CREATE NONCLUSTERED INDEX [IX_Hrm_Jobs_JobFamily] ON [dbo].[Hrm_Jobs] ([JobFamilyId]);
END;
GO

-- 1.3 Chức vụ chuẩn (mục 4.1) — dùng chung tập đoàn
IF OBJECT_ID('dbo.Hrm_PositionTypes', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_PositionTypes] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_PositionTypes_Id DEFAULT NEWSEQUENTIALID(),
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_PositionTypes_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_PositionTypes_IsActive DEFAULT 1,
        [IsSystem] BIT NOT NULL CONSTRAINT DF_Hrm_PositionTypes_IsSystem DEFAULT 0,
        [AuthorityLevel] INT NOT NULL, -- 1 = cao nhất
        [IsManagerial] BIT NOT NULL CONSTRAINT DF_Hrm_PositionTypes_IsManagerial DEFAULT 0,
        [IsHeadOfUnit] BIT NOT NULL CONSTRAINT DF_Hrm_PositionTypes_IsHeadOfUnit DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_PositionTypes_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_PositionTypes] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_Hrm_PositionTypes_Authority] CHECK ([AuthorityLevel] BETWEEN 1 AND 99)
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_PositionTypes_Code] ON [dbo].[Hrm_PositionTypes] ([Code]);
END;
GO

-- 1.4 Thang cấp bậc (mục 5)
IF OBJECT_ID('dbo.Hrm_GradeScales', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_GradeScales] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_GradeScales_Id DEFAULT NEWSEQUENTIALID(),
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_GradeScales_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_GradeScales_IsActive DEFAULT 1,
        [IsSystem] BIT NOT NULL CONSTRAINT DF_Hrm_GradeScales_IsSystem DEFAULT 0,
        [ScopeType] NVARCHAR(20) NOT NULL, -- Group / LegalEntity / OrgUnit
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [OrgUnitId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_GradeScales_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_GradeScales] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_GradeScales_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Hrm_GradeScales_OrgUnit] FOREIGN KEY ([OrgUnitId]) REFERENCES [dbo].[Org_Units] ([Id]),
        CONSTRAINT [CK_Hrm_GradeScales_Scope] CHECK (
            ([ScopeType] = 'Group' AND [LegalEntityId] IS NULL AND [OrgUnitId] IS NULL)
         OR ([ScopeType] = 'LegalEntity' AND [LegalEntityId] IS NOT NULL AND [OrgUnitId] IS NULL)
         OR ([ScopeType] = 'OrgUnit' AND [LegalEntityId] IS NOT NULL AND [OrgUnitId] IS NOT NULL))
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_GradeScales_Code] ON [dbo].[Hrm_GradeScales] ([Code]);
    -- Mỗi phạm vi chỉ có một thang đang dùng, để quy tắc "thang của bộ phận gần nhất" không mơ hồ
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_GradeScales_ActiveScope] ON [dbo].[Hrm_GradeScales] ([ScopeType], [LegalEntityId], [OrgUnitId]) WHERE [IsActive] = 1;
END;
GO

-- 1.5 Các bậc trong thang
IF OBJECT_ID('dbo.Hrm_Grades', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_Grades] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_Grades_Id DEFAULT NEWSEQUENTIALID(),
        [GradeScaleId] UNIQUEIDENTIFIER NOT NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [Rank] INT NOT NULL, -- thứ tự tăng dần trong thang
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_Grades_IsActive DEFAULT 1,
        -- Khung lương tham chiếu (DEC-ORG-06): không bắt buộc, chỉ người có hrm.compensation.view xem
        [SalaryMin] DECIMAL(18, 2) NULL,
        [SalaryMid] DECIMAL(18, 2) NULL,
        [SalaryMax] DECIMAL(18, 2) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_Grades_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_Grades] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_Grades_GradeScale] FOREIGN KEY ([GradeScaleId]) REFERENCES [dbo].[Hrm_GradeScales] ([Id]),
        CONSTRAINT [CK_Hrm_Grades_Rank] CHECK ([Rank] >= 1),
        CONSTRAINT [CK_Hrm_Grades_Salary] CHECK (
            ([SalaryMin] IS NULL OR [SalaryMin] >= 0)
        AND ([SalaryMin] IS NULL OR [SalaryMid] IS NULL OR [SalaryMin] <= [SalaryMid])
        AND ([SalaryMid] IS NULL OR [SalaryMax] IS NULL OR [SalaryMid] <= [SalaryMax])
        AND ([SalaryMin] IS NULL OR [SalaryMax] IS NULL OR [SalaryMin] <= [SalaryMax]))
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_Grades_Scale_Code] ON [dbo].[Hrm_Grades] ([GradeScaleId], [Code]);
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_Grades_Scale_Rank] ON [dbo].[Hrm_Grades] ([GradeScaleId], [Rank]);
END;
GO

-- 1.6 Bộ chức vụ mẫu theo loại đơn vị (DEC-ORG-03)
IF OBJECT_ID('dbo.Hrm_PositionTemplates', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_PositionTemplates] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_PositionTemplates_Id DEFAULT NEWSEQUENTIALID(),
        [OrgUnitType] NVARCHAR(30) NOT NULL, -- Division / Department / Section / Team / Unit (chờ S2: Org_UnitTypes)
        [PositionTypeId] UNIQUEIDENTIFIER NOT NULL,
        [PositionCode] NVARCHAR(50) NOT NULL,
        -- Tên mặc định; {UNIT} được thay bằng tên đơn vị. VD "Trưởng {UNIT}" → "Trưởng Phòng Tuyển sinh"
        [DefaultName] NVARCHAR(200) NOT NULL,
        [IsHead] BIT NOT NULL CONSTRAINT DF_Hrm_PositionTemplates_IsHead DEFAULT 0,
        [HeadcountQuota] INT NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_PositionTemplates_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_PositionTemplates_IsActive DEFAULT 1,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_PositionTemplates_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_PositionTemplates] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_PositionTemplates_PositionType] FOREIGN KEY ([PositionTypeId]) REFERENCES [dbo].[Hrm_PositionTypes] ([Id]),
        CONSTRAINT [CK_Hrm_PositionTemplates_Quota] CHECK ([HeadcountQuota] IS NULL OR [HeadcountQuota] >= 0)
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_PositionTemplates_Type_Code] ON [dbo].[Hrm_PositionTemplates] ([OrgUnitType], [PositionCode]);
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_PositionTemplates_OneHead] ON [dbo].[Hrm_PositionTemplates] ([OrgUnitType]) WHERE [IsHead] = 1 AND [IsActive] = 1;
END;
GO

-- 1.7 Chức vụ theo bộ phận (mục 4.2)
IF OBJECT_ID('dbo.Hrm_OrgUnitPositions', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_OrgUnitPositions] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_OrgUnitPositions_Id DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL, -- = pháp nhân của đơn vị (phân quyền theo phạm vi)
        [OrgUnitId] UNIQUEIDENTIFIER NOT NULL,
        [PositionTypeId] UNIQUEIDENTIFIER NOT NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_OrgUnitPositions_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_OrgUnitPositions_IsActive DEFAULT 1,
        [IsSystem] BIT NOT NULL CONSTRAINT DF_Hrm_OrgUnitPositions_IsSystem DEFAULT 0,
        [IsHead] BIT NOT NULL CONSTRAINT DF_Hrm_OrgUnitPositions_IsHead DEFAULT 0,
        [ReportsToOrgUnitPositionId] UNIQUEIDENTIFIER NULL, -- NULL = mặc định (trưởng đơn vị / trưởng đơn vị cha)
        [HeadcountQuota] INT NULL,
        [DefaultJobId] UNIQUEIDENTIFIER NULL,
        [MinGradeId] UNIQUEIDENTIFIER NULL,
        [MaxGradeId] UNIQUEIDENTIFIER NULL,
        [AllowConcurrent] BIT NOT NULL CONSTRAINT DF_Hrm_OrgUnitPositions_AllowConcurrent DEFAULT 1,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_OrgUnitPositions_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_OrgUnitPositions] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_OrgUnitPositions_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Hrm_OrgUnitPositions_OrgUnit] FOREIGN KEY ([OrgUnitId]) REFERENCES [dbo].[Org_Units] ([Id]),
        CONSTRAINT [FK_Hrm_OrgUnitPositions_PositionType] FOREIGN KEY ([PositionTypeId]) REFERENCES [dbo].[Hrm_PositionTypes] ([Id]),
        CONSTRAINT [FK_Hrm_OrgUnitPositions_ReportsTo] FOREIGN KEY ([ReportsToOrgUnitPositionId]) REFERENCES [dbo].[Hrm_OrgUnitPositions] ([Id]),
        CONSTRAINT [FK_Hrm_OrgUnitPositions_DefaultJob] FOREIGN KEY ([DefaultJobId]) REFERENCES [dbo].[Hrm_Jobs] ([Id]),
        CONSTRAINT [FK_Hrm_OrgUnitPositions_MinGrade] FOREIGN KEY ([MinGradeId]) REFERENCES [dbo].[Hrm_Grades] ([Id]),
        CONSTRAINT [FK_Hrm_OrgUnitPositions_MaxGrade] FOREIGN KEY ([MaxGradeId]) REFERENCES [dbo].[Hrm_Grades] ([Id]),
        CONSTRAINT [CK_Hrm_OrgUnitPositions_Quota] CHECK ([HeadcountQuota] IS NULL OR [HeadcountQuota] >= 0),
        CONSTRAINT [CK_Hrm_OrgUnitPositions_NotSelf] CHECK ([ReportsToOrgUnitPositionId] IS NULL OR [ReportsToOrgUnitPositionId] <> [Id])
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_OrgUnitPositions_Unit_Code] ON [dbo].[Hrm_OrgUnitPositions] ([OrgUnitId], [Code]);
    -- Tối đa 1 chức vụ trưởng đơn vị đang dùng cho mỗi đơn vị (mục 4.2)
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_OrgUnitPositions_OneHead] ON [dbo].[Hrm_OrgUnitPositions] ([OrgUnitId]) WHERE [IsHead] = 1 AND [IsActive] = 1;
    CREATE NONCLUSTERED INDEX [IX_Hrm_OrgUnitPositions_LegalEntity] ON [dbo].[Hrm_OrgUnitPositions] ([LegalEntityId], [IsActive]);
END;
GO

-- 1.8 Phân công công tác: liên kết danh mục mới (mục 11)
IF COL_LENGTH('dbo.Hrm_WorkAssignments', 'OrgUnitPositionId') IS NULL
    ALTER TABLE [dbo].[Hrm_WorkAssignments] ADD [OrgUnitPositionId] UNIQUEIDENTIFIER NULL;
GO
IF COL_LENGTH('dbo.Hrm_WorkAssignments', 'JobId') IS NULL
    ALTER TABLE [dbo].[Hrm_WorkAssignments] ADD [JobId] UNIQUEIDENTIFIER NULL;
GO
IF COL_LENGTH('dbo.Hrm_WorkAssignments', 'GradeId') IS NULL
    ALTER TABLE [dbo].[Hrm_WorkAssignments] ADD [GradeId] UNIQUEIDENTIFIER NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Hrm_WorkAssignments_OrgUnitPosition')
    ALTER TABLE [dbo].[Hrm_WorkAssignments] ADD CONSTRAINT [FK_Hrm_WorkAssignments_OrgUnitPosition]
        FOREIGN KEY ([OrgUnitPositionId]) REFERENCES [dbo].[Hrm_OrgUnitPositions] ([Id]);
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Hrm_WorkAssignments_Job')
    ALTER TABLE [dbo].[Hrm_WorkAssignments] ADD CONSTRAINT [FK_Hrm_WorkAssignments_Job]
        FOREIGN KEY ([JobId]) REFERENCES [dbo].[Hrm_Jobs] ([Id]);
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Hrm_WorkAssignments_Grade')
    ALTER TABLE [dbo].[Hrm_WorkAssignments] ADD CONSTRAINT [FK_Hrm_WorkAssignments_Grade]
        FOREIGN KEY ([GradeId]) REFERENCES [dbo].[Hrm_Grades] ([Id]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Hrm_WorkAssignments_OrgUnitPosition' AND object_id = OBJECT_ID('dbo.Hrm_WorkAssignments'))
    CREATE NONCLUSTERED INDEX [IX_Hrm_WorkAssignments_OrgUnitPosition] ON [dbo].[Hrm_WorkAssignments] ([OrgUnitPositionId], [EffectiveFrom], [EffectiveTo]);
GO

-- =========================================================================
-- PHẦN 2: SEED
-- =========================================================================

-- 2.1 Nhóm chức danh
MERGE [dbo].[Hrm_JobFamilies] AS target
USING (VALUES
    ('MANAGEMENT', N'Quản lý điều hành',  10),
    ('SALES',      N'Kinh doanh & Tuyển sinh', 20),
    ('ACADEMIC',   N'Học thuật & Đào tạo', 30),
    ('PROCESSING', N'Vận hành hồ sơ & Visa', 40),
    ('FINANCE',    N'Tài chính & Kế toán', 50),
    ('HR',         N'Nhân sự & Hành chính', 60),
    ('MARKETING',  N'Marketing & Truyền thông', 70),
    ('IT',         N'Công nghệ thông tin', 80)
) AS src ([Code], [Name], [SortOrder])
ON (target.[LegalEntityId] IS NULL AND target.[Code] = src.[Code])
WHEN NOT MATCHED THEN
    INSERT ([Code], [Name], [SortOrder]) VALUES (src.[Code], src.[Name], src.[SortOrder]);
GO

-- 2.2 Chức danh — mục chuyên môn của JOB_POSITION chuyển thành chức danh (mục 13)
MERGE [dbo].[Hrm_Jobs] AS target
USING (
    SELECT src.[Code], src.[Name], f.[Id] AS [JobFamilyId], src.[RoleType], src.[SortOrder]
    FROM (VALUES
        ('MANAGER',              N'Cán bộ quản lý',                         'MANAGEMENT', 'Manager',           10),
        ('SALES_SPECIALIST',     N'Chuyên viên Tư vấn Tuyển sinh',          'SALES',      'Salesman',          20),
        ('ACADEMIC_TEACHER',     N'Giảng viên đào tạo ngoại ngữ',           'ACADEMIC',   'Teacher',           30),
        ('PROCESSING_OFFICER',   N'Chuyên viên Xử lý Hồ sơ & Visa',         'PROCESSING', 'ProcessingOfficer', 40),
        ('ACCOUNTANT',           N'Kế toán viên',                           'FINANCE',    'Accountant',        50),
        ('HR_SPECIALIST',        N'Chuyên viên Nhân sự & Tiền lương',       'HR',         'Other',             60),
        ('MARKETING_SPECIALIST', N'Chuyên viên Marketing & Truyền thông',   'MARKETING',  'Other',             70),
        ('IT_ADMIN',             N'Chuyên viên CNTT & Quản trị hệ thống',   'IT',         'Other',             80)
    ) AS src ([Code], [Name], [FamilyCode], [RoleType], [SortOrder])
    JOIN [dbo].[Hrm_JobFamilies] f ON f.[LegalEntityId] IS NULL AND f.[Code] = src.[FamilyCode]
) AS src
ON (target.[LegalEntityId] IS NULL AND target.[Code] = src.[Code])
WHEN NOT MATCHED THEN
    INSERT ([Code], [Name], [JobFamilyId], [DefaultEmployeeRoleType], [SortOrder])
    VALUES (src.[Code], src.[Name], src.[JobFamilyId], src.[RoleType], src.[SortOrder]);
GO

-- 2.3 Chức vụ chuẩn (mục 4.1). Giám đốc chi nhánh là vai trò trên Chi nhánh (DEC-ORG-07), không phải chức vụ.
MERGE [dbo].[Hrm_PositionTypes] AS target
USING (VALUES
    ('GM',           N'Tổng Giám đốc / Giám đốc', 1, 1, 1, 10, 0),
    ('DIV_HEAD',     N'Giám đốc Khối',            2, 1, 1, 20, 0),
    ('DEPT_HEAD',    N'Trưởng phòng',             3, 1, 1, 30, 0),
    ('DEPT_DEPUTY',  N'Phó phòng',                4, 1, 0, 40, 0),
    ('SECTION_HEAD', N'Trưởng bộ phận',           5, 1, 1, 50, 0),
    ('TEAM_LEAD',    N'Trưởng nhóm',              6, 1, 1, 60, 0),
    ('STAFF',        N'Nhân viên',                9, 0, 0, 90, 1)
) AS src ([Code], [Name], [AuthorityLevel], [IsManagerial], [IsHeadOfUnit], [SortOrder], [IsSystem])
ON (target.[Code] = src.[Code])
WHEN NOT MATCHED THEN
    INSERT ([Code], [Name], [AuthorityLevel], [IsManagerial], [IsHeadOfUnit], [SortOrder], [IsSystem])
    VALUES (src.[Code], src.[Name], src.[AuthorityLevel], src.[IsManagerial], src.[IsHeadOfUnit], src.[SortOrder], src.[IsSystem]);
GO

-- 2.4 Bộ chức vụ mẫu theo loại đơn vị (DEC-ORG-03)
MERGE [dbo].[Hrm_PositionTemplates] AS target
USING (
    SELECT src.[OrgUnitType], pt.[Id] AS [PositionTypeId], src.[PositionCode], src.[DefaultName], src.[IsHead], src.[Quota], src.[SortOrder]
    FROM (VALUES
        ('Division',   'DIV_HEAD',     'HEAD',   N'Giám đốc {UNIT}',  1, 1,    10),
        ('Division',   'STAFF',        'STAFF',  N'Nhân viên {UNIT}', 0, NULL, 90),
        ('Department', 'DEPT_HEAD',    'HEAD',   N'Trưởng {UNIT}',    1, 1,    10),
        ('Department', 'DEPT_DEPUTY',  'DEPUTY', N'Phó {UNIT}',       0, 2,    20),
        ('Department', 'STAFF',        'STAFF',  N'Nhân viên {UNIT}', 0, NULL, 90),
        ('Section',    'SECTION_HEAD', 'HEAD',   N'Trưởng {UNIT}',    1, 1,    10),
        ('Section',    'STAFF',        'STAFF',  N'Nhân viên {UNIT}', 0, NULL, 90),
        ('Team',       'TEAM_LEAD',    'HEAD',   N'Trưởng {UNIT}',    1, 1,    10),
        ('Team',       'STAFF',        'STAFF',  N'Nhân viên {UNIT}', 0, NULL, 90),
        ('Unit',       'STAFF',        'STAFF',  N'Nhân viên {UNIT}', 0, NULL, 90)
    ) AS src ([OrgUnitType], [PositionTypeCode], [PositionCode], [DefaultName], [IsHead], [Quota], [SortOrder])
    JOIN [dbo].[Hrm_PositionTypes] pt ON pt.[Code] = src.[PositionTypeCode]
) AS src
ON (target.[OrgUnitType] = src.[OrgUnitType] AND target.[PositionCode] = src.[PositionCode])
WHEN NOT MATCHED THEN
    INSERT ([OrgUnitType], [PositionTypeId], [PositionCode], [DefaultName], [IsHead], [HeadcountQuota], [SortOrder])
    VALUES (src.[OrgUnitType], src.[PositionTypeId], src.[PositionCode], src.[DefaultName], src.[IsHead], src.[Quota], src.[SortOrder]);
GO

-- 2.5 Sinh bộ chức vụ cho các đơn vị đang có (chỉ đơn vị chưa có chức vụ nào)
INSERT INTO [dbo].[Hrm_OrgUnitPositions] ([LegalEntityId], [OrgUnitId], [PositionTypeId], [Code], [Name], [IsHead], [HeadcountQuota], [SortOrder])
SELECT u.[LegalEntityId], u.[Id], t.[PositionTypeId], t.[PositionCode],
       LEFT(REPLACE(t.[DefaultName], N'{UNIT}', u.[Name]), 200), t.[IsHead], t.[HeadcountQuota], t.[SortOrder]
FROM [dbo].[Org_Units] u
JOIN [dbo].[Hrm_PositionTemplates] t ON t.[OrgUnitType] = u.[OrgUnitType] AND t.[IsActive] = 1
WHERE u.[Status] = 'Active'
  AND NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_OrgUnitPositions] p WHERE p.[OrgUnitId] = u.[Id]);
GO

-- 2.6 Thang chung SHD từ JOB_GRADE. Level 6–8 trùng chức vụ → để ngừng sử dụng (PO kích hoạt lại nếu cần).
IF NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_GradeScales] WHERE [Code] = 'SHD_COMMON')
    INSERT INTO [dbo].[Hrm_GradeScales] ([Code], [Name], [Description], [ScopeType], [SortOrder], [IsSystem])
    VALUES ('SHD_COMMON', N'Thang chung SHD', N'Thang cấp bậc dùng chung tập đoàn — chuyển từ JOB_GRADE', 'Group', 10, 1);
GO

INSERT INTO [dbo].[Hrm_Grades] ([GradeScaleId], [Code], [Name], [Rank], [IsActive])
SELECT s.[Id], src.[Code], src.[Name], src.[Rank], src.[IsActive]
FROM [dbo].[Hrm_GradeScales] s
CROSS JOIN (VALUES
    ('B1', N'Bậc 1 – Thực tập sinh',     1, 1),
    ('B2', N'Bậc 2 – Nhân viên mới',     2, 1),
    ('B3', N'Bậc 3 – Nhân viên',         3, 1),
    ('B4', N'Bậc 4 – Chuyên viên',       4, 1),
    ('B5', N'Bậc 5 – Chuyên viên cao cấp', 5, 1),
    ('B6', N'Bậc 6 – Chuyên gia',        6, 0),
    ('B7', N'Bậc 7',                     7, 0),
    ('B8', N'Bậc 8',                     8, 0)
) AS src ([Code], [Name], [Rank], [IsActive])
WHERE s.[Code] = 'SHD_COMMON'
  AND NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_Grades] g WHERE g.[GradeScaleId] = s.[Id] AND g.[Code] = src.[Code]);
GO

-- =========================================================================
-- PHẦN 3: CHUYỂN DỮ LIỆU PHÂN CÔNG HIỆN CÓ (best-effort, chỉ ghi vào ô còn trống)
-- =========================================================================

-- 3.1 Cấp bậc: LEVEL_n → bậc Bn của Thang chung SHD
UPDATE w SET w.[GradeId] = g.[Id]
FROM [dbo].[Hrm_WorkAssignments] w
JOIN [dbo].[System_MasterDataItems] mi ON mi.[Id] = w.[JobGradeId]
JOIN [dbo].[Hrm_GradeScales] s ON s.[Code] = 'SHD_COMMON'
JOIN [dbo].[Hrm_Grades] g ON g.[GradeScaleId] = s.[Id] AND g.[Code] = 'B' + SUBSTRING(mi.[Code], 7, 1)
WHERE w.[GradeId] IS NULL AND mi.[Code] LIKE 'LEVEL[_][1-8][_]%';
GO

-- 3.2 Chức danh: mục chuyên môn cùng mã; chức vụ quản lý cũ → "Cán bộ quản lý"; còn lại suy từ EmployeeRoleType
UPDATE w SET w.[JobId] = j.[Id]
FROM [dbo].[Hrm_WorkAssignments] w
JOIN [dbo].[Hrm_Employees] e ON e.[Id] = w.[EmployeeId]
LEFT JOIN [dbo].[System_MasterDataItems] mi ON mi.[Id] = w.[PositionId]
JOIN [dbo].[Hrm_Jobs] j ON j.[LegalEntityId] IS NULL AND j.[Code] =
    CASE
        WHEN mi.[Code] IN ('SALES_SPECIALIST', 'PROCESSING_OFFICER', 'ACADEMIC_TEACHER', 'HR_SPECIALIST', 'ACCOUNTANT', 'MARKETING_SPECIALIST', 'IT_ADMIN') THEN mi.[Code]
        WHEN mi.[Code] IN ('CEO', 'BRANCH_DIRECTOR', 'DEPT_MANAGER', 'DEPT_DEPUTY', 'TEAM_LEAD') THEN 'MANAGER'
        WHEN e.[EmployeeRoleType] = 'Salesman' THEN 'SALES_SPECIALIST'
        WHEN e.[EmployeeRoleType] = 'ProcessingOfficer' THEN 'PROCESSING_OFFICER'
        WHEN e.[EmployeeRoleType] = 'Teacher' THEN 'ACADEMIC_TEACHER'
        WHEN e.[EmployeeRoleType] = 'Accountant' THEN 'ACCOUNTANT'
        WHEN e.[EmployeeRoleType] = 'Manager' THEN 'MANAGER'
    END
WHERE w.[JobId] IS NULL;
GO

-- 3.3 Chức vụ theo bộ phận: chức vụ cũ → chức vụ chuẩn tương ứng trong đơn vị; không có thì "Nhân viên" của đơn vị
UPDATE w SET w.[OrgUnitPositionId] = COALESCE(pMatch.[Id], pStaff.[Id])
FROM [dbo].[Hrm_WorkAssignments] w
LEFT JOIN [dbo].[System_MasterDataItems] mi ON mi.[Id] = w.[PositionId]
LEFT JOIN [dbo].[Hrm_PositionTypes] ptMatch ON ptMatch.[Code] =
    CASE mi.[Code] WHEN 'CEO' THEN 'GM' WHEN 'DEPT_MANAGER' THEN 'DEPT_HEAD' WHEN 'DEPT_DEPUTY' THEN 'DEPT_DEPUTY' WHEN 'TEAM_LEAD' THEN 'TEAM_LEAD' END
OUTER APPLY (SELECT TOP 1 p.[Id] FROM [dbo].[Hrm_OrgUnitPositions] p
             WHERE p.[OrgUnitId] = w.[OrgUnitId] AND p.[PositionTypeId] = ptMatch.[Id] AND p.[IsActive] = 1 ORDER BY p.[SortOrder]) pMatch
OUTER APPLY (SELECT TOP 1 p.[Id] FROM [dbo].[Hrm_OrgUnitPositions] p
             JOIN [dbo].[Hrm_PositionTypes] pt ON pt.[Id] = p.[PositionTypeId] AND pt.[Code] = 'STAFF'
             WHERE p.[OrgUnitId] = w.[OrgUnitId] AND p.[IsActive] = 1 ORDER BY p.[SortOrder]) pStaff
WHERE w.[OrgUnitPositionId] IS NULL AND w.[OrgUnitId] IS NOT NULL;
GO

-- =========================================================================
-- PHẦN 4: SP ĐỌC
-- =========================================================================

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Setup_JobFamily_GetList]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[Description], t.[SortOrder],
           t.[IsActive], t.[IsSystem],
           (SELECT COUNT(1) FROM [dbo].[Hrm_Jobs] j WHERE j.[JobFamilyId] = t.[Id] AND j.[IsActive] = 1) AS [ActiveJobCount],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Hrm_JobFamilies] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY t.[SortOrder], t.[Name];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Setup_Job_GetList]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL,
    @JobFamilyId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;
    DECLARE @Today DATE = CAST(SYSUTCDATETIME() AS DATE);

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[Description], t.[SortOrder],
           t.[IsActive], t.[IsSystem], t.[JobFamilyId], f.[Name] AS [JobFamilyName], t.[DefaultEmployeeRoleType],
           (SELECT COUNT(1) FROM [dbo].[Hrm_WorkAssignments] w
             WHERE w.[JobId] = t.[Id] AND w.[EffectiveFrom] <= @Today AND (w.[EffectiveTo] IS NULL OR w.[EffectiveTo] >= @Today)) AS [ActiveHolderCount],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Hrm_Jobs] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    LEFT JOIN [dbo].[Hrm_JobFamilies] f ON f.[Id] = t.[JobFamilyId]
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@JobFamilyId IS NULL OR t.[JobFamilyId] = @JobFamilyId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY t.[SortOrder], t.[Name];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Setup_PositionType_GetList]
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[Code], t.[Name], t.[Description], t.[SortOrder], t.[IsActive], t.[IsSystem],
           t.[AuthorityLevel], t.[IsManagerial], t.[IsHeadOfUnit],
           (SELECT COUNT(1) FROM [dbo].[Hrm_OrgUnitPositions] p WHERE p.[PositionTypeId] = t.[Id] AND p.[IsActive] = 1) AS [OrgUnitPositionCount],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Hrm_PositionTypes] t
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY t.[AuthorityLevel], t.[SortOrder], t.[Name];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_PositionTemplate_GetList]
    @IncludeInactive BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    SELECT t.[Id], t.[OrgUnitType], t.[PositionTypeId], pt.[Code] AS [PositionTypeCode], pt.[Name] AS [PositionTypeName],
           t.[PositionCode], t.[DefaultName], t.[IsHead], t.[HeadcountQuota], t.[SortOrder], t.[IsActive],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Hrm_PositionTemplates] t
    JOIN [dbo].[Hrm_PositionTypes] pt ON pt.[Id] = t.[PositionTypeId]
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
    ORDER BY t.[OrgUnitType], t.[SortOrder], t.[PositionCode];
END;
GO

/* Đơn vị và các đơn vị tổ tiên (Depth 0 = chính nó). Dùng cho tuyến báo cáo mặc định và chọn thang cấp bậc. */
CREATE OR ALTER FUNCTION [dbo].[fn_Org_UnitAncestors] (@OrgUnitId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
(
    WITH Ancestors AS (
        SELECT u.[Id] AS [UnitId], u.[ParentOrgUnitId], u.[LegalEntityId], 0 AS [Depth]
        FROM [dbo].[Org_Units] u WHERE u.[Id] = @OrgUnitId
        UNION ALL
        SELECT p.[Id], p.[ParentOrgUnitId], p.[LegalEntityId], a.[Depth] + 1
        FROM [dbo].[Org_Units] p JOIN Ancestors a ON p.[Id] = a.[ParentOrgUnitId]
        WHERE a.[Depth] < 30
    )
    SELECT [UnitId], [LegalEntityId], [Depth] FROM Ancestors
);
GO

/*
  Chức vụ theo bộ phận kèm số người đang giữ tại ngày @AsOfDate.
  - OccupiedCount: số phân công CHÍNH đang hiệu lực (so với định biên — DEC-ORG-04).
  - ConcurrentCount: số phân công kiêm nhiệm đang hiệu lực.
  - ReportsTo: chỉ định riêng, hoặc mặc định = trưởng đơn vị (với chức vụ thường) / trưởng đơn vị cha gần nhất (với chức vụ trưởng).
*/
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_OrgUnitPosition_GetList]
    @OrgUnitId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @AsOfDate DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = COALESCE(@AsOfDate, CAST(SYSUTCDATETIME() AS DATE));

    ;WITH Holders AS (
        SELECT w.[OrgUnitPositionId],
               SUM(CASE WHEN w.[IsPrimary] = 1 THEN 1 ELSE 0 END) AS [OccupiedCount],
               SUM(CASE WHEN w.[IsPrimary] = 0 THEN 1 ELSE 0 END) AS [ConcurrentCount],
               STRING_AGG(CAST(LTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName])) AS NVARCHAR(MAX)), N', ')
                   WITHIN GROUP (ORDER BY pp.[FirstName], pp.[LastName]) AS [HolderNames]
        FROM [dbo].[Hrm_WorkAssignments] w
        JOIN [dbo].[Hrm_Employees] e ON e.[Id] = w.[EmployeeId] AND e.[IsDeleted] = 0
        JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
        WHERE w.[OrgUnitPositionId] IS NOT NULL
          AND w.[EffectiveFrom] <= @Today AND (w.[EffectiveTo] IS NULL OR w.[EffectiveTo] >= @Today)
        GROUP BY w.[OrgUnitPositionId]
    )
    SELECT p.[Id], p.[LegalEntityId], p.[OrgUnitId], u.[Code] AS [OrgUnitCode], u.[Name] AS [OrgUnitName],
           p.[PositionTypeId], pt.[Code] AS [PositionTypeCode], pt.[Name] AS [PositionTypeName], pt.[AuthorityLevel], pt.[IsManagerial],
           p.[Code], p.[Name], p.[Description], p.[SortOrder], p.[IsActive], p.[IsSystem], p.[IsHead],
           p.[ReportsToOrgUnitPositionId],
           COALESCE(p.[ReportsToOrgUnitPositionId], defaultBoss.[Id]) AS [EffectiveReportsToId],
           COALESCE(rt.[Name], defaultBoss.[Name]) AS [EffectiveReportsToName],
           CAST(CASE WHEN p.[ReportsToOrgUnitPositionId] IS NULL THEN 1 ELSE 0 END AS BIT) AS [ReportsToIsDefault],
           p.[HeadcountQuota], p.[DefaultJobId], j.[Name] AS [DefaultJobName],
           p.[MinGradeId], gmin.[Name] AS [MinGradeName], p.[MaxGradeId], gmax.[Name] AS [MaxGradeName],
           p.[AllowConcurrent],
           COALESCE(h.[OccupiedCount], 0) AS [OccupiedCount],
           COALESCE(h.[ConcurrentCount], 0) AS [ConcurrentCount],
           h.[HolderNames],
           p.[CreatedAtUtc], p.[UpdatedAtUtc], p.[RowVersion]
    FROM [dbo].[Hrm_OrgUnitPositions] p
    JOIN [dbo].[Org_Units] u ON u.[Id] = p.[OrgUnitId]
    JOIN [dbo].[Hrm_PositionTypes] pt ON pt.[Id] = p.[PositionTypeId]
    LEFT JOIN [dbo].[Hrm_OrgUnitPositions] rt ON rt.[Id] = p.[ReportsToOrgUnitPositionId]
    LEFT JOIN [dbo].[Hrm_Jobs] j ON j.[Id] = p.[DefaultJobId]
    LEFT JOIN [dbo].[Hrm_Grades] gmin ON gmin.[Id] = p.[MinGradeId]
    LEFT JOIN [dbo].[Hrm_Grades] gmax ON gmax.[Id] = p.[MaxGradeId]
    LEFT JOIN Holders h ON h.[OrgUnitPositionId] = p.[Id]
    OUTER APPLY (
        -- Mặc định: chức vụ thường → trưởng cùng đơn vị; chức vụ trưởng → trưởng của đơn vị tổ tiên gần nhất có trưởng
        SELECT TOP 1 boss.[Id], boss.[Name]
        FROM [dbo].[fn_Org_UnitAncestors](p.[OrgUnitId]) anc
        JOIN [dbo].[Hrm_OrgUnitPositions] boss ON boss.[OrgUnitId] = anc.[UnitId] AND boss.[IsHead] = 1 AND boss.[IsActive] = 1 AND boss.[Id] <> p.[Id]
        WHERE anc.[Depth] >= CASE WHEN p.[IsHead] = 1 THEN 1 ELSE 0 END
        ORDER BY anc.[Depth]
    ) defaultBoss
    WHERE (@IncludeInactive = 1 OR p.[IsActive] = 1)
      AND (@OrgUnitId IS NULL OR p.[OrgUnitId] = @OrgUnitId)
      AND (@LegalEntityId IS NULL OR p.[LegalEntityId] = @LegalEntityId)
    ORDER BY u.[Name], p.[IsHead] DESC, pt.[AuthorityLevel], p.[SortOrder], p.[Name];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_GradeScale_GetList]
    @IncludeInactive BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    SELECT s.[Id], s.[Code], s.[Name], s.[Description], s.[SortOrder], s.[IsActive], s.[IsSystem],
           s.[ScopeType], s.[LegalEntityId], le.[Name] AS [LegalEntityName], s.[OrgUnitId], u.[Name] AS [OrgUnitName],
           (SELECT COUNT(1) FROM [dbo].[Hrm_Grades] g WHERE g.[GradeScaleId] = s.[Id] AND g.[IsActive] = 1) AS [ActiveGradeCount],
           s.[CreatedAtUtc], s.[UpdatedAtUtc], s.[RowVersion]
    FROM [dbo].[Hrm_GradeScales] s
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = s.[LegalEntityId]
    LEFT JOIN [dbo].[Org_Units] u ON u.[Id] = s.[OrgUnitId]
    WHERE (@IncludeInactive = 1 OR s.[IsActive] = 1)
    ORDER BY CASE s.[ScopeType] WHEN 'Group' THEN 0 WHEN 'LegalEntity' THEN 1 ELSE 2 END, s.[SortOrder], s.[Name];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Grade_GetList]
    @GradeScaleId UNIQUEIDENTIFIER,
    @IncludeInactive BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST(SYSUTCDATETIME() AS DATE);
    SELECT g.[Id], g.[GradeScaleId], g.[Code], g.[Name], g.[Description], g.[Rank], g.[IsActive],
           g.[SalaryMin], g.[SalaryMid], g.[SalaryMax],
           (SELECT COUNT(1) FROM [dbo].[Hrm_WorkAssignments] w
             WHERE w.[GradeId] = g.[Id] AND w.[EffectiveFrom] <= @Today AND (w.[EffectiveTo] IS NULL OR w.[EffectiveTo] >= @Today)) AS [ActiveHolderCount],
           g.[CreatedAtUtc], g.[UpdatedAtUtc], g.[RowVersion]
    FROM [dbo].[Hrm_Grades] g
    WHERE g.[GradeScaleId] = @GradeScaleId
      AND (@IncludeInactive = 1 OR g.[IsActive] = 1)
    ORDER BY g.[Rank];
END;
GO

/*
  Thang cấp bậc áp dụng cho một đơn vị (mục 5): thang của đơn vị gần nhất trên cây (đi ngược lên cha)
  → thang của pháp nhân → thang tập đoàn. Trả về 1 dòng (hoặc rỗng nếu chưa có thang nào).
*/
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_GradeScale_ResolveForOrgUnit]
    @OrgUnitId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    ;WITH Ancestors AS (
        SELECT [UnitId] AS [Id], [LegalEntityId], [Depth] FROM [dbo].[fn_Org_UnitAncestors](@OrgUnitId)
    ),
    Candidates AS (
        SELECT s.[Id], a.[Depth] AS [Priority]
        FROM Ancestors a
        JOIN [dbo].[Hrm_GradeScales] s ON s.[ScopeType] = 'OrgUnit' AND s.[OrgUnitId] = a.[Id] AND s.[IsActive] = 1
        UNION ALL
        SELECT s.[Id], 1000
        FROM [dbo].[Hrm_GradeScales] s
        WHERE s.[ScopeType] = 'LegalEntity' AND s.[IsActive] = 1
          AND s.[LegalEntityId] = (SELECT TOP 1 [LegalEntityId] FROM Ancestors WHERE [Depth] = 0)
        UNION ALL
        SELECT s.[Id], 2000 FROM [dbo].[Hrm_GradeScales] s WHERE s.[ScopeType] = 'Group' AND s.[IsActive] = 1
    )
    SELECT TOP 1 s.[Id], s.[Code], s.[Name], s.[ScopeType], s.[LegalEntityId], s.[OrgUnitId], u.[Name] AS [OrgUnitName]
    FROM Candidates c
    JOIN [dbo].[Hrm_GradeScales] s ON s.[Id] = c.[Id]
    LEFT JOIN [dbo].[Org_Units] u ON u.[Id] = s.[OrgUnitId]
    ORDER BY c.[Priority];
END;
GO

-- =========================================================================
-- PHẦN 5: QUYỀN (Rule 40) + FEATURE REGISTRY
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('hrm.setup.job',      N'Quản trị chức danh',             'HRM', N'Thêm, sửa, ngừng nhóm chức danh và chức danh (mục chung cần quyền Global)'),
    ('hrm.setup.position', N'Quản trị chức vụ',               'HRM', N'Chức vụ chuẩn (Global), bộ chức vụ mẫu (Global) và chức vụ theo từng đơn vị (theo pháp nhân)'),
    ('hrm.setup.grade',    N'Quản trị thang cấp bậc',          'HRM', N'Thêm, sửa thang cấp bậc và các bậc. Khung lương cần thêm hrm.compensation.view')
) AS src ([Code], [Name], [Module], [Description])
ON (target.[Code] = src.[Code])
WHEN MATCHED THEN
    UPDATE SET target.[Name] = src.[Name], target.[Module] = src.[Module], target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Module], [Description], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Module], src.[Description], SYSUTCDATETIME());
GO

DECLARE @AdminGroupId UNIQUEIDENTIFIER;
SELECT TOP 1 @AdminGroupId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS';
IF @AdminGroupId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Code] IN ('hrm.setup.job', 'hrm.setup.position', 'hrm.setup.grade')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
                      WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
END;
GO

IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[System_Modules] WHERE [Code] = 'HRM')
BEGIN
    MERGE [dbo].[System_Features] AS target
    USING (
        SELECT CAST(src.[Id] AS UNIQUEIDENTIFIER) AS [Id], m.[Id] AS [ModuleId], src.[Code], src.[Name], src.[Description],
               src.[RoutePath], src.[ApiEndpoint], src.[ComponentKey], src.[Icon], src.[OrderIndex], '["view","create","edit"]' AS [SupportedActions]
        FROM [dbo].[System_Modules] m
        CROSS JOIN (VALUES
            ('E1000000-0000-0000-0000-000000004701', 'hrm.setup.positions', N'Chức vụ theo bộ phận', N'Bộ chức vụ của từng đơn vị, định biên, người đang giữ, bộ mẫu',
             '/hrm/setup/positions', '/api/v1/hrm/org-structure', 'OrgUnitPositionsPage', 'Network', 91),
            ('E1000000-0000-0000-0000-000000004702', 'hrm.setup.grades', N'Thang cấp bậc', N'Thang cấp bậc theo tập đoàn / pháp nhân / bộ phận và khung lương tham chiếu',
             '/hrm/setup/grades', '/api/v1/hrm/org-structure', 'GradeScalesPage', 'BarChart3', 92)
        ) AS src ([Id], [Code], [Name], [Description], [RoutePath], [ApiEndpoint], [ComponentKey], [Icon], [OrderIndex])
        WHERE m.[Code] = 'HRM'
    ) AS src
    ON (target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description], target.[RoutePath] = src.[RoutePath],
                   target.[ApiEndpoint] = src.[ApiEndpoint], target.[ComponentKey] = src.[ComponentKey], target.[Icon] = src.[Icon],
                   target.[OrderIndex] = src.[OrderIndex], target.[SupportedActions] = src.[SupportedActions], target.[ModuleId] = src.[ModuleId]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey], [Icon], [OrderIndex],
                [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
        VALUES (src.[Id], src.[ModuleId], src.[Code], src.[Name], src.[Description], 'Screen', src.[RoutePath], src.[ApiEndpoint], src.[ComponentKey],
                src.[Icon], src.[OrderIndex], src.[SupportedActions], 'Active', 'HR / Corporate Team', 'Internal', 1, SYSUTCDATETIME());
END;
GO

PRINT '--- Migration 20261116_0047 completed ---';
GO
