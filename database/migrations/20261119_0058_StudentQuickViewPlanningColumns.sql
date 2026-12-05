-- =========================================================================
-- MIGRATION: 20261119_0058_StudentQuickViewPlanningColumns.sql
-- Module: Student Directory — Xem nhanh hồ sơ 360°
-- Mô tả (QA 19/11/2026 — BUG-STU-01):
--   Ngăn "Xem nhanh 360°" hiển thị "Chưa cập nhật" cho Ngày nhập học, Trạng thái học viên, Mốc hồ sơ,
--   Kỳ nhập học, Trường du học, Kết quả visa, Ngày bay, Hộ chiếu... dù CSDL có dữ liệu, vì SP
--   sp_Student_Directory_GetQuickView360 không trả các cột này (sp_..._GetByPartyId đã trả từ 0039–0041).
--   Sửa: bổ sung đúng các cột + JOIN giống sp_Student_Directory_GetByPartyId (hộ chiếu che "***" khi
--   không có quyền PII). Định nghĩa SP lấy nguyên từ CSDL hiện hành (sau 0056); không đổi logic quyền,
--   phạm vi dữ liệu hay các result set khác.
--   Kèm sửa hàng map C# StudentDirectoryDetailRow (thiếu thuộc tính nên cột bị rơi cả ở API chi tiết).
-- =========================================================================
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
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
