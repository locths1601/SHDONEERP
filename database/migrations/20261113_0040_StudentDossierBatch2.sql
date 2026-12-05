-- =========================================================================
-- MIGRATION: 20261113_0040_StudentDossierBatch2.sql
-- Module: Student Directory — Đợt 2 khắc phục khoảng trống (GAP_REVIEW_STUDENT_LIST.md)
--   G03 Phễu KPI theo mốc / trạng thái (Excel › sheet Dashboard)
--   G04 Kết quả Visa + ngày bay thực tế (Excel › DS học viên AF, AG)
--   G05 Deadline: lọc "đến hạn trong 7 ngày", sắp xếp theo hạn gần nhất
--   G09 Lọc theo kỳ nhập học, trường mục tiêu, kết quả visa
--   G12 Số buổi nghỉ cấp 3 (cảnh báo > 5 buổi — US-KR-01)
--   G13 SĐT thành viên gia đình (SĐT bố/mẹ)
--   G14 Số hộ chiếu + ngày hết hạn (Party_PartyIdentifications type Passport)
--   G15 Kỳ nhập học (STUDENT_INTAKE_TERM) tách khỏi Kỳ bay
--   G16 Trường Hàn Quốc mục tiêu/đã chốt (STUDENT_TARGET_SCHOOL)
--   G22 Cảnh báo giấy tờ sắp hết hiệu lực (checklist ≤ 30 ngày, hộ chiếu ≤ 180 ngày)
-- Giả định PO-017 (mặc định an toàn, chờ PO xác nhận):
--   - Kỳ nhập học & trường Hàn Quốc là danh mục Dữ liệu nguồn do Phòng Hồ sơ/Đối ngoại quản trị.
--   - Seed kỳ nhập học theo Excel (12/2026 … 12/2027); danh mục trường để trống cho quản trị viên nhập.
--   - Kết quả visa: Chờ kết quả / Có visa / Bị từ chối / Bổ sung hồ sơ.
-- Safety: Idempotent, ZERO NOLOCK, fail-closed với @CurrentUserId NULL hoặc User Inactive.
-- =========================================================================

PRINT '--- Migration 20261113_0040: Student Dossier Batch 2 ---';
GO

-- =========================================================================
-- PHẦN 1: CỘT MỚI
-- =========================================================================
IF COL_LENGTH('dbo.Std_StudentProfiles', 'HighSchoolAbsentDays') IS NULL
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [HighSchoolAbsentDays] INT NULL;
GO
IF COL_LENGTH('dbo.Std_StudentProfiles', 'IntakeTermItemId') IS NULL
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [IntakeTermItemId] UNIQUEIDENTIFIER NULL;
GO
IF COL_LENGTH('dbo.Std_StudentProfiles', 'TargetSchoolItemId') IS NULL
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [TargetSchoolItemId] UNIQUEIDENTIFIER NULL;
GO
IF COL_LENGTH('dbo.Std_StudentProfiles', 'VisaResult') IS NULL
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [VisaResult] NVARCHAR(20) NULL;
GO
IF COL_LENGTH('dbo.Std_StudentProfiles', 'VisaResultDate') IS NULL
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [VisaResultDate] DATE NULL;
GO
IF COL_LENGTH('dbo.Std_StudentProfiles', 'DepartureDate') IS NULL
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD [DepartureDate] DATE NULL;
GO
IF COL_LENGTH('dbo.Std_StudentFamilyMembers', 'PhoneNumber') IS NULL
    ALTER TABLE [dbo].[Std_StudentFamilyMembers] ADD [PhoneNumber] NVARCHAR(50) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Std_StudentProfiles_AbsentDays')
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD CONSTRAINT [CK_Std_StudentProfiles_AbsentDays]
        CHECK ([HighSchoolAbsentDays] IS NULL OR ([HighSchoolAbsentDays] >= 0 AND [HighSchoolAbsentDays] <= 500));
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Std_StudentProfiles_VisaResult')
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD CONSTRAINT [CK_Std_StudentProfiles_VisaResult]
        CHECK ([VisaResult] IS NULL OR [VisaResult] IN (N'Pending', N'Granted', N'Refused', N'Supplement'));
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Std_StudentProfiles_IntakeTerm')
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD CONSTRAINT [FK_Std_StudentProfiles_IntakeTerm]
        FOREIGN KEY ([IntakeTermItemId]) REFERENCES [dbo].[System_MasterDataItems] ([Id]);
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Std_StudentProfiles_TargetSchool')
    ALTER TABLE [dbo].[Std_StudentProfiles] ADD CONSTRAINT [FK_Std_StudentProfiles_TargetSchool]
        FOREIGN KEY ([TargetSchoolItemId]) REFERENCES [dbo].[System_MasterDataItems] ([Id]);
GO

-- =========================================================================
-- PHẦN 2: DANH MỤC KỲ NHẬP HỌC & TRƯỜNG HÀN QUỐC
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'STUDENT_INTAKE_TERM')
    INSERT INTO [dbo].[System_MasterDataCatalogs] ([Id], [Code], [Name], [Description], [IsSystem], [CreatedAtUtc], [OwnerModule], [ScopePolicy], [IsActive])
    VALUES (NEWID(), 'STUDENT_INTAKE_TERM', N'Kỳ nhập học',
            N'Kỳ nhập học tại trường nước ngoài (tháng 3/6/9/12). Nguồn: QUẢN LÝ HỒ SƠ DU HỌC HÀN.xlsx › Danh mục',
            0, SYSUTCDATETIME(), 'STUDENT', 'GLOBAL', 1);
GO
IF NOT EXISTS (SELECT 1 FROM [dbo].[System_MasterDataCatalogs] WHERE [Code] = 'STUDENT_TARGET_SCHOOL')
    INSERT INTO [dbo].[System_MasterDataCatalogs] ([Id], [Code], [Name], [Description], [IsSystem], [CreatedAtUtc], [OwnerModule], [ScopePolicy], [IsActive])
    VALUES (NEWID(), 'STUDENT_TARGET_SCHOOL', N'Trường du học (nước ngoài)',
            N'Danh sách trường đại học/học viện tại nước ngoài để học viên nộp hồ sơ. Phòng Đối ngoại cập nhật.',
            0, SYSUTCDATETIME(), 'STUDENT', 'GLOBAL', 1);
GO

DECLARE @Terms TABLE ([Code] NVARCHAR(50), [Name] NVARCHAR(200), [DisplayOrder] INT);
INSERT INTO @Terms VALUES
    ('2026-12', N'12/2026', 1),
    ('2027-03', N'03/2027', 2),
    ('2027-06', N'06/2027', 3),
    ('2027-09', N'09/2027', 4),
    ('2027-12', N'12/2027', 5);

INSERT INTO [dbo].[System_MasterDataItems] ([Id], [CatalogId], [Code], [Name], [DisplayOrder], [IsActive], [CreatedAtUtc])
SELECT NEWID(), c.[Id], t.[Code], t.[Name], t.[DisplayOrder], 1, SYSUTCDATETIME()
FROM @Terms t
JOIN [dbo].[System_MasterDataCatalogs] c ON c.[Code] = 'STUDENT_INTAKE_TERM'
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[System_MasterDataItems] x WHERE x.[CatalogId] = c.[Id] AND x.[Code] = t.[Code]);
GO

-- =========================================================================
-- PHẦN 3: SP SĐT THÀNH VIÊN GIA ĐÌNH
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetFamilyMembers]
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
            CAST(NULL AS NVARCHAR(200)) AS [FullName],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [RelationshipItemId],
            CAST(NULL AS NVARCHAR(200)) AS [RelationshipName],
            CAST(NULL AS DATE) AS [DateOfBirth],
            CAST(NULL AS NVARCHAR(200)) AS [Occupation],
            CAST(NULL AS NVARCHAR(50)) AS [PhoneNumber],
            CAST(NULL AS NVARCHAR(500)) AS [Notes];
        RETURN;
    END;

    SELECT
        fm.[Id],
        fm.[PartyId],
        fm.[FullName],
        fm.[RelationshipItemId],
        mdi.[Name] AS [RelationshipName],
        fm.[DateOfBirth],
        fm.[Occupation],
        fm.[PhoneNumber],
        fm.[Notes]
    FROM [dbo].[Std_StudentFamilyMembers] fm
    JOIN [dbo].[Std_StudentProfiles] prof ON prof.[PartyId] = fm.[PartyId]
    LEFT JOIN [dbo].[System_MasterDataItems] mdi ON mdi.[Id] = fm.[RelationshipItemId]
    WHERE fm.[PartyId] = @PartyId
      AND fm.[IsDeleted] = 0
      AND prof.[IsDeleted] = 0
    ORDER BY mdi.[DisplayOrder] ASC, fm.[CreatedAtUtc] ASC;
END;
GO

CREATE OR ALTER FUNCTION [dbo].[fn_Student_Checklist_Progress]
(
    @ReferenceDate DATE
)
RETURNS TABLE
AS
RETURN
(
    WITH ItemFlags AS (
        SELECT
            i.[StudentChecklistId],
            i.[DocumentName],
            i.[DueDate],
            i.[StageOrder],
            i.[StageName],
            i.[StageStartDate],
            i.[Status],
            CASE WHEN i.[ValidityDays] IS NOT NULL AND i.[IssuedDate] IS NOT NULL
                 THEN DATEADD(DAY, i.[ValidityDays], i.[IssuedDate]) END AS [ExpiryDate],
            CAST(CASE
                WHEN i.[Status] = N'NotApplicable' THEN 0
                WHEN i.[RequirementLevel] IN (N'Required', N'Conditional') THEN 1
                ELSE 0
            END AS INT) AS [IsCounted],
            CAST(CASE
                WHEN i.[Status] = N'Passed'
                     AND (i.[ValidityDays] IS NULL OR i.[IssuedDate] IS NULL OR DATEADD(DAY, i.[ValidityDays], i.[IssuedDate]) >= @ReferenceDate)
                THEN 1 ELSE 0
            END AS INT) AS [IsPassedValid]
        FROM [dbo].[Std_StudentChecklistItems] i
    )
    SELECT
        sc.[PartyId],
        sc.[Id] AS [StudentChecklistId],
        sc.[TemplateName],
        sc.[TemplateVersionNo],
        sc.[EnrollmentDate],
        agg.[CountedItems],
        agg.[PassedItems],
        agg.[DueItems],
        agg.[OverdueItems],
        agg.[NeedsSupplementItems],
        agg.[SubmittedItems],
        agg.[ExpiringItems],
        ex.[NextExpiryDate],
        CAST(CASE WHEN agg.[CountedItems] = 0 THEN 100
                  ELSE ROUND(100.0 * agg.[PassedItems] / agg.[CountedItems], 0) END AS INT) AS [ProgressPercent],
        cs.[CurrentStageName],
        cs.[CurrentStageOrder],
        nd.[NextDueDate],
        CASE
            WHEN agg.[CountedItems] > 0 AND agg.[PassedItems] = agg.[CountedItems] THEN N'Completed'
            WHEN agg.[OverdueItems] > 0 THEN N'Overdue'
            WHEN agg.[NeedsSupplementItems] > 0 THEN N'NeedsSupplement'
            ELSE N'OnTrack'
        END AS [ProgressLevel],
        ov.[OverdueItemsCsv]
    FROM [dbo].[Std_StudentChecklists] sc
    CROSS APPLY (
        SELECT
            ISNULL(SUM(f.[IsCounted]), 0) AS [CountedItems],
            ISNULL(SUM(CASE WHEN f.[IsCounted] = 1 AND f.[IsPassedValid] = 1 THEN 1 ELSE 0 END), 0) AS [PassedItems],
            ISNULL(SUM(CASE WHEN f.[IsCounted] = 1 AND f.[DueDate] <= @ReferenceDate THEN 1 ELSE 0 END), 0) AS [DueItems],
            ISNULL(SUM(CASE WHEN f.[IsCounted] = 1 AND f.[IsPassedValid] = 0 AND f.[DueDate] < @ReferenceDate THEN 1 ELSE 0 END), 0) AS [OverdueItems],
            ISNULL(SUM(CASE WHEN f.[IsCounted] = 1 AND f.[Status] = N'NeedsSupplement' THEN 1 ELSE 0 END), 0) AS [NeedsSupplementItems],
            ISNULL(SUM(CASE WHEN f.[IsCounted] = 1 AND f.[Status] = N'Submitted' THEN 1 ELSE 0 END), 0) AS [SubmittedItems],
            ISNULL(SUM(CASE WHEN f.[IsCounted] = 1 AND f.[Status] = N'Passed'
                             AND f.[ExpiryDate] BETWEEN @ReferenceDate AND DATEADD(DAY, 30, @ReferenceDate) THEN 1 ELSE 0 END), 0) AS [ExpiringItems]
        FROM ItemFlags f
        WHERE f.[StudentChecklistId] = sc.[Id]
    ) agg
    OUTER APPLY (
        SELECT TOP 1 f.[StageName] AS [CurrentStageName], f.[StageOrder] AS [CurrentStageOrder]
        FROM ItemFlags f
        WHERE f.[StudentChecklistId] = sc.[Id]
        ORDER BY CASE WHEN f.[StageStartDate] <= @ReferenceDate THEN 0 ELSE 1 END,
                 CASE WHEN f.[StageStartDate] <= @ReferenceDate THEN f.[StageOrder] END DESC,
                 f.[StageOrder] ASC
    ) cs
    OUTER APPLY (
        SELECT MIN(f.[ExpiryDate]) AS [NextExpiryDate]
        FROM ItemFlags f
        WHERE f.[StudentChecklistId] = sc.[Id] AND f.[IsCounted] = 1 AND f.[Status] = N'Passed' AND f.[ExpiryDate] >= @ReferenceDate
    ) ex
    OUTER APPLY (
        SELECT MIN(f.[DueDate]) AS [NextDueDate]
        FROM ItemFlags f
        WHERE f.[StudentChecklistId] = sc.[Id] AND f.[IsCounted] = 1 AND f.[IsPassedValid] = 0
    ) nd
    OUTER APPLY (
        SELECT STRING_AGG(CAST(x.[DocumentName] AS NVARCHAR(MAX)), N', ') WITHIN GROUP (ORDER BY x.[DueDate], x.[DocumentName]) AS [OverdueItemsCsv]
        FROM (
            SELECT DISTINCT f.[DocumentName], f.[DueDate]
            FROM ItemFlags f
            WHERE f.[StudentChecklistId] = sc.[Id] AND f.[IsCounted] = 1 AND f.[IsPassedValid] = 0 AND f.[DueDate] < @ReferenceDate
        ) x
    ) ov
    WHERE sc.[Status] = N'Active'
);
GO

-- =========================================================================
-- PHẦN 4: PHỄU KPI HỒ SƠ (Excel › Dashboard) — Data Scope như danh bạ
--   Result 1: tổng hợp (tổng, quá hạn, đến hạn 7 ngày, sắp hết hiệu lực, chưa áp checklist,
--             chưa có cán bộ xử lý, có visa, đã xuất cảnh)
--   Result 2: số học viên theo từng mốc (kể cả "Chưa bắt đầu")
--   Result 3: số học viên theo trạng thái học viên
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetDossierFunnel]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BusinessUnitId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL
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
        s.[PartyId],
        ext.[TrainingStatusItemId],
        ext.[DossierMilestoneItemId],
        ext.[ProcessingStaffEmployeeId],
        ext.[VisaResult],
        ext.[DepartureDate],
        cp.[ProgressLevel],
        cp.[NextDueDate],
        cp.[ExpiringItems],
        cp.[PartyId] AS [ChecklistPartyId],
        pp.[ExpiryDate] AS [PassportExpiryDate]
    INTO #Funnel
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, 0, @ReferenceDate) s
    JOIN [dbo].[Std_StudentProfiles] ext ON ext.[PartyId] = s.[PartyId] AND ext.[IsDeleted] = 0
    LEFT JOIN [dbo].[fn_Student_Checklist_Progress](@ReferenceDate) cp ON cp.[PartyId] = s.[PartyId]
    OUTER APPLY (
        SELECT TOP 1 pi.[ExpiryDate]
        FROM [dbo].[Party_PartyIdentifications] pi
        WHERE pi.[PartyId] = s.[PartyId] AND UPPER(pi.[IdentificationType]) IN (N'PASSPORT', N'HO_CHIEU', N'HOCHIEU')
        ORDER BY pi.[CreatedAtUtc] DESC
    ) pp
    WHERE @CurrentUserId IS NOT NULL
      AND (@LegalEntityId IS NULL OR s.[LegalEntityId] = @LegalEntityId)
      AND (@BusinessUnitId IS NULL OR s.[EffectiveBusinessUnitId] = @BusinessUnitId)
      AND (@BranchId IS NULL OR s.[BranchId] = @BranchId);

    SELECT
        COUNT(1) AS [TotalStudents],
        ISNULL(SUM(CASE WHEN [ProgressLevel] = N'Overdue' THEN 1 ELSE 0 END), 0) AS [OverdueCount],
        ISNULL(SUM(CASE WHEN [NextDueDate] BETWEEN @ReferenceDate AND DATEADD(DAY, 7, @ReferenceDate) THEN 1 ELSE 0 END), 0) AS [DueSoonCount],
        ISNULL(SUM(CASE WHEN ISNULL([ExpiringItems], 0) > 0
                          OR [PassportExpiryDate] BETWEEN @ReferenceDate AND DATEADD(DAY, 180, @ReferenceDate) THEN 1 ELSE 0 END), 0) AS [ExpiringSoonCount],
        ISNULL(SUM(CASE WHEN [ChecklistPartyId] IS NULL THEN 1 ELSE 0 END), 0) AS [NoChecklistCount],
        ISNULL(SUM(CASE WHEN [ProcessingStaffEmployeeId] IS NULL THEN 1 ELSE 0 END), 0) AS [NoProcessingStaffCount],
        ISNULL(SUM(CASE WHEN [VisaResult] = N'Granted' THEN 1 ELSE 0 END), 0) AS [VisaGrantedCount],
        ISNULL(SUM(CASE WHEN [DepartureDate] IS NOT NULL AND [DepartureDate] <= @ReferenceDate THEN 1 ELSE 0 END), 0) AS [DepartedCount],
        @ReferenceDate AS [ReferenceDate]
    FROM #Funnel;

    SELECT
        i.[Id] AS [ItemId], i.[Code], i.[Name], i.[DisplayOrder],
        (SELECT COUNT(1) FROM #Funnel f WHERE f.[DossierMilestoneItemId] = i.[Id]) AS [StudentCount]
    FROM [dbo].[System_MasterDataItems] i
    JOIN [dbo].[System_MasterDataCatalogs] c ON c.[Id] = i.[CatalogId] AND c.[Code] = 'STUDENT_DOSSIER_MILESTONE'
    WHERE i.[IsActive] = 1
    UNION ALL
    SELECT CAST(NULL AS UNIQUEIDENTIFIER), N'NOT_STARTED', N'Chưa bắt đầu', 0,
           (SELECT COUNT(1) FROM #Funnel f WHERE f.[DossierMilestoneItemId] IS NULL)
    ORDER BY [DisplayOrder];

    SELECT
        i.[Id] AS [ItemId], i.[Code], i.[Name], i.[DisplayOrder],
        (SELECT COUNT(1) FROM #Funnel f WHERE f.[TrainingStatusItemId] = i.[Id]) AS [StudentCount]
    FROM [dbo].[System_MasterDataItems] i
    JOIN [dbo].[System_MasterDataCatalogs] c ON c.[Id] = i.[CatalogId] AND c.[Code] = 'STUDENT_TRAINING_STATUS'
    WHERE i.[IsActive] = 1
    UNION ALL
    SELECT CAST(NULL AS UNIQUEIDENTIFIER), N'NOT_SET', N'Chưa cập nhật', 0,
           (SELECT COUNT(1) FROM #Funnel f WHERE f.[TrainingStatusItemId] IS NULL)
    ORDER BY [DisplayOrder];

    DROP TABLE #Funnel;
END;
GO

-- =========================================================================
-- PHẦN 5: CẬP NHẬT HÀM TIẾN ĐỘ & SP DANH BẠ (kế thừa bản 0038/0039)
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
    WHERE @IsActiveUser = 1 AND s.[PartyId] = @PartyId;

    SET @TotalCount = @@ROWCOUNT;
END;
GO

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
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) s;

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
          OR (@HasPiiAccess = 1 AND (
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
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) s;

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
            WHEN @HasPiiAccess = 1 OR s.[RawIdNumber] IS NULL THEN s.[RawIdNumber]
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
            CASE WHEN @HasPiiAccess = 1 THEN pi.[IdentificationNumber] ELSE N'***' END AS [IdentificationNumber],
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
              OR (@HasPiiAccess = 1 AND (s.[RawPhone] LIKE N'%' + @SearchTerm + N'%' OR s.[RawEmail] LIKE N'%' + @SearchTerm + N'%'))
          )
      ))
    ORDER BY s.[FullName] ASC;

    DROP TABLE #ExportScoped;
END;
GO

PRINT '--- Migration 20261113_0040 completed ---';
GO
