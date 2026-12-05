-- =========================================================================
-- MIGRATION: 20261122_0059_RowVersionBase64InAdmissionSps.sql
-- Module: Admission/Visa + Party Student (Hồ sơ du học 360°)
-- Mô tả (QA 22/11/2026 — BUG-ADM-01):
--   Mọi thao tác cần RowVersion trên hồ sơ du học đều lỗi (Nộp hồ sơ / Thẩm định / Chấp thuận / Từ chối,
--   Thẩm định – Từ chối từng hạng mục visa): API trả 400 "RowVersion không đúng định dạng Base64" hoặc 409.
--   Lỗi gốc: SP xuất RowVersion bằng CONVERT(VARCHAR(50), x.[RowVersion], 2). Với kiểu rowversion/timestamp,
--   SQL Server KHÔNG áp dụng style 2 (hex) mà trả chuỗi byte thô -> client nhận ký tự rác, mất dữ liệu khi
--   đổi code page. Tầng ghi (validator + VerifyRowVersion) luôn chờ Base64.
--   Sửa: xuất Base64 thật bằng (SELECT CAST(x.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64).
--   Định nghĩa SP lấy nguyên từ CSDL hiện hành; chỉ đổi biểu thức RowVersion, không đổi logic khác.
-- =========================================================================
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

-- 2. STORED PROCEDURE: sp_Party_Student_GetDetailById
CREATE OR ALTER PROCEDURE [dbo].[sp_Party_Student_GetDetailById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;

    -- Result 1: Thống kê và thông tin Party / Person
    SELECT 
        p.[Id],
        p.[Code],
        p.[PartyType],
        p.[Status],
        p.[CreatedAtUtc],
        CAST(NULL AS DATETIME2(7)) AS [UpdatedAtUtc],
        CONVERT(VARCHAR(50), (SELECT CAST(p.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersionBase64],
        per.[FirstName],
        per.[LastName],
        (per.[LastName] + ' ' + per.[FirstName]) AS [FullName],
        per.[DateOfBirth],
        per.[Gender],
        per.[Nationality]
    FROM [dbo].[Party_Parties] p
    LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
    WHERE p.[Id] = @Id AND p.[IsDeleted] = 0;

    -- Result 2: PartyRoles
    SELECT 
        pr.[Id],
        pr.[RoleType],
        pr.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        pr.[IsActive],
        CAST(NULL AS DATETIME2(7)) AS [EffectiveFromUtc],
        CAST(NULL AS DATETIME2(7)) AS [EffectiveToUtc]
    FROM [dbo].[Party_PartyRoles] pr
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = pr.[LegalEntityId]
    WHERE pr.[PartyId] = @Id;

    -- Result 3: Contact Methods
    SELECT 
        cm.[Id],
        cm.[ContactType],
        cm.[Value],
        cm.[IsPrimary],
        CAST(NULL AS NVARCHAR(500)) AS [Notes]
    FROM [dbo].[Party_PartyContactMethods] cm
    WHERE cm.[PartyId] = @Id;

    -- Result 4: Identifications
    SELECT 
        pi.[Id],
        pi.[IdentificationType] AS [IdType],
        pi.[IdentificationNumber] AS [IdNumber],
        pi.[IssueDate],
        pi.[ExpiryDate],
        pi.[IssuingAuthority] AS [IssuePlace],
        CAST(1 AS BIT) AS [IsPrimary]
    FROM [dbo].[Party_PartyIdentifications] pi
    WHERE pi.[PartyId] = @Id;

    -- Result 5: Relationships (Thân nhân, người giám hộ)
    SELECT 
        rel.[Id],
        rel.[FromPartyId] AS [PartyId],
        rel.[ToPartyId] AS [RelatedPartyId],
        rel.[RelationshipType],
        rel.[RelatedPersonName],
        rel.[PhoneNumber],
        rel.[Email],
        rel.[NationalId],
        rel.[Occupation],
        rel.[Address],
        rel.[IsEmergencyContact],
        rel.[IsLegalGuardian],
        rel.[IsFinancialSponsor],
        rel.[Notes],
        rel.[IsActive]
    FROM [dbo].[Party_PartyRelationships] rel
    WHERE rel.[FromPartyId] = @Id AND rel.[IsActive] = 1;
END;
GO

-- 4. STORED PROCEDURE: sp_Admission_Application_GetDetailById
CREATE OR ALTER PROCEDURE [dbo].[sp_Admission_Application_GetDetailById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;

    -- Result 1: Thông tin chi tiết hồ sơ
    SELECT 
        a.[Id],
        a.[ApplicationCode],
        a.[StudentPartyId],
        (per.[LastName] + ' ' + per.[FirstName]) AS [StudentName],
        p.[Code] AS [StudentCode],
        a.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        a.[BusinessUnitId],
        bu.[Name] AS [BusinessUnitName],
        a.[BranchId],
        br.[Name] AS [BranchName],
        a.[TargetMarket],
        a.[IntakeTerm],
        a.[ProgramName],
        a.[Status],
        a.[AssignedUserId],
        u.[FullName] AS [AssignedUserName],
        a.[Notes],
        CONVERT(VARCHAR(50), (SELECT CAST(a.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersion],
        a.[CreatedAtUtc],
        a.[UpdatedAtUtc]
    FROM [dbo].[Adm_StudentApplications] a
    JOIN [dbo].[Party_Parties] p ON p.[Id] = a.[StudentPartyId]
    JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = a.[LegalEntityId]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = a.[BusinessUnitId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = a.[BranchId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = a.[AssignedUserId]
    WHERE a.[Id] = @Id AND a.[IsDeleted] = 0;

    -- Result 2: Danh mục Checklist items
    SELECT 
        c.[Id],
        c.[StudentApplicationId],
        c.[ItemCode],
        c.[ItemName],
        c.[Category],
        c.[IsRequired],
        c.[Status],
        c.[Notes],
        c.[RejectionReason],
        c.[VerifiedByUserId],
        vu.[FullName] AS [VerifiedByName],
        c.[VerifiedAtUtc],
        CONVERT(VARCHAR(50), (SELECT CAST(c.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersion]
    FROM [dbo].[Adm_ChecklistItems] c
    LEFT JOIN [dbo].[Identity_Users] vu ON vu.[Id] = c.[VerifiedByUserId]
    WHERE c.[StudentApplicationId] = @Id
    ORDER BY c.[IsRequired] DESC, c.[Category] ASC, c.[ItemCode] ASC;

    -- Result 3: Danh sách Document links của các checklist items
    SELECT 
        l.[Id],
        l.[ChecklistItemId],
        l.[DocumentId],
        d.[Title] AS [DocumentTitle],
        d.[DocumentType],
        d.[OriginalFileName],
        d.[ContentType],
        d.[FileSizeBytes],
        d.[Sha256Checksum],
        l.[LinkedByUserId],
        lu.[FullName] AS [LinkedByName],
        l.[LinkedAtUtc]
    FROM [dbo].[Adm_ApplicationDocumentLinks] l
    JOIN [dbo].[Adm_ChecklistItems] c ON c.[Id] = l.[ChecklistItemId]
    JOIN [dbo].[Doc_Documents] d ON d.[Id] = l.[DocumentId] AND d.[IsDeleted] = 0
    LEFT JOIN [dbo].[Identity_Users] lu ON lu.[Id] = l.[LinkedByUserId]
    WHERE c.[StudentApplicationId] = @Id
    ORDER BY l.[LinkedAtUtc] DESC;
END;
GO

-- 6. STORED PROCEDURE: sp_Admission_Checklist_GetByApplicationId
CREATE OR ALTER PROCEDURE [dbo].[sp_Admission_Checklist_GetByApplicationId]
    @ApplicationId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;

    -- Result 1: Checklist items
    SELECT 
        c.[Id],
        c.[StudentApplicationId],
        c.[ItemCode],
        c.[ItemName],
        c.[Category],
        c.[IsRequired],
        c.[Status],
        c.[Notes],
        c.[RejectionReason],
        c.[VerifiedByUserId],
        vu.[FullName] AS [VerifiedByName],
        c.[VerifiedAtUtc],
        CONVERT(VARCHAR(50), (SELECT CAST(c.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersion]
    FROM [dbo].[Adm_ChecklistItems] c
    LEFT JOIN [dbo].[Identity_Users] vu ON vu.[Id] = c.[VerifiedByUserId]
    WHERE c.[StudentApplicationId] = @ApplicationId
    ORDER BY c.[IsRequired] DESC, c.[Category] ASC, c.[ItemCode] ASC;

    -- Result 2: Document links
    SELECT 
        l.[Id],
        l.[ChecklistItemId],
        l.[DocumentId],
        d.[Title] AS [DocumentTitle],
        d.[DocumentType],
        d.[OriginalFileName],
        d.[ContentType],
        d.[FileSizeBytes],
        d.[Sha256Checksum],
        l.[LinkedByUserId],
        lu.[FullName] AS [LinkedByName],
        l.[LinkedAtUtc]
    FROM [dbo].[Adm_ApplicationDocumentLinks] l
    JOIN [dbo].[Adm_ChecklistItems] c ON c.[Id] = l.[ChecklistItemId]
    JOIN [dbo].[Doc_Documents] d ON d.[Id] = l.[DocumentId] AND d.[IsDeleted] = 0
    LEFT JOIN [dbo].[Identity_Users] lu ON lu.[Id] = l.[LinkedByUserId]
    WHERE c.[StudentApplicationId] = @ApplicationId
    ORDER BY l.[LinkedAtUtc] DESC;
END;
GO

-- 7. STORED PROCEDURE: sp_Admission_Checklist_GetById
CREATE OR ALTER PROCEDURE [dbo].[sp_Admission_Checklist_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL
    BEGIN
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [Id];
        RETURN;
    END;

    -- Result 1: Checklist item
    SELECT 
        c.[Id],
        c.[StudentApplicationId],
        c.[ItemCode],
        c.[ItemName],
        c.[Category],
        c.[IsRequired],
        c.[Status],
        c.[Notes],
        c.[RejectionReason],
        c.[VerifiedByUserId],
        vu.[FullName] AS [VerifiedByName],
        c.[VerifiedAtUtc],
        CONVERT(VARCHAR(50), (SELECT CAST(c.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersion]
    FROM [dbo].[Adm_ChecklistItems] c
    LEFT JOIN [dbo].[Identity_Users] vu ON vu.[Id] = c.[VerifiedByUserId]
    WHERE c.[Id] = @Id;

    -- Result 2: Document links
    SELECT 
        l.[Id],
        l.[ChecklistItemId],
        l.[DocumentId],
        d.[Title] AS [DocumentTitle],
        d.[DocumentType],
        d.[OriginalFileName],
        d.[ContentType],
        d.[FileSizeBytes],
        d.[Sha256Checksum],
        l.[LinkedByUserId],
        lu.[FullName] AS [LinkedByName],
        l.[LinkedAtUtc]
    FROM [dbo].[Adm_ApplicationDocumentLinks] l
    JOIN [dbo].[Doc_Documents] d ON d.[Id] = l.[DocumentId] AND d.[IsDeleted] = 0
    LEFT JOIN [dbo].[Identity_Users] lu ON lu.[Id] = l.[LinkedByUserId]
    WHERE l.[ChecklistItemId] = @Id
    ORDER BY l.[LinkedAtUtc] DESC;
END;
GO
