-- =========================================================================
-- MIGRATION: 20261119_0056_StudentScopedQueryCompileHint.sql
-- Module: Student Directory — hiệu năng tải danh sách
-- Mô tả:
--   Danh sách học viên (và KPI, phễu, xuất file, trùng lặp, hoá đơn…) đôi khi mất 10–30 giây.
--   Nguyên nhân: câu lệnh đọc từ inline TVF fn_Student_Directory_ScopedStudents (~30 phép JOIN:
--   phân quyền GBAC + ~25 LEFT JOIN tra cứu + 4 OUTER APPLY) khiến bộ tối ưu SQL Server dò
--   thứ tự JOIN tới khi hết bộ nhớ biên dịch (StatementOptmEarlyAbortReason = MemoryLimitExceeded),
--   mất ~9–17 giây CPU chỉ để BIÊN DỊCH mỗi khi kế hoạch bị làm mới (ALTER, khởi động lại,
--   cập nhật thống kê do dữ liệu thay đổi). Thực thi thực tế chỉ vài mili-giây.
--   Sửa: thêm OPTION (FORCE ORDER) cho các câu lệnh đọc toàn tập từ hàm (các LEFT JOIN tra cứu
--   vốn không lợi gì khi đổi thứ tự). Đo trên dữ liệu dev: biên dịch ~9 000 ms -> ~80 ms.
--   Chỗ dùng trong IF [NOT] EXISTS (kiểm tra quyền 1 học viên) giữ nguyên — đã biên dịch nhanh
--   (SQL Server loại bỏ JOIN không dùng) và OPTION không được phép trong truy vấn con.
--   Định nghĩa SP lấy nguyên từ CSDL hiện hành; chỉ thêm gợi ý OPTION, không đổi logic.
-- =========================================================================
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
-- sp_Student_Checklist_GetExportFiles: 1 câu lệnh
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
    ORDER BY i.[StageOrder], i.[DisplayOrder], i.[DocumentName]
    OPTION (FORCE ORDER);
END;
GO

-- sp_Student_Directory_Export: 1 câu lệnh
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

-- sp_Student_Directory_GetByPartyId: 1 câu lệnh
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
    WHERE @IsActiveUser = 1 AND s.[PartyId] = @PartyId
    OPTION (FORCE ORDER);

    SET @TotalCount = @@ROWCOUNT;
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

-- sp_Student_Directory_GetDuplicates: 1 câu lệnh
-- =========================================================================
-- PHẦN 10: sp_Student_Directory_GetDuplicates (DANH SÁCH CẶP NGHI VẤN TRÙNG LẶP)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Student_Directory_GetDuplicates]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @Severity NVARCHAR(20) = NULL,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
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

    SELECT *
    INTO #DupScoped
    FROM [dbo].[fn_Student_Directory_ScopedStudents](@CurrentUserId, @HasGlobalScope, @HasPiiAccess, @ReferenceDate) s
    WHERE (@LegalEntityId IS NULL OR s.[LegalEntityId] = @LegalEntityId)
    OPTION (FORCE ORDER);

    SELECT
        p.[PrimaryPartyId],
        s1.[Code] AS [PrimaryCode],
        s1.[FullName] AS [PrimaryFullName],
        s1.[DateOfBirth] AS [PrimaryDateOfBirth],
        s1.[PrimaryPhone] AS [PrimaryPhone],
        s1.[PrimaryEmail] AS [PrimaryEmail],
        s1.[LegalEntityName] AS [PrimaryLegalEntityName],
        s1.[BranchName] AS [PrimaryBranchName],
        p.[DuplicatePartyId],
        s2.[Code] AS [DuplicateCode],
        s2.[FullName] AS [DuplicateFullName],
        s2.[DateOfBirth] AS [DuplicateDateOfBirth],
        s2.[PrimaryPhone] AS [DuplicatePhone],
        s2.[PrimaryEmail] AS [DuplicateEmail],
        s2.[LegalEntityName] AS [DuplicateLegalEntityName],
        s2.[BranchName] AS [DuplicateBranchName],
        CASE WHEN MAX(p.[SeverityOrder]) = 2 THEN N'Confirmed' ELSE N'Suspected' END AS [MatchSeverity],
        STRING_AGG(p.[Reason], N'; ') AS [MatchReason]
    FROM (
        SELECT pi1.[PartyId] AS [PrimaryPartyId], pi2.[PartyId] AS [DuplicatePartyId], 2 AS [SeverityOrder], N'Trùng số CCCD/Hộ chiếu' AS [Reason]
        FROM [dbo].[Party_PartyIdentifications] pi1
        JOIN [dbo].[Party_PartyIdentifications] pi2
          ON UPPER(LTRIM(RTRIM(pi1.[IdentificationNumber]))) = UPPER(LTRIM(RTRIM(pi2.[IdentificationNumber])))
         AND pi1.[PartyId] < pi2.[PartyId]
         AND NULLIF(LTRIM(RTRIM(pi1.[IdentificationNumber])), N'') IS NOT NULL
        JOIN #DupScoped a ON a.[PartyId] = pi1.[PartyId]
        JOIN #DupScoped b ON b.[PartyId] = pi2.[PartyId]
        UNION ALL
        SELECT a.[PartyId], b.[PartyId], 2, N'Trùng Email chính'
        FROM #DupScoped a
        JOIN #DupScoped b ON a.[EmailNorm] IS NOT NULL AND a.[EmailNorm] = b.[EmailNorm] AND a.[PartyId] < b.[PartyId]
        UNION ALL
        SELECT a.[PartyId], b.[PartyId],
            CASE WHEN a.[FullNameNorm] IS NOT NULL AND a.[FullNameNorm] = b.[FullNameNorm] THEN 2 ELSE 1 END,
            CASE WHEN a.[FullNameNorm] IS NOT NULL AND a.[FullNameNorm] = b.[FullNameNorm] THEN N'Trùng SĐT & Họ tên' ELSE N'Trùng số điện thoại' END
        FROM #DupScoped a
        JOIN #DupScoped b ON a.[PhoneNorm] IS NOT NULL AND a.[PhoneNorm] = b.[PhoneNorm] AND a.[PartyId] < b.[PartyId]
        UNION ALL
        SELECT a.[PartyId], b.[PartyId], 1, N'Trùng Họ tên & Ngày sinh'
        FROM #DupScoped a
        JOIN #DupScoped b ON a.[FullNameNorm] IS NOT NULL AND a.[DateOfBirth] IS NOT NULL
                         AND a.[FullNameNorm] = b.[FullNameNorm] AND a.[DateOfBirth] = b.[DateOfBirth] AND a.[PartyId] < b.[PartyId]
    ) p
    JOIN #DupScoped s1 ON s1.[PartyId] = p.[PrimaryPartyId]
    JOIN #DupScoped s2 ON s2.[PartyId] = p.[DuplicatePartyId]
    GROUP BY
        p.[PrimaryPartyId], s1.[Code], s1.[FullName], s1.[DateOfBirth], s1.[PrimaryPhone], s1.[PrimaryEmail], s1.[LegalEntityName], s1.[BranchName],
        p.[DuplicatePartyId], s2.[Code], s2.[FullName], s2.[DateOfBirth], s2.[PrimaryPhone], s2.[PrimaryEmail], s2.[LegalEntityName], s2.[BranchName]
    HAVING (@Severity IS NULL OR (@Severity = N'Confirmed' AND MAX(p.[SeverityOrder]) = 2) OR (@Severity = N'Suspected' AND MAX(p.[SeverityOrder]) = 1))
    ORDER BY MAX(p.[SeverityOrder]) DESC, s1.[FullName] ASC;

    DROP TABLE #DupScoped;
END;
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

-- sp_Student_Directory_GetQuickView360: 1 câu lệnh
-- =========================================================================
-- PHẦN 9: sp_Student_Directory_GetQuickView360
-- Trả về toàn bộ thông tin xem nhanh 360 độ trong 1 roundtrip MultipleResultSets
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

-- sp_Student_Directory_GetStats: 1 câu lệnh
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
          OR (@HasPiiAccess = 1 AND (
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
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = f.[EffectiveSalesOwnerEmployeeId] AND e.[IsDeleted] = 0 AND e.[Status] = 'Active'
    JOIN [dbo].[Party_Persons] ep ON ep.[PartyId] = e.[PartyId]
    WHERE f.[EffectiveSalesOwnerEmployeeId] IS NOT NULL
    GROUP BY e.[Id], e.[EmployeeCode], ep.[LastName], ep.[FirstName], e.[JobTitle], e.[Department]
    ORDER BY COUNT(DISTINCT f.[PartyId]) DESC, e.[EmployeeCode] ASC, e.[Id] ASC;

    DROP TABLE #FilteredStatsStudents;
    DROP TABLE #DupStatsSummary;
    DROP TABLE #ScopedStatsStudents;
END;
GO

-- sp_Student_Invoice_GetList: 1 câu lệnh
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
      )
    OPTION (FORCE ORDER);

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
