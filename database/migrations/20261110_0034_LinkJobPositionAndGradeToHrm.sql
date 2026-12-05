-- =========================================================================
-- Migration: 20261110_0034_LinkJobPositionAndGradeToHrm.sql
-- Description:
--   1. DDL: Bổ sung PositionId và JobGradeId vào Hrm_WorkAssignments và Hrm_Employees
--   2. Seed Master Data: Khởi tạo 2 nhóm danh mục JOB_POSITION và JOB_GRADE trong
--      System_MasterDataCatalogs và System_MasterDataItems (thuộc phân hệ HRM)
--   3. Đồng bộ & Nâng cấp các Stored Procedures HRM để trả về PositionId, JobGradeId
-- Idempotent: An toàn khi thực thi lại nhiều lần
-- =========================================================================

SET NOCOUNT ON;

PRINT '--- Bắt đầu Migration 20261110_0034: Liên kết Chức vụ & Cấp bậc vào HRM ---';
GO

-- =========================================================================
-- PHẦN I: DDL BỔ SUNG CỘT VÀO Hrm_WorkAssignments VÀ Hrm_Employees
-- =========================================================================

-- 1. Hrm_WorkAssignments: PositionId & JobGradeId
IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS 
    WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'Hrm_WorkAssignments' AND COLUMN_NAME = 'PositionId'
)
BEGIN
    ALTER TABLE [dbo].[Hrm_WorkAssignments]
    ADD [PositionId] UNIQUEIDENTIFIER NULL;
    PRINT 'Đã thêm cột PositionId vào Hrm_WorkAssignments.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS 
    WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'Hrm_WorkAssignments' AND COLUMN_NAME = 'JobGradeId'
)
BEGIN
    ALTER TABLE [dbo].[Hrm_WorkAssignments]
    ADD [JobGradeId] UNIQUEIDENTIFIER NULL;
    PRINT 'Đã thêm cột JobGradeId vào Hrm_WorkAssignments.';
END
GO

-- 2. Hrm_Employees: PositionId & JobGradeId
IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS 
    WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'Hrm_Employees' AND COLUMN_NAME = 'PositionId'
)
BEGIN
    ALTER TABLE [dbo].[Hrm_Employees]
    ADD [PositionId] UNIQUEIDENTIFIER NULL;
    PRINT 'Đã thêm cột PositionId vào Hrm_Employees.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS 
    WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'Hrm_Employees' AND COLUMN_NAME = 'JobGradeId'
)
BEGIN
    ALTER TABLE [dbo].[Hrm_Employees]
    ADD [JobGradeId] UNIQUEIDENTIFIER NULL;
    PRINT 'Đã thêm cột JobGradeId vào Hrm_Employees.';
END
GO

-- 3. Tạo Indexes tối ưu tra cứu
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Hrm_WorkAssignments') AND name = 'IX_Hrm_WorkAssignments_PositionId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Hrm_WorkAssignments_PositionId] ON [dbo].[Hrm_WorkAssignments] ([PositionId]);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Hrm_WorkAssignments') AND name = 'IX_Hrm_WorkAssignments_JobGradeId')
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Hrm_WorkAssignments_JobGradeId] ON [dbo].[Hrm_WorkAssignments] ([JobGradeId]);
END
GO

-- =========================================================================
-- PHẦN II: SEED DỮ LIỆU NGUỒN (MASTER DATA CATALOGS & ITEMS)
-- =========================================================================

-- 1. Danh mục Chức vụ / Vị trí công tác (JOB_POSITION)
IF NOT EXISTS (SELECT 1 FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'JOB_POSITION')
BEGIN
    INSERT INTO [dbo].[System_MasterDataCatalogs]
        ([Id], [Code], [Name], [Description], [IsSystem], [CreatedAtUtc], [OwnerModule], [ScopePolicy], [IsActive])
    VALUES
        (NEWID(), 'JOB_POSITION', N'Chức vụ / Vị trí công tác',
         N'Danh mục chức vụ và vị trí công tác của cán bộ nhân viên (Tư vấn, Xử lý hồ sơ, Quản lý, Giảng viên...)',
         0, SYSUTCDATETIME(), 'HRM', 'GLOBAL', 1);
    PRINT 'Đã khởi tạo nhóm danh mục JOB_POSITION.';
END
ELSE
BEGIN
    UPDATE [dbo].[System_MasterDataCatalogs]
    SET [Name] = N'Chức vụ / Vị trí công tác',
        [OwnerModule] = 'HRM',
        [IsActive] = 1
    WHERE [Code] = 'JOB_POSITION';
END
GO

-- 2. Danh mục Cấp bậc nhân sự (JOB_GRADE)
IF NOT EXISTS (SELECT 1 FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'JOB_GRADE')
BEGIN
    INSERT INTO [dbo].[System_MasterDataCatalogs]
        ([Id], [Code], [Name], [Description], [IsSystem], [CreatedAtUtc], [OwnerModule], [ScopePolicy], [IsActive])
    VALUES
        (NEWID(), 'JOB_GRADE', N'Cấp bậc nhân sự',
         N'Danh mục phân cấp bậc chuyên môn và quản lý (Intern, Fresher, Junior, Senior, Lead, Manager...)',
         0, SYSUTCDATETIME(), 'HRM', 'GLOBAL', 1);
    PRINT 'Đã khởi tạo nhóm danh mục JOB_GRADE.';
END
ELSE
BEGIN
    UPDATE [dbo].[System_MasterDataCatalogs]
    SET [Name] = N'Cấp bậc nhân sự',
        [OwnerModule] = 'HRM',
        [IsActive] = 1
    WHERE [Code] = 'JOB_GRADE';
END
GO

-- Seed items cho JOB_POSITION
DECLARE @PosCatalogId UNIQUEIDENTIFIER = (
    SELECT TOP 1 [Id] FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'JOB_POSITION'
);

IF @PosCatalogId IS NOT NULL
BEGIN
    DECLARE @PosItems TABLE (
        [Code] NVARCHAR(50),
        [Name] NVARCHAR(200),
        [DisplayOrder] INT
    );

    INSERT INTO @PosItems ([Code], [Name], [DisplayOrder]) VALUES
    ('CEO', N'Tổng Giám đốc / Giám đốc điều hành', 10),
    ('BRANCH_DIRECTOR', N'Giám đốc Chi nhánh', 20),
    ('DEPT_MANAGER', N'Trưởng phòng / Trưởng bộ phận', 30),
    ('DEPT_DEPUTY', N'Phó phòng / Phó bộ phận', 40),
    ('TEAM_LEAD', N'Trưởng nhóm chuyên môn', 50),
    ('SALES_SPECIALIST', N'Chuyên viên Tư vấn Tuyển sinh', 60),
    ('PROCESSING_OFFICER', N'Chuyên viên Xử lý Hồ sơ & Visa', 70),
    ('ACADEMIC_TEACHER', N'Giảng viên đào tạo ngoại ngữ', 80),
    ('HR_SPECIALIST', N'Chuyên viên Nhân sự & Tiền lương', 90),
    ('ACCOUNTANT', N'Kế toán viên', 100),
    ('MARKETING_SPECIALIST', N'Chuyên viên Marketing & Truyền thông', 110),
    ('IT_ADMIN', N'Chuyên viên CNTT & Quản trị hệ thống', 120);

    MERGE [dbo].[System_MasterDataItems] AS target
    USING @PosItems AS src
    ON (target.[CatalogId] = @PosCatalogId AND target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET
            target.[Name] = src.[Name],
            target.[DisplayOrder] = src.[DisplayOrder],
            target.[IsActive] = 1,
            target.[UpdatedAtUtc] = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN
        INSERT ([Id], [CatalogId], [Code], [Name], [DisplayOrder], [IsActive], [CreatedAtUtc])
        VALUES (NEWID(), @PosCatalogId, src.[Code], src.[Name], src.[DisplayOrder], 1, SYSUTCDATETIME());

    PRINT 'Đã cập nhật các giá trị danh mục cho JOB_POSITION.';
END
GO

-- Seed items cho JOB_GRADE
DECLARE @GradeCatalogId UNIQUEIDENTIFIER = (
    SELECT TOP 1 [Id] FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'JOB_GRADE'
);

IF @GradeCatalogId IS NOT NULL
BEGIN
    DECLARE @GradeItems TABLE (
        [Code] NVARCHAR(50),
        [Name] NVARCHAR(200),
        [DisplayOrder] INT
    );

    INSERT INTO @GradeItems ([Code], [Name], [DisplayOrder]) VALUES
    ('LEVEL_1_INTERN', N'Level 1 - Thực tập sinh (Intern)', 10),
    ('LEVEL_2_FRESHER', N'Level 2 - Nhân viên mới / Thử việc (Fresher)', 20),
    ('LEVEL_3_JUNIOR', N'Level 3 - Nhân viên chính thức (Junior)', 30),
    ('LEVEL_4_MIDDLE', N'Level 4 - Chuyên viên bậc trung (Middle)', 40),
    ('LEVEL_5_SENIOR', N'Level 5 - Chuyên viên cao cấp (Senior)', 50),
    ('LEVEL_6_LEAD', N'Level 6 - Trưởng nhóm / Chuyên gia (Lead)', 60),
    ('LEVEL_7_MANAGER', N'Level 7 - Trưởng phòng / Quản lý cấp trung (Manager)', 70),
    ('LEVEL_8_DIRECTOR', N'Level 8 - Giám đốc / Quản lý cấp cao (Director)', 80);

    MERGE [dbo].[System_MasterDataItems] AS target
    USING @GradeItems AS src
    ON (target.[CatalogId] = @GradeCatalogId AND target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET
            target.[Name] = src.[Name],
            target.[DisplayOrder] = src.[DisplayOrder],
            target.[IsActive] = 1,
            target.[UpdatedAtUtc] = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN
        INSERT ([Id], [CatalogId], [Code], [Name], [DisplayOrder], [IsActive], [CreatedAtUtc])
        VALUES (NEWID(), @GradeCatalogId, src.[Code], src.[Name], src.[DisplayOrder], 1, SYSUTCDATETIME());

    PRINT 'Đã cập nhật các giá trị danh mục cho JOB_GRADE.';
END
GO

-- =========================================================================
-- PHẦN III: CẬP NHẬT CÁC STORED PROCEDURES HRM
-- =========================================================================

-- 1. sp_Hrm_WorkAssignment_GetList: Bổ sung wa.PositionId và wa.JobGradeId
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_WorkAssignment_GetList]
    @EmployeeId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SELECT 
        wa.[Id],
        wa.[EmploymentId],
        wa.[EmployeeId],
        wa.[OrgUnitId],
        ou.[Name] AS [OrgUnitName],
        wa.[BusinessUnitId],
        bu.[Name] AS [BusinessUnitName],
        wa.[BranchId],
        br.[Name] AS [BranchName],
        wa.[DepartmentName],
        wa.[TeamName],
        wa.[PositionId],
        wa.[PositionTitle],
        wa.[JobGradeId],
        wa.[JobGrade],
        wa.[ReportingManagerEmployeeId],
        LTRIM(RTRIM(CONCAT(mper.[LastName], ' ', mper.[FirstName]))) AS [ReportingManagerFullName],
        wa.[IsPrimary],
        wa.[EffectiveFrom],
        wa.[EffectiveTo],
        wa.[ChangeReason],
        wa.[CreatedAtUtc]
    FROM [dbo].[Hrm_WorkAssignments] wa
    LEFT JOIN [dbo].[Org_Units] ou ON wa.[OrgUnitId] = ou.[Id]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON wa.[BusinessUnitId] = bu.[Id]
    LEFT JOIN [dbo].[Org_Branches] br ON wa.[BranchId] = br.[Id]
    LEFT JOIN [dbo].[Hrm_Employees] me ON wa.[ReportingManagerEmployeeId] = me.[Id]
    LEFT JOIN [dbo].[Party_Persons] mper ON me.[PartyId] = mper.[PartyId]
    WHERE wa.[EmployeeId] = @EmployeeId
    ORDER BY wa.[EffectiveFrom] DESC, wa.[IsPrimary] DESC;
END;
GO

-- 2. sp_Hrm_Employee_GetDetail360: Bổ sung PositionId, JobGradeId ở master & current assignment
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
        WHERE [EmployeeId] = e.[Id] AND [Status] = 'Active'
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

-- 3. sp_Hrm_Employee_GetPagedList: Bổ sung PositionId, JobGradeId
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
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    WITH FilteredEmployees AS (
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
    )
    SELECT 
        *,
        COUNT(1) OVER() AS [TotalCount]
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

-- 4. sp_Hrm_Employee_GetById: Bổ sung PositionId, JobGradeId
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
    WHERE e.[Id] = @Id AND e.[IsDeleted] = 0;
END;
GO

PRINT '--- Hoàn tất Migration 20261110_0034 thành công ---';
GO
