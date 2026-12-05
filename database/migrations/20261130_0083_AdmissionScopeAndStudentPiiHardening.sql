-- =========================================================================
-- MIGRATION: 20261130_0083_AdmissionScopeAndStudentPiiHardening.sql
-- Module: AdmissionVisa + Party360 (Student) + Student Directory
-- Mô tả (Security P0 — audit BE-SEC-1/2/3):
--   BE-SEC-1 (IDOR): sp_Admission_Application_GetDetailById, sp_Admission_Checklist_GetByApplicationId,
--     sp_Admission_Checklist_GetById, sp_Admission_Application_GetByStudentPartyId chỉ kiểm tra
--     @CurrentUserId IS NULL rồi trả dữ liệu theo Id -> mọi user đã đăng nhập (có quyền endpoint ở bất kỳ
--     pháp nhân nào) đọc được hồ sơ / checklist / link tài liệu của pháp nhân khác bằng cách đoán GUID.
--     Sửa: user phải active + giữ quyền (admission.application.view / admission.dossier.view — đúng policy
--     controller) trong CÙNG membership có scope (Global / LegalEntity / BusinessUnit / Branch) phủ dòng dữ liệu.
--     Không đạt -> trả result set rỗng đúng shape (fail-closed).
--   BE-SEC-2: sp_Party_Student_GetDetailById trả IdentificationNumber, ContactMethods, thân nhân (CCCD, SĐT,
--     email) theo Id, không kiểm tra scope. Sửa: scope party.profile.view như sp_Party_GetById (mở rộng thêm
--     scope theo Std_StudentProfiles) + mask PII khi user không có party.pii.view trong scope của học viên.
--   BE-SEC-3: các SP Student Directory đặt @HasPiiAccess = 1 nếu user có party.pii.view ở BẤT KỲ nhóm nào
--     (không gắn scope của dòng, SP danh sách không kiểm tra Identity_Users.IsActive trong phép tính PII).
--     Sửa: PII được bỏ mask theo TỪNG DÒNG qua fn_Security_HasRowScopePermission(party.pii.view, scope của dòng):
--       * fn_Student_Directory_ScopedStudents: PrimaryPhone / PrimaryEmail mask theo dòng.
--       * sp_Student_Directory_Export / GetPagedList / GetStats: số định danh / hộ chiếu + tìm kiếm theo PII thô
--         chỉ áp dụng cho dòng mà user có party.pii.view trong scope (chống "search oracle").
--       * sp_Student_Directory_GetByPartyId / GetQuickView360: @HasPiiAccess tính lại theo scope của hồ sơ đích.
--       * sp_Party_Student_GetPagedList: mask SĐT / email theo pháp nhân của dòng.
--   Định nghĩa các SP Student Directory lấy NGUYÊN VĂN bản mới nhất (0037/0056/0058/0060/0062/0015), chỉ đổi
--   biểu thức PII; danh sách tham số và tên/thứ tự cột kết quả giữ nguyên.
--   Idempotent: toàn bộ dùng CREATE OR ALTER.
-- =========================================================================
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

-- =========================================================================
-- 1. HELPER: quyền theo scope của MỘT dòng dữ liệu (Direct GBAC v4.2, deny-by-default)
--    Trả 1 dòng [HasPermission] BIT. NULL user / user inactive / scope không khớp -> 0.
--    ADMINISTRATORS (nhóm active) giữ nguyên hành vi bypass như các SP hiện hữu.
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Security_HasRowScopePermission]
(
    @UserId UNIQUEIDENTIFIER,
    @PermissionCode NVARCHAR(100),
    @LegalEntityId UNIQUEIDENTIFIER,
    @BusinessUnitId UNIQUEIDENTIFIER,
    @BranchId UNIQUEIDENTIFIER
)
RETURNS TABLE
AS
RETURN
    SELECT CAST(CASE WHEN EXISTS (
        SELECT 1
        FROM [dbo].[Identity_Users] u
        WHERE u.[Id] = @UserId
          AND u.[IsActive] = 1
          AND (
              EXISTS (
                  SELECT 1
                  FROM [dbo].[Identity_UserGroupMembers] m
                  JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
                  WHERE m.[UserId] = u.[Id] AND g.[Code] = 'ADMINISTRATORS' AND g.[IsActive] = 1
              )
              OR EXISTS (
                  SELECT 1
                  FROM [dbo].[Identity_UserGroupMembers] m
                  JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
                  JOIN [dbo].[Identity_UserGroupPermissions] gp ON gp.[UserGroupId] = g.[Id]
                  JOIN [dbo].[Identity_Permissions] p ON p.[Id] = gp.[PermissionId]
                  WHERE m.[UserId] = u.[Id]
                    AND g.[IsActive] = 1
                    AND p.[Code] = @PermissionCode
                    AND (
                        g.[ScopeType] = 'Global'
                        OR (g.[ScopeType] = 'LegalEntity' AND m.[ScopeLegalEntityId] = @LegalEntityId)
                        OR (g.[ScopeType] = 'BusinessUnit' AND (
                            m.[ScopeBusinessUnitId] = @BusinessUnitId
                            OR EXISTS (
                                SELECT 1 FROM [dbo].[Org_Branches] br
                                WHERE br.[Id] = @BranchId
                                  AND br.[BusinessUnitId] = m.[ScopeBusinessUnitId]
                                  AND br.[IsDeleted] = 0
                            )
                        ))
                        OR (g.[ScopeType] = 'Branch' AND m.[ScopeBranchId] = @BranchId)
                    )
              )
          )
    ) THEN 1 ELSE 0 END AS BIT) AS [HasPermission];
GO

-- =========================================================================
-- 2. BE-SEC-1: sp_Admission_Application_GetDetailById (policy: admission.application.view)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Admission_Application_GetDetailById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Fail-closed: chỉ trả dữ liệu khi user active giữ quyền trong membership có scope phủ hồ sơ.
    DECLARE @IsAllowed BIT = 0;

    IF @CurrentUserId IS NOT NULL AND @Id IS NOT NULL
        SELECT @IsAllowed = sp.[HasPermission]
        FROM [dbo].[Adm_StudentApplications] a
        CROSS APPLY [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'admission.application.view', a.[LegalEntityId], a.[BusinessUnitId], a.[BranchId]) sp
        WHERE a.[Id] = @Id AND a.[IsDeleted] = 0;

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
    WHERE a.[Id] = @Id AND a.[IsDeleted] = 0 AND @IsAllowed = 1;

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
    WHERE c.[StudentApplicationId] = @Id AND @IsAllowed = 1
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
    WHERE c.[StudentApplicationId] = @Id AND @IsAllowed = 1
    ORDER BY l.[LinkedAtUtc] DESC;
END;
GO

-- =========================================================================
-- 3. BE-SEC-1: sp_Admission_Checklist_GetByApplicationId (policy: admission.dossier.view)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Admission_Checklist_GetByApplicationId]
    @ApplicationId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @IsAllowed BIT = 0;

    IF @CurrentUserId IS NOT NULL AND @ApplicationId IS NOT NULL
        SELECT @IsAllowed = sp.[HasPermission]
        FROM [dbo].[Adm_StudentApplications] a
        CROSS APPLY [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'admission.dossier.view', a.[LegalEntityId], a.[BusinessUnitId], a.[BranchId]) sp
        WHERE a.[Id] = @ApplicationId AND a.[IsDeleted] = 0;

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
    WHERE c.[StudentApplicationId] = @ApplicationId AND @IsAllowed = 1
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
    WHERE c.[StudentApplicationId] = @ApplicationId AND @IsAllowed = 1
    ORDER BY l.[LinkedAtUtc] DESC;
END;
GO

-- =========================================================================
-- 4. BE-SEC-1: sp_Admission_Checklist_GetById (policy: admission.dossier.view; scope theo hồ sơ cha)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Admission_Checklist_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @IsAllowed BIT = 0;

    IF @CurrentUserId IS NOT NULL AND @Id IS NOT NULL
        SELECT @IsAllowed = sp.[HasPermission]
        FROM [dbo].[Adm_ChecklistItems] ci
        JOIN [dbo].[Adm_StudentApplications] a ON a.[Id] = ci.[StudentApplicationId] AND a.[IsDeleted] = 0
        CROSS APPLY [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'admission.dossier.view', a.[LegalEntityId], a.[BusinessUnitId], a.[BranchId]) sp
        WHERE ci.[Id] = @Id;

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
    WHERE c.[Id] = @Id AND @IsAllowed = 1;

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
    WHERE l.[ChecklistItemId] = @Id AND @IsAllowed = 1
    ORDER BY l.[LinkedAtUtc] DESC;
END;
GO

-- =========================================================================
-- 5. BE-SEC-1: sp_Admission_Application_GetByStudentPartyId (policy: admission.application.view)
--    Lọc theo TỪNG hồ sơ: một học viên có thể có hồ sơ ở nhiều pháp nhân; chỉ trả hồ sơ trong scope.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Admission_Application_GetByStudentPartyId]
    @StudentPartyId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        a.[Id],
        a.[ApplicationCode],
        a.[StudentPartyId],
        (per.[LastName] + ' ' + per.[FirstName]) AS [StudentName],
        p.[Code] AS [StudentCode],
        a.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        a.[TargetMarket],
        a.[IntakeTerm],
        a.[ProgramName],
        a.[Status],
        a.[AssignedUserId],
        u.[FullName] AS [AssignedUserName],
        (SELECT COUNT(1) FROM [dbo].[Adm_ChecklistItems] c WHERE c.[StudentApplicationId] = a.[Id]) AS [TotalChecklistItems],
        (SELECT COUNT(1) FROM [dbo].[Adm_ChecklistItems] c WHERE c.[StudentApplicationId] = a.[Id] AND c.[Status] = 'Verified') AS [VerifiedChecklistItems],
        a.[CreatedAtUtc]
    FROM [dbo].[Adm_StudentApplications] a
    JOIN [dbo].[Party_Parties] p ON p.[Id] = a.[StudentPartyId]
    JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = a.[LegalEntityId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = a.[AssignedUserId]
    CROSS APPLY [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'admission.application.view', a.[LegalEntityId], a.[BusinessUnitId], a.[BranchId]) sp
    WHERE a.[StudentPartyId] = @StudentPartyId
      AND a.[IsDeleted] = 0
      AND @CurrentUserId IS NOT NULL
      AND sp.[HasPermission] = 1
    ORDER BY a.[CreatedAtUtc] DESC;
END;
GO

-- =========================================================================
-- 6. BE-SEC-2: sp_Party_Student_GetDetailById (policy: party.profile.view; PII: party.pii.view)
--    Scope của học viên = Std_StudentProfiles (LE / BU hiệu lực / Branch) ∪ Party_PartyRoles active (LE),
--    giống sp_Party_GetById (0008) nhưng đủ 4 loại scope. Không có quyền -> result set rỗng đúng shape.
--    Thiếu party.pii.view trong scope -> mask: SĐT LEFT3***RIGHT3, email xx***@domain, số giấy tờ ***RIGHT4
--    (cùng quy ước sp_Student_Directory_GetQuickView360 / Export).
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Party_Student_GetDetailById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @CanView BIT = 0;
    DECLARE @CanViewPii BIT = 0;

    IF @CurrentUserId IS NOT NULL AND @Id IS NOT NULL
    BEGIN
        ;WITH RowScopes AS (
            SELECT
                prof.[LegalEntityId],
                COALESCE(prof.[BusinessUnitId], br.[BusinessUnitId]) AS [BusinessUnitId],
                prof.[BranchId]
            FROM [dbo].[Std_StudentProfiles] prof
            LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = prof.[BranchId]
            WHERE prof.[PartyId] = @Id AND prof.[IsDeleted] = 0
            UNION ALL
            SELECT pr.[LegalEntityId], CAST(NULL AS UNIQUEIDENTIFIER), CAST(NULL AS UNIQUEIDENTIFIER)
            FROM [dbo].[Party_PartyRoles] pr
            WHERE pr.[PartyId] = @Id AND pr.[IsActive] = 1
        )
        SELECT
            @CanView = ISNULL(MAX(CAST(fv.[HasPermission] AS INT)), 0),
            @CanViewPii = ISNULL(MAX(CAST(fp.[HasPermission] AS INT)), 0)
        FROM RowScopes rs
        CROSS APPLY [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'party.profile.view', rs.[LegalEntityId], rs.[BusinessUnitId], rs.[BranchId]) fv
        CROSS APPLY [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'party.pii.view', rs.[LegalEntityId], rs.[BusinessUnitId], rs.[BranchId]) fp;
    END;

    IF @CanView = 0
        SET @CanViewPii = 0;

    -- Result 1: Thông tin Party / Person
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
    WHERE p.[Id] = @Id AND p.[IsDeleted] = 0 AND @CanView = 1;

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
    WHERE pr.[PartyId] = @Id AND @CanView = 1;

    -- Result 3: Contact Methods (mask khi thiếu party.pii.view trong scope)
    SELECT
        cm.[Id],
        cm.[ContactType],
        CASE
            WHEN @CanViewPii = 1 OR cm.[Value] IS NULL THEN cm.[Value]
            WHEN cm.[ContactType] = 'Email' THEN
                CASE WHEN CHARINDEX(N'@', cm.[Value]) > 2
                     THEN LEFT(cm.[Value], 2) + N'***@' + SUBSTRING(cm.[Value], CHARINDEX(N'@', cm.[Value]) + 1, 200)
                     ELSE N'***' END
            WHEN LEN(cm.[Value]) <= 6 THEN N'***' + RIGHT(cm.[Value], 3)
            ELSE LEFT(cm.[Value], 3) + N'***' + RIGHT(cm.[Value], 3)
        END AS [Value],
        cm.[IsPrimary],
        CAST(NULL AS NVARCHAR(500)) AS [Notes]
    FROM [dbo].[Party_PartyContactMethods] cm
    WHERE cm.[PartyId] = @Id AND @CanView = 1;

    -- Result 4: Identifications (mask số giấy tờ)
    SELECT
        pi.[Id],
        pi.[IdentificationType] AS [IdType],
        CASE
            WHEN @CanViewPii = 1 OR pi.[IdentificationNumber] IS NULL THEN pi.[IdentificationNumber]
            WHEN LEN(pi.[IdentificationNumber]) <= 4 THEN N'***'
            ELSE N'***' + RIGHT(pi.[IdentificationNumber], 4)
        END AS [IdNumber],
        pi.[IssueDate],
        pi.[ExpiryDate],
        pi.[IssuingAuthority] AS [IssuePlace],
        CAST(1 AS BIT) AS [IsPrimary]
    FROM [dbo].[Party_PartyIdentifications] pi
    WHERE pi.[PartyId] = @Id AND @CanView = 1;

    -- Result 5: Relationships (thân nhân, người giám hộ) — mask SĐT / email / CCCD
    SELECT
        rel.[Id],
        rel.[FromPartyId] AS [PartyId],
        rel.[ToPartyId] AS [RelatedPartyId],
        rel.[RelationshipType],
        rel.[RelatedPersonName],
        CASE
            WHEN @CanViewPii = 1 OR rel.[PhoneNumber] IS NULL THEN rel.[PhoneNumber]
            WHEN LEN(rel.[PhoneNumber]) <= 6 THEN N'***' + RIGHT(rel.[PhoneNumber], 3)
            ELSE LEFT(rel.[PhoneNumber], 3) + N'***' + RIGHT(rel.[PhoneNumber], 3)
        END AS [PhoneNumber],
        CASE
            WHEN @CanViewPii = 1 OR rel.[Email] IS NULL THEN rel.[Email]
            WHEN CHARINDEX(N'@', rel.[Email]) > 2
                THEN LEFT(rel.[Email], 2) + N'***@' + SUBSTRING(rel.[Email], CHARINDEX(N'@', rel.[Email]) + 1, 200)
            ELSE N'***'
        END AS [Email],
        CASE
            WHEN @CanViewPii = 1 OR rel.[NationalId] IS NULL THEN rel.[NationalId]
            WHEN LEN(rel.[NationalId]) <= 4 THEN N'***'
            ELSE N'***' + RIGHT(rel.[NationalId], 4)
        END AS [NationalId],
        rel.[Occupation],
        rel.[Address],
        rel.[IsEmergencyContact],
        rel.[IsLegalGuardian],
        rel.[IsFinancialSponsor],
        rel.[Notes],
        rel.[IsActive]
    FROM [dbo].[Party_PartyRelationships] rel
    WHERE rel.[FromPartyId] = @Id AND rel.[IsActive] = 1 AND @CanView = 1;
END;
GO

-- =========================================================================
-- 7. BE-SEC-3: fn_Student_Directory_ScopedStudents (0037) — PrimaryPhone/PrimaryEmail mask theo dòng
--    Nguyên văn bản mới nhất; chỉ đổi biểu thức PII (đánh dấu fn_Security_HasRowScopePermission).
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Student_Directory_ScopedStudents]
(
    @CurrentUserId UNIQUEIDENTIFIER,
    @HasGlobalScope BIT,
    @HasPiiAccess BIT,
    @ReferenceDate DATE
)
RETURNS TABLE
AS
RETURN
(
    WITH AllowedProfiles AS (
        SELECT prof.[PartyId]
        FROM [dbo].[Std_StudentProfiles] prof
        JOIN [dbo].[Party_Parties] p ON p.[Id] = prof.[PartyId] AND p.[IsDeleted] = 0
        WHERE prof.[IsDeleted] = 0
          AND (
              @HasGlobalScope = 1
              OR EXISTS (
                  SELECT 1
                  FROM [dbo].[Identity_Users] u
                  JOIN [dbo].[Identity_UserGroupMembers] ugm ON ugm.[UserId] = u.[Id]
                  JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
                  JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
                  JOIN [dbo].[Identity_Permissions] perm ON perm.[Id] = ugp.[PermissionId]
                  WHERE u.[Id] = @CurrentUserId
                    AND u.[IsActive] = 1
                    AND ug.[IsActive] = 1
                    AND perm.[Code] IN ('student.directory.view', 'student.directory.manage')
                    AND (
                        ug.[ScopeType] = 'Global'
                        OR (ug.[ScopeType] = 'LegalEntity' AND ugm.[ScopeLegalEntityId] = prof.[LegalEntityId])
                        OR (ug.[ScopeType] = 'BusinessUnit' AND (
                            ugm.[ScopeBusinessUnitId] = prof.[BusinessUnitId]
                            OR EXISTS (
                                SELECT 1 FROM [dbo].[Org_Branches] br_scope
                                WHERE br_scope.[Id] = prof.[BranchId]
                                  AND br_scope.[BusinessUnitId] = ugm.[ScopeBusinessUnitId]
                                  AND br_scope.[IsDeleted] = 0
                            )
                        ))
                        OR (ug.[ScopeType] = 'Branch' AND ugm.[ScopeBranchId] = prof.[BranchId])
                    )
              )
          )
    ),
    BaseRows AS (
        SELECT
            prof.[Id] AS [ProfileId],
            prof.[PartyId],
            p.[Code],
            p.[Status],
            prof.[RowVersion],
            per.[FirstName],
            per.[LastName],
            LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName]))) AS [FullName],
            per.[DateOfBirth],
            CASE
                WHEN per.[DateOfBirth] IS NOT NULL AND per.[DateOfBirth] <= @ReferenceDate AND per.[DateOfBirth] >= '1900-01-01'
                THEN DATEDIFF(YEAR, per.[DateOfBirth], @ReferenceDate) -
                     CASE WHEN MONTH(per.[DateOfBirth]) > MONTH(@ReferenceDate)
                            OR (MONTH(per.[DateOfBirth]) = MONTH(@ReferenceDate) AND DAY(per.[DateOfBirth]) > DAY(@ReferenceDate))
                          THEN 1 ELSE 0 END
                ELSE NULL
            END AS [Age],
            per.[Gender],
            CASE
                WHEN NULLIF(LTRIM(RTRIM(per.[Gender])), N'') IN (N'Male', N'Female', N'Other') THEN LTRIM(RTRIM(per.[Gender]))
                ELSE N'Unspecified'
            END AS [NormalizedGender],
            per.[Nationality],
            ph.[RawPhone],
            em.[RawEmail],
            iden.[RawIdNumber],
            NULLIF(REPLACE(REPLACE(REPLACE(REPLACE(LTRIM(RTRIM(ph.[RawPhone])), N' ', N''), N'-', N''), N'.', N''), N'+84', N'0'), N'') AS [PhoneNorm],
            NULLIF(LOWER(LTRIM(RTRIM(em.[RawEmail]))), N'') AS [EmailNorm],
            NULLIF(LOWER(LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName])))), N'') AS [FullNameNorm],
            NULLIF(UPPER(LTRIM(RTRIM(iden.[RawIdNumber]))), N'') AS [IdNumberNorm],
            prof.[EducationLevelItemId],
            edu.[Name] AS [EducationLevelName],
            prof.[DegreeItemId],
            deg.[Name] AS [DegreeName],
            prof.[SchoolItemId],
            sch.[Name] AS [SchoolName],
            prof.[AdditionalCertificates],
            prof.[EthnicityItemId],
            eth.[Name] AS [EthnicityName],
            prof.[MaritalStatusItemId],
            ms.[Name] AS [MaritalStatusName],
            prof.[LastContactDate],
            prof.[EmergencyContact1Name],
            prof.[EmergencyContact1Phone],
            prof.[EmergencyContact2Name],
            prof.[EmergencyContact2Phone],
            prof.[Notes],
            pa.[ProvinceUnitId] AS [PermanentProvinceUnitId],
            pv.[Name] AS [PermanentProvinceName],
            pa.[WardUnitId] AS [PermanentWardUnitId],
            wv.[Name] AS [PermanentWardName],
            pa.[Detail] AS [PermanentAddressDetail],
            ta.[ProvinceUnitId] AS [TemporaryProvinceUnitId],
            tv.[Name] AS [TemporaryProvinceName],
            ta.[WardUnitId] AS [TemporaryWardUnitId],
            twv.[Name] AS [TemporaryWardName],
            ta.[Detail] AS [TemporaryAddressDetail],
            prof.[LegalEntityId],
            le.[Name] AS [LegalEntityName],
            COALESCE(prof.[BusinessUnitId], br.[BusinessUnitId]) AS [EffectiveBusinessUnitId],
            prof.[BusinessUnitId],
            COALESCE(bu.[Name], br_bu.[Name]) AS [BusinessUnitName],
            prof.[BranchId],
            br.[Name] AS [BranchName],
            prof.[CreatedAtUtc],
            prof.[UpdatedAtUtc],
            COALESCE(prof.[UpdatedAtUtc], prof.[CreatedAtUtc]) AS [EffectiveUpdatedAtUtc],
            u_upd.[FullName] AS [UpdatedByName],
            u_crt.[FullName] AS [CreatedByName],
            av.[AvatarDocumentId],
            prof.[StudyAbroadAspiration],
            prof.[ExpectedDepartureMonth],
            prof.[ProcessingStaffEmployeeId],
            ISNULL(LTRIM(RTRIM(CONCAT(e_proc_p.[LastName], N' ', e_proc_p.[FirstName]))), u_proc.[FullName]) AS [ProcessingStaffFullName],
            prof.[ProcessingStaffUserId],
            COALESCE(prof.[SalesOwnerEmployeeId], e_sales_u.[Id]) AS [EffectiveSalesOwnerEmployeeId],
            prof.[SalesOwnerEmployeeId],
            e_sales_eff.[EmployeeCode] AS [SalesOwnerEmployeeCode],
            CASE WHEN e_sales_eff.[Id] IS NOT NULL AND e_sales_eff.[IsDeleted] = 0 AND e_sales_eff.[Status] = 'Active' THEN 1 ELSE 0 END AS [HasActiveSalesEmployee],
            ISNULL(LTRIM(RTRIM(CONCAT(e_sales_eff_p.[LastName], N' ', e_sales_eff_p.[FirstName]))), u_sales.[FullName]) AS [SalesOwnerFullName],
            prof.[SalesOwnerUserId],
            prof.[InternalNotes],
            prof.[GraduationYear],
            prof.[HighSchoolGpaGrade10],
            prof.[HighSchoolGpaGrade11],
            prof.[HighSchoolGpaGrade12],
            -- Completeness component flags
            CASE WHEN NULLIF(LTRIM(RTRIM(per.[LastName])), N'') IS NOT NULL AND NULLIF(LTRIM(RTRIM(per.[FirstName])), N'') IS NOT NULL THEN 1 ELSE 0 END AS [HasValidName],
            CASE WHEN NULLIF(LTRIM(RTRIM(ph.[RawPhone])), N'') IS NOT NULL THEN 1 ELSE 0 END AS [HasPhone],
            CASE WHEN NULLIF(LTRIM(RTRIM(em.[RawEmail])), N'') IS NOT NULL THEN 1 ELSE 0 END AS [HasEmail],
            CASE WHEN per.[DateOfBirth] IS NOT NULL AND per.[DateOfBirth] <= @ReferenceDate AND per.[DateOfBirth] >= '1900-01-01' THEN 1 ELSE 0 END AS [HasValidDob],
            CASE WHEN LTRIM(RTRIM(ISNULL(per.[Gender], N''))) IN (N'Male', N'Female', N'Other') THEN 1 ELSE 0 END AS [HasGender],
            CASE WHEN pa.[ProvinceUnitId] IS NOT NULL OR NULLIF(LTRIM(RTRIM(pa.[Detail])), N'') IS NOT NULL THEN 1 ELSE 0 END AS [HasPermanentAddress],
            CASE WHEN COALESCE(prof.[SalesOwnerEmployeeId], e_sales_u.[Id], prof.[SalesOwnerUserId]) IS NOT NULL THEN 1 ELSE 0 END AS [HasSalesOwner],
            -- Anomaly checks
            CASE WHEN per.[DateOfBirth] IS NOT NULL AND (per.[DateOfBirth] > @ReferenceDate OR per.[DateOfBirth] < '1900-01-01') THEN 1 ELSE 0 END AS [AnomalyFutureOrBadDob],
            CASE WHEN em.[RawEmail] IS NOT NULL AND (em.[RawEmail] NOT LIKE N'%_@_%.__%' OR em.[RawEmail] LIKE N'% %') THEN 1 ELSE 0 END AS [AnomalyInvalidEmail],
            CASE WHEN ph.[RawPhone] IS NOT NULL AND LEN(REPLACE(REPLACE(REPLACE(ph.[RawPhone], N' ', N''), N'-', N''), N'+', N'')) < 8 THEN 1 ELSE 0 END AS [AnomalyInvalidPhone]
        FROM AllowedProfiles ap
        JOIN [dbo].[Std_StudentProfiles] prof ON prof.[PartyId] = ap.[PartyId]
        JOIN [dbo].[Party_Parties] p ON p.[Id] = prof.[PartyId]
        LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
        LEFT JOIN [dbo].[System_MasterDataItems] edu ON edu.[Id] = prof.[EducationLevelItemId]
        LEFT JOIN [dbo].[System_MasterDataItems] deg ON deg.[Id] = prof.[DegreeItemId]
        LEFT JOIN [dbo].[System_MasterDataItems] sch ON sch.[Id] = prof.[SchoolItemId]
        LEFT JOIN [dbo].[System_MasterDataItems] eth ON eth.[Id] = prof.[EthnicityItemId]
        LEFT JOIN [dbo].[System_MasterDataItems] ms ON ms.[Id] = prof.[MaritalStatusItemId]
        LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = prof.[LegalEntityId]
        LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = prof.[BusinessUnitId]
        LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = prof.[BranchId]
        LEFT JOIN [dbo].[Org_BusinessUnits] br_bu ON br_bu.[Id] = br.[BusinessUnitId]
        LEFT JOIN [dbo].[Identity_Users] u_upd ON u_upd.[Id] = prof.[UpdatedByUserId]
        LEFT JOIN [dbo].[Identity_Users] u_crt ON u_crt.[Id] = prof.[CreatedByUserId]
        LEFT JOIN [dbo].[Hrm_Employees] e_proc ON e_proc.[Id] = prof.[ProcessingStaffEmployeeId]
        LEFT JOIN [dbo].[Party_Persons] e_proc_p ON e_proc_p.[PartyId] = e_proc.[PartyId]
        LEFT JOIN [dbo].[Identity_Users] u_proc ON u_proc.[Id] = prof.[ProcessingStaffUserId]
        LEFT JOIN [dbo].[Hrm_Employees] e_sales_u ON prof.[SalesOwnerEmployeeId] IS NULL AND prof.[SalesOwnerUserId] IS NOT NULL AND e_sales_u.[UserId] = prof.[SalesOwnerUserId] AND e_sales_u.[IsDeleted] = 0
        LEFT JOIN [dbo].[Hrm_Employees] e_sales_eff ON e_sales_eff.[Id] = COALESCE(prof.[SalesOwnerEmployeeId], e_sales_u.[Id])
        LEFT JOIN [dbo].[Party_Persons] e_sales_eff_p ON e_sales_eff_p.[PartyId] = e_sales_eff.[PartyId]
        LEFT JOIN [dbo].[Identity_Users] u_sales ON u_sales.[Id] = prof.[SalesOwnerUserId]
        LEFT JOIN [dbo].[Std_StudentAddresses] pa ON pa.[PartyId] = p.[Id] AND pa.[AddressType] = 'Permanent' AND pa.[IsDeleted] = 0
        LEFT JOIN [dbo].[System_GeographyUnitVersions] pv ON pv.[Id] = pa.[ProvinceUnitVersionId]
        LEFT JOIN [dbo].[System_GeographyUnitVersions] wv ON wv.[Id] = pa.[WardUnitVersionId]
        LEFT JOIN [dbo].[Std_StudentAddresses] ta ON ta.[PartyId] = p.[Id] AND ta.[AddressType] = 'Temporary' AND ta.[IsDeleted] = 0
        LEFT JOIN [dbo].[System_GeographyUnitVersions] tv ON tv.[Id] = ta.[ProvinceUnitVersionId]
        LEFT JOIN [dbo].[System_GeographyUnitVersions] twv ON twv.[Id] = ta.[WardUnitVersionId]
        OUTER APPLY (
            SELECT TOP 1 cm.[Value] AS [RawPhone]
            FROM [dbo].[Party_PartyContactMethods] cm
            WHERE cm.[PartyId] = p.[Id] AND cm.[ContactType] = 'Phone'
            ORDER BY cm.[IsPrimary] DESC, cm.[CreatedAtUtc] DESC
        ) ph
        OUTER APPLY (
            SELECT TOP 1 cm.[Value] AS [RawEmail]
            FROM [dbo].[Party_PartyContactMethods] cm
            WHERE cm.[PartyId] = p.[Id] AND cm.[ContactType] = 'Email'
            ORDER BY cm.[IsPrimary] DESC, cm.[CreatedAtUtc] DESC
        ) em
        OUTER APPLY (
            SELECT TOP 1 iden.[IdentificationNumber] AS [RawIdNumber]
            FROM [dbo].[Party_PartyIdentifications] iden
            WHERE iden.[PartyId] = p.[Id]
            ORDER BY iden.[CreatedAtUtc] DESC
        ) iden
        OUTER APPLY (
            SELECT TOP 1 sd.[DocumentId] AS [AvatarDocumentId]
            FROM [dbo].[Std_StudentDocuments] sd
            JOIN [dbo].[Doc_Documents] d ON d.[Id] = sd.[DocumentId] AND d.[IsDeleted] = 0
            WHERE sd.[PartyId] = p.[Id] AND sd.[DocumentCategory] = 'Avatar' AND sd.[IsActive] = 1
            ORDER BY sd.[LinkedAtUtc] DESC
        ) av
    )
    SELECT
        b.*,
        (b.[HasValidName] * 20 + b.[HasPhone] * 20 + b.[HasEmail] * 10 + b.[HasValidDob] * 20 + b.[HasGender] * 10 + b.[HasPermanentAddress] * 10 + b.[HasSalesOwner] * 10) AS [CompletenessScore],
        CASE
            WHEN (b.[HasValidName] * 20 + b.[HasPhone] * 20 + b.[HasEmail] * 10 + b.[HasValidDob] * 20 + b.[HasGender] * 10 + b.[HasPermanentAddress] * 10 + b.[HasSalesOwner] * 10) >= 80
                 AND b.[HasValidName] = 1 AND (b.[HasPhone] = 1 OR b.[HasEmail] = 1) THEN N'Complete'
            WHEN (b.[HasValidName] * 20 + b.[HasPhone] * 20 + b.[HasEmail] * 10 + b.[HasValidDob] * 20 + b.[HasGender] * 10 + b.[HasPermanentAddress] * 10 + b.[HasSalesOwner] * 10) >= 50 THEN N'NeedsAttention'
            ELSE N'Incomplete'
        END AS [CompletenessLevel],
        CASE
            WHEN (@HasPiiAccess = 1 AND rp.[HasPermission] = 1) OR b.[RawPhone] IS NULL THEN b.[RawPhone]
            WHEN LEN(b.[RawPhone]) <= 6 THEN N'***' + RIGHT(b.[RawPhone], 3)
            ELSE LEFT(b.[RawPhone], 3) + N'***' + RIGHT(b.[RawPhone], 3)
        END AS [PrimaryPhone],
        CASE
            WHEN (@HasPiiAccess = 1 AND rp.[HasPermission] = 1) OR b.[RawEmail] IS NULL THEN b.[RawEmail]
            WHEN CHARINDEX(N'@', b.[RawEmail]) > 2
                THEN LEFT(b.[RawEmail], 2) + N'***@' + SUBSTRING(b.[RawEmail], CHARINDEX(N'@', b.[RawEmail]) + 1, 200)
            ELSE N'***'
        END AS [PrimaryEmail],
        CAST(
            CASE WHEN b.[AnomalyFutureOrBadDob] = 1 OR b.[AnomalyInvalidEmail] = 1 OR b.[AnomalyInvalidPhone] = 1 THEN 1 ELSE 0 END
        AS BIT) AS [HasDataAnomaly]
    FROM BaseRows b
    -- [0083 BE-SEC-3] PII theo scope của dòng; không thêm cột vào kết quả (chỉ b.* + cột tính sẵn).
    CROSS APPLY [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'party.pii.view', b.[LegalEntityId], b.[EffectiveBusinessUnitId], b.[BranchId]) rp
);
GO

-- =========================================================================
-- 8. BE-SEC-3: sp_Student_Directory_Export
--    Nguyên văn bản mới nhất; chỉ đổi biểu thức PII (đánh dấu fn_Security_HasRowScopePermission).
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_Export]
    @PartyIdsCsv NVARCHAR(MAX) = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @Status NVARCHAR(30) = NULL,
    @Gender NVARCHAR(20) = NULL,
    @AgeMin INT = NULL,
    @AgeMax INT = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BusinessUnitId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @SalesOwnerEmployeeId UNIQUEIDENTIFIER = NULL,
    @HasSalesOwner BIT = NULL,
    @CreatedFrom DATETIME2(7) = NULL,
    @CreatedTo DATETIME2(7) = NULL,
    @UpdatedFrom DATETIME2(7) = NULL,
    @UpdatedTo DATETIME2(7) = NULL,
    @DataQualityFilter NVARCHAR(50) = NULL,
    @MaxRows INT = 10000,
    @ProcessingStaffEmployeeId UNIQUEIDENTIFIER = NULL,
    @HasProcessingStaff BIT = NULL,
    @TrainingStatusItemId UNIQUEIDENTIFIER = NULL,
    @DossierMilestoneItemId UNIQUEIDENTIFIER = NULL,
    @IntakeTermItemId UNIQUEIDENTIFIER = NULL,
    @TargetSchoolItemId UNIQUEIDENTIFIER = NULL,
    @VisaResult NVARCHAR(20) = NULL,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
        RETURN;

    IF @MaxRows < 1 SET @MaxRows = 1000;
    IF @MaxRows > 10000 SET @MaxRows = 10000;

    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @HasPiiAccess BIT = 0;
    DECLARE @ReferenceDate DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
    BEGIN
        SET @HasGlobalScope = 1;
        SET @HasPiiAccess = 1;
    END;

    IF @HasPiiAccess = 0 AND EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[IsActive] = 1 AND p.[Code] = 'party.pii.view'
    )
        SET @HasPiiAccess = 1;

    SET @PartyIdsCsv = NULLIF(LTRIM(RTRIM(@PartyIdsCsv)), N'');
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @Gender = NULLIF(LTRIM(RTRIM(@Gender)), N'');
    SET @DataQualityFilter = NULLIF(LTRIM(RTRIM(@DataQualityFilter)), N'');

    DECLARE @TargetIds TABLE ([PartyId] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @PartyIdsCsv IS NOT NULL
    BEGIN
        INSERT INTO @TargetIds ([PartyId])
        SELECT DISTINCT TRY_CAST(LTRIM(RTRIM([value])) AS UNIQUEIDENTIFIER)
        FROM STRING_SPLIT(@PartyIdsCsv, ',')
        WHERE TRY_CAST(LTRIM(RTRIM([value])) AS UNIQUEIDENTIFIER) IS NOT NULL;
    END;

    SELECT
        s.*,
        CASE WHEN EXISTS (
            SELECT 1 FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) o
            WHERE o.[PartyId] <> s.[PartyId]
              AND (
                  (s.[PhoneNorm] IS NOT NULL AND s.[PhoneNorm] = o.[PhoneNorm])
                  OR (s.[EmailNorm] IS NOT NULL AND s.[EmailNorm] = o.[EmailNorm])
              )
        ) THEN 1 ELSE 0 END AS [HasDupHint]
    INTO #ExportScoped
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) s
    OPTION (FORCE ORDER);

    SELECT TOP (@MaxRows)
        s.[PartyId],
        s.[Code],
        s.[LastName],
        s.[FirstName],
        s.[FullName],
        s.[DateOfBirth],
        s.[Age],
        s.[Gender],
        s.[Nationality],
        s.[PrimaryPhone],
        s.[PrimaryEmail],
        CASE
            WHEN @HasPiiAccess = 1 AND EXISTS (SELECT 1 FROM [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'party.pii.view', s.[LegalEntityId], s.[EffectiveBusinessUnitId], s.[BranchId]) rp WHERE rp.[HasPermission] = 1) OR s.[RawIdNumber] IS NULL THEN s.[RawIdNumber]
            WHEN LEN(s.[RawIdNumber]) <= 4 THEN N'***'
            ELSE N'***' + RIGHT(s.[RawIdNumber], 4)
        END AS [IdentificationNumber],
        s.[EducationLevelName],
        s.[DegreeName],
        s.[SchoolName],
        s.[PermanentProvinceName],
        s.[PermanentWardName],
        s.[PermanentAddressDetail],
        s.[LegalEntityName],
        s.[BusinessUnitName],
        s.[BranchName],
        s.[SalesOwnerEmployeeCode],
        s.[SalesOwnerFullName],
        s.[ProcessingStaffFullName],
        s.[LastContactDate],
        s.[ExpectedDepartureMonth],
        s.[StudyAbroadAspiration],
        s.[Status],
        s.[CompletenessScore],
        s.[CompletenessLevel],
        NULLIF(STUFF(
            (CASE WHEN s.[HasValidName] = 0 THEN N', Họ tên' ELSE N'' END) +
            (CASE WHEN s.[HasPhone] = 0 THEN N', Số điện thoại' ELSE N'' END) +
            (CASE WHEN s.[HasEmail] = 0 THEN N', Email' ELSE N'' END) +
            (CASE WHEN s.[HasValidDob] = 0 THEN N', Ngày sinh' ELSE N'' END) +
            (CASE WHEN s.[HasGender] = 0 THEN N', Giới tính' ELSE N'' END) +
            (CASE WHEN s.[HasPermanentAddress] = 0 THEN N', Địa chỉ thường trú' ELSE N'' END) +
            (CASE WHEN s.[HasSalesOwner] = 0 THEN N', Sales phụ trách' ELSE N'' END),
            1, 2, N''
        ), N'') AS [MissingFieldsCsv],
        s.[Notes],
        ext.[EnrollmentDate],
        ext.[TrainingStatusItemId],
        ts.[Code] AS [TrainingStatusCode],
        ts.[Name] AS [TrainingStatusName],
        ext.[DossierMilestoneItemId],
        ms.[Code] AS [DossierMilestoneCode],
        ms.[Name] AS [DossierMilestoneName],
        ms.[DisplayOrder] AS [DossierMilestoneOrder],
        ext.[DossierMilestoneChangedAtUtc],
        e_proc_x.[EmployeeCode] AS [ProcessingStaffCode],
        ext.[HighSchoolAbsentDays],
        ext.[IntakeTermItemId],
        it_.[Name] AS [IntakeTermName],
        ext.[TargetSchoolItemId],
        sch_.[Name] AS [TargetSchoolName],
        ext.[VisaResult],
        ext.[VisaResultDate],
        ext.[DepartureDate],
        pp2.[ExpiryDate] AS [PassportExpiry],
        cp.[ExpiringItems] AS [DossierExpiringItems],
        cp.[NextExpiryDate] AS [DossierNextExpiryDate],
        cp.[ProgressPercent] AS [DossierProgressPercent],
        cp.[ProgressLevel] AS [DossierProgressLevel],
        cp.[CurrentStageName] AS [DossierCurrentStage],
        cp.[NextDueDate] AS [DossierNextDueDate],
        cp.[OverdueItemsCsv] AS [DossierOverdueItemsCsv],
        pp.[IdentificationNumber] AS [PassportNumber],
        pp.[ExpiryDate] AS [PassportExpiryDate],
        s.[CreatedAtUtc],
        s.[UpdatedAtUtc]
    FROM #ExportScoped s
    LEFT JOIN [dbo].[Std_StudentProfiles] ext ON ext.[PartyId] = s.[PartyId] AND ext.[IsDeleted] = 0
    LEFT JOIN [dbo].[System_MasterDataItems] ts ON ts.[Id] = ext.[TrainingStatusItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] ms ON ms.[Id] = ext.[DossierMilestoneItemId]
    LEFT JOIN [dbo].[Hrm_Employees] e_proc_x ON e_proc_x.[Id] = s.[ProcessingStaffEmployeeId]
    LEFT JOIN [dbo].[System_MasterDataItems] it_ ON it_.[Id] = ext.[IntakeTermItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] sch_ ON sch_.[Id] = ext.[TargetSchoolItemId]
    OUTER APPLY (
        SELECT TOP 1 pi2.[ExpiryDate]
        FROM [dbo].[Party_PartyIdentifications] pi2
        WHERE pi2.[PartyId] = s.[PartyId] AND UPPER(pi2.[IdentificationType]) IN (N'PASSPORT', N'HO_CHIEU', N'HOCHIEU')
        ORDER BY pi2.[CreatedAtUtc] DESC
    ) pp2
    LEFT JOIN [dbo].[fn_Student_Checklist_Progress](CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE)) cp ON cp.[PartyId] = s.[PartyId]
    OUTER APPLY (
        SELECT TOP 1
            CASE WHEN @HasPiiAccess = 1 AND EXISTS (SELECT 1 FROM [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'party.pii.view', s.[LegalEntityId], s.[EffectiveBusinessUnitId], s.[BranchId]) rp WHERE rp.[HasPermission] = 1) THEN pi.[IdentificationNumber] ELSE N'***' END AS [IdentificationNumber],
            pi.[ExpiryDate]
        FROM [dbo].[Party_PartyIdentifications] pi
        WHERE pi.[PartyId] = s.[PartyId] AND UPPER(pi.[IdentificationType]) IN (N'PASSPORT', N'HO_CHIEU', N'HOCHIEU')
        ORDER BY pi.[CreatedAtUtc] DESC
    ) pp
    WHERE (@PartyIdsCsv IS NULL OR s.[PartyId] IN (SELECT [PartyId] FROM @TargetIds))
      AND (@PartyIdsCsv IS NOT NULL OR (
          (@Status IS NULL OR s.[Status] = @Status)
          AND (@Gender IS NULL OR s.[NormalizedGender] = @Gender)
          AND (@AgeMin IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] >= @AgeMin))
          AND (@AgeMax IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] <= @AgeMax))
          AND (@LegalEntityId IS NULL OR s.[LegalEntityId] = @LegalEntityId)
          AND (@BusinessUnitId IS NULL OR s.[EffectiveBusinessUnitId] = @BusinessUnitId)
          AND (@BranchId IS NULL OR s.[BranchId] = @BranchId)
          AND (@ProcessingStaffEmployeeId IS NULL OR s.[ProcessingStaffEmployeeId] = @ProcessingStaffEmployeeId)
          AND (@HasProcessingStaff IS NULL OR (@HasProcessingStaff = 1 AND s.[ProcessingStaffEmployeeId] IS NOT NULL) OR (@HasProcessingStaff = 0 AND s.[ProcessingStaffEmployeeId] IS NULL))
          AND (@TrainingStatusItemId IS NULL OR ext.[TrainingStatusItemId] = @TrainingStatusItemId)
          AND (@DossierMilestoneItemId IS NULL OR ext.[DossierMilestoneItemId] = @DossierMilestoneItemId)
          AND (@IntakeTermItemId IS NULL OR ext.[IntakeTermItemId] = @IntakeTermItemId)
          AND (@TargetSchoolItemId IS NULL OR ext.[TargetSchoolItemId] = @TargetSchoolItemId)
          AND (@VisaResult IS NULL OR (@VisaResult = N'None' AND ext.[VisaResult] IS NULL) OR ext.[VisaResult] = @VisaResult)
          AND (@SalesOwnerEmployeeId IS NULL OR s.[EffectiveSalesOwnerEmployeeId] = @SalesOwnerEmployeeId)
          AND (@HasSalesOwner IS NULL OR (@HasSalesOwner = 1 AND s.[HasSalesOwner] = 1) OR (@HasSalesOwner = 0 AND s.[HasSalesOwner] = 0))
          AND (@CreatedFrom IS NULL OR s.[CreatedAtUtc] >= @CreatedFrom)
          AND (@CreatedTo IS NULL OR s.[CreatedAtUtc] < DATEADD(DAY, 1, CAST(@CreatedTo AS DATE)))
          AND (@UpdatedFrom IS NULL OR s.[EffectiveUpdatedAtUtc] >= @UpdatedFrom)
          AND (@UpdatedTo IS NULL OR s.[EffectiveUpdatedAtUtc] < DATEADD(DAY, 1, CAST(@UpdatedTo AS DATE)))
          AND (
              @DataQualityFilter IS NULL
              OR (@DataQualityFilter = N'Complete' AND s.[CompletenessLevel] = N'Complete')
              OR (@DataQualityFilter = N'NeedsAttention' AND s.[CompletenessLevel] = N'NeedsAttention')
              OR (@DataQualityFilter = N'Incomplete' AND s.[CompletenessLevel] IN (N'NeedsAttention', N'Incomplete'))
              OR (@DataQualityFilter = N'CriticalIncomplete' AND s.[CompletenessLevel] = N'Incomplete')
              OR (@DataQualityFilter = N'MissingContact' AND (s.[HasPhone] = 0 OR s.[HasEmail] = 0))
              OR (@DataQualityFilter = N'UnassignedSales' AND s.[HasSalesOwner] = 0)
              OR (@DataQualityFilter = N'SuspectedDuplicate' AND s.[HasDupHint] = 1)
              OR (@DataQualityFilter = N'InvalidData' AND s.[HasDataAnomaly] = 1)
              OR (@DataQualityFilter = N'DossierOverdue' AND cp.[ProgressLevel] = N'Overdue')
              OR (@DataQualityFilter = N'DossierNeedsSupplement' AND cp.[ProgressLevel] = N'NeedsSupplement')
              OR (@DataQualityFilter = N'DossierInProgress' AND cp.[ProgressLevel] IN (N'OnTrack', N'NeedsSupplement', N'Overdue'))
              OR (@DataQualityFilter = N'DossierCompleted' AND cp.[ProgressLevel] = N'Completed')
              OR (@DataQualityFilter = N'DossierNoChecklist' AND cp.[PartyId] IS NULL)
              OR (@DataQualityFilter = N'DossierDueSoon' AND cp.[NextDueDate] BETWEEN CAST(SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time' AS DATE)
                                                                    AND DATEADD(DAY, 7, CAST(SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time' AS DATE)))
              OR (@DataQualityFilter = N'DossierExpiringSoon' AND (ISNULL(cp.[ExpiringItems], 0) > 0
                    OR pp2.[ExpiryDate] BETWEEN CAST(SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time' AS DATE)
                                            AND DATEADD(DAY, 180, CAST(SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time' AS DATE))))
          )
          AND (
              @SearchTerm IS NULL
              OR s.[Code] LIKE N'%' + @SearchTerm + N'%'
              OR s.[FullName] LIKE N'%' + @SearchTerm + N'%'
              OR (@HasPiiAccess = 1 AND EXISTS (SELECT 1 FROM [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'party.pii.view', s.[LegalEntityId], s.[EffectiveBusinessUnitId], s.[BranchId]) rp WHERE rp.[HasPermission] = 1) AND (s.[RawPhone] LIKE N'%' + @SearchTerm + N'%' OR s.[RawEmail] LIKE N'%' + @SearchTerm + N'%'))
          )
      ))
    ORDER BY s.[FullName] ASC;

    DROP TABLE #ExportScoped;
END;
GO

-- =========================================================================
-- 9. BE-SEC-3: sp_Student_Directory_GetPagedList
--    Nguyên văn bản mới nhất; chỉ đổi biểu thức PII (đánh dấu fn_Security_HasRowScopePermission).
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @Status NVARCHAR(30) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @SortBy NVARCHAR(50) = N'FullName',
    @SortOrder NVARCHAR(4) = N'ASC',
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT,
    @Gender NVARCHAR(20) = NULL,
    @AgeMin INT = NULL,
    @AgeMax INT = NULL,
    @BusinessUnitId UNIQUEIDENTIFIER = NULL,
    @SalesOwnerEmployeeId UNIQUEIDENTIFIER = NULL,
    @HasSalesOwner BIT = NULL,
    @CreatedFrom DATETIME2(7) = NULL,
    @CreatedTo DATETIME2(7) = NULL,
    @UpdatedFrom DATETIME2(7) = NULL,
    @UpdatedTo DATETIME2(7) = NULL,
    @DataQualityFilter NVARCHAR(50) = NULL,
    @ProcessingStaffEmployeeId UNIQUEIDENTIFIER = NULL,
    @HasProcessingStaff BIT = NULL,
    @TrainingStatusItemId UNIQUEIDENTIFIER = NULL,
    @DossierMilestoneItemId UNIQUEIDENTIFIER = NULL,
    @IntakeTermItemId UNIQUEIDENTIFIER = NULL,
    @TargetSchoolItemId UNIQUEIDENTIFIER = NULL,
    @VisaResult NVARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL
    BEGIN
        SET @TotalCount = 0;
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId],
            CAST(NULL AS NVARCHAR(50)) AS [Code],
            CAST(NULL AS NVARCHAR(200)) AS [FullName],
            CAST(NULL AS DATE) AS [DateOfBirth],
            CAST(NULL AS INT) AS [Age],
            CAST(NULL AS NVARCHAR(10)) AS [Gender],
            CAST(NULL AS NVARCHAR(50)) AS [PrimaryPhone],
            CAST(NULL AS NVARCHAR(250)) AS [PrimaryEmail],
            CAST(NULL AS NVARCHAR(200)) AS [EducationLevelName],
            CAST(NULL AS NVARCHAR(200)) AS [DegreeName],
            CAST(NULL AS NVARCHAR(200)) AS [PermanentProvinceName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [BusinessUnitId],
            CAST(NULL AS NVARCHAR(200)) AS [BusinessUnitName],
            CAST(NULL AS NVARCHAR(200)) AS [BranchName],
            CAST(NULL AS DATE) AS [LastContactDate],
            CAST(NULL AS DATE) AS [ExpectedDepartureMonth],
            CAST(NULL AS NVARCHAR(30)) AS [Status],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId],
            CAST(NULL AS NVARCHAR(200)) AS [LegalEntityName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [ProcessingStaffEmployeeId],
            CAST(NULL AS NVARCHAR(200)) AS [ProcessingStaffFullName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [ProcessingStaffUserId],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerEmployeeId],
            CAST(NULL AS NVARCHAR(50)) AS [SalesOwnerEmployeeCode],
            CAST(NULL AS NVARCHAR(200)) AS [SalesOwnerFullName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerUserId],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [AvatarDocumentId],
            CAST(0 AS INT) AS [CompletenessScore],
            CAST(N'Incomplete' AS NVARCHAR(30)) AS [CompletenessLevel],
            CAST(NULL AS NVARCHAR(500)) AS [MissingFieldsCsv],
            CAST(0 AS BIT) AS [HasDataAnomaly],
            CAST(NULL AS NVARCHAR(500)) AS [AnomalySummary],
            CAST(NULL AS NVARCHAR(20)) AS [DuplicateSeverity],
            CAST(0 AS INT) AS [DuplicateCount],
            CAST(N'NoChecklist' AS NVARCHAR(30)) AS [DossierProgressLevel],
            CAST(NULL AS INT) AS [DossierProgressPercent],
            CAST(NULL AS INT) AS [DossierTotalItems],
            CAST(NULL AS INT) AS [DossierPassedItems],
            CAST(NULL AS INT) AS [DossierOverdueItems],
            CAST(NULL AS INT) AS [DossierNeedsSupplementItems],
            CAST(NULL AS NVARCHAR(200)) AS [DossierCurrentStage],
            CAST(NULL AS DATE) AS [DossierNextDueDate],
            CAST(NULL AS NVARCHAR(MAX)) AS [DossierOverdueItemsCsv],
            CAST(NULL AS NVARCHAR(200)) AS [DossierTemplateName],
            CAST(NULL AS DATETIME2(7)) AS [CreatedAtUtc],
            CAST(NULL AS DATETIME2(7)) AS [UpdatedAtUtc],
            CAST(NULL AS NVARCHAR(200)) AS [UpdatedByName],
            CAST(NULL AS VARBINARY(8)) AS [RowVersion];
        RETURN;
    END;

    DECLARE @IsActiveUser BIT = 0;
    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @HasPiiAccess BIT = 0;
    DECLARE @ReferenceDate DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    SELECT @IsActiveUser = CASE WHEN [IsActive] = 1 THEN 1 ELSE 0 END FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId;

    IF @IsActiveUser = 0
    BEGIN
        SET @TotalCount = 0;
        SELECT TOP 0 CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId], CAST(NULL AS NVARCHAR(50)) AS [Code], CAST(NULL AS NVARCHAR(200)) AS [FullName];
        RETURN;
    END;

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
    BEGIN
        SET @HasGlobalScope = 1;
        SET @HasPiiAccess = 1;
    END;

    IF @HasPiiAccess = 0 AND EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[IsActive] = 1 AND p.[Code] = 'party.pii.view'
    )
    BEGIN
        SET @HasPiiAccess = 1;
    END;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @Gender = NULLIF(LTRIM(RTRIM(@Gender)), N'');
    SET @DataQualityFilter = NULLIF(LTRIM(RTRIM(@DataQualityFilter)), N'');
    IF @SortOrder IS NULL OR UPPER(@SortOrder) <> N'DESC' SET @SortOrder = N'ASC';
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    -- Snapshot toàn bộ học viên trong phạm vi quyền để tính phát hiện trùng lặp chính xác và nhanh
    SELECT
        s.[PartyId],
        s.[Code],
        s.[FullName],
        s.[DateOfBirth],
        s.[Age],
        s.[Gender],
        s.[NormalizedGender],
        s.[RawPhone],
        s.[PrimaryPhone],
        s.[RawEmail],
        s.[PrimaryEmail],
        s.[RawIdNumber],
        s.[PhoneNorm],
        s.[EmailNorm],
        s.[FullNameNorm],
        s.[IdNumberNorm],
        s.[EducationLevelName],
        s.[DegreeName],
        s.[PermanentProvinceName],
        s.[LegalEntityId],
        s.[LegalEntityName],
        s.[BusinessUnitId],
        s.[EffectiveBusinessUnitId],
        s.[BusinessUnitName],
        s.[BranchId],
        s.[BranchName],
        s.[LastContactDate],
        s.[ExpectedDepartureMonth],
        s.[Status],
        s.[ProcessingStaffEmployeeId],
        s.[ProcessingStaffFullName],
        s.[ProcessingStaffUserId],
        s.[EffectiveSalesOwnerEmployeeId],
        s.[SalesOwnerEmployeeCode],
        s.[SalesOwnerFullName],
        s.[SalesOwnerUserId],
        s.[AvatarDocumentId],
        s.[HasValidName],
        s.[HasPhone],
        s.[HasEmail],
        s.[HasValidDob],
        s.[HasGender],
        s.[HasPermanentAddress],
        s.[HasSalesOwner],
        s.[CompletenessScore],
        s.[CompletenessLevel],
        s.[AnomalyFutureOrBadDob],
        s.[AnomalyInvalidEmail],
        s.[AnomalyInvalidPhone],
        s.[HasDataAnomaly],
        s.[CreatedAtUtc],
        s.[UpdatedAtUtc],
        s.[EffectiveUpdatedAtUtc],
        s.[UpdatedByName],
        s.[RowVersion]
    INTO #ScopedStudents
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) s
    OPTION (FORCE ORDER);

    CREATE CLUSTERED INDEX [PK_Temp_ScopedStudents] ON #ScopedStudents ([PartyId]);

    -- Tính phát hiện trùng lặp trong nội bộ phạm vi được phép (KHÔNG rò rỉ liên pháp nhân)
    SELECT
        d.[PartyId],
        MAX(d.[SeverityOrder]) AS [MaxSeverity],
        COUNT(DISTINCT d.[OtherPartyId]) AS [DupCount]
    INTO #DupSummary
    FROM (
        SELECT pi1.[PartyId], pi2.[PartyId] AS [OtherPartyId], 2 AS [SeverityOrder]
        FROM [dbo].[Party_PartyIdentifications] pi1
        JOIN [dbo].[Party_PartyIdentifications] pi2
          ON UPPER(LTRIM(RTRIM(pi1.[IdentificationNumber]))) = UPPER(LTRIM(RTRIM(pi2.[IdentificationNumber])))
         AND pi1.[PartyId] <> pi2.[PartyId]
         AND NULLIF(LTRIM(RTRIM(pi1.[IdentificationNumber])), N'') IS NOT NULL
        JOIN #ScopedStudents s1 ON s1.[PartyId] = pi1.[PartyId]
        JOIN #ScopedStudents s2 ON s2.[PartyId] = pi2.[PartyId]
        UNION ALL
        SELECT s1.[PartyId], s2.[PartyId] AS [OtherPartyId], 2 AS [SeverityOrder]
        FROM #ScopedStudents s1
        JOIN #ScopedStudents s2 ON s1.[EmailNorm] IS NOT NULL AND s1.[EmailNorm] = s2.[EmailNorm] AND s1.[PartyId] <> s2.[PartyId]
        UNION ALL
        SELECT s1.[PartyId], s2.[PartyId] AS [OtherPartyId],
            CASE WHEN s1.[FullNameNorm] IS NOT NULL AND s1.[FullNameNorm] = s2.[FullNameNorm] THEN 2 ELSE 1 END AS [SeverityOrder]
        FROM #ScopedStudents s1
        JOIN #ScopedStudents s2 ON s1.[PhoneNorm] IS NOT NULL AND s1.[PhoneNorm] = s2.[PhoneNorm] AND s1.[PartyId] <> s2.[PartyId]
        UNION ALL
        SELECT s1.[PartyId], s2.[PartyId] AS [OtherPartyId], 1 AS [SeverityOrder]
        FROM #ScopedStudents s1
        JOIN #ScopedStudents s2
          ON s1.[FullNameNorm] IS NOT NULL AND s1.[DateOfBirth] IS NOT NULL
         AND s1.[FullNameNorm] = s2.[FullNameNorm] AND s1.[DateOfBirth] = s2.[DateOfBirth] AND s1.[PartyId] <> s2.[PartyId]
    ) d
    GROUP BY d.[PartyId];

    SELECT
        s.[PartyId],
        s.[Code],
        s.[FullName],
        s.[DateOfBirth],
        s.[Age],
        s.[Gender],
        s.[PrimaryPhone],
        s.[PrimaryEmail],
        s.[EducationLevelName],
        s.[DegreeName],
        s.[PermanentProvinceName],
        s.[EffectiveBusinessUnitId] AS [BusinessUnitId],
        s.[BusinessUnitName],
        s.[BranchName],
        s.[LastContactDate],
        s.[ExpectedDepartureMonth],
        s.[Status],
        s.[LegalEntityId],
        s.[LegalEntityName],
        s.[ProcessingStaffEmployeeId],
        s.[ProcessingStaffFullName],
        s.[ProcessingStaffUserId],
        s.[EffectiveSalesOwnerEmployeeId] AS [SalesOwnerEmployeeId],
        s.[SalesOwnerEmployeeCode],
        s.[SalesOwnerFullName],
        s.[SalesOwnerUserId],
        s.[AvatarDocumentId],
        s.[CompletenessScore],
        s.[CompletenessLevel],
        NULLIF(STUFF(
            (CASE WHEN s.[HasValidName] = 0 THEN N', Họ tên' ELSE N'' END) +
            (CASE WHEN s.[HasPhone] = 0 THEN N', Số điện thoại' ELSE N'' END) +
            (CASE WHEN s.[HasEmail] = 0 THEN N', Email' ELSE N'' END) +
            (CASE WHEN s.[HasValidDob] = 0 THEN N', Ngày sinh' ELSE N'' END) +
            (CASE WHEN s.[HasGender] = 0 THEN N', Giới tính' ELSE N'' END) +
            (CASE WHEN s.[HasPermanentAddress] = 0 THEN N', Địa chỉ thường trú' ELSE N'' END) +
            (CASE WHEN s.[HasSalesOwner] = 0 THEN N', Sales phụ trách' ELSE N'' END),
            1, 2, N''
        ), N'') AS [MissingFieldsCsv],
        s.[HasDataAnomaly],
        NULLIF(STUFF(
            (CASE WHEN s.[AnomalyFutureOrBadDob] = 1 THEN N', Ngày sinh không hợp lệ' ELSE N'' END) +
            (CASE WHEN s.[AnomalyInvalidEmail] = 1 THEN N', Email sai định dạng' ELSE N'' END) +
            (CASE WHEN s.[AnomalyInvalidPhone] = 1 THEN N', SĐT quá ngắn/không hợp lệ' ELSE N'' END),
            1, 2, N''
        ), N'') AS [AnomalySummary],
        CASE
            WHEN dup.[MaxSeverity] = 2 THEN N'Confirmed'
            WHEN dup.[MaxSeverity] = 1 THEN N'Suspected'
            ELSE NULL
        END AS [DuplicateSeverity],
        ISNULL(dup.[DupCount], 0) AS [DuplicateCount],
        ISNULL(cp.[ProgressLevel], N'NoChecklist') AS [DossierProgressLevel],
        cp.[ProgressPercent] AS [DossierProgressPercent],
        cp.[CountedItems] AS [DossierTotalItems],
        cp.[PassedItems] AS [DossierPassedItems],
        cp.[OverdueItems] AS [DossierOverdueItems],
        cp.[NeedsSupplementItems] AS [DossierNeedsSupplementItems],
        cp.[CurrentStageName] AS [DossierCurrentStage],
        cp.[NextDueDate] AS [DossierNextDueDate],
        cp.[OverdueItemsCsv] AS [DossierOverdueItemsCsv],
        cp.[TemplateName] AS [DossierTemplateName],
        ext.[EnrollmentDate],
        ext.[TrainingStatusItemId],
        ts.[Code] AS [TrainingStatusCode],
        ts.[Name] AS [TrainingStatusName],
        ext.[DossierMilestoneItemId],
        ms.[Code] AS [DossierMilestoneCode],
        ms.[Name] AS [DossierMilestoneName],
        ms.[DisplayOrder] AS [DossierMilestoneOrder],
        ext.[DossierMilestoneChangedAtUtc],
        e_proc_x.[EmployeeCode] AS [ProcessingStaffCode],
        ext.[HighSchoolAbsentDays],
        ext.[IntakeTermItemId],
        it_.[Name] AS [IntakeTermName],
        ext.[TargetSchoolItemId],
        sch_.[Name] AS [TargetSchoolName],
        ext.[VisaResult],
        ext.[VisaResultDate],
        ext.[DepartureDate],
        pp2.[ExpiryDate] AS [PassportExpiry],
        cp.[ExpiringItems] AS [DossierExpiringItems],
        CASE WHEN ISNULL(ext.[VisaResult], N'') <> N'Granted' AND (ext.[DepartureDate] IS NULL OR ext.[DepartureDate] > @ReferenceDate) THEN ISNULL(cp.[ExpiredItems], 0) ELSE 0 END AS [DossierExpiredItems],
        cp.[NextExpiryDate] AS [DossierNextExpiryDate],
        s.[CreatedAtUtc],
        s.[UpdatedAtUtc],
        s.[UpdatedByName],
        s.[RowVersion]
    INTO #FilteredRows
    FROM #ScopedStudents s
    LEFT JOIN #DupSummary dup ON dup.[PartyId] = s.[PartyId]
    LEFT JOIN [dbo].[fn_Student_Checklist_Progress](@ReferenceDate) cp ON cp.[PartyId] = s.[PartyId]
    LEFT JOIN [dbo].[Std_StudentProfiles] ext ON ext.[PartyId] = s.[PartyId] AND ext.[IsDeleted] = 0
    LEFT JOIN [dbo].[System_MasterDataItems] ts ON ts.[Id] = ext.[TrainingStatusItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] ms ON ms.[Id] = ext.[DossierMilestoneItemId]
    LEFT JOIN [dbo].[Hrm_Employees] e_proc_x ON e_proc_x.[Id] = s.[ProcessingStaffEmployeeId]
    LEFT JOIN [dbo].[System_MasterDataItems] it_ ON it_.[Id] = ext.[IntakeTermItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] sch_ ON sch_.[Id] = ext.[TargetSchoolItemId]
    OUTER APPLY (
        SELECT TOP 1 pi2.[ExpiryDate]
        FROM [dbo].[Party_PartyIdentifications] pi2
        WHERE pi2.[PartyId] = s.[PartyId] AND UPPER(pi2.[IdentificationType]) IN (N'PASSPORT', N'HO_CHIEU', N'HOCHIEU')
        ORDER BY pi2.[CreatedAtUtc] DESC
    ) pp2
    WHERE (@Status IS NULL OR s.[Status] = @Status)
      AND (@Gender IS NULL OR s.[NormalizedGender] = @Gender)
      AND (@AgeMin IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] >= @AgeMin))
      AND (@AgeMax IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] <= @AgeMax))
      AND (@LegalEntityId IS NULL OR s.[LegalEntityId] = @LegalEntityId)
      AND (@BusinessUnitId IS NULL OR s.[EffectiveBusinessUnitId] = @BusinessUnitId)
      AND (@BranchId IS NULL OR s.[BranchId] = @BranchId)
      AND (@ProcessingStaffEmployeeId IS NULL OR s.[ProcessingStaffEmployeeId] = @ProcessingStaffEmployeeId)
      AND (@HasProcessingStaff IS NULL OR (@HasProcessingStaff = 1 AND s.[ProcessingStaffEmployeeId] IS NOT NULL) OR (@HasProcessingStaff = 0 AND s.[ProcessingStaffEmployeeId] IS NULL))
      AND (@TrainingStatusItemId IS NULL OR ext.[TrainingStatusItemId] = @TrainingStatusItemId)
      AND (@DossierMilestoneItemId IS NULL OR ext.[DossierMilestoneItemId] = @DossierMilestoneItemId)
      AND (@IntakeTermItemId IS NULL OR ext.[IntakeTermItemId] = @IntakeTermItemId)
      AND (@TargetSchoolItemId IS NULL OR ext.[TargetSchoolItemId] = @TargetSchoolItemId)
      AND (@VisaResult IS NULL OR (@VisaResult = N'None' AND ext.[VisaResult] IS NULL) OR ext.[VisaResult] = @VisaResult)
      AND (@SalesOwnerEmployeeId IS NULL OR s.[EffectiveSalesOwnerEmployeeId] = @SalesOwnerEmployeeId)
      AND (@HasSalesOwner IS NULL OR (@HasSalesOwner = 1 AND s.[HasSalesOwner] = 1) OR (@HasSalesOwner = 0 AND s.[HasSalesOwner] = 0))
      AND (@CreatedFrom IS NULL OR s.[CreatedAtUtc] >= @CreatedFrom)
      AND (@CreatedTo IS NULL OR s.[CreatedAtUtc] < DATEADD(DAY, 1, CAST(@CreatedTo AS DATE)))
      AND (@UpdatedFrom IS NULL OR s.[EffectiveUpdatedAtUtc] >= @UpdatedFrom)
      AND (@UpdatedTo IS NULL OR s.[EffectiveUpdatedAtUtc] < DATEADD(DAY, 1, CAST(@UpdatedTo AS DATE)))
      AND (
          @DataQualityFilter IS NULL
          OR (@DataQualityFilter = N'Complete' AND s.[CompletenessLevel] = N'Complete')
          OR (@DataQualityFilter = N'NeedsAttention' AND s.[CompletenessLevel] = N'NeedsAttention')
          OR (@DataQualityFilter = N'Incomplete' AND s.[CompletenessLevel] IN (N'NeedsAttention', N'Incomplete'))
          OR (@DataQualityFilter = N'CriticalIncomplete' AND s.[CompletenessLevel] = N'Incomplete')
          OR (@DataQualityFilter = N'MissingContact' AND (s.[HasPhone] = 0 OR s.[HasEmail] = 0))
          OR (@DataQualityFilter = N'UnassignedSales' AND s.[HasSalesOwner] = 0)
          OR (@DataQualityFilter = N'SuspectedDuplicate' AND ISNULL(dup.[MaxSeverity], 0) >= 1)
          OR (@DataQualityFilter = N'InvalidData' AND s.[HasDataAnomaly] = 1)
          OR (@DataQualityFilter = N'DossierOverdue' AND cp.[ProgressLevel] = N'Overdue')
          OR (@DataQualityFilter = N'DossierNeedsSupplement' AND ISNULL(cp.[NeedsSupplementItems], 0) > 0)
          OR (@DataQualityFilter = N'DossierInProgress' AND cp.[ProgressLevel] IN (N'OnTrack', N'NeedsSupplement', N'Overdue'))
          OR (@DataQualityFilter = N'DossierCompleted' AND cp.[ProgressLevel] = N'Completed')
          OR (@DataQualityFilter = N'DossierNoChecklist' AND cp.[PartyId] IS NULL)
          OR (@DataQualityFilter = N'DossierDueSoon' AND ISNULL(cp.[DueSoonItems], 0) > 0)
          OR (@DataQualityFilter = N'DossierDocsExpired' AND ISNULL(cp.[ExpiredItems], 0) > 0 AND ISNULL(ext.[VisaResult], N'') <> N'Granted' AND (ext.[DepartureDate] IS NULL OR ext.[DepartureDate] > @ReferenceDate))
          OR (@DataQualityFilter = N'DossierExpiringSoon' AND (ISNULL(cp.[ExpiringItems], 0) > 0
                OR pp2.[ExpiryDate] BETWEEN CAST(SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time' AS DATE)
                                            AND DATEADD(DAY, 180, CAST(SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time' AS DATE))))
      )
      AND (
          @SearchTerm IS NULL
          OR s.[Code] LIKE N'%' + @SearchTerm + N'%'
          OR s.[FullName] LIKE N'%' + @SearchTerm + N'%'
          OR (@HasPiiAccess = 1 AND EXISTS (SELECT 1 FROM [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'party.pii.view', s.[LegalEntityId], s.[EffectiveBusinessUnitId], s.[BranchId]) rp WHERE rp.[HasPermission] = 1) AND (
              s.[RawPhone] LIKE N'%' + @SearchTerm + N'%'
              OR s.[RawEmail] LIKE N'%' + @SearchTerm + N'%'
              OR EXISTS (
                  SELECT 1 FROM [dbo].[Party_PartyIdentifications] pi_s
                  WHERE pi_s.[PartyId] = s.[PartyId] AND pi_s.[IdentificationNumber] LIKE N'%' + @SearchTerm + N'%'
              )
          ))
      );

    SELECT @TotalCount = COUNT(1) FROM #FilteredRows;

    SELECT *
    FROM #FilteredRows
    ORDER BY
        CASE WHEN @SortBy = N'FullName' AND @SortOrder = N'ASC' THEN [FullName] END ASC,
        CASE WHEN @SortBy = N'FullName' AND @SortOrder = N'DESC' THEN [FullName] END DESC,
        CASE WHEN @SortBy = N'Code' AND @SortOrder = N'ASC' THEN [Code] END ASC,
        CASE WHEN @SortBy = N'Code' AND @SortOrder = N'DESC' THEN [Code] END DESC,
        CASE WHEN @SortBy = N'DateOfBirth' AND @SortOrder = N'ASC' THEN [DateOfBirth] END ASC,
        CASE WHEN @SortBy = N'DateOfBirth' AND @SortOrder = N'DESC' THEN [DateOfBirth] END DESC,
        CASE WHEN @SortBy = N'LastContactDate' AND @SortOrder = N'ASC' THEN [LastContactDate] END ASC,
        CASE WHEN @SortBy = N'LastContactDate' AND @SortOrder = N'DESC' THEN [LastContactDate] END DESC,
        CASE WHEN @SortBy = N'Status' AND @SortOrder = N'ASC' THEN [Status] END ASC,
        CASE WHEN @SortBy = N'Status' AND @SortOrder = N'DESC' THEN [Status] END DESC,
        CASE WHEN @SortBy = N'UpdatedAtUtc' AND @SortOrder = N'ASC' THEN ISNULL([UpdatedAtUtc], [CreatedAtUtc]) END ASC,
        CASE WHEN @SortBy = N'UpdatedAtUtc' AND @SortOrder = N'DESC' THEN ISNULL([UpdatedAtUtc], [CreatedAtUtc]) END DESC,
        CASE WHEN @SortBy = N'CreatedAtUtc' AND @SortOrder = N'ASC' THEN [CreatedAtUtc] END ASC,
        CASE WHEN @SortBy = N'CreatedAtUtc' AND @SortOrder = N'DESC' THEN [CreatedAtUtc] END DESC,
        CASE WHEN @SortBy = N'CompletenessScore' AND @SortOrder = N'ASC' THEN [CompletenessScore] END ASC,
        CASE WHEN @SortBy = N'CompletenessScore' AND @SortOrder = N'DESC' THEN [CompletenessScore] END DESC,
        CASE WHEN @SortBy = N'DossierProgress' AND @SortOrder = N'ASC' THEN ISNULL([DossierProgressPercent], 101) END ASC,
        CASE WHEN @SortBy = N'DossierProgress' AND @SortOrder = N'DESC' THEN ISNULL([DossierProgressPercent], -1) END DESC,
        CASE WHEN @SortBy = N'DossierNextDueDate' AND @SortOrder = N'ASC' THEN ISNULL([DossierNextDueDate], '9999-12-31') END ASC,
        CASE WHEN @SortBy = N'DossierNextDueDate' AND @SortOrder = N'DESC' THEN [DossierNextDueDate] END DESC,
        CASE WHEN @SortBy = N'DepartureDate' AND @SortOrder = N'ASC' THEN [DepartureDate] END ASC,
        CASE WHEN @SortBy = N'DepartureDate' AND @SortOrder = N'DESC' THEN [DepartureDate] END DESC,
        CASE WHEN @SortBy = N'EnrollmentDate' AND @SortOrder = N'ASC' THEN [EnrollmentDate] END ASC,
        CASE WHEN @SortBy = N'EnrollmentDate' AND @SortOrder = N'DESC' THEN [EnrollmentDate] END DESC,
        CASE WHEN @SortBy = N'DossierMilestone' AND @SortOrder = N'ASC' THEN ISNULL([DossierMilestoneOrder], 999) END ASC,
        CASE WHEN @SortBy = N'DossierMilestone' AND @SortOrder = N'DESC' THEN ISNULL([DossierMilestoneOrder], -1) END DESC,
        CASE WHEN @SortBy = N'ProcessingStaffFullName' AND @SortOrder = N'ASC' THEN [ProcessingStaffFullName] END ASC,
        CASE WHEN @SortBy = N'ProcessingStaffFullName' AND @SortOrder = N'DESC' THEN [ProcessingStaffFullName] END DESC,
        CASE WHEN @SortBy = N'SalesOwnerFullName' AND @SortOrder = N'ASC' THEN [SalesOwnerFullName] END ASC,
        CASE WHEN @SortBy = N'SalesOwnerFullName' AND @SortOrder = N'DESC' THEN [SalesOwnerFullName] END DESC,
        CASE WHEN @SortBy = N'BranchName' AND @SortOrder = N'ASC' THEN [BranchName] END ASC,
        CASE WHEN @SortBy = N'BranchName' AND @SortOrder = N'DESC' THEN [BranchName] END DESC,
        [FullName] ASC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;

    DROP TABLE #FilteredRows;
    DROP TABLE #DupSummary;
    DROP TABLE #ScopedStudents;
END;
GO

-- =========================================================================
-- 10. BE-SEC-3: sp_Student_Directory_GetStats
--    Nguyên văn bản mới nhất; chỉ đổi biểu thức PII (đánh dấu fn_Security_HasRowScopePermission).
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetStats]
    @SearchTerm NVARCHAR(100) = NULL,
    @Status NVARCHAR(30) = NULL,
    @Gender NVARCHAR(20) = NULL,
    @AgeMin INT = NULL,
    @AgeMax INT = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BusinessUnitId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @SalesOwnerEmployeeId UNIQUEIDENTIFIER = NULL,
    @HasSalesOwner BIT = NULL,
    @CreatedFrom DATETIME2(7) = NULL,
    @CreatedTo DATETIME2(7) = NULL,
    @UpdatedFrom DATETIME2(7) = NULL,
    @UpdatedTo DATETIME2(7) = NULL,
    @DataQualityFilter NVARCHAR(50) = NULL,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @ReferenceDate DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
    BEGIN
        SELECT
            0 AS [TotalStudents], 0 AS [ActiveCount], 0 AS [InactiveCount], 0 AS [NewLast30DaysCount],
            0 AS [MaleCount], 0 AS [FemaleCount], 0 AS [OtherGenderCount], 0 AS [UnspecifiedGenderCount],
            CAST(0 AS DECIMAL(5,1)) AS [MalePercentage], CAST(0 AS DECIMAL(5,1)) AS [FemalePercentage],
            CAST(NULL AS DECIMAL(5,1)) AS [AverageAge], 0 AS [ValidDobCount], 0 AS [MissingOrInvalidDobCount],
            @ReferenceDate AS [ReferenceDate],
            0 AS [CompleteCount], 0 AS [NeedsAttentionCount], 0 AS [IncompleteCount], 0 AS [MissingInfoCount], 0 AS [MissingContactCount],
            0 AS [UnassignedSalesCount], 0 AS [SuspectedDuplicateCount], 0 AS [ConfirmedDuplicateCount], 0 AS [InvalidDataCount];
        SELECT TOP 0
            CAST(0 AS INT) AS [Rank],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [EmployeeId],
            CAST(N'' AS NVARCHAR(50)) AS [EmployeeCode],
            CAST(N'' AS NVARCHAR(200)) AS [FullName],
            CAST(NULL AS NVARCHAR(200)) AS [JobTitle],
            CAST(NULL AS NVARCHAR(200)) AS [Department],
            0 AS [StudentCount],
            CAST(0 AS DECIMAL(5,1)) AS [SharePercentage];
        RETURN;
    END;

    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @HasPiiAccess BIT = 0;

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
    BEGIN
        SET @HasGlobalScope = 1;
        SET @HasPiiAccess = 1;
    END;

    IF @HasPiiAccess = 0 AND EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[IsActive] = 1 AND p.[Code] = 'party.pii.view'
    )
    BEGIN
        SET @HasPiiAccess = 1;
    END;

    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @Gender = NULLIF(LTRIM(RTRIM(@Gender)), N'');
    SET @DataQualityFilter = NULLIF(LTRIM(RTRIM(@DataQualityFilter)), N'');

    SELECT
        s.[PartyId],
        s.[Code],
        s.[FullName],
        s.[DateOfBirth],
        s.[Age],
        s.[NormalizedGender],
        s.[RawPhone],
        s.[RawEmail],
        s.[PhoneNorm],
        s.[EmailNorm],
        s.[FullNameNorm],
        s.[LegalEntityId],
        s.[EffectiveBusinessUnitId],
        s.[BranchId],
        s.[Status],
        s.[EffectiveSalesOwnerEmployeeId],
        s.[SalesOwnerEmployeeCode],
        s.[SalesOwnerFullName],
        s.[HasActiveSalesEmployee],
        s.[HasPhone],
        s.[HasEmail],
        s.[HasValidDob],
        s.[HasSalesOwner],
        s.[CompletenessLevel],
        s.[HasDataAnomaly],
        s.[CreatedAtUtc],
        s.[EffectiveUpdatedAtUtc]
    INTO #ScopedStatsStudents
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) s
    OPTION (FORCE ORDER);

    CREATE CLUSTERED INDEX [PK_Temp_ScopedStatsStudents] ON #ScopedStatsStudents ([PartyId]);

    SELECT
        d.[PartyId],
        MAX(d.[SeverityOrder]) AS [MaxSeverity]
    INTO #DupStatsSummary
    FROM (
        SELECT pi1.[PartyId], 2 AS [SeverityOrder]
        FROM [dbo].[Party_PartyIdentifications] pi1
        JOIN [dbo].[Party_PartyIdentifications] pi2
          ON UPPER(LTRIM(RTRIM(pi1.[IdentificationNumber]))) = UPPER(LTRIM(RTRIM(pi2.[IdentificationNumber])))
         AND pi1.[PartyId] <> pi2.[PartyId]
         AND NULLIF(LTRIM(RTRIM(pi1.[IdentificationNumber])), N'') IS NOT NULL
        JOIN #ScopedStatsStudents s1 ON s1.[PartyId] = pi1.[PartyId]
        JOIN #ScopedStatsStudents s2 ON s2.[PartyId] = pi2.[PartyId]
        UNION ALL
        SELECT s1.[PartyId], 2 AS [SeverityOrder]
        FROM #ScopedStatsStudents s1
        JOIN #ScopedStatsStudents s2 ON s1.[EmailNorm] IS NOT NULL AND s1.[EmailNorm] = s2.[EmailNorm] AND s1.[PartyId] <> s2.[PartyId]
        UNION ALL
        SELECT s1.[PartyId], CASE WHEN s1.[FullNameNorm] IS NOT NULL AND s1.[FullNameNorm] = s2.[FullNameNorm] THEN 2 ELSE 1 END AS [SeverityOrder]
        FROM #ScopedStatsStudents s1
        JOIN #ScopedStatsStudents s2 ON s1.[PhoneNorm] IS NOT NULL AND s1.[PhoneNorm] = s2.[PhoneNorm] AND s1.[PartyId] <> s2.[PartyId]
        UNION ALL
        SELECT s1.[PartyId], 1 AS [SeverityOrder]
        FROM #ScopedStatsStudents s1
        JOIN #ScopedStatsStudents s2
          ON s1.[FullNameNorm] IS NOT NULL AND s1.[DateOfBirth] IS NOT NULL
         AND s1.[FullNameNorm] = s2.[FullNameNorm] AND s1.[DateOfBirth] = s2.[DateOfBirth] AND s1.[PartyId] <> s2.[PartyId]
    ) d
    GROUP BY d.[PartyId];

    SELECT
        s.*,
        ISNULL(dup.[MaxSeverity], 0) AS [DupSeverity]
    INTO #FilteredStatsStudents
    FROM #ScopedStatsStudents s
    LEFT JOIN #DupStatsSummary dup ON dup.[PartyId] = s.[PartyId]
    WHERE (@Status IS NULL OR s.[Status] = @Status)
      AND (@Gender IS NULL OR s.[NormalizedGender] = @Gender)
      AND (@AgeMin IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] >= @AgeMin))
      AND (@AgeMax IS NULL OR (s.[Age] IS NOT NULL AND s.[Age] <= @AgeMax))
      AND (@LegalEntityId IS NULL OR s.[LegalEntityId] = @LegalEntityId)
      AND (@BusinessUnitId IS NULL OR s.[EffectiveBusinessUnitId] = @BusinessUnitId)
      AND (@BranchId IS NULL OR s.[BranchId] = @BranchId)
      AND (@SalesOwnerEmployeeId IS NULL OR s.[EffectiveSalesOwnerEmployeeId] = @SalesOwnerEmployeeId)
      AND (@HasSalesOwner IS NULL OR (@HasSalesOwner = 1 AND s.[HasSalesOwner] = 1) OR (@HasSalesOwner = 0 AND s.[HasSalesOwner] = 0))
      AND (@CreatedFrom IS NULL OR s.[CreatedAtUtc] >= @CreatedFrom)
      AND (@CreatedTo IS NULL OR s.[CreatedAtUtc] < DATEADD(DAY, 1, CAST(@CreatedTo AS DATE)))
      AND (@UpdatedFrom IS NULL OR s.[EffectiveUpdatedAtUtc] >= @UpdatedFrom)
      AND (@UpdatedTo IS NULL OR s.[EffectiveUpdatedAtUtc] < DATEADD(DAY, 1, CAST(@UpdatedTo AS DATE)))
      AND (
          @DataQualityFilter IS NULL
          OR (@DataQualityFilter = N'Complete' AND s.[CompletenessLevel] = N'Complete')
          OR (@DataQualityFilter = N'NeedsAttention' AND s.[CompletenessLevel] = N'NeedsAttention')
          OR (@DataQualityFilter = N'Incomplete' AND s.[CompletenessLevel] IN (N'NeedsAttention', N'Incomplete'))
          OR (@DataQualityFilter = N'CriticalIncomplete' AND s.[CompletenessLevel] = N'Incomplete')
          OR (@DataQualityFilter = N'MissingContact' AND (s.[HasPhone] = 0 OR s.[HasEmail] = 0))
          OR (@DataQualityFilter = N'UnassignedSales' AND s.[HasSalesOwner] = 0)
          OR (@DataQualityFilter = N'SuspectedDuplicate' AND ISNULL(dup.[MaxSeverity], 0) >= 1)
          OR (@DataQualityFilter = N'InvalidData' AND s.[HasDataAnomaly] = 1)
      )
      AND (
          @SearchTerm IS NULL
          OR s.[Code] LIKE N'%' + @SearchTerm + N'%'
          OR s.[FullName] LIKE N'%' + @SearchTerm + N'%'
          OR (@HasPiiAccess = 1 AND EXISTS (SELECT 1 FROM [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'party.pii.view', s.[LegalEntityId], s.[EffectiveBusinessUnitId], s.[BranchId]) rp WHERE rp.[HasPermission] = 1) AND (
              s.[RawPhone] LIKE N'%' + @SearchTerm + N'%'
              OR s.[RawEmail] LIKE N'%' + @SearchTerm + N'%'
              OR EXISTS (
                  SELECT 1 FROM [dbo].[Party_PartyIdentifications] pi_s
                  WHERE pi_s.[PartyId] = s.[PartyId] AND pi_s.[IdentificationNumber] LIKE N'%' + @SearchTerm + N'%'
              )
          ))
      );

    DECLARE @Total INT = (SELECT COUNT(1) FROM #FilteredStatsStudents);
    DECLARE @ThirtyDaysAgo DATETIME2(7) = DATEADD(DAY, -30, SYSUTCDATETIME());

    -- Result Set 1: KPI 1, KPI 2, KPI 3 & Data Quality Summary
    SELECT
        @Total AS [TotalStudents],
        ISNULL(SUM(CASE WHEN [Status] = N'Active' THEN 1 ELSE 0 END), 0) AS [ActiveCount],
        ISNULL(SUM(CASE WHEN [Status] <> N'Active' THEN 1 ELSE 0 END), 0) AS [InactiveCount],
        ISNULL(SUM(CASE WHEN [CreatedAtUtc] >= @ThirtyDaysAgo THEN 1 ELSE 0 END), 0) AS [NewLast30DaysCount],
        ISNULL(SUM(CASE WHEN [NormalizedGender] = N'Male' THEN 1 ELSE 0 END), 0) AS [MaleCount],
        ISNULL(SUM(CASE WHEN [NormalizedGender] = N'Female' THEN 1 ELSE 0 END), 0) AS [FemaleCount],
        ISNULL(SUM(CASE WHEN [NormalizedGender] = N'Other' THEN 1 ELSE 0 END), 0) AS [OtherGenderCount],
        ISNULL(SUM(CASE WHEN [NormalizedGender] = N'Unspecified' THEN 1 ELSE 0 END), 0) AS [UnspecifiedGenderCount],
        CASE WHEN @Total > 0 THEN CAST(ROUND(ISNULL(SUM(CASE WHEN [NormalizedGender] = N'Male' THEN 1 ELSE 0 END), 0) * 100.0 / @Total, 1) AS DECIMAL(5,1)) ELSE CAST(0 AS DECIMAL(5,1)) END AS [MalePercentage],
        CASE WHEN @Total > 0 THEN CAST(ROUND(ISNULL(SUM(CASE WHEN [NormalizedGender] = N'Female' THEN 1 ELSE 0 END), 0) * 100.0 / @Total, 1) AS DECIMAL(5,1)) ELSE CAST(0 AS DECIMAL(5,1)) END AS [FemalePercentage],
        CASE
            WHEN ISNULL(SUM(CASE WHEN [HasValidDob] = 1 THEN 1 ELSE 0 END), 0) > 0
            THEN CAST(ROUND(AVG(CASE WHEN [HasValidDob] = 1 THEN CAST([Age] AS DECIMAL(10,4)) ELSE NULL END), 1) AS DECIMAL(5,1))
            ELSE NULL
        END AS [AverageAge],
        ISNULL(SUM(CASE WHEN [HasValidDob] = 1 THEN 1 ELSE 0 END), 0) AS [ValidDobCount],
        ISNULL(SUM(CASE WHEN [HasValidDob] = 0 THEN 1 ELSE 0 END), 0) AS [MissingOrInvalidDobCount],
        @ReferenceDate AS [ReferenceDate],
        ISNULL(SUM(CASE WHEN [CompletenessLevel] = N'Complete' THEN 1 ELSE 0 END), 0) AS [CompleteCount],
        ISNULL(SUM(CASE WHEN [CompletenessLevel] = N'NeedsAttention' THEN 1 ELSE 0 END), 0) AS [NeedsAttentionCount],
        ISNULL(SUM(CASE WHEN [CompletenessLevel] = N'Incomplete' THEN 1 ELSE 0 END), 0) AS [IncompleteCount],
        ISNULL(SUM(CASE WHEN [CompletenessLevel] IN (N'NeedsAttention', N'Incomplete') THEN 1 ELSE 0 END), 0) AS [MissingInfoCount],
        ISNULL(SUM(CASE WHEN [HasPhone] = 0 OR [HasEmail] = 0 THEN 1 ELSE 0 END), 0) AS [MissingContactCount],
        ISNULL(SUM(CASE WHEN [HasSalesOwner] = 0 THEN 1 ELSE 0 END), 0) AS [UnassignedSalesCount],
        ISNULL(SUM(CASE WHEN [DupSeverity] >= 1 THEN 1 ELSE 0 END), 0) AS [SuspectedDuplicateCount],
        ISNULL(SUM(CASE WHEN [DupSeverity] = 2 THEN 1 ELSE 0 END), 0) AS [ConfirmedDuplicateCount],
        ISNULL(SUM(CASE WHEN [HasDataAnomaly] = 1 THEN 1 ELSE 0 END), 0) AS [InvalidDataCount]
    FROM #FilteredStatsStudents;

    -- Result Set 2: KPI 4 — Top 3 Salesman (Xếp hạng theo số học viên duy nhất đang phụ trách hiệu lực)
    SELECT TOP 3
        CAST(ROW_NUMBER() OVER (ORDER BY COUNT(DISTINCT f.[PartyId]) DESC, e.[EmployeeCode] ASC, e.[Id] ASC) AS INT) AS [Rank],
        e.[Id] AS [EmployeeId],
        e.[EmployeeCode],
        LTRIM(RTRIM(CONCAT(ep.[LastName], N' ', ep.[FirstName]))) AS [FullName],
        e.[JobTitle],
        e.[Department],
        COUNT(DISTINCT f.[PartyId]) AS [StudentCount],
        CASE WHEN @Total > 0 THEN CAST(ROUND(COUNT(DISTINCT f.[PartyId]) * 100.0 / @Total, 1) AS DECIMAL(5,1)) ELSE CAST(0 AS DECIMAL(5,1)) END AS [SharePercentage]
    FROM #FilteredStatsStudents f
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = f.[EffectiveSalesOwnerEmployeeId] AND e.[IsDeleted] = 0 AND e.[Status] IN ('Active', 'Probation', 'OnLeave') -- EmploymentStatuses.Effective
    JOIN [dbo].[Party_Persons] ep ON ep.[PartyId] = e.[PartyId]
    WHERE f.[EffectiveSalesOwnerEmployeeId] IS NOT NULL
    GROUP BY e.[Id], e.[EmployeeCode], ep.[LastName], ep.[FirstName], e.[JobTitle], e.[Department]
    ORDER BY COUNT(DISTINCT f.[PartyId]) DESC, e.[EmployeeCode] ASC, e.[Id] ASC;

    DROP TABLE #FilteredStatsStudents;
    DROP TABLE #DupStatsSummary;
    DROP TABLE #ScopedStatsStudents;
END;
GO

-- =========================================================================
-- 11. BE-SEC-3: sp_Student_Directory_GetByPartyId
--    Nguyên văn bản mới nhất; chỉ đổi biểu thức PII (đánh dấu fn_Security_HasRowScopePermission).
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetByPartyId]
    @PartyId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL OR @PartyId IS NULL
    BEGIN
        SET @TotalCount = 0;
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [PartyId],
            CAST(NULL AS NVARCHAR(50)) AS [Code],
            CAST(NULL AS NVARCHAR(30)) AS [Status],
            CAST(NULL AS VARBINARY(8)) AS [RowVersion],
            CAST(NULL AS NVARCHAR(100)) AS [FirstName],
            CAST(NULL AS NVARCHAR(100)) AS [LastName],
            CAST(NULL AS NVARCHAR(200)) AS [FullName],
            CAST(NULL AS DATE) AS [DateOfBirth],
            CAST(NULL AS NVARCHAR(10)) AS [Gender],
            CAST(NULL AS NVARCHAR(50)) AS [Nationality],
            CAST(NULL AS NVARCHAR(50)) AS [PrimaryPhone],
            CAST(NULL AS NVARCHAR(250)) AS [PrimaryEmail],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [EducationLevelItemId],
            CAST(NULL AS NVARCHAR(200)) AS [EducationLevelName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [DegreeItemId],
            CAST(NULL AS NVARCHAR(200)) AS [DegreeName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [SchoolItemId],
            CAST(NULL AS NVARCHAR(200)) AS [SchoolName],
            CAST(NULL AS NVARCHAR(2000)) AS [AdditionalCertificates],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [EthnicityItemId],
            CAST(NULL AS NVARCHAR(200)) AS [EthnicityName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [MaritalStatusItemId],
            CAST(NULL AS NVARCHAR(200)) AS [MaritalStatusName],
            CAST(NULL AS DATE) AS [LastContactDate],
            CAST(NULL AS NVARCHAR(200)) AS [EmergencyContact1Name],
            CAST(NULL AS NVARCHAR(50)) AS [EmergencyContact1Phone],
            CAST(NULL AS NVARCHAR(200)) AS [EmergencyContact2Name],
            CAST(NULL AS NVARCHAR(50)) AS [EmergencyContact2Phone],
            CAST(NULL AS NVARCHAR(MAX)) AS [Notes],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [PermanentProvinceUnitId],
            CAST(NULL AS NVARCHAR(200)) AS [PermanentProvinceName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [PermanentWardUnitId],
            CAST(NULL AS NVARCHAR(200)) AS [PermanentWardName],
            CAST(NULL AS NVARCHAR(500)) AS [PermanentAddressDetail],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [TemporaryProvinceUnitId],
            CAST(NULL AS NVARCHAR(200)) AS [TemporaryProvinceName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [TemporaryWardUnitId],
            CAST(NULL AS NVARCHAR(200)) AS [TemporaryWardName],
            CAST(NULL AS NVARCHAR(500)) AS [TemporaryAddressDetail],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId],
            CAST(NULL AS NVARCHAR(200)) AS [LegalEntityName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [BusinessUnitId],
            CAST(NULL AS NVARCHAR(200)) AS [BusinessUnitName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [BranchId],
            CAST(NULL AS NVARCHAR(200)) AS [BranchName],
            CAST(NULL AS DATETIME2(7)) AS [CreatedAtUtc],
            CAST(NULL AS DATETIME2(7)) AS [UpdatedAtUtc],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [AvatarDocumentId],
            CAST(NULL AS NVARCHAR(MAX)) AS [StudyAbroadAspiration],
            CAST(NULL AS DATE) AS [ExpectedDepartureMonth],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [ProcessingStaffEmployeeId],
            CAST(NULL AS NVARCHAR(200)) AS [ProcessingStaffFullName],
            CAST(NULL AS NVARCHAR(50)) AS [ProcessingStaffCode],
            CAST(NULL AS NVARCHAR(200)) AS [ProcessingStaffJobTitle],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [ProcessingStaffUserId],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerEmployeeId],
            CAST(NULL AS NVARCHAR(200)) AS [SalesOwnerFullName],
            CAST(NULL AS NVARCHAR(50)) AS [SalesOwnerCode],
            CAST(NULL AS NVARCHAR(200)) AS [SalesOwnerJobTitle],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [SalesOwnerUserId],
            CAST(NULL AS NVARCHAR(MAX)) AS [InternalNotes],
            CAST(NULL AS INT) AS [GraduationYear],
            CAST(NULL AS DECIMAL(4,2)) AS [HighSchoolGpaGrade10],
            CAST(NULL AS DECIMAL(4,2)) AS [HighSchoolGpaGrade11],
            CAST(NULL AS DECIMAL(4,2)) AS [HighSchoolGpaGrade12];
        RETURN;
    END;

    DECLARE @IsActiveUser BIT = 0;
    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @HasPiiAccess BIT = 0;
    DECLARE @ReferenceDate DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    SELECT @IsActiveUser = CASE WHEN [IsActive] = 1 THEN 1 ELSE 0 END FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId;

    IF @IsActiveUser = 1 AND EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
    BEGIN
        SET @HasGlobalScope = 1;
        SET @HasPiiAccess = 1;
    END;

    IF @IsActiveUser = 1 AND @HasPiiAccess = 0
    BEGIN
        IF EXISTS (
            SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
            JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
            JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
            JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
            WHERE ugm.[UserId] = @CurrentUserId AND ug.[IsActive] = 1 AND p.[Code] = 'party.pii.view'
        )
            SET @HasPiiAccess = 1;
    END;

    -- [0083 BE-SEC-3] PII bỏ mask theo scope của TỪNG dòng (party.pii.view trong membership phủ dòng).
    IF @HasPiiAccess = 1 AND NOT EXISTS (
        SELECT 1
        FROM [dbo].[Std_StudentProfiles] prof_pii
        LEFT JOIN [dbo].[Org_Branches] br_pii ON br_pii.[Id] = prof_pii.[BranchId]
        CROSS APPLY [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'party.pii.view', prof_pii.[LegalEntityId], COALESCE(prof_pii.[BusinessUnitId], br_pii.[BusinessUnitId]), prof_pii.[BranchId]) rp
        WHERE prof_pii.[PartyId] = @PartyId AND prof_pii.[IsDeleted] = 0 AND rp.[HasPermission] = 1
    )
        SET @HasPiiAccess = 0;

    SELECT
        s.[PartyId],
        s.[Code],
        s.[Status],
        s.[RowVersion],
        s.[FirstName],
        s.[LastName],
        s.[FullName],
        s.[DateOfBirth],
        s.[Gender],
        s.[Nationality],
        s.[PrimaryPhone],
        s.[PrimaryEmail],
        s.[EducationLevelItemId],
        s.[EducationLevelName],
        s.[DegreeItemId],
        s.[DegreeName],
        s.[SchoolItemId],
        s.[SchoolName],
        s.[AdditionalCertificates],
        s.[EthnicityItemId],
        s.[EthnicityName],
        s.[MaritalStatusItemId],
        s.[MaritalStatusName],
        s.[LastContactDate],
        s.[EmergencyContact1Name],
        s.[EmergencyContact1Phone],
        s.[EmergencyContact2Name],
        s.[EmergencyContact2Phone],
        s.[Notes],
        s.[PermanentProvinceUnitId],
        s.[PermanentProvinceName],
        s.[PermanentWardUnitId],
        s.[PermanentWardName],
        s.[PermanentAddressDetail],
        s.[TemporaryProvinceUnitId],
        s.[TemporaryProvinceName],
        s.[TemporaryWardUnitId],
        s.[TemporaryWardName],
        s.[TemporaryAddressDetail],
        s.[LegalEntityId],
        s.[LegalEntityName],
        s.[BusinessUnitId],
        s.[BusinessUnitName],
        s.[BranchId],
        s.[BranchName],
        s.[CreatedAtUtc],
        s.[UpdatedAtUtc],
        s.[AvatarDocumentId],
        s.[StudyAbroadAspiration],
        s.[ExpectedDepartureMonth],
        s.[ProcessingStaffEmployeeId],
        s.[ProcessingStaffFullName],
        e_proc.[EmployeeCode] AS [ProcessingStaffCode],
        e_proc.[JobTitle] AS [ProcessingStaffJobTitle],
        s.[ProcessingStaffUserId],
        s.[EffectiveSalesOwnerEmployeeId] AS [SalesOwnerEmployeeId],
        s.[SalesOwnerFullName],
        s.[SalesOwnerEmployeeCode] AS [SalesOwnerCode],
        e_sales.[JobTitle] AS [SalesOwnerJobTitle],
        s.[SalesOwnerUserId],
        s.[InternalNotes],
        s.[GraduationYear],
        s.[HighSchoolGpaGrade10],
        s.[HighSchoolGpaGrade11],
        s.[HighSchoolGpaGrade12],
        ext.[EnrollmentDate],
        ext.[TrainingStatusItemId],
        ts.[Name] AS [TrainingStatusName],
        ext.[DossierMilestoneItemId],
        ms.[Name] AS [DossierMilestoneName],
        ext.[DossierMilestoneChangedAtUtc],
        ext.[HighSchoolAbsentDays],
        ext.[IntakeTermItemId],
        it_.[Name] AS [IntakeTermName],
        ext.[TargetSchoolItemId],
        sch_.[Name] AS [TargetSchoolName],
        ext.[VisaResult],
        ext.[VisaResultDate],
        ext.[DepartureDate],
        CASE WHEN @HasPiiAccess = 1 THEN pp3.[IdentificationNumber] ELSE N'***' END AS [PassportNumber],
        pp3.[ExpiryDate] AS [PassportExpiryDate]
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) s
    LEFT JOIN [dbo].[Hrm_Employees] e_proc ON e_proc.[Id] = s.[ProcessingStaffEmployeeId]
    LEFT JOIN [dbo].[Hrm_Employees] e_sales ON e_sales.[Id] = s.[EffectiveSalesOwnerEmployeeId]
    LEFT JOIN [dbo].[Std_StudentProfiles] ext ON ext.[PartyId] = s.[PartyId] AND ext.[IsDeleted] = 0
    LEFT JOIN [dbo].[System_MasterDataItems] ts ON ts.[Id] = ext.[TrainingStatusItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] ms ON ms.[Id] = ext.[DossierMilestoneItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] it_ ON it_.[Id] = ext.[IntakeTermItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] sch_ ON sch_.[Id] = ext.[TargetSchoolItemId]
    OUTER APPLY (
        SELECT TOP 1 pi3.[IdentificationNumber], pi3.[ExpiryDate]
        FROM [dbo].[Party_PartyIdentifications] pi3
        WHERE pi3.[PartyId] = s.[PartyId] AND UPPER(pi3.[IdentificationType]) IN (N'PASSPORT', N'HO_CHIEU', N'HOCHIEU')
        ORDER BY pi3.[CreatedAtUtc] DESC
    ) pp3
    WHERE @IsActiveUser = 1 AND s.[PartyId] = @PartyId
    OPTION (FORCE ORDER);

    SET @TotalCount = @@ROWCOUNT;
END;
GO

-- =========================================================================
-- 12. BE-SEC-3: sp_Student_Directory_GetQuickView360
--    Nguyên văn bản mới nhất; chỉ đổi biểu thức PII (đánh dấu fn_Security_HasRowScopePermission).
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetQuickView360]
    @PartyId UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL OR @PartyId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
        RETURN;

    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @HasPiiAccess BIT = 0;
    DECLARE @ReferenceDate DATE = CAST((SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time') AS DATE);

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[Code] = 'ADMINISTRATORS' AND ug.[IsActive] = 1
    )
    BEGIN
        SET @HasGlobalScope = 1;
        SET @HasPiiAccess = 1;
    END;

    IF @HasPiiAccess = 0 AND EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
        WHERE ugm.[UserId] = @CurrentUserId AND ug.[IsActive] = 1 AND p.[Code] = 'party.pii.view'
    )
        SET @HasPiiAccess = 1;

    -- Cache all scoped students to guarantee access check + duplicate scan
    SELECT *
    INTO #QuickScoped
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate)
    OPTION (FORCE ORDER);

    DECLARE @TargetProfileId UNIQUEIDENTIFIER;
    SELECT TOP 1 @TargetProfileId = [ProfileId] FROM #QuickScoped WHERE [PartyId] = @PartyId;

    IF @TargetProfileId IS NULL
    BEGIN
        DROP TABLE #QuickScoped;
        RETURN;
    END;

    -- [0083 BE-SEC-3] PII bỏ mask theo scope của TỪNG dòng (party.pii.view trong membership phủ dòng).
    IF @HasPiiAccess = 1 AND NOT EXISTS (
        SELECT 1
        FROM #QuickScoped q_pii
        CROSS APPLY [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'party.pii.view', q_pii.[LegalEntityId], q_pii.[EffectiveBusinessUnitId], q_pii.[BranchId]) rp
        WHERE q_pii.[ProfileId] = @TargetProfileId AND rp.[HasPermission] = 1
    )
        SET @HasPiiAccess = 0;

    -- 1. Main Profile Overview & Quality Metadata
    SELECT
        q.[PartyId],
        q.[Code],
        q.[Status],
        q.[RowVersion],
        q.[FirstName],
        q.[LastName],
        q.[FullName],
        q.[DateOfBirth],
        q.[Age],
        q.[Gender],
        q.[Nationality],
        q.[PrimaryPhone],
        q.[PrimaryEmail],
        q.[EducationLevelItemId],
        q.[EducationLevelName],
        q.[DegreeItemId],
        q.[DegreeName],
        q.[SchoolItemId],
        q.[SchoolName],
        q.[AdditionalCertificates],
        q.[EthnicityItemId],
        q.[EthnicityName],
        q.[MaritalStatusItemId],
        q.[MaritalStatusName],
        q.[LastContactDate],
        q.[EmergencyContact1Name],
        q.[EmergencyContact1Phone],
        q.[EmergencyContact2Name],
        q.[EmergencyContact2Phone],
        q.[Notes],
        q.[PermanentProvinceUnitId],
        q.[PermanentProvinceName],
        q.[PermanentWardUnitId],
        q.[PermanentWardName],
        q.[PermanentAddressDetail],
        q.[TemporaryProvinceUnitId],
        q.[TemporaryProvinceName],
        q.[TemporaryWardUnitId],
        q.[TemporaryWardName],
        q.[TemporaryAddressDetail],
        q.[LegalEntityId],
        q.[LegalEntityName],
        q.[EffectiveBusinessUnitId] AS [BusinessUnitId],
        q.[BusinessUnitName],
        q.[BranchId],
        q.[BranchName],
        q.[CreatedAtUtc],
        q.[UpdatedAtUtc],
        q.[CreatedByName],
        q.[UpdatedByName],
        q.[AvatarDocumentId],
        q.[StudyAbroadAspiration],
        q.[ExpectedDepartureMonth],
        q.[ProcessingStaffEmployeeId],
        q.[ProcessingStaffFullName],
        e_proc.[EmployeeCode] AS [ProcessingStaffCode],
        e_proc.[JobTitle] AS [ProcessingStaffJobTitle],
        q.[ProcessingStaffUserId],
        q.[EffectiveSalesOwnerEmployeeId] AS [SalesOwnerEmployeeId],
        q.[SalesOwnerFullName],
        q.[SalesOwnerEmployeeCode] AS [SalesOwnerCode],
        e_sales.[JobTitle] AS [SalesOwnerJobTitle],
        q.[SalesOwnerUserId],
        q.[InternalNotes],
        q.[GraduationYear],
        q.[HighSchoolGpaGrade10],
        q.[HighSchoolGpaGrade11],
        q.[HighSchoolGpaGrade12],
        -- 0058: các cột kế hoạch du học / trạng thái / visa / hộ chiếu (đồng bộ với sp_Student_Directory_GetByPartyId)
        ext.[EnrollmentDate],
        ext.[TrainingStatusItemId],
        ts.[Name] AS [TrainingStatusName],
        ext.[DossierMilestoneItemId],
        ms.[Name] AS [DossierMilestoneName],
        ext.[DossierMilestoneChangedAtUtc],
        ext.[HighSchoolAbsentDays],
        ext.[IntakeTermItemId],
        it_.[Name] AS [IntakeTermName],
        ext.[TargetSchoolItemId],
        sch_.[Name] AS [TargetSchoolName],
        ext.[VisaResult],
        ext.[VisaResultDate],
        ext.[DepartureDate],
        CASE WHEN @HasPiiAccess = 1 THEN pp3.[IdentificationNumber] ELSE N'***' END AS [PassportNumber],
        pp3.[ExpiryDate] AS [PassportExpiryDate],
        q.[CompletenessScore],
        q.[CompletenessLevel],
        q.[HasValidName],
        q.[HasPhone],
        q.[HasEmail],
        q.[HasValidDob],
        q.[HasGender],
        q.[HasPermanentAddress],
        q.[HasSalesOwner],
        q.[HasDataAnomaly],
        q.[AnomalyFutureOrBadDob],
        q.[AnomalyInvalidEmail],
        q.[AnomalyInvalidPhone]
    FROM #QuickScoped q
    LEFT JOIN [dbo].[Hrm_Employees] e_proc ON e_proc.[Id] = q.[ProcessingStaffEmployeeId]
    LEFT JOIN [dbo].[Hrm_Employees] e_sales ON e_sales.[Id] = q.[EffectiveSalesOwnerEmployeeId]
    LEFT JOIN [dbo].[Std_StudentProfiles] ext ON ext.[PartyId] = q.[PartyId] AND ext.[IsDeleted] = 0
    LEFT JOIN [dbo].[System_MasterDataItems] ts ON ts.[Id] = ext.[TrainingStatusItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] ms ON ms.[Id] = ext.[DossierMilestoneItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] it_ ON it_.[Id] = ext.[IntakeTermItemId]
    LEFT JOIN [dbo].[System_MasterDataItems] sch_ ON sch_.[Id] = ext.[TargetSchoolItemId]
    OUTER APPLY (
        SELECT TOP 1 pi3.[IdentificationNumber], pi3.[ExpiryDate]
        FROM [dbo].[Party_PartyIdentifications] pi3
        WHERE pi3.[PartyId] = q.[PartyId] AND UPPER(pi3.[IdentificationType]) IN (N'PASSPORT', N'HO_CHIEU', N'HOCHIEU')
        ORDER BY pi3.[CreatedAtUtc] DESC
    ) pp3
    WHERE q.[PartyId] = @PartyId;

    -- 2. Duplicate Matches (strictly within user's accessible scope)
    SELECT
        o.[PartyId],
        o.[Code],
        o.[FullName],
        o.[DateOfBirth],
        o.[PrimaryPhone],
        o.[PrimaryEmail],
        o.[LegalEntityName],
        o.[BranchName],
        CASE
            WHEN MAX(m.[SeverityOrder]) = 2 THEN N'Confirmed'
            ELSE N'Suspected'
        END AS [MatchSeverity],
        STRING_AGG(m.[Reason], N'; ') AS [MatchReason]
    FROM (
        SELECT pi2.[PartyId], 2 AS [SeverityOrder], N'Trùng số CCCD/Hộ chiếu' AS [Reason]
        FROM [dbo].[Party_PartyIdentifications] pi1
        JOIN [dbo].[Party_PartyIdentifications] pi2
          ON UPPER(LTRIM(RTRIM(pi1.[IdentificationNumber]))) = UPPER(LTRIM(RTRIM(pi2.[IdentificationNumber])))
         AND pi2.[PartyId] <> @PartyId
         AND NULLIF(LTRIM(RTRIM(pi1.[IdentificationNumber])), N'') IS NOT NULL
        WHERE pi1.[PartyId] = @PartyId
        UNION ALL
        SELECT o.[PartyId], 2 AS [SeverityOrder], N'Trùng Email chính' AS [Reason]
        FROM #QuickScoped t
        JOIN #QuickScoped o ON t.[PartyId] = @PartyId AND t.[EmailNorm] IS NOT NULL AND t.[EmailNorm] = o.[EmailNorm] AND o.[PartyId] <> @PartyId
        UNION ALL
        SELECT o.[PartyId],
            CASE WHEN t.[FullNameNorm] IS NOT NULL AND t.[FullNameNorm] = o.[FullNameNorm] THEN 2 ELSE 1 END AS [SeverityOrder],
            CASE WHEN t.[FullNameNorm] IS NOT NULL AND t.[FullNameNorm] = o.[FullNameNorm] THEN N'Trùng SĐT & Họ tên' ELSE N'Trùng số điện thoại' END AS [Reason]
        FROM #QuickScoped t
        JOIN #QuickScoped o ON t.[PartyId] = @PartyId AND t.[PhoneNorm] IS NOT NULL AND t.[PhoneNorm] = o.[PhoneNorm] AND o.[PartyId] <> @PartyId
        UNION ALL
        SELECT o.[PartyId], 1 AS [SeverityOrder], N'Trùng Họ tên & Ngày sinh' AS [Reason]
        FROM #QuickScoped t
        JOIN #QuickScoped o ON t.[PartyId] = @PartyId AND t.[FullNameNorm] IS NOT NULL AND t.[DateOfBirth] IS NOT NULL
                           AND t.[FullNameNorm] = o.[FullNameNorm] AND t.[DateOfBirth] = o.[DateOfBirth] AND o.[PartyId] <> @PartyId
    ) m
    JOIN #QuickScoped o ON o.[PartyId] = m.[PartyId]
    GROUP BY o.[PartyId], o.[Code], o.[FullName], o.[DateOfBirth], o.[PrimaryPhone], o.[PrimaryEmail], o.[LegalEntityName], o.[BranchName]
    ORDER BY MAX(m.[SeverityOrder]) DESC, o.[FullName];

    -- 3. Party 360 Roles
    SELECT
        pr.[Id],
        pr.[RoleType],
        pr.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        pr.[IsActive],
        pr.[CreatedAtUtc]
    FROM [dbo].[Party_PartyRoles] pr
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = pr.[LegalEntityId]
    WHERE pr.[PartyId] = @PartyId
    ORDER BY pr.[IsActive] DESC, pr.[CreatedAtUtc] DESC;

    -- 4. Party 360 Identifications (PII-masked unless @HasPiiAccess = 1)
    SELECT
        iden.[Id],
        iden.[IdentificationType],
        CASE
            WHEN @HasPiiAccess = 1 THEN iden.[IdentificationNumber]
            WHEN LEN(iden.[IdentificationNumber]) <= 4 THEN N'***'
            ELSE N'***' + RIGHT(iden.[IdentificationNumber], 4)
        END AS [IdentificationNumber],
        iden.[IssueDate],
        iden.[ExpiryDate],
        iden.[IssuingAuthority]
    FROM [dbo].[Party_PartyIdentifications] iden
    WHERE iden.[PartyId] = @PartyId
    ORDER BY iden.[CreatedAtUtc] DESC;

    -- 5. Party 360 Relationships
    SELECT
        rel.[Id],
        rel.[RelationshipType],
        rel.[RelatedPersonName],
        CASE
            WHEN @HasPiiAccess = 1 OR rel.[PhoneNumber] IS NULL THEN rel.[PhoneNumber]
            WHEN LEN(rel.[PhoneNumber]) <= 6 THEN N'***' + RIGHT(rel.[PhoneNumber], 3)
            ELSE LEFT(rel.[PhoneNumber], 3) + N'***' + RIGHT(rel.[PhoneNumber], 3)
        END AS [PhoneNumber],
        rel.[Occupation],
        rel.[IsEmergencyContact],
        rel.[IsLegalGuardian],
        rel.[IsFinancialSponsor],
        rel.[IsActive]
    FROM [dbo].[Party_PartyRelationships] rel
    WHERE (rel.[FromPartyId] = @PartyId OR rel.[ToPartyId] = @PartyId) AND rel.[IsActive] = 1
    ORDER BY rel.[CreatedAtUtc] DESC;

    -- 6. Related Admission Applications (Dữ liệu thật từ Adm_StudentApplications)
    SELECT
        app.[Id],
        app.[ApplicationCode],
        app.[TargetMarket],
        app.[IntakeTerm],
        app.[ProgramName],
        app.[Status],
        le.[Name] AS [LegalEntityName],
        app.[CreatedAtUtc]
    FROM [dbo].[Adm_StudentApplications] app
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = app.[LegalEntityId]
    WHERE app.[StudentPartyId] = @PartyId AND app.[IsDeleted] = 0
    ORDER BY app.[CreatedAtUtc] DESC;

    -- 7. Documents
    SELECT
        sd.[DocumentId],
        d.[Title],
        d.[OriginalFileName],
        d.[ContentType],
        d.[FileSizeBytes],
        d.[Sha256Checksum],
        sd.[DocumentCategory],
        sd.[LinkedByUserId],
        sd.[LinkedAtUtc]
    FROM [dbo].[Std_StudentDocuments] sd
    JOIN [dbo].[Doc_Documents] d ON d.[Id] = sd.[DocumentId] AND d.[IsDeleted] = 0
    WHERE sd.[PartyId] = @PartyId AND sd.[IsActive] = 1
    ORDER BY sd.[LinkedAtUtc] DESC;

    -- 8. Real Audit Timeline (không trả raw Values nếu thiếu @HasPiiAccess để tránh lộ PII qua lịch sử)
    SELECT TOP 30
        a.[Id],
        a.[Action],
        a.[EntityName],
        a.[UserName],
        a.[AffectedColumns],
        CASE WHEN @HasPiiAccess = 1 THEN a.[NewValues] ELSE NULL END AS [SummaryJson],
        a.[CreatedAtUtc]
    FROM [dbo].[Audit_SystemLogs] a
    WHERE (
        a.[EntityName] IN (N'Party', N'Person', N'StudentProfile', N'StudentDirectory', N'StudentDocumentLink')
        AND a.[EntityId] IN (CAST(@PartyId AS NVARCHAR(100)), CAST(@TargetProfileId AS NVARCHAR(100)))
    )
    OR (
        a.[EntityName] = N'StudentAddress'
        AND a.[EntityId] IN (SELECT CAST([Id] AS NVARCHAR(100)) FROM [dbo].[Std_StudentAddresses] WHERE [PartyId] = @PartyId)
    )
    ORDER BY a.[CreatedAtUtc] DESC;

    DROP TABLE #QuickScoped;
END;
GO

-- =========================================================================
-- 13. BE-SEC-3: sp_Party_Student_GetPagedList
--    Nguyên văn bản mới nhất; chỉ đổi biểu thức PII (đánh dấu fn_Security_HasRowScopePermission).
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Party_Student_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @Status NVARCHAR(30) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @SortBy NVARCHAR(50) = 'CreatedAtUtc',
    @SortOrder NVARCHAR(4) = 'DESC',
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    -- FAIL-CLOSED CHECK: Bắt buộc @CurrentUserId
    IF @CurrentUserId IS NULL
    BEGIN
        SET @TotalCount = 0;
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [Id],
            CAST(NULL AS NVARCHAR(50)) AS [Code],
            CAST(NULL AS NVARCHAR(50)) AS [PartyType],
            CAST(NULL AS NVARCHAR(30)) AS [Status],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId],
            CAST(NULL AS NVARCHAR(150)) AS [LegalEntityName],
            CAST(NULL AS NVARCHAR(150)) AS [FullName],
            CAST(NULL AS DATETIME2(7)) AS [DateOfBirth],
            CAST(NULL AS NVARCHAR(20)) AS [Gender],
            CAST(NULL AS NVARCHAR(50)) AS [Nationality],
            CAST(NULL AS NVARCHAR(50)) AS [PrimaryPhone],
            CAST(NULL AS NVARCHAR(150)) AS [PrimaryEmail],
            CAST(0 AS INT) AS [ApplicationCount],
            CAST(NULL AS DATETIME2(7)) AS [CreatedAtUtc],
            CAST(0 AS INT) AS [TotalCount];
        RETURN;
    END;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');

    -- Kiểm tra quyền Admin hoặc Scope
    DECLARE @IsAdmin BIT = 0;
    DECLARE @HasGlobalScope BIT = 0;
    DECLARE @HasPiiAccess BIT = 0;

    IF EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
        WHERE ugm.[UserId] = @CurrentUserId
          AND ug.[Code] = 'ADMINISTRATORS'
          AND ug.[IsActive] = 1
    )
    BEGIN
        SET @IsAdmin = 1;
        SET @HasGlobalScope = 1;
        SET @HasPiiAccess = 1;
    END;

    IF @HasGlobalScope = 0
    BEGIN
        IF EXISTS (
            SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
            JOIN [dbo].[Identity_UserGroups] ug ON ug.[Id] = ugm.[UserGroupId]
            JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ug.[Id]
            JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
            WHERE ugm.[UserId] = @CurrentUserId
              AND p.[Code] IN ('party.profile.view', 'admission.application.view')
              AND ug.[ScopeType] = 'Global'
        )
        BEGIN
            SET @HasGlobalScope = 1;
        END;

        IF EXISTS (
            SELECT 1 FROM [dbo].[Identity_UserGroupMembers] ugm
            JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ugm.[UserGroupId]
            JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
            WHERE ugm.[UserId] = @CurrentUserId
              AND p.[Code] = 'party.pii.view'
        )
        BEGIN
            SET @HasPiiAccess = 1;
        END;
    END;

    -- Bảng tạm lưu phạm vi pháp nhân được cấp phép
    DECLARE @AllowedLegalEntities TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @HasGlobalScope = 0
    BEGIN
        INSERT INTO @AllowedLegalEntities ([LegalEntityId])
        SELECT DISTINCT ugm.[ScopeLegalEntityId]
        FROM [dbo].[Identity_UserGroupMembers] ugm
        JOIN [dbo].[Identity_UserGroupPermissions] ugp ON ugp.[UserGroupId] = ugm.[UserGroupId]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = ugp.[PermissionId]
        WHERE ugm.[UserId] = @CurrentUserId
          AND p.[Code] IN ('party.profile.view', 'admission.application.view')
          AND ugm.[ScopeLegalEntityId] IS NOT NULL;

        -- Fail-closed: Nếu không có scope nào, trả về rỗng
        IF NOT EXISTS (SELECT 1 FROM @AllowedLegalEntities)
        BEGIN
            SET @TotalCount = 0;
            SELECT TOP 0
                CAST(NULL AS UNIQUEIDENTIFIER) AS [Id],
                CAST(NULL AS NVARCHAR(50)) AS [Code],
                CAST(NULL AS NVARCHAR(50)) AS [PartyType],
                CAST(NULL AS NVARCHAR(30)) AS [Status],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId],
                CAST(NULL AS NVARCHAR(150)) AS [LegalEntityName],
                CAST(NULL AS NVARCHAR(150)) AS [FullName],
                CAST(NULL AS DATETIME2(7)) AS [DateOfBirth],
                CAST(NULL AS NVARCHAR(20)) AS [Gender],
                CAST(NULL AS NVARCHAR(50)) AS [Nationality],
                CAST(NULL AS NVARCHAR(50)) AS [PrimaryPhone],
                CAST(NULL AS NVARCHAR(150)) AS [PrimaryEmail],
                CAST(0 AS INT) AS [ApplicationCount],
                CAST(NULL AS DATETIME2(7)) AS [CreatedAtUtc],
                CAST(0 AS INT) AS [TotalCount];
            RETURN;
        END;
    END;

    -- Truy vấn tổng số lượng
    SELECT @TotalCount = COUNT(DISTINCT p.[Id])
    FROM [dbo].[Party_Parties] p
    JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
    JOIN [dbo].[Party_PartyRoles] pr ON pr.[PartyId] = p.[Id] AND pr.[RoleType] = 'Student' AND pr.[IsActive] = 1
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = pr.[LegalEntityId]
    WHERE p.[IsDeleted] = 0
      AND (@Status IS NULL OR p.[Status] = @Status)
      AND (@LegalEntityId IS NULL OR pr.[LegalEntityId] = @LegalEntityId)
      AND (
          @HasGlobalScope = 1 
          OR pr.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @AllowedLegalEntities)
      )
      AND (
          @SearchTerm IS NULL
          OR p.[Code] LIKE '%' + @SearchTerm + '%'
          OR per.[FirstName] LIKE '%' + @SearchTerm + '%'
          OR per.[LastName] LIKE '%' + @SearchTerm + '%'
          OR (per.[LastName] + ' ' + per.[FirstName]) LIKE '%' + @SearchTerm + '%'
      );

    -- Truy vấn dữ liệu phân trang kèm PII Masking
    ;WITH StudentData AS (
        SELECT 
            p.[Id],
            p.[Code],
            p.[PartyType],
            p.[Status],
            pr.[LegalEntityId],
            le.[Name] AS [LegalEntityName],
            (per.[LastName] + ' ' + per.[FirstName]) AS [FullName],
            per.[DateOfBirth],
            per.[Gender],
            per.[Nationality],
            (
                SELECT TOP 1 cm.[Value]
                FROM [dbo].[Party_PartyContactMethods] cm
                WHERE cm.[PartyId] = p.[Id] AND cm.[ContactType] = 'Phone' AND cm.[IsPrimary] = 1
            ) AS [RawPhone],
            (
                SELECT TOP 1 cm.[Value]
                FROM [dbo].[Party_PartyContactMethods] cm
                WHERE cm.[PartyId] = p.[Id] AND cm.[ContactType] = 'Email' AND cm.[IsPrimary] = 1
            ) AS [RawEmail],
            (
                SELECT COUNT(1)
                FROM [dbo].[Adm_StudentApplications] a
                WHERE a.[StudentPartyId] = p.[Id] AND a.[IsDeleted] = 0
            ) AS [ApplicationCount],
            p.[CreatedAtUtc]
        FROM [dbo].[Party_Parties] p
        JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
        JOIN [dbo].[Party_PartyRoles] pr ON pr.[PartyId] = p.[Id] AND pr.[RoleType] = 'Student' AND pr.[IsActive] = 1
        LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = pr.[LegalEntityId]
        WHERE p.[IsDeleted] = 0
          AND (@Status IS NULL OR p.[Status] = @Status)
          AND (@LegalEntityId IS NULL OR pr.[LegalEntityId] = @LegalEntityId)
          AND (
              @HasGlobalScope = 1 
              OR pr.[LegalEntityId] IN (SELECT [LegalEntityId] FROM @AllowedLegalEntities)
          )
          AND (
              @SearchTerm IS NULL
              OR p.[Code] LIKE '%' + @SearchTerm + '%'
              OR per.[FirstName] LIKE '%' + @SearchTerm + '%'
              OR per.[LastName] LIKE '%' + @SearchTerm + '%'
              OR (per.[LastName] + ' ' + per.[FirstName]) LIKE '%' + @SearchTerm + '%'
          )
    )
    SELECT 
        sd.[Id],
        sd.[Code],
        sd.[PartyType],
        sd.[Status],
        sd.[LegalEntityId],
        sd.[LegalEntityName],
        sd.[FullName],
        sd.[DateOfBirth],
        sd.[Gender],
        sd.[Nationality],
        CASE 
            WHEN (@HasPiiAccess = 1 AND EXISTS (SELECT 1 FROM [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'party.pii.view', sd.[LegalEntityId], NULL, NULL) rp WHERE rp.[HasPermission] = 1)) OR sd.[RawPhone] IS NULL THEN sd.[RawPhone]
            WHEN LEN(sd.[RawPhone]) <= 6 THEN '***' + RIGHT(sd.[RawPhone], 3)
            ELSE LEFT(sd.[RawPhone], 3) + '***' + RIGHT(sd.[RawPhone], 3)
        END AS [PrimaryPhone],
        CASE 
            WHEN (@HasPiiAccess = 1 AND EXISTS (SELECT 1 FROM [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'party.pii.view', sd.[LegalEntityId], NULL, NULL) rp WHERE rp.[HasPermission] = 1)) OR sd.[RawEmail] IS NULL THEN sd.[RawEmail]
            ELSE LEFT(sd.[RawEmail], 2) + '***@' + SUBSTRING(sd.[RawEmail], CHARINDEX('@', sd.[RawEmail]) + 1, 100)
        END AS [PrimaryEmail],
        sd.[ApplicationCount],
        sd.[CreatedAtUtc],
        @TotalCount AS [TotalCount]
    FROM StudentData sd
    ORDER BY 
        CASE WHEN @SortBy = 'Code' AND @SortOrder = 'ASC' THEN sd.[Code] END ASC,
        CASE WHEN @SortBy = 'Code' AND @SortOrder = 'DESC' THEN sd.[Code] END DESC,
        CASE WHEN @SortBy = 'FullName' AND @SortOrder = 'ASC' THEN sd.[FullName] END ASC,
        CASE WHEN @SortBy = 'FullName' AND @SortOrder = 'DESC' THEN sd.[FullName] END DESC,
        CASE WHEN @SortBy = 'CreatedAtUtc' AND @SortOrder = 'ASC' THEN sd.[CreatedAtUtc] END ASC,
        CASE WHEN @SortBy = 'CreatedAtUtc' AND @SortOrder = 'DESC' THEN sd.[CreatedAtUtc] END DESC,
        sd.[CreatedAtUtc] DESC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;
END;
GO
