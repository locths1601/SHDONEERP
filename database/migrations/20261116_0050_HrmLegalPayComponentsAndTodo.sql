-- =========================================================================
-- MIGRATION: 20261116_0050_HrmLegalPayComponentsAndTodo.sql
-- Module: HRM — E3 (Pháp lý: hợp đồng, phụ lục, lương & phụ cấp, việc cần làm)
-- Nguồn nghiệp vụ: docs/hrm/HRM_EMPLOYEE_RECORD_SPEC_V1.md mục 6 + 9.3 (DEC-EMP-04, DEC-EMP-08)
-- Mô tả:
--   1. Danh mục khoản lương / phụ cấp Hrm_PayComponentTypes (cố định / % lương cơ bản, cờ BHXH ⚖️, thuế ⚖️,
--      tần suất, chỉ áp dụng từ chức vụ chuẩn nào trở lên) + seed mặc định SHD.
--   2. Thành phần lương chụp lại khoản danh mục, cách tính, %, cờ BHXH; gói lương có lương đóng BHXH
--      (tự tính, HR sửa kèm lý do — DEC-EMP-08) và văn bản nguồn (HĐ / phụ lục).
--   3. Phụ lục có loại phụ lục (danh mục S1); hồ sơ có MST, số sổ BHXH, tài khoản ngân hàng.
--   4. Cấu hình pháp nhân: số ngày báo trước HĐ hết hạn (30) / hết thử việc (7); dãy số HĐ tự sinh.
--   5. Chuyển dữ liệu cũ (best-effort): gắn khoản danh mục theo tên, tính lương đóng BHXH, gắn văn bản nguồn.
--   6. SP: danh mục khoản lương, tab Pháp lý, "Việc cần làm"; quyền hrm.setup.pay; feature registry.
-- Safety: Idempotent, không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

-- =========================================================================
-- PHẦN 1: DANH MỤC KHOẢN LƯƠNG / PHỤ CẤP
-- =========================================================================
IF OBJECT_ID('dbo.Hrm_PayComponentTypes', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_PayComponentTypes] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_PayComponentTypes_Id DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Hrm_PayComponentTypes_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_PayComponentTypes_IsActive DEFAULT 1,
        [IsSystem] BIT NOT NULL CONSTRAINT DF_Hrm_PayComponentTypes_IsSystem DEFAULT 0,
        [Category] NVARCHAR(20) NOT NULL CONSTRAINT DF_Hrm_PayComponentTypes_Category DEFAULT 'Allowance',
        [CalculationMethod] NVARCHAR(20) NOT NULL CONSTRAINT DF_Hrm_PayComponentTypes_Method DEFAULT 'Fixed',
        [DefaultAmount] DECIMAL(18, 2) NULL,
        [DefaultPercent] DECIMAL(9, 4) NULL,
        [IsInsurable] BIT NOT NULL CONSTRAINT DF_Hrm_PayComponentTypes_IsInsurable DEFAULT 0,
        [IsTaxable] BIT NOT NULL CONSTRAINT DF_Hrm_PayComponentTypes_IsTaxable DEFAULT 1,
        [TaxExemptAmount] DECIMAL(18, 2) NULL,
        [Frequency] NVARCHAR(20) NOT NULL CONSTRAINT DF_Hrm_PayComponentTypes_Frequency DEFAULT 'Monthly',
        [MinPositionTypeId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_PayComponentTypes_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_PayComponentTypes] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_PayComponentTypes_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Hrm_PayComponentTypes_MinPositionType] FOREIGN KEY ([MinPositionTypeId]) REFERENCES [dbo].[Hrm_PositionTypes] ([Id]),
        CONSTRAINT [CK_Hrm_PayComponentTypes_Category] CHECK ([Category] IN ('BaseSalary', 'Allowance')),
        CONSTRAINT [CK_Hrm_PayComponentTypes_Method] CHECK ([CalculationMethod] IN ('Fixed', 'PercentOfBase')),
        CONSTRAINT [CK_Hrm_PayComponentTypes_Frequency] CHECK ([Frequency] IN ('Monthly', 'Daily', 'Yearly', 'OneTime'))
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_PayComponentTypes_Global_Code] ON [dbo].[Hrm_PayComponentTypes] ([Code]) WHERE [LegalEntityId] IS NULL;
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_PayComponentTypes_LE_Code] ON [dbo].[Hrm_PayComponentTypes] ([LegalEntityId], [Code]) WHERE [LegalEntityId] IS NOT NULL;
END;
GO

-- Seed mặc định (dùng chung tập đoàn). Cờ BHXH / thuế ⚖️ chờ Pháp chế — HR chỉnh lại trong "Thiết lập danh mục".
DECLARE @TeamLead UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[Hrm_PositionTypes] WHERE [Code] = 'TEAM_LEAD');
DECLARE @DeptDeputy UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[Hrm_PositionTypes] WHERE [Code] = 'DEPT_DEPUTY');

MERGE [dbo].[Hrm_PayComponentTypes] AS target
USING (VALUES
    ('BASE_SALARY',    N'Lương cơ bản',                 N'Mức lương theo HĐ / phụ lục.',                                   10, 'BaseSalary', 'Fixed',         NULL,    NULL, 1, 1, CAST(NULL AS UNIQUEIDENTIFIER), 1),
    ('PC_CHUC_VU',     N'Phụ cấp chức vụ',              N'Cho Phó phòng trở lên.',                                         20, 'Allowance',  'Fixed',         NULL,    NULL, 1, 1, @DeptDeputy, 0),
    ('PC_TRACH_NHIEM', N'Phụ cấp trách nhiệm',          N'Cho Trưởng nhóm trở lên.',                                       30, 'Allowance',  'Fixed',         NULL,    NULL, 1, 1, @TeamLead,   0),
    ('PC_THAM_NIEN',   N'Phụ cấp thâm niên',            N'Tính theo % lương cơ bản.',                                      40, 'Allowance',  'PercentOfBase', NULL,    5,    1, 1, NULL,        0),
    ('PC_AN_TRUA',     N'Phụ cấp ăn trưa',              N'Mức miễn thuế ⚖️ chờ Pháp chế xác nhận.',                        50, 'Allowance',  'Fixed',         NULL,    NULL, 0, 1, NULL,        0),
    ('PC_DIEN_THOAI',  N'Phụ cấp điện thoại',           NULL,                                                              60, 'Allowance',  'Fixed',         NULL,    NULL, 0, 1, NULL,        0),
    ('PC_DI_LAI',      N'Phụ cấp đi lại / xăng xe',     NULL,                                                              70, 'Allowance',  'Fixed',         NULL,    NULL, 0, 1, NULL,        0),
    ('PC_NHA_O',       N'Phụ cấp nhà ở',                NULL,                                                              80, 'Allowance',  'Fixed',         NULL,    NULL, 0, 1, NULL,        0),
    ('PC_KHAC',        N'Phụ cấp khác',                 N'Dùng khi chưa có khoản phù hợp; ghi rõ tên khi nhập.',           900, 'Allowance', 'Fixed',         NULL,    NULL, 0, 1, NULL,        1)
) AS src ([Code], [Name], [Description], [SortOrder], [Category], [CalculationMethod], [DefaultAmount], [DefaultPercent], [IsInsurable], [IsTaxable], [MinPositionTypeId], [IsSystem])
ON (target.[Code] = src.[Code] AND target.[LegalEntityId] IS NULL)
WHEN NOT MATCHED THEN
    INSERT ([LegalEntityId], [Code], [Name], [Description], [SortOrder], [IsActive], [IsSystem], [Category], [CalculationMethod],
            [DefaultAmount], [DefaultPercent], [IsInsurable], [IsTaxable], [Frequency], [MinPositionTypeId])
    VALUES (NULL, src.[Code], src.[Name], src.[Description], src.[SortOrder], 1, src.[IsSystem], src.[Category], src.[CalculationMethod],
            src.[DefaultAmount], src.[DefaultPercent], src.[IsInsurable], src.[IsTaxable], 'Monthly', src.[MinPositionTypeId]);
GO

-- =========================================================================
-- PHẦN 2: CỘT MỚI
-- =========================================================================
IF COL_LENGTH('dbo.Hrm_CompensationComponents', 'PayComponentTypeId') IS NULL
    ALTER TABLE [dbo].[Hrm_CompensationComponents] ADD
        [PayComponentTypeId] UNIQUEIDENTIFIER NULL
            CONSTRAINT [FK_Hrm_CompensationComponents_PayComponentType] REFERENCES [dbo].[Hrm_PayComponentTypes] ([Id]),
        [CalculationMethod] NVARCHAR(20) NOT NULL CONSTRAINT DF_Hrm_CompensationComponents_Method DEFAULT 'Fixed',
        [Percent] DECIMAL(9, 4) NULL,
        [IsInsurable] BIT NOT NULL CONSTRAINT DF_Hrm_CompensationComponents_IsInsurable DEFAULT 0;
GO

IF COL_LENGTH('dbo.Hrm_CompensationPackages', 'InsuranceSalary') IS NULL
    ALTER TABLE [dbo].[Hrm_CompensationPackages] ADD
        [InsuranceSalary] DECIMAL(18, 2) NULL,
        [InsuranceSalaryOverridden] BIT NOT NULL CONSTRAINT DF_Hrm_CompensationPackages_InsOverridden DEFAULT 0,
        [InsuranceSalaryReason] NVARCHAR(500) NULL,
        [SourceContractId] UNIQUEIDENTIFIER NULL
            CONSTRAINT [FK_Hrm_CompensationPackages_SourceContract] REFERENCES [dbo].[Hrm_EmploymentContracts] ([Id]),
        [SourceAmendmentId] UNIQUEIDENTIFIER NULL
            CONSTRAINT [FK_Hrm_CompensationPackages_SourceAmendment] REFERENCES [dbo].[Hrm_ContractAmendments] ([Id]);
GO

IF COL_LENGTH('dbo.Hrm_ContractAmendments', 'AmendmentTypeId') IS NULL
    ALTER TABLE [dbo].[Hrm_ContractAmendments] ADD
        [AmendmentTypeId] UNIQUEIDENTIFIER NULL
            CONSTRAINT [FK_Hrm_ContractAmendments_AmendmentType] REFERENCES [dbo].[Hrm_ContractAmendmentTypes] ([Id]);
GO

IF COL_LENGTH('dbo.Hrm_Employees', 'TaxCode') IS NULL
    ALTER TABLE [dbo].[Hrm_Employees] ADD
        [TaxCode] NVARCHAR(20) NULL,
        [SocialInsuranceNumber] NVARCHAR(20) NULL,
        [BankName] NVARCHAR(200) NULL,
        [BankAccountNumber] NVARCHAR(50) NULL,
        [BankAccountHolder] NVARCHAR(200) NULL;
GO

IF COL_LENGTH('dbo.Hrm_LegalEntitySettings', 'ContractExpiryWarningDays') IS NULL
    ALTER TABLE [dbo].[Hrm_LegalEntitySettings] ADD
        [ContractExpiryWarningDays] INT NOT NULL CONSTRAINT DF_Hrm_LegalEntitySettings_ContractDays DEFAULT 30,
        [ProbationEndWarningDays] INT NOT NULL CONSTRAINT DF_Hrm_LegalEntitySettings_ProbationDays DEFAULT 7;
GO

IF OBJECT_ID('dbo.Hrm_DocumentNumberSequences', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_DocumentNumberSequences] (
        [Id] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [Series] NVARCHAR(200) NOT NULL,
        [Year] INT NOT NULL,
        [LastValue] INT NOT NULL CONSTRAINT DF_Hrm_DocumentNumberSequences_LastValue DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_DocumentNumberSequences_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_DocumentNumberSequences] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_DocumentNumberSequences_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id])
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_DocumentNumberSequences] ON [dbo].[Hrm_DocumentNumberSequences] ([LegalEntityId], [Series], [Year]);
END;
GO

-- =========================================================================
-- PHẦN 3: CHUYỂN DỮ LIỆU CŨ (best-effort, chạy lại không đổi kết quả)
-- =========================================================================
-- 3.1 Lương cơ bản → khoản BASE_SALARY (có tính BHXH)
UPDATE c SET c.[PayComponentTypeId] = t.[Id], c.[IsInsurable] = t.[IsInsurable]
FROM [dbo].[Hrm_CompensationComponents] c
JOIN [dbo].[Hrm_PayComponentTypes] t ON t.[Code] = 'BASE_SALARY' AND t.[LegalEntityId] IS NULL
WHERE c.[PayComponentTypeId] IS NULL AND c.[ComponentType] = 'BaseSalary';

-- 3.2 Phụ cấp: khớp theo tên danh mục; không khớp thì để trống (giữ tên nhập tự do)
UPDATE c SET c.[PayComponentTypeId] = t.[Id], c.[IsInsurable] = t.[IsInsurable]
FROM [dbo].[Hrm_CompensationComponents] c
JOIN [dbo].[Hrm_PayComponentTypes] t ON t.[LegalEntityId] IS NULL AND t.[Category] = 'Allowance'
     AND LOWER(LTRIM(RTRIM(c.[ComponentName]))) = LOWER(t.[Name])
WHERE c.[PayComponentTypeId] IS NULL AND c.[ComponentType] <> 'BaseSalary';

-- 3.3 Lương đóng BHXH = tổng các khoản có cờ BHXH (DEC-EMP-08)
UPDATE p SET p.[InsuranceSalary] = x.[Total]
FROM [dbo].[Hrm_CompensationPackages] p
CROSS APPLY (SELECT SUM(CASE WHEN c.[IsInsurable] = 1 THEN c.[Amount] ELSE 0 END) AS [Total]
             FROM [dbo].[Hrm_CompensationComponents] c WHERE c.[PackageId] = p.[Id]) x
WHERE p.[InsuranceSalary] IS NULL;

-- 3.4 Văn bản nguồn: phụ lục cùng quyết định nhân sự; nếu không có thì HĐ đang hiệu lực tại ngày gói lương bắt đầu
UPDATE p SET p.[SourceAmendmentId] = a.[Id], p.[SourceContractId] = a.[ContractId]
FROM [dbo].[Hrm_CompensationPackages] p
JOIN [dbo].[Hrm_ContractAmendments] a ON a.[HrActionId] = p.[HrActionId] AND a.[Status] <> 'Cancelled'
WHERE p.[HrActionId] IS NOT NULL AND p.[SourceAmendmentId] IS NULL AND p.[SourceContractId] IS NULL;

UPDATE p SET p.[SourceContractId] = k.[Id]
FROM [dbo].[Hrm_CompensationPackages] p
CROSS APPLY (SELECT TOP 1 ct.[Id] FROM [dbo].[Hrm_EmploymentContracts] ct
             WHERE ct.[EmploymentId] = p.[EmploymentId] AND ct.[Status] <> 'Cancelled'
               AND ct.[EffectiveFrom] <= p.[EffectiveFrom] AND (ct.[EffectiveTo] IS NULL OR ct.[EffectiveTo] >= p.[EffectiveFrom])
             ORDER BY ct.[EffectiveFrom] DESC) k
WHERE p.[SourceAmendmentId] IS NULL AND p.[SourceContractId] IS NULL;
GO

-- =========================================================================
-- PHẦN 4: STORED PROCEDURES
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Setup_PayComponentType_GetList]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @IncludeInactive BIT = 0,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;
    DECLARE @Today DATE = CAST(SYSUTCDATETIME() AS DATE);

    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name], t.[Description], t.[SortOrder],
           t.[IsActive], t.[IsSystem], t.[Category], t.[CalculationMethod], t.[DefaultAmount], t.[DefaultPercent],
           t.[IsInsurable], t.[IsTaxable], t.[TaxExemptAmount], t.[Frequency],
           t.[MinPositionTypeId], pt.[Name] AS [MinPositionTypeName], pt.[AuthorityLevel] AS [MinAuthorityLevel],
           (SELECT COUNT(1) FROM [dbo].[Hrm_CompensationComponents] c
              JOIN [dbo].[Hrm_CompensationPackages] p ON p.[Id] = c.[PackageId]
             WHERE c.[PayComponentTypeId] = t.[Id] AND p.[Status] IN ('Approved', 'Inactive')
               AND p.[EffectiveFrom] <= @Today AND (p.[EffectiveTo] IS NULL OR p.[EffectiveTo] >= @Today)) AS [UsageCount],
           t.[CreatedAtUtc], t.[UpdatedAtUtc], t.[RowVersion]
    FROM [dbo].[Hrm_PayComponentTypes] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    LEFT JOIN [dbo].[Hrm_PositionTypes] pt ON pt.[Id] = t.[MinPositionTypeId]
    WHERE (@IncludeInactive = 1 OR t.[IsActive] = 1)
      AND (@LegalEntityId IS NULL OR t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
      AND (@Search IS NULL OR t.[Code] LIKE @Search OR t.[Name] LIKE @Search)
    ORDER BY CASE t.[Category] WHEN 'BaseSalary' THEN 0 ELSE 1 END, t.[SortOrder], t.[Name];
END;
GO

-- Tab Pháp lý (mục 6.2): 5 tập kết quả — hồ sơ, hợp đồng, phụ lục, gói lương, thành phần lương.
-- Trạng thái hiển thị (Chưa ký / Đã ký / Hết hiệu lực), cảnh báo theo loại HĐ và quyền xem lương do tầng ứng dụng xử lý.
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_GetLegal]
    @EmployeeId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT e.[Id] AS [EmployeeId], e.[EmployeeCode], LTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName])) AS [FullName],
           e.[LegalEntityId], le.[Name] AS [LegalEntityName], e.[TaxCode], e.[SocialInsuranceNumber],
           e.[BankName], e.[BankAccountNumber], e.[BankAccountHolder],
           COALESCE(s.[ContractExpiryWarningDays], 30) AS [ContractExpiryWarningDays],
           COALESCE(s.[ProbationEndWarningDays], 7) AS [ProbationEndWarningDays],
           COALESCE(s.[RequireAmendmentOnCompensationChange], 1) AS [RequireAmendmentOnCompensationChange],
           em.[Id] AS [CurrentEmploymentId], em.[Status] AS [EmploymentStatus], em.[ProbationEndDate], e.[RowVersion]
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    LEFT JOIN [dbo].[Hrm_LegalEntitySettings] s ON s.[LegalEntityId] = e.[LegalEntityId]
    OUTER APPLY (SELECT TOP 1 x.[Id], x.[Status], x.[ProbationEndDate] FROM [dbo].[Hrm_Employments] x
                 WHERE x.[EmployeeId] = e.[Id]
                 ORDER BY CASE WHEN x.[Status] <> 'Terminated' THEN 0 ELSE 1 END, x.[IsPrimary] DESC, x.[StartDate] DESC) em
    WHERE e.[Id] = @EmployeeId AND e.[IsDeleted] = 0;

    SELECT c.[Id], c.[EmploymentId], c.[ContractNumber], c.[ContractType], c.[SignDate], c.[EffectiveFrom], c.[EffectiveTo],
           c.[SignerRepresentativeName], c.[DocumentId], d.[OriginalFileName] AS [DocumentFileName], c.[Status], c.[Notes],
           c.[HrActionId], dt.[Name] AS [HrActionTitle], ha.[DecisionNumber], c.[CreatedAtUtc], c.[RowVersion]
    FROM [dbo].[Hrm_EmploymentContracts] c
    LEFT JOIN [dbo].[Doc_Documents] d ON d.[Id] = c.[DocumentId]
    LEFT JOIN [dbo].[Hrm_HrActions] ha ON ha.[Id] = c.[HrActionId]
    LEFT JOIN [dbo].[Hrm_DecisionTypes] dt ON dt.[Id] = ha.[DecisionTypeId]
    WHERE c.[EmployeeId] = @EmployeeId
    ORDER BY c.[EffectiveFrom] DESC, c.[CreatedAtUtc] DESC;

    SELECT a.[Id], a.[ContractId], a.[AmendmentNumber], a.[SignDate], a.[EffectiveFrom], a.[ContentSummary], a.[DocumentId],
           d.[OriginalFileName] AS [DocumentFileName], a.[Status], a.[AmendmentTypeId], at.[Name] AS [AmendmentTypeName],
           a.[HrActionId], dt.[Name] AS [HrActionTitle], ha.[DecisionNumber], a.[CreatedAtUtc]
    FROM [dbo].[Hrm_ContractAmendments] a
    JOIN [dbo].[Hrm_EmploymentContracts] c ON c.[Id] = a.[ContractId]
    LEFT JOIN [dbo].[Doc_Documents] d ON d.[Id] = a.[DocumentId]
    LEFT JOIN [dbo].[Hrm_ContractAmendmentTypes] at ON at.[Id] = a.[AmendmentTypeId]
    LEFT JOIN [dbo].[Hrm_HrActions] ha ON ha.[Id] = a.[HrActionId]
    LEFT JOIN [dbo].[Hrm_DecisionTypes] dt ON dt.[Id] = ha.[DecisionTypeId]
    WHERE c.[EmployeeId] = @EmployeeId
    ORDER BY a.[EffectiveFrom] DESC, a.[CreatedAtUtc] DESC;

    SELECT p.[Id], p.[EmploymentId], p.[PackageName], p.[Currency], p.[EffectiveFrom], p.[EffectiveTo], p.[Status], p.[ChangeReason],
           p.[InsuranceSalary], p.[InsuranceSalaryOverridden], p.[InsuranceSalaryReason],
           p.[SourceContractId], sc.[ContractNumber] AS [SourceContractNumber],
           p.[SourceAmendmentId], sa.[AmendmentNumber] AS [SourceAmendmentNumber],
           p.[HrActionId], dt.[Name] AS [HrActionTitle], p.[CreatedAtUtc]
    FROM [dbo].[Hrm_CompensationPackages] p
    LEFT JOIN [dbo].[Hrm_EmploymentContracts] sc ON sc.[Id] = p.[SourceContractId]
    LEFT JOIN [dbo].[Hrm_ContractAmendments] sa ON sa.[Id] = p.[SourceAmendmentId]
    LEFT JOIN [dbo].[Hrm_HrActions] ha ON ha.[Id] = p.[HrActionId]
    LEFT JOIN [dbo].[Hrm_DecisionTypes] dt ON dt.[Id] = ha.[DecisionTypeId]
    WHERE p.[EmployeeId] = @EmployeeId AND p.[Status] <> 'Cancelled'
    ORDER BY p.[EffectiveFrom] DESC, p.[CreatedAtUtc] DESC;

    SELECT c.[Id], c.[PackageId], c.[PayComponentTypeId], t.[Code] AS [PayComponentCode], c.[ComponentType], c.[ComponentName], c.[Amount],
           c.[CalculationMethod], c.[Percent], c.[IsInsurable], c.[IsTaxable], c.[Frequency]
    FROM [dbo].[Hrm_CompensationComponents] c
    JOIN [dbo].[Hrm_CompensationPackages] p ON p.[Id] = c.[PackageId]
    LEFT JOIN [dbo].[Hrm_PayComponentTypes] t ON t.[Id] = c.[PayComponentTypeId]
    WHERE p.[EmployeeId] = @EmployeeId AND p.[Status] <> 'Cancelled'
    ORDER BY CASE c.[ComponentType] WHEN 'BaseSalary' THEN 0 ELSE 1 END, COALESCE(t.[SortOrder], 1000), c.[ComponentName];
END;
GO

-- "Việc cần làm hôm nay" (mục 9.3). Số ngày báo trước theo cấu hình từng pháp nhân (mặc định 30 / 7).
-- Kind: ContractExpiring (HĐ sắp / đã hết hạn, chưa có HĐ kế tiếp), ProbationEnding (sắp / đã hết thử việc),
--       ContractUnsigned (HĐ chưa ký), NoContract (đang làm việc nhưng chưa có hợp đồng nào).
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Todo_GetList]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @Today DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @Today = COALESCE(@Today, CAST(SYSUTCDATETIME() AS DATE));

    ;WITH emp AS (
        SELECT em.[Id] AS [EmploymentId], em.[EmployeeId], em.[LegalEntityId], em.[Status] AS [EmploymentStatus], em.[ProbationEndDate],
               e.[EmployeeCode], LTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName])) AS [EmployeeName], e.[Department],
               le.[Name] AS [LegalEntityName],
               COALESCE(s.[ContractExpiryWarningDays], 30) AS [ContractDays], COALESCE(s.[ProbationEndWarningDays], 7) AS [ProbationDays]
        FROM [dbo].[Hrm_Employments] em
        JOIN [dbo].[Hrm_Employees] e ON e.[Id] = em.[EmployeeId] AND e.[IsDeleted] = 0
        JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
        JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = em.[LegalEntityId]
        LEFT JOIN [dbo].[Hrm_LegalEntitySettings] s ON s.[LegalEntityId] = em.[LegalEntityId]
        WHERE em.[Status] <> 'Terminated' AND (@LegalEntityId IS NULL OR em.[LegalEntityId] = @LegalEntityId)
    ),
    con AS (
        SELECT c.*, CASE WHEN c.[ContractType] IN ('Probation', 'ProbationAgreement') THEN 'PROBATION' ELSE UPPER(c.[ContractType]) END AS [TypeCode]
        FROM [dbo].[Hrm_EmploymentContracts] c
        WHERE c.[Status] IN ('Draft', 'Signed', 'Effective')
    )
    SELECT 'ContractExpiring' AS [Kind], emp.[LegalEntityId], emp.[LegalEntityName], emp.[EmployeeId], emp.[EmployeeCode], emp.[EmployeeName],
           emp.[Department], emp.[EmploymentId], c.[EffectiveTo] AS [DueDate], c.[Id] AS [ContractId], c.[ContractNumber], c.[ContractType],
           DATEDIFF(DAY, @Today, c.[EffectiveTo]) AS [DaysLeft]
    FROM emp
    JOIN con c ON c.[EmploymentId] = emp.[EmploymentId] AND c.[Status] IN ('Signed', 'Effective')
    LEFT JOIN [dbo].[Hrm_ContractTypes] ct ON ct.[Code] = c.[TypeCode] AND (ct.[LegalEntityId] IS NULL OR ct.[LegalEntityId] = emp.[LegalEntityId])
    WHERE c.[EffectiveTo] IS NOT NULL AND c.[EffectiveTo] <= DATEADD(DAY, emp.[ContractDays], @Today)
      AND NOT (emp.[EmploymentStatus] = 'Probation' AND (COALESCE(ct.[IsProbation], 0) = 1 OR c.[TypeCode] = 'PROBATION'))
      AND NOT EXISTS (SELECT 1 FROM con n WHERE n.[EmploymentId] = c.[EmploymentId] AND n.[Id] <> c.[Id] AND n.[EffectiveFrom] > c.[EffectiveFrom])

    UNION ALL
    SELECT 'ProbationEnding', emp.[LegalEntityId], emp.[LegalEntityName], emp.[EmployeeId], emp.[EmployeeCode], emp.[EmployeeName],
           emp.[Department], emp.[EmploymentId], x.[DueDate], pc.[Id], pc.[ContractNumber], pc.[ContractType], DATEDIFF(DAY, @Today, x.[DueDate])
    FROM emp
    OUTER APPLY (SELECT TOP 1 c.[Id], c.[ContractNumber], c.[ContractType], c.[EffectiveTo]
                 FROM con c
                 LEFT JOIN [dbo].[Hrm_ContractTypes] ct ON ct.[Code] = c.[TypeCode] AND (ct.[LegalEntityId] IS NULL OR ct.[LegalEntityId] = emp.[LegalEntityId])
                 WHERE c.[EmploymentId] = emp.[EmploymentId] AND c.[Status] IN ('Signed', 'Effective')
                   AND (COALESCE(ct.[IsProbation], 0) = 1 OR c.[TypeCode] = 'PROBATION')
                 ORDER BY c.[EffectiveFrom] DESC) pc
    CROSS APPLY (SELECT COALESCE(pc.[EffectiveTo], emp.[ProbationEndDate]) AS [DueDate]) x
    WHERE emp.[EmploymentStatus] = 'Probation' AND x.[DueDate] IS NOT NULL AND x.[DueDate] <= DATEADD(DAY, emp.[ProbationDays], @Today)

    UNION ALL
    SELECT 'ContractUnsigned', emp.[LegalEntityId], emp.[LegalEntityName], emp.[EmployeeId], emp.[EmployeeCode], emp.[EmployeeName],
           emp.[Department], emp.[EmploymentId], c.[EffectiveFrom], c.[Id], c.[ContractNumber], c.[ContractType], DATEDIFF(DAY, @Today, c.[EffectiveFrom])
    FROM emp
    JOIN con c ON c.[EmploymentId] = emp.[EmploymentId] AND c.[Status] = 'Draft'

    UNION ALL
    SELECT 'NoContract', emp.[LegalEntityId], emp.[LegalEntityName], emp.[EmployeeId], emp.[EmployeeCode], emp.[EmployeeName],
           emp.[Department], emp.[EmploymentId], NULL, NULL, NULL, NULL, NULL
    FROM emp
    WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_EmploymentContracts] c WHERE c.[EmploymentId] = emp.[EmploymentId] AND c.[Status] <> 'Cancelled')

    ORDER BY [Kind], [DueDate], [EmployeeName];
END;
GO

-- =========================================================================
-- PHẦN 5: QUYỀN + FEATURE REGISTRY
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('hrm.setup.pay', N'Quản trị khoản lương / phụ cấp', 'HRM', N'Thêm, sửa khoản lương / phụ cấp (cố định hoặc % lương cơ bản, tính BHXH, chịu thuế, chức vụ áp dụng)')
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
    WHERE p.[Code] IN ('hrm.setup.pay')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
                      WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
END;
GO

IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[System_Modules] WHERE [Code] = 'HRM')
BEGIN
    MERGE [dbo].[System_Features] AS target
    USING (
        SELECT CAST(src.[Id] AS UNIQUEIDENTIFIER) AS [Id], m.[Id] AS [ModuleId], src.[Code], src.[Name], src.[Description],
               src.[RoutePath], src.[ApiEndpoint], src.[ComponentKey], src.[Icon], src.[OrderIndex], '["view"]' AS [SupportedActions]
        FROM [dbo].[System_Modules] m
        CROSS JOIN (VALUES
            ('E1000000-0000-0000-0000-000000005001', 'hrm.todo', N'Việc cần làm hôm nay',
             N'HĐ sắp hết hạn, sắp hết thử việc, HĐ chưa ký, chờ tôi duyệt', '/hrm', '/api/v1/hrm/todo', 'HrmTodayPage', 'ListChecks', 5)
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

PRINT '--- Migration 20261116_0050 completed ---';
GO
