-- =========================================================================
-- MIGRATION: 20261116_0044_HrmSetupFoundationCatalogs.sql
-- Module: HRM — Thiết lập danh mục nền (S1)
-- Nguồn nghiệp vụ: docs/hrm/HRM_ORG_AND_CATALOG_SETUP_SPEC_V1.md (mục 6, 7, 9, 10; DEC-ORG-01, 08, 11)
-- Mô tả:
--   1. Bảng danh mục: Hrm_EmploymentTypes, Hrm_ContractTypes, Hrm_ContractAmendmentTypes,
--      Hrm_TerminationReasonGroups, Hrm_TerminationReasons, Hrm_Generations, Hrm_AgeBands.
--      Phạm vi (DEC-ORG-01): LegalEntityId NULL = dùng chung tập đoàn; có giá trị = mục riêng của pháp nhân.
--      Mã duy nhất giữa mục chung và mục riêng được kiểm soát ở tầng service; DB giữ unique theo (phạm vi, Code).
--   2. Seed dữ liệu mẫu (IsSystem = 1 cho mục mà nghiệp vụ hệ thống phụ thuộc).
--      Tham số pháp lý (MaxMonths, MaxRenewals, MaxProbationDays) để TBD — chờ Pháp chế xác nhận.
--   3. SP đọc: sp_Hrm_Setup_{Catalog}_GetList.
--   4. Quyền hrm.setup_catalog.view / hrm.setup_catalog.manage + cấp ADMINISTRATORS + feature registry.
-- Safety: Idempotent, không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
GO

-- =========================================================================
-- PHẦN 1: BẢNG
-- =========================================================================

-- 1.1 Loại hình lao động
IF OBJECT_ID('dbo.Hrm_EmploymentTypes', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_EmploymentTypes] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_EmploymentTypes_Id DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_EmploymentTypes_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_EmploymentTypes_IsActive DEFAULT 1,
        [IsSystem] BIT NOT NULL CONSTRAINT DF_Hrm_EmploymentTypes_IsSystem DEFAULT 0,
        [RequiresLaborContract] BIT NOT NULL CONSTRAINT DF_Hrm_EmploymentTypes_ReqLabor DEFAULT 1,
        [SocialInsuranceApplicable] BIT NOT NULL CONSTRAINT DF_Hrm_EmploymentTypes_SI DEFAULT 1,
        [CountsInHeadcount] BIT NOT NULL CONSTRAINT DF_Hrm_EmploymentTypes_Headcount DEFAULT 1,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_EmploymentTypes_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_EmploymentTypes] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_EmploymentTypes_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id])
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_EmploymentTypes_Global_Code] ON [dbo].[Hrm_EmploymentTypes] ([Code]) WHERE [LegalEntityId] IS NULL;
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_EmploymentTypes_LE_Code] ON [dbo].[Hrm_EmploymentTypes] ([LegalEntityId], [Code]) WHERE [LegalEntityId] IS NOT NULL;
END;
GO

-- 1.2 Loại hợp đồng (DEC-ORG-11: cờ IsProbation)
IF OBJECT_ID('dbo.Hrm_ContractTypes', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_ContractTypes] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_ContractTypes_Id DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_ContractTypes_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_ContractTypes_IsActive DEFAULT 1,
        [IsSystem] BIT NOT NULL CONSTRAINT DF_Hrm_ContractTypes_IsSystem DEFAULT 0,
        [LegalCategory] NVARCHAR(30) NOT NULL, -- LaborContract, ProbationAgreement, ServiceContract, InternshipAgreement, Other
        [IsProbation] BIT NOT NULL CONSTRAINT DF_Hrm_ContractTypes_IsProbation DEFAULT 0,
        [HasFixedTerm] BIT NOT NULL CONSTRAINT DF_Hrm_ContractTypes_HasFixedTerm DEFAULT 1,
        [MinMonths] INT NULL,
        [MaxMonths] INT NULL,
        [MaxRenewals] INT NULL,
        [MaxProbationDays] INT NULL,
        [SocialInsuranceApplicable] BIT NOT NULL CONSTRAINT DF_Hrm_ContractTypes_SI DEFAULT 1,
        [NumberingPattern] NVARCHAR(100) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_ContractTypes_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_ContractTypes] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_ContractTypes_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [CK_Hrm_ContractTypes_LegalCategory] CHECK ([LegalCategory] IN ('LaborContract', 'ProbationAgreement', 'ServiceContract', 'InternshipAgreement', 'Other')),
        CONSTRAINT [CK_Hrm_ContractTypes_Months] CHECK ([MinMonths] IS NULL OR [MaxMonths] IS NULL OR [MinMonths] <= [MaxMonths])
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_ContractTypes_Global_Code] ON [dbo].[Hrm_ContractTypes] ([Code]) WHERE [LegalEntityId] IS NULL;
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_ContractTypes_LE_Code] ON [dbo].[Hrm_ContractTypes] ([LegalEntityId], [Code]) WHERE [LegalEntityId] IS NOT NULL;
END;
GO

-- 1.3 Loại phụ lục hợp đồng
IF OBJECT_ID('dbo.Hrm_ContractAmendmentTypes', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_ContractAmendmentTypes] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_ContractAmendmentTypes_Id DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_ContractAmendmentTypes_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_ContractAmendmentTypes_IsActive DEFAULT 1,
        [IsSystem] BIT NOT NULL CONSTRAINT DF_Hrm_ContractAmendmentTypes_IsSystem DEFAULT 0,
        [RequiresCompensationPackage] BIT NOT NULL CONSTRAINT DF_Hrm_ContractAmendmentTypes_ReqComp DEFAULT 0,
        [RequiresDecision] BIT NOT NULL CONSTRAINT DF_Hrm_ContractAmendmentTypes_ReqDecision DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_ContractAmendmentTypes_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_ContractAmendmentTypes] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_ContractAmendmentTypes_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id])
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_ContractAmendmentTypes_Global_Code] ON [dbo].[Hrm_ContractAmendmentTypes] ([Code]) WHERE [LegalEntityId] IS NULL;
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_ContractAmendmentTypes_LE_Code] ON [dbo].[Hrm_ContractAmendmentTypes] ([LegalEntityId], [Code]) WHERE [LegalEntityId] IS NOT NULL;
END;
GO

-- 1.4 Nhóm lý do nghỉ việc
IF OBJECT_ID('dbo.Hrm_TerminationReasonGroups', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_TerminationReasonGroups] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_TerminationReasonGroups_Id DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_TerminationReasonGroups_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_TerminationReasonGroups_IsActive DEFAULT 1,
        [IsSystem] BIT NOT NULL CONSTRAINT DF_Hrm_TerminationReasonGroups_IsSystem DEFAULT 0,
        [Nature] NVARCHAR(20) NOT NULL, -- Voluntary, Involuntary, Neutral
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_TerminationReasonGroups_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_TerminationReasonGroups] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_TerminationReasonGroups_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [CK_Hrm_TerminationReasonGroups_Nature] CHECK ([Nature] IN ('Voluntary', 'Involuntary', 'Neutral'))
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_TerminationReasonGroups_Global_Code] ON [dbo].[Hrm_TerminationReasonGroups] ([Code]) WHERE [LegalEntityId] IS NULL;
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_TerminationReasonGroups_LE_Code] ON [dbo].[Hrm_TerminationReasonGroups] ([LegalEntityId], [Code]) WHERE [LegalEntityId] IS NOT NULL;
END;
GO

-- 1.5 Lý do nghỉ việc
IF OBJECT_ID('dbo.Hrm_TerminationReasons', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_TerminationReasons] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_TerminationReasons_Id DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [GroupId] UNIQUEIDENTIFIER NOT NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_TerminationReasons_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_TerminationReasons_IsActive DEFAULT 1,
        [IsSystem] BIT NOT NULL CONSTRAINT DF_Hrm_TerminationReasons_IsSystem DEFAULT 0,
        [IsRegrettable] BIT NOT NULL CONSTRAINT DF_Hrm_TerminationReasons_Regrettable DEFAULT 0,
        [DefaultRehireEligible] BIT NOT NULL CONSTRAINT DF_Hrm_TerminationReasons_Rehire DEFAULT 1,
        [CountsInTurnover] BIT NOT NULL CONSTRAINT DF_Hrm_TerminationReasons_Turnover DEFAULT 1,
        [RequiresExitInterview] BIT NOT NULL CONSTRAINT DF_Hrm_TerminationReasons_ExitInterview DEFAULT 0,
        [LegalBasisNote] NVARCHAR(500) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_TerminationReasons_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_TerminationReasons] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_TerminationReasons_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Hrm_TerminationReasons_Group] FOREIGN KEY ([GroupId]) REFERENCES [dbo].[Hrm_TerminationReasonGroups] ([Id])
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_TerminationReasons_Global_Code] ON [dbo].[Hrm_TerminationReasons] ([Code]) WHERE [LegalEntityId] IS NULL;
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_TerminationReasons_LE_Code] ON [dbo].[Hrm_TerminationReasons] ([LegalEntityId], [Code]) WHERE [LegalEntityId] IS NOT NULL;
    CREATE NONCLUSTERED INDEX [IX_Hrm_TerminationReasons_GroupId] ON [dbo].[Hrm_TerminationReasons] ([GroupId]);
END;
GO

-- 1.6 Thế hệ (theo năm sinh — DEC-ORG-08). Danh mục dùng chung tập đoàn.
IF OBJECT_ID('dbo.Hrm_Generations', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_Generations] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_Generations_Id DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_Generations_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_Generations_IsActive DEFAULT 1,
        [IsSystem] BIT NOT NULL CONSTRAINT DF_Hrm_Generations_IsSystem DEFAULT 0,
        [BirthYearFrom] INT NOT NULL,
        [BirthYearTo] INT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_Generations_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_Generations] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_Hrm_Generations_Global] CHECK ([LegalEntityId] IS NULL),
        CONSTRAINT [CK_Hrm_Generations_Years] CHECK ([BirthYearTo] IS NULL OR [BirthYearFrom] <= [BirthYearTo])
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_Generations_Code] ON [dbo].[Hrm_Generations] ([Code]);
END;
GO

-- 1.7 Nhóm tuổi (theo tuổi tại ngày báo cáo — DEC-ORG-08). Danh mục dùng chung tập đoàn.
IF OBJECT_ID('dbo.Hrm_AgeBands', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_AgeBands] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_AgeBands_Id DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_AgeBands_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_AgeBands_IsActive DEFAULT 1,
        [IsSystem] BIT NOT NULL CONSTRAINT DF_Hrm_AgeBands_IsSystem DEFAULT 0,
        [AgeFrom] INT NOT NULL,
        [AgeTo] INT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_AgeBands_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_AgeBands] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_Hrm_AgeBands_Global] CHECK ([LegalEntityId] IS NULL),
        CONSTRAINT [CK_Hrm_AgeBands_Range] CHECK ([AgeFrom] >= 0 AND ([AgeTo] IS NULL OR [AgeFrom] <= [AgeTo]))
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_AgeBands_Code] ON [dbo].[Hrm_AgeBands] ([Code]);
END;
GO

-- =========================================================================
-- PHẦN 2: SEED (chỉ thêm mục chưa có — không ghi đè chỉnh sửa của HR)
-- =========================================================================

INSERT INTO [dbo].[Hrm_EmploymentTypes] ([Code], [Name], [Description], [SortOrder], [IsSystem], [RequiresLaborContract], [SocialInsuranceApplicable], [CountsInHeadcount])
SELECT src.[Code], src.[Name], src.[Description], src.[SortOrder], 1, src.[ReqLabor], src.[SI], src.[Headcount]
FROM (VALUES
    (N'PERMANENT',    N'Chính thức toàn thời gian',      N'Nhân sự chính thức làm việc toàn thời gian', 10, 1, 1, 1),
    (N'PART_TIME',    N'Bán thời gian',                  N'Làm việc không trọn thời gian theo hợp đồng', 20, 1, 1, 1),
    (N'SEASONAL',     N'Thời vụ',                        N'Công việc theo mùa vụ; ký HĐLĐ xác định thời hạn', 30, 1, 1, 1),
    (N'SHORT_TERM',   N'Ngắn hạn / theo dự án',          N'Làm việc theo thời hạn hoặc dự án cụ thể', 40, 1, 1, 1),
    (N'COLLABORATOR', N'Cộng tác viên',                  N'Hợp đồng dịch vụ, không phải quan hệ lao động', 50, 0, 0, 0),
    (N'INTERN',       N'Thực tập sinh',                  N'Thỏa thuận thực tập, không phải quan hệ lao động', 60, 0, 0, 0)
) AS src ([Code], [Name], [Description], [SortOrder], [ReqLabor], [SI], [Headcount])
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_EmploymentTypes] t WHERE t.[LegalEntityId] IS NULL AND t.[Code] = src.[Code]);
GO

-- Tham số thời hạn (MinMonths/MaxMonths/MaxRenewals/MaxProbationDays) để NULL: TBD — chờ Pháp chế xác nhận.
INSERT INTO [dbo].[Hrm_ContractTypes] ([Code], [Name], [Description], [SortOrder], [IsSystem], [LegalCategory], [IsProbation], [HasFixedTerm], [SocialInsuranceApplicable], [NumberingPattern])
SELECT src.[Code], src.[Name], src.[Description], src.[SortOrder], 1, src.[LegalCategory], src.[IsProbation], src.[HasFixedTerm], src.[SI], src.[Pattern]
FROM (VALUES
    (N'PROBATION',   N'Thỏa thuận thử việc',                     N'Hợp đồng/thỏa thuận thử việc — xác định nhân sự đang thử việc', 10, N'ProbationAgreement',  1, 1, 0, N'{LE}/{YYYY}/TTTV-{SEQ:0000}'),
    (N'FIXED_TERM',  N'HĐLĐ xác định thời hạn',                  N'Hợp đồng lao động có thời hạn',                               20, N'LaborContract',       0, 1, 1, N'{LE}/{YYYY}/HĐLĐ-{SEQ:0000}'),
    (N'INDEFINITE',  N'HĐLĐ không xác định thời hạn',            N'Hợp đồng lao động không xác định thời hạn',                   30, N'LaborContract',       0, 0, 1, N'{LE}/{YYYY}/HĐLĐ-{SEQ:0000}'),
    (N'SERVICE',     N'Hợp đồng dịch vụ / Cộng tác viên',        N'Không phải hợp đồng lao động',                               40, N'ServiceContract',     0, 1, 0, N'{LE}/{YYYY}/HĐDV-{SEQ:0000}'),
    (N'INTERNSHIP',  N'Thỏa thuận thực tập',                     N'Thỏa thuận thực tập sinh',                                   50, N'InternshipAgreement', 0, 1, 0, N'{LE}/{YYYY}/TTTT-{SEQ:0000}')
) AS src ([Code], [Name], [Description], [SortOrder], [LegalCategory], [IsProbation], [HasFixedTerm], [SI], [Pattern])
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_ContractTypes] t WHERE t.[LegalEntityId] IS NULL AND t.[Code] = src.[Code]);
GO

INSERT INTO [dbo].[Hrm_ContractAmendmentTypes] ([Code], [Name], [Description], [SortOrder], [IsSystem], [RequiresCompensationPackage], [RequiresDecision])
SELECT src.[Code], src.[Name], src.[Description], src.[SortOrder], 1, src.[ReqComp], src.[ReqDecision]
FROM (VALUES
    (N'SALARY_ADJUST',    N'Điều chỉnh lương / phụ cấp',           N'Bắt buộc gắn gói lương mới',             10, 1, 0),
    (N'TITLE_CHANGE',     N'Thay đổi chức danh / chức vụ',         N'Bắt buộc gắn quyết định nhân sự',        20, 0, 1),
    (N'WORKPLACE_CHANGE', N'Thay đổi địa điểm làm việc',           N'Cập nhật chi nhánh làm việc',            30, 0, 0),
    (N'TERM_EXTEND',      N'Gia hạn / thay đổi thời hạn hợp đồng', N'Kiểm tra thời hạn tối đa của loại HĐ',   40, 0, 0),
    (N'WORKING_TIME',     N'Thay đổi thời giờ làm việc',           NULL,                                      50, 0, 0),
    (N'OTHER',            N'Sửa đổi khác',                         N'Bắt buộc ghi rõ nội dung sửa đổi',       90, 0, 0)
) AS src ([Code], [Name], [Description], [SortOrder], [ReqComp], [ReqDecision])
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_ContractAmendmentTypes] t WHERE t.[LegalEntityId] IS NULL AND t.[Code] = src.[Code]);
GO

INSERT INTO [dbo].[Hrm_TerminationReasonGroups] ([Code], [Name], [Description], [SortOrder], [IsSystem], [Nature])
SELECT src.[Code], src.[Name], src.[Description], src.[SortOrder], 1, src.[Nature]
FROM (VALUES
    (N'VOLUNTARY',              N'Tự nguyện',                     N'Người lao động chủ động nghỉ việc', 10, N'Voluntary'),
    (N'INVOLUNTARY_DISCIPLINE', N'Không tự nguyện – Kỷ luật',     N'Sa thải do vi phạm kỷ luật',        20, N'Involuntary'),
    (N'INVOLUNTARY_PERFORMANCE',N'Không tự nguyện – Hiệu suất',   N'Không đáp ứng yêu cầu công việc',   30, N'Involuntary'),
    (N'INVOLUNTARY_ORG',        N'Không tự nguyện – Tổ chức',     N'Tái cơ cấu, giải thể, cắt giảm',    40, N'Involuntary'),
    (N'NEUTRAL',                N'Khách quan / Tự nhiên',         N'Hết hạn HĐ, nghỉ hưu, chuyển nội bộ…', 50, N'Neutral')
) AS src ([Code], [Name], [Description], [SortOrder], [Nature])
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_TerminationReasonGroups] t WHERE t.[LegalEntityId] IS NULL AND t.[Code] = src.[Code]);
GO

INSERT INTO [dbo].[Hrm_TerminationReasons] ([GroupId], [Code], [Name], [SortOrder], [IsSystem], [IsRegrettable], [DefaultRehireEligible], [CountsInTurnover], [RequiresExitInterview])
SELECT g.[Id], src.[Code], src.[Name], src.[SortOrder], src.[IsSystem], src.[Regret], src.[Rehire], src.[Turnover], src.[Exit]
FROM (VALUES
    (N'VOLUNTARY',               N'VOL_COMPENSATION',   N'Thu nhập / đãi ngộ chưa phù hợp',          10, 0, 1, 1, 1, 1),
    (N'VOLUNTARY',               N'VOL_BETTER_OFFER',   N'Có cơ hội việc làm tốt hơn',              20, 0, 1, 1, 1, 1),
    (N'VOLUNTARY',               N'VOL_ENVIRONMENT',    N'Môi trường làm việc / quản lý',           30, 0, 1, 1, 1, 1),
    (N'VOLUNTARY',               N'VOL_PERSONAL',       N'Lý do gia đình / cá nhân',                40, 0, 0, 1, 1, 1),
    (N'VOLUNTARY',               N'VOL_RELOCATION',     N'Chuyển nơi sinh sống',                    50, 0, 0, 1, 1, 0),
    (N'VOLUNTARY',               N'VOL_STUDY',          N'Đi học / nâng cao trình độ',              60, 0, 0, 1, 1, 0),
    (N'VOLUNTARY',               N'VOL_HEALTH',         N'Lý do sức khỏe',                          70, 0, 0, 1, 1, 0),
    (N'INVOLUNTARY_DISCIPLINE',  N'DIS_VIOLATION',      N'Vi phạm nội quy lao động',                10, 0, 0, 0, 1, 0),
    (N'INVOLUNTARY_DISCIPLINE',  N'DIS_ABANDONMENT',    N'Tự ý bỏ việc',                            20, 0, 0, 0, 1, 0),
    (N'INVOLUNTARY_DISCIPLINE',  N'DIS_FRAUD',          N'Gian lận / tham ô / tiết lộ bí mật',      30, 0, 0, 0, 1, 0),
    (N'INVOLUNTARY_PERFORMANCE', N'PERF_NOT_MET',       N'Không hoàn thành công việc',              10, 0, 0, 0, 1, 0),
    (N'INVOLUNTARY_PERFORMANCE', N'PERF_PROBATION_FAIL',N'Không đạt thử việc',                      20, 1, 0, 0, 1, 0),
    (N'INVOLUNTARY_ORG',         N'ORG_RESTRUCTURE',    N'Tái cơ cấu tổ chức',                      10, 0, 0, 1, 1, 0),
    (N'INVOLUNTARY_ORG',         N'ORG_DISSOLVED',      N'Giải thể bộ phận',                        20, 0, 0, 1, 1, 0),
    (N'NEUTRAL',                 N'NEU_CONTRACT_END',   N'Hết hạn hợp đồng không gia hạn',          10, 1, 0, 1, 1, 0),
    (N'NEUTRAL',                 N'NEU_RETIREMENT',     N'Nghỉ hưu',                                20, 0, 0, 0, 1, 0),
    (N'NEUTRAL',                 N'NEU_DECEASED',       N'Qua đời',                                 30, 0, 0, 0, 1, 0),
    (N'NEUTRAL',                 N'NEU_INTERNAL_TRANSFER', N'Chuyển pháp nhân nội bộ tập đoàn',    40, 1, 0, 1, 0, 0)
) AS src ([GroupCode], [Code], [Name], [SortOrder], [IsSystem], [Regret], [Rehire], [Turnover], [Exit])
JOIN [dbo].[Hrm_TerminationReasonGroups] g ON g.[LegalEntityId] IS NULL AND g.[Code] = src.[GroupCode]
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_TerminationReasons] t WHERE t.[LegalEntityId] IS NULL AND t.[Code] = src.[Code]);
GO

INSERT INTO [dbo].[Hrm_Generations] ([Code], [Name], [Description], [SortOrder], [IsSystem], [BirthYearFrom], [BirthYearTo])
SELECT src.[Code], src.[Name], src.[Description], src.[SortOrder], 0, src.[From], src.[To]
FROM (VALUES
    (N'BOOMER',    N'Baby Boomers',       N'Mốc năm sinh theo cách chia phổ biến; HR có thể điều chỉnh', 10, 1946, 1964),
    (N'GEN_X',     N'Gen X',              N'Mốc năm sinh theo cách chia phổ biến; HR có thể điều chỉnh', 20, 1965, 1980),
    (N'GEN_Y',     N'Gen Y (Millennials)',N'Mốc năm sinh theo cách chia phổ biến; HR có thể điều chỉnh', 30, 1981, 1996),
    (N'GEN_Z',     N'Gen Z',              N'Mốc năm sinh theo cách chia phổ biến; HR có thể điều chỉnh', 40, 1997, 2012),
    (N'GEN_ALPHA', N'Gen Alpha',          N'Mốc năm sinh theo cách chia phổ biến; HR có thể điều chỉnh', 50, 2013, NULL)
) AS src ([Code], [Name], [Description], [SortOrder], [From], [To])
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_Generations] t WHERE t.[Code] = src.[Code]);
GO

INSERT INTO [dbo].[Hrm_AgeBands] ([Code], [Name], [SortOrder], [IsSystem], [AgeFrom], [AgeTo])
SELECT src.[Code], src.[Name], src.[SortOrder], 0, src.[From], src.[To]
FROM (VALUES
    (N'AGE_UNDER_25', N'Dưới 25 tuổi', 10, 0, 24),
    (N'AGE_25_34',    N'25 – 34 tuổi', 20, 25, 34),
    (N'AGE_35_44',    N'35 – 44 tuổi', 30, 35, 44),
    (N'AGE_45_54',    N'45 – 54 tuổi', 40, 45, 54),
    (N'AGE_55_PLUS',  N'Từ 55 tuổi',   50, 55, NULL)
) AS src ([Code], [Name], [SortOrder], [From], [To])
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_AgeBands] t WHERE t.[Code] = src.[Code]);
GO

-- =========================================================================
-- PHẦN 3: STORED PROCEDURES ĐỌC
-- Quy ước: @LegalEntityId NULL → trả toàn bộ (mục chung + mọi mục riêng, dùng cho màn hình thiết lập);
--          @LegalEntityId có giá trị → mục chung + mục riêng của pháp nhân đó (dùng cho chọn lựa nghiệp vụ).
-- =========================================================================

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Setup_EmploymentType_GetList]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[Description], t.[SortOrder],
           t.[IsActive], t.[IsSystem], t.[RequiresLaborContract], t.[SocialInsuranceApplicable], t.[CountsInHeadcount],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Hrm_EmploymentTypes] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY t.[SortOrder], t.[Name];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Setup_ContractType_GetList]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[Description], t.[SortOrder],
           t.[IsActive], t.[IsSystem], t.[LegalCategory], t.[IsProbation], t.[HasFixedTerm], t.[MinMonths], t.[MaxMonths],
           t.[MaxRenewals], t.[MaxProbationDays], t.[SocialInsuranceApplicable], t.[NumberingPattern],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Hrm_ContractTypes] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY t.[SortOrder], t.[Name];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Setup_ContractAmendmentType_GetList]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[Description], t.[SortOrder],
           t.[IsActive], t.[IsSystem], t.[RequiresCompensationPackage], t.[RequiresDecision],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Hrm_ContractAmendmentTypes] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY t.[SortOrder], t.[Name];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Setup_TerminationReasonGroup_GetList]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[Description], t.[SortOrder],
           t.[IsActive], t.[IsSystem], t.[Nature],
           (SELECT COUNT(1) FROM [dbo].[Hrm_TerminationReasons] r WHERE r.[GroupId] = t.[Id] AND r.[IsActive] = 1) AS [ActiveReasonCount],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Hrm_TerminationReasonGroups] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY t.[SortOrder], t.[Name];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Setup_TerminationReason_GetList]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL,
    @GroupId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[GroupId], g.[Code] AS [GroupCode], g.[Name] AS [GroupName],
           g.[Nature], t.[Code], t.[Name], t.[Description], t.[SortOrder], t.[IsActive], t.[IsSystem],
           t.[IsRegrettable], t.[DefaultRehireEligible], t.[CountsInTurnover], t.[RequiresExitInterview], t.[LegalBasisNote],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Hrm_TerminationReasons] t
    JOIN [dbo].[Hrm_TerminationReasonGroups] g ON g.[Id] = t.[GroupId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    WHERE (@IncludeInactive = 1 OR (t.[IsActive] = 1 AND g.[IsActive] = 1))
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@GroupId IS NULL OR t.[GroupId] = @GroupId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY g.[SortOrder], t.[SortOrder], t.[Name];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Setup_Generation_GetList]
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[Code], t.[Name], t.[Description], t.[SortOrder], t.[IsActive], t.[IsSystem],
           t.[BirthYearFrom], t.[BirthYearTo], t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Hrm_Generations] t
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY t.[BirthYearFrom];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Setup_AgeBand_GetList]
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT t.[Id], t.[Code], t.[Name], t.[Description], t.[SortOrder], t.[IsActive], t.[IsSystem],
           t.[AgeFrom], t.[AgeTo], t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Hrm_AgeBands] t
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY t.[AgeFrom];
END;
GO

-- =========================================================================
-- PHẦN 4: QUYỀN (Rule 40) + FEATURE REGISTRY
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('hrm.setup_catalog.view',   N'Xem danh mục thiết lập nhân sự',     'HRM', N'Xem loại hình lao động, loại HĐ/phụ lục, lý do nghỉ việc, thế hệ, nhóm tuổi'),
    ('hrm.setup_catalog.manage', N'Quản trị danh mục thiết lập nhân sự', 'HRM', N'Thêm, sửa, ngừng/kích hoạt danh mục thiết lập nhân sự (mục chung cần quyền Global)')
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
    WHERE p.[Code] IN ('hrm.setup_catalog.view', 'hrm.setup_catalog.manage')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
                      WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
END;
GO

IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[System_Modules] WHERE [Code] = 'HRM')
BEGIN
    MERGE [dbo].[System_Features] AS target
    USING (
        SELECT CAST('E1000000-0000-0000-0000-000000004401' AS UNIQUEIDENTIFIER) AS [Id], m.[Id] AS [ModuleId],
               'hrm.setup.catalogs' AS [Code], N'Thiết lập danh mục nhân sự' AS [Name],
               N'Loại hình lao động, loại hợp đồng/phụ lục, lý do nghỉ việc, thế hệ, nhóm tuổi' AS [Description],
               '/hrm/setup' AS [RoutePath], '/api/v1/hrm/setup' AS [ApiEndpoint], 'HrmSetupPage' AS [ComponentKey],
               'Settings2' AS [Icon], 90 AS [OrderIndex], '["view","create","edit"]' AS [SupportedActions]
        FROM [dbo].[System_Modules] m WHERE m.[Code] = 'HRM'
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

PRINT '--- Migration 20261116_0044 completed ---';
GO
