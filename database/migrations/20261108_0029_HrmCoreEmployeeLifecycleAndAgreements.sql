-- =================================================================================================
-- SHD OneERP Migration: 20261108_0029_HrmCoreEmployeeLifecycleAndAgreements
-- Bounded Context: HRM (Human Resource Management)
-- Module: HRM Core & Employee Lifecycle (HRM-EP02..06)
-- Target: Multi-Employment, Work Assignments, Contracts, Compensation, Addresses, Lifecycle Events
-- Author: Solution & Database Architects
-- Note: Hand-written, idempotent, adheres to .cursor/rules/10-migration-workflow.mdc
-- =================================================================================================

SET NOCOUNT ON;

-- -------------------------------------------------------------------------------------------------
-- 1. BẢNG Hrm_Employments: QUAN HỆ LAO ĐỘNG VỚI TỪNG PHÁP NHÂN
-- -------------------------------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Hrm_Employments')
BEGIN
    CREATE TABLE [dbo].[Hrm_Employments] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_Employments_Id DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [EmploymentCode] NVARCHAR(50) NULL,
        [EmploymentType] NVARCHAR(50) NOT NULL CONSTRAINT DF_Hrm_Employments_Type DEFAULT 'FullTime', -- FullTime, PartTime, Probation, Contractor
        [Status] NVARCHAR(30) NOT NULL CONSTRAINT DF_Hrm_Employments_Status DEFAULT 'Active',         -- Active, Probation, OnLeave, Terminated
        [StartDate] DATE NOT NULL,
        [EndDate] DATE NULL,
        [ProbationEndDate] DATE NULL,
        [TerminationReason] NVARCHAR(500) NULL,
        [IsPrimary] BIT NOT NULL CONSTRAINT DF_Hrm_Employments_IsPrimary DEFAULT 1,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_Employments_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_Employments] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Hrm_Employments_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Hrm_Employments_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id])
    );

    CREATE NONCLUSTERED INDEX [IX_Hrm_Employments_EmployeeId] ON [dbo].[Hrm_Employments] ([EmployeeId]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_Employments_LegalEntityId] ON [dbo].[Hrm_Employments] ([LegalEntityId]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_Employments_Status] ON [dbo].[Hrm_Employments] ([Status]);
END;

-- -------------------------------------------------------------------------------------------------
-- 2. BẢNG Hrm_WorkAssignments: LỊCH SỬ PHÂN CÔNG CÔNG TÁC & TUYẾN BÁO CÁO THEO THỜI GIAN
-- -------------------------------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Hrm_WorkAssignments')
BEGIN
    CREATE TABLE [dbo].[Hrm_WorkAssignments] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_WorkAssignments_Id DEFAULT NEWSEQUENTIALID(),
        [EmploymentId] UNIQUEIDENTIFIER NOT NULL,
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [BusinessUnitId] UNIQUEIDENTIFIER NULL,
        [BranchId] UNIQUEIDENTIFIER NULL,
        [DepartmentName] NVARCHAR(100) NOT NULL,
        [TeamName] NVARCHAR(100) NULL,
        [PositionTitle] NVARCHAR(100) NOT NULL,
        [JobGrade] NVARCHAR(50) NULL,
        [ReportingManagerEmployeeId] UNIQUEIDENTIFIER NULL,
        [IsPrimary] BIT NOT NULL CONSTRAINT DF_Hrm_WorkAssignments_IsPrimary DEFAULT 1,
        [EffectiveFrom] DATE NOT NULL,
        [EffectiveTo] DATE NULL,
        [ChangeReason] NVARCHAR(200) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_WorkAssignments_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_WorkAssignments] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Hrm_WorkAssignments_Employment] FOREIGN KEY ([EmploymentId]) REFERENCES [dbo].[Hrm_Employments] ([Id]),
        CONSTRAINT [FK_Hrm_WorkAssignments_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Hrm_WorkAssignments_BusinessUnit] FOREIGN KEY ([BusinessUnitId]) REFERENCES [dbo].[Org_BusinessUnits] ([Id]),
        CONSTRAINT [FK_Hrm_WorkAssignments_Branch] FOREIGN KEY ([BranchId]) REFERENCES [dbo].[Org_Branches] ([Id]),
        CONSTRAINT [FK_Hrm_WorkAssignments_Manager] FOREIGN KEY ([ReportingManagerEmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id])
    );

    CREATE NONCLUSTERED INDEX [IX_Hrm_WorkAssignments_EmploymentId] ON [dbo].[Hrm_WorkAssignments] ([EmploymentId]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_WorkAssignments_EmployeeId] ON [dbo].[Hrm_WorkAssignments] ([EmployeeId]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_WorkAssignments_EffectiveDates] ON [dbo].[Hrm_WorkAssignments] ([EffectiveFrom], [EffectiveTo]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_WorkAssignments_Manager] ON [dbo].[Hrm_WorkAssignments] ([ReportingManagerEmployeeId]);
END;

-- -------------------------------------------------------------------------------------------------
-- 3. BẢNG Hrm_EmploymentContracts: HỢP ĐỒNG LAO ĐỘNG (BẤT BIẾN KHI ĐÃ KÝ)
-- -------------------------------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Hrm_EmploymentContracts')
BEGIN
    CREATE TABLE [dbo].[Hrm_EmploymentContracts] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_Contracts_Id DEFAULT NEWSEQUENTIALID(),
        [EmploymentId] UNIQUEIDENTIFIER NOT NULL,
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [ContractNumber] NVARCHAR(100) NOT NULL,
        [ContractType] NVARCHAR(50) NOT NULL CONSTRAINT DF_Hrm_Contracts_Type DEFAULT 'DefinitePeriod', -- DefinitePeriod, IndefinitePeriod, ProbationAgreement
        [SignDate] DATE NOT NULL,
        [EffectiveFrom] DATE NOT NULL,
        [EffectiveTo] DATE NULL,
        [SignerRepresentativeName] NVARCHAR(150) NULL,
        [DocumentId] UNIQUEIDENTIFIER NULL,
        [Status] NVARCHAR(30) NOT NULL CONSTRAINT DF_Hrm_Contracts_Status DEFAULT 'Signed',             -- Draft, Signed, Effective, Expired, Terminated
        [Notes] NVARCHAR(1000) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_Contracts_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_EmploymentContracts] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Hrm_Contracts_Employment] FOREIGN KEY ([EmploymentId]) REFERENCES [dbo].[Hrm_Employments] ([Id]),
        CONSTRAINT [FK_Hrm_Contracts_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Hrm_Contracts_Document] FOREIGN KEY ([DocumentId]) REFERENCES [dbo].[Doc_Documents] ([Id])
    );

    CREATE UNIQUE NONCLUSTERED INDEX [UQ_Hrm_Contracts_ContractNumber] ON [dbo].[Hrm_EmploymentContracts] ([ContractNumber]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_Contracts_EmploymentId] ON [dbo].[Hrm_EmploymentContracts] ([EmploymentId]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_Contracts_EmployeeId] ON [dbo].[Hrm_EmploymentContracts] ([EmployeeId]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_Contracts_Status] ON [dbo].[Hrm_EmploymentContracts] ([Status]);
END;

-- -------------------------------------------------------------------------------------------------
-- 4. BẢNG Hrm_ContractAmendments: PHỤ LỤC HỢP ĐỒNG LAO ĐỘNG
-- -------------------------------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Hrm_ContractAmendments')
BEGIN
    CREATE TABLE [dbo].[Hrm_ContractAmendments] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_Amendments_Id DEFAULT NEWSEQUENTIALID(),
        [ContractId] UNIQUEIDENTIFIER NOT NULL,
        [AmendmentNumber] NVARCHAR(100) NOT NULL,
        [SignDate] DATE NOT NULL,
        [EffectiveFrom] DATE NOT NULL,
        [ContentSummary] NVARCHAR(1000) NOT NULL,
        [DocumentId] UNIQUEIDENTIFIER NULL,
        [Status] NVARCHAR(30) NOT NULL CONSTRAINT DF_Hrm_Amendments_Status DEFAULT 'Signed', -- Draft, Signed, Effective
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_Amendments_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_ContractAmendments] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Hrm_Amendments_Contract] FOREIGN KEY ([ContractId]) REFERENCES [dbo].[Hrm_EmploymentContracts] ([Id]),
        CONSTRAINT [FK_Hrm_Amendments_Document] FOREIGN KEY ([DocumentId]) REFERENCES [dbo].[Doc_Documents] ([Id])
    );

    CREATE NONCLUSTERED INDEX [IX_Hrm_Amendments_ContractId] ON [dbo].[Hrm_ContractAmendments] ([ContractId]);
END;

-- -------------------------------------------------------------------------------------------------
-- 5. BẢNG Hrm_CompensationPackages & Hrm_CompensationComponents: LƯƠNG & PHỤ CẤP CÓ HIỆU LỰC
-- -------------------------------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Hrm_CompensationPackages')
BEGIN
    CREATE TABLE [dbo].[Hrm_CompensationPackages] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_CompPackages_Id DEFAULT NEWSEQUENTIALID(),
        [EmploymentId] UNIQUEIDENTIFIER NOT NULL,
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [PackageName] NVARCHAR(150) NOT NULL,
        [Currency] NVARCHAR(10) NOT NULL CONSTRAINT DF_Hrm_CompPackages_Currency DEFAULT 'VND',
        [EffectiveFrom] DATE NOT NULL,
        [EffectiveTo] DATE NULL,
        [Status] NVARCHAR(30) NOT NULL CONSTRAINT DF_Hrm_CompPackages_Status DEFAULT 'Approved', -- Draft, Approved, Inactive
        [ApprovedByUserId] UNIQUEIDENTIFIER NULL,
        [ApprovalDate] DATE NULL,
        [ChangeReason] NVARCHAR(500) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_CompPackages_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_CompensationPackages] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Hrm_CompPackages_Employment] FOREIGN KEY ([EmploymentId]) REFERENCES [dbo].[Hrm_Employments] ([Id]),
        CONSTRAINT [FK_Hrm_CompPackages_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Hrm_CompPackages_Approver] FOREIGN KEY ([ApprovedByUserId]) REFERENCES [dbo].[Identity_Users] ([Id])
    );

    CREATE NONCLUSTERED INDEX [IX_Hrm_CompPackages_EmploymentId] ON [dbo].[Hrm_CompensationPackages] ([EmploymentId]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_CompPackages_EmployeeId] ON [dbo].[Hrm_CompensationPackages] ([EmployeeId]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_CompPackages_Status] ON [dbo].[Hrm_CompensationPackages] ([Status]);
END;

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Hrm_CompensationComponents')
BEGIN
    CREATE TABLE [dbo].[Hrm_CompensationComponents] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_CompComponents_Id DEFAULT NEWSEQUENTIALID(),
        [PackageId] UNIQUEIDENTIFIER NOT NULL,
        [ComponentType] NVARCHAR(50) NOT NULL, -- BaseSalary, PositionAllowance, PhoneAllowance, TransportAllowance, MealAllowance, Other
        [ComponentName] NVARCHAR(100) NOT NULL,
        [Amount] DECIMAL(18, 2) NOT NULL CONSTRAINT DF_Hrm_CompComponents_Amount DEFAULT 0,
        [Frequency] NVARCHAR(30) NOT NULL CONSTRAINT DF_Hrm_CompComponents_Frequency DEFAULT 'Monthly', -- Monthly, Quarterly, Annual
        [IsTaxable] BIT NOT NULL CONSTRAINT DF_Hrm_CompComponents_IsTaxable DEFAULT 1,
        [Notes] NVARCHAR(500) NULL,
        CONSTRAINT [PK_Hrm_CompensationComponents] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Hrm_CompComponents_Package] FOREIGN KEY ([PackageId]) REFERENCES [dbo].[Hrm_CompensationPackages] ([Id]) ON DELETE CASCADE
    );

    CREATE NONCLUSTERED INDEX [IX_Hrm_CompComponents_PackageId] ON [dbo].[Hrm_CompensationComponents] ([PackageId]);
END;

-- -------------------------------------------------------------------------------------------------
-- 6. BẢNG Hrm_EmployeeAddresses: ĐỊA CHỈ CƯ TRÚ & LIÊN HỆ KHẨN CẤP
-- -------------------------------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Hrm_EmployeeAddresses')
BEGIN
    CREATE TABLE [dbo].[Hrm_EmployeeAddresses] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_EmpAddresses_Id DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [AddressType] NVARCHAR(30) NOT NULL, -- PermanentResidence, TemporaryResidence, CurrentContact, EmergencyContact
        [ProvinceUnitId] UNIQUEIDENTIFIER NULL,
        [WardUnitId] UNIQUEIDENTIFIER NULL,
        [AddressLine] NVARCHAR(300) NOT NULL,
        [ContactPersonName] NVARCHAR(150) NULL,
        [ContactPhoneNumber] NVARCHAR(50) NULL,
        [Relationship] NVARCHAR(50) NULL,
        [IsPrimary] BIT NOT NULL CONSTRAINT DF_Hrm_EmpAddresses_IsPrimary DEFAULT 1,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_EmpAddresses_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_Hrm_EmployeeAddresses] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Hrm_EmpAddresses_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Hrm_EmpAddresses_Province] FOREIGN KEY ([ProvinceUnitId]) REFERENCES [dbo].[System_GeographyUnits] ([Id]),
        CONSTRAINT [FK_Hrm_EmpAddresses_Ward] FOREIGN KEY ([WardUnitId]) REFERENCES [dbo].[System_GeographyUnits] ([Id])
    );

    CREATE NONCLUSTERED INDEX [IX_Hrm_EmpAddresses_EmployeeId] ON [dbo].[Hrm_EmployeeAddresses] ([EmployeeId]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_EmpAddresses_Type] ON [dbo].[Hrm_EmployeeAddresses] ([AddressType]);
END;

-- -------------------------------------------------------------------------------------------------
-- 7. BẢNG Hrm_EmploymentEvents: SỔ CÁI SỰ KIỆN VÒNG ĐỜI (APPEND-ONLY LIFECYCLE LEDGER)
-- -------------------------------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Hrm_EmploymentEvents')
BEGIN
    CREATE TABLE [dbo].[Hrm_EmploymentEvents] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_EmpEvents_Id DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [EmploymentId] UNIQUEIDENTIFIER NULL,
        [EventCode] NVARCHAR(50) NOT NULL, -- HIRED, PROBATION_PASSED, TRANSFERRED, PROMOTED, DEMOTED, MANAGER_CHANGED, COMPENSATION_CHANGED, TERMINATED, REHIRED
        [EffectiveDate] DATE NOT NULL,
        [DecisionNumber] NVARCHAR(100) NULL,
        [OldSnapshotJson] NVARCHAR(MAX) NULL,
        [NewSnapshotJson] NVARCHAR(MAX) NULL,
        [Reason] NVARCHAR(500) NULL,
        [ActorUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_EmpEvents_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Hrm_EmploymentEvents] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Hrm_EmpEvents_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Hrm_EmpEvents_Employment] FOREIGN KEY ([EmploymentId]) REFERENCES [dbo].[Hrm_Employments] ([Id]),
        CONSTRAINT [FK_Hrm_EmpEvents_Actor] FOREIGN KEY ([ActorUserId]) REFERENCES [dbo].[Identity_Users] ([Id])
    );

    CREATE NONCLUSTERED INDEX [IX_Hrm_EmpEvents_EmployeeId] ON [dbo].[Hrm_EmploymentEvents] ([EmployeeId]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_EmpEvents_EventCode] ON [dbo].[Hrm_EmploymentEvents] ([EventCode]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_EmpEvents_EffectiveDate] ON [dbo].[Hrm_EmploymentEvents] ([EffectiveDate]);
END;

-- -------------------------------------------------------------------------------------------------
-- 8. BẢNG Hrm_KpiCommitments: CAM KẾT CHỈ TIÊU CÔNG TÁC (TÁCH KHỎI PENALTY ENGINE)
-- -------------------------------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Hrm_KpiCommitments')
BEGIN
    CREATE TABLE [dbo].[Hrm_KpiCommitments] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_KpiCommitments_Id DEFAULT NEWSEQUENTIALID(),
        [EmploymentId] UNIQUEIDENTIFIER NOT NULL,
        [Period] NVARCHAR(50) NOT NULL, -- 2026-Q1, 2026-Q2, 2026-M11...
        [TargetMetric] NVARCHAR(100) NOT NULL,
        [TargetValue] DECIMAL(18, 2) NOT NULL,
        [ActualValue] DECIMAL(18, 2) NULL,
        [Weight] DECIMAL(5, 2) NOT NULL CONSTRAINT DF_Hrm_KpiCommitments_Weight DEFAULT 1.0,
        [Status] NVARCHAR(30) NOT NULL CONSTRAINT DF_Hrm_KpiCommitments_Status DEFAULT 'Committed', -- Committed, Evaluated, Closed
        [Notes] NVARCHAR(500) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_KpiCommitments_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        CONSTRAINT [PK_Hrm_KpiCommitments] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [FK_Hrm_KpiCommitments_Employment] FOREIGN KEY ([EmploymentId]) REFERENCES [dbo].[Hrm_Employments] ([Id])
    );

    CREATE NONCLUSTERED INDEX [IX_Hrm_KpiCommitments_EmploymentId] ON [dbo].[Hrm_KpiCommitments] ([EmploymentId]);
    CREATE NONCLUSTERED INDEX [IX_Hrm_KpiCommitments_Period] ON [dbo].[Hrm_KpiCommitments] ([Period]);
END;

-- -------------------------------------------------------------------------------------------------
-- 9. IDEMPOTENT DATA BACKFILL CHO NHÂN SỰ HIỆN HỮU (TỪ Hrm_Employees)
-- -------------------------------------------------------------------------------------------------
BEGIN TRANSACTION;
BEGIN TRY
    -- 9.1 Backfill Hrm_Employments cho mỗi nhân sự chưa có Employment
    INSERT INTO [dbo].[Hrm_Employments] (
        [EmployeeId], [LegalEntityId], [EmploymentCode], [EmploymentType], [Status], [StartDate], [IsPrimary], [CreatedAtUtc]
    )
    SELECT 
        e.[Id],
        e.[LegalEntityId],
        CONCAT('EMP-REL-', e.[EmployeeCode]),
        ISNULL(e.[EmploymentType], 'FullTime'),
        ISNULL(e.[Status], 'Active'),
        ISNULL(e.[JoinedDate], CAST(e.[CreatedAtUtc] AS DATE)),
        1,
        SYSUTCDATETIME()
    FROM [dbo].[Hrm_Employees] e
    WHERE NOT EXISTS (
        SELECT 1 FROM [dbo].[Hrm_Employments] emp WHERE emp.[EmployeeId] = e.[Id]
    );

    -- 9.2 Backfill Hrm_WorkAssignments (Primary assignment) cho mỗi Employment vừa tạo
    INSERT INTO [dbo].[Hrm_WorkAssignments] (
        [EmploymentId], [EmployeeId], [BusinessUnitId], [BranchId], [DepartmentName], [PositionTitle],
        [ReportingManagerEmployeeId], [IsPrimary], [EffectiveFrom], [ChangeReason], [CreatedAtUtc]
    )
    SELECT 
        emp.[Id],
        e.[Id],
        e.[BusinessUnitId],
        e.[BranchId],
        ISNULL(e.[Department], N'Chung'),
        ISNULL(e.[JobTitle], N'Nhân viên'),
        e.[DirectManagerEmployeeId],
        1,
        emp.[StartDate],
        N'Khởi tạo hồ sơ ban đầu',
        SYSUTCDATETIME()
    FROM [dbo].[Hrm_Employments] emp
    INNER JOIN [dbo].[Hrm_Employees] e ON emp.[EmployeeId] = e.[Id]
    WHERE NOT EXISTS (
        SELECT 1 FROM [dbo].[Hrm_WorkAssignments] wa WHERE wa.[EmploymentId] = emp.[Id]
    );

    -- 9.3 Backfill Hrm_EmploymentEvents (Sự kiện HIRED ban đầu)
    INSERT INTO [dbo].[Hrm_EmploymentEvents] (
        [EmployeeId], [EmploymentId], [EventCode], [EffectiveDate], [Reason], [CreatedAtUtc]
    )
    SELECT 
        emp.[EmployeeId],
        emp.[Id],
        'HIRED',
        emp.[StartDate],
        N'Tiếp nhận công tác nhân sự ban đầu',
        SYSUTCDATETIME()
    FROM [dbo].[Hrm_Employments] emp
    WHERE NOT EXISTS (
        SELECT 1 FROM [dbo].[Hrm_EmploymentEvents] ee 
        WHERE ee.[EmploymentId] = emp.[Id] AND ee.[EventCode] = 'HIRED'
    );

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- -------------------------------------------------------------------------------------------------
-- 10. PHÂN QUYỀN GBAC NÂNG CAO: PII, CONTRACT, COMPENSATION, LIFECYCLE
-- -------------------------------------------------------------------------------------------------
DECLARE @NewPermissions TABLE (
    [Code] NVARCHAR(100),
    [Name] NVARCHAR(200),
    [Module] NVARCHAR(50),
    [Description] NVARCHAR(500)
);

INSERT INTO @NewPermissions ([Code], [Name], [Module], [Description]) VALUES
('hrm.employee.pii.view',       N'Xem thông tin định danh & CCCD nhạy cảm',     'HRM', N'Quyền truy cập số CCCD, ngày cấp, nơi cấp và địa chỉ cư trú đầy đủ'),
('hrm.employee.pii.edit',       N'Cập nhật thông tin định danh & CCCD',         'HRM', N'Quyền chỉnh sửa CCCD và địa chỉ cư trú'),
('hrm.employment.view',         N'Xem quan hệ lao động & phân công',           'HRM', N'Quyền xem chi tiết các pháp nhân và lịch sử phân công công tác'),
('hrm.employment.manage',       N'Quản lý quan hệ lao động & điều chuyển',      'HRM', N'Quyền bổ nhiệm, điều chuyển và quản lý quan hệ làm việc với pháp nhân'),
('hrm.contract.view',           N'Xem hợp đồng lao động & phụ lục',            'HRM', N'Quyền xem chi tiết hợp đồng và phụ lục đã ký'),
('hrm.contract.manage',         N'Quản lý hợp đồng lao động & phụ lục',        'HRM', N'Quyền soạn thảo, ký kết, thay thế hợp đồng và phụ lục lao động'),
('hrm.compensation.view',       N'Xem thỏa thuận lương & phụ cấp (Bảo mật)',   'HRM', N'Quyền đặc biệt xem gói thu nhập, mức lương và phụ cấp của nhân sự'),
('hrm.compensation.manage',     N'Quản lý & Điều chỉnh mức lương, phụ cấp',    'HRM', N'Quyền đề xuất và phê duyệt thay đổi gói lương, phụ cấp'),
('hrm.lifecycle.terminate',     N'Đề xuất chấm dứt hợp đồng / thôi việc',       'HRM', N'Quyền lập đề xuất kết thúc công tác và bàn giao công việc'),
('hrm.lifecycle.approve',       N'Phê duyệt quyết định thôi việc',             'HRM', N'Quyền phê duyệt thôi việc và kích hoạt quy trình thu hồi quyền'),
('hrm.kpi.view',                N'Xem cam kết & kết quả KPI',                  'HRM', N'Quyền tra cứu chỉ tiêu KPI và kết quả thực hiện'),
('hrm.kpi.manage',              N'Quản lý cam kết chỉ tiêu KPI',               'HRM', N'Quyền thiết lập mục tiêu và kỳ đánh giá KPI');

MERGE [dbo].[Identity_Permissions] AS target
USING @NewPermissions AS source
ON target.[Code] = source.[Code]
WHEN MATCHED THEN
    UPDATE SET 
        target.[Name] = source.[Name],
        target.[Module] = source.[Module],
        target.[Description] = source.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Module], [Description], [CreatedAtUtc])
    VALUES (NEWID(), source.[Code], source.[Name], source.[Module], source.[Description], SYSUTCDATETIME());

-- Gán toàn bộ quyền mới cho nhóm SYS_ADMIN
DECLARE @AdminGroupId UNIQUEIDENTIFIER = 'A0000000-0000-0000-0000-000000000001';
IF EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroups] WHERE [Id] = @AdminGroupId)
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT 
        @AdminGroupId,
        p.[Id],
        SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Module] = 'HRM'
      AND NOT EXISTS (
          SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
          WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]
      );
END;
GO

-- -------------------------------------------------------------------------------------------------
-- 11. STORED PROCEDURES ĐẶC TẢ READ-SIDE CHO EMPLOYEE 360 & AS-OF-DATE
-- -------------------------------------------------------------------------------------------------

-- 11.1. sp_Hrm_Employee_GetDetail360: Truy vấn toàn diện hồ sơ nhân sự 360°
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
        wa.[BusinessUnitId],
        bu.[Name] AS [BusinessUnitName],
        wa.[BranchId],
        br.[Name] AS [BranchName],
        wa.[DepartmentName],
        wa.[TeamName],
        wa.[PositionTitle],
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

-- 11.2. sp_Hrm_WorkAssignment_GetList: Danh sách phân công công tác
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_WorkAssignment_GetList]
    @EmployeeId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SELECT 
        wa.[Id],
        wa.[EmploymentId],
        wa.[EmployeeId],
        wa.[BusinessUnitId],
        bu.[Name] AS [BusinessUnitName],
        wa.[BranchId],
        br.[Name] AS [BranchName],
        wa.[DepartmentName],
        wa.[TeamName],
        wa.[PositionTitle],
        wa.[JobGrade],
        wa.[ReportingManagerEmployeeId],
        CONCAT(mper.[LastName], ' ', mper.[FirstName]) AS [ReportingManagerFullName],
        wa.[IsPrimary],
        wa.[EffectiveFrom],
        wa.[EffectiveTo],
        wa.[ChangeReason],
        wa.[CreatedAtUtc]
    FROM [dbo].[Hrm_WorkAssignments] wa
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON wa.[BusinessUnitId] = bu.[Id]
    LEFT JOIN [dbo].[Org_Branches] br ON wa.[BranchId] = br.[Id]
    LEFT JOIN [dbo].[Hrm_Employees] me ON wa.[ReportingManagerEmployeeId] = me.[Id]
    LEFT JOIN [dbo].[Party_Persons] mper ON me.[PartyId] = mper.[PartyId]
    WHERE wa.[EmployeeId] = @EmployeeId
    ORDER BY wa.[EffectiveFrom] DESC, wa.[IsPrimary] DESC;
END;
GO

-- 11.3. sp_Hrm_Compensation_GetListByEmployeeId: Lấy danh sách gói lương và thành phần (Protected)
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Compensation_GetListByEmployeeId]
    @EmployeeId UNIQUEIDENTIFIER,
    @CanViewCompensation BIT = 0
AS
BEGIN
    SET NOCOUNT ON;

    IF @CanViewCompensation = 0
    BEGIN
        RAISERROR('UNAUTHORIZED_ACCESS: Bạn không có quyền xem thông tin tiền lương và phụ cấp (hrm.compensation.view).', 16, 1);
        RETURN;
    END;

    -- Result 1: Packages
    SELECT 
        cp.[Id],
        cp.[EmploymentId],
        cp.[PackageName],
        cp.[Currency],
        cp.[EffectiveFrom],
        cp.[EffectiveTo],
        cp.[Status],
        cp.[ApprovedByUserId],
        u.[Username] AS [ApprovedByUsername],
        cp.[ApprovalDate],
        cp.[ChangeReason],
        cp.[CreatedAtUtc]
    FROM [dbo].[Hrm_CompensationPackages] cp
    LEFT JOIN [dbo].[Identity_Users] u ON cp.[ApprovedByUserId] = u.[Id]
    WHERE cp.[EmployeeId] = @EmployeeId
    ORDER BY cp.[EffectiveFrom] DESC;

    -- Result 2: Components of all packages
    SELECT 
        cc.[Id],
        cc.[PackageId],
        cc.[ComponentType],
        cc.[ComponentName],
        cc.[Amount],
        cc.[Frequency],
        cc.[IsTaxable],
        cc.[Notes]
    FROM [dbo].[Hrm_CompensationComponents] cc
    INNER JOIN [dbo].[Hrm_CompensationPackages] cp ON cc.[PackageId] = cp.[Id]
    WHERE cp.[EmployeeId] = @EmployeeId
    ORDER BY cc.[ComponentType], cc.[Amount] DESC;
END;
GO

-- 11.4. sp_Hrm_Employee_AsOfDate: Truy vấn nhân viên và phân công tại thời điểm bất kỳ
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_AsOfDate]
    @AsOfDate DATE,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @DepartmentName NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT 
        e.[Id] AS [EmployeeId],
        e.[EmployeeCode],
        CONCAT(per.[LastName], ' ', per.[FirstName]) AS [FullName],
        emp.[Id] AS [EmploymentId],
        emp.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        wa.[Id] AS [WorkAssignmentId],
        wa.[DepartmentName],
        wa.[TeamName],
        wa.[PositionTitle],
        wa.[JobGrade],
        wa.[ReportingManagerEmployeeId],
        CONCAT(mper.[LastName], ' ', mper.[FirstName]) AS [ReportingManagerFullName],
        wa.[EffectiveFrom],
        wa.[EffectiveTo],
        emp.[Status] AS [EmploymentStatus]
    FROM [dbo].[Hrm_Employees] e
    INNER JOIN [dbo].[Party_Persons] per ON e.[PartyId] = per.[PartyId]
    INNER JOIN [dbo].[Hrm_Employments] emp ON emp.[EmployeeId] = e.[Id]
        AND emp.[StartDate] <= @AsOfDate
        AND (emp.[EndDate] IS NULL OR emp.[EndDate] >= @AsOfDate)
    INNER JOIN [dbo].[Org_LegalEntities] le ON emp.[LegalEntityId] = le.[Id]
    INNER JOIN [dbo].[Hrm_WorkAssignments] wa ON wa.[EmploymentId] = emp.[Id]
        AND wa.[IsPrimary] = 1
        AND wa.[EffectiveFrom] <= @AsOfDate
        AND (wa.[EffectiveTo] IS NULL OR wa.[EffectiveTo] >= @AsOfDate)
    LEFT JOIN [dbo].[Hrm_Employees] me ON wa.[ReportingManagerEmployeeId] = me.[Id]
    LEFT JOIN [dbo].[Party_Persons] mper ON me.[PartyId] = mper.[PartyId]
    WHERE (@LegalEntityId IS NULL OR emp.[LegalEntityId] = @LegalEntityId)
      AND (@DepartmentName IS NULL OR wa.[DepartmentName] = @DepartmentName)
    ORDER BY wa.[DepartmentName], e.[EmployeeCode];
END;
GO
