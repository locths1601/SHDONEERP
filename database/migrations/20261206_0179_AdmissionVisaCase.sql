-- =========================================================================
-- MIGRATION: 20261206_0179_AdmissionVisaCase.sql
-- Module: AdmissionVisa — Hồ sơ visa theo hồ sơ du học (PO-3, US-KR-11)
-- Quyết định PO 06/12/2026: làm phần lõi Visa Case ngay; SLA, trạng thái riêng của KVAC,
-- giao việc bổ sung (AC02) và minh chứng tệp: TBD, cấu hình sau.
--
-- Nội dung:
--   1. Bảng Adm_VisaCases    : 1 hồ sơ visa / 1 hồ sơ du học (UNIQUE StudentApplicationId), chép phạm vi LE/BU/Branch.
--   2. Bảng Adm_VisaAttempts : các lần nộp (AttemptNo 1..n), giữ lại mọi lần cũ (AC03).
--                              Số biên nhận (ReceiptNumber) không trùng trên toàn hệ thống (negative case "trùng biên nhận").
--   3. sp_Admission_VisaCase_GetByApplicationId (@ApplicationId, @CurrentUserId): fail-closed theo
--      fn_Security_HasRowScopePermission(admission.visa.view) trên phạm vi của hồ sơ du học.
--   4. Quyền admission.visa.view / .manage / .approve (Rule 40) + cấp cho nhóm ADMINISTRATORS.
--
-- Phụ thuộc: 0015 (Adm_StudentApplications), 0083 (fn_Security_HasRowScopePermission).
-- Safety: Idempotent (IF NOT EXISTS, CREATE OR ALTER, MERGE). Không NOLOCK, không SQL động.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261206_0179: Admission visa case (PO-3) ---';
GO

-- =========================================================================
-- 1. Adm_VisaCases
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Adm_VisaCases' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Adm_VisaCases] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Adm_VisaCases_Id DEFAULT NEWSEQUENTIALID(),
        [StudentApplicationId] UNIQUEIDENTIFIER NOT NULL,
        [StudentPartyId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [BusinessUnitId] UNIQUEIDENTIFIER NULL,
        [BranchId] UNIQUEIDENTIFIER NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT DF_Adm_VisaCases_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT PK_Adm_VisaCases PRIMARY KEY ([Id]),
        CONSTRAINT FK_Adm_VisaCases_StudentApplication FOREIGN KEY ([StudentApplicationId])
            REFERENCES [dbo].[Adm_StudentApplications] ([Id]),
        CONSTRAINT FK_Adm_VisaCases_StudentParty FOREIGN KEY ([StudentPartyId])
            REFERENCES [dbo].[Party_Parties] ([Id]),
        CONSTRAINT FK_Adm_VisaCases_LegalEntity FOREIGN KEY ([LegalEntityId])
            REFERENCES [dbo].[Org_LegalEntities] ([Id])
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Adm_VisaCases_StudentApplicationId' AND object_id = OBJECT_ID('[dbo].[Adm_VisaCases]'))
    CREATE UNIQUE INDEX [UX_Adm_VisaCases_StudentApplicationId] ON [dbo].[Adm_VisaCases] ([StudentApplicationId]);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Adm_VisaCases_StudentPartyId' AND object_id = OBJECT_ID('[dbo].[Adm_VisaCases]'))
    CREATE INDEX [IX_Adm_VisaCases_StudentPartyId] ON [dbo].[Adm_VisaCases] ([StudentPartyId]);
GO

-- =========================================================================
-- 2. Adm_VisaAttempts
--    Status: Submitted | SupplementRequested | Interview (đang mở)
--            Granted | Refused | Withdrawn         (đã đóng, không sửa nữa)
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Adm_VisaAttempts' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[Adm_VisaAttempts] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Adm_VisaAttempts_Id DEFAULT NEWSEQUENTIALID(),
        [VisaCaseId] UNIQUEIDENTIFIER NOT NULL,
        [AttemptNo] INT NOT NULL,
        [SubmissionChannel] NVARCHAR(100) NOT NULL,
        [SubmittedOn] DATE NOT NULL,
        [ReceiptNumber] NVARCHAR(50) NULL,
        [Status] NVARCHAR(30) NOT NULL CONSTRAINT DF_Adm_VisaAttempts_Status DEFAULT 'Submitted',
        [SupplementNote] NVARCHAR(1000) NULL,
        [SupplementDueDate] DATE NULL,
        [InterviewOn] DATE NULL,
        [ResultOn] DATE NULL,
        [ResultSource] NVARCHAR(200) NULL,
        [Notes] NVARCHAR(1000) NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [ResultRecordedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT DF_Adm_VisaAttempts_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT PK_Adm_VisaAttempts PRIMARY KEY ([Id]),
        CONSTRAINT FK_Adm_VisaAttempts_VisaCase FOREIGN KEY ([VisaCaseId])
            REFERENCES [dbo].[Adm_VisaCases] ([Id]),
        CONSTRAINT CK_Adm_VisaAttempts_Status CHECK ([Status] IN
            (N'Submitted', N'SupplementRequested', N'Interview', N'Granted', N'Refused', N'Withdrawn')),
        CONSTRAINT CK_Adm_VisaAttempts_AttemptNo CHECK ([AttemptNo] >= 1),
        CONSTRAINT CK_Adm_VisaAttempts_Result CHECK (
            [Status] NOT IN (N'Granted', N'Refused') OR ([ResultOn] IS NOT NULL AND [ResultSource] IS NOT NULL))
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Adm_VisaAttempts_Case_AttemptNo' AND object_id = OBJECT_ID('[dbo].[Adm_VisaAttempts]'))
    CREATE UNIQUE INDEX [UX_Adm_VisaAttempts_Case_AttemptNo] ON [dbo].[Adm_VisaAttempts] ([VisaCaseId], [AttemptNo]);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Adm_VisaAttempts_ReceiptNumber' AND object_id = OBJECT_ID('[dbo].[Adm_VisaAttempts]'))
    CREATE UNIQUE INDEX [UX_Adm_VisaAttempts_ReceiptNumber] ON [dbo].[Adm_VisaAttempts] ([ReceiptNumber])
        WHERE [ReceiptNumber] IS NOT NULL;
GO

-- =========================================================================
-- 3. sp_Admission_VisaCase_GetByApplicationId (policy: admission.visa.view)
--    Result 1: hồ sơ visa (0 hoặc 1 dòng). Result 2: các lần nộp, mới nhất trước.
--    Không có quyền theo phạm vi hồ sơ du học → cả hai kết quả rỗng.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Admission_VisaCase_GetByApplicationId]
    @ApplicationId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @IsAllowed BIT = 0;

    IF @CurrentUserId IS NOT NULL AND @ApplicationId IS NOT NULL
        SELECT @IsAllowed = sp.[HasPermission]
        FROM [dbo].[Adm_StudentApplications] a
        CROSS APPLY [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'admission.visa.view', a.[LegalEntityId], a.[BusinessUnitId], a.[BranchId]) sp
        WHERE a.[Id] = @ApplicationId AND a.[IsDeleted] = 0;

    SELECT
        vc.[Id],
        vc.[StudentApplicationId],
        vc.[StudentPartyId],
        vc.[CreatedAtUtc],
        vc.[UpdatedAtUtc],
        CONVERT(VARCHAR(50), (SELECT CAST(vc.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersion]
    FROM [dbo].[Adm_VisaCases] vc
    WHERE vc.[StudentApplicationId] = @ApplicationId AND @IsAllowed = 1;

    SELECT
        va.[Id],
        va.[VisaCaseId],
        va.[AttemptNo],
        va.[SubmissionChannel],
        va.[SubmittedOn],
        va.[ReceiptNumber],
        va.[Status],
        va.[SupplementNote],
        va.[SupplementDueDate],
        va.[InterviewOn],
        va.[ResultOn],
        va.[ResultSource],
        va.[Notes],
        va.[CreatedByUserId],
        cu.[FullName] AS [CreatedByName],
        va.[UpdatedByUserId],
        uu.[FullName] AS [UpdatedByName],
        va.[ResultRecordedByUserId],
        ru.[FullName] AS [ResultRecordedByName],
        va.[CreatedAtUtc],
        va.[UpdatedAtUtc],
        CONVERT(VARCHAR(50), (SELECT CAST(va.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersion]
    FROM [dbo].[Adm_VisaAttempts] va
    JOIN [dbo].[Adm_VisaCases] vc ON vc.[Id] = va.[VisaCaseId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = va.[CreatedByUserId]
    LEFT JOIN [dbo].[Identity_Users] uu ON uu.[Id] = va.[UpdatedByUserId]
    LEFT JOIN [dbo].[Identity_Users] ru ON ru.[Id] = va.[ResultRecordedByUserId]
    WHERE vc.[StudentApplicationId] = @ApplicationId AND @IsAllowed = 1
    ORDER BY va.[AttemptNo] DESC;
END;
GO

-- =========================================================================
-- 4. Quyền (Rule 40)
--   admission.visa.view    : xem hồ sơ visa và các lần nộp
--   admission.visa.manage  : ghi lần nộp, cập nhật tiến trình (bổ sung, phỏng vấn, rút)
--   admission.visa.approve : ghi kết quả chính thức (Đậu / Trượt)
-- =========================================================================
DECLARE @VisaPermissions TABLE ([Code] NVARCHAR(100), [Name] NVARCHAR(150), [Module] NVARCHAR(50), [Description] NVARCHAR(250));

INSERT INTO @VisaPermissions ([Code], [Name], [Module], [Description]) VALUES
('admission.visa.view', N'Xem hồ sơ visa', 'ADMISSIONVISA', N'Xem hồ sơ visa và các lần nộp của hồ sơ du học'),
('admission.visa.manage', N'Cập nhật hồ sơ visa', 'ADMISSIONVISA', N'Ghi lần nộp visa, cập nhật yêu cầu bổ sung, lịch phỏng vấn, rút hồ sơ'),
('admission.visa.approve', N'Ghi kết quả visa', 'ADMISSIONVISA', N'Ghi kết quả visa chính thức (Đậu / Trượt) kèm nguồn và ngày có kết quả');

MERGE [dbo].[Identity_Permissions] AS target
USING @VisaPermissions AS src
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
    WHERE p.[Code] IN ('admission.visa.view', 'admission.visa.manage', 'admission.visa.approve')
      AND NOT EXISTS (
          SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
          WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]
      );
END;
GO

PRINT '--- Migration 20261206_0179 completed ---';
GO
