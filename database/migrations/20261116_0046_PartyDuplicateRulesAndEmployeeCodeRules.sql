-- =========================================================================
-- MIGRATION: 20261116_0046_PartyDuplicateRulesAndEmployeeCodeRules.sql
-- Module: Party360 (kiểm tra trùng) + HRM (công thức mã nhân viên) — bước E1
-- Nguồn nghiệp vụ: docs/hrm/HRM_EMPLOYEE_RECORD_SPEC_V1.md mục 3, 4.4; DEC-EMP-01/02/03
-- Mô tả:
--   1. Hàm chuẩn hóa (bỏ dấu tiếng Việt, chuẩn SĐT/email/CCCD) — deterministic, schemabound.
--   2. Cột tính toán PERSISTED + index để tìm trùng nhanh:
--        Party_Persons.NormalizedFullName, Party_PartyContactMethods.NormalizedValue,
--        Party_PartyIdentifications.NormalizedNumber (+ cột IsActive: CCCD cũ hết hiệu lực khi đổi số).
--      Lưu ý: muốn sửa các hàm chuẩn hóa phải DROP cột tính toán trước rồi tạo lại.
--   3. Party_DuplicateRules (danh mục quy tắc: tiêu chí, Chặn/Cảnh báo/Tắt, quyền vượt chặn, ngữ cảnh, nhóm tìm)
--      + Party_DuplicateRuleOverrides (pháp nhân chỉ được siết — kiểm soát ở service)
--      + Party_DuplicateDecisions (log "Không phải người này", "Vẫn tạo mới", "Dùng hồ sơ có sẵn", "Tái tuyển").
--      Seed bộ quy tắc mặc định theo DEC-EMP-03.
--   4. Hrm_EmployeeCodeRules (công thức mã NV chung + riêng pháp nhân) + Hrm_EmployeeCodeSequences (bộ đếm).
--      Seed công thức chung SHD{YY}{SEQ:4}, đặt lại số theo năm, không cho sửa mã khi tạo.
--   5. SP sp_Party_FindDuplicateCandidates: trả ứng viên trùng + cờ khớp từng tiêu chí; đánh giá quy tắc làm ở tầng ứng dụng.
--   6. Quyền party.duplicate_rule.view / .manage, party.duplicate.override + cấp ADMINISTRATORS.
-- Idempotent: chạy lại an toàn.
-- =========================================================================
SET NOCOUNT ON;
GO

-- =========================================================================
-- PHẦN 1: HÀM CHUẨN HÓA
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Party_NormalizeName] (@Value NVARCHAR(400))
RETURNS NVARCHAR(400)
WITH SCHEMABINDING
AS
BEGIN
    IF @Value IS NULL RETURN NULL;
    DECLARE @r NVARCHAR(400) = LOWER(LTRIM(RTRIM(@Value)));
    -- Dấu tổ hợp (văn bản dạng NFD, vd. gõ từ macOS)
    SET @r = REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(@r,
        NCHAR(768), N''), NCHAR(769), N''), NCHAR(771), N''), NCHAR(777), N''), NCHAR(803), N''),
        NCHAR(774), N''), NCHAR(770), N''), NCHAR(795), N'');
    SET @r = TRANSLATE(@r,
        N'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ',
        N'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd');
    SET @r = REPLACE(REPLACE(@r, NCHAR(9), N' '), NCHAR(160), N' ');
    WHILE CHARINDEX(N'  ', @r) > 0 SET @r = REPLACE(@r, N'  ', N' ');
    RETURN NULLIF(@r, N'');
END;
GO

CREATE OR ALTER FUNCTION [dbo].[fn_Party_NormalizePhone] (@Value NVARCHAR(250))
RETURNS NVARCHAR(250)
WITH SCHEMABINDING
AS
BEGIN
    IF @Value IS NULL RETURN NULL;
    DECLARE @r NVARCHAR(250) = REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(LTRIM(RTRIM(@Value)),
        N' ', N''), N'.', N''), N'-', N''), N'(', N''), N')', N''), N'+', N''), NCHAR(160), N'');
    IF LEFT(@r, 2) = N'84' AND LEN(@r) >= 11 SET @r = N'0' + SUBSTRING(@r, 3, 250);
    RETURN NULLIF(@r, N'');
END;
GO

CREATE OR ALTER FUNCTION [dbo].[fn_Party_NormalizeEmail] (@Value NVARCHAR(250))
RETURNS NVARCHAR(250)
WITH SCHEMABINDING
AS
BEGIN
    IF @Value IS NULL RETURN NULL;
    RETURN NULLIF(LOWER(REPLACE(LTRIM(RTRIM(@Value)), N' ', N'')), N'');
END;
GO

CREATE OR ALTER FUNCTION [dbo].[fn_Party_NormalizeIdNumber] (@Value NVARCHAR(100))
RETURNS NVARCHAR(100)
WITH SCHEMABINDING
AS
BEGIN
    IF @Value IS NULL RETURN NULL;
    RETURN NULLIF(UPPER(REPLACE(REPLACE(REPLACE(LTRIM(RTRIM(@Value)), N' ', N''), N'.', N''), N'-', N'')), N'');
END;
GO

-- =========================================================================
-- PHẦN 2: CỘT CHUẨN HÓA + INDEX
-- =========================================================================
IF COL_LENGTH('dbo.Party_Persons', 'NormalizedFullName') IS NULL
    ALTER TABLE [dbo].[Party_Persons]
        ADD [NormalizedFullName] AS [dbo].[fn_Party_NormalizeName](CONCAT([LastName], N' ', [FirstName])) PERSISTED;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Party_Persons_NormalizedFullName' AND object_id = OBJECT_ID('dbo.Party_Persons'))
    CREATE NONCLUSTERED INDEX [IX_Party_Persons_NormalizedFullName]
        ON [dbo].[Party_Persons] ([NormalizedFullName]) INCLUDE ([DateOfBirth]);
GO

IF COL_LENGTH('dbo.Party_PartyContactMethods', 'NormalizedValue') IS NULL
    ALTER TABLE [dbo].[Party_PartyContactMethods]
        ADD [NormalizedValue] AS (CASE [ContactType]
                WHEN N'Phone' THEN [dbo].[fn_Party_NormalizePhone]([Value])
                WHEN N'Email' THEN [dbo].[fn_Party_NormalizeEmail]([Value])
            END) PERSISTED;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Party_ContactMethods_NormalizedValue' AND object_id = OBJECT_ID('dbo.Party_PartyContactMethods'))
    CREATE NONCLUSTERED INDEX [IX_Party_ContactMethods_NormalizedValue]
        ON [dbo].[Party_PartyContactMethods] ([ContactType], [NormalizedValue]) INCLUDE ([PartyId]);
GO

IF COL_LENGTH('dbo.Party_PartyIdentifications', 'IsActive') IS NULL
    ALTER TABLE [dbo].[Party_PartyIdentifications]
        ADD [IsActive] BIT NOT NULL CONSTRAINT [DF_Party_PartyIdentifications_IsActive] DEFAULT 1;
GO
IF COL_LENGTH('dbo.Party_PartyIdentifications', 'NormalizedNumber') IS NULL
    ALTER TABLE [dbo].[Party_PartyIdentifications]
        ADD [NormalizedNumber] AS [dbo].[fn_Party_NormalizeIdNumber]([IdentificationNumber]) PERSISTED;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Party_Identifications_NormalizedNumber' AND object_id = OBJECT_ID('dbo.Party_PartyIdentifications'))
    CREATE NONCLUSTERED INDEX [IX_Party_Identifications_NormalizedNumber]
        ON [dbo].[Party_PartyIdentifications] ([NormalizedNumber]) INCLUDE ([PartyId], [IsActive], [IdentificationType]);
GO

-- =========================================================================
-- PHẦN 3: QUY TẮC KIỂM TRA TRÙNG
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Party_DuplicateRules')
BEGIN
    CREATE TABLE [dbo].[Party_DuplicateRules] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Party_DuplicateRules_Id DEFAULT NEWSEQUENTIALID(),
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        -- Danh sách tiêu chí cùng phải khớp, phân cách dấu phẩy: IdNumber, FullName, DateOfBirth, BirthYear, Phone, Email
        [Criteria] NVARCHAR(200) NOT NULL,
        [Action] NVARCHAR(10) NOT NULL,
        [OverridePermission] NVARCHAR(100) NULL,
        [RequireReasonToIgnore] BIT NOT NULL CONSTRAINT DF_Party_DuplicateRules_ReqReason DEFAULT 0,
        -- Ngữ cảnh áp dụng: HRM_ONBOARD, HRM_EDIT (mở rộng: STUDENT_CREATE, ...)
        [AppliesTo] NVARCHAR(200) NOT NULL,
        -- Nhóm người được tìm: EmployeeActive, EmployeeFormer, Student, Parent, Other
        [SearchIn] NVARCHAR(200) NOT NULL,
        [SortOrder] INT NOT NULL CONSTRAINT DF_Party_DuplicateRules_SortOrder DEFAULT 100,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Party_DuplicateRules_IsActive DEFAULT 1,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Party_DuplicateRules_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Party_DuplicateRules] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_Party_DuplicateRules_Action] CHECK ([Action] IN (N'Block', N'Warn', N'Off'))
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Party_DuplicateRules_Code] ON [dbo].[Party_DuplicateRules] ([Code]);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Party_DuplicateRuleOverrides')
BEGIN
    CREATE TABLE [dbo].[Party_DuplicateRuleOverrides] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Party_DuplicateRuleOverrides_Id DEFAULT NEWSEQUENTIALID(),
        [RuleId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [Action] NVARCHAR(10) NOT NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Party_DuplicateRuleOverrides_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Party_DuplicateRuleOverrides] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Party_DuplicateRuleOverrides_Rule] FOREIGN KEY ([RuleId]) REFERENCES [dbo].[Party_DuplicateRules] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_Party_DuplicateRuleOverrides_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [CK_Party_DuplicateRuleOverrides_Action] CHECK ([Action] IN (N'Block', N'Warn'))
    );
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Party_DuplicateRuleOverrides_Rule_LE] ON [dbo].[Party_DuplicateRuleOverrides] ([RuleId], [LegalEntityId]);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Party_DuplicateDecisions')
BEGIN
    CREATE TABLE [dbo].[Party_DuplicateDecisions] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Party_DuplicateDecisions_Id DEFAULT NEWSEQUENTIALID(),
        [Context] NVARCHAR(50) NOT NULL,
        -- NotSamePerson | OverrideBlock | UseExisting | Rehire
        [Decision] NVARCHAR(30) NOT NULL,
        [MatchedPartyId] UNIQUEIDENTIFIER NOT NULL,
        [ResultPartyId] UNIQUEIDENTIFIER NULL,
        [RuleCodes] NVARCHAR(400) NULL,
        [Reason] NVARCHAR(500) NULL,
        [ActorUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Party_DuplicateDecisions_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Party_DuplicateDecisions] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_Party_DuplicateDecisions_Decision] CHECK ([Decision] IN (N'NotSamePerson', N'OverrideBlock', N'UseExisting', N'Rehire'))
    );
    CREATE NONCLUSTERED INDEX [IX_Party_DuplicateDecisions_MatchedParty] ON [dbo].[Party_DuplicateDecisions] ([MatchedPartyId]);
    CREATE NONCLUSTERED INDEX [IX_Party_DuplicateDecisions_ResultParty] ON [dbo].[Party_DuplicateDecisions] ([ResultPartyId]) WHERE [ResultPartyId] IS NOT NULL;
END;
GO

-- Bộ quy tắc mặc định (DEC-EMP-03). Chỉ thêm khi chưa có mã — không ghi đè cấu hình quản trị đã chỉnh.
MERGE [dbo].[Party_DuplicateRules] AS target
USING (VALUES
    (N'ID_NUMBER',             N'Trùng CCCD / hộ chiếu',            N'IdNumber',                 N'Block', N'party.duplicate.override', 0, 10),
    (N'NAME_DOB',              N'Trùng họ tên + ngày sinh',         N'FullName,DateOfBirth',     N'Warn',  NULL,                        0, 20),
    (N'PHONE',                 N'Trùng số điện thoại',              N'Phone',                    N'Warn',  NULL,                        0, 30),
    (N'EMAIL',                 N'Trùng email',                      N'Email',                    N'Warn',  NULL,                        0, 40),
    (N'NAME_BIRTHYEAR_PHONE',  N'Trùng họ tên + năm sinh + SĐT',    N'FullName,BirthYear,Phone', N'Block', N'hrm.employee.duplicate_override', 0, 50),
    (N'NAME_ONLY',             N'Chỉ trùng họ tên',                 N'FullName',                 N'Off',   NULL,                        0, 90)
) AS src ([Code], [Name], [Criteria], [Action], [OverridePermission], [RequireReasonToIgnore], [SortOrder])
ON (target.[Code] = src.[Code])
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Criteria], [Action], [OverridePermission], [RequireReasonToIgnore], [AppliesTo], [SearchIn], [SortOrder], [IsActive], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Criteria], src.[Action], src.[OverridePermission], src.[RequireReasonToIgnore],
            N'HRM_ONBOARD,HRM_EDIT', N'EmployeeActive,EmployeeFormer,Student,Parent,Other', src.[SortOrder],
            CASE WHEN src.[Action] = N'Off' THEN 0 ELSE 1 END, SYSUTCDATETIME());
GO

-- =========================================================================
-- PHẦN 4: CÔNG THỨC MÃ NHÂN VIÊN
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Hrm_EmployeeCodeRules')
BEGIN
    CREATE TABLE [dbo].[Hrm_EmployeeCodeRules] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_EmployeeCodeRules_Id DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Pattern] NVARCHAR(100) NOT NULL,
        [SequenceScope] NVARCHAR(10) NOT NULL,
        [SequenceReset] NVARCHAR(10) NOT NULL,
        [SequenceStart] INT NOT NULL CONSTRAINT DF_Hrm_EmployeeCodeRules_Start DEFAULT 1,
        [AllowEditOnCreate] BIT NOT NULL CONSTRAINT DF_Hrm_EmployeeCodeRules_AllowEdit DEFAULT 0,
        [IsActive] BIT NOT NULL CONSTRAINT DF_Hrm_EmployeeCodeRules_IsActive DEFAULT 1,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_EmployeeCodeRules_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_EmployeeCodeRules] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_EmployeeCodeRules_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [CK_Hrm_EmployeeCodeRules_Scope] CHECK ([SequenceScope] IN (N'Global', N'PerRule')),
        CONSTRAINT [CK_Hrm_EmployeeCodeRules_Reset] CHECK ([SequenceReset] IN (N'Never', N'Yearly', N'Monthly')),
        CONSTRAINT [CK_Hrm_EmployeeCodeRules_Start] CHECK ([SequenceStart] >= 0)
    );
    -- Mỗi phạm vi (chung / từng pháp nhân) chỉ có một công thức đang dùng
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_EmployeeCodeRules_Global_Active] ON [dbo].[Hrm_EmployeeCodeRules] ([IsActive]) WHERE [LegalEntityId] IS NULL AND [IsActive] = 1;
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_EmployeeCodeRules_LE_Active] ON [dbo].[Hrm_EmployeeCodeRules] ([LegalEntityId]) WHERE [LegalEntityId] IS NOT NULL AND [IsActive] = 1;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Hrm_EmployeeCodeSequences')
BEGIN
    CREATE TABLE [dbo].[Hrm_EmployeeCodeSequences] (
        [ScopeKey] NVARCHAR(100) NOT NULL,
        [LastValue] INT NOT NULL,
        [UpdatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_EmployeeCodeSequences_UpdatedAtUtc DEFAULT SYSUTCDATETIME(),
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_EmployeeCodeSequences] PRIMARY KEY CLUSTERED ([ScopeKey])
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_EmployeeCodeRules] WHERE [LegalEntityId] IS NULL)
    INSERT INTO [dbo].[Hrm_EmployeeCodeRules] ([Id], [LegalEntityId], [Name], [Pattern], [SequenceScope], [SequenceReset], [SequenceStart], [AllowEditOnCreate], [IsActive], [CreatedAtUtc])
    VALUES (NEWID(), NULL, N'Mã nhân viên chung tập đoàn', N'SHD{YY}{SEQ:4}', N'Global', N'Yearly', 1, 0, 1, SYSUTCDATETIME());
GO

-- =========================================================================
-- PHẦN 5: SP TÌM ỨNG VIÊN TRÙNG
-- Trả về tối đa 50 Party (Person) khớp ít nhất một trường, kèm cờ khớp từng tiêu chí
-- và thông tin để ứng dụng phân nhóm (nhân sự đang làm / đã nghỉ / học viên / phụ huynh / khác).
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Party_FindDuplicateCandidates]
    @IdNumber NVARCHAR(100) = NULL,
    @FullName NVARCHAR(400) = NULL,
    @DateOfBirth DATE = NULL,
    @Phone NVARCHAR(250) = NULL,
    @Email NVARCHAR(250) = NULL,
    @ExcludePartyId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @nId NVARCHAR(100) = [dbo].[fn_Party_NormalizeIdNumber](@IdNumber);
    DECLARE @nName NVARCHAR(400) = [dbo].[fn_Party_NormalizeName](@FullName);
    DECLARE @nPhone NVARCHAR(250) = [dbo].[fn_Party_NormalizePhone](@Phone);
    DECLARE @nEmail NVARCHAR(250) = [dbo].[fn_Party_NormalizeEmail](@Email);

    ;WITH hits AS (
        SELECT i.[PartyId] FROM [dbo].[Party_PartyIdentifications] i
        WHERE @nId IS NOT NULL AND i.[IsActive] = 1 AND i.[NormalizedNumber] = @nId
        UNION
        SELECT c.[PartyId] FROM [dbo].[Party_PartyContactMethods] c
        WHERE @nPhone IS NOT NULL AND c.[ContactType] = N'Phone' AND c.[NormalizedValue] = @nPhone
        UNION
        SELECT c.[PartyId] FROM [dbo].[Party_PartyContactMethods] c
        WHERE @nEmail IS NOT NULL AND c.[ContactType] = N'Email' AND c.[NormalizedValue] = @nEmail
        UNION
        SELECT per.[PartyId] FROM [dbo].[Party_Persons] per
        WHERE @nName IS NOT NULL AND per.[NormalizedFullName] = @nName
    ),
    scored AS (
        SELECT
            p.[Id] AS [PartyId],
            LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName]))) AS [FullName],
            per.[DateOfBirth],
            CAST(CASE WHEN @nId IS NOT NULL AND EXISTS (
                SELECT 1 FROM [dbo].[Party_PartyIdentifications] i
                WHERE i.[PartyId] = p.[Id] AND i.[IsActive] = 1 AND i.[NormalizedNumber] = @nId) THEN 1 ELSE 0 END AS BIT) AS [MatchIdNumber],
            CAST(CASE WHEN @nName IS NOT NULL AND per.[NormalizedFullName] = @nName THEN 1 ELSE 0 END AS BIT) AS [MatchFullName],
            CAST(CASE WHEN @DateOfBirth IS NOT NULL AND per.[DateOfBirth] = @DateOfBirth THEN 1 ELSE 0 END AS BIT) AS [MatchDateOfBirth],
            CAST(CASE WHEN @DateOfBirth IS NOT NULL AND YEAR(per.[DateOfBirth]) = YEAR(@DateOfBirth) THEN 1 ELSE 0 END AS BIT) AS [MatchBirthYear],
            CAST(CASE WHEN @nPhone IS NOT NULL AND EXISTS (
                SELECT 1 FROM [dbo].[Party_PartyContactMethods] c
                WHERE c.[PartyId] = p.[Id] AND c.[ContactType] = N'Phone' AND c.[NormalizedValue] = @nPhone) THEN 1 ELSE 0 END AS BIT) AS [MatchPhone],
            CAST(CASE WHEN @nEmail IS NOT NULL AND EXISTS (
                SELECT 1 FROM [dbo].[Party_PartyContactMethods] c
                WHERE c.[PartyId] = p.[Id] AND c.[ContactType] = N'Email' AND c.[NormalizedValue] = @nEmail) THEN 1 ELSE 0 END AS BIT) AS [MatchEmail]
        FROM (SELECT DISTINCT [PartyId] FROM hits) h
        JOIN [dbo].[Party_Parties] p ON p.[Id] = h.[PartyId] AND p.[IsDeleted] = 0
        JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
        WHERE (@ExcludePartyId IS NULL OR p.[Id] <> @ExcludePartyId)
    )
    SELECT TOP 50
        s.*,
        (SELECT TOP 1 c.[Value] FROM [dbo].[Party_PartyContactMethods] c
         WHERE c.[PartyId] = s.[PartyId] AND c.[ContactType] = N'Phone' ORDER BY c.[IsPrimary] DESC, c.[CreatedAtUtc] DESC) AS [Phone],
        (SELECT TOP 1 c.[Value] FROM [dbo].[Party_PartyContactMethods] c
         WHERE c.[PartyId] = s.[PartyId] AND c.[ContactType] = N'Email' ORDER BY c.[IsPrimary] DESC, c.[CreatedAtUtc] DESC) AS [Email],
        (SELECT TOP 1 i.[IdentificationNumber] FROM [dbo].[Party_PartyIdentifications] i
         WHERE i.[PartyId] = s.[PartyId] AND i.[IsActive] = 1 ORDER BY i.[CreatedAtUtc] DESC) AS [IdNumber],
        emp.[Id] AS [EmployeeId],
        emp.[EmployeeCode],
        emp.[Status] AS [EmployeeStatus],
        CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[Hrm_Employments] m
                               WHERE m.[EmployeeId] = emp.[Id] AND m.[Status] IN (N'Active', N'Probation', N'OnLeave'))
                  THEN 1 ELSE 0 END AS BIT) AS [HasEffectiveEmployment],
        CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[Std_StudentProfiles] sp
                               WHERE sp.[PartyId] = s.[PartyId] AND sp.[IsDeleted] = 0) THEN 1 ELSE 0 END AS BIT) AS [IsStudent],
        CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[Party_PartyRelationships] r
                               WHERE r.[ToPartyId] = s.[PartyId]) THEN 1 ELSE 0 END AS BIT) AS [IsRelative]
    FROM scored s
    OUTER APPLY (
        SELECT TOP 1 e.[Id], e.[EmployeeCode], e.[Status]
        FROM [dbo].[Hrm_Employees] e
        WHERE e.[PartyId] = s.[PartyId] AND e.[IsDeleted] = 0
    ) emp
    ORDER BY (CAST(s.[MatchIdNumber] AS INT) * 8 + CAST(s.[MatchPhone] AS INT) * 3 + CAST(s.[MatchEmail] AS INT) * 3
              + CAST(s.[MatchFullName] AS INT) * 2 + CAST(s.[MatchDateOfBirth] AS INT) * 2) DESC,
             s.[FullName];
END;
GO

-- =========================================================================
-- PHẦN 6: QUYỀN
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('party.duplicate_rule.view',        N'Xem quy tắc kiểm tra trùng',            'PARTY360', N'Xem danh mục quy tắc kiểm tra trùng hồ sơ người'),
    ('party.duplicate_rule.manage',      N'Quản trị quy tắc kiểm tra trùng',       'PARTY360', N'Bật/tắt, đổi mức Chặn/Cảnh báo, tiêu chí, ngữ cảnh của quy tắc kiểm tra trùng'),
    ('party.duplicate.override',         N'Vượt chặn trùng CCCD',                  'PARTY360', N'Vẫn tạo hồ sơ mới khi trùng quy tắc Chặn (bắt buộc lý do, có ghi log)'),
    ('hrm.employee.duplicate_override',  N'Vượt chặn trùng khi tiếp nhận nhân sự', 'HRM',      N'HR trưởng pháp nhân: vẫn tiếp nhận khi trùng quy tắc Chặn được cấu hình cho quyền này')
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
    WHERE p.[Code] IN ('party.duplicate_rule.view', 'party.duplicate_rule.manage', 'party.duplicate.override', 'hrm.employee.duplicate_override')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
                      WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
END;
GO

PRINT '--- Migration 20261116_0046 completed ---';
GO
