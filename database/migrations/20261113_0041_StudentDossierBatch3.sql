-- =========================================================================
-- MIGRATION: 20261113_0041_StudentDossierBatch3.sql
-- Module: Student Directory — Đợt 3 khắc phục khoảng trống (GAP_REVIEW_STUDENT_LIST.md)
--   G17 Trường CĐ/ĐH (nếu có): tên trường, ngành trong kết quả học tập
--   G20 File dựng thu nhập – cam kết bảo lãnh cho hồ sơ trường & visa (Excel › Hồ sơ chi tiết J–Q)
--   G06 Cổng chặn: không chuyển sang mốc "Nộp trường" trở đi khi chưa xác định
--       người bảo lãnh và nguồn thu nhập/nghề nghiệp (SHD-KR-HS-01 mục Tiếp nhận – Lưu ý)
--   G21 Tên file chuẩn Phụ lục 4A khi tải bản scan & xuất ZIP bộ hồ sơ theo học viên
--   G25 Invoice & thanh toán học phí trường (Excel › Invoice & Thanh toán; US-KR-09)
-- Giả định PO-018 (mặc định an toàn, chờ PO xác nhận):
--   - Invoice: Phòng Hồ sơ (student.invoice.manage) ghi nhận; chỉ người có
--     student.invoice.confirm_payment (Kế toán) được đánh dấu "Đã thanh toán" / "Trường đã xác nhận".
--   - Trạng thái invoice theo Excel: Chưa nhận / Đã nhận / Chờ thanh toán / Đã thanh toán / Trường đã xác nhận.
--   - Quy đổi VNĐ = số tiền gốc × tỷ giá, làm tròn đến đồng; giữ nguyên số tiền gốc, nguồn & ngày tỷ giá.
--   - Cổng G06 chỉ chặn chuyển TIẾN; lùi mốc vẫn cho phép (có lý do theo PO-016).
-- Safety: Idempotent, ZERO NOLOCK, fail-closed với @CurrentUserId NULL hoặc User Inactive.
-- =========================================================================

PRINT '--- Migration 20261113_0041: Student Dossier Batch 3 ---';
GO

-- =========================================================================
-- PHẦN 1 (G17): TÊN TRƯỜNG / NGÀNH TRONG KẾT QUẢ HỌC TẬP CĐ/ĐH
-- =========================================================================
IF COL_LENGTH('dbo.Std_StudentAcademicResults', 'SchoolName') IS NULL
    ALTER TABLE [dbo].[Std_StudentAcademicResults] ADD [SchoolName] NVARCHAR(200) NULL;
GO
IF COL_LENGTH('dbo.Std_StudentAcademicResults', 'MajorName') IS NULL
    ALTER TABLE [dbo].[Std_StudentAcademicResults] ADD [MajorName] NVARCHAR(200) NULL;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetAcademicResults]
    @PartyId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR @PartyId IS NULL
    BEGIN
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [Id],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId],
            CAST(NULL AS NVARCHAR(50)) AS [EducationLevel],
            CAST(0 AS INT) AS [AcademicYear],
            CAST(0 AS DECIMAL(4,2)) AS [Gpa],
            CAST(0 AS DECIMAL(4,2)) AS [GradingScale],
            CAST(NULL AS NVARCHAR(200)) AS [SchoolName],
            CAST(NULL AS NVARCHAR(200)) AS [MajorName];
        RETURN;
    END;

    SELECT
        ar.[Id],
        ar.[PartyId],
        ar.[EducationLevel],
        ar.[AcademicYear],
        ar.[Gpa],
        ar.[GradingScale],
        ar.[SchoolName],
        ar.[MajorName]
    FROM [dbo].[Std_StudentAcademicResults] ar
    JOIN [dbo].[Std_StudentProfiles] prof ON prof.[PartyId] = ar.[PartyId]
    WHERE ar.[PartyId] = @PartyId
      AND ar.[IsDeleted] = 0
      AND prof.[IsDeleted] = 0
    ORDER BY ar.[AcademicYear] ASC, ar.[CreatedAtUtc] ASC;
END;
GO

-- =========================================================================
-- PHẦN 2 (G20/G06): HỒ SƠ TÀI CHÍNH BẢO LÃNH (dựng thu nhập – cam kết bảo lãnh)
--   Mỗi học viên tối đa 01 bản cho hồ sơ trường (School) và 01 bản cho hồ sơ visa (Visa).
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Std_StudentSponsorshipFiles' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Std_StudentSponsorshipFiles] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_StudentSponsorshipFiles_Id DEFAULT NEWSEQUENTIALID(),
        [PartyId] UNIQUEIDENTIFIER NOT NULL,
        [Purpose] NVARCHAR(20) NOT NULL,
        [SponsorFamilyMemberId] UNIQUEIDENTIFIER NULL,
        [SponsorName] NVARCHAR(200) NULL,
        [IncomeSource] NVARCHAR(500) NULL,
        [DocumentId] UNIQUEIDENTIFIER NULL,
        [PreparedDate] DATE NULL,
        [PreparedByEmployeeId] UNIQUEIDENTIFIER NULL,
        [Note] NVARCHAR(1000) NULL,
        [IsDeleted] BIT NOT NULL CONSTRAINT DF_Std_StudentSponsorshipFiles_IsDeleted DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_StudentSponsorshipFiles_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Std_StudentSponsorshipFiles] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [CK_Std_StudentSponsorshipFiles_Purpose] CHECK ([Purpose] IN (N'School', N'Visa')),
        CONSTRAINT [FK_Std_StudentSponsorshipFiles_Profile] FOREIGN KEY ([PartyId]) REFERENCES [dbo].[Party_Parties] ([Id]),
        CONSTRAINT [FK_Std_StudentSponsorshipFiles_FamilyMember] FOREIGN KEY ([SponsorFamilyMemberId]) REFERENCES [dbo].[Std_StudentFamilyMembers] ([Id]),
        CONSTRAINT [FK_Std_StudentSponsorshipFiles_Document] FOREIGN KEY ([DocumentId]) REFERENCES [dbo].[Doc_Documents] ([Id]),
        CONSTRAINT [FK_Std_StudentSponsorshipFiles_PreparedBy] FOREIGN KEY ([PreparedByEmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id])
    );

    CREATE UNIQUE NONCLUSTERED INDEX [UX_Std_StudentSponsorshipFiles_PartyPurpose]
        ON [dbo].[Std_StudentSponsorshipFiles] ([PartyId], [Purpose])
        WHERE [IsDeleted] = 0;
END;
GO

-- =========================================================================
-- PHẦN 3 (G25): INVOICE & THANH TOÁN HỌC PHÍ TRƯỜNG
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Std_StudentSchoolInvoices' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Std_StudentSchoolInvoices] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Std_StudentSchoolInvoices_Id DEFAULT NEWSEQUENTIALID(),
        [PartyId] UNIQUEIDENTIFIER NOT NULL,
        [TargetSchoolItemId] UNIQUEIDENTIFIER NULL,
        [IntakeTermItemId] UNIQUEIDENTIFIER NULL,
        [InvoiceNumber] NVARCHAR(100) NULL,
        [ReceivedDate] DATE NULL,
        [DueDate] DATE NULL,
        [Currency] NVARCHAR(3) NOT NULL CONSTRAINT DF_Std_StudentSchoolInvoices_Currency DEFAULT N'KRW',
        [Amount] DECIMAL(18,2) NULL,
        [ExchangeRate] DECIMAL(18,4) NULL,
        [ExchangeRateDate] DATE NULL,
        [ExchangeRateSource] NVARCHAR(200) NULL,
        [AmountVnd] DECIMAL(18,0) NULL,
        [TransferDate] DATE NULL,
        [Status] NVARCHAR(30) NOT NULL CONSTRAINT DF_Std_StudentSchoolInvoices_Status DEFAULT N'NotReceived',
        [InvoiceDocumentId] UNIQUEIDENTIFIER NULL,
        [PaymentProofDocumentId] UNIQUEIDENTIFIER NULL,
        [PaymentConfirmedByUserId] UNIQUEIDENTIFIER NULL,
        [PaymentConfirmedAtUtc] DATETIME2(7) NULL,
        [SchoolConfirmedByUserId] UNIQUEIDENTIFIER NULL,
        [SchoolConfirmedAtUtc] DATETIME2(7) NULL,
        [Note] NVARCHAR(1000) NULL,
        [IsDeleted] BIT NOT NULL CONSTRAINT DF_Std_StudentSchoolInvoices_IsDeleted DEFAULT 0,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Std_StudentSchoolInvoices_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Std_StudentSchoolInvoices] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [CK_Std_StudentSchoolInvoices_Status] CHECK ([Status] IN (N'NotReceived', N'Received', N'AwaitingPayment', N'Paid', N'SchoolConfirmed')),
        CONSTRAINT [CK_Std_StudentSchoolInvoices_Amount] CHECK ([Amount] IS NULL OR [Amount] > 0),
        CONSTRAINT [CK_Std_StudentSchoolInvoices_Rate] CHECK ([ExchangeRate] IS NULL OR [ExchangeRate] > 0),
        CONSTRAINT [FK_Std_StudentSchoolInvoices_Party] FOREIGN KEY ([PartyId]) REFERENCES [dbo].[Party_Parties] ([Id]),
        CONSTRAINT [FK_Std_StudentSchoolInvoices_School] FOREIGN KEY ([TargetSchoolItemId]) REFERENCES [dbo].[System_MasterDataItems] ([Id]),
        CONSTRAINT [FK_Std_StudentSchoolInvoices_Intake] FOREIGN KEY ([IntakeTermItemId]) REFERENCES [dbo].[System_MasterDataItems] ([Id]),
        CONSTRAINT [FK_Std_StudentSchoolInvoices_InvoiceDoc] FOREIGN KEY ([InvoiceDocumentId]) REFERENCES [dbo].[Doc_Documents] ([Id]),
        CONSTRAINT [FK_Std_StudentSchoolInvoices_ProofDoc] FOREIGN KEY ([PaymentProofDocumentId]) REFERENCES [dbo].[Doc_Documents] ([Id])
    );

    CREATE UNIQUE NONCLUSTERED INDEX [UX_Std_StudentSchoolInvoices_PartyNumber]
        ON [dbo].[Std_StudentSchoolInvoices] ([PartyId], [InvoiceNumber])
        WHERE [IsDeleted] = 0 AND [InvoiceNumber] IS NOT NULL;

    CREATE NONCLUSTERED INDEX [IX_Std_StudentSchoolInvoices_Status]
        ON [dbo].[Std_StudentSchoolInvoices] ([Status], [DueDate])
        INCLUDE ([PartyId], [IsDeleted]);
END;
GO

-- =========================================================================
-- PHẦN 4: QUYỀN (Rule 40)
--   student.invoice.view            : xem invoice học phí trường
--   student.invoice.manage          : ghi nhận / cập nhật invoice (chưa thanh toán)
--   student.invoice.confirm_payment : xác nhận đã thanh toán / trường đã xác nhận
--   Hồ sơ tài chính bảo lãnh dùng student.directory.view/manage theo Data Scope.
-- =========================================================================
DECLARE @InvoicePermissions TABLE ([Code] NVARCHAR(100), [Name] NVARCHAR(150), [Module] NVARCHAR(50), [Description] NVARCHAR(250));

INSERT INTO @InvoicePermissions ([Code], [Name], [Module], [Description]) VALUES
('student.invoice.view', N'Xem invoice học phí trường', 'STUDENT', N'Xem invoice, hạn thanh toán, số tiền và trạng thái thanh toán học phí trường'),
('student.invoice.manage', N'Ghi nhận invoice học phí trường', 'STUDENT', N'Tạo/sửa invoice học phí trường khi chưa thanh toán'),
('student.invoice.confirm_payment', N'Xác nhận thanh toán học phí trường', 'STUDENT', N'Đánh dấu đã chuyển tiền cho trường và trường đã xác nhận');

MERGE [dbo].[Identity_Permissions] AS target
USING @InvoicePermissions AS src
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
    WHERE p.[Code] IN ('student.invoice.view', 'student.invoice.manage', 'student.invoice.confirm_payment')
      AND NOT EXISTS (
          SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
          WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]
      );
END;
GO

-- =========================================================================
-- PHẦN 5: SP HỒ SƠ TÀI CHÍNH BẢO LÃNH
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Sponsorship_GetByPartyId]
    @PartyId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @ReferenceDate DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
        SET @PartyId = NULL;

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
        SET @HasGlobalScope = 1;

    IF NOT EXISTS (
        SELECT 1 FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, 0, @ReferenceDate) s
        WHERE s.[PartyId] = @PartyId
    )
        SET @PartyId = NULL;

    SELECT
        sf.[Id],
        sf.[PartyId],
        sf.[Purpose],
        sf.[SponsorFamilyMemberId],
        COALESCE(fm.[FullName], sf.[SponsorName]) AS [SponsorName],
        rel.[Name] AS [SponsorRelationshipName],
        COALESCE(sf.[IncomeSource], fm.[Occupation]) AS [IncomeSource],
        sf.[DocumentId],
        d.[OriginalFileName] AS [DocumentFileName],
        sf.[PreparedDate],
        sf.[PreparedByEmployeeId],
        LTRIM(RTRIM(CONCAT(ep.[LastName], N' ', ep.[FirstName]))) AS [PreparedByName],
        sf.[Note],
        sf.[UpdatedAtUtc],
        sf.[RowVersion]
    FROM [dbo].[Std_StudentSponsorshipFiles] sf
    LEFT JOIN [dbo].[Std_StudentFamilyMembers] fm ON fm.[Id] = sf.[SponsorFamilyMemberId] AND fm.[IsDeleted] = 0
    LEFT JOIN [dbo].[System_MasterDataItems] rel ON rel.[Id] = fm.[RelationshipItemId]
    LEFT JOIN [dbo].[Doc_Documents] d ON d.[Id] = sf.[DocumentId] AND d.[IsDeleted] = 0
    LEFT JOIN [dbo].[Hrm_Employees] e ON e.[Id] = sf.[PreparedByEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] ep ON ep.[PartyId] = e.[PartyId]
    WHERE sf.[PartyId] = @PartyId AND sf.[IsDeleted] = 0
    ORDER BY CASE sf.[Purpose] WHEN N'School' THEN 1 ELSE 2 END;
END;
GO

-- =========================================================================
-- PHẦN 6: SP INVOICE (theo học viên & danh sách toàn phạm vi)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Invoice_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @PartyId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @Status NVARCHAR(30) = NULL,
    @IntakeTermItemId UNIQUEIDENTIFIER = NULL,
    @TargetSchoolItemId UNIQUEIDENTIFIER = NULL,
    @DueFilter NVARCHAR(20) = NULL,          -- Overdue | DueSoon (≤ 7 ngày) | Open (chưa thanh toán)
    @PageNumber INT = 1,
    @PageSize INT = 50
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @ReferenceDate DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
        SET @CurrentUserId = NULL;

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
        SET @HasGlobalScope = 1;

    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 50;
    IF @PageSize > 200 SET @PageSize = 200;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');

    SELECT
        inv.[Id],
        inv.[PartyId],
        s.[Code] AS [StudentCode],
        s.[FullName] AS [StudentFullName],
        inv.[TargetSchoolItemId],
        sch.[Name] AS [TargetSchoolName],
        inv.[IntakeTermItemId],
        it.[Name] AS [IntakeTermName],
        inv.[InvoiceNumber],
        inv.[ReceivedDate],
        inv.[DueDate],
        inv.[Currency],
        inv.[Amount],
        inv.[ExchangeRate],
        inv.[ExchangeRateDate],
        inv.[ExchangeRateSource],
        inv.[AmountVnd],
        inv.[TransferDate],
        inv.[Status],
        CAST(CASE WHEN inv.[Status] NOT IN (N'Paid', N'SchoolConfirmed') AND inv.[DueDate] < @ReferenceDate THEN 1 ELSE 0 END AS BIT) AS [IsOverdue],
        CASE WHEN inv.[DueDate] IS NULL THEN NULL ELSE DATEDIFF(DAY, @ReferenceDate, inv.[DueDate]) END AS [DaysToDue],
        inv.[InvoiceDocumentId],
        invd.[OriginalFileName] AS [InvoiceDocumentFileName],
        inv.[PaymentProofDocumentId],
        pfd.[OriginalFileName] AS [PaymentProofFileName],
        pcu.[FullName] AS [PaymentConfirmedByName],
        inv.[PaymentConfirmedAtUtc],
        scu.[FullName] AS [SchoolConfirmedByName],
        inv.[SchoolConfirmedAtUtc],
        inv.[Note],
        inv.[CreatedAtUtc],
        inv.[UpdatedAtUtc],
        inv.[RowVersion]
    INTO #Inv
    FROM [dbo].[Std_StudentSchoolInvoices] inv
    JOIN [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, 0, @ReferenceDate) s ON s.[PartyId] = inv.[PartyId]
    LEFT JOIN [dbo].[System_MasterDataItems] sch ON sch.[Id] = inv.[TargetSchoolItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] it ON it.[Id] = inv.[IntakeTermItemId]
    LEFT JOIN [dbo].[Doc_Documents] invd ON invd.[Id] = inv.[InvoiceDocumentId] AND invd.[IsDeleted] = 0
    LEFT JOIN [dbo].[Doc_Documents] pfd ON pfd.[Id] = inv.[PaymentProofDocumentId] AND pfd.[IsDeleted] = 0
    LEFT JOIN [dbo].[Identity_Users] pcu ON pcu.[Id] = inv.[PaymentConfirmedByUserId]
    LEFT JOIN [dbo].[Identity_Users] scu ON scu.[Id] = inv.[SchoolConfirmedByUserId]
    WHERE inv.[IsDeleted] = 0
      AND @CurrentUserId IS NOT NULL
      AND (@PartyId IS NULL OR inv.[PartyId] = @PartyId)
      AND (@IntakeTermItemId IS NULL OR inv.[IntakeTermItemId] = @IntakeTermItemId)
      AND (@TargetSchoolItemId IS NULL OR inv.[TargetSchoolItemId] = @TargetSchoolItemId)
      AND (
          @SearchTerm IS NULL
          OR s.[Code] LIKE N'%' + @SearchTerm + N'%'
          OR s.[FullName] LIKE N'%' + @SearchTerm + N'%'
          OR inv.[InvoiceNumber] LIKE N'%' + @SearchTerm + N'%'
      );

    -- Tổng hợp theo trạng thái (trước khi lọc trạng thái/hạn) cho thanh KPI.
    SELECT
        COUNT(*) AS [TotalCount],
        SUM(CASE WHEN [Status] = N'NotReceived' THEN 1 ELSE 0 END) AS [NotReceivedCount],
        SUM(CASE WHEN [Status] = N'Received' THEN 1 ELSE 0 END) AS [ReceivedCount],
        SUM(CASE WHEN [Status] = N'AwaitingPayment' THEN 1 ELSE 0 END) AS [AwaitingPaymentCount],
        SUM(CASE WHEN [Status] = N'Paid' THEN 1 ELSE 0 END) AS [PaidCount],
        SUM(CASE WHEN [Status] = N'SchoolConfirmed' THEN 1 ELSE 0 END) AS [SchoolConfirmedCount],
        SUM(CASE WHEN [IsOverdue] = 1 THEN 1 ELSE 0 END) AS [OverdueCount],
        SUM(CASE WHEN [Status] NOT IN (N'Paid', N'SchoolConfirmed') AND [DaysToDue] BETWEEN 0 AND 7 THEN 1 ELSE 0 END) AS [DueSoonCount],
        CAST(ISNULL(SUM(CASE WHEN [Status] NOT IN (N'Paid', N'SchoolConfirmed') THEN [AmountVnd] END), 0) AS DECIMAL(18,0)) AS [OutstandingVnd],
        CAST(ISNULL(SUM(CASE WHEN [Status] IN (N'Paid', N'SchoolConfirmed') THEN [AmountVnd] END), 0) AS DECIMAL(18,0)) AS [PaidVnd]
    FROM #Inv;

    ;WITH Filtered AS (
        SELECT * FROM #Inv
        WHERE (@Status IS NULL OR [Status] = @Status)
          AND (
              @DueFilter IS NULL
              OR (@DueFilter = N'Overdue' AND [IsOverdue] = 1)
              OR (@DueFilter = N'DueSoon' AND [Status] NOT IN (N'Paid', N'SchoolConfirmed') AND [DaysToDue] BETWEEN 0 AND 7)
              OR (@DueFilter = N'Open' AND [Status] NOT IN (N'Paid', N'SchoolConfirmed'))
          )
    )
    SELECT f.*, COUNT(*) OVER () AS [TotalRows]
    FROM Filtered f
    ORDER BY
        CASE WHEN f.[Status] IN (N'Paid', N'SchoolConfirmed') THEN 1 ELSE 0 END,
        CASE WHEN f.[DueDate] IS NULL THEN 1 ELSE 0 END,
        f.[DueDate],
        f.[CreatedAtUtc] DESC
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;

    DROP TABLE #Inv;
END;
GO

-- =========================================================================
-- PHẦN 7 (G21): DANH SÁCH FILE ĐỂ TẢI / XUẤT ZIP THEO TÊN FILE CHUẨN
--   Chỉ hạng mục của checklist đang hiệu lực, có bản scan còn tồn tại, trong phạm vi dữ liệu.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Checklist_GetExportFiles]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @PartyId UNIQUEIDENTIFIER = NULL,
    @ItemId UNIQUEIDENTIFIER = NULL,
    @StageCode NVARCHAR(50) = NULL,
    @PassedOnly BIT = 0
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @ReferenceDate DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
        SET @CurrentUserId = NULL;

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
        SET @HasGlobalScope = 1;

    SELECT
        i.[Id] AS [ItemId],
        sc.[PartyId],
        s.[Code] AS [StudentCode],
        s.[FullName] AS [StudentFullName],
        i.[StageCode],
        i.[StageName],
        i.[StageOrder],
        i.[DocumentCode],
        i.[DocumentName],
        i.[DisplayOrder],
        i.[Status],
        i.[FileNamePattern],
        i.[DocumentId],
        d.[OriginalFileName],
        d.[ContentType]
    FROM [dbo].[Std_StudentChecklistItems] i
    JOIN [dbo].[Std_StudentChecklists] sc ON sc.[Id] = i.[StudentChecklistId] AND sc.[Status] = N'Active'
    JOIN [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, 0, @ReferenceDate) s ON s.[PartyId] = sc.[PartyId]
    JOIN [dbo].[Doc_Documents] d ON d.[Id] = i.[DocumentId] AND d.[IsDeleted] = 0
    WHERE @CurrentUserId IS NOT NULL
      AND (@PartyId IS NOT NULL OR @ItemId IS NOT NULL)
      AND (@PartyId IS NULL OR sc.[PartyId] = @PartyId)
      AND (@ItemId IS NULL OR i.[Id] = @ItemId)
      AND (@StageCode IS NULL OR i.[StageCode] = @StageCode)
      AND (ISNULL(@PassedOnly, 0) = 0 OR i.[Status] = N'Passed')
    ORDER BY i.[StageOrder], i.[DisplayOrder], i.[DocumentName];
END;
GO

PRINT '--- Migration 20261113_0041 completed ---';
GO
