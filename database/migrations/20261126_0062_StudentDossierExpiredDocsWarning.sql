-- =========================================================================
-- MIGRATION: 20261126_0062_StudentDossierExpiredDocsWarning.sql
-- Module: Student Directory — tách cảnh báo "Giấy tờ hết hiệu lực" khỏi "Quá hạn"
-- Mô tả (quyết định PO 26/11/2026):
--   Trước đây giấy tờ ĐÃ ĐẠT nhưng hết hiệu lực (ngày cấp + ValidityDays < hôm nay) bị tính là
--   "quá hạn nộp" và số ngày trễ tính từ hạn nộp ban đầu — kể cả khi học viên đã có visa/đã bay.
--   Nay:
--     - Quá hạn / Sắp đến hạn / Hạn gần nhất / danh sách mục quá hạn: chỉ hạng mục CHƯA ĐẠT.
--     - fn_Student_Checklist_Progress thêm [ExpiredItems] = số giấy tờ đã đạt nhưng hết hiệu lực.
--       Tiến độ % và mức "Hoàn thành" vẫn chỉ tính giấy tờ còn hiệu lực (không đổi).
--     - Cảnh báo "Hết hiệu lực" chỉ áp dụng khi học viên CÒN cần giấy tờ: chưa có visa (Granted)
--       và chưa xuất cảnh. Danh sách trả thêm [DossierExpiredItems] (0 nếu đã có visa/đã bay),
--       bộ lọc mới @DataQualityFilter = 'DossierDocsExpired', phễu thêm [ExpiredDocsCount].
--   Định nghĩa lấy từ CSDL hiện hành (giữ OPTION (FORCE ORDER) của 0056 và sửa của 0061).
-- =========================================================================
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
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
            END AS INT) AS [IsPassedValid],
            -- Đã đạt (đã nộp & được duyệt) — dùng cho hạn NỘP: giấy tờ đã đạt không còn "quá hạn nộp".
            CAST(CASE WHEN i.[Status] = N'Passed' THEN 1 ELSE 0 END AS INT) AS [IsPassed],
            -- Đã đạt nhưng hết hiệu lực (ngày cấp + số ngày hiệu lực < hôm nay) — cảnh báo riêng "Hết hiệu lực".
            CAST(CASE
                WHEN i.[Status] = N'Passed' AND i.[ValidityDays] IS NOT NULL AND i.[IssuedDate] IS NOT NULL
                     AND DATEADD(DAY, i.[ValidityDays], i.[IssuedDate]) < @ReferenceDate
                THEN 1 ELSE 0
            END AS INT) AS [IsExpired]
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
        agg.[DueSoonItems],
        agg.[ExpiredItems],
        agg.[NeedsSupplementItems],
        agg.[SubmittedItems],
        agg.[ExpiringItems],
        ex.[NextExpiryDate],
        CAST(CASE WHEN agg.[CountedItems] = 0 THEN 100
                  ELSE ROUND(100.0 * agg.[PassedItems] / agg.[CountedItems], 0) END AS INT) AS [ProgressPercent],
        cs.[CurrentStageName],
        cs.[CurrentStageOrder],
        nd.[NextDueDate],
        nu.[NextUpcomingDueDate],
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
            ISNULL(SUM(CASE WHEN f.[IsCounted] = 1 AND f.[IsPassed] = 0 AND f.[DueDate] < @ReferenceDate THEN 1 ELSE 0 END), 0) AS [OverdueItems],
            -- Hạng mục chưa đạt có hạn trong 7 ngày tới (kể cả hôm nay) — độc lập với các mục đã quá hạn.
            ISNULL(SUM(CASE WHEN f.[IsCounted] = 1 AND f.[IsPassed] = 0
                             AND f.[DueDate] BETWEEN @ReferenceDate AND DATEADD(DAY, 7, @ReferenceDate) THEN 1 ELSE 0 END), 0) AS [DueSoonItems],
            ISNULL(SUM(CASE WHEN f.[IsCounted] = 1 AND f.[IsExpired] = 1 THEN 1 ELSE 0 END), 0) AS [ExpiredItems],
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
        WHERE f.[StudentChecklistId] = sc.[Id] AND f.[IsCounted] = 1 AND f.[IsPassed] = 0
    ) nd
    OUTER APPLY (
        -- Hạn gần nhất CHƯA tới (bỏ qua mục đã quá hạn) — dùng cho nhắc "sắp đến hạn".
        SELECT MIN(f.[DueDate]) AS [NextUpcomingDueDate]
        FROM ItemFlags f
        WHERE f.[StudentChecklistId] = sc.[Id] AND f.[IsCounted] = 1 AND f.[IsPassed] = 0 AND f.[DueDate] >= @ReferenceDate
    ) nu
    OUTER APPLY (
        SELECT STRING_AGG(CAST(x.[DocumentName] AS NVARCHAR(MAX)), N', ') WITHIN GROUP (ORDER BY x.[DueDate], x.[DocumentName]) AS [OverdueItemsCsv]
        FROM (
            SELECT DISTINCT f.[DocumentName], f.[DueDate]
            FROM ItemFlags f
            WHERE f.[StudentChecklistId] = sc.[Id] AND f.[IsCounted] = 1 AND f.[IsPassed] = 0 AND f.[DueDate] < @ReferenceDate
        ) x
    ) ov
    WHERE sc.[Status] = N'Active'
);
GO


-- sp_Student_Directory_GetPagedList: 1 câu lệnh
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


-- sp_Student_Directory_GetDossierFunnel: 1 câu lệnh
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
        cp.[DueSoonItems],
        cp.[ExpiredItems],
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
      AND (@BranchId IS NULL OR s.[BranchId] = @BranchId)
    OPTION (FORCE ORDER);

    SELECT
        COUNT(1) AS [TotalStudents],
        ISNULL(SUM(CASE WHEN [ProgressLevel] = N'Overdue' THEN 1 ELSE 0 END), 0) AS [OverdueCount],
        ISNULL(SUM(CASE WHEN ISNULL([DueSoonItems], 0) > 0 THEN 1 ELSE 0 END), 0) AS [DueSoonCount],
        ISNULL(SUM(CASE WHEN ISNULL([ExpiredItems], 0) > 0
                          AND ISNULL([VisaResult], N'') <> N'Granted'
                          AND ([DepartureDate] IS NULL OR [DepartureDate] > @ReferenceDate) THEN 1 ELSE 0 END), 0) AS [ExpiredDocsCount],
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
